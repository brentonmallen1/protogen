import cv2
import numpy as np
from PIL import Image
from pathlib import Path

TARGET_SIZE = 512


def recenter_image(
    image: np.ndarray,
    border_ratio: float = 0.15,
    keep_alpha: bool = False,
) -> tuple[np.ndarray, np.ndarray]:
    """Recenter an image to leave space at borders.

    Adapted from Hunyuan3D's ImageProcessorV2.recenter().

    Args:
        image: Input image as RGBA ndarray [H, W, 4]
        border_ratio: Border ratio (0.05-0.30), image content scaled to (1 - border_ratio)
        keep_alpha: If True, return RGBA with transparency. If False, composite on white.

    Returns:
        Tuple of (recentered_image, mask) as uint8 ndarrays.
        Image is RGBA if keep_alpha=True, otherwise RGB.
    """
    if image.shape[-1] == 4:
        mask = image[..., 3]
    else:
        mask = np.ones_like(image[..., 0:1]) * 255
        image = np.concatenate([image, mask], axis=-1)
        mask = mask[..., 0]

    H, W, C = image.shape
    size = max(H, W)
    result = np.zeros((size, size, C), dtype=np.uint8)

    coords = np.nonzero(mask)
    if len(coords[0]) == 0:
        raise ValueError("Input image has no visible content (empty mask)")

    x_min, x_max = coords[0].min(), coords[0].max()
    y_min, y_max = coords[1].min(), coords[1].max()
    h = x_max - x_min
    w = y_max - y_min

    if h == 0 or w == 0:
        raise ValueError("Input image content has zero dimension")

    desired_size = int(size * (1 - border_ratio))
    scale = desired_size / max(h, w)
    h2 = int(h * scale)
    w2 = int(w * scale)
    x2_min = (size - h2) // 2
    x2_max = x2_min + h2
    y2_min = (size - w2) // 2
    y2_max = y2_min + w2

    result[x2_min:x2_max, y2_min:y2_max] = cv2.resize(
        image[x_min:x_max, y_min:y_max],
        (w2, h2),
        interpolation=cv2.INTER_AREA,
    )

    output_mask = result[..., 3]

    if keep_alpha:
        return result, output_mask

    bg = np.ones((result.shape[0], result.shape[1], 3), dtype=np.uint8) * 255
    alpha = result[..., 3:].astype(np.float32) / 255
    rgb = result[..., :3] * alpha + bg * (1 - alpha)
    output_rgb = rgb.clip(0, 255).astype(np.uint8)

    return output_rgb, output_mask


def preprocess_for_preview(
    image: Image.Image,
    mask: Image.Image | None = None,
    border_ratio: float = 0.15,
) -> Image.Image:
    """Generate a 512x512 preview with transparent background.

    Shows users exactly where the object will be positioned, with transparency
    indicating the padding area.

    Args:
        image: PIL Image (RGB or RGBA)
        mask: Optional separate mask. If None, uses image's alpha channel.
        border_ratio: Border ratio (0.05-0.30)

    Returns:
        512x512 PIL Image (RGBA) with transparent padding
    """
    if mask is not None:
        rgb = image.convert("RGB")
        mask_l = mask.convert("L")
        rgba = Image.new("RGBA", rgb.size)
        rgba.paste(rgb, (0, 0))
        rgba.putalpha(mask_l)
        image = rgba
    else:
        image = image.convert("RGBA")

    img_array = np.asarray(image)
    recentered, _ = recenter_image(img_array, border_ratio=border_ratio, keep_alpha=True)
    resized = cv2.resize(recentered, (TARGET_SIZE, TARGET_SIZE), interpolation=cv2.INTER_CUBIC)

    return Image.fromarray(resized, mode="RGBA")


def preprocess_for_model(
    image: Image.Image,
    mask: Image.Image | None = None,
    border_ratio: float = 0.15,
) -> Image.Image:
    """Apply preprocessing to produce the 512x512 image for the model.

    The model expects RGB on white background (as per vendor preprocessing).

    Args:
        image: PIL Image (RGB or RGBA)
        mask: Optional separate mask. If None, uses image's alpha channel.
        border_ratio: Border ratio (0.05-0.30)

    Returns:
        512x512 PIL Image (RGB) on white background
    """
    if mask is not None:
        rgb = image.convert("RGB")
        mask_l = mask.convert("L")
        rgba = Image.new("RGBA", rgb.size)
        rgba.paste(rgb, (0, 0))
        rgba.putalpha(mask_l)
        image = rgba
    else:
        image = image.convert("RGBA")

    img_array = np.asarray(image)
    recentered, _ = recenter_image(img_array, border_ratio=border_ratio, keep_alpha=False)
    resized = cv2.resize(recentered, (TARGET_SIZE, TARGET_SIZE), interpolation=cv2.INTER_CUBIC)

    return Image.fromarray(resized)


def preview_from_paths(
    image_path: Path,
    mask_path: Path | None,
    border_ratio: float = 0.15,
) -> Image.Image:
    """Load image and mask from paths, generate preview with transparency.

    Args:
        image_path: Path to source image
        mask_path: Path to mask image (optional)
        border_ratio: Border ratio (0.05-0.30)

    Returns:
        512x512 PIL Image (RGBA) with transparent padding
    """
    image = Image.open(image_path)
    mask = Image.open(mask_path) if mask_path and mask_path.exists() else None
    return preprocess_for_preview(image, mask, border_ratio)


def model_input_from_paths(
    image_path: Path,
    mask_path: Path | None,
    border_ratio: float = 0.15,
) -> Image.Image:
    """Load image and mask from paths, apply preprocessing for model.

    Args:
        image_path: Path to source image
        mask_path: Path to mask image (optional)
        border_ratio: Border ratio (0.05-0.30)

    Returns:
        512x512 PIL Image (RGB) on white background
    """
    image = Image.open(image_path)
    mask = Image.open(mask_path) if mask_path and mask_path.exists() else None
    return preprocess_for_model(image, mask, border_ratio)
