import shutil
from fastapi import APIRouter
from fastapi.responses import JSONResponse
from ..core.config import get_settings
from ..core.database import check_database_health

router = APIRouter(tags=["Health"])


def check_redis_health() -> tuple[bool, str]:
    settings = get_settings()
    if settings.worker_dispatch_mode != "celery":
        return True, "local_thread_mode"
    try:
        import redis

        client = redis.Redis.from_url(settings.celery_broker_url, socket_connect_timeout=2)
        client.ping()
        return True, "connected"
    except Exception:
        return False, "disconnected"


def check_worker_health() -> str:
    settings = get_settings()
    if settings.worker_dispatch_mode != "celery":
        return "in_process_ready"
    try:
        from ..worker.celery_app import celery_app

        insp = celery_app.control.inspect(timeout=1.5)
        active = insp.ping()
        return "connected" if active else "unavailable"
    except Exception:
        return "unavailable"


def check_terraform_health() -> str:
    settings = get_settings()
    if settings.terraform_execution_mode == "mock":
        return "mock_mode"
    return "available" if shutil.which(settings.terraform_binary) else "missing"


@router.get("/health")
def basic_health():
    return {"status": "ok", "service": "cloudpro-api"}


@router.get("/health/live")
def liveness_probe():
    return {"status": "alive"}


@router.get("/health/ready")
def readiness_probe():
    db_ok, db_state = check_database_health()
    redis_ok, redis_state = check_redis_health()
    tf_state = check_terraform_health()
    worker_state = check_worker_health()
    overall_ready = db_ok and redis_ok

    payload = {
        "status": "ready" if overall_ready else "degraded",
        "dependencies": {
            "database": db_state,
            "redis": redis_state,
            "worker": worker_state,
            "terraform": tf_state,
        },
    }
    return JSONResponse(status_code=200 if overall_ready else 503, content=payload)


@router.get("/api/health")
def api_health():
    db_ok, db_state = check_database_health()
    redis_ok, redis_state = check_redis_health()
    tf_state = check_terraform_health()
    worker_state = check_worker_health()
    overall = db_ok and redis_ok

    payload = {
        "status": "healthy" if overall else "degraded",
        "database": db_state,
        "redis": redis_state,
        "worker": worker_state,
        "terraform": tf_state,
    }
    return JSONResponse(status_code=200 if overall else 503, content=payload)
