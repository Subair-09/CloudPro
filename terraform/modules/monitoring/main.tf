resource "aws_cloudwatch_log_group" "platform" {
  name              = "/cloudpro/${lower(var.environment)}/${var.name_prefix}"
  retention_in_days = var.environment == "Production" ? 90 : 30

  tags = merge(var.tags, {
    Name        = "${var.name_prefix}-logs"
    Environment = var.environment
  })
}

resource "aws_sns_topic" "alerts" {
  name_prefix = "cp-${substr(var.name_prefix, 0, 20)}-"

  tags = merge(var.tags, {
    Name        = "${var.name_prefix}-alerts"
    Environment = var.environment
  })
}

resource "aws_sns_topic_subscription" "email" {
  for_each = toset(var.alert_notification_emails)

  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = each.value
}

resource "aws_cloudwatch_metric_alarm" "ec2_high_cpu" {
  count = var.resource_type == "EC2" && var.ec2_instance_id != "" ? 1 : 0

  alarm_name          = "${var.name_prefix}-ec2-high-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/EC2"
  period              = 300
  statistic           = "Average"
  threshold           = var.cpu_threshold_pct
  alarm_description   = "Triggers when EC2 CPU utilization exceeds ${var.cpu_threshold_pct}%"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]

  dimensions = {
    InstanceId = var.ec2_instance_id
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "ec2_status_check" {
  count = var.resource_type == "EC2" && var.ec2_instance_id != "" ? 1 : 0

  alarm_name          = "${var.name_prefix}-ec2-status-check"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 2
  metric_name         = "StatusCheckFailed"
  namespace           = "AWS/EC2"
  period              = 60
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "Triggers on EC2 system or instance status check failure"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    InstanceId = var.ec2_instance_id
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_high_cpu" {
  count = var.resource_type == "RDS" && var.rds_instance_id != "" ? 1 : 0

  alarm_name          = "${var.name_prefix}-rds-high-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = var.cpu_threshold_pct
  alarm_description   = "Triggers when RDS CPU utilization exceeds ${var.cpu_threshold_pct}%"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    DBInstanceIdentifier = var.rds_instance_id
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_low_storage" {
  count = var.resource_type == "RDS" && var.rds_instance_id != "" ? 1 : 0

  alarm_name          = "${var.name_prefix}-rds-low-storage"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 1
  metric_name         = "FreeStorageSpace"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = var.rds_free_storage_min_bytes
  alarm_description   = "Triggers when RDS free storage drops below configured threshold"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    DBInstanceIdentifier = var.rds_instance_id
  }

  tags = var.tags
}
