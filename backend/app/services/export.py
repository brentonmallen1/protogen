from __future__ import annotations

import logging
import re
import tempfile
from enum import Enum
from pathlib import Path
from typing import TYPE_CHECKING

import trimesh

if TYPE_CHECKING:
    from app.config import Settings

logger = logging.getLogger(__name__)


class ExportFormat(str, Enum):
    STL = "stl"
    OBJ = "obj"
    GLB = "glb"
    THREE_MF = "3mf"


class ExportUnit(str, Enum):
    MM = "mm"
    INCH = "inch"


MIME_TYPES = {
    ExportFormat.STL: "model/stl",
    ExportFormat.OBJ: "model/obj",
    ExportFormat.GLB: "model/gltf-binary",
    ExportFormat.THREE_MF: "model/3mf",
}

FILE_EXTENSIONS = {
    ExportFormat.STL: ".stl",
    ExportFormat.OBJ: ".obj",
    ExportFormat.GLB: ".glb",
    ExportFormat.THREE_MF: ".3mf",
}


def slugify(text: str) -> str:
    """Convert text to a safe filename component."""
    text = text.lower().strip()
    text = re.sub(r"[^\w\s-]", "", text)
    text = re.sub(r"[-\s]+", "-", text)
    return text[:50] or "mesh"


