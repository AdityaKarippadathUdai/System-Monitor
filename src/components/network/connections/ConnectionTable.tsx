import React from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { ConnectionSortField, NetworkConnection } from '../../../types/network';
import { formatUptime } from '../../../utils/formatters';
import { AppIconBadge } from '../AppIconBadge';
import {
  ConnectionLifecycleTag,
  ConnectionStateBadge,
  SecurityIndicatorBadges,
} from './ConnectionStateBadge';

interface ConnectionTableProps {
  connections: NetworkConnection[];
  totalCount: number;
  page: number;
  pageSize: number;
  sortField: ConnectionSortField;
  sortOrder: 'asc' | 'desc';
  onSort: (field: ConnectionSortField) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onSelectConnection: (connectionId: string) => void;
}

const PAGE_SIZES = [25, 50, 100, 200];

export const ConnectionTable: React.FC<ConnectionTableProps> = ({
  connections,
  totalCount,
  page,
  pageSize,
  sortField,
  sortOrder,
  onSort,
  onPageChange,
  onPageSizeChange,
  onSelectConnection,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalCount, safePage * pageSize);

  const SortButton: React.FC<{ field: ConnectionSortField; label: string; alignRight?: boolean }> = ({
    field,
    label,
    alignRight,
  }) => {
    const active = sortField === field;
    return (
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1 cursor-pointer hover:text-slate-200 ${
          alignRight ? 'justify-end w-full' : ''
        } ${active ? 'text-cyan-300' : ''}`}
      >
        <span>{label}</span>
        <ArrowUpDown className={`w-3 h-3 ${active ? 'text-cyan-400' : 'text-slate-600'}`} />
        {active && <span className="text-[9px]">{sortOrder === 'asc' ? '▲' : '▼'}</span>}
      </button>
    );
  };

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono-num">
          <thead>
            <tr className="bg-[#080B10] border-b border-[#1A2633] text-[10px] uppercase tracking-wider text-slate-400">
              <th className="py-2.5 px-3.5">
                <SortButton field="application" label="Application" />
              </th>
              <th className="py-2.5 px-2.5">
                <SortButton field="pid" label="PID" />
              </th>
              <th className="py-2.5 px-2.5">
                <SortButton field="protocol" label="Protocol" />
              </th>
              <th className="py-2.5 px-3">Local Address</th>
              <th className="py-2.5 px-2.5 text-right">
                <SortButton field="localPort" label="Local Port" alignRight />
              </th>
              <th className="py-2.5 px-3">Remote Address</th>
              <th className="py-2.5 px-2.5 text-right">
                <SortButton field="remotePort" label="Remote Port" alignRight />
              </th>
              <th className="py-2.5 px-3">
                <SortButton field="state" label="State" />
              </th>
              <th className="py-2.5 px-2.5 text-right">
                <SortButton field="duration" label="Duration" alignRight />
              </th>
              <th className="py-2.5 px-3.5 text-right">
                <SortButton field="createdAt" label="Status" alignRight />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#141E28]">
            {connections.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-slate-500">
                  No matching network connections found for the current filters.
                </td>
              </tr>
            ) : (
              connections.map((conn) => {
                const family =
                  conn.addressFamily ||
                  (conn.protocol.endsWith('6') || conn.localAddress.includes(':') ? 'IPv6' : 'IPv4');
                const remoteAddrDisplay =
                  conn.remoteAddress === '0.0.0.0' || conn.remoteAddress === '::' || conn.remoteAddress === '*'
                    ? '*'
                    : conn.remoteAddress;

                return (
                  <tr
                    key={conn.id}
                    onClick={() => onSelectConnection(conn.id)}
                    className={`hover:bg-[#101720] cursor-pointer transition-colors ${
                      conn.status === 'recently_closed' ? 'opacity-70' : ''
                    }`}
                  >
                    <td className="py-2 px-3.5 max-w-[220px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <AppIconBadge
                          name={conn.processName}
                          executablePath={conn.executablePath}
                          iconDataUrl={conn.iconDataUrl ?? conn.process?.iconDataUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div
                            className="text-slate-100 font-semibold truncate"
                            title={conn.executablePath || conn.processName}
                          >
                            {conn.processName}
                          </div>
                          {conn.interfaceName && (
                            <div className="text-[10px] text-slate-500 truncate">
                              iface: {conn.interfaceName}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                      {conn.pid ?? '—'}
                    </td>

                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className="text-cyan-300 font-semibold">{conn.protocol}</span>
                      <span className="text-[10px] text-slate-500 ml-1">{family}</span>
                    </td>

                    <td
                      className="py-2 px-3 text-slate-300 max-w-[180px] truncate"
                      title={conn.localAddress}
                    >
                      {conn.localAddress}
                    </td>

                    <td className="py-2 px-2.5 text-right text-slate-200 whitespace-nowrap">
                      {conn.localPort}
                    </td>

                    <td
                      className="py-2 px-3 text-slate-200 max-w-[180px] truncate"
                      title={conn.remoteAddress}
                    >
                      {remoteAddrDisplay}
                    </td>

                    <td className="py-2 px-2.5 text-right text-slate-300 whitespace-nowrap">
                      {conn.remotePort ?? '—'}
                    </td>

                    <td className="py-2 px-3 whitespace-nowrap">
                      <ConnectionStateBadge state={conn.state} protocol={conn.protocol} />
                    </td>

                    <td className="py-2 px-2.5 text-right text-slate-400 whitespace-nowrap">
                      {formatUptime(conn.durationSeconds ?? 0)}
                    </td>

                    <td className="py-2 px-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <SecurityIndicatorBadges indicators={conn.securityIndicators} />
                        <ConnectionLifecycleTag status={conn.status} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      <div className="bg-[#080B10] border-t border-[#1A2633] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono-num text-slate-400">
        <div>
          Showing <span className="text-slate-200">{startIdx}</span>&ndash;
          <span className="text-slate-200">{endIdx}</span> of{' '}
          <span className="text-slate-200">{totalCount}</span> connections
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500">Rows</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="bg-[#0B1118] border border-[#1A2633] rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              {PAGE_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </label>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              className="p-1 rounded bg-[#0B1118] border border-[#1A2633] text-slate-300 hover:bg-[#101720] disabled:opacity-40 cursor-pointer disabled:cursor-default"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px]">
              Page <span className="text-slate-200">{safePage}</span> / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              className="p-1 rounded bg-[#0B1118] border border-[#1A2633] text-slate-300 hover:bg-[#101720] disabled:opacity-40 cursor-pointer disabled:cursor-default"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
