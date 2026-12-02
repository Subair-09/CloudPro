locals {
  engine_map = {
    "PostgreSQL"        = { engine = "postgres", version = "16.4", port = 5432 }
    "Aurora PostgreSQL" = { engine = "postgres", version = "16.4", port = 5432 }
    "MySQL"             = { engine = "mysql", version = "8.0", port = 3306 }
    "MariaDB"           = { engine = "mariadb", version = "10.11", port = 3306 }
  }
  selected_engine = lookup(local.engine_map, var.database_engine, local.engine_map["PostgreSQL"])
  db_identifier   = substr(lower(replace("${var.database_name}-${var.environment}", "/[^a-zA-Z0-9-]/", "-")), 0, 50)
  sanitized_db    = replace(lower(var.database_name), "/[^a-z0-9]/", "")
  backup_days     = var.environment == "Production" ? 7 : (var.environment == "Staging" ? 3 : 1)
}

resource "aws_db_subnet_group" "this" {
  name_prefix = "cp-${substr(local.db_identifier, 0, 20)}-"
  subnet_ids  = var.subnet_ids

  tags = merge(var.tags, {
    Name = "${local.db_identifier}-subnet-group"
  })
}

resource "aws_security_group" "this" {
  name_prefix = "${local.db_identifier}-rds-"
  description = "Private VPC access only for RDS ${var.database_name}"
  vpc_id      = var.vpc_id

  ingress {
    description = "Allow database traffic only from internal VPC CIDR"
    from_port   = local.selected_engine.port
    to_port     = local.selected_engine.port
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }

  tags = merge(var.tags, {
    Name = "${local.db_identifier}-sg"
  })
}

resource "aws_db_instance" "this" {
  identifier                  = local.db_identifier
  engine                      = local.selected_engine.engine
  engine_version              = local.selected_engine.version
  instance_class              = var.instance_class
  allocated_storage           = var.storage_size_gb
  storage_type                = "gp3"
  storage_encrypted           = true
  db_name                     = substr(local.sanitized_db, 0, 32)
  username                    = "cloudpro_admin"
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.this.name
  vpc_security_group_ids      = [aws_security_group.this.id]
  publicly_accessible         = false
  multi_az                    = var.environment == "Production"
  backup_retention_period     = local.backup_days
  deletion_protection         = var.environment == "Production"
  skip_final_snapshot         = var.environment != "Production"
  final_snapshot_identifier   = var.environment == "Production" ? "${local.db_identifier}-final" : null
  copy_tags_to_snapshot       = true
  auto_minor_version_upgrade  = true

  tags = merge(var.tags, {
    Name        = local.db_identifier
    Environment = var.environment
  })
}
