import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import {
  LoadingCardsSkeleton,
  LoadingTableSkeleton,
} from '../../components/common/LoadingState';
import { StatCard } from '../../components/common/StatCard';
import { EnvironmentBadge } from '../../components/common/StatusBadge';
import { useToast } from '../../context/ToastContext';
import { monitoringService } from '../../services/monitoringService';
import type { Environment, SecurityOverview } from '../../types/platform';
import { formatShortDateTime } from '../../utils/formatters';

export function AdminSecurityPage() {
  const { showToast } = useToast();
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await monitoringService.getSecurityOverview();
      setOverview(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await monitoringService.runSecurityScan();
      setOverview(res);
      showToast(
        'Security guardrail scan complete',
        `Checked ${res.totalResourcesChecked} resource configurations.`
      );
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Security &amp; Guardrail Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Verify encryption, S3 public access blocks, network exposure, and IAM guardrails across provisioned resources.
          </p>
        </div>

        <button
          type="button"
          onClick={handleScan}
          disabled={scanning}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-60 self-start"
        >
          <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Scanning...' : 'Run Security Scan'}
        </button>
      </div>

      {loading ? (
        <>
          <LoadingCardsSkeleton count={4} />
          <LoadingTableSkeleton rows={4} />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Total Resources Checked"
              value={overview?.totalResourcesChecked ?? 0}
              icon={ShieldCheck}
              accent="blue"
            />
            <StatCard
              title="Passing Security Checks"
              value={overview?.passingChecks ?? 0}
              icon={CheckCircle2}
              accent="emerald"
            />
            <StatCard
              title="Resources with Warnings"
              value={overview?.warningChecks ?? 0}
              icon={AlertTriangle}
              accent="amber"
            />
            <StatCard
              title="Requiring Attention"
              value={overview?.attentionRequired ?? 0}
              icon={ShieldAlert}
              accent="rose"
            />
          </div>

          {overview?.disclaimer && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 flex items-start gap-2.5">
              <Info className="h-4.5 w-4.5 text-blue-600 shrink-0 mt-0.5" />
              <p>{overview.disclaimer}</p>
            </div>
          )}

          {!overview || overview.findings.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No security scan findings recorded yet"
              description="Click Run Security Scan to inspect all provisioned infrastructure resources against CloudPro security guardrails."
              actionLabel="Run Security Scan"
              onAction={handleScan}
            />
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3">Resource</th>
                      <th className="px-4 py-3">Environment</th>
                      <th className="px-4 py-3">Security Check</th>
                      <th className="px-4 py-3">Result</th>
                      <th className="px-4 py-3">Details</th>
                      <th className="px-4 py-3 text-right">Checked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.findings.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {f.resourceName} ({f.resourceType})
                        </td>
                        <td className="px-4 py-3">
                          <EnvironmentBadge
                            environment={f.environment as Environment}
                          />
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {f.checkName}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              f.status === 'PASS'
                                ? 'bg-emerald-50 text-emerald-700'
                                : f.status === 'WARNING'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {f.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-md">
                          {f.details}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-400 whitespace-nowrap">
                          {formatShortDateTime(f.checkedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
