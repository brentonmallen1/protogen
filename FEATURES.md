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
- [ ] RMBG-1.4 service integration
- [ ] Auto-mask on upload (job queue)
- [ ] Mask preview endpoint
- [ ] Mask editor UI (brush tool)
- [ ] Mask editor UI (eraser tool)
- [ ] Mask editor UI (brush size control)
- [ ] Mask editor UI (bounding box crop)
- [ ] Manual mask save endpoint

## Phase 3: Mesh Generation
- [ ] Hunyuan3D-Shape-v2-1 service wrapper
- [ ] Job queue implementation (SQLite-backed)
- [ ] Worker executor (single-threaded GPU)
- [ ] WebSocket manager for progress updates
- [ ] Job progress UI component
- [ ] Basic mesh storage

## Phase 4: 3D Viewer
- [ ] Three.js viewer component
- [ ] Orbit/pan/zoom controls
- [ ] Wireframe toggle
- [ ] Normals visualization
- [ ] Bounding box display
- [ ] Scale indicator (for CNC/printing)

## Phase 5: Validation
- [ ] trimesh integration
- [ ] pymeshlab integration
- [ ] Watertightness check
- [ ] Manifoldness check
- [ ] Self-intersection check
- [ ] Face normals consistency check
- [ ] Triangle count check
- [ ] Minimum wall thickness heuristic
- [ ] Validation result storage
- [ ] ValidationPanel UI
- [ ] Pass/fail badges

## Phase 6: Repair Pipeline
- [ ] Remove non-manifold edges
- [ ] Fill holes
- [ ] Isotropic remesh
- [ ] Decimate
- [ ] Enforce scale
- [ ] Optional voxel remesh
- [ ] Mesh versioning (save before repair)
- [ ] Undo functionality
- [ ] Redo functionality
- [ ] RepairControls UI
- [ ] Version history display

## Phase 7: Export
- [ ] STL export
- [ ] OBJ export
- [ ] GLB export
- [ ] Unit selection (mm/in)
- [ ] Scale normalization

## Phase 8: Presets
- [ ] System preset: 3D Print (FDM)
- [ ] System preset: 3D Print (Resin)
- [ ] System preset: CNC Aluminum
- [ ] System preset: Preview (Fast)
- [ ] User preset CRUD
- [ ] PresetManager UI
- [ ] Preset selection in generation flow

## Phase 9: Image Generation
- [ ] SDXL service integration
- [ ] NewProjectModal with prompt input
- [ ] Generate image within project
- [ ] Generated image management
- [ ] Progress tracking for image generation

## Phase 10: Advanced Features
- [ ] Mesh comparison (2-way split view)
- [ ] Dimension anchoring (click edge → set measurement)
- [ ] Scale editor
- [ ] Cross-section slicer
- [ ] Cross-section plane controls
- [ ] Input image weighting

## Phase 11: Polish
- [ ] Error handling + retry logic
- [ ] Loading states (skeletons)
- [ ] Empty states
- [ ] Mobile-responsive layout
- [ ] Keyboard shortcuts
- [ ] Toast notifications

---

## Legend
- [x] Completed
- [ ] Not started
- [~] In progress (update to [x] when done)

## Notes
- Update this file after completing each feature
- Reference this file in PRs to track progress
- Last updated: 2026-05-03 (Phase 1 complete)
