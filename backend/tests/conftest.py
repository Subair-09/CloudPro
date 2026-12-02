import os
import secrets
import shutil
import tempfile
from collections.abc import Generator
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

# Provide isolated test configuration BEFORE importing app modules
TEST_DB_PATH = Path(__file__).resolve().parent / "test_cloudpro.db"
TEST_TF_JOBS_DIR = Path(tempfile.gettempdir()) / "cloudpro_test_tf_jobs"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"
os.environ["JWT_SECRET_KEY"] = secrets.token_hex(32)
os.environ["JWT_REFRESH_SECRET_KEY"] = secrets.token_hex(32)
os.environ["AUTH_RATE_LIMIT_REQUESTS"] = "200"
os.environ["AUTH_RATE_LIMIT_WINDOW_SECONDS"] = "60"
os.environ["WORKER_DISPATCH_MODE"] = "eager"
os.environ["TERRAFORM_EXECUTION_MODE"] = "mock"
os.environ["TERRAFORM_JOBS_DIR"] = str(TEST_TF_JOBS_DIR)
os.environ["AWS_MONITORING_ENABLED"] = "false"
os.environ["COST_EXPLORER_ENABLED"] = "false"
os.environ["SEED_ADMIN_PASSWORD"] = ""
os.environ["SEED_DEV_PASSWORD"] = ""

from app.core.config import get_settings  # noqa: E402
from app.core.database import Base, get_db  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.core.seed import seed_defaults  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.platform import User  # noqa: E402

get_settings.cache_clear()

test_engine = create_engine(
    f"sqlite:///{TEST_DB_PATH}",
    connect_args={"check_same_thread": False},
)


@event.listens_for(test_engine, "connect")
def _enable_sqlite_fks(dbapi_connection, _connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


@pytest.fixture(scope="function")
def db_session() -> Generator[Session, None, None]:
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    db = TestSessionLocal()
    try:
        seed_defaults(db)
        # Create test admin and two developers with ephemeral test passwords
        db.add_all(
            [
                User(
                    id="usr-test-admin",
                    full_name="Test Admin",
                    email="admin@company.com",
                    hashed_password=hash_password("AdminPass!123"),
                    role="admin",
                    account_status="active",
                    team="Cloud Platform",
                    job_title="Platform Admin",
                    avatar_initials="TA",
                ),
                User(
                    id="usr-test-dev1",
                    full_name="Subair Nurudeen",
                    email="subair@company.com",
                    hashed_password=hash_password("DevPass!123"),
                    role="developer",
                    account_status="active",
                    team="Payments Core",
                    job_title="Senior Engineer",
                    avatar_initials="SN",
                ),
                User(
                    id="usr-test-dev2",
                    full_name="Ahmed Yusuf",
                    email="ahmed@company.com",
                    hashed_password=hash_password("DevPass!456"),
                    role="developer",
                    account_status="active",
                    team="Core API",
                    job_title="Staff Engineer",
                    avatar_initials="AY",
                ),
            ]
        )
        db.commit()
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=test_engine)
        if TEST_DB_PATH.exists():
            try:
                TEST_DB_PATH.unlink()
            except OSError:
                pass
        jobs_dir = Path(get_settings().terraform_jobs_dir)
        if jobs_dir.exists():
            import shutil

            shutil.rmtree(jobs_dir, ignore_errors=True)


@pytest.fixture(scope="function")
def client(db_session: Session) -> Generator[TestClient, None, None]:
    app = create_app()

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client


def auth_headers_for(client: TestClient, email: str, password: str, role: str) -> dict[str, str]:
    resp = client.post(
        "/api/auth/login",
        json={"email": email, "password": password, "expected_role": role},
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
