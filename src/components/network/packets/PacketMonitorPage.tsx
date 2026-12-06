import React, { useEffect } from 'react';
import { systemMonitorService } from '../../../services/systemMonitor';
import { useNetworkStore } from '../../../stores/network-store';
import { usePacketStore } from '../../../stores/packet-store';
import { PacketCaptureSettings } from './PacketCaptureSettings';
import { PacketCaptureToolbar } from './PacketCaptureToolbar';
import { PacketDetailsPanel } from './PacketDetailsPanel';
import { PacketExportDialog } from './PacketExportDialog';
import { PacketFilters } from './PacketFilters';
import { PacketPermissionStatus } from './PacketPermissionStatus';
import { PacketStatisticsCards } from './PacketStatisticsCards';
import { PacketTable } from './PacketTable';
import { PacketTrafficChart } from './PacketTrafficChart';

export const PacketMonitorPage: React.FC = () => {
  const preferredOverviewIface = useNetworkStore((s) => s.selectedInterface);

  const {
    interfaces,
    permissions,
    status,
    config,
    packets,
    statistics,
    selectedPacketId,
    selectedPacketDetails,
    isLoadingDetails,
    isInitializing,
    isStarting,
    displayFilter,
    captureFilterDraft,
    bpfValidation,
    chartMetric,
    chartRangeSecs,
    autoScroll,
    maxDisplayedPackets,
    sortField,
    sortOrder,
    showSettings,
    showExportDialog,
    isExporting,
    exportProgress,
    lastExportResult,
    lastError,
    loadInitial,
    refreshPermissionsAndInterfaces,
    selectInterface,
    updateConfig,
    startCapture,
    stopCapture,
    pauseDisplay,
    resumeDisplay,
    clearCapture,
    applyDisplayFilter,
    resetDisplayFilter,
    setCaptureFilterDraft,
    validateCaptureFilter,
    selectPacket,
    setChartMetric,
    setChartRangeSecs,
    setAutoScroll,
    setMaxDisplayedPackets,
    setSort,
    setShowSettings,
    setShowExportDialog,
    exportCapture,
    clearError,
  } = usePacketStore();

  useEffect(() => {
    void loadInitial(preferredOverviewIface);
  }, [loadInitial, preferredOverviewIface]);

  return (
    <div className="space-y-4">
      <PacketPermissionStatus
        permissions={permissions}
        status={status}
        lastError={lastError}
        onRetryCheck={() => void refreshPermissionsAndInterfaces(preferredOverviewIface)}
        onDismissError={clearError}
      />

      <PacketCaptureToolbar
        interfaces={interfaces}
        permissions={permissions}
        status={status}
        config={config}
        isStarting={isStarting}
        onSelectInterface={selectInterface}
        onStartCapture={() => void startCapture()}
        onStopCapture={() => void stopCapture()}
        onPauseDisplay={() => void pauseDisplay()}
        onResumeDisplay={() => void resumeDisplay()}
        onClearCapture={() => void clearCapture()}
        onOpenSettings={() => setShowSettings(true)}
        onOpenExport={() => setShowExportDialog(true)}
      />

      {isInitializing && !status ? (
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-10 text-center text-xs font-mono-num text-slate-400">
          Inspecting packet capture interfaces and OS capture capabilities...
        </div>
      ) : (
        <>
          <PacketStatisticsCards statistics={statistics} status={status} />

          <PacketTrafficChart
            statistics={statistics}
            metric={chartMetric}
            rangeSecs={chartRangeSecs}
            onMetricChange={setChartMetric}
            onRangeChange={(range) => void setChartRangeSecs(range)}
          />

          <PacketFilters
            displayFilter={displayFilter}
            captureFilterDraft={captureFilterDraft}
            bpfValidation={bpfValidation}
            permissions={permissions}
            status={status}
            onApplyDisplayFilter={(patch) => void applyDisplayFilter(patch)}
            onResetDisplayFilter={() => void resetDisplayFilter()}
            onChangeCaptureFilterDraft={setCaptureFilterDraft}
            onValidateCaptureFilter={() => void validateCaptureFilter()}
          />

          <PacketTable
            packets={packets}
            selectedPacketId={selectedPacketId}
            capturing={Boolean(status?.capturing)}
            displayPaused={Boolean(status?.displayPaused)}
            autoScroll={autoScroll}
            maxDisplayedPackets={maxDisplayedPackets}
            sortField={sortField}
            sortOrder={sortOrder}
            totalCaptured={statistics.totalPackets}
            retainedPackets={statistics.retainedPackets}
            onSelectPacket={(id) => void selectPacket(id)}
            onSetAutoScroll={setAutoScroll}
            onSetMaxDisplayedPackets={setMaxDisplayedPackets}
            onSetSort={setSort}
            onResumeDisplay={() => void resumeDisplay()}
          />

          {(selectedPacketId !== null || isLoadingDetails) && (
            <PacketDetailsPanel
              details={selectedPacketDetails}
              isLoading={isLoadingDetails}
              onClose={() => void selectPacket(null)}
            />
          )}
        </>
      )}

      <PacketCaptureSettings
        open={showSettings}
        config={config}
        interfaces={interfaces}
        permissions={permissions}
        status={status}
        captureFilterDraft={captureFilterDraft}
        onUpdateConfig={updateConfig}
        onChangeCaptureFilterDraft={setCaptureFilterDraft}
        onClose={() => setShowSettings(false)}
      />

      <PacketExportDialog
        open={showExportDialog}
        retainedPackets={statistics.retainedPackets}
        isExporting={isExporting}
        exportProgress={exportProgress}
        lastExportResult={lastExportResult}
        isTauri={systemMonitorService.isTauriAvailable()}
        onExport={async (fmt, path) => {
          await exportCapture(fmt, path);
        }}
        onClose={() => setShowExportDialog(false)}
      />
    </div>
  );
};
