output "aws_region" {
  description = "AWS region where the resource was provisioned."
  value       = var.aws_region
}

output "resource_type" {
  description = "Provisioned CloudPro resource type."
  value       = var.resource_type
}

output "resource_arn" {
  description = "Primary AWS ARN of the provisioned resource."
  value = (
    var.resource_type == "EC2" ? module.ec2[0].instance_arn :
    var.resource_type == "S3" ? module.s3[0].bucket_arn :
    var.resource_type == "RDS" && var.enable_rds_provisioning ? module.rds[0].db_arn :
    null
  )
}

output "ec2_instance_id" {
  description = "Provisioned EC2 instance ID."
  value       = var.resource_type == "EC2" ? module.ec2[0].instance_id : null
}

output "ec2_private_ip" {
  description = "Provisioned EC2 private IPv4 address."
  value       = var.resource_type == "EC2" ? module.ec2[0].private_ip : null
}

output "ec2_public_ip" {
  description = "Provisioned EC2 public IPv4 address (only populated when explicitly enabled)."
  value       = var.resource_type == "EC2" && var.enable_public_ip ? module.ec2[0].public_ip : null
}

output "s3_bucket_name" {
  description = "Provisioned S3 bucket name."
  value       = var.resource_type == "S3" ? module.s3[0].bucket_name : null
}

output "rds_endpoint" {
  description = "Provisioned RDS instance endpoint."
  value       = var.resource_type == "RDS" && var.enable_rds_provisioning ? module.rds[0].db_endpoint : null
}
