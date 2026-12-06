import React from 'react';
import { Clock, Radar, RefreshCw, Square, Timer, Wifi } from 'lucide-react';
import { WifiCapabilities, WifiScanStatus } from '../../../types/wifi';

interface WifiScanToolbarProps {
  capabilities: WifiCapabilities | null;
  scanStatus: WifiScanStatus | null;
  selectedInterface: string;
  isScanning: boolean;
  onSelectInterface: (iface: string) => void;
  onScanNow: () => void;
  onStopScan: () => void;
  onRefreshPassive: () => void;
  onToggleAutoScan: (enabled: boolean, intervalSecs?: number) => void;
}

const AUTO_INTERVALS = [
  { label: '15s', value: 15 },
  { label: '30s', value: 30 },
  { label: '60s', value: 60 },
  { label: '120s', value: 120 },
  { label: '300s', value: 300 },
];

export const WifiScanToolbar: React.FC<WifiScanToolbarProps> = ({
  capabilities,
  scanStatus,
  selectedInterface,
  isScanning,
  onSelectInterface,
  onScanNow,
  onStopScan,
  onRefreshPassive,
  onToggleAutoScan,
}) => {
  const interfaces = capabilities?.interfaces ?? [];
  const canScan = Boolean(capabilities?.canScan && interfaces.length > 0);
  const autoEnabled = Boolean(scanStatus?.autoScanEnabled);
  const autoInterval = scanStatus?.autoScanIntervalSecs ?? 30;

  const lastScanText = scanStatus?.lastScanCompletedMs
    ? new Date(scanStatus.lastScanCompletedMs).toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Not scanned yet';

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2">
          <Wifi className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-200 font-mono-num uppercase tracking-wider">
            Adapter
          </span>
        </div>

        <select
          value={selectedInterface}
          onChange={(e) => onSelectInterface(e.target.value)}
          disabled={interfaces.length === 0}
          aria-label="Select Wi-Fi adapter"
          className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num min-w-[190px]"
        >
          {interfaces.length === 0 ? (
            <option value="">No wireless adapter detected</option>
          ) : (
            interfaces.map((iface) => (
              <option key={iface.name} value={iface.name}>
                {iface.displayName} ({iface.stateLabel}
                {iface.supports6ghz ? ' · 6 GHz' : ''})
              </option>
            ))
          )}
        </select>

        <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400 px-2 py-1 rounded bg-[#080B10] border border-[#1A2633]">
          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
          <span>Last Scan: {lastScanText}</span>
          {scanStatus && scanStatus.networkCount > 0 && (
            <span className="text-cyan-300">· {scanStatus.networkCount} APs</span>
          )}
        </div>

        {scanStatus?.warning && (
          <span className="text-[11px] font-mono-num text-amber-300">
            {scanStatus.warning}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Manual Scan / Stop Scan */}
        {!isScanning ? (
          <button
            type="button"
            disabled={!canScan}
            onClick={onScanNow}
            className={`px-3 py-1.5 rounded border text-xs font-mono-num inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              canScan
                ? 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/40 text-cyan-200 cursor-pointer'
                : 'bg-[#101720] border-[#1A2633] text-slate-500 cursor-not-allowed'
            }`}
          >
            <Radar className="w-3.5 h-3.5" />
            <span>Scan Now</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStopScan}
            className="px-3 py-1.5 rounded border bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-200 text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>Stop Scan</span>
          </button>
        )}

        {/* Passive Refresh (Connection + Signal Telemetry only) */}
        <button
          type="button"
          onClick={onRefreshPassive}
          className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          title="Refresh current Wi-Fi link telemetry without triggering an active hardware scan"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isScanning ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>

        {/* Opt-in Auto Refresh Scan */}
        <div className="inline-flex items-center gap-1.5 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1">
          <button
            type="button"
            disabled={!canScan}
            onClick={() => onToggleAutoScan(!autoEnabled, autoInterval)}
            className={`px-2 py-0.5 rounded text-[11px] font-mono-num inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
              autoEnabled
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            } ${!canScan ? 'opacity-50 cursor-not-allowed' : ''}`}
            title="Opt-in periodic active Wi-Fi scan (disabled by default)"
          >
            <Timer className="w-3 h-3" />
            <span>Auto Scan: {autoEnabled ? 'On' : 'Off'}</span>
          </button>

          <select
            value={autoInterval}
            disabled={!canScan}
            onChange={(e) => onToggleAutoScan(autoEnabled, Number(e.target.value))}
            aria-label="Auto scan interval"
            className="bg-[#0B1118] border border-[#1A2633] rounded px-1.5 py-0.5 text-[11px] font-mono-num text-slate-300 focus:outline-none"
          >
            {AUTO_INTERVALS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
