from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class InfraResourceResponse(BaseModel):
    id: str
    requestId: str
    name: str
    resourceType: Literal["EC2", "S3", "RDS"]
    region: str
    environment: Literal["Development", "Staging", "Production"]
    status: str
    ownerId: str
    ownerName: str
    team: str
    createdAt: datetime
    simulatedIdentifier: str
    endpointOrIp: str
    specSummary: str

    @classmethod
    def from_orm_resource(cls, res: object) -> "InfraResourceResponse":
        owner = getattr(res, "owner", None)
        return cls(
            id=getattr(res, "id"),
            requestId=getattr(res, "request_id"),
            name=getattr(res, "resource_name"),
            resourceType=getattr(res, "resource_type"),
            region=getattr(res, "aws_region"),
            environment=getattr(res, "environment"),
            status=getattr(res, "resource_status"),
            ownerId=getattr(res, "owner_id"),
            ownerName=getattr(owner, "full_name", "Unknown") if owner else "Unknown",
            team=getattr(owner, "team", "") if owner else "",
            createdAt=getattr(res, "created_at"),
            simulatedIdentifier=getattr(res, "aws_resource_identifier"),
            endpointOrIp=getattr(res, "endpoint_or_ip"),
            specSummary=getattr(res, "spec_summary"),
        )


class EnvironmentQuotaSchema(BaseModel):
    environment: Literal["Development", "Staging", "Production"]
    maxEc2Instances: int = Field(..., ge=1, le=500)
    maxS3Buckets: int = Field(..., ge=1, le=500)
    maxRdsDatabases: int = Field(..., ge=1, le=500)
    maxStorageGb: int = Field(..., ge=100, le=100000)
    maxEbsStorageGb: int = Field(default=500, ge=8, le=16000)
    maxResourcesPerDeveloper: int = Field(default=10, ge=1, le=200)
    allowedRegions: list[str]
    allowedS3Tiers: list[str] = ["Standard (S3)", "Standard-IA", "Glacier Instant Retrieval"]
    rdsEnabled: bool = True
    currentEc2Count: int = 0
    currentS3Count: int = 0
    currentRdsCount: int = 0
    requireAdminApproval: bool = True
    requireProductionDoubleApproval: bool = True


class AllowedInstancePolicySchema(BaseModel):
    id: str
    resourceType: Literal["EC2", "RDS"]
    instanceType: str
    vcpu: int
    memoryGb: int
    allowedEnvironments: list[Literal["Development", "Staging", "Production"]]
    enabled: bool
    estimatedHourlyUsd: float


class PoliciesResponse(BaseModel):
    quotas: list[EnvironmentQuotaSchema]
    allowedInstances: list[AllowedInstancePolicySchema]


class UpdateQuotaPayload(BaseModel):
    environment: Literal["Development", "Staging", "Production"]
    maxEc2Instances: int = Field(..., ge=1, le=500)
    maxS3Buckets: int = Field(..., ge=1, le=500)
    maxRdsDatabases: int = Field(..., ge=1, le=500)
    maxStorageGb: int = Field(..., ge=100, le=100000)
    maxEbsStorageGb: int | None = Field(default=None, ge=8, le=16000)
    maxResourcesPerDeveloper: int | None = Field(default=None, ge=1, le=200)
    allowedRegions: list[str] | None = None
    allowedS3Tiers: list[str] | None = None
    rdsEnabled: bool | None = None
    requireAdminApproval: bool = True
    requireProductionDoubleApproval: bool | None = None


class UpdateInstancePolicyPayload(BaseModel):
    id: str
    enabled: bool
    allowedEnvironments: list[Literal["Development", "Staging", "Production"]] | None = None


class UpdatePoliciesPayload(BaseModel):
    quota: UpdateQuotaPayload | None = None
    instancePolicy: UpdateInstancePolicyPayload | None = None


class UpdateUserStatusPayload(BaseModel):
    status: Literal["active", "suspended"]


class UpdateUserTagPayload(BaseModel):
    roleTag: str = Field(..., min_length=2, max_length=80)
    team: str | None = Field(default=None, min_length=2, max_length=100)


class AdminResetUserPasswordPayload(BaseModel):
    temporary_password: str = Field(..., min_length=8, max_length=128)
    must_change_password: bool = True


class AwsSyncResponse(BaseModel):
    awsConfigured: bool
    syncedCount: int
    updatedCount: int
    driftDetectedCount: int
    message: str
    resources: list[InfraResourceResponse]


class AuditLogResponse(BaseModel):
    id: str
    timestamp: datetime
    userId: str | None
    actorName: str
    actorRole: str
    action: str
    target: str
    details: str
    severity: str

    @classmethod
    def from_orm_audit(cls, entry: object) -> "AuditLogResponse":
        return cls(
            id=getattr(entry, "id"),
            timestamp=getattr(entry, "timestamp"),
            userId=getattr(entry, "user_id"),
            actorName=getattr(entry, "actor_name"),
            actorRole=getattr(entry, "actor_role"),
            action=getattr(entry, "action"),
            target=getattr(entry, "target"),
            details=getattr(entry, "description"),
            severity=getattr(entry, "severity"),
        )


class ActivityItemResponse(BaseModel):
    id: str
    title: str
    subtitle: str
    timestamp: datetime
    category: str
    requestId: str | None = None


class DeveloperDashboardResponse(BaseModel):
    totalResources: int
    activeDeployments: int
    pendingRequests: int
    failedDeployments: int
    recentActivities: list[ActivityItemResponse]


class ChartPointResponse(BaseModel):
    dateLabel: str
    requests: int
    approved: int
    failed: int


class AdminDashboardResponse(BaseModel):
    totalResources: int
    activeDeployments: int
    pendingRequests: int
    approvedRequests: int
    rejectedRequests: int
    failedDeployments: int
    ec2Count: int
    s3Count: int
    rdsCount: int
    regionsInUse: int
    chartData: list[ChartPointResponse]
    recentActivities: list[ActivityItemResponse]
