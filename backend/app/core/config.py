import hashlib
import hmac
from functools import lru_cache
from pathlib import Path
from dotenv import load_dotenv
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent
load_dotenv(BACKEND_DIR / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "CloudPro API"
    app_env: str = "development"
    debug: bool = False

    database_url: str
    db_ssl_mode: str = "require"
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_recycle: int = 300
    db_use_null_pool: bool = False

    jwt_secret_key: str
    jwt_refresh_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    frontend_url: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    auth_rate_limit_requests: int = 15
    auth_rate_limit_window_seconds: int = 60

    # Celery / Redis worker
    celery_broker_url: str = "redis://localhost:6379/0"
    celery_result_backend: str = "redis://localhost:6379/1"
    worker_dispatch_mode: str = "thread"  # "celery" | "thread" | "eager"

    # Terraform engine
    terraform_binary: str = "terraform"
    terraform_dir: str = str(REPO_ROOT / "terraform")
    terraform_jobs_dir: str = str(BACKEND_DIR / "terraform_jobs")
    terraform_state_bucket: str = ""
    terraform_state_region: str = "eu-west-1"
    terraform_execution_mode: str = "real"  # "real" | "mock"
    terraform_enable_rds: bool = False
    terraform_command_timeout_seconds: int = 300
    terraform_max_retries: int = 2

    # Phase 6 — CloudWatch, SNS & Cost Governance
    aws_default_region: str = "eu-west-1"
    aws_monitoring_enabled: bool = False
    cloudwatch_log_group: str = "/cloudpro/platform"
    cloudwatch_agent_namespace: str = "CWAgent"
    sns_alert_topic_arn: str = ""
    cost_explorer_enabled: bool = False
    aws_budget_name: str = ""
    monthly_budget_limit_usd: float = 500.0

    seed_admin_email: str = "admin@company.com"
    seed_admin_password: str = ""
    seed_dev_email: str = "subair@company.com"
    seed_dev_password: str = ""

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_secret_length(cls, value: str) -> str:
        if not value or len(value) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters long.")
        return value

    @property
    def effective_refresh_secret(self) -> str:
        if self.jwt_refresh_secret_key and len(self.jwt_refresh_secret_key) >= 32:
            return self.jwt_refresh_secret_key
        return hmac.new(
            self.jwt_secret_key.encode("utf-8"),
            b"cloudpro-refresh-token-domain",
            hashlib.sha256,
        ).hexdigest()

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        if self.frontend_url and self.frontend_url.strip() not in origins:
            origins.append(self.frontend_url.strip())
        return origins

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def is_supabase_transaction_pooler(self) -> bool:
        return self.is_postgres and (":6543/" in self.database_url or self.db_use_null_pool)


@lru_cache
def get_settings() -> Settings:
    return Settings()
