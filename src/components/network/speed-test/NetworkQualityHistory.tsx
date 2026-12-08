import React from 'react';
import { Download, History, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  NetworkQualityHistory as NetworkQualityHistoryType,
  SpeedTestExportResult,
} from '../../../types/speed-test';
import { QualityHistoryPeriod } from '../../../stores/speed-test-store';

interface NetworkQualityHistoryProps {
  history: NetworkQualityHistoryType | null;
  period: QualityHistoryPeriod;
  isBusy: boolean;
  lastExportResult: SpeedTestExportResult | null;
  onPeriodChange: (period: QualityHistoryPeriod) => Promise<void>;
  onExport: (format: 'csv' | 'json') => Promise<void>;
  onClearHistory: () => Promise<void>;
}

const PERIODS: QualityHistoryPeriod[] = ['24h', '7d', '30d', '90d'];

export const NetworkQualityHistory: React.FC<NetworkQualityHistoryProps> = ({
  history,
  period,
  isBusy,
  lastExportResult,
  onPeriodChange,
  onExport,
  onClearHistory,
}) => {
  const runs = history?.speedTests ?? [];
  const chartData = [...runs]
    .slice(0, 25)
    .reverse()
    .map((r) => ({
      time: new Date(r.timestampMs).toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
      }),
      download: r.downloadMbps ?? 0,
      upload: r.uploadMbps ?? 0,
    }));

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider inline-flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-cyan-400" />
            <span>Performance History &amp; Export</span>
          </h3>
          <p className="text-[11px] text-slate-400">
            Stored speed tests, latency/jitter samples, and stability events (retention:{' '}
            {history?.retentionDays ?? 30} days · {runs.length} runs in {period}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex bg-[#080B10] border border-[#1A2633] rounded p-0.5">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => void onPeriodChange(p)}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  period === p
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onExport('csv')}
            className="px-2.5 py-1 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3 text-cyan-400" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onExport('json')}
            className="px-2.5 py-1 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3 text-emerald-400" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onClearHistory()}
            className="px-2.5 py-1 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {lastExportResult && (
        <div className="bg-[#080B10] rounded px-3 py-2 text-[11px] text-slate-300">
          {lastExportResult.success
            ? `Exported ${lastExportResult.recordsExported} run(s) (${lastExportResult.bytesWritten} bytes) to ${lastExportResult.path}`
            : `Export error: ${lastExportResult.error}`}
        </div>
      )}

      {chartData.length > 0 && (
        <div className="h-[200px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1A2633" />
              <XAxis dataKey="time" stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <YAxis stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} unit=" Mbps" width={64} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1118',
                  borderColor: '#1A2633',
                  fontSize: 11,
                  fontFamily: 'monospace',
                }}
              />
              <Bar dataKey="download" name="Download (Mbps)" fill="#06B6D4" isAnimationActive={false} />
              <Bar dataKey="upload" name="Upload (Mbps)" fill="#10B981" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {runs.length === 0 ? (
        <div className="bg-[#080B10] rounded p-4 text-center text-xs text-slate-400">
          No recorded speed test runs in the {period} period.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1A2633] text-[10px] uppercase text-slate-400">
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Server / Method</th>
                <th className="py-2 pr-3 text-right">Download</th>
                <th className="py-2 pr-3 text-right">Upload</th>
                <th className="py-2 pr-3 text-right">Idle / DL / UL RTT</th>
                <th className="py-2 text-right">Jitter / Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A2633]">
              {runs.map((r) => (
                <tr key={r.id} className="hover:bg-[#080B10]/70">
                  <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">
                    {new Date(r.timestampMs).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={
                        r.status === 'completed'
                          ? 'text-emerald-400'
                          : r.status === 'error'
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }
                    >
                      {r.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-slate-300">
                    {r.serverName} · {r.probeMethod.toUpperCase()}
                  </td>
                  <td className="py-2 pr-3 text-right text-cyan-300 font-semibold">
                    {r.downloadMbps != null ? `${r.downloadMbps.toFixed(2)} Mbps` : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right text-emerald-300 font-semibold">
                    {r.uploadMbps != null ? `${r.uploadMbps.toFixed(2)} Mbps` : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right text-slate-300">
                    {r.idleLatencyMs != null ? r.idleLatencyMs.toFixed(1) : '—'} /{' '}
                    {r.downloadLatencyMs != null ? r.downloadLatencyMs.toFixed(1) : '—'} /{' '}
                    {r.uploadLatencyMs != null ? r.uploadLatencyMs.toFixed(1) : '—'} ms
                  </td>
                  <td className="py-2 text-right text-slate-300">
                    {r.jitterMs != null ? `${r.jitterMs.toFixed(1)} ms` : '—'} ·{' '}
                    {r.packetLossPercent != null ? `${r.packetLossPercent.toFixed(1)}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
