import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  HardDrive,
  Loader2,
  Rocket,
  Server,
  XCircle,
  Zap,
} from 'lucide-react';
import { LoadingCardsSkeleton, LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon, getResourceLabel } from '../../components/common/ResourceIcon';
import { StatCard } from '../../components/common/StatCard';
import {
  DeploymentStatusBadge,
  EnvironmentBadge,
  ResourceStatusBadge,
} from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { adminService } from '../../services/adminService';
import { monitoringService } from '../../services/monitoringService';
import { requestService } from '../../services/requestService';
import { resourceService } from '../../services/resourceService';
import type {
  ActivityEvent,
  DeveloperDashboardSummary,
  DeveloperMonitoringOverview,
  InfraRequest,
  InfraResource,
  ResourceType,
} from '../../types/platform';
import { formatRelativeTime } from '../../utils/formatters';

const QUICK_OPTIONS: {
  type: ResourceType;
  title: string;
  subtitle: string;
  icon: typeof Cpu;
  color: string;
}[] = [
  {
    type: 'EC2',
    title: 'EC2 Instance',
    subtitle: 'Compute instance on AWS',
    icon: Cpu,
    color: 'text-amber-600 bg-amber-50',
  },
  {
    type: 'S3',
    title: 'S3 Bucket',
    subtitle: 'Store and manage your files',
    icon: HardDrive,
    color: 'text-emerald-600 bg-emerald-50',
  },
  {
    type: 'RDS',
    title: 'RDS Database',
    subtitle: 'Managed database service',
    icon: Database,
    color: 'text-violet-600 bg-violet-50',
  },
];

