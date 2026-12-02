"""Add Phase 4 deployments table and deployment_id log link

Revision ID: 0002_phase4_deployments
Revises: 0001_initial_schema
Create Date: 2026-12-01 13:00:00
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0002_phase4_deployments"
down_revision: Union[str, Sequence[str], None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEPLOYMENT_STATUS_VALUES = (
    "'PENDING_APPROVAL', 'PENDING', 'REJECTED', 'APPROVED', "
    "'QUEUED', 'PLANNING', 'PLAN_REVIEW', 'APPLYING', 'DEPLOYED', "
    "'DEPLOYING', 'PROVISIONED', 'FAILED', 'CANCELLED'"
)


def _table_exists(name: str) -> bool:
    bind = op.get_bind()
    return name in sa.inspect(bind).get_table_names()


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    cols = [c["name"] for c in sa.inspect(bind).get_columns(table)]
    return column in cols


def upgrade() -> None:
    if not _table_exists("deployments"):
        op.create_table(
            "deployments",
            sa.Column("id", sa.String(length=32), nullable=False),
            sa.Column("request_id", sa.String(length=32), nullable=False),
            sa.Column("idempotency_key", sa.String(length=128), nullable=False),
            sa.Column("resource_type", sa.String(length=16), nullable=False),
            sa.Column("environment", sa.String(length=32), nullable=False),
            sa.Column("aws_region", sa.String(length=32), nullable=False),
            sa.Column("terraform_status", sa.String(length=24), nullable=False),
            sa.Column("terraform_workspace", sa.String(length=150), nullable=False),
            sa.Column("state_bucket", sa.String(length=150), nullable=False),
            sa.Column("state_key", sa.String(length=255), nullable=False),
            sa.Column("terraform_plan_summary", sa.Text(), nullable=True),
            sa.Column("terraform_outputs", sa.JSON(), nullable=True),
            sa.Column("aws_resource_ids", sa.JSON(), nullable=True),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("triggered_by_id", sa.String(length=64), nullable=True),
            sa.Column("approved_for_apply_by_id", sa.String(length=64), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                f"terraform_status IN ({DEPLOYMENT_STATUS_VALUES})",
                name="ck_deployments_status",
            ),
            sa.ForeignKeyConstraint(
                ["approved_for_apply_by_id"], ["users.id"], ondelete="SET NULL"
            ),
            sa.ForeignKeyConstraint(
                ["request_id"], ["infrastructure_requests.id"], ondelete="CASCADE"
            ),
            sa.ForeignKeyConstraint(
                ["triggered_by_id"], ["users.id"], ondelete="SET NULL"
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_deployments_request_id", "deployments", ["request_id"], unique=False)
        op.create_index("ix_deployments_idempotency_key", "deployments", ["idempotency_key"], unique=True)
        op.create_index("ix_deployments_terraform_status", "deployments", ["terraform_status"], unique=False)
        op.create_index("ix_deployments_created_at", "deployments", ["created_at"], unique=False)
        op.create_index(
            "ix_deployments_request_status",
            "deployments",
            ["request_id", "terraform_status"],
            unique=False,
        )

    if _table_exists("deployment_logs") and not _column_exists("deployment_logs", "deployment_id"):
        with op.batch_alter_table("deployment_logs") as batch_op:
            batch_op.add_column(sa.Column("deployment_id", sa.String(length=32), nullable=True))
            batch_op.create_index("ix_deployment_logs_deployment_id", ["deployment_id"], unique=False)
            batch_op.create_foreign_key(
                "fk_deployment_logs_deployment_id",
                "deployments",
                ["deployment_id"],
                ["id"],
                ondelete="SET NULL",
            )

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.drop_constraint("ck_requests_approval_status", "infrastructure_requests", type_="check")
        op.create_check_constraint(
            "ck_requests_approval_status",
            "infrastructure_requests",
            "approval_status IN ('PENDING_APPROVAL', 'PENDING', 'APPROVED', 'REJECTED')",
        )
        op.drop_constraint("ck_requests_deployment_status", "infrastructure_requests", type_="check")
        op.create_check_constraint(
            "ck_requests_deployment_status",
            "infrastructure_requests",
            f"deployment_status IN ({DEPLOYMENT_STATUS_VALUES})",
        )


def downgrade() -> None:
    if _table_exists("deployment_logs") and _column_exists("deployment_logs", "deployment_id"):
        with op.batch_alter_table("deployment_logs") as batch_op:
            batch_op.drop_constraint("fk_deployment_logs_deployment_id", type_="foreignkey")
            batch_op.drop_index("ix_deployment_logs_deployment_id")
            batch_op.drop_column("deployment_id")

    if _table_exists("deployments"):
        op.drop_table("deployments")
