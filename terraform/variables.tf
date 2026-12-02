variable "aws_region" {
  description = "Approved AWS region for resource provisioning."
  type        = string
}

variable "environment" {
  description = "Deployment environment (Development, Staging, or Production)."
  type        = string
  validation {
    condition     = contains(["Development", "Staging", "Production"], var.environment)
    error_message = "Environment must be Development, Staging, or Production."
  }
}

variable "application_name" {
  description = "Normalized application, bucket, or database name."
  type        = string
}

variable "request_id" {
  description = "CloudPro request identifier (e.g. CP-2026-0001)."
  type        = string
  default     = "manual"
}

variable "deployment_id" {
  description = "CloudPro deployment job identifier (e.g. DEP-2026-0001)."
  type        = string
  default     = "manual"
}

variable "resource_type" {
  description = "Approved AWS resource type to provision (EC2, S3, or RDS)."
  type        = string
  validation {
    condition     = contains(["EC2", "S3", "RDS"], var.resource_type)
    error_message = "resource_type must be EC2, S3, or RDS."
  }
}

variable "instance_type" {
  description = "Approved EC2 instance type or RDS instance class."
  type        = string
  default     = "t3.medium"
}

variable "storage_size_gb" {
  description = "Requested storage allocation in GiB."
  type        = number
  default     = 50
}

variable "storage_tier" {
  description = "S3 storage class label."
  type        = string
  default     = "Standard (S3)"
}

variable "database_engine" {
  description = "RDS database engine when resource_type is RDS."
  type        = string
  default     = "PostgreSQL"
}

variable "enable_rds_provisioning" {
  description = "Explicit cost-control gate for RDS provisioning (disabled by default)."
  type        = bool
  default     = false
}

variable "enable_public_ip" {
  description = "Whether EC2 instances receive a public IP (must remain false unless explicitly approved)."
  type        = bool
  default     = false
}

variable "vpc_cidr" {
  description = "VPC CIDR block when creating isolated CloudPro networking."
  type        = string
  default     = "10.40.0.0/16"
}

variable "existing_vpc_id" {
  description = "Optional pre-existing VPC ID to reuse instead of creating a new VPC."
  type        = string
  default     = ""
}

variable "existing_subnet_ids" {
  description = "Optional pre-existing private subnet IDs."
  type        = list(string)
  default     = []
}

variable "allowed_ssh_cidrs" {
  description = "Optional restricted corporate bastion CIDR blocks for SSH (never 0.0.0.0/0)."
  type        = list(string)
  default     = []
  validation {
    condition     = !contains(var.allowed_ssh_cidrs, "0.0.0.0/0")
    error_message = "0.0.0.0/0 SSH exposure is prohibited by CloudPro security policy."
  }
}

variable "tags" {
  description = "Additional resource tags."
  type        = map(string)
  default     = {}
}

variable "enable_monitoring_alarms" {
  description = "Enable CloudWatch Alarms, Log Group, and SNS topic provisioning."
  type        = bool
  default     = false
}

variable "enable_cloudwatch_agent" {
  description = "Attach CloudWatchAgentServerPolicy to EC2 IAM role for memory & disk telemetry."
  type        = bool
  default     = false
}

variable "alert_notification_emails" {
  description = "Team email addresses for CloudWatch SNS alerts (never hardcode personal emails)."
  type        = list(string)
  default     = []
}
