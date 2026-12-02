import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, PlusCircle, Search, ClipboardList } from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon, getResourceLabel } from '../../components/common/ResourceIcon';
import {
  DeploymentStatusBadge,
  EnvironmentBadge,
} from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { requestService } from '../../services/requestService';
import type {
  DeploymentStatus,
  Environment,
  InfraRequest,
} from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

export function MyRequestsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [requests, setRequests] = useState<InfraRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<DeploymentStatus | 'ALL'>('ALL');
  const [envFilter, setEnvFilter] = useState<Environment | 'ALL'>('ALL');

  useEffect(() => {
    setSearch(searchParams.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    requestService
      .listMyRequests()
      .then((data) => {
        if (active) setRequests(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((req) => {
      if (statusFilter !== 'ALL' && req.status !== statusFilter) return false;
      if (envFilter !== 'ALL' && req.environment !== envFilter) return false;
      if (!q) return true;
      return (
        req.id.toLowerCase().includes(q) ||
        req.resourceName.toLowerCase().includes(q) ||
        req.resourceType.toLowerCase().includes(q) ||
        req.region.toLowerCase().includes(q)
      );
    });
  }, [requests, search, statusFilter, envFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Requests
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track approval status, queued Terraform jobs, and deployment outcomes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/developer/request')}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 self-start sm:self-auto"
        >
          <PlusCircle className="h-4 w-4" />
          New Request
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by request ID, application, or region..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as DeploymentStatus | 'ALL')
          }
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="Pending Approval">Pending Approval</option>
          <option value="Queued">Queued</option>
          <option value="Planning">Planning</option>
          <option value="Plan Review">Plan Review</option>
          <option value="Applying">Applying</option>
          <option value="Deployed">Deployed</option>
          <option value="Failed">Failed</option>
          <option value="Rejected">Rejected</option>
          <option value="Cancelled">Cancelled</option>
        </select>

        <select
          value={envFilter}
          onChange={(e) => setEnvFilter(e.target.value as Environment | 'ALL')}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="ALL">All Environments</option>
          <option value="Development">Development</option>
          <option value="Staging">Staging</option>
          <option value="Production">Production</option>
        </select>
      </div>

      {loading ? (
        <LoadingTableSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No matching infrastructure requests"
          description="Try clearing your search filters or submit a new EC2, S3, or RDS provisioning request."
          actionLabel="Request Infrastructure"
          onAction={() => navigate('/developer/request')}
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Request ID</th>
                  <th className="px-5 py-3.5">Resource Type</th>
                  <th className="px-5 py-3.5">Application / Name</th>
                  <th className="px-5 py-3.5">Environment</th>
                  <th className="px-5 py-3.5">Submission Date</th>
                  <th className="px-5 py-3.5">Deployment Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((req) => (
                  <tr
                    key={req.id}
                    className="hover:bg-blue-50/35 transition-colors"
                  >
                    <td className="px-5 py-3.5 font-semibold text-blue-700 whitespace-nowrap">
                      #{req.id}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <ResourceIcon type={req.resourceType} size="sm" />
                        <span className="font-medium text-slate-700 text-xs">
                          {getResourceLabel(req.resourceType)}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {req.resourceName}
                      </p>
                      <p className="text-xs font-mono text-slate-400">
                        {req.region}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <EnvironmentBadge environment={req.environment} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatShortDateTime(req.submittedAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <DeploymentStatusBadge status={req.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/developer/requests/${req.id}`)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
