"""Tests for mesh repair operations."""

import tempfile
from pathlib import Path

import numpy as np
import pytest
import trimesh

from app.services.repair import RepairConfig, RepairService, is_pymeshlab_available


@pytest.fixture
def settings():
    """Mock settings for repair service."""
    from app.config import get_settings
    return get_settings()


@pytest.fixture
def repair_service(settings):
    """Create a repair service instance."""
    RepairService._instance = None
    return RepairService.get_instance(settings)


@pytest.fixture
def simple_cube_glb(tmp_path: Path) -> Path:
    """Create a simple cube mesh as GLB for testing."""
    mesh = trimesh.creation.box(extents=[10, 10, 10])
    glb_path = tmp_path / "cube.glb"
    mesh.export(str(glb_path), file_type="glb")
    return glb_path


@pytest.fixture
def high_poly_sphere_glb(tmp_path: Path) -> Path:
    """Create a high-poly sphere for decimation testing."""
    mesh = trimesh.creation.icosphere(subdivisions=4, radius=5)
    glb_path = tmp_path / "sphere.glb"
    mesh.export(str(glb_path), file_type="glb")
    return glb_path


@pytest.fixture
def non_manifold_mesh_glb(tmp_path: Path) -> Path:
    """Create a mesh with non-manifold geometry for repair testing."""
    cube = trimesh.creation.box(extents=[10, 10, 10])
    extra_tri = trimesh.Trimesh(
        vertices=[[0, 0, 5], [5, 0, 5], [2.5, 5, 10]],
        faces=[[0, 1, 2]],
    )
    combined = trimesh.util.concatenate([cube, extra_tri])
    glb_path = tmp_path / "non_manifold.glb"
    combined.export(str(glb_path), file_type="glb")
    return glb_path


@pytest.fixture
def output_path(tmp_path: Path) -> Path:
    """Output path for repaired meshes."""
    return tmp_path / "output.glb"


class TestRepairServiceBasics:
    """Test basic repair service functionality."""

    def test_singleton_instance(self, settings):
        """Repair service should be a singleton."""
        RepairService._instance = None
        service1 = RepairService.get_instance(settings)
        service2 = RepairService.get_instance(settings)
        assert service1 is service2

    def test_pymeshlab_availability_check(self):
        """Should detect pymeshlab availability."""
        result = is_pymeshlab_available()
        assert isinstance(result, bool)


