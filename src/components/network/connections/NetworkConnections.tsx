import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Info, ShieldCheck, AlertTriangle } from 'lucide-react';
import { BandwidthUnit, NetworkConnection } from '../../../types/network';
import { useConnectionStore } from '../../../stores/connection-store';
import { ConnectionSummaryCards } from './ConnectionSummaryCards';
import { ConnectionFilters } from './ConnectionFilters';
import { ConnectionTable } from './ConnectionTable';
import { ConnectionHistory } from './ConnectionHistory';
import { ConnectionDetails } from './ConnectionDetails';

interface NetworkConnectionsProps {
  unit: BandwidthUnit;
  onInspectProcess: (pid: number) => void;
}

export const NetworkConnections: React.FC<NetworkConnectionsProps> = ({
  unit,
  onInspectProcess,
}) => {
  const {
    connections,
    recentlyClosed,
    statistics,
    monitoringStatus,
    history,
    selectedConnectionId,
    selectedConnectionDetails,
    isLoading,
    isLoadingDetails,
    isLoadingHistory,
    viewMode,
    pollingIntervalMs,
    filters,
    historyPeriod,
    historyFilters,
    sortField,
    sortOrder,
    page,
    pageSize,
    setViewMode,
    setPollingIntervalMs,
    setFilter,
    resetFilters,
    setSort,
    setPage,
    setPageSize,
    setHistoryPeriod,
    setHistoryFilter,
    resetHistoryFilters,
    selectConnection,
    refreshDetails,
    refreshSnapshot,
  } = useConnectionStore();

  const [showOsNotes, setShowOsNotes] = useState(false);

  const filteredConnections = useMemo(() => {
    const baseList: NetworkConnection[] =
      filters.statePreset === 'RECENTLY_CLOSED'
        ? recentlyClosed
        : connections;

    const searchQ = filters.search.trim().toLowerCase();
    const appQ = filters.application.trim().toLowerCase();
    const localIpQ = filters.localAddress.trim().toLowerCase();
    const remoteIpQ = filters.remoteAddress.trim().toLowerCase();
    const localPortQ = filters.localPort.trim();
    const remotePortQ = filters.remotePort.trim();

    const filtered = baseList.filter((conn) => {
      if (filters.protocol !== 'ALL') {
        if (!conn.protocol.toUpperCase().startsWith(filters.protocol)) return false;
      }

      if (filters.addressFamily !== 'ALL') {
        const fam =
          conn.addressFamily ||
          (conn.protocol.endsWith('6') || conn.localAddress.includes(':') ? 'IPv6' : 'IPv4');
        if (fam !== filters.addressFamily) return false;
      }

      if (filters.statePreset === 'ESTABLISHED' && conn.state !== 'ESTABLISHED') {
        return false;
      }
      if (filters.statePreset === 'LISTEN' && !conn.isListening && conn.state !== 'LISTEN') {
        return false;
      }
      if (filters.statePreset === 'NEW' && conn.status !== 'new') {
        return false;
      }

      if (appQ) {
        const matchesApp =
          conn.processName.toLowerCase().includes(appQ) ||
          (conn.executablePath || '').toLowerCase().includes(appQ) ||
          (conn.pid !== null && String(conn.pid).includes(appQ));
        if (!matchesApp) return false;
      }

      if (localIpQ && !conn.localAddress.toLowerCase().includes(localIpQ)) return false;
      if (remoteIpQ && !conn.remoteAddress.toLowerCase().includes(remoteIpQ)) return false;
      if (localPortQ && !String(conn.localPort).includes(localPortQ)) return false;
      if (remotePortQ && !(conn.remotePort !== null && String(conn.remotePort).includes(remotePortQ))) {
        return false;
      }

      if (searchQ) {
        const hay = [
          conn.processName,
          conn.executablePath || '',
          conn.pid !== null ? String(conn.pid) : '',
          conn.protocol,
          conn.addressFamily || '',
          conn.localAddress,
          String(conn.localPort),
          conn.remoteAddress,
          conn.remotePort !== null ? String(conn.remotePort) : '',
          conn.state,
          conn.interfaceName || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }

      return true;
    });

    filtered.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'application':
          cmp = a.processName.localeCompare(b.processName);
          break;
        case 'pid':
          cmp = (a.pid ?? 0) - (b.pid ?? 0);
          break;
        case 'protocol':
          cmp = a.protocol.localeCompare(b.protocol);
          break;
        case 'localPort':
          cmp = a.localPort - b.localPort;
          break;
        case 'remotePort':
          cmp = (a.remotePort ?? 0) - (b.remotePort ?? 0);
          break;
        case 'state':
          cmp = a.state.localeCompare(b.state);
          break;
        case 'duration':
          cmp = (a.durationSeconds ?? 0) - (b.durationSeconds ?? 0);
          break;
        case 'createdAt':
        default:
          cmp = (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0);
          break;
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });

    return filtered;
  }, [connections, recentlyClosed, filters, sortField, sortOrder]);

  const paginatedConnections = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredConnections.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredConnections.slice(start, start + pageSize);
  }, [filteredConnections, page, pageSize]);

  if (selectedConnectionId !== null) {
    return (
      <ConnectionDetails
        details={selectedConnectionDetails}
        isLoading={isLoadingDetails}
        unit={unit}
        onBack={() => void selectConnection(null)}
        onRefresh={() => void refreshDetails()}
        onInspectProcess={onInspectProcess}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* OS Socket Inspection Status & Limitations Strip */}
      {monitoringStatus && (
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg px-4 py-2.5 text-xs font-mono-num">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {monitoringStatus.perConnectionBytesSupported ? (
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : monitoringStatus.unreadableProcessCount > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-cyan-400 shrink-0" />
              )}
              <span className="text-slate-200 font-semibold truncate">
                {monitoringStatus.platformMethod}
              </span>
              <span className="text-slate-400 hidden md:inline">
                ·{' '}
                {monitoringStatus.perConnectionBytesSupported
                  ? 'Kernel per-connection bytes active'
                  : 'Socket states & ownership live (per-connection bytes N/A)'}
              </span>
              {monitoringStatus.unreadableProcessCount > 0 && (
                <span className="text-amber-300">
                  · {monitoringStatus.unreadableProcessCount} restricted processes
                </span>
              )}
            </div>

            {monitoringStatus.osNotes.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOsNotes((v) => !v)}
                className="text-[11px] text-cyan-300 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span>{showOsNotes ? 'Hide OS Notes' : 'OS Telemetry Notes'}</span>
                {showOsNotes ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {showOsNotes && monitoringStatus.osNotes.length > 0 && (
            <ul className="mt-2 pt-2 border-t border-[#141E28] space-y-1 text-[11px] text-slate-400 list-disc list-inside">
              {monitoringStatus.osNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 4 Summary Cards */}
      <ConnectionSummaryCards
        statistics={statistics}
        onSelectAppFilter={(appName) => {
          setViewMode('live');
          setFilter('application', appName);
        }}
      />

      {/* Search, Filters, View Switcher, Polling Rate */}
      <ConnectionFilters
        filters={filters}
        viewMode={viewMode}
        pollingIntervalMs={pollingIntervalMs}
        isLoading={isLoading}
        totalFiltered={filteredConnections.length}
        recentlyClosedCount={recentlyClosed.length}
        onFilterChange={setFilter}
        onResetFilters={resetFilters}
        onViewModeChange={setViewMode}
        onIntervalChange={setPollingIntervalMs}
        onRefresh={() => void refreshSnapshot()}
      />

      {/* Live Connections Table OR Observable Event History */}
      {viewMode === 'live' ? (
        <ConnectionTable
          connections={paginatedConnections}
          totalCount={filteredConnections.length}
          page={page}
          pageSize={pageSize}
          sortField={sortField}
          sortOrder={sortOrder}
          onSort={setSort}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          onSelectConnection={(id) => void selectConnection(id)}
        />
      ) : (
        <ConnectionHistory
          history={history}
          period={historyPeriod}
          filters={historyFilters}
          isLoading={isLoadingHistory}
          onPeriodChange={(p) => void setHistoryPeriod(p)}
          onFilterChange={(k, v) => void setHistoryFilter(k, v)}
          onResetFilters={() => void resetHistoryFilters()}
          onInspectConnection={(id) => void selectConnection(id)}
        />
      )}
    </div>
  );
};
