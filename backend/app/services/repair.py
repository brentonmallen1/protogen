from __future__ import annotations

import asyncio
import logging
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING, Callable

import numpy as np
import trimesh
import trimesh.repair
from pydantic import BaseModel

if TYPE_CHECKING:
    from app.config import Settings

logger = logging.getLogger(__name__)

_pymeshlab_available: bool | None = None


def is_pymeshlab_available() -> bool:
    """Check if pymeshlab is installed and has plugins loaded."""
    global _pymeshlab_available
    if _pymeshlab_available is not None:
        return _pymeshlab_available

    try:
        import pymeshlab
        pymeshlab.load_default_plugins()
        num_filters = len(pymeshlab.filter_list())
        _pymeshlab_available = num_filters > 0
        if _pymeshlab_available:
            logger.info(f"pymeshlab available with {num_filters} filters")
        else:
            logger.warning("pymeshlab installed but no filters available (plugins not loaded)")
    except ImportError:
        logger.warning("pymeshlab not installed")
        _pymeshlab_available = False
    except Exception as e:
        logger.warning(f"pymeshlab check failed: {e}")
        _pymeshlab_available = False

    return _pymeshlab_available


class RepairConfig(BaseModel):
    remove_non_manifold: bool = False
    fill_holes: bool = False
    fix_normals: bool = False
    isotropic_remesh: bool = False
    target_edge_length: float | None = None
    decimate: bool = False
    target_face_count: int | None = None
    enforce_scale: bool = False
    target_bbox_mm: float | None = None
    voxel_remesh: bool = False
    voxel_size: float | None = None


