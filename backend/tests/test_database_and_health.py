from pathlib import Path
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect


def test_health_endpoint_reports_connected(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"
    assert "redis" in body
    assert "worker" in body
    assert "terraform" in body


def test_health_endpoint_sanitizes_failure(client, monkeypatch):
    from app.api import health as health_module

    monkeypatch.setattr(
        health_module,
        "check_database_health",
        lambda: (False, "disconnected"),
    )
    resp = client.get("/api/health")
    assert resp.status_code == 503
    body = resp.json()
    assert body["status"] == "degraded"
    assert body["database"] == "disconnected"
    assert "password" not in str(body).lower()
    assert "postgres" not in str(body).lower()


def test_alembic_initial_migration_creates_all_tables(tmp_path, monkeypatch):
    db_file = tmp_path / "alembic_check.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")

    from app.core.config import get_settings

    get_settings.cache_clear()
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "migrations"))

    command.upgrade(alembic_cfg, "head")

    from app.core.database import build_engine

    engine = build_engine()
    tables = set(inspect(engine).get_table_names())
    expected = {
        "users",
        "infrastructure_requests",
        "deployments",
        "infrastructure_resources",
        "deployment_logs",
        "audit_logs",
        "resource_policies",
        "allowed_instance_types",
        "refresh_tokens",
        "monitoring_configurations",
        "monitoring_alerts",
        "security_findings",
        "cost_records",
    }
    assert expected.issubset(tables)
    engine.dispose()
    get_settings.cache_clear()


def test_supabase_ssl_and_transaction_pooler_settings(monkeypatch):
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+psycopg://postgres.projref:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres",
    )
    from app.core.config import get_settings
    from app.core.database import _build_connect_args

    get_settings.cache_clear()
    settings = get_settings()
    assert settings.is_postgres is True
    assert settings.is_supabase_transaction_pooler is True

    connect_args = _build_connect_args()
    assert connect_args.get("sslmode") == "require"
    assert connect_args.get("prepare_threshold") is None
    get_settings.cache_clear()
