variable "name_prefix" {
  type = string
}

variable "environment" {
  type = string
}

variable "resource_type" {
  type = string
}

variable "ec2_instance_id" {
  type    = string
  default = ""
}

variable "rds_instance_id" {
  type    = string
  default = ""
}

variable "cpu_threshold_pct" {
  type    = number
  default = 80
}

variable "rds_free_storage_min_bytes" {
  type    = number
  default = 10737418240
}

variable "alert_notification_emails" {
  description = "Optional list of team email endpoints for SNS alert notifications (never hardcode personal emails)."
  type        = list(string)
  default     = []
}

variable "tags" {
  type    = map(string)
  default = {}
}
