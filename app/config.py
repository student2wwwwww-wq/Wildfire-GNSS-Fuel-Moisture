import hashlib
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

VERSION = "1.0.0"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str
    admin_token: SecretStr = Field(min_length=32)
    raw_dir: Path = Path("data/raw")
    max_body_bytes: int = Field(default=8_388_608, gt=0)
    freshness_seconds: int = Field(default=90, gt=0)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
