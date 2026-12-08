import React from 'react';
import { Waves } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { JitterMeasurement } from '../../../types/speed-test';

interface JitterMonitorProps {
  jitter: JitterMeasurement;
}

export const JitterMonitor: React.FC<JitterMonitorProps> = ({ jitter }) => {
  const chartData = jitter.points.slice(-120).map((p) => ({
    time: new Date(p.timestampMs).toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    jitterMs: p.jitterMs,
    rttMs: p.rttMs,
  }));

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <Waves className="w-3.5 h-3.5 text-amber-400" />
            <span>Jitter Monitor</span>
          </h3>
          <p className="text-[11px] text-slate-400">{jitter.methodNote}</p>
        </div>
        <span className="text-[11px] text-slate-400">
          Window: {jitter.window} · {jitter.sampleCount} consecutive deltas
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Current Jitter</span>
          <span className="text-sm font-semibold text-amber-300">
            {jitter.currentJitterMs != null ? `${jitter.currentJitterMs.toFixed(2)} ms` : 'Not tested'}
          </span>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Average Jitter</span>
          <span className="text-sm font-semibold text-slate-100">
            {jitter.avgJitterMs != null ? `${jitter.avgJitterMs.toFixed(2)} ms` : 'Not tested'}
          </span>
        </div>
        <div className="bg-[#080B10] rounded p-2.5">
          <span className="text-[10px] uppercase text-slate-400 block">Peak Jitter</span>
          <span className="text-sm font-semibold text-slate-100">
            {jitter.maxJitterMs != null ? `${jitter.maxJitterMs.toFixed(2)} ms` : 'Not tested'}
          </span>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-[200px] bg-[#080B10] rounded flex items-center justify-center text-xs text-slate-400">
          At least 2 consecutive valid latency samples from the same target are required to calculate jitter.
        </div>
      ) : (
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1A2633" />
              <XAxis
                dataKey="time"
                stroke="#64748B"
                tick={{ fontSize: 10, fill: '#94A3B8' }}
                minTickGap={24}
              />
              <YAxis stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} unit=" ms" width={52} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1118',
                  borderColor: '#1A2633',
                  fontSize: 11,
                  fontFamily: 'monospace',
                }}
              />
              <Line
                type="monotone"
                dataKey="jitterMs"
                name="Jitter (ms)"
                stroke="#F59E0B"
                strokeWidth={1.75}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="rttMs"
                name="RTT (ms)"
                stroke="#38BDF8"
                strokeWidth={1.25}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
