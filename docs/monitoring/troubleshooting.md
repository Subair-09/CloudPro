# Monitoring, Health & Provisioning Troubleshooting

## 1. Dashboard Displays "AWS Monitoring Not Configured"
- **Cause**: `AWS_MONITORING_ENABLED=false` (default) or missing AWS credentials/IAM permissions (`cloudwatch:GetMetricStatistics`).
- **Fix**: Set `AWS_MONITORING_ENABLED=true` and verify the backend runtime IAM role/keys have the permissions in [iam-permissions.md](./iam-permissions.md).

## 2. EC2 Memory & Disk Metrics Show `N/A`
- **Cause**: EC2 hypervisor metrics do not include OS memory/disk.
- **Fix**: Install and start the CloudWatch Agent on the instance ([cloudwatch-agent.md](./cloudwatch-agent.md)) and enable **CloudWatch Agent Enabled** in **Admin -> Monitoring & Alerts**.

## 3. `/health/ready` Returns HTTP `503`
- Check the `dependencies` JSON object:
  - `"database": "disconnected"` -> Verify Supabase `DATABASE_URL`, SSL mode (`sslmode=require`), and network/pooler connectivity (`6543` transaction pooler vs `5432` session).
  - `"redis": "disconnected"` -> Verify `CELERY_BROKER_URL` Redis connectivity when `WORKER_DISPATCH_MODE=celery` (or use `thread` for local single-process runs).
- Database credentials are never printed in `/health/ready` or `/api/health` responses.

## 4. Failed Terraform Deployment Recovery
- **Pre-apply `FAILED` (e.g., transient AWS API timeout or state lock during `terraform plan`)**:
  - Super Admin can click **Retry Safe Plan** in **Admin -> Deployments** (`POST /api/admin/deployments/{id}/retry`) up to `TERRAFORM_MAX_RETRIES` (default `2`).
- **Apply-phase `FAILED` (`approved_for_apply_by_id` is set)**:
  - CloudPro intentionally blocks blind retries (`HTTP 409`) and never auto-deletes partial infrastructure.
  - Inspect `deployment_logs` and the remote S3 state (`terraform state list`) before resolving drift or submitting a clean remediation.

## 5. Missing Phase 6 Database Tables
- Run Alembic migrations inside `backend/`:
  ```bash
  alembic upgrade head
  ```
  Ensure `0003_phase6_monitoring_governance` has been applied to Supabase PostgreSQL.
