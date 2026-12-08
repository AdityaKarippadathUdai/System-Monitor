import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Gauge,
  History,
  Server,
  Settings,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useSpeedTestStore } from '../../../stores/speed-test-store';
import { SpeedTestDashboard } from './SpeedTestDashboard';
import { SpeedTestControl } from './SpeedTestControl';
import { SpeedTestProgress } from './SpeedTestProgress';
import { SpeedTestResults } from './SpeedTestResults';
import { SpeedTestServerSelector } from './SpeedTestServerSelector';
import { LatencyMonitor } from './LatencyMonitor';
import { JitterMonitor } from './JitterMonitor';
import { PacketLossMonitor } from './PacketLossMonitor';
import { StabilityMonitor } from './StabilityMonitor';
import { NetworkQualityScore } from './NetworkQualityScore';
import { NetworkQualityHistory } from './NetworkQualityHistory';
import { NetworkQualitySettings } from './NetworkQualitySettings';

type SpeedQualitySection =
  | 'all'
  | 'speed-test'
  | 'latency-jitter'
  | 'packet-loss'
  | 'stability-score'
  | 'history'
  | 'servers-settings';

export const SpeedTestPage: React.FC = () => {
  const [section, setSection] = useState<SpeedQualitySection>('all');
  const {
    dashboard,
    history,
    historyPeriod,
    latencyWindow,
    selectedTargetId,
    config,
    bandwidthWarningConfirmed,
    lastAdhocSample,
    isLoading,
    isTesting,
    isProbing,
    isBusy,
    error,
    lastExportResult,
    initialize,
    setLatencyWindow,
    setSelectedTargetId,
    setHistoryPeriod,
    updateTestConfig,
    acknowledgeBandwidthWarning,
    startSpeedTest,
    cancelSpeedTest,
    refreshServers,
    addServer,
    removeServer,
    selectServer,
    measureLatencyNow,
    startPacketLoss,
    stopPacketLoss,
    updateSettings,
    clearHistory,
    exportHistory,
    setError,
  } = useSpeedTestStore();

  useEffect(() => {
    if (!dashboard && !isLoading) {
      void initialize();
    }
  }, [dashboard, isLoading, initialize]);

  if (isLoading && !dashboard) {
    return (
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-12 text-center text-xs font-mono-num text-slate-400">
        Initializing Network Speed &amp; Quality diagnostics...
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="bg-[#0B1118] border border-red-500/40 rounded-lg p-6 text-xs font-mono-num text-red-300">
        {error || 'Unable to load Network Speed & Quality telemetry.'}
      </div>
    );
  }

  const navItems: { id: SpeedQualitySection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'all', label: 'All Sections', icon: Gauge },
    { id: 'speed-test', label: 'Speed Test', icon: Gauge },
    { id: 'latency-jitter', label: 'Latency & Jitter', icon: Activity },
    { id: 'packet-loss', label: 'Packet Loss', icon: WifiOff },
    { id: 'stability-score', label: 'Stability & Score', icon: ShieldCheck },
    { id: 'history', label: 'History & Export', icon: History },
    { id: 'servers-settings', label: 'Servers & Settings', icon: Settings },
  ];

  return (
    <div className="space-y-4">
      {/* Header & Section Filter */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Gauge className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>Network Speed &amp; Connection Quality</span>
          </h2>
          <p className="text-[11px] font-mono-num text-slate-400">
            Active interface: {dashboard.activeInterface || 'auto'} · Link state: {dashboard.connectionStatus} · Background monitor:{' '}
            {dashboard.settings.monitoringEnabled ? 'Active' : 'Disabled'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-[#080B10] border border-[#1A2633] rounded p-0.5 text-[11px] font-mono-num">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`px-2.5 py-1 rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  section === item.id
                    ? 'bg-[#162230] text-cyan-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="bg-[#0B1118] border border-red-500/40 rounded-lg px-4 py-2.5 text-xs font-mono-num text-red-300 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 8 Summary Cards */}
      <SpeedTestDashboard dashboard={dashboard} />

      {/* Section 1: Internet Speed Test */}
      {(section === 'all' || section === 'speed-test') && (
        <div className="space-y-4">
          <SpeedTestControl
            config={config}
            servers={dashboard.servers}
            selectedServerId={dashboard.selectedServerId}
            progress={dashboard.progress}
            isTesting={isTesting}
            hasPreviousResult={Boolean(dashboard.latestSpeedTest)}
            bandwidthWarningConfirmed={bandwidthWarningConfirmed}
            onUpdateConfig={updateTestConfig}
            onAcknowledgeBandwidthWarning={acknowledgeBandwidthWarning}
            onSelectServer={selectServer}
            onStartTest={startSpeedTest}
            onCancelTest={cancelSpeedTest}
          />
          <SpeedTestProgress progress={dashboard.progress} />
          <SpeedTestResults result={dashboard.latestSpeedTest} />
        </div>
      )}

      {/* Section 2 & 3: Latency Monitor & Jitter Monitor */}
      {(section === 'all' || section === 'latency-jitter') && (
        <div className="space-y-4">
          <LatencyMonitor
            stats={dashboard.latencyStats}
            targets={dashboard.activeTargets}
            windowValue={latencyWindow}
            selectedTargetId={selectedTargetId}
            lastAdhocSample={lastAdhocSample}
            isProbing={isProbing}
            onWindowChange={setLatencyWindow}
            onTargetChange={setSelectedTargetId}
            onMeasureNow={measureLatencyNow}
          />
          <JitterMonitor jitter={dashboard.jitter} />
        </div>
      )}

      {/* Section 4: Packet Loss Monitor */}
      {(section === 'all' || section === 'packet-loss') && (
        <PacketLossMonitor
          packetLoss={dashboard.packetLoss}
          isBusy={isBusy}
          onStart={startPacketLoss}
          onStop={stopPacketLoss}
        />
      )}

      {/* Section 5 & 6: Connection Stability & Network Quality Score */}
      {(section === 'all' || section === 'stability-score') && (
        <div className="space-y-4">
          <StabilityMonitor stability={dashboard.stability} />
          <NetworkQualityScore qualityScore={dashboard.qualityScore} />
        </div>
      )}

      {/* Section 7: Performance History & Export */}
      {(section === 'all' || section === 'history') && (
        <NetworkQualityHistory
          history={history}
          period={historyPeriod}
          isBusy={isBusy}
          lastExportResult={lastExportResult}
          onPeriodChange={setHistoryPeriod}
          onExport={(fmt) => exportHistory(fmt)}
          onClearHistory={clearHistory}
        />
      )}

      {/* Servers & Settings */}
      {(section === 'all' || section === 'servers-settings') && (
        <div className="space-y-4">
          <SpeedTestServerSelector
            servers={dashboard.servers}
            selectedServerId={dashboard.selectedServerId}
            isBusy={isBusy}
            onRefreshServers={refreshServers}
            onSelectServer={selectServer}
            onAddServer={addServer}
            onRemoveServer={removeServer}
          />
          <NetworkQualitySettings
            settings={dashboard.settings}
            isBusy={isBusy}
            onSave={updateSettings}
          />
        </div>
      )}

      {/* Quick shortcut footer when viewing filtered slice */}
      {section === 'speed-test' && (
        <div className="text-[11px] font-mono-num text-slate-400 flex items-center gap-2">
          <Server className="w-3.5 h-3.5 text-cyan-400" />
          <span>Switch to &ldquo;Servers &amp; Settings&rdquo; to configure custom self-hosted HTTP endpoints or background probes.</span>
        </div>
      )}
    </div>
  );
};
