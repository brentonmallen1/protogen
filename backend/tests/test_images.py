import io

from fastapi.testclient import TestClient
from PIL import Image as PILImage


def create_test_image() -> bytes:
    img = PILImage.new("RGB", (100, 100), color="red")
    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    buffer.seek(0)
    return buffer.read()


def test_upload_image(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "Image Test"})
    project_id = create_resp.json()["id"]

    image_data = create_test_image()
    response = client.post(
        f"/api/projects/{project_id}/images/upload",
        files=[("files", ("test.png", image_data, "image/png"))],
    )
    assert response.status_code == 201
    data = response.json()
    assert len(data) == 1
    assert data[0]["type"] == "uploaded"
    assert data[0]["is_selected"] is True
    assert data[0]["project_id"] == project_id


def test_upload_multiple_images(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "Multi Image"})
    project_id = create_resp.json()["id"]

    image_data = create_test_image()
    response = client.post(
        f"/api/projects/{project_id}/images/upload",
        files=[
            ("files", ("test1.png", image_data, "image/png")),
            ("files", ("test2.png", image_data, "image/png")),
        ],
    )
    assert response.status_code == 201
    data = response.json()
    assert len(data) == 2


def test_upload_to_nonexistent_project(client: TestClient):
    image_data = create_test_image()
    response = client.post(
        "/api/projects/99999/images/upload",
        files=[("files", ("test.png", image_data, "image/png"))],
    )
    assert response.status_code == 404


def test_get_image(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "Get Image Test"})
    project_id = create_resp.json()["id"]

    image_data = create_test_image()
    upload_resp = client.post(
        f"/api/projects/{project_id}/images/upload",
        files=[("files", ("test.png", image_data, "image/png"))],
    )
    image_id = upload_resp.json()[0]["id"]

    response = client.get(f"/api/images/{image_id}")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == image_id


def test_toggle_image_selection(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "Toggle Test"})
    project_id = create_resp.json()["id"]

    image_data = create_test_image()
    upload_resp = client.post(
        f"/api/projects/{project_id}/images/upload",
        files=[("files", ("test.png", image_data, "image/png"))],
    )
    image_id = upload_resp.json()[0]["id"]

    response = client.patch(
        f"/api/images/{image_id}/select",
        json={"is_selected": False},
    )
    assert response.status_code == 200
    assert response.json()["is_selected"] is False

    response = client.patch(
        f"/api/images/{image_id}/select",
        json={"is_selected": True},
    )
    assert response.status_code == 200
    assert response.json()["is_selected"] is True


def test_delete_image(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "Delete Image Test"})
    project_id = create_resp.json()["id"]

    image_data = create_test_image()
    upload_resp = client.post(
        f"/api/projects/{project_id}/images/upload",
        files=[("files", ("test.png", image_data, "image/png"))],
    )
    image_id = upload_resp.json()[0]["id"]

    response = client.delete(f"/api/images/{image_id}")
    assert response.status_code == 204

    get_resp = client.get(f"/api/images/{image_id}")
    assert get_resp.status_code == 404


def test_project_includes_images(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "With Images"})
    project_id = create_resp.json()["id"]

    image_data = create_test_image()
    client.post(
        f"/api/projects/{project_id}/images/upload",
        files=[("files", ("test.png", image_data, "image/png"))],
    )

    response = client.get(f"/api/projects/{project_id}")
    assert response.status_code == 200
    data = response.json()
    assert data["image_count"] == 1
    assert len(data["images"]) == 1
