import React, { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  Globe,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useSecurityStore } from '../../../stores/security-store';
import { SecurityOverviewPanel } from './SecurityOverview';
import { SecurityAlertFilters } from './SecurityAlertFilters';
import { SecurityAlertList } from './SecurityAlertList';
import { SecurityAlertDetailsPanel } from './SecurityAlertDetails';
import { PortSecurityMonitor } from './PortSecurityMonitor';
import { ConnectionSecurity, DnsSecurityAnalysis } from './ConnectionDnsSections';
import { TrafficAnomalies } from './TrafficAnomalies';
import { EndpointHistory } from './EndpointHistory';
import {
  AllowlistManager,
  SecurityRuleSettings,
  SecurityTimeline,
} from './SecurityManagementViews';

type SecuritySubView =
  | 'overview'
  | 'alerts'
  | 'connections'
  | 'ports'
  | 'dns'
  | 'traffic'
  | 'endpoints'
  | 'timeline'
  | 'rules'
  | 'allowlist';

export const SecurityPage: React.FC = () => {
  const [subView, setSubView] = useState<SecuritySubView>('overview');
  const {
    overview,
    alerts,
    selectedAlertId,
    selectedAlertDetails,
    events,
    portsSnapshot,
    endpoints,
    selectedEndpointDetails,
    baseline,
    anomalies,
    rules,
    allowlist,
    settings,
    alertFilter,
    eventFilter,
    isLoading,
    isBusy,
    error,
    lastExportResult,
    initialize,
    refreshAll,
    setAlertFilter,
    setEventFilter,
    selectAlert,
    updateAlertStatus,
    addAlertNote,
    selectEndpoint,
    toggleMonitoring,
    updateRule,
    updateSettings,
    addAllowlistRule,
    removeAllowlistRule,
    toggleAllowlistRule,
    classifyPort,
    resetBaseline,
    clearHistory,
    exportAlerts,
  } = useSecurityStore();

  useEffect(() => {
    if (!overview && !isLoading) {
      void initialize();
    }
  }, [overview, isLoading, initialize]);

  const enabled = Boolean(overview?.status.enabled ?? settings?.monitoringEnabled);
  const dnsActive = Boolean(
    overview?.status.capabilities.find((c) => c.sourceId === 'dns_monitor')?.active
  );

  return (
    <div className="space-y-4">
      {/* Security Monitor Control Bar */}
      <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-mono-num flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>Network Security Monitor</span>
          </h2>
          <p className="text-[11px] font-mono-num text-slate-400">
            Host-level telemetry inspection across connections, listening ports, DNS, and traffic baselines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void toggleMonitoring(!enabled)}
            className={`px-3 py-1.5 rounded border inline-flex items-center gap-1.5 cursor-pointer ${
              enabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            }`}
          >
            {enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{enabled ? 'Monitoring Active' : 'Paused'}</span>
          </button>

          <button
            type="button"
            onClick={() => void exportAlerts('json')}
            className="px-2.5 py-1.5 rounded bg-[#080B10] border border-[#1A2633] hover:border-cyan-500/40 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => void exportAlerts('csv')}
            className="px-2.5 py-1.5 rounded bg-[#080B10] border border-[#1A2633] hover:border-cyan-500/40 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void clearHistory()}
            className="px-2.5 py-1.5 rounded bg-[#080B10] border border-[#1A2633] hover:border-red-500/40 text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-red-400" />
            <span>Clear History</span>
          </button>

          <button
            type="button"
            onClick={() => void refreshAll()}
            className="px-2.5 py-1.5 rounded bg-[#080B10] border border-[#1A2633] hover:border-cyan-500/40 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-[#0B1118] border border-red-500/40 rounded-lg px-4 py-2.5 text-xs text-red-300 font-mono-num">
          {error}
        </div>
      )}

      {lastExportResult?.success && (
        <div className="bg-[#0B1118] border border-emerald-500/35 rounded-lg px-4 py-2 text-xs text-emerald-300 font-mono-num">
          Exported {lastExportResult.recordsExported} alerts to {lastExportResult.path}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1 bg-[#080B10] border border-[#1A2633] rounded-lg p-1 text-[11px] font-mono-num">
        {(
          [
            ['overview', 'Overview', Shield],
            ['alerts', `Alerts (${alerts.length})`, Radio],
            ['connections', 'Connections', Activity],
            ['ports', `Ports (${portsSnapshot?.totalActive ?? 0})`, Radio],
            ['dns', 'DNS Security', Globe],
            ['traffic', `Traffic (${anomalies.length})`, Activity],
            ['endpoints', `Endpoints (${endpoints.length})`, Globe],
            ['timeline', 'Timeline', Activity],
            ['allowlist', `Allowlist (${allowlist.length})`, Sliders],
            ['rules', 'Rules & Settings', Sliders],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubView(id)}
            className={`px-2.5 py-1.5 rounded inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              subView === id
                ? 'bg-[#162230] text-cyan-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="w-3 h-3" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {selectedAlertDetails && (
        <SecurityAlertDetailsPanel
          details={selectedAlertDetails}
          onClose={() => void selectAlert(null)}
          onUpdateStatus={(id, st, r) => void updateAlertStatus(id, st, r)}
          onAddNote={(id, note) => void addAlertNote(id, note)}
          onAllowlist={(inp) => void addAllowlistRule(inp)}
        />
      )}

      {!overview ? (
        <div className="bg-[#0B1118] border border-[#1A2633] rounded-lg p-8 text-center text-xs font-mono-num text-slate-400">
          Loading Network Security Monitor telemetry...
        </div>
      ) : subView === 'overview' ? (
        <SecurityOverviewPanel
          overview={overview}
          onInspectAlert={(id) => {
            setSubView('alerts');
            void selectAlert(id);
          }}
          onSwitchView={(v) => setSubView(v)}
        />
      ) : subView === 'alerts' ? (
        <div className="space-y-3">
          <SecurityAlertFilters
            filter={alertFilter}
            onChange={(patch) => void setAlertFilter(patch)}
          />
          <SecurityAlertList
            alerts={alerts}
            selectedId={selectedAlertId}
            onSelect={(id) => void selectAlert(id)}
            onQuickStatus={(id, st) => void updateAlertStatus(id, st)}
          />
        </div>
      ) : subView === 'connections' ? (
        <ConnectionSecurity
          alerts={alerts}
          onSelectAlert={(id) => void selectAlert(id)}
        />
      ) : subView === 'ports' && portsSnapshot ? (
        <PortSecurityMonitor
          snapshot={portsSnapshot}
          onClassify={(key, cls) => void classifyPort(key, cls)}
        />
      ) : subView === 'dns' ? (
        <DnsSecurityAnalysis
          alerts={alerts}
          dnsActive={dnsActive}
          onSelectAlert={(id) => void selectAlert(id)}
        />
      ) : subView === 'traffic' ? (
        <TrafficAnomalies
          baseline={baseline}
          anomalies={anomalies}
          onResetBaseline={() => void resetBaseline()}
        />
      ) : subView === 'endpoints' ? (
        <EndpointHistory
          endpoints={endpoints}
          selectedDetails={selectedEndpointDetails}
          onSelectEndpoint={(ip) => void selectEndpoint(ip)}
          onAllowlistEndpoint={(ip) =>
            void addAllowlistRule({
              ruleType: 'endpoint',
              value: ip,
              label: `Allow ${ip}`,
              reason: 'Allowed from Endpoint History',
            })
          }
        />
      ) : subView === 'timeline' ? (
        <SecurityTimeline
          events={events}
          filter={eventFilter}
          onFilterChange={(patch) => void setEventFilter(patch)}
        />
      ) : subView === 'allowlist' ? (
        <AllowlistManager
          rules={allowlist}
          onAdd={(inp) => void addAllowlistRule(inp)}
          onRemove={(id) => void removeAllowlistRule(id)}
          onToggle={(id, en) => void toggleAllowlistRule(id, en)}
        />
      ) : (
        <SecurityRuleSettings
          rules={rules}
          settings={settings}
          onUpdateRule={(cfg) => void updateRule(cfg)}
          onUpdateSettings={(s) => void updateSettings(s)}
        />
      )}
    </div>
  );
};
