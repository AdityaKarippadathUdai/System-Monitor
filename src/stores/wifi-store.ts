import { create } from 'zustand';
import {
  WifiAccessPointDetails,
  WifiBand,
  WifiBandStatistics,
  WifiCapabilities,
  WifiChannelAnalysis,
  WifiConnection,
  WifiHistoryPeriod,
  WifiHistoryResponse,
  WifiNetwork,
  WifiScanError,
  WifiScanResult,
  WifiScanStatus,
  WifiSecurity,
  WifiSecurityGuideItem,
  WifiSignalHistory,
  WifiSignalMeasurement,
  WifiSignalRange,
  WifiSignalUnitMode,
  WifiSortField,
} from '../types/wifi';
import { systemMonitorService } from '../services/systemMonitor';

interface WifiStoreState {
  capabilities: WifiCapabilities | null;
  connection: WifiConnection | null;
  scanStatus: WifiScanStatus | null;
  networks: WifiNetwork[];
  selectedNetworkId: string | null;
  selectedNetworkDetails: WifiAccessPointDetails | null;
  signalHistory: WifiSignalHistory | null;
  channelAnalysis: WifiChannelAnalysis | null;
  bandStatistics: WifiBandStatistics | null;
  history: WifiHistoryResponse | null;
  securityGuide: WifiSecurityGuideItem[];

  selectedInterface: string;
  signalRangeSecs: WifiSignalRange;
  signalUnitMode: WifiSignalUnitMode;
  historyPeriod: WifiHistoryPeriod;
  searchQuery: string;
  bandFilter: 'all' | WifiBand;
  securityFilter: 'all' | WifiSecurity;
  sortField: WifiSortField;
  sortOrder: 'asc' | 'desc';

  isLoading: boolean;
  isScanning: boolean;
  isLoadingDetails: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  refreshPassiveTelemetry: () => Promise<void>;
  selectInterface: (iface: string) => Promise<void>;
  scanNow: () => Promise<void>;
  stopScan: () => Promise<void>;
  setAutoScanConfig: (enabled: boolean, intervalSecs?: number) => Promise<void>;
  selectNetwork: (id: string | null) => Promise<void>;
  setSignalRangeSecs: (range: WifiSignalRange) => Promise<void>;
  setSignalUnitMode: (mode: WifiSignalUnitMode) => void;
  setHistoryPeriod: (period: WifiHistoryPeriod) => Promise<void>;
  setRetentionDays: (days: number) => Promise<void>;
  clearHistory: () => Promise<void>;
  setSearchQuery: (q: string) => void;
  setBandFilter: (b: 'all' | WifiBand) => void;
  setSecurityFilter: (s: 'all' | WifiSecurity) => void;
  setSort: (field: WifiSortField) => void;

  applyConnectionUpdate: (conn: WifiConnection) => void;
  applySignalSample: (sig: WifiSignalMeasurement) => void;
  applyScanStarted: (status: WifiScanStatus) => void;
  applyScanCompleted: (payload: WifiScanResult | WifiScanStatus) => void;
  applyScanError: (err: WifiScanError) => void;
  applyNetworksUpdated: (nets: WifiNetwork[]) => void;
}

