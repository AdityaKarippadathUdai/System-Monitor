import { create } from 'zustand';
import {
  BpfValidationResult,
  PacketCaptureConfig,
  PacketCaptureInterface,
  PacketCapturePermissions,
  PacketCaptureStatus,
  PacketDetails,
  PacketExportProgress,
  PacketExportResult,
  PacketFilter,
  PacketMetadata,
  PacketSortField,
  PacketStatistics,
  PacketStreamBatch,
  PacketTimeRange,
} from '../types/packet';
import { systemMonitorService } from '../services/systemMonitor';

const DEFAULT_CONFIG: PacketCaptureConfig = {
  interfaceName: '',
  maxPackets: 5000,
  snaplen: 2048,
  bufferSizeKb: 4096,
  promiscuous: false,
  bpfFilter: null,
  durationLimitSecs: null,
  maxMemoryMb: 32,
};

const EMPTY_STATISTICS: PacketStatistics = {
  totalPackets: 0,
  packetsPerSec: 0,
  incomingPackets: 0,
  outgoingPackets: 0,
  unknownDirectionPackets: 0,
  totalBytes: 0,
  bytesPerSec: 0,
  averagePacketSize: 0,
  tcpPackets: 0,
  udpPackets: 0,
  icmpPackets: 0,
  otherPackets: 0,
  retainedPackets: 0,
  displayedPackets: 0,
  backendDropped: null,
  appDropped: 0,
  memoryUsedBytes: 0,
  protocolBreakdown: {},
  timeline: [],
  timestampMs: Date.now(),
};

