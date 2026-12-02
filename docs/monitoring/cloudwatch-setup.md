# AWS CloudWatch Setup Guide

CloudPro uses AWS CloudWatch for resource metrics, centralized log aggregation, and threshold alarms.

## 1. Terraform Monitoring Module

The reusable Terraform module at `terraform/modules/monitoring/` provisions:

- `aws_cloudwatch_log_group.platform`: `/cloudpro/<environment>/<name_prefix>` (30-day retention in non-prod, 90 days in `Production`)
- `aws_sns_topic.alerts`: SNS topic for CloudWatch alarms and platform notifications
- `aws_sns_topic_subscription.email`: Optional email subscriptions populated from `var.alert_notification_emails`
- `aws_cloudwatch_metric_alarm`:
  - `ec2_high_cpu` (`AWS/EC2` `CPUUtilization` > `var.cpu_threshold_pct` over two 5-minute periods)
  - `ec2_status_check` (`AWS/EC2` `StatusCheckFailed` >= 1 over two 1-minute periods)
  - `rds_high_cpu` (`AWS/RDS` `CPUUtilization` > `var.cpu_threshold_pct`)
  - `rds_low_storage` (`AWS/RDS` `FreeStorageSpace` < `var.rds_free_storage_min_bytes`)

## 2. Backend Environment Variables

Set these variables in `backend/.env` when connecting to a live AWS account:

```env
AWS_DEFAULT_REGION=eu-west-1
AWS_MONITORING_ENABLED=true
CLOUDWATCH_LOG_GROUP=/cloudpro/platform
CLOUDWATCH_AGENT_NAMESPACE=CWAgent
```

Ensure standard AWS credentials (`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` or an attached ECS/EC2 IAM Role) are available to the FastAPI API and Celery worker containers.

## 3. Enabling S3 Daily Storage Metrics

AWS publishes `BucketSizeBytes` and `NumberOfObjects` under `AWS/S3` once per 24 hours automatically at no extra charge for standard buckets. Request metrics (1-minute granularity) require enabling an S3 Metrics Configuration filter in the bucket if needed later.
