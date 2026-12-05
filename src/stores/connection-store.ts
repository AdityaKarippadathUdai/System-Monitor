import { create } from 'zustand';
import {
  ConnectionDetails,
  ConnectionEvent,
  ConnectionFilterState,
  ConnectionHistoryFilterState,
  ConnectionHistoryResponse,
  ConnectionMonitoringStatus,
  ConnectionSortField,
  ConnectionStatistics,
  ConnectionsStreamPayload,
  ConnectionTimePeriod,
  NetworkConnection,
} from '../types/network';
import { systemMonitorService } from '../services/systemMonitor';

const DEFAULT_FILTERS: ConnectionFilterState = {
  search: '',
  protocol: 'ALL',
  addressFamily: 'ALL',
  statePreset: 'ALL',
  application: '',
  localPort: '',
  remotePort: '',
  localAddress: '',
  remoteAddress: '',
};

const DEFAULT_HISTORY_FILTERS: ConnectionHistoryFilterState = {
  protocol: 'ALL',
  eventType: 'ALL',
  application: '',
  remoteIp: '',
  port: '',
};

interface ConnectionStoreState {
  connections: NetworkConnection[];
  recentlyClosed: NetworkConnection[];
  statistics: ConnectionStatistics | null;
  monitoringStatus: ConnectionMonitoringStatus | null;
  history: ConnectionHistoryResponse | null;
  liveEvents: ConnectionEvent[];
  selectedConnectionId: string | null;
  selectedConnectionDetails: ConnectionDetails | null;
  isLoading: boolean;
  isLoadingDetails: boolean;
  isLoadingHistory: boolean;
  viewMode: 'live' | 'history';
  pollingIntervalMs: number;
  filters: ConnectionFilterState;
  historyPeriod: ConnectionTimePeriod;
  historyFilters: ConnectionHistoryFilterState;
  sortField: ConnectionSortField;
  sortOrder: 'asc' | 'desc';
  page: number;
  pageSize: number;

  setViewMode: (mode: 'live' | 'history') => void;
  setPollingIntervalMs: (ms: number) => void;
  setFilter: <K extends keyof ConnectionFilterState>(key: K, value: ConnectionFilterState[K]) => void;
  resetFilters: () => void;
  setSort: (field: ConnectionSortField) => void;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  setHistoryPeriod: (period: ConnectionTimePeriod) => Promise<void>;
  setHistoryFilter: <K extends keyof ConnectionHistoryFilterState>(
    key: K,
    value: ConnectionHistoryFilterState[K]
  ) => Promise<void>;
  resetHistoryFilters: () => Promise<void>;
  selectConnection: (id: string | null) => Promise<void>;
  refreshDetails: () => Promise<void>;
  refreshHistory: () => Promise<void>;
  refreshSnapshot: () => Promise<void>;
  applyConnectionsStream: (payload: ConnectionsStreamPayload) => void;
  pushConnectionEvents: (events: ConnectionEvent[]) => void;
}

