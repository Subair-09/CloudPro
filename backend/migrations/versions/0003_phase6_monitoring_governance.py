"""Add Phase 6 monitoring, alerts, security findings, cost records, and extended policies

Revision ID: 0003_phase6_monitoring
Revises: 0002_phase4_deployments
Create Date: 2026-12-01 13:20:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0003_phase6_monitoring"
down_revision: Union[str, Sequence[str], None] = "0002_phase4_deployments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(name: str) -> bool:
    bind = op.get_bind()
    return name in sa.inspect(bind).get_table_names()


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    return column in [c["name"] for c in sa.inspect(bind).get_columns(table)]


def upgrade() -> None:
    if _table_exists("deployments"):
        with op.batch_alter_table("deployments") as batch_op:
            if not _column_exists("deployments", "retry_count"):
                batch_op.add_column(sa.Column("retry_count", sa.Integer(), nullable=False, server_default="0"))
            if not _column_exists("deployments", "max_retries"):
                batch_op.add_column(sa.Column("max_retries", sa.Integer(), nullable=False, server_default="2"))

    if _table_exists("resource_policies"):
        with op.batch_alter_table("resource_policies") as batch_op:
            if not _column_exists("resource_policies", "max_ebs_storage_gb"):
                batch_op.add_column(sa.Column("max_ebs_storage_gb", sa.Integer(), nullable=False, server_default="500"))
            if not _column_exists("resource_policies", "max_resources_per_developer"):
                batch_op.add_column(sa.Column("max_resources_per_developer", sa.Integer(), nullable=False, server_default="10"))
            if not _column_exists("resource_policies", "allowed_s3_tiers"):
                batch_op.add_column(
                    sa.Column(
                        "allowed_s3_tiers",
                        sa.JSON(),
                        nullable=False,
                        server_default='["Standard (S3)", "Standard-IA", "Glacier Instant Retrieval"]',
                    )
                )
            if not _column_exists("resource_policies", "rds_enabled"):
                batch_op.add_column(sa.Column("rds_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")))
            if not _column_exists("resource_policies", "require_production_double_approval"):
                batch_op.add_column(
                    sa.Column("require_production_double_approval", sa.Boolean(), nullable=False, server_default=sa.text("true"))
                )

    if not _table_exists("monitoring_configurations"):
        op.create_table(
            "monitoring_configurations",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("cpu_high_threshold_pct", sa.Float(), nullable=False),
            sa.Column("rds_cpu_high_threshold_pct", sa.Float(), nullable=False),
            sa.Column("rds_free_storage_min_gb", sa.Float(), nullable=False),
            sa.Column("monthly_budget_usd", sa.Float(), nullable=False),
            sa.Column("alert_email_enabled", sa.Boolean(), nullable=False),
            sa.Column("sns_topic_arn", sa.String(length=255), nullable=False),
            sa.Column("notification_recipients", sa.JSON(), nullable=False),
            sa.Column("cloudwatch_agent_enabled", sa.Boolean(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )

    if not _table_exists("monitoring_alerts"):
        op.create_table(
            "monitoring_alerts",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("source", sa.String(length=32), nullable=False),
            sa.Column("severity", sa.String(length=16), nullable=False),
            sa.Column("resource_id", sa.String(length=64), nullable=True),
            sa.Column("resource_name", sa.String(length=150), nullable=False),
            sa.Column("environment", sa.String(length=32), nullable=False),
            sa.Column("owner_id", sa.String(length=64), nullable=True),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False),
            sa.Column("triggered_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
            sa.CheckConstraint("severity IN ('info', 'warning', 'critical')", name="ck_alerts_severity"),
            sa.CheckConstraint("status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')", name="ck_alerts_status"),
            sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_monitoring_alerts_source", "monitoring_alerts", ["source"], unique=False)
        op.create_index("ix_monitoring_alerts_severity", "monitoring_alerts", ["severity"], unique=False)
        op.create_index("ix_monitoring_alerts_resource_id", "monitoring_alerts", ["resource_id"], unique=False)
        op.create_index("ix_monitoring_alerts_environment", "monitoring_alerts", ["environment"], unique=False)
        op.create_index("ix_monitoring_alerts_owner_id", "monitoring_alerts", ["owner_id"], unique=False)
        op.create_index("ix_monitoring_alerts_status", "monitoring_alerts", ["status"], unique=False)
        op.create_index("ix_monitoring_alerts_triggered_at", "monitoring_alerts", ["triggered_at"], unique=False)

    if not _table_exists("security_findings"):
        op.create_table(
            "security_findings",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("resource_id", sa.String(length=64), nullable=True),
            sa.Column("request_id", sa.String(length=32), nullable=True),
            sa.Column("owner_id", sa.String(length=64), nullable=True),
            sa.Column("resource_name", sa.String(length=150), nullable=False),
            sa.Column("resource_type", sa.String(length=16), nullable=False),
            sa.Column("environment", sa.String(length=32), nullable=False),
            sa.Column("check_name", sa.String(length=120), nullable=False),
            sa.Column("status", sa.String(length=16), nullable=False),
            sa.Column("severity", sa.String(length=16), nullable=False),
            sa.Column("details", sa.Text(), nullable=False),
            sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("status IN ('PASS', 'WARNING', 'FAIL')", name="ck_security_status"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_security_findings_resource_id", "security_findings", ["resource_id"], unique=False)
        op.create_index("ix_security_findings_request_id", "security_findings", ["request_id"], unique=False)
        op.create_index("ix_security_findings_owner_id", "security_findings", ["owner_id"], unique=False)
        op.create_index("ix_security_findings_status", "security_findings", ["status"], unique=False)
        op.create_index("ix_security_findings_checked_at", "security_findings", ["checked_at"], unique=False)

    if not _table_exists("cost_records"):
        op.create_table(
            "cost_records",
            sa.Column("id", sa.String(length=64), nullable=False),
            sa.Column("period_label", sa.String(length=32), nullable=False),
            sa.Column("source", sa.String(length=32), nullable=False),
            sa.Column("service_name", sa.String(length=64), nullable=False),
            sa.Column("environment", sa.String(length=32), nullable=False),
            sa.Column("resource_id", sa.String(length=64), nullable=True),
            sa.Column("amount_usd", sa.Float(), nullable=False),
            sa.Column("currency", sa.String(length=8), nullable=False),
            sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_cost_records_period_label", "cost_records", ["period_label"], unique=False)
        op.create_index("ix_cost_records_recorded_at", "cost_records", ["recorded_at"], unique=False)


def downgrade() -> None:
    for tbl in ["cost_records", "security_findings", "monitoring_alerts", "monitoring_configurations"]:
        if _table_exists(tbl):
            op.drop_table(tbl)
