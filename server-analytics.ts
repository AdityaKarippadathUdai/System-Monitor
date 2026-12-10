import fs from 'fs';
import os from 'os';
import path from 'path';
import { hostNetworkMonitor } from './server-network';
import type { HostPacketMonitor } from './server-packet';
import { hostWifiMonitor } from './server-wifi';
import { hostDnsMonitor } from './server-dns';
import { hostSecurityMonitor } from './server-security';
import { hostSpeedTestMonitor } from './server-speed-test';
import { hostDeviceDiscoveryMonitor } from './server-devices';
import { validateSafePath } from './server-pcap';
import type {
  AnalyticsFilterQuery,
  ApplicationAnalyticsEntry,
  CoverageState,
  EndpointAnalyticsEntry,
  InterfaceTrafficBreakdown,
  ModuleCoverageItem,
  NetworkAnalyticsCoverage,
  NetworkAnalyticsExportResult,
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
  NetworkTrafficSeries,
  NetworkTrafficSeriesPoint,
  NetworkWifiAnalytics,
  PeriodComparison,
  PeriodMetricDelta,
  PortDistributionItem,
  ProtocolShareItem,
} from './src/types/analytics';
import type { PcapFileMetadata, PcapFilter, SavedNetworkFilter } from './src/types/pcap';

const ANALYTICS_STORAGE_FILE = path.join(os.tmpdir(), 'sysmon-pro-network-analytics.json');

interface AnalyticsSnapshotRecord {
  bucketTsMs: number;
  interfaceName: string;
  downloadBytesSec: number;
  uploadBytesSec: number;
  downloadedDeltaBytes: number;
  uploadedDeltaBytes: number;
  activeConnections: number;
  dnsQueries: number;
  dnsAvgLatencyMs: number | null;
  securityAlerts: number;
  qualityScore: number | null;
  latencyMs: number | null;
  wifiSignalDbm: number | null;
  onlineDevices: number | null;
}

interface PersistedAnalyticsDoc {
  schemaVersion: number;
  settings: NetworkAnalyticsSettings;
  snapshots: AnalyticsSnapshotRecord[];
  reports: NetworkAnalyticsReport[];
  savedFilters: SavedNetworkFilter[];
  recentPcaps: PcapFileMetadata[];
}

function defaultSettings(): NetworkAnalyticsSettings {
  return {
    retentionDays: 30,
    maxSnapshotCount: 10_000,
    snapshotIntervalSecs: 60,
    enablePeriodicSnapshots: true,
    pcapMaxFileSizeMb: 256,
    pcapMaxPackets: 100_000,
    pcapMaxMemoryMb: 128,
    autoClearOldReportsDays: 30,
    schemaVersion: 1,
    storagePath: ANALYTICS_STORAGE_FILE,
  };
}