export function DeveloperOverviewPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [selectedType, setSelectedType] = useState<ResourceType>('EC2');
  const [summary, setSummary] = useState<DeveloperDashboardSummary | null>(null);
  const [monitoring, setMonitoring] =
    useState<DeveloperMonitoringOverview | null>(null);
  const [requests, setRequests] = useState<InfraRequest[]>([]);
  const [resources, setResources] = useState<InfraResource[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const [dash, reqs, res, mon] = await Promise.all([
          adminService.getDeveloperDashboard(),
          requestService.listMyRequests(),
          resourceService.listMyResources(),
          monitoringService.getDeveloperOverview().catch(() => null),
        ]);
        if (!active) return;
        setSummary(dash);
        setRequests(reqs);
        setResources(res);
        setMonitoring(mon);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [user]);

  if (!user) return null;

  const renderActivityIcon = (category: ActivityEvent['category']) => {
    switch (category) {
      case 'approved':
      case 'provisioned':
        return <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0" />;
      case 'deploying':
        return <Loader2 className="h-4.5 w-4.5 text-blue-600 animate-spin shrink-0" />;
      case 'pending':
        return <Clock className="h-4.5 w-4.5 text-amber-500 shrink-0" />;
      case 'rejected':
      case 'failed':
        return <XCircle className="h-4.5 w-4.5 text-rose-500 shrink-0" />;
      default:
        return <CheckCircle2 className="h-4.5 w-4.5 text-blue-600 shrink-0" />;
    }
  };

  const activities = summary?.recentActivities ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Welcome back, {user.name.split(' ')[0]}!
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your AWS infrastructure requests and track approval &amp; deployment status from one place.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate(`/developer/request?type=${selectedType}`)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 self-start sm:self-auto"
        >
          <Zap className="h-4 w-4" />
          Request Infrastructure
        </button>
      </div>

      {loading ? (
        <LoadingCardsSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="Total Resources"
            value={summary?.totalResources ?? resources.length}
            icon={Server}
            accent="blue"
            onClick={() => navigate('/developer/infrastructure')}
          />
          <StatCard
            title="Active Deployments"
            value={summary?.activeDeployments ?? 0}
            icon={Rocket}
            accent="emerald"
            onClick={() => navigate('/developer/deployments')}
          />
          <StatCard
            title="Pending Requests"
            value={summary?.pendingRequests ?? 0}
            icon={Clock}
            accent="amber"
            onClick={() => navigate('/developer/requests')}
          />
          <StatCard
            title="Failed Deployments"
            value={summary?.failedDeployments ?? 0}
            icon={AlertCircle}
            accent="rose"
            onClick={() => navigate('/developer/deployments')}
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-4.5 w-4.5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">Quick Request</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Request the AWS infrastructure you need in just a few clicks.
            </p>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {QUICK_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = selectedType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => setSelectedType(opt.type)}
                    className={`relative flex flex-col items-center text-center rounded-2xl border p-4 transition-all ${
                      active
                        ? 'border-blue-600 bg-blue-50/40 ring-2 ring-blue-600/15'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                    }`}
                  >
                    {active && (
                      <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <div
                      className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${opt.color}`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-900">{opt.title}</p>
                    <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                      {opt.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/developer/request?type=${selectedType}`)}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
          >
            <span>New {getResourceLabel(selectedType)} Request</span>
            <ArrowRight className="h-4 w-4" />
          </button>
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
              to="/developer/requests"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {activities.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No recent infrastructure activity yet. Submit a request to begin.
              </p>
            ) : (
              activities.slice(0, 4).map((act) => (
                <div
                  key={act.id}
                  onClick={() => {
                    if (act.requestId) {
                      navigate(`/developer/requests/${act.requestId}`);
                    }
                  }}
                  className={`flex items-start gap-3 py-3 first:pt-0 last:pb-0 ${
                    act.requestId
                      ? 'cursor-pointer hover:bg-slate-50/80 -mx-2 px-2 rounded-xl'
                      : ''
                  }`}
                >
                  <div className="mt-0.5">{renderActivityIcon(act.category)}</div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {act.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                      {act.subtitle} • {formatRelativeTime(act.timestamp)}
                    </p>
                  </div>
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
          <section className="xl:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">My Requests</h2>
              <Link
                to="/developer/requests"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                View All <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {requests.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                You have not submitted any requests yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="pb-2.5 pr-3">Request ID</th>
                      <th className="pb-2.5 pr-3">Resource</th>
                      <th className="pb-2.5 pr-3">Environment</th>
                      <th className="pb-2.5 pr-3">Status</th>
                      <th className="pb-2.5 text-right">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {requests.slice(0, 4).map((req) => (
                      <tr
                        key={req.id}
                        onClick={() => navigate(`/developer/requests/${req.id}`)}
                        className="cursor-pointer hover:bg-blue-50/40 transition-colors"
                      >
                        <td className="py-3 pr-3 font-semibold text-blue-700 whitespace-nowrap">
                          #{req.id}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <ResourceIcon type={req.resourceType} size="sm" />
                            <div>
                              <p className="font-semibold text-slate-800">
                                {req.resourceName}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {getResourceLabel(req.resourceType)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <EnvironmentBadge environment={req.environment} />
                        </td>
                        <td className="py-3 pr-3">
                          <DeploymentStatusBadge status={req.status} />
                        </td>
                        <td className="py-3 text-right text-slate-500 whitespace-nowrap">
                          {formatRelativeTime(req.submittedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">
                My Infrastructure
              </h2>
              <Link
                to="/developer/infrastructure"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                View All <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {resources.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No provisioned infrastructure resources yet. Approved requests are queued for Terraform.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="pb-2.5 pr-3">Resource Name</th>
                      <th className="pb-2.5 pr-3">Type</th>
                      <th className="pb-2.5 pr-3">Region</th>
                      <th className="pb-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {resources.slice(0, 4).map((res) => (
                      <tr
                        key={res.id}
                        onClick={() => navigate(`/developer/requests/${res.requestId}`)}
                        className="cursor-pointer hover:bg-blue-50/40 transition-colors"
                      >
                        <td className="py-3 pr-3 font-semibold text-slate-800">
                          {res.name}
                        </td>
                        <td className="py-3 pr-3 font-medium text-slate-600">
                          {res.resourceType}
                        </td>
                        <td className="py-3 pr-3 font-mono text-[11px] text-slate-500">
                          {res.region}
                        </td>
                        <td className="py-3 text-right">
                          <ResourceStatusBadge status={res.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Developer Environment Status, Cost Estimate & Recent Alerts */}
      {monitoring && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Platform Status &amp; Cost Estimate
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <p className="text-slate-500">API &amp; Database</p>
                <p className="mt-1 font-bold text-emerald-700">
                  {monitoring.health.apiStatus} / {monitoring.health.databaseStatus}
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <p className="text-slate-500">Est. Monthly Cost</p>
                <p className="mt-1 font-bold text-slate-900">
                  ${monitoring.estimatedMonthlyCostUsd.toFixed(2)} / mo
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {monitoring.costNotice}
            </p>
          </section>

          <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Alerts</h2>
            {monitoring.recentAlerts.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                No active infrastructure alerts for your resources.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {monitoring.recentAlerts.slice(0, 3).map((al) => (
                  <div
                    key={al.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {al.title}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {al.message}
                      </p>
                    </div>
                    <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 shrink-0">
                      {al.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
