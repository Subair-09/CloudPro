import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Cpu,
  Database,
  HardDrive,
  Info,
  Network,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { ResourceIcon, getResourceLabel } from '../../components/common/ResourceIcon';
import {
  EnvironmentBadge,
  ResourceStatusBadge,
} from '../../components/common/StatusBadge';
import { TerminalLogViewer } from '../../components/requests/TerminalLogViewer';
import { useAuth } from '../../context/AuthContext';
import { monitoringService } from '../../services/monitoringService';
import { requestService } from '../../services/requestService';
import type {
  InfraRequest,
  ResourceMetricSnapshot,
} from '../../types/platform';

export function ResourceMonitoringDetailPage() {
  const { resourceId } = useParams<{ resourceId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [metrics, setMetrics] = useState<ResourceMetricSnapshot | null>(null);
  const [request, setRequest] = useState<InfraRequest | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!resourceId) return;
    let active = true;
    setLoading(true);
    monitoringService
      .getResourceMetrics(resourceId)
      .then(async (snap) => {
        if (!active) return;
        setMetrics(snap);
        if (snap.requestId) {
          const req = await requestService.getRequestById(snap.requestId);
          if (active) setRequest(req);
        }
      })
      .catch(() => {
        if (active) setMetrics(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resourceId]);

  const backPath =
    user?.role === 'admin' ? '/admin/inventory' : '/developer/infrastructure';

  if (loading) {
    return <LoadingTableSkeleton rows={6} />;
  }

  if (!metrics) {
    return (
      <EmptyState
        icon={Activity}
        title="Resource telemetry not found"
        description="The requested resource could not be located or you lack permission to view it."
        actionLabel="Back to Infrastructure"
        onAction={() => navigate(backPath)}
      />
    );
  }

  const series = metrics.cpuSeries ?? [];
  const maxVal = Math.max(100, ...series.map((p) => p.value));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(backPath)}
            className="mt-0.5 rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <ResourceIcon type={metrics.resourceType} size="sm" />
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                {metrics.resourceName}
              </h1>
              <ResourceStatusBadge
                status={
                  (metrics.resourceStatus as 'Running' | 'Available') ||
                  'Available'
                }
              />
              <EnvironmentBadge
                environment={
                  metrics.environment as 'Development' | 'Staging' | 'Production'
                }
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {getResourceLabel(metrics.resourceType)} • Region:{' '}
              <span className="font-mono">{metrics.region}</span> • Source:{' '}
              <span className="font-semibold">{metrics.dataSource}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Availability Notice */}
      <div className="rounded-2xl border border-blue-200/70 bg-blue-50/60 p-4 text-xs text-blue-900 flex items-start gap-2.5">
        <Info className="h-4.5 w-4.5 text-blue-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{metrics.availabilityNote}</p>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {metrics.resourceType === 'EC2' && (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Cpu className="h-4 w-4 text-blue-600" />
                CPU Utilization
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.cpuUtilizationPct !== null &&
                metrics.cpuUtilizationPct !== undefined
                  ? `${metrics.cpuUtilizationPct}%`
                  : 'N/A'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Network className="h-4 w-4 text-emerald-600" />
                Network In / Out
              </div>
              <p className="mt-2 text-sm font-bold text-slate-900">
                {metrics.networkInBytes !== null &&
                metrics.networkInBytes !== undefined
                  ? `${Math.round(metrics.networkInBytes / 1024)} KB / ${Math.round(
                      (metrics.networkOutBytes ?? 0) / 1024
                    )} KB`
                  : 'N/A'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <HardDrive className="h-4 w-4 text-violet-600" />
                Memory / Disk (CWAgent)
              </div>
              <p className="mt-2 text-sm font-bold text-slate-900">
                {metrics.memoryUtilizationPct !== null &&
                metrics.memoryUtilizationPct !== undefined
                  ? `${metrics.memoryUtilizationPct}% RAM / ${
                      metrics.diskUsedPct ?? 'N/A'
                    }% Disk`
                  : 'Agent not enabled'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Activity className="h-4 w-4 text-amber-600" />
                Status Check &amp; Uptime
              </div>
              <p className="mt-2 text-sm font-bold text-slate-900">
                {metrics.statusCheckPassed === true
                  ? 'Passed'
                  : metrics.statusCheckPassed === false
                  ? 'Failed'
                  : 'N/A'}
                {metrics.uptimeHours !== null &&
                metrics.uptimeHours !== undefined
                  ? ` • ${metrics.uptimeHours}h`
                  : ''}
              </p>
            </div>
          </>
        )}

        {metrics.resourceType === 'RDS' && (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Cpu className="h-4 w-4 text-blue-600" />
                DB CPU Utilization
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.cpuUtilizationPct !== null &&
                metrics.cpuUtilizationPct !== undefined
                  ? `${metrics.cpuUtilizationPct}%`
                  : 'N/A'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Database className="h-4 w-4 text-violet-600" />
                Database Connections
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.dbConnections ?? 'N/A'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <HardDrive className="h-4 w-4 text-emerald-600" />
                Free Storage Space
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.freeStorageGb !== null &&
                metrics.freeStorageGb !== undefined
                  ? `${metrics.freeStorageGb} GB`
                  : 'N/A'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Activity className="h-4 w-4 text-amber-600" />
                Read / Write IOPS
              </div>
              <p className="mt-2 text-sm font-bold text-slate-900">
                {metrics.readIops !== null && metrics.readIops !== undefined
                  ? `${metrics.readIops} / ${metrics.writeIops ?? 0}`
                  : 'N/A'}
              </p>
            </div>
          </>
        )}

        {metrics.resourceType === 'S3' && (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <HardDrive className="h-4 w-4 text-emerald-600" />
                Bucket Storage Size
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.bucketSizeBytes !== null &&
                metrics.bucketSizeBytes !== undefined
                  ? `${(metrics.bucketSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                  : 'N/A (CloudWatch daily metrics)'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Activity className="h-4 w-4 text-blue-600" />
                Object Count &amp; Security
              </div>
              <p className="mt-2 text-sm font-bold text-slate-900">
                {metrics.objectCount !== null &&
                metrics.objectCount !== undefined
                  ? `${metrics.objectCount} objects`
                  : 'N/A'}{' '}
                • BlockPublicAccess &amp; SSE enforced
              </p>
            </div>
          </>
        )}
      </div>

      {/* CPU Trend Chart when CloudWatch datapoints exist */}
      {series.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            CPU Utilization Trend (Last 60 Minutes)
          </h2>
          <svg viewBox="0 0 640 160" className="w-full h-40">
            <path
              d={series
                .map((pt, i) => {
                  const x = 24 + (i / Math.max(1, series.length - 1)) * 592;
                  const y = 136 - (pt.value / maxVal) * 112;
                  return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                })
                .join(' ')}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </section>
      )}

      {/* Traceable Logs */}
      {request && (
        <TerminalLogViewer
          logs={request.logs}
          errorMessage={request.errorMessage ?? undefined}
        />
      )}
    </div>
  );
}
