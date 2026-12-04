import { create } from 'zustand';
import {
  BandwidthUnit,
  NetworkConnection,
  NetworkHistoryResponse,
  NetworkInterfaceDetails,
  NetworkStreamPayload,
  NetworkTimePeriod,
  NetworkTrafficOverview,
  ProcessNetworkDetails,
  ProcessNetworkUsage,
  TrackingTotalPeriod,
} from '../types/network';
import { systemMonitorService } from '../services/systemMonitor';

interface NetworkStoreState {
  overview: NetworkTrafficOverview | null;
  processes: ProcessNetworkUsage[];
  connections: NetworkConnection[];
  history: NetworkHistoryResponse | null;
  selectedInterface: string;
  includeVirtual: boolean;
  selectedPeriod: NetworkTimePeriod;
  analyticsPeriod: NetworkTimePeriod;
  trackingPeriod: TrackingTotalPeriod;
  bandwidthUnit: BandwidthUnit;
  monitorIntervalMs: number;
  autoRefresh: boolean;
  selectedPid: number | null;
  selectedAppDetails: ProcessNetworkDetails | null;
  inspectedInterfaceName: string | null;
  selectedInterfaceDetails: NetworkInterfaceDetails | null;
  interfaceDetailsPeriod: NetworkTimePeriod;
  isLoading: boolean;
  isRefreshingProcesses: boolean;
  isRefreshingConnections: boolean;
  isLoadingDetails: boolean;
  isLoadingInterfaceDetails: boolean;
  error: string | null;
  lastUpdated: number;

  setSelectedInterface: (iface: string) => Promise<void>;
  setIncludeVirtual: (include: boolean) => Promise<void>;
  setSelectedPeriod: (period: NetworkTimePeriod) => Promise<void>;
  setAnalyticsPeriod: (period: NetworkTimePeriod) => Promise<void>;
  setTrackingPeriod: (period: TrackingTotalPeriod) => void;
  setBandwidthUnit: (unit: BandwidthUnit) => void;
  setMonitorIntervalMs: (ms: number) => Promise<void>;
  setAutoRefresh: (enabled: boolean) => Promise<void>;
  selectApplication: (pid: number | null) => Promise<void>;
  inspectInterface: (interfaceName: string | null) => Promise<void>;
  setInterfaceDetailsPeriod: (period: NetworkTimePeriod) => Promise<void>;
  applyStreamPayload: (payload: NetworkStreamPayload) => void;
  refreshAll: () => Promise<void>;
  refreshProcesses: () => Promise<void>;
  refreshConnections: () => Promise<void>;
  refreshHistory: () => Promise<void>;
  refreshSelectedAppDetails: () => Promise<void>;
  refreshSelectedInterfaceDetails: () => Promise<void>;
}

let inFlightAll = false;
let inFlightProcs = false;
let inFlightConns = false;
let inFlightHistory = false;

