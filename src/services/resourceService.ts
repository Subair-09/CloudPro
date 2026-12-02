import { apiFetch } from './apiClient';
import type { InfraResource } from '../types/platform';

export interface AwsSyncResponse {
  awsConfigured: boolean;
  syncedCount: number;
  updatedCount: number;
  driftDetectedCount: number;
  message: string;
  resources: InfraResource[];
}

export const resourceService = {
  async listMyResources(): Promise<InfraResource[]> {
    return apiFetch<InfraResource[]>('/api/infrastructure');
  },

  async listAllResources(): Promise<InfraResource[]> {
    return apiFetch<InfraResource[]>('/api/admin/infrastructure');
  },

  async syncMyAwsResources(): Promise<AwsSyncResponse> {
    return apiFetch<AwsSyncResponse>('/api/infrastructure/sync-aws', {
      method: 'POST',
    });
  },

  async syncAdminAwsResources(): Promise<AwsSyncResponse> {
    return apiFetch<AwsSyncResponse>('/api/admin/infrastructure/sync-aws', {
      method: 'POST',
    });
  },

  async destroyResource(resourceId: string): Promise<InfraResource> {
    return apiFetch<InfraResource>(
      `/api/admin/infrastructure/${encodeURIComponent(resourceId)}/destroy`,
      { method: 'POST' }
    );
  },
};
