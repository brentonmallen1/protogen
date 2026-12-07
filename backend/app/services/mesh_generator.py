from __future__ import annotations

import asyncio
import logging
import sys
from pathlib import Path
from typing import TYPE_CHECKING, Callable

from PIL import Image

if TYPE_CHECKING:
    from app.config import Settings

logger = logging.getLogger(__name__)


class MeshGeneratorService:
    _instance: MeshGeneratorService | None = None
    _pipeline = None

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._device = self._resolve_device()
        logger.info(f"MeshGenerator service initialized (device={self._device})")

    @classmethod
    def get_instance(cls, settings: Settings) -> MeshGeneratorService:
        if cls._instance is None:
            cls._instance = cls(settings)
        return cls._instance

    def _resolve_device(self) -> str:
        device = self._settings.device
        if device == "auto":
            import torch

            if torch.cuda.is_available():
                return "cuda"
            elif torch.backends.mps.is_available():
                return "mps"
            return "cpu"
        return device

    def _ensure_pipeline(self) -> None:
        if self._pipeline is None:
            vendor_path = Path(__file__).parent.parent.parent / "vendor" / "Hunyuan3D-2.1" / "hy3dshape"
            if str(vendor_path) not in sys.path:
                sys.path.insert(0, str(vendor_path))

            from hy3dshape.pipelines import Hunyuan3DDiTFlowMatchingPipeline

            model_path = self._settings.hunyuan3d_path
            if model_path.exists():
                load_path = str(model_path)
                logger.info(f"Loading Hunyuan3D-2.1 pipeline from {load_path}...")
            else:
                load_path = "tencent/Hunyuan3D-2.1"
                logger.info(f"Model not found at {model_path}, downloading from HuggingFace...")

            self._pipeline = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
                load_path,
                device=self._device,
            )
            logger.info("Hunyuan3D pipeline loaded")

    def _run_inference(
        self,
        image_input: str | dict[str, str],
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
        num_inference_steps: int = 50,
        guidance_scale: float = 7.5,
        octree_resolution: int = 384,
        seed: int | None = None,
    ) -> bytes:
        import torch

        self._ensure_pipeline()

        is_multi_view = isinstance(image_input, dict)
        if progress_callback:
            mode = "multi-view" if is_multi_view else "single image"
            progress_callback(15, f"Preparing model ({mode})", None)

        generator = None
        if seed is not None:
            generator = torch.Generator(device=self._device).manual_seed(seed)

        def step_callback(step_idx: int, t, outputs):
            if progress_callback:
                step_progress = int(20 + (step_idx / num_inference_steps) * 55)
                progress_callback(
                    step_progress,
                    "Generating shape",
                    {"step": step_idx + 1, "total_steps": num_inference_steps},
                )

        result = self._pipeline(
            image=image_input,
            num_inference_steps=num_inference_steps,
            guidance_scale=guidance_scale,
            octree_resolution=octree_resolution,
            generator=generator,
            callback=step_callback,
            callback_steps=1,
        )
        mesh = result[0]

        if progress_callback:
            progress_callback(80, "Extracting mesh", None)

        glb_bytes = mesh.export(file_type="glb")
        return glb_bytes

    async def generate_mesh(
        self,
        image_input: Path | dict[str, Path],
        output_path: Path,
        progress_callback: Callable[[int, str], None] | None = None,
        num_inference_steps: int = 50,
        guidance_scale: float = 7.5,
        octree_resolution: int = 384,
        seed: int | None = None,
    ) -> Path:
        if isinstance(image_input, dict):
            logger.info(f"Generating mesh from multi-view: {list(image_input.keys())}")
            image_arg: str | dict[str, str] = {view: str(path) for view, path in image_input.items()}
        else:
            logger.info(f"Generating mesh from: {image_input}")
            image_arg = str(image_input)

        logger.info(f"Config: steps={num_inference_steps}, guidance={guidance_scale}, resolution={octree_resolution}, seed={seed}")

        if progress_callback:
            progress_callback(10, "Loading image")

        glb_bytes = await asyncio.to_thread(
            self._run_inference,
            image_arg,
            progress_callback,
            num_inference_steps,
            guidance_scale,
            octree_resolution,
            seed,
        )

        if progress_callback:
            progress_callback(95, "Saving mesh")

        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(glb_bytes)

        logger.info(f"Mesh saved: {output_path}")
        return output_path

    def unload_model(self) -> None:
        if self._pipeline is not None:
            del self._pipeline
            self._pipeline = None
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            logger.info("Hunyuan3D pipeline unloaded")
