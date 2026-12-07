import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Repeat } from 'lucide-react';
import { DnsSortField, DnsTransaction } from '../../../types/dns';

interface DnsQueryTableProps {
  queries: DnsTransaction[];
  selectedQueryId: number | null;
  monitoringEnabled: boolean;
  sortField: DnsSortField;
  sortOrder: 'asc' | 'desc';
  autoScroll: boolean;
  onSelectQuery: (id: number) => void;
  onSelectDomain: (domain: string) => void;
  onSetSort: (field: DnsSortField) => void;
  onSetAutoScroll: (enabled: boolean) => void;
}

const ROW_HEIGHT = 34;
const VIEWPORT_HEIGHT = 420;
const OVERSCAN = 10;

function formatTime(tsMs: number): string {
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function statusBadge(tx: DnsTransaction): { label: string; cls: string } {
  if (tx.status === 'timeout') {
    return {
      label: 'TIMEOUT',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  if (tx.status === 'pending') {
    return {
      label: 'PENDING',
      cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    };
  }
  if (tx.status === 'truncated' || tx.truncated) {
    return {
      label: `${tx.responseCode || 'NOERROR'} (TC)`,
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  const code = (tx.responseCode || '').toUpperCase();
  if (code === 'NOERROR') {
    return {
      label: 'NOERROR',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    };
  }
  if (code === 'NXDOMAIN') {
    return {
      label: 'NXDOMAIN',
      cls: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    };
  }
  if (code === 'SERVFAIL' || code === 'REFUSED') {
    return {
      label: code,
      cls: 'bg-red-500/15 text-red-300 border-red-500/30',
    };
  }
  return {
    label: code || tx.status.toUpperCase(),
    cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  };
}

export const DnsQueryTable: React.FC<DnsQueryTableProps> = ({
  queries,
  selectedQueryId,
  monitoringEnabled,
  sortField,
  sortOrder,
  autoScroll,
  onSelectQuery,
  onSelectDomain,
  onSetSort,
  onSetAutoScroll,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const sortedQueries = useMemo(() => {
    const copy = [...queries];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'timestamp') {
        cmp = a.timestampMs - b.timestampMs || a.id - b.id;
      } else if (sortField === 'domain') {
        cmp = a.domain.localeCompare(b.domain);
      } else if (sortField === 'queryType') {
        cmp = a.queryType.localeCompare(b.queryType);
      } else if (sortField === 'responseTime') {
        cmp = (a.responseTimeMs ?? -1) - (b.responseTimeMs ?? -1);
      } else if (sortField === 'status') {
        cmp = `${a.status}:${a.responseCode || ''}`.localeCompare(
          `${b.status}:${b.responseCode || ''}`
        );
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [queries, sortField, sortOrder]);

  useEffect(() => {
    if (!autoScroll || !scrollRef.current) return;
    if (sortField === 'timestamp' && sortOrder === 'desc') {
      scrollRef.current.scrollTop = 0;
    } else if (sortField === 'timestamp' && sortOrder === 'asc') {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [sortedQueries.length, autoScroll, sortField, sortOrder]);

  const totalHeight = sortedQueries.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2;
  const endIdx = Math.min(sortedQueries.length, startIdx + visibleCount);
  const visibleRows = sortedQueries.slice(startIdx, endIdx);

  const SortIndicator = ({ field }: { field: DnsSortField }) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-500" />;
    return sortOrder === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-cyan-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-cyan-400" />
    );
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#141E28] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-mono-num text-slate-300">
          Showing{' '}
          <span className="text-cyan-300 font-semibold">
            {sortedQueries.length.toLocaleString()}
          </span>{' '}
          observed DNS transaction{sortedQueries.length === 1 ? '' : 's'}
        </div>

        <label className="inline-flex items-center gap-1.5 text-xs font-mono-num text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={autoScroll}
            onChange={(e) => onSetAutoScroll(e.target.checked)}
            className="accent-cyan-500"
          />
          <span>Follow latest queries</span>
        </label>
      </div>

      {/* Header */}
      <div className="bg-[#080B10] border-b border-[#1A2633] px-3 py-2 grid grid-cols-[100px_1.5fr_68px_130px_72px_108px_78px_1.5fr_102px] gap-2 text-[11px] font-mono-num text-slate-400 uppercase tracking-wider min-w-[1040px]">
        <button
          type="button"
          onClick={() => onSetSort('timestamp')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>Time</span>
          <SortIndicator field="timestamp" />
        </button>
        <button
          type="button"
          onClick={() => onSetSort('domain')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>Domain (QNAME)</span>
          <SortIndicator field="domain" />
        </button>
        <button
          type="button"
          onClick={() => onSetSort('queryType')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>Type</span>
          <SortIndicator field="queryType" />
        </button>
        <div>DNS Server</div>
        <div>Proto</div>
        <button
          type="button"
          onClick={() => onSetSort('status')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>Status</span>
          <SortIndicator field="status" />
        </button>
        <button
          type="button"
          onClick={() => onSetSort('responseTime')}
          className="inline-flex items-center gap-1 text-left cursor-pointer hover:text-slate-200"
        >
          <span>RTT</span>
          <SortIndicator field="responseTime" />
        </button>
        <div>Answers / Summary</div>
        <div>Source</div>
      </div>

      {/* Virtualized Scroll Body */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="overflow-auto font-mono-num text-xs"
        style={{ height: `${VIEWPORT_HEIGHT}px` }}
      >
        {sortedQueries.length === 0 ? (
          <div className="h-full flex items-center justify-center p-6 text-center text-xs text-slate-400">
            {monitoringEnabled
              ? 'DNS monitoring is active. Waiting for observed cleartext DNS wire traffic (UDP/TCP)...'
              : 'DNS monitoring is disabled by default. Click Start DNS Monitoring to inspect live wire DNS transactions.'}
          </div>
        ) : (
          <div style={{ height: `${totalHeight}px`, position: 'relative', minWidth: '1040px' }}>
            {visibleRows.map((tx, i) => {
              const rowIndex = startIdx + i;
              const top = rowIndex * ROW_HEIGHT;
              const selected = selectedQueryId === tx.id;
              const badge = statusBadge(tx);

              return (
                <div
                  key={tx.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectQuery(tx.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectQuery(tx.id);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    top: `${top}px`,
                    left: 0,
                    right: 0,
                    height: `${ROW_HEIGHT}px`,
                  }}
                  className={`w-full px-3 grid grid-cols-[100px_1.5fr_68px_130px_72px_108px_78px_1.5fr_102px] gap-2 items-center text-left border-b border-[#131C26] cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#162230] text-slate-100'
                      : rowIndex % 2 === 0
                      ? 'bg-[#0B1118] hover:bg-[#101720] text-slate-200'
                      : 'bg-[#080B10]/60 hover:bg-[#101720] text-slate-200'
                  }`}
                >
                  <span className="text-slate-400 truncate">{formatTime(tx.timestampMs)}</span>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDomain(tx.domain);
                      }}
                      title={`Inspect domain details for ${tx.domain}`}
                      className="text-cyan-300 hover:underline truncate text-left cursor-pointer"
                    >
                      {tx.domain}
                    </button>
                    {tx.retransmissionCount > 0 && (
                      <span
                        title={`${tx.retransmissionCount} retransmission(s)`}
                        className="inline-flex items-center gap-0.5 text-[10px] text-amber-300 shrink-0"
                      >
                        <Repeat className="w-2.5 h-2.5" />
                        {tx.retransmissionCount}
                      </span>
                    )}
                  </div>

                  <span className="text-teal-300 font-semibold truncate">{tx.queryType}</span>

                  <span className="text-slate-300 truncate" title={tx.dnsServer}>
                    {tx.dnsServer}
                    {tx.serverPort && tx.serverPort !== 53 ? `:${tx.serverPort}` : ''}
                  </span>

                  <span className="text-slate-300 truncate">{tx.transport}</span>

                  <span className="truncate">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </span>

                  <span
                    className={`truncate ${
                      tx.responseTimeMs === null
                        ? 'text-slate-500'
                        : tx.responseTimeMs >= 200
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {tx.responseTimeMs !== null ? `${tx.responseTimeMs.toFixed(1)} ms` : '—'}
                  </span>

                  <span className="text-slate-300 truncate" title={tx.answerSummary || '—'}>
                    {tx.answerSummary || (tx.status === 'pending' ? 'Awaiting response...' : '—')}
                  </span>

                  <span className="text-[10px] text-slate-400 truncate">
                    {tx.observationSource}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
