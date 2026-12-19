import React, { useState } from 'react';

export interface TrendPoint {
  label: string;
  total: number;
  interested: number;
}

export function CallTrendChart({ data }: { data: TrendPoint[] }): React.JSX.Element {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data.length) {
    return (
      <div className="flex h-52 items-center justify-center text-sm text-slate-400">
        No call trend data for this period.
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.total));
  const width = 640;
  const height = 210;
  const padL = 34;
  const padR = 12;
  const padT = 16;
  const padB = 30;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const slotW = chartW / data.length;
  const barW = Math.min(20, Math.max(6, slotW * 0.34));

  const ticks = [0, Math.ceil(maxVal / 2), maxVal];

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full overflow-visible">
        {/* Grid lines */}
        {ticks.map((t) => {
          const y = padT + chartH - (t / maxVal) * chartH;
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                {t}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padL + i * slotW + slotW / 2;
          const totalH = (d.total / maxVal) * chartH;
          const intH = (d.interested / maxVal) * chartH;
          const isHover = hoverIdx === i;

          return (
            <g
              key={d.label}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              {isHover && (
                <rect
                  x={padL + i * slotW + 2}
                  y={padT}
                  width={Math.max(4, slotW - 4)}
                  height={chartH}
                  rx={6}
                  fill="#f1f5f9"
                />
              )}
              {/* Total calls bar */}
              <rect
                x={cx - barW - 1}
                y={padT + chartH - totalH}
                width={barW}
                height={Math.max(2, totalH)}
                rx={4}
                fill={isHover ? '#2563eb' : '#3b82f6'}
              />
              {/* Interested bar */}
              <rect
                x={cx + 1}
                y={padT + chartH - intH}
                width={barW}
                height={Math.max(d.interested > 0 ? 2 : 0, intH)}
                rx={4}
                fill={isHover ? '#059669' : '#10b981'}
              />
              {/* X label */}
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                fontSize="10"
                fill={isHover ? '#0f172a' : '#64748b'}
                fontWeight={isHover ? '600' : '400'}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && data[hoverIdx] && (
        <div className="mt-1 flex items-center justify-between rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white">
          <span className="font-medium">{data[hoverIdx].label}</span>
          <span>
            Total: <strong>{data[hoverIdx].total}</strong> · Interested:{' '}
            <strong className="text-emerald-300">{data[hoverIdx].interested}</strong>
          </span>
        </div>
      )}

      <div className="mt-2 flex items-center gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Total Calls
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Interested
        </span>
      </div>
    </div>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string | number;
}): React.JSX.Element {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const total = segments.reduce((s, x) => s + x.value, 0);
  const radius = 52;
  const stroke = 16;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative flex h-40 w-40 flex-shrink-0 items-center justify-center">
        <svg viewBox="0 0 140 140" className="h-40 w-40 -rotate-90">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
          {total > 0 &&
            segments.map((seg, idx) => {
              const frac = seg.value / total;
              const len = frac * circumference;
              const dashArray = `${len} ${circumference - len}`;
              const dashOffset = -offset;
              offset += len;
              return (
                <circle
                  key={seg.label}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={hoverIdx === idx ? stroke + 3 : stroke}
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer transition-all duration-150"
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-bold text-slate-900">
            {hoverIdx !== null && segments[hoverIdx] ? segments[hoverIdx].value : centerValue}
          </span>
          <span className="max-w-[82px] truncate text-[11px] font-medium text-slate-500">
            {hoverIdx !== null && segments[hoverIdx] ? segments[hoverIdx].label : centerLabel}
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs hover:bg-slate-50"
            >
              <span className="flex items-center gap-2 font-medium text-slate-700">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                {seg.label}
              </span>
              <span className="font-semibold text-slate-900">
                {seg.value} <span className="font-normal text-slate-400">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface FunnelStage {
  label: string;
  value: number;
  colorClass: string;
}

export function FunnelBars({ stages }: { stages: FunnelStage[] }): React.JSX.Element {
  const maxVal = Math.max(1, ...stages.map((s) => s.value));
  const firstVal = stages[0]?.value || 0;

  return (
    <div className="space-y-3">
      {stages.map((stage, i) => {
        const widthPct = Math.max(stage.value > 0 ? 8 : 0, Math.round((stage.value / maxVal) * 100));
        const convPct = firstVal > 0 ? Math.round((stage.value / firstVal) * 100) : 0;
        return (
          <div key={stage.label}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">
                {i + 1}. {stage.label}
              </span>
              <span className="font-semibold text-slate-900">
                {stage.value}{' '}
                <span className="font-normal text-slate-400">({convPct}% of top)</span>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${stage.colorClass}`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
