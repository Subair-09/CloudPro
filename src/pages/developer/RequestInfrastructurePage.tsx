import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Cpu,
  Database,
  HardDrive,
  Info,
  Send,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EnvironmentBadge } from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { AWS_REGIONS } from '../../constants/awsCatalog';
import { adminService } from '../../services/adminService';
import { requestService } from '../../services/requestService';
import type {
  AllowedInstancePolicy,
  CreateInfraRequestInput,
  DatabaseEngine,
  Environment,
  EnvironmentQuota,
  ResourceType,
  StorageTier,
} from '../../types/platform';

const RESOURCE_TABS: {
  type: ResourceType;
  label: string;
  desc: string;
  icon: typeof Cpu;
}[] = [
  { type: 'EC2', label: 'EC2 Instance', desc: 'Virtual compute server', icon: Cpu },
  { type: 'S3', label: 'S3 Bucket', desc: 'Object storage bucket', icon: HardDrive },
  { type: 'RDS', label: 'RDS Database', desc: 'Managed relational DB', icon: Database },
];

const ENVIRONMENTS: Environment[] = ['Development', 'Staging', 'Production'];
const DB_ENGINES: DatabaseEngine[] = ['PostgreSQL', 'MySQL', 'MariaDB', 'Aurora PostgreSQL'];
const STORAGE_TIERS: StorageTier[] = [
  'Standard (S3)',
  'Standard-IA',
  'Glacier Instant Retrieval',
];

