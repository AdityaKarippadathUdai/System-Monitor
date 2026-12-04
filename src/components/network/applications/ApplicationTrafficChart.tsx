import React, { useMemo } from 'react';
import { Activity } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  ApplicationTimePeriod,
  BandwidthUnit,
  NetworkHistoryPoint,
} from '../../../types/system';
import {
  convertBandwidthValue,
  formatBandwidthConverted,
  formatBandwidthRate,
} from '../../../utils/formatters';

interface ApplicationTrafficChartProps {
  appName: string;
  points: NetworkHistoryPoint[];
  period: ApplicationTimePeriod;
  unit: BandwidthUnit;
  isMeasured: boolean;
  onPeriodChange: (period: ApplicationTimePeriod) => void;
}

const CHART_PERIODS: ApplicationTimePeriod[] = ['5m', '30m', '1h', '24h', '7d', '30d'];

export const ApplicationTrafficChart: React.FC<ApplicationTrafficChartProps> = ({
  appName,
  points,
  period,
  unit,
  isMeasured,
  onPeriodChange,
}) => {
  const chartData = useMemo(
    () =>
      points.map((p) => ({
        ...p,
        dlValue: convertBandwidthValue(p.downloadBytesSec, unit),
        ulValue: convertBandwidthValue(p.uploadBytesSec, unit),
      })),
    [points, unit]
  );

  const formatAxisValue = (val: number) => formatBandwidthConverted(val, unit, 1);

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Application Traffic History ({appName})
          </h3>
          <div className="flex items-center gap-3 text-[11px] font-mono-num">
            <span className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400" /> Download
            </span>
            <span className="flex items-center gap-1.5 text-sky-400">
              <span className="w-2 h-2 rounded-full bg-sky-400" /> Upload
            </span>
          </div>
        </div>

        <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
          {CHART_PERIODS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => onPeriodChange(opt)}
              className={`px-2 py-1 text-[11px] font-mono-num rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                period === opt
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <div className="h-56 w-full">
        {!isMeasured || chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono-num border border-dashed border-[#1A2633] rounded px-4 text-center">
            {!isMeasured
              ? 'Per-application speed graphs require kernel-measured per-socket byte counters (Linux Netlink SOCK_DIAG or Windows Administrator TCP EStats).'
              : `No per-application samples recorded yet for the ${period} window.`}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="appDetailDlGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="appDetailUlGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#141E28" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timeLabel"
                stroke="#475569"
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
                minTickGap={36}
              />
              <YAxis
                stroke="#475569"
                width={68}
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
                tickFormatter={formatAxisValue}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0]?.payload;
                  if (!p) return null;
                  return (
                    <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] font-mono-num space-y-1">
                      <div className="text-slate-300 font-semibold">{p.timeLabel}</div>
                      <div className="text-emerald-400">
                        DL: {formatBandwidthRate(p.downloadBytesSec, unit)}
                      </div>
                      <div className="text-sky-400">
                        UL: {formatBandwidthRate(p.uploadBytesSec, unit)}
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="dlValue"
                stroke="#10B981"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#appDetailDlGrad)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="ulValue"
                stroke="#38BDF8"
                strokeWidth={1.75}
                fillOpacity={1}
                fill="url(#appDetailUlGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};
