import {
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  FileSearch,
  Ban,
} from 'lucide-react';
import type {
  DeploymentStatus,
  Environment,
  ResourceStatus,
} from '../../types/platform';

const DEPLOYMENT_STYLES: Record<
  DeploymentStatus,
  { bg: string; text: string; border: string; icon: typeof CheckCircle2 }
> = {
  Approved: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    icon: ShieldCheck,
  },
  Queued: {
    bg: 'bg-indigo-50',
    text: 'text-indigo-700',
    border: 'border-indigo-200',
    icon: Layers,
  },
  Planning: {
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
    icon: Loader2,
  },
  'Plan Review': {
    bg: 'bg-violet-50',
    text: 'text-violet-700',
    border: 'border-violet-200',
    icon: FileSearch,
  },
  Applying: {
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    icon: Loader2,
  },
  Deployed: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    icon: CheckCircle2,
  },
  Provisioned: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    icon: CheckCircle2,
  },
  Deploying: {
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    icon: Loader2,
  },
  'Pending Approval': {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
    icon: Clock,
  },
  Pending: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
    icon: Clock,
  },
  Rejected: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    icon: XCircle,
  },
  Failed: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    icon: AlertTriangle,
  },
  Cancelled: {
    bg: 'bg-slate-100',
    text: 'text-slate-600',
    border: 'border-slate-300',
    icon: Ban,
  },
};

const RESOURCE_STYLES: Record<
  ResourceStatus,
  { bg: string; text: string; dot: string }
> = {
  Running: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    dot: 'bg-emerald-500',
  },
  Available: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    dot: 'bg-emerald-500',
  },
  Provisioning: {
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    dot: 'bg-blue-500',
  },
  Queued: {
    bg: 'bg-indigo-50',
    text: 'text-indigo-700',
    dot: 'bg-indigo-500',
  },
  Stopped: {
    bg: 'bg-slate-100',
    text: 'text-slate-600',
    dot: 'bg-slate-400',
  },
  Degraded: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    dot: 'bg-rose-500',
  },
  Terminated: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    dot: 'bg-rose-500',
  },
  Deleted: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    dot: 'bg-rose-500',
  },
};

const ENV_STYLES: Record<Environment, string> = {
  Development: 'bg-blue-50 text-blue-700 border-blue-200',
  Staging: 'bg-violet-50 text-violet-700 border-violet-200',
  Production: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export function DeploymentStatusBadge({ status }: { status: DeploymentStatus }) {
  const cfg = DEPLOYMENT_STYLES[status] ?? DEPLOYMENT_STYLES['Pending Approval'];
  const Icon = cfg.icon;
  const isSpinning =
    status === 'Deploying' || status === 'Planning' || status === 'Applying';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <Icon className={`h-3.5 w-3.5 ${isSpinning ? 'animate-spin' : ''}`} />
      {status}
    </span>
  );
}

export function ResourceStatusBadge({ status }: { status: ResourceStatus }) {
  const cfg = RESOURCE_STYLES[status] ?? RESOURCE_STYLES.Available;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${cfg.bg} ${cfg.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {status}
    </span>
  );
}

export function EnvironmentBadge({ environment }: { environment: Environment }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${ENV_STYLES[environment]}`}
    >
      {environment}
    </span>
  );
}
