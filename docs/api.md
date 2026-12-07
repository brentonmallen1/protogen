# API reference

The HTTP and WebSocket endpoints the backend exposes. Back to the [README](../README.md).

When auth is on, send `Authorization: Bearer <token>` from `POST /api/auth/login`. FastAPI's
interactive docs are at http://localhost:8000/docs.

Long-running work (generation, validation, repair, mask regeneration) returns a job. Poll
`/api/jobs/{id}` or subscribe to `/ws/jobs/{id}` for progress.

## System

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| GET | `/api/info` | API version and config |

## Auth

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/login` | Exchange username and password for a JWT |

## Projects

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/projects` | List projects |
| POST | `/api/projects` | Create a project |
| GET | `/api/projects/{project_id}` | Project with images and meshes |
| PATCH | `/api/projects/{project_id}` | Update a project |
| DELETE | `/api/projects/{project_id}` | Delete a project |

## Images

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/projects/{project_id}/images/upload` | Upload images |
| POST | `/api/projects/{project_id}/images/generate` | Generate an image from a prompt (job) |
| GET | `/api/image-models` | Configured image generation models |
| GET | `/api/images` | List images |
| GET | `/api/images/{image_id}` | Image metadata |
| GET | `/api/images/{image_id}/file` | Original image file |
| GET | `/api/images/{image_id}/mask` | Mask image |
| GET | `/api/images/{image_id}/masked` | Image with the mask applied |
| POST | `/api/images/{image_id}/preprocess-preview` | Preview the 512×512 mesh-model input |
| PUT | `/api/images/{image_id}/mask` | Save a hand-edited mask |
| POST | `/api/images/{image_id}/regenerate-mask` | Rerun background removal (job) |
| PATCH | `/api/images/{image_id}/select` | Toggle whether the image is used for generation |
| DELETE | `/api/images/{image_id}` | Delete an image |

## Meshes

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/projects/{project_id}/meshes/generate` | Generate a mesh from selected images (job) |
| GET | `/api/meshes` | List meshes |
| GET | `/api/meshes/{mesh_id}` | Mesh metadata |
| GET | `/api/meshes/{mesh_id}/file` | Current mesh file |
| GET | `/api/meshes/{mesh_id}/versions` | Version history |
| GET | `/api/meshes/{mesh_id}/versions/{version}/file` | A specific version's file |
| POST | `/api/meshes/{mesh_id}/validate` | Run validation (job) |
| GET | `/api/meshes/{mesh_id}/validation` | Latest validation results |
| POST | `/api/meshes/{mesh_id}/repair` | Run repair operations (job) |
| POST | `/api/meshes/{mesh_id}/undo` | Step back one version |
| POST | `/api/meshes/{mesh_id}/redo` | Step forward one version |
| GET | `/api/meshes/{mesh_id}/export/preview` | Export size and scale preview |
| POST | `/api/meshes/{mesh_id}/export` | Download as STL, OBJ, GLB, or 3MF |
| DELETE | `/api/meshes/{mesh_id}` | Delete a mesh |

## Jobs

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/jobs` | List jobs |
| GET | `/api/jobs/{job_id}` | Job status |
| POST | `/api/jobs/{job_id}/cancel` | Cancel a job |
| WS | `/ws/jobs/{job_id}` | Live progress for a job |
