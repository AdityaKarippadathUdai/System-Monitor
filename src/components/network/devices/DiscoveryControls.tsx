import React, { useState } from 'react';
import {
  Play,
  RefreshCw,
  Square,
  Trash2,
  Clock,
  PauseCircle,
} from 'lucide-react';
import {
  DeviceDiscoveryInterface,
  DeviceDiscoveryStatus,
  DiscoveryMethod,
} from '../../../types/devices';
import { DISCOVERY_METHOD_LABELS } from './deviceFormatters';

interface DiscoveryControlsProps {
  interfaces: DeviceDiscoveryInterface[];
  selectedInterface: string;
  selectedMethod: DiscoveryMethod;
  status: DeviceDiscoveryStatus;
  isScanning: boolean;
  isBusy: boolean;
  onSelectInterface: (iface: string) => void;
  onSelectMethod: (method: DiscoveryMethod) => void;
  onStartDiscovery: () => void;
  onStopDiscovery: () => void;
  onRefreshDevices: () => void;
  onToggleAutoDiscovery: (enabled: boolean, intervalSecs?: number) => void;
  onClearHistory: () => void;
}

const AUTO_INTERVALS = [
  { label: '60s', value: 60 },
  { label: '2m', value: 120 },
  { label: '5m', value: 300 },
  { label: '15m', value: 900 },
];

export const DiscoveryControls: React.FC<DiscoveryControlsProps> = ({
  interfaces,
  selectedInterface,
  selectedMethod,
  status,
  isScanning,
  isBusy,
  onSelectInterface,
  onSelectMethod,
  onStartDiscovery,
  onStopDiscovery,
  onRefreshDevices,
  onToggleAutoDiscovery,
  onClearHistory,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  const progress = status.progress;
  const pct = Math.min(100, Math.max(0, Math.round(progress?.percentComplete ?? 0)));

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Target discovery interface"
            value={selectedInterface}
            onChange={(e) => onSelectInterface(e.target.value)}
            disabled={isScanning}
            className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-200 focus:border-cyan-500 focus:outline-none disabled:opacity-60"
          >
            <option value="auto">Interface: Auto (Active Local Subnet)</option>
            {interfaces.map((iface) => (
              <option key={iface.name} value={iface.name}>
                {iface.name} · {iface.ip4 || 'No IPv4'} ({iface.isUp ? 'UP' : 'DOWN'})
              </option>
            ))}
          </select>

          <select
            aria-label="Discovery method"
            value={selectedMethod}
            onChange={(e) => onSelectMethod(e.target.value as DiscoveryMethod)}
            disabled={isScanning}
            className="bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-200 focus:border-cyan-500 focus:outline-none disabled:opacity-60"
          >
            {(Object.keys(DISCOVERY_METHOD_LABELS) as DiscoveryMethod[]).map((m) => (
              <option key={m} value={m}>
                {DISCOVERY_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isScanning ? (
            <button
              type="button"
              onClick={onStartDiscovery}
              disabled={isBusy}
              className="px-3 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs font-mono-num font-semibold text-cyan-700 dark:text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Discovery</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopDiscovery}
              className="px-3 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-mono-num font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop Discovery</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefreshDevices}
            disabled={isScanning || isBusy}
            className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-500 ${isScanning ? 'animate-spin' : ''}`} />
            <span>Refresh Devices</span>
          </button>

          {/* Opt-in Auto Discovery Toggle */}
          <div className="inline-flex items-center gap-1.5 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1">
            <Clock className="w-3 h-3 text-slate-400" />
            <label className="inline-flex items-center gap-1.5 text-[11px] font-mono-num text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={status.autoDiscoveryEnabled}
                onChange={(e) => onToggleAutoDiscovery(e.target.checked, status.autoDiscoveryIntervalSecs)}
                className="accent-cyan-500 cursor-pointer"
              />
              <span>Auto</span>
            </label>
            <select
              aria-label="Auto-discovery interval"
              value={status.autoDiscoveryIntervalSecs}
              onChange={(e) => onToggleAutoDiscovery(status.autoDiscoveryEnabled, Number(e.target.value))}
              className="bg-transparent text-[11px] font-mono-num text-cyan-600 dark:text-cyan-300 focus:outline-none cursor-pointer"
            >
              {AUTO_INTERVALS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={isScanning || isBusy}
              className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-400" />
              <span>Clear History</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  onClearHistory();
                }}
                className="px-2.5 py-1.5 rounded bg-rose-500/20 border border-rose-500/40 text-xs font-mono-num text-rose-700 dark:text-rose-200 cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1.5 rounded bg-[#101720] border border-[#1A2633] text-xs font-mono-num text-slate-400 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Live Progress / Pause Indicator */}
      {(isScanning || status.pausedForSystemLoad || progress?.phase) && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num">
            <span className="text-slate-300 flex items-center gap-1.5">
              {status.pausedForSystemLoad && (
                <PauseCircle className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>
                {status.pausedForSystemLoad
                  ? 'Auto-discovery paused due to high CPU load'
                  : progress?.phase || 'Ready'}
              </span>
            </span>
            <span className="text-slate-400">
              {progress?.hostsTotal
                ? `${progress.hostsScanned}/${progress.hostsTotal} hosts · ${progress.devicesFound} found · ${pct}%`
                : status.lastScanDurationMs != null
                ? `Last scan: ${status.lastScanDurationMs} ms`
                : ''}
            </span>
          </div>
          {isScanning && (
            <div className="w-full h-1.5 rounded-full bg-[#080B10] overflow-hidden border border-[#1A2633]">
              <div
                className="h-full bg-cyan-500 transition-all duration-200"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
