from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from ..core.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


DEPLOYMENT_STATUS_VALUES = (
    "'PENDING_APPROVAL', 'PENDING', 'REJECTED', 'APPROVED', "
    "'QUEUED', 'PLANNING', 'PLAN_REVIEW', 'APPLYING', 'DEPLOYED', "
    "'DEPLOYING', 'PROVISIONED', 'FAILED', 'CANCELLED'"
)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('developer', 'admin')", name="ck_users_role"),
        CheckConstraint(
            "account_status IN ('active', 'suspended')",
            name="ck_users_account_status",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"usr-{uuid4().hex[:10]}"
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(24), index=True, nullable=False, default="developer")
    account_status: Mapped[str] = mapped_column(
        String(24), index=True, nullable=False, default="active"
    )
    team: Mapped[str] = mapped_column(String(100), nullable=False, default="Platform Engineering")
    job_title: Mapped[str] = mapped_column(String(100), nullable=False, default="Software Engineer")
    specialty_tag: Mapped[str] = mapped_column(
        String(80), nullable=False, default="Software Developer"
    )
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    avatar_initials: Mapped[str] = mapped_column(String(8), nullable=False, default="US")
    last_active_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    requests: Mapped[list["InfraRequest"]] = relationship(
        back_populates="developer",
        foreign_keys="InfraRequest.developer_id",
        cascade="all, delete-orphan",
    )
    resources: Mapped[list["InfraResource"]] = relationship(
        back_populates="owner",
        foreign_keys="InfraResource.owner_id",
    )
    refresh_tokens: Mapped[list["RefreshToken"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )


class InfraRequest(Base):
    __tablename__ = "infrastructure_requests"
    __table_args__ = (
        CheckConstraint(
            "resource_type IN ('EC2', 'S3', 'RDS')",
            name="ck_requests_resource_type",
        ),
        CheckConstraint(
            "environment IN ('Development', 'Staging', 'Production')",
            name="ck_requests_environment",
        ),
        CheckConstraint(
            "approval_status IN ('PENDING_APPROVAL', 'PENDING', 'APPROVED', 'REJECTED')",
            name="ck_requests_approval_status",
        ),
        CheckConstraint(
            f"deployment_status IN ({DEPLOYMENT_STATUS_VALUES})",
            name="ck_requests_deployment_status",
        ),
        Index("ix_requests_dev_created", "developer_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    developer_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    application_name: Mapped[str] = mapped_column(String(150), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    environment: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    aws_region: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    resource_config: Mapped[dict] = mapped_column(JSON, nullable=False)
    business_justification: Mapped[str] = mapped_column(Text, nullable=False)

    approval_status: Mapped[str] = mapped_column(
        String(24), index=True, nullable=False, default="PENDING_APPROVAL"
    )
    deployment_status: Mapped[str] = mapped_column(
        String(24), index=True, nullable=False, default="PENDING_APPROVAL"
    )

    reviewed_by_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    developer: Mapped["User"] = relationship(
        back_populates="requests",
        foreign_keys=[developer_id],
    )
    reviewed_by: Mapped["User | None"] = relationship(
        foreign_keys=[reviewed_by_id],
    )
    logs: Mapped[list["DeploymentLog"]] = relationship(
        back_populates="request",
        order_by="DeploymentLog.timestamp",
        cascade="all, delete-orphan",
    )
    resource: Mapped["InfraResource | None"] = relationship(
        back_populates="request",
        uselist=False,
    )
    deployments: Mapped[list["ProvisioningDeployment"]] = relationship(
        back_populates="request",
        order_by="ProvisioningDeployment.created_at.desc()",
        cascade="all, delete-orphan",
    )


class ProvisioningDeployment(Base):
    __tablename__ = "deployments"
    __table_args__ = (
        CheckConstraint(
            f"terraform_status IN ({DEPLOYMENT_STATUS_VALUES})",
            name="ck_deployments_status",
        ),
        Index("ix_deployments_request_status", "request_id", "terraform_status"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    request_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("infrastructure_requests.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    idempotency_key: Mapped[str] = mapped_column(
        String(128), unique=True, index=True, nullable=False
    )
    resource_type: Mapped[str] = mapped_column(String(16), nullable=False)
    environment: Mapped[str] = mapped_column(String(32), nullable=False)
    aws_region: Mapped[str] = mapped_column(String(32), nullable=False)
    terraform_status: Mapped[str] = mapped_column(
        String(24), index=True, nullable=False, default="QUEUED"
    )
    terraform_workspace: Mapped[str] = mapped_column(String(150), nullable=False)
    state_bucket: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    state_key: Mapped[str] = mapped_column(String(255), nullable=False)
    terraform_plan_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    terraform_outputs: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    aws_resource_ids: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    triggered_by_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approved_for_apply_by_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_retries: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    request: Mapped["InfraRequest"] = relationship(back_populates="deployments")
    triggered_by: Mapped["User | None"] = relationship(foreign_keys=[triggered_by_id])
    approved_for_apply_by: Mapped["User | None"] = relationship(
        foreign_keys=[approved_for_apply_by_id]
    )


class InfraResource(Base):
    __tablename__ = "infrastructure_resources"
    __table_args__ = (
        CheckConstraint(
            "resource_type IN ('EC2', 'S3', 'RDS')",
            name="ck_resources_type",
        ),
        CheckConstraint(
            "environment IN ('Development', 'Staging', 'Production')",
            name="ck_resources_env",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"res-{uuid4().hex[:10]}"
    )
    request_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("infrastructure_requests.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    owner_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    aws_resource_identifier: Mapped[str] = mapped_column(String(255), nullable=False)
    resource_name: Mapped[str] = mapped_column(String(150), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    aws_region: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    environment: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    resource_status: Mapped[str] = mapped_column(String(32), nullable=False)
    endpoint_or_ip: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    spec_summary: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )

    request: Mapped["InfraRequest"] = relationship(back_populates="resource")
    owner: Mapped["User"] = relationship(
        back_populates="resources",
        foreign_keys=[owner_id],
    )


class DeploymentLog(Base):
    __tablename__ = "deployment_logs"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"log-{uuid4().hex[:10]}"
    )
    request_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("infrastructure_requests.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    deployment_id: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("deployments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    stage: Mapped[str] = mapped_column(String(64), nullable=False)
    level: Mapped[str] = mapped_column(String(16), nullable=False, default="INFO")
    deployment_status: Mapped[str] = mapped_column(String(32), nullable=False)
    log_message: Mapped[str] = mapped_column(Text, nullable=False)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )

    request: Mapped["InfraRequest"] = relationship(back_populates="logs")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"aud-{uuid4().hex[:10]}"
    )
    user_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_name: Mapped[str] = mapped_column(String(150), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(24), nullable=False)
    action: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    target: Mapped[str] = mapped_column(String(128), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="info")
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )


class ResourcePolicy(Base):
    __tablename__ = "resource_policies"
    __table_args__ = (
        CheckConstraint(
            "environment IN ('Development', 'Staging', 'Production')",
            name="ck_policies_env",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"envpol-{uuid4().hex[:8]}"
    )
    environment: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    max_ec2_instances: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    max_s3_buckets: Mapped[int] = mapped_column(Integer, nullable=False, default=25)
    max_rds_databases: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    max_storage_gb: Mapped[int] = mapped_column(Integer, nullable=False, default=5000)
    max_ebs_storage_gb: Mapped[int] = mapped_column(Integer, nullable=False, default=500)
    max_resources_per_developer: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    allowed_regions: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    allowed_s3_tiers: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
        default=lambda: ["Standard (S3)", "Standard-IA", "Glacier Instant Retrieval"],
    )
    rds_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    require_admin_approval: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    require_production_double_approval: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )


class AllowedInstanceType(Base):
    __tablename__ = "allowed_instance_types"
    __table_args__ = (
        CheckConstraint(
            "resource_type IN ('EC2', 'RDS')",
            name="ck_allowed_instance_resource_type",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    resource_type: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    instance_type: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    vcpu: Mapped[int] = mapped_column(Integer, nullable=False)
    memory_gb: Mapped[int] = mapped_column(Integer, nullable=False)
    allowed_environments: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    estimated_hourly_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.05)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    user: Mapped["User"] = relationship(back_populates="refresh_tokens")


class MonitoringConfig(Base):
    __tablename__ = "monitoring_configurations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default="default")
    cpu_high_threshold_pct: Mapped[float] = mapped_column(Float, nullable=False, default=80.0)
    rds_cpu_high_threshold_pct: Mapped[float] = mapped_column(Float, nullable=False, default=80.0)
    rds_free_storage_min_gb: Mapped[float] = mapped_column(Float, nullable=False, default=10.0)
    monthly_budget_usd: Mapped[float] = mapped_column(Float, nullable=False, default=500.0)
    alert_email_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sns_topic_arn: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    notification_recipients: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=list
    )
    cloudwatch_agent_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )


class MonitoringAlert(Base):
    __tablename__ = "monitoring_alerts"
    __table_args__ = (
        CheckConstraint(
            "severity IN ('info', 'warning', 'critical')",
            name="ck_alerts_severity",
        ),
        CheckConstraint(
            "status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')",
            name="ck_alerts_status",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"alrt-{uuid4().hex[:10]}"
    )
    source: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    resource_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    resource_name: Mapped[str] = mapped_column(String(150), nullable=False, default="Platform")
    environment: Mapped[str] = mapped_column(String(32), index=True, nullable=False, default="Platform")
    owner_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), index=True, nullable=False, default="OPEN")
    triggered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SecurityFinding(Base):
    __tablename__ = "security_findings"
    __table_args__ = (
        CheckConstraint(
            "status IN ('PASS', 'WARNING', 'FAIL')",
            name="ck_security_status",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"sec-{uuid4().hex[:10]}"
    )
    resource_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    owner_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    resource_name: Mapped[str] = mapped_column(String(150), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(16), nullable=False)
    environment: Mapped[str] = mapped_column(String(32), nullable=False)
    check_name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="low")
    details: Mapped[str] = mapped_column(Text, nullable=False)
    checked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )


class CostSnapshot(Base):
    __tablename__ = "cost_records"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True, default=lambda: f"cost-{uuid4().hex[:10]}"
    )
    period_label: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    service_name: Mapped[str] = mapped_column(String(64), nullable=False)
    environment: Mapped[str] = mapped_column(String(32), nullable=False)
    resource_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    amount_usd: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="USD")
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False, default=utc_now
    )
