import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { LatencyMeasurement } from '../../../types/speed-test';

interface LatencyChartProps {
  points: LatencyMeasurement[];
}

export const LatencyChart: React.FC<LatencyChartProps> = ({ points }) => {
  const validData = points
    .filter((p) => p.rttMs != null)
    .slice(-120)
    .map((p) => ({
      time: new Date(p.timestampMs).toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      rttMs: p.rttMs,
      target: p.targetLabel,
      method: p.method.toUpperCase(),
    }));

  if (validData.length === 0) {
    return (
      <div className="h-[220px] bg-[#080B10] rounded flex items-center justify-center text-xs font-mono-num text-slate-400">
        No latency samples recorded in this window. Run a probe or enable background monitoring.
      </div>
    );
  }

  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={validData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="latencyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1A2633" />
          <XAxis
            dataKey="time"
            stroke="#64748B"
            tick={{ fontSize: 10, fill: '#94A3B8' }}
            minTickGap={24}
          />
          <YAxis
            stroke="#64748B"
            tick={{ fontSize: 10, fill: '#94A3B8' }}
            unit=" ms"
            width={52}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0B1118',
              borderColor: '#1A2633',
              fontSize: 11,
              fontFamily: 'monospace',
            }}
            formatter={(val: any) => [`${Number(val).toFixed(2)} ms`, 'RTT']}
          />
          <Area
            type="monotone"
            dataKey="rttMs"
            stroke="#06B6D4"
            strokeWidth={1.75}
            fill="url(#latencyGrad)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
