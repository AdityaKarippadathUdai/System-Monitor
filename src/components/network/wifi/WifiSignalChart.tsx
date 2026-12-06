import React from 'react';
import { Activity } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { WifiSignalHistory, WifiSignalRange, WifiSignalUnitMode } from '../../../types/wifi';

interface WifiSignalChartProps {
  signalHistory: WifiSignalHistory | null;
  rangeSecs: WifiSignalRange;
  unitMode: WifiSignalUnitMode;
  onRangeChange: (range: WifiSignalRange) => void;
  onUnitModeChange: (mode: WifiSignalUnitMode) => void;
}

const RANGE_OPTIONS: { label: string; value: WifiSignalRange }[] = [
  { label: '1m', value: 60 },
  { label: '5m', value: 300 },
  { label: '15m', value: 900 },
  { label: '30m', value: 1800 },
  { label: '1h', value: 3600 },
];

export const WifiSignalChart: React.FC<WifiSignalChartProps> = ({
  signalHistory,
  rangeSecs,
  unitMode,
  onRangeChange,
  onUnitModeChange,
}) => {
  const points = (signalHistory?.points ?? []).filter((pt) =>
    unitMode === 'percent' ? pt.signalPercent !== null : pt.rssiDbm !== null
  );

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Live Wi-Fi Signal Strength History</span>
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-num text-slate-400">
            <span>
              Avg %:{' '}
              <strong className="text-slate-200">
                {signalHistory?.avgSignalPercent !== null && signalHistory?.avgSignalPercent !== undefined
                  ? `${signalHistory.avgSignalPercent}%`
                  : 'N/A'}
              </strong>
            </span>
            <span>
              Min/Avg/Max RSSI:{' '}
              <strong className="text-slate-200">
                {signalHistory?.minRssiDbm ?? 'N/A'} / {signalHistory?.avgRssiDbm ?? 'N/A'} /{' '}
                {signalHistory?.maxRssiDbm ?? 'N/A'} dBm
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Signal % vs RSSI dBm Toggle */}
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            <button
              type="button"
              onClick={() => onUnitModeChange('percent')}
              className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                unitMode === 'percent'
                  ? 'bg-[#162230] text-emerald-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Signal %
            </button>
            <button
              type="button"
              onClick={() => onUnitModeChange('dbm')}
              className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                unitMode === 'dbm'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              RSSI (dBm)
            </button>
          </div>

          {/* Time Range */}
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onRangeChange(opt.value)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  rangeSecs === opt.value
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="h-48 w-full">
        {points.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono-num border border-dashed border-[#1A2633] rounded px-4 text-center">
            Waiting for live Wi-Fi signal observations (real driver/OS readings only; no simulated history backfill).
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 14, left: 2, bottom: 0 }}>
              <defs>
                <linearGradient id="wifiSigPctGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="wifiRssiGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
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
                width={58}
                domain={unitMode === 'percent' ? [0, 100] : [-100, -20]}
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
                tickFormatter={(v) => (unitMode === 'percent' ? `${v}%` : `${v} dBm`)}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload;
                  if (!pt) return null;
                  return (
                    <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] font-mono-num space-y-1 shadow-lg">
                      <div className="text-slate-200 font-semibold border-b border-[#1A2633] pb-1">
                        {pt.timeLabel} · {pt.ssid || 'Wi-Fi'}
                      </div>
                      <div className="flex justify-between gap-4 text-emerald-400">
                        <span>Signal %:</span>
                        <span>{pt.signalPercent !== null ? `${pt.signalPercent}%` : 'Unavailable'}</span>
                      </div>
                      <div className="flex justify-between gap-4 text-cyan-300">
                        <span>RSSI:</span>
                        <span>{pt.rssiDbm !== null ? `${pt.rssiDbm} dBm` : 'Unavailable'}</span>
                      </div>
                      <div className="flex justify-between gap-4 text-slate-300">
                        <span>Channel / Link:</span>
                        <span>
                          {pt.channel ? `Ch ${pt.channel}` : 'N/A'} ·{' '}
                          {pt.linkSpeedMbps ? `${pt.linkSpeedMbps} Mbps` : 'N/A'}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              {unitMode === 'percent' ? (
                <Area
                  type="monotone"
                  dataKey="signalPercent"
                  stroke="#10B981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#wifiSigPctGrad)"
                  isAnimationActive={false}
                />
              ) : (
                <Area
                  type="monotone"
                  dataKey="rssiDbm"
                  stroke="#06B6D4"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#wifiRssiGrad)"
                  isAnimationActive={false}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {signalHistory?.scaleNote && (
        <p className="text-[11px] text-slate-400 font-mono-num">{signalHistory.scaleNote}</p>
      )}
    </div>
  );
};
