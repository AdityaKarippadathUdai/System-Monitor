import React from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { SpeedTestResult } from '../../../types/speed-test';

interface SpeedTestResultsProps {
  result: SpeedTestResult | null;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SpeedTestResults: React.FC<SpeedTestResultsProps> = ({ result }) => {
  if (!result) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-6 text-center text-xs font-mono-num text-slate-400">
        No speed test has been executed yet. Click <span className="text-cyan-300">Start Speed Test</span> above to run a real streaming throughput measurement.
      </div>
    );
  }

  const StatusIcon =
    result.status === 'completed'
      ? CheckCircle2
      : result.status === 'error'
      ? XCircle
      : Info;
  const statusColor =
    result.status === 'completed'
      ? 'text-emerald-400'
      : result.status === 'error'
      ? 'text-red-400'
      : 'text-amber-400';

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <StatusIcon className={`w-4 h-4 shrink-0 ${statusColor}`} />
          <span className="font-bold text-slate-100 uppercase tracking-wider">
            Latest Speed Test Result
          </span>
          <span className={`uppercase ${statusColor}`}>
            · {result.status.replace('_', ' ')}
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          {new Date(result.timestampMs).toLocaleString()} · {result.durationSecs.toFixed(2)}s
        </span>
      </div>

      <p className="text-xs text-slate-300">{result.statusDetail}</p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-[#080B10] rounded p-3">
          <span className="text-[10px] uppercase text-slate-400 block">Download</span>
          <span className="text-base font-bold text-cyan-300">
            {result.downloadMbps != null ? `${result.downloadMbps.toFixed(2)} Mbps` : 'Not tested'}
          </span>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            {formatBytes(result.downloadedBytes)} received
          </span>
        </div>

        <div className="bg-[#080B10] rounded p-3">
          <span className="text-[10px] uppercase text-slate-400 block">Upload</span>
          <span className="text-base font-bold text-emerald-300">
            {result.uploadMbps != null ? `${result.uploadMbps.toFixed(2)} Mbps` : 'Not tested'}
          </span>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            {formatBytes(result.uploadedBytes)} uploaded
          </span>
        </div>

        <div className="bg-[#080B10] rounded p-3">
          <span className="text-[10px] uppercase text-slate-400 block">Latency (Idle / DL / UL)</span>
          <span className="text-sm font-semibold text-slate-100 block mt-0.5">
            {result.idleLatencyMs != null ? `${result.idleLatencyMs.toFixed(1)} ms` : '—'}
            {' / '}
            {result.downloadLatencyMs != null ? `${result.downloadLatencyMs.toFixed(1)} ms` : '—'}
            {' / '}
            {result.uploadLatencyMs != null ? `${result.uploadLatencyMs.toFixed(1)} ms` : '—'}
          </span>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            Jitter: {result.jitterMs != null ? `${result.jitterMs.toFixed(1)} ms` : 'Unmeasured'}
          </span>
        </div>

        <div className="bg-[#080B10] rounded p-3">
          <span className="text-[10px] uppercase text-slate-400 block">Target Metadata</span>
          <span className="text-xs font-semibold text-slate-100 block mt-0.5 truncate">
            {result.serverName}
          </span>
          <span className="text-[11px] text-slate-400 block mt-0.5 truncate">
            {result.serverProvider} · {result.interfaceName || 'auto'} ·{' '}
            {result.probeMethod.toUpperCase()}
          </span>
        </div>
      </div>

      {result.measurementNotes.length > 0 && (
        <div className="border-t border-[#1A2633] pt-2.5 text-[11px] text-slate-400 space-y-1">
          {result.measurementNotes.map((note, idx) => (
            <div key={idx}>• {note}</div>
          ))}
        </div>
      )}
    </div>
  );
};
