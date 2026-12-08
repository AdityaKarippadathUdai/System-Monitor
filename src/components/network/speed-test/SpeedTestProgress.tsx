import React from 'react';
import { SpeedTestProgress as SpeedTestProgressType, SpeedTestStage } from '../../../types/speed-test';

interface SpeedTestProgressProps {
  progress: SpeedTestProgressType;
}

const STAGES: { key: SpeedTestStage; label: string }[] = [
  { key: 'preparing_test', label: 'Preparing' },
  { key: 'measuring_idle_latency', label: 'Idle Latency' },
  { key: 'testing_download', label: 'Download' },
  { key: 'testing_upload', label: 'Upload' },
  { key: 'completed', label: 'Completed' },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SpeedTestProgress: React.FC<SpeedTestProgressProps> = ({ progress }) => {
  if (progress.stage === 'idle' && !progress.isRunning) {
    return null;
  }

  const activeIdx = STAGES.findIndex((s) => s.key === progress.stage);
  const pct = Math.max(0, Math.min(100, Math.round(progress.percentComplete)));

  const barTone =
    progress.stage === 'error'
      ? 'bg-red-500'
      : progress.stage === 'cancelled'
      ? 'bg-amber-500'
      : 'bg-cyan-400';

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-slate-100 font-semibold">{progress.stageLabel}</span>
          {progress.serverName && (
            <span className="text-slate-400">· Server: {progress.serverName}</span>
          )}
        </div>
        <span className="text-cyan-300 font-semibold">
          {pct}% · {progress.elapsedSecs.toFixed(1)}s
        </span>
      </div>

      {/* Linear Progress Track */}
      <div className="w-full h-2 bg-[#080B10] rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${barTone}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Stage Stepper */}
      <div className="grid grid-cols-5 gap-2 text-[11px]">
        {STAGES.map((st, idx) => {
          const isCurrent = st.key === progress.stage;
          const isDone = activeIdx > idx || progress.stage === 'completed';
          return (
            <div
              key={st.key}
              className={`px-2 py-1 rounded text-center truncate ${
                isCurrent
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : isDone
                  ? 'bg-[#080B10] text-emerald-400'
                  : 'bg-[#080B10] text-slate-500'
              }`}
            >
              {st.label}
            </div>
          );
        })}
      </div>

      {/* Live Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
        <div className="bg-[#080B10] rounded px-3 py-2">
          <span className="text-slate-400 block">Live Download</span>
          <span className="text-cyan-300 font-semibold">
            {progress.currentDownloadMbps != null
              ? `${progress.currentDownloadMbps.toFixed(2)} Mbps`
              : '—'}
          </span>
          <span className="text-slate-500 block">{formatBytes(progress.bytesDownloaded)}</span>
        </div>
        <div className="bg-[#080B10] rounded px-3 py-2">
          <span className="text-slate-400 block">Live Upload</span>
          <span className="text-emerald-300 font-semibold">
            {progress.currentUploadMbps != null
              ? `${progress.currentUploadMbps.toFixed(2)} Mbps`
              : '—'}
          </span>
          <span className="text-slate-500 block">{formatBytes(progress.bytesUploaded)}</span>
        </div>
        <div className="bg-[#080B10] rounded px-3 py-2">
          <span className="text-slate-400 block">Idle Latency</span>
          <span className="text-slate-200 font-semibold">
            {progress.currentLatencyMs != null ? `${progress.currentLatencyMs.toFixed(1)} ms` : '—'}
          </span>
        </div>
        <div className="bg-[#080B10] rounded px-3 py-2">
          <span className="text-slate-400 block">Loaded Latency (DL / UL)</span>
          <span className="text-slate-200 font-semibold">
            {progress.downloadLatencyMs != null ? `${progress.downloadLatencyMs.toFixed(1)} ms` : '—'}
            {' / '}
            {progress.uploadLatencyMs != null ? `${progress.uploadLatencyMs.toFixed(1)} ms` : '—'}
          </span>
        </div>
      </div>
    </div>
  );
};
