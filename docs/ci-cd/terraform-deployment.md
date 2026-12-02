# Terraform Deployment Workflow Guide

## 1. Automated PR Checks (`terraform-ci.yml`)

Triggered on pull requests and pushes touching `terraform/**`:
1. `terraform fmt -check -recursive`
2. `terraform init -backend=false` & `terraform validate` across root, `terraform/backend/`, and every module (`networking`, `ec2`, `s3`, `rds`).
3. **Trivy** (`CRITICAL,HIGH`) and **Checkov** IaC security scans (detecting public S3 buckets, unencrypted EBS/S3/RDS storage, `0.0.0.0/0` SSH ingress, and overly broad IAM).
4. Optional remote plan preview (never `terraform apply`).

---

## 2. Controlled Infrastructure Deployment (`infrastructure-deploy.yml`)

1. Trigger **Actions → Infrastructure Deployment (Controlled Terraform) → Run workflow** choosing `environment`, `deployment_id`, and `aws_region`.
2. **Concurrency Lock**: `cloudpro-infra-<env>-<deployment_id>` prevents overlapping runs from corrupting or colliding on state.
3. **Plan Stage**: Assumes AWS IAM role via OIDC, initializes the isolated S3 state key (`deployments/<env>/ci/<deployment_id>/terraform.tfstate`) with `use_lockfile = true`, saves `approved.tfplan`, computes `approved.tfplan.sha256`, and uploads the plan artifact.
4. **Administrator Approval Gate**: The `terraform-apply` job pauses at GitHub Environment `<env>-apply` until an authorized reviewer approves.
5. **Exact Plan Apply**: Downloads `approved.tfplan`, verifies `sha256sum -c approved.tfplan.sha256`, and runs `terraform apply approved.tfplan`. Terraform automatically rejects stale plans if remote state serial changed since planning.
6. **Backend Notification**: If `CLOUDPRO_API_URL` and `CLOUDPRO_CI_TOKEN` are configured, checks `/api/health` without printing any secret values.
