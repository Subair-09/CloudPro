"""Initial CloudPro schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-01 11:55:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_schema"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(name: str) -> bool:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return name in inspector.get_table_names()


def upgrade() -> None:
    if not _table_exists("users"):
        op.create_table(
            "users",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("full_name", sa.String(length=150), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("hashed_password", sa.String(length=255), nullable=False),
            sa.Column("role", sa.String(length=24), nullable=False),
            sa.Column("account_status", sa.String(length=24), nullable=False),
            sa.Column("team", sa.String(length=100), nullable=False),
            sa.Column("job_title", sa.String(length=100), nullable=False),
            sa.Column("avatar_initials", sa.String(length=8), nullable=False),
            sa.Column("last_active_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("role IN ('developer', 'admin')", name="ck_users_role"),
            sa.CheckConstraint(
                "account_status IN ('active', 'suspended')",
                name="ck_users_account_status",
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_users_email", "users", ["email"], unique=True)
        op.create_index("ix_users_role", "users", ["role"], unique=False)
        op.create_index("ix_users_account_status", "users", ["account_status"], unique=False)

    if not _table_exists("infrastructure_requests"):
        op.create_table(
            "infrastructure_requests",
            sa.Column("id", sa.String(length=32), nullable=False),
            sa.Column("developer_id", sa.String(length=64), nullable=False),
            sa.Column("application_name", sa.String(length=150), nullable=False),
            sa.Column("resource_type", sa.String(length=16), nullable=False),
            sa.Column("environment", sa.String(length=32), nullable=False),
            sa.Column("aws_region", sa.String(length=32), nullable=False),
            sa.Column("resource_config", sa.JSON(), nullable=False),
            sa.Column("business_justification", sa.Text(), nullable=False),
            sa.Column("approval_status", sa.String(length=24), nullable=False),
            sa.Column("deployment_status", sa.String(length=24), nullable=False),
            sa.Column("reviewed_by_id", sa.String(length=64), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                "resource_type IN ('EC2', 'S3', 'RDS')",
                name="ck_requests_resource_type",
            ),
            sa.CheckConstraint(
                "environment IN ('Development', 'Staging', 'Production')",
                name="ck_requests_environment",
            ),
            sa.CheckConstraint(
                "approval_status IN ('PENDING', 'APPROVED', 'REJECTED')",
                name="ck_requests_approval_status",
            ),
            sa.CheckConstraint(
                "deployment_status IN ('PENDING', 'QUEUED', 'APPROVED', 'REJECTED', 'DEPLOYING', 'PROVISIONED', 'FAILED')",
                name="ck_requests_deployment_status",
            ),
            sa.ForeignKeyConstraint(["developer_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["reviewed_by_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_infrastructure_requests_developer_id", "infrastructure_requests", ["developer_id"], unique=False)
        op.create_index("ix_infrastructure_requests_resource_type", "infrastructure_requests", ["resource_type"], unique=False)
        op.create_index("ix_infrastructure_requests_environment", "infrastructure_requests", ["environment"], unique=False)
        op.create_index("ix_infrastructure_requests_aws_region", "infrastructure_requests", ["aws_region"], unique=False)
        op.create_index("ix_infrastructure_requests_approval_status", "infrastructure_requests", ["approval_status"], unique=False)
        op.create_index("ix_infrastructure_requests_deployment_status", "infrastructure_requests", ["deployment_status"], unique=False)
        op.create_index("ix_infrastructure_requests_created_at", "infrastructure_requests", ["created_at"], unique=False)
        op.create_index("ix_requests_dev_created", "infrastructure_requests", ["developer_id", "created_at"], unique=False)

    if not _table_exists("infrastructure_resources"):
        op.create_table(
            "infrastructure_resources",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("request_id", sa.String(length=32), nullable=False),
            sa.Column("owner_id", sa.String(length=64), nullable=False),
            sa.Column("aws_resource_identifier", sa.String(length=255), nullable=False),
            sa.Column("resource_name", sa.String(length=150), nullable=False),
            sa.Column("resource_type", sa.String(length=16), nullable=False),
            sa.Column("aws_region", sa.String(length=32), nullable=False),
            sa.Column("environment", sa.String(length=32), nullable=False),
            sa.Column("resource_status", sa.String(length=32), nullable=False),
            sa.Column("endpoint_or_ip", sa.String(length=255), nullable=False),
            sa.Column("spec_summary", sa.String(length=255), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("resource_type IN ('EC2', 'S3', 'RDS')", name="ck_resources_type"),
            sa.CheckConstraint("environment IN ('Development', 'Staging', 'Production')", name="ck_resources_env"),
            sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["request_id"], ["infrastructure_requests.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_infrastructure_resources_request_id", "infrastructure_resources", ["request_id"], unique=True)
        op.create_index("ix_infrastructure_resources_owner_id", "infrastructure_resources", ["owner_id"], unique=False)
        op.create_index("ix_infrastructure_resources_resource_type", "infrastructure_resources", ["resource_type"], unique=False)
        op.create_index("ix_infrastructure_resources_aws_region", "infrastructure_resources", ["aws_region"], unique=False)
        op.create_index("ix_infrastructure_resources_environment", "infrastructure_resources", ["environment"], unique=False)
        op.create_index("ix_infrastructure_resources_created_at", "infrastructure_resources", ["created_at"], unique=False)

    if not _table_exists("deployment_logs"):
        op.create_table(
            "deployment_logs",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("request_id", sa.String(length=32), nullable=False),
            sa.Column("stage", sa.String(length=64), nullable=False),
            sa.Column("level", sa.String(length=16), nullable=False),
            sa.Column("deployment_status", sa.String(length=32), nullable=False),
            sa.Column("log_message", sa.Text(), nullable=False),
            sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["request_id"], ["infrastructure_requests.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_deployment_logs_request_id", "deployment_logs", ["request_id"], unique=False)
        op.create_index("ix_deployment_logs_timestamp", "deployment_logs", ["timestamp"], unique=False)

    if not _table_exists("audit_logs"):
        op.create_table(
            "audit_logs",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("user_id", sa.String(length=64), nullable=True),
            sa.Column("actor_name", sa.String(length=150), nullable=False),
            sa.Column("actor_role", sa.String(length=24), nullable=False),
            sa.Column("action", sa.String(length=64), nullable=False),
            sa.Column("target", sa.String(length=128), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("severity", sa.String(length=16), nullable=False),
            sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_audit_logs_user_id", "audit_logs", ["user_id"], unique=False)
        op.create_index("ix_audit_logs_action", "audit_logs", ["action"], unique=False)
        op.create_index("ix_audit_logs_timestamp", "audit_logs", ["timestamp"], unique=False)

    if not _table_exists("resource_policies"):
        op.create_table(
            "resource_policies",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("environment", sa.String(length=32), nullable=False),
            sa.Column("max_ec2_instances", sa.Integer(), nullable=False),
            sa.Column("max_s3_buckets", sa.Integer(), nullable=False),
            sa.Column("max_rds_databases", sa.Integer(), nullable=False),
            sa.Column("max_storage_gb", sa.Integer(), nullable=False),
            sa.Column("allowed_regions", sa.JSON(), nullable=False),
            sa.Column("require_admin_approval", sa.Boolean(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("environment IN ('Development', 'Staging', 'Production')", name="ck_policies_env"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("environment"),
        )

    if not _table_exists("allowed_instance_types"):
        op.create_table(
            "allowed_instance_types",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("resource_type", sa.String(length=16), nullable=False),
            sa.Column("instance_type", sa.String(length=64), nullable=False),
            sa.Column("vcpu", sa.Integer(), nullable=False),
            sa.Column("memory_gb", sa.Integer(), nullable=False),
            sa.Column("allowed_environments", sa.JSON(), nullable=False),
            sa.Column("enabled", sa.Boolean(), nullable=False),
            sa.Column("estimated_hourly_usd", sa.Float(), nullable=False),
            sa.CheckConstraint("resource_type IN ('EC2', 'RDS')", name="ck_allowed_instance_resource_type"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("instance_type"),
        )
        op.create_index("ix_allowed_instance_types_resource_type", "allowed_instance_types", ["resource_type"], unique=False)

    if not _table_exists("refresh_tokens"):
        op.create_table(
            "refresh_tokens",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("user_id", sa.String(length=64), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked", sa.Boolean(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"], unique=False)


def downgrade() -> None:
    # Safe downgrade drops in reverse dependency order
    for tbl in [
        "refresh_tokens",
        "allowed_instance_types",
        "resource_policies",
        "audit_logs",
        "deployment_logs",
        "infrastructure_resources",
        "infrastructure_requests",
        "users",
    ]:
        if _table_exists(tbl):
            op.drop_table(tbl)
