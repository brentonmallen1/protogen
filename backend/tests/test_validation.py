"""Tests for mesh validation service."""

from pathlib import Path

import numpy as np
import pytest
import trimesh

from app.services.validation import ValidationService


@pytest.fixture
def settings():
    """Mock settings for validation service."""
    from app.config import get_settings
    return get_settings()


@pytest.fixture
def validation_service(settings):
    """Create a validation service instance."""
    ValidationService._instance = None
    return ValidationService.get_instance(settings)


@pytest.fixture
def watertight_cube_glb(tmp_path: Path) -> Path:
    """Create a watertight cube mesh."""
    mesh = trimesh.creation.box(extents=[10, 10, 10])
    glb_path = tmp_path / "cube.glb"
    mesh.export(str(glb_path), file_type="glb")
    return glb_path


@pytest.fixture
def open_mesh_glb(tmp_path: Path) -> Path:
    """Create a mesh with holes (not watertight)."""
    mesh = trimesh.creation.box(extents=[10, 10, 10])
    mesh.faces = mesh.faces[:-2]
    glb_path = tmp_path / "open.glb"
    mesh.export(str(glb_path), file_type="glb")
    return glb_path


@pytest.fixture
def high_poly_mesh_glb(tmp_path: Path) -> Path:
    """Create a mesh with many triangles."""
    mesh = trimesh.creation.icosphere(subdivisions=6, radius=5)
    glb_path = tmp_path / "highpoly.glb"
    mesh.export(str(glb_path), file_type="glb")
    return glb_path


class TestValidationServiceBasics:
    """Test basic validation service functionality."""

    def test_singleton_instance(self, settings):
        """Validation service should be a singleton."""
        ValidationService._instance = None
        service1 = ValidationService.get_instance(settings)
        service2 = ValidationService.get_instance(settings)
        assert service1 is service2


class TestWatertightCheck:
    """Test watertight mesh validation."""

    @pytest.mark.asyncio
    async def test_watertight_mesh_passes(
        self, validation_service: ValidationService, watertight_cube_glb: Path
    ):
        """Watertight mesh should pass validation."""
        result = await validation_service.validate_mesh(watertight_cube_glb)

        assert result["passed"] is True
        assert result["checks"]["watertight"]["status"] == "pass"
        assert result["checks"]["watertight"]["value"] is True

    @pytest.mark.asyncio
    async def test_open_mesh_fails_watertight(
        self, validation_service: ValidationService, open_mesh_glb: Path
    ):
        """Open mesh should fail watertight check."""
        result = await validation_service.validate_mesh(open_mesh_glb)

        assert result["checks"]["watertight"]["status"] == "fail"
        assert result["checks"]["watertight"]["value"] is False


class TestManifoldCheck:
    """Test manifold geometry validation."""

    @pytest.mark.asyncio
    async def test_manifold_mesh_passes(
        self, validation_service: ValidationService, watertight_cube_glb: Path
    ):
        """Manifold mesh should pass validation."""
        result = await validation_service.validate_mesh(watertight_cube_glb)

        assert result["checks"]["manifold"]["status"] == "pass"
        assert result["checks"]["manifold"]["value"] is True


class TestNormalsCheck:
    """Test normal consistency validation."""

    @pytest.mark.asyncio
    async def test_consistent_normals_pass(
        self, validation_service: ValidationService, watertight_cube_glb: Path
    ):
        """Mesh with consistent normals should pass."""
        result = await validation_service.validate_mesh(watertight_cube_glb)

        assert result["checks"]["consistent_normals"]["status"] == "pass"
        assert result["checks"]["consistent_normals"]["value"] is True


class TestTriangleCountCheck:
    """Test triangle count validation."""

    @pytest.mark.asyncio
    async def test_low_poly_passes(
        self, validation_service: ValidationService, watertight_cube_glb: Path
    ):
        """Low poly mesh should pass triangle count check."""
        result = await validation_service.validate_mesh(watertight_cube_glb)

        assert result["checks"]["triangle_count"]["status"] == "pass"
        assert result["checks"]["triangle_count"]["value"] < 500_000

    @pytest.mark.asyncio
    async def test_high_poly_warns(
        self, validation_service: ValidationService, high_poly_mesh_glb: Path
    ):
        """High poly mesh should trigger warning if over limit."""
        result = await validation_service.validate_mesh(high_poly_mesh_glb)

        triangle_count = result["checks"]["triangle_count"]["value"]
        if triangle_count > 500_000:
            assert result["checks"]["triangle_count"]["status"] == "warn"
            assert "slicer" in result["checks"]["triangle_count"]["message"].lower()


class TestValidationStats:
    """Test validation statistics computation."""

    @pytest.mark.asyncio
    async def test_stats_computed(
        self, validation_service: ValidationService, watertight_cube_glb: Path
    ):
        """Validation should compute mesh statistics."""
        result = await validation_service.validate_mesh(watertight_cube_glb)

        stats = result["stats"]
        assert "vertices" in stats
        assert "faces" in stats
        assert "edges" in stats
        assert "volume_mm3" in stats
        assert "surface_area_mm2" in stats
        assert "bounding_box" in stats

        assert stats["vertices"] > 0
        assert stats["faces"] > 0
        assert stats["bounding_box"]["x"] == 10.0
        assert stats["bounding_box"]["y"] == 10.0
        assert stats["bounding_box"]["z"] == 10.0


class TestValidationResult:
    """Test overall validation result structure."""

    @pytest.mark.asyncio
    async def test_result_structure(
        self, validation_service: ValidationService, watertight_cube_glb: Path
    ):
        """Validation result should have expected structure."""
        result = await validation_service.validate_mesh(watertight_cube_glb)

        assert "version" in result
        assert "passed" in result
        assert "summary" in result
        assert "timestamp" in result
        assert "checks" in result
        assert "stats" in result

        assert isinstance(result["passed"], bool)
        assert isinstance(result["summary"], str)

    @pytest.mark.asyncio
    async def test_passing_mesh_summary(
        self, validation_service: ValidationService, watertight_cube_glb: Path
    ):
        """Passing mesh should have appropriate summary."""
        result = await validation_service.validate_mesh(watertight_cube_glb)

        assert result["passed"] is True
        assert "printing" in result["summary"].lower()

    @pytest.mark.asyncio
    async def test_failing_mesh_summary(
        self, validation_service: ValidationService, open_mesh_glb: Path
    ):
        """Failing mesh should have appropriate summary."""
        result = await validation_service.validate_mesh(open_mesh_glb)

        assert result["passed"] is False
        assert "issue" in result["summary"].lower() or "attention" in result["summary"].lower()
