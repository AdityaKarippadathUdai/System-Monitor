import React, { useEffect, useMemo } from 'react';
import {
  Bell,
  History,
  Layers,
  RefreshCw,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  ApplicationProcessHistorySummary,
  ApplicationTimePeriod,
  BandwidthUnit,
  NetworkAttributionCapabilities,
  NetworkAttributionStatus,
  ProcessNetworkUsage,
} from '../../../types/system';
import { useApplicationNetworkStore } from '../../../stores/application-network-store';
import { formatBandwidthRate, formatBytes } from '../../../utils/formatters';
import { AttributionStatus } from './AttributionStatus';
import { ApplicationUsageCards } from './ApplicationUsageCards';
import { ApplicationSearch } from './ApplicationSearch';
import { ApplicationUsageTable } from './ApplicationUsageTable';

interface ApplicationNetworkMonitorProps {
  processes: ProcessNetworkUsage[];
  capabilities?: NetworkAttributionCapabilities;
  unit: BandwidthUnit;
  isRefreshing: boolean;
  onRefresh: () => void;
  onSelectApp: (pid: number) => void;
}

const HISTORY_PERIODS: ApplicationTimePeriod[] = ['5m', '30m', '1h', '24h', '7d', '30d'];

function buildFallbackStatus(cap?: NetworkAttributionCapabilities): NetworkAttributionStatus | null {
  if (!cap) return null;
  return {
    state:
      cap.level === 'full'
        ? 'fully_supported'
        : cap.level === 'partial' || cap.level === 'connections_only'
        ? 'partially_supported'
        : 'unavailable' === cap.level
        ? 'monitoring_unavailable'
        : 'unsupported',
    label:
      cap.level === 'full'
        ? 'Full Kernel Attribution'
        : cap.level === 'connections_only'
        ? 'Socket Attribution Only'
        : 'Partial Bandwidth Attribution',
    level: cap.level,
    perProcessBytesSupported: cap.perProcessBytesSupported,
    socketOwnershipSupported: cap.level !== 'unavailable',
    isElevated: cap.isElevated,
    platformMethod: cap.platformMethod,
    kernelSupport: cap.platformMethod,
    limitationReason: cap.limitationReason,
    remediationHint: null,
    unreadableProcessCount: cap.unreadableProcessCount,
  };
}

