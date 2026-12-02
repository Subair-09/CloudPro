import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, ClipboardList, Eye, Search, X } from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon, getResourceLabel } from '../../components/common/ResourceIcon';
import {
  DeploymentStatusBadge,
  EnvironmentBadge,
} from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { requestService } from '../../services/requestService';
import type { Environment, InfraRequest } from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

type RequestTab = 'ALL' | 'Pending' | 'Approved' | 'Rejected' | 'Deploying' | 'Failed';

export function AdminRequestsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get('tab') as RequestTab | null) ?? 'ALL';
  const [tab, setTab] = useState<RequestTab>(initialTab);
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [envFilter, setEnvFilter] = useState<Environment | 'ALL'>('ALL');
  const [requests, setRequests] = useState<InfraRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [dialogState, setDialogState] = useState<{
    open: boolean;
    mode: 'approve' | 'reject';
    request: InfraRequest | null;
  }>({ open: false, mode: 'approve', request: null });
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    const t = (searchParams.get('tab') as RequestTab | null) ?? 'ALL';
    setTab(t);
    if (searchParams.get('q') !== null) {
      setSearch(searchParams.get('q') ?? '');
    }
  }, [searchParams]);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const data = await requestService.listAllRequests();
      setRequests(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const counts = useMemo(
    () => ({
      ALL: requests.length,
      Pending: requests.filter(
        (r) =>
          r.approvalStatus === 'PENDING_APPROVAL' ||
          r.approvalStatus === 'PENDING' ||
          r.status === 'Pending Approval' ||
          r.status === 'Pending'
      ).length,
      Approved: requests.filter(
        (r) =>
          r.approvalStatus === 'APPROVED' ||
          r.status === 'Approved' ||
          r.status === 'Queued' ||
          r.status === 'Planning' ||
          r.status === 'Plan Review' ||
          r.status === 'Applying' ||
          r.status === 'Deployed' ||
          r.status === 'Provisioned'
      ).length,
      Rejected: requests.filter((r) => r.status === 'Rejected').length,
      Deploying: requests.filter(
        (r) =>
          r.status === 'Deploying' ||
          r.status === 'Queued' ||
          r.status === 'Planning' ||
          r.status === 'Plan Review' ||
          r.status === 'Applying'
      ).length,
      Failed: requests.filter((r) => r.status === 'Failed').length,
    }),
    [requests]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((req) => {
      if (tab === 'Pending') {
        if (
          req.approvalStatus !== 'PENDING_APPROVAL' &&
          req.approvalStatus !== 'PENDING' &&
          req.status !== 'Pending Approval' &&
          req.status !== 'Pending'
        ) {
          return false;
        }
      } else if (tab === 'Approved') {
        if (
          req.approvalStatus !== 'APPROVED' &&
          req.status !== 'Approved' &&
          req.status !== 'Queued' &&
          req.status !== 'Planning' &&
          req.status !== 'Plan Review' &&
          req.status !== 'Applying' &&
          req.status !== 'Deployed' &&
          req.status !== 'Provisioned'
        ) {
          return false;
        }
      } else if (tab === 'Deploying') {
        if (
          req.status !== 'Deploying' &&
          req.status !== 'Queued' &&
          req.status !== 'Planning' &&
          req.status !== 'Plan Review' &&
          req.status !== 'Applying'
        ) {
          return false;
        }
      } else if (tab !== 'ALL' && req.status !== tab) {
        return false;
      }
      if (envFilter !== 'ALL' && req.environment !== envFilter) return false;
      if (!q) return true;
      return (
        req.id.toLowerCase().includes(q) ||
        req.resourceName.toLowerCase().includes(q) ||
        req.requesterName.toLowerCase().includes(q) ||
        req.team.toLowerCase().includes(q) ||
        req.region.toLowerCase().includes(q)
      );
    });
  }, [requests, tab, envFilter, search]);

  const handleConfirm = async (reason?: string) => {
    if (!user || !dialogState.request) return;
    setProcessing(true);
    try {
      if (dialogState.mode === 'approve') {
        await requestService.approveRequest(dialogState.request.id);
        showToast(
          `Request #${dialogState.request.id} approved`,
          'Deployment status set to QUEUED in PostgreSQL.'
        );
      } else {
        await requestService.rejectRequest(
          dialogState.request.id,
          reason ?? ''
        );
        showToast(
          `Request #${dialogState.request.id} rejected`,
          'Rejection reason saved to audit log.',
          'info'
        );
      }
      setDialogState({ open: false, mode: 'approve', request: null });
      await loadRequests();
    } catch (err) {
      showToast(
        'Action failed',
        err instanceof Error ? err.message : 'Unable to update request.',
        'error'
      );
    } finally {
      setProcessing(false);
    }
  };

  const tabs: { key: RequestTab; label: string }[] = [
    { key: 'ALL', label: `All (${counts.ALL})` },
    { key: 'Pending', label: `Pending (${counts.Pending})` },
    { key: 'Approved', label: `Approved (${counts.Approved})` },
    { key: 'Rejected', label: `Rejected (${counts.Rejected})` },
    { key: 'Deploying', label: `Queued / Deploying (${counts.Deploying})` },
    { key: 'Failed', label: `Failed (${counts.Failed})` },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Infrastructure Requests
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Review developer provisioning requests across all teams, approve or reject pending submissions, and inspect logs.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              setTab(item.key);
              setSearchParams(item.key === 'ALL' ? {} : { tab: item.key });
            }}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
              tab === item.key
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, developer, team, resource name, or region..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>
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
          title="No requests match this filter"
          description="Try switching status tabs or clearing your search criteria."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Request ID</th>
                  <th className="px-5 py-3.5">Developer</th>
                  <th className="px-5 py-3.5">Resource</th>
                  <th className="px-5 py-3.5">Environment</th>
                  <th className="px-5 py-3.5">Submitted</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((req) => (
                  <tr key={req.id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-5 py-3.5 font-semibold text-blue-700 whitespace-nowrap">
                      #{req.id}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {req.requesterName}
                      </p>
                      <p className="text-xs text-slate-500">{req.team}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <ResourceIcon type={req.resourceType} size="sm" />
                        <div>
                          <p className="font-semibold text-slate-900">
                            {req.resourceName}
                          </p>
                          <p className="text-xs text-slate-400">
                            {getResourceLabel(req.resourceType)} •{' '}
                            <span className="font-mono">{req.region}</span>
                          </p>
                        </div>
                      </div>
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
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {(req.status === 'Pending Approval' || req.status === 'Pending') && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setDialogState({
                                  open: true,
                                  mode: 'approve',
                                  request: req,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDialogState({
                                  open: true,
                                  mode: 'reject',
                                  request: req,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/requests/${req.id}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Details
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

      <ConfirmDialog
        open={dialogState.open}
        title={
          dialogState.mode === 'approve'
            ? `Approve Request #${dialogState.request?.id ?? ''}?`
            : `Reject Request #${dialogState.request?.id ?? ''}?`
        }
        description={
          dialogState.mode === 'approve'
            ? `Approving will mark ${dialogState.request?.resourceName} (${dialogState.request?.resourceType}) as APPROVED and queue it for Phase 3 Terraform execution.`
            : `Provide a reason for rejecting ${dialogState.request?.requesterName}'s request.`
        }
        confirmLabel={
          dialogState.mode === 'approve' ? 'Approve & Queue' : 'Reject Request'
        }
        variant={dialogState.mode === 'approve' ? 'success' : 'danger'}
        requireReason={dialogState.mode === 'reject'}
        reasonLabel="Rejection Reason"
        isSubmitting={processing}
        onConfirm={handleConfirm}
        onCancel={() =>
          setDialogState({ open: false, mode: 'approve', request: null })
        }
      />
    </div>
  );
}
