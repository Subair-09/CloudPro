import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Ban, Eye, Play, RefreshCw, Rocket } from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon } from '../../components/common/ResourceIcon';
import {
  DeploymentStatusBadge,
  EnvironmentBadge,
} from '../../components/common/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { requestService } from '../../services/requestService';
import type {
  DeploymentJobSummary,
  DeploymentStatus,
  Environment,
  ResourceType,
} from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

function mapStatusLabel(tfStatus: string): DeploymentStatus {
  const map: Record<string, DeploymentStatus> = {
    QUEUED: 'Queued',
    PLANNING: 'Planning',
    PLAN_REVIEW: 'Plan Review',
    APPLYING: 'Applying',
    DEPLOYED: 'Deployed',
    FAILED: 'Failed',
    CANCELLED: 'Cancelled',
  };
  return map[tfStatus] ?? 'Queued';
}

export function AdminDeploymentsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [deployments, setDeployments] = useState<DeploymentJobSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [dialog, setDialog] = useState<{
    action: 'apply' | 'cancel' | 'retry';
    dep: DeploymentJobSummary;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await requestService.listDeployments();
      setDeployments(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const displayed = deployments.filter((d) => {
    if (filter === 'ACTIVE') {
      return ['QUEUED', 'PLANNING', 'PLAN_REVIEW', 'APPLYING', 'FAILED'].includes(
        d.terraformStatus
      );
    }
    return true;
  });

  const handleConfirm = async () => {
    if (!dialog) return;
    setBusy(true);
    try {
      if (dialog.action === 'apply') {
        await requestService.applyDeployment(dialog.dep.id);
        showToast(
          `Apply dispatched for ${dialog.dep.id}`,
          'Background worker is executing terraform apply.'
        );
      } else if (dialog.action === 'retry') {
        await requestService.retryDeployment(dialog.dep.id);
        showToast(
          `Safe retry queued for ${dialog.dep.id}`,
          'Re-running Terraform plan checks.'
        );
      } else {
        await requestService.cancelDeployment(dialog.dep.id);
        showToast(
          `Deployment ${dialog.dep.id} cancelled`,
          'Deployment cancelled before apply.',
          'info'
        );
      }
      setDialog(null);
      await load();
    } catch (err) {
      showToast(
        'Action failed',
        err instanceof Error ? err.message : 'Unable to update deployment.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Deployments Monitor
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review Terraform plan outputs, authorize apply runs, and inspect worker status.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 self-start">
          <button
            type="button"
            onClick={() => setFilter('ACTIVE')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              filter === 'ACTIVE'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pending Plan / Active / Failed
          </button>
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              filter === 'ALL'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Deployments
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingTableSkeleton rows={5} />
      ) : displayed.length === 0 ? (
        <EmptyState
          icon={Rocket}
          title="No active Terraform deployments"
          description="Approved requests automatically enqueue a Terraform planning job here."
          actionLabel="Show All Deployments"
          onAction={() => setFilter('ALL')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {displayed.map((dep) => (
            <div
              key={dep.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <ResourceIcon type={dep.resourceType as ResourceType} size="lg" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {dep.id}
                    </span>
                    <span className="text-xs font-semibold text-blue-700">
                      Request #{dep.requestId}
                    </span>
                    <DeploymentStatusBadge
                      status={mapStatusLabel(dep.terraformStatus)}
                    />
                    <EnvironmentBadge
                      environment={dep.environment as Environment}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Region: <span className="font-mono">{dep.region}</span> • State:{' '}
                    <span className="font-mono">{dep.stateKey}</span> • Created{' '}
                    {formatShortDateTime(dep.createdAt)}
                  </p>
                  {dep.terraformPlanSummary && (
                    <p className="mt-1.5 text-xs font-semibold text-indigo-700">
                      {dep.terraformPlanSummary}
                    </p>
                  )}
                  {dep.errorMessage && (
                    <div className="mt-2 inline-flex items-start gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-3 py-1.5 text-xs text-rose-700">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{dep.errorMessage}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {dep.terraformStatus === 'FAILED' && (
                  <button
                    type="button"
                    onClick={() => setDialog({ action: 'retry', dep })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Safe Plan Retry
                  </button>
                )}
                {dep.terraformStatus === 'PLAN_REVIEW' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setDialog({ action: 'apply', dep })}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Approve Plan &amp; Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => setDialog({ action: 'cancel', dep })}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => navigate(`/admin/requests/${dep.requestId}`)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Inspect Logs
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={dialog !== null}
        title={
          dialog?.action === 'apply'
            ? `Apply Terraform Plan (${dialog.dep.id})?`
            : dialog?.action === 'retry'
            ? `Retry Terraform Plan (${dialog.dep.id})?`
            : `Cancel Deployment (${dialog?.dep.id ?? ''})?`
        }
        description={
          dialog?.action === 'apply'
            ? `Confirm executing terraform apply in ${dialog.dep.region} for request #${dialog.dep.requestId}.`
            : dialog?.action === 'retry'
            ? `Safe retry only re-queues pre-apply planning for transient errors (${dialog.dep.retryCount ?? 0}/${dialog.dep.maxRetries ?? 2} used).`
            : `Confirm cancelling deployment ${dialog?.dep.id ?? ''} before apply.`
        }
        confirmLabel={
          dialog?.action === 'apply'
            ? 'Confirm & Apply'
            : dialog?.action === 'retry'
            ? 'Queue Safe Retry'
            : 'Cancel Deployment'
        }
        variant={
          dialog?.action === 'apply'
            ? 'success'
            : dialog?.action === 'retry'
            ? 'primary'
            : 'danger'
        }
        isSubmitting={busy}
        onConfirm={handleConfirm}
        onCancel={() => setDialog(null)}
      />
    </div>
  );
}
