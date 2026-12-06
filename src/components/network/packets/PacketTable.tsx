import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, PauseCircle } from 'lucide-react';
import { PacketMetadata, PacketSortField } from '../../../types/packet';

interface PacketTableProps {
  packets: PacketMetadata[];
  selectedPacketId: number | null;
  capturing: boolean;
  displayPaused: boolean;
  autoScroll: boolean;
  maxDisplayedPackets: number;
  sortField: PacketSortField;
  sortOrder: 'asc' | 'desc';
  totalCaptured: number;
  retainedPackets: number;
  onSelectPacket: (packetId: number) => void;
  onSetAutoScroll: (enabled: boolean) => void;
  onSetMaxDisplayedPackets: (max: number) => void;
  onSetSort: (field: PacketSortField) => void;
  onResumeDisplay: () => void;
}

const ROW_HEIGHT = 32;
const VIEWPORT_HEIGHT = 432;
const OVERSCAN = 10;

function formatPacketTime(tsMs: number): string {
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function protocolTextColor(label: string): string {
  switch (label.toUpperCase()) {
    case 'DNS':
      return 'text-emerald-400';
    case 'HTTP':
      return 'text-cyan-300';
    case 'TLS':
      return 'text-teal-300';
    case 'TCP':
      return 'text-sky-300';
    case 'UDP':
      return 'text-indigo-300';
    case 'ICMP':
    case 'ICMPV6':
      return 'text-amber-300';
    case 'ARP':
      return 'text-orange-300';
    default:
      return 'text-slate-300';
  }
}

export const PacketTable: React.FC<PacketTableProps> = ({
  packets,
  selectedPacketId,
  capturing,
  displayPaused,
  autoScroll,
  maxDisplayedPackets,
  sortField,
  sortOrder,
  totalCaptured,
  retainedPackets,
  onSelectPacket,
  onSetAutoScroll,
  onSetMaxDisplayedPackets,
  onSetSort,
  onResumeDisplay,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const sortedPackets = useMemo(() => {
    const sliced = packets.slice(-maxDisplayedPackets);
    if (sortField === 'timestamp' && sortOrder === 'asc') {
      return sliced;
    }
    const copy = [...sliced];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'timestamp') {
        cmp = a.id - b.id;
      } else if (sortField === 'length') {
        cmp = a.length - b.length;
      } else if (sortField === 'protocol') {
        cmp = a.protocolLabel.localeCompare(b.protocolLabel);
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [packets, maxDisplayedPackets, sortField, sortOrder]);

  useEffect(() => {
    if (!autoScroll || displayPaused || !scrollRef.current || sortField !== 'timestamp' || sortOrder !== 'asc') {
      return;
    }
    const el = scrollRef.current;
    el.scrollTop = el.scrollHeight;
  }, [sortedPackets.length, autoScroll, displayPaused, sortField, sortOrder]);

  const totalHeight = sortedPackets.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2;
  const endIdx = Math.min(sortedPackets.length, startIdx + visibleCount);
  const visibleRows = sortedPackets.slice(startIdx, endIdx);

  const SortIndicator = ({ field }: { field: PacketSortField }) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-500" />;
    return sortOrder === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-cyan-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-cyan-400" />
    );
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      {/* Table Controls Header */}
      <div className="px-4 py-2.5 border-b border-[#141E28] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-mono-num text-slate-300 flex flex-wrap items-center gap-2">
          <span>
            Showing <span className="text-cyan-300 font-semibold">{sortedPackets.length.toLocaleString()}</span> of{' '}
            {retainedPackets.toLocaleString()} retained ({totalCaptured.toLocaleString()} total captured)
          </span>
          {displayPaused && (
            <button
              type="button"
              onClick={onResumeDisplay}
              className="text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer underline"
            >
              <PauseCircle className="w-3.5 h-3.5" />
              <span>Display paused (capture still running) — Resume</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num">
          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => onSetAutoScroll(e.target.checked)}
              className="accent-cyan-500"
            />
            <span>Auto-scroll</span>
          </label>

          <div className="inline-flex items-center gap-1.5">
            <span className="text-slate-400">Max Rows:</span>
            <select
              value={maxDisplayedPackets}
              onChange={(e) => onSetMaxDisplayedPackets(Number(e.target.value))}
              className="bg-[#080B10] border border-[#1A2633] rounded px-2 py-1 text-xs text-slate-200 font-mono-num"
            >
              <option value={500}>500</option>
              <option value={1000}>1,000</option>
              <option value={2000}>2,000</option>
              <option value={5000}>5,000</option>
            </select>
          </div>
        </div>
      </div>

      {/* Column Header */}
      <div className="bg-[#080B10] border-b border-[#1A2633] px-3 py-2 grid grid-cols-[100px_1fr_1fr_92px_68px_68px_72px_72px_74px_1.6fr] gap-2 text-[11px] font-mono-num text-slate-400 uppercase tracking-wider min-w-[1040px]">
        <button
          type="button"
          onClick={() => onSetSort('timestamp')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>Time</span>
          <SortIndicator field="timestamp" />
        </button>
        <div>Source</div>
        <div>Destination</div>
        <button
          type="button"
          onClick={() => onSetSort('protocol')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>Protocol</span>
          <SortIndicator field="protocol" />
        </button>
        <div>Src Port</div>
        <div>Dst Port</div>
        <button
          type="button"
          onClick={() => onSetSort('length')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>Length</span>
          <SortIndicator field="length" />
        </button>
        <div>Cap Len</div>
        <div>Dir</div>
        <div>Info</div>
      </div>

      {/* Virtualized Scroll Container */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="overflow-auto font-mono-num text-xs"
        style={{ height: `${VIEWPORT_HEIGHT}px` }}
      >
        {sortedPackets.length === 0 ? (
          <div className="h-full flex items-center justify-center p-6 text-center text-xs text-slate-400">
            {capturing
              ? retainedPackets > 0
                ? 'No retained packets match the active Display Filter.'
                : 'Capture active. Waiting for network packets on the selected interface...'
              : 'Packet capture is stopped. Select an interface and click Start Capture to inspect live network frames.'}
          </div>
        ) : (
          <div style={{ height: `${totalHeight}px`, position: 'relative', minWidth: '1040px' }}>
            {visibleRows.map((pkt, i) => {
              const rowIndex = startIdx + i;
              const top = rowIndex * ROW_HEIGHT;
              const selected = selectedPacketId === pkt.id;
              return (
                <button
                  key={pkt.id}
                  type="button"
                  onClick={() => onSelectPacket(pkt.id)}
                  style={{
                    position: 'absolute',
                    top: `${top}px`,
                    left: 0,
                    right: 0,
                    height: `${ROW_HEIGHT}px`,
                  }}
                  className={`w-full px-3 grid grid-cols-[100px_1fr_1fr_92px_68px_68px_72px_72px_74px_1.6fr] gap-2 items-center text-left border-b border-[#131C26] cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#162230] text-slate-100'
                      : rowIndex % 2 === 0
                      ? 'bg-[#0B1118] hover:bg-[#101720] text-slate-200'
                      : 'bg-[#080B10]/60 hover:bg-[#101720] text-slate-200'
                  }`}
                >
                  <span className="text-slate-400 truncate">{formatPacketTime(pkt.timestampMs)}</span>
                  <span className="truncate">{pkt.sourceAddress}</span>
                  <span className="truncate">{pkt.destinationAddress}</span>
                  <span className={`truncate font-semibold ${protocolTextColor(pkt.protocolLabel)}`}>
                    {pkt.protocolLabel}
                    {pkt.protocolHint && pkt.identificationBasis === 'port_hint' ? '*' : ''}
                  </span>
                  <span className="text-slate-300 truncate">{pkt.sourcePort ?? '—'}</span>
                  <span className="text-slate-300 truncate">{pkt.destinationPort ?? '—'}</span>
                  <span className="text-slate-200 truncate">{pkt.length} B</span>
                  <span className="text-slate-400 truncate">{pkt.capturedLength} B</span>
                  <span
                    className={`truncate capitalize ${
                      pkt.direction === 'incoming'
                        ? 'text-emerald-400'
                        : pkt.direction === 'outgoing'
                        ? 'text-sky-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {pkt.direction}
                  </span>
                  <span className="text-slate-300 truncate">{pkt.info}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
