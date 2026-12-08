import React from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Gauge,
  Radio,
  ShieldCheck,
  Waves,
  WifiOff,
} from 'lucide-react';
import { NetworkQualityDashboard } from '../../../types/speed-test';

interface SpeedTestDashboardProps {
  dashboard: NetworkQualityDashboard;
}

function formatMbps(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return 'Not tested';
  return `${val.toFixed(2)} Mbps`;
}

function formatMs(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return 'Not tested';
  return `${val.toFixed(1)} ms`;
}

export const SpeedTestDashboard: React.FC<SpeedTestDashboardProps> = ({ dashboard }) => {
  const latest = dashboard.latestSpeedTest;
  const progress = dashboard.progress;

  const dlDisplay = progress.isRunning && progress.currentDownloadMbps != null
    ? progress.currentDownloadMbps
    : latest?.downloadMbps ?? null;
  const ulDisplay = progress.isRunning && progress.currentUploadMbps != null
    ? progress.currentUploadMbps
    : latest?.uploadMbps ?? null;
  const idleLatDisplay = latest?.idleLatencyMs ?? dashboard.latencyStats.currentMs ?? null;
  const dlLatDisplay = progress.isRunning && progress.downloadLatencyMs != null
    ? progress.downloadLatencyMs
    : latest?.downloadLatencyMs ?? null;
  const ulLatDisplay = progress.isRunning && progress.uploadLatencyMs != null
    ? progress.uploadLatencyMs
    : latest?.uploadLatencyMs ?? null;
  const jitterDisplay = dashboard.jitter.currentJitterMs ?? latest?.jitterMs ?? null;
  const lossDisplay = dashboard.packetLoss.packetLossPercent ?? latest?.packetLossPercent ?? null;

  const stabilityColor =
    dashboard.stability.state === 'connected'
      ? 'text-emerald-400'
      : dashboard.stability.state === 'offline'
      ? 'text-red-400'
      : dashboard.stability.state === 'degraded' || dashboard.stability.state === 'dns_degraded'
      ? 'text-amber-400'
      : 'text-slate-400';

  const lossColor =
    lossDisplay == null
      ? 'text-slate-400'
      : lossDisplay === 0
      ? 'text-emerald-400'
      : lossDisplay < 2
      ? 'text-amber-400'
      : 'text-red-400';

  const cards = [
    {
      label: 'Download Speed',
      value: formatMbps(dlDisplay),
      sub: latest?.serverName
        ? `${latest.serverName}`
        : 'Manual test required',
      valueClass: dlDisplay != null ? 'text-cyan-300' : 'text-slate-400',
      icon: ArrowDown,
      iconClass: 'text-cyan-400',
    },
    {
      label: 'Upload Speed',
      value: formatMbps(ulDisplay),
      sub: latest?.probeMethod
        ? `Method: ${latest.probeMethod.toUpperCase()}`
        : 'Manual test required',
      valueClass: ulDisplay != null ? 'text-emerald-300' : 'text-slate-400',
      icon: ArrowUp,
      iconClass: 'text-emerald-400',
    },
    {
      label: 'Idle Latency',
      value: formatMs(idleLatDisplay),
      sub:
        dashboard.latencyStats.sampleCount > 0
          ? `Avg ${formatMs(dashboard.latencyStats.avgMs)} (${dashboard.latencyStats.window})`
          : 'Unmeasured',
      valueClass: idleLatDisplay != null ? 'text-slate-100' : 'text-slate-400',
      icon: Gauge,
      iconClass: 'text-cyan-400',
    },
    {
      label: 'Download Latency',
      value: formatMs(dlLatDisplay),
      sub:
        dlLatDisplay != null && idleLatDisplay != null
          ? `Loaded delta +${Math.max(0, dlLatDisplay - idleLatDisplay).toFixed(1)} ms`
          : 'Measured during download',
      valueClass: dlLatDisplay != null ? 'text-slate-100' : 'text-slate-400',
      icon: Activity,
      iconClass: 'text-sky-400',
    },
    {
      label: 'Upload Latency',
      value: formatMs(ulLatDisplay),
      sub:
        ulLatDisplay != null && idleLatDisplay != null
          ? `Loaded delta +${Math.max(0, ulLatDisplay - idleLatDisplay).toFixed(1)} ms`
          : 'Measured during upload',
      valueClass: ulLatDisplay != null ? 'text-slate-100' : 'text-slate-400',
      icon: Radio,
      iconClass: 'text-indigo-400',
    },
    {
      label: 'Jitter',
      value: formatMs(jitterDisplay),
      sub:
        dashboard.jitter.avgJitterMs != null
          ? `Avg ${dashboard.jitter.avgJitterMs.toFixed(1)} ms · ${dashboard.jitter.sampleCount} deltas`
          : 'Requires >= 2 RTT samples',
      valueClass: jitterDisplay != null ? 'text-slate-100' : 'text-slate-400',
      icon: Waves,
      iconClass: 'text-amber-400',
    },
    {
      label: 'Packet Loss',
      value: lossDisplay != null ? `${lossDisplay.toFixed(2)}%` : 'Not tested',
      sub:
        dashboard.packetLoss.probesSent > 0
          ? `${dashboard.packetLoss.probesReceived}/${dashboard.packetLoss.probesSent} replies`
          : 'Run Packet Loss session',
      valueClass: lossColor,
      icon: WifiOff,
      iconClass: 'text-amber-400',
    },
    {
      label: 'Connection Stability',
      value: dashboard.stability.label,
      sub:
        dashboard.stability.uptimePercent != null
          ? `Uptime ${dashboard.stability.uptimePercent.toFixed(1)}% · ${dashboard.stability.interruptionCount} drops`
          : 'Enable monitor or run probe',
      valueClass: stabilityColor,
      icon: ShieldCheck,
      iconClass: 'text-emerald-400',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-num text-slate-400 uppercase tracking-wider">
                {card.label}
              </span>
              <Icon className={`w-3.5 h-3.5 shrink-0 ${card.iconClass}`} />
            </div>
            <div className={`text-lg font-bold font-mono-num leading-tight ${card.valueClass}`}>
              {card.value}
            </div>
            <div className="text-[11px] font-mono-num text-slate-400 truncate">
              {card.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
};
