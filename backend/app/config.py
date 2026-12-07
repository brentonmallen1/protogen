from functools import lru_cache
from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Repo root (where .env lives and relative paths resolve from)
REPO_ROOT = Path(__file__).parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Server
    host: str = "0.0.0.0"
    port: int = 8000
    log_level: str = "info"

    # Auth
    auth_enabled: bool = True
    admin_username: str = "admin"
    admin_password: str = "changeme"
    secret_key: str = "change-me-in-production"
    access_token_expire_minutes: int = 1440  # 24 hours

    # Paths (relative to repo root for Docker volume support)
    data_path: Path = Path("./data")
    model_path: Path = Path("./models")
    config_path: Path = Path("./config")

    @model_validator(mode="after")
    def resolve_paths(self) -> "Settings":
        """Resolve relative paths from repo root."""
        for field in ("data_path", "model_path", "config_path"):
            path = getattr(self, field)
            if not path.is_absolute():
                object.__setattr__(self, field, (REPO_ROOT / path).resolve())
        return self

    # ML
    device: str = "auto"  # auto | cuda | mps | cpu
    hf_token: str | None = None  # HuggingFace token for faster downloads and gated models
    # Image models: comma-separated list of id:repo:name:steps
    # See https://huggingface.co/docs/diffusers for supported models
    image_models: str = "sdxl-turbo:stabilityai/sdxl-turbo:SDXL Turbo:4,sd-turbo:stabilityai/sd-turbo:SD Turbo:4"
    default_image_model: str = "sdxl-turbo"
    default_image_prompt: str = "3D model reference, centered object, clean background, studio lighting, high detail"

    # Worker
    worker_enabled: bool = True  # Start worker in-process

    # Misc
    tz: str = "America/New_York"

    @property
    def database_url(self) -> str:
        db_path = self.data_path / "db" / "protogen.db"
        return f"sqlite:///{db_path}"

    @property
    def images_path(self) -> Path:
        return self.data_path / "images"

    @property
    def meshes_path(self) -> Path:
        return self.data_path / "meshes"

    @property
    def hunyuan3d_path(self) -> Path:
        return self.model_path / "hunyuan3d-2.1"

    def ensure_directories(self) -> None:
        """Create all required directories if they don't exist."""
        for path in [
            self.data_path,
            self.data_path / "db",
            self.images_path,
            self.meshes_path,
            self.model_path,
            self.config_path,
        ]:
            path.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    return Settings()
