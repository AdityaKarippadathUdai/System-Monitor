import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  Database,
  FlaskConical,
  Globe,
  History,
  Lock,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  Square,
} from 'lucide-react';
import { useDnsStore } from '../../../stores/dns-store';
import { usePacketStore } from '../../../stores/packet-store';
import { systemMonitorService } from '../../../services/systemMonitor';
import { PacketCaptureInterface } from '../../../types/packet';
import { DnsCachePanel } from './DnsCachePanel';
import { DnsDiagnostics } from './DnsDiagnostics';
import { DnsDomainAnalytics } from './DnsDomainAnalytics';
import { DnsHistory } from './DnsHistory';
import { DnsPerformanceChart } from './DnsPerformanceChart';
import { DnsPrivacySettings } from './DnsPrivacySettings';
import { DnsQueryDetails } from './DnsQueryDetails';
import { DnsQueryFilters } from './DnsQueryFilters';
import { DnsQueryTable } from './DnsQueryTable';
import { DnsResponseDistribution } from './DnsResponseDistribution';
import { DnsServerMonitor } from './DnsServerMonitor';
import { DnsSummaryCards } from './DnsSummaryCards';

type DnsSubView = 'queries' | 'domains' | 'performance' | 'servers' | 'diagnostics' | 'history';

