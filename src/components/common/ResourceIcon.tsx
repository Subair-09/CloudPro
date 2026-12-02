import { Cpu, Database, HardDrive } from 'lucide-react';
import type { ResourceType } from '../../types/platform';

const RESOURCE_META: Record<
  ResourceType,
  {
    label: string;
    shortLabel: string;
    icon: typeof Cpu;
    bg: string;
    text: string;
  }
> = {
  EC2: {
    label: 'EC2 Instance',
    shortLabel: 'EC2',
    icon: Cpu,
    bg: 'bg-amber-50 border-amber-200/80',
    text: 'text-amber-600',
  },
  S3: {
    label: 'S3 Bucket',
    shortLabel: 'S3',
    icon: HardDrive,
    bg: 'bg-emerald-50 border-emerald-200/80',
    text: 'text-emerald-600',
  },
  RDS: {
    label: 'RDS Database',
    shortLabel: 'RDS',
    icon: Database,
    bg: 'bg-violet-50 border-violet-200/80',
    text: 'text-violet-600',
  },
};

export function ResourceIcon({
  type,
  size = 'md',
}: {
  type: ResourceType;
  size?: 'sm' | 'md' | 'lg';
}) {
  const meta = RESOURCE_META[type];
  const Icon = meta.icon;
  const boxSize =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const iconSize =
    size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-5 w-5' : 'h-4.5 w-4.5';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-xl border ${boxSize} ${meta.bg} ${meta.text} shrink-0`}
    >
      <Icon className={iconSize} />
    </span>
  );
}

export function getResourceLabel(type: ResourceType): string {
  return RESOURCE_META[type].label;
}
