import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, RefreshCw, Search, Server, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon, getResourceLabel } from '../../components/common/ResourceIcon';
import {
  EnvironmentBadge,
  ResourceStatusBadge,
} from '../../components/common/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { resourceService } from '../../services/resourceService';
import type {
  Environment,
  InfraResource,
  ResourceType,
} from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

export function AdminInventoryPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [resources, setResources] = useState<InfraResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ResourceType | 'ALL'>('ALL');
  const [envFilter, setEnvFilter] = useState<Environment | 'ALL'>('ALL');
  const [destroyTarget, setDestroyTarget] = useState<InfraResource | null>(null);
  const [destroying, setDestroying] = useState(false);

  const loadInventory = async (withAwsSync = false) => {
    if (withAwsSync) {
      setSyncing(true);
    } else {
      setLoading(true);
    }
    try {
      const syncRes = await resourceService.syncAdminAwsResources();
      setResources(syncRes.resources);
      if (withAwsSync) {
        showToast(
          syncRes.awsConfigured ? 'AWS State Synced' : 'AWS Sync Unavailable',
          syncRes.message,
          syncRes.driftDetectedCount > 0 ? 'info' : 'success'
        );
      }
    } catch {
      const data = await resourceService.listAllResources();
      setResources(data);
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadInventory(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDestroy = async () => {
    if (!destroyTarget) return;
    setDestroying(true);
    try {
      const updated = await resourceService.destroyResource(destroyTarget.id);
      showToast(
        'Resources decommissioned',
        `${updated.name} (${updated.simulatedIdentifier}) was destroyed via Terraform.`,
        'info'
      );
      setDestroyTarget(null);
      await loadInventory(false);
    } catch (err) {
      showToast(
        'Decommission failed',
        err instanceof Error ? err.message : 'Unable to run terraform destroy.',
        'error'
      );
    } finally {
      setDestroying(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((res) => {
      if (typeFilter !== 'ALL' && res.resourceType !== typeFilter) return false;
      if (envFilter !== 'ALL' && res.environment !== envFilter) return false;
      if (!q) return true;
      return (
        res.name.toLowerCase().includes(q) ||
        res.ownerName.toLowerCase().includes(q) ||
        res.team.toLowerCase().includes(q) ||
        res.region.toLowerCase().includes(q)
      );
    });
  }, [resources, search, typeFilter, envFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Infrastructure Inventory
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live catalog of AWS EC2, S3, and RDS resources synchronized from your AWS account.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadInventory(true)}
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
            placeholder="Search by resource name, owner, squad, or region..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as ResourceType | 'ALL')}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="ALL">All Resource Types</option>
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
        <LoadingTableSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Server}
          title="No resources match your filters"
          description="Try clearing your search or environment filters."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-2.5 py-3">Resource</th>
                  <th className="px-2.5 py-3">Type &amp; Spec</th>
                  <th className="px-2.5 py-3">Owner</th>
                  <th className="px-2.5 py-3">Region</th>
                  <th className="px-2.5 py-3">Env</th>
                  <th className="px-2.5 py-3">Status</th>
                  <th className="px-2.5 py-3">Created</th>
                  <th className="px-2.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((res) => {
                  const alreadyDestroyed =
                    res.status === 'Terminated' || res.status === 'Deleted';
                  return (
                    <tr key={res.id} className="hover:bg-blue-50/30">
                      <td className="px-2.5 py-3 max-w-[145px]">
                        <p className="text-sm font-semibold text-slate-900 truncate" title={res.name}>
                          {res.name}
                        </p>
                        <p
                          className="text-[11px] font-mono text-slate-400 truncate"
                          title={res.simulatedIdentifier}
                        >
                          {res.simulatedIdentifier}
                        </p>
                      </td>
                      <td className="px-2.5 py-3 max-w-[165px]">
                        <div className="flex items-center gap-2">
                          <ResourceIcon type={res.resourceType} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                              {getResourceLabel(res.resourceType)}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate" title={res.specSummary}>
                              {res.specSummary}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-2.5 py-3 whitespace-nowrap">
                        <p className="text-xs font-semibold text-slate-800">
                          {res.ownerName}
                        </p>
                        <p className="text-[11px] text-slate-500">{res.team}</p>
                      </td>
                      <td className="px-2.5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {res.region}
                      </td>
                      <td className="px-2.5 py-3 whitespace-nowrap">
                        <EnvironmentBadge environment={res.environment} />
                      </td>
                      <td className="px-2.5 py-3 whitespace-nowrap">
                        <ResourceStatusBadge status={res.status} />
                      </td>
                      <td
                        className="px-2.5 py-3 text-xs text-slate-500 whitespace-nowrap"
                        title={formatShortDateTime(res.createdAt)}
                      >
                        {new Date(res.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="px-2.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/admin/inventory/${res.id}`)
                            }
                            className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            Metrics
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/admin/requests/${res.requestId}`)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                          >
                            #{res.requestId}
                            <ExternalLink className="h-3 w-3" />
                          </button>
                          {!alreadyDestroyed && (
                            <button
                              type="button"
                              onClick={() => setDestroyTarget(res)}
                              title="Decommission via Terraform Destroy"
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3 w-3" />
                              Destroy
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(destroyTarget)}
        title={`Destroy ${destroyTarget?.name}?`}
        description={`This executes \`terraform destroy\` in ${destroyTarget?.region} for ${destroyTarget?.simulatedIdentifier} and its associated network/security resources. This action cannot be undone.`}
        confirmLabel="Confirm Terraform Destroy"
        variant="danger"
        isSubmitting={destroying}
        onConfirm={handleDestroy}
        onCancel={() => setDestroyTarget(null)}
      />
    </div>
  );
}