export const DnsMonitorPage: React.FC = () => {
  const [subView, setSubView] = useState<DnsSubView>('queries');
  const [captureInterfaces, setCaptureInterfaces] = useState<PacketCaptureInterface[]>([]);
  const packetInterfaces = usePacketStore((s) => s.interfaces);
  const packetStatus = usePacketStore((s) => s.status);

  const {
    status,
    selectedInterface,
    queries,
    selectedQueryId,
    selectedQueryDetails,
    serverConfig,
    statistics,
    domainAnalytics,
    domainAnalyticsWindow,
    selectedDomain,
    selectedDomainDetails,
    performance,
    performanceWindow,
    performanceServerFilter,
    performanceTypeFilter,
    history,
    historyPeriod,
    diagnostics,
    cacheInfo,
    filter,
    sortField,
    sortOrder,
    autoScroll,
    isLoading,
    isStarting,
    isRunningDiagnostic,
    error,
    lastExportResult,
    setSelectedInterface,
    setFilter,
    resetFilter,
    setSort,
    setAutoScroll,
    initialize,
    refreshPassiveData,
    startMonitoring,
    stopMonitoring,
    selectQuery,
    setDomainAnalyticsWindow,
    selectDomain,
    setPerformanceFilters,
    refreshHistory,
    setPrivacyConfig,
    clearHistory,
    exportHistory,
    runDiagnostics,
    setError,
  } = useDnsStore();

  useEffect(() => {
    if (!status && !isLoading) {
      void initialize();
    }
  }, [status, isLoading, initialize]);

  useEffect(() => {
    if (packetInterfaces.length > 0) {
      setCaptureInterfaces(packetInterfaces);
      return;
    }
    void systemMonitorService
      .getPacketCaptureInterfaces()
      .then((ifaces) => setCaptureInterfaces(ifaces))
      .catch(() => {
        // Fallback interface list stays empty ("Any / Default")
      });
  }, [packetInterfaces]);

  const observedServerIps = Array.from(new Set(queries.map((q) => q.dnsServer))).filter(Boolean);
  const monitoringEnabled = Boolean(status?.enabled);

  return (
    <div className="space-y-4">
      {/* Control Banner & Opt-in Monitoring Toggle */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-mono-num flex items-center gap-2">
                <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>DNS Monitor &amp; Resolver Diagnostics</span>
              </h2>
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-mono-num font-semibold ${
                  monitoringEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-500/15 border-slate-500/30 text-slate-300'
                }`}
              >
                {monitoringEnabled
                  ? status?.sharingPacketCapture
                    ? 'ACTIVE (SHARED PACKET CAPTURE)'
                    : 'ACTIVE (DNS CAPTURE)'
                  : 'DISABLED BY DEFAULT (OPT-IN)'}
              </span>
            </div>
            <p className="text-[11px] font-mono-num text-slate-400">
              {status?.captureBackend
                ? `Backend: ${status.captureBackend} · Retained in memory: ${status.retainedInMemory} · Dropped frames: ${status.droppedFrames}`
                : 'Inspect OS DNS resolvers passively or opt in to live cleartext DNS packet monitoring.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
            <select
              value={selectedInterface}
              disabled={monitoringEnabled}
              onChange={(e) => setSelectedInterface(e.target.value)}
              aria-label="Select capture interface for DNS monitoring"
              className="bg-[#080B10] border border-[#1A2633] focus:border-cyan-500 focus:outline-none rounded px-2.5 py-1.5 text-slate-200 disabled:opacity-60"
            >
              <option value="all">Interface: Auto / All</option>
              {captureInterfaces.map((iface) => (
                <option key={iface.name} value={iface.name}>
                  {iface.displayName || iface.name}
                  {iface.ipAddresses[0] ? ` (${iface.ipAddresses[0]})` : ''}
                </option>
              ))}
            </select>

            {monitoringEnabled ? (
              <button
                type="button"
                onClick={() => void stopMonitoring()}
                className="px-3 py-1.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop DNS Monitoring</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isStarting}
                onClick={() => void startMonitoring()}
                className="px-3 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {isStarting
                    ? 'Starting...'
                    : packetStatus?.capturing
                    ? 'Tap Active Packet Capture'
                    : 'Start DNS Monitoring'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void refreshPassiveData()}
              className="px-2.5 py-1.5 rounded bg-[#080B10] hover:bg-[#101720] border border-[#1A2633] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Permission & Encrypted DNS Visibility Notices */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-[11px] font-mono-num">
          <div className="bg-[#080B10] border border-[#1A2633] rounded p-2.5 flex items-start gap-2 text-slate-300">
            <Lock className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-slate-200 font-semibold">Encrypted DNS Visibility: </span>
              {status?.encryptedDnsWarning ||
                'Packet capture observes cleartext DNS (UDP/TCP). Encrypted DNS (DoH, DoT, DoQ) or VPN-tunneled queries remain encrypted and invisible on the host wire.'}
            </div>
          </div>

          <div
            className={`rounded border p-2.5 flex items-start gap-2 ${
              status && !status.permissionAvailable
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-[#080B10] border-[#1A2633] text-slate-300'
            }`}
          >
            <ShieldAlert
              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                status && !status.permissionAvailable ? 'text-amber-400' : 'text-cyan-400'
              }`}
            />
            <div className="space-y-1">
              <div>
                <span className="font-semibold">Capture Capability: </span>
                {status?.permissionExplanation || 'Checking packet capture privileges...'}
              </div>
              {status && !status.permissionAvailable && status.setupInstructions.length > 0 && (
                <div className="text-[10px] text-amber-300/90">
                  {status.setupInstructions[0]}
                </div>
              )}
            </div>
          </div>
        </div>

        {(error || status?.lastError) && (
          <div className="bg-red-500/10 border border-red-500/40 rounded p-2.5 text-xs font-mono-num text-red-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{error || status?.lastError}</span>
            </div>
            {error && (
              <button
                type="button"
                onClick={() => setError(null)}
                className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/30 text-[11px] cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* Section Sub-Navigation */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#141E28]">
          {[
            { id: 'queries' as const, label: 'Live Queries', Icon: Radio },
            { id: 'domains' as const, label: 'Domain Analytics', Icon: Globe },
            { id: 'performance' as const, label: 'Performance & RCODEs', Icon: BarChart2 },
            { id: 'servers' as const, label: 'Servers & Cache', Icon: Database },
            { id: 'diagnostics' as const, label: 'Diagnostics', Icon: FlaskConical },
            { id: 'history' as const, label: 'History & Privacy', Icon: History },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubView(id)}
              className={`px-2.5 py-1.5 rounded text-[11px] font-mono-num inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                subView === id
                  ? 'bg-[#162230] text-cyan-300 font-semibold border border-cyan-500/30'
                  : 'bg-[#080B10] text-slate-400 hover:text-slate-200 border border-[#1A2633]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <DnsSummaryCards
        statistics={statistics}
        status={status}
        cacheInfo={cacheInfo}
        configuredServersCount={serverConfig?.servers.length ?? 0}
      />

      {subView === 'queries' && (
        <div className="space-y-4">
          <DnsQueryFilters
            filter={filter}
            knownServers={serverConfig?.servers ?? []}
            observedServerIps={observedServerIps}
            onChangeFilter={(patch) => void setFilter(patch)}
            onReset={() => void resetFilter()}
          />

          <DnsQueryTable
            queries={queries}
            selectedQueryId={selectedQueryId}
            monitoringEnabled={monitoringEnabled}
            sortField={sortField}
            sortOrder={sortOrder}
            autoScroll={autoScroll}
            onSelectQuery={(id) => void selectQuery(id === selectedQueryId ? null : id)}
            onSelectDomain={(domain) => {
              void selectDomain(domain);
              setSubView('domains');
            }}
            onSetSort={setSort}
            onSetAutoScroll={setAutoScroll}
          />

          {selectedQueryDetails && (
            <DnsQueryDetails
              details={selectedQueryDetails}
              onClose={() => void selectQuery(null)}
            />
          )}
        </div>
      )}

      {subView === 'domains' && (
        <DnsDomainAnalytics
          analytics={domainAnalytics}
          windowValue={domainAnalyticsWindow}
          selectedDomain={selectedDomain}
          selectedDomainDetails={selectedDomainDetails}
          onChangeWindow={(w) => void setDomainAnalyticsWindow(w)}
          onSelectDomain={(d) => void selectDomain(d)}
        />
      )}

      {subView === 'performance' && (
        <div className="space-y-4">
          <DnsPerformanceChart
            performance={performance}
            windowValue={performanceWindow}
            serverFilter={performanceServerFilter}
            typeFilter={performanceTypeFilter}
            knownServers={serverConfig?.servers ?? []}
            onChangeFilters={(w, srv, qt) => void setPerformanceFilters(w, srv, qt)}
          />
          <DnsResponseDistribution statistics={statistics} />
        </div>
      )}

      {subView === 'servers' && (
        <div className="space-y-4">
          <DnsServerMonitor serverConfig={serverConfig} />
          <DnsCachePanel cacheInfo={cacheInfo} />
        </div>
      )}

      {subView === 'diagnostics' && (
        <DnsDiagnostics
          diagnostics={diagnostics}
          knownServers={serverConfig?.servers ?? []}
          isRunning={isRunningDiagnostic}
          onRunDiagnostics={(srv, dom) => void runDiagnostics(srv, dom)}
        />
      )}

      {subView === 'history' && (
        <div className="space-y-4">
          <DnsPrivacySettings
            privacy={status?.privacy ?? null}
            onUpdatePrivacy={(persist, days, cap) => void setPrivacyConfig(persist, days, cap)}
          />
          <DnsHistory
            history={history}
            period={historyPeriod}
            lastExportResult={lastExportResult}
            onChangePeriod={(p) => void refreshHistory(p)}
            onClearHistory={() => void clearHistory()}
            onExport={(fmt) => void exportHistory(fmt)}
          />
        </div>
      )}
    </div>
  );
};
