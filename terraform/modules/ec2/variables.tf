variable "application_name" {
  type = string
}

variable "environment" {
  type = string
}

variable "instance_type" {
  type = string
}

variable "storage_size_gb" {
  type = number
}

variable "vpc_id" {
  type = string
}

variable "subnet_id" {
  type = string
}

variable "enable_public_ip" {
  type    = bool
  default = false
}

variable "allowed_ssh_cidrs" {
  type    = list(string)
  default = []
}

variable "enable_cloudwatch_agent" {
  type    = bool
  default = false
}

variable "tags" {
  type    = map(string)
  default = {}
}
