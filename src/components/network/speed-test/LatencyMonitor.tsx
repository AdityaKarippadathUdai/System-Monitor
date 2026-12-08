import React, { useState } from 'react';
import { Activity, Play } from 'lucide-react';
import {
  LatencyMeasurement,
  LatencyMethod,
  LatencyStatistics,
  NetworkProbeTarget,
} from '../../../types/speed-test';
import { LatencyTimeWindow } from '../../../stores/speed-test-store';
import { LatencyChart } from './LatencyChart';

interface LatencyMonitorProps {
  stats: LatencyStatistics;
  targets: NetworkProbeTarget[];
  windowValue: LatencyTimeWindow;
  selectedTargetId: string | null;
  lastAdhocSample: LatencyMeasurement | null;
  isProbing: boolean;
  onWindowChange: (win: LatencyTimeWindow) => Promise<void>;
  onTargetChange: (targetId: string | null) => Promise<void>;
  onMeasureNow: (
    host: string,
    port?: number | null,
    method?: LatencyMethod,
    httpUrl?: string | null
  ) => Promise<LatencyMeasurement | null>;
}

const WINDOWS: LatencyTimeWindow[] = ['1m', '5m', '15m', '30m', '1h'];

export const LatencyMonitor: React.FC<LatencyMonitorProps> = ({
  stats,
  targets,
  windowValue,
  selectedTargetId,
  lastAdhocSample,
  isProbing,
  onWindowChange,
  onTargetChange,
  onMeasureNow,
}) => {
  const [host, setHost] = useState('1.1.1.1');
  const [method, setMethod] = useState<LatencyMethod>('tcp');
  const [port, setPort] = useState('443');
  const [httpUrl, setHttpUrl] = useState('');

  const handleMeasure = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPort = port.trim() ? Number(port.trim()) : null;
    await onMeasureNow(
      host.trim(),
      Number.isFinite(parsedPort) ? parsedPort : null,
      method,
      method === 'http' && httpUrl.trim() ? httpUrl.trim() : null
    );
  };

  const fmt = (v: number | null) => (v != null ? `${v.toFixed(1)} ms` : 'Not tested');

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            <span>Latency Monitor (ICMP / TCP / HTTP / DNS)</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            Distribution statistics over real probe samples: Current, Min, Avg, Median, P95, and Max.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedTargetId ?? ''}
            onChange={(e) => void onTargetChange(e.target.value || null)}
            className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="">All Probe Targets</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>

          <div className="inline-flex bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {WINDOWS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => void onWindowChange(w)}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  windowValue === w
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        {[
          { k: 'Current', v: fmt(stats.currentMs) },
          { k: 'Average', v: fmt(stats.avgMs) },
          { k: 'Minimum', v: fmt(stats.minMs) },
          { k: 'Median', v: fmt(stats.medianMs) },
          { k: 'P95', v: fmt(stats.p95Ms) },
          { k: 'Maximum', v: fmt(stats.maxMs) },
        ].map((item) => (
          <div key={item.k} className="bg-[#080B10] rounded p-2.5">
            <span className="text-[10px] uppercase text-slate-400 block">{item.k}</span>
            <span className="text-sm font-semibold text-slate-100">{item.v}</span>
          </div>
        ))}
      </div>

      {/* Chart */}
      <LatencyChart points={stats.points} />

      {/* Ad-hoc Probe Form */}
      <form
        onSubmit={(e) => void handleMeasure(e)}
        className="border-t border-[#1A2633] pt-3 flex flex-wrap items-center gap-2 text-xs"
      >
        <span className="text-[11px] text-slate-400 uppercase mr-1">Ad-Hoc Probe:</span>
        <input
          required
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder="Host or IP (e.g. 1.1.1.1)"
          className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1 text-slate-200 w-44"
        />
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value as LatencyMethod)}
          className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-slate-200"
        >
          <option value="tcp">TCP Connect</option>
          <option value="icmp">ICMP Ping</option>
          <option value="http">HTTP Request</option>
          <option value="dns">DNS Lookup</option>
        </select>
        {(method === 'tcp' || method === 'http') && (
          <input
            value={port}
            onChange={(e) => setPort(e.target.value)}
            placeholder="Port"
            className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-slate-200 w-20"
          />
        )}
        {method === 'http' && (
          <input
            value={httpUrl}
            onChange={(e) => setHttpUrl(e.target.value)}
            placeholder="Optional full http:// URL"
            className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1 text-slate-200 flex-1 min-w-[200px]"
          />
        )}
        <button
          type="submit"
          disabled={isProbing}
          className="px-3 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Play className="w-3 h-3" />
          <span>{isProbing ? 'Probing...' : 'Measure Now'}</span>
        </button>

        {lastAdhocSample && (
          <span className="text-[11px] text-slate-300 ml-auto">
            Last ({lastAdhocSample.targetHost} · {lastAdhocSample.method.toUpperCase()}):{' '}
            {lastAdhocSample.success && lastAdhocSample.rttMs != null ? (
              <span className="text-emerald-400">{lastAdhocSample.rttMs.toFixed(2)} ms</span>
            ) : (
              <span className="text-red-400">{lastAdhocSample.error || 'Failed'}</span>
            )}
          </span>
        )}
      </form>
    </div>
  );
};
