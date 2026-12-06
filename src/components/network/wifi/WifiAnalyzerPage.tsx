import React from 'react';
import { useWifiStore } from '../../../stores/wifi-store';
import { WifiBandDistribution } from './WifiBandDistribution';
import { WifiChannelChart } from './WifiChannelChart';
import { WifiConnectionCard } from './WifiConnectionCard';
import { WifiHistory } from './WifiHistory';
import { WifiNetworkDetails } from './WifiNetworkDetails';
import { WifiNetworkTable } from './WifiNetworkTable';
import { WifiPermissionStatus } from './WifiPermissionStatus';
import { WifiScanToolbar } from './WifiScanToolbar';
import { WifiSecurityGuidePanel } from './WifiSecurityBadge';
import { WifiSignalChart } from './WifiSignalChart';
import { WifiSummaryCards } from './WifiSummaryCards';

export const WifiAnalyzerPage: React.FC = () => {
  const {
    capabilities,
    connection,
    scanStatus,
    networks,
    selectedNetworkId,
    selectedNetworkDetails,
    signalHistory,
    channelAnalysis,
    bandStatistics,
    history,
    securityGuide,
    selectedInterface,
    signalRangeSecs,
    signalUnitMode,
    historyPeriod,
    searchQuery,
    bandFilter,
    securityFilter,
    sortField,
    sortOrder,
    isLoading,
    isScanning,
    isLoadingDetails,
    error,
    initialize,
    refreshPassiveTelemetry,
    selectInterface,
    scanNow,
    stopScan,
    setAutoScanConfig,
    selectNetwork,
    setSignalRangeSecs,
    setSignalUnitMode,
    setHistoryPeriod,
    setRetentionDays,
    clearHistory,
    setSearchQuery,
    setBandFilter,
    setSecurityFilter,
    setSort,
  } = useWifiStore();

  return (
    <div className="space-y-4">
      <WifiPermissionStatus
        capabilities={capabilities}
        scanStatus={scanStatus}
        error={error}
        onRefreshCapabilities={() => void initialize()}
      />

      <WifiScanToolbar
        capabilities={capabilities}
        scanStatus={scanStatus}
        selectedInterface={selectedInterface}
        isScanning={isScanning}
        onSelectInterface={(iface) => void selectInterface(iface)}
        onScanNow={() => void scanNow()}
        onStopScan={() => void stopScan()}
        onRefreshPassive={() => void refreshPassiveTelemetry()}
        onToggleAutoScan={(enabled, iv) => void setAutoScanConfig(enabled, iv)}
      />

      {isLoading && !connection && !capabilities ? (
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-10 text-center text-xs font-mono-num text-slate-400">
          Inspecting wireless interfaces and OS Wi-Fi capabilities...
        </div>
      ) : (
        <>
          <WifiSummaryCards
            connection={connection}
            scanStatus={scanStatus}
            networkCount={networks.length}
          />

          <WifiConnectionCard connection={connection} />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <WifiSignalChart
              signalHistory={signalHistory}
              rangeSecs={signalRangeSecs}
              unitMode={signalUnitMode}
              onRangeChange={(range) => void setSignalRangeSecs(range)}
              onUnitModeChange={setSignalUnitMode}
            />
            <WifiChannelChart analysis={channelAnalysis} />
          </div>

          <WifiBandDistribution stats={bandStatistics} />

          <div
            className={
              selectedNetworkId !== null
                ? 'grid grid-cols-1 xl:grid-cols-3 gap-4 items-start'
                : ''
            }
          >
            <div className={selectedNetworkId !== null ? 'xl:col-span-2' : ''}>
              <WifiNetworkTable
                networks={networks}
                selectedNetworkId={selectedNetworkId}
                searchQuery={searchQuery}
                bandFilter={bandFilter}
                securityFilter={securityFilter}
                sortField={sortField}
                sortOrder={sortOrder}
                onSearchChange={setSearchQuery}
                onBandFilterChange={setBandFilter}
                onSecurityFilterChange={setSecurityFilter}
                onSortChange={setSort}
                onSelectNetwork={(id) =>
                  void selectNetwork(id === selectedNetworkId ? null : id)
                }
              />
            </div>

            {selectedNetworkId !== null && (
              <WifiNetworkDetails
                details={selectedNetworkDetails}
                isLoading={isLoadingDetails}
                onClose={() => void selectNetwork(null)}
              />
            )}
          </div>

          <WifiSecurityGuidePanel guide={securityGuide} />

          <WifiHistory
            history={history}
            period={historyPeriod}
            onPeriodChange={(p) => void setHistoryPeriod(p)}
            onRetentionChange={(days) => void setRetentionDays(days)}
            onClearHistory={() => void clearHistory()}
          />
        </>
      )}
    </div>
  );
};