export const useConnectionStore = create<ConnectionStoreState>((set, get) => ({
  connections: [],
  recentlyClosed: [],
  statistics: null,
  monitoringStatus: null,
  history: null,
  liveEvents: [],
  selectedConnectionId: null,
  selectedConnectionDetails: null,
  isLoading: false,
  isLoadingDetails: false,
  isLoadingHistory: false,
  viewMode: 'live',
  pollingIntervalMs: 2000,
  filters: { ...DEFAULT_FILTERS },
  historyPeriod: '5m',
  historyFilters: { ...DEFAULT_HISTORY_FILTERS },
  sortField: 'createdAt',
  sortOrder: 'desc',
  page: 1,
  pageSize: 50,

  setViewMode: (mode) => {
    set({ viewMode: mode });
    if (mode === 'history') {
      void get().refreshHistory();
    }
  },

  setPollingIntervalMs: (ms) => {
    const clamped = Math.max(1000, Math.min(10000, ms));
    set({ pollingIntervalMs: clamped });
  },

  setFilter: (key, value) =>
    set((state) => ({
      filters: { ...state.filters, [key]: value },
      page: 1,
    })),

  resetFilters: () => set({ filters: { ...DEFAULT_FILTERS }, page: 1 }),

  setSort: (field) => {
    const { sortField, sortOrder } = get();
    if (sortField === field) {
      set({ sortOrder: sortOrder === 'desc' ? 'asc' : 'desc', page: 1 });
    } else {
      set({
        sortField: field,
        sortOrder:
          field === 'application' || field === 'protocol' || field === 'state' ? 'asc' : 'desc',
        page: 1,
      });
    }
  },

  setPage: (page) => set({ page: Math.max(1, page) }),

  setPageSize: (size) => set({ pageSize: Math.max(25, Math.min(200, size)), page: 1 }),

  setHistoryPeriod: async (period) => {
    set({ historyPeriod: period });
    await get().refreshHistory();
  },

  setHistoryFilter: async (key, value) => {
    set((state) => ({
      historyFilters: { ...state.historyFilters, [key]: value },
    }));
    await get().refreshHistory();
  },

  resetHistoryFilters: async () => {
    set({ historyFilters: { ...DEFAULT_HISTORY_FILTERS } });
    await get().refreshHistory();
  },

  selectConnection: async (id) => {
    if (!id) {
      set({ selectedConnectionId: null, selectedConnectionDetails: null, isLoadingDetails: false });
      return;
    }
    set({ selectedConnectionId: id, isLoadingDetails: true });
    try {
      const details = await systemMonitorService.getConnectionDetails(id);
      if (get().selectedConnectionId === id) {
        set({ selectedConnectionDetails: details, isLoadingDetails: false });
      }
    } catch {
      if (get().selectedConnectionId === id) {
        set({ isLoadingDetails: false });
      }
    }
  },

  refreshDetails: async () => {
    const id = get().selectedConnectionId;
    if (!id) return;
    try {
      const details = await systemMonitorService.getConnectionDetails(id);
      if (get().selectedConnectionId === id && details) {
        set({ selectedConnectionDetails: details });
      }
    } catch {
      // preserve current details if transient error occurs
    }
  },

  refreshHistory: async () => {
    const { historyPeriod, historyFilters } = get();
    set({ isLoadingHistory: true });
    try {
      const parsedPort = Number(historyFilters.port);
      const port =
        Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
          ? parsedPort
          : undefined;
      const resp = await systemMonitorService.getConnectionHistory(historyPeriod, {
        protocol: historyFilters.protocol,
        eventType: historyFilters.eventType,
        application: historyFilters.application.trim() || undefined,
        remoteIp: historyFilters.remoteIp.trim() || undefined,
        port,
      });
      set({ history: resp, isLoadingHistory: false });
    } catch {
      set({ isLoadingHistory: false });
    }
  },

  refreshSnapshot: async () => {
    const firstLoad = get().connections.length === 0;
    if (firstLoad) set({ isLoading: true });
    try {
      const payload = await systemMonitorService.getConnectionsStreamSnapshot();
      get().applyConnectionsStream(payload);
      set({ isLoading: false });
      if (get().selectedConnectionId) {
        void get().refreshDetails();
      }
      if (get().viewMode === 'history') {
        void get().refreshHistory();
      }
    } catch {
      set({ isLoading: false });
    }
  },

  applyConnectionsStream: (payload) => {
    set((state) => {
      let nextEvents = state.liveEvents;
      if (payload.newEvents && payload.newEvents.length > 0) {
        const seen = new Set(state.liveEvents.map((e) => e.id));
        const fresh = payload.newEvents.filter((e) => !seen.has(e.id));
        if (fresh.length > 0) {
          nextEvents = [...fresh.reverse(), ...state.liveEvents].slice(0, 200);
        }
      }
      return {
        connections: payload.connections,
        recentlyClosed: payload.recentlyClosed || [],
        statistics: payload.statistics,
        monitoringStatus: payload.monitoringStatus,
        liveEvents: nextEvents,
        isLoading: false,
      };
    });
    if (get().selectedConnectionId) {
      void get().refreshDetails();
    }
  },

  pushConnectionEvents: (events) => {
    if (!events || events.length === 0) return;
    set((state) => {
      const seen = new Set(state.liveEvents.map((e) => e.id));
      const fresh = events.filter((e) => !seen.has(e.id));
      if (fresh.length === 0) return state;
      return {
        liveEvents: [...fresh.reverse(), ...state.liveEvents].slice(0, 200),
      };
    });
  },
}));
