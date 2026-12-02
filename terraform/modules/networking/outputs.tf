output "vpc_id" {
  description = "Active VPC ID."
  value       = local.use_existing_network ? var.existing_vpc_id : aws_vpc.this[0].id
}

output "vpc_cidr" {
  description = "Active VPC CIDR block."
  value       = local.use_existing_network ? data.aws_vpc.existing[0].cidr_block : aws_vpc.this[0].cidr_block
}

output "private_subnet_ids" {
  description = "Private subnet IDs."
  value       = local.use_existing_network ? var.existing_subnet_ids : aws_subnet.private[*].id
}
