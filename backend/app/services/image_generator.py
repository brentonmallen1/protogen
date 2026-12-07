from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Callable

if TYPE_CHECKING:
    from app.config import Settings

logger = logging.getLogger(__name__)


@dataclass
class ModelInfo:
    id: str
    repo: str
    name: str
    default_steps: int
    pipeline_type: str  # "sdxl" or "flux"

    @classmethod
    def from_config_string(cls, spec: str) -> "ModelInfo":
        """Parse 'id:repo:name:steps' format."""
        parts = spec.strip().split(":")
        if len(parts) != 4:
            raise ValueError(f"Invalid model spec '{spec}': expected id:repo:name:steps")

        model_id, repo, name, steps = parts
        if "flux" in repo.lower():
            pipeline_type = "flux"
        else:
            pipeline_type = "auto"  # Use AutoPipelineForText2Image for SD/SDXL variants

        return cls(
            id=model_id.strip(),
            repo=repo.strip(),
            name=name.strip(),
            default_steps=int(steps.strip()),
            pipeline_type=pipeline_type,
        )


def parse_model_config(config_str: str) -> dict[str, ModelInfo]:
    """Parse comma-separated model specs into a dict keyed by model ID."""
    models = {}
    for spec in config_str.split(","):
        spec = spec.strip()
        if not spec:
            continue
        try:
            info = ModelInfo.from_config_string(spec)
            models[info.id] = info
        except ValueError as e:
            logger.warning(f"Skipping invalid model spec: {e}")
    return models


class ImageGeneratorService:
    _instance: ImageGeneratorService | None = None

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._device = self._resolve_device()
        self._pipelines: dict[str, object] = {}
        self._models = parse_model_config(settings.image_models)
        logger.info(f"ImageGenerator service initialized (device={self._device}, models={list(self._models.keys())})")

    @classmethod
    def get_instance(cls, settings: Settings) -> ImageGeneratorService:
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

    def _get_dtype(self):
        import torch
        if self._device == "cuda":
            return torch.bfloat16
        elif self._device == "mps":
            return torch.float16
        return torch.float32

    def _load_pipeline(
        self,
        model_id: str,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> object:
        if model_id in self._pipelines:
            return self._pipelines[model_id]

        if model_id not in self._models:
            raise ValueError(f"Unknown model: {model_id}. Available: {list(self._models.keys())}")

        import torch

        dtype = self._get_dtype()
        info = self._models[model_id]

        if progress_callback:
            progress_callback(5, f"Downloading {info.name} model...", {"model": model_id})

        logger.info(f"Loading {info.name} pipeline from {info.repo}...")

        token = self._settings.hf_token or None

        if info.pipeline_type == "flux":
            from diffusers import AutoPipelineForText2Image

            pipeline = AutoPipelineForText2Image.from_pretrained(
                info.repo,
                torch_dtype=dtype,
                token=token,
            ).to(self._device)

        elif info.pipeline_type == "auto":
            from diffusers import AutoPipelineForText2Image

            pipeline = AutoPipelineForText2Image.from_pretrained(
                info.repo,
                torch_dtype=torch.float16 if self._device in ("cuda", "mps") else torch.float32,
                variant="fp16" if self._device in ("cuda", "mps") else None,
                token=token,
            ).to(self._device)

        else:
            raise ValueError(f"Unknown pipeline type: {info.pipeline_type}")

        self._pipelines[model_id] = pipeline
        logger.info(f"{info.name} pipeline loaded")

        if progress_callback:
            progress_callback(15, "Model ready", None)

        return pipeline

    def _run_inference(
        self,
        model_id: str,
        prompt: str,
        negative_prompt: str | None = None,
        num_inference_steps: int | None = None,
        guidance_scale: float = 7.5,
        seed: int | None = None,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> bytes:
        import io

        import torch
        from PIL import Image

        info = self._models[model_id]
        steps = num_inference_steps or info.default_steps

        pipeline = self._load_pipeline(model_id, progress_callback)

        if progress_callback:
            progress_callback(18, "Preparing generation", None)

        generator = None
        if seed is not None:
            generator = torch.Generator(device="cpu").manual_seed(seed)

        def step_callback(pipe, step_idx, timestep, callback_kwargs):
            if progress_callback:
                step_progress = int(20 + (step_idx / steps) * 70)
                progress_callback(
                    step_progress,
                    "Generating image",
                    {"step": step_idx + 1, "total_steps": steps},
                )
            return callback_kwargs

        if info.pipeline_type == "flux":
            # Flux models: guidance_scale only applies to dev variants
            result = pipeline(
                prompt=prompt,
                num_inference_steps=steps,
                guidance_scale=guidance_scale if "dev" in model_id.lower() else 0.0,
                width=512,
                height=512,
                generator=generator,
                callback_on_step_end=step_callback,
            )
        elif info.pipeline_type == "auto":
            # SD/SDXL models - turbo models don't use guidance_scale
            is_turbo = "turbo" in model_id.lower() or "turbo" in info.repo.lower()
            result = pipeline(
                prompt=prompt,
                negative_prompt=negative_prompt if not is_turbo else None,
                num_inference_steps=steps,
                guidance_scale=0.0 if is_turbo else guidance_scale,
                width=512,
                height=512,
                generator=generator,
                callback_on_step_end=step_callback,
            )
        else:
            raise ValueError(f"Unknown pipeline type: {info.pipeline_type}")

        image: Image.Image = result.images[0]

        if progress_callback:
            progress_callback(95, "Saving image", None)

        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        return buffer.getvalue()

    async def generate_image(
        self,
        prompt: str,
        output_path: Path,
        model: str | None = None,
        negative_prompt: str | None = None,
        num_inference_steps: int | None = None,
        guidance_scale: float = 7.5,
        seed: int | None = None,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> Path:
        model_id = model or self._settings.default_image_model
        if model_id not in self._models:
            raise ValueError(f"Unknown model: {model_id}. Available: {list(self._models.keys())}")

        info = self._models[model_id]
        logger.info(f"Generating image with {info.name}: {prompt[:50]}...")
        logger.info(f"Config: steps={num_inference_steps or info.default_steps}, guidance={guidance_scale}, seed={seed}")

        if progress_callback:
            progress_callback(2, f"Starting {info.name}", None)

        png_bytes = await asyncio.to_thread(
            self._run_inference,
            model_id,
            prompt,
            negative_prompt,
            num_inference_steps,
            guidance_scale,
            seed,
            progress_callback,
        )

        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(png_bytes)

        logger.info(f"Image saved: {output_path}")
        return output_path

    def unload_model(self, model_id: str | None = None) -> None:
        import torch

        if model_id:
            if model_id in self._pipelines:
                del self._pipelines[model_id]
                info = self._models.get(model_id)
                name = info.name if info else model_id
                logger.info(f"{name} pipeline unloaded")
        else:
            self._pipelines.clear()
            logger.info("All image pipelines unloaded")

        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    def get_available_models(self) -> list[dict]:
        return [
            {
                "id": info.id,
                "name": info.name,
                "repo": info.repo,
                "default_steps": info.default_steps,
                "loaded": info.id in self._pipelines,
            }
            for info in self._models.values()
        ]
