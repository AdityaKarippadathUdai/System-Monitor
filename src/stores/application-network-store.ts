import { create } from 'zustand';
import {
  ApplicationAlertConfig,
  ApplicationAlertEvent,
  ApplicationAlertKind,
  ApplicationAlertRule,
  ApplicationNetworkSummary,
  ApplicationTimePeriod,
  AppUsageSortField,
  AppUsageStatusFilter,
  NetworkAttributionStatus,
  ProcessNetworkHistory,
  ProcessNetworkStreamPayload,
  ProcessNetworkUsage,
} from '../types/network';
import { systemMonitorService } from '../services/systemMonitor';
import { formatBandwidthRate, formatBytes } from '../utils/formatters';

const ALERT_STORAGE_KEY = 'sysmon_app_network_alerts_v1';

const DEFAULT_ALERT_CONFIG: ApplicationAlertConfig = {
  enabled: true,
  downloadThresholdBytesSec: 15 * 1024 * 1024, // 15 MB/s
  uploadThresholdBytesSec: 5 * 1024 * 1024, // 5 MB/s
  totalDataThresholdBytes: 1024 * 1024 * 1024, // 1 GiB
  alertOnNewActivity: false,
  cooldownSeconds: 60,
  perAppRules: {},
};

function loadAlertConfig(): ApplicationAlertConfig {
  if (typeof window === 'undefined') return DEFAULT_ALERT_CONFIG;
  try {
    const raw = window.localStorage.getItem(ALERT_STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_ALERT_CONFIG,
      ...parsed,
      perAppRules:
        parsed?.perAppRules && typeof parsed.perAppRules === 'object' ? parsed.perAppRules : {},
    };
  } catch {
    return DEFAULT_ALERT_CONFIG;
  }
}

function saveAlertConfig(config: ApplicationAlertConfig) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota failure
  }
}

interface ApplicationNetworkStoreState {
  activeTab:
    | 'overview'
    | 'applications'
    | 'connections'
    | 'packets'
    | 'wifi'
    | 'dns'
    | 'security'
    | 'speed-test'
    | 'devices'
    | 'analytics';
  searchQuery: string;
  statusFilter: AppUsageStatusFilter;
  sortField: AppUsageSortField;
  sortOrder: 'asc' | 'desc';
  historyPeriod: ApplicationTimePeriod;
  selectedProcessHistoryPeriod: ApplicationTimePeriod;
  attributionStatus: NetworkAttributionStatus | null;
  appSummary: ApplicationNetworkSummary | null;
  selectedProcessHistory: ProcessNetworkHistory | null;
  isLoadingSummary: boolean;
  isLoadingProcessHistory: boolean;
  alertConfig: ApplicationAlertConfig;
  alerts: ApplicationAlertEvent[];
  showAlertsPanel: boolean;

  setActiveTab: (
    tab:
      | 'overview'
      | 'applications'
      | 'connections'
      | 'packets'
      | 'wifi'
      | 'dns'
      | 'security'
      | 'speed-test'
      | 'devices'
      | 'analytics'
  ) => void;
  setSearchQuery: (query: string) => void;
  setStatusFilter: (filter: AppUsageStatusFilter) => void;
  setSort: (field: AppUsageSortField) => void;
  setHistoryPeriod: (period: ApplicationTimePeriod) => Promise<void>;
  setSelectedProcessHistoryPeriod: (
    period: ApplicationTimePeriod,
    pid?: number | null,
    applicationKey?: string | null
  ) => Promise<void>;
  setShowAlertsPanel: (open: boolean) => void;
  updateAlertConfig: (patch: Partial<ApplicationAlertConfig>) => void;
  setPerAppAlertRule: (applicationKey: string, rule: ApplicationAlertRule | null) => void;
  dismissAlert: (id: string) => void;
  clearAlerts: () => void;

  refreshAttributionStatus: () => Promise<void>;
  refreshApplicationSummary: (period?: ApplicationTimePeriod) => Promise<void>;
  refreshSelectedProcessHistory: (
    pid?: number | null,
    applicationKey?: string | null,
    period?: ApplicationTimePeriod
  ) => Promise<void>;
  applyProcessStreamPayload: (payload: ProcessNetworkStreamPayload) => void;
  evaluateAlerts: (processes: ProcessNetworkUsage[]) => void;
}

