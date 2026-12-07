from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import TYPE_CHECKING

from PIL import Image
from rembg import new_session, remove

if TYPE_CHECKING:
    from app.config import Settings

logger = logging.getLogger(__name__)


class RMBGService:
    _instance: RMBGService | None = None
    _session = None

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        logger.info("RMBG service initialized (using rembg library)")

    @classmethod
    def get_instance(cls, settings: Settings) -> RMBGService:
        if cls._instance is None:
            cls._instance = cls(settings)
        return cls._instance

    def _ensure_session(self) -> None:
        if self._session is None:
            self._session = new_session("u2net")
            logger.info("rembg session created with u2net model")

    def _run_inference(self, image: Image.Image) -> Image.Image:
        self._ensure_session()
        logger.info(f"rembg inference starting: input_size={image.size}")

        # only_mask=True returns grayscale mask (white=foreground)
        mask = remove(image, session=self._session, only_mask=True)

        logger.info(f"rembg inference complete: mask_size={mask.size}")
        return mask

    async def remove_background(
        self, image_path: Path, output_path: Path
    ) -> Path:
        logger.info(f"Processing: {image_path}")

        image = Image.open(image_path).convert("RGB")

        mask = await asyncio.to_thread(self._run_inference, image)

        output_path.parent.mkdir(parents=True, exist_ok=True)
        mask.save(output_path, format="PNG")

        logger.info(f"Mask saved: {output_path}")
        return output_path

    def unload_model(self) -> None:
        self._session = None
        logger.info("rembg session cleared")
