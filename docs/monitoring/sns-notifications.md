# Amazon SNS Alerting & Threshold Configuration

CloudPro emits operational alerts on:
- Terraform `PLAN` or `APPLY` execution failures (`provisioning_service.py`)
- AWS CloudWatch Alarm triggers configured in `terraform/modules/monitoring/main.tf` (EC2 CPU, EC2 status check failure, RDS CPU, RDS low storage)

## 1. Configure SNS Topic

Option A — Reuse the SNS topic created by `terraform/modules/monitoring`:
1. Copy output `sns_topic_arn` from Terraform apply outputs.
2. Set `SNS_ALERT_TOPIC_ARN=<topic-arn>` and `AWS_MONITORING_ENABLED=true` in `backend/.env`.

Option B — Subscribe notification emails without hardcoding personal addresses:
- Supply team/distribution emails at runtime via Terraform variable `alert_notification_emails = ["oncall@example.com"]`, OR configure recipients in **Admin -> Monitoring & Alerts** (`PATCH /api/monitoring/config`).
- AWS sends a confirmation email to each subscriber; the recipient must click **Confirm subscription** before AWS delivers SNS emails.

## 2. Configure Thresholds in CloudPro

Super Admins can adjust thresholds in the **Admin Monitoring** view (`PATCH /api/monitoring/config`):
- `cpuHighThresholdPct` (default `80.0`)
- `rdsCpuHighThresholdPct` (default `80.0`)
- `rdsFreeStorageMinGb` (default `10.0`)
- `monthlyBudgetUsd` (default `500.0`)
- `alertEmailEnabled` (`true` / `false`)
- `snsTopicArn`
- `cloudwatchAgentEnabled` (`true` / `false`)
