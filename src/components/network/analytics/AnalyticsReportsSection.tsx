import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText, Save, Settings, Trash2 } from 'lucide-react';
import { useNetworkAnalyticsStore } from '../../../stores/analytics-store';
import type { NetworkAnalyticsReport, NetworkAnalyticsSettings } from '../../../types/analytics';
import { formatBytes } from '../../../utils/formatters';

export const AnalyticsReportsSection: React.FC = () => {
  const {
    reports,
    settings,
    coverage,
    generateReport,
    updateSettings,
    clearHistory,
  } = useNetworkAnalyticsStore();

  const [title, setTitle] = useState('SysMon Pro Network Analytics Report');
  const [format, setFormat] = useState<'markdown' | 'json' | 'csv'>('markdown');
  const [savePath, setSavePath] = useState('');
  const [activeReport, setActiveReport] = useState<NetworkAnalyticsReport | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [draft, setDraft] = useState<NetworkAnalyticsSettings | null>(settings);

  useEffect(() => {
    if (settings) setDraft(settings);
  }, [settings]);

  const handleGenerate = async () => {
    setStatusMsg(null);
    const rep = await generateReport({
      title: title.trim() || null,
      format,
      saveToFilePath: savePath.trim() || null,
    });
    setActiveReport(rep);
    setStatusMsg(`Generated ${rep.format.toUpperCase()} report (${formatBytes(rep.bytesSize)}).`);
  };

  const downloadPreview = (rep: NetworkAnalyticsReport) => {
    const ext = rep.format === 'markdown' ? 'md' : rep.format;
    const blob = new Blob([rep.previewContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sysmon-report-${rep.id}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const copyPreview = async () => {
    if (!activeReport) return;
    await navigator.clipboard.writeText(activeReport.previewContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveSettings = async () => {
    if (!draft) return;
    await updateSettings(draft);
    setStatusMsg('Analytics & PCAP retention settings saved.');
  };

  return (
    <div className="space-y-4">
      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Report Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <FileText className="w-4 h-4 text-cyan-400" />
            Generate Comprehensive Network Report
          </h3>
          <div className="space-y-2.5 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Report Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Format</label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as 'markdown' | 'json' | 'csv')}
                  className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200"
                >
                  <option value="markdown">Markdown (.md)</option>
                  <option value="json">JSON (.json)</option>
                  <option value="csv">CSV (.csv)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Optional Save Path</label>
                <input
                  type="text"
                  value={savePath}
                  onChange={(e) => setSavePath(e.target.value)}
                  placeholder="/tmp/report.md (optional)"
                  className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200 font-mono-num"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" /> Generate Report for Current Window
            </button>
          </div>

          <div className="pt-2 border-t border-[#1E2A36]">
            <div className="text-xs font-medium text-slate-300 mb-2">
              Generated Reports History ({reports.length})
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  onClick={() => setActiveReport(rep)}
                  className={`rounded-lg border px-3 py-2 text-xs cursor-pointer flex items-center justify-between ${
                    activeReport?.id === rep.id
                      ? 'border-cyan-500/40 bg-[#162230]'
                      : 'border-[#1E2A36] bg-[#0B1118] hover:border-slate-600'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{rep.title}</div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {rep.format.toUpperCase()} · {rep.windowLabel} · {formatBytes(rep.bytesSize)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadPreview(rep);
                    }}
                    className="p-1.5 rounded border border-[#1E2A36] text-cyan-300 hover:border-cyan-500/40"
                    title="Download report"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {reports.length === 0 && (
                <div className="text-xs text-slate-500 py-2">No reports generated yet.</div>
              )}
            </div>
          </div>
        </div>

        {/* Report Preview */}
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-slate-100">Report Preview</h3>
            {activeReport && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyPreview()}
                  className="px-2.5 py-1 rounded border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-200 inline-flex items-center gap-1"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadPreview(activeReport)}
                  className="px-2.5 py-1 rounded border border-[#1E2A36] bg-[#0B1118] text-xs text-cyan-300 inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Save File
                </button>
              </div>
            )}
          </div>
          <pre className="flex-1 rounded-lg border border-[#1E2A36] bg-[#080C12] p-3 text-[11px] font-mono text-slate-300 overflow-auto max-h-96 whitespace-pre-wrap">
            {activeReport
              ? activeReport.previewContent
              : 'Generate a report or select a saved entry to inspect full output.'}
          </pre>
        </div>
      </div>

      {/* Retention, Limits & Local Storage Settings */}
      {draft && (
        <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Settings className="w-4 h-4 text-cyan-400" />
              Analytics Retention &amp; PCAP Safety Bounds (Schema v{draft.schemaVersion})
            </h3>
            {coverage && (
              <span className="text-xs font-mono-num text-slate-400">
                Observed samples: {coverage.observedSamples} · Retention: {draft.retentionDays}d
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Retention Days (1–90)</label>
              <input
                type="number"
                min={1}
                max={90}
                value={draft.retentionDays}
                onChange={(e) => setDraft({ ...draft, retentionDays: Number(e.target.value) || 7 })}
                className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Max Snapshots</label>
              <input
                type="number"
                min={100}
                max={50000}
                value={draft.maxSnapshotCount}
                onChange={(e) => setDraft({ ...draft, maxSnapshotCount: Number(e.target.value) || 5000 })}
                className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Snapshot Interval (secs)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={draft.snapshotIntervalSecs}
                onChange={(e) =>
                  setDraft({ ...draft, snapshotIntervalSecs: Number(e.target.value) || 15 })
                }
                className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">PCAP Max File Size (MB)</label>
              <input
                type="number"
                min={10}
                max={2048}
                value={draft.pcapMaxFileSizeMb}
                onChange={(e) =>
                  setDraft({ ...draft, pcapMaxFileSizeMb: Number(e.target.value) || 256 })
                }
                className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">PCAP Max Packets</label>
              <input
                type="number"
                min={1000}
                max={2000000}
                value={draft.pcapMaxPackets}
                onChange={(e) =>
                  setDraft({ ...draft, pcapMaxPackets: Number(e.target.value) || 250000 })
                }
                className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">PCAP Memory Budget (MB)</label>
              <input
                type="number"
                min={32}
                max={2048}
                value={draft.pcapMaxMemoryMb}
                onChange={(e) =>
                  setDraft({ ...draft, pcapMaxMemoryMb: Number(e.target.value) || 512 })
                }
                className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-slate-200 font-mono-num"
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer pb-1.5">
                <input
                  type="checkbox"
                  checked={draft.enablePeriodicSnapshots}
                  onChange={(e) =>
                    setDraft({ ...draft, enablePeriodicSnapshots: e.target.checked })
                  }
                  className="rounded border-[#1E2A36]"
                />
                Enable Periodic Snapshots
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E2A36]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveSettings()}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> Save Settings
              </button>
              {draft.storagePath && (
                <span className="text-[11px] font-mono-num text-slate-500 truncate max-w-md">
                  Store: {draft.storagePath}
                </span>
              )}
            </div>

            <div>
              {confirmClear ? (
                <div className="inline-flex items-center gap-2">
                  <span className="text-xs text-red-300">Clear persisted snapshots &amp; reports?</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await clearHistory();
                      setConfirmClear(false);
                      setStatusMsg('Analytics snapshot history cleared.');
                    }}
                    className="px-2.5 py-1 rounded bg-red-600 text-xs text-white font-semibold"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1 rounded border border-[#1E2A36] text-xs text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="px-3 py-1.5 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-300 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear Analytics History
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
