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
import { PacketStatistics, PacketTimeRange } from '../../../types/packet';
import { formatSpeed } from '../../../utils/formatters';

interface PacketTrafficChartProps {
  statistics: PacketStatistics;
  metric: 'packets' | 'bandwidth';
  rangeSecs: PacketTimeRange;
  onMetricChange: (metric: 'packets' | 'bandwidth') => void;
  onRangeChange: (range: PacketTimeRange) => void;
}

const RANGE_OPTIONS: { value: PacketTimeRange; label: string }[] = [
  { value: 30, label: '30s' },
  { value: 60, label: '1m' },
  { value: 300, label: '5m' },
  { value: 900, label: '15m' },
];

export const PacketTrafficChart: React.FC<PacketTrafficChartProps> = ({
  statistics,
  metric,
  rangeSecs,
  onMetricChange,
  onRangeChange,
}) => {
  const data = statistics.timeline || [];

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2 whitespace-nowrap">
            <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            Real-Time Packet Stream Rate
          </h3>
          {metric === 'packets' ? (
            <div className="flex items-center gap-3 text-[11px] font-mono-num">
              <span className="flex items-center gap-1.5 text-emerald-400 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                Incoming pkt/s
              </span>
              <span className="flex items-center gap-1.5 text-sky-400 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                Outgoing pkt/s
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-[11px] font-mono-num text-cyan-300">
              <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
              <span>Packet Bytes/sec</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            <button
              type="button"
              onClick={() => onMetricChange('packets')}
              className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                metric === 'packets'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Packets/s
            </button>
            <button
              type="button"
              onClick={() => onMetricChange('bandwidth')}
              className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                metric === 'bandwidth'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Bandwidth
            </button>
          </div>

          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onRangeChange(opt.value)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  rangeSecs === opt.value
                    ? 'bg-[#162230] text-emerald-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="h-44 w-full">
        {data.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono-num border border-dashed border-[#1A2633] rounded">
            Start packet capture to observe real-time packet throughput.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="pktInGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="pktOutGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="pktBwGrad" x1="0" y1="0" x2="0" y2="1">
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
                width={76}
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
                tickFormatter={(v) =>
                  metric === 'bandwidth' ? formatSpeed(Number(v), 0) : `${Math.round(Number(v))}`
                }
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload;
                  if (!pt) return null;
                  return (
                    <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] font-mono-num space-y-1 shadow-lg">
                      <div className="text-slate-300 font-semibold border-b border-[#1A2633] pb-1">
                        {pt.timeLabel}
                      </div>
                      <div className="flex justify-between gap-4 text-slate-200">
                        <span>Total Rate:</span>
                        <span>{pt.packetsPerSec} pkt/s</span>
                      </div>
                      <div className="flex justify-between gap-4 text-emerald-400">
                        <span>Incoming:</span>
                        <span>{pt.incomingPerSec} pkt/s</span>
                      </div>
                      <div className="flex justify-between gap-4 text-sky-400">
                        <span>Outgoing:</span>
                        <span>{pt.outgoingPerSec} pkt/s</span>
                      </div>
                      <div className="flex justify-between gap-4 text-cyan-300 border-t border-[#141E28] pt-1">
                        <span>Bandwidth:</span>
                        <span>{formatSpeed(pt.bytesPerSec)}</span>
                      </div>
                    </div>
                  );
                }}
              />
              {metric === 'packets' ? (
                <>
                  <Area
                    type="monotone"
                    dataKey="incomingPerSec"
                    stroke="#10B981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#pktInGrad)"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="outgoingPerSec"
                    stroke="#38BDF8"
                    strokeWidth={1.75}
                    fillOpacity={1}
                    fill="url(#pktOutGrad)"
                    isAnimationActive={false}
                  />
                </>
              ) : (
                <Area
                  type="monotone"
                  dataKey="bytesPerSec"
                  stroke="#06B6D4"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#pktBwGrad)"
                  isAnimationActive={false}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};
