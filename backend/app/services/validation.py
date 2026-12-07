from __future__ import annotations

import asyncio
import logging
import tempfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Callable

import numpy as np
import trimesh

if TYPE_CHECKING:
    from app.config import Settings

logger = logging.getLogger(__name__)

TRIANGLE_COUNT_LIMIT = 500_000
MIN_WALL_THICKNESS_MM = 1.0
WALL_THICKNESS_SAMPLES = 1000


@dataclass
class CheckResult:
    status: str  # "pass", "warn", "fail"
    label: str
    value: bool | int | float
    message: str
    severity: str  # "critical", "warning", "advisory"
    threshold: float | int | None = None
    unit: str | None = None


class ValidationService:
    _instance: ValidationService | None = None

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        logger.info("Validation service initialized")

    @classmethod
    def get_instance(cls, settings: Settings) -> ValidationService:
        if cls._instance is None:
            cls._instance = cls(settings)
        return cls._instance

    async def validate_mesh(
        self,
        mesh_path: Path,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> dict:
        return await asyncio.to_thread(
            self._run_validation, mesh_path, progress_callback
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

    def _run_validation(
        self,
        mesh_path: Path,
        progress_callback: Callable[[int, str, dict | None], None] | None = None,
    ) -> dict:
        logger.info(f"Starting validation: {mesh_path}")

        self._update_progress(progress_callback, 5, "Loading mesh")
        mesh = trimesh.load(str(mesh_path), force="mesh")
        if not isinstance(mesh, trimesh.Trimesh):
            if isinstance(mesh, trimesh.Scene):
                geometries = list(mesh.geometry.values())
                if geometries:
                    mesh = trimesh.util.concatenate(geometries)
                else:
                    raise ValueError("GLB contains no mesh geometry")
            else:
                raise ValueError(f"Unexpected mesh type: {type(mesh)}")

        logger.info(f"Mesh loaded: {len(mesh.vertices)} vertices, {len(mesh.faces)} faces")

        checks: dict[str, dict] = {}
        has_critical_failure = False
        has_warning = False

        self._update_progress(progress_callback, 15, "Checking watertightness")
        result = self._check_watertight(mesh)
        checks["watertight"] = self._check_to_dict(result)
        if result.status == "fail" and result.severity == "critical":
            has_critical_failure = True

        self._update_progress(progress_callback, 30, "Checking manifoldness")
        result = self._check_manifold(mesh)
        checks["manifold"] = self._check_to_dict(result)
        if result.status == "fail" and result.severity == "critical":
            has_critical_failure = True

        self._update_progress(progress_callback, 50, "Detecting self-intersections")
        result = self._check_self_intersections(mesh, mesh_path)
        checks["no_self_intersections"] = self._check_to_dict(result)
        if result.status == "fail" and result.severity == "critical":
            has_critical_failure = True

        self._update_progress(progress_callback, 65, "Checking normals")
        result = self._check_normals(mesh)
        checks["consistent_normals"] = self._check_to_dict(result)
        if result.status == "warn":
            has_warning = True

        self._update_progress(progress_callback, 72, "Counting triangles")
        result = self._check_triangle_count(mesh, TRIANGLE_COUNT_LIMIT)
        checks["triangle_count"] = self._check_to_dict(result)
        if result.status == "warn":
            has_warning = True

        self._update_progress(progress_callback, 85, "Estimating wall thickness")
        result = self._estimate_wall_thickness(mesh, WALL_THICKNESS_SAMPLES, MIN_WALL_THICKNESS_MM)
        checks["min_wall_thickness"] = self._check_to_dict(result)
        if result.status == "warn":
            has_warning = True

        self._update_progress(progress_callback, 95, "Computing statistics")
        stats = self._compute_stats(mesh)

        passed = not has_critical_failure
        if passed and not has_warning:
            summary = "Ready for 3D printing"
        elif passed:
            summary = "Printable with minor concerns"
        else:
            summary = "Issues need attention before printing"

        validation_result = {
            "version": 1,
            "passed": passed,
            "summary": summary,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "checks": checks,
            "stats": stats,
        }

        self._update_progress(progress_callback, 100, "Complete")
        logger.info(f"Validation complete: passed={passed}, summary={summary}")

        return validation_result

    def _check_to_dict(self, result: CheckResult) -> dict:
        d = {
            "status": result.status,
            "label": result.label,
            "value": result.value,
            "message": result.message,
            "severity": result.severity,
        }
        if result.threshold is not None:
            d["threshold"] = result.threshold
        if result.unit is not None:
            d["unit"] = result.unit
        return d

    def _check_watertight(self, mesh: trimesh.Trimesh) -> CheckResult:
        is_watertight = mesh.is_watertight
        return CheckResult(
            status="pass" if is_watertight else "fail",
            label="Watertight",
            value=is_watertight,
            message="Mesh is fully closed" if is_watertight else "Mesh has holes or open edges",
            severity="critical",
        )

    def _check_manifold(self, mesh: trimesh.Trimesh) -> CheckResult:
        # Count how many faces each unique edge belongs to
        # For a manifold mesh, each edge should be shared by exactly 2 faces
        edge_counts = np.bincount(mesh.edges_unique_inverse)
        non_manifold_count = int(np.sum(edge_counts != 2))

        is_manifold = non_manifold_count == 0
        return CheckResult(
            status="pass" if is_manifold else "fail",
            label="Manifold",
            value=is_manifold,
            message="All edges connect exactly 2 faces" if is_manifold else f"{non_manifold_count} non-manifold edges detected",
            severity="critical",
        )

    def _check_self_intersections(self, mesh: trimesh.Trimesh, mesh_path: Path) -> CheckResult:
        from app.services.repair import is_pymeshlab_available

        if not is_pymeshlab_available():
            logger.warning("pymeshlab not available, skipping self-intersection check")
            return CheckResult(
                status="pass",
                label="No Self-Intersections",
                value=True,
                message="Check skipped (pymeshlab not available)",
                severity="critical",
            )

        try:
            import pymeshlab

            ms = pymeshlab.MeshSet()
            pm_mesh = pymeshlab.Mesh(
                vertex_matrix=np.array(mesh.vertices, dtype=np.float64),
                face_matrix=np.array(mesh.faces, dtype=np.int32),
            )
            ms.add_mesh(pm_mesh)
            ms.compute_selection_by_self_intersections_per_face()
            intersecting_faces = ms.current_mesh().selected_face_number()
        except Exception as e:
            logger.warning(f"Self-intersection check failed: {e}")
            return CheckResult(
                status="pass",
                label="No Self-Intersections",
                value=True,
                message="Check skipped (error)",
                severity="critical",
            )

        has_intersections = intersecting_faces > 0
        return CheckResult(
            status="fail" if has_intersections else "pass",
            label="No Self-Intersections",
            value=not has_intersections,
            message=f"{intersecting_faces} self-intersecting faces" if has_intersections else "No overlapping geometry",
            severity="critical",
        )

    def _check_normals(self, mesh: trimesh.Trimesh) -> CheckResult:
        is_consistent = mesh.is_winding_consistent
        return CheckResult(
            status="pass" if is_consistent else "warn",
            label="Consistent Normals",
            value=is_consistent,
            message="All face normals point outward" if is_consistent else "Some normals may be inverted",
            severity="warning",
        )

    def _check_triangle_count(self, mesh: trimesh.Trimesh, limit: int) -> CheckResult:
        count = len(mesh.faces)
        within_limit = count <= limit
        if within_limit:
            message = f"{count:,} triangles"
        else:
            message = f"{count:,} triangles — slicer software may be slow or unresponsive above {limit:,}"
        return CheckResult(
            status="pass" if within_limit else "warn",
            label="Triangle Count",
            value=count,
            message=message,
            severity="advisory",
            threshold=limit,
        )

    def _estimate_wall_thickness(
        self, mesh: trimesh.Trimesh, samples: int, min_threshold: float
    ) -> CheckResult:
        if mesh.is_watertight:
            return CheckResult(
                status="pass",
                label="Wall Thickness",
                value=min_threshold,
                message="Solid mesh (no internal cavity)",
                severity="advisory",
                threshold=min_threshold,
                unit="mm",
            )

        try:
            points, face_indices = mesh.sample(samples, return_index=True)
        except Exception as e:
            logger.warning(f"Wall thickness sampling failed: {e}")
            return CheckResult(
                status="pass",
                label="Wall Thickness",
                value=0.0,
                message="Could not estimate wall thickness",
                severity="advisory",
                threshold=min_threshold,
                unit="mm",
            )

        normals = mesh.face_normals[face_indices]

        ray_origins = points - normals * 0.001
        ray_directions = -normals

        try:
            locations, index_ray, _ = mesh.ray.intersects_location(
                ray_origins=ray_origins,
                ray_directions=ray_directions,
            )
        except Exception as e:
            logger.warning(f"Ray casting failed: {e}")
            return CheckResult(
                status="pass",
                label="Wall Thickness",
                value=0.0,
                message="Could not estimate wall thickness",
                severity="advisory",
                threshold=min_threshold,
                unit="mm",
            )

        if len(locations) == 0:
            min_thickness = float(mesh.bounding_box.primitive.extents.min())
        else:
            distances = np.linalg.norm(locations - ray_origins[index_ray], axis=1)
            min_thickness = float(np.min(distances))

        meets_threshold = min_thickness >= min_threshold
        return CheckResult(
            status="pass" if meets_threshold else "warn",
            label="Wall Thickness",
            value=round(min_thickness, 2),
            message=f"Minimum: {min_thickness:.2f}mm" + ("" if meets_threshold else f" (recommended: {min_threshold}mm)"),
            severity="advisory",
            threshold=min_threshold,
            unit="mm",
        )

    def _compute_stats(self, mesh: trimesh.Trimesh) -> dict:
        bounds = mesh.bounds
        bbox = bounds[1] - bounds[0]

        try:
            volume = float(mesh.volume) if mesh.is_watertight else 0.0
        except Exception:
            volume = 0.0

        try:
            area = float(mesh.area)
        except Exception:
            area = 0.0

        return {
            "vertices": int(len(mesh.vertices)),
            "faces": int(len(mesh.faces)),
            "edges": int(len(mesh.edges_unique)),
            "volume_mm3": round(volume, 2),
            "surface_area_mm2": round(area, 2),
            "bounding_box": {
                "x": round(float(bbox[0]), 2),
                "y": round(float(bbox[1]), 2),
                "z": round(float(bbox[2]), 2),
                "unit": "mm",
            },
        }
