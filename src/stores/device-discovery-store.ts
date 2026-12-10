import { create } from 'zustand';
import {
  DeviceDetails,
  DeviceDiscoveryDashboard,
  DeviceDiscoveryProgress,
  DeviceDiscoverySettings,
  DeviceDiscoveryStatus,
  DeviceEvent,
  DeviceExportResult,
  DeviceExportScope,
  DeviceFilter,
  DeviceHistory,
  DeviceSortField,
  DeviceTimePeriod,
  DeviceUpdateInput,
  DiscoveryMethod,
  NetworkDevice,
  OuiImportResult,
} from '../types/devices';
import { systemMonitorService } from '../services/systemMonitor';

const DEFAULT_FILTER: DeviceFilter = {
  search: '',
  category: 'all',
  status: 'all',
  trustFilter: 'all',
  interfaceName: 'all',
  sortBy: 'ip',
  sortOrder: 'asc',
};

interface DeviceDiscoveryStoreState {
  dashboard: DeviceDiscoveryDashboard | null;
  history: DeviceHistory | null;
  selectedDeviceId: string | null;
  selectedDetails: DeviceDetails | null;
  selectedIds: string[];
  historyPeriod: DeviceTimePeriod;
  filter: DeviceFilter;
  selectedMethod: DiscoveryMethod;
  selectedInterface: string;
  isLoading: boolean;
  isScanning: boolean;
  isLoadingDetails: boolean;
  isProbingDevice: boolean;
  isBusy: boolean;
  error: string | null;
  lastExportResult: DeviceExportResult | null;
  lastOuiImportResult: OuiImportResult | null;

  initialize: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  loadHistory: (period?: DeviceTimePeriod, deviceId?: string | null) => Promise<void>;
  setHistoryPeriod: (period: DeviceTimePeriod) => Promise<void>;
  setSelectedInterface: (interfaceName: string) => Promise<void>;
  setSelectedMethod: (method: DiscoveryMethod) => void;
  setFilter: (patch: Partial<DeviceFilter>) => void;
  setSort: (field: DeviceSortField) => void;
  toggleSelectRow: (deviceId: string) => void;
  setSelectedIds: (ids: string[]) => void;

  startDiscovery: (customTcpPorts?: number[] | null) => Promise<void>;
  stopDiscovery: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  selectDevice: (deviceId: string | null) => Promise<void>;
  saveDeviceUpdate: (input: DeviceUpdateInput) => Promise<NetworkDevice | null>;
  probeDevice: (deviceId: string, includeTcpPorts?: boolean, tcpPorts?: number[] | null) => Promise<void>;
  updateSettings: (settings: DeviceDiscoverySettings) => Promise<void>;
  setAutoDiscovery: (enabled: boolean, intervalSecs?: number | null) => Promise<void>;
  clearHistory: () => Promise<void>;
  importOuiFile: (filePath: string) => Promise<OuiImportResult>;
  exportDevices: (format: 'csv' | 'json', scope: DeviceExportScope, filePath?: string) => Promise<void>;

  // Tauri event stream handlers
  applyDiscoveryStarted: (status: DeviceDiscoveryStatus) => void;
  applyDiscoveryProgress: (progress: DeviceDiscoveryProgress) => void;
  applyDiscoveryCompleted: (dashboard: DeviceDiscoveryDashboard) => void;
  applyDiscoveryError: (err: string) => void;
  applyDeviceDiscovered: (device: NetworkDevice) => void;
  applyDeviceUpdated: (device: NetworkDevice) => void;
  applyDeviceEvent: (event: DeviceEvent) => void;
  applyHistoryUpdated: (history: DeviceHistory) => void;
  setError: (err: string | null) => void;
}

