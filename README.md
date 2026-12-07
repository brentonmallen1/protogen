<p align="center">
  <img src="docs/images/protogen-icon.svg" alt="Protogen logo" width="120" height="120" />
</p>

<h1 align="center">Protogen — Image to printable 3D</h1>

<p align="center">
  <strong>Self-hosted image-to-mesh generation for makers, with validation and repair built in.<br/>Your ideas, your GPU, your files.</strong>
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#getting-started">Getting started</a> •
  <a href="docs/deployment.md">Deployment</a> •
  <a href="docs/configuration.md">Configuration</a> •
  <a href="docs/api.md">API</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/python-3.13-5E81AC" alt="Python 3.13" />
  <img src="https://img.shields.io/badge/FastAPI-async-5E81AC" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-18-5E81AC" alt="React 18" />
  <img src="https://img.shields.io/badge/Three.js-0.164-5E81AC" alt="Three.js 0.164" />
  <img src="https://img.shields.io/badge/PyTorch-CUDA%20%7C%20MPS-88C0D0" alt="PyTorch with CUDA or MPS" />
  <img src="https://img.shields.io/badge/deploy-Docker%20Compose-5E81AC" alt="Docker Compose" />
</p>

---

## Why Protogen?

Protogen is a **self-hosted app that turns images into 3D meshes you can actually print.**
Upload a photo or generate a reference image from a prompt, clean up the background, and
get a mesh back from Hunyuan3D — all on your own hardware.

Generating a mesh is the easy part. Most AI-generated meshes have holes, flipped normals,
non-manifold edges, or walls too thin to print. Protogen checks every mesh, shows you what's
wrong, fixes what it can, and keeps a version history so you can try a repair and back out
of it if it makes things worse.

### Built for iteration

- **Regenerate freely** — try another image, tweak generation settings, or rerun with multiple views
- **Repair without fear** — every repair saves a new version, with undo and redo
- **See the state** — live job progress, a global queue indicator, and pass/fail validation at a glance

### Self-hosted, private, yours

- **Runs locally** — models run on your NVIDIA GPU, Apple Silicon, or CPU
- **Your files stay put** — uploads, meshes, and the SQLite database live in your data directory
- **Optional login** — single-user auth, or switch it off on a trusted network

---

## Features

### Images in

- **Upload** — drop in your own photos or renders
- **Generate from a prompt** — SDXL Turbo and SD Turbo by default, with any diffusers-compatible model configurable
- **Background removal** — automatic masking with RMBG-1.4
- **Mask editor** — brush, eraser, adjustable brush size, and bounding-box crop
- **Preprocessing preview** — see the 512×512 input the mesh model will get, with border padding control
- **Prompt control** — app-wide default system prompt with per-project overrides

### Mesh generation

- **Hunyuan3D-Shape-v2-1** — single-image or multi-view generation from 2–4 angles
- **Tunable generation** — steps, guidance scale, and other settings per run
- **Background job queue** — single-GPU worker with WebSocket progress and cancellation

### Viewing

- **Three.js viewer** — orbit, pan, and zoom, plus a fullscreen mode
- **Inspection overlays** — wireframe, normals, bounding box, and scale indicator
- **Mesh stats** — triangle and vertex counts, with mm ↔ inch toggle

### Validation

- **Printability checks** — watertightness, manifoldness, self-intersections, normal consistency, triangle count
- **Wall thickness heuristic** — flags walls likely too thin to print
- **Pass/fail badges** — results stored per version and shown next to the mesh

### Repair

- **One-step fixes** — remove non-manifold geometry, fill holes, fix normals
- **Remeshing** — isotropic and voxel remesh (pymeshlab), decimation, and scale enforcement
- **Version history** — every repair is a new version, with undo, redo, and delete

### Export

- **Four formats** — STL, OBJ, GLB, and 3MF
- **Real-world units** — choose mm or inches and normalize scale
- **Export preview** — format, units, scale, and estimated file size before you download
- **Sensible filenames** — `{project}-{image}-{version}.{ext}`

---

## Getting started

### Requirements

- Python 3.13 with [uv](https://docs.astral.sh/uv/), and Node.js 20+
- [`just`](https://github.com/casey/just) for the task recipes
- A GPU is strongly recommended: NVIDIA with 16 GB VRAM (plus the NVIDIA Container Toolkit for Docker), or Apple Silicon with 16 GB+ unified memory
- Disk space for the model weights, which download into `MODEL_PATH`

### Quick start

```bash
git clone https://github.com/brentonmallen1/protogen.git
cd protogen
cp .env.example .env     # set ADMIN_PASSWORD and SECRET_KEY, or AUTH_ENABLED=false
just setup-all           # deps, Hunyuan3D code, and model weights
just dev
```

Open http://localhost:5180 and sign in with the credentials from `.env`. The API runs on
http://localhost:8000. `DEVICE=auto` picks CUDA, then Apple Metal, then CPU.

### Docker and Unraid

`just build` and `just up-gpu` build and run the stack with Docker Compose, using the NVIDIA
override in `docker-compose.gpu.yml`, which is the intended route for Unraid. **The backend image
doesn't include the ML dependencies or Hunyuan3D yet**, so for now it serves the app but
can't run generation jobs. Images aren't published to a registry, and there's no Unraid
template yet. See [docs/deployment.md](docs/deployment.md) for volumes, ports, and GPU setup.

### Develop it

The backend uses uv with Python 3.13, the frontend uses npm and Vite.

```bash
just backend-dev        # API only, with reload
just frontend-dev       # Vite dev server only
just test               # backend tests
just lint               # ruff + eslint
```

Run `just` to list every recipe.

More detail: [configuration](docs/configuration.md) · [deployment](docs/deployment.md) · [API reference](docs/api.md)

---

## Architecture

| Layer | Technology |
|-------|------------|
| Backend | Python 3.13, FastAPI, SQLAlchemy, SQLite, WebSockets |
| Frontend | React 18, TypeScript, Vite, Three.js, Zustand |
| Models | Hunyuan3D-Shape-v2-1 (mesh), RMBG-1.4 (background), SDXL Turbo / SD Turbo (images) via PyTorch |
| Mesh processing | trimesh, pymeshlab |
| Deployment | Docker Compose, with an NVIDIA GPU override |

---

## Roadmap

- **Presets** — FDM, resin, CNC, and fast-preview profiles, plus your own
- **Mesh comparison** — side-by-side split view between versions
- **Measuring tools** — dimension anchoring, a scale editor, and a cross-section slicer
- **Polish** — retry handling, loading and empty states, keyboard shortcuts, mobile layout

Progress is tracked in [FEATURES.md](FEATURES.md).

---

## Contributing

Issues and pull requests are welcome. Run `just test` and `just lint` before opening a PR.

## License

No license has been chosen yet; all rights reserved. Model weights are covered by their own
licenses (Hunyuan3D, RMBG-1.4, and the Stable Diffusion models each have separate terms),
so check those before any commercial use.
