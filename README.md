# Protogen

Self-hosted image-to-3D mesh generator with validation, repair, and manufacturing-ready export.

## What is this?

Protogen takes images and generates 3D meshes suitable for 3D printing or CNC machining. The core value isn't just generation—it's making meshes *actually usable* through:

- **Validation:** Checks for watertightness, manifoldness, wall thickness
- **Repair:** Auto-fixes common mesh issues
- **Iteration:** Compare versions, toggle inputs, undo repairs
- **Export:** STL, OBJ, GLB with proper scale and units

## Features

- Upload images or generate from text prompts (SDXL)
- Automatic background removal (RMBG-1.4)
- Manual mask editing (brush, eraser, crop)
- 3D mesh generation (Hunyuan3D-Shape-v2-1)
- Interactive 3D viewer with validation overlay
- One-click repair pipeline
- Version history with undo/redo
- Preset profiles (FDM, Resin, CNC)
- Cross-section preview
- Dimension anchoring for real-world scale

## Requirements

- Python 3.13+
- Node.js 20+
- GPU recommended (NVIDIA CUDA or Apple Metal)
  - NVIDIA: 16GB+ VRAM recommended
  - Apple: M1/M2/M3 with 16GB+ unified memory

## Quick Start

```bash
# Clone and setup
git clone https://github.com/yourusername/protogen.git
cd protogen
cp .env.example .env

# Install dependencies
just setup

# Start development servers
just dev
```

Open http://localhost:5173 in your browser.

Default login: `admin` / `changeme` (or set `AUTH_ENABLED=false` in `.env`)

## Docker Deployment

```bash
# Build images
just build

# Run (CPU/MPS)
just up

# Run with NVIDIA GPU
just up-gpu
```

The app will be available at http://localhost:3000

## Configuration

See `.env.example` for all options. Key settings:

| Variable | Default | Description |
|----------|---------|-------------|
| `AUTH_ENABLED` | `true` | Enable/disable login |
| `ADMIN_PASSWORD` | `changeme` | Admin password |
| `DEVICE` | `auto` | `auto`, `cuda`, `mps`, or `cpu` |
| `DATA_PATH` | `./data` | Storage for uploads and meshes |
| `MODEL_PATH` | `./models` | ML model cache |

## Project Status

See [FEATURES.md](FEATURES.md) for detailed implementation progress.

Currently implemented:
- Project management (CRUD)
- Image upload and selection
- Basic UI shell

In progress:
- Background removal
- Mesh generation
- 3D viewer

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Browser   │────▶│   Frontend  │────▶│   Backend   │
│             │◀────│  React/Vite │◀────│   FastAPI   │
└─────────────┘     └─────────────┘     └──────┬──────┘
                                               │
                    ┌──────────────────────────┼──────────────────────────┐
                    │                          │                          │
               ┌────▼────┐              ┌──────▼──────┐            ┌──────▼──────┐
               │ SQLite  │              │  GPU Worker │            │   Storage   │
               │   DB    │              │  (PyTorch)  │            │   (Files)   │
               └─────────┘              └─────────────┘            └─────────────┘
```

## License

MIT
