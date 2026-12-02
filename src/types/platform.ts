export type UserRole = 'developer' | 'admin';

export type ResourceType = 'EC2' | 'S3' | 'RDS';

export type Environment = 'Development' | 'Staging' | 'Production';

export type DeploymentStatus =
  | 'Pending Approval'
  | 'Pending'
  | 'Queued'
  | 'Planning'
  | 'Plan Review'
  | 'Applying'
  | 'Deployed'
  | 'Approved'
  | 'Rejected'
  | 'Deploying'
  | 'Provisioned'
  | 'Failed'
  | 'Cancelled';

export type ResourceStatus =
  | 'Running'
  | 'Available'
  | 'Provisioning'
  | 'Queued'
  | 'Stopped'
  | 'Degraded'
  | 'Terminated'
  | 'Deleted';

export type DatabaseEngine =
  | 'PostgreSQL'
  | 'MySQL'
  | 'MariaDB'
  | 'Aurora PostgreSQL';

export type StorageTier = 'Standard (S3)' | 'Standard-IA' | 'Glacier Instant Retrieval';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarInitials: string;
  team: string;
  jobTitle: string;
  roleTag?: string;
  mustChangePassword?: boolean;
  status: 'active' | 'suspended';
  createdAt: string;
  lastActiveAt: string;
}

export interface CreateDeveloperInput {
  full_name: string;
  email: string;
  password: string;
  team: string;
  job_title: string;
  role_tag?: string;
  role?: UserRole;
  must_change_password?: boolean;
}

export interface Ec2Spec {
  kind: 'EC2';
  applicationName: string;
  instanceType: string;
  storageSizeGb: number;
}

export interface S3Spec {
  kind: 'S3';
  bucketName: string;
  storageRequirementGb: number;
  storageTier: StorageTier;
}

export interface RdsSpec {
  kind: 'RDS';
  databaseName: string;
  databaseEngine: DatabaseEngine;
  instanceSize: string;
  storageSizeGb: number;
}

export type ResourceSpec = Ec2Spec | S3Spec | RdsSpec;

export interface DeploymentLogEntry {
  id: string;
  timestamp: string;
  stage: string;
  level: 'INFO' | 'WARN' | 'SUCCESS' | 'ERROR';
  deploymentStatus?: string;
  message: string;
}

export interface DeploymentJobSummary {
  id: string;
  requestId: string;
  resourceType: string;
  environment: string;
  region: string;
  terraformStatus: string;
  terraformWorkspace: string;
  stateBucket: string;
  stateKey: string;
  terraformPlanSummary?: string | null;
  terraformOutputs?: Record<string, unknown> | null;
  awsResourceIds?: Record<string, unknown> | null;
  errorMessage?: string | null;
  retryCount?: number;
  maxRetries?: number;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
}

export interface InfraRequest {
  id: string;
  resourceType: ResourceType;
  resourceName: string;
  environment: Environment;
  region: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  team: string;
  businessJustification: string;
  submittedAt: string;
  updatedAt: string;
  approvalStatus?: 'PENDING_APPROVAL' | 'PENDING' | 'APPROVED' | 'REJECTED';
  deploymentStatus?: string;
  status: DeploymentStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  errorMessage?: string | null;
  spec: ResourceSpec;
  logs: DeploymentLogEntry[];
  provisionedResourceId?: string | null;
  deploymentId?: string | null;
  latestDeployment?: DeploymentJobSummary | null;
}

export interface CreateInfraRequestInput {
  resourceType: ResourceType;
  environment: Environment;
  region: string;
  businessJustification: string;
  spec: ResourceSpec;
}

export interface InfraResource {
  id: string;
  requestId: string;
  name: string;
  resourceType: ResourceType;
  region: string;
  environment: Environment;
  status: ResourceStatus;
  ownerId: string;
  ownerName: string;
  team: string;
  createdAt: string;
  simulatedIdentifier: string;
  endpointOrIp: string;
  specSummary: string;
}

export interface ActivityEvent {
  id: string;
  title: string;
  subtitle: string;
  timestamp: string;
  category:
    | 'approved'
    | 'deploying'
    | 'pending'
    | 'provisioned'
    | 'rejected'
    | 'failed'
    | 'user'
    | 'info';
  requestId?: string | null;
  actorId?: string;
}

export interface EnvironmentQuota {
  environment: Environment;
  maxEc2Instances: number;
  maxS3Buckets: number;
  maxRdsDatabases: number;
  maxStorageGb: number;
  maxEbsStorageGb?: number;
  maxResourcesPerDeveloper?: number;
  allowedRegions?: string[];
  allowedS3Tiers?: string[];
  rdsEnabled?: boolean;
  currentEc2Count: number;
  currentS3Count: number;
  currentRdsCount: number;
  requireAdminApproval: boolean;
  requireProductionDoubleApproval?: boolean;
}

export interface AllowedInstancePolicy {
  id: string;
  resourceType: 'EC2' | 'RDS';
  instanceType: string;
  vcpu: number;
  memoryGb: number;
  allowedEnvironments: Environment[];
  enabled: boolean;
  estimatedHourlyUsd: number;
}

