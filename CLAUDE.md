# Protogen

Image to 3D mesh generator with validation, repair, and manufacturing-ready export.

## Quick Start

```bash
# Install dependencies
just setup

# Start development servers (backend + frontend)
just dev

# Or run separately
just backend-dev  # http://localhost:8000
just frontend-dev # http://localhost:5173
```

## Project Structure

```
protogen/
├── backend/           # FastAPI + Python 3.13
│   ├── app/
│   │   ├── main.py    # FastAPI app + lifespan
│   │   ├── config.py  # Pydantic settings
│   │   ├── auth.py    # JWT authentication
│   │   ├── routers/   # API endpoints
│   │   ├── models/    # SQLAlchemy ORM
│   │   ├── services/  # Business logic
│   │   └── worker/    # Job queue + executor
│   └── pyproject.toml
├── frontend/          # React + Vite + Three.js
│   └── src/
│       ├── pages/     # Route components
│       ├── components/
│       ├── api/       # API client
│       └── stores/    # Zustand state
├── docker-compose.yml
└── justfile
```

## Tech Stack

- **Backend:** FastAPI, SQLAlchemy, SQLite
- **Frontend:** React, Vite, Three.js, Zustand
- **ML:** PyTorch, Hunyuan3D-Shape-v2-1, RMBG-1.4, SDXL
- **Tooling:** uv (Python), npm (JS), just (tasks)

## Environment

Copy `.env.example` to `.env` and configure:

- `AUTH_ENABLED`: Set `false` to disable login
- `DEVICE`: `auto`, `cuda`, `mps`, or `cpu`
- `DATA_PATH`: Where uploads and meshes are stored
- `MODEL_PATH`: Where ML models are cached

## Common Commands

```bash
just dev          # Start both servers
just test         # Run backend tests
just build        # Build Docker images
just up           # Run with Docker Compose
just up-gpu       # Run with NVIDIA GPU support
just db-reset     # Delete and recreate database
```

## API Endpoints

- `POST /api/auth/login` - Get JWT token
- `GET/POST /api/projects` - List/create projects
- `GET/PATCH/DELETE /api/projects/{id}` - Project CRUD
- `POST /api/projects/{id}/images/upload` - Upload images
- `GET /api/images/{id}/file` - Download image
- `GET /health` - Health check
- `GET /api/info` - API version and config

## Development Guidelines

### After completing a feature:
1. Update `FEATURES.md` - check off completed items
2. Run tests: `just test`
3. Test in browser before marking complete

### Code style:
- Backend: Follow FastAPI patterns, use type hints
- Frontend: Functional components, CSS Modules
- No comments unless explaining non-obvious WHY

### Database:
- Models in `backend/app/models/`
- SQLite stored at `DATA_PATH/db/protogen.db`
- Schema changes: update models, reset DB during dev

### Adding new endpoints:
1. Create/update router in `backend/app/routers/`
2. Register in `backend/app/main.py`
3. Add client method in `frontend/src/api/client.ts`

## Hardware Targets

- **Dev:** Mac M3 (MPS backend)
- **Prod:** Unraid + NVIDIA 4060 Ti 16GB (CUDA)

Both supported via PyTorch device detection. Set `DEVICE=auto` to auto-detect.
