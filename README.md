<div align="center">

# CloudPro

### Self-Service AWS Cloud Infrastructure Platform

**Request cloud servers, storage, and databases in minutes—with built-in approvals, security checks, and cost tracking.**

[![React](https://img.shields.io/badge/Frontend-React_%2B_TypeScript-2563EB?style=for-the-badge&logo=react&logoColor=white)](./src)
[![FastAPI](https://img.shields.io/badge/Backend-Python_%2B_FastAPI-059669?style=for-the-badge&logo=fastapi&logoColor=white)](./backend)
[![PostgreSQL](https://img.shields.io/badge/Database-Supabase_PostgreSQL-336791?style=for-the-badge&logo=postgresql&logoColor=white)](./backend/migrations)
[![Terraform](https://img.shields.io/badge/Automation-Terraform_%2B_AWS-7C3AED?style=for-the-badge&logo=terraform&logoColor=white)](./terraform)
[![GitHub Actions](https://img.shields.io/badge/CI%2FCD-GitHub_Actions-111827?style=for-the-badge&logo=githubactions&logoColor=white)](./.github/workflows)

</div>

---

## What Problem Does CloudPro Solve?

In many tech companies, developers who need a cloud server, file bucket, or database have to open a support ticket and wait days for a Cloud Engineer to set it up manually. On the other hand, giving every developer direct access to AWS often leads to security mistakes and unexpected cloud bills.

**CloudPro solves both problems in one web application:**
* **Developers** fill out a simple form to request AWS resources and watch the deployment happen step by step.
* **Platform Administrators** review requests, enforce company budgets and limits, approve deployments, and monitor everything from one dashboard.

---

## How It Works

1. **Request:** A developer logs in and requests an **EC2 server**, **S3 storage bucket**, or **RDS database**.
2. **Automatic Check:** CloudPro immediately checks company rules (approved regions, sizes, and user limits) and saves the request.
3. **Admin Approval:** A Super Admin reviews the request and approves or rejects it.
4. **Automated Cloud Build:** Once approved and confirmed, **Terraform** automatically builds the resources inside **AWS** and saves the live details back to the dashboard.
5. **Monitor & Clean Up:** Admins and developers track resource health, security posture, and costs—and can safely shut down unused resources with one click.

---

## Architecture Overview

<p align="center">
  <img src="./docs/assets/system-architecture.svg" alt="CloudPro System Architecture" width="100%" />
</p>

## Step-by-Step Deployment Flow

<p align="center">
  <img src="./docs/assets/provisioning-lifecycle.svg" alt="CloudPro Deployment Flow" width="100%" />
</p>

---

## Key Features

* **Two Dedicated Portals:** Separate sign-in experiences for **Developers** and **Super Admins**.
* **Invite-Only Security:** Only users added by a Super Admin can log in, with role tags (e.g., *Software Developer*, *Data Engineer*, *DevOps*) and mandatory password changes on first login.
* **Approval & Safety Gates:** No cloud resource is created without an administrator reviewing both the request and the planned AWS changes first.
* **Live AWS Sync & Teardown:** Detects if resources were stopped or deleted directly in AWS, and allows admins to cleanly remove unused cloud resources from CloudPro.
* **Monitoring, Costs & Audit Trail:** Tracks live AWS health metrics, alerts, monthly cost estimates vs. AWS billing, security checks, and a full activity history.
* **Automated Testing & CI/CD:** Protected by automated tests (33 backend checks + frontend checks), Docker containers, and 7 GitHub Actions workflows.

---

## Technologies Used

* **User Interface:** React, TypeScript, Tailwind CSS
* **Backend API:** Python, FastAPI, SQLAlchemy, Alembic
* **Database:** PostgreSQL (Supabase)
* **Cloud & Automation:** AWS (EC2, S3, RDS, CloudWatch, SNS, Cost Explorer, IAM), Terraform
* **DevOps & Testing:** Docker, GitHub Actions, Pytest

---

<details>
<summary><strong>For Engineers: Local Setup, Running Tests & Technical Documentation</strong></summary>

### Quick Start

1. **Backend (`backend/`)**
   ```bash
   cd backend
   python -m venv .venv
   pip install -r requirements.txt
   cp .env.example .env
   # Add your PostgreSQL DATABASE_URL and a 32+ char JWT_SECRET_KEY in backend/.env
   alembic upgrade head
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

2. **Frontend (repo root)**
   ```bash
   cp .env.example .env.local
   npm install
   npm run dev
   ```

3. **Run Automated Tests**
   ```bash
   cd backend && pytest -v
   npm run lint && npx tsc -b --noEmit && npm test && npm run build
   terraform fmt -check -recursive terraform
   ```

### Technical Guides
* [Provisioning Architecture](./docs/PROVISIONING_ARCHITECTURE.md)
* [CI/CD & AWS OIDC Setup](./docs/ci-cd/github-actions-architecture.md) · [OIDC Guide](./docs/ci-cd/aws-oidc-setup.md)
* [Monitoring, IAM Permissions & Cost Governance](./docs/monitoring/monitoring-architecture.md) · [IAM Policies](./docs/monitoring/iam-permissions.md)

</details>