export interface PoliciesPayload {
  quotas: EnvironmentQuota[];
  allowedInstances: AllowedInstancePolicy[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId?: string | null;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  details: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface OverviewChartPoint {
  dateLabel: string;
  requests: number;
  approved: number;
  failed: number;
}

export interface DeveloperDashboardSummary {
  totalResources: number;
  activeDeployments: number;
  pendingRequests: number;
  failedDeployments: number;
  recentActivities: ActivityEvent[];
}

export interface AdminDashboardSummary {
  totalResources: number;
  activeDeployments: number;
  pendingRequests: number;
  approvedRequests: number;
  rejectedRequests: number;
  failedDeployments: number;
  ec2Count: number;
  s3Count: number;
  rdsCount: number;
  regionsInUse: number;
  chartData: OverviewChartPoint[];
  recentActivities: ActivityEvent[];
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  read: boolean;
  targetRole: UserRole | 'all';
  linkTo: string;
}

export interface SystemHealthSummary {
  apiStatus: string;
  databaseStatus: string;
  redisStatus: string;
  workerStatus: string;
  terraformStatus: string;
}

export interface MetricPoint {
  timestamp: string;
  value: number;
}

export interface ResourceMetricSnapshot {
  resourceId: string;
  requestId: string;
  resourceName: string;
  resourceType: ResourceType;
  environment: string;
  region: string;
  resourceStatus: string;
  dataSource: 'AWS_CLOUDWATCH' | 'AWS_NOT_CONFIGURED';
  availabilityNote: string;
  cpuUtilizationPct?: number | null;
  memoryUtilizationPct?: number | null;
  diskUsedPct?: number | null;
  networkInBytes?: number | null;
  networkOutBytes?: number | null;
  statusCheckPassed?: boolean | null;
  uptimeHours?: number | null;
  dbConnections?: number | null;
  freeStorageGb?: number | null;
  readIops?: number | null;
  writeIops?: number | null;
  bucketSizeBytes?: number | null;
  objectCount?: number | null;
  cpuSeries: MetricPoint[];
}

export interface MonitoringAlertItem {
  id: string;
  source: string;
  severity: 'info' | 'warning' | 'critical';
  resourceId?: string | null;
  resourceName: string;
  environment: string;
  ownerId?: string | null;
  title: string;
  message: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  triggeredAt: string;
  resolvedAt?: string | null;
}

export interface MonitoringConfig {
  cpuHighThresholdPct: number;
  rdsCpuHighThresholdPct: number;
  rdsFreeStorageMinGb: number;
  monthlyBudgetUsd: number;
  alertEmailEnabled: boolean;
  snsTopicArn: string;
  notificationRecipients: string[];
  cloudwatchAgentEnabled: boolean;
}

export interface SecurityFinding {
  id: string;
  resourceId?: string | null;
  requestId?: string | null;
  resourceName: string;
  resourceType: string;
  environment: string;
  checkName: string;
  status: 'PASS' | 'WARNING' | 'FAIL';
  severity: string;
  details: string;
  checkedAt: string;
}

export interface SecurityOverview {
  totalResourcesChecked: number;
  passingChecks: number;
  warningChecks: number;
  attentionRequired: number;
  disclaimer: string;
  findings: SecurityFinding[];
}

export interface ServiceCostBreakdown {
  label: string;
  amountUsd: number;
  source: 'AWS_COST_EXPLORER' | 'ESTIMATE';
}

export interface ResourceCostItem {
  resourceId: string;
  resourceName: string;
  resourceType: string;
  environment: string;
  estimatedMonthlyUsd: number;
  source: 'AWS_COST_EXPLORER' | 'ESTIMATE';
}

export interface CostOverview {
  costExplorerEnabled: boolean;
  actualBilledUsd?: number | null;
  estimatedMonthlyUsd: number;
  monthlyBudgetUsd: number;
  budgetUsagePct: number;
  billingNotice: string;
  byService: ServiceCostBreakdown[];
  byEnvironment: ServiceCostBreakdown[];
  byResource: ResourceCostItem[];
  monthlyTrend: ServiceCostBreakdown[];
}

export interface DeveloperMonitoringOverview {
  health: SystemHealthSummary;
  resources: ResourceMetricSnapshot[];
  recentAlerts: MonitoringAlertItem[];
  estimatedMonthlyCostUsd: number;
  costNotice: string;
}

export interface DeveloperUsageSummary {
  developerId: string;
  developerName: string;
  team: string;
  requestsCount: number;
  resourcesCount: number;
}

export interface AdminMonitoringOverview {
  health: SystemHealthSummary;
  totalResources: number;
  deploymentSuccessRatePct: number;
  activeAlertsCount: number;
  securityWarningsCount: number;
  estimatedMonthlyCostUsd: number;
  actualBilledUsd?: number | null;
  policyViolationsCount: number;
  resources: ResourceMetricSnapshot[];
  alerts: MonitoringAlertItem[];
  developerUsage: DeveloperUsageSummary[];
}
