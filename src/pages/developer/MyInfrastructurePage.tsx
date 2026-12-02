import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, RefreshCw, Search, Server } from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon, getResourceLabel } from '../../components/common/ResourceIcon';
import {
  EnvironmentBadge,
  ResourceStatusBadge,
} from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { resourceService } from '../../services/resourceService';
import type {
  Environment,
  InfraResource,
  ResourceType,
} from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

export function MyInfrastructurePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [resources, setResources] = useState<InfraResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ResourceType | 'ALL'>('ALL');
  const [envFilter, setEnvFilter] = useState<Environment | 'ALL'>('ALL');

  const loadMyInfra = async (withToast = false) => {
    if (!user) return;
    if (withToast) {
      setSyncing(true);
    } else {
      setLoading(true);
    }
    try {
      const syncRes = await resourceService.syncMyAwsResources();
      setResources(syncRes.resources);
      if (withToast) {
        showToast(
          syncRes.awsConfigured ? 'AWS State Synced' : 'AWS Sync Unavailable',
          syncRes.message,
          syncRes.driftDetectedCount > 0 ? 'info' : 'success'
        );
      }
    } catch {
      const data = await resourceService.listMyResources();
      setResources(data);
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadMyInfra(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((res) => {
      if (typeFilter !== 'ALL' && res.resourceType !== typeFilter) return false;
      if (envFilter !== 'ALL' && res.environment !== envFilter) return false;
      if (!q) return true;
      return (
        res.name.toLowerCase().includes(q) ||
        res.region.toLowerCase().includes(q) ||
        res.simulatedIdentifier.toLowerCase().includes(q)
      );
    });
  }, [resources, search, typeFilter, envFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Infrastructure
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live inventory of provisioned AWS resources associated with your account.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadMyInfra(true)}
          disabled={syncing || loading}
          className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Checking AWS...' : 'Sync AWS Status'}
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by resource name, region, or resource ID..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as ResourceType | 'ALL')}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="ALL">All AWS Services</option>
          <option value="EC2">EC2 Instance</option>
          <option value="S3">S3 Bucket</option>
          <option value="RDS">RDS Database</option>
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
        <LoadingTableSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Server}
          title="No provisioned infrastructure resources yet"
          description="Approved requests are queued for Terraform provisioning in Phase 3 and will appear here once provisioned."
          actionLabel="Request New Resource"
          onAction={() => navigate('/developer/request')}
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Resource Name</th>
                  <th className="px-5 py-3.5">AWS Resource Type</th>
                  <th className="px-5 py-3.5">Region</th>
                  <th className="px-5 py-3.5">Environment</th>
                  <th className="px-5 py-3.5">Resource Status</th>
                  <th className="px-5 py-3.5">Creation Date</th>
                  <th className="px-5 py-3.5 text-right">Deployment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((res) => (
                  <tr
                    key={res.id}
                    className="hover:bg-blue-50/35 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{res.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {res.simulatedIdentifier}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <ResourceIcon type={res.resourceType} size="sm" />
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            {getResourceLabel(res.resourceType)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {res.specSummary}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {res.region}
                    </td>
                    <td className="px-5 py-3.5">
                      <EnvironmentBadge environment={res.environment} />
                    </td>
                    <td className="px-5 py-3.5">
                      <ResourceStatusBadge status={res.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatShortDateTime(res.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/developer/infrastructure/${res.id}`)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          Metrics
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/developer/requests/${res.requestId}`)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                        >
                          <span>#{res.requestId}</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>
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
