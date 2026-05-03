import os
import tempfile
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

# Set test environment before importing app
test_data_dir = tempfile.mkdtemp()
os.environ["AUTH_ENABLED"] = "false"
os.environ["DATA_PATH"] = test_data_dir

# Create required directories
Path(test_data_dir, "db").mkdir(parents=True, exist_ok=True)
Path(test_data_dir, "images").mkdir(parents=True, exist_ok=True)
Path(test_data_dir, "meshes").mkdir(parents=True, exist_ok=True)

from app.database import Base, get_db, engine as app_engine
from app.models import Project, Image, Mesh, MeshVersion, MeshSource, Preset, Job  # noqa: F401
from app.main import app


@pytest.fixture(autouse=True)
def setup_database():
    """Create tables before tests and clean up after."""
    Base.metadata.create_all(bind=app_engine)
    yield
    # Clean up all data after each test
    with app_engine.connect() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(text(f"DELETE FROM {table.name}"))
        conn.commit()


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Create a test database session."""
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=app_engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Create a test client with database session override."""
    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
