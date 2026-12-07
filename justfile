# Protogen - Image to 3D Mesh Generator

# Development
dev:
    #!/usr/bin/env bash
    trap 'kill $(jobs -p) 2>/dev/null' EXIT
    echo "Starting development servers..."
    just backend-dev &
    just frontend-dev &
    wait

backend-dev:
    cd backend && uv run --extra ml uvicorn app.main:app --reload --reload-dir app --host 0.0.0.0 --port 8000

frontend-dev:
    cd frontend && npm run dev

# Setup
setup:
    cd backend && uv sync --extra ml
    cd frontend && npm install

# Clone Hunyuan3D repo (one-time setup)
setup-hunyuan:
    #!/usr/bin/env bash
    set -e
    echo "Setting up Hunyuan3D-2.1..."
    if [ ! -d "backend/vendor/Hunyuan3D-2.1" ]; then
        echo "Cloning Hunyuan3D-2.1 repository..."
        git clone --depth 1 https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1.git backend/vendor/Hunyuan3D-2.1
    else
        echo "Hunyuan3D-2.1 already cloned"
    fi
    echo "✓ Hunyuan3D-2.1 setup complete (using project deps, not vendor requirements.txt)"

# Download ML models (core + configured image models from .env)
download-models:
    cd backend && uv run --extra ml python scripts/download_models.py

# Full setup including Hunyuan3D
setup-all: setup setup-hunyuan download-models

# Docker
build:
    docker compose build

up:
    docker compose up -d

up-gpu:
    docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d

down:
    docker compose down

logs:
    docker compose logs -f

logs-backend:
    docker compose logs -f backend

logs-frontend:
    docker compose logs -f frontend

# Testing
test:
    cd backend && uv run --extra ml pytest

test-watch:
    cd backend && uv run --extra ml pytest --watch

lint:
    cd backend && uv run ruff check .
    cd frontend && npm run lint

# Database
db-reset:
    rm -f backend/data/db/protogen.db
    @echo "Database reset. It will be recreated on next startup."

# Cleanup
clean:
    rm -rf backend/.venv
    rm -rf frontend/node_modules
    rm -rf backend/data

# Help
help:
    @just --list
