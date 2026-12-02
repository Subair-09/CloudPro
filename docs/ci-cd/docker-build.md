# Docker Build & Container Publishing Guide

## 1. Multi-Stage Dockerfiles

- **Frontend (`Dockerfile`)**:
  - Stage 1 (`node:22-alpine`): Runs `npm ci` and `npm run build` with `VITE_API_BASE_URL`.
  - Stage 2 (`nginx:1.27-alpine`): Serves static `dist/` under non-root user `nginx` on port `8080` with `/healthz` healthcheck and strict security headers (`nginx.conf`).
- **Backend (`backend/Dockerfile`)**:
  - Stage 1 (`python:3.12-slim`): Installs dependencies into `/opt/venv`.
  - Stage 2 (`python:3.12-slim`): Copies `/opt/venv`, `app/`, `migrations/`, and `alembic.ini` under non-root system user `cloudpro` with `/api/health` healthcheck.
- **`.dockerignore`**: Prevents `.env`, `backend/.env`, `.venv`, `node_modules`, `.git`, and `.tfstate` files from ever entering Docker build contexts.

---

## 2. Image Tagging, Scanning & Publishing (`docker-build.yml`)

- Every PR and push builds both images and runs **Trivy** (`CRITICAL,HIGH`, `ignore-unfixed: true`)—failing the workflow on unmitigated critical/high vulnerabilities.
- Images are tagged with `sha-<commit>` and semver release tags (`v*`) via `docker/metadata-action@v5`.
- Pushing to **Amazon ECR** only occurs when `push_images == true` and `ECR_REGISTRY` is configured, using OIDC (`AWS_ECR_ROLE_ARN`) and `aws-actions/amazon-ecr-login@v2`.
