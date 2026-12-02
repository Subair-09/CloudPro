from sqlalchemy.orm import Session
from .config import get_settings
from .security import hash_password
from ..models.platform import AllowedInstanceType, MonitoringConfig, ResourcePolicy, User

DEFAULT_ALLOWED_REGIONS = [
    "us-east-1",
    "us-west-2",
    "eu-west-1",
    "eu-central-1",
    "ap-southeast-1",
]


def seed_defaults(db: Session) -> None:
    """Idempotently seed baseline environment policies, instance SKUs, and optional env-configured accounts."""
    if db.query(ResourcePolicy).count() == 0:
        db.add_all(
            [
                ResourcePolicy(
                    id="envpol-dev",
                    environment="Development",
                    max_ec2_instances=30,
                    max_s3_buckets=40,
                    max_rds_databases=15,
                    max_storage_gb=4000,
                    max_ebs_storage_gb=500,
                    max_resources_per_developer=15,
                    allowed_regions=DEFAULT_ALLOWED_REGIONS,
                    allowed_s3_tiers=["Standard (S3)", "Standard-IA", "Glacier Instant Retrieval"],
                    rds_enabled=True,
                    require_admin_approval=True,
                    require_production_double_approval=False,
                ),
                ResourcePolicy(
                    id="envpol-stg",
                    environment="Staging",
                    max_ec2_instances=20,
                    max_s3_buckets=25,
                    max_rds_databases=12,
                    max_storage_gb=6000,
                    max_ebs_storage_gb=1000,
                    max_resources_per_developer=10,
                    allowed_regions=DEFAULT_ALLOWED_REGIONS,
                    allowed_s3_tiers=["Standard (S3)", "Standard-IA", "Glacier Instant Retrieval"],
                    rds_enabled=True,
                    require_admin_approval=True,
                    require_production_double_approval=False,
                ),
                ResourcePolicy(
                    id="envpol-prod",
                    environment="Production",
                    max_ec2_instances=25,
                    max_s3_buckets=30,
                    max_rds_databases=10,
                    max_storage_gb=15000,
                    max_ebs_storage_gb=2000,
                    max_resources_per_developer=8,
                    allowed_regions=DEFAULT_ALLOWED_REGIONS,
                    allowed_s3_tiers=["Standard (S3)", "Standard-IA"],
                    rds_enabled=True,
                    require_admin_approval=True,
                    require_production_double_approval=True,
                ),
            ]
        )

    if db.query(AllowedInstanceType).count() == 0:
        db.add_all(
            [
                AllowedInstanceType(
                    id="pol-ec2-1",
                    resource_type="EC2",
                    instance_type="t3.micro",
                    vcpu=2,
                    memory_gb=1,
                    allowed_environments=["Development", "Staging"],
                    enabled=True,
                    estimated_hourly_usd=0.0104,
                ),
                AllowedInstanceType(
                    id="pol-ec2-2",
                    resource_type="EC2",
                    instance_type="t3.medium",
                    vcpu=2,
                    memory_gb=4,
                    allowed_environments=["Development", "Staging", "Production"],
                    enabled=True,
                    estimated_hourly_usd=0.0416,
                ),
                AllowedInstanceType(
                    id="pol-ec2-3",
                    resource_type="EC2",
                    instance_type="m6i.large",
                    vcpu=2,
                    memory_gb=8,
                    allowed_environments=["Staging", "Production"],
                    enabled=True,
                    estimated_hourly_usd=0.096,
                ),
                AllowedInstanceType(
                    id="pol-ec2-4",
                    resource_type="EC2",
                    instance_type="c6i.large",
                    vcpu=2,
                    memory_gb=4,
                    allowed_environments=["Development", "Staging", "Production"],
                    enabled=True,
                    estimated_hourly_usd=0.085,
                ),
                AllowedInstanceType(
                    id="pol-ec2-5",
                    resource_type="EC2",
                    instance_type="m6i.2xlarge",
                    vcpu=8,
                    memory_gb=32,
                    allowed_environments=["Production"],
                    enabled=False,
                    estimated_hourly_usd=0.384,
                ),
                AllowedInstanceType(
                    id="pol-rds-1",
                    resource_type="RDS",
                    instance_type="db.t3.micro",
                    vcpu=2,
                    memory_gb=1,
                    allowed_environments=["Development"],
                    enabled=True,
                    estimated_hourly_usd=0.017,
                ),
                AllowedInstanceType(
                    id="pol-rds-2",
                    resource_type="RDS",
                    instance_type="db.t3.medium",
                    vcpu=2,
                    memory_gb=4,
                    allowed_environments=["Development", "Staging", "Production"],
                    enabled=True,
                    estimated_hourly_usd=0.068,
                ),
                AllowedInstanceType(
                    id="pol-rds-3",
                    resource_type="RDS",
                    instance_type="db.t3.large",
                    vcpu=2,
                    memory_gb=8,
                    allowed_environments=["Staging", "Production"],
                    enabled=True,
                    estimated_hourly_usd=0.136,
                ),
                AllowedInstanceType(
                    id="pol-rds-4",
                    resource_type="RDS",
                    instance_type="db.r6g.large",
                    vcpu=2,
                    memory_gb=16,
                    allowed_environments=["Production"],
                    enabled=True,
                    estimated_hourly_usd=0.24,
                ),
                AllowedInstanceType(
                    id="pol-rds-5",
                    resource_type="RDS",
                    instance_type="db.r6g.xlarge",
                    vcpu=4,
                    memory_gb=32,
                    allowed_environments=["Production"],
                    enabled=False,
                    estimated_hourly_usd=0.48,
                ),
            ]
        )

    settings = get_settings()
    if db.query(MonitoringConfig).count() == 0:
        db.add(
            MonitoringConfig(
                id="default",
                cpu_high_threshold_pct=80.0,
                rds_cpu_high_threshold_pct=80.0,
                rds_free_storage_min_gb=10.0,
                monthly_budget_usd=settings.monthly_budget_limit_usd,
                alert_email_enabled=bool(settings.sns_alert_topic_arn),
                sns_topic_arn=settings.sns_alert_topic_arn,
                notification_recipients=[],
                cloudwatch_agent_enabled=False,
            )
        )

    if db.query(User).count() == 0:
        if settings.seed_admin_password:
            db.add(
                User(
                    id="usr-admin-01",
                    full_name="Super Admin",
                    email=settings.seed_admin_email.lower().strip(),
                    hashed_password=hash_password(settings.seed_admin_password),
                    role="admin",
                    account_status="active",
                    team="Cloud Platform Engineering",
                    job_title="Platform Admin",
                    specialty_tag="Super Admin",
                    must_change_password=False,
                    avatar_initials="SA",
                )
            )
        if settings.seed_dev_password:
            db.add(
                User(
                    id="usr-dev-01",
                    full_name="Subair Nurudeen",
                    email=settings.seed_dev_email.lower().strip(),
                    hashed_password=hash_password(settings.seed_dev_password),
                    role="developer",
                    account_status="active",
                    team="Payments Core",
                    job_title="Senior Backend Engineer",
                    specialty_tag="Software Developer",
                    must_change_password=False,
                    avatar_initials="SN",
                )
            )

    db.commit()
