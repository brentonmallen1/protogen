from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import TYPE_CHECKING, Callable

if TYPE_CHECKING:
    from app.config import Settings

logger = logging.getLogger(__name__)


class SDXLService:
    _instance: SDXLService | None = None
    _pipeline = None

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._device = self._resolve_device()
        logger.info(f"SDXL service initialized (device={self._device})")

    @classmethod
    def get_instance(cls, settings: Settings) -> SDXLService:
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
            import torch
            from diffusers import StableDiffusionXLPipeline

            logger.info("Loading SDXL pipeline...")
            dtype = torch.float16 if self._device in ("cuda", "mps") else torch.float32
            self._pipeline = StableDiffusionXLPipeline.from_pretrained(
                "stabilityai/stable-diffusion-xl-base-1.0",
                torch_dtype=dtype,
                use_safetensors=True,
            ).to(self._device)
            logger.info("SDXL pipeline loaded")

    def _run_inference(
        self,
        prompt: str,
        negative_prompt: str | None = None,
        num_inference_steps: int = 50,
        guidance_scale: float = 7.5,
        seed: int | None = None,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> bytes:
        import io

        import torch
        from PIL import Image

        self._ensure_pipeline()

        if progress_callback:
            progress_callback(15, "Preparing model", None)

        generator = None
        if seed is not None:
            generator = torch.Generator(device=self._device).manual_seed(seed)

        def step_callback(pipe, step_idx, timestep, callback_kwargs):
            if progress_callback:
                step_progress = int(20 + (step_idx / num_inference_steps) * 70)
                progress_callback(
                    step_progress,
                    "Generating image",
                    {"step": step_idx + 1, "total_steps": num_inference_steps},
                )
            return callback_kwargs

        result = self._pipeline(
            prompt=prompt,
            negative_prompt=negative_prompt,
            num_inference_steps=num_inference_steps,
            guidance_scale=guidance_scale,
            width=512,
            height=512,
            generator=generator,
            callback_on_step_end=step_callback,
        )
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
        negative_prompt: str | None = None,
        num_inference_steps: int = 50,
        guidance_scale: float = 7.5,
        seed: int | None = None,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> Path:
        logger.info(f"Generating image for prompt: {prompt[:50]}...")
        logger.info(f"Config: steps={num_inference_steps}, guidance={guidance_scale}, seed={seed}")

        if progress_callback:
            progress_callback(10, "Starting generation", None)

        png_bytes = await asyncio.to_thread(
            self._run_inference,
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

    def unload_model(self) -> None:
        if self._pipeline is not None:
            del self._pipeline
            self._pipeline = None
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            logger.info("SDXL pipeline unloaded")
