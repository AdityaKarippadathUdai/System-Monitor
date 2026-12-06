import React, { useState } from 'react';
import { Download, CheckCircle2, X } from 'lucide-react';
import { PacketExportProgress, PacketExportResult } from '../../../types/packet';
import { formatBytes } from '../../../utils/formatters';

interface PacketExportDialogProps {
  open: boolean;
  retainedPackets: number;
  isExporting: boolean;
  exportProgress: PacketExportProgress | null;
  lastExportResult: PacketExportResult | null;
  isTauri: boolean;
  onExport: (format: 'pcap' | 'pcapng', filePath?: string) => Promise<void>;
  onClose: () => void;
}

export const PacketExportDialog: React.FC<PacketExportDialogProps> = ({
  open,
  retainedPackets,
  isExporting,
  exportProgress,
  lastExportResult,
  isTauri,
  onExport,
  onClose,
}) => {
  const [format, setFormat] = useState<'pcap' | 'pcapng'>('pcap');
  const [filePath, setFilePath] = useState('sysmon-capture.pcap');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleFormatChange = (nextFmt: 'pcap' | 'pcapng') => {
    setFormat(nextFmt);
    setFilePath((prev) => {
      const stripped = prev.replace(/\.(pcapng|pcap)$/i, '');
      return `${stripped || 'sysmon-capture'}.${nextFmt}`;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await onExport(format, filePath.trim() || undefined);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to export packet capture.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-[#0B1118] border border-[#1A2633] rounded-lg max-w-md w-full p-5 space-y-4 font-mono-num"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#141E28]">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-slate-100">Export Packet Capture</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-[#101720] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs text-slate-300 space-y-1">
          <div>
            Retained packets available for export:{' '}
            <span className="text-cyan-300 font-semibold">{retainedPackets.toLocaleString()}</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Standard binary capture files compatible with Wireshark, tcpdump, and tshark.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => handleFormatChange('pcap')}
            className={`p-3 rounded border text-left cursor-pointer ${
              format === 'pcap'
                ? 'bg-[#162230] border-cyan-500/50 text-cyan-300'
                : 'bg-[#080B10] border-[#1A2633] text-slate-300'
            }`}
          >
            <div className="font-semibold">PCAP (.pcap)</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Classic libpcap binary format</div>
          </button>

          <button
            type="button"
            onClick={() => handleFormatChange('pcapng')}
            className={`p-3 rounded border text-left cursor-pointer ${
              format === 'pcapng'
                ? 'bg-[#162230] border-cyan-500/50 text-cyan-300'
                : 'bg-[#080B10] border-[#1A2633] text-slate-300'
            }`}
          >
            <div className="font-semibold">PCAPNG (.pcapng)</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Next-gen w/ interface metadata</div>
          </button>
        </div>

        <div className="space-y-1 text-xs">
          <label className="text-slate-400 block">
            {isTauri ? 'Destination Filename or Absolute Path' : 'Export Filename'}
          </label>
          <input
            type="text"
            value={filePath}
            onChange={(e) => setFilePath(e.target.value)}
            placeholder={`sysmon-capture.${format}`}
            className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-3 py-2 text-slate-200"
          />
          <div className="text-[10px] text-slate-500">
            {isTauri
              ? 'Relative filenames save to your Downloads directory.'
              : 'Uses browser Save dialog / download unless a full directory path is provided.'}
          </div>
        </div>

        {exportProgress && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-slate-300">
              <span>
                Exported {exportProgress.exportedPackets.toLocaleString()} /{' '}
                {exportProgress.totalPackets.toLocaleString()}
              </span>
              <span>{Math.round(exportProgress.percent)}%</span>
            </div>
            <div className="h-1.5 w-full bg-[#080B10] rounded overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all"
                style={{ width: `${Math.min(100, Math.max(0, exportProgress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-500/10 border border-red-500/35 rounded px-3 py-2 text-xs text-red-300">
            {errorMsg}
          </div>
        )}

        {lastExportResult && lastExportResult.success && !isExporting && (
          <div className="bg-emerald-500/10 border border-emerald-500/35 rounded px-3 py-2 text-xs text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div>{lastExportResult.message}</div>
              <div className="text-[11px] text-emerald-200/80">
                File Size: {formatBytes(lastExportResult.fileSizeBytes)}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#141E28]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs text-slate-300 cursor-pointer"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={isExporting || retainedPackets === 0}
            className={`px-4 py-1.5 rounded border text-xs inline-flex items-center gap-1.5 ${
              isExporting || retainedPackets === 0
                ? 'bg-[#101720] border-[#1A2633] text-slate-500 cursor-not-allowed'
                : 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/40 text-cyan-300 cursor-pointer'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExporting ? 'Exporting...' : `Export ${format.toUpperCase()}`}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
