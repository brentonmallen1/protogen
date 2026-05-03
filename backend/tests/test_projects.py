from fastapi.testclient import TestClient


def test_list_projects_empty(client: TestClient):
    response = client.get("/api/projects")
    assert response.status_code == 200
    assert response.json() == []


def test_create_project(client: TestClient):
    response = client.post(
        "/api/projects",
        json={"name": "Test Project", "description": "A test project"},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Test Project"
    assert data["description"] == "A test project"
    assert data["id"] is not None
    assert data["image_count"] == 0
    assert data["mesh_count"] == 0


def test_create_project_minimal(client: TestClient):
    response = client.post("/api/projects", json={"name": "Minimal"})
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Minimal"
    assert data["description"] is None


def test_get_project(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "Get Test"})
    project_id = create_resp.json()["id"]

    response = client.get(f"/api/projects/{project_id}")
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Get Test"
    assert data["images"] == []
    assert data["meshes"] == []


def test_get_project_not_found(client: TestClient):
    response = client.get("/api/projects/99999")
    assert response.status_code == 404


def test_update_project(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "Original"})
    project_id = create_resp.json()["id"]

    response = client.patch(
        f"/api/projects/{project_id}",
        json={"name": "Updated", "description": "New desc"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Updated"
    assert data["description"] == "New desc"


def test_update_project_partial(client: TestClient):
    create_resp = client.post(
        "/api/projects",
        json={"name": "Partial", "description": "Keep this"},
    )
    project_id = create_resp.json()["id"]

    response = client.patch(f"/api/projects/{project_id}", json={"name": "New Name"})
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "New Name"
    assert data["description"] == "Keep this"


def test_delete_project(client: TestClient):
    create_resp = client.post("/api/projects", json={"name": "To Delete"})
    project_id = create_resp.json()["id"]

    response = client.delete(f"/api/projects/{project_id}")
    assert response.status_code == 204

    get_resp = client.get(f"/api/projects/{project_id}")
    assert get_resp.status_code == 404


def test_delete_project_not_found(client: TestClient):
    response = client.delete("/api/projects/99999")
    assert response.status_code == 404
