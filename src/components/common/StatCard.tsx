import type { LucideIcon } from 'lucide-react';

type AccentColor = 'blue' | 'emerald' | 'amber' | 'rose';

interface StatCardProps {
  title: string;
  value: number | string;
  icon: LucideIcon;
  accent?: AccentColor;
  trendText?: string;
  trendUp?: boolean;
  onClick?: () => void;
}

const ACCENT_MAP: Record<
  AccentColor,
  {
    cardBg: string;
    iconBg: string;
    iconText: string;
    sparkColor: string;
    trendText: string;
  }
> = {
  blue: {
    cardBg: 'bg-white border-slate-200/90',
    iconBg: 'bg-blue-600',
    iconText: 'text-white',
    sparkColor: '#3b82f6',
    trendText: 'text-emerald-600',
  },
  emerald: {
    cardBg: 'bg-white border-slate-200/90',
    iconBg: 'bg-emerald-500',
    iconText: 'text-white',
    sparkColor: '#10b981',
    trendText: 'text-emerald-600',
  },
  amber: {
    cardBg: 'bg-white border-slate-200/90',
    iconBg: 'bg-amber-500',
    iconText: 'text-white',
    sparkColor: '#f59e0b',
    trendText: 'text-amber-600',
  },
  rose: {
    cardBg: 'bg-white border-slate-200/90',
    iconBg: 'bg-rose-500',
    iconText: 'text-white',
    sparkColor: '#ef4444',
    trendText: 'text-rose-600',
  },
};

export function StatCard({
  title,
  value,
  icon: Icon,
  accent = 'blue',
  trendText,
  onClick,
}: StatCardProps) {
  const theme = ACCENT_MAP[accent];

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 shadow-xs transition-all ${theme.cardBg} ${
        onClick ? 'cursor-pointer hover:border-blue-300 hover:shadow-md' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-xs ${theme.iconBg} ${theme.iconText}`}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold tracking-tight text-slate-900">
              {value}
            </p>
            <p className="text-xs font-medium text-slate-500 leading-snug">{title}</p>
            {trendText && (
              <p className={`text-[11px] font-semibold mt-0.5 ${theme.trendText}`}>
                {trendText}
              </p>
            )}
          </div>
        </div>

        {/* Subtle decorative sparkline SVG */}
        <svg
          className="hidden sm:block h-9 w-12 xl:w-14 shrink-0 opacity-75"
          viewBox="0 0 64 36"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M2 30 L14 24 L26 27 L38 15 L50 18 L62 6"
            stroke={theme.sparkColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M2 30 L14 24 L26 27 L38 15 L50 18 L62 6 L62 36 L2 36 Z"
            fill={theme.sparkColor}
            fillOpacity="0.12"
          />
        </svg>
      </div>
    </div>
  );
}
