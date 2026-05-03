from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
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

    # Paths
    data_path: Path = Path("./data")
    model_path: Path = Path("./models")
    config_path: Path = Path("./config")

    # ML
    device: str = "auto"  # auto | cuda | mps | cpu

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
