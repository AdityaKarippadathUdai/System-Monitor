import { create } from 'zustand';
import { systemMonitorService } from '../services/systemMonitor';
import type {
  AnalyticsFilterQuery,
  AnalyticsTimeRange,
  NetworkAnalyticsCoverage,
  NetworkAnalyticsOverview,
  NetworkAnalyticsReport,
  NetworkAnalyticsReportRequest,
  NetworkAnalyticsSettings,
  NetworkApplicationAnalytics,
  NetworkConversation,
  NetworkDeviceAnalytics,
  NetworkDnsAnalytics,
  NetworkEndpointAnalytics,
  NetworkProtocolStatistics,
  NetworkQualityAnalytics,
  NetworkTimelinePoint,
  NetworkTrafficAnalytics,
  NetworkWifiAnalytics,
} from '../types/analytics';
import type {
  PcapAnalysisProgress,
  PcapAnalysisStatus,
  PcapConversation,
  PcapExportOptions,
  PcapExportResult,
  PcapFileMetadata,
  PcapFilter,
  PcapFilterValidationResult,
  PcapPacketDetails,
  PcapPacketPage,
  PcapStatistics,
  SavedNetworkFilter,
} from '../types/pcap';

export type AnalyticsSubTab =
  | 'overview'
  | 'traffic'
  | 'protocols'
  | 'applications'
  | 'endpoints'
  | 'dns'
  | 'devices'
  | 'wifi'
  | 'quality'
  | 'pcap'
  | 'reports';

interface AnalyticsStoreState {
  subTab: AnalyticsSubTab;
  range: AnalyticsTimeRange;
  customStartMs: number | null;
  customEndMs: number | null;
  interfaceName: string;
  includeVirtual: boolean;
  protocolFilter: string;
  applicationFilter: string;
  directionFilter: 'all' | 'download' | 'upload' | 'rx' | 'tx';
  comparePrevious: boolean;

  overview: NetworkAnalyticsOverview | null;
  traffic: NetworkTrafficAnalytics | null;
  protocols: NetworkProtocolStatistics | null;
  applications: NetworkApplicationAnalytics | null;
  endpoints: NetworkEndpointAnalytics | null;
  dns: NetworkDnsAnalytics | null;
  devices: NetworkDeviceAnalytics | null;
  wifi: NetworkWifiAnalytics | null;
  quality: NetworkQualityAnalytics | null;
  conversations: NetworkConversation[];
  timeline: NetworkTimelinePoint[];
  coverage: NetworkAnalyticsCoverage | null;
  reports: NetworkAnalyticsReport[];
  savedFilters: SavedNetworkFilter[];
  settings: NetworkAnalyticsSettings | null;
  isLoadingAnalytics: boolean;
  analyticsError: string | null;

  // PCAP Analyzer State
  captureId: string | null;
  pcapMetadata: PcapFileMetadata | null;
  pcapStatus: PcapAnalysisStatus | null;
  pcapProgress: PcapAnalysisProgress | null;
  recentPcaps: PcapFileMetadata[];
  pcapFilter: PcapFilter;
  pcapValidation: PcapFilterValidationResult | null;
  pcapPage: PcapPacketPage | null;
  pcapPageSize: number;
  pcapSortBy: string;
  pcapSortOrder: 'asc' | 'desc';
  selectedPacketId: number | null;
  selectedPacketDetails: PcapPacketDetails | null;
  pcapConversations: PcapConversation[];
  pcapStatistics: PcapStatistics | null;
  isLoadingPcap: boolean;
  isLoadingPacketDetails: boolean;
  pcapError: string | null;

  setSubTab: (tab: AnalyticsSubTab) => void;
  setRange: (range: AnalyticsTimeRange, customStartMs?: number | null, customEndMs?: number | null) => Promise<void>;
  setInterfaceFilter: (interfaceName: string) => Promise<void>;
  setIncludeVirtual: (include: boolean) => Promise<void>;
  setProtocolFilter: (protocol: string) => Promise<void>;
  setDirectionFilter: (direction: 'all' | 'download' | 'upload' | 'rx' | 'tx') => Promise<void>;
  setComparePrevious: (compare: boolean) => Promise<void>;
  buildFilterQuery: () => AnalyticsFilterQuery;
  refreshActiveSection: () => Promise<void>;
  refreshReportsAndSettings: () => Promise<void>;
  generateReport: (req: Omit<NetworkAnalyticsReportRequest, 'filter'>) => Promise<NetworkAnalyticsReport>;
  updateSettings: (next: NetworkAnalyticsSettings) => Promise<void>;
  clearHistory: () => Promise<void>;
  saveFilterPreset: (name: string, scope: 'analytics' | 'pcap', description: string, filter: PcapFilter) => Promise<void>;
  deleteFilterPreset: (id: string) => Promise<void>;

