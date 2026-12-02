<div align="center">

# CloudPro

### Self-Service AWS Cloud Infrastructure Provisioning, Governance & Observability Platform

*An internal developer platform (IDP) that enables engineers to self-service AWS infrastructure (`EC2`, `S3`, `RDS`) through policy-enforced request validation, Super Admin approval gates, two-phase Terraform automation, live CloudWatch monitoring, and keyless GitHub Actions OIDC CI/CD.*

[![React](https://img.shields.io/badge/React_19-TypeScript_%2B_Tailwind-2563EB?style=for-the-badge&logo=react&logoColor=white)](./src)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_%2B_SQLAlchemy-059669?style=for-the-badge&logo=fastapi&logoColor=white)](./backend)
[![PostgreSQL](https://img.shields.io/badge/Supabase-Managed_PostgreSQL-336791?style=for-the-badge&logo=postgresql&logoColor=white)](./backend/migrations)
[![Terraform](https://img.shields.io/badge/Terraform-Modular_AWS_IaC-7C3AED?style=for-the-badge&logo=terraform&logoColor=white)](./terraform)
[![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-CI%2FCD_%2B_OIDC-111827?style=for-the-badge&logo=githubactions&logoColor=white)](./.github/workflows)

[Architecture](#-system-architecture) • [Provisioning Flow](#-two-phase-provisioning-lifecycle) • [Engineering Highlights](#-engineering-highlights) • [Tech Stack](#-technology-stack) • [Quick Start](#-quick-start) • [Documentation](#-documentation)

</div>

---

## Why CloudPro?

Engineering teams lose velocity when developers wait on manual tickets for basic cloud resources—yet giving direct AWS Console access creates unmonitored spend, public S3 buckets, and security drift.

**CloudPro** bridges speed and governance in one platform:
* **Self-Service for Engineers:** Conditional request workflows for **EC2**, **S3**, and **RDS** with real-time deployment tracking, terminal logs, and live CloudWatch metrics.
* **Control Plane for Platform Admins:** Server-side region/SKU/storage quotas, **Super Admin approval gates**, two-step Terraform **`plan` → `apply`** authorization, AWS drift sync, and one-click `terraform destroy` teardown.
* **Security by Design:** Invite-only user onboarding with engineering role tags, mandatory first-login password resets, rotating JWT refresh tokens, automatic credential redaction in logs, and **keyless AWS OIDC** pipelines.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Web Portals (React + TypeScript + Tailwind)"]
        DevUI["Developer Portal (/login)"]
        AdminUI["Super Admin Console (/admin/login)"]
    end

    subgraph API["FastAPI Control Plane (Python)"]
        Auth["Auth & RBAC (JWT + First-Login Reset)"]
        Policy["Policy & Quota Validator"]
        Monitor["Monitoring, Cost & Security Services"]
        Sync["AWS Drift Sync & Destroy Service"]
    end

    subgraph Data["Persistence & Async Queue"]
        DB[("Supabase Managed PostgreSQL\n(SQLAlchemy + Alembic 0001-0004)")]
        Worker["Background Worker / Celery + Redis"]
    end

    subgraph IaC["Terraform Runner (Isolated Job Workspaces)"]
        TF["fmt -> init -> validate -> plan -> apply / destroy"]
        Modules["Modules: ec2 | s3 | rds | networking | monitoring"]
    end

    subgraph AWS["Amazon Web Services"]
        Compute["EC2 / VPC / Security Groups"]
        Storage["S3 Buckets"]
        RDS["RDS Databases"]
        Obs["CloudWatch Metrics, Logs, Alarms & SNS"]
        Billing["Cost Explorer & Budgets"]
    end

    subgraph CICD["GitHub Actions CI/CD"]
        Checks["Lint, TypeScript, 33 Pytest Tests, Trivy/IaC Scan"]
        OIDC["AWS OIDC (Keyless Deploy Workflows)"]
    end

    DevUI -->|HTTPS + JWT| Auth
    AdminUI -->|HTTPS + JWT| Auth
    Auth --> Policy
    Policy --> DB
    AdminUI -->|Approve Request| Worker
    Worker --> TF
    TF --> Modules
    Modules -->|Provision & Tag| Compute
    Modules -->|Provision & Tag| Storage
    Modules -->|Provision & Tag| RDS
    Modules -->|Alarms & Logs| Obs
    Monitor -->|boto3 Metrics| Obs
    Monitor -->|Billing API| Billing
    Sync -->|Describe / Destroy| Compute
    Sync -->|Head / Destroy| Storage
    Sync -->|Describe / Destroy| RDS
    API --> DB
    CICD -->|Verify & Build| API
    CICD -->|Verify & Build| Client
    OIDC -->|Short-Lived STS Credentials| AWS
```

---

## Two-Phase Provisioning Lifecycle

Rather than blindly executing `terraform apply` upon approval, CloudPro enforces an explicit **`PLAN_REVIEW`** gate and full auditability from request to teardown:

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Engineer
    participant UI as React Portal
    participant API as FastAPI Backend
    participant DB as Supabase Postgres
    actor Admin as Super Admin
    participant TF as Terraform Worker
    participant AWS as AWS Cloud

    Dev->>UI: Submit EC2 / S3 / RDS Request
    UI->>API: POST /api/requests
    API->>API: Validate Region, SKU, Storage & Per-Dev Quota
    API->>DB: Save Request (PENDING_APPROVAL) + Audit Log

    Admin->>UI: Review Pending Request
    UI->>API: PATCH /api/admin/requests/{id}/approve
    API->>API: Re-validate Latest Policies
    API->>DB: Atomic Commit (APPROVED + DEP-YYYY-NNNN QUEUED)
    API->>TF: Dispatch Plan Phase
    TF->>AWS: terraform init, validate & plan
    TF->>DB: Save tfplan Summary -> Status: PLAN_REVIEW

    Admin->>UI: Inspect Plan & Authorize Apply
    UI->>API: POST /api/admin/deployments/{id}/apply
    TF->>AWS: terraform apply (Isolated State)
    AWS-->>TF: Instance ID / ARN / Private IP / Endpoint
    TF->>DB: Persist Resource Inventory -> Status: DEPLOYED
    UI-->>Dev: Live Resource Details & CloudWatch Metrics
```

---

## Engineering Highlights

| Area | What Was Engineered |
|---|---|
| **Two-Stage Terraform Safety** | Splits provisioning into `plan` → `PLAN_REVIEW` → explicit Admin `apply`. Bounded retries handle transient pre-apply errors, while apply-phase failures block blind retries (`HTTP 409`) and preserve state for investigation. |
| **Isolated & Flexible State** | Generates unique state keys per deployment (`deployments/<env>/<app>/<dep_id>/terraform.tfstate`). Supports remote S3 backend (`use_lockfile = true`, `encrypt = true`) in production and isolated local state automatically when no state bucket is configured. |
| **PostgreSQL Production Hardening** | Configured for Supabase Managed PostgreSQL with SSL (`sslmode=require`), PgBouncer pooler compatibility (`prepare_threshold=None`), atomic approval + job creation (`db.flush()` before child log inserts), and `PRAGMA foreign_keys=ON` enforced in tests. |
| **Invite-Only Auth & Role Tags** | Zero public signup endpoints. Super Admins provision accounts with discipline tags (`Software Developer`, `Data Engineer`, `DevOps / SRE`, `ML Engineer`, etc.) and temporary passwords, locking platform routes (`HTTP 403`) until the user completes `/change-password` on first login. |
| **Honest Telemetry & Cost Governance** | Queries live `AWS/EC2`, `CWAgent`, `AWS/RDS`, and `AWS/S3` metrics when enabled—returning `AWS_NOT_CONFIGURED` cleanly instead of fake charts. Separates SKU/storage estimates (`ESTIMATE`) from real **AWS Cost Explorer** billing (`AWS_COST_EXPLORER`). |
| **Live AWS Drift Sync & Teardown** | `sync-aws` detects console-level deletions/stops via `ec2:DescribeInstances`, `s3:HeadBucket`, and `rds:DescribeDBInstances`, while Admin **Destroy** executes `terraform destroy` to clean up all underlying VPC/subnet/security resources without orphaned infrastructure. |
| **Keyless CI/CD (7 Workflows)** | Reusable GitHub Actions pipelines validate frontend/backend code, `terraform fmt`/`validate`, security scans, and multi-stage non-root Docker builds, authenticating to AWS with short-lived **OIDC** tokens (`id-token: write`). |

---

## Technology Stack

* **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Lucide React
* **Backend:** Python, FastAPI, SQLAlchemy ORM, Pydantic v2, PyJWT, Passlib / bcrypt, `boto3`
* **Database & Migrations:** Supabase Managed PostgreSQL (`psycopg` v3), Alembic (`0001`–`0004`)
* **Async Execution:** Celery + Redis (plus threaded & eager local modes)
* **Infrastructure as Code:** Terraform (`>= 1.10`), AWS Provider (`~> 5.0`), modular `ec2`, `s3`, `rds`, `networking`, `monitoring`
* **DevOps & Containers:** Multi-stage non-root Dockerfiles, Nginx, Docker Compose, GitHub Actions (AWS OIDC)
* **Verification:** Pytest (`33` backend tests), Node test runner (`3` frontend tests), Oxlint, TypeScript `tsc`, Terraform `fmt`/`validate`

---

## Repository Structure

```text
.
├── .github/workflows/          # 7 reusable CI/CD workflows (frontend, backend, terraform, security, docker, deploy)
├── backend/
│   ├── app/
│   │   ├── api/                # Routers: auth, requests, admin, developer, infrastructure, monitoring, health
│   │   ├── core/               # Config, DB pooling/SSL, security, secret-redacting JSON logger, bootstrap seed
│   │   ├── models/             # SQLAlchemy models (users, requests, deployments, resources, governance)
│   │   ├── schemas/            # Pydantic validation contracts
│   │   ├── services/           # Provisioning engine, Terraform runner/mapper, CloudWatch, Cost, Security, Sync
│   │   └── worker/             # Celery app & task dispatchers
│   ├── migrations/             # Alembic migrations (0001 through 0004)
│   ├── tests/                  # 33 Pytest integration & governance tests (mocked AWS, enforced FKs)
│   ├── .env.example            # Backend environment template (no secrets committed)
│   └── Dockerfile              # Non-root multi-stage FastAPI container
├── docs/
│   ├── PROVISIONING_ARCHITECTURE.md
│   ├── ci-cd/                  # AWS OIDC setup, Docker, Terraform deploy, recovery & workflow docs
│   └── monitoring/             # CloudWatch setup, CWAgent config, IAM least-privilege policies, SNS, Budgets
├── src/
│   ├── components/             # AppShell, Sidebar, TopNav, status badges, confirm dialogs, terminal log viewer
│   ├── constants/              # AWS region metadata
│   ├── context/                # AuthContext & ToastContext
│   ├── pages/                  # Login, First-Login Password Reset, Developer Portal & Super Admin Console
│   ├── routes/                 # RBAC & first-login reset route guards
│   └── services/               # Typed API client & domain services
├── terraform/
│   ├── modules/                # Reusable modules: ec2, s3, rds, networking, monitoring
│   ├── environments/           # Environment variable templates
│   ├── main.tf                 # Root module orchestration
│   ├── providers.tf            # AWS provider & default resource tags
│   └── versions.tf             # Provider constraints & remote S3 backend configuration
├── docker-compose.yml          # Full local stack (PostgreSQL, Redis, FastAPI, Celery worker, Nginx)
├── Dockerfile                  # Non-root multi-stage React + Nginx container
└── .env.example                # Frontend environment template
```

---

## Quick Start

### 1. Backend Setup (FastAPI + PostgreSQL)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
```

Configure `backend/.env`:
```env
DATABASE_URL=postgresql+psycopg://postgres:<url_encoded_password>@<pooler_host>:5432/postgres?sslmode=require
JWT_SECRET_KEY=<at-least-32-random-characters>
WORKER_DISPATCH_MODE=thread
TERRAFORM_EXECUTION_MODE=real   # Use "mock" for local testing without AWS credentials
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=<strong-bootstrap-password>
```
> **Supabase IPv4 Tip:** Use the **Session Pooler** or **Transaction Pooler** URI from **Supabase → Connect**, and URL-encode special password characters (e.g., `@` → `%40`).

Apply Alembic migrations and launch the API:
```bash
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend Setup (React + Vite)
```bash
cp .env.example .env.local
npm install
npm run dev
```

Open:
* **Developer Portal:** `http://localhost:5173/login`
* **Super Admin Console:** `http://localhost:5173/admin/login`
* **Health & OpenAPI Docs:** `http://127.0.0.1:8000/api/health` · `http://127.0.0.1:8000/docs`

### 3. Docker Compose (PostgreSQL + Redis + Celery + Nginx)
```bash
docker compose up --build
```

---

## Testing & Quality Checks

```bash
# Backend integration & governance suite (33 tests)
cd backend && pytest -v

# Frontend lint, TypeScript check, tests & production build
npm run lint
npx tsc -b --noEmit
npm test
npm run build

# Terraform formatting validation
terraform fmt -check -recursive terraform
```

---

## Documentation

* **Architecture:** [Provisioning Architecture](./docs/PROVISIONING_ARCHITECTURE.md)
* **CI/CD & Keyless AWS:** [GitHub Actions Architecture](./docs/ci-cd/github-actions-architecture.md) · [AWS OIDC Setup](./docs/ci-cd/aws-oidc-setup.md) · [Terraform Deployment](./docs/ci-cd/terraform-deployment.md) · [Deployment Recovery](./docs/ci-cd/deployment-recovery.md)
* **Monitoring & Governance:** [Monitoring Architecture](./docs/monitoring/monitoring-architecture.md) · [Least-Privilege IAM Policies](./docs/monitoring/iam-permissions.md) · [CloudWatch Setup](./docs/monitoring/cloudwatch-setup.md) · [CloudWatch Agent](./docs/monitoring/cloudwatch-agent.md) · [SNS Notifications](./docs/monitoring/sns-notifications.md) · [Cost & Budgets](./docs/monitoring/cost-and-budgets.md) · [Troubleshooting](./docs/monitoring/troubleshooting.md)
