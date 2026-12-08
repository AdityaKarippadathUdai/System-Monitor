import { create } from 'zustand';
import {
  AllowlistRule,
  EndpointDetails,
  ListeningPortRecord,
  MonitoredEndpoint,
  NetworkAnomaly,
  NewAllowlistRuleInput,
  PortClassification,
  PortSecuritySnapshot,
  SecurityAlert,
  SecurityAlertDetails,
  SecurityAlertFilter,
  SecurityBaseline,
  SecurityDetectionRule,
  SecurityEvent,
  SecurityEventFilter,
  SecurityExportResult,
  SecurityMonitoringStatus,
  SecurityNotificationDispatch,
  SecurityOverview,
  SecurityRuleConfig,
  SecuritySettings,
  SecurityStatistics,
} from '../types/security';
import { systemMonitorService } from '../services/systemMonitor';

const DEFAULT_ALERT_FILTER: SecurityAlertFilter = {
  search: '',
  severity: 'all',
  category: 'all',
  status: 'all',
  sourceModule: 'all',
  limit: 300,
};

const DEFAULT_EVENT_FILTER: SecurityEventFilter = {
  search: '',
  severity: 'all',
  category: 'all',
  timeRange: '24h',
  limit: 300,
};

interface SecurityStoreState {
  overview: SecurityOverview | null;
  alerts: SecurityAlert[];
  selectedAlertId: string | null;
  selectedAlertDetails: SecurityAlertDetails | null;
  events: SecurityEvent[];
  portsSnapshot: PortSecuritySnapshot | null;
  endpoints: MonitoredEndpoint[];
  selectedEndpointId: string | null;
  selectedEndpointDetails: EndpointDetails | null;
  baseline: SecurityBaseline | null;
  anomalies: NetworkAnomaly[];
  rules: SecurityDetectionRule[];
  allowlist: AllowlistRule[];
  settings: SecuritySettings | null;
  alertFilter: SecurityAlertFilter;
  eventFilter: SecurityEventFilter;
  isLoading: boolean;
  isBusy: boolean;
  error: string | null;
  lastExportResult: SecurityExportResult | null;

  initialize: () => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshAlerts: () => Promise<void>;
  refreshEvents: () => Promise<void>;
  setAlertFilter: (patch: Partial<SecurityAlertFilter>) => Promise<void>;
  setEventFilter: (patch: Partial<SecurityEventFilter>) => Promise<void>;
  selectAlert: (id: string | null) => Promise<void>;
  updateAlertStatus: (id: string, status: string, reason?: string) => Promise<void>;
  addAlertNote: (id: string, note: string) => Promise<void>;
  selectEndpoint: (ipOrId: string | null) => Promise<void>;
  toggleMonitoring: (enabled: boolean) => Promise<void>;
  updateRule: (rule: SecurityRuleConfig) => Promise<void>;
  updateSettings: (settings: SecuritySettings) => Promise<void>;
  addAllowlistRule: (input: NewAllowlistRuleInput) => Promise<void>;
  removeAllowlistRule: (id: string) => Promise<void>;
  toggleAllowlistRule: (id: string, enabled: boolean) => Promise<void>;
  classifyPort: (portKey: string, classification: PortClassification) => Promise<void>;
  resetBaseline: () => Promise<void>;
  clearHistory: () => Promise<void>;
  exportAlerts: (format: 'csv' | 'json', filePath?: string) => Promise<void>;

  applyOverviewUpdate: (overview: SecurityOverview) => void;
  applyStatusUpdate: (status: SecurityMonitoringStatus) => void;
  applyStatisticsUpdate: (statistics: SecurityStatistics) => void;
  applyAlertCreated: (alert: SecurityAlert) => void;
  applyAlertUpdated: (alert: SecurityAlert) => void;
  applyEventsStream: (events: SecurityEvent[]) => void;
  dispatchNotification: (notif: SecurityNotificationDispatch) => void;
  setError: (msg: string | null) => void;
}

