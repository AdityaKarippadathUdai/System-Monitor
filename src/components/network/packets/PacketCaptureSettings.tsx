import React from 'react';
import { Settings, X } from 'lucide-react';
import {
  PacketCaptureConfig,
  PacketCaptureInterface,
  PacketCapturePermissions,
  PacketCaptureStatus,
} from '../../../types/packet';

interface PacketCaptureSettingsProps {
  open: boolean;
  config: PacketCaptureConfig;
  interfaces: PacketCaptureInterface[];
  permissions: PacketCapturePermissions | null;
  status: PacketCaptureStatus | null;
  captureFilterDraft: string;
  onUpdateConfig: (patch: Partial<PacketCaptureConfig>) => void;
  onChangeCaptureFilterDraft: (expr: string) => void;
  onClose: () => void;
}

export const PacketCaptureSettings: React.FC<PacketCaptureSettingsProps> = ({
  open,
  config,
  interfaces,
  permissions,
  status,
  captureFilterDraft,
  onUpdateConfig,
  onChangeCaptureFilterDraft,
  onClose,
}) => {
  if (!open) return null;

  const capturing = Boolean(status?.capturing);
  const bpfSupported = Boolean(permissions?.bpfFilterSupported);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg max-w-xl w-full p-5 space-y-4 font-mono-num">
        <div className="flex items-center justify-between pb-3 border-b border-[#141E28]">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">Packet Capture Settings</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-[#101720] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {capturing && (
          <div className="bg-[#080B10] border border-amber-500/35 rounded px-3 py-2 text-xs text-amber-300">
            Capture is currently running. Stop and restart capture for modified capture settings to apply.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2 space-y-1">
            <label className="text-slate-400 block">Network Interface</label>
            <select
              value={config.interfaceName}
              onChange={(e) => onUpdateConfig({ interfaceName: e.target.value })}
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-slate-200"
            >
              {interfaces.map((iface) => (
                <option key={iface.name} value={iface.name}>
                  {iface.name} — {iface.type.toUpperCase()} ({iface.isUp ? 'UP' : 'DOWN'})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Max Retained Packets</label>
            <input
              type="number"
              min={100}
              max={50000}
              step={500}
              value={config.maxPackets}
              onChange={(e) =>
                onUpdateConfig({ maxPackets: Math.max(100, Math.min(50000, Number(e.target.value) || 5000)) })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-slate-200"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Max Ring Buffer Memory (MB)</label>
            <input
              type="number"
              min={4}
              max={256}
              step={4}
              value={config.maxMemoryMb}
              onChange={(e) =>
                onUpdateConfig({ maxMemoryMb: Math.max(4, Math.min(256, Number(e.target.value) || 32)) })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-slate-200"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Snaplen (Bytes per packet)</label>
            <select
              value={config.snaplen}
              onChange={(e) => onUpdateConfig({ snaplen: Number(e.target.value) })}
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-slate-200"
            >
              <option value={128}>128 B (Headers only)</option>
              <option value={256}>256 B</option>
              <option value={512}>512 B</option>
              <option value={1518}>1518 B (Standard Ethernet)</option>
              <option value={2048}>2048 B (Default)</option>
              <option value={4096}>4096 B</option>
              <option value={65535}>65535 B (Full packet)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Kernel Buffer Size (KB)</label>
            <input
              type="number"
              min={512}
              max={65536}
              step={512}
              value={config.bufferSizeKb}
              onChange={(e) =>
                onUpdateConfig({ bufferSizeKb: Math.max(512, Math.min(65536, Number(e.target.value) || 4096)) })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-slate-200"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Duration Limit (seconds, optional)</label>
            <input
              type="number"
              min={0}
              max={86400}
              value={config.durationLimitSecs ?? ''}
              placeholder="Unlimited"
              onChange={(e) =>
                onUpdateConfig({
                  durationLimitSecs: e.target.value && Number(e.target.value) > 0 ? Number(e.target.value) : null,
                })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-slate-200"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-slate-400 block">Kernel BPF Capture Filter</label>
            <input
              type="text"
              disabled={!bpfSupported}
              value={captureFilterDraft}
              onChange={(e) => onChangeCaptureFilterDraft(e.target.value)}
              placeholder={
                bpfSupported
                  ? 'Optional BPF expression (e.g. tcp port 443)'
                  : 'Unavailable without libpcap/Npcap'
              }
              className={`w-full bg-[#080B10] border border-[#1A2633] rounded px-3 py-2 text-slate-200 ${
                !bpfSupported ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            />
          </div>

          <div className="sm:col-span-2 bg-[#080B10] border border-[#1A2633] rounded p-3 space-y-1">
            <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.promiscuous}
                onChange={(e) => onUpdateConfig({ promiscuous: e.target.checked })}
                className="accent-cyan-500"
              />
              <span className="font-semibold">Enable Promiscuous Mode (Opt-In)</span>
            </label>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Off by default. On switched Ethernet and encrypted Wi-Fi networks, promiscuous mode may still only observe traffic addressed to or broadcast to this host.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#141E28]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
