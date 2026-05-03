# Protogen - Image to 3D Mesh Generator

# Development
dev:
    @echo "Starting development servers..."
    just backend-dev & just frontend-dev

backend-dev:
    cd backend && uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

frontend-dev:
    cd frontend && npm run dev

# Setup
setup:
    cd backend && uv sync
    cd frontend && npm install

setup-ml:
    cd backend && uv sync --extra ml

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
    cd backend && uv run pytest

test-watch:
    cd backend && uv run pytest --watch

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
