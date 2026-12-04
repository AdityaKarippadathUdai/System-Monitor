import React from 'react';
import {
  Layers,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Upload,
  TrendingUp,
} from 'lucide-react';
import {
  ApplicationNetworkSummary,
  BandwidthUnit,
  ProcessNetworkUsage,
} from '../../../types/system';
import { formatBandwidthRate, formatBytes } from '../../../utils/formatters';

interface ApplicationUsageCardsProps {
  processes: ProcessNetworkUsage[];
  summary: ApplicationNetworkSummary | null;
  unit: BandwidthUnit;
  onSelectApp?: (pid: number) => void;
}

export const ApplicationUsageCards: React.FC<ApplicationUsageCardsProps> = ({
  processes,
  summary,
  unit,
  onSelectApp,
}) => {
  const activeCount = processes.filter(
    (p) =>
      p.activeConnections > 0 ||
      (p.downloadSpeedBytesSec ?? 0) > 0 ||
      (p.uploadSpeedBytesSec ?? 0) > 0
  ).length;

  const measuredProcs = processes.filter((p) => p.isMeasured);
  const hasMeasured = measuredProcs.length > 0;

  const totalDlSpeed = hasMeasured
    ? measuredProcs.reduce((acc, p) => acc + (p.downloadSpeedBytesSec ?? 0), 0)
    : summary?.totalDownloadSpeedBytesSec ?? null;

  const totalUlSpeed = hasMeasured
    ? measuredProcs.reduce((acc, p) => acc + (p.uploadSpeedBytesSec ?? 0), 0)
    : summary?.totalUploadSpeedBytesSec ?? null;

  const totalDlBytes = hasMeasured
    ? measuredProcs.reduce((acc, p) => acc + (p.totalDownloadedBytes ?? 0), 0)
    : summary?.totalDownloadedBytes ?? null;

  const totalUlBytes = hasMeasured
    ? measuredProcs.reduce((acc, p) => acc + (p.totalUploadedBytes ?? 0), 0)
    : summary?.totalUploadedBytes ?? null;

  const liveTopConsumer = hasMeasured
    ? [...measuredProcs].sort(
        (a, b) =>
          (b.combinedSpeedBytesSec ?? 0) - (a.combinedSpeedBytesSec ?? 0) ||
          (b.combinedTotalBytes ?? 0) - (a.combinedTotalBytes ?? 0)
      )[0]
    : null;

  const histTopConsumer = !liveTopConsumer ? summary?.topConsumer ?? null : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 font-mono-num">
      {/* 1. Active Network Applications */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
          <span>Active Apps</span>
          <Layers className="w-3.5 h-3.5 text-cyan-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">{activeCount}</div>
        <div className="text-[11px] text-slate-500 mt-1 truncate">
          {processes.length} total · {measuredProcs.length} measured
        </div>
      </div>

      {/* 2. Total Application Download Speed */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
          <span>App Download</span>
          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
        </div>
        <div className="text-xl font-bold text-emerald-400">
          {totalDlSpeed !== null ? formatBandwidthRate(totalDlSpeed, unit) : 'N/A'}
        </div>
        <div className="text-[11px] text-slate-500 mt-1 truncate">
          {totalDlSpeed !== null ? 'Measured sum across apps' : 'Kernel counters required'}
        </div>
      </div>

      {/* 3. Total Application Upload Speed */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
          <span>App Upload</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-sky-400" />
        </div>
        <div className="text-xl font-bold text-sky-400">
          {totalUlSpeed !== null ? formatBandwidthRate(totalUlSpeed, unit) : 'N/A'}
        </div>
        <div className="text-[11px] text-slate-500 mt-1 truncate">
          {totalUlSpeed !== null ? 'Measured sum across apps' : 'Kernel counters required'}
        </div>
      </div>

      {/* 4. Total Downloaded Data */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
          <span>App Received</span>
          <Download className="w-3.5 h-3.5 text-emerald-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">
          {totalDlBytes !== null ? formatBytes(totalDlBytes) : 'N/A'}
        </div>
        <div className="text-[11px] text-slate-500 mt-1 truncate">
          {summary ? `24h: ${formatBytes(summary.dailyUsage.downloadedBytes)}` : 'Cumulative app RX'}
        </div>
      </div>

      {/* 5. Total Uploaded Data */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
          <span>App Transmitted</span>
          <Upload className="w-3.5 h-3.5 text-sky-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">
          {totalUlBytes !== null ? formatBytes(totalUlBytes) : 'N/A'}
        </div>
        <div className="text-[11px] text-slate-500 mt-1 truncate">
          {summary ? `24h: ${formatBytes(summary.dailyUsage.uploadedBytes)}` : 'Cumulative app TX'}
        </div>
      </div>

      {/* 6. Top Bandwidth Consumer */}
      <button
        type="button"
        disabled={!liveTopConsumer && !histTopConsumer}
        onClick={() => {
          const targetPid = liveTopConsumer?.pid ?? histTopConsumer?.pid;
          if (targetPid && onSelectApp) onSelectApp(targetPid);
        }}
        className="bg-[#0B1118] border border-[#1A2633] hover:border-cyan-500/40 disabled:hover:border-[#1A2633] rounded-lg p-3.5 text-left transition-colors cursor-pointer disabled:cursor-default"
      >
        <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider mb-1.5">
          <span>Top Consumer</span>
          <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
        </div>
        <div className="text-base font-bold text-slate-100 truncate">
          {liveTopConsumer?.name || histTopConsumer?.name || '—'}
        </div>
        <div className="text-[11px] text-slate-400 mt-1 truncate">
          {liveTopConsumer
            ? `${formatBandwidthRate(liveTopConsumer.combinedSpeedBytesSec, unit)} · ${formatBytes(
                liveTopConsumer.combinedTotalBytes
              )}`
            : histTopConsumer
            ? formatBytes(
                histTopConsumer.totalDownloadedBytes + histTopConsumer.totalUploadedBytes
              )
            : 'No measured byte traffic'}
        </div>
      </button>
    </div>
  );
};
