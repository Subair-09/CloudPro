import threading
from ..core.config import get_settings
from ..core.database import SessionLocal
from ..services.provisioning_service import execute_apply_phase, execute_plan_phase
from .celery_app import celery_app


@celery_app.task(name="cloudpro.run_terraform_plan")
def run_terraform_plan_task(deployment_id: str) -> str:
    db = SessionLocal()
    try:
        dep = execute_plan_phase(db, deployment_id)
        return dep.terraform_status
    finally:
        db.close()


@celery_app.task(name="cloudpro.run_terraform_apply")
def run_terraform_apply_task(deployment_id: str) -> str:
    db = SessionLocal()
    try:
        dep = execute_apply_phase(db, deployment_id)
        return dep.terraform_status
    finally:
        db.close()


def dispatch_plan_job(deployment_id: str) -> None:
    mode = get_settings().worker_dispatch_mode
    if mode == "celery":
        run_terraform_plan_task.delay(deployment_id)
    elif mode == "eager":
        run_terraform_plan_task.apply(args=[deployment_id])
    else:
        threading.Thread(
            target=run_terraform_plan_task.apply,
            kwargs={"args": [deployment_id]},
            daemon=True,
        ).start()


def dispatch_apply_job(deployment_id: str) -> None:
    mode = get_settings().worker_dispatch_mode
    if mode == "celery":
        run_terraform_apply_task.delay(deployment_id)
    elif mode == "eager":
        run_terraform_apply_task.apply(args=[deployment_id])
    else:
        threading.Thread(
            target=run_terraform_apply_task.apply,
            kwargs={"args": [deployment_id]},
            daemon=True,
        ).start()
