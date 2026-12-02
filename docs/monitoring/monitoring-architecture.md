# CloudPro Monitoring, Reliability & Governance Architecture

This document explains how CloudPro integrates AWS CloudWatch, centralized JSON logging, Amazon SNS alerting, health checks, cost governance, security guardrail checks, and safe failure recovery.

## High-Level Data Flow

```
  React Dashboard (Developer & Super Admin)
        │  HTTPS / JWT RBAC
        ▼
  FastAPI Backend (`backend/app/api/monitoring.py`, `backend/app/api/health.py`)
   ├── /health, /health/live, /health/ready, /api/health
   ├── CloudWatch Metrics Reader (`aws_monitoring_service.py` via boto3)
   ├── Cost Governance Reader (`cost_governance_service.py` via AWS Cost Explorer + SKU estimates)
   ├── Security Guardrail Scanner (`security_compliance_service.py`)
   └── Structured JSON Logger (`logging_config.py` + `SecretRedactingFilter`)
        │
        ├──► Supabase Managed PostgreSQL (`monitoring_configurations`, `monitoring_alerts`, `security_findings`, `cost_records`, `deployment_logs`, `audit_logs`)
        ├──► AWS CloudWatch Metrics & Logs (`AWS/EC2`, `AWS/RDS`, `AWS/S3`, `CWAgent`)
        ├──► AWS Cost Explorer API (`us-east-1`)
        └──► Amazon SNS Topic (`SNS_ALERT_TOPIC_ARN`)
```

## Key Design Principles

1. **No Fabricated Telemetry**: When `AWS_MONITORING_ENABLED=false` or AWS credentials are missing, `collect_resource_metrics()` returns `dataSource: "AWS_NOT_CONFIGURED"` and `null` values instead of generating fake CPU/memory charts.
2. **Clear Cost Distinction**: `cost_governance_service.py` always labels SKU/storage calculations as `ESTIMATE` (`costSource: "ESTIMATE"`) and only populates `actualBilledMonthToDateUsd` (`costSource: "AWS_COST_EXPLORER"`) when `COST_EXPLORER_ENABLED=true` and AWS Cost Explorer returns real billing data.
3. **Secret Redaction**: `SecretRedactingFilter` and `redact_sensitive_text()` scrub `DATABASE_URL` passwords, JWT Bearer tokens, and AWS access key IDs (`AKIA...`) before logs reach stdout, `deployment_logs`, or CloudWatch Logs.
4. **Probes & Dependency Health**:
   - `GET /health` — lightweight API alive response
   - `GET /health/live` — container liveness probe
   - `GET /health/ready` — verifies Supabase PostgreSQL and Redis (when `WORKER_DISPATCH_MODE=celery`), returning HTTP `503` without leaking credentials on degradation
   - `GET /api/health` — sanitized status summary consumed by the CloudPro React UI
5. **Safe Failure Recovery**: `POST /api/admin/deployments/{id}/retry` only retries `FAILED` deployments that have not yet entered the `APPLY` phase (`approved_for_apply_by_id IS NULL`) and are below `max_retries`. Apply-phase failures are never blindly auto-retried or auto-destroyed to prevent partial-state corruption.
