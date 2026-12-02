from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field


class MetricPoint(BaseModel):
    timestamp: str
    value: float


class ResourceMetricSnapshot(BaseModel):
    resourceId: str
    requestId: str
    resourceName: str
    resourceType: Literal["EC2", "S3", "RDS"]
    environment: str
    region: str
    resourceStatus: str
    dataSource: Literal["AWS_CLOUDWATCH", "AWS_NOT_CONFIGURED"]
    availabilityNote: str
    cpuUtilizationPct: float | None = None
    memoryUtilizationPct: float | None = None
    diskUsedPct: float | None = None
    networkInBytes: float | None = None
    networkOutBytes: float | None = None
    statusCheckPassed: bool | None = None
    uptimeHours: float | None = None
    dbConnections: float | None = None
    freeStorageGb: float | None = None
    readIops: float | None = None
    writeIops: float | None = None
    bucketSizeBytes: float | None = None
    objectCount: int | None = None
    cpuSeries: list[MetricPoint] = []


class MonitoringAlertResponse(BaseModel):
    id: str
    source: str
    severity: Literal["info", "warning", "critical"]
    resourceId: str | None = None
    resourceName: str
    environment: str
    ownerId: str | None = None
    title: str
    message: str
    status: Literal["OPEN", "ACKNOWLEDGED", "RESOLVED"]
    triggeredAt: datetime
    resolvedAt: datetime | None = None


class MonitoringConfigSchema(BaseModel):
    cpuHighThresholdPct: float = Field(..., ge=10, le=99)
    rdsCpuHighThresholdPct: float = Field(..., ge=10, le=99)
    rdsFreeStorageMinGb: float = Field(..., ge=1, le=500)
    monthlyBudgetUsd: float = Field(..., ge=10, le=1000000)
    alertEmailEnabled: bool
    snsTopicArn: str = ""
    notificationRecipients: list[EmailStr] = []
    cloudwatchAgentEnabled: bool


class UpdateMonitoringConfigPayload(BaseModel):
    cpuHighThresholdPct: float | None = Field(default=None, ge=10, le=99)
    rdsCpuHighThresholdPct: float | None = Field(default=None, ge=10, le=99)
    rdsFreeStorageMinGb: float | None = Field(default=None, ge=1, le=500)
    monthlyBudgetUsd: float | None = Field(default=None, ge=10, le=1000000)
    alertEmailEnabled: bool | None = None
    snsTopicArn: str | None = None
    notificationRecipients: list[EmailStr] | None = None
    cloudwatchAgentEnabled: bool | None = None


class SecurityFindingResponse(BaseModel):
    id: str
    resourceId: str | None = None
    requestId: str | None = None
    resourceName: str
    resourceType: str
    environment: str
    checkName: str
    status: Literal["PASS", "WARNING", "FAIL"]
    severity: str
    details: str
    checkedAt: datetime


class SecurityOverviewResponse(BaseModel):
    totalResourcesChecked: int
    passingChecks: int
    warningChecks: int
    attentionRequired: int
    disclaimer: str
    findings: list[SecurityFindingResponse]


class ServiceCostBreakdown(BaseModel):
    label: str
    amountUsd: float
    source: Literal["AWS_COST_EXPLORER", "ESTIMATE"]


class ResourceCostItem(BaseModel):
    resourceId: str
    resourceName: str
    resourceType: str
    environment: str
    estimatedMonthlyUsd: float
    source: Literal["AWS_COST_EXPLORER", "ESTIMATE"]


class CostOverviewResponse(BaseModel):
    costExplorerEnabled: bool
    actualBilledUsd: float | None = None
    estimatedMonthlyUsd: float
    monthlyBudgetUsd: float
    budgetUsagePct: float
    billingNotice: str
    byService: list[ServiceCostBreakdown]
    byEnvironment: list[ServiceCostBreakdown]
    byResource: list[ResourceCostItem]
    monthlyTrend: list[ServiceCostBreakdown]


class SystemHealthSummary(BaseModel):
    apiStatus: str
    databaseStatus: str
    redisStatus: str
    workerStatus: str
    terraformStatus: str


class DeveloperMonitoringOverview(BaseModel):
    health: SystemHealthSummary
    resources: list[ResourceMetricSnapshot]
    recentAlerts: list[MonitoringAlertResponse]
    estimatedMonthlyCostUsd: float
    costNotice: str


class DeveloperUsageSummary(BaseModel):
    developerId: str
    developerName: str
    team: str
    requestsCount: int
    resourcesCount: int


class AdminMonitoringOverview(BaseModel):
    health: SystemHealthSummary
    totalResources: int
    deploymentSuccessRatePct: float
    activeAlertsCount: int
    securityWarningsCount: int
    estimatedMonthlyCostUsd: float
    actualBilledUsd: float | None = None
    policyViolationsCount: int
    resources: list[ResourceMetricSnapshot]
    alerts: list[MonitoringAlertResponse]
    developerUsage: list[DeveloperUsageSummary]
