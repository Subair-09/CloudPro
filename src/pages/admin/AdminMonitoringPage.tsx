import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Save,
  Server,
  Users,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import {
  LoadingCardsSkeleton,
  LoadingTableSkeleton,
} from '../../components/common/LoadingState';
import { StatCard } from '../../components/common/StatCard';
import { useToast } from '../../context/ToastContext';
import { monitoringService } from '../../services/monitoringService';
import type {
  AdminMonitoringOverview,
  MonitoringConfig,
} from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

export function AdminMonitoringPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [overview, setOverview] = useState<AdminMonitoringOverview | null>(
    null
  );
  const [config, setConfig] = useState<MonitoringConfig | null>(null);
  const [recipientsText, setRecipientsText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ov, cfg] = await Promise.all([
        monitoringService.getAdminOverview(),
        monitoringService.getConfig(),
      ]);
      setOverview(ov);
      setConfig(cfg);
      setRecipientsText((cfg.notificationRecipients || []).join(', '));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAck = async (alertId: string) => {
    await monitoringService.acknowledgeAlert(alertId);
    showToast('Alert acknowledged', 'Status updated to ACKNOWLEDGED.', 'info');
    await loadData();
  };

  const handleResolve = async (alertId: string) => {
    await monitoringService.resolveAlert(alertId);
    showToast('Alert resolved', 'Status updated to RESOLVED.');
    await loadData();
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      const parsedRecipients = recipientsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await monitoringService.updateConfig({
        ...config,
        notificationRecipients: parsedRecipients,
      });
      setConfig(updated);
      showToast(
        'Monitoring preferences saved',
        'Thresholds and SNS notification settings updated in PostgreSQL.'
      );
    } catch (err) {
      showToast(
        'Save failed',
        err instanceof Error ? err.message : 'Check recipient emails or thresholds.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingCardsSkeleton count={4} />
        <LoadingTableSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Monitoring, Reliability &amp; Alerts
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Service readiness, deployment reliability rate, CloudWatch alerts, and SNS notification preferences.
        </p>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Provisioned Resources"
          value={overview?.totalResources ?? 0}
          icon={Server}
          accent="blue"
          onClick={() => navigate('/admin/inventory')}
        />
        <StatCard
          title="Deployment Success Rate"
          value={`${overview?.deploymentSuccessRatePct ?? 100}%`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          title="Active Alerts"
          value={overview?.activeAlertsCount ?? 0}
          icon={BellRing}
          accent="amber"
        />
        <StatCard
          title="Policy / Failure Events"
          value={overview?.policyViolationsCount ?? 0}
          icon={AlertTriangle}
          accent="rose"
        />
      </div>

      {/* Service Health Matrix */}
      {overview && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="h-4.5 w-4.5 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Platform Service Readiness
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            {[
              { label: 'FastAPI API', value: overview.health.apiStatus },
              { label: 'Supabase PostgreSQL', value: overview.health.databaseStatus },
              { label: 'Redis Broker', value: overview.health.redisStatus },
              { label: 'Background Worker', value: overview.health.workerStatus },
              { label: 'Terraform Engine', value: overview.health.terraformStatus },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <p className="text-slate-500 font-medium">{item.label}</p>
                <p className="mt-1 font-mono font-bold text-slate-900">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Alerts Table */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Infrastructure &amp; Reliability Alerts
            </h2>
          </div>

          {!overview || overview.alerts.length === 0 ? (
            <EmptyState
              icon={BellRing}
              title="No active or historical alerts"
              description="Failed Terraform deployments, CloudWatch threshold breaches, and health issues will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {overview.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          alert.severity === 'critical'
                            ? 'bg-rose-50 text-rose-700'
                            : alert.severity === 'warning'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {alert.severity}
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        {alert.title}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {alert.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{alert.message}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {alert.source} • {alert.resourceName} •{' '}
                      {formatShortDateTime(alert.triggeredAt)}
                    </p>
                  </div>

                  {alert.status !== 'RESOLVED' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {alert.status === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => handleAck(alert.id)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Acknowledge
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleResolve(alert.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <Check className="h-3 w-3" />
                        Resolve
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Alert Thresholds & Notification Config */}
        {config && (
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              Alert Thresholds &amp; SNS Preferences
            </h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  EC2 High CPU (%)
                </label>
                <input
                  type="number"
                  min={10}
                  max={99}
                  value={config.cpuHighThresholdPct}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      cpuHighThresholdPct: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  RDS High CPU (%)
                </label>
                <input
                  type="number"
                  min={10}
                  max={99}
                  value={config.rdsCpuHighThresholdPct}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      rdsCpuHighThresholdPct: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  RDS Min Free Disk (GB)
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={config.rdsFreeStorageMinGb}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      rdsFreeStorageMinGb: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Monthly Budget (USD)
                </label>
                <input
                  type="number"
                  min={10}
                  value={config.monthlyBudgetUsd}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      monthlyBudgetUsd: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 mb-1">
                Amazon SNS Topic ARN
              </label>
              <input
                type="text"
                value={config.snsTopicArn}
                onChange={(e) =>
                  setConfig({ ...config, snsTopicArn: e.target.value })
                }
                placeholder="arn:aws:sns:eu-west-1:<account-id>:cloudpro-alerts"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700 mb-1">
                Notification Email Endpoints (comma-separated)
              </label>
              <input
                type="text"
                value={recipientsText}
                onChange={(e) => setRecipientsText(e.target.value)}
                placeholder="oncall-platform@company.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="space-y-2 text-xs pt-1">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-700">
                  Enable SNS Email Notifications
                </span>
                <input
                  type="checkbox"
                  checked={config.alertEmailEnabled}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      alertEmailEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-700">
                  Collect CloudWatch Agent Metrics (Memory/Disk)
                </span>
                <input
                  type="checkbox"
                  checked={config.cloudwatchAgentEnabled}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      cloudwatchAgentEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Monitoring Settings'}
            </button>
          </form>
        )}
      </div>

      {/* Developer Resource Usage */}
      {overview && overview.developerUsage.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <Users className="h-4.5 w-4.5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Developer Resource Usage
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Developer</th>
                  <th className="py-2.5 pr-3">Team</th>
                  <th className="py-2.5 pr-3">Total Requests</th>
                  <th className="py-2.5">Provisioned Resources</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.developerUsage.map((dev) => (
                  <tr key={dev.developerId}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      {dev.developerName}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{dev.team}</td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-800">
                      {dev.requestsCount}
                    </td>
                    <td className="py-2.5 font-semibold text-blue-700">
                      {dev.resourcesCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
