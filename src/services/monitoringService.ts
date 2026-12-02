import { apiFetch } from './apiClient';
import type {
  AdminMonitoringOverview,
  CostOverview,
  DeveloperMonitoringOverview,
  MonitoringAlertItem,
  MonitoringConfig,
  ResourceMetricSnapshot,
  SecurityOverview,
} from '../types/platform';

export interface ReadinessResponse {
  status: string;
  dependencies: {
    database: string;
    redis: string;
    worker: string;
    terraform: string;
  };
}

export const monitoringService = {
  async getReadiness(): Promise<ReadinessResponse> {
    return apiFetch<ReadinessResponse>('/health/ready', { skipAuth: true });
  },

  async getDeveloperOverview(): Promise<DeveloperMonitoringOverview> {
    return apiFetch<DeveloperMonitoringOverview>(
      '/api/monitoring/developer/overview'
    );
  },

  async getResourceMetrics(resourceId: string): Promise<ResourceMetricSnapshot> {
    return apiFetch<ResourceMetricSnapshot>(
      `/api/monitoring/resources/${encodeURIComponent(resourceId)}`
    );
  },

  async getAdminOverview(): Promise<AdminMonitoringOverview> {
    return apiFetch<AdminMonitoringOverview>('/api/monitoring/admin/overview');
  },

  async listAlerts(status?: string): Promise<MonitoringAlertItem[]> {
    const q = status ? `?status=${encodeURIComponent(status)}` : '';
    return apiFetch<MonitoringAlertItem[]>(`/api/monitoring/alerts${q}`);
  },

  async acknowledgeAlert(alertId: string): Promise<MonitoringAlertItem> {
    return apiFetch<MonitoringAlertItem>(
      `/api/monitoring/alerts/${encodeURIComponent(alertId)}/acknowledge`,
      { method: 'PATCH' }
    );
  },

  async resolveAlert(alertId: string): Promise<MonitoringAlertItem> {
    return apiFetch<MonitoringAlertItem>(
      `/api/monitoring/alerts/${encodeURIComponent(alertId)}/resolve`,
      { method: 'PATCH' }
    );
  },

  async getConfig(): Promise<MonitoringConfig> {
    return apiFetch<MonitoringConfig>('/api/monitoring/config');
  },

  async updateConfig(
    payload: Partial<MonitoringConfig>
  ): Promise<MonitoringConfig> {
    return apiFetch<MonitoringConfig>('/api/monitoring/config', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async getCosts(): Promise<CostOverview> {
    return apiFetch<CostOverview>('/api/monitoring/costs');
  },

  async getSecurityOverview(): Promise<SecurityOverview> {
    return apiFetch<SecurityOverview>('/api/monitoring/security');
  },

  async runSecurityScan(): Promise<SecurityOverview> {
    return apiFetch<SecurityOverview>('/api/monitoring/security/scan', {
      method: 'POST',
    });
  },
};
