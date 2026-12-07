# Configuration

Every environment variable Protogen reads, grouped by area. Back to the [README](../README.md).

Copy `.env.example` to `.env` in the repo root and edit it. Docker Compose reads the same file.

## Server

| Variable | Default | Description |
|----------|---------|-------------|
| `HOST` | `0.0.0.0` | Address the API binds to |
| `PORT` | `8000` | API port (also the published backend port in Compose) |
| `FRONTEND_PORT` | `3000` | Published frontend port in Compose |
| `LOG_LEVEL` | `info` | Backend log level |
| `TZ` | `America/New_York` | Container time zone |

## Auth

| Variable | Default | Description |
|----------|---------|-------------|
| `AUTH_ENABLED` | `true` | Set `false` to disable login entirely |
| `ADMIN_USERNAME` | `admin` | Login username |
| `ADMIN_PASSWORD` | `changeme` | Login password. Change it. |
| `SECRET_KEY` | `change-me-in-production` | JWT signing key. Generate one with `python -c "import secrets; print(secrets.token_urlsafe(32))"` |

Tokens expire after 24 hours.

## Paths

| Variable | Default | Description |
|----------|---------|-------------|
| `DATA_PATH` | `./data` | Uploads, meshes, and the SQLite database (`db/protogen.db`) |
| `MODEL_PATH` | `./models` | Downloaded model weights |
| `CONFIG_PATH` | `./config` | App configuration |

In Docker these are mounted at `/app/data`, `/app/models`, and `/app/config`.

## Machine learning

| Variable | Default | Description |
|----------|---------|-------------|
| `DEVICE` | `auto` | `auto` (CUDA, then MPS, then CPU), `cuda`, `mps`, or `cpu` |
| `HF_TOKEN` | *(empty)* | Hugging Face token for faster downloads and gated models |
| `IMAGE_MODELS` | SDXL Turbo, SD Turbo | Comma-separated image models, each `id:repo:name:steps` |
| `DEFAULT_IMAGE_MODEL` | `sdxl-turbo` | Model `id` selected by default |
| `DEFAULT_IMAGE_PROMPT` | `3D model reference, centered object, …` | App-wide system prompt added to image generation; projects can override it |

Example `IMAGE_MODELS` entry: `sdxl-turbo:stabilityai/sdxl-turbo:SDXL Turbo:4`. Any
[diffusers](https://huggingface.co/docs/diffusers)-compatible repo should work.

> **Docker note:** `docker-compose.yml` passes only the server, auth, path, and `DEVICE`
> variables through to the backend. `HF_TOKEN`, `IMAGE_MODELS`, `DEFAULT_IMAGE_MODEL`, and
> `DEFAULT_IMAGE_PROMPT` are ignored in Compose until they're added to its `environment:` list.