export const ApplicationNetworkMonitor: React.FC<ApplicationNetworkMonitorProps> = ({
  processes,
  capabilities,
  unit,
  isRefreshing,
  onRefresh,
  onSelectApp,
}) => {
  const {
    searchQuery,
    statusFilter,
    sortField,
    sortOrder,
    historyPeriod,
    attributionStatus,
    appSummary,
    isLoadingSummary,
    alertConfig,
    alerts,
    showAlertsPanel,
    setSearchQuery,
    setStatusFilter,
    setSort,
    setHistoryPeriod,
    setShowAlertsPanel,
    updateAlertConfig,
    dismissAlert,
    clearAlerts,
    refreshApplicationSummary,
  } = useApplicationNetworkStore();

  useEffect(() => {
    if (!appSummary) {
      void refreshApplicationSummary(historyPeriod);
    }
  }, [appSummary, historyPeriod, refreshApplicationSummary]);

  const effectiveStatus = attributionStatus ?? appSummary?.attributionStatus ?? buildFallbackStatus(capabilities);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = processes.filter((p) => {
      const hasTraffic =
        (p.downloadSpeedBytesSec ?? 0) > 0 || (p.uploadSpeedBytesSec ?? 0) > 0;
      const isActive = hasTraffic || p.activeConnections > 0;

      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'inactive' && isActive) return false;

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        String(p.pid).includes(q) ||
        (p.executablePath && p.executablePath.toLowerCase().includes(q)) ||
        p.protocols.some((proto) => proto.toLowerCase().includes(q))
      );
    });

    const mult = sortOrder === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const val = (item: ProcessNetworkUsage): number | string => {
        switch (sortField) {
          case 'downloadSpeed':
            return item.downloadSpeedBytesSec ?? -1;
          case 'uploadSpeed':
            return item.uploadSpeedBytesSec ?? -1;
          case 'received':
            return item.totalDownloadedBytes ?? -1;
          case 'transmitted':
            return item.totalUploadedBytes ?? -1;
          case 'totalTraffic':
            return item.combinedTotalBytes ?? item.combinedSpeedBytesSec ?? -1;
          case 'pid':
            return item.pid;
          case 'status':
            return (item.downloadSpeedBytesSec ?? 0) > 0 ||
              (item.uploadSpeedBytesSec ?? 0) > 0
              ? 2
              : item.activeConnections > 0
              ? 1
              : 0;
          case 'name':
            return item.name.toLowerCase();
        }
      };

      const av = val(a);
      const bv = val(b);
      if (typeof av === 'string' && typeof bv === 'string') {
        return av.localeCompare(bv) * mult;
      }
      if (av === bv) {
        if (b.activeConnections !== a.activeConnections) {
          return b.activeConnections - a.activeConnections;
        }
        return a.pid - b.pid;
      }
      return ((av as number) - (bv as number)) * mult;
    });
  }, [processes, searchQuery, statusFilter, sortField, sortOrder]);

  const livePidSet = useMemo(() => new Set(processes.map((p) => p.pid)), [processes]);

  const renderTopConsumerColumn = (
    title: string,
    items: ApplicationProcessHistorySummary[],
    metric: 'dl' | 'ul' | 'total'
  ) => (
    <div className="bg-[#101720] border border-[#14202c] rounded-lg p-3 space-y-2">
      <div className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider font-mono-num">
        {title}
      </div>
      {items.length === 0 ? (
        <div className="text-[11px] text-slate-500 font-mono-num py-2">
          No measured application history yet.
        </div>
      ) : (
        <div className="space-y-1.5">
          {items.slice(0, 5).map((item, idx) => {
            const valueBytes =
              metric === 'dl'
                ? item.totalDownloadedBytes
                : metric === 'ul'
                ? item.totalUploadedBytes
                : item.totalDownloadedBytes + item.totalUploadedBytes;
            const canSelect = livePidSet.has(item.pid) || item.pid > 0;
            return (
              <button
                key={`${metric}-${item.applicationKey}-${item.pid}`}
                type="button"
                disabled={!canSelect}
                onClick={() => canSelect && onSelectApp(item.pid)}
                className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 rounded hover:bg-[#16202C] transition-colors cursor-pointer disabled:cursor-default text-xs font-mono-num"
              >
                <span className="truncate text-slate-200">
                  <span className="text-slate-500 mr-1.5">#{idx + 1}</span>
                  {item.name}
                </span>
                <span className="text-slate-300 shrink-0">
                  {item.isMeasured ? formatBytes(valueBytes) : '—'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Attribution Capability Status */}
      <AttributionStatus status={effectiveStatus} />

      {/* 6 Application Summary Cards */}
      <ApplicationUsageCards
        processes={processes}
        summary={appSummary}
        unit={unit}
        onSelectApp={onSelectApp}
      />

      {/* Alerts Configuration & Feed Panel */}
      {(showAlertsPanel || alerts.length > 0) && (
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3 font-mono-num">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider">
              <Bell className="w-3.5 h-3.5 text-amber-400" />
              <span>Application Bandwidth Alerts ({alerts.length})</span>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertConfig.enabled}
                  onChange={(e) => updateAlertConfig({ enabled: e.target.checked })}
                  className="accent-cyan-400"
                />
                <span>Monitoring Alerts Enabled</span>
              </label>
              {alerts.length > 0 && (
                <button
                  type="button"
                  onClick={clearAlerts}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Clear Feed
                </button>
              )}
            </div>
          </div>

          {showAlertsPanel && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase">DL Speed Limit (MB/s)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={
                    alertConfig.downloadThresholdBytesSec
                      ? Math.round((alertConfig.downloadThresholdBytesSec / (1024 * 1024)) * 10) / 10
                      : ''
                  }
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    updateAlertConfig({
                      downloadThresholdBytesSec:
                        e.target.value && Number.isFinite(n) && n > 0
                          ? Math.round(n * 1024 * 1024)
                          : null,
                    });
                  }}
                  placeholder="Off"
                  className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase">UL Speed Limit (MB/s)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={
                    alertConfig.uploadThresholdBytesSec
                      ? Math.round((alertConfig.uploadThresholdBytesSec / (1024 * 1024)) * 10) / 10
                      : ''
                  }
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    updateAlertConfig({
                      uploadThresholdBytesSec:
                        e.target.value && Number.isFinite(n) && n > 0
                          ? Math.round(n * 1024 * 1024)
                          : null,
                    });
                  }}
                  placeholder="Off"
                  className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase">Total Usage Limit (MB)</span>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={
                    alertConfig.totalDataThresholdBytes
                      ? Math.round(alertConfig.totalDataThresholdBytes / (1024 * 1024))
                      : ''
                  }
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    updateAlertConfig({
                      totalDataThresholdBytes:
                        e.target.value && Number.isFinite(n) && n > 0
                          ? Math.round(n * 1024 * 1024)
                          : null,
                    });
                  }}
                  placeholder="Off"
                  className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase">Cooldown (sec)</span>
                <input
                  type="number"
                  min="5"
                  step="5"
                  value={alertConfig.cooldownSeconds}
                  onChange={(e) =>
                    updateAlertConfig({
                      cooldownSeconds: Math.max(5, Number(e.target.value) || 60),
                    })
                  }
                  className="w-full bg-[#080B10] border border-[#1A2633] rounded px-2.5 py-1.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
                />
              </label>

              <label className="flex items-end pb-1.5 gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertConfig.alertOnNewActivity}
                  onChange={(e) => updateAlertConfig({ alertOnNewActivity: e.target.checked })}
                  className="accent-cyan-400"
                />
                <span className="text-[11px]">Alert on new network activity</span>
              </label>
            </div>
          )}

          {alerts.length > 0 && (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
              {alerts.slice(0, 12).map((alert) => (
                <div
                  key={alert.id}
                  className="bg-[#101720] border border-amber-500/25 rounded px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onSelectApp(alert.pid)}
                    className="text-left text-slate-200 hover:text-cyan-300 truncate cursor-pointer"
                  >
                    <span className="text-amber-300 mr-2">
                      {new Date(alert.timestamp).toLocaleTimeString([], {
                        hour12: false,
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                    {alert.message}
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissAlert(alert.id)}
                    aria-label="Dismiss alert"
                    className="text-slate-500 hover:text-slate-200 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Application Usage Table Card */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#1A2633] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-100 uppercase tracking-wider font-mono-num flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-emerald-400" />
                Application Network Usage Monitor
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
                Showing {filteredAndSorted.length} of {processes.length} processes · Click any application for sockets, endpoints &amp; history
              </p>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="px-2.5 py-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-xs font-mono-num text-slate-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </div>

          <ApplicationSearch
            searchQuery={searchQuery}
            statusFilter={statusFilter}
            sortField={sortField}
            sortOrder={sortOrder}
            alertsCount={alerts.length}
            showAlertsPanel={showAlertsPanel}
            onSearchChange={setSearchQuery}
            onFilterChange={setStatusFilter}
            onSortFieldChange={setSort}
            onToggleAlertsPanel={() => setShowAlertsPanel(!showAlertsPanel)}
          />
        </div>

        <ApplicationUsageTable
          processes={filteredAndSorted}
          totalCount={processes.length}
          unit={unit}
          sortField={sortField}
          sortOrder={sortOrder}
          hasFilter={Boolean(searchQuery.trim()) || statusFilter !== 'all'}
          onSort={setSort}
          onSelectApp={onSelectApp}
        />
      </div>

      {/* Persistent Per-Application Historical Usage & Top Consumers */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider font-mono-num flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-cyan-400" />
              Persistent Application Bandwidth History
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              30-day bucketed per-application traffic store · Daily, Weekly, Monthly totals &amp; top consumers
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
              {HISTORY_PERIODS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => void setHistoryPeriod(opt)}
                  className={`px-2 py-1 text-[11px] font-mono-num rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    historyPeriod === opt
                      ? 'bg-[#162230] text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void refreshApplicationSummary(historyPeriod)}
              disabled={isLoadingSummary}
              className="p-1.5 rounded bg-[#101720] hover:bg-[#16202C] border border-[#1A2633] text-slate-300 cursor-pointer disabled:opacity-50"
              title="Refresh persisted application summaries"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSummary ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Daily / Weekly / Monthly Summary Tiles */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono-num">
          <div className="bg-[#101720] border border-[#14202c] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Daily Usage (24h)</div>
            <div className="text-base font-bold text-slate-100 mt-1">
              {appSummary?.dailyUsage.measuredAppsCount
                ? formatBytes(appSummary.dailyUsage.totalBytes)
                : effectiveStatus?.perProcessBytesSupported
                ? '0 B'
                : 'N/A'}
            </div>
            <div className="text-[10px] text-slate-400 mt-1">
              DL {formatBytes(appSummary?.dailyUsage.downloadedBytes ?? 0)} · UL{' '}
              {formatBytes(appSummary?.dailyUsage.uploadedBytes ?? 0)}
            </div>
          </div>

          <div className="bg-[#101720] border border-[#14202c] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Weekly Usage (7d)</div>
            <div className="text-base font-bold text-slate-100 mt-1">
              {appSummary?.weeklyUsage.measuredAppsCount
                ? formatBytes(appSummary.weeklyUsage.totalBytes)
                : effectiveStatus?.perProcessBytesSupported
                ? '0 B'
                : 'N/A'}
            </div>
            <div className="text-[10px] text-slate-400 mt-1">
              DL {formatBytes(appSummary?.weeklyUsage.downloadedBytes ?? 0)} · UL{' '}
              {formatBytes(appSummary?.weeklyUsage.uploadedBytes ?? 0)}
            </div>
          </div>

          <div className="bg-[#101720] border border-[#14202c] rounded-lg p-3">
            <div className="text-[11px] text-slate-400">Monthly Usage (30d)</div>
            <div className="text-base font-bold text-slate-100 mt-1">
              {appSummary?.monthlyUsage.measuredAppsCount
                ? formatBytes(appSummary.monthlyUsage.totalBytes)
                : effectiveStatus?.perProcessBytesSupported
                ? '0 B'
                : 'N/A'}
            </div>
            <div className="text-[10px] text-slate-400 mt-1">
              DL {formatBytes(appSummary?.monthlyUsage.downloadedBytes ?? 0)} · UL{' '}
              {formatBytes(appSummary?.monthlyUsage.uploadedBytes ?? 0)}
            </div>
          </div>
        </div>

        {/* Top Download / Top Upload / Top Total Consumers */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider font-mono-num flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            Top Consumers ({historyPeriod})
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {renderTopConsumerColumn(
              'Top Download Consumers',
              appSummary?.topDownloadApps ?? [],
              'dl'
            )}
            {renderTopConsumerColumn(
              'Top Upload Consumers',
              appSummary?.topUploadApps ?? [],
              'ul'
            )}
            {renderTopConsumerColumn(
              'Top Total Traffic Consumers',
              appSummary?.topTotalApps ?? [],
              'total'
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
