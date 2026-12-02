import { useEffect, useState } from 'react';
import { DollarSign, Info, PieChart, TrendingUp } from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import {
  LoadingCardsSkeleton,
  LoadingTableSkeleton,
} from '../../components/common/LoadingState';
import { StatCard } from '../../components/common/StatCard';
import { EnvironmentBadge } from '../../components/common/StatusBadge';
import { monitoringService } from '../../services/monitoringService';
import type { CostOverview, Environment } from '../../types/platform';

export function AdminCostPage() {
  const [costs, setCosts] = useState<CostOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    monitoringService
      .getCosts()
      .then(setCosts)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingCardsSkeleton count={4} />
        <LoadingTableSkeleton rows={5} />
      </div>
    );
  }

  if (!costs) {
    return (
      <EmptyState
        icon={DollarSign}
        title="Cost data unavailable"
        description="Unable to load infrastructure cost governance data."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Infrastructure Cost Governance
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Track estimated monthly infrastructure commitments, actual AWS Cost Explorer billing, and budget utilization.
        </p>
      </div>

      <div className="rounded-2xl border border-blue-200/70 bg-blue-50/60 p-4 text-xs text-blue-900 flex items-start gap-2.5">
        <Info className="h-4.5 w-4.5 text-blue-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{costs.billingNotice}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Estimated Monthly Cost"
          value={`$${costs.estimatedMonthlyUsd.toFixed(2)}`}
          icon={DollarSign}
          accent="blue"
          trendText="From SKU catalog rates"
        />
        <StatCard
          title="Actual Billed (Cost Explorer)"
          value={
            costs.actualBilledUsd !== null &&
            costs.actualBilledUsd !== undefined
              ? `$${costs.actualBilledUsd.toFixed(2)}`
              : 'Not Configured'
          }
          icon={TrendingUp}
          accent="emerald"
          trendText={
            costs.costExplorerEnabled ? 'Live AWS billing' : 'Opt-in via Cost Explorer'
          }
        />
        <StatCard
          title="Monthly Budget Limit"
          value={`$${costs.monthlyBudgetUsd.toFixed(2)}`}
          icon={PieChart}
          accent="amber"
        />
        <StatCard
          title="Budget Utilization"
          value={`${costs.budgetUsagePct}%`}
          icon={DollarSign}
          accent={costs.budgetUsagePct >= 85 ? 'rose' : 'blue'}
        />
      </div>

      {/* Budget Progress Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-slate-700">Monthly Budget Usage</span>
          <span className="text-slate-900">{costs.budgetUsagePct}%</span>
        </div>
        <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              costs.budgetUsagePct >= 90
                ? 'bg-rose-500'
                : costs.budgetUsagePct >= 75
                ? 'bg-amber-500'
                : 'bg-blue-600'
            }`}
            style={{ width: `${Math.min(100, costs.budgetUsagePct)}%` }}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Cost by AWS Service
          </h2>
          {costs.byService.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              No provisioned resources incurring costs yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {costs.byService.map((row) => (
                <div
                  key={row.label}
                  className="py-2.5 flex items-center justify-between"
                >
                  <div>
                    <span className="font-semibold text-slate-800">
                      {row.label}
                    </span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                      {row.source === 'AWS_COST_EXPLORER' ? 'Actual' : 'Estimate'}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900">
                    ${row.amountUsd.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Estimated Cost by Environment
          </h2>
          {costs.byEnvironment.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              No provisioned resources incurring costs yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {costs.byEnvironment.map((row) => (
                <div
                  key={row.label}
                  className="py-2.5 flex items-center justify-between"
                >
                  <EnvironmentBadge environment={row.label as Environment} />
                  <span className="font-mono font-bold text-slate-900">
                    ${row.amountUsd.toFixed(2)} / mo (Est.)
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Cost by Resource */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Estimated Cost by Provisioned Resource
        </h2>
        {costs.byResource.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">
            Provisioned resources will list estimated monthly compute and storage breakdown here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Resource Name</th>
                  <th className="py-2.5 pr-3">Service</th>
                  <th className="py-2.5 pr-3">Environment</th>
                  <th className="py-2.5 text-right">Monthly Estimate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {costs.byResource.map((item) => (
                  <tr key={item.resourceId}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      {item.resourceName}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {item.resourceType}
                    </td>
                    <td className="py-2.5 pr-3">
                      <EnvironmentBadge
                        environment={item.environment as Environment}
                      />
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold text-slate-900">
                      ${item.estimatedMonthlyUsd.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