export const useNetworkStore = create<NetworkStoreState>((set, get) => ({
  overview: null,
  processes: [],
  connections: [],
  history: null,
  selectedInterface: 'all',
  includeVirtual: true,
  selectedPeriod: '5m',
  analyticsPeriod: '1h',
  trackingPeriod: 'session',
  bandwidthUnit: 'KB/s',
  monitorIntervalMs: 1000,
  autoRefresh: true,
  selectedPid: null,
  selectedAppDetails: null,
  inspectedInterfaceName: null,
  selectedInterfaceDetails: null,
  interfaceDetailsPeriod: '5m',
  isLoading: true,
  isRefreshingProcesses: false,
  isRefreshingConnections: false,
  isLoadingDetails: false,
  isLoadingInterfaceDetails: false,
  error: null,
  lastUpdated: 0,

  setSelectedInterface: async (iface) => {
    set({ selectedInterface: iface });
    try {
      const confirmed = await systemMonitorService.setNetworkInterface(iface);
      set({ selectedInterface: confirmed });
      await get().refreshAll();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to switch network interface' });
    }
  },

  setIncludeVirtual: async (include) => {
    set({ includeVirtual: include });
    try {
      const confirmed = await systemMonitorService.setIncludeVirtualInterfaces(include);
      set({ includeVirtual: confirmed });
      await get().refreshAll();
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to toggle virtual interface visibility',
      });
    }
  },

  setSelectedPeriod: async (period) => {
    set({ selectedPeriod: period });
    await get().refreshHistory();
  },

  setAnalyticsPeriod: async (period) => {
    set({ analyticsPeriod: period, selectedPeriod: period });
    await get().refreshHistory();
  },

  setTrackingPeriod: (period) => set({ trackingPeriod: period }),

  setBandwidthUnit: (unit) => set({ bandwidthUnit: unit }),

  setMonitorIntervalMs: async (ms) => {
    const clamped = Math.max(500, Math.min(10000, ms));
    set({ monitorIntervalMs: clamped });
    await systemMonitorService.setNetworkMonitoringActive(get().autoRefresh, clamped);
  },

  setAutoRefresh: async (enabled) => {
    set({ autoRefresh: enabled });
    await systemMonitorService.setNetworkMonitoringActive(enabled, get().monitorIntervalMs);
  },

  selectApplication: async (pid) => {
    if (pid === null) {
      set({ selectedPid: null, selectedAppDetails: null, isLoadingDetails: false });
      return;
    }
    set({
      selectedPid: pid,
      inspectedInterfaceName: null,
      selectedInterfaceDetails: null,
      isLoadingDetails: true,
    });
    try {
      const details = await systemMonitorService.getProcessNetworkDetails(pid);
      if (get().selectedPid === pid) {
        set({ selectedAppDetails: details, isLoadingDetails: false });
      }
    } catch (err) {
      set({
        isLoadingDetails: false,
        error: err instanceof Error ? err.message : 'Failed to load application network details',
      });
    }
  },

  inspectInterface: async (interfaceName) => {
    if (!interfaceName) {
      set({
        inspectedInterfaceName: null,
        selectedInterfaceDetails: null,
        isLoadingInterfaceDetails: false,
      });
      return;
    }
    set({
      inspectedInterfaceName: interfaceName,
      selectedPid: null,
      selectedAppDetails: null,
      isLoadingInterfaceDetails: true,
    });
    try {
      const details = await systemMonitorService.getNetworkInterfaceDetails(
        interfaceName,
        get().interfaceDetailsPeriod
      );
      if (get().inspectedInterfaceName === interfaceName) {
        set({ selectedInterfaceDetails: details, isLoadingInterfaceDetails: false });
      }
    } catch (err) {
      set({
        isLoadingInterfaceDetails: false,
        error: err instanceof Error ? err.message : 'Failed to load interface details',
      });
    }
  },

  setInterfaceDetailsPeriod: async (period) => {
    set({ interfaceDetailsPeriod: period });
    await get().refreshSelectedInterfaceDetails();
  },

  applyStreamPayload: (payload) => {
    const {
      selectedPid,
      selectedAppDetails,
      inspectedInterfaceName,
      selectedInterfaceDetails,
      history,
      selectedPeriod,
    } = get();
    let nextDetails = selectedAppDetails;

    if (selectedPid !== null) {
      const matchedUsage = payload.processes.find((p) => p.pid === selectedPid);
      const matchedConns = payload.connections.filter((c) => c.pid === selectedPid);
      if (matchedUsage) {
        const prevHist = nextDetails?.history || [];
        const point = {
          timestamp: payload.overview.timestamp,
          timeLabel: new Date(payload.overview.timestamp).toLocaleTimeString([], {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          downloadBytesSec: matchedUsage.downloadSpeedBytesSec ?? 0,
          uploadBytesSec: matchedUsage.uploadSpeedBytesSec ?? 0,
          peakDownloadBytesSec: matchedUsage.downloadSpeedBytesSec ?? 0,
          peakUploadBytesSec: matchedUsage.uploadSpeedBytesSec ?? 0,
          downloadedDeltaBytes: 0,
          uploadedDeltaBytes: 0,
          activeConnections: matchedUsage.activeConnections,
        };
        const remoteAddresses = Array.from(
          new Set(
            matchedConns
              .map((c) => c.remoteAddress)
              .filter((a) => a && a !== '*' && a !== '0.0.0.0' && a !== '::')
          )
        ).sort();
        const remotePorts = Array.from(
          new Set(
            matchedConns
              .map((c) => c.remotePort)
              .filter((p): p is number => typeof p === 'number' && p > 0)
          )
        ).sort((a, b) => a - b);

        nextDetails = {
          ...nextDetails,
          usage: matchedUsage,
          connections: matchedConns,
          history: [...prevHist, point].slice(-180),
          capabilities: payload.overview.capabilities,
          terminated: false,
          cumulativeReceivedBytes: matchedUsage.isMeasured
            ? matchedUsage.totalDownloadedBytes
            : nextDetails?.cumulativeReceivedBytes ?? null,
          cumulativeTransmittedBytes: matchedUsage.isMeasured
            ? matchedUsage.totalUploadedBytes
            : nextDetails?.cumulativeTransmittedBytes ?? null,
          remoteAddresses,
          remotePorts,
        };
      } else if (nextDetails) {
        nextDetails = {
          ...nextDetails,
          terminated: true,
          connections: [],
          usage: {
            ...nextDetails.usage,
            status: 'terminated',
            activeConnections: 0,
            totalSockets: 0,
            downloadSpeedBytesSec: nextDetails.usage.isMeasured ? 0 : null,
            uploadSpeedBytesSec: nextDetails.usage.isMeasured ? 0 : null,
            combinedSpeedBytesSec: nextDetails.usage.isMeasured ? 0 : null,
          },
        };
      }
    }

    let nextIfaceDetails = selectedInterfaceDetails;
    if (inspectedInterfaceName !== null) {
      const matchedIface = payload.overview.interfaces.find(
        (i) => i.name === inspectedInterfaceName
      );
      if (matchedIface && selectedInterfaceDetails) {
        const prevHist = selectedInterfaceDetails.history || [];
        const point = {
          timestamp: payload.overview.timestamp,
          timeLabel: new Date(payload.overview.timestamp).toLocaleTimeString([], {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          downloadBytesSec: matchedIface.rxSpeedBytesSec,
          uploadBytesSec: matchedIface.txSpeedBytesSec,
          peakDownloadBytesSec: matchedIface.rxSpeedBytesSec,
          peakUploadBytesSec: matchedIface.txSpeedBytesSec,
          downloadedDeltaBytes: 0,
          uploadedDeltaBytes: 0,
          activeConnections: payload.overview.activeConnectionsCount,
        };
        nextIfaceDetails = {
          ...selectedInterfaceDetails,
          interface: matchedIface,
          isPrimary: matchedIface.name === payload.overview.activeInterface,
          statistics: {
            ...selectedInterfaceDetails.statistics,
            totalBytesRx: matchedIface.rxBytesTotal,
            totalBytesTx: matchedIface.txBytesTotal,
            totalPacketsRx: matchedIface.rxPackets ?? null,
            totalPacketsTx: matchedIface.txPackets ?? null,
            rxErrors: matchedIface.rxErrors ?? null,
            txErrors: matchedIface.txErrors ?? null,
            rxDropped: matchedIface.rxDropped ?? null,
            txDropped: matchedIface.txDropped ?? null,
            packetLossPercent: matchedIface.packetLossPercent,
            currentDownloadSpeedBytesSec: matchedIface.rxSpeedBytesSec,
            currentUploadSpeedBytesSec: matchedIface.txSpeedBytesSec,
            peakDownloadSpeedBytesSec: Math.max(
              selectedInterfaceDetails.statistics.peakDownloadSpeedBytesSec,
              matchedIface.rxSpeedBytesSec
            ),
            peakUploadSpeedBytesSec: Math.max(
              selectedInterfaceDetails.statistics.peakUploadSpeedBytesSec,
              matchedIface.txSpeedBytesSec
            ),
            timestamp: payload.overview.timestamp,
          },
          history: [...prevHist, point].slice(-300),
        };
      }
    }

    let nextHistory = history;
    if (
      history &&
      ['1m', '5m', '15m', '30m', '1h'].includes(selectedPeriod) &&
      history.interfaceName === payload.overview.selectedInterface
    ) {
      const livePoint = {
        timestamp: payload.overview.timestamp,
        timeLabel: new Date(payload.overview.timestamp).toLocaleTimeString([], {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        downloadBytesSec: payload.overview.downloadSpeedBytesSec,
        uploadBytesSec: payload.overview.uploadSpeedBytesSec,
        peakDownloadBytesSec: Math.max(
          payload.overview.downloadSpeedBytesSec,
          payload.overview.peakDownloadBytesSec
        ),
        peakUploadBytesSec: Math.max(
          payload.overview.uploadSpeedBytesSec,
          payload.overview.peakUploadBytesSec
        ),
        downloadedDeltaBytes: 0,
        uploadedDeltaBytes: 0,
        activeConnections: payload.overview.activeConnectionsCount,
      };
      const maxPts =
        selectedPeriod === '1m'
          ? 60
          : selectedPeriod === '5m'
          ? 300
          : selectedPeriod === '15m'
          ? 900
          : selectedPeriod === '30m'
          ? 1800
          : 3600;
      const lastPt = history.points[history.points.length - 1];
      const nextPoints =
        lastPt && lastPt.timestamp === livePoint.timestamp
          ? [...history.points.slice(0, -1), livePoint]
          : [...history.points, livePoint].slice(-maxPts);
      nextHistory = {
        ...history,
        points: nextPoints,
        peakDownloadBytesSec: Math.max(
          history.peakDownloadBytesSec,
          payload.overview.downloadSpeedBytesSec
        ),
        peakUploadBytesSec: Math.max(
          history.peakUploadBytesSec,
          payload.overview.uploadSpeedBytesSec
        ),
      };
    }

    set({
      overview: payload.overview,
      selectedInterface: payload.overview.selectedInterface,
      includeVirtual: payload.overview.includeVirtual ?? get().includeVirtual,
      processes: payload.processes,
      connections: payload.connections,
      history: nextHistory,
      selectedAppDetails: nextDetails,
      selectedInterfaceDetails: nextIfaceDetails,
      isLoading: false,
      error: null,
      lastUpdated: Date.now(),
    });
  },

  refreshAll: async () => {
    if (inFlightAll) return;
    inFlightAll = true;
    try {
      const period = get().selectedPeriod;
      const iface = get().selectedInterface;
      const [overview, processes, connections, history] = await Promise.all([
        systemMonitorService.getNetworkOverview(),
        systemMonitorService.getNetworkProcesses(),
        systemMonitorService.getNetworkConnections(),
        systemMonitorService.getNetworkHistory(period, iface),
      ]);

      const {
        selectedPid,
        selectedAppDetails,
        inspectedInterfaceName,
        selectedInterfaceDetails,
        interfaceDetailsPeriod,
      } = get();
      let nextDetails = selectedAppDetails;
      if (selectedPid !== null) {
        const fresh = await systemMonitorService.getProcessNetworkDetails(selectedPid);
        if (fresh) nextDetails = fresh;
      }

      let nextIfaceDetails = selectedInterfaceDetails;
      if (inspectedInterfaceName !== null) {
        const freshIface = await systemMonitorService.getNetworkInterfaceDetails(
          inspectedInterfaceName,
          interfaceDetailsPeriod
        );
        if (freshIface) nextIfaceDetails = freshIface;
      }

      set({
        overview,
        selectedInterface: overview.selectedInterface,
        includeVirtual: overview.includeVirtual ?? get().includeVirtual,
        processes,
        connections,
        history,
        selectedAppDetails: nextDetails,
        selectedInterfaceDetails: nextIfaceDetails,
        isLoading: false,
        error: null,
        lastUpdated: Date.now(),
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Unable to query host network telemetry',
      });
    } finally {
      inFlightAll = false;
    }
  },

  refreshProcesses: async () => {
    if (inFlightProcs) return;
    inFlightProcs = true;
    set({ isRefreshingProcesses: true });
    try {
      const processes = await systemMonitorService.getNetworkProcesses();
      set({ processes, isRefreshingProcesses: false, lastUpdated: Date.now() });
    } catch (err) {
      set({
        isRefreshingProcesses: false,
        error: err instanceof Error ? err.message : 'Failed to refresh process network table',
      });
    } finally {
      inFlightProcs = false;
    }
  },

  refreshConnections: async () => {
    if (inFlightConns) return;
    inFlightConns = true;
    set({ isRefreshingConnections: true });
    try {
      const connections = await systemMonitorService.getNetworkConnections();
      set({ connections, isRefreshingConnections: false, lastUpdated: Date.now() });
    } catch (err) {
      set({
        isRefreshingConnections: false,
        error: err instanceof Error ? err.message : 'Failed to refresh connections table',
      });
    } finally {
      inFlightConns = false;
    }
  },

  refreshHistory: async () => {
    if (inFlightHistory) return;
    inFlightHistory = true;
    try {
      const history = await systemMonitorService.getNetworkHistory(
        get().selectedPeriod,
        get().selectedInterface
      );
      set({ history });
    } catch {
      // non-fatal
    } finally {
      inFlightHistory = false;
    }
  },

  refreshSelectedAppDetails: async () => {
    const pid = get().selectedPid;
    if (pid === null) return;
    set({ isLoadingDetails: true });
    try {
      const details = await systemMonitorService.getProcessNetworkDetails(pid);
      if (get().selectedPid === pid) {
        set({ selectedAppDetails: details, isLoadingDetails: false });
      }
    } catch {
      set({ isLoadingDetails: false });
    }
  },

  refreshSelectedInterfaceDetails: async () => {
    const ifaceName = get().inspectedInterfaceName;
    if (!ifaceName) return;
    set({ isLoadingInterfaceDetails: true });
    try {
      const details = await systemMonitorService.getNetworkInterfaceDetails(
        ifaceName,
        get().interfaceDetailsPeriod
      );
      if (get().inspectedInterfaceName === ifaceName) {
        set({ selectedInterfaceDetails: details, isLoadingInterfaceDetails: false });
      }
    } catch {
      set({ isLoadingInterfaceDetails: false });
    }
  },
}));
