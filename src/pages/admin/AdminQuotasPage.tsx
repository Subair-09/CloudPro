import { useEffect, useState } from 'react';
import { Cpu, Database, Save, SlidersHorizontal } from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { EnvironmentBadge } from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import type {
  AllowedInstancePolicy,
  EnvironmentQuota,
} from '../../types/platform';

export function AdminQuotasPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [quotas, setQuotas] = useState<EnvironmentQuota[]>([]);
  const [instances, setInstances] = useState<AllowedInstancePolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingQuotaSave, setPendingQuotaSave] =
    useState<EnvironmentQuota | null>(null);
  const [saving, setSaving] = useState(false);

  const loadPolicies = async () => {
    setLoading(true);
    try {
      const res = await adminService.getAdminPolicies();
      setQuotas(res.quotas);
      setInstances(res.allowedInstances);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPolicies();
  }, []);

  const updateLocalQuotaField = (
    env: EnvironmentQuota['environment'],
    field: keyof EnvironmentQuota,
    value: number | boolean
  ) => {
    setQuotas((prev) =>
      prev.map((q) => (q.environment === env ? { ...q, [field]: value } : q))
    );
  };

  const handleConfirmSaveQuota = async () => {
    if (!user || !pendingQuotaSave) return;
    setSaving(true);
    try {
      const res = await adminService.updateQuota(pendingQuotaSave);
      setQuotas(res.quotas);
      setInstances(res.allowedInstances);
      showToast(
        `${pendingQuotaSave.environment} quota updated`,
        'Saved in PostgreSQL and enforced on new requests.'
      );
      setPendingQuotaSave(null);
    } catch (err) {
      showToast(
        'Failed to save quota',
        err instanceof Error ? err.message : 'Unable to update policy.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleInstance = async (policy: AllowedInstancePolicy) => {
    if (!user) return;
    try {
      const res = await adminService.toggleAllowedInstance(policy);
      setQuotas(res.quotas);
      setInstances(res.allowedInstances);
      showToast(
        `${policy.instanceType} ${!policy.enabled ? 'enabled' : 'disabled'}`,
        `Policy updated for ${policy.resourceType} requests.`
      );
    } catch (err) {
      showToast(
        'Policy update failed',
        err instanceof Error ? err.message : 'Unable to toggle SKU.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Resource Quotas &amp; Allowed Instance Types
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Control per-environment provisioning ceilings and govern which EC2 and RDS instance families developers may select.
        </p>
      </div>

      {loading ? (
        <LoadingTableSkeleton rows={6} />
      ) : (
        <>
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-5 w-5 text-blue-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Environment Resource Quotas
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {quotas.map((quota) => (
                <div
                  key={quota.environment}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <EnvironmentBadge environment={quota.environment} />
                    <span className="text-xs text-slate-500">
                      {quota.currentEc2Count +
                        quota.currentS3Count +
                        quota.currentRdsCount}{' '}
                      active requests
                    </span>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="flex justify-between mb-1">
                        <label className="font-semibold text-slate-700">
                          Max EC2 Instances ({quota.currentEc2Count} used)
                        </label>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={quota.maxEc2Instances}
                        onChange={(e) =>
                          updateLocalQuotaField(
                            quota.environment,
                            'maxEc2Instances',
                            Number(e.target.value)
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <label className="font-semibold text-slate-700">
                          Max S3 Buckets ({quota.currentS3Count} used)
                        </label>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={quota.maxS3Buckets}
                        onChange={(e) =>
                          updateLocalQuotaField(
                            quota.environment,
                            'maxS3Buckets',
                            Number(e.target.value)
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <label className="font-semibold text-slate-700">
                          Max RDS Databases ({quota.currentRdsCount} used)
                        </label>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={quota.maxRdsDatabases}
                        onChange={(e) =>
                          updateLocalQuotaField(
                            quota.environment,
                            'maxRdsDatabases',
                            Number(e.target.value)
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Max Storage Per Request (GB)
                      </label>
                      <input
                        type="number"
                        min={100}
                        max={100000}
                        value={quota.maxStorageGb}
                        onChange={(e) =>
                          updateLocalQuotaField(
                            quota.environment,
                            'maxStorageGb',
                            Number(e.target.value)
                          )
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Max EBS (GB)
                        </label>
                        <input
                          type="number"
                          min={8}
                          max={16000}
                          value={quota.maxEbsStorageGb ?? 500}
                          onChange={(e) =>
                            updateLocalQuotaField(
                              quota.environment,
                              'maxEbsStorageGb',
                              Number(e.target.value)
                            )
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Per-Dev Quota
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={200}
                          value={quota.maxResourcesPerDeveloper ?? 10}
                          onChange={(e) =>
                            updateLocalQuotaField(
                              quota.environment,
                              'maxResourcesPerDeveloper',
                              Number(e.target.value)
                            )
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <label className="flex items-center justify-between pt-1 cursor-pointer">
                      <span className="font-medium text-slate-700">
                        Allow RDS Provisioning
                      </span>
                      <input
                        type="checkbox"
                        checked={quota.rdsEnabled ?? true}
                        onChange={(e) =>
                          updateLocalQuotaField(
                            quota.environment,
                            'rdsEnabled',
                            e.target.checked
                          )
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </label>

                    <label className="flex items-center justify-between pt-2 cursor-pointer">
                      <span className="font-medium text-slate-700">
                        Require Admin Approval
                      </span>
                      <input
                        type="checkbox"
                        checked={quota.requireAdminApproval}
                        onChange={(e) =>
                          updateLocalQuotaField(
                            quota.environment,
                            'requireAdminApproval',
                            e.target.checked
                          )
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPendingQuotaSave(quota)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save {quota.environment} Quota
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section id="instances" className="space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="h-5 w-5 text-blue-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Allowed EC2 &amp; RDS Instance Types
              </h2>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-5 py-3.5">Service</th>
                      <th className="px-5 py-3.5">Instance SKU</th>
                      <th className="px-5 py-3.5">Capacity</th>
                      <th className="px-5 py-3.5">Allowed Environments</th>
                      <th className="px-5 py-3.5">Est. Hourly Rate</th>
                      <th className="px-5 py-3.5 text-right">Policy State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {instances.map((pol) => (
                      <tr key={pol.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                            {pol.resourceType === 'EC2' ? (
                              <Cpu className="h-4 w-4 text-amber-600" />
                            ) : (
                              <Database className="h-4 w-4 text-violet-600" />
                            )}
                            {pol.resourceType}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs font-bold text-slate-900">
                          {pol.instanceType}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          {pol.vcpu} vCPU • {pol.memoryGb} GB RAM
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap gap-1">
                            {pol.allowedEnvironments.map((env) => (
                              <EnvironmentBadge key={env} environment={env} />
                            ))}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                          ${pol.estimatedHourlyUsd.toFixed(4)}/hr
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleInstance(pol)}
                            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                              pol.enabled
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-500 border border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            {pol.enabled ? 'Allowed' : 'Disabled'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingQuotaSave)}
        title={`Update ${pendingQuotaSave?.environment ?? ''} Quota?`}
        description={`Confirm applying the updated resource limits for the ${pendingQuotaSave?.environment ?? ''} environment.`}
        confirmLabel="Save Policy"
        variant="primary"
        isSubmitting={saving}
        onConfirm={handleConfirmSaveQuota}
        onCancel={() => setPendingQuotaSave(null)}
      />
    </div>
  );
}
