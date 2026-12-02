# Required IAM Permissions (Monitoring, Logging, SNS & Cost Governance)

Attach the following least-privilege IAM policy statements to the **CloudPro backend / worker execution role** (in addition to Terraform provisioning permissions). Never embed root credentials or long-lived personal access keys in application code.

## 1. CloudWatch Metrics & Logs Policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudWatchMetricsRead",
      "Effect": "Allow",
      "Action": [
        "cloudwatch:GetMetricStatistics",
        "cloudwatch:GetMetricData",
        "cloudwatch:ListMetrics",
        "cloudwatch:DescribeAlarms"
      ],
      "Resource": "*"
    },
    {
      "Sid": "CloudWatchLogsShipping",
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogStreams"
      ],
      "Resource": "arn:aws:logs:*:*:log-group:/cloudpro/*"
    }
  ]
}
```

## 2. Amazon SNS Alert Publishing Policy

Scope `Resource` to the provisioned CloudPro SNS topic ARN:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublishPlatformAlerts",
      "Effect": "Allow",
      "Action": ["sns:Publish"],
      "Resource": "arn:aws:sns:*:*:cp-*"
    }
  ]
}
```

## 3. AWS Cost Explorer & Budgets Read Policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CostExplorerAndBudgetsRead",
      "Effect": "Allow",
      "Action": [
        "ce:GetCostAndUsage",
        "ce:GetCostForecast",
        "budgets:ViewBudget",
        "budgets:DescribeBudget"
      ],
      "Resource": "*"
    }
  ]
}
```

## 4. EC2 Managed Instance Profile (CloudWatch Agent)

For provisioned EC2 instances emitting OS metrics, attach AWS managed policy:
- `arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy`
- `arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore`
