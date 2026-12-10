import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  FolderOpen,
  Info,
  Lock,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useNetworkAnalyticsStore } from '../../../stores/analytics-store';
import type { PcapExportScope } from '../../../types/pcap';
import { formatBytes } from '../../../utils/formatters';
import { PcapExportModal, PcapPacketInspector } from './PcapPacketInspector';

type PcapInnerView = 'packets' | 'conversations' | 'tcp_dns' | 'charts';

export const PcapAnalyzerSection: React.FC = () => {
  const {
    captureId,
    pcapMetadata,
    pcapProgress,
    recentPcaps,
    pcapFilter,
    pcapValidation,
    pcapPage,
    pcapPageSize,
    pcapSortBy,
    pcapSortOrder,
    selectedPacketId,
    selectedPacketDetails,
    pcapConversations,
    pcapStatistics,
    savedFilters,
    isLoadingPcap,
    isLoadingPacketDetails,
    pcapError,
    openPcapPath,
    uploadPcapBrowserFile,
    cancelPcapParse,
    closeActivePcap,
    setPcapFilter,
    validateCurrentPcapFilter,
    fetchPcapPage,
    selectPcapPacket,
    exportPcap,
    saveFilterPreset,
    deleteFilterPreset,
  } = useNetworkAnalyticsStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [innerView, setInnerView] = useState<PcapInnerView>('packets');
  const [pathInput, setPathInput] = useState('');
  const [exprInput, setExprInput] = useState(pcapFilter.expression || '');
  const [searchInput, setSearchInput] = useState(pcapFilter.search || '');
  const [isDragging, setIsDragging] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportDefaultScope, setExportDefaultScope] = useState<PcapExportScope>('filtered');
  const [exportConvoId, setExportConvoId] = useState<string | null>(null);
  const [exportStatusMsg, setExportStatusMsg] = useState<string | null>(null);

  const [presetName, setPresetName] = useState('');
  const [showPresetForm, setShowPresetForm] = useState(false);

  const pcapPresets = savedFilters.filter((f) => f.scope === 'pcap');

  const applyFilter = async () => {
    await setPcapFilter({
      ...pcapFilter,
      expression: exprInput.trim() || null,
      search: searchInput.trim() || null,
    });
  };

  const clearFilter = async () => {
    setExprInput('');
    setSearchInput('');
    await setPcapFilter({});
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void uploadPcapBrowserFile(file);
  };

  const handleSort = (col: string) => {
    const nextOrder = pcapSortBy === col && pcapSortOrder === 'asc' ? 'desc' : 'asc';
    void fetchPcapPage(0, col, nextOrder);
  };

  return (
    <div className="space-y-4">
      {/* Import & Drag-Drop Header */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border p-4 transition-colors ${
          isDragging
            ? 'border-cyan-400 bg-cyan-500/10'
            : 'border-[#1E2A36] bg-[#101720]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <FileUp className="w-4 h-4 text-cyan-400" />
              Offline PCAP &amp; PCAPNG Capture Analyzer
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-emerald-400" />
              Inspects unencrypted link/network/transport headers and metadata locally. Never claims TLS/QUIC/DoH decryption.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pcap,.pcapng,.cap"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadPcapBrowserFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" /> Choose PCAP / PCAPNG File
            </button>
            {isLoadingPcap && (
              <button
                type="button"
                onClick={() => void cancelPcapParse()}
                className="px-2.5 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-300"
              >
                Cancel Parse
              </button>
            )}
            {captureId && (
              <button
                type="button"
                onClick={() => void closeActivePcap()}
                className="px-2.5 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-300 hover:text-slate-100"
              >
                Close Capture
              </button>
            )}
          </div>
        </div>

        {/* File Path Input + Recent Files */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[240px] flex items-center gap-2">
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && pathInput.trim()) void openPcapPath(pathInput.trim());
              }}
              placeholder="Or enter local host path (e.g. /path/to/capture.pcapng) or drop file above..."
              className="flex-1 rounded-lg border border-[#1E2A36] bg-[#0B1118] px-3 py-1.5 text-xs text-slate-200 font-mono-num focus:outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              disabled={!pathInput.trim() || isLoadingPcap}
              onClick={() => void openPcapPath(pathInput.trim())}
              className="px-3 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] hover:border-cyan-500/40 text-xs text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <FolderOpen className="w-3.5 h-3.5 text-cyan-400" /> Open Path
            </button>
          </div>

          {recentPcaps.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) void openPcapPath(e.target.value);
              }}
              className="rounded-lg border border-[#1E2A36] bg-[#0B1118] px-2.5 py-1.5 text-xs text-slate-300 max-w-xs"
            >
              <option value="">Recent captures ({recentPcaps.length})...</option>
              {recentPcaps.map((rc) => (
                <option key={rc.captureId} value={rc.filePath}>
                  {rc.fileName} ({rc.totalPacketsParsed} pkts)
                </option>
              ))}
            </select>
          )}
        </div>

        {pcapProgress && isLoadingPcap && (
          <div className="mt-3 space-y-1">
            <div className="flex justify-between text-[11px] font-mono-num text-cyan-300">
              <span>{pcapProgress.message}</span>
              <span>{pcapProgress.percent.toFixed(0)}%</span>
            </div>
            <div className="h-1.5 rounded bg-[#0B1118] overflow-hidden">
              <div
                className="h-full bg-cyan-500 transition-all"
                style={{ width: `${Math.min(100, Math.max(2, pcapProgress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {pcapError && (
          <div className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{pcapError}</span>
          </div>
        )}
      </div>

      {/* Empty State */}
      {!pcapMetadata ? (
        <div className="rounded-xl border border-dashed border-[#1E2A36] bg-[#101720] p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-200">No PCAP or PCAPNG capture loaded</p>
          <p className="text-xs text-slate-400 max-w-xl mx-auto">
            Upload or open a classic `.pcap` (microsecond/nanosecond LE/BE) or `.pcapng` capture file to dissect packets, evaluate display filters (`proto == tcp && port == 443`), inspect raw byte offsets &amp; checksums, match DNS query/response RTT, and inspect TCP heuristics.
          </p>
        </div>
      ) : (
        <>
          {/* Metadata Summary */}
          <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-100">{pcapMetadata.fileName}</h4>
                <p className="text-[11px] font-mono-num text-slate-400">
                  {pcapMetadata.format.toUpperCase()} · {pcapMetadata.endianness} endian ·{' '}
                  {pcapMetadata.timestampPrecision} · {pcapMetadata.linkLayer} · Snaplen {pcapMetadata.snaplen}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExportDefaultScope(pcapPage && pcapPage.filteredPackets < pcapMetadata.totalPacketsParsed ? 'filtered' : 'all');
                    setExportConvoId(null);
                    setExportOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] hover:border-cyan-500/40 text-xs text-slate-200 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-cyan-400" /> Export Packets
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                <div className="text-slate-400 text-[11px]">Parsed Packets</div>
                <div className="text-base font-bold text-slate-100 font-mono-num">
                  {pcapMetadata.totalPacketsParsed.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                <div className="text-slate-400 text-[11px]">File Size</div>
                <div className="text-base font-bold text-slate-100 font-mono-num">
                  {formatBytes(pcapMetadata.fileSizeBytes)}
                </div>
              </div>
              <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                <div className="text-slate-400 text-[11px]">Capture Duration</div>
                <div className="text-base font-bold text-cyan-300 font-mono-num">
                  {pcapMetadata.durationMs != null
                    ? `${(pcapMetadata.durationMs / 1000).toFixed(3)} s`
                    : 'N/A'}
                </div>
              </div>
              <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                <div className="text-slate-400 text-[11px]">Conversations</div>
                <div className="text-base font-bold text-slate-100 font-mono-num">
                  {pcapConversations.length}
                </div>
              </div>
              <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                <div className="text-slate-400 text-[11px]">Truncated / Malformed</div>
                <div className="text-base font-bold text-amber-300 font-mono-num">
                  {pcapMetadata.truncatedPacketsCount} / {pcapMetadata.malformedPacketsCount}
                </div>
              </div>
            </div>

            {pcapMetadata.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300 space-y-0.5">
                {pcapMetadata.warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {exportStatusMsg && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
                {exportStatusMsg}
              </div>
            )}
          </div>

          {/* Display Filter Bar & Presets */}
          <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[260px] relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={exprInput}
                  onChange={(e) => {
                    setExprInput(e.target.value);
                    void validateCurrentPcapFilter({ ...pcapFilter, expression: e.target.value || null, search: searchInput || null });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void applyFilter();
                  }}
                  placeholder="Display filter: e.g. proto == tcp && port == 443 || dns.domain contains example.com"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] text-xs font-mono-num text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void applyFilter();
                }}
                placeholder="Quick search IP / SNI / info..."
                className="w-52 px-3 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => void applyFilter()}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
              >
                Apply Filter
              </button>
              <button
                type="button"
                onClick={() => void clearFilter()}
                className="px-2.5 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-300"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setShowPresetForm((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-300 inline-flex items-center gap-1"
              >
                <Bookmark className="w-3.5 h-3.5 text-cyan-400" /> Save Preset
              </button>
            </div>

            {pcapValidation && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {pcapValidation.valid ? (
                  <span className="text-emerald-400 font-mono-num">
                    Filter valid · Matches {pcapValidation.matchedCount.toLocaleString()} /{' '}
                    {pcapValidation.totalCount.toLocaleString()} packets
                  </span>
                ) : (
                  <span className="text-red-400 font-mono-num">
                    Filter error: {pcapValidation.error}
                  </span>
                )}
                {pcapFilter.conversationId && (
                  <span className="text-cyan-300 inline-flex items-center gap-1 font-mono-num">
                    Flow filter: {pcapFilter.conversationId}
                    <button
                      type="button"
                      onClick={() => void setPcapFilter({ ...pcapFilter, conversationId: null })}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
            )}

            {showPresetForm && (
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#1E2A36]">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name (e.g. TLS Handshakes 443)..."
                  className="px-2.5 py-1 rounded border border-[#1E2A36] bg-[#0B1118] text-xs text-slate-200"
                />
                <button
                  type="button"
                  disabled={!presetName.trim()}
                  onClick={async () => {
                    await saveFilterPreset(presetName.trim(), 'pcap', 'Saved PCAP display filter', {
                      ...pcapFilter,
                      expression: exprInput.trim() || null,
                      search: searchInput.trim() || null,
                    });
                    setPresetName('');
                    setShowPresetForm(false);
                  }}
                  className="px-2.5 py-1 rounded bg-emerald-600 text-xs text-white font-medium disabled:opacity-50"
                >
                  Save Preset
                </button>
              </div>
            )}

            {pcapPresets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400">Presets:</span>
                {pcapPresets.map((p) => (
                  <div
                    key={p.id}
                    className="inline-flex items-center gap-1 rounded border border-[#1E2A36] bg-[#0B1118] px-2 py-0.5 text-slate-300"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setExprInput(p.filter.expression || '');
                        setSearchInput(p.filter.search || '');
                        void setPcapFilter(p.filter);
                      }}
                      className="hover:text-cyan-300"
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteFilterPreset(p.id)}
                      className="text-slate-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Inner Views Switcher */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {(
              [
                ['packets', 'Packets & Inspector'],
                ['conversations', `Conversations (${pcapConversations.length})`],
                ['tcp_dns', 'TCP & DNS Analysis'],
                ['charts', 'Charts & Timeline'],
              ] as [PcapInnerView, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInnerView(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border ${
                  innerView === id
                    ? 'border-cyan-500/40 bg-[#162230] text-cyan-300'
                    : 'border-[#1E2A36] bg-[#101720] text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Inner View Content */}
          {innerView === 'packets' && pcapPage && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36] sticky top-0">
                      <tr>
                        <th
                          onClick={() => handleSort('id')}
                          className="py-2 px-2.5 text-left font-medium cursor-pointer hover:text-cyan-300"
                        >
                          No.
                        </th>
                        <th
                          onClick={() => handleSort('time')}
                          className="py-2 px-2.5 text-right font-medium cursor-pointer hover:text-cyan-300"
                        >
                          Rel Time
                        </th>
                        <th className="py-2 px-2.5 text-left font-medium">Source</th>
                        <th className="py-2 px-2.5 text-left font-medium">Destination</th>
                        <th
                          onClick={() => handleSort('protocol')}
                          className="py-2 px-2.5 text-left font-medium cursor-pointer hover:text-cyan-300"
                        >
                          Proto
                        </th>
                        <th
                          onClick={() => handleSort('length')}
                          className="py-2 px-2.5 text-right font-medium cursor-pointer hover:text-cyan-300"
                        >
                          Len
                        </th>
                        <th className="py-2 px-2.5 text-left font-medium">Flags</th>
                        <th className="py-2 px-2.5 text-left font-medium">Info</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2A36]">
                      {pcapPage.packets.map((pkt) => {
                        const sel = pkt.id === selectedPacketId;
                        return (
                          <tr
                            key={pkt.id}
                            onClick={() => void selectPcapPacket(pkt.id)}
                            className={`cursor-pointer ${
                              sel ? 'bg-[#162838]' : 'hover:bg-[#16202B]'
                            }`}
                          >
                            <td className="py-1.5 px-2.5 font-mono-num text-slate-300">{pkt.id}</td>
                            <td className="py-1.5 px-2.5 text-right font-mono-num text-slate-400">
                              {(pkt.relativeTimeMs / 1000).toFixed(4)}s
                            </td>
                            <td className="py-1.5 px-2.5 font-mono-num text-slate-200">
                              {pkt.sourceAddress}
                              {pkt.sourcePort != null ? `:${pkt.sourcePort}` : ''}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono-num text-slate-200">
                              {pkt.destinationAddress}
                              {pkt.destinationPort != null ? `:${pkt.destinationPort}` : ''}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono-num text-cyan-300 font-semibold">
                              {pkt.protocolLabel}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono-num text-slate-300">
                              {pkt.capturedLength}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono-num text-amber-300">
                              {pkt.tcpFlags || ''}
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-300 truncate max-w-md">
                              {pkt.malformed && (
                                <span className="text-red-400 font-semibold mr-1">[MALFORMED]</span>
                              )}
                              {pkt.truncated && (
                                <span className="text-amber-400 font-semibold mr-1">[TRUNC]</span>
                              )}
                              {pkt.info}
                            </td>
                          </tr>
                        );
                      })}
                      {pcapPage.packets.length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-6 text-center text-slate-500">
                            No packets matched the current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {/* Pagination */}
                <div className="px-4 py-2 border-t border-[#1E2A36] bg-[#0B1118] flex items-center justify-between text-xs text-slate-400 font-mono-num">
                  <span>
                    Showing {pcapPage.packets.length > 0 ? pcapPage.offset + 1 : 0}–
                    {pcapPage.offset + pcapPage.packets.length} of {pcapPage.filteredPackets} matched (
                    {pcapPage.totalPackets} total)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pcapPage.offset === 0}
                      onClick={() => void fetchPcapPage(Math.max(0, pcapPage.offset - pcapPageSize))}
                      className="p-1 rounded border border-[#1E2A36] disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={pcapPage.offset + pcapPage.packets.length >= pcapPage.filteredPackets}
                      onClick={() => void fetchPcapPage(pcapPage.offset + pcapPageSize)}
                      className="p-1 rounded border border-[#1E2A36] disabled:opacity-40"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <PcapPacketInspector
                details={selectedPacketDetails}
                isLoading={isLoadingPacketDetails}
                onExportPacket={(pid) => {
                  setExportDefaultScope('selected');
                  setExportConvoId(null);
                  void selectPcapPacket(pid);
                  setExportOpen(true);
                }}
              />
            </div>
          )}

          {innerView === 'conversations' && (
            <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
                    <tr>
                      <th className="py-2 px-3 text-left font-medium">Proto</th>
                      <th className="py-2 px-3 text-left font-medium">Endpoint A</th>
                      <th className="py-2 px-3 text-left font-medium">Endpoint B</th>
                      <th className="py-2 px-3 text-right font-medium">Pkts A→B / B→A</th>
                      <th className="py-2 px-3 text-right font-medium">Total Bytes</th>
                      <th className="py-2 px-3 text-right font-medium">Duration</th>
                      <th className="py-2 px-3 text-right font-medium">SYN / FIN / RST</th>
                      <th className="py-2 px-3 text-right font-medium">Retrans Cand</th>
                      <th className="py-2 px-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A36]">
                    {pcapConversations.map((c) => (
                      <tr key={c.id} className="hover:bg-[#16202B]">
                        <td className="py-2 px-3 font-mono-num text-cyan-300 font-semibold">{c.protocol}</td>
                        <td className="py-2 px-3 font-mono-num text-slate-200">
                          {c.endpointA}
                          {c.portA != null ? `:${c.portA}` : ''}
                        </td>
                        <td className="py-2 px-3 font-mono-num text-slate-200">
                          {c.endpointB}
                          {c.portB != null ? `:${c.portB}` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-slate-300">
                          {c.packetsAtoB} / {c.packetsBtoA}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-slate-200">
                          {formatBytes(c.totalBytes)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-slate-300">
                          {(c.durationMs / 1000).toFixed(3)}s
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-slate-400">
                          {c.synCount} / {c.finCount} / {c.rstCount}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-amber-300">
                          {c.retransmissionCandidates}
                        </td>
                        <td className="py-2 px-3 text-right space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setInnerView('packets');
                              void setPcapFilter({ ...pcapFilter, conversationId: c.id });
                            }}
                            className="px-2 py-0.5 rounded border border-[#1E2A36] bg-[#0B1118] text-cyan-300 hover:border-cyan-500/40"
                          >
                            Filter Flow
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setExportDefaultScope('conversation');
                              setExportConvoId(c.id);
                              setExportOpen(true);
                            }}
                            className="px-2 py-0.5 rounded border border-[#1E2A36] bg-[#0B1118] text-slate-300 hover:border-cyan-500/40"
                          >
                            Export
                          </button>
                        </td>
                      </tr>
                    ))}
                    {pcapConversations.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-slate-500">
                          No conversations extracted from this capture.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {innerView === 'tcp_dns' && pcapStatistics && (
            <div className="space-y-4">
              {/* TCP Heuristics */}
              <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">TCP Flow Heuristics</h3>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {pcapStatistics.tcpAnalytics.totalTcpPackets} TCP packets ·{' '}
                    {pcapStatistics.tcpAnalytics.tcpConversations} TCP flows
                  </span>
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{pcapStatistics.tcpAnalytics.heuristicDisclaimer}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">SYN / SYN-ACK</div>
                    <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                      {pcapStatistics.tcpAnalytics.synPackets} / {pcapStatistics.tcpAnalytics.synAckPackets}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">FIN / RST</div>
                    <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                      {pcapStatistics.tcpAnalytics.finPackets} / {pcapStatistics.tcpAnalytics.rstPackets}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">Retrans Cand</div>
                    <div className="font-mono-num font-bold text-amber-300 mt-0.5">
                      {pcapStatistics.tcpAnalytics.retransmissionCandidates}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">Dup ACK Cand</div>
                    <div className="font-mono-num font-bold text-slate-200 mt-0.5">
                      {pcapStatistics.tcpAnalytics.duplicateAckCandidates}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">Out-of-Order Cand</div>
                    <div className="font-mono-num font-bold text-slate-200 mt-0.5">
                      {pcapStatistics.tcpAnalytics.outOfOrderCandidates}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">Zero Window / Avg</div>
                    <div className="font-mono-num font-bold text-cyan-300 mt-0.5">
                      {pcapStatistics.tcpAnalytics.zeroWindowEvents} /{' '}
                      {pcapStatistics.tcpAnalytics.avgWindowSize != null
                        ? Math.round(pcapStatistics.tcpAnalytics.avgWindowSize)
                        : 'N/A'}
                    </div>
                  </div>
                </div>
              </div>

              {/* DNS Query-Response RTT Matching */}
              <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    DNS Packet Query–Response RTT Analytics
                  </h3>
                  <span className="text-xs font-mono-num text-slate-400">
                    {pcapStatistics.dnsAnalytics.matchedPairsCount} matched ·{' '}
                    {pcapStatistics.dnsAnalytics.unmatchedQueriesCount} unmatched queries
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">DNS Packets</div>
                    <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                      {pcapStatistics.dnsAnalytics.totalDnsPackets}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">Queries / Replies</div>
                    <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                      {pcapStatistics.dnsAnalytics.queriesCount} / {pcapStatistics.dnsAnalytics.responsesCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">NXDOMAIN / SERVFAIL</div>
                    <div className="font-mono-num font-bold text-amber-300 mt-0.5">
                      {pcapStatistics.dnsAnalytics.nxdomainCount} / {pcapStatistics.dnsAnalytics.servfailCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">Median RTT</div>
                    <div className="font-mono-num font-bold text-cyan-300 mt-0.5">
                      {pcapStatistics.dnsAnalytics.medianRttMs != null
                        ? `${pcapStatistics.dnsAnalytics.medianRttMs.toFixed(2)} ms`
                        : 'Unavailable'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#1E2A36] bg-[#0B1118] p-2.5">
                    <div className="text-slate-400 text-[11px]">Max RTT</div>
                    <div className="font-mono-num font-bold text-slate-200 mt-0.5">
                      {pcapStatistics.dnsAnalytics.maxRttMs != null
                        ? `${pcapStatistics.dnsAnalytics.maxRttMs.toFixed(2)} ms`
                        : 'Unavailable'}
                    </div>
                  </div>
                </div>
                {pcapStatistics.dnsAnalytics.transactions.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
                        <tr>
                          <th className="py-1.5 px-2.5 text-left font-medium">Pkt</th>
                          <th className="py-1.5 px-2.5 text-left font-medium">TxID</th>
                          <th className="py-1.5 px-2.5 text-left font-medium">Domain</th>
                          <th className="py-1.5 px-2.5 text-left font-medium">Type</th>
                          <th className="py-1.5 px-2.5 text-left font-medium">RCode</th>
                          <th className="py-1.5 px-2.5 text-right font-medium">Matched RTT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E2A36]">
                        {pcapStatistics.dnsAnalytics.transactions.slice(0, 50).map((t) => (
                          <tr key={`${t.packetId}-${t.transactionId}`}>
                            <td className="py-1.5 px-2.5 font-mono-num text-slate-300">#{t.packetId}</td>
                            <td className="py-1.5 px-2.5 font-mono-num text-slate-400">
                              0x{t.transactionId.toString(16)}
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-200">{t.domain}</td>
                            <td className="py-1.5 px-2.5 font-mono-num text-cyan-300">{t.queryType}</td>
                            <td className="py-1.5 px-2.5 font-mono-num text-slate-300">
                              {t.responseCode || 'Unmatched'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono-num text-emerald-300">
                              {t.rttMs != null ? `${t.rttMs.toFixed(2)} ms` : 'N/A'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {innerView === 'charts' && pcapStatistics && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
                  <h3 className="text-sm font-semibold text-slate-100 mb-3">Capture Timeline (Packets/Bucket)</h3>
                  <div className="h-56">
                    {pcapStatistics.timeline.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={pcapStatistics.timeline}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                          <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                          <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                          />
                          <Area
                            type="monotone"
                            dataKey="packetsCount"
                            name="Packets"
                            stroke="#06b6d4"
                            fill="#06b6d4"
                            fillOpacity={0.2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No timeline buckets
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[#1E2A36] bg-[#101720] p-4">
                  <h3 className="text-sm font-semibold text-slate-100 mb-3">Protocol Breakdown</h3>
                  <div className="h-56">
                    {pcapStatistics.protocols.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={pcapStatistics.protocols.slice(0, 10)}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E2A36" />
                          <XAxis dataKey="protocol" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                          <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#0B1118', borderColor: '#1E2A36', fontSize: '12px' }}
                          />
                          <Bar dataKey="packetCount" name="Packets" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No protocol statistics
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#1E2A36] bg-[#101720] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#1E2A36] text-sm font-semibold text-slate-100">
                  Top Talkers ({pcapStatistics.topTalkers.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0B1118] text-slate-400 border-b border-[#1E2A36]">
                      <tr>
                        <th className="py-2 px-3 text-left font-medium">Address</th>
                        <th className="py-2 px-3 text-right font-medium">Packets Sent / Recv</th>
                        <th className="py-2 px-3 text-right font-medium">Total Bytes</th>
                        <th className="py-2 px-3 text-right font-medium">Unique Peers</th>
                        <th className="py-2 px-3 text-left font-medium">Protocols</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2A36]">
                      {pcapStatistics.topTalkers.slice(0, 25).map((t) => (
                        <tr key={t.address}>
                          <td className="py-1.5 px-3 font-mono-num text-slate-100 font-medium">{t.address}</td>
                          <td className="py-1.5 px-3 text-right font-mono-num text-slate-300">
                            {t.packetsSent} / {t.packetsReceived}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono-num text-cyan-300">
                            {formatBytes(t.totalBytes)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono-num text-slate-300">
                            {t.uniquePeers}
                          </td>
                          <td className="py-1.5 px-3 text-slate-400">{t.protocols.join(', ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <PcapExportModal
        open={exportOpen}
        defaultScope={exportDefaultScope}
        selectedPacketId={selectedPacketId}
        conversationId={exportConvoId}
        onClose={() => setExportOpen(false)}
        onExport={async (opts) => {
          const res = await exportPcap(opts);
          setExportStatusMsg(
            `Exported ${res.exportedCount} packet(s) (${formatBytes(res.bytesWritten)}) as ${res.format.toUpperCase()}${
              res.filePath ? ` (${res.filePath})` : ''
            }.`
          );
        }}
      />
    </div>
  );
};
