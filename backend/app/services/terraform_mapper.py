import json
import re
import shutil
from pathlib import Path
from ..core.config import get_settings
from ..models.platform import InfraRequest, ProvisioningDeployment

SAFE_SLUG_RE = re.compile(r"[^a-z0-9-]+")


def sanitize_slug(value: str, max_len: int = 48) -> str:
    cleaned = SAFE_SLUG_RE.sub("-", value.strip().lower())
    cleaned = re.sub(r"-{2,}", "-", cleaned).strip("-")
    if not cleaned:
        raise ValueError("Resource identifier contains no valid alphanumeric characters.")
    return cleaned[:max_len]


def build_state_key(environment: str, application_name: str, deployment_id: str) -> str:
    env_slug = sanitize_slug(environment, 20)
    app_slug = sanitize_slug(application_name, 40)
    dep_slug = sanitize_slug(deployment_id, 32)
    return f"deployments/{env_slug}/{app_slug}/{dep_slug}/terraform.tfstate"


def build_tfvars_payload(
    req: InfraRequest,
    deployment: ProvisioningDeployment,
) -> dict:
    """Safely map validated PostgreSQL request data into Terraform input variables."""
    if req.approval_status != "APPROVED":
        raise ValueError("Cannot generate Terraform variables for unapproved requests.")

    settings = get_settings()
    cfg = req.resource_config or {}
    app_slug = sanitize_slug(req.application_name, 63)

    base_vars: dict = {
        "aws_region": req.aws_region,
        "environment": req.environment,
        "application_name": app_slug,
        "request_id": req.id,
        "deployment_id": deployment.id,
        "resource_type": req.resource_type,
        "enable_public_ip": False,
        "enable_rds_provisioning": settings.terraform_enable_rds if req.resource_type == "RDS" else False,
        "tags": {
            "RequestedBy": sanitize_slug(req.developer.full_name if req.developer else req.developer_id, 40),
            "DeploymentId": deployment.id,
        },
    }

    if req.resource_type == "EC2":
        base_vars["instance_type"] = str(cfg["instanceType"])
        base_vars["storage_size_gb"] = int(cfg["storageSizeGb"])
    elif req.resource_type == "S3":
        base_vars["storage_size_gb"] = int(cfg["storageRequirementGb"])
        base_vars["storage_tier"] = str(cfg.get("storageTier", "Standard (S3)"))
    elif req.resource_type == "RDS":
        base_vars["database_engine"] = str(cfg["databaseEngine"])
        base_vars["instance_type"] = str(cfg["instanceSize"])
        base_vars["storage_size_gb"] = int(cfg["storageSizeGb"])
    else:
        raise ValueError(f"Unsupported resource type: {req.resource_type}")

    return base_vars


def prepare_job_workspace(
    req: InfraRequest,
    deployment: ProvisioningDeployment,
) -> tuple[Path, Path]:
    """Create an isolated working directory containing Terraform module copies and tfvars.json."""
    settings = get_settings()
    tf_source = Path(settings.terraform_dir)
    job_dir = Path(settings.terraform_jobs_dir) / deployment.id
    job_dir.mkdir(parents=True, exist_ok=True)

    # Copy root .tf files and modules/ into the isolated job directory without copying any .terraform cache
    for tf_file in tf_source.glob("*.tf"):
        dst_file = job_dir / tf_file.name
        if tf_file.name == "versions.tf" and not deployment.state_bucket:
            # When no S3 remote state bucket is configured, switch isolated job copy to local state
            # so `terraform init` & `terraform plan/apply` execute cleanly without S3 backend prompts.
            content = tf_file.read_text(encoding="utf-8")
            content = content.replace('backend "s3" {}', 'backend "local" {}')
            dst_file.write_text(content, encoding="utf-8")
        else:
            shutil.copy2(tf_file, dst_file)

    modules_src = tf_source / "modules"
    modules_dst = job_dir / "modules"
    shutil.copytree(modules_src, modules_dst, dirs_exist_ok=True)

    tfvars_payload = build_tfvars_payload(req, deployment)
    tfvars_path = job_dir / "terraform.tfvars.json"
    tfvars_path.write_text(json.dumps(tfvars_payload, indent=2), encoding="utf-8")

    return job_dir, tfvars_path
