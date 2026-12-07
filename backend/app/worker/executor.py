from __future__ import annotations

import asyncio
import logging
import uuid
from pathlib import Path
from typing import TYPE_CHECKING

from PIL import Image as PILImage

from app.config import get_settings
from app.database import SessionLocal
from app.models import Image, Mesh, MeshVersion
from app.models.job import Job, JobType
from app.services.job_queue import JobQueue

if TYPE_CHECKING:
    from app.services.image_generator import ImageGeneratorService
    from app.services.mesh_generator import MeshGeneratorService
    from app.services.repair import RepairService
    from app.services.rmbg import RMBGService
    from app.services.validation import ValidationService

logger = logging.getLogger(__name__)


def composite_with_mask(image_path: Path, mask_path: Path, output_path: Path) -> Path:
    """Composite an image with its mask to create a transparent-background PNG."""
    original = PILImage.open(image_path).convert("RGB")
    mask = PILImage.open(mask_path).convert("L")

    if mask.size != original.size:
        mask = mask.resize(original.size, PILImage.Resampling.LANCZOS)

    rgba = PILImage.new("RGBA", original.size)
    rgba.paste(original, (0, 0))
    rgba.putalpha(mask)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    rgba.save(output_path, "PNG")
    logger.info(f"Created masked image: {output_path}")
    return output_path


