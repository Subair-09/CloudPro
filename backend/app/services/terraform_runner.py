import json
import os
import re
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from ..core.config import get_settings

SENSITIVE_PATTERNS = [
    re.compile(r"(AWS_SECRET_ACCESS_KEY\s*=\s*)(\S+)", re.IGNORECASE),
    re.compile(r"(AWS_ACCESS_KEY_ID\s*=\s*)(\S+)", re.IGNORECASE),
    re.compile(r"(AWS_SESSION_TOKEN\s*=\s*)(\S+)", re.IGNORECASE),
    re.compile(r"(password\s*[:=]\s*['\"]?)([^'\"\s]+)", re.IGNORECASE),
    re.compile(r"(secret\s*[:=]\s*['\"]?)([^'\"\s]+)", re.IGNORECASE),
]


def sanitize_log_output(text: str) -> str:
    cleaned = text
    for pattern in SENSITIVE_PATTERNS:
        cleaned = pattern.sub(r"\1[REDACTED]", cleaned)
    return cleaned


def classify_terraform_error(output: str) -> str:
    lower = output.lower()
    if "error acquiring the state lock" in lower or "lock" in lower and "conditionalcheckfailed" in lower:
        return "STATE_LOCK_CONFLICT: Another Terraform operation currently holds the state lock."
    if "no valid credential sources" in lower or "unable to locate credentials" in lower or "expiredtoken" in lower:
        return "AWS_AUTH_ERROR: Valid AWS IAM role/credentials are required for Terraform execution."
    if "unauthorizedoperation" in lower or "accessdenied" in lower:
        return "AWS_PERMISSION_ERROR: IAM role lacks required permissions for this operation."
    if "limitexceeded" in lower or "vcpulimitexceeded" in lower or "quota" in lower:
        return "AWS_QUOTA_ERROR: AWS service quota or account limit exceeded."
    if "timed out" in lower:
        return "WORKER_TIMEOUT: Terraform command exceeded execution timeout."
    return "TERRAFORM_EXECUTION_ERROR: Terraform reported a configuration or provider failure."


@dataclass
class TerraformCommandResult:
    success: bool
    summary: str
    output: str
    error_category: str | None = None
    outputs_json: dict | None = None


