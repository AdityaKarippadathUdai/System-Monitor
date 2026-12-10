import React, { useEffect, useState } from 'react';
import { Download, Save, Upload } from 'lucide-react';
import {
  DeviceDiscoverySettings,
  DeviceExportResult,
  DeviceExportScope,
  DiscoveryMethod,
  OuiImportResult,
} from '../../../types/devices';
import { DISCOVERY_METHOD_LABELS } from './deviceFormatters';

interface DiscoverySettingsExportProps {
  settings: DeviceDiscoverySettings;
  selectedCount: number;
  isBusy: boolean;
  lastExportResult: DeviceExportResult | null;
  lastOuiImportResult: OuiImportResult | null;
  onSaveSettings: (settings: DeviceDiscoverySettings) => Promise<void>;
  onImportOui: (filePath: string) => Promise<OuiImportResult>;
  onExport: (format: 'csv' | 'json', scope: DeviceExportScope, filePath?: string) => Promise<void>;
}

export const DiscoverySettingsExport: React.FC<DiscoverySettingsExportProps> = ({
  settings,
  selectedCount,
  isBusy,
  lastExportResult,
  lastOuiImportResult,
  onSaveSettings,
  onImportOui,
  onExport,
}) => {
  const [form, setForm] = useState<DeviceDiscoverySettings>(settings);
  const [portsInput, setPortsInput] = useState(settings.tcpProbePorts.join(', '));
  const [ouiPath, setOuiPath] = useState(settings.ouiDbPath || '');
  const [exportScope, setExportScope] = useState<DeviceExportScope>('all');
  const [exportPath, setExportPath] = useState('');
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    setForm(settings);
    setPortsInput(settings.tcpProbePorts.join(', '));
    if (settings.ouiDbPath) setOuiPath(settings.ouiDbPath);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPorts = portsInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535)
      .slice(0, 32);

    await onSaveSettings({
      ...form,
      tcpProbePorts: parsedPorts.length > 0 ? parsedPorts : form.tcpProbePorts,
    });
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 2500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Discovery Settings */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3"
      >
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 border-b border-[#1A2633] pb-2">
          Discovery Scope, Probing &amp; Retention Settings
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">
              Default Discovery Method
            </label>
            <select
              value={form.defaultMethod}
              onChange={(e) =>
                setForm({ ...form, defaultMethod: e.target.value as DiscoveryMethod })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200"
            >
              {(Object.keys(DISCOVERY_METHOD_LABELS) as DiscoveryMethod[]).map((m) => (
                <option key={m} value={m}>
                  {DISCOVERY_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">
              Max Hosts per Subnet (≤ 1024)
            </label>
            <input
              type="number"
              min={16}
              max={1024}
              value={form.maxSubnetHosts}
              onChange={(e) =>
                setForm({ ...form, maxSubnetHosts: Math.min(1024, Math.max(16, Number(e.target.value) || 254)) })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 font-mono-num text-slate-200"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">
              Probe Concurrency (4–48)
            </label>
            <input
              type="number"
              min={4}
              max={48}
              value={form.probeConcurrency}
              onChange={(e) =>
                setForm({ ...form, probeConcurrency: Math.min(48, Math.max(4, Number(e.target.value) || 24)) })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 font-mono-num text-slate-200"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">
              Probe Timeout (ms)
            </label>
            <input
              type="number"
              min={150}
              max={5000}
              value={form.probeTimeoutMs}
              onChange={(e) =>
                setForm({ ...form, probeTimeoutMs: Math.min(5000, Math.max(150, Number(e.target.value) || 500)) })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 font-mono-num text-slate-200"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">
              High CPU Auto-Pause Threshold (%)
            </label>
            <input
              type="number"
              min={25}
              max={99}
              value={form.pauseUnderHighCpuPercent}
              onChange={(e) =>
                setForm({
                  ...form,
                  pauseUnderHighCpuPercent: Math.min(99, Math.max(25, Number(e.target.value) || 85)),
                })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 font-mono-num text-slate-200"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase text-slate-400 mb-1">
              History Retention (Days)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={form.retentionDays}
              onChange={(e) =>
                setForm({ ...form, retentionDays: Math.min(365, Math.max(1, Number(e.target.value) || 30)) })
              }
              className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 font-mono-num text-slate-200"
            />
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enableIcmpProbes}
              onChange={(e) => setForm({ ...form, enableIcmpProbes: e.target.checked })}
              className="accent-cyan-500"
            />
            <span>Enable OS ICMP echo probes during active discovery</span>
          </label>
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enableTcpPortProbes}
              onChange={(e) => setForm({ ...form, enableTcpPortProbes: e.target.checked })}
              className="accent-cyan-500"
            />
            <span>Enable optional conservative TCP port checks (local subnet only)</span>
          </label>
          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enableSecurityIntegration}
              onChange={(e) =>
                setForm({ ...form, enableSecurityIntegration: e.target.checked })
              }
              className="accent-cyan-500"
            />
            <span>Send informational device-change alerts to Network Security Monitor</span>
          </label>
        </div>

        <div>
          <label className="block text-[10px] uppercase text-slate-400 mb-1">
            Conservative TCP Ports (comma-separated)
          </label>
          <input
            type="text"
            value={portsInput}
            onChange={(e) => setPortsInput(e.target.value)}
            className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-200"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isBusy}
            className="px-3 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-mono-num font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savedFlag ? 'Settings Saved' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* OUI Import & Scoped Device Export */}
      <div className="space-y-4">
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 border-b border-[#1A2633] pb-2">
            Offline IEEE OUI Vendor Database Import
          </h3>
          <p className="text-[11px] text-slate-400">
            Load a local IEEE OUI CSV, JSON map, or standard Wireshark/IEEE <code>oui.txt</code> file from disk for offline vendor resolution.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={ouiPath}
              onChange={(e) => setOuiPath(e.target.value)}
              placeholder="/path/to/oui.csv or oui.txt"
              className="flex-1 min-w-[200px] bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-xs font-mono-num text-slate-200"
            />
            <button
              type="button"
              disabled={isBusy || !ouiPath.trim()}
              onClick={() => void onImportOui(ouiPath.trim())}
              className="px-3 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs font-mono-num text-cyan-700 dark:text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import OUI File</span>
            </button>
          </div>
          {lastOuiImportResult && (
            <div
              className={`text-[11px] font-mono-num ${
                lastOuiImportResult.success
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {lastOuiImportResult.success
                ? `Loaded ${lastOuiImportResult.entriesLoaded.toLocaleString()} OUI prefixes (${lastOuiImportResult.sourceLabel}).`
                : lastOuiImportResult.error}
            </div>
          )}
        </div>

        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 border-b border-[#1A2633] pb-2">
            Export Discovered Devices (CSV / JSON)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] uppercase text-slate-400 mb-1">Export Scope</label>
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value as DeviceExportScope)}
                className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 font-mono-num text-slate-200"
              >
                <option value="all">All Discovered Devices</option>
                <option value="online">Online Devices Only</option>
                <option value="unknown">Unknown Devices Only</option>
                <option value="selected">Selected Rows ({selectedCount})</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase text-slate-400 mb-1">
                Optional Local Output Path
              </label>
              <input
                type="text"
                value={exportPath}
                onChange={(e) => setExportPath(e.target.value)}
                placeholder="Browser download or file path..."
                className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 font-mono-num text-slate-200"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy || (exportScope === 'selected' && selectedCount === 0)}
              onClick={() => void onExport('csv', exportScope, exportPath.trim() || undefined)}
              className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-cyan-500" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={isBusy || (exportScope === 'selected' && selectedCount === 0)}
              onClick={() => void onExport('json', exportScope, exportPath.trim() || undefined)}
              className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>Export JSON</span>
            </button>
          </div>

          {lastExportResult && (
            <div
              className={`text-[11px] font-mono-num ${
                lastExportResult.success
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {lastExportResult.success
                ? `Exported ${lastExportResult.recordsExported} record(s) (${lastExportResult.scope}) to ${lastExportResult.path}`
                : lastExportResult.error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
