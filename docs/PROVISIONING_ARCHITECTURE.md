# CloudPro Phase 4 — AWS & Terraform Provisioning Architecture

## 1. End-to-End Provisioning Architecture

```text
React Dashboard ──(JWT HTTPS)──▶ FastAPI Backend ──▶ Supabase PostgreSQL
                                       │                    ▲
                                       │ Celery / Redis     │
                                       ▼                    │
                              Provisioning Worker ──────────┘
                                       │
                        terraform init / plan / apply
                        (isolated per-deployment S3 state)
                                       │
                                       ▼
                             AWS Cloud (IAM Role / OIDC)
                         EC2 (VPC/SG/EBS) │ S3 │ RDS (Secrets Mgr)
```

---

## 2. AWS Account Preparation & Least-Privilege IAM Role

Create a dedicated IAM Role (e.g., `CloudProTerraformProvisionerRole`) assumed via **AWS IAM OIDC** in GitHub Actions or an instance profile / IAM Identity Center profile for the Celery worker:

- **Trust Policy (GitHub OIDC)**: Restrict `token.actions.githubusercontent.com:sub` to your repository and protected environments (`staging`, `production`).
- **Scoped Permissions**:
  - `s3:*` limited to `arn:aws:s3:::<state-bucket>/*` for Terraform remote state + lockfiles, and `s3:CreateBucket`, `s3:PutBucketPublicAccessBlock`, `s3:PutEncryptionConfiguration`, `s3:PutBucketVersioning`, `s3:PutBucketPolicy`, `s3:PutBucketTagging` on `arn:aws:s3:::*`.
  - `ec2:*` scoped to approved regions via `aws:RequestedRegion` condition keys (VPC, Subnets, Security Groups, Instances, EBS).
  - `iam:PassRole` restricted strictly to `arn:aws:iam::<account-id>:role/cp-*` for EC2 SSM instance profiles.
  - `rds:*` + `secretsmanager:CreateSecret` / `DescribeSecret` only when RDS provisioning is enabled.
- **Never** grant `AdministratorAccess` or store long-lived `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` in the repository or database.

### Local Developer AWS Authentication
Use AWS CLI SSO / IAM Identity Center:
```bash
aws configure sso
aws sso login --profile cloudpro-dev
# Set AWS_PROFILE=cloudpro-dev in backend/.env (never commit .env)
```

---

## 3. Approval & Deployment State Machine

1. `PENDING_APPROVAL` — Developer submits request; FastAPI validates schema, regions, SKUs, storage limits, and quotas.
2. `REJECTED` — Super Admin rejects with audit reason (terminal state; cannot be approved).
3. `APPROVED` → `QUEUED` — Super Admin approves request; FastAPI creates a `ProvisioningDeployment` (`DEP-YYYY-NNNN`) with a unique `idempotency_key` and isolated S3 state key.
4. `PLANNING` — Celery worker copies Terraform modules into `backend/terraform_jobs/<deployment_id>/`, writes `terraform.tfvars.json`, and runs `terraform fmt -check`, `terraform init`, `terraform validate`, and `terraform plan -out=tfplan`.
5. `PLAN_REVIEW` — Plan summary is stored in Supabase PostgreSQL; execution pauses until an Admin explicitly clicks **Approve Plan & Apply** (`POST /api/admin/deployments/{id}/apply`).
6. `APPLYING` → `DEPLOYED` — Worker executes `terraform apply tfplan`, collects non-sensitive `terraform output -json`, records `InfraResource` in Supabase, and saves logs.
7. `FAILED` / `CANCELLED` — Errors classify lock conflicts, AWS auth/IAM errors, quota limits, or timeouts safely.

---

## 4. Security Controls

- **Zero Arbitrary Shell or HCL Injection**: Developers submit structured JSON only; `terraform_mapper.py` sanitizes identifiers and writes `terraform.tfvars.json`; `TerraformRunner` runs `subprocess.run(..., shell=False)` with fixed argument lists.
- **No Exposed Secrets**: RDS uses `manage_master_user_password = true` (AWS Secrets Manager); `sanitize_log_output()` redacts any accidental secret patterns from logs; sensitive Terraform outputs are stripped before saving to PostgreSQL.
- **Cost Controls**: RDS provisioning defaults to `TERRAFORM_ENABLE_RDS=false` and `enable_rds_provisioning = false`; EC2 `enable_public_ip = false`; SSH `0.0.0.0/0` is rejected by Terraform variable validation.

---

## 5. Failure Handling & Recovery

- **State & Logs Preserved**: CloudPro never executes `terraform destroy` automatically when an apply fails, preventing accidental deletion of partial resources or state loss.
- **Idempotency**: Duplicate active/deployed jobs for the same request are rejected with `409 Conflict`.
- **State Lock Recovery**: If a worker crashes mid-run leaving an S3 lockfile, verify no worker is running on that `deployment_id`, inspect the state in S3, and manually unlock (`terraform force-unlock <LOCK_ID>`) only after verification.
- **Destroying Test Resources**: Follow `terraform/README.md` to manually run `terraform destroy` against the specific deployment's isolated state key.
