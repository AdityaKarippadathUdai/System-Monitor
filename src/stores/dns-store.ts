import { create } from 'zustand';
import {
  DnsCacheInfo,
  DnsDiagnosticsReport,
  DnsDomainAnalytics,
  DnsDomainDetails,
  DnsExportResult,
  DnsHistoryResponse,
  DnsMonitoringStatus,
  DnsPerformanceMetrics,
  DnsQueryFilter,
  DnsServerConfiguration,
  DnsSortField,
  DnsStatistics,
  DnsStreamBatch,
  DnsTransaction,
  DnsTransactionDetails,
} from '../types/dns';
import { systemMonitorService } from '../services/systemMonitor';

const DEFAULT_FILTER: DnsQueryFilter = {
  search: '',
  queryType: 'all',
  status: 'all',
  transport: 'all',
  dnsServer: 'all',
  clientIp: '',
  minResponseMs: null,
  maxResponseMs: null,
  timeRange: 'all',
  limit: 2000,
};

interface DnsStoreState {
  status: DnsMonitoringStatus | null;
  selectedInterface: string;
  queries: DnsTransaction[];
  selectedQueryId: number | null;
  selectedQueryDetails: DnsTransactionDetails | null;
  serverConfig: DnsServerConfiguration | null;
  statistics: DnsStatistics | null;
  domainAnalytics: DnsDomainAnalytics | null;
  domainAnalyticsWindow: string;
  selectedDomain: string | null;
  selectedDomainDetails: DnsDomainDetails | null;
  performance: DnsPerformanceMetrics | null;
  performanceWindow: string;
  performanceServerFilter: string;
  performanceTypeFilter: string;
  history: DnsHistoryResponse | null;
  historyPeriod: string;
  diagnostics: DnsDiagnosticsReport | null;
  cacheInfo: DnsCacheInfo | null;
  filter: DnsQueryFilter;
  sortField: DnsSortField;
  sortOrder: 'asc' | 'desc';
  autoScroll: boolean;
  isLoading: boolean;
  isStarting: boolean;
  isRunningDiagnostic: boolean;
  error: string | null;
  lastExportResult: DnsExportResult | null;

  setSelectedInterface: (iface: string) => void;
  setFilter: (patch: Partial<DnsQueryFilter>) => Promise<void>;
  resetFilter: () => Promise<void>;
  setSort: (field: DnsSortField) => void;
  setAutoScroll: (enabled: boolean) => void;

  initialize: () => Promise<void>;
  refreshPassiveData: () => Promise<void>;
  refreshQueries: () => Promise<void>;
  startMonitoring: () => Promise<void>;
  stopMonitoring: () => Promise<void>;
  selectQuery: (id: number | null) => Promise<void>;
  setDomainAnalyticsWindow: (win: string) => Promise<void>;
  selectDomain: (domain: string | null) => Promise<void>;
  setPerformanceFilters: (window?: string, server?: string, qtype?: string) => Promise<void>;
  refreshHistory: (period?: string) => Promise<void>;
  setPrivacyConfig: (
    persistHistory: boolean,
    retentionDays: number,
    maxInMemoryQueries?: number
  ) => Promise<void>;
  clearHistory: () => Promise<void>;
  exportHistory: (format: 'csv' | 'json', filePath?: string) => Promise<DnsExportResult | null>;
  runDiagnostics: (targetServer?: string, testDomain?: string) => Promise<void>;

  applyStreamBatch: (batch: DnsStreamBatch) => void;
  applyStatusUpdate: (status: DnsMonitoringStatus) => void;
  applyStatisticsUpdate: (stats: DnsStatistics) => void;
  applyPerformanceUpdate: (perf: DnsPerformanceMetrics) => void;
  applyDiagnosticReport: (report: DnsDiagnosticsReport) => void;
  setError: (msg: string | null) => void;
}