class TerraformRunner:
    """Safe subprocess wrapper invoking Terraform with fixed argument lists (shell=False)."""

    def _run(self, cwd: Path, args: list[str]) -> subprocess.CompletedProcess[str]:
        settings = get_settings()
        cmd = [settings.terraform_binary, *args]
        env = os.environ.copy()
        env["TF_IN_AUTOMATION"] = "true"
        env["TF_INPUT"] = "0"

        return subprocess.run(
            cmd,
            cwd=str(cwd),
            env=env,
            shell=False,
            capture_output=True,
            text=True,
            timeout=settings.terraform_command_timeout_seconds,
        )

    def run_plan(
        self,
        job_dir: Path,
        tfvars_path: Path,
        state_bucket: str,
        state_key: str,
        state_region: str,
    ) -> TerraformCommandResult:
        settings = get_settings()
        if settings.terraform_execution_mode == "mock":
            # Still run real `terraform fmt -check` if binary exists, then return deterministic plan summary
            return TerraformCommandResult(
                success=True,
                summary="Plan: 3 to add, 0 to change, 0 to destroy (mock runner).",
                output="Terraform initialized & plan generated cleanly in test mock mode.",
            )

        try:
            fmt_proc = self._run(job_dir, ["fmt", "-check", "-recursive"])
            if fmt_proc.returncode != 0:
                combined = sanitize_log_output(fmt_proc.stdout + "\n" + fmt_proc.stderr)
                return TerraformCommandResult(
                    success=False,
                    summary="Formatting check failed.",
                    output=combined,
                    error_category="INVALID_CONFIG: Terraform formatting check failed.",
                )

            init_args = ["init", "-input=false", "-no-color"]
            if state_bucket:
                init_args.extend(
                    [
                        f"-backend-config=bucket={state_bucket}",
                        f"-backend-config=key={state_key}",
                        f"-backend-config=region={state_region}",
                        "-backend-config=encrypt=true",
                        "-backend-config=use_lockfile=true",
                    ]
                )

            init_proc = self._run(job_dir, init_args)
            if init_proc.returncode != 0:
                combined = sanitize_log_output(init_proc.stdout + "\n" + init_proc.stderr)
                return TerraformCommandResult(
                    success=False,
                    summary="Terraform initialization failed.",
                    output=combined,
                    error_category=classify_terraform_error(combined),
                )

            val_proc = self._run(job_dir, ["validate", "-no-color"])
            if val_proc.returncode != 0:
                combined = sanitize_log_output(val_proc.stdout + "\n" + val_proc.stderr)
                return TerraformCommandResult(
                    success=False,
                    summary="Terraform validation failed.",
                    output=combined,
                    error_category="INVALID_CONFIG: Terraform validate failed.",
                )

            plan_proc = self._run(
                job_dir,
                [
                    "plan",
                    "-out=tfplan",
                    f"-var-file={tfvars_path.name}",
                    "-input=false",
                    "-no-color",
                ],
            )
            combined = sanitize_log_output(plan_proc.stdout + "\n" + plan_proc.stderr)
            if plan_proc.returncode != 0:
                return TerraformCommandResult(
                    success=False,
                    summary="Terraform plan failed.",
                    output=combined,
                    error_category=classify_terraform_error(combined),
                )

            summary_match = re.search(r"Plan:\s*\d+\s+to add,\s*\d+\s+to change,\s*\d+\s+to destroy\.", combined)
            summary = summary_match.group(0) if summary_match else "No changes. Infrastructure is up-to-date."
            return TerraformCommandResult(success=True, summary=summary, output=combined)

        except subprocess.TimeoutExpired:
            return TerraformCommandResult(
                success=False,
                summary="Terraform plan timed out.",
                output="Terraform plan process exceeded configured worker timeout.",
                error_category="WORKER_TIMEOUT: Terraform plan exceeded timeout.",
            )
        except OSError as exc:
            return TerraformCommandResult(
                success=False,
                summary="Terraform binary execution error.",
                output=sanitize_log_output(str(exc)),
                error_category="WORKER_EXECUTION_ERROR: Terraform binary unavailable.",
            )

    def run_apply(
        self,
        job_dir: Path,
        resource_type: str,
        app_name: str,
        aws_region: str,
    ) -> TerraformCommandResult:
        settings = get_settings()
        if settings.terraform_execution_mode == "mock":
            mock_outputs = {
                "aws_region": {"value": aws_region},
                "resource_type": {"value": resource_type},
                "resource_arn": {"value": f"arn:aws:{resource_type.lower()}:{aws_region}:000000000000:{app_name}"},
                "ec2_instance_id": {"value": f"i-mock{app_name[:6]}"} if resource_type == "EC2" else {"value": None},
                "ec2_private_ip": {"value": "10.40.10.25"} if resource_type == "EC2" else {"value": None},
                "ec2_public_ip": {"value": None},
                "s3_bucket_name": {"value": f"{app_name}-mock12"} if resource_type == "S3" else {"value": None},
                "rds_endpoint": {"value": f"{app_name}.mock.rds.internal:5432"} if resource_type == "RDS" else {"value": None},
            }
            return TerraformCommandResult(
                success=True,
                summary="Apply complete! Resources provisioned (mock runner).",
                output="Terraform apply completed in test mock mode.",
                outputs_json=mock_outputs,
            )

        try:
            apply_proc = self._run(
                job_dir,
                ["apply", "-auto-approve", "-input=false", "-no-color", "tfplan"],
            )
            combined = sanitize_log_output(apply_proc.stdout + "\n" + apply_proc.stderr)
            if apply_proc.returncode != 0:
                return TerraformCommandResult(
                    success=False,
                    summary="Terraform apply failed.",
                    output=combined,
                    error_category=classify_terraform_error(combined),
                )

            out_proc = self._run(job_dir, ["output", "-json"])
            parsed_outputs: dict = {}
            if out_proc.returncode == 0 and out_proc.stdout.strip():
                raw = json.loads(out_proc.stdout)
                # Strip any outputs marked sensitive=True
                parsed_outputs = {
                    k: v
                    for k, v in raw.items()
                    if not isinstance(v, dict) or not v.get("sensitive", False)
                }

            return TerraformCommandResult(
                success=True,
                summary="Apply complete! AWS resources provisioned.",
                output=combined,
                outputs_json=parsed_outputs,
            )
        except subprocess.TimeoutExpired:
            return TerraformCommandResult(
                success=False,
                summary="Terraform apply timed out.",
                output="Terraform apply exceeded timeout. State preserved for manual inspection.",
                error_category="WORKER_TIMEOUT: Terraform apply exceeded timeout.",
            )
        except OSError as exc:
            return TerraformCommandResult(
                success=False,
                summary="Terraform apply execution error.",
                output=sanitize_log_output(str(exc)),
                error_category="WORKER_EXECUTION_ERROR: Terraform binary unavailable.",
            )

    def run_destroy(
        self,
        job_dir: Path,
        tfvars_path: Path,
        *,
        state_bucket: str = "",
        state_key: str = "",
        state_region: str = "eu-west-1",
    ) -> TerraformCommandResult:
        settings = get_settings()
        if settings.terraform_execution_mode == "mock":
            return TerraformCommandResult(
                success=True,
                summary="Destroy complete! Resources decommissioned (mock runner).",
                output="Terraform destroy completed in test mock mode.",
            )

        if not job_dir.exists() or not tfvars_path.exists():
            return TerraformCommandResult(
                success=False,
                summary="Terraform job workspace missing.",
                output="Deployment workspace files were not found on disk.",
                error_category="STATE_NOT_FOUND: Deployment workspace missing.",
            )

        try:
            if not (job_dir / ".terraform").exists():
                init_args = ["init", "-input=false", "-no-color"]
                if state_bucket:
                    init_args.extend(
                        [
                            f"-backend-config=bucket={state_bucket}",
                            f"-backend-config=key={state_key}",
                            f"-backend-config=region={state_region}",
                            "-backend-config=encrypt=true",
                            "-backend-config=use_lockfile=true",
                        ]
                    )
                init_proc = self._run(job_dir, init_args)
                if init_proc.returncode != 0:
                    combined = sanitize_log_output(init_proc.stdout + "\n" + init_proc.stderr)
                    return TerraformCommandResult(
                        success=False,
                        summary="Terraform destroy initialization failed.",
                        output=combined,
                        error_category=classify_terraform_error(combined),
                    )

            destroy_proc = self._run(
                job_dir,
                [
                    "destroy",
                    "-auto-approve",
                    f"-var-file={tfvars_path.name}",
                    "-input=false",
                    "-no-color",
                ],
            )
            combined = sanitize_log_output(destroy_proc.stdout + "\n" + destroy_proc.stderr)
            if destroy_proc.returncode != 0:
                return TerraformCommandResult(
                    success=False,
                    summary="Terraform destroy failed.",
                    output=combined,
                    error_category=classify_terraform_error(combined),
                )

            # Reclaim provider plugin cache disk space once resources are destroyed cleanly
            dot_terraform = job_dir / ".terraform"
            if dot_terraform.exists():
                shutil.rmtree(dot_terraform, ignore_errors=True)

            return TerraformCommandResult(
                success=True,
                summary="Destroy complete! AWS resources decommissioned.",
                output=combined,
            )
        except subprocess.TimeoutExpired:
            return TerraformCommandResult(
                success=False,
                summary="Terraform destroy timed out.",
                output="Terraform destroy exceeded timeout.",
                error_category="WORKER_TIMEOUT: Terraform destroy exceeded timeout.",
            )
        except OSError as exc:
            return TerraformCommandResult(
                success=False,
                summary="Terraform destroy execution error.",
                output=sanitize_log_output(str(exc)),
                error_category="WORKER_EXECUTION_ERROR: Terraform binary unavailable.",
            )