export const useWifiStore = create<WifiStoreState>((set, get) => ({
  capabilities: null,
  connection: null,
  scanStatus: null,
  networks: [],
  selectedNetworkId: null,
  selectedNetworkDetails: null,
  signalHistory: null,
  channelAnalysis: null,
  bandStatistics: null,
  history: null,
  securityGuide: [],

  selectedInterface: '',
  signalRangeSecs: 300,
  signalUnitMode: 'percent',
  historyPeriod: '7d',
  searchQuery: '',
  bandFilter: 'all',
  securityFilter: 'all',
  sortField: 'signal',
  sortOrder: 'desc',

  isLoading: false,
  isScanning: false,
  isLoadingDetails: false,
  error: null,

  initialize: async () => {
    set({ isLoading: true, error: null });
    try {
      const [caps, status, guide, nets, channels, bands, history] = await Promise.all([
        systemMonitorService.getWifiCapabilities(true),
        systemMonitorService.getWifiScanStatus(),
        systemMonitorService.getWifiSecurityGuide().catch(() => []),
        systemMonitorService.getWifiNetworks().catch(() => []),
        systemMonitorService.getWifiChannelAnalysis().catch(() => null),
        systemMonitorService.getWifiBandStatistics().catch(() => null),
        systemMonitorService.getWifiHistory(get().historyPeriod).catch(() => null),
      ]);

      const chosenIface =
        get().selectedInterface ||
        status.activeInterface ||
        caps.interfaces.find((i) => i.connected)?.name ||
        caps.interfaces[0]?.name ||
        '';

      const [conn, sigHist] = await Promise.all([
        systemMonitorService.getWifiConnection(chosenIface || undefined),
        systemMonitorService.getWifiSignalHistory(get().signalRangeSecs).catch(() => null),
      ]);

      set({
        capabilities: caps,
        scanStatus: status,
        isScanning: status.scanning,
        securityGuide: guide,
        networks: nets,
        channelAnalysis: channels,
        bandStatistics: bands,
        history,
        selectedInterface: chosenIface,
        connection: conn,
        signalHistory: sigHist,
        isLoading: false,
      });
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to initialize Wi-Fi analyzer',
      });
    }
  },

  refreshPassiveTelemetry: async () => {
    try {
      const iface = get().selectedInterface || undefined;
      const [conn, sigHist] = await Promise.all([
        systemMonitorService.getWifiConnection(iface),
        systemMonitorService.getWifiSignalHistory(get().signalRangeSecs),
      ]);
      set({ connection: conn, signalHistory: sigHist });
    } catch {
      // ignore transient poll failures
    }
  },

  selectInterface: async (iface) => {
    set({ selectedInterface: iface });
    try {
      await systemMonitorService.setWifiInterface(iface || null);
      const [conn, sigHist] = await Promise.all([
        systemMonitorService.getWifiConnection(iface || undefined),
        systemMonitorService.getWifiSignalHistory(get().signalRangeSecs),
      ]);
      set({ connection: conn, signalHistory: sigHist });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to switch Wi-Fi interface' });
    }
  },

  scanNow: async () => {
    set({ isScanning: true, error: null });
    try {
      const iface = get().selectedInterface || undefined;
      const res = await systemMonitorService.scanWifiNetworks(iface, true);
      const [channels, bands, history, conn, caps] = await Promise.all([
        systemMonitorService.getWifiChannelAnalysis(),
        systemMonitorService.getWifiBandStatistics(),
        systemMonitorService.getWifiHistory(get().historyPeriod),
        systemMonitorService.getWifiConnection(iface),
        systemMonitorService.getWifiCapabilities(true),
      ]);
      set({
        scanStatus: res.status,
        networks: res.networks,
        isScanning: false,
        channelAnalysis: channels,
        bandStatistics: bands,
        history,
        connection: conn,
        capabilities: caps,
      });

      const selId = get().selectedNetworkId;
      if (selId) {
        const details = await systemMonitorService.getWifiNetworkDetails(selId).catch(() => null);
        if (details) set({ selectedNetworkDetails: details });
      }
    } catch (err: any) {
      set({
        isScanning: false,
        error: err?.message || 'Wi-Fi scan failed',
      });
    }
  },

  stopScan: async () => {
    try {
      const st = await systemMonitorService.stopWifiScan();
      set({ scanStatus: st, isScanning: st.scanning });
    } catch {
      set({ isScanning: false });
    }
  },

  setAutoScanConfig: async (enabled, intervalSecs) => {
    try {
      const st = await systemMonitorService.setWifiAutoScanConfig(enabled, intervalSecs);
      set({ scanStatus: st });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update auto-scan setting' });
    }
  },

  selectNetwork: async (id) => {
    if (!id) {
      set({ selectedNetworkId: null, selectedNetworkDetails: null });
      return;
    }
    set({ selectedNetworkId: id, isLoadingDetails: true });
    try {
      const details = await systemMonitorService.getWifiNetworkDetails(id);
      set({ selectedNetworkDetails: details, isLoadingDetails: false });
    } catch {
      set({ isLoadingDetails: false });
    }
  },

  setSignalRangeSecs: async (range) => {
    set({ signalRangeSecs: range });
    try {
      const sigHist = await systemMonitorService.getWifiSignalHistory(range);
      set({ signalHistory: sigHist });
    } catch {
      // non-fatal
    }
  },

  setSignalUnitMode: (mode) => set({ signalUnitMode: mode }),

  setHistoryPeriod: async (period) => {
    set({ historyPeriod: period });
    try {
      const history = await systemMonitorService.getWifiHistory(period);
      set({ history });
    } catch {
      // non-fatal
    }
  },

  setRetentionDays: async (days) => {
    try {
      await systemMonitorService.setWifiRetentionDays(days);
      const history = await systemMonitorService.getWifiHistory(get().historyPeriod);
      set({ history });
    } catch {
      // non-fatal
    }
  },

  clearHistory: async () => {
    try {
      const history = await systemMonitorService.clearWifiHistory();
      set({ history });
    } catch {
      // non-fatal
    }
  },

  setSearchQuery: (q) => set({ searchQuery: q }),
  setBandFilter: (b) => set({ bandFilter: b }),
  setSecurityFilter: (s) => set({ securityFilter: s }),

  setSort: (field) => {
    const { sortField, sortOrder } = get();
    if (sortField === field) {
      set({ sortOrder: sortOrder === 'desc' ? 'asc' : 'desc' });
    } else {
      set({
        sortField: field,
        sortOrder: field === 'ssid' || field === 'security' || field === 'band' ? 'asc' : 'desc',
      });
    }
  },

  applyConnectionUpdate: (conn) => set({ connection: conn }),

  applySignalSample: (sig) => {
    const cur = get().signalHistory;
    if (!cur) return;
    const prevPoints = cur.points || [];
    const last = prevPoints[prevPoints.length - 1];
    if (last && last.timestampMs === sig.timestampMs) return;
    const cutoff = sig.timestampMs - cur.rangeSecs * 1000;
    const nextPoints = [...prevPoints, sig].filter((p) => p.timestampMs >= cutoff);
    set({
      signalHistory: {
        ...cur,
        current: sig,
        points: nextPoints,
      },
    });
  },

  applyScanStarted: (status) => set({ scanStatus: status, isScanning: true }),

  applyScanCompleted: (payload) => {
    if ('networks' in payload) {
      set({
        scanStatus: payload.status,
        networks: payload.networks,
        isScanning: false,
      });
      void (async () => {
        const [channels, bands, history] = await Promise.all([
          systemMonitorService.getWifiChannelAnalysis().catch(() => null),
          systemMonitorService.getWifiBandStatistics().catch(() => null),
          systemMonitorService.getWifiHistory(get().historyPeriod).catch(() => null),
        ]);
        set((st) => ({
          channelAnalysis: channels ?? st.channelAnalysis,
          bandStatistics: bands ?? st.bandStatistics,
          history: history ?? st.history,
        }));
      })();
    } else {
      set({ scanStatus: payload, isScanning: payload.scanning });
    }
  },

  applyScanError: (err) =>
    set((st) => ({
      isScanning: false,
      scanStatus: st.scanStatus ? { ...st.scanStatus, scanning: false, lastError: err } : st.scanStatus,
    })),

  applyNetworksUpdated: (nets) => set({ networks: nets }),
}));
