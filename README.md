# CloudPro — Self-Service AWS Cloud Infrastructure Provisioning Platform

[![React](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript%20%2B%20Tailwind-2563EB?logo=react&logoColor=white)](./src)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLAlchemy%20%2B%20Alembic-059669?logo=fastapi&logoColor=white)](./backend)
[![PostgreSQL](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-336791?logo=postgresql&logoColor=white)](./backend/migrations)
[![Terraform](https://img.shields.io/badge/IaC-Terraform%20Modular%20AWS-7C3AED?logo=terraform&logoColor=white)](./terraform)
[![GitHub Actions](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions%20%2B%20AWS%20OIDC-111827?logo=githubactions&logoColor=white)](./.github/workflows)

**CloudPro** is an enterprise internal developer platform (IDP) that enables engineering teams to request and monitor **AWS infrastructure** (`EC2`, `S3`, `RDS`) through a role-based web dashboard—replacing manual infrastructure tickets with policy-enforced validation, **Super Admin approval gates**, two-phase **Terraform** execution (`plan` → `apply` / `destroy`), **AWS CloudWatch** observability, and **GitHub Actions OIDC** CI/CD pipelines.

---

## Architecture Overview

CloudPro separates **runtime self-service provisioning** from **CI/CD software & infrastructure delivery**:

```text
  ┌──────────────────────────┐
  │  React + TypeScript UI   │  Developer Portal (/login) & Super Admin Console (/admin/login)
  └────────────┬─────────────┘
               │ HTTPS + JWT RBAC
               ▼
  ┌──────────────────────────┐
  │     FastAPI Backend      │  Policy Validation, Quotas, Audit Logs, Drift Sync, Health Probes
  └─────┬──────────────┬─────┘
        │              │
        ▼              ▼
  ┌───────────┐  ┌───────────────────────────┐
  │ Supabase  │  │ Background Worker / Celery│  Isolated Workspaces (plan → review → apply / destroy)
  │ Postgres  │  └─────────────┬─────────────┘
  └───────────┘                │
                               ▼
                 ┌───────────────────────────┐
                 │         AWS Cloud         │  EC2, S3, RDS, VPC, CloudWatch, SNS, Cost Explorer
                 └───────────────────────────┘
```

Around this runtime flow, **7 reusable GitHub Actions workflows** automate linting, frontend/backend test suites, `terraform fmt` & `validate`, security scanning, multi-stage non-root Docker builds, database migration gating, and keyless AWS deployments via **OpenID Connect (OIDC)**.

---

## Key Capabilities

### 1. Self-Service Provisioning & Policy Guardrails
* Conditional request workflows for **EC2 Instances**, **S3 Buckets**, and **RDS Databases**
* Server-side policy & quota enforcement before submission and re-validated prior to approval (`approve_request`):
  * Approved AWS regions per environment (`Development`, `Staging`, `Production`)
  * Instance SKU allowlists with estimated hourly cost tracking
  * EBS storage limits, S3 storage tier restrictions, RDS availability toggles, and per-developer resource quotas

### 2. Two-Phase Terraform Provisioning (`Plan` → `Apply` Gate)
* **Phase 1 (`QUEUED` → `PLANNING` → `PLAN_REVIEW`):** Approving a request creates a tracked deployment job (`DEP-YYYY-NNNN`) with an isolated state key, validates HCL formatting/syntax, and generates a `tfplan`.
* **Phase 2 (`PLAN_REVIEW` → `APPLYING` → `DEPLOYED`):** Requires explicit Super Admin authorization (`POST /api/admin/deployments/{id}/apply`).
* **Failure Safety:** Pre-apply transient errors allow bounded retries (`TERRAFORM_MAX_RETRIES`), while apply-phase failures block blind auto-retries and preserve state for investigation.
* **Flexible State Backends:** Automatically configures S3 remote state (`backend "s3" {}`) when `TERRAFORM_STATE_BUCKET` is provided, or isolated per-job local state (`backend "local" {}`) during local runs.

### 3. Zero-Trust Access Control & Invite-Only Onboarding
* **Invite-Only Platform:** No public signup endpoint—only users provisioned by a Super Admin can sign in.
* **Engineering Role Tags:** Super Admins assign discipline tags (`Software Developer`, `Data Engineer`, `DevOps / SRE`, `Cloud Engineer`, `ML Engineer`, `Security Engineer`, or custom tags) and filter the directory by tag.
* **Mandatory First-Login Password Reset:** Newly created accounts and admin-reset accounts are locked behind `/change-password` (`must_change_password = true`) until the user replaces their temporary password with a personal one.
* **Session & Log Hygiene:** Short-lived JWT access tokens, rotating refresh tokens persisted in PostgreSQL, and automatic credential redaction (`SecretRedactingFilter`) across application logs and Terraform output.

### 4. Monitoring, Cost Governance, Security & Drift Sync
* **AWS CloudWatch Metrics & Alarms:** Collects live `AWS/EC2`, optional `CWAgent` (memory/disk), `AWS/RDS`, and `AWS/S3` telemetry via `boto3`, clearly reporting `AWS_NOT_CONFIGURED` instead of fabricating placeholder metrics when disabled.
* **Alerting & Health Probes:** Terraform-managed CloudWatch Alarms + Amazon SNS notifications on failures, plus `/health`, `/health/live`, `/health/ready`, and `/api/health` dependency checks.
* **Cost Governance:** Separates configured SKU/storage estimates (`ESTIMATE`) from real **AWS Cost Explorer** billing (`AWS_COST_EXPLORER`) and tracks monthly budget utilization.
* **Security Guardrail Checks:** Evaluates S3 public access/encryption, EC2 IMDSv2/EBS encryption/SG rules, and RDS private subnet/encryption posture (clearly scoped as internal platform guardrails).
* **Live AWS Drift Sync & Safe Teardown:** `sync-aws` checks live AWS state (`ec2:DescribeInstances`, `s3:HeadBucket`, `rds:DescribeDBInstances`) to detect console deletions/stops, while **Destroy** runs `terraform destroy` cleanly across all associated VPC/network/compute resources.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, Lucide React |
| **Backend API** | Python, FastAPI, SQLAlchemy ORM, Pydantic v2, PyJWT, Passlib/bcrypt, boto3 |
| **Database & Migrations** | Supabase Managed PostgreSQL (`psycopg` + SSL + pooler support), Alembic (`0001`–`0004`) |
| **Async Workers** | Celery + Redis (plus in-process thread & eager test modes) |
| **Infrastructure as Code** | Terraform (`>= 1.10`), AWS Provider (`~> 5.0`), modular `ec2`, `s3`, `rds`, `networking`, `monitoring` |
| **Containers & CI/CD** | Multi-stage non-root Dockerfiles, Nginx, Docker Compose, GitHub Actions (AWS OIDC) |
| **Testing** | Pytest (`33` backend tests), Node test runner, Oxlint, `tsc`, Terraform `fmt`/`validate` |

---

## Repository Structure

```text
.
├── .github/workflows/          # 7 CI/CD workflows (frontend, backend, terraform, security, docker, infra/app deploy)
├── backend/
│   ├── app/
│   │   ├── api/                # Auth, requests, admin, developer, infrastructure, monitoring, health routers
│   │   ├── core/               # Settings, database pooling/SSL, security, structured redacting logger, seed
│   │   ├── models/             # SQLAlchemy models (users, requests, deployments, resources, logs, governance)
│   │   ├── schemas/            # Pydantic request/response contracts
│   │   ├── services/           # Business logic, Terraform runner/mapper, CloudWatch, Cost Explorer, Security scan
│   │   └── worker/             # Celery app & task dispatchers
│   ├── migrations/             # Alembic migrations (0001 through 0004)
│   ├── tests/                  # 33 Pytest integration & governance tests (mocked AWS, enforced FKs)
│   ├── .env.example            # Backend environment variable template
│   └── Dockerfile              # Non-root multi-stage FastAPI container
├── docs/
│   ├── PROVISIONING_ARCHITECTURE.md
│   ├── ci-cd/                  # OIDC, Docker, Terraform deploy, recovery & workflow docs
│   └── monitoring/             # CloudWatch setup, CWAgent config, IAM least-privilege policies, SNS, Budgets, troubleshooting
├── src/
│   ├── components/             # AppShell, Sidebar, TopNav, badges, dialogs, terminal log viewer
│   ├── constants/              # AWS region catalog
│   ├── context/                # AuthContext & ToastContext
│   ├── pages/                  # Auth (Developer, Admin, First-Login Reset), Developer & Super Admin portals
│   ├── routes/                 # RBAC & first-login password-reset route guards
│   └── services/               # Typed API client & domain services
├── terraform/
│   ├── modules/                # ec2, s3, rds, networking, monitoring (CloudWatch Logs/Alarms + SNS)
│   ├── environments/           # Environment tfvars templates
│   ├── main.tf                 # Root orchestration
│   ├── providers.tf            # AWS provider & default tags
│   └── versions.tf             # Terraform & remote S3 backend block
├── docker-compose.yml          # Local PostgreSQL, Redis, FastAPI, Celery worker & Nginx frontend stack
├── Dockerfile                  # Non-root multi-stage Vite + Nginx container
└── .env.example                # Frontend environment variable template
```

---

## Quick Start (Local Development)

### Prerequisites
* **Node.js 20+** and **npm**
* **Python 3.12+**
* **Terraform `>= 1.10`** (optional `TERRAFORM_EXECUTION_MODE=mock` if testing without AWS)
* **PostgreSQL / Supabase** connection string (or Docker Compose for local Postgres + Redis)

### 1. Backend Setup
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
```

Edit `backend/.env` with at minimum:
```env
DATABASE_URL=postgresql+psycopg://postgres:<password>@<host>:5432/postgres?sslmode=require
JWT_SECRET_KEY=<at-least-32-random-characters>
WORKER_DISPATCH_MODE=thread
TERRAFORM_EXECUTION_MODE=real   # or "mock" without AWS credentials
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=<strong-bootstrap-password>
```
*(Tip: For Supabase on IPv4 networks, use the **Session Pooler** or **Transaction Pooler** URI from **Supabase -> Connect** and URL-encode special characters like `@` as `%40` in passwords.)*

Run database migrations and start FastAPI:
```bash
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend Setup
From the repository root:
```bash
cp .env.example .env.local
npm install
npm run dev
```

Open:
* **Developer Portal:** `http://localhost:5173/login`
* **Super Admin Console:** `http://localhost:5173/admin/login`
* **API Health & OpenAPI Docs:** `http://127.0.0.1:8000/api/health` · `http://127.0.0.1:8000/docs`

### 3. Docker Compose (Full Stack with Postgres, Redis & Celery)
```bash
docker compose up --build
```

---

## Verification & Testing

### Backend (Pytest)
```bash
cd backend
pytest -v
```
Runs **33 tests** against an isolated SQLite database with `PRAGMA foreign_keys=ON` and mocked AWS clients—covering RBAC, invite-only access, forced first-login password resets, request/policy validation, Terraform lifecycle gating, Alembic migrations, CloudWatch/Cost Explorer mocks, drift sync, destroy teardown, log redaction, and GitHub Actions workflow validation.

### Frontend & Terraform
```bash
npm run lint
npx tsc -b --noEmit
npm test
npm run build
terraform fmt -check -recursive terraform
```

---

## Documentation

* **Provisioning Architecture:** [docs/PROVISIONING_ARCHITECTURE.md](./docs/PROVISIONING_ARCHITECTURE.md)
* **CI/CD & AWS OIDC Guides:** [docs/ci-cd/github-actions-architecture.md](./docs/ci-cd/github-actions-architecture.md) · [docs/ci-cd/aws-oidc-setup.md](./docs/ci-cd/aws-oidc-setup.md) · [docs/ci-cd/terraform-deployment.md](./docs/ci-cd/terraform-deployment.md)
* **Monitoring, IAM & Governance Guides:** [docs/monitoring/monitoring-architecture.md](./docs/monitoring/monitoring-architecture.md) · [docs/monitoring/iam-permissions.md](./docs/monitoring/iam-permissions.md) · [docs/monitoring/cloudwatch-setup.md](./docs/monitoring/cloudwatch-setup.md) · [docs/monitoring/cloudwatch-agent.md](./docs/monitoring/cloudwatch-agent.md) · [docs/monitoring/sns-notifications.md](./docs/monitoring/sns-notifications.md) · [docs/monitoring/cost-and-budgets.md](./docs/monitoring/cost-and-budgets.md) · [docs/monitoring/troubleshooting.md](./docs/monitoring/troubleshooting.md)