export function RequestInfrastructurePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialType = (() => {
    const param = searchParams.get('type')?.toUpperCase();
    if (param === 'S3' || param === 'RDS' || param === 'EC2') return param;
    return 'EC2';
  })() as ResourceType;

  const [resourceType, setResourceType] = useState<ResourceType>(initialType);
  const [environment, setEnvironment] = useState<Environment>('Development');
  const [region, setRegion] = useState('eu-west-1');
  const [businessJustification, setBusinessJustification] = useState('');

  const [applicationName, setApplicationName] = useState('');
  const [ec2InstanceType, setEc2InstanceType] = useState('t3.medium');
  const [ec2StorageGb, setEc2StorageGb] = useState(50);

  const [bucketName, setBucketName] = useState('');
  const [s3StorageGb, setS3StorageGb] = useState(250);
  const [s3Tier, setS3Tier] = useState<StorageTier>('Standard (S3)');

  const [databaseName, setDatabaseName] = useState('');
  const [databaseEngine, setDatabaseEngine] = useState<DatabaseEngine>('PostgreSQL');
  const [rdsInstanceSize, setRdsInstanceSize] = useState('db.t3.medium');
  const [rdsStorageGb, setRdsStorageGb] = useState(100);

  const [policies, setPolicies] = useState<AllowedInstancePolicy[]>([]);
  const [quotas, setQuotas] = useState<EnvironmentQuota[]>([]);
  const [formError, setFormError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    adminService
      .getDeveloperPolicies()
      .then((res) => {
        setPolicies(res.allowedInstances);
        setQuotas(res.quotas);
      })
      .catch(() => {
        // Backend validation still protects all submissions
      });
  }, []);

  const handleTabSelect = (type: ResourceType) => {
    setResourceType(type);
    setFormError('');
    setSearchParams({ type });
  };

  const allowedEc2Types = useMemo(
    () =>
      policies.filter(
        (p) =>
          p.resourceType === 'EC2' &&
          p.enabled &&
          p.allowedEnvironments.includes(environment)
      ),
    [policies, environment]
  );

  const allowedRdsTypes = useMemo(
    () =>
      policies.filter(
        (p) =>
          p.resourceType === 'RDS' &&
          p.enabled &&
          p.allowedEnvironments.includes(environment)
      ),
    [policies, environment]
  );

  useEffect(() => {
    if (
      allowedEc2Types.length > 0 &&
      !allowedEc2Types.some((p) => p.instanceType === ec2InstanceType)
    ) {
      setEc2InstanceType(allowedEc2Types[0].instanceType);
    }
  }, [allowedEc2Types, ec2InstanceType]);

  useEffect(() => {
    if (
      allowedRdsTypes.length > 0 &&
      !allowedRdsTypes.some((p) => p.instanceType === rdsInstanceSize)
    ) {
      setRdsInstanceSize(allowedRdsTypes[0].instanceType);
    }
  }, [allowedRdsTypes, rdsInstanceSize]);

  const activeQuota = quotas.find((q) => q.environment === environment);

  const buildInputPayload = (): CreateInfraRequestInput => {
    if (resourceType === 'EC2') {
      return {
        resourceType: 'EC2',
        environment,
        region,
        businessJustification,
        spec: {
          kind: 'EC2',
          applicationName: applicationName.trim(),
          instanceType: ec2InstanceType,
          storageSizeGb: ec2StorageGb,
        },
      };
    }
    if (resourceType === 'S3') {
      return {
        resourceType: 'S3',
        environment,
        region,
        businessJustification,
        spec: {
          kind: 'S3',
          bucketName: bucketName.trim().toLowerCase(),
          storageRequirementGb: s3StorageGb,
          storageTier: s3Tier,
        },
      };
    }
    return {
      resourceType: 'RDS',
      environment,
      region,
      businessJustification,
      spec: {
        kind: 'RDS',
        databaseName: databaseName.trim(),
        databaseEngine,
        instanceSize: rdsInstanceSize,
        storageSizeGb: rdsStorageGb,
      },
    };
  };

  const validateBeforeConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (resourceType === 'EC2') {
      if (!applicationName.trim()) {
        setFormError('Please enter an application name.');
        return;
      }
      if (ec2StorageGb < 8 || ec2StorageGb > 2000) {
        setFormError('EC2 storage size must be between 8 GB and 2000 GB.');
        return;
      }
    }

    if (resourceType === 'S3') {
      const cleaned = bucketName.trim();
      if (!cleaned || !/^[a-z0-9][a-z0-9-]{2,62}$/.test(cleaned)) {
        setFormError(
          'Bucket name must be 3–63 lowercase alphanumeric characters or hyphens.'
        );
        return;
      }
      if (s3StorageGb < 1 || s3StorageGb > 50000) {
        setFormError('S3 storage requirement must be between 1 GB and 50,000 GB.');
        return;
      }
    }

    if (resourceType === 'RDS') {
      if (!databaseName.trim()) {
        setFormError('Please enter a database name.');
        return;
      }
      if (rdsStorageGb < 20 || rdsStorageGb > 4000) {
        setFormError('RDS storage size must be between 20 GB and 4000 GB.');
        return;
      }
    }

    if (businessJustification.trim().length < 10) {
      setFormError(
        'Please provide a business justification (at least 10 characters).'
      );
      return;
    }

    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!user) return;
    setSubmitting(true);
    try {
      const payload = buildInputPayload();
      const created = await requestService.createRequest(payload);
      setConfirmOpen(false);
      showToast(
        `Request #${created.id} submitted`,
        'Saved in PostgreSQL and queued for Administrator approval.'
      );
      navigate(`/developer/requests/${created.id}`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to submit request.'
      );
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedPolicy = policies.find(
    (p) =>
      p.resourceType === resourceType &&
      p.instanceType ===
        (resourceType === 'EC2' ? ec2InstanceType : rdsInstanceSize)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Request Infrastructure
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Submit a self-service provisioning request. Requests are validated by FastAPI against administrator-configured policies.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {RESOURCE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = resourceType === tab.type;
          return (
            <button
              key={tab.type}
              type="button"
              onClick={() => handleTabSelect(tab.type)}
              className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all ${
                active
                  ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/15 shadow-xs'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">{tab.label}</p>
                <p className="text-xs text-slate-500">{tab.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={validateBeforeConfirm}
          className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
        >
          <div className="border-b border-slate-100 pb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {resourceType === 'EC2' && 'EC2 Compute Configuration'}
                {resourceType === 'S3' && 'S3 Object Storage Configuration'}
                {resourceType === 'RDS' && 'RDS Managed Database Configuration'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                All fields are validated server-side against CloudPro policies.
              </p>
            </div>
            <EnvironmentBadge environment={environment} />
          </div>

          {formError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {resourceType === 'EC2' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Application Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={applicationName}
                  onChange={(e) => setApplicationName(e.target.value)}
                  placeholder="e.g. payments-webhook-worker"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            )}

            {resourceType === 'S3' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Bucket Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={bucketName}
                  onChange={(e) => setBucketName(e.target.value)}
                  placeholder="e.g. invoices-archive-stg"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Lowercase letters, numbers, and hyphens only (3–63 chars).
                </p>
              </div>
            )}

            {resourceType === 'RDS' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Database Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={databaseName}
                    onChange={(e) => setDatabaseName(e.target.value)}
                    placeholder="e.g. orders-ledger-stg"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Database Engine <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={databaseEngine}
                    onChange={(e) =>
                      setDatabaseEngine(e.target.value as DatabaseEngine)
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {DB_ENGINES.map((eng) => (
                      <option key={eng} value={eng}>
                        {eng}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Environment <span className="text-rose-500">*</span>
              </label>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as Environment)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {ENVIRONMENTS.map((env) => (
                  <option key={env} value={env}>
                    {env}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                AWS Region <span className="text-rose-500">*</span>
              </label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {AWS_REGIONS.map((reg) => (
                  <option key={reg.value} value={reg.value}>
                    {reg.label}
                  </option>
                ))}
              </select>
            </div>

            {resourceType === 'EC2' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Instance Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={ec2InstanceType}
                    onChange={(e) => setEc2InstanceType(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {allowedEc2Types.map((pol) => (
                      <option key={pol.id} value={pol.instanceType}>
                        {pol.instanceType} ({pol.vcpu} vCPU, {pol.memoryGb} GB RAM)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Storage Size (GB) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={8}
                    max={2000}
                    required
                    value={ec2StorageGb}
                    onChange={(e) => setEc2StorageGb(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </>
            )}

            {resourceType === 'S3' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Storage Requirement (GB) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    required
                    value={s3StorageGb}
                    onChange={(e) => setS3StorageGb(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Storage Class
                  </label>
                  <select
                    value={s3Tier}
                    onChange={(e) => setS3Tier(e.target.value as StorageTier)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {STORAGE_TIERS.map((tier) => (
                      <option key={tier} value={tier}>
                        {tier}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {resourceType === 'RDS' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Instance Size <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={rdsInstanceSize}
                    onChange={(e) => setRdsInstanceSize(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {allowedRdsTypes.map((pol) => (
                      <option key={pol.id} value={pol.instanceType}>
                        {pol.instanceType} ({pol.vcpu} vCPU, {pol.memoryGb} GB RAM)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Allocated Storage (GB) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={4000}
                    required
                    value={rdsStorageGb}
                    onChange={(e) => setRdsStorageGb(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Business Justification <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={businessJustification}
                onChange={(e) => setBusinessJustification(e.target.value)}
                placeholder="Explain the workload purpose, expected traffic, or compliance requirements..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => navigate('/developer')}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Send className="h-4 w-4" />
              Submit Request
            </button>
          </div>
        </form>

        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Policy &amp; Quota Check
              </h3>
            </div>

            {activeQuota ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Environment</span>
                  <span className="font-semibold text-slate-800">
                    {activeQuota.environment}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">EC2 Pool Usage</span>
                  <span className="font-semibold text-slate-800">
                    {activeQuota.currentEc2Count} / {activeQuota.maxEc2Instances}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">S3 Pool Usage</span>
                  <span className="font-semibold text-slate-800">
                    {activeQuota.currentS3Count} / {activeQuota.maxS3Buckets}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">RDS Pool Usage</span>
                  <span className="font-semibold text-slate-800">
                    {activeQuota.currentRdsCount} / {activeQuota.maxRdsDatabases}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-100">
                  <span className="text-slate-500">Admin Approval</span>
                  <span className="font-semibold text-amber-700">
                    Required
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Loading quota rules...</p>
            )}

            {selectedPolicy && resourceType !== 'S3' && (
              <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs">
                <p className="font-semibold text-blue-900">
                  Estimated Compute Cost (Reference)
                </p>
                <p className="mt-0.5 text-blue-700">
                  ${selectedPolicy.estimatedHourlyUsd.toFixed(4)} / hr (~$
                  {(selectedPolicy.estimatedHourlyUsd * 730).toFixed(2)} / mo)
                </p>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-blue-200/70 bg-blue-50/60 p-4 text-xs text-blue-900 flex items-start gap-2.5">
            <Info className="h-4.5 w-4.5 text-blue-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Phase 2 Workflow:</strong> Submitting saves the validated request in PostgreSQL with status <span className="font-mono font-semibold">PENDING</span>. Approved requests move to <span className="font-mono font-semibold">QUEUED</span> for Phase 3 Terraform execution—no AWS resources are created yet.
            </p>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`Submit ${resourceType} Provisioning Request?`}
        description={`Confirm submitting this ${environment} ${resourceType} request in ${region}. It will be saved in PostgreSQL for Administrator approval.`}
        confirmLabel="Confirm & Submit"
        variant="primary"
        isSubmitting={submitting}
        onConfirm={handleConfirmSubmit}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
