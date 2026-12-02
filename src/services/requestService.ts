import { apiFetch } from './apiClient';
import type {
  CreateInfraRequestInput,
  DeploymentJobSummary,
  InfraRequest,
} from '../types/platform';

interface PaginatedRequestsApiResponse {
  items: InfraRequest[];
  total: number;
  page: number;
  page_size: number;
}

export const requestService = {
  async listMyRequests(): Promise<InfraRequest[]> {
    const res = await apiFetch<PaginatedRequestsApiResponse>(
      '/api/requests?page_size=100'
    );
    return res.items;
  },

  async listAllRequests(): Promise<InfraRequest[]> {
    const res = await apiFetch<PaginatedRequestsApiResponse>(
      '/api/admin/requests?page_size=100'
    );
    return res.items;
  },

  async getRequestById(requestId: string): Promise<InfraRequest | null> {
    return apiFetch<InfraRequest>(
      `/api/requests/${encodeURIComponent(requestId)}`
    );
  },

  async createRequest(input: CreateInfraRequestInput): Promise<InfraRequest> {
    return apiFetch<InfraRequest>('/api/requests', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async approveRequest(requestId: string): Promise<InfraRequest> {
    return apiFetch<InfraRequest>(
      `/api/admin/requests/${encodeURIComponent(requestId)}/approve`,
      {
        method: 'PATCH',
      }
    );
  },

  async rejectRequest(
    requestId: string,
    reason: string
  ): Promise<InfraRequest> {
    return apiFetch<InfraRequest>(
      `/api/admin/requests/${encodeURIComponent(requestId)}/reject`,
      {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      }
    );
  },

  async listDeployments(): Promise<DeploymentJobSummary[]> {
    return apiFetch<DeploymentJobSummary[]>('/api/admin/deployments');
  },

  async applyDeployment(deploymentId: string): Promise<DeploymentJobSummary> {
    return apiFetch<DeploymentJobSummary>(
      `/api/admin/deployments/${encodeURIComponent(deploymentId)}/apply`,
      { method: 'POST' }
    );
  },

  async cancelDeployment(deploymentId: string): Promise<DeploymentJobSummary> {
    return apiFetch<DeploymentJobSummary>(
      `/api/admin/deployments/${encodeURIComponent(deploymentId)}/cancel`,
      { method: 'POST' }
    );
  },

  async retryDeployment(deploymentId: string): Promise<DeploymentJobSummary> {
    return apiFetch<DeploymentJobSummary>(
      `/api/admin/deployments/${encodeURIComponent(deploymentId)}/retry`,
      { method: 'POST' }
    );
  },
};