class RepairService:
    _instance: RepairService | None = None

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._pymeshlab_available = is_pymeshlab_available()
        logger.info(f"Repair service initialized (pymeshlab: {self._pymeshlab_available})")

    @classmethod
    def get_instance(cls, settings: Settings) -> RepairService:
        if cls._instance is None:
            cls._instance = cls(settings)
        return cls._instance

    @property
    def pymeshlab_available(self) -> bool:
        return self._pymeshlab_available

    async def repair_mesh(
        self,
        input_path: Path,
        output_path: Path,
        config: RepairConfig,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> dict:
        return await asyncio.to_thread(
            self._run_repair, input_path, output_path, config, progress_callback
        )

    def _update_progress(
        self,
        callback: Callable[[int, str, dict | None], None] | None,
        progress: int,
        stage: str,
        details: dict | None = None,
    ) -> None:
        if callback:
            callback(progress, stage, details)

    def _run_repair(
        self,
        input_path: Path,
        output_path: Path,
        config: RepairConfig,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> dict:
        logger.info(f"Starting repair: {input_path}")

        self._update_progress(progress_callback, 5, "Loading mesh")

        mesh = trimesh.load(str(input_path), force="mesh")
        if not isinstance(mesh, trimesh.Trimesh):
            if isinstance(mesh, trimesh.Scene):
                geometries = list(mesh.geometry.values())
                if geometries:
                    mesh = trimesh.util.concatenate(geometries)
                else:
                    raise ValueError("GLB contains no mesh geometry")
            else:
                raise ValueError(f"Unexpected mesh type: {type(mesh)}")

        input_faces = len(mesh.faces)
        input_vertices = len(mesh.vertices)

        operations_applied: list[str] = []
        geometry_warnings: list[str] = []
        progress_step = 10
        num_ops = sum([
            config.remove_non_manifold,
            config.fill_holes,
            config.fix_normals,
            config.isotropic_remesh,
            config.decimate,
            config.enforce_scale,
            config.voxel_remesh,
        ])
        progress_per_op = 70 // max(1, num_ops)

        # STEP 1: Remove broken/degenerate faces first (always, if non-manifold repair requested)
        if config.remove_non_manifold:
            self._update_progress(progress_callback, progress_step, "Removing broken faces")
            broken = trimesh.repair.broken_faces(mesh, color=None)
            if len(broken) > 0:
                mask = np.ones(len(mesh.faces), dtype=bool)
                mask[broken] = False
                mesh.update_faces(mask)
                mesh.remove_unreferenced_vertices()
                logger.info(f"Removed {len(broken)} broken/degenerate faces")

        # STEP 2: Fill holes FIRST to handle boundary artifacts
        # Boundary edges (edges with only 1 face) appear as non-manifold but are just holes
        if config.fill_holes:
            self._update_progress(progress_callback, progress_step, "Filling holes")
            faces_before = len(mesh.faces)
            trimesh.repair.fill_holes(mesh)
            faces_after = len(mesh.faces)
            operations_applied.append("fill_holes")
            progress_step += progress_per_op
            logger.info(f"Filled holes: {faces_before} -> {faces_after} faces")

        # STEP 3: Fix winding consistency before topology checks
        if config.fix_normals:
            self._update_progress(progress_callback, progress_step, "Fixing normals")
            trimesh.repair.fix_winding(mesh)
            trimesh.repair.fix_normals(mesh)
            operations_applied.append("fix_normals")
            progress_step += progress_per_op
            logger.info("Fixed normals and winding")

        # STEP 4: Conservative non-manifold repair (AFTER holes filled and winding fixed)
        if config.remove_non_manifold:
            self._update_progress(progress_callback, progress_step, "Fixing non-manifold geometry")
            faces_before_nm = len(mesh.faces)

            # Count how many faces each unique edge belongs to
            edge_counts = np.bincount(mesh.edges_unique_inverse)
            non_manifold_edge_indices = np.where(edge_counts != 2)[0]
            non_manifold_count = len(non_manifold_edge_indices)

            logger.info(f"Edge analysis: {len(mesh.edges_unique)} unique edges, {non_manifold_count} non-manifold")

            if non_manifold_count > 0:
                # Find which faces have non-manifold edges and count per face
                edge_is_non_manifold = np.isin(mesh.edges_unique_inverse, non_manifold_edge_indices)
                edge_is_non_manifold = edge_is_non_manifold.reshape(-1, 3)
                nm_edges_per_face = np.sum(edge_is_non_manifold, axis=1)

                # TIER 1: Only remove faces with ALL 3 edges non-manifold (isolated bad triangles)
                tier1_faces = nm_edges_per_face == 3
                tier1_count = int(np.sum(tier1_faces))

                if tier1_count > 0 and tier1_count < len(mesh.faces) * 0.5:
                    logger.info(f"Tier 1: Removing {tier1_count} isolated bad triangles (all 3 edges non-manifold)")
                    mesh.update_faces(~tier1_faces)
                    mesh.remove_unreferenced_vertices()

                    # Re-analyze after tier 1
                    edge_counts = np.bincount(mesh.edges_unique_inverse)
                    non_manifold_edge_indices = np.where(edge_counts != 2)[0]
                    non_manifold_count = len(non_manifold_edge_indices)

                # TIER 2: Try component splitting (non-destructive)
                if non_manifold_count > 0:
                    logger.info(f"Tier 2: Trying component split ({non_manifold_count} non-manifold edges remain)")
                    try:
                        components = mesh.split(only_watertight=False)
                        if len(components) > 1:
                            # Keep components with reasonable size (> 1% of original)
                            min_faces = max(100, input_faces * 0.01)
                            valid_components = [c for c in components if len(c.faces) >= min_faces]

                            if valid_components:
                                # Check which components are manifold
                                manifold_components = []
                                for c in valid_components:
                                    c_edge_counts = np.bincount(c.edges_unique_inverse)
                                    c_nm_count = int(np.sum(c_edge_counts != 2))
                                    if c_nm_count == 0:
                                        manifold_components.append(c)

                                if manifold_components:
                                    mesh = max(manifold_components, key=lambda m: len(m.faces))
                                    logger.info(f"Kept largest manifold component: {len(mesh.faces)} faces")
                                else:
                                    # No fully manifold components, keep largest valid one
                                    mesh = max(valid_components, key=lambda m: len(m.faces))
                                    logger.info(f"Kept largest component (still has issues): {len(mesh.faces)} faces")
                    except Exception as e:
                        logger.warning(f"Component split failed: {e}")

                    # Re-analyze after tier 2
                    edge_counts = np.bincount(mesh.edges_unique_inverse)
                    non_manifold_edge_indices = np.where(edge_counts != 2)[0]
                    non_manifold_count = len(non_manifold_edge_indices)

                # TIER 3: Remove faces with 2+ non-manifold edges (more conservative than before)
                if non_manifold_count > 0:
                    edge_is_non_manifold = np.isin(mesh.edges_unique_inverse, non_manifold_edge_indices)
                    edge_is_non_manifold = edge_is_non_manifold.reshape(-1, 3)
                    nm_edges_per_face = np.sum(edge_is_non_manifold, axis=1)

                    # Only faces with 2+ non-manifold edges (not just 1)
                    tier3_faces = nm_edges_per_face >= 2
                    tier3_count = int(np.sum(tier3_faces))

                    if tier3_count > 0 and tier3_count < len(mesh.faces) * 0.3:
                        logger.info(f"Tier 3: Removing {tier3_count} faces with 2+ non-manifold edges")
                        mesh.update_faces(~tier3_faces)
                        mesh.remove_unreferenced_vertices()
                    elif tier3_count > 0:
                        logger.warning(f"Tier 3: Too many faces affected ({tier3_count}/{len(mesh.faces)}), skipping removal")
                        geometry_warnings.append(f"Could not fully fix non-manifold geometry without significant loss")

            # Track geometry loss
            faces_after_nm = len(mesh.faces)
            loss_pct = (1 - faces_after_nm / faces_before_nm) * 100 if faces_before_nm > 0 else 0
            logger.info(f"Non-manifold repair: {faces_before_nm} -> {faces_after_nm} faces ({loss_pct:.1f}% removed)")

            if loss_pct > 20:
                geometry_warnings.append(f"Non-manifold repair removed {loss_pct:.0f}% of geometry")

            operations_applied.append("remove_non_manifold")
            progress_step += progress_per_op

        if config.isotropic_remesh:
            if not self._pymeshlab_available:
                raise RuntimeError("Isotropic remesh requires pymeshlab (not available on this system)")
            self._update_progress(progress_callback, progress_step, "Isotropic remeshing")
            mesh = self._pymeshlab_isotropic_remesh(mesh, config.target_edge_length)
            operations_applied.append("isotropic_remesh")
            progress_step += progress_per_op

        if config.decimate:
            self._update_progress(progress_callback, progress_step, "Decimating mesh")
            target_faces = config.target_face_count
            if target_faces is None:
                target_faces = len(mesh.faces) // 2
            if target_faces < len(mesh.faces):
                mesh = mesh.simplify_quadric_decimation(face_count=target_faces)
                logger.info(f"Decimated to {len(mesh.faces)} faces (target: {target_faces})")
            operations_applied.append("decimate")
            progress_step += progress_per_op

        if config.enforce_scale:
            self._update_progress(progress_callback, progress_step, "Enforcing scale")
            target_size = config.target_bbox_mm
            if target_size is not None:
                bounds = mesh.bounds
                current_size = bounds[1] - bounds[0]
                current_max = max(current_size)
                if current_max > 0:
                    scale_factor = target_size / current_max
                    mesh.apply_scale(scale_factor)
                    logger.info(f"Scaled mesh by factor {scale_factor:.4f}")
            operations_applied.append("enforce_scale")
            progress_step += progress_per_op

        if config.voxel_remesh:
            if not self._pymeshlab_available:
                raise RuntimeError("Voxel remesh requires pymeshlab (not available on this system)")
            self._update_progress(progress_callback, progress_step, "Voxel remeshing")
            mesh = self._pymeshlab_voxel_remesh(mesh, config.voxel_size)
            operations_applied.append("voxel_remesh")
            progress_step += progress_per_op

        self._update_progress(progress_callback, 85, "Saving repaired mesh")

        output_path.parent.mkdir(parents=True, exist_ok=True)
        mesh.export(str(output_path), file_type="glb")

        self._update_progress(progress_callback, 100, "Complete")

        # Track overall geometry loss
        total_loss_pct = (1 - len(mesh.faces) / input_faces) * 100 if input_faces > 0 else 0
        if total_loss_pct > 30:
            geometry_warnings.append(f"Total geometry loss: {total_loss_pct:.0f}% of faces removed")

        result = {
            "operations_applied": operations_applied,
            "input_faces": input_faces,
            "output_faces": len(mesh.faces),
            "input_vertices": input_vertices,
            "output_vertices": len(mesh.vertices),
            "geometry_warnings": geometry_warnings if geometry_warnings else None,
        }

        logger.info(f"Repair complete: {operations_applied}")
        if geometry_warnings:
            logger.warning(f"Geometry warnings: {geometry_warnings}")
        return result

    def _pymeshlab_isotropic_remesh(
        self, mesh: trimesh.Trimesh, target_edge_length: float | None
    ) -> trimesh.Trimesh:
        """Run isotropic remeshing via pymeshlab."""
        import pymeshlab

        ms = pymeshlab.MeshSet()
        pm_mesh = pymeshlab.Mesh(
            vertex_matrix=np.array(mesh.vertices, dtype=np.float64),
            face_matrix=np.array(mesh.faces, dtype=np.int32),
        )
        ms.add_mesh(pm_mesh)

        if target_edge_length is None:
            bbox = ms.current_mesh().bounding_box()
            target_edge_length = bbox.diagonal() / 100.0

        ms.meshing_isotropic_explicit_remeshing(
            targetlen=pymeshlab.AbsoluteValue(target_edge_length),
            iterations=3,
        )

        with tempfile.NamedTemporaryFile(suffix=".obj", delete=False) as f:
            temp_path = Path(f.name)

        try:
            ms.save_current_mesh(str(temp_path))
            result = trimesh.load(str(temp_path), force="mesh")
            if isinstance(result, trimesh.Scene):
                geometries = list(result.geometry.values())
                result = trimesh.util.concatenate(geometries) if geometries else mesh
            logger.info(f"Isotropic remesh: {len(mesh.faces)} -> {len(result.faces)} faces")
            return result
        finally:
            temp_path.unlink(missing_ok=True)

    def _pymeshlab_voxel_remesh(
        self, mesh: trimesh.Trimesh, voxel_size: float | None
    ) -> trimesh.Trimesh:
        """Run voxel remeshing via pymeshlab."""
        import pymeshlab

        ms = pymeshlab.MeshSet()
        pm_mesh = pymeshlab.Mesh(
            vertex_matrix=np.array(mesh.vertices, dtype=np.float64),
            face_matrix=np.array(mesh.faces, dtype=np.int32),
        )
        ms.add_mesh(pm_mesh)

        if voxel_size is None:
            bbox = ms.current_mesh().bounding_box()
            voxel_size = bbox.diagonal() / 50.0

        ms.generate_resampled_uniform_mesh(
            cellsize=pymeshlab.AbsoluteValue(voxel_size)
        )

        with tempfile.NamedTemporaryFile(suffix=".obj", delete=False) as f:
            temp_path = Path(f.name)

        try:
            ms.save_current_mesh(str(temp_path))
            result = trimesh.load(str(temp_path), force="mesh")
            if isinstance(result, trimesh.Scene):
                geometries = list(result.geometry.values())
                result = trimesh.util.concatenate(geometries) if geometries else mesh
            logger.info(f"Voxel remesh: {len(mesh.faces)} -> {len(result.faces)} faces")
            return result
        finally:
            temp_path.unlink(missing_ok=True)