const lastTriggeredByKey = new Map<string, number>();
const previouslyActiveApps = new Set<string>();
let alertSeq = 0;

export const useApplicationNetworkStore = create<ApplicationNetworkStoreState>((set, get) => ({
  activeTab: 'overview',
  searchQuery: '',
  statusFilter: 'all',
  sortField: 'downloadSpeed',
  sortOrder: 'desc',
  historyPeriod: '24h',
  selectedProcessHistoryPeriod: '1h',
  attributionStatus: null,
  appSummary: null,
  selectedProcessHistory: null,
  isLoadingSummary: false,
  isLoadingProcessHistory: false,
  alertConfig: loadAlertConfig(),
  alerts: [],
  showAlertsPanel: false,

  setActiveTab: (tab) => set({ activeTab: tab }),

  setSearchQuery: (query) => set({ searchQuery: query }),

  setStatusFilter: (filter) => set({ statusFilter: filter }),

  setSort: (field) => {
    const { sortField, sortOrder } = get();
    if (sortField === field) {
      set({ sortOrder: sortOrder === 'desc' ? 'asc' : 'desc' });
    } else {
      set({
        sortField: field,
        sortOrder: field === 'name' || field === 'status' ? 'asc' : 'desc',
      });
    }
  },

  setHistoryPeriod: async (period) => {
    set({ historyPeriod: period });
    await get().refreshApplicationSummary(period);
  },

  setSelectedProcessHistoryPeriod: async (period, pid, applicationKey) => {
    set({ selectedProcessHistoryPeriod: period });
    await get().refreshSelectedProcessHistory(pid, applicationKey, period);
  },

  setShowAlertsPanel: (open) => set({ showAlertsPanel: open }),

  updateAlertConfig: (patch) => {
    const next = { ...get().alertConfig, ...patch };
    saveAlertConfig(next);
    set({ alertConfig: next });
  },

  setPerAppAlertRule: (applicationKey, rule) => {
    const current = get().alertConfig;
    const nextRules = { ...current.perAppRules };
    if (rule === null) {
      delete nextRules[applicationKey];
    } else {
      nextRules[applicationKey] = rule;
    }
    const next = { ...current, perAppRules: nextRules };
    saveAlertConfig(next);
    set({ alertConfig: next });
  },

  dismissAlert: (id) =>
    set((state) => ({ alerts: state.alerts.filter((a) => a.id !== id) })),

  clearAlerts: () => set({ alerts: [] }),

  refreshAttributionStatus: async () => {
    try {
      const status = await systemMonitorService.getNetworkAttributionStatus();
      set({ attributionStatus: status });
    } catch {
      // non-fatal
    }
  },

  refreshApplicationSummary: async (period) => {
    const targetPeriod = period ?? get().historyPeriod;
    set({ isLoadingSummary: true });
    try {
      const summary = await systemMonitorService.getTopNetworkProcesses(targetPeriod, 20);
      set({
        appSummary: summary,
        attributionStatus: summary.attributionStatus,
        isLoadingSummary: false,
      });
    } catch {
      set({ isLoadingSummary: false });
    }
  },

  refreshSelectedProcessHistory: async (pid, applicationKey, period) => {
    const targetPeriod = period ?? get().selectedProcessHistoryPeriod;
    set({ isLoadingProcessHistory: true });
    try {
      const hist = await systemMonitorService.getProcessNetworkHistory(
        targetPeriod,
        pid ?? null,
        applicationKey ?? null
      );
      set({ selectedProcessHistory: hist, isLoadingProcessHistory: false });
    } catch {
      set({ isLoadingProcessHistory: false });
    }
  },

  applyProcessStreamPayload: (payload) => {
    const { historyPeriod } = get();
    set({
      attributionStatus: payload.attributionStatus,
      appSummary:
        payload.summary.period === historyPeriod
          ? payload.summary
          : get().appSummary ?? payload.summary,
    });
    get().evaluateAlerts(payload.processes);
  },

  evaluateAlerts: (processes) => {
    const cfg = get().alertConfig;
    const now = Date.now();
    const cooldownMs = Math.max(5, cfg.cooldownSeconds) * 1000;
    const newEvents: ApplicationAlertEvent[] = [];

    const pushAlert = (
      proc: ProcessNetworkUsage,
      appKey: string,
      kind: ApplicationAlertKind,
      message: string,
      observedValue: number,
      thresholdValue: number | null
    ) => {
      const throttleKey = `${appKey}:${kind}`;
      const lastTs = lastTriggeredByKey.get(throttleKey) ?? 0;
      if (now - lastTs < cooldownMs) return;
      lastTriggeredByKey.set(throttleKey, now);
      alertSeq += 1;
      newEvents.push({
        id: `app-alert-${now}-${alertSeq}`,
        timestamp: now,
        applicationKey: appKey,
        pid: proc.pid,
        appName: proc.name,
        kind,
        message,
        observedValue,
        thresholdValue,
      });
    };

    const currentActiveKeys = new Set<string>();

    for (const proc of processes) {
      const appKey =
        proc.identity?.applicationKey ||
        (proc.executablePath ? proc.executablePath.toLowerCase() : proc.name.toLowerCase());
      const hasLiveTraffic =
        (proc.downloadSpeedBytesSec ?? 0) > 0 ||
        (proc.uploadSpeedBytesSec ?? 0) > 0 ||
        proc.activeConnections > 0;

      if (hasLiveTraffic) {
        currentActiveKeys.add(appKey);
      }

      if (!cfg.enabled) continue;
      const appRule = cfg.perAppRules[appKey];
      if (appRule?.muted) continue;

      const dlThresh = appRule?.downloadThresholdBytesSec ?? cfg.downloadThresholdBytesSec;
      const ulThresh = appRule?.uploadThresholdBytesSec ?? cfg.uploadThresholdBytesSec;
      const totalThresh = appRule?.totalDataThresholdBytes ?? cfg.totalDataThresholdBytes;

      if (
        proc.isMeasured &&
        dlThresh !== null &&
        dlThresh > 0 &&
        (proc.downloadSpeedBytesSec ?? 0) >= dlThresh
      ) {
        pushAlert(
          proc,
          appKey,
          'download_speed',
          `${proc.name} download speed reached ${formatBandwidthRate(proc.downloadSpeedBytesSec, 'KB/s')} (limit ${formatBandwidthRate(dlThresh, 'KB/s')})`,
          proc.downloadSpeedBytesSec ?? 0,
          dlThresh
        );
      }

      if (
        proc.isMeasured &&
        ulThresh !== null &&
        ulThresh > 0 &&
        (proc.uploadSpeedBytesSec ?? 0) >= ulThresh
      ) {
        pushAlert(
          proc,
          appKey,
          'upload_speed',
          `${proc.name} upload speed reached ${formatBandwidthRate(proc.uploadSpeedBytesSec, 'KB/s')} (limit ${formatBandwidthRate(ulThresh, 'KB/s')})`,
          proc.uploadSpeedBytesSec ?? 0,
          ulThresh
        );
      }

      const combinedTotal =
        proc.combinedTotalBytes ??
        ((proc.totalDownloadedBytes ?? 0) + (proc.totalUploadedBytes ?? 0));
      if (
        proc.isMeasured &&
        totalThresh !== null &&
        totalThresh > 0 &&
        combinedTotal >= totalThresh
      ) {
        pushAlert(
          proc,
          appKey,
          'total_data',
          `${proc.name} cumulative traffic reached ${formatBytes(combinedTotal)} (limit ${formatBytes(totalThresh)})`,
          combinedTotal,
          totalThresh
        );
      }

      if (
        cfg.alertOnNewActivity &&
        hasLiveTraffic &&
        previouslyActiveApps.size > 0 &&
        !previouslyActiveApps.has(appKey)
      ) {
        pushAlert(
          proc,
          appKey,
          'new_activity',
          `${proc.name} (PID ${proc.pid}) started active network communication`,
          proc.activeConnections,
          null
        );
      }
    }

    previouslyActiveApps.clear();
    currentActiveKeys.forEach((k) => previouslyActiveApps.add(k));

    if (newEvents.length > 0) {
      set((state) => ({
        alerts: [...newEvents, ...state.alerts].slice(0, 50),
      }));
    }
  },
}));
