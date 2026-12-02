import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Play,
  Server,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon, getResourceLabel } from '../../components/common/ResourceIcon';
import {
  DeploymentStatusBadge,
  EnvironmentBadge,
  ResourceStatusBadge,
} from '../../components/common/StatusBadge';
import { TerminalLogViewer } from '../../components/requests/TerminalLogViewer';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { requestService } from '../../services/requestService';
import { resourceService } from '../../services/resourceService';
import type { InfraRequest, InfraResource } from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

export function DeploymentDetailsPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [request, setRequest] = useState<InfraRequest | null>(null);
  const [allRequests, setAllRequests] = useState<InfraRequest[]>([]);
  const [resource, setResource] = useState<InfraResource | null>(null);
  const [loading, setLoading] = useState(true);
  const [dialogAction, setDialogAction] = useState<'apply' | 'cancel' | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list =
        user.role === 'admin'
          ? await requestService.listAllRequests()
          : await requestService.listMyRequests();
      setAllRequests(list);

      const targetId = requestId ?? list[0]?.id;
      if (!targetId) {
        setRequest(null);
        setResource(null);
        return;
      }

      const found = await requestService.getRequestById(targetId);
      setRequest(found);

      if (found?.provisionedResourceId) {
        const resList =
          user.role === 'admin'
            ? await resourceService.listAllResources()
            : await resourceService.listMyResources();
        setResource(
          resList.find((r) => r.id === found.provisionedResourceId) ?? null
        );
      } else {
        setResource(null);
      }
    } catch {
      setRequest(null);
      setResource(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, user?.id]);

  const handleDeploymentAction = async () => {
    if (!request?.latestDeployment || !dialogAction) return;
    setBusy(true);
    try {
      if (dialogAction === 'apply') {
        await requestService.applyDeployment(request.latestDeployment.id);
        showToast(
          `Apply triggered for ${request.latestDeployment.id}`,
          'Background worker is executing terraform apply.'
        );
      } else {
        await requestService.cancelDeployment(request.latestDeployment.id);
        showToast(
          `Deployment ${request.latestDeployment.id} cancelled`,
          'Cancelled before terraform apply.',
          'info'
        );
      }
      setDialogAction(null);
      await loadData();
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

  const backPath =
    user?.role === 'admin' ? '/admin/requests' : '/developer/requests';

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingTableSkeleton rows={6} />
      </div>
    );
  }

  if (!request) {
    return (
      <EmptyState
        title="Deployment record not found"
        description="No matching request record was found in PostgreSQL for your account."
        actionLabel="Back to Requests"
        onAction={() => navigate(backPath)}
      />
    );
  }

  const dep = request.latestDeployment;
  const tfStatus = dep?.terraformStatus ?? request.deploymentStatus ?? 'PENDING_APPROVAL';

  const pipelineSteps = [
    { label: 'Submitted', done: true },
    {
      label: request.status === 'Rejected' ? 'Rejected' : 'Admin Approval',
      done: request.approvalStatus === 'APPROVED' || request.approvalStatus === 'REJECTED',
      failed: request.approvalStatus === 'REJECTED',
    },
    {
      label: 'Terraform Plan',
      done: ['PLAN_REVIEW', 'APPLYING', 'DEPLOYED', 'FAILED'].includes(tfStatus),
      active: tfStatus === 'QUEUED' || tfStatus === 'PLANNING',
      failed: tfStatus === 'FAILED' && !dep?.terraformPlanSummary,
    },
    {
      label: 'Plan Review & Apply',
      done: tfStatus === 'DEPLOYED',
      active: tfStatus === 'PLAN_REVIEW' || tfStatus === 'APPLYING',
      failed: tfStatus === 'FAILED' || tfStatus === 'CANCELLED',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(backPath)}
            className="mt-0.5 rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            aria-label="Back to requests"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Deployment #{request.id}
              </h1>
              <DeploymentStatusBadge status={request.status} />
              <EnvironmentBadge environment={request.environment} />
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {getResourceLabel(request.resourceType)} • {request.resourceName} •{' '}
              <span className="font-mono">{request.region}</span>
              {dep ? ` • Job ${dep.id}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!requestId && allRequests.length > 1 && (
            <select
              value={request.id}
              onChange={(e) =>
                navigate(
                  `${user?.role === 'admin' ? '/admin' : '/developer'}/requests/${
                    e.target.value
                  }`
                )
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              {allRequests.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.id} — {r.resourceName} ({r.status})
                </option>
              ))}
            </select>
          )}

          {user?.role === 'admin' && dep?.terraformStatus === 'PLAN_REVIEW' && (
            <>
              <button
                type="button"
                onClick={() => setDialogAction('apply')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" />
                Approve Plan &amp; Apply
              </button>
              <button
                type="button"
                onClick={() => setDialogAction('cancel')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Ban className="h-3.5 w-3.5" />
                Cancel
              </button>
            </>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">
          Provisioning Pipeline Stages
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {pipelineSteps.map((step, i) => (
            <div
              key={step.label}
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                step.failed
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : step.active
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : step.done
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              {step.failed ? (
                <XCircle className="h-4 w-4 shrink-0" />
              ) : step.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <Clock className="h-4 w-4 shrink-0" />
              )}
              <span>
                {i + 1}. {step.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-3.5">
            <ResourceIcon type={request.resourceType} size="md" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Request Information
              </h2>
              <p className="text-xs text-slate-500">
                Submitted by {request.requesterName} ({request.team})
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
            <div>
              <dt className="text-slate-400 font-medium">Resource Name</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {request.resourceName}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400 font-medium">AWS Service</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {getResourceLabel(request.resourceType)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400 font-medium">Region</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-800">
                {request.region}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400 font-medium">Submitted At</dt>
              <dd className="mt-0.5 font-medium text-slate-700">
                {formatShortDateTime(request.submittedAt)}
              </dd>
            </div>

            {request.spec.kind === 'EC2' && (
              <>
                <div>
                  <dt className="text-slate-400 font-medium">Instance Type</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                    {request.spec.instanceType}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 font-medium">EBS Storage</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {request.spec.storageSizeGb} GB
                  </dd>
                </div>
              </>
            )}

            {request.spec.kind === 'S3' && (
              <>
                <div>
                  <dt className="text-slate-400 font-medium">Storage Target</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {request.spec.storageRequirementGb} GB
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 font-medium">Storage Class</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {request.spec.storageTier}
                  </dd>
                </div>
              </>
            )}

            {request.spec.kind === 'RDS' && (
              <>
                <div>
                  <dt className="text-slate-400 font-medium">Database Engine</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {request.spec.databaseEngine}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 font-medium">Instance &amp; Disk</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                    {request.spec.instanceSize} • {request.spec.storageSizeGb} GB
                  </dd>
                </div>
              </>
            )}
          </dl>

          <div className="pt-3 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-400">
              Business Justification
            </p>
            <p className="mt-1 text-xs text-slate-700 leading-relaxed">
              {request.businessJustification}
            </p>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
            <Server className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Terraform Job &amp; Resource Details
            </h2>
          </div>

          {request.status === 'Rejected' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                Request Rejected by {request.reviewedBy ?? 'Platform Admin'}
              </div>
              <p className="text-xs text-rose-700 leading-relaxed">
                {request.rejectionReason}
              </p>
            </div>
          )}

          {dep && (
            <dl className="space-y-2.5 text-xs border-b border-slate-100 pb-3.5">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Deployment Job ID</dt>
                <dd className="font-mono font-semibold text-slate-900">{dep.id}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">State Key</dt>
                <dd className="font-mono text-[11px] text-slate-700 truncate max-w-[260px]" title={dep.stateKey}>
                  {dep.stateKey}
                </dd>
              </div>
              {dep.terraformPlanSummary && (
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Plan Summary</dt>
                  <dd className="font-semibold text-indigo-700 text-right">
                    {dep.terraformPlanSummary}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {resource ? (
            <dl className="space-y-3 text-xs">
              <div className="flex justify-between items-center py-1.5 border-b border-slate-100">
                <dt className="text-slate-500">Resource Status</dt>
                <dd>
                  <ResourceStatusBadge status={resource.status} />
                </dd>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-slate-100">
                <dt className="text-slate-500">AWS Identifier</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {resource.simulatedIdentifier}
                </dd>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-slate-100">
                <dt className="text-slate-500">Endpoint / IP</dt>
                <dd className="font-mono text-slate-700">
                  {resource.endpointOrIp || 'Private'}
                </dd>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <dt className="text-slate-500">Provisioned At</dt>
                <dd className="text-slate-700">
                  {formatShortDateTime(resource.createdAt)}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
              {(request.status === 'Pending Approval' || request.status === 'Pending') &&
                'Awaiting Administrator approval before creating a Terraform provisioning job.'}
              {(request.status === 'Queued' || request.status === 'Planning') &&
                'Background worker is initializing Terraform and generating the execution plan.'}
              {request.status === 'Plan Review' &&
                'Terraform plan succeeded. Awaiting explicit Super Admin approval to run terraform apply.'}
              {request.status === 'Applying' &&
                'Terraform apply is actively provisioning resources in AWS.'}
              {request.status === 'Failed' &&
                'Provisioning aborted safely. Terraform state and logs are preserved below for investigation.'}
              {request.status === 'Cancelled' &&
                'Deployment job was cancelled prior to apply.'}
              {request.status === 'Rejected' &&
                'No infrastructure resource was provisioned for this rejected request.'}
            </div>
          )}
        </section>
      </div>

      <TerminalLogViewer
        logs={request.logs}
        errorMessage={request.errorMessage ?? dep?.errorMessage ?? undefined}
      />

      <ConfirmDialog
        open={dialogAction !== null}
        title={
          dialogAction === 'apply'
            ? `Apply Terraform Plan (${dep?.id ?? ''})?`
            : `Cancel Deployment (${dep?.id ?? ''})?`
        }
        description={
          dialogAction === 'apply'
            ? `This will run terraform apply to provision ${request.resourceName} (${request.resourceType}) in ${request.region}.`
            : `This will cancel deployment ${dep?.id ?? ''} before any infrastructure is created.`
        }
        confirmLabel={
          dialogAction === 'apply' ? 'Confirm & Apply' : 'Cancel Deployment'
        }
        variant={dialogAction === 'apply' ? 'success' : 'danger'}
        isSubmitting={busy}
        onConfirm={handleDeploymentAction}
        onCancel={() => setDialogAction(null)}
      />
    </div>
  );
}
