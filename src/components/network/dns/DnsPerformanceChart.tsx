import React from 'react';
import { Clock } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DnsPerformanceMetrics, DnsServer } from '../../../types/dns';

interface DnsPerformanceChartProps {
  performance: DnsPerformanceMetrics | null;
  windowValue: string;
  serverFilter: string;
  typeFilter: string;
  knownServers: DnsServer[];
  onChangeFilters: (window?: string, server?: string, qtype?: string) => void;
}

const WINDOWS = ['1m', '5m', '15m', '1h', '24h'];
const TYPES = ['all', 'A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'PTR', 'SRV', 'HTTPS', 'SVCB'];

export const DnsPerformanceChart: React.FC<DnsPerformanceChartProps> = ({
  performance,
  windowValue,
  serverFilter,
  typeFilter,
  knownServers,
  onChangeFilters,
}) => {
  const serverList = Array.from(
    new Set([
      ...knownServers.map((s) => s.address),
      ...(performance?.serverLatencyBreakdown ?? []).map((s) => s.server),
    ])
  ).filter(Boolean);

  const chartData = (performance?.series ?? []).filter(
    (pt) => pt.queryCount > 0 || pt.avgResponseTimeMs !== null
  );

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-sky-400" />
            <span>DNS Resolution Latency &amp; Percentile Performance</span>
          </h3>
          <p className="text-[11px] font-mono-num text-slate-400 mt-0.5">
            {performance?.sampleCount ?? 0} matched query/response sample(s) in window
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {WINDOWS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onChangeFilters(w, undefined, undefined)}
                className={`px-2 py-1 text-[11px] rounded cursor-pointer ${
                  windowValue === w
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          <select
            value={serverFilter}
            onChange={(e) => onChangeFilters(undefined, e.target.value, undefined)}
            aria-label="Filter latency by DNS server"
            className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="all">Server: All</option>
            {serverList.map((srv) => (
              <option key={srv} value={srv}>
                {srv}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => onChangeFilters(undefined, undefined, e.target.value)}
            aria-label="Filter latency by record type"
            className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200"
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t === 'all' ? 'Type: All' : t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Percentile KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono-num">
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Average</div>
          <div className="text-sm font-bold text-sky-300 mt-0.5">
            {performance?.avgMs != null ? `${performance.avgMs.toFixed(1)} ms` : '—'}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Median (p50)</div>
          <div className="text-sm font-bold text-emerald-300 mt-0.5">
            {performance?.medianMs != null ? `${performance.medianMs.toFixed(1)} ms` : '—'}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">p95</div>
          <div className="text-sm font-bold text-amber-300 mt-0.5">
            {performance?.p95Ms != null ? `${performance.p95Ms.toFixed(1)} ms` : '—'}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Min / Max</div>
          <div className="text-sm font-bold text-slate-200 mt-0.5">
            {performance?.minMs != null && performance?.maxMs != null
              ? `${performance.minMs.toFixed(1)} / ${performance.maxMs.toFixed(1)} ms`
              : '—'}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">
            Slow (&ge;{performance?.slowThresholdMs ?? 200}ms)
          </div>
          <div className="text-sm font-bold text-orange-300 mt-0.5">
            {performance?.slowQueriesCount ?? 0}
          </div>
        </div>
        <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5">
          <div className="text-[10px] text-slate-400 uppercase">Timeouts</div>
          <div className="text-sm font-bold text-red-300 mt-0.5">
            {performance?.timeoutCount ?? 0}
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="h-52 w-full">
        {chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs font-mono-num text-slate-500 border border-dashed border-[#1A2633] rounded px-4 text-center">
            No matched query/response RTT samples recorded yet in the selected window.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={performance?.series ?? []} margin={{ top: 8, right: 14, left: 2, bottom: 0 }}>
              <defs>
                <linearGradient id="dnsAvgRttGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="dnsP95RttGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#141E28" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timeLabel"
                stroke="#475569"
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
                minTickGap={30}
              />
              <YAxis
                stroke="#475569"
                width={56}
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                axisLine={{ stroke: '#1A2633' }}
                tickFormatter={(v) => `${v} ms`}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload;
                  if (!pt) return null;
                  return (
                    <div className="bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-[11px] font-mono-num space-y-1 shadow-lg">
                      <div className="text-slate-200 font-semibold border-b border-[#1A2633] pb-1">
                        {pt.timeLabel} · {pt.queryCount} quer{pt.queryCount === 1 ? 'y' : 'ies'}
                      </div>
                      <div className="flex justify-between gap-4 text-cyan-300">
                        <span>Avg RTT:</span>
                        <span>
                          {pt.avgResponseTimeMs != null
                            ? `${Number(pt.avgResponseTimeMs).toFixed(1)} ms`
                            : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 text-amber-300">
                        <span>p95 RTT:</span>
                        <span>
                          {pt.p95ResponseTimeMs != null
                            ? `${Number(pt.p95ResponseTimeMs).toFixed(1)} ms`
                            : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 text-slate-300">
                        <span>Failures / Timeouts:</span>
                        <span>
                          {pt.failureCount} / {pt.timeoutCount}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="p95ResponseTimeMs"
                stroke="#F59E0B"
                strokeWidth={1.5}
                fillOpacity={1}
                fill="url(#dnsP95RttGrad)"
                connectNulls
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="avgResponseTimeMs"
                stroke="#06B6D4"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#dnsAvgRttGrad)"
                connectNulls
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Per-server breakdown */}
      {performance && performance.serverLatencyBreakdown.length > 0 && (
        <div className="overflow-x-auto border border-[#1A2633] rounded">
          <table className="w-full text-xs font-mono-num">
            <thead className="bg-[#080B10] text-[11px] text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="text-left px-3 py-2 font-normal">Resolver</th>
                <th className="text-right px-3 py-2 font-normal">Queries</th>
                <th className="text-right px-3 py-2 font-normal">Avg RTT</th>
                <th className="text-right px-3 py-2 font-normal">p95 RTT</th>
                <th className="text-right px-3 py-2 font-normal">Failures</th>
              </tr>
            </thead>
            <tbody>
              {performance.serverLatencyBreakdown.map((srv) => (
                <tr key={srv.server} className="border-t border-[#141E28]">
                  <td className="px-3 py-1.5 text-slate-200">{srv.server}</td>
                  <td className="px-3 py-1.5 text-right text-slate-300">{srv.queryCount}</td>
                  <td className="px-3 py-1.5 text-right text-cyan-300">
                    {srv.avgMs != null ? `${srv.avgMs.toFixed(1)} ms` : '—'}
                  </td>
                  <td className="px-3 py-1.5 text-right text-amber-300">
                    {srv.p95Ms != null ? `${srv.p95Ms.toFixed(1)} ms` : '—'}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-300">{srv.failureCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {performance?.disclaimer && (
        <p className="text-[11px] font-mono-num text-slate-400">{performance.disclaimer}</p>
      )}
    </div>
  );
};
