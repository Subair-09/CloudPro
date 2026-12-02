locals {
  sanitized_name = lower(replace(var.application_name, "/[^a-zA-Z0-9-]/", "-"))
  resource_prefix = substr(
    "${local.sanitized_name}-${lower(var.environment)}",
    0,
    48
  )
  needs_networking = var.resource_type == "EC2" || (var.resource_type == "RDS" && var.enable_rds_provisioning)
}

module "networking" {
  count  = local.needs_networking ? 1 : 0
  source = "./modules/networking"

  name_prefix         = local.resource_prefix
  environment         = var.environment
  vpc_cidr            = var.vpc_cidr
  existing_vpc_id     = var.existing_vpc_id
  existing_subnet_ids = var.existing_subnet_ids
}

module "ec2" {
  count  = var.resource_type == "EC2" ? 1 : 0
  source = "./modules/ec2"

  application_name        = local.sanitized_name
  environment             = var.environment
  instance_type           = var.instance_type
  storage_size_gb         = var.storage_size_gb
  vpc_id                  = module.networking[0].vpc_id
  subnet_id               = module.networking[0].private_subnet_ids[0]
  enable_public_ip        = var.enable_public_ip
  allowed_ssh_cidrs       = var.allowed_ssh_cidrs
  enable_cloudwatch_agent = var.enable_cloudwatch_agent
  tags                    = var.tags
}

module "s3" {
  count  = var.resource_type == "S3" ? 1 : 0
  source = "./modules/s3"

  bucket_name = local.sanitized_name
  environment = var.environment
  tags        = var.tags
}

module "rds" {
  count  = var.resource_type == "RDS" && var.enable_rds_provisioning ? 1 : 0
  source = "./modules/rds"

  database_name   = local.sanitized_name
  database_engine = var.database_engine
  instance_class  = var.instance_type
  storage_size_gb = var.storage_size_gb
  environment     = var.environment
  vpc_id          = module.networking[0].vpc_id
  vpc_cidr        = module.networking[0].vpc_cidr
  subnet_ids      = module.networking[0].private_subnet_ids
  tags            = var.tags
}

module "monitoring" {
  count  = var.enable_monitoring_alarms ? 1 : 0
  source = "./modules/monitoring"

  name_prefix               = local.resource_prefix
  environment               = var.environment
  resource_type             = var.resource_type
  ec2_instance_id           = var.resource_type == "EC2" ? module.ec2[0].instance_id : ""
  rds_instance_id           = var.resource_type == "RDS" && var.enable_rds_provisioning ? local.sanitized_name : ""
  alert_notification_emails = var.alert_notification_emails
  tags                      = var.tags
}