  // PCAP actions
  openPcapPath: (filePath: string) => Promise<void>;
  uploadPcapBrowserFile: (file: File) => Promise<void>;
  cancelPcapParse: () => Promise<void>;
  closeActivePcap: () => Promise<void>;
  setPcapFilter: (filter: PcapFilter, autoApply?: boolean) => Promise<void>;
  validateCurrentPcapFilter: (filter: PcapFilter) => Promise<PcapFilterValidationResult>;
  fetchPcapPage: (offset?: number, sortBy?: string, sortOrder?: 'asc' | 'desc') => Promise<void>;
  selectPcapPacket: (packetId: number) => Promise<void>;
  exportPcap: (options: Omit<PcapExportOptions, 'captureId'>) => Promise<PcapExportResult>;
  setPcapProgress: (progress: PcapAnalysisProgress) => void;
  refreshRecentPcaps: () => Promise<void>;
}

export const useNetworkAnalyticsStore = create<AnalyticsStoreState>((set, get) => ({
  subTab: 'overview',
  range: '24h',
  customStartMs: null,
  customEndMs: null,
  interfaceName: 'all',
  includeVirtual: false,
  protocolFilter: '',
  applicationFilter: '',
  directionFilter: 'all',
  comparePrevious: true,

  overview: null,
  traffic: null,
  protocols: null,
  applications: null,
  endpoints: null,
  dns: null,
  devices: null,
  wifi: null,
  quality: null,
  conversations: [],
  timeline: [],
  coverage: null,
  reports: [],
  savedFilters: [],
  settings: null,
  isLoadingAnalytics: false,
  analyticsError: null,

  captureId: null,
  pcapMetadata: null,
  pcapStatus: null,
  pcapProgress: null,
  recentPcaps: [],
  pcapFilter: {},
  pcapValidation: null,
  pcapPage: null,
  pcapPageSize: 150,
  pcapSortBy: 'id',
  pcapSortOrder: 'asc',
  selectedPacketId: null,
  selectedPacketDetails: null,
  pcapConversations: [],
  pcapStatistics: null,
  isLoadingPcap: false,
  isLoadingPacketDetails: false,
  pcapError: null,

  setSubTab: (subTab) => {
    set({ subTab });
    void get().refreshActiveSection();
  },

  setRange: async (range, customStartMs = null, customEndMs = null) => {
    set({ range, customStartMs, customEndMs });
    await get().refreshActiveSection();
  },

  setInterfaceFilter: async (interfaceName) => {
    set({ interfaceName: interfaceName || 'all' });
    await get().refreshActiveSection();
  },

  setIncludeVirtual: async (includeVirtual) => {
    set({ includeVirtual });
    await get().refreshActiveSection();
  },

  setProtocolFilter: async (protocolFilter) => {
    set({ protocolFilter });
    await get().refreshActiveSection();
  },

  setDirectionFilter: async (directionFilter) => {
    set({ directionFilter });
    await get().refreshActiveSection();
  },

  setComparePrevious: async (comparePrevious) => {
    set({ comparePrevious });
    await get().refreshActiveSection();
  },

  buildFilterQuery: () => {
    const s = get();
    return {
      range: s.range,
      startMs: s.range === 'custom' ? s.customStartMs : null,
      endMs: s.range === 'custom' ? s.customEndMs : null,
      interfaceName: s.interfaceName || 'all',
      includeVirtual: s.includeVirtual,
      protocol: s.protocolFilter.trim() || null,
      applicationKey: s.applicationFilter.trim() || null,
      direction: s.directionFilter,
      comparePrevious: s.comparePrevious,
    };
  },

  refreshActiveSection: async () => {
    const s = get();
    const filter = s.buildFilterQuery();
    set({ isLoadingAnalytics: true, analyticsError: null });
    try {
      const tab = s.subTab;
      if (tab === 'overview') {
        const [overview, traffic, timeline] = await Promise.all([
          systemMonitorService.getNetworkAnalyticsOverview(filter),
          systemMonitorService.getNetworkAnalyticsTraffic(filter),
          systemMonitorService.getNetworkAnalyticsTimeline(filter),
        ]);
        set({ overview, traffic, timeline, coverage: overview.coverage });
      } else if (tab === 'traffic') {
        const traffic = await systemMonitorService.getNetworkAnalyticsTraffic(filter);
        set({ traffic, coverage: traffic.coverage });
      } else if (tab === 'protocols') {
        const [protocols, timeline, conversations] = await Promise.all([
          systemMonitorService.getNetworkAnalyticsProtocols(filter),
          systemMonitorService.getNetworkAnalyticsTimeline(filter),
          systemMonitorService.getNetworkAnalyticsConversations(filter),
        ]);
        set({ protocols, timeline, conversations, coverage: protocols.coverage });
      } else if (tab === 'applications') {
        const applications = await systemMonitorService.getNetworkAnalyticsApplications(filter);
        set({ applications, coverage: applications.coverage });
      } else if (tab === 'endpoints') {
        const [endpoints, conversations] = await Promise.all([
          systemMonitorService.getNetworkAnalyticsEndpoints(filter),
          systemMonitorService.getNetworkAnalyticsConversations(filter),
        ]);
        set({ endpoints, conversations, coverage: endpoints.coverage });
      } else if (tab === 'dns') {
        const dns = await systemMonitorService.getNetworkAnalyticsDns(filter);
        set({ dns, coverage: dns.coverage });
      } else if (tab === 'devices') {
        const devices = await systemMonitorService.getNetworkAnalyticsDevices(filter);
        set({ devices, coverage: devices.coverage });
      } else if (tab === 'wifi') {
        const wifi = await systemMonitorService.getNetworkAnalyticsWifi(filter);
        set({ wifi, coverage: wifi.coverage });
      } else if (tab === 'quality') {
        const quality = await systemMonitorService.getNetworkAnalyticsQuality(filter);
        set({ quality, coverage: quality.coverage });
      } else if (tab === 'pcap') {
        const [recentPcaps, savedFilters] = await Promise.all([
          systemMonitorService.getRecentPcapFiles(),
          systemMonitorService.listSavedNetworkFilters(),
        ]);
        set({ recentPcaps, savedFilters });
      } else if (tab === 'reports') {
        await get().refreshReportsAndSettings();
      }
    } catch (err: any) {
      set({ analyticsError: err?.message || 'Failed loading network analytics' });
    } finally {
      set({ isLoadingAnalytics: false });
    }
  },

  refreshReportsAndSettings: async () => {
    const filter = get().buildFilterQuery();
    const [reports, savedFilters, settings, coverage] = await Promise.all([
      systemMonitorService.listNetworkAnalyticsReports(),
      systemMonitorService.listSavedNetworkFilters(),
      systemMonitorService.getNetworkAnalyticsSettings(),
      systemMonitorService.getNetworkAnalyticsCoverage(filter),
    ]);
    set({ reports, savedFilters, settings, coverage });
  },

  generateReport: async (req) => {
    const filter = get().buildFilterQuery();
    const report = await systemMonitorService.generateNetworkAnalyticsReport({
      ...req,
      filter,
    });
    const reports = await systemMonitorService.listNetworkAnalyticsReports();
    set({ reports });
    return report;
  },

  updateSettings: async (next) => {
    const updated = await systemMonitorService.updateNetworkAnalyticsSettings(next);
    set({ settings: updated });
  },

  clearHistory: async () => {
    await systemMonitorService.clearNetworkAnalyticsHistory();
    await get().refreshActiveSection();
    await get().refreshReportsAndSettings();
  },

  saveFilterPreset: async (name, scope, description, filter) => {
    await systemMonitorService.saveNetworkFilter(name, scope, description, filter);
    const savedFilters = await systemMonitorService.listSavedNetworkFilters();
    set({ savedFilters });
  },

  deleteFilterPreset: async (id) => {
    await systemMonitorService.deleteSavedNetworkFilter(id);
    const savedFilters = await systemMonitorService.listSavedNetworkFilters();
    set({ savedFilters });
  },

  openPcapPath: async (filePath) => {
    set({ isLoadingPcap: true, pcapError: null, pcapProgress: null });
    try {
      const meta = await systemMonitorService.loadPcapFile(filePath);
      const [status, page, conversations, statistics, recentPcaps] = await Promise.all([
        systemMonitorService.getPcapAnalysisStatus(meta.captureId),
        systemMonitorService.getPcapPackets(meta.captureId, {}, 0, get().pcapPageSize, 'id', 'asc'),
        systemMonitorService.getPcapConversations(meta.captureId),
        systemMonitorService.getPcapStatistics(meta.captureId, {}),
        systemMonitorService.getRecentPcapFiles(),
      ]);
      const firstId = page.packets[0]?.id ?? null;
      const details = firstId
        ? await systemMonitorService.getPcapPacketDetails(meta.captureId, firstId)
        : null;
      set({
        captureId: meta.captureId,
        pcapMetadata: meta,
        pcapStatus: status,
        pcapFilter: {},
        pcapValidation: { valid: true, error: null, matchedCount: meta.totalPacketsParsed, totalCount: meta.totalPacketsParsed },
        pcapPage: page,
        pcapSortBy: 'id',
        pcapSortOrder: 'asc',
        selectedPacketId: firstId,
        selectedPacketDetails: details,
        pcapConversations: conversations,
        pcapStatistics: statistics,
        recentPcaps,
      });
    } catch (err: any) {
      set({ pcapError: err?.message || 'Failed parsing PCAP file' });
    } finally {
      set({ isLoadingPcap: false });
    }
  },

  uploadPcapBrowserFile: async (file) => {
    set({ isLoadingPcap: true, pcapError: null, pcapProgress: null });
    try {
      const meta = await systemMonitorService.uploadPcapFile(file);
      const [status, page, conversations, statistics, recentPcaps] = await Promise.all([
        systemMonitorService.getPcapAnalysisStatus(meta.captureId),
        systemMonitorService.getPcapPackets(meta.captureId, {}, 0, get().pcapPageSize, 'id', 'asc'),
        systemMonitorService.getPcapConversations(meta.captureId),
        systemMonitorService.getPcapStatistics(meta.captureId, {}),
        systemMonitorService.getRecentPcapFiles(),
      ]);
      const firstId = page.packets[0]?.id ?? null;
      const details = firstId
        ? await systemMonitorService.getPcapPacketDetails(meta.captureId, firstId)
        : null;
      set({
        captureId: meta.captureId,
        pcapMetadata: meta,
        pcapStatus: status,
        pcapFilter: {},
        pcapValidation: { valid: true, error: null, matchedCount: meta.totalPacketsParsed, totalCount: meta.totalPacketsParsed },
        pcapPage: page,
        pcapSortBy: 'id',
        pcapSortOrder: 'asc',
        selectedPacketId: firstId,
        selectedPacketDetails: details,
        pcapConversations: conversations,
        pcapStatistics: statistics,
        recentPcaps,
      });
    } catch (err: any) {
      set({ pcapError: err?.message || 'Failed parsing uploaded capture' });
    } finally {
      set({ isLoadingPcap: false });
    }
  },

  cancelPcapParse: async () => {
    await systemMonitorService.cancelPcapAnalysis();
    set({ isLoadingPcap: false });
  },

  closeActivePcap: async () => {
    const cid = get().captureId;
    if (cid) {
      await systemMonitorService.closePcapCapture(cid);
    }
    set({
      captureId: null,
      pcapMetadata: null,
      pcapStatus: null,
      pcapProgress: null,
      pcapPage: null,
      pcapFilter: {},
      pcapValidation: null,
      selectedPacketId: null,
      selectedPacketDetails: null,
      pcapConversations: [],
      pcapStatistics: null,
      pcapError: null,
    });
  },

  setPcapFilter: async (filter, autoApply = true) => {
    set({ pcapFilter: filter });
    if (!autoApply || !get().captureId) return;
    const val = await systemMonitorService.validatePcapFilter(get().captureId!, filter);
    set({ pcapValidation: val });
    if (val.valid) {
      await get().fetchPcapPage(0, get().pcapSortBy, get().pcapSortOrder);
      const stats = await systemMonitorService.getPcapStatistics(get().captureId!, filter);
      set({ pcapStatistics: stats });
    }
  },

  validateCurrentPcapFilter: async (filter) => {
    const res = await systemMonitorService.validatePcapFilter(get().captureId ?? undefined, filter);
    set({ pcapValidation: res });
    return res;
  },

  fetchPcapPage: async (offset = 0, sortBy = get().pcapSortBy, sortOrder = get().pcapSortOrder) => {
    const cid = get().captureId;
    if (!cid) return;
    set({ isLoadingPcap: true, pcapError: null });
    try {
      const page = await systemMonitorService.getPcapPackets(
        cid,
        get().pcapFilter,
        offset,
        get().pcapPageSize,
        sortBy,
        sortOrder
      );
      set({ pcapPage: page, pcapSortBy: sortBy, pcapSortOrder: sortOrder });
    } catch (err: any) {
      set({ pcapError: err?.message || 'Failed querying PCAP packets' });
    } finally {
      set({ isLoadingPcap: false });
    }
  },

  selectPcapPacket: async (packetId) => {
    const cid = get().captureId;
    if (!cid) return;
    set({ selectedPacketId: packetId, isLoadingPacketDetails: true });
    try {
      const details = await systemMonitorService.getPcapPacketDetails(cid, packetId);
      set({ selectedPacketDetails: details });
    } catch (err: any) {
      set({ pcapError: err?.message || 'Failed loading packet details' });
    } finally {
      set({ isLoadingPacketDetails: false });
    }
  },

  exportPcap: async (options) => {
    const cid = get().captureId;
    if (!cid) throw new Error('No active capture selected');
    return await systemMonitorService.exportPcapSubset({ ...options, captureId: cid }, get().pcapFilter);
  },

  setPcapProgress: (pcapProgress) => set({ pcapProgress }),

  refreshRecentPcaps: async () => {
    const recentPcaps = await systemMonitorService.getRecentPcapFiles();
    set({ recentPcaps });
  },
}));
