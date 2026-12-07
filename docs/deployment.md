# Deployment

How to run Protogen with Docker Compose, including on Unraid. Back to the [README](../README.md).

> **Current limitation:** the backend Dockerfile installs only the core dependencies, not the
> `ml` extra or the Hunyuan3D-2.1 code in `backend/vendor/`. A container build serves the app
> but can't run background removal, image generation, or mesh generation. Until that's fixed,
> use the local setup (`just setup-all && just dev`) for generation.

## Docker Compose

```bash
cp .env.example .env
just build      # docker compose build
just up         # CPU / auto device
just up-gpu     # NVIDIA GPU override
```

| Service | Port | Notes |
|---------|------|-------|
| `frontend` | `FRONTEND_PORT` (3000) | nginx serving the built React app |
| `backend` | `PORT` (8000) | FastAPI, health check at `/health` |

Logs: `just logs`, `just logs-backend`, `just logs-frontend`. Stop with `just down`.

## Volumes

| Host (from `.env`) | Container | Contents |
|--------------------|-----------|----------|
| `DATA_PATH` | `/app/data` | Uploads, meshes, SQLite database |
| `MODEL_PATH` | `/app/models` | Model weights (large, re-downloadable) |
| `CONFIG_PATH` | `/app/config` | App configuration |

Back up `DATA_PATH`. `MODEL_PATH` can be re-downloaded.

## NVIDIA GPU

`docker-compose.gpu.yml` reserves one NVIDIA GPU and sets `DEVICE=cuda`. The host needs the
NVIDIA driver and the NVIDIA Container Toolkit. The target card is a 16 GB card (RTX 4060 Ti 16GB).

## Unraid

There's no Unraid template yet. Use the Compose Manager plugin, or run from a shell:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d
```

Point `DATA_PATH`, `MODEL_PATH`, and `CONFIG_PATH` at your appdata share, for example
`/mnt/user/appdata/protogen/data`. The Nvidia Driver plugin has to be installed.

## Resetting the database

`just db-reset` deletes the SQLite file, and it's recreated on the next start. During
development, schema changes are handled this way. There are no migrations yet.
