#!/usr/bin/env python3
"""Download all ML models required by Protogen."""

import os
import shutil
import sys
from pathlib import Path

# Repo root (where .env lives and relative paths resolve from)
repo_root = Path(__file__).parent.parent.parent

env_file = repo_root / ".env"
if env_file.exists():
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip())


# Known diffusers image model prefixes to manage
DIFFUSERS_MODEL_PREFIXES = [
    "models--stabilityai--",
    "models--black-forest-labs--",
    "models--segmind--",
    "models--runwayml--",
]


def repo_to_cache_name(repo: str) -> str:
    """Convert repo name to HuggingFace cache folder name."""
    return f"models--{repo.replace('/', '--')}"


def get_configured_repos() -> set[str]:
    """Get set of repo names from IMAGE_MODELS config."""
    image_models = os.environ.get("IMAGE_MODELS", "")
    repos = set()
    for spec in image_models.split(","):
        parts = spec.strip().split(":")
        if len(parts) >= 2:
            repos.add(parts[1])  # repo is second field
    return repos


def cleanup_unused_models():
    """Remove diffusers models not in IMAGE_MODELS config."""
    print("=== Cleanup Unused Models ===")

    cache_dir = Path.home() / ".cache" / "huggingface" / "hub"
    if not cache_dir.exists():
        print("No HuggingFace cache found, skipping cleanup")
        return

    configured_repos = get_configured_repos()
    configured_cache_names = {repo_to_cache_name(r) for r in configured_repos}

    removed_count = 0
    for item in cache_dir.iterdir():
        if not item.is_dir():
            continue

        # Only clean up diffusers image models we manage
        is_managed = any(item.name.startswith(prefix) for prefix in DIFFUSERS_MODEL_PREFIXES)
        if not is_managed:
            continue

        if item.name not in configured_cache_names:
            size_mb = sum(f.stat().st_size for f in item.rglob("*") if f.is_file()) / (1024 * 1024)
            print(f"Removing {item.name} ({size_mb:.0f} MB)...")
            shutil.rmtree(item)
            removed_count += 1

    if removed_count == 0:
        print("No unused models to remove")
    else:
        print(f"✓ Removed {removed_count} unused model(s)")


def download_core_models():
    """Download core models (background removal, mesh generation)."""
    print("\n=== Core Models ===")

    print("Downloading u2net for background removal...")
    from rembg import new_session
    new_session("u2net")
    print("✓ u2net model downloaded")

    # Resolve MODEL_PATH relative to repo root (same as config.py)
    model_path_str = os.environ.get("MODEL_PATH", "./models")
    model_path = Path(model_path_str)
    if not model_path.is_absolute():
        model_path = repo_root / model_path
    hunyuan_path = model_path.resolve() / "hunyuan3d-2.1"

    print(f"\nDownloading Hunyuan3D-2.1 shape model to {hunyuan_path} (~6GB)...")
    import subprocess
    subprocess.run(
        ["hf", "download", "tencent/Hunyuan3D-2.1",
         "--local-dir", str(hunyuan_path)],
        check=True,
    )
    print("✓ Hunyuan3D-2.1 model downloaded")


def download_image_models():
    """Download image generation models from IMAGE_MODELS env var."""
    print("\n=== Image Generation Models ===")

    image_models = os.environ.get(
        "IMAGE_MODELS",
        "sdxl-turbo:stabilityai/sdxl-turbo:SDXL Turbo:4"
    )
    hf_token = os.environ.get("HF_TOKEN") or None

    if hf_token:
        print(f"Using HuggingFace token: {hf_token[:8]}...")

    import torch

    for spec in image_models.split(","):
        parts = spec.strip().split(":")
        if len(parts) != 4:
            print(f"Skipping invalid model spec: {spec}")
            continue

        model_id, repo, name, steps = parts
        print(f"\nDownloading {name} ({repo})...")

        try:
            from diffusers import AutoPipelineForText2Image
            if "flux" in repo.lower():
                AutoPipelineForText2Image.from_pretrained(
                    repo,
                    torch_dtype=torch.bfloat16,
                    token=hf_token,
                )
            else:
                # SD/SDXL variants
                AutoPipelineForText2Image.from_pretrained(
                    repo,
                    torch_dtype=torch.float16,
                    variant="fp16",
                    token=hf_token,
                )
            print(f"✓ {name} downloaded")
        except Exception as e:
            print(f"✗ Failed to download {name}: {e}", file=sys.stderr)


def main():
    cleanup_unused_models()
    download_core_models()
    download_image_models()
    print("\n✓ All done")


if __name__ == "__main__":
    main()
