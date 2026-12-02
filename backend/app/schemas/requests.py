import re
from datetime import datetime
from typing import Annotated, Literal, Union
from pydantic import BaseModel, Field, field_validator, model_validator


class Ec2SpecInput(BaseModel):
    kind: Literal["EC2"]
    applicationName: str = Field(..., min_length=2, max_length=120)
    instanceType: str = Field(..., min_length=2, max_length=64)
    storageSizeGb: int = Field(..., ge=8, le=2000)

    @field_validator("applicationName")
    @classmethod
    def validate_app_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Application name cannot be blank.")
        return cleaned


class S3SpecInput(BaseModel):
    kind: Literal["S3"]
    bucketName: str = Field(..., min_length=3, max_length=63)
    storageRequirementGb: int = Field(..., ge=1, le=50000)
    storageTier: Literal[
        "Standard (S3)",
        "Standard-IA",
        "Glacier Instant Retrieval",
    ] = "Standard (S3)"

    @field_validator("bucketName")
    @classmethod
    def validate_bucket_name(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", cleaned):
            raise ValueError(
                "Bucket name must be 3-63 lowercase alphanumeric characters or hyphens."
            )
        return cleaned


class RdsSpecInput(BaseModel):
    kind: Literal["RDS"]
    databaseName: str = Field(..., min_length=2, max_length=120)
    databaseEngine: Literal[
        "PostgreSQL",
        "MySQL",
        "MariaDB",
        "Aurora PostgreSQL",
    ]
    instanceSize: str = Field(..., min_length=2, max_length=64)
    storageSizeGb: int = Field(..., ge=20, le=4000)

    @field_validator("databaseName")
    @classmethod
    def validate_db_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Database name cannot be blank.")
        return cleaned


ResourceSpecUnion = Annotated[
    Union[Ec2SpecInput, S3SpecInput, RdsSpecInput],
    Field(discriminator="kind"),
]


class CreateInfraRequestPayload(BaseModel):
    resourceType: Literal["EC2", "S3", "RDS"]
    environment: Literal["Development", "Staging", "Production"]
    region: str = Field(..., min_length=4, max_length=32)
    businessJustification: str = Field(..., min_length=10, max_length=2000)
    spec: ResourceSpecUnion

    @model_validator(mode="after")
    def verify_spec_matches_type(self) -> "CreateInfraRequestPayload":
        if self.resourceType != self.spec.kind:
            raise ValueError(
                f"Resource type '{self.resourceType}' does not match spec kind '{self.spec.kind}'."
            )
        self.businessJustification = self.businessJustification.strip()
        if len(self.businessJustification) < 10:
            raise ValueError("Business justification must be at least 10 characters.")
        return self


class RejectRequestPayload(BaseModel):
    reason: str = Field(..., min_length=5, max_length=1000)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 5:
            raise ValueError("Rejection reason must be at least 5 characters.")
        return cleaned


class DeploymentLogResponse(BaseModel):
    id: str
    deploymentId: str | None = None
    timestamp: datetime
    stage: str
    level: str
    deploymentStatus: str
    message: str

    @classmethod
    def from_orm_log(cls, log: object) -> "DeploymentLogResponse":
        return cls(
            id=getattr(log, "id"),
            deploymentId=getattr(log, "deployment_id", None),
            timestamp=getattr(log, "timestamp"),
            stage=getattr(log, "stage"),
            level=getattr(log, "level"),
            deploymentStatus=getattr(log, "deployment_status"),
            message=getattr(log, "log_message"),
        )


class DeploymentJobResponse(BaseModel):
    id: str
    requestId: str
    resourceType: str
    environment: str
    region: str
    terraformStatus: str
    terraformWorkspace: str
    stateBucket: str
    stateKey: str
    terraformPlanSummary: str | None = None
    terraformOutputs: dict | None = None
    awsResourceIds: dict | None = None
    errorMessage: str | None = None
    retryCount: int = 0
    maxRetries: int = 2
    startedAt: datetime | None = None
    completedAt: datetime | None = None
    createdAt: datetime

    @classmethod
    def from_orm_deployment(cls, dep: object) -> "DeploymentJobResponse":
        return cls(
            id=getattr(dep, "id"),
            requestId=getattr(dep, "request_id"),
            resourceType=getattr(dep, "resource_type"),
            environment=getattr(dep, "environment"),
            region=getattr(dep, "aws_region"),
            terraformStatus=getattr(dep, "terraform_status"),
            terraformWorkspace=getattr(dep, "terraform_workspace"),
            stateBucket=getattr(dep, "state_bucket"),
            stateKey=getattr(dep, "state_key"),
            terraformPlanSummary=getattr(dep, "terraform_plan_summary"),
            terraformOutputs=getattr(dep, "terraform_outputs"),
            awsResourceIds=getattr(dep, "aws_resource_ids"),
            errorMessage=getattr(dep, "error_message"),
            retryCount=getattr(dep, "retry_count", 0),
            maxRetries=getattr(dep, "max_retries", 2),
            startedAt=getattr(dep, "started_at"),
            completedAt=getattr(dep, "completed_at"),
            createdAt=getattr(dep, "created_at"),
        )


def _format_display_status(approval_status: str, deployment_status: str) -> str:
    if approval_status in {"PENDING_APPROVAL", "PENDING"}:
        return "Pending Approval"
    if approval_status == "REJECTED":
        return "Rejected"
    mapping = {
        "PENDING_APPROVAL": "Pending Approval",
        "PENDING": "Pending Approval",
        "APPROVED": "Approved",
        "QUEUED": "Queued",
        "PLANNING": "Planning",
        "PLAN_REVIEW": "Plan Review",
        "APPLYING": "Applying",
        "DEPLOYED": "Deployed",
        "DEPLOYING": "Applying",
        "PROVISIONED": "Deployed",
        "FAILED": "Failed",
        "CANCELLED": "Cancelled",
        "REJECTED": "Rejected",
    }
    return mapping.get(deployment_status, deployment_status.title())


class InfraRequestResponse(BaseModel):
    id: str
    resourceType: Literal["EC2", "S3", "RDS"]
    resourceName: str
    environment: Literal["Development", "Staging", "Production"]
    region: str
    requesterId: str
    requesterName: str
    requesterEmail: str
    team: str
    businessJustification: str
    submittedAt: datetime
    updatedAt: datetime
    approvalStatus: str
    deploymentStatus: str
    status: str
    reviewedBy: str | None = None
    reviewedAt: datetime | None = None
    rejectionReason: str | None = None
    errorMessage: str | None = None
    spec: dict
    logs: list[DeploymentLogResponse] = []
    provisionedResourceId: str | None = None
    deploymentId: str | None = None
    latestDeployment: DeploymentJobResponse | None = None

    @classmethod
    def from_orm_request(cls, req: object, include_logs: bool = True) -> "InfraRequestResponse":
        developer = getattr(req, "developer", None)
        reviewer = getattr(req, "reviewed_by", None)
        resource = getattr(req, "resource", None)
        deployments = getattr(req, "deployments", []) or []
        latest_dep = deployments[0] if deployments else None
        raw_logs = getattr(req, "logs", []) if include_logs else []
        approval_status = getattr(req, "approval_status")
        deployment_status = getattr(req, "deployment_status")

        return cls(
            id=getattr(req, "id"),
            resourceType=getattr(req, "resource_type"),
            resourceName=getattr(req, "application_name"),
            environment=getattr(req, "environment"),
            region=getattr(req, "aws_region"),
            requesterId=getattr(req, "developer_id"),
            requesterName=getattr(developer, "full_name", "Unknown") if developer else "Unknown",
            requesterEmail=getattr(developer, "email", "") if developer else "",
            team=getattr(developer, "team", "") if developer else "",
            businessJustification=getattr(req, "business_justification"),
            submittedAt=getattr(req, "created_at"),
            updatedAt=getattr(req, "updated_at"),
            approvalStatus=approval_status,
            deploymentStatus=deployment_status,
            status=_format_display_status(approval_status, deployment_status),
            reviewedBy=getattr(reviewer, "full_name", None) if reviewer else None,
            reviewedAt=getattr(req, "reviewed_at"),
            rejectionReason=getattr(req, "rejection_reason"),
            errorMessage=getattr(req, "error_message"),
            spec=getattr(req, "resource_config"),
            logs=[DeploymentLogResponse.from_orm_log(l) for l in raw_logs],
            provisionedResourceId=getattr(resource, "id", None) if resource else None,
            deploymentId=getattr(latest_dep, "id", None) if latest_dep else None,
            latestDeployment=DeploymentJobResponse.from_orm_deployment(latest_dep)
            if latest_dep
            else None,
        )


class PaginatedRequestsResponse(BaseModel):
    items: list[InfraRequestResponse]
    total: int
    page: int
    page_size: int
