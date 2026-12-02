output "db_arn" {
  value = aws_db_instance.this.arn
}

output "db_endpoint" {
  value = aws_db_instance.this.endpoint
}

output "master_user_secret_arn" {
  description = "AWS Secrets Manager ARN holding managed database credentials (never outputs secret values)."
  value       = try(aws_db_instance.this.master_user_secret[0].secret_arn, null)
}
