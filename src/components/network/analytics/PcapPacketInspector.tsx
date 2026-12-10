import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Download, FileCode2, Lock, X, XCircle } from 'lucide-react';
import type {
  PcapExportFormat,
  PcapExportScope,
  PcapPacketDetails,
  PcapProtocolLayer,
} from '../../../types/pcap';

interface InspectorProps {
  details: PcapPacketDetails | null;
  isLoading: boolean;
  onExportPacket?: (packetId: number) => void;
}

export const PcapPacketInspector: React.FC<InspectorProps> = ({
  details,
  isLoading,
  onExportPacket,
}) => {
  const [expandedLayers, setExpandedLayers] = useState<Record<string, boolean>>({});
  const [activeRange, setActiveRange] = useState<{ start: number; end: number; label: string } | null>(
    null
  );

  const rawBytes = details?.rawBytes || [];

  const hexRows = useMemo(() => {
    const rows: Array<{ offset: number; bytes: number[] }> = [];
    for (let i = 0; i < rawBytes.length; i += 16) {
      rows.push({ offset: i, bytes: rawBytes.slice(i, i + 16) });
    }
    return rows;
  }, [rawBytes]);

  if (isLoading) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-6 text-center text-xs text-slate-400">
        Dissecting packet layers and raw byte offsets...
      </div>
    );
  }

  if (!details) {
    return (
      <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-6 text-center text-xs text-slate-500">
        Select a packet row above to inspect decoded protocol layers and interactive hex/ASCII bytes.
      </div>
    );
  }

  const toggleLayer = (layer: PcapProtocolLayer) => {
    setExpandedLayers((prev) => ({
      ...prev,
      [layer.id]: prev[layer.id] === undefined ? false : !prev[layer.id],
    }));
    setActiveRange({ start: layer.start, end: layer.end, label: layer.name });
  };

  const isLayerOpen = (id: string) => expandedLayers[id] !== false;

  const chk = details.checksumStatus;

  return (
    <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#1E2A36] flex flex-wrap items-center justify-between gap-2 bg-[#0B1118]">
        <div className="flex items-center gap-2 text-xs">
          <FileCode2 className="w-4 h-4 text-cyan-400" />
          <span className="font-semibold text-slate-100 font-mono-num">
            Packet #{details.packet.id}
          </span>
          <span className="text-slate-400">·</span>
          <span className="text-cyan-300 font-mono-num">
            {details.packet.protocolLabel} ({details.packet.identificationBasis})
          </span>
          <span className="text-slate-400 font-mono-num">
            · {details.packet.capturedLength}/{details.packet.length} bytes
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {chk.ipv4Valid !== null && (
            <span
              className={`inline-flex items-center gap-1 font-mono-num ${
                chk.ipv4Valid ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {chk.ipv4Valid ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
              IPv4 csum
            </span>
          )}
          {chk.tcpValid !== null && (
            <span
              className={`inline-flex items-center gap-1 font-mono-num ${
                chk.tcpValid ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {chk.tcpValid ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
              TCP csum
            </span>
          )}
          {chk.udpValid !== null && (
            <span
              className={`inline-flex items-center gap-1 font-mono-num ${
                chk.udpValid ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {chk.udpValid ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
              UDP csum
            </span>
          )}
          {onExportPacket && (
            <button
              type="button"
              onClick={() => onExportPacket(details.packet.id)}
              className="px-2 py-1 rounded border border-[#1E2A36] bg-[#101720] hover:border-cyan-500/40 text-slate-200 inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" /> Export Packet
            </button>
          )}
        </div>
      </div>

      <div className="px-4 py-2 border-b border-[#1E2A36] bg-blue-500/5 text-[11px] text-slate-400 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          {details.privacyNote}
        </span>
        {activeRange && (
          <span className="font-mono-num text-cyan-300 shrink-0">
            Selected: {activeRange.label} [{activeRange.start}..{activeRange.end})
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1E2A36]">
        {/* Protocol Layer Tree */}
        <div className="p-3 max-h-80 overflow-y-auto space-y-2">
          {details.layers.map((layer) => {
            const open = isLayerOpen(layer.id);
            const selected =
              activeRange?.start === layer.start && activeRange?.end === layer.end;
            return (
              <div
                key={layer.id}
                className={`rounded-lg border transition-colors ${
                  selected ? 'border-cyan-500/50 bg-[#14202C]' : 'border-[#1E2A36] bg-[#0B1118]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleLayer(layer)}
                  className="w-full px-3 py-2 flex items-center justify-between text-left text-xs"
                >
                  <span className="flex items-center gap-1.5 font-medium text-slate-100">
                    {open ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>{layer.name}</span>
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {layer.end - layer.start} B
                  </span>
                </button>
                <div className="px-3 pb-1.5 text-[11px] text-slate-400">{layer.summary}</div>
                {open && layer.fields.length > 0 && (
                  <div className="border-t border-[#1E2A36] px-2 py-1.5 space-y-1">
                    {layer.fields.map((f, idx) => {
                      const fSel =
                        activeRange?.start === f.start && activeRange?.end === f.end;
                      return (
                        <button
                          key={`${layer.id}-${f.name}-${idx}`}
                          type="button"
                          onClick={() =>
                            setActiveRange({ start: f.start, end: f.end, label: f.name })
                          }
                          className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between gap-2 ${
                            fSel
                              ? 'bg-cyan-500/15 text-cyan-200'
                              : 'hover:bg-[#16202B] text-slate-300'
                          }`}
                        >
                          <span className="font-medium text-slate-400 shrink-0">{f.name}</span>
                          <span className="font-mono-num text-right truncate">{f.value}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {chk.note && (
            <div className="text-[11px] text-slate-500 px-1 pt-1">{chk.note}</div>
          )}
        </div>

        {/* Interactive Hex + ASCII Inspector */}
        <div className="p-3 max-h-80 overflow-y-auto bg-[#080C12] font-mono text-[11px] leading-5">
          {hexRows.map((row) => (
            <div key={row.offset} className="flex items-center gap-3 hover:bg-[#101720] px-1 rounded">
              <span className="text-slate-500 w-10 shrink-0 select-none">
                {row.offset.toString(16).padStart(4, '0')}
              </span>
              <div className="flex flex-wrap gap-1 flex-1 min-w-[290px]">
                {row.bytes.map((b, i) => {
                  const idx = row.offset + i;
                  const hi =
                    activeRange != null && idx >= activeRange.start && idx < activeRange.end;
                  return (
                    <span
                      key={idx}
                      className={`px-0.5 rounded ${
                        hi
                          ? 'bg-cyan-500/30 text-cyan-200 font-semibold'
                          : 'text-slate-300'
                      }`}
                    >
                      {b.toString(16).padStart(2, '0')}
                    </span>
                  );
                })}
              </div>
              <div className="text-slate-400 shrink-0 hidden sm:block">
                {row.bytes.map((b, i) => {
                  const idx = row.offset + i;
                  const hi =
                    activeRange != null && idx >= activeRange.start && idx < activeRange.end;
                  const ch = b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
                  return (
                    <span key={idx} className={hi ? 'text-cyan-300 font-semibold' : ''}>
                      {ch}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface ExportModalProps {
  open: boolean;
  defaultScope: PcapExportScope;
  selectedPacketId: number | null;
  conversationId: string | null;
  onClose: () => void;
  onExport: (opts: {
    format: PcapExportFormat;
    scope: PcapExportScope;
    selectedPacketIds?: number[];
    conversationId?: string | null;
    filePath?: string | null;
  }) => Promise<void>;
}

export const PcapExportModal: React.FC<ExportModalProps> = ({
  open,
  defaultScope,
  selectedPacketId,
  conversationId,
  onClose,
  onExport,
}) => {
  const [format, setFormat] = useState<PcapExportFormat>('pcap');
  const [scope, setScope] = useState<PcapExportScope>(defaultScope);
  const [filePath, setFilePath] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await onExport({
        format,
        scope,
        selectedPacketIds:
          scope === 'selected' && selectedPacketId != null ? [selectedPacketId] : undefined,
        conversationId: scope === 'conversation' ? conversationId : null,
        filePath: filePath.trim() || null,
      });
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Export failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border border-[#1E2A36] bg-[#101720] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">Export Capture Subset</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Export Scope</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as PcapExportScope)}
              className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-2 text-slate-200"
            >
              <option value="all">All Parsed Packets</option>
              <option value="filtered">Filtered Packets Only</option>
              {selectedPacketId != null && (
                <option value="selected">Selected Packet (#{selectedPacketId})</option>
              )}
              {conversationId && (
                <option value="conversation">Selected Conversation ({conversationId})</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Format</label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as PcapExportFormat)}
              className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-2 text-slate-200"
            >
              <option value="pcap">Classic PCAP (.pcap)</option>
              <option value="pcapng">PCAP Next Generation (.pcapng)</option>
              <option value="csv">CSV Metadata Summary (.csv)</option>
              <option value="json">Structured JSON (.json)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              Optional Local Path (leave blank for browser download)
            </label>
            <input
              type="text"
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              placeholder="/tmp/exported-subset.pcap"
              className="w-full rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-2 text-slate-200 font-mono-num"
            />
          </div>

          {err && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">
              {err}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-[#1E2A36] text-xs text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
};
