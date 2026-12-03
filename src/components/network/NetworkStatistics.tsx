import React from 'react';
import { BarChart3 } from 'lucide-react';
import { BandwidthUnit, NetworkStatistics as NetworkStatisticsType } from '../../types/network';
import { formatBandwidthRate, formatBytes } from '../../utils/formatters';

interface NetworkStatisticsProps {
  statistics?: NetworkStatisticsType;
  unit: BandwidthUnit;
  selectedInterface: string;
}

function formatCounter(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return val.toLocaleString();
}

export const NetworkStatistics: React.FC<NetworkStatisticsProps> = ({
  statistics,
  unit,
  selectedInterface,
}) => {
  if (!statistics) return null;

  const totalDropped =
    statistics.rxDropped !== null || statistics.txDropped !== null
      ? (statistics.rxDropped ?? 0) + (statistics.txDropped ?? 0)
      : null;

  const metrics = [
    {
      label: 'Total Bytes RX',
      value: formatBytes(statistics.totalBytesRx),
      sub: `Session: ${formatBytes(statistics.sessionBytesRx)}`,
      tone: 'text-emerald-400',
    },
    {
      label: 'Total Bytes TX',
      value: formatBytes(statistics.totalBytesTx),
      sub: `Session: ${formatBytes(statistics.sessionBytesTx)}`,
      tone: 'text-sky-400',
    },
    {
      label: 'Total Packets RX',
      value: formatCounter(statistics.totalPacketsRx),
      sub: `Current DL: ${formatBandwidthRate(statistics.currentDownloadSpeedBytesSec, unit)}`,
      tone: 'text-slate-100',
    },
    {
      label: 'Total Packets TX',
      value: formatCounter(statistics.totalPacketsTx),
      sub: `Current UL: ${formatBandwidthRate(statistics.currentUploadSpeedBytesSec, unit)}`,
      tone: 'text-slate-100',
    },
    {
      label: 'Peak DL / UL Speed',
      value: `${formatBandwidthRate(statistics.peakDownloadSpeedBytesSec, unit)}`,
      sub: `UL Peak: ${formatBandwidthRate(statistics.peakUploadSpeedBytesSec, unit)}`,
      tone: 'text-cyan-400',
    },
    {
      label: 'Dropped Packets',
      value: formatCounter(totalDropped),
      sub: `RX: ${formatCounter(statistics.rxDropped)} · TX: ${formatCounter(statistics.txDropped)}`,
      tone: totalDropped && totalDropped > 0 ? 'text-amber-400' : 'text-slate-200',
    },
    {
      label: 'RX Errors',
      value: formatCounter(statistics.rxErrors),
      sub:
        statistics.packetLossPercent !== null && statistics.packetLossPercent !== undefined
          ? `Loss/Error Rate: ${statistics.packetLossPercent.toFixed(2)}%`
          : 'Loss rate: N/A',
      tone:
        statistics.rxErrors && statistics.rxErrors > 0 ? 'text-rose-400' : 'text-slate-200',
    },
    {
      label: 'TX Errors',
      value: formatCounter(statistics.txErrors),
      sub: `${statistics.activeInterfacesCount} active / ${statistics.totalInterfacesCount} total links`,
      tone:
        statistics.txErrors && statistics.txErrors > 0 ? 'text-rose-400' : 'text-slate-200',
    },
  ];

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
            Network Interface Statistics
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
            Scope:{' '}
            <span className="text-slate-200">
              {selectedInterface === 'all' ? 'All Non-Loopback Interfaces' : selectedInterface}
            </span>
            {' · '}OS cumulative counters &amp; error diagnostics
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="bg-[#101720] border border-[#14202c] rounded-lg p-3 flex flex-col justify-between min-w-0"
          >
            <div className="text-[11px] text-slate-400 truncate">{m.label}</div>
            <div className={`text-sm font-bold mt-1 truncate ${m.tone}`}>{m.value}</div>
            <div className="text-[10px] text-slate-500 mt-1 truncate">{m.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
