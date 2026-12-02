import { apiFetch } from './apiClient';
import type {
  AdminDashboardSummary,
  AllowedInstancePolicy,
  AuditLogEntry,
  CreateDeveloperInput,
  DeveloperDashboardSummary,
  EnvironmentQuota,
  PoliciesPayload,
  UserAccount,
} from '../types/platform';

export interface HealthResponse {
  status: string;
  database: string;
}

export const adminService = {
  async getHealth(): Promise<HealthResponse> {
    return apiFetch<HealthResponse>('/api/health', { skipAuth: true });
  },

  async getDeveloperDashboard(): Promise<DeveloperDashboardSummary> {
    return apiFetch<DeveloperDashboardSummary>('/api/developer/dashboard');
  },

  async getAdminDashboard(): Promise<AdminDashboardSummary> {
    return apiFetch<AdminDashboardSummary>('/api/admin/dashboard');
  },

  async getDeveloperPolicies(): Promise<PoliciesPayload> {
    return apiFetch<PoliciesPayload>('/api/developer/policies');
  },

  async getAdminPolicies(): Promise<PoliciesPayload> {
    return apiFetch<PoliciesPayload>('/api/admin/policies');
  },

  async updateQuota(quota: EnvironmentQuota): Promise<PoliciesPayload> {
    return apiFetch<PoliciesPayload>('/api/admin/policies', {
      method: 'PATCH',
      body: JSON.stringify({
        quota: {
          environment: quota.environment,
          maxEc2Instances: quota.maxEc2Instances,
          maxS3Buckets: quota.maxS3Buckets,
          maxRdsDatabases: quota.maxRdsDatabases,
          maxStorageGb: quota.maxStorageGb,
          maxEbsStorageGb: quota.maxEbsStorageGb,
          maxResourcesPerDeveloper: quota.maxResourcesPerDeveloper,
          allowedRegions: quota.allowedRegions,
          allowedS3Tiers: quota.allowedS3Tiers,
          rdsEnabled: quota.rdsEnabled,
          requireAdminApproval: quota.requireAdminApproval,
          requireProductionDoubleApproval: quota.requireProductionDoubleApproval,
        },
      }),
    });
  },

  async toggleAllowedInstance(
    policy: AllowedInstancePolicy
  ): Promise<PoliciesPayload> {
    return apiFetch<PoliciesPayload>('/api/admin/policies', {
      method: 'PATCH',
      body: JSON.stringify({
        instancePolicy: {
          id: policy.id,
          enabled: !policy.enabled,
          allowedEnvironments: policy.allowedEnvironments,
        },
      }),
    });
  },

  async listDevelopers(): Promise<UserAccount[]> {
    return apiFetch<UserAccount[]>('/api/admin/users');
  },

  async createDeveloper(input: CreateDeveloperInput): Promise<UserAccount> {
    return apiFetch<UserAccount>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateDeveloperStatus(
    developerId: string,
    status: 'active' | 'suspended'
  ): Promise<UserAccount> {
    return apiFetch<UserAccount>(
      `/api/admin/users/${encodeURIComponent(developerId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  async updateUserTag(
    userId: string,
    roleTag: string,
    team?: string
  ): Promise<UserAccount> {
    return apiFetch<UserAccount>(
      `/api/admin/users/${encodeURIComponent(userId)}/tag`,
      {
        method: 'PATCH',
        body: JSON.stringify({ roleTag, team }),
      }
    );
  },

  async resetUserPassword(
    userId: string,
    temporaryPassword: string,
    mustChangePassword = true
  ): Promise<UserAccount> {
    return apiFetch<UserAccount>(
      `/api/admin/users/${encodeURIComponent(userId)}/reset-password`,
      {
        method: 'POST',
        body: JSON.stringify({
          temporary_password: temporaryPassword,
          must_change_password: mustChangePassword,
        }),
      }
    );
  },

  async listAuditLogs(): Promise<AuditLogEntry[]> {
    return apiFetch<AuditLogEntry[]>('/api/admin/audit-logs');
  },
};
