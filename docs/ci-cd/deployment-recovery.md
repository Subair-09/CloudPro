# Deployment Troubleshooting & Recovery Runbook

## 1. Common Workflow Failures

| Failure | Likely Cause | Resolution |
| :--- | :--- | :--- |
| `frontend-ci` fails on `oxlint` or `tsc` | Type error or lint violation | Run `npm run lint` and `npx tsc -b --noEmit` locally |
| `backend-ci` fails on Alembic or Pytest | Schema drift or broken API contract | Run `alembic upgrade head` and `python -m pytest -v` inside `backend/` |
| `terraform-ci` fails on `fmt` or Trivy | Unformatted `.tf` or insecure SG/S3/EBS config | Run `terraform fmt -recursive terraform` and fix Trivy finding |
| `infrastructure-deploy` fails OIDC auth | `AWS_TERRAFORM_ROLE_ARN` missing or `sub` trust mismatch | Verify GitHub Environment name matches IAM OIDC trust policy |
| `terraform apply` rejects stale plan | Remote state changed between Plan and Apply | Re-run `infrastructure-deploy.yml` to generate a fresh plan |

---

## 2. Database Backup & Migration Recovery (Supabase PostgreSQL)

1. **Before Production Migrations**: Take an on-demand backup / verify Point-in-Time Recovery (PITR) or daily snapshot in **Supabase Dashboard → Database → Backups**.
2. **Never Run Destructive Migrations Automatically**: Always dry-run `alembic upgrade head` in `backend-ci.yml` and `staging-db-migrate` first, and review downgrade paths (`alembic downgrade -1`) before applying to `production-db-migrate`.
3. **If a Migration Fails Mid-Deploy**:
   - Halt `application-deploy.yml` (the rollout job will not start if `database-migration` fails).
   - Inspect `alembic current` and database logs in Supabase.
   - Restore from the pre-migration Supabase backup or apply a tested forward-fix migration.

---

## 3. Application & Infrastructure Rollback

- **Application Rollback**: Re-run `application-deploy.yml` from the previous stable release tag (`v*`) or commit SHA, keeping `run_migrations: false` unless reverting a backward-incompatible schema change.
- **Infrastructure Recovery**: Never run `terraform destroy` automatically after a failed `apply`. Inspect the preserved isolated state (`deployments/<env>/ci/<deployment_id>/terraform.tfstate`), fix the root cause (quota, IAM, or lock), and re-run a fresh `terraform plan` + approved `apply`.
