variable "database_name" {
  type = string
}

variable "database_engine" {
  type = string
}

variable "instance_class" {
  type = string
}

variable "storage_size_gb" {
  type = number
}

variable "environment" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "vpc_cidr" {
  type = string
}

variable "subnet_ids" {
  type = list(string)
}

variable "tags" {
  type    = map(string)
  default = {}
}
