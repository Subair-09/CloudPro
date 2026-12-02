from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from .api import admin, auth, developer, health, infrastructure, monitoring, requests
from .core.config import get_settings
from .core.database import SessionLocal, check_database_health
from .core.logging_config import platform_logger
from .core.seed import seed_defaults
from .middleware.rate_limit import AuthRateLimitMiddleware


@asynccontextmanager
async def lifespan(_: FastAPI):
    db = SessionLocal()
    try:
        ok, _ = check_database_health()
        if ok:
            seed_defaults(db)
            platform_logger.info("CloudPro API startup complete; database connected.")
    except SQLAlchemyError:
        platform_logger.warning("Database unreachable during startup lifespan check.")
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version="3.0.0",
        description=(
            "CloudPro Self-Service Cloud Infrastructure Provisioning Platform API. "
            "Supabase PostgreSQL, Terraform Provisioning, CloudWatch Monitoring & Governance."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(AuthRateLimitMiddleware)

    @app.exception_handler(SQLAlchemyError)
    async def sqlalchemy_exception_handler(_: Request, __: SQLAlchemyError):
        platform_logger.error("Database service error intercepted.")
        return JSONResponse(
            status_code=503,
            content={"detail": "Database service temporarily unavailable."},
        )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(developer.router)
    app.include_router(requests.router)
    app.include_router(infrastructure.router)
    app.include_router(admin.router)
    app.include_router(monitoring.router)

    return app


app = create_app()