export const useSecurityStore = create<SecurityStoreState>((set, get) => ({
  overview: null,
  alerts: [],
  selectedAlertId: null,
  selectedAlertDetails: null,
  events: [],
  portsSnapshot: null,
  endpoints: [],
  selectedEndpointId: null,
  selectedEndpointDetails: null,
  baseline: null,
  anomalies: [],
  rules: [],
  allowlist: [],
  settings: null,
  alertFilter: DEFAULT_ALERT_FILTER,
  eventFilter: DEFAULT_EVENT_FILTER,
  isLoading: false,
  isBusy: false,
  error: null,
  lastExportResult: null,

  setError: (error) => set({ error }),

  initialize: async () => {
    set({ isLoading: true, error: null });
    try {
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to initialize Network Security Monitor.' });
    } finally {
      set({ isLoading: false });
    }
  },

  refreshAll: async () => {
    const { alertFilter, eventFilter, selectedAlertId, selectedEndpointId } = get();
    try {
      const [
        overview,
        alerts,
        events,
        portsSnapshot,
        endpoints,
        baseline,
        anomalies,
        rules,
        allowlist,
        settings,
      ] = await Promise.all([
        systemMonitorService.getSecurityOverview(),
        systemMonitorService.getSecurityAlerts(alertFilter),
        systemMonitorService.getSecurityEvents(eventFilter),
        systemMonitorService.getSecurityListeningPorts(),
        systemMonitorService.getSecurityEndpoints(),
        systemMonitorService.getSecurityBaseline(),
        systemMonitorService.getSecurityAnomalies(),
        systemMonitorService.getSecurityRules(),
        systemMonitorService.getSecurityAllowlist(),
        systemMonitorService.getSecuritySettings(),
      ]);

      set({
        overview,
        alerts,
        events,
        portsSnapshot,
        endpoints,
        baseline,
        anomalies,
        rules,
        allowlist,
        settings,
        error: null,
      });

      if (selectedAlertId) {
        const details = await systemMonitorService.getSecurityAlertDetails(selectedAlertId).catch(() => null);
        set({ selectedAlertDetails: details });
      }
      if (selectedEndpointId) {
        const epDetails = await systemMonitorService.getSecurityEndpointDetails(selectedEndpointId).catch(() => null);
        set({ selectedEndpointDetails: epDetails });
      }
    } catch (err: any) {
      set({ error: err?.message || 'Failed to refresh Network Security telemetry.' });
    }
  },

  refreshAlerts: async () => {
    try {
      const alerts = await systemMonitorService.getSecurityAlerts(get().alertFilter);
      set({ alerts });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to refresh security alerts.' });
    }
  },

  refreshEvents: async () => {
    try {
      const events = await systemMonitorService.getSecurityEvents(get().eventFilter);
      set({ events });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to refresh security timeline events.' });
    }
  },

  setAlertFilter: async (patch) => {
    const next = { ...get().alertFilter, ...patch };
    set({ alertFilter: next });
    await get().refreshAlerts();
  },

  setEventFilter: async (patch) => {
    const next = { ...get().eventFilter, ...patch };
    set({ eventFilter: next });
    await get().refreshEvents();
  },

  selectAlert: async (id) => {
    if (!id) {
      set({ selectedAlertId: null, selectedAlertDetails: null });
      return;
    }
    set({ selectedAlertId: id });
    try {
      const details = await systemMonitorService.getSecurityAlertDetails(id);
      set({ selectedAlertDetails: details });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to inspect security alert.' });
    }
  },

  updateAlertStatus: async (id, status, reason) => {
    set({ isBusy: true, error: null });
    try {
      const updated = await systemMonitorService.updateSecurityAlertStatus(id, status, reason);
      get().applyAlertUpdated(updated);
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update alert status.' });
    } finally {
      set({ isBusy: false });
    }
  },

  addAlertNote: async (id, note) => {
    set({ isBusy: true, error: null });
    try {
      const updated = await systemMonitorService.addSecurityAlertNote(id, note);
      get().applyAlertUpdated(updated);
      const details = await systemMonitorService.getSecurityAlertDetails(id).catch(() => null);
      set({ selectedAlertDetails: details });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to add alert note.' });
    } finally {
      set({ isBusy: false });
    }
  },

  selectEndpoint: async (ipOrId) => {
    if (!ipOrId) {
      set({ selectedEndpointId: null, selectedEndpointDetails: null });
      return;
    }
    set({ selectedEndpointId: ipOrId });
    try {
      const details = await systemMonitorService.getSecurityEndpointDetails(ipOrId);
      set({ selectedEndpointDetails: details });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to inspect endpoint details.' });
    }
  },

  toggleMonitoring: async (enabled) => {
    set({ isBusy: true, error: null });
    try {
      const status = await systemMonitorService.setSecurityMonitoringEnabled(enabled);
      get().applyStatusUpdate(status);
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to toggle security monitoring.' });
    } finally {
      set({ isBusy: false });
    }
  },

  updateRule: async (rule) => {
    set({ isBusy: true, error: null });
    try {
      const rules = await systemMonitorService.updateSecurityRule(rule);
      set({ rules });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update detection rule.' });
    } finally {
      set({ isBusy: false });
    }
  },

  updateSettings: async (settings) => {
    set({ isBusy: true, error: null });
    try {
      const saved = await systemMonitorService.updateSecuritySettings(settings);
      set({ settings: saved });
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to save security settings.' });
    } finally {
      set({ isBusy: false });
    }
  },

  addAllowlistRule: async (input) => {
    set({ isBusy: true, error: null });
    try {
      await systemMonitorService.addSecurityAllowlistRule(input);
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to add allowlist exception.' });
    } finally {
      set({ isBusy: false });
    }
  },

  removeAllowlistRule: async (id) => {
    set({ isBusy: true, error: null });
    try {
      await systemMonitorService.removeSecurityAllowlistRule(id);
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to remove allowlist rule.' });
    } finally {
      set({ isBusy: false });
    }
  },

  toggleAllowlistRule: async (id, enabled) => {
    set({ isBusy: true, error: null });
    try {
      await systemMonitorService.toggleSecurityAllowlistRule(id, enabled);
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to toggle allowlist rule.' });
    } finally {
      set({ isBusy: false });
    }
  },

  classifyPort: async (portKey, classification) => {
    set({ isBusy: true, error: null });
    try {
      await systemMonitorService.classifySecurityListeningPort(portKey, classification);
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to classify listening port.' });
    } finally {
      set({ isBusy: false });
    }
  },

  resetBaseline: async () => {
    set({ isBusy: true, error: null });
    try {
      const baseline = await systemMonitorService.resetSecurityBaseline();
      set({ baseline });
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to reset baseline.' });
    } finally {
      set({ isBusy: false });
    }
  },

  clearHistory: async () => {
    set({ isBusy: true, error: null });
    try {
      const overview = await systemMonitorService.clearSecurityHistory();
      set({
        overview,
        alerts: [],
        events: [],
        anomalies: [],
        selectedAlertId: null,
        selectedAlertDetails: null,
      });
      await get().refreshAll();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to clear security history.' });
    } finally {
      set({ isBusy: false });
    }
  },

  exportAlerts: async (format, filePath) => {
    set({ isBusy: true, error: null });
    try {
      const res = await systemMonitorService.exportSecurityAlerts(format, filePath);
      set({ lastExportResult: res });
      if (!res.success && res.error) set({ error: res.error });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to export security alerts.' });
    } finally {
      set({ isBusy: false });
    }
  },

  applyOverviewUpdate: (overview) => {
    set((s) => ({
      overview,
      alerts: s.alerts.length === 0 ? overview.recentAlerts : s.alerts,
      anomalies: s.anomalies.length === 0 ? overview.recentAnomalies : s.anomalies,
    }));
  },

  applyStatusUpdate: (status) => {
    set((s) => ({
      overview: s.overview ? { ...s.overview, status } : s.overview,
    }));
  },

  applyStatisticsUpdate: (statistics) => {
    set((s) => ({
      overview: s.overview ? { ...s.overview, statistics } : s.overview,
    }));
  },

  applyAlertCreated: (alert) => {
    set((s) => {
      const next = [alert, ...s.alerts.filter((a) => a.id !== alert.id)].slice(0, 500);
      return { alerts: next };
    });
  },

  applyAlertUpdated: (alert) => {
    set((s) => ({
      alerts: s.alerts.map((a) => (a.id === alert.id ? alert : a)),
      selectedAlertDetails:
        s.selectedAlertDetails?.alert.id === alert.id
          ? { ...s.selectedAlertDetails, alert }
          : s.selectedAlertDetails,
    }));
  },

  applyEventsStream: (incoming) => {
    if (!incoming || incoming.length === 0) return;
    set((s) => {
      const existingIds = new Set(s.events.map((e) => e.id));
      const merged = [...incoming.filter((e) => !existingIds.has(e.id)), ...s.events].slice(0, 500);
      return { events: merged };
    });
  },

  dispatchNotification: (notif) => {
    const cfg = get().settings?.notifications;
    if (!cfg?.enabled) return;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (window.Notification.permission === 'granted') {
        try {
          new window.Notification(`[${notif.severity.toUpperCase()}] ${notif.title}`, {
            body: notif.body,
            tag: notif.alertId,
          });
        } catch {
          // ignore notification error in headless/sandboxed view
        }
      }
    }
  },
}));
