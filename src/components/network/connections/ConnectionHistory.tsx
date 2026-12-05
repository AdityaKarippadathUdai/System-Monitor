import React from 'react';
import { History, Info, RotateCcw } from 'lucide-react';
import {
  ConnectionHistoryFilterState,
  ConnectionHistoryResponse,
  ConnectionProtocolFilter,
  ConnectionTimePeriod,
} from '../../../types/network';
import { ConnectionTimeline } from './ConnectionTimeline';

interface ConnectionHistoryProps {
  history: ConnectionHistoryResponse | null;
  period: ConnectionTimePeriod;
  filters: ConnectionHistoryFilterState;
  isLoading: boolean;
  onPeriodChange: (period: ConnectionTimePeriod) => void;
  onFilterChange: <K extends keyof ConnectionHistoryFilterState>(
    key: K,
    value: ConnectionHistoryFilterState[K]
  ) => void;
  onResetFilters: () => void;
  onInspectConnection: (connectionId: string) => void;
}

const PERIODS: ConnectionTimePeriod[] = ['5m', '30m', '1h', '24h', '7d'];
const EVENT_TYPES = [
  { value: 'ALL', label: 'All Event Types' },
  { value: 'tcp_established', label: 'TCP Established' },
  { value: 'tcp_state_changed', label: 'TCP State Changed' },
  { value: 'connection_closed', label: 'Connection Closed' },
  { value: 'listening_socket_opened', label: 'Listening Socket Opened' },
  { value: 'udp_endpoint_appeared', label: 'UDP Endpoint Appeared' },
  { value: 'udp_endpoint_disappeared', label: 'UDP Endpoint Disappeared' },
  { value: 'process_changed', label: 'Process Changed' },
  { value: 'process_terminated', label: 'Process Terminated' },
];

export const ConnectionHistory: React.FC<ConnectionHistoryProps> = ({
  history,
  period,
  filters,
  isLoading,
  onPeriodChange,
  onFilterChange,
  onResetFilters,
  onInspectConnection,
}) => {
  const events = history?.events || [];

  return (
    <div className="space-y-3 font-mono-num">
      {/* Honest Snapshot Disclaimer */}
      <div className="bg-[#0B1118] border border-cyan-500/25 rounded-lg px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <div>
          <div className="font-semibold text-cyan-300">Polling-Observed Connection Event Log</div>
          <p className="text-slate-400 mt-0.5">
            {history?.historyDisclaimer ||
              'Events reflect differential transitions observed between polling snapshots (up to 2,500 retained entries across 7 days) and do not constitute a complete kernel socket audit.'}
          </p>
        </div>
      </div>

      {/* Filters & Period Controls */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider">
            <History className="w-3.5 h-3.5 text-cyan-400" />
            <span>
              Observed Transitions ({history?.totalEvents ?? events.length})
              {isLoading ? ' · Updating...' : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onPeriodChange(p)}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                    period === p
                      ? 'bg-[#162230] text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onResetFilters}
              className="px-2 py-1 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-[11px] text-slate-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 text-cyan-400" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
          <select
            value={filters.protocol}
            onChange={(e) => onFilterChange('protocol', e.target.value as ConnectionProtocolFilter)}
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200"
          >
            <option value="ALL">Protocol: All</option>
            <option value="TCP">TCP / TCP6</option>
            <option value="UDP">UDP / UDP6</option>
          </select>

          <select
            value={filters.eventType}
            onChange={(e) => onFilterChange('eventType', e.target.value)}
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200"
          >
            {EVENT_TYPES.map((et) => (
              <option key={et.value} value={et.value}>
                {et.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={filters.application}
            onChange={(e) => onFilterChange('application', e.target.value)}
            placeholder="Application or PID..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />

          <input
            type="text"
            value={filters.remoteIp}
            onChange={(e) => onFilterChange('remoteIp', e.target.value)}
            placeholder="Remote IP..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />

          <input
            type="text"
            value={filters.port}
            onChange={(e) => onFilterChange('port', e.target.value)}
            placeholder="Port (local or remote)..."
            className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Event Timeline Table */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
        <ConnectionTimeline
          events={events}
          emptyMessage="No differential connection events matched the selected period and filters. Leave the Connections tab active to capture new transitions."
          onInspectConnection={onInspectConnection}
        />
      </div>
    </div>
  );
};
