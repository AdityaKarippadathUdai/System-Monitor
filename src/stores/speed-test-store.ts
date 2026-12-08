import { create } from 'zustand';
import {
  LatencyMeasurement,
  LatencyMethod,
  NetworkMonitoringSettings,
  NetworkQualityDashboard,
  NetworkQualityHistory,
  NetworkStabilityStatus,
  NewSpeedTestServerInput,
  PacketLossMeasurement,
  PacketLossSessionConfig,
  QualityNotificationDispatch,
  SpeedTestConfig,
  SpeedTestExportResult,
  SpeedTestProgress,
  SpeedTestResult,
} from '../types/speed-test';
import { systemMonitorService } from '../services/systemMonitor';

export type LatencyTimeWindow = '1m' | '5m' | '15m' | '30m' | '1h';
export type QualityHistoryPeriod = '24h' | '7d' | '30d' | '90d';

const DEFAULT_SPEED_TEST_CONFIG: SpeedTestConfig = {
  serverId: null,
  autoSelectServer: true,
  runDownload: true,
  runUpload: true,
  downloadDurationSecs: 8,
  uploadDurationSecs: 6,
  maxTransferBytes: 256 * 1024 * 1024,
  timeoutSecs: 20,
  idleLatencySamples: 5,
  probeMethod: 'tcp',
};

interface SpeedTestStoreState {
  dashboard: NetworkQualityDashboard | null;
  history: NetworkQualityHistory | null;
  historyPeriod: QualityHistoryPeriod;
  latencyWindow: LatencyTimeWindow;
  selectedTargetId: string | null;
  config: SpeedTestConfig;
  bandwidthWarningConfirmed: boolean;
  lastAdhocSample: LatencyMeasurement | null;
  isLoading: boolean;
  isTesting: boolean;
  isProbing: boolean;
  isBusy: boolean;
  error: string | null;
  lastExportResult: SpeedTestExportResult | null;

  initialize: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  refreshProgress: () => Promise<void>;
  refreshHistory: (period?: QualityHistoryPeriod) => Promise<void>;
  setLatencyWindow: (win: LatencyTimeWindow) => Promise<void>;
  setSelectedTargetId: (targetId: string | null) => Promise<void>;
  setHistoryPeriod: (period: QualityHistoryPeriod) => Promise<void>;
  updateTestConfig: (patch: Partial<SpeedTestConfig>) => void;
  acknowledgeBandwidthWarning: (persist?: boolean) => Promise<void>;

  startSpeedTest: () => Promise<void>;
  cancelSpeedTest: () => Promise<void>;
  refreshServers: () => Promise<void>;
  addServer: (input: NewSpeedTestServerInput) => Promise<boolean>;
  removeServer: (serverId: string) => Promise<void>;
  selectServer: (serverId: string) => Promise<void>;

  measureLatencyNow: (
    host: string,
    port?: number | null,
    method?: LatencyMethod,
    httpUrl?: string | null
  ) => Promise<LatencyMeasurement | null>;
  startPacketLoss: (cfg: PacketLossSessionConfig) => Promise<void>;
  stopPacketLoss: () => Promise<void>;
  refreshPacketLossStatus: () => Promise<void>;
  updateSettings: (settings: NetworkMonitoringSettings) => Promise<void>;
  clearHistory: () => Promise<void>;
  exportHistory: (format: 'csv' | 'json', filePath?: string) => Promise<void>;

  // Tauri stream / event handlers
  applyProgressUpdate: (progress: SpeedTestProgress) => void;
  applyCompletedResult: (result: SpeedTestResult) => void;
  applyErrorMessage: (err: string) => void;
  applyLatencySample: (sample: LatencyMeasurement) => void;
  applyStabilityUpdate: (stability: NetworkStabilityStatus) => void;
  applyPacketLossUpdate: (packetLoss: PacketLossMeasurement) => void;
  handleNotificationDispatch: (notif: QualityNotificationDispatch) => void;
  setError: (err: string | null) => void;
}

