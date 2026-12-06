import React, { useEffect, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  Radio,
  Settings,
  Square,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  PacketCaptureConfig,
  PacketCaptureInterface,
  PacketCapturePermissions,
  PacketCaptureStatus,
} from '../../../types/packet';
import { formatBytes, formatUptime } from '../../../utils/formatters';

interface PacketCaptureToolbarProps {
  interfaces: PacketCaptureInterface[];
  permissions: PacketCapturePermissions | null;
  status: PacketCaptureStatus | null;
  config: PacketCaptureConfig;
  isStarting: boolean;
  onSelectInterface: (name: string) => void;
  onStartCapture: () => void;
  onStopCapture: () => void;
  onPauseDisplay: () => void;
  onResumeDisplay: () => void;
  onClearCapture: () => void;
  onOpenSettings: () => void;
  onOpenExport: () => void;
}

export const PacketCaptureToolbar: React.FC<PacketCaptureToolbarProps> = ({
  interfaces,
  permissions,
  status,
  config,
  isStarting,
  onSelectInterface,
  onStartCapture,
  onStopCapture,
  onPauseDisplay,
  onResumeDisplay,
  onClearCapture,
  onOpenSettings,
  onOpenExport,
}) => {
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const capturing = Boolean(status?.capturing);
  const displayPaused = Boolean(status?.displayPaused);
  const selectedIfaceObj = interfaces.find((i) => i.name === config.interfaceName) || null;
  const canStart =
    !capturing &&
    !isStarting &&
    Boolean(permissions?.available) &&
    Boolean(selectedIfaceObj?.captureSupported);

  useEffect(() => {
    if (!capturing || !status?.startedAtMs) {
      setElapsedSecs(0);
      return;
    }
    const updateElapsed = () => {
      setElapsedSecs(Math.max(0, Math.floor((Date.now() - status.startedAtMs!) / 1000)));
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [capturing, status?.startedAtMs]);

  const stateLabel = capturing
    ? displayPaused
      ? 'Capturing (Display Paused)'
      : 'Capturing'
    : status?.state === 'permission_required'
    ? 'Permission Required'
    : status?.state === 'backend_missing'
    ? 'Backend Missing'
    : status?.state === 'interface_unavailable'
    ? 'Interface Unavailable'
    : 'Stopped';

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`p-2 rounded border shrink-0 ${
              capturing
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                : 'bg-cyan-500/10 border-cyan-500/20 text-cyan-400'
            }`}
          >
            <Radio className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-100 tracking-wide">
                Live Packet Monitor
              </h2>
              <span
                className={`text-[11px] font-mono-num font-semibold ${
                  capturing
                    ? displayPaused
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                    : 'text-slate-400'
                }`}
              >
                · {stateLabel}
              </span>
            </div>
            <p className="text-[11px] font-mono-num text-slate-400 truncate">
              Backend: {status?.backend || permissions?.backend || 'Checking...'}
              {status?.activeInterface ? ` · Interface: ${status.activeInterface}` : ''}
              {capturing ? ` · Elapsed: ${formatUptime(elapsedSecs)}` : ''}
              {status?.linkLayer ? ` · Link: ${status.linkLayer}` : ''}
              {status?.retainedPackets
                ? ` · Buffer: ${status.retainedPackets.toLocaleString()}/${status.maxPackets.toLocaleString()} (${formatBytes(status.memoryUsedBytes)})`
                : ''}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {!capturing ? (
            <button
              type="button"
              disabled={!canStart}
              onClick={onStartCapture}
              className={`px-3 py-1.5 rounded border text-xs font-mono-num inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                canStart
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300 cursor-pointer'
                  : 'bg-[#101720] border-[#1A2633] text-slate-500 cursor-not-allowed'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isStarting ? 'Starting...' : 'Start Capture'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopCapture}
              className="px-3 py-1.5 rounded border bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-300 text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop Capture</span>
            </button>
          )}

          {capturing && (
            <button
              type="button"
              onClick={displayPaused ? onResumeDisplay : onPauseDisplay}
              className={`px-2.5 py-1.5 rounded border text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                displayPaused
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300'
                  : 'bg-[#101720] hover:bg-[#16202C] border-[#1A2633] text-slate-200'
              }`}
              title="Pausing display stops live UI updates while keeping background packet capture active"
            >
              {displayPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Resume Display</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  <span>Pause Display</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onClearCapture}
            className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5 text-slate-400" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            disabled={!status || status.retainedPackets === 0}
            onClick={onOpenExport}
            className={`px-2.5 py-1.5 rounded border text-xs font-mono-num inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              status && status.retainedPackets > 0
                ? 'bg-[#101720] hover:bg-[#16202C] border-[#1A2633] text-cyan-300 cursor-pointer'
                : 'bg-[#101720] border-[#1A2633] text-slate-500 cursor-not-allowed'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5 text-slate-400" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Interface Selection Row */}
      <div className="pt-2.5 border-t border-[#141E28] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <label
            htmlFor="packet-interface-select"
            className="text-[11px] font-mono-num text-slate-400 uppercase tracking-wider shrink-0"
          >
            Capture Interface
          </label>
          <select
            id="packet-interface-select"
            disabled={capturing}
            value={config.interfaceName}
            onChange={(e) => onSelectInterface(e.target.value)}
            className={`bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num min-w-[260px] max-w-full ${
              capturing ? 'opacity-65 cursor-not-allowed' : ''
            }`}
          >
            {interfaces.length === 0 ? (
              <option value="">No interfaces discovered</option>
            ) : (
              interfaces.map((iface) => (
                <option key={iface.name} value={iface.name}>
                  {iface.name} — {iface.type.toUpperCase()} ({iface.isUp ? 'UP' : 'DOWN'}
                  {iface.ip4 ? ` · ${iface.ip4}` : iface.ip6 ? ` · ${iface.ip6}` : ''}
                  {!iface.captureSupported ? ' · Unavailable' : ''})
                </option>
              ))
            )}
          </select>

          {selectedIfaceObj && (
            <span className="text-[11px] font-mono-num text-slate-400 truncate">
              {selectedIfaceObj.mac ? `MAC ${selectedIfaceObj.mac}` : 'No MAC'}
              {selectedIfaceObj.ip4 ? ` · IPv4 ${selectedIfaceObj.ip4}` : ''}
              {selectedIfaceObj.ip6 ? ` · IPv6 ${selectedIfaceObj.ip6}` : ''}
            </span>
          )}
        </div>

        <div className="text-[11px] font-mono-num text-slate-400 flex flex-wrap items-center gap-3">
          <span>Snaplen: {config.snaplen} B</span>
          <span>Promiscuous: {config.promiscuous ? 'On' : 'Off'}</span>
          {status?.activeBpfFilter && (
            <span className="text-cyan-300">BPF: {status.activeBpfFilter}</span>
          )}
        </div>
      </div>

      {selectedIfaceObj && !selectedIfaceObj.captureSupported && selectedIfaceObj.unavailableReason && (
        <div className="bg-[#080B10] border border-amber-500/30 rounded px-3 py-2 text-xs text-amber-300 flex items-center gap-2 font-mono-num">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{selectedIfaceObj.unavailableReason}</span>
        </div>
      )}
    </div>
  );
};
