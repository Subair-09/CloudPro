variable "name_prefix" {
  description = "Naming prefix for VPC and subnets."
  type        = string
}

variable "environment" {
  description = "Deployment environment."
  type        = string
}

variable "vpc_cidr" {
  description = "CIDR block when creating an isolated VPC."
  type        = string
  default     = "10.40.0.0/16"
}

variable "existing_vpc_id" {
  description = "Optional existing VPC ID to reuse."
  type        = string
  default     = ""
}

variable "existing_subnet_ids" {
  description = "Optional existing private subnet IDs."
  type        = list(string)
  default     = []
}