class TestFillHoles:
    """Test hole filling operation."""

    @pytest.mark.asyncio
    async def test_fill_holes_on_valid_mesh(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Fill holes should work on a valid closed mesh."""
        config = RepairConfig(fill_holes=True)
        result = await repair_service.repair_mesh(simple_cube_glb, output_path, config)

        assert output_path.exists()
        assert "fill_holes" in result["operations_applied"]
        assert result["output_faces"] > 0


class TestFixNormals:
    """Test normal fixing operation."""

    @pytest.mark.asyncio
    async def test_fix_normals(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Fix normals should complete successfully."""
        config = RepairConfig(fix_normals=True)
        result = await repair_service.repair_mesh(simple_cube_glb, output_path, config)

        assert output_path.exists()
        assert "fix_normals" in result["operations_applied"]

        repaired = trimesh.load(str(output_path), force="mesh")
        assert repaired.is_winding_consistent


class TestRemoveNonManifold:
    """Test non-manifold geometry removal."""

    @pytest.mark.asyncio
    async def test_remove_non_manifold_on_valid_mesh(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Should not damage a valid manifold mesh."""
        config = RepairConfig(remove_non_manifold=True)
        result = await repair_service.repair_mesh(simple_cube_glb, output_path, config)

        assert output_path.exists()
        assert "remove_non_manifold" in result["operations_applied"]
        assert result["output_faces"] == result["input_faces"]

    @pytest.mark.asyncio
    async def test_remove_non_manifold_repairs_issues(
        self, repair_service: RepairService, non_manifold_mesh_glb: Path, output_path: Path
    ):
        """Should repair non-manifold geometry."""
        config = RepairConfig(remove_non_manifold=True)
        result = await repair_service.repair_mesh(non_manifold_mesh_glb, output_path, config)

        assert output_path.exists()
        assert "remove_non_manifold" in result["operations_applied"]


class TestDecimate:
    """Test mesh decimation."""

    @pytest.mark.asyncio
    async def test_decimate_reduces_faces(
        self, repair_service: RepairService, high_poly_sphere_glb: Path, output_path: Path
    ):
        """Decimation should reduce face count."""
        original = trimesh.load(str(high_poly_sphere_glb), force="mesh")
        original_faces = len(original.faces)

        target_faces = original_faces // 4
        config = RepairConfig(decimate=True, target_face_count=target_faces)
        result = await repair_service.repair_mesh(high_poly_sphere_glb, output_path, config)

        assert output_path.exists()
        assert "decimate" in result["operations_applied"]
        assert result["output_faces"] <= target_faces + 100
        assert result["output_faces"] < result["input_faces"]

    @pytest.mark.asyncio
    async def test_decimate_default_halves_faces(
        self, repair_service: RepairService, high_poly_sphere_glb: Path, output_path: Path
    ):
        """Decimation without target should halve face count."""
        original = trimesh.load(str(high_poly_sphere_glb), force="mesh")
        original_faces = len(original.faces)

        config = RepairConfig(decimate=True)
        result = await repair_service.repair_mesh(high_poly_sphere_glb, output_path, config)

        assert output_path.exists()
        assert result["output_faces"] <= (original_faces // 2) + 100


class TestEnforceScale:
    """Test scale enforcement."""

    @pytest.mark.asyncio
    async def test_enforce_scale_resizes_mesh(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Should scale mesh to target bounding box size."""
        target_size = 50.0
        config = RepairConfig(enforce_scale=True, target_bbox_mm=target_size)
        result = await repair_service.repair_mesh(simple_cube_glb, output_path, config)

        assert output_path.exists()
        assert "enforce_scale" in result["operations_applied"]

        repaired = trimesh.load(str(output_path), force="mesh")
        bounds = repaired.bounds
        size = bounds[1] - bounds[0]
        max_dim = max(size)
        assert abs(max_dim - target_size) < 0.01


class TestIsotropicRemesh:
    """Test isotropic remeshing (requires pymeshlab)."""

    @pytest.mark.asyncio
    async def test_isotropic_remesh(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Isotropic remesh should produce uniform triangles."""
        if not repair_service.pymeshlab_available:
            pytest.skip("pymeshlab not available")

        config = RepairConfig(isotropic_remesh=True, target_edge_length=1.0)
        result = await repair_service.repair_mesh(simple_cube_glb, output_path, config)

        assert output_path.exists()
        assert "isotropic_remesh" in result["operations_applied"]

    @pytest.mark.asyncio
    async def test_isotropic_remesh_requires_pymeshlab(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Should raise error if pymeshlab not available."""
        if repair_service.pymeshlab_available:
            pytest.skip("pymeshlab is available")

        config = RepairConfig(isotropic_remesh=True)
        with pytest.raises(RuntimeError, match="pymeshlab"):
            await repair_service.repair_mesh(simple_cube_glb, output_path, config)


class TestVoxelRemesh:
    """Test voxel remeshing (requires pymeshlab)."""

    @pytest.mark.asyncio
    async def test_voxel_remesh(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Voxel remesh should create watertight mesh."""
        if not repair_service.pymeshlab_available:
            pytest.skip("pymeshlab not available")

        config = RepairConfig(voxel_remesh=True, voxel_size=1.0)
        result = await repair_service.repair_mesh(simple_cube_glb, output_path, config)

        assert output_path.exists()
        assert "voxel_remesh" in result["operations_applied"]

    @pytest.mark.asyncio
    async def test_voxel_remesh_requires_pymeshlab(
        self, repair_service: RepairService, simple_cube_glb: Path, output_path: Path
    ):
        """Should raise error if pymeshlab not available."""
        if repair_service.pymeshlab_available:
            pytest.skip("pymeshlab is available")

        config = RepairConfig(voxel_remesh=True)
        with pytest.raises(RuntimeError, match="pymeshlab"):
            await repair_service.repair_mesh(simple_cube_glb, output_path, config)


class TestCombinedOperations:
    """Test multiple repair operations together."""

    @pytest.mark.asyncio
    async def test_combined_repair_operations(
        self, repair_service: RepairService, high_poly_sphere_glb: Path, output_path: Path
    ):
        """Multiple operations should work together."""
        config = RepairConfig(
            fill_holes=True,
            fix_normals=True,
            decimate=True,
            target_face_count=500,
            enforce_scale=True,
            target_bbox_mm=25.0,
        )
        result = await repair_service.repair_mesh(high_poly_sphere_glb, output_path, config)

        assert output_path.exists()
        assert "fill_holes" in result["operations_applied"]
        assert "fix_normals" in result["operations_applied"]
        assert "decimate" in result["operations_applied"]
        assert "enforce_scale" in result["operations_applied"]
        assert result["output_faces"] <= 600

        repaired = trimesh.load(str(output_path), force="mesh")
        bounds = repaired.bounds
        size = bounds[1] - bounds[0]
        assert max(size) < 26.0