class ExportService:
    _instance: ExportService | None = None

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._export_dir = settings.data_path / "exports"
        self._export_dir.mkdir(parents=True, exist_ok=True)
        logger.info("Export service initialized")

    @classmethod
    def get_instance(cls, settings: Settings) -> ExportService:
        if cls._instance is None:
            cls._instance = cls(settings)
        return cls._instance

    def generate_filename(
        self,
        project_name: str,
        image_name: str | None,
        version: int,
        format: ExportFormat,
    ) -> str:
        """Generate a smart filename: {project}-{image}-v{version}.{ext}"""
        parts = [slugify(project_name)]

        if image_name:
            img_slug = slugify(Path(image_name).stem)
            if img_slug and img_slug != parts[0]:
                parts.append(img_slug)

        parts.append(f"v{version}")
        filename = "-".join(parts) + FILE_EXTENSIONS[format]
        return filename

    def export_mesh(
        self,
        input_path: Path,
        format: ExportFormat,
        unit: ExportUnit = ExportUnit.MM,
        scale: float = 1.0,
    ) -> tuple[Path, int]:
        """
        Export mesh to specified format with unit/scale conversion.

        Returns: (output_path, file_size_bytes)
        """
        logger.info(f"Exporting {input_path} to {format.value} (unit={unit.value}, scale={scale})")

        mesh = trimesh.load(str(input_path), force="mesh")
        if not isinstance(mesh, trimesh.Trimesh):
            if isinstance(mesh, trimesh.Scene):
                geometries = list(mesh.geometry.values())
                if geometries:
                    mesh = trimesh.util.concatenate(geometries)
                else:
                    raise ValueError("File contains no mesh geometry")
            else:
                raise ValueError(f"Unexpected mesh type: {type(mesh)}")

        if scale != 1.0:
            mesh.apply_scale(scale)
            logger.info(f"Applied scale factor: {scale}")

        if unit == ExportUnit.INCH:
            mesh.apply_scale(1 / 25.4)
            logger.info("Converted units from mm to inches")

        with tempfile.NamedTemporaryFile(
            suffix=FILE_EXTENSIONS[format],
            dir=self._export_dir,
            delete=False,
        ) as f:
            output_path = Path(f.name)

        if format == ExportFormat.STL:
            mesh.export(str(output_path), file_type="stl")
        elif format == ExportFormat.OBJ:
            mesh.export(str(output_path), file_type="obj")
        elif format == ExportFormat.GLB:
            mesh.export(str(output_path), file_type="glb")
        elif format == ExportFormat.THREE_MF:
            self._export_3mf(mesh, output_path)

        file_size = output_path.stat().st_size
        logger.info(f"Export complete: {output_path.name} ({file_size} bytes)")

        return output_path, file_size

    def _export_3mf(self, mesh: trimesh.Trimesh, output_path: Path) -> None:
        """Export mesh to 3MF format."""
        try:
            mesh.export(str(output_path), file_type="3mf")
        except Exception as e:
            logger.warning(f"Native 3MF export failed ({e}), using fallback")
            self._export_3mf_fallback(mesh, output_path)

    def _export_3mf_fallback(self, mesh: trimesh.Trimesh, output_path: Path) -> None:
        """Fallback 3MF export using zipfile structure."""
        import zipfile
        from xml.etree import ElementTree as ET

        ns = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
        ET.register_namespace("", ns)

        model = ET.Element(f"{{{ns}}}model", attrib={"unit": "millimeter"})
        resources = ET.SubElement(model, f"{{{ns}}}resources")
        obj = ET.SubElement(resources, f"{{{ns}}}object", attrib={"id": "1", "type": "model"})
        mesh_elem = ET.SubElement(obj, f"{{{ns}}}mesh")

        vertices_elem = ET.SubElement(mesh_elem, f"{{{ns}}}vertices")
        for v in mesh.vertices:
            ET.SubElement(
                vertices_elem,
                f"{{{ns}}}vertex",
                attrib={"x": f"{v[0]:.6f}", "y": f"{v[1]:.6f}", "z": f"{v[2]:.6f}"},
            )

        triangles_elem = ET.SubElement(mesh_elem, f"{{{ns}}}triangles")
        for f in mesh.faces:
            ET.SubElement(
                triangles_elem,
                f"{{{ns}}}triangle",
                attrib={"v1": str(f[0]), "v2": str(f[1]), "v3": str(f[2])},
            )

        build = ET.SubElement(model, f"{{{ns}}}build")
        ET.SubElement(build, f"{{{ns}}}item", attrib={"objectid": "1"})

        model_xml = ET.tostring(model, encoding="unicode", xml_declaration=True)

        content_types = """<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>"""

        rels = """<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>"""

        with zipfile.ZipFile(output_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("[Content_Types].xml", content_types)
            zf.writestr("_rels/.rels", rels)
            zf.writestr("3D/3dmodel.model", model_xml)

    def estimate_export_size(
        self,
        input_path: Path,
        format: ExportFormat,
    ) -> int:
        """Estimate file size for a given format without full export."""
        mesh = trimesh.load(str(input_path), force="mesh")
        if isinstance(mesh, trimesh.Scene):
            geometries = list(mesh.geometry.values())
            mesh = trimesh.util.concatenate(geometries) if geometries else None

        if mesh is None:
            return 0

        num_vertices = len(mesh.vertices)
        num_faces = len(mesh.faces)

        if format == ExportFormat.STL:
            return 84 + (num_faces * 50)
        elif format == ExportFormat.OBJ:
            return (num_vertices * 40) + (num_faces * 25)
        elif format == ExportFormat.GLB:
            return (num_vertices * 12) + (num_faces * 6) + 1000
        elif format == ExportFormat.THREE_MF:
            return (num_vertices * 50) + (num_faces * 30) + 500

        return 0

    def cleanup_export(self, export_path: Path) -> None:
        """Remove an exported file."""
        if export_path.exists() and export_path.parent == self._export_dir:
            export_path.unlink()
            logger.info(f"Cleaned up export: {export_path.name}")

    def get_mesh_stats(self, input_path: Path) -> dict:
        """Get mesh statistics for preview."""
        mesh = trimesh.load(str(input_path), force="mesh")
        if isinstance(mesh, trimesh.Scene):
            geometries = list(mesh.geometry.values())
            mesh = trimesh.util.concatenate(geometries) if geometries else None

        if mesh is None:
            return {}

        bounds = mesh.bounds
        size = bounds[1] - bounds[0]

        return {
            "vertices": len(mesh.vertices),
            "faces": len(mesh.faces),
            "bounds_mm": {
                "x": float(size[0] * 1000),
                "y": float(size[1] * 1000),
                "z": float(size[2] * 1000),
            },
            "volume_mm3": float(mesh.volume * 1e9) if mesh.is_watertight else None,
        }
