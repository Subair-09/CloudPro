import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileText,
  Globe,
  HardDrive,
  Loader2,
  Rocket,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  XCircle,
} from 'lucide-react';
import { OverviewLineChart } from '../../components/charts/OverviewLineChart';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import {
  LoadingCardsSkeleton,
  LoadingTableSkeleton,
} from '../../components/common/LoadingState';
import { StatCard } from '../../components/common/StatCard';
import { EnvironmentBadge } from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { requestService } from '../../services/requestService';
import type {
  AdminDashboardSummary,
  InfraRequest,
} from '../../types/platform';
import { formatRelativeTime } from '../../utils/formatters';

type TabKey = 'Pending' | 'Approved' | 'Rejected';

export function AdminOverviewPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [requests, setRequests] = useState<InfraRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('Pending');

  const [dialogState, setDialogState] = useState<{
    open: boolean;
    mode: 'approve' | 'reject';
    request: InfraRequest | null;
  }>({ open: false, mode: 'approve', request: null });
  const [processing, setProcessing] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const [dash, reqs] = await Promise.all([
        adminService.getAdminDashboard(),
        requestService.listAllRequests(),
      ]);
      setSummary(dash);
      setRequests(reqs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const pendingReqs = requests.filter(
    (r) =>
      r.approvalStatus === 'PENDING_APPROVAL' ||
      r.approvalStatus === 'PENDING' ||
      r.status === 'Pending Approval' ||
      r.status === 'Pending'
  );
  const approvedReqs = requests.filter(
    (r) =>
      r.approvalStatus === 'APPROVED' ||
      r.status === 'Approved' ||
      r.status === 'Queued' ||
      r.status === 'Planning' ||
      r.status === 'Plan Review' ||
      r.status === 'Applying' ||
      r.status === 'Deployed' ||
      r.status === 'Provisioned'
  );
  const rejectedReqs = requests.filter((r) => r.status === 'Rejected');

  const tabRequests =
    activeTab === 'Pending'
      ? pendingReqs
      : activeTab === 'Approved'
      ? approvedReqs
      : rejectedReqs;

  const handleConfirmAction = async (reason?: string) => {
    if (!user || !dialogState.request) return;
    setProcessing(true);
    try {
      if (dialogState.mode === 'approve') {
        await requestService.approveRequest(dialogState.request.id);
        showToast(
          `Request #${dialogState.request.id} approved`,
          'Status set to QUEUED for Terraform execution.'
        );
      } else {
        await requestService.rejectRequest(
          dialogState.request.id,
          reason ?? ''
        );
        showToast(
          `Request #${dialogState.request.id} rejected`,
          'Decision and audit log saved to PostgreSQL.',
          'info'
        );
      }
      setDialogState({ open: false, mode: 'approve', request: null });
      await loadOverview();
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

  const activities = summary?.recentActivities ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Welcome, {user?.name ?? 'Super Admin'}!
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage the CloudPro platform, approve requests, and oversee PostgreSQL-backed governance.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-xs self-start">
          <Calendar className="h-4 w-4 text-blue-600" />
          <span>Platform Console</span>
        </div>
      </div>

      {loading ? (
        <LoadingCardsSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="Total Resources"
            value={summary?.totalResources ?? 0}
            icon={Server}
            accent="blue"
            trendText="Provisioned inventory"
            onClick={() => navigate('/admin/inventory')}
          />
          <StatCard
            title="Active Deployments"
            value={summary?.activeDeployments ?? 0}
            icon={Rocket}
            accent="emerald"
            trendText="Queued & running"
            onClick={() => navigate('/admin/deployments')}
          />
          <StatCard
            title="Pending Requests"
            value={summary?.pendingRequests ?? pendingReqs.length}
            icon={Clock}
            accent="amber"
            trendText="Awaiting approval"
            onClick={() => navigate('/admin/requests?tab=Pending')}
          />
          <StatCard
            title="Failed Deployments"
            value={summary?.failedDeployments ?? 0}
            icon={AlertCircle}
            accent="rose"
            trendText="Requires attention"
            onClick={() => navigate('/admin/deployments')}
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4.5 w-4.5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Infrastructure Overview
              </h2>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                Requests
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Approved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                Failed
              </span>
            </div>
          </div>
          <OverviewLineChart data={summary?.chartData ?? []} />
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4.5 w-4.5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Recent Activities
              </h2>
            </div>
            <Link
              to="/admin/audit-logs"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {activities.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No platform activity recorded yet.
              </p>
            ) : (
              activities.slice(0, 5).map((act) => (
                <div
                  key={act.id}
                  onClick={() => {
                    if (act.requestId) {
                      navigate(`/admin/requests/${act.requestId}`);
                    }
                  }}
                  className={`flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0 ${
                    act.requestId
                      ? 'cursor-pointer hover:bg-slate-50 -mx-2 px-2 rounded-xl'
                      : ''
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {act.category === 'approved' || act.category === 'provisioned' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    ) : act.category === 'deploying' ? (
                      <Loader2 className="h-4 w-4 text-blue-600 animate-spin mt-0.5 shrink-0" />
                    ) : act.category === 'rejected' || act.category === 'failed' ? (
                      <XCircle className="h-4 w-4 text-rose-500 mt-0.5 shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {act.title}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {act.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {formatRelativeTime(act.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {loading ? (
        <LoadingTableSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">
                Request Management
              </h2>
              <Link
                to="/admin/requests"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                View All <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-1 mb-4">
              {(
                [
                  { key: 'Pending', count: pendingReqs.length },
                  { key: 'Approved', count: approvedReqs.length },
                  { key: 'Rejected', count: rejectedReqs.length },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                    activeTab === tab.key
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.key} ({tab.count})
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="pb-2.5 pr-2">Request ID</th>
                    <th className="pb-2.5 pr-2">Developer</th>
                    <th className="pb-2.5 pr-2">Resource</th>
                    <th className="pb-2.5 pr-2">Env</th>
                    <th className="pb-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tabRequests.slice(0, 4).map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-2 font-semibold text-blue-700 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/requests/${req.id}`)}
                          className="hover:underline"
                        >
                          #{req.id}
                        </button>
                      </td>
                      <td className="py-3 pr-2 font-medium text-slate-800 whitespace-nowrap">
                        {req.requesterName}
                      </td>
                      <td className="py-3 pr-2 font-semibold text-slate-700">
                        {req.resourceType}
                      </td>
                      <td className="py-3 pr-2">
                        <EnvironmentBadge environment={req.environment} />
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {req.status === 'Pending Approval' || req.status === 'Pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setDialogState({
                                  open: true,
                                  mode: 'approve',
                                  request: req,
                                })
                              }
                              className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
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
                              className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/requests/${req.id}`)}
                            className="text-blue-600 font-semibold hover:underline"
                          >
                            Details
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {tabRequests.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-xs text-slate-400"
                      >
                        No {activeTab.toLowerCase()} requests right now.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="xl:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900">
                  Infrastructure Inventory
                </h2>
                <Link
                  to="/admin/inventory"
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  View All →
                </Link>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                      <Cpu className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-slate-800">
                      EC2 Instances
                    </span>
                  </div>
                  <span className="text-sm font-bold text-slate-900">
                    {summary?.ec2Count ?? 0}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                      <HardDrive className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-slate-800">
                      S3 Buckets
                    </span>
                  </div>
                  <span className="text-sm font-bold text-slate-900">
                    {summary?.s3Count ?? 0}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
                      <Database className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-slate-800">
                      RDS Databases
                    </span>
                  </div>
                  <span className="text-sm font-bold text-slate-900">
                    {summary?.rdsCount ?? 0}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                <Globe className="h-4 w-4 text-blue-600" />
                Regions in Use
              </span>
              <span className="font-bold text-slate-900">
                {summary?.regionsInUse ?? 0}
              </span>
            </div>
          </section>

          <section className="xl:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <ShieldCheck className="h-4.5 w-4.5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Platform Controls
              </h2>
            </div>

            <div className="space-y-2.5">
              {[
                {
                  label: 'Manage Users & Permissions',
                  to: '/admin/developers',
                  icon: Users,
                },
                {
                  label: 'Set Resource Quotas',
                  to: '/admin/quotas',
                  icon: SlidersHorizontal,
                },
                {
                  label: 'Configure Allowed Instance Types',
                  to: '/admin/quotas#instances',
                  icon: Cpu,
                },
                {
                  label: 'View Audit Logs',
                  to: '/admin/audit-logs',
                  icon: FileText,
                },
              ].map((ctrl) => {
                const Icon = ctrl.icon;
                return (
                  <button
                    key={ctrl.label}
                    type="button"
                    onClick={() => navigate(ctrl.to)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50/40 hover:text-blue-700 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 text-blue-600 shrink-0" />
                      <span className="truncate">{ctrl.label}</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>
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
            ? `Approving sets ${dialogState.request?.resourceName} (${dialogState.request?.resourceType}) to QUEUED for Phase 3 Terraform execution without provisioning AWS resources now.`
            : `Rejecting will block provisioning for ${dialogState.request?.resourceName} and record the reason in PostgreSQL.`
        }
        confirmLabel={
          dialogState.mode === 'approve' ? 'Approve & Queue' : 'Reject Request'
        }
        variant={dialogState.mode === 'approve' ? 'success' : 'danger'}
        requireReason={dialogState.mode === 'reject'}
        reasonLabel="Rejection Reason"
        reasonPlaceholder="e.g. Exceeds team quota, or downsize instance type for Staging..."
        isSubmitting={processing}
        onConfirm={handleConfirmAction}
        onCancel={() =>
          setDialogState({ open: false, mode: 'approve', request: null })
        }
      />
    </div>
  );
}