export const useDeviceDiscoveryStore = create<DeviceDiscoveryStoreState>((set, get) => ({
  dashboard: null,
  history: null,
  selectedDeviceId: null,
  selectedDetails: null,
  selectedIds: [],
  historyPeriod: '24h',
  filter: DEFAULT_FILTER,
  selectedMethod: 'combined',
  selectedInterface: 'auto',
  isLoading: false,
  isScanning: false,
  isLoadingDetails: false,
  isProbingDevice: false,
  isBusy: false,
  error: null,
  lastExportResult: null,
  lastOuiImportResult: null,

  initialize: async () => {
    set({ isLoading: true, error: null });
    try {
      const [dashboard, history] = await Promise.all([
        systemMonitorService.getDeviceDiscoveryDashboard(),
        systemMonitorService.getDeviceDiscoveryHistory(get().historyPeriod),
      ]);
      set({
        dashboard,
        history,
        isScanning: Boolean(dashboard.status?.scanning),
        selectedMethod: dashboard.status?.selectedMethod || dashboard.settings?.defaultMethod || 'combined',
        selectedInterface: dashboard.status?.selectedInterface || 'auto',
        isLoading: false,
      });
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to initialize Network Device Discovery.',
      });
    }
  },

  refreshDashboard: async () => {
    try {
      const iface = get().selectedInterface;
      const dashboard = await systemMonitorService.getDeviceDiscoveryDashboard(
        iface && iface !== 'auto' ? iface : null
      );
      set({
        dashboard,
        isScanning: Boolean(dashboard.status?.scanning),
      });
      const selId = get().selectedDeviceId;
      if (selId) {
        const details = await systemMonitorService.getDeviceDetails(selId);
        if (details) {
          set({ selectedDetails: details });
        }
      }
    } catch (err: any) {
      set({ error: err?.message || 'Failed to refresh device discovery dashboard.' });
    }
  },

  refreshStatus: async () => {
    try {
      const status = await systemMonitorService.getDeviceDiscoveryStatus();
      set((state) => ({
        isScanning: Boolean(status.scanning),
        dashboard: state.dashboard ? { ...state.dashboard, status } : state.dashboard,
      }));
    } catch {
      // non-fatal status poll
    }
  },

  loadHistory: async (period, deviceId) => {
    const targetPeriod = period ?? get().historyPeriod;
    try {
      const history = await systemMonitorService.getDeviceDiscoveryHistory(targetPeriod, deviceId ?? null);
      set({ history, historyPeriod: targetPeriod });
    } catch (err: any) {
      set({ error: err?.message || 'Failed to load device discovery history.' });
    }
  },

  setHistoryPeriod: async (period) => {
    set({ historyPeriod: period });
    await get().loadHistory(period);
  },

  setSelectedInterface: async (interfaceName) => {
    set({ selectedInterface: interfaceName });
    try {
      await systemMonitorService.setDeviceDiscoveryInterface(interfaceName);
      await get().refreshDashboard();
    } catch (err: any) {
      set({ error: err?.message || 'Failed to set discovery interface.' });
    }
  },

  setSelectedMethod: (method) => set({ selectedMethod: method }),

  setFilter: (patch) =>
    set((state) => ({
      filter: { ...state.filter, ...patch },
    })),

  setSort: (field) =>
    set((state) => {
      const same = state.filter.sortBy === field;
      return {
        filter: {
          ...state.filter,
          sortBy: field,
          sortOrder: same ? (state.filter.sortOrder === 'asc' ? 'desc' : 'asc') : field === 'name' || field === 'ip' ? 'asc' : 'desc',
        },
      };
    }),

  toggleSelectRow: (deviceId) =>
    set((state) => {
      const exists = state.selectedIds.includes(deviceId);
      return {
        selectedIds: exists
          ? state.selectedIds.filter((id) => id !== deviceId)
          : [...state.selectedIds, deviceId],
      };
    }),

  setSelectedIds: (ids) => set({ selectedIds: ids }),

  startDiscovery: async (customTcpPorts) => {
    set({ isScanning: true, error: null });
    try {
      const { selectedInterface, selectedMethod } = get();
      const dashboard = await systemMonitorService.startDeviceDiscovery(
        selectedInterface || 'auto',
        selectedMethod,
        customTcpPorts ?? null
      );
      const history = await systemMonitorService.getDeviceDiscoveryHistory(get().historyPeriod);
      set({
        dashboard,
        history,
        isScanning: false,
      });
      const selId = get().selectedDeviceId;
      if (selId) {
        const details = await systemMonitorService.getDeviceDetails(selId);
        if (details) set({ selectedDetails: details });
      }
    } catch (err: any) {
      set({
        isScanning: false,
        error: err?.message || 'Device discovery scan failed.',
      });
    }
  },

  stopDiscovery: async () => {
    try {
      const status = await systemMonitorService.stopDeviceDiscovery();
      set((state) => ({
        isScanning: Boolean(status.scanning),
        dashboard: state.dashboard ? { ...state.dashboard, status } : state.dashboard,
      }));
    } catch (err: any) {
      set({ error: err?.message || 'Failed to cancel device discovery.' });
    }
  },

  refreshDevices: async () => {
    set({ isScanning: true, error: null });
    try {
      const dashboard = await systemMonitorService.refreshDiscoveredDevices(get().selectedInterface || 'auto');
      const history = await systemMonitorService.getDeviceDiscoveryHistory(get().historyPeriod);
      set({ dashboard, history, isScanning: false });
      const selId = get().selectedDeviceId;
      if (selId) {
        const details = await systemMonitorService.getDeviceDetails(selId);
        if (details) set({ selectedDetails: details });
      }
    } catch (err: any) {
      set({ isScanning: false, error: err?.message || 'Failed to refresh discovered devices.' });
    }
  },

  selectDevice: async (deviceId) => {
    if (!deviceId) {
      set({ selectedDeviceId: null, selectedDetails: null, isLoadingDetails: false });
      return;
    }
    set({ selectedDeviceId: deviceId, isLoadingDetails: true });
    try {
      const details = await systemMonitorService.getDeviceDetails(deviceId);
      set({ selectedDetails: details, isLoadingDetails: false });
    } catch (err: any) {
      set({
        isLoadingDetails: false,
        error: err?.message || 'Failed to load device details.',
      });
    }
  },

  saveDeviceUpdate: async (input) => {
    set({ isBusy: true, error: null });
    try {
      const updated = await systemMonitorService.updateDiscoveredDevice(input);
      get().applyDeviceUpdated(updated);
      await get().refreshDashboard();
      if (get().selectedDeviceId === updated.id) {
        const details = await systemMonitorService.getDeviceDetails(updated.id);
        set({ selectedDetails: details });
      }
      set({ isBusy: false });
      return updated;
    } catch (err: any) {
      set({ isBusy: false, error: err?.message || 'Failed to update device record.' });
      return null;
    }
  },

  probeDevice: async (deviceId, includeTcpPorts = false, tcpPorts = null) => {
    set({ isProbingDevice: true, error: null });
    try {
      const updated = await systemMonitorService.probeSingleDevice(deviceId, includeTcpPorts, tcpPorts);
      get().applyDeviceUpdated(updated);
      await get().refreshDashboard();
      if (get().selectedDeviceId === deviceId) {
        const details = await systemMonitorService.getDeviceDetails(deviceId);
        set({ selectedDetails: details });
      }
      set({ isProbingDevice: false });
    } catch (err: any) {
      set({ isProbingDevice: false, error: err?.message || 'Failed to probe device.' });
    }
  },

  updateSettings: async (settings) => {
    set({ isBusy: true, error: null });
    try {
      const saved = await systemMonitorService.updateDeviceDiscoverySettings(settings);
      set((state) => ({
        isBusy: false,
        selectedMethod: saved.defaultMethod,
        dashboard: state.dashboard
          ? {
              ...state.dashboard,
              settings: saved,
              status: {
                ...state.dashboard.status,
                autoDiscoveryEnabled: saved.autoDiscoveryEnabled,
                autoDiscoveryIntervalSecs: saved.autoDiscoveryIntervalSecs,
                selectedMethod: saved.defaultMethod,
              },
            }
          : state.dashboard,
      }));
      await get().refreshDashboard();
    } catch (err: any) {
      set({ isBusy: false, error: err?.message || 'Failed to update device discovery settings.' });
    }
  },

  setAutoDiscovery: async (enabled, intervalSecs) => {
    set({ isBusy: true, error: null });
    try {
      const saved = await systemMonitorService.setAutoDiscoveryConfig(enabled, intervalSecs ?? null);
      set((state) => ({
        isBusy: false,
        dashboard: state.dashboard
          ? {
              ...state.dashboard,
              settings: saved,
              status: {
                ...state.dashboard.status,
                autoDiscoveryEnabled: saved.autoDiscoveryEnabled,
                autoDiscoveryIntervalSecs: saved.autoDiscoveryIntervalSecs,
              },
            }
          : state.dashboard,
      }));
    } catch (err: any) {
      set({ isBusy: false, error: err?.message || 'Failed to configure auto discovery.' });
    }
  },

  clearHistory: async () => {
    set({ isBusy: true, error: null });
    try {
      const history = await systemMonitorService.clearDeviceDiscoveryHistory();
      set({ history, selectedDeviceId: null, selectedDetails: null, selectedIds: [], isBusy: false });
      await get().refreshDashboard();
    } catch (err: any) {
      set({ isBusy: false, error: err?.message || 'Failed to clear discovery history.' });
    }
  },

  importOuiFile: async (filePath) => {
    set({ isBusy: true, error: null });
    try {
      const res = await systemMonitorService.importOuiVendorDatabase(filePath);
      set({ lastOuiImportResult: res, isBusy: false });
      if (!res.success && res.error) {
        set({ error: res.error });
      } else {
        await get().refreshDashboard();
      }
      return res;
    } catch (err: any) {
      const fallback: OuiImportResult = {
        success: false,
        entriesLoaded: 0,
        sourceLabel: '',
        error: err?.message || 'Failed to import OUI vendor database.',
      };
      set({ lastOuiImportResult: fallback, error: fallback.error, isBusy: false });
      return fallback;
    }
  },

  exportDevices: async (format, scope, filePath) => {
    set({ isBusy: true, error: null });
    try {
      const selectedIds = scope === 'selected' ? get().selectedIds : [];
      const res = await systemMonitorService.exportDiscoveredDevices(format, scope, selectedIds, filePath);
      set({ lastExportResult: res, isBusy: false });
      if (!res.success && res.error) {
        set({ error: res.error });
      }
    } catch (err: any) {
      set({ isBusy: false, error: err?.message || 'Failed to export discovered devices.' });
    }
  },

  applyDiscoveryStarted: (status) =>
    set((state) => ({
      isScanning: true,
      error: null,
      dashboard: state.dashboard ? { ...state.dashboard, status } : state.dashboard,
    })),

  applyDiscoveryProgress: (progress) =>
    set((state) => ({
      isScanning: Boolean(progress.running),
      dashboard: state.dashboard
        ? {
            ...state.dashboard,
            status: {
              ...state.dashboard.status,
              scanning: Boolean(progress.running),
              pausedForSystemLoad: Boolean(progress.pausedForSystemLoad),
              progress,
            },
          }
        : state.dashboard,
    })),

  applyDiscoveryCompleted: (dashboard) =>
    set((state) => ({
      dashboard,
      isScanning: Boolean(dashboard.status?.scanning),
      selectedDetails:
        state.selectedDetails && state.selectedDeviceId
          ? {
              ...state.selectedDetails,
              device:
                dashboard.devices.find((d) => d.id === state.selectedDeviceId) ||
                state.selectedDetails.device,
            }
          : state.selectedDetails,
    })),

  applyDiscoveryError: (err) => set({ isScanning: false, error: err }),

  applyDeviceDiscovered: (device) =>
    set((state) => {
      if (!state.dashboard) return state;
      const exists = state.dashboard.devices.some((d) => d.id === device.id);
      const devices = exists
        ? state.dashboard.devices.map((d) => (d.id === device.id ? device : d))
        : [device, ...state.dashboard.devices];
      const unknownDevices = devices.filter((d) => d.isUnknown);
      return {
        dashboard: {
          ...state.dashboard,
          devices,
          unknownDevices,
        },
      };
    }),

  applyDeviceUpdated: (device) =>
    set((state) => {
      if (!state.dashboard) return state;
      const exists = state.dashboard.devices.some((d) => d.id === device.id);
      const devices = exists
        ? state.dashboard.devices.map((d) => (d.id === device.id ? device : d))
        : [device, ...state.dashboard.devices];
      const unknownDevices = devices.filter((d) => d.isUnknown);
      return {
        dashboard: {
          ...state.dashboard,
          devices,
          unknownDevices,
        },
        selectedDetails:
          state.selectedDetails && state.selectedDeviceId === device.id
            ? { ...state.selectedDetails, device }
            : state.selectedDetails,
      };
    }),

  applyDeviceEvent: (event) =>
    set((state) => {
      if (!state.dashboard) return state;
      const recentEvents = [event, ...state.dashboard.recentEvents.filter((e) => e.id !== event.id)].slice(0, 120);
      return {
        dashboard: {
          ...state.dashboard,
          recentEvents,
        },
      };
    }),

  applyHistoryUpdated: (history) => set({ history }),

  setError: (err) => set({ error: err }),
}));
