import type { OverviewChartPoint } from '../../types/platform';

interface OverviewLineChartProps {
  data: OverviewChartPoint[];
}

export function OverviewLineChart({ data }: OverviewLineChartProps) {
  if (data.length === 0) return null;

  const width = 680;
  const height = 220;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 28;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxY = 150;

  const toX = (index: number) =>
    padLeft + (index / Math.max(1, data.length - 1)) * chartW;
  const toY = (val: number) =>
    padTop + chartH - (Math.min(maxY, Math.max(0, val)) / maxY) * chartH;

  const buildPath = (extractor: (p: OverviewChartPoint) => number) =>
    data
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(extractor(pt)).toFixed(1)}`)
      .join(' ');

  const buildArea = (extractor: (p: OverviewChartPoint) => number) => {
    const line = buildPath(extractor);
    const lastX = toX(data.length - 1).toFixed(1);
    const firstX = toX(0).toFixed(1);
    const baseY = (padTop + chartH).toFixed(1);
    return `${line} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  };

  const yTicks = [0, 50, 100, 150];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 min-w-[460px]"
        role="img"
        aria-label="Infrastructure request and deployment trends over the last 30 days"
      >
        <defs>
          <linearGradient id="reqArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {yTicks.map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-medium"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Area & lines */}
        <path d={buildArea((d) => d.requests)} fill="url(#reqArea)" />
        <path
          d={buildPath((d) => d.requests)}
          fill="none"
          stroke="#2563eb"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={buildPath((d) => d.approved)}
          fill="none"
          stroke="#10b981"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={buildPath((d) => d.failed)}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data points & X-axis labels */}
        {data.map((pt, idx) => (
          <g key={pt.dateLabel}>
            <circle
              cx={toX(idx)}
              cy={toY(pt.requests)}
              r="3"
              className="fill-blue-600 stroke-white"
              strokeWidth="1.5"
            />
            <circle
              cx={toX(idx)}
              cy={toY(pt.approved)}
              r="2.8"
              className="fill-emerald-500 stroke-white"
              strokeWidth="1.5"
            />
            <circle
              cx={toX(idx)}
              cy={toY(pt.failed)}
              r="2.8"
              className="fill-amber-500 stroke-white"
              strokeWidth="1.5"
            />
            {idx % 2 === 0 && (
              <text
                x={toX(idx)}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-medium"
              >
                {pt.dateLabel}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
