import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  HelpCircle,
  History,
  ListFilter,
  Settings,
} from 'lucide-react';
import { useDeviceDiscoveryStore } from '../../../stores/device-discovery-store';
import { DeviceSummaryCards } from './DeviceSummaryCards';
import { LocalNetworkPanel } from './LocalNetworkPanel';
import { DiscoveryControls } from './DiscoveryControls';
import { DeviceTable } from './DeviceTable';
import { UnknownDevicesPanel } from './UnknownDevicesPanel';
import { DeviceDetailsPanel } from './DeviceDetailsPanel';
import { DeviceHistoryPanel } from './DeviceHistoryPanel';
import { DiscoverySettingsExport } from './DiscoverySettingsExport';

type DevicesSubSection = 'inventory' | 'unknown' | 'history' | 'settings';

export const DevicesPage: React.FC = () => {
  const [section, setSection] = useState<DevicesSubSection>('inventory');

  const {
    dashboard,
    history,
    selectedDeviceId,
    selectedDetails,
    selectedIds,
    historyPeriod,
    filter,
    selectedMethod,
    selectedInterface,
    isLoading,
    isScanning,
    isLoadingDetails,
    isProbingDevice,
    isBusy,
    error,
    lastExportResult,
    lastOuiImportResult,
    initialize,
    setHistoryPeriod,
    setSelectedInterface,
    setSelectedMethod,
    setFilter,
    setSort,
    toggleSelectRow,
    startDiscovery,
    stopDiscovery,
    refreshDevices,
    selectDevice,
    saveDeviceUpdate,
    probeDevice,
    updateSettings,
    setAutoDiscovery,
    clearHistory,
    importOuiFile,
    exportDevices,
    setError,
  } = useDeviceDiscoveryStore();

  useEffect(() => {
    if (!dashboard && !isLoading) {
      void initialize();
    }
  }, [dashboard, isLoading, initialize]);

  if (isLoading && !dashboard) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-12 text-center text-xs font-mono-num text-slate-400">
        Inspecting local network interfaces, neighbor tables, and OUI vendor database...
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="bg-[#0B1118] border border-rose-500/40 rounded-lg p-6 text-xs font-mono-num text-rose-600 dark:text-rose-300">
        {error || 'Unable to load Network Device Discovery module.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-[#0B1118] border border-rose-500/40 rounded-lg px-4 py-2.5 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-[11px] font-mono-num underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 6 Summary Cards */}
      <DeviceSummaryCards statistics={dashboard.statistics} />

      {/* Local Network Info & Permissions */}
      <LocalNetworkPanel
        localNetwork={dashboard.localNetwork}
        permissions={dashboard.status.permissions}
        ouiCount={dashboard.status.ouiDatabaseEntries}
        ouiSource={dashboard.status.ouiDatabaseSource}
      />

      {/* Scan & Auto-Discovery Controls */}
      <DiscoveryControls
        interfaces={dashboard.interfaces}
        selectedInterface={selectedInterface}
        selectedMethod={selectedMethod}
        status={dashboard.status}
        isScanning={isScanning}
        isBusy={isBusy}
        onSelectInterface={(iface) => void setSelectedInterface(iface)}
        onSelectMethod={setSelectedMethod}
        onStartDiscovery={() =>
          void startDiscovery(
            selectedMethod === 'tcp_ports' || dashboard.settings.enableTcpPortProbes
              ? dashboard.settings.tcpProbePorts
              : null
          )
        }
        onStopDiscovery={() => void stopDiscovery()}
        onRefreshDevices={() => void refreshDevices()}
        onToggleAutoDiscovery={(enabled, intervalSecs) => void setAutoDiscovery(enabled, intervalSecs)}
        onClearHistory={() => void clearHistory()}
      />

      {/* Sub-navigation inside Devices Module */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center bg-[#080B10] border border-[#1A2633] rounded p-0.5">
          <button
            type="button"
            onClick={() => setSection('inventory')}
            className={`px-2.5 py-1 rounded text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer ${
              section === 'inventory'
                ? 'bg-[#162230] text-cyan-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListFilter className="w-3.5 h-3.5" />
            <span>Discovered Devices ({dashboard.devices.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('unknown')}
            className={`px-2.5 py-1 rounded text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer ${
              section === 'unknown'
                ? 'bg-[#162230] text-cyan-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Unknown Devices ({dashboard.unknownDevices.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('history')}
            className={`px-2.5 py-1 rounded text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer ${
              section === 'history'
                ? 'bg-[#162230] text-cyan-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History &amp; Timeline</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('settings')}
            className={`px-2.5 py-1 rounded text-xs font-mono-num inline-flex items-center gap-1.5 cursor-pointer ${
              section === 'settings'
                ? 'bg-[#162230] text-cyan-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings, OUI &amp; Export</span>
          </button>
        </div>

        {selectedIds.length > 0 && (
          <span className="text-[11px] font-mono-num text-cyan-600 dark:text-cyan-300">
            {selectedIds.length} row(s) selected for scoped export
          </span>
        )}
      </div>

      {/* Active Sub-View */}
      {section === 'inventory' && (
        <DeviceTable
          devices={dashboard.devices}
          filter={filter}
          selectedDeviceId={selectedDeviceId}
          selectedIds={selectedIds}
          onFilterChange={setFilter}
          onSortChange={setSort}
          onSelectDevice={(id) => void selectDevice(id)}
          onToggleRowSelect={toggleSelectRow}
          onToggleTrust={(dev) =>
            void saveDeviceUpdate({ deviceId: dev.id, isTrusted: !dev.isTrusted })
          }
          onToggleFavorite={(dev) =>
            void saveDeviceUpdate({ deviceId: dev.id, isFavorite: !dev.isFavorite })
          }
        />
      )}

      {section === 'unknown' && (
        <UnknownDevicesPanel
          unknownDevices={dashboard.unknownDevices}
          onSelectDevice={(id) => void selectDevice(id)}
          onMarkTrusted={(id) => void saveDeviceUpdate({ deviceId: id, isTrusted: true })}
        />
      )}

      {section === 'history' && (
        <DeviceHistoryPanel
          history={history}
          period={historyPeriod}
          onPeriodChange={(p) => void setHistoryPeriod(p)}
        />
      )}

      {section === 'settings' && (
        <DiscoverySettingsExport
          settings={dashboard.settings}
          selectedCount={selectedIds.length}
          isBusy={isBusy}
          lastExportResult={lastExportResult}
          lastOuiImportResult={lastOuiImportResult}
          onSaveSettings={updateSettings}
          onImportOui={importOuiFile}
          onExport={exportDevices}
        />
      )}

      {/* Selected Device Details Drawer / Panel */}
      {(selectedDeviceId || isLoadingDetails) && (
        <DeviceDetailsPanel
          details={selectedDetails}
          isLoading={isLoadingDetails}
          isProbing={isProbingDevice}
          isBusy={isBusy}
          onClose={() => void selectDevice(null)}
          onSaveUpdate={saveDeviceUpdate}
          onProbeNow={(id, includePorts) =>
            void probeDevice(
              id,
              includePorts,
              includePorts ? dashboard.settings.tcpProbePorts : null
            )
          }
        />
      )}

      {/* Privacy & Scope Disclaimer */}
      <div className="text-[10px] font-mono-num text-slate-400 px-1">
        Discovery is strictly scoped to active private/link-local interfaces via OS neighbor tables, local ARP, ICMP echo, and optional bounded local TCP checks. Devices on subnets that do not reply to probes or isolate clients (AP isolation) may not appear.
      </div>
    </div>
  );
};