function defaultSavedFilters(nowMs: number): SavedNetworkFilter[] {
  return [
    {
      id: 'preset-https',
      name: 'HTTPS / TLS Traffic',
      scope: 'pcap',
      description: 'TLS packets or TCP port 443 flows',
      filter: { expression: 'proto == tls || port == 443' },
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    {
      id: 'preset-dns',
      name: 'DNS Queries & Responses',
      scope: 'pcap',
      description: 'DNS packets on port 53 or mDNS',
      filter: { expression: 'proto == dns || port == 53' },
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    {
      id: 'preset-syn',
      name: 'TCP SYN Packets',
      scope: 'pcap',
      description: 'TCP connection initiation frames',
      filter: { expression: 'proto == tcp && tcp.flags contains SYN' },
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    {
      id: 'preset-malformed',
      name: 'Malformed or Truncated',
      scope: 'pcap',
      description: 'Frames captured incomplete or structurally malformed',
      filter: { malformedOnly: true },
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
  ];
}

function csvEscape(val: string | number | boolean | null | undefined): string {
  const s = val == null ? '' : String(val);
  let safe = s;
  if (/^[=+\-@\t\r]/.test(safe)) safe = `'${safe}`;
  if (/[",\r\n]/.test(safe) || safe !== s) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

function formatTimeLabel(tsMs: number, includeDate: boolean): string {
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (!includeDate) return `${hh}:${mm}`;
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${mo}-${da} ${hh}:${mm}`;
}

function classifyIp(ip: string): 'private' | 'loopback' | 'link_local' | 'multicast' | 'public' | 'unknown' {
  const clean = ip.trim();
  if (!clean || clean === '*' || clean === '0.0.0.0' || clean === '::') return 'unknown';
  if (clean === '127.0.0.1' || clean === '::1' || clean.startsWith('127.')) return 'loopback';
  if (clean.startsWith('169.254.') || clean.toLowerCase().startsWith('fe80:')) return 'link_local';
  if (clean.startsWith('224.') || clean.startsWith('239.') || clean.toLowerCase().startsWith('ff')) return 'multicast';
  if (
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(clean) ||
    clean.toLowerCase().startsWith('fc') ||
    clean.toLowerCase().startsWith('fd')
  ) {
    return 'private';
  }
  return 'public';
}

function serviceHintPort(port: number): string {
  const map: Record<number, string> = {
    22: 'SSH',
    53: 'DNS',
    67: 'DHCP',
    68: 'DHCP',
    80: 'HTTP',
    123: 'NTP',
    443: 'HTTPS / QUIC',
    853: 'DoT / DoQ',
    3306: 'MySQL',
    3389: 'RDP',
    5353: 'mDNS',
    5432: 'PostgreSQL',
    6379: 'Redis',
    8080: 'HTTP-Alt',
  };
  return map[port] || `Port ${port}`;
}

function computeDelta(cur: number | null, prev: number | null): PeriodMetricDelta {
  if (cur == null || prev == null || !Number.isFinite(cur) || !Number.isFinite(prev)) {
    return { current: cur, previous: prev, absoluteChange: null, percentChange: null, trend: 'unavailable' };
  }
  const diff = Number((cur - prev).toFixed(2));
  const pct = prev === 0 ? (cur === 0 ? 0 : null) : Number((((cur - prev) / prev) * 100).toFixed(2));
  const trend: PeriodMetricDelta['trend'] = Math.abs(diff) < 1e-6 ? 'flat' : diff > 0 ? 'up' : 'down';
  return { current: cur, previous: prev, absoluteChange: diff, percentChange: pct, trend };
}

function resolveWindow(filter: AnalyticsFilterQuery | undefined, nowMs: number) {
  const range = (filter?.range || '24h').trim();
  if (range.toLowerCase() === 'custom' && filter?.startMs != null && filter?.endMs != null) {
    const endMs = Math.min(nowMs + 60_000, Math.max(filter.startMs + 1000, filter.endMs));
    const startMs = Math.min(filter.startMs, endMs - 1000);
    const span = Math.max(60_000, endMs - startMs);
    return {
      label: 'custom',
      startMs,
      endMs,
      prevStartMs: Math.max(0, startMs - span),
      prevEndMs: startMs,
    };
  }
  const durations: Record<string, number> = {
    '5m': 5 * 60_000,
    '15m': 15 * 60_000,
    '1h': 3600_000,
    '6h': 6 * 3600_000,
    '24h': 24 * 3600_000,
    '7d': 7 * 24 * 3600_000,
    '30d': 30 * 24 * 3600_000,
  };
  const label = durations[range] ? range : '24h';
  const dur = durations[label];
  const startMs = Math.max(0, nowMs - dur);
  return {
    label,
    startMs,
    endMs: nowMs,
    prevStartMs: Math.max(0, startMs - dur),
    prevEndMs: startMs,
  };
}

export class HostAnalyticsMonitor {
  private doc: PersistedAnalyticsDoc;
  private lastSnapshotRecordedMs = 0;
  private packetMonitor: HostPacketMonitor | null = null;

  constructor() {
    this.doc = this.loadFromDisk();
  }

  public attachPacketMonitor(pm: HostPacketMonitor): void {
    this.packetMonitor = pm;
  }

  private loadFromDisk(): PersistedAnalyticsDoc {
    const nowMs = Date.now();
    try {
      if (fs.existsSync(ANALYTICS_STORAGE_FILE)) {
        const raw = fs.readFileSync(ANALYTICS_STORAGE_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        const settings = { ...defaultSettings(), ...(parsed?.settings || {}), storagePath: ANALYTICS_STORAGE_FILE };
        return {
          schemaVersion: 1,
          settings,
          snapshots: Array.isArray(parsed?.snapshots) ? parsed.snapshots : [],
          reports: Array.isArray(parsed?.reports) ? parsed.reports : [],
          savedFilters:
            Array.isArray(parsed?.savedFilters) && parsed.savedFilters.length > 0
              ? parsed.savedFilters
              : defaultSavedFilters(nowMs),
          recentPcaps: Array.isArray(parsed?.recentPcaps) ? parsed.recentPcaps : [],
        };
      }
    } catch {
      // recreate clean
    }
    return {
      schemaVersion: 1,
      settings: defaultSettings(),
      snapshots: [],
      reports: [],
      savedFilters: defaultSavedFilters(nowMs),
      recentPcaps: [],
    };
  }

  private pruneAndSave(): void {
    const nowMs = Date.now();
    const retCutoff = nowMs - Math.max(1, this.doc.settings.retentionDays) * 24 * 3600_000;
    this.doc.snapshots = this.doc.snapshots
      .filter((s) => s.bucketTsMs >= retCutoff)
      .slice(-Math.max(100, this.doc.settings.maxSnapshotCount));
    const repCutoff = nowMs - Math.max(1, this.doc.settings.autoClearOldReportsDays) * 24 * 3600_000;
    this.doc.reports = this.doc.reports.filter((r) => r.generatedAtMs >= repCutoff).slice(-50);
    this.doc.recentPcaps = this.doc.recentPcaps.slice(0, 12);
    try {
      fs.writeFileSync(ANALYTICS_STORAGE_FILE, JSON.stringify(this.doc, null, 2), 'utf8');
    } catch {
      // ignore non-fatal disk flush error
    }
  }

  public flush(): void {
    this.pruneAndSave();
  }

  public getSettings(): NetworkAnalyticsSettings {
    return { ...this.doc.settings };
  }

  public updateSettings(next: Partial<NetworkAnalyticsSettings>): NetworkAnalyticsSettings {
    this.doc.settings = {
      ...this.doc.settings,
      ...next,
      retentionDays: Math.max(1, Math.min(365, Number(next.retentionDays ?? this.doc.settings.retentionDays) || 30)),
      maxSnapshotCount: Math.max(100, Math.min(100_000, Number(next.maxSnapshotCount ?? this.doc.settings.maxSnapshotCount) || 10_000)),
      snapshotIntervalSecs: Math.max(15, Math.min(3600, Number(next.snapshotIntervalSecs ?? this.doc.settings.snapshotIntervalSecs) || 60)),
      pcapMaxFileSizeMb: Math.max(1, Math.min(2048, Number(next.pcapMaxFileSizeMb ?? this.doc.settings.pcapMaxFileSizeMb) || 256)),
      pcapMaxPackets: Math.max(100, Math.min(1_000_000, Number(next.pcapMaxPackets ?? this.doc.settings.pcapMaxPackets) || 100_000)),
      pcapMaxMemoryMb: Math.max(16, Math.min(2048, Number(next.pcapMaxMemoryMb ?? this.doc.settings.pcapMaxMemoryMb) || 128)),
      schemaVersion: 1,
      storagePath: ANALYTICS_STORAGE_FILE,
    };
    this.pruneAndSave();
    return this.getSettings();
  }

  public recordPcapMetadata(meta: PcapFileMetadata): void {
    this.doc.recentPcaps = [meta, ...this.doc.recentPcaps.filter((r) => r.filePath !== meta.filePath)].slice(0, 12);
    this.pruneAndSave();
  }

  public getRecentPcaps(): PcapFileMetadata[] {
    return [...this.doc.recentPcaps];
  }

  public listSavedFilters(scope?: string): SavedNetworkFilter[] {
    if (!scope) return [...this.doc.savedFilters];
    return this.doc.savedFilters.filter((f) => f.scope === scope);
  }

  public saveFilter(name: string, scope: 'analytics' | 'pcap', description: string, filter: PcapFilter): SavedNetworkFilter {
    const nowMs = Date.now();
    const item: SavedNetworkFilter = {
      id: `flt-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'Saved Filter',
      scope: scope === 'analytics' ? 'analytics' : 'pcap',
      description: description.trim(),
      filter,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    this.doc.savedFilters = [item, ...this.doc.savedFilters].slice(0, 50);
    this.pruneAndSave();
    return item;
  }

  public deleteSavedFilter(id: string): boolean {
    const before = this.doc.savedFilters.length;
    this.doc.savedFilters = this.doc.savedFilters.filter((f) => f.id !== id);
    if (this.doc.savedFilters.length !== before) {
      this.pruneAndSave();
      return true;
    }
    return false;
  }

  public clearHistory(): void {
    this.doc.snapshots = [];
    this.doc.reports = [];
    this.pruneAndSave();
  }

  public listReports(): NetworkAnalyticsReport[] {
    return [...this.doc.reports].reverse();
  }

  private async collectInput(filter?: AnalyticsFilterQuery) {
    const nowMs = Date.now();
    const window = resolveWindow(filter, nowMs);

    const [overview, sockData] = await Promise.all([
      hostNetworkMonitor.getNetworkOverview(),
      hostNetworkMonitor.collectSocketsAndProcesses(),
    ]);

    const selectedInterface =
      filter?.interfaceName?.trim() || hostNetworkMonitor.getSelectedInterface() || 'all';
    const includeVirtual =
      filter?.includeVirtual ?? hostNetworkMonitor.getIncludeVirtual();

    const interfaces = (overview.interfaces || []) as any[];
    const historyCurrent = hostNetworkMonitor.getHistoryWindow(window.startMs, window.endMs, selectedInterface);
    const historyPrev = hostNetworkMonitor.getHistoryWindow(window.prevStartMs, window.prevEndMs, selectedInterface);
    const appsCurrent = hostNetworkMonitor.getAppsWindow(window.startMs, window.endMs);
    const connEvents = hostNetworkMonitor.getAllConnectionEvents();
    const attributionStatus = hostNetworkMonitor.getAttributionStatus();

    const packetStatus = this.packetMonitor ? this.packetMonitor.getStatus() : { state: 'Stopped', capturing: false };
    const packetStats = this.packetMonitor ? this.packetMonitor.getStatistics(3600) : null;
    const packetRecent = this.packetMonitor ? this.packetMonitor.getPackets(1000) : [];

    const [wifiCaps, wifiConn, wifiSigHist] = await Promise.all([
      hostWifiMonitor.getCapabilities().catch(() => ({ supported: false, interfaces: [] })),
      hostWifiMonitor.getConnection().catch(() => ({ connected: false })),
      hostWifiMonitor.getSignalHistory(3600).catch(() => ({ points: [] })),
    ]);
    const wifiNetworks = hostWifiMonitor.getNetworks();
    const wifiBands = hostWifiMonitor.getBandStatistics();
    const wifiChannels = hostWifiMonitor.getChannelAnalysis();
    const wifiHistory = hostWifiMonitor.getHistory('30d');

    const [dnsStatus, dnsServers, dnsStats] = await Promise.all([
      hostDnsMonitor.getStatus(interfaces),
      hostDnsMonitor.getServerConfiguration(interfaces),
      hostDnsMonitor.getStatistics(interfaces),
    ]);
    const dnsQueries = hostDnsMonitor.getQueries({ limit: 2000 });

    const secSnap = hostSecurityMonitor.getOverview({
      overview: overview as any,
      processes: sockData.processes as any,
      connections: sockData.connections as any,
      newConnectionEvents: [],
      dnsStatus,
      dnsServers,
      dnsTransactions: dnsQueries,
      packetStatus: packetStatus as any,
      packetPermissions: this.packetMonitor?.getPermissions() as any,
      nowMs,
    });
    const secAlerts = hostSecurityMonitor.getAlerts({ limit: 500 });
    const secEndpoints = hostSecurityMonitor.getEndpoints();
    const listeningPorts = hostSecurityMonitor.getListeningPortsSnapshot()?.listeningPorts || [];

    const dnsServerAddrs = (dnsServers?.servers || []).map((s: any) => String(s.address || '')).filter(Boolean);
    const speedDashboard = hostSpeedTestMonitor.getDashboard(
      interfaces,
      dnsServerAddrs,
      String(overview.connectionStatus || 'Unknown'),
      String(overview.activeInterface || 'auto'),
      window.label
    );
    const speedHistory = hostSpeedTestMonitor.getHistory('30d');

    const deviceStats = hostDeviceDiscoveryMonitor.getStatistics();
    const deviceList = hostDeviceDiscoveryMonitor.getDevices();
    const deviceHistory = hostDeviceDiscoveryMonitor.getHistory('30d');

    const snapshotsCurrent = this.doc.snapshots.filter(
      (s) => s.bucketTsMs >= window.startMs && s.bucketTsMs <= window.endMs && (selectedInterface === 'all' || s.interfaceName === selectedInterface || s.interfaceName === 'all')
    );
    const snapshotsPrev = this.doc.snapshots.filter(
      (s) => s.bucketTsMs >= window.prevStartMs && s.bucketTsMs <= window.prevEndMs && (selectedInterface === 'all' || s.interfaceName === selectedInterface || s.interfaceName === 'all')
    );

    return {
      nowMs,
      window,
      filter,
      selectedInterface,
      includeVirtual,
      overview,
      interfaces,
      historyCurrent,
      historyPrev,
      appsCurrent,
      processes: sockData.processes as any[],
      connections: sockData.connections as any[],
      listeningPorts,
      connEvents,
      attributionStatus,
      packetStatus,
      packetStats,
      packetRecent,
      wifiCaps,
      wifiConn,
      wifiNetworks,
      wifiSigHist,
      wifiBands,
      wifiChannels,
      wifiHistory,
      dnsStatus,
      dnsServers,
      dnsStats,
      dnsQueries,
      secStats: secSnap.statistics,
      secAlerts,
      secEndpoints,
      speedDashboard,
      speedHistory,
      deviceStats,
      deviceList,
      deviceHistory,
      snapshotsCurrent,
      snapshotsPrev,
    };
  }

  public async maybeRecordSnapshot(): Promise<boolean> {
    if (!this.doc.settings.enablePeriodicSnapshots) return false;
    const nowMs = Date.now();
    const intervalMs = this.doc.settings.snapshotIntervalSecs * 1000;
    if (nowMs - this.lastSnapshotRecordedMs < intervalMs) return false;
    this.lastSnapshotRecordedMs = nowMs;

    const input = await this.collectInput(undefined);
    const dlRate = Number(input.overview.downloadSpeedBytesSec || 0);
    const ulRate = Number(input.overview.uploadSpeedBytesSec || 0);
    this.doc.snapshots.push({
      bucketTsMs: nowMs,
      interfaceName: input.selectedInterface,
      downloadBytesSec: dlRate,
      uploadBytesSec: ulRate,
      downloadedDeltaBytes: dlRate * this.doc.settings.snapshotIntervalSecs,
      uploadedDeltaBytes: ulRate * this.doc.settings.snapshotIntervalSecs,
      activeConnections: input.connections.length,
      dnsQueries: input.dnsQueries.length,
      dnsAvgLatencyMs: input.dnsStats?.avgResponseTimeMs ?? null,
      securityAlerts: input.secStats?.activeAlerts ?? 0,
      qualityScore: input.speedDashboard?.qualityScore?.score ?? null,
      latencyMs: input.speedDashboard?.latencyStats?.currentMs ?? null,
      wifiSignalDbm: input.wifiConn?.rssiDbm ?? null,
      onlineDevices: input.deviceStats?.onlineCount ?? null,
    });
    this.pruneAndSave();
    return true;
  }

  private buildTrafficSeriesData(input: Awaited<ReturnType<HostAnalyticsMonitor['collectInput']>>): {
    series: NetworkTrafficSeries;
    gapCount: number;
  } {
    const spanMs = Math.max(1000, input.window.endMs - input.window.startMs);
    const includeDate = spanMs > 24 * 3600_000;
    let points: NetworkTrafficSeriesPoint[] = [];
    let gapCount = 0;

    if (input.historyCurrent.length > 0) {
      let prevTs: number | null = null;
      const expectedStepMs = spanMs <= 3600_000 ? 15_000 : spanMs <= 24 * 3600_000 ? 180_000 : 3600_000;
      points = input.historyCurrent.map((p) => {
        const hasGap = prevTs !== null && p.timestamp - prevTs > expectedStepMs;
        if (hasGap) gapCount += 1;
        prevTs = p.timestamp;
        return {
          timestampMs: p.timestamp,
          label: p.timeLabel || formatTimeLabel(p.timestamp, includeDate),
          downloadBytesSec: Number(p.downloadBytesSec || 0),
          uploadBytesSec: Number(p.uploadBytesSec || 0),
          peakDownloadBytesSec: Number(p.peakDownloadBytesSec ?? p.downloadBytesSec ?? 0),
          peakUploadBytesSec: Number(p.peakUploadBytesSec ?? p.uploadBytesSec ?? 0),
          downloadedDeltaBytes: Number(p.downloadedDeltaBytes || 0),
          uploadedDeltaBytes: Number(p.uploadedDeltaBytes || 0),
          activeConnections: Number(p.activeConnections || 0),
          hasDataGap: hasGap,
        };
      });
    } else if (input.snapshotsCurrent.length > 0) {
      let prevTs: number | null = null;
      points = input.snapshotsCurrent.map((s) => {
        const hasGap = prevTs !== null && s.bucketTsMs - prevTs > this.doc.settings.snapshotIntervalSecs * 3000;
        if (hasGap) gapCount += 1;
        prevTs = s.bucketTsMs;
        return {
          timestampMs: s.bucketTsMs,
          label: formatTimeLabel(s.bucketTsMs, includeDate),
          downloadBytesSec: s.downloadBytesSec,
          uploadBytesSec: s.uploadBytesSec,
          peakDownloadBytesSec: s.downloadBytesSec,
          peakUploadBytesSec: s.uploadBytesSec,
          downloadedDeltaBytes: s.downloadedDeltaBytes,
          uploadedDeltaBytes: s.uploadedDeltaBytes,
          activeConnections: s.activeConnections,
          hasDataGap: hasGap,
        };
      });
    }

    let peakTs: number | null = null;
    let peakCombined = 0;
    let totalDl = 0;
    let totalUl = 0;
    for (const p of points) {
      totalDl += p.downloadedDeltaBytes;
      totalUl += p.uploadedDeltaBytes;
      const comb = p.downloadBytesSec + p.uploadBytesSec;
      if (comb > peakCombined) {
        peakCombined = comb;
        peakTs = p.timestampMs;
      }
    }
    if (points.length === 0) {
      totalDl = Number(input.overview.totalDownloadedBytes || 0);
      totalUl = Number(input.overview.totalUploadedBytes || 0);
    }

    return {
      series: {
        bucketLabel: spanMs <= 3600_000 ? 'Live samples' : spanMs <= 48 * 3600_000 ? '1m buckets' : '15m buckets',
        points,
        peakTimestampMs: peakTs,
        peakCombinedBytesSec: peakCombined,
        totalDownloadedBytes: totalDl,
        totalUploadedBytes: totalUl,
        gapCount,
      },
      gapCount,
    };
  }

  private computeCoverage(
    input: Awaited<ReturnType<HostAnalyticsMonitor['collectInput']>>,
    gapsDetected: number
  ): NetworkAnalyticsCoverage {
    const trafficStatus: CoverageState = input.historyCurrent.length >= 2 ? 'available' : 'partial';
    const appStatus: CoverageState = input.attributionStatus?.perProcessBytesSupported
      ? 'available'
      : input.processes.length > 0
      ? 'partial'
      : 'unavailable';
    const pktActive = Boolean(input.packetStatus?.capturing || input.packetRecent.length > 0);
    const pktStatus: CoverageState = pktActive ? 'available' : 'unavailable';
    const dnsStatus: CoverageState = input.dnsQueries.length > 0 ? 'available' : input.dnsStatus?.state === 'running' ? 'partial' : 'unavailable';
    const wifiStatus: CoverageState = !input.wifiCaps?.supported ? 'unavailable' : input.wifiConn?.connected ? 'available' : 'partial';
    const qualityStatus: CoverageState =
      (input.speedHistory?.speedTests?.length || 0) > 0 || (input.speedHistory?.latencySeries?.length || 0) > 0
        ? 'available'
        : 'partial';
    const devStatus: CoverageState = input.deviceList.length > 0 ? 'available' : 'partial';

    const modules: ModuleCoverageItem[] = [
      {
        moduleId: 'traffic',
        label: 'Interface Traffic & History',
        status: trafficStatus,
        coveragePercent: trafficStatus === 'available' ? 100 : 45,
        reason: trafficStatus === 'available' ? 'Measured via OS interface counters.' : 'Short window or initial polling; historical buckets still accumulating.',
        lastSampleMs: input.nowMs,
      },
      {
        moduleId: 'applications',
        label: 'Application Attribution',
        status: appStatus,
        coveragePercent: appStatus === 'available' ? 100 : appStatus === 'partial' ? 50 : 0,
        reason:
          input.attributionStatus?.limitationReason ||
          (appStatus === 'available' ? 'Per-process socket and byte accounting active.' : 'Socket ownership available; unprivileged kernel byte counters absent.'),
        lastSampleMs: input.processes.length > 0 ? input.nowMs : null,
      },
      {
        moduleId: 'packets',
        label: 'Live Packet Inspection',
        status: pktStatus,
        coveragePercent: pktStatus === 'available' ? 100 : 0,
        reason: pktStatus === 'available' ? `${input.packetRecent.length} packet(s) buffered from capture.` : 'Live capture inactive; endpoint byte volume is omitted rather than fabricated.',
        lastSampleMs: input.packetRecent[input.packetRecent.length - 1]?.timestampMs ?? null,
      },
      {
        moduleId: 'dns',
        label: 'DNS Monitor',
        status: dnsStatus,
        coveragePercent: dnsStatus === 'available' ? 100 : dnsStatus === 'partial' ? 35 : 0,
        reason: dnsStatus === 'available' ? `${input.dnsQueries.length} DNS transaction(s) observed.` : 'Opt-in DNS monitoring inactive; encrypted DoH/DoT payloads are not decrypted.',
        lastSampleMs: input.dnsQueries[0]?.timestampMs ?? null,
      },
      {
        moduleId: 'wifi',
        label: 'Wi-Fi Analyzer',
        status: wifiStatus,
        coveragePercent: wifiStatus === 'available' ? 100 : wifiStatus === 'partial' ? 50 : 0,
        reason: wifiStatus === 'unavailable' ? 'No active wireless interface detected on this host.' : 'Wireless telemetry collected from OS Wi-Fi subsystem.',
        lastSampleMs: wifiStatus !== 'unavailable' ? input.nowMs : null,
      },
      {
        moduleId: 'quality',
        label: 'Speed & Latency Quality',
        status: qualityStatus,
        coveragePercent: qualityStatus === 'available' ? 100 : 40,
        reason: qualityStatus === 'available' ? 'Latency/speed test records present.' : 'Waiting for user-initiated speed test or quality probe samples.',
        lastSampleMs: input.speedHistory?.latencySeries?.[0]?.timestampMs ?? null,
      },
      {
        moduleId: 'devices',
        label: 'LAN Device Discovery',
        status: devStatus,
        coveragePercent: devStatus === 'available' ? 100 : 40,
        reason: `${input.deviceList.length} LAN device(s) in discovery table.`,
        lastSampleMs: input.deviceList[0]?.lastSeenMs ?? null,
      },
    ];

    const avgPct = Number((modules.reduce((s, m) => s + m.coveragePercent, 0) / modules.length).toFixed(1));
    return {
      overallStatus: avgPct >= 75 ? 'available' : avgPct > 25 ? 'partial' : 'unavailable',
      overallCoveragePercent: avgPct,
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      retentionDays: this.doc.settings.retentionDays,
      observedSamples: input.historyCurrent.length + input.snapshotsCurrent.length,
      expectedSamples: Math.max(1, Math.floor((input.window.endMs - input.window.startMs) / 60_000)),
      gapsDetected,
      modules,
      methodologyNotes: [
        'All counters derive strictly from live OS telemetry and captured packets; unavailable metrics report null or unavailable instead of zero or synthetic extrapolation.',
        'Unattributed OS traffic is reported separately and never split artificially across running applications.',
      ],
    };
  }

  private buildPeriodComparison(
    input: Awaited<ReturnType<HostAnalyticsMonitor['collectInput']>>,
    curTraffic: NetworkTrafficSeries
  ): PeriodComparison | null {
    if (input.filter?.comparePrevious === false) return null;
    const prevPoints = input.historyPrev;
    const prevDl = prevPoints.length > 0 ? prevPoints.reduce((s, p) => s + Number(p.downloadedDeltaBytes || 0), 0) : null;
    const prevUl = prevPoints.length > 0 ? prevPoints.reduce((s, p) => s + Number(p.uploadedDeltaBytes || 0), 0) : null;
    const prevPeakDl = prevPoints.length > 0 ? Math.max(...prevPoints.map((p) => Number(p.peakDownloadBytesSec ?? p.downloadBytesSec ?? 0))) : null;
    const prevPeakUl = prevPoints.length > 0 ? Math.max(...prevPoints.map((p) => Number(p.peakUploadBytesSec ?? p.uploadBytesSec ?? 0))) : null;

    const curPeakDl = curTraffic.points.length > 0 ? Math.max(...curTraffic.points.map((p) => p.peakDownloadBytesSec)) : Number(input.overview.downloadSpeedBytesSec || 0);
    const curPeakUl = curTraffic.points.length > 0 ? Math.max(...curTraffic.points.map((p) => p.peakUploadBytesSec)) : Number(input.overview.uploadSpeedBytesSec || 0);

    const prevDns = input.dnsQueries.filter((q) => q.timestampMs >= input.window.prevStartMs && q.timestampMs < input.window.prevEndMs);
    const curDns = input.dnsQueries.filter((q) => q.timestampMs >= input.window.startMs && q.timestampMs <= input.window.endMs);

    return {
      previousStartMs: input.window.prevStartMs,
      previousEndMs: input.window.prevEndMs,
      previousCoveragePercent: prevPoints.length > 0 ? 100 : 0,
      downloadedBytes: computeDelta(curTraffic.totalDownloadedBytes, prevDl),
      uploadedBytes: computeDelta(curTraffic.totalUploadedBytes, prevUl),
      peakDownloadBytesSec: computeDelta(curPeakDl, prevPeakDl),
      peakUploadBytesSec: computeDelta(curPeakUl, prevPeakUl),
      dnsQueriesCount: computeDelta(curDns.length, prevPoints.length > 0 || prevDns.length > 0 ? prevDns.length : null),
      dnsAvgLatencyMs: computeDelta(input.dnsStats?.avgResponseTimeMs ?? null, null),
      securityAlertsCount: computeDelta(input.secStats?.activeAlerts ?? 0, null),
      qualityScore: computeDelta(input.speedDashboard?.qualityScore?.score ?? null, null),
    };
  }

  public async getOverview(filter?: AnalyticsFilterQuery): Promise<NetworkAnalyticsOverview> {
    const input = await this.collectInput(filter);
    const { series, gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);
    const comparison = this.buildPeriodComparison(input, series);
    const apps = this.buildApplicationsFromInput(input, coverage);
    const protos = this.buildProtocolsFromInput(input, coverage);
    const endpoints = this.buildEndpointsFromInput(input, coverage);
    const dns = this.buildDnsFromInput(input, coverage);

    const sumNullable = (vals: Array<number | null | undefined>): number | null => {
      let total: number | null = null;
      for (const v of vals) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          total = (total ?? 0) + v;
        }
      }
      return total;
    };
    const activeIfaces = input.interfaces.filter((i) => input.includeVirtual || !i.isVirtual);
    const rxErrors = sumNullable(activeIfaces.map((i) => i.rxErrors));
    const txErrors = sumNullable(activeIfaces.map((i) => i.txErrors));
    const rxDropped = sumNullable(activeIfaces.map((i) => i.rxDropped));
    const txDropped = sumNullable(activeIfaces.map((i) => i.txDropped));

    const avgDl = series.points.length > 0
      ? Math.round(series.points.reduce((s, p) => s + p.downloadBytesSec, 0) / series.points.length)
      : Number(input.overview.downloadSpeedBytesSec || 0);
    const avgUl = series.points.length > 0
      ? Math.round(series.points.reduce((s, p) => s + p.uploadBytesSec, 0) / series.points.length)
      : Number(input.overview.uploadSpeedBytesSec || 0);
    const peakDl = series.points.length > 0
      ? Math.max(...series.points.map((p) => p.peakDownloadBytesSec))
      : Number(input.overview.downloadSpeedBytesSec || 0);
    const peakUl = series.points.length > 0
      ? Math.max(...series.points.map((p) => p.peakUploadBytesSec))
      : Number(input.overview.uploadSpeedBytesSec || 0);

    const topApp = apps.applications[0] || null;
    const latestTest = (input.speedHistory?.speedTests || [])[0] || null;

    return {
      windowLabel: input.window.label,
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      selectedInterface: input.selectedInterface,
      includeVirtual: input.includeVirtual,
      totalDownloadedBytes: series.totalDownloadedBytes,
      totalUploadedBytes: series.totalUploadedBytes,
      combinedTrafficBytes: series.totalDownloadedBytes + series.totalUploadedBytes,
      currentDownloadBytesSec: Number(input.overview.downloadSpeedBytesSec || 0),
      currentUploadBytesSec: Number(input.overview.uploadSpeedBytesSec || 0),
      peakDownloadBytesSec: peakDl,
      peakUploadBytesSec: peakUl,
      averageDownloadBytesSec: avgDl,
      averageUploadBytesSec: avgUl,
      rxErrors,
      txErrors,
      rxDropped,
      txDropped,
      activeConnectionsCount: input.connections.filter((c) => c.state === 'ESTABLISHED' || c.state === 'ACTIVE').length,
      totalConnectionsCount: input.connections.length,
      listeningPortsCount: input.listeningPorts.length,
      activeApplicationsCount: input.processes.filter((p) => p.activeConnections > 0).length,
      measuredApplicationsCount: input.processes.filter((p) => p.isMeasured).length,
      perAppBytesSupported: Boolean(input.attributionStatus?.perProcessBytesSupported),
      dnsTotalQueries: dns.totalQueries,
      dnsMedianLatencyMs: dns.latencyMedianMs,
      dnsP95LatencyMs: dns.latencyP95Ms,
      dnsTimeoutRatePercent: dns.timeoutRatePercent,
      dnsServerFailureRatePercent: dns.serverFailureRatePercent,
      activeSecurityAlerts: Number(input.secStats?.activeAlerts || 0),
      criticalSecurityAlerts: Number(input.secStats?.criticalActive || 0),
      latestSpeedDownloadMbps: latestTest?.downloadMbps ?? null,
      latestSpeedUploadMbps: latestTest?.uploadMbps ?? null,
      latestLatencyMs: input.speedDashboard?.latencyStats?.currentMs ?? null,
      latestQualityScore: input.speedDashboard?.qualityScore?.score ?? null,
      stabilityState: String(input.speedDashboard?.stability?.state || 'Unknown'),
      discoveredDevicesTotal: Number(input.deviceStats?.totalDiscovered || input.deviceList.length),
      onlineDevicesCount: Number(input.deviceStats?.onlineCount || 0),
      unknownDevicesCount: Number(input.deviceStats?.unknownDevicesCount || 0),
      wifiConnected: Boolean(input.wifiConn?.connected),
      wifiSsid: input.wifiConn?.ssid || null,
      wifiSignalDbm: input.wifiConn?.rssiDbm ?? null,
      wifiBand: input.wifiConn?.band || null,
      topApplicationName: topApp?.name ?? null,
      topApplicationBytes: topApp?.combinedBytes ?? null,
      topProtocolLabel: protos.transportBreakdown[0]?.protocol ?? null,
      topEndpointIp: endpoints.endpoints[0]?.remoteIp ?? null,
      topDnsDomain: dns.topDomains[0]?.domain ?? null,
      comparison,
      coverage,
      generatedAtMs: input.nowMs,
    };
  }

  public async getTraffic(filter?: AnalyticsFilterQuery): Promise<NetworkTrafficAnalytics> {
    const input = await this.collectInput(filter);
    const { series, gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);
    const comparison = this.buildPeriodComparison(input, series);

    const filteredIfaces = input.interfaces.filter((i) => input.includeVirtual || !i.isVirtual);
    const grandTotal = filteredIfaces.reduce((s, i) => s + Number(i.totalDownloaded || 0) + Number(i.totalUploaded || 0), 0);
    const interfaces: InterfaceTrafficBreakdown[] = filteredIfaces.map((i) => {
      const dl = Number(i.totalDownloaded || 0);
      const ul = Number(i.totalUploaded || 0);
      return {
        interfaceName: i.name,
        displayName: i.displayName || i.name,
        interfaceType: i.interfaceType || 'Unknown',
        isUp: Boolean(i.isUp),
        isVirtual: Boolean(i.isVirtual),
        downloadedBytes: dl,
        uploadedBytes: ul,
        currentDownloadBytesSec: Number(i.downloadSpeed || 0),
        currentUploadBytesSec: Number(i.uploadSpeed || 0),
        peakDownloadBytesSec: Number(i.downloadSpeed || 0),
        peakUploadBytesSec: Number(i.uploadSpeed || 0),
        rxErrors: typeof i.rxErrors === 'number' && Number.isFinite(i.rxErrors) ? i.rxErrors : null,
        txErrors: typeof i.txErrors === 'number' && Number.isFinite(i.txErrors) ? i.txErrors : null,
        rxDropped: typeof i.rxDropped === 'number' && Number.isFinite(i.rxDropped) ? i.rxDropped : null,
        txDropped: typeof i.txDropped === 'number' && Number.isFinite(i.txDropped) ? i.txDropped : null,
        sharePercent: grandTotal > 0 ? Number((((dl + ul) / grandTotal) * 100).toFixed(1)) : 0,
      };
    });

    const avgDl = series.points.length > 0 ? Math.round(series.points.reduce((s, p) => s + p.downloadBytesSec, 0) / series.points.length) : Number(input.overview.downloadSpeedBytesSec || 0);
    const avgUl = series.points.length > 0 ? Math.round(series.points.reduce((s, p) => s + p.uploadBytesSec, 0) / series.points.length) : Number(input.overview.uploadSpeedBytesSec || 0);
    const peakDl = series.points.length > 0 ? Math.max(...series.points.map((p) => p.peakDownloadBytesSec)) : Number(input.overview.downloadSpeedBytesSec || 0);
    const peakUl = series.points.length > 0 ? Math.max(...series.points.map((p) => p.peakUploadBytesSec)) : Number(input.overview.uploadSpeedBytesSec || 0);

    return {
      windowLabel: input.window.label,
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      selectedInterface: input.selectedInterface,
      totalDownloadedBytes: series.totalDownloadedBytes,
      totalUploadedBytes: series.totalUploadedBytes,
      averageDownloadBytesSec: avgDl,
      averageUploadBytesSec: avgUl,
      peakDownloadBytesSec: peakDl,
      peakUploadBytesSec: peakUl,
      series,
      interfaces,
      comparison,
      coverage,
    };
  }

  public async getTrafficSeries(filter?: AnalyticsFilterQuery): Promise<NetworkTrafficSeries> {
    const input = await this.collectInput(filter);
    return this.buildTrafficSeriesData(input).series;
  }

  private buildProtocolsFromInput(
    input: Awaited<ReturnType<HostAnalyticsMonitor['collectInput']>>,
    coverage: NetworkAnalyticsCoverage
  ): NetworkProtocolStatistics {
    const transportMap = new Map<string, number>();
    const portMap = new Map<string, { port: number; proto: string; count: number; pkts: number; bytes: number }>();

    for (const c of input.connections) {
      const p = String(c.protocol || 'OTHER').toUpperCase();
      const base = p.startsWith('TCP') ? 'TCP' : p.startsWith('UDP') ? 'UDP' : p;
      transportMap.set(base, (transportMap.get(base) || 0) + 1);
      if (c.remotePort && c.remotePort > 0) {
        const k = `${base}:${c.remotePort}`;
        const cur = portMap.get(k) || { port: c.remotePort, proto: base, count: 0, pkts: 0, bytes: 0 };
        cur.count += 1;
        portMap.set(k, cur);
      }
    }

    const totalSockets = input.connections.length;
    const transportBreakdown: ProtocolShareItem[] = Array.from(transportMap.entries())
      .map(([protocol, count]) => ({
        protocol,
        layer: 'transport' as const,
        source: 'os_sockets' as const,
        connectionCount: count,
        packetCount: null,
        byteCount: null,
        sharePercent: totalSockets > 0 ? Number(((count / totalSockets) * 100).toFixed(1)) : 0,
        encrypted: null,
        notes: 'Socket-count distribution from live OS socket table (no inferred packet volume).',
      }))
      .sort((a, b) => b.connectionCount - a.connectionCount);

    const appProtoMap = new Map<string, { pkts: number; bytes: number; encrypted: boolean | null }>();
    let encPkts = 0;
    let plainPkts = 0;
    let uncPkts = 0;

    for (const pkt of input.packetRecent) {
      const p = String(pkt.protocol || 'OTHER').toUpperCase();
      const isEnc = ['TLS', 'QUIC', 'SSH', 'HTTPS'].includes(p) ? true : ['DNS', 'HTTP', 'ARP', 'ICMP', 'ICMPV6', 'DHCP', 'MDNS', 'NTP'].includes(p) ? false : null;
      if (isEnc === true) encPkts += 1;
      else if (isEnc === false) plainPkts += 1;
      else uncPkts += 1;

      const cur = appProtoMap.get(p) || { pkts: 0, bytes: 0, encrypted: isEnc };
      cur.pkts += 1;
      cur.bytes += Number(pkt.length || 0);
      appProtoMap.set(p, cur);
    }

    const totalPkts = input.packetRecent.length;
    const applicationBreakdown: ProtocolShareItem[] = Array.from(appProtoMap.entries())
      .map(([protocol, d]) => ({
        protocol,
        layer: 'application' as const,
        source: 'packet_capture' as const,
        connectionCount: 0,
        packetCount: d.pkts,
        byteCount: d.bytes,
        sharePercent: totalPkts > 0 ? Number(((d.pkts / totalPkts) * 100).toFixed(1)) : 0,
        encrypted: d.encrypted,
        notes: 'Header/port inspection from captured frames; encrypted payloads are never decrypted.',
      }))
      .sort((a, b) => (b.packetCount || 0) - (a.packetCount || 0));

    const topPorts: PortDistributionItem[] = Array.from(portMap.values())
      .map((x) => ({
        port: x.port,
        serviceHint: serviceHintPort(x.port),
        protocol: x.proto,
        connectionCount: x.count,
        packetCount: x.pkts > 0 ? x.pkts : null,
        byteCount: x.bytes > 0 ? x.bytes : null,
      }))
      .sort((a, b) => b.connectionCount - a.connectionCount)
      .slice(0, 20);

    return {
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      socketBasedAvailable: totalSockets > 0,
      packetBasedAvailable: totalPkts > 0,
      totalActiveSockets: totalSockets,
      totalCapturedPackets: totalPkts,
      transportBreakdown,
      applicationBreakdown,
      topPorts,
      encryptedVsPlaintext: {
        available: totalPkts > 0,
        source: totalPkts > 0 ? 'packet_capture' : 'unavailable',
        encryptedPackets: encPkts,
        plaintextHeaderPackets: plainPkts,
        unclassifiedPackets: uncPkts,
        encryptedPercent: totalPkts > 0 ? Number(((encPkts / totalPkts) * 100).toFixed(1)) : null,
        note: totalPkts > 0
          ? 'Encrypted status identifies TLS/QUIC/SSH headers vs plaintext control protocols; TLS/QUIC payloads remain opaque.'
          : 'Start packet capture to observe packet-level protocol and encryption header breakdowns.',
      },
      methodologyNote: 'Transport shares come from OS socket tables; application protocol shares come strictly from packet headers when live capture is active.',
      coverage,
    };
  }

  public async getProtocols(filter?: AnalyticsFilterQuery): Promise<NetworkProtocolStatistics> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);
    return this.buildProtocolsFromInput(input, coverage);
  }

  private buildApplicationsFromInput(
    input: Awaited<ReturnType<HostAnalyticsMonitor['collectInput']>>,
    coverage: NetworkAnalyticsCoverage
  ): NetworkApplicationAnalytics {
    const entries: ApplicationAnalyticsEntry[] = [];
    const byKey = new Map<string, ApplicationAnalyticsEntry>();

    for (const p of input.processes) {
      const k = p.identity?.applicationKey || p.name.toLowerCase();
      const dl = p.isMeasured ? Number(p.totalDownloadedBytes ?? 0) : null;
      const ul = p.isMeasured ? Number(p.totalUploadedBytes ?? 0) : null;
      const comb = dl !== null && ul !== null ? dl + ul : null;
      byKey.set(k, {
        applicationKey: k,
        name: p.name,
        executablePath: p.executablePath ?? null,
        category: p.category || 'app',
        isMeasured: Boolean(p.isMeasured),
        measurementSource: p.measurementSource || 'socket_ownership_only',
        downloadedBytes: dl,
        uploadedBytes: ul,
        combinedBytes: comb,
        currentDownloadBytesSec: p.isMeasured ? (p.downloadSpeedBytesSec ?? null) : null,
        currentUploadBytesSec: p.isMeasured ? (p.uploadSpeedBytesSec ?? null) : null,
        peakDownloadBytesSec: p.isMeasured ? (p.downloadSpeedBytesSec ?? null) : null,
        peakUploadBytesSec: p.isMeasured ? (p.uploadSpeedBytesSec ?? null) : null,
        sharePercent: p.trafficSharePercent ?? null,
        activeConnections: Number(p.activeConnections || 0),
        protocols: Array.isArray(p.protocols) ? p.protocols : [],
        lastSeenMs: input.nowMs,
      });
    }

    for (const h of input.appsCurrent) {
      if (!byKey.has(h.applicationKey)) {
        const comb = h.isMeasured ? Number(h.totalDownloadedBytes + h.totalUploadedBytes) : null;
        byKey.set(h.applicationKey, {
          applicationKey: h.applicationKey,
          name: h.name,
          executablePath: h.executablePath ?? null,
          category: 'app',
          isMeasured: Boolean(h.isMeasured),
          measurementSource: h.isMeasured ? 'process_io_history' : 'socket_ownership_only',
          downloadedBytes: h.isMeasured ? h.totalDownloadedBytes : null,
          uploadedBytes: h.isMeasured ? h.totalUploadedBytes : null,
          combinedBytes: comb,
          currentDownloadBytesSec: h.isMeasured ? h.peakDownloadBytesSec : null,
          currentUploadBytesSec: h.isMeasured ? h.peakUploadBytesSec : null,
          peakDownloadBytesSec: h.isMeasured ? h.peakDownloadBytesSec : null,
          peakUploadBytesSec: h.isMeasured ? h.peakUploadBytesSec : null,
          sharePercent: null,
          activeConnections: 0,
          protocols: [],
          lastSeenMs: h.lastSeenMs,
        });
      }
    }

    entries.push(...byKey.values());
    entries.sort((a, b) => (b.combinedBytes ?? -1) - (a.combinedBytes ?? -1) || b.activeConnections - a.activeConnections);

    const perSupported = Boolean(input.attributionStatus?.perProcessBytesSupported);
    const measuredApps = entries.filter((e) => e.isMeasured);
    const totalDl = perSupported ? measuredApps.reduce((s, e) => s + (e.downloadedBytes || 0), 0) : null;
    const totalUl = perSupported ? measuredApps.reduce((s, e) => s + (e.uploadedBytes || 0), 0) : null;
    const interfaceTotal = Number(input.overview.totalDownloadedBytes || 0) + Number(input.overview.totalUploadedBytes || 0);
    const unattributed = totalDl !== null && totalUl !== null ? Math.max(0, interfaceTotal - (totalDl + totalUl)) : null;

    const topTimelineSeries = entries.slice(0, 5).map((e) => {
      const ph = hostNetworkMonitor.getProcessHistory(input.window.label === '5m' ? '5m' : '1h', undefined, e.applicationKey);
      return {
        applicationKey: e.applicationKey,
        name: e.name,
        points: (ph.points || []).map((pt) => ({
          timestampMs: pt.timestamp,
          label: pt.timeLabel,
          bytesPerSec: Number(pt.downloadBytesSec || 0) + Number(pt.uploadBytesSec || 0),
        })),
      };
    });

    return {
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      perProcessBytesSupported: perSupported,
      attributionNote:
        input.attributionStatus?.limitationReason ||
        (perSupported
          ? 'Per-application byte counters enabled; unattributed kernel/network overhead is shown separately.'
          : 'Socket ownership is active; per-application byte throughput is null because host lacks privileged socket-level byte counters.'),
      totalMeasuredDownloadedBytes: totalDl,
      totalMeasuredUploadedBytes: totalUl,
      unattributedSystemBytes: unattributed,
      applications: entries.slice(0, 50),
      topTimelineSeries,
      coverage,
    };
  }

  public async getApplications(filter?: AnalyticsFilterQuery): Promise<NetworkApplicationAnalytics> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);
    return this.buildApplicationsFromInput(input, coverage);
  }

  private buildEndpointsFromInput(
    input: Awaited<ReturnType<HostAnalyticsMonitor['collectInput']>>,
    coverage: NetworkAnalyticsCoverage
  ): NetworkEndpointAnalytics {
    const map = new Map<string, {
      remoteIp: string;
      resolvedDomain: string | null;
      activeConns: number;
      histEvents: number;
      protos: Set<string>;
      ports: Set<number>;
      apps: Set<string>;
      pktBytes: number | null;
      pktCount: number | null;
      dnsCount: number;
      alerts: number;
      firstSeen: number | null;
      lastSeen: number | null;
    }>();

    const ensure = (ip: string) => {
      let e = map.get(ip);
      if (!e) {
        e = {
          remoteIp: ip,
          resolvedDomain: null,
          activeConns: 0,
          histEvents: 0,
          protos: new Set(),
          ports: new Set(),
          apps: new Set(),
          pktBytes: null,
          pktCount: null,
          dnsCount: 0,
          alerts: 0,
          firstSeen: null,
          lastSeen: null,
        };
        map.set(ip, e);
      }
      return e;
    };

    for (const c of input.connections) {
      if (!c.remoteAddress || c.remoteAddress === '*' || c.remoteAddress === '0.0.0.0' || c.remoteAddress === '::') continue;
      const e = ensure(c.remoteAddress);
      e.activeConns += 1;
      e.protos.add(c.protocol);
      if (c.remotePort) e.ports.add(c.remotePort);
      if (c.processName) e.apps.add(c.processName);
      e.firstSeen = e.firstSeen === null ? c.createdAtMs : Math.min(e.firstSeen, c.createdAtMs);
      e.lastSeen = e.lastSeen === null ? c.lastSeenMs : Math.max(e.lastSeen, c.lastSeenMs);
    }

    for (const q of input.dnsQueries) {
      for (const ip of q.resolvedIps || []) {
        const e = ensure(ip);
        if (!e.resolvedDomain && q.domain) e.resolvedDomain = q.domain;
        e.dnsCount += 1;
      }
    }

    for (const pkt of input.packetRecent) {
      if (pkt.destinationAddress && pkt.destinationAddress !== 'unknown') {
        const e = ensure(pkt.destinationAddress);
        e.pktBytes = (e.pktBytes ?? 0) + Number(pkt.length || 0);
        e.pktCount = (e.pktCount ?? 0) + 1;
      }
    }

    for (const a of input.secAlerts) {
      const rip = a.primaryEvidence?.remoteAddress;
      if (rip && map.has(rip)) {
        map.get(rip)!.alerts += 1;
      }
    }

    const endpoints: EndpointAnalyticsEntry[] = Array.from(map.values())
      .map((e) => ({
        remoteIp: e.remoteIp,
        resolvedDomain: e.resolvedDomain,
        ipClassification: classifyIp(e.remoteIp),
        activeConnections: e.activeConns,
        historicalEvents: e.histEvents,
        protocols: Array.from(e.protos),
        remotePorts: Array.from(e.ports).sort((a, b) => a - b),
        associatedApps: Array.from(e.apps),
        packetBytesObserved: e.pktBytes,
        packetCountObserved: e.pktCount,
        dnsQueriesObserved: e.dnsCount,
        alertCount: e.alerts,
        firstSeenMs: e.firstSeen,
        lastSeenMs: e.lastSeen,
        active: e.activeConns > 0,
      }))
      .sort((a, b) => (b.packetBytesObserved ?? 0) - (a.packetBytesObserved ?? 0) || b.activeConnections - a.activeConnections)
      .slice(0, 60);

    const protos = this.buildProtocolsFromInput(input, coverage);

    return {
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      totalUniqueEndpoints: endpoints.length,
      activeEndpointsCount: endpoints.filter((e) => e.active).length,
      publicEndpointsCount: endpoints.filter((e) => e.ipClassification === 'public').length,
      privateEndpointsCount: endpoints.filter((e) => e.ipClassification === 'private').length,
      endpointsWithAlerts: endpoints.filter((e) => e.alertCount > 0).length,
      byteMeasurementNote:
        input.packetRecent.length > 0
          ? 'Endpoint byte volumes reflect packets observed in live capture; uncaptured sockets report null bytes.'
          : 'OS socket APIs do not expose per-remote-IP byte counts without live packet capture; byte counts are null.',
      endpoints,
      topPorts: protos.topPorts,
      coverage,
    };
  }

  public async getEndpoints(filter?: AnalyticsFilterQuery): Promise<NetworkEndpointAnalytics> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);
    return this.buildEndpointsFromInput(input, coverage);
  }

  private buildDnsFromInput(
    input: Awaited<ReturnType<HostAnalyticsMonitor['collectInput']>>,
    coverage: NetworkAnalyticsCoverage
  ): NetworkDnsAnalytics {
    const filtered = input.dnsQueries.filter(
      (q) => q.timestampMs >= input.window.startMs && q.timestampMs <= input.window.endMs
    );
    let answered = 0;
    let nxdomain = 0;
    let servfail = 0;
    let timeout = 0;
    let encryptedTransport = 0;
    let plainDns = 0;
    const rtts: number[] = [];
    const domMap = new Map<string, { q: number; nx: number; fail: number; to: number; rtts: number[]; last: number }>();
    const qtypeMap = new Map<string, number>();
    const rcodeMap = new Map<string, number>();
    const srvMap = new Map<string, { q: number; fail: number; to: number; rtts: number[] }>();

    for (const q of filtered) {
      const rc = String(q.responseCode || (q.status === 'timeout' ? 'TIMEOUT' : 'UNKNOWN')).toUpperCase();
      if (q.status === 'timeout') timeout += 1;
      else if (rc === 'NXDOMAIN') nxdomain += 1;
      else if (rc === 'SERVFAIL' || rc === 'REFUSED' || rc === 'FORMERR') servfail += 1;
      else if (q.status === 'completed' || rc === 'NOERROR') answered += 1;

      if (q.transport === 'DoH' || q.transport === 'DoT' || q.transport === 'DoQ') encryptedTransport += 1;
      else plainDns += 1;

      if (q.responseTimeMs != null && Number.isFinite(q.responseTimeMs)) rtts.push(q.responseTimeMs);

      qtypeMap.set(q.queryType || 'A', (qtypeMap.get(q.queryType || 'A') || 0) + 1);
      rcodeMap.set(rc, (rcodeMap.get(rc) || 0) + 1);

      const d = domMap.get(q.domain) || { q: 0, nx: 0, fail: 0, to: 0, rtts: [], last: 0 };
      d.q += 1;
      if (rc === 'NXDOMAIN') d.nx += 1;
      if (rc === 'SERVFAIL' || rc === 'REFUSED') d.fail += 1;
      if (q.status === 'timeout') d.to += 1;
      if (q.responseTimeMs != null) d.rtts.push(q.responseTimeMs);
      d.last = Math.max(d.last, q.timestampMs);
      domMap.set(q.domain, d);

      const srv = q.dnsServer || 'system-resolver';
      const s = srvMap.get(srv) || { q: 0, fail: 0, to: 0, rtts: [] };
      s.q += 1;
      if (rc === 'SERVFAIL' || rc === 'REFUSED') s.fail += 1;
      if (q.status === 'timeout') s.to += 1;
      if (q.responseTimeMs != null) s.rtts.push(q.responseTimeMs);
      srvMap.set(srv, s);
    }

    rtts.sort((a, b) => a - b);
    const total = filtered.length;
    const p95Idx = total > 0 ? Math.min(rtts.length - 1, Math.floor(rtts.length * 0.95)) : 0;

    return {
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      monitoringActive: input.dnsStatus?.state === 'running',
      captureStatus: String(input.dnsStatus?.state || 'Disabled'),
      totalQueries: total,
      answeredCount: answered,
      nxdomainCount: nxdomain,
      servfailCount: servfail,
      timeoutCount: timeout,
      timeoutRatePercent: total > 0 ? Number(((timeout / total) * 100).toFixed(2)) : null,
      serverFailureRatePercent: total > 0 ? Number(((servfail / total) * 100).toFixed(2)) : null,
      nxdomainRatePercent: total > 0 ? Number(((nxdomain / total) * 100).toFixed(2)) : null,
      latencyMinMs: rtts.length > 0 ? rtts[0] : null,
      latencyMedianMs: rtts.length > 0 ? rtts[Math.floor(rtts.length / 2)] : null,
      latencyAverageMs: rtts.length > 0 ? Number((rtts.reduce((s, v) => s + v, 0) / rtts.length).toFixed(2)) : null,
      latencyP95Ms: rtts.length > 0 ? rtts[p95Idx] : null,
      latencyMaxMs: rtts.length > 0 ? rtts[rtts.length - 1] : null,
      encryptedTransportCount: encryptedTransport,
      plainDnsCount: plainDns,
      topDomains: Array.from(domMap.entries())
        .map(([domain, d]) => ({
          domain,
          queryCount: d.q,
          nxdomainCount: d.nx,
          failureCount: d.fail,
          timeoutCount: d.to,
          avgLatencyMs: d.rtts.length > 0 ? Number((d.rtts.reduce((s, v) => s + v, 0) / d.rtts.length).toFixed(2)) : null,
          lastSeenMs: d.last,
        }))
        .sort((a, b) => b.queryCount - a.queryCount)
        .slice(0, 20),
      queryTypeBreakdown: Array.from(qtypeMap.entries())
        .map(([queryType, count]) => ({
          queryType,
          count,
          sharePercent: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
        }))
        .sort((a, b) => b.count - a.count),
      responseCodeBreakdown: Array.from(rcodeMap.entries())
        .map(([responseCode, count]) => ({
          responseCode,
          count,
          sharePercent: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
        }))
        .sort((a, b) => b.count - a.count),
      serverBreakdown: Array.from(srvMap.entries())
        .map(([server, s]) => ({
          server,
          queryCount: s.q,
          avgLatencyMs: s.rtts.length > 0 ? Number((s.rtts.reduce((a, b) => a + b, 0) / s.rtts.length).toFixed(2)) : null,
          failureCount: s.fail,
          timeoutCount: s.to,
        }))
        .sort((a, b) => b.queryCount - a.queryCount),
      timeline: [],
      limitationsNote:
        'DNS timeouts are tracked distinctly from authoritative NXDOMAIN/SERVFAIL responses; encrypted DoH/DoT/DoQ payloads are not decrypted.',
      coverage,
    };
  }

  public async getDns(filter?: AnalyticsFilterQuery): Promise<NetworkDnsAnalytics> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);
    return this.buildDnsFromInput(input, coverage);
  }

  public async getDevices(filter?: AnalyticsFilterQuery): Promise<NetworkDeviceAnalytics> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);

    const vendorMap = new Map<string, number>();
    const catMap = new Map<string, number>();
    let online = 0;
    let offline = 0;
    let trusted = 0;
    let unknown = 0;
    let ignored = 0;

    for (const d of input.deviceList) {
      if (d.availability.status === 'online') online += 1;
      else offline += 1;
      if (d.isTrusted) trusted += 1;
      else if (d.isIgnored) ignored += 1;
      else unknown += 1;
      const v = d.identity.vendor || 'Unknown';
      vendorMap.set(v, (vendorMap.get(v) || 0) + 1);
      const c = d.identity.effectiveCategory || 'unknown';
      catMap.set(c, (catMap.get(c) || 0) + 1);
    }

    const recentChanges = (input.deviceHistory?.events || []).slice(0, 30).map((ev) => ({
      id: ev.id,
      timestampMs: ev.timestampMs,
      deviceName: ev.deviceLabel || ev.newValue || ev.deviceId,
      ipAddress: ev.newValue || ev.previousValue || 'unknown',
      macAddress: null,
      eventType: ev.eventType,
      summary: ev.detail,
    }));

    return {
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      totalDiscovered: input.deviceList.length,
      onlineCount: online,
      offlineCount: offline,
      trustedCount: trusted,
      unknownCount: unknown,
      ignoredCount: ignored,
      ipChangesCount: (input.deviceHistory?.events || []).filter((e) => e.eventType === 'ip_changed').length,
      vendorBreakdown: Array.from(vendorMap.entries()).map(([vendor, count]) => ({ vendor, count })).sort((a, b) => b.count - a.count),
      categoryBreakdown: Array.from(catMap.entries()).map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
      availabilityTimeline: input.snapshotsCurrent
        .filter((s) => s.onlineDevices != null)
        .map((s) => ({
          timestampMs: s.bucketTsMs,
          label: formatTimeLabel(s.bucketTsMs, false),
          onlineCount: s.onlineDevices || 0,
          offlineCount: Math.max(0, input.deviceList.length - (s.onlineDevices || 0)),
          totalCount: input.deviceList.length,
        })),
      recentChanges,
      coverage,
    };
  }

  public async getWifi(filter?: AnalyticsFilterQuery): Promise<NetworkWifiAnalytics> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);

    const samples = (input.wifiSigHist?.points || []).filter(
      (s: any) => s.timestampMs >= input.window.startMs && s.timestampMs <= input.window.endMs
    );
    const rssis = samples.map((s: any) => s.rssiDbm).filter((v: any): v is number => v != null);

    return {
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      supported: Boolean(input.wifiCaps?.supported),
      connected: Boolean(input.wifiConn?.connected),
      activeInterface: input.wifiConn?.interfaceName ?? null,
      currentSsid: input.wifiConn?.ssid ?? null,
      currentBssid: input.wifiConn?.bssid ?? null,
      currentBand: input.wifiConn?.band ?? null,
      currentChannel: input.wifiConn?.channel ?? null,
      currentRssiDbm: input.wifiConn?.rssiDbm ?? null,
      currentSignalQualityPercent: input.wifiConn?.signalPercent ?? null,
      txRateMbps: input.wifiConn?.txRateMbps ?? null,
      rxRateMbps: input.wifiConn?.rxRateMbps ?? null,
      security: input.wifiConn?.security ?? null,
      minSignalDbm: rssis.length > 0 ? Math.min(...rssis) : null,
      avgSignalDbm: rssis.length > 0 ? Number((rssis.reduce((s: number, v: number) => s + v, 0) / rssis.length).toFixed(1)) : null,
      maxSignalDbm: rssis.length > 0 ? Math.max(...rssis) : null,
      apSwitchesCount: 0,
      bandStats: (input.wifiBands?.bands || []).map((b: any) => ({
        band: b.bandLabel || b.band,
        networkCount: Number(b.apCount || 0),
        congestionLabel: `${b.apCount || 0} AP(s)`,
      })),
      channelCongestion: [
        ...(input.wifiChannels?.channels24ghz || []),
        ...(input.wifiChannels?.channels5ghz || []),
        ...(input.wifiChannels?.channels6ghz || []),
      ].map((c: any) => ({
        channel: c.channel,
        band: c.bandLabel || c.band,
        apCount: c.nearbyApCount || 0,
        overlappingCount: c.overlappingApCount || 0,
      })),
      signalTimeline: samples.map((s: any) => ({
        timestampMs: s.timestampMs,
        label: formatTimeLabel(s.timestampMs, false),
        rssiDbm: s.rssiDbm ?? null,
        signalPercent: s.signalPercent ?? null,
        txRateMbps: s.txRateMbps ?? null,
        rxRateMbps: s.rxRateMbps ?? null,
      })),
      limitationsNote: input.wifiCaps?.supported
        ? 'Channel congestion reflects observed nearby BSSID density from beacon scans, not RF spectrum airtime.'
        : 'Wireless telemetry unavailable because no Wi-Fi adapter was detected.',
      coverage,
    };
  }

  public async getQuality(filter?: AnalyticsFilterQuery): Promise<NetworkQualityAnalytics> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    const coverage = this.computeCoverage(input, gapCount);

    const tests = (input.speedHistory?.speedTests || []).filter(
      (t: any) => t.startedAtMs >= input.window.startMs && t.startedAtMs <= input.window.endMs
    );
    const probes = (input.speedHistory?.latencySeries || []).filter(
      (l: any) => l.timestampMs >= input.window.startMs && l.timestampMs <= input.window.endMs
    );
    const dls = tests.map((t: any) => t.downloadMbps).filter((v: any): v is number => v != null);
    const uls = tests.map((t: any) => t.uploadMbps).filter((v: any): v is number => v != null);
    const rtts = probes.map((p: any) => p.rttMs).filter((v: any): v is number => v != null).sort((a: number, b: number) => a - b);
    const latestTest = tests[0] || (input.speedHistory?.speedTests || [])[0] || null;
    const methods = Array.from(new Set<string>(probes.map((p: any) => String(p.method || 'tcp'))));

    return {
      windowStartMs: input.window.startMs,
      windowEndMs: input.window.endMs,
      testsCompleted: tests.length,
      probesRecorded: probes.length,
      latestDownloadMbps: latestTest?.downloadMbps ?? null,
      latestUploadMbps: latestTest?.uploadMbps ?? null,
      avgDownloadMbps: dls.length > 0 ? Number((dls.reduce((a: number, b: number) => a + b, 0) / dls.length).toFixed(2)) : null,
      avgUploadMbps: uls.length > 0 ? Number((uls.reduce((a: number, b: number) => a + b, 0) / uls.length).toFixed(2)) : null,
      latestLatencyMs: input.speedDashboard?.latencyStats?.currentMs ?? null,
      medianLatencyMs: rtts.length > 0 ? rtts[Math.floor(rtts.length / 2)] : null,
      p95LatencyMs: rtts.length > 0 ? rtts[Math.min(rtts.length - 1, Math.floor(rtts.length * 0.95))] : null,
      latestJitterMs: input.speedDashboard?.jitter?.currentJitterMs ?? null,
      packetLossPercent: input.speedDashboard?.packetLoss?.packetLossPercent ?? null,
      latestQualityScore: input.speedDashboard?.qualityScore?.score ?? null,
      stabilityState: String(input.speedDashboard?.stability?.state || 'Unknown'),
      probeMethodsObserved: methods,
      speedTimeline: tests.slice(0, 30).reverse().map((t: any) => ({
        timestampMs: t.startedAtMs,
        label: formatTimeLabel(t.startedAtMs, true),
        downloadMbps: t.downloadMbps ?? null,
        uploadMbps: t.uploadMbps ?? null,
        idleLatencyMs: t.idleLatencyMs ?? null,
        loadedLatencyMs: t.loadedDownloadLatencyMs ?? null,
        qualityScore: null,
        serverName: t.server?.name || 'Custom',
        status: t.status || 'completed',
      })),
      latencyTimeline: probes.slice(0, 120).reverse().map((p: any) => ({
        timestampMs: p.timestampMs,
        label: formatTimeLabel(p.timestampMs, false),
        rttMs: p.rttMs ?? null,
        target: p.targetHost || p.targetId || 'target',
        method: String(p.method || 'tcp'),
        success: Boolean(p.success),
      })),
      limitationsNote: 'Speed tests run only when manually triggered; background latency probes clearly state ICMP vs TCP vs HTTP fallback.',
      coverage,
    };
  }

  public async getConversations(filter?: AnalyticsFilterQuery): Promise<NetworkConversation[]> {
    const input = await this.collectInput(filter);
    return input.connections.slice(0, 200).map((c) => ({
      id: c.id,
      protocol: c.protocol,
      addressA: c.localAddress,
      portA: c.localPort,
      addressB: c.remoteAddress,
      portB: c.remotePort ?? null,
      source: 'os_socket',
      state: c.state,
      applicationName: c.processName ?? null,
      pid: c.pid ?? null,
      packetsAtoB: c.packetsTx ?? null,
      packetsBtoA: c.packetsRx ?? null,
      bytesAtoB: c.txBytesTotal ?? null,
      bytesBtoA: c.rxBytesTotal ?? null,
      totalPackets: c.packetsRx != null && c.packetsTx != null ? c.packetsRx + c.packetsTx : null,
      totalBytes: c.rxBytesTotal != null && c.txBytesTotal != null ? c.rxBytesTotal + c.txBytesTotal : null,
      firstSeenMs: c.createdAtMs ?? null,
      lastSeenMs: c.lastSeenMs ?? null,
    }));
  }

  public async getTimeline(filter?: AnalyticsFilterQuery): Promise<NetworkTimelinePoint[]> {
    const input = await this.collectInput(filter);
    if (input.snapshotsCurrent.length > 0) {
      return input.snapshotsCurrent.map((s) => ({
        timestampMs: s.bucketTsMs,
        label: formatTimeLabel(s.bucketTsMs, false),
        downloadBytesSec: s.downloadBytesSec,
        uploadBytesSec: s.uploadBytesSec,
        activeConnections: s.activeConnections,
        dnsQueries: s.dnsQueries,
        securityAlerts: s.securityAlerts,
        latencyMs: s.latencyMs,
        wifiSignalDbm: s.wifiSignalDbm,
        onlineDevices: s.onlineDevices,
      }));
    }
    return input.historyCurrent.slice(-40).map((p) => ({
      timestampMs: p.timestamp,
      label: p.timeLabel,
      downloadBytesSec: p.downloadBytesSec,
      uploadBytesSec: p.uploadBytesSec,
      activeConnections: p.activeConnections,
      dnsQueries: 0,
      securityAlerts: 0,
      latencyMs: null,
      wifiSignalDbm: null,
      onlineDevices: null,
    }));
  }

  public async getCoverage(filter?: AnalyticsFilterQuery): Promise<NetworkAnalyticsCoverage> {
    const input = await this.collectInput(filter);
    const { gapCount } = this.buildTrafficSeriesData(input);
    return this.computeCoverage(input, gapCount);
  }

  public async generateReport(req: NetworkAnalyticsReportRequest): Promise<NetworkAnalyticsReport> {
    const filter = req.filter || undefined;
    const overview = await this.getOverview(filter);
    const traffic = await this.getTraffic(filter);
    const protocols = await this.getProtocols(filter);
    const applications = await this.getApplications(filter);
    const endpoints = await this.getEndpoints(filter);
    const dns = await this.getDns(filter);
    const devices = await this.getDevices(filter);
    const wifi = await this.getWifi(filter);
    const quality = await this.getQuality(filter);

    const fmt: 'json' | 'csv' | 'markdown' =
      req.format === 'json' || req.format === 'csv' ? req.format : 'markdown';
    const title = req.title?.trim() || 'SysMon Pro Network Analytics Report';
    const nowMs = Date.now();
    let content = '';

    if (fmt === 'json') {
      content = JSON.stringify(
        { title, generatedAtMs: nowMs, overview, traffic, protocols, applications, endpoints, dns, devices, wifi, quality },
        null,
        2
      );
    } else if (fmt === 'csv') {
      const rows = [
        'Section,Metric,Value,Detail',
        `Overview,Window,${csvEscape(overview.windowLabel)},${overview.windowStartMs}..${overview.windowEndMs}`,
        `Overview,TotalDownloadedBytes,${overview.totalDownloadedBytes},${csvEscape(overview.selectedInterface)}`,
        `Overview,TotalUploadedBytes,${overview.totalUploadedBytes},${csvEscape(overview.selectedInterface)}`,
        `Overview,CoveragePercent,${overview.coverage.overallCoveragePercent},${overview.coverage.overallStatus}`,
        `DNS,TotalQueries,${dns.totalQueries},Answered=${dns.answeredCount} Timeouts=${dns.timeoutCount}`,
        `Security,ActiveAlerts,${overview.activeSecurityAlerts},Critical=${overview.criticalSecurityAlerts}`,
        `Devices,Discovered,${devices.totalDiscovered},Online=${devices.onlineCount} Unknown=${devices.unknownCount}`,
      ];
      content = rows.join('\n');
    } else {
      content = [
        `# ${title}`,
        ``,
        `- **Generated**: ${new Date(nowMs).toISOString()}`,
        `- **Window**: ${overview.windowLabel} (${overview.selectedInterface})`,
        `- **Coverage**: ${overview.coverage.overallCoveragePercent}% (${overview.coverage.overallStatus})`,
        ``,
        `## Traffic Summary`,
        `- Downloaded: ${overview.totalDownloadedBytes} bytes (Avg ${overview.averageDownloadBytesSec} B/s, Peak ${overview.peakDownloadBytesSec} B/s)`,
        `- Uploaded: ${overview.totalUploadedBytes} bytes (Avg ${overview.averageUploadBytesSec} B/s, Peak ${overview.peakUploadBytesSec} B/s)`,
        `- Active Connections: ${overview.activeConnectionsCount} / Total Sockets: ${overview.totalConnectionsCount}`,
        ``,
        `## DNS & Quality`,
        `- DNS Queries: ${dns.totalQueries}, Answered: ${dns.answeredCount}, Timeouts: ${dns.timeoutCount}, NXDOMAIN: ${dns.nxdomainCount}`,
        `- Latest Quality Score: ${quality.latestQualityScore ?? 'Unavailable'} (${quality.stabilityState})`,
        `- Devices Online: ${devices.onlineCount}/${devices.totalDiscovered} (Unknown: ${devices.unknownCount})`,
      ].join('\n');
    }

    let filePath: string | null = null;
    if (req.saveToFilePath && req.saveToFilePath.trim()) {
      const resolved = validateSafePath(req.saveToFilePath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, content, 'utf8');
      filePath = resolved;
    }

    const report: NetworkAnalyticsReport = {
      id: `rep-${nowMs}`,
      title,
      generatedAtMs: nowMs,
      format: fmt,
      windowLabel: overview.windowLabel,
      windowStartMs: overview.windowStartMs,
      windowEndMs: overview.windowEndMs,
      filePath,
      bytesSize: Buffer.byteLength(content, 'utf8'),
      previewContent: content,
      overview,
    };
    this.doc.reports.push(report);
    this.pruneAndSave();
    return report;
  }

  public async exportSection(
    section: string,
    format: 'json' | 'csv' | 'markdown',
    filePath?: string | null,
    filter?: AnalyticsFilterQuery
  ): Promise<NetworkAnalyticsExportResult> {
    try {
      let content = '';
      let count = 0;
      const sec = section.toLowerCase();
      if (sec === 'traffic') {
        const data = await this.getTraffic(filter);
        count = data.series.points.length;
        content =
          format === 'csv'
            ? [
                'TimestampMs,Label,DownloadBytesSec,UploadBytesSec,DownloadedDelta,UploadedDelta,ActiveConnections,HasGap',
                ...data.series.points.map((p) =>
                  [p.timestampMs, csvEscape(p.label), p.downloadBytesSec, p.uploadBytesSec, p.downloadedDeltaBytes, p.uploadedDeltaBytes, p.activeConnections, p.hasDataGap].join(',')
                ),
              ].join('\n')
            : JSON.stringify(data, null, 2);
      } else if (sec === 'applications') {
        const data = await this.getApplications(filter);
        count = data.applications.length;
        content =
          format === 'csv'
            ? [
                'Application,Category,Measured,DownloadedBytes,UploadedBytes,ActiveConnections,MeasurementSource',
                ...data.applications.map((a) =>
                  [csvEscape(a.name), csvEscape(a.category), a.isMeasured, a.downloadedBytes ?? '', a.uploadedBytes ?? '', a.activeConnections, csvEscape(a.measurementSource)].join(',')
                ),
              ].join('\n')
            : JSON.stringify(data, null, 2);
      } else if (sec === 'endpoints') {
        const data = await this.getEndpoints(filter);
        count = data.endpoints.length;
        content =
          format === 'csv'
            ? [
                'RemoteIP,Domain,Classification,ActiveConnections,PacketBytesObserved,DnsQueries,Alerts',
                ...data.endpoints.map((e) =>
                  [csvEscape(e.remoteIp), csvEscape(e.resolvedDomain ?? ''), csvEscape(e.ipClassification), e.activeConnections, e.packetBytesObserved ?? '', e.dnsQueriesObserved, e.alertCount].join(',')
                ),
              ].join('\n')
            : JSON.stringify(data, null, 2);
      } else {
        const rep = await this.generateReport({ format, filter, title: `SysMon Pro ${section} Export` });
        content = rep.previewContent;
        count = 1;
      }

      let outPath: string | null = null;
      if (filePath && filePath.trim()) {
        outPath = validateSafePath(filePath);
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, content, 'utf8');
      }

      return {
        success: true,
        format,
        section,
        filePath: outPath,
        recordsExported: count,
        bytesWritten: Buffer.byteLength(content, 'utf8'),
        content,
        error: null,
      };
    } catch (err: any) {
      return {
        success: false,
        format,
        section,
        filePath: filePath ?? null,
        recordsExported: 0,
        bytesWritten: 0,
        content: null,
        error: err?.message || 'Analytics export failed',
      };
    }
  }
}

export const hostAnalyticsMonitor = new HostAnalyticsMonitor();
