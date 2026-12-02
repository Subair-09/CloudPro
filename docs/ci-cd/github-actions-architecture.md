# CloudPro — GitHub Actions CI/CD Architecture

## 1. Workflow Overview

CloudPro uses seven modular workflows in `.github/workflows/` with `workflow_call` reuse to avoid duplicating build, test, and scan logic:

```text
Pull Request / Push (dev & main)
 ├── frontend-ci.yml      ──▶ oxlint, tsc --noEmit, npm test, npm run build, upload dist/
 ├── backend-ci.yml       ──▶ ruff check, alembic upgrade head (test DB), pytest -v
 ├── terraform-ci.yml     ──▶ fmt -check, init -backend=false, validate, Trivy, Checkov
 ├── security-scan.yml    ──▶ Gitleaks, npm audit, pip-audit, Trivy config scan
 └── docker-build.yml     ──▶ Multi-stage Frontend & Backend build + Trivy image scan

Manual Controlled Deployments (workflow_dispatch + GitHub Environments)
 ├── infrastructure-deploy.yml ──▶ terraform-ci ──▶ Plan (+SHA256) ──▶ [<env>-apply Approval] ──▶ OIDC Apply
 └── application-deploy.yml    ──▶ frontend-ci + backend-ci + docker-build (ECR) ──▶ [<env>-db-migrate] ──▶ Rollout + /api/health
```

## 2. Security Principles

- **Minimal `GITHUB_TOKEN` Permissions**: Top-level `permissions: contents: read` on every workflow; `id-token: write` is scoped strictly to OIDC jobs.
- **No Long-Lived AWS Keys**: All AWS interactions use temporary STS credentials via `aws-actions/configure-aws-credentials@v4`.
- **No Automatic Production Applies**: `pull_request` and `push` events only validate and scan; `infrastructure-deploy.yml` and `application-deploy.yml` require manual `workflow_dispatch` and protected GitHub Environment approvals.
- **Branch Protection Recommendations**:
  - Require pull requests before merging to `main` (1+ reviewer, dismiss stale approvals).
  - Require status checks: `Lint, Typecheck, Test & Build`, `Lint, Alembic Check & Pytest`, `Format, Init, Validate & Module Checks`, `Terraform Security Scan (Trivy & Checkov)`, and `Secret Scanning (Gitleaks)`.
  - Restrict force pushes and deletions on `main` and `develop`.