function matchesClientDisplayFilter(pkt: PacketMetadata, filter: PacketFilter): boolean {
  if (filter.protocol && filter.protocol.trim() && filter.protocol.toUpperCase() !== 'ALL') {
    const p = filter.protocol.trim().toUpperCase();
    const label = pkt.protocolLabel.toUpperCase();
    const hint = (pkt.protocolHint || '').toUpperCase();
    const transport = (pkt.transportLayer || '').toUpperCase();
    const proto = pkt.protocol.toUpperCase();

    if (p === 'HTTPS' || p === 'TLS') {
      if (proto !== 'TLS' && label !== 'TLS' && hint !== 'HTTPS/TLS') return false;
    } else if (p === 'OTHER') {
      const known = new Set(['TCP', 'UDP', 'ICMP', 'ICMPV6', 'ARP', 'DNS', 'HTTP', 'TLS']);
      if (known.has(proto) || known.has(label) || hint === 'HTTPS/TLS' || hint === 'HTTP' || hint === 'DNS') {
        return false;
      }
    } else if (proto !== p && label !== p && transport !== p && hint !== p) {
      return false;
    }
  }

  if (filter.direction && filter.direction.trim() && filter.direction.toLowerCase() !== 'all') {
    if (pkt.direction !== filter.direction.toLowerCase()) return false;
  }

  if (filter.addressFamily && filter.addressFamily.trim() && filter.addressFamily.toUpperCase() !== 'ALL') {
    if ((pkt.addressFamily || '').toUpperCase() !== filter.addressFamily.toUpperCase()) return false;
  }

  if (filter.sourceIp && filter.sourceIp.trim()) {
    if (!pkt.sourceAddress.toLowerCase().includes(filter.sourceIp.trim().toLowerCase())) {
      return false;
    }
  }

  if (filter.destinationIp && filter.destinationIp.trim()) {
    if (!pkt.destinationAddress.toLowerCase().includes(filter.destinationIp.trim().toLowerCase())) {
      return false;
    }
  }

  if (filter.sourcePort != null && filter.sourcePort > 0) {
    if (pkt.sourcePort !== filter.sourcePort) return false;
  }

  if (filter.destinationPort != null && filter.destinationPort > 0) {
    if (pkt.destinationPort !== filter.destinationPort) return false;
  }

  if (filter.search && filter.search.trim()) {
    const q = filter.search.trim().toLowerCase();
    const haystack = [
      pkt.sourceAddress,
      pkt.destinationAddress,
      pkt.protocolLabel,
      pkt.protocol,
      pkt.protocolHint || '',
      pkt.info,
      pkt.linkLayer,
      pkt.interfaceName,
      pkt.sourcePort != null ? String(pkt.sourcePort) : '',
      pkt.destinationPort != null ? String(pkt.destinationPort) : '',
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  return true;
}

interface PacketMonitorStoreState {
  interfaces: PacketCaptureInterface[];
  permissions: PacketCapturePermissions | null;
  status: PacketCaptureStatus | null;
  config: PacketCaptureConfig;
  packets: PacketMetadata[];
  statistics: PacketStatistics;
  selectedPacketId: number | null;
  selectedPacketDetails: PacketDetails | null;
  isLoadingDetails: boolean;
  isInitializing: boolean;
  isStarting: boolean;
  displayFilter: PacketFilter;
  captureFilterDraft: string;
  bpfValidation: BpfValidationResult | null;
  chartMetric: 'packets' | 'bandwidth';
  chartRangeSecs: PacketTimeRange;
  autoScroll: boolean;
  maxDisplayedPackets: number;
  sortField: PacketSortField;
  sortOrder: 'asc' | 'desc';
  showSettings: boolean;
  showExportDialog: boolean;
  isExporting: boolean;
  exportProgress: PacketExportProgress | null;
  lastExportResult: PacketExportResult | null;
  lastError: string | null;

  loadInitial: (preferredInterface?: string) => Promise<void>;
  refreshPermissionsAndInterfaces: (preferredInterface?: string) => Promise<void>;
  selectInterface: (interfaceName: string) => void;
  updateConfig: (patch: Partial<PacketCaptureConfig>) => void;
  startCapture: () => Promise<void>;
  stopCapture: () => Promise<void>;
  pauseDisplay: () => Promise<void>;
  resumeDisplay: () => Promise<void>;
  clearCapture: () => Promise<void>;
  applyDisplayFilter: (patch: Partial<PacketFilter>) => Promise<void>;
  resetDisplayFilter: () => Promise<void>;
  setCaptureFilterDraft: (expr: string) => void;
  validateCaptureFilter: (expr?: string) => Promise<BpfValidationResult>;
  selectPacket: (packetId: number | null) => Promise<void>;
  setChartMetric: (metric: 'packets' | 'bandwidth') => void;
  setChartRangeSecs: (range: PacketTimeRange) => Promise<void>;
  setAutoScroll: (enabled: boolean) => void;
  setMaxDisplayedPackets: (max: number) => void;
  setSort: (field: PacketSortField) => void;
  setShowSettings: (open: boolean) => void;
  setShowExportDialog: (open: boolean) => void;
  setExportProgress: (progress: PacketExportProgress | null) => void;
  exportCapture: (format: 'pcap' | 'pcapng', filePath?: string) => Promise<PacketExportResult>;
  clearError: () => void;

  // Streaming & polling updates
  applyStreamBatch: (batch: PacketStreamBatch) => void;
  applyStatusUpdate: (status: PacketCaptureStatus) => void;
  applyStatisticsUpdate: (stats: PacketStatistics) => void;
  applyErrorMessage: (message: string) => void;
  pollExpressTick: () => Promise<void>;
}

export const usePacketStore = create<PacketMonitorStoreState>((set, get) => ({
  interfaces: [],
  permissions: null,
  status: null,
  config: DEFAULT_CONFIG,
  packets: [],
  statistics: EMPTY_STATISTICS,
  selectedPacketId: null,
  selectedPacketDetails: null,
  isLoadingDetails: false,
  isInitializing: false,
  isStarting: false,
  displayFilter: {
    protocol: 'ALL',
    direction: 'all',
    addressFamily: 'ALL',
    search: '',
  },
  captureFilterDraft: '',
  bpfValidation: null,
  chartMetric: 'packets',
  chartRangeSecs: 60,
  autoScroll: true,
  maxDisplayedPackets: 2000,
  sortField: 'timestamp',
  sortOrder: 'asc',
  showSettings: false,
  showExportDialog: false,
  isExporting: false,
  exportProgress: null,
  lastExportResult: null,
  lastError: null,

  loadInitial: async (preferredInterface) => {
    set({ isInitializing: true });
    try {
      const [interfaces, permissions, status, packets, statistics] = await Promise.all([
        systemMonitorService.getPacketCaptureInterfaces(),
        systemMonitorService.getPacketCapturePermissions(),
        systemMonitorService.getPacketCaptureStatus(),
        systemMonitorService.getCapturedPackets(get().maxDisplayedPackets),
        systemMonitorService.getPacketStatistics(get().chartRangeSecs),
      ]);

      const currentIface = get().config.interfaceName;
      let nextIface = status.activeInterface || currentIface;
      if (!nextIface || !interfaces.some((i) => i.name === nextIface)) {
        if (preferredInterface && preferredInterface !== 'all') {
          nextIface = interfaces.find((i) => i.name === preferredInterface)?.name || '';
        }
        if (!nextIface) {
          const upNonLoop = interfaces.find((i) => i.isUp && i.type !== 'loopback');
          const upAny = interfaces.find((i) => i.isUp);
          nextIface = (upNonLoop || upAny || interfaces[0])?.name || '';
        }
      }

      set((state) => ({
        interfaces,
        permissions,
        status,
        packets,
        statistics,
        config: {
          ...state.config,
          interfaceName: nextIface,
          bpfFilter: status.activeBpfFilter ?? state.config.bpfFilter,
        },
        isInitializing: false,
      }));
    } catch (err: any) {
      set({
        isInitializing: false,
        lastError: err?.message || 'Failed to initialize packet capture monitor.',
      });
    }
  },

  refreshPermissionsAndInterfaces: async (preferredInterface) => {
    try {
      const [interfaces, permissions, status] = await Promise.all([
        systemMonitorService.getPacketCaptureInterfaces(),
        systemMonitorService.getPacketCapturePermissions(),
        systemMonitorService.getPacketCaptureStatus(),
      ]);
      const currentIface = get().config.interfaceName;
      let nextIface = status.activeInterface || currentIface;
      if (!nextIface && preferredInterface && preferredInterface !== 'all') {
        nextIface = interfaces.find((i) => i.name === preferredInterface)?.name || '';
      }
      if (!nextIface && interfaces.length > 0) {
        nextIface = (interfaces.find((i) => i.isUp && i.type !== 'loopback') || interfaces[0]).name;
      }
      set((state) => ({
        interfaces,
        permissions,
        status,
        config: { ...state.config, interfaceName: nextIface },
      }));
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to refresh capture permissions.' });
    }
  },

  selectInterface: (interfaceName) => {
    set((state) => ({
      config: { ...state.config, interfaceName },
    }));
  },

  updateConfig: (patch) => {
    set((state) => ({
      config: { ...state.config, ...patch },
    }));
  },

  startCapture: async () => {
    const { config, captureFilterDraft } = get();
    if (!config.interfaceName) {
      set({ lastError: 'Please select a network interface before starting capture.' });
      return;
    }

    const trimmedBpf = captureFilterDraft.trim();
    if (trimmedBpf) {
      const check = await systemMonitorService.applyPacketCaptureFilter(trimmedBpf);
      set({ bpfValidation: check });
      if (!check.valid) {
        set({ lastError: check.error || 'Invalid capture filter expression.' });
        return;
      }
    }

    set({ isStarting: true, lastError: null });
    try {
      const status = await systemMonitorService.startPacketCapture({
        ...config,
        bpfFilter: trimmedBpf || null,
      });
      set({
        status,
        isStarting: false,
      });
    } catch (err: any) {
      const status = await systemMonitorService.getPacketCaptureStatus().catch(() => get().status);
      set({
        status,
        isStarting: false,
        lastError: err?.message || String(err) || 'Failed to start packet capture.',
      });
    }
  },

  stopCapture: async () => {
    try {
      const status = await systemMonitorService.stopPacketCapture();
      const statistics = await systemMonitorService.getPacketStatistics(get().chartRangeSecs);
      set({ status, statistics });
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to stop packet capture.' });
    }
  },

  pauseDisplay: async () => {
    try {
      const status = await systemMonitorService.pausePacketDisplay();
      set({ status });
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to pause display.' });
    }
  },

  resumeDisplay: async () => {
    try {
      const status = await systemMonitorService.resumePacketDisplay();
      const [packets, statistics] = await Promise.all([
        systemMonitorService.getCapturedPackets(get().maxDisplayedPackets),
        systemMonitorService.getPacketStatistics(get().chartRangeSecs),
      ]);
      set({ status, packets, statistics });
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to resume display.' });
    }
  },

  clearCapture: async () => {
    try {
      const status = await systemMonitorService.clearPacketCapture();
      const statistics = await systemMonitorService.getPacketStatistics(get().chartRangeSecs);
      set({
        status,
        packets: [],
        statistics,
        selectedPacketId: null,
        selectedPacketDetails: null,
      });
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to clear captured packets.' });
    }
  },

  applyDisplayFilter: async (patch) => {
    const nextFilter = { ...get().displayFilter, ...patch };
    set({ displayFilter: nextFilter });
    try {
      const [packets, statistics] = await Promise.all([
        systemMonitorService.applyPacketDisplayFilter(nextFilter),
        systemMonitorService.getPacketStatistics(get().chartRangeSecs),
      ]);
      set({
        packets: packets.slice(-get().maxDisplayedPackets),
        statistics,
      });
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to apply display filter.' });
    }
  },

  resetDisplayFilter: async () => {
    const cleanFilter: PacketFilter = {
      protocol: 'ALL',
      direction: 'all',
      addressFamily: 'ALL',
      search: '',
      sourceIp: '',
      destinationIp: '',
      sourcePort: null,
      destinationPort: null,
    };
    set({ displayFilter: cleanFilter });
    try {
      const [packets, statistics] = await Promise.all([
        systemMonitorService.applyPacketDisplayFilter(cleanFilter),
        systemMonitorService.getPacketStatistics(get().chartRangeSecs),
      ]);
      set({
        packets: packets.slice(-get().maxDisplayedPackets),
        statistics,
      });
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to reset display filter.' });
    }
  },

  setCaptureFilterDraft: (expr) => {
    set((state) => ({
      captureFilterDraft: expr,
      config: { ...state.config, bpfFilter: expr.trim() || null },
    }));
  },

  validateCaptureFilter: async (expr) => {
    const raw = expr !== undefined ? expr : get().captureFilterDraft;
    const result = await systemMonitorService.applyPacketCaptureFilter(raw);
    const status = await systemMonitorService.getPacketCaptureStatus().catch(() => get().status);
    set({ bpfValidation: result, status });
    return result;
  },

  selectPacket: async (packetId) => {
    if (packetId === null) {
      set({ selectedPacketId: null, selectedPacketDetails: null, isLoadingDetails: false });
      return;
    }
    set({ selectedPacketId: packetId, isLoadingDetails: true });
    try {
      const details = await systemMonitorService.getPacketDetails(packetId);
      if (get().selectedPacketId === packetId) {
        set({ selectedPacketDetails: details, isLoadingDetails: false });
      }
    } catch (err: any) {
      if (get().selectedPacketId === packetId) {
        set({
          selectedPacketDetails: null,
          isLoadingDetails: false,
          lastError: err?.message || 'Failed to inspect packet details.',
        });
      }
    }
  },

  setChartMetric: (chartMetric) => set({ chartMetric }),

  setChartRangeSecs: async (chartRangeSecs) => {
    set({ chartRangeSecs });
    try {
      const statistics = await systemMonitorService.getPacketStatistics(chartRangeSecs);
      set({ statistics });
    } catch {
      // non-fatal
    }
  },

  setAutoScroll: (autoScroll) => set({ autoScroll }),

  setMaxDisplayedPackets: (max) => {
    const clamped = Math.max(100, Math.min(20000, max));
    set((state) => ({
      maxDisplayedPackets: clamped,
      packets: state.packets.slice(-clamped),
    }));
  },

  setSort: (field) => {
    const { sortField, sortOrder } = get();
    if (sortField === field) {
      set({ sortOrder: sortOrder === 'asc' ? 'desc' : 'asc' });
    } else {
      set({ sortField: field, sortOrder: 'asc' });
    }
  },

  setShowSettings: (showSettings) => set({ showSettings }),

  setShowExportDialog: (showExportDialog) =>
    set({
      showExportDialog,
      exportProgress: showExportDialog ? get().exportProgress : null,
      lastExportResult: showExportDialog ? get().lastExportResult : null,
    }),

  setExportProgress: (exportProgress) => set({ exportProgress }),

  exportCapture: async (format, filePath) => {
    set({ isExporting: true, lastError: null });
    try {
      const res = await systemMonitorService.exportPacketCapture(format, filePath);
      set({
        isExporting: false,
        lastExportResult: res,
        exportProgress: {
          format,
          totalPackets: res.exportedPackets,
          exportedPackets: res.exportedPackets,
          percent: 100,
          completed: true,
          filePath: res.filePath,
        },
      });
      return res;
    } catch (err: any) {
      const message = err?.message || `Failed to export ${format.toUpperCase()} capture.`;
      set({ isExporting: false, lastError: message });
      throw err;
    }
  },

  clearError: () => set({ lastError: null }),

  applyStreamBatch: (batch) => {
    const { status, displayFilter, maxDisplayedPackets } = get();
    if (status?.displayPaused) {
      return;
    }
    if (!batch.packets || batch.packets.length === 0) return;

    const matching = batch.packets.filter((p) => matchesClientDisplayFilter(p, displayFilter));
    if (matching.length === 0) return;

    set((state) => {
      const existingIds = new Set(state.packets.slice(-300).map((p) => p.id));
      const deduped = matching.filter((p) => !existingIds.has(p.id));
      if (deduped.length === 0) return state;
      const merged = [...state.packets, ...deduped];
      return {
        packets:
          merged.length > maxDisplayedPackets
            ? merged.slice(merged.length - maxDisplayedPackets)
            : merged,
      };
    });
  },

  applyStatusUpdate: (status) => {
    set({
      status,
      ...(status.lastError ? { lastError: status.lastError.message } : {}),
    });
  },

  applyStatisticsUpdate: (statistics) => set({ statistics }),

  applyErrorMessage: (lastError) => set({ lastError }),

  pollExpressTick: async () => {
    const { maxDisplayedPackets, chartRangeSecs, status } = get();
    try {
      const nextStatus = await systemMonitorService.getPacketCaptureStatus();
      const statistics = await systemMonitorService.getPacketStatistics(chartRangeSecs);
      if (!nextStatus.displayPaused) {
        const packets = await systemMonitorService.getCapturedPackets(maxDisplayedPackets);
        set({ status: nextStatus, statistics, packets });
      } else if (status?.capturing !== nextStatus.capturing || status?.totalCaptured !== nextStatus.totalCaptured) {
        set({ status: nextStatus, statistics });
      }
    } catch {
      // ignore transient poll error
    }
  },
}));
