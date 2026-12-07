import React from 'react';
import { Filter, RotateCcw, Search } from 'lucide-react';
import { DnsQueryFilter, DnsServer } from '../../../types/dns';

interface DnsQueryFiltersProps {
  filter: DnsQueryFilter;
  knownServers: DnsServer[];
  observedServerIps: string[];
  onChangeFilter: (patch: Partial<DnsQueryFilter>) => void;
  onReset: () => void;
}

const QUERY_TYPES = [
  'all',
  'A',
  'AAAA',
  'CNAME',
  'MX',
  'TXT',
  'NS',
  'PTR',
  'SOA',
  'SRV',
  'CAA',
  'HTTPS',
  'SVCB',
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'successful', label: 'NOERROR / Completed' },
  { value: 'nxdomain', label: 'NXDOMAIN' },
  { value: 'servfail', label: 'SERVFAIL' },
  { value: 'refused', label: 'REFUSED' },
  { value: 'timeout', label: 'Timeout' },
  { value: 'pending', label: 'Pending' },
  { value: 'truncated', label: 'Truncated (TC=1)' },
  { value: 'other', label: 'Other RCODEs' },
];

const TIME_RANGES = [
  { value: 'all', label: 'All Captured' },
  { value: '5m', label: 'Last 5m' },
  { value: '15m', label: 'Last 15m' },
  { value: '1h', label: 'Last 1h' },
  { value: '24h', label: 'Last 24h' },
  { value: '7d', label: 'Last 7d' },
];

export const DnsQueryFilters: React.FC<DnsQueryFiltersProps> = ({
  filter,
  knownServers,
  observedServerIps,
  onChangeFilter,
  onReset,
}) => {
  const serverOptions = Array.from(
    new Set([
      ...knownServers.map((s) => s.address),
      ...observedServerIps,
    ])
  ).filter(Boolean);

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono-num uppercase tracking-wider">
          <Filter className="w-3.5 h-3.5 text-cyan-400" />
          <span>DNS Query Filters</span>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="px-2 py-1 rounded bg-[#080B10] hover:bg-[#101720] border border-[#1A2633] text-[11px] font-mono-num text-slate-300 inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3 text-slate-400" />
          <span>Reset</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-2">
        {/* Search */}
        <div className="relative xl:col-span-2">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filter.search ?? ''}
            onChange={(e) => onChangeFilter({ search: e.target.value })}
            placeholder="Search domain, answer IP, server..."
            className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
          />
        </div>

        {/* Query Type */}
        <select
          value={filter.queryType ?? 'all'}
          onChange={(e) => onChangeFilter({ queryType: e.target.value })}
          aria-label="Filter by query type"
          className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
        >
          {QUERY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t === 'all' ? 'Type: All' : `Type: ${t}`}
            </option>
          ))}
        </select>

        {/* Status */}
        <select
          value={filter.status ?? 'all'}
          onChange={(e) => onChangeFilter({ status: e.target.value })}
          aria-label="Filter by status"
          className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Transport */}
        <select
          value={filter.transport ?? 'all'}
          onChange={(e) => onChangeFilter({ transport: e.target.value })}
          aria-label="Filter by transport"
          className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
        >
          <option value="all">Transport: All</option>
          <option value="UDP">UDP</option>
          <option value="TCP">TCP</option>
        </select>

        {/* DNS Server */}
        <select
          value={filter.dnsServer ?? 'all'}
          onChange={(e) => onChangeFilter({ dnsServer: e.target.value })}
          aria-label="Filter by DNS server"
          className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
        >
          <option value="all">Server: All</option>
          {serverOptions.map((srv) => (
            <option key={srv} value={srv}>
              {srv}
            </option>
          ))}
        </select>

        {/* RTT Min/Max */}
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={0}
            value={filter.minResponseMs ?? ''}
            onChange={(e) =>
              onChangeFilter({
                minResponseMs: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
              })
            }
            placeholder="Min ms"
            aria-label="Minimum response time in milliseconds"
            className="w-1/2 bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2 py-1.5 text-xs text-slate-200 font-mono-num"
          />
          <input
            type="number"
            min={0}
            value={filter.maxResponseMs ?? ''}
            onChange={(e) =>
              onChangeFilter({
                maxResponseMs: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
              })
            }
            placeholder="Max ms"
            aria-label="Maximum response time in milliseconds"
            className="w-1/2 bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2 py-1.5 text-xs text-slate-200 font-mono-num"
          />
        </div>

        {/* Time Range */}
        <select
          value={filter.timeRange ?? 'all'}
          onChange={(e) => onChangeFilter({ timeRange: e.target.value })}
          aria-label="Filter by time range"
          className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono-num"
        >
          {TIME_RANGES.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
