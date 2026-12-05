import React, { useState } from 'react';
import {
  Search,
  RotateCcw,
  RefreshCw,
  SlidersHorizontal,
  ListFilter,
  History,
  Cable,
} from 'lucide-react';
import {
  ConnectionAddressFamilyFilter,
  ConnectionFilterState,
  ConnectionProtocolFilter,
  ConnectionStatePreset,
} from '../../../types/network';

interface ConnectionFiltersProps {
  filters: ConnectionFilterState;
  viewMode: 'live' | 'history';
  pollingIntervalMs: number;
  isLoading: boolean;
  totalFiltered: number;
  recentlyClosedCount: number;
  onFilterChange: <K extends keyof ConnectionFilterState>(
    key: K,
    value: ConnectionFilterState[K]
  ) => void;
  onResetFilters: () => void;
  onViewModeChange: (mode: 'live' | 'history') => void;
  onIntervalChange: (ms: number) => void;
  onRefresh: () => void;
}

const PROTOCOL_OPTIONS: ConnectionProtocolFilter[] = ['ALL', 'TCP', 'UDP'];
const FAMILY_OPTIONS: ConnectionAddressFamilyFilter[] = ['ALL', 'IPv4', 'IPv6'];
const STATE_PRESETS: Array<{ value: ConnectionStatePreset; label: string }> = [
  { value: 'ALL', label: 'All States' },
  { value: 'ESTABLISHED', label: 'Established' },
  { value: 'LISTEN', label: 'Listening' },
  { value: 'NEW', label: 'New' },
  { value: 'RECENTLY_CLOSED', label: 'Recently Closed' },
];
const INTERVALS = [1000, 2000, 5000, 10000];

export const ConnectionFilters: React.FC<ConnectionFiltersProps> = ({
  filters,
  viewMode,
  pollingIntervalMs,
  isLoading,
  totalFiltered,
  recentlyClosedCount,
  onFilterChange,
  onResetFilters,
  onViewModeChange,
  onIntervalChange,
  onRefresh,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const hasActiveFilters =
    filters.search !== '' ||
    filters.protocol !== 'ALL' ||
    filters.addressFamily !== 'ALL' ||
    filters.statePreset !== 'ALL' ||
    filters.application !== '' ||
    filters.localPort !== '' ||
    filters.remotePort !== '' ||
    filters.localAddress !== '' ||
    filters.remoteAddress !== '';

  return (
    <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-3 font-mono-num">
      {/* Top Row: View Mode Switcher + Search + Polling Rate + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          {/* Live vs History Mode Switcher */}
          <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onViewModeChange('live')}
              className={`px-2.5 py-1 text-[11px] rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                viewMode === 'live'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Cable className="w-3 h-3" />
              <span>Live Connections</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('history')}
              className={`px-2.5 py-1 text-[11px] rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                viewMode === 'history'
                  ? 'bg-[#162230] text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <History className="w-3 h-3" />
              <span>Event History</span>
            </button>
          </div>

          {viewMode === 'live' && (
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => onFilterChange('search', e.target.value)}
                placeholder="Search app, PID, IP, port, interface, state..."
                aria-label="Search network connections"
                className="w-full bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Polling Rate Selector */}
          <div className="inline-flex items-center gap-1 bg-[#080B10] border border-[#1A2633] rounded px-2 py-1">
            <SlidersHorizontal className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="text-[10px] text-slate-500 uppercase mr-0.5">Inspect</span>
            {INTERVALS.map((ms) => (
              <button
                key={ms}
                type="button"
                onClick={() => onIntervalChange(ms)}
                className={`px-1.5 py-0.5 rounded text-[11px] cursor-pointer whitespace-nowrap ${
                  pollingIntervalMs === ms
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ms / 1000}s
              </button>
            ))}
          </div>

          {viewMode === 'live' && (
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className={`px-2.5 py-1.5 rounded border text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                showAdvanced
                  ? 'bg-[#162230] border-cyan-500/40 text-cyan-300'
                  : 'bg-[#101720] border-[#1A2633] text-slate-300 hover:text-slate-100'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              <span>Endpoints / Ports</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Quick Filter Chips (Live View) */}
      {viewMode === 'live' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#141E28]">
          <div className="flex flex-wrap items-center gap-2">
            {/* Protocol */}
            <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
              {PROTOCOL_OPTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onFilterChange('protocol', p)}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                    filters.protocol === p
                      ? 'bg-[#162230] text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Address Family */}
            <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
              {FAMILY_OPTIONS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onFilterChange('addressFamily', f)}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                    filters.addressFamily === f
                      ? 'bg-[#162230] text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {/* State Presets */}
            <div className="inline-flex flex-wrap items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
              {STATE_PRESETS.map((st) => (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => onFilterChange('statePreset', st.value)}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                    filters.statePreset === st.value
                      ? 'bg-[#162230] text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st.label}
                  {st.value === 'RECENTLY_CLOSED' && recentlyClosedCount > 0
                    ? ` (${recentlyClosedCount})`
                    : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <span className="text-slate-400">{totalFiltered} shown</span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="px-2 py-1 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-cyan-400" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optional Precision Endpoint & Port Filter Bar */}
      {viewMode === 'live' && showAdvanced && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2 border-t border-[#141E28] text-xs">
          <input
            type="text"
            value={filters.application}
            onChange={(e) => onFilterChange('application', e.target.value)}
            placeholder="Application or PID..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />
          <input
            type="text"
            value={filters.localAddress}
            onChange={(e) => onFilterChange('localAddress', e.target.value)}
            placeholder="Local IP..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />
          <input
            type="text"
            value={filters.localPort}
            onChange={(e) => onFilterChange('localPort', e.target.value)}
            placeholder="Local Port..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />
          <input
            type="text"
            value={filters.remoteAddress}
            onChange={(e) => onFilterChange('remoteAddress', e.target.value)}
            placeholder="Remote IP..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />
          <input
            type="text"
            value={filters.remotePort}
            onChange={(e) => onFilterChange('remotePort', e.target.value)}
            placeholder="Remote Port..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />
        </div>
      )}
    </div>
  );
};
