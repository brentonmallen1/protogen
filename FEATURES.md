# Protogen Feature Roadmap

This document tracks the implementation status of all features across rollout phases.

## Phase 1: Foundation
- [x] Project scaffolding (backend + frontend)
- [x] Database models (Project, Image, Mesh, MeshVersion, Preset, Job)
- [x] Auth middleware (optional via env)
- [x] Basic project CRUD endpoints
- [x] Image upload + storage
- [x] justfile + Docker Compose
- [x] Initialize git repository
- [x] Backend tests for core endpoints (18 tests)

## Phase 2: Background Removal
- [x] RMBG-1.4 service integration
- [x] User-triggered background removal (via mask editor)
- [x] Job queue implementation (SQLite-backed)
- [x] Worker executor (single-threaded GPU)
- [x] Mask preview endpoint
- [x] Mask editor UI (brush tool)
- [x] Mask editor UI (eraser tool)
- [x] Mask editor UI (brush size control)
- [x] Mask editor UI (bounding box crop)
- [x] Manual mask save endpoint
- [x] Jobs API for status polling

## Phase 3: Mesh Generation
- [x] Hunyuan3D-Shape-v2-1 service wrapper
- [x] WebSocket manager for progress updates
- [x] Job progress UI component
- [x] Basic mesh storage

## Phase 4: 3D Viewer
- [x] Three.js viewer component
- [x] Orbit/pan/zoom controls
- [x] Wireframe toggle
- [x] Normals visualization
- [x] Bounding box display
- [x] Scale indicator (for CNC/printing)

## Phase 5: Validation
- [x] trimesh integration
- [x] pymeshlab integration
- [x] Watertightness check
- [x] Manifoldness check
- [x] Self-intersection check
- [x] Face normals consistency check
- [x] Triangle count check
- [x] Minimum wall thickness heuristic
- [x] Validation result storage
- [x] ValidationPanel UI
- [x] Pass/fail badges

## Phase 6: Repair Pipeline
- [x] Remove non-manifold geometry
- [x] Fill holes
- [x] Fix normals
- [x] Isotropic remesh (requires pymeshlab)
- [x] Decimate
- [x] Enforce scale
- [x] Voxel remesh (requires pymeshlab)
- [x] Mesh versioning (save before repair)
- [x] Undo functionality
- [x] Redo functionality
- [x] RepairControls UI
- [x] Version history display

## Phase 7: Export
- [x] STL export
- [x] OBJ export
- [x] GLB export
- [x] 3MF export
- [x] Unit selection (mm/in)
- [x] Scale normalization
- [x] Export preview modal (format, units, scale, file size estimate)
- [x] Smart filenames ({project}-{image}-{version}.{ext})

## Phase 8: Presets
- [ ] System preset: 3D Print (FDM)
- [ ] System preset: 3D Print (Resin)
- [ ] System preset: CNC Aluminum
- [ ] System preset: Preview (Fast)
- [ ] User preset CRUD
- [ ] PresetManager UI
- [ ] Preset selection in generation flow

## Phase 9: Image Generation
- [x] SDXL service integration
- [x] Configurable model list via IMAGE_MODELS env var
- [x] Default models: SDXL + Flux Klein 4B (16GB VRAM friendly)
- [x] Model selection dropdown in settings
- [x] Lazy model loading with download progress notification
- [x] AddImageModal with upload/generate tabs
- [x] Generate image within project (512x512 for mesh gen)
- [x] Generated image management (prompt, params stored)
- [x] Progress tracking for image generation
- [x] ImageInfoModal for viewing image metadata
- [x] ImageGenerationConfigModal for settings
- [x] App-level default system prompt (configurable)
- [x] Project-level prompt override
- [x] System prompt UI with source indication

## Phase 10: Advanced Features
- [ ] Mesh comparison (2-way split view)
- [ ] Dimension anchoring (click edge → set measurement)
- [ ] Scale editor
- [ ] Cross-section slicer
- [ ] Cross-section plane controls
- [x] Multi-view mesh generation (2-4 images from different angles)
- [ ] Input image weighting

## Phase 11: Polish
- [ ] Error handling + retry logic
- [ ] Loading states (skeletons)
- [ ] Empty states
- [ ] Mobile-responsive layout
- [ ] Keyboard shortcuts
- [x] Toast notifications
- [x] Global job queue indicator (header)
- [x] Job cancellation

---

## Legend
- [x] Completed
- [ ] Not started
- [~] In progress (update to [x] when done)

## Backlog (User Feedback)
- [x] Generation config modal (steps, guidance scale, etc.)
- [x] Unit conversion toggle (mm ↔ inches)
- [x] Mesh stats display (polygon count, vertices)
- [x] Fullscreen viewer modal (100% viewport)
- [x] Delete mesh versions
- [x] Image preprocessing preview (512x512 with border padding control)

## Notes
- Update this file after completing each feature
- Reference this file in PRs to track progress
- Hunyuan3D preprocesses images to 512x512 - larger images provide no benefit
- Last updated: 2026-05-07 (Image preprocessing preview complete)