export const useSpeedTestStore = create<SpeedTestStoreState>((set, get) => ({
  dashboard: null,
  history: null,
  historyPeriod: '24h',
  latencyWindow: '15m',
  selectedTargetId: null,
  config: DEFAULT_SPEED_TEST_CONFIG,
  bandwidthWarningConfirmed: false,
  lastAdhocSample: null,
  isLoading: false,
  isTesting: false,
  isProbing: false,
  isBusy: false,
  error: null,
  lastExportResult: null,

  initialize: async () => {
    set({ isLoading: true, error: null });
    try {
      const [dashboard, history] = await Promise.all([
        systemMonitorService.getNetworkQualityDashboard(get().latencyWindow),
        systemMonitorService.getNetworkQualityHistory(get().historyPeriod),
      ]);
      set({
        dashboard,
        history,
        isTesting: Boolean(dashboard.progress?.isRunning),
        bandwidthWarningConfirmed: Boolean(dashboard.settings?.bandwidthWarningAcknowledged),
        config: {
          ...get().config,
          serverId: dashboard.selectedServerId ?? get().config.serverId,
        },
        isLoading: false,
      });
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to load network speed & quality diagnostics.',
      });
    }
  },

  refreshDashboard: async () => {
    try {
      const { latencyWindow, selectedTargetId } = get();
      const [dashboard, latencyStats, jitter] = await Promise.all([
        systemMonitorService.getNetworkQualityDashboard(latencyWindow),
        selectedTargetId
          ? systemMonitorService.getLatencyStatistics(latencyWindow, selectedTargetId)
          : Promise.resolve(null),
        selectedTargetId
          ? systemMonitorService.getJitterMetrics(latencyWindow, selectedTargetId)
          : Promise.resolve(null),
      ]);
      const merged: NetworkQualityDashboard = {
        ...dashboard,
        latencyStats: latencyStats || dashboard.latencyStats,
        jitter: jitter || dashboard.jitter,
      };
      set({
        dashboard: merged,
        isTesting: Boolean(dashboard.progress?.isRunning),
        bandwidthWarningConfirmed:
          get().bandwidthWarningConfirmed || Boolean(dashboard.settings?.bandwidthWarningAcknowledged),
        error: null,
      });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to refresh network quality telemetry.' });
    }
  },

  refreshProgress: async () => {
    try {
      const progress = await systemMonitorService.getSpeedTestProgress();
      const prevDash = get().dashboard;
      if (prevDash) {
        set({
          dashboard: { ...prevDash, progress },
          isTesting: Boolean(progress.isRunning),
        });
      } else {
        set({ isTesting: Boolean(progress.isRunning) });
      }
      if (!progress.isRunning && get().isTesting) {
        await get().refreshDashboard();
        await get().refreshHistory();
      }
    } catch {
      // ignore transient polling failure
    }
  },

  refreshHistory: async (period) => {
    const p = period ?? get().historyPeriod;
    try {
      const history = await systemMonitorService.getNetworkQualityHistory(p);
      set({ history, historyPeriod: p });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load network quality history.' });
    }
  },

  setLatencyWindow: async (win) => {
    set({ latencyWindow: win });
    try {
      const [latencyStats, jitter] = await Promise.all([
        systemMonitorService.getLatencyStatistics(win, get().selectedTargetId),
        systemMonitorService.getJitterMetrics(win, get().selectedTargetId),
      ]);
      const prevDash = get().dashboard;
      if (prevDash) {
        set({
          dashboard: {
            ...prevDash,
            latencyStats,
            jitter,
          },
        });
      }
    } catch (err: any) {
      set({ error: err?.message || 'Failed to update latency window.' });
    }
  },

  setSelectedTargetId: async (targetId) => {
    set({ selectedTargetId: targetId });
    try {
      const win = get().latencyWindow;
      const [latencyStats, jitter] = await Promise.all([
        systemMonitorService.getLatencyStatistics(win, targetId),
        systemMonitorService.getJitterMetrics(win, targetId),
      ]);
      const prevDash = get().dashboard;
      if (prevDash) {
        set({
          dashboard: {
            ...prevDash,
            latencyStats,
            jitter,
          },
        });
      }
    } catch (err: any) {
      set({ error: err?.message || 'Failed to filter target latency statistics.' });
    }
  },

  setHistoryPeriod: async (period) => {
    set({ historyPeriod: period });
    await get().refreshHistory(period);
  },

  updateTestConfig: (patch) => {
    set((state) => ({
      config: { ...state.config, ...patch },
    }));
  },

  acknowledgeBandwidthWarning: async (persist = true) => {
    set({ bandwidthWarningConfirmed: true });
    const dash = get().dashboard;
    if (persist && dash?.settings && !dash.settings.bandwidthWarningAcknowledged) {
      try {
        const updated = await systemMonitorService.updateNetworkQualitySettings({
          ...dash.settings,
          bandwidthWarningAcknowledged: true,
        });
        set((state) => ({
          dashboard: state.dashboard ? { ...state.dashboard, settings: updated } : state.dashboard,
        }));
      } catch {
        // non-blocking
      }
    }
  },

  startSpeedTest: async () => {
    const cfg = get().config;
    if (!cfg.runDownload && !cfg.runUpload) {
      set({ error: 'Select at least Download or Upload test direction.' });
      return;
    }
    set({ isTesting: true, error: null });
    try {
      const result = await systemMonitorService.startNetworkSpeedTest(cfg);
      await get().refreshDashboard();
      await get().refreshHistory();
      set((state) => ({
        isTesting: false,
        dashboard: state.dashboard
          ? { ...state.dashboard, latestSpeedTest: result }
          : state.dashboard,
      }));
    } catch (err: any) {
      set({
        isTesting: false,
        error: err?.message || 'Speed test execution failed.',
      });
      await get().refreshDashboard();
    }
  },

  cancelSpeedTest: async () => {
    try {
      const progress = await systemMonitorService.cancelNetworkSpeedTest();
      set((state) => ({
        isTesting: Boolean(progress.isRunning),
        dashboard: state.dashboard ? { ...state.dashboard, progress } : state.dashboard,
      }));
    } catch (err: any) {
      set({ error: err?.message || 'Failed to cancel active speed test.' });
    }
  },

  refreshServers: async () => {
    set({ isBusy: true, error: null });
    try {
      const servers = await systemMonitorService.refreshSpeedTestServers();
      set((state) => ({
        isBusy: false,
        dashboard: state.dashboard ? { ...state.dashboard, servers } : state.dashboard,
      }));
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to probe speed test servers.',
      });
    }
  },

  addServer: async (input) => {
    set({ isBusy: true, error: null });
    try {
      const servers = await systemMonitorService.addSpeedTestServer(input);
      const newest = servers[servers.length - 1];
      set((state) => ({
        isBusy: false,
        config: newest
          ? { ...state.config, serverId: newest.id, autoSelectServer: false }
          : state.config,
        dashboard: state.dashboard
          ? {
              ...state.dashboard,
              servers,
              selectedServerId: newest?.id ?? state.dashboard.selectedServerId,
            }
          : state.dashboard,
      }));
      return true;
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to add custom speed test server.',
      });
      return false;
    }
  },

  removeServer: async (serverId) => {
    set({ isBusy: true, error: null });
    try {
      const servers = await systemMonitorService.removeSpeedTestServer(serverId);
      set((state) => ({
        isBusy: false,
        config:
          state.config.serverId === serverId
            ? { ...state.config, serverId: null, autoSelectServer: true }
            : state.config,
        dashboard: state.dashboard ? { ...state.dashboard, servers } : state.dashboard,
      }));
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to remove speed test server.',
      });
    }
  },

  selectServer: async (serverId) => {
    set({ isBusy: true, error: null });
    try {
      const selected = await systemMonitorService.selectSpeedTestServer(serverId);
      set((state) => ({
        isBusy: false,
        config: { ...state.config, serverId: selected.id, autoSelectServer: false },
      }));
      await get().refreshDashboard();
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to select speed test server.',
      });
    }
  },

  measureLatencyNow: async (host, port = null, method = 'tcp', httpUrl = null) => {
    set({ isProbing: true, error: null });
    try {
      const sample = await systemMonitorService.measureLatencyNow(host, port, method, httpUrl);
      set({ lastAdhocSample: sample, isProbing: false });
      await get().refreshDashboard();
      await get().refreshHistory();
      return sample;
    } catch (err: any) {
      set({
        isProbing: false,
        error: err?.message || 'Ad-hoc latency measurement failed.',
      });
      return null;
    }
  },

  startPacketLoss: async (cfg) => {
    set({ isBusy: true, error: null });
    try {
      const pktLoss = await systemMonitorService.startPacketLossMonitor(cfg);
      set((state) => ({
        isBusy: false,
        dashboard: state.dashboard
          ? { ...state.dashboard, packetLoss: pktLoss }
          : state.dashboard,
      }));
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to start packet loss monitor.',
      });
    }
  },

  stopPacketLoss: async () => {
    set({ isBusy: true, error: null });
    try {
      const pktLoss = await systemMonitorService.stopPacketLossMonitor();
      set((state) => ({
        isBusy: false,
        dashboard: state.dashboard
          ? { ...state.dashboard, packetLoss: pktLoss }
          : state.dashboard,
      }));
      await get().refreshDashboard();
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to stop packet loss monitor.',
      });
    }
  },

  refreshPacketLossStatus: async () => {
    try {
      const pktLoss = await systemMonitorService.getPacketLossStatus();
      set((state) => ({
        dashboard: state.dashboard
          ? { ...state.dashboard, packetLoss: pktLoss }
          : state.dashboard,
      }));
    } catch {
      // ignore transient error
    }
  },

  updateSettings: async (settings) => {
    set({ isBusy: true, error: null });
    try {
      const saved = await systemMonitorService.updateNetworkQualitySettings(settings);
      set((state) => ({
        isBusy: false,
        bandwidthWarningConfirmed: Boolean(saved.bandwidthWarningAcknowledged),
        dashboard: state.dashboard ? { ...state.dashboard, settings: saved } : state.dashboard,
      }));
      await get().refreshDashboard();
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to update network quality settings.',
      });
    }
  },

  clearHistory: async () => {
    set({ isBusy: true, error: null });
    try {
      const history = await systemMonitorService.clearNetworkQualityHistory();
      set({ history, isBusy: false });
      await get().refreshDashboard();
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to clear network quality history.',
      });
    }
  },

  exportHistory: async (format, filePath) => {
    set({ isBusy: true, error: null });
    try {
      const res = await systemMonitorService.exportNetworkQualityHistory(format, filePath);
      set({ lastExportResult: res, isBusy: false });
      if (!res.success && res.error) {
        set({ error: res.error });
      }
    } catch (err: any) {
      set({
        isBusy: false,
        error: err?.message || 'Failed to export network quality history.',
      });
    }
  },

  applyProgressUpdate: (progress) => {
    set((state) => ({
      isTesting: Boolean(progress.isRunning),
      dashboard: state.dashboard ? { ...state.dashboard, progress } : state.dashboard,
    }));
  },

  applyCompletedResult: (result) => {
    set((state) => ({
      isTesting: false,
      dashboard: state.dashboard
        ? { ...state.dashboard, latestSpeedTest: result }
        : state.dashboard,
    }));
    void get().refreshDashboard();
    void get().refreshHistory();
  },

  applyErrorMessage: (err) => {
    set({ isTesting: false, error: err });
  },

  applyLatencySample: (sample) => {
    set((state) => {
      if (!state.dashboard) return state;
      const existingPoints = state.dashboard.latencyStats.points;
      const updatedPoints = [...existingPoints, sample].slice(-300);
      return {
        dashboard: {
          ...state.dashboard,
          latencyStats: {
            ...state.dashboard.latencyStats,
            currentMs: sample.rttMs ?? state.dashboard.latencyStats.currentMs,
            sampleCount: state.dashboard.latencyStats.sampleCount + 1,
            validCount:
              state.dashboard.latencyStats.validCount + (sample.success ? 1 : 0),
            failedCount:
              state.dashboard.latencyStats.failedCount + (sample.success ? 0 : 1),
            points: updatedPoints,
          },
        },
      };
    });
  },

  applyStabilityUpdate: (stability) => {
    set((state) => ({
      dashboard: state.dashboard ? { ...state.dashboard, stability } : state.dashboard,
    }));
  },

  applyPacketLossUpdate: (packetLoss) => {
    set((state) => ({
      dashboard: state.dashboard ? { ...state.dashboard, packetLoss } : state.dashboard,
    }));
  },

  handleNotificationDispatch: (notif) => {
    const enabled = get().dashboard?.settings.notifications.enabled;
    if (!enabled) return;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        try {
          new Notification(notif.title, { body: notif.body });
        } catch {
          // ignore desktop notification block in webview
        }
      }
    }
  },

  setError: (err) => set({ error: err }),
}));