class WorkerExecutor:
    def __init__(
        self,
        job_queue: JobQueue,
        rmbg_service: RMBGService | None = None,
        mesh_generator_service: MeshGeneratorService | None = None,
        validation_service: ValidationService | None = None,
        repair_service: RepairService | None = None,
        image_generator_service: ImageGeneratorService | None = None,
        poll_interval: float = 1.0,
    ) -> None:
        self._job_queue = job_queue
        self._rmbg_service = rmbg_service
        self._mesh_generator_service = mesh_generator_service
        self._validation_service = validation_service
        self._repair_service = repair_service
        self._image_generator_service = image_generator_service
        self._poll_interval = poll_interval
        self._running = False
        self._settings = get_settings()

    async def run_forever(self) -> None:
        self._running = True
        logger.info("Worker executor started")

        while self._running:
            try:
                job = self._job_queue.get_next_pending()
                if job is not None:
                    await self.process_job(job)
                else:
                    await asyncio.sleep(self._poll_interval)
            except Exception as e:
                logger.exception(f"Worker error: {e}")
                await asyncio.sleep(self._poll_interval)

    def stop(self) -> None:
        self._running = False
        logger.info("Worker executor stopping")

    async def process_job(self, job: Job) -> None:
        logger.info(f"Processing job {job.id}: {job.type}")

        try:
            if job.type == JobType.MASK.value:
                await self.handle_mask_job(job)
            elif job.type == JobType.GENERATE_IMAGE.value:
                await self.handle_image_generation_job(job)
            elif job.type == JobType.GENERATE_MESH.value:
                await self.handle_mesh_job(job)
            elif job.type == JobType.VALIDATE.value:
                await self.handle_validation_job(job)
            elif job.type == JobType.REPAIR.value:
                await self.handle_repair_job(job)
            else:
                logger.warning(f"Unknown job type: {job.type}")
                self._job_queue.fail(job.id, f"Unknown job type: {job.type}")
        except Exception as e:
            logger.exception(f"Job {job.id} failed: {e}")
            self._job_queue.fail(job.id, str(e))

    async def handle_mask_job(self, job: Job) -> None:
        if self._rmbg_service is None:
            from app.services.rmbg import RMBGService

            self._rmbg_service = RMBGService.get_instance(self._settings)

        if job.entity_type != "image" or job.entity_id is None:
            raise ValueError(f"Invalid entity for mask job: {job.entity_type}:{job.entity_id}")

        self._job_queue.update_progress(job.id, 10, "Loading image")

        db = SessionLocal()
        try:
            image = db.get(Image, job.entity_id)
            if image is None:
                raise ValueError(f"Image {job.entity_id} not found")

            image_path = self._settings.data_path / image.file_path
            if not image_path.exists():
                raise FileNotFoundError(f"Image file not found: {image_path}")

            mask_filename = Path(image.file_path).stem + "_mask.png"
            mask_relative_path = Path(image.file_path).parent / mask_filename
            mask_path = self._settings.data_path / mask_relative_path

            self._job_queue.update_progress(job.id, 30, "Running background removal")

            logger.info(f"Starting RMBG inference for image {job.entity_id}: {image_path}")
            await self._rmbg_service.remove_background(image_path, mask_path)
            logger.info(f"RMBG inference completed for image {job.entity_id}: {mask_path}")

            self._job_queue.update_progress(job.id, 90, "Saving result")

            image.mask_path = str(mask_relative_path)
            db.commit()

            self._job_queue.complete(job.id, {"mask_path": str(mask_relative_path)})
            logger.info(f"Mask job {job.id} completed: {mask_relative_path}")
        finally:
            db.close()

    async def handle_image_generation_job(self, job: Job) -> None:
        if self._image_generator_service is None:
            from app.services.image_generator import ImageGeneratorService

            self._image_generator_service = ImageGeneratorService.get_instance(self._settings)

        if job.entity_type != "image" or job.entity_id is None:
            raise ValueError(f"Invalid entity for image generation job: {job.entity_type}:{job.entity_id}")

        self._job_queue.update_progress(job.id, 5, "Initializing")

        from app.ws.manager import get_ws_manager
        ws_manager = get_ws_manager()

        db = SessionLocal()
        try:
            image = db.get(Image, job.entity_id)
            if image is None:
                raise ValueError(f"Image {job.entity_id} not found")

            if not image.prompt:
                raise ValueError(f"Image {job.entity_id} has no prompt")

            params = image.generation_params or {}

            file_id = uuid.uuid4().hex
            output_relative = f"images/{image.project_id}/{file_id}.png"
            output_path = self._settings.data_path / output_relative

            loop = asyncio.get_running_loop()

            def progress_callback(progress: int, stage: str, details: dict | None = None) -> None:
                self._job_queue.update_progress(job.id, progress, stage)
                asyncio.run_coroutine_threadsafe(
                    ws_manager.send_progress(job.id, progress, stage, details), loop
                )

            model = params.get("model", self._settings.default_image_model)
            logger.info(f"Starting image generation for job {job.id} with model {model}: {image.prompt[:50]}...")
            await self._image_generator_service.generate_image(
                prompt=image.prompt,
                output_path=output_path,
                model=model,
                negative_prompt=params.get("negative_prompt"),
                num_inference_steps=params.get("num_inference_steps"),
                guidance_scale=params.get("guidance_scale", 7.5),
                seed=params.get("seed"),
                progress_callback=progress_callback,
            )
            logger.info(f"Image generation completed for job {job.id}: {output_path}")

            image.file_path = output_relative
            db.commit()

            result = {"image_id": image.id, "file_path": output_relative}
            self._job_queue.complete(job.id, result)
            await ws_manager.send_completion(job.id, result=result)
            logger.info(f"Image generation job {job.id} completed: {output_relative}")
        except Exception as e:
            await ws_manager.send_completion(job.id, error=str(e))
            raise
        finally:
            db.close()

    async def handle_mesh_job(self, job: Job) -> None:
        if self._mesh_generator_service is None:
            from app.services.mesh_generator import MeshGeneratorService

            self._mesh_generator_service = MeshGeneratorService.get_instance(self._settings)

        if job.entity_type != "mesh" or job.entity_id is None:
            raise ValueError(f"Invalid entity for mesh job: {job.entity_type}:{job.entity_id}")

        self._job_queue.update_progress(job.id, 5, "Initializing")

        from app.ws.manager import get_ws_manager
        ws_manager = get_ws_manager()

        db = SessionLocal()
        try:
            mesh = db.get(Mesh, job.entity_id)
            if mesh is None:
                raise ValueError(f"Mesh {job.entity_id} not found")

            params = mesh.params or {}
            is_multi_view = params.get("multi_view", False)

            if is_multi_view:
                views = params.get("views", {})
                image_input: dict[str, Path] = {}

                for view, image_id in views.items():
                    image = db.get(Image, image_id)
                    if image is None:
                        raise ValueError(f"Source image {image_id} for view '{view}' not found")

                    if image.mask_path:
                        original_path = self._settings.data_path / image.file_path
                        mask_path = self._settings.data_path / image.mask_path
                        masked_filename = Path(image.file_path).stem + f"_masked_{view}.png"
                        masked_relative = Path(image.file_path).parent / masked_filename
                        masked_path = self._settings.data_path / masked_relative
                        image_input[view] = composite_with_mask(original_path, mask_path, masked_path)
                    else:
                        image_input[view] = self._settings.data_path / image.file_path

                logger.info(f"Multi-view mesh generation with views: {list(image_input.keys())}")
            else:
                image = db.get(Image, mesh.image_id)
                if image is None:
                    raise ValueError(f"Source image {mesh.image_id} not found")

                if image.mask_path:
                    original_path = self._settings.data_path / image.file_path
                    mask_path = self._settings.data_path / image.mask_path
                    masked_filename = Path(image.file_path).stem + "_masked.png"
                    masked_relative = Path(image.file_path).parent / masked_filename
                    masked_path = self._settings.data_path / masked_relative
                    image_input = composite_with_mask(original_path, mask_path, masked_path)
                else:
                    image_input = self._settings.data_path / image.file_path

            mesh_filename = f"{uuid.uuid4().hex}.glb"
            mesh_relative_path = f"meshes/{mesh.project_id}/v1/{mesh_filename}"
            mesh_path = self._settings.data_path / mesh_relative_path

            loop = asyncio.get_running_loop()

            def progress_callback(progress: int, stage: str, details: dict | None = None) -> None:
                self._job_queue.update_progress(job.id, progress, stage)
                asyncio.run_coroutine_threadsafe(
                    ws_manager.send_progress(job.id, progress, stage, details), loop
                )

            logger.info(f"Starting mesh generation for job {job.id}")
            await self._mesh_generator_service.generate_mesh(
                image_input,
                mesh_path,
                progress_callback,
                num_inference_steps=params.get("num_inference_steps", 50),
                guidance_scale=params.get("guidance_scale", 7.5),
                octree_resolution=params.get("octree_resolution", 384),
                seed=params.get("seed"),
            )
            logger.info(f"Mesh generation completed for job {job.id}: {mesh_path}")

            mesh.file_path = mesh_relative_path

            version = MeshVersion(
                mesh_id=mesh.id,
                version=1,
                file_path=mesh_relative_path,
                operation="generate",
            )
            db.add(version)
            db.commit()

            result = {"mesh_id": mesh.id, "file_path": mesh_relative_path}
            self._job_queue.complete(job.id, result)
            await ws_manager.send_completion(job.id, result=result)
            logger.info(f"Mesh job {job.id} completed: {mesh_relative_path}")
        except Exception as e:
            await ws_manager.send_completion(job.id, error=str(e))
            raise
        finally:
            db.close()

    async def handle_validation_job(self, job: Job) -> None:
        if self._validation_service is None:
            from app.services.validation import ValidationService

            self._validation_service = ValidationService.get_instance(self._settings)

        if job.entity_type != "mesh" or job.entity_id is None:
            raise ValueError(f"Invalid entity for validation job: {job.entity_type}:{job.entity_id}")

        self._job_queue.update_progress(job.id, 5, "Initializing")

        from app.ws.manager import get_ws_manager
        ws_manager = get_ws_manager()

        db = SessionLocal()
        try:
            mesh = db.get(Mesh, job.entity_id)
            if mesh is None:
                raise ValueError(f"Mesh {job.entity_id} not found")

            if not mesh.file_path:
                raise ValueError(f"Mesh {job.entity_id} has no file")

            mesh_path = self._settings.data_path / mesh.file_path
            if not mesh_path.exists():
                raise FileNotFoundError(f"Mesh file not found: {mesh_path}")

            loop = asyncio.get_running_loop()

            def progress_callback(progress: int, stage: str, details: dict | None = None) -> None:
                self._job_queue.update_progress(job.id, progress, stage)
                asyncio.run_coroutine_threadsafe(
                    ws_manager.send_progress(job.id, progress, stage, details), loop
                )

            logger.info(f"Starting validation for job {job.id}: {mesh_path}")
            validation_result = await self._validation_service.validate_mesh(
                mesh_path,
                progress_callback,
            )
            logger.info(f"Validation completed for job {job.id}")

            mesh.validation_result = validation_result
            db.commit()

            result = {
                "mesh_id": mesh.id,
                "passed": validation_result["passed"],
                "summary": validation_result["summary"],
            }
            self._job_queue.complete(job.id, result)
            await ws_manager.send_completion(job.id, result=result)
            logger.info(f"Validation job {job.id} completed: passed={validation_result['passed']}")
        except Exception as e:
            await ws_manager.send_completion(job.id, error=str(e))
            raise
        finally:
            db.close()

    async def handle_repair_job(self, job: Job) -> None:
        from app.services.repair import RepairConfig, RepairService

        if self._repair_service is None:
            self._repair_service = RepairService.get_instance(self._settings)

        if job.entity_type != "mesh" or job.entity_id is None:
            raise ValueError(f"Invalid entity for repair job: {job.entity_type}:{job.entity_id}")

        self._job_queue.update_progress(job.id, 5, "Initializing")

        from app.ws.manager import get_ws_manager
        ws_manager = get_ws_manager()

        db = SessionLocal()
        try:
            mesh = db.get(Mesh, job.entity_id)
            if mesh is None:
                raise ValueError(f"Mesh {job.entity_id} not found")

            if not mesh.file_path:
                raise ValueError(f"Mesh {job.entity_id} has no file")

            input_path = self._settings.data_path / mesh.file_path
            if not input_path.exists():
                raise FileNotFoundError(f"Mesh file not found: {input_path}")

            job_meta = job.job_metadata or {}
            config_dict = job_meta.get("config", {})
            config = RepairConfig(**config_dict)
            auto_validate = job_meta.get("auto_validate", True)

            new_version = mesh.current_version + 1
            output_filename = f"{uuid.uuid4().hex}.glb"
            output_relative = f"meshes/{mesh.project_id}/v{new_version}/{output_filename}"
            output_path = self._settings.data_path / output_relative

            loop = asyncio.get_running_loop()

            def progress_callback(progress: int, stage: str, details: dict | None = None) -> None:
                scaled_progress = 5 + int(progress * 0.7)
                self._job_queue.update_progress(job.id, scaled_progress, stage)
                asyncio.run_coroutine_threadsafe(
                    ws_manager.send_progress(job.id, scaled_progress, stage, details), loop
                )

            logger.info(f"Starting repair for job {job.id}: {input_path}")
            repair_result = await self._repair_service.repair_mesh(
                input_path,
                output_path,
                config,
                progress_callback,
            )
            logger.info(f"Repair completed for job {job.id}: {output_path}")

            operations_applied = repair_result.get("operations_applied", [])
            operation_str = "repair:" + ",".join(operations_applied) if operations_applied else "repair"

            version = MeshVersion(
                mesh_id=mesh.id,
                version=new_version,
                file_path=output_relative,
                operation=operation_str,
            )
            db.add(version)

            mesh.file_path = output_relative
            mesh.current_version = new_version
            mesh.validation_result = None
            db.commit()

            self._job_queue.update_progress(job.id, 80, "Repair complete")

            if auto_validate:
                self._job_queue.update_progress(job.id, 85, "Running validation")

                if self._validation_service is None:
                    from app.services.validation import ValidationService
                    self._validation_service = ValidationService.get_instance(self._settings)

                def validation_progress(progress: int, stage: str, details: dict | None = None) -> None:
                    scaled = 85 + int(progress * 0.14)
                    self._job_queue.update_progress(job.id, scaled, f"Validating: {stage}")
                    asyncio.run_coroutine_threadsafe(
                        ws_manager.send_progress(job.id, scaled, f"Validating: {stage}", details), loop
                    )

                validation_result = await self._validation_service.validate_mesh(
                    output_path,
                    validation_progress,
                )
                logger.info(f"Auto-validation complete for job {job.id}: passed={validation_result['passed']}, checks={list(validation_result.get('checks', {}).keys())}")
                mesh.validation_result = validation_result
                db.commit()
                logger.info(f"Mesh {mesh.id} validation_result committed to database")
                repair_result["validation"] = {
                    "passed": validation_result["passed"],
                    "summary": validation_result["summary"],
                }

            result = {
                "mesh_id": mesh.id,
                "version": new_version,
                "file_path": output_relative,
                **repair_result,
            }
            self._job_queue.complete(job.id, result)
            await ws_manager.send_completion(job.id, result=result)
            logger.info(f"Repair job {job.id} completed: version {new_version}")
        except Exception as e:
            await ws_manager.send_completion(job.id, error=str(e))
            raise
        finally:
            db.close()


async def start_worker() -> None:
    settings = get_settings()

    def session_factory():
        return SessionLocal()

    job_queue = JobQueue(session_factory)
    executor = WorkerExecutor(job_queue)

    await executor.run_forever()


def run_worker() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    )
    asyncio.run(start_worker())