export const useDnsStore = create<DnsStoreState>((set, get) => ({
  status: null,
  selectedInterface: 'all',
  queries: [],
  selectedQueryId: null,
  selectedQueryDetails: null,
  serverConfig: null,
  statistics: null,
  domainAnalytics: null,
  domainAnalyticsWindow: '1h',
  selectedDomain: null,
  selectedDomainDetails: null,
  performance: null,
  performanceWindow: '15m',
  performanceServerFilter: 'all',
  performanceTypeFilter: 'all',
  history: null,
  historyPeriod: '24h',
  diagnostics: null,
  cacheInfo: null,
  filter: { ...DEFAULT_FILTER },
  sortField: 'timestamp',
  sortOrder: 'desc',
  autoScroll: false,
  isLoading: false,
  isStarting: false,
  isRunningDiagnostic: false,
  error: null,
  lastExportResult: null,

  setSelectedInterface: (iface) => set({ selectedInterface: iface }),

  setFilter: async (patch) => {
    const next = { ...get().filter, ...patch };
    set({ filter: next });
    await get().refreshQueries();
  },

  resetFilter: async () => {
    set({ filter: { ...DEFAULT_FILTER } });
    await get().refreshQueries();
  },

  setSort: (field) => {
    const { sortField, sortOrder } = get();
    if (sortField === field) {
      set({ sortOrder: sortOrder === 'asc' ? 'desc' : 'asc' });
    } else {
      set({ sortField: field, sortOrder: field === 'domain' ? 'asc' : 'desc' });
    }
  },

  setAutoScroll: (enabled) => set({ autoScroll: enabled }),

  initialize: async () => {
    set({ isLoading: true, error: null });
    try {
      const { domainAnalyticsWindow, performanceWindow, historyPeriod, filter } = get();
      const [status, serverConfig, statistics, diagnostics, cacheInfo, queries, domainAnalytics, performance, history] =
        await Promise.all([
          systemMonitorService.getDnsMonitorStatus(),
          systemMonitorService.getDnsServers(),
          systemMonitorService.getDnsStatistics(),
          systemMonitorService.getDnsDiagnostics(),
          systemMonitorService.getDnsCacheInformation(),
          systemMonitorService.getDnsQueries(filter),
          systemMonitorService.getDnsDomainAnalytics(domainAnalyticsWindow),
          systemMonitorService.getDnsPerformance(performanceWindow),
          systemMonitorService.getDnsHistory(historyPeriod, 300),
        ]);
      set({
        status,
        serverConfig,
        statistics,
        diagnostics,
        cacheInfo,
        queries,
        domainAnalytics,
        performance,
        history,
        isLoading: false,
      });
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to initialize DNS Monitor telemetry.',
      });
    }
  },

  refreshPassiveData: async () => {
    try {
      const {
        status,
        domainAnalyticsWindow,
        performanceWindow,
        performanceServerFilter,
        performanceTypeFilter,
        historyPeriod,
        filter,
      } = get();
      const [nextStatus, serverConfig, statistics, cacheInfo, queries, domainAnalytics, performance, history] =
        await Promise.all([
          systemMonitorService.getDnsMonitorStatus(),
          systemMonitorService.getDnsServers(),
          systemMonitorService.getDnsStatistics(),
          systemMonitorService.getDnsCacheInformation(),
          status?.enabled ? systemMonitorService.getDnsQueries(filter) : Promise.resolve(get().queries),
          systemMonitorService.getDnsDomainAnalytics(domainAnalyticsWindow),
          systemMonitorService.getDnsPerformance(
            performanceWindow,
            performanceServerFilter,
            performanceTypeFilter
          ),
          systemMonitorService.getDnsHistory(historyPeriod, 300),
        ]);
      set({
        status: nextStatus,
        serverConfig,
        statistics,
        cacheInfo,
        queries,
        domainAnalytics,
        performance,
        history,
      });
    } catch {
      // Keep last known UI state without spamming alerts on passive poll
    }
  },

  refreshQueries: async () => {
    try {
      const queries = await systemMonitorService.getDnsQueries(get().filter);
      set({ queries });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to query DNS records.' });
    }
  },

  startMonitoring: async () => {
    set({ isStarting: true, error: null });
    try {
      const iface = get().selectedInterface === 'all' ? null : get().selectedInterface;
      const status = await systemMonitorService.startDnsMonitoring(iface);
      set({ status, isStarting: false });
      await get().refreshPassiveData();
    } catch (err: any) {
      const status = await systemMonitorService.getDnsMonitorStatus().catch(() => get().status);
      set({
        status,
        isStarting: false,
        error: err?.message || 'Failed to start DNS monitoring.',
      });
    }
  },

  stopMonitoring: async () => {
    set({ error: null });
    try {
      const status = await systemMonitorService.stopDnsMonitoring();
      set({ status });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to stop DNS monitoring.' });
    }
  },

  selectQuery: async (id) => {
    if (id === null) {
      set({ selectedQueryId: null, selectedQueryDetails: null });
      return;
    }
    set({ selectedQueryId: id });
    try {
      const details = await systemMonitorService.getDnsQueryDetails(id);
      if (get().selectedQueryId === id) {
        set({ selectedQueryDetails: details });
      }
    } catch {
      set({ selectedQueryDetails: null });
    }
  },

  setDomainAnalyticsWindow: async (win) => {
    set({ domainAnalyticsWindow: win });
    try {
      const domainAnalytics = await systemMonitorService.getDnsDomainAnalytics(win);
      set({ domainAnalytics });
    } catch {
      // ignore
    }
  },

  selectDomain: async (domain) => {
    if (!domain) {
      set({ selectedDomain: null, selectedDomainDetails: null });
      return;
    }
    set({ selectedDomain: domain });
    try {
      const details = await systemMonitorService.getDnsDomainDetails(domain);
      if (get().selectedDomain === domain) {
        set({ selectedDomainDetails: details });
      }
    } catch {
      set({ selectedDomainDetails: null });
    }
  },

  setPerformanceFilters: async (window, server, qtype) => {
    const nextWin = window ?? get().performanceWindow;
    const nextSrv = server ?? get().performanceServerFilter;
    const nextType = qtype ?? get().performanceTypeFilter;
    set({
      performanceWindow: nextWin,
      performanceServerFilter: nextSrv,
      performanceTypeFilter: nextType,
    });
    try {
      const perf = await systemMonitorService.getDnsPerformance(nextWin, nextSrv, nextType);
      set({ performance: perf });
    } catch {
      // ignore
    }
  },

  refreshHistory: async (period) => {
    const p = period ?? get().historyPeriod;
    set({ historyPeriod: p });
    try {
      const history = await systemMonitorService.getDnsHistory(p, 300);
      set({ history });
    } catch {
      // ignore
    }
  },

  setPrivacyConfig: async (persistHistory, retentionDays, maxInMemoryQueries) => {
    try {
      const privacy = await systemMonitorService.setDnsPrivacyConfig(
        persistHistory,
        retentionDays,
        maxInMemoryQueries
      );
      const curStatus = get().status;
      if (curStatus) {
        set({ status: { ...curStatus, privacy } });
      }
      await get().refreshHistory();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update privacy settings.' });
    }
  },

  clearHistory: async () => {
    try {
      const history = await systemMonitorService.clearDnsHistory();
      set({
        history,
        queries: [],
        selectedQueryId: null,
        selectedQueryDetails: null,
        selectedDomain: null,
        selectedDomainDetails: null,
      });
      await get().refreshPassiveData();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to clear DNS history.' });
    }
  },

  exportHistory: async (format, filePath) => {
    try {
      const res = await systemMonitorService.exportDnsHistory(format, filePath);
      set({ lastExportResult: res });
      if (!res.success && res.error) set({ error: res.error });
      return res;
    } catch (err: any) {
      set({ error: err?.message || 'Failed to export DNS history.' });
      return null;
    }
  },

  runDiagnostics: async (targetServer, testDomain) => {
    set({ isRunningDiagnostic: true, error: null });
    try {
      const report = await systemMonitorService.runDnsDiagnostic(targetServer, testDomain);
      const serverConfig = await systemMonitorService.getDnsServers();
      set({ diagnostics: report, serverConfig, isRunningDiagnostic: false });
    } catch (err: any) {
      set({
        isRunningDiagnostic: false,
        error: err?.message || 'Failed to run DNS diagnostics.',
      });
    }
  },

  applyStreamBatch: (batch) => {
    set((state) => {
      const byId = new Map<number, DnsTransaction>();
      for (const q of state.queries) byId.set(q.id, q);
      for (const q of batch.transactions) byId.set(q.id, q);
      const merged = Array.from(byId.values())
        .sort((a, b) => b.timestampMs - a.timestampMs || b.id - a.id)
        .slice(0, state.filter.limit || 2000);
      return {
        queries: merged,
        statistics: batch.statistics,
        status: batch.status,
      };
    });
  },

  applyStatusUpdate: (status) => set({ status }),
  applyStatisticsUpdate: (statistics) => set({ statistics }),
  applyPerformanceUpdate: (performance) => set({ performance }),
  applyDiagnosticReport: (diagnostics) => set({ diagnostics }),
  setError: (error) => set({ error }),
}));
