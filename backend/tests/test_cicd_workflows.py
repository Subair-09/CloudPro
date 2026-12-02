import re
import shutil
import subprocess
from pathlib import Path
import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS_DIR = REPO_ROOT / ".github" / "workflows"

EXPECTED_WORKFLOWS = {
    "frontend-ci.yml",
    "backend-ci.yml",
    "terraform-ci.yml",
    "security-scan.yml",
    "docker-build.yml",
    "infrastructure-deploy.yml",
    "application-deploy.yml",
}


def _load_workflow(filename: str) -> dict:
    path = WORKFLOWS_DIR / filename
    assert path.exists(), f"Missing workflow {filename}"
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    # PyYAML parses bare `on:` as boolean True unless quoted
    assert isinstance(data, dict)
    return data


def test_all_expected_workflows_exist_and_parse_cleanly():
    actual = {p.name for p in WORKFLOWS_DIR.glob("*.yml")}
    assert EXPECTED_WORKFLOWS == actual
    for name in EXPECTED_WORKFLOWS:
        parsed = _load_workflow(name)
        assert "jobs" in parsed and len(parsed["jobs"]) > 0
        assert "permissions" in parsed
        assert parsed["permissions"].get("contents") == "read"
        assert "write-all" not in str(parsed["permissions"])


def test_no_hardcoded_secrets_or_static_aws_keys_in_workflows_or_dockerfiles():
    files_to_scan = list(WORKFLOWS_DIR.glob("*.yml")) + [
        REPO_ROOT / "Dockerfile",
        REPO_ROOT / "backend" / "Dockerfile",
    ]
    forbidden_patterns = [
        re.compile(r"AKIA[0-9A-Z]{16}"),
        re.compile(r"AWS_SECRET_ACCESS_KEY\s*[:=]\s*['\"]?[A-Za-z0-9/+=]{20,}"),
        re.compile(r"arn:aws:iam::\d{12}:role/"),
        re.compile(r"\d{12}\.dkr\.ecr\."),
    ]
    for path in files_to_scan:
        content = path.read_text(encoding="utf-8")
        for pat in forbidden_patterns:
            assert not pat.search(content), f"Forbidden credential/account literal in {path.name}"


def test_terraform_ci_validates_and_never_applies():
    raw = (WORKFLOWS_DIR / "terraform-ci.yml").read_text(encoding="utf-8")
    assert "terraform fmt -check -recursive" in raw
    assert "terraform init -backend=false" in raw
    assert "terraform validate" in raw
    assert "trivy-action" in raw
    assert "checkov-action" in raw
    assert "terraform apply" not in raw


def test_infrastructure_deploy_enforces_oidc_concurrency_approval_and_sha256():
    wf = _load_workflow("infrastructure-deploy.yml")
    raw = (WORKFLOWS_DIR / "infrastructure-deploy.yml").read_text(encoding="utf-8")

    assert "workflow_dispatch" in (wf.get(True) or wf.get("on") or {})
    assert "concurrency" in wf
    assert wf["concurrency"]["cancel-in-progress"] is False

    apply_job = wf["jobs"]["terraform-apply"]
    assert apply_job["environment"] == "${{ inputs.environment }}-apply"
    assert apply_job["permissions"].get("id-token") == "write"
    assert "sha256sum -c approved.tfplan.sha256" in raw
    assert "terraform apply -input=false -no-color approved.tfplan" in raw
    assert "Missing AWS_TERRAFORM_ROLE_ARN or TERRAFORM_STATE_BUCKET" in raw


def test_application_deploy_gates_migrations_and_checks_health():
    wf = _load_workflow("application-deploy.yml")
    raw = (WORKFLOWS_DIR / "application-deploy.yml").read_text(encoding="utf-8")

    mig_job = wf["jobs"]["database-migration"]
    assert mig_job["environment"] == "${{ inputs.environment }}-db-migrate"
    assert "alembic upgrade head" in raw
    assert "/api/health" in raw


def test_dockerfiles_use_multistage_and_non_root_users():
    fe = (REPO_ROOT / "Dockerfile").read_text(encoding="utf-8")
    be = (REPO_ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")

    assert fe.count("FROM ") >= 2
    assert "USER nginx" in fe
    assert be.count("FROM ") >= 2
    assert "USER cloudpro" in be


def test_invalid_terraform_config_is_rejected(tmp_path):
    terraform_bin = shutil.which("terraform")
    if not terraform_bin:
        pytest.skip("Terraform binary not present on PATH")

    bad_tf = tmp_path / "broken.tf"
    bad_tf.write_text('resource "aws_s3_bucket" "bad" {\n  unknown_attr = true\n', encoding="utf-8")
    proc = subprocess.run(
        [terraform_bin, "fmt", "-check"],
        cwd=str(tmp_path),
        capture_output=True,
        text=True,
    )
    assert proc.returncode != 0
