import fs from 'fs/promises';
import fsSync from 'fs';
import os from 'os';
import path from 'path';
import si from 'systeminformation';

export interface ServerNetworkInterface {
  name: string;
  displayName: string;
  type: 'wifi' | 'ethernet' | 'vpn' | 'virtual' | 'loopback';
  ip4: string | null;
  ip6: string | null;
  mac: string | null;
  isUp: boolean;
  speedMbps: number | null;
  mtu: number | null;
  rxBytesTotal: number;
  txBytesTotal: number;
  rxSpeedBytesSec: number;
  txSpeedBytesSec: number;
  rxPackets: number | null;
  txPackets: number | null;
  rxErrors: number | null;
  txErrors: number | null;
  rxDropped: number | null;
  txDropped: number | null;
  packetLossPercent: number | null;
  subnetMask: string | null;
  ip6Prefix: number | null;
  gateway: string | null;
  dnsServers: string[];
}

export interface ServerNetworkCapabilities {
  level: 'full' | 'partial' | 'connections_only' | 'unavailable';
  perProcessBytesSupported: boolean;
  isElevated: boolean;
  platformMethod: string;
  limitationReason: string | null;
  unreadableProcessCount: number;
}

export interface ServerNetworkStatistics {
  interfaceName: string;
  totalBytesRx: number;
  totalBytesTx: number;
  sessionBytesRx: number;
  sessionBytesTx: number;
  totalPacketsRx: number | null;
  totalPacketsTx: number | null;
  rxErrors: number | null;
  txErrors: number | null;
  rxDropped: number | null;
  txDropped: number | null;
  packetLossPercent: number | null;
  currentDownloadSpeedBytesSec: number;
  currentUploadSpeedBytesSec: number;
  peakDownloadSpeedBytesSec: number;
  peakUploadSpeedBytesSec: number;
  activeInterfacesCount: number;
  disconnectedInterfacesCount: number;
  totalInterfacesCount: number;
  timestamp: number;
}

export interface ServerPeriodTrafficTotals {
  downloadedBytes: number;
  uploadedBytes: number;
}

export interface ServerConnectionEndpoint {
  address: string;
  port: number | null;
  addressFamily: string;
}

export interface ServerConnectionProcess {
  pid: number | null;
  ppid: number | null;
  name: string;
  executablePath: string | null;
  user: string | null;
  startTimeSecs: number | null;
  startTimeLabel: string | null;
  uptimeSeconds: number | null;
  iconDataUrl: string | null;
  applicationKey: string;
  instanceKey: string;
}

export interface ServerConnectionSecurityIndicator {
  kind: 'new_outbound' | 'new_listening_port' | 'unfamiliar_remote' | 'high_connection_count' | 'repeated_attempts';
  severity: 'info' | 'notice';
  title: string;
  description: string;
}

export interface ServerConnectionEvent {
  id: string;
  timestampMs: number;
  eventType: string;
  connectionId: string;
  protocol: string;
  addressFamily: string;
  localAddress: string;
  localPort: number;
  remoteAddress: string;
  remotePort: number | null;
  previousState: string | null;
  state: string;
  pid: number | null;
  processName: string;
  executablePath: string | null;
  interfaceName: string | null;
  durationSeconds: number;
}

export interface ServerTopAppConnectionsSummary {
  applicationKey: string;
  name: string;
  pid: number | null;
  executablePath: string | null;
  activeConnections: number;
  totalSockets: number;
}

export interface ServerTopRemoteEndpointSummary {
  remoteAddress: string;
  remotePort: number | null;
  connectionsCount: number;
  applications: string[];
}

export interface ServerConnectionStatistics {
  totalConnections: number;
  tcpTotal: number;
  tcpEstablished: number;
  listeningSockets: number;
  udpEndpoints: number;
  otherProtocols: number;
  ipv4Count: number;
  ipv6Count: number;
  newlyEstablishedCount: number;
  recentlyClosedCount: number;
  currentActivityCount: number;
  activeApplicationsCount: number;
  topApplication: ServerTopAppConnectionsSummary | null;
  topRemoteEndpoints: ServerTopRemoteEndpointSummary[];
  stateDistribution: Record<string, number>;
  timestamp: number;
}

export interface ServerConnectionMonitoringStatus {
  active: boolean;
  platformMethod: string;
  perConnectionBytesSupported: boolean;
  packetCountsSupported: boolean;
  interfaceResolutionSupported: boolean;
  isElevated: boolean;
  unreadableProcessCount: number;
  limitationReason: string | null;
  osNotes: string[];
  pollingIntervalMs: number;
}

export interface ServerNetworkConnection {
  id: string;
  pid: number | null;
  processName: string;
  executablePath: string | null;
  protocol: string;
  addressFamily: string;
  localAddress: string;
  localPort: number;
  remoteAddress: string;
  remotePort: number | null;
  state: string;
  isLoopback: boolean;
  isListening: boolean;
  interfaceName: string | null;
  createdAtMs: number;
  durationSeconds: number;
  lastSeenMs: number;
  status: 'current' | 'new' | 'recently_closed';
  rxBytesTotal: number | null;
  txBytesTotal: number | null;
  packetsRx: number | null;
  packetsTx: number | null;
  rxSpeedBytesSec: number | null;
  txSpeedBytesSec: number | null;
  iconDataUrl: string | null;
  process: ServerConnectionProcess | null;
  securityIndicators: ServerConnectionSecurityIndicator[];
  inode: number | null;
}

export interface ServerConnectionDetails {
  connection: ServerNetworkConnection;
  localEndpoint: ServerConnectionEndpoint;
  remoteEndpoint: ServerConnectionEndpoint;
  process: ServerConnectionProcess;
  trafficSupported: boolean;
  trafficLimitationNote: string | null;
  relatedEvents: ServerConnectionEvent[];
  securityIndicators: ServerConnectionSecurityIndicator[];
}

export interface ServerConnectionHistoryResponse {
  period: string;
  totalEvents: number;
  events: ServerConnectionEvent[];
  historyDisclaimer: string;
}

export interface ServerConnectionsStreamPayload {
  connections: ServerNetworkConnection[];
  recentlyClosed: ServerNetworkConnection[];
  statistics: ServerConnectionStatistics;
  monitoringStatus: ServerConnectionMonitoringStatus;
  newEvents: ServerConnectionEvent[];
  timestamp: number;
}

export interface ServerNetworkAttributionStatus {
  state: 'fully_supported' | 'partially_supported' | 'permission_required' | 'unsupported' | 'monitoring_unavailable';
  label: string;
  level: 'full' | 'partial' | 'connections_only' | 'unavailable';
  perProcessBytesSupported: boolean;
  socketOwnershipSupported: boolean;
  isElevated: boolean;
  platformMethod: string;
  kernelSupport: string;
  limitationReason: string | null;
  remediationHint: string | null;
  unreadableProcessCount: number;
}

export interface ServerProcessIdentity {
  applicationKey: string;
  instanceKey: string;
  pid: number;
  ppid: number | null;
  name: string;
  executablePath: string | null;
  startTimeSecs: number | null;
  startTimeLabel: string | null;
  uptimeSeconds: number | null;
  platformIdentity: string;
}

export interface ServerProcessNetworkUsage {
  pid: number;
  name: string;
  executablePath: string | null;
  user: string | null;
  category: 'app' | 'background' | 'system';
  identity: ServerProcessIdentity;
  iconDataUrl: string | null;
  downloadSpeedBytesSec: number | null;
  uploadSpeedBytesSec: number | null;
  totalDownloadedBytes: number | null;
  totalUploadedBytes: number | null;
  combinedSpeedBytesSec: number | null;
  combinedTotalBytes: number | null;
  trafficSharePercent: number | null;
  isMeasured: boolean;
  measurementSource: string;
  activeConnections: number;
  totalSockets: number;
  protocols: string[];
  status: string;
}

export interface ServerNetworkHistoryPoint {
  timestamp: number;
  timeLabel: string;
  downloadBytesSec: number;
  uploadBytesSec: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  downloadedDeltaBytes: number;
  uploadedDeltaBytes: number;
  activeConnections: number;
}

export interface ServerProcessHistorySummary {
  applicationKey: string;
  instanceKey: string;
  pid: number;
  name: string;
  executablePath: string | null;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  lastSeenMs: number;
  sessionsCount: number;
  isMeasured: boolean;
}

export interface ServerProcessNetworkHistory {
  applicationKey: string;
  pid: number | null;
  instanceKey: string | null;
  name: string;
  executablePath: string | null;
  period: string;
  points: ServerNetworkHistoryPoint[];
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  sessionsCount: number;
  isMeasured: boolean;
}

export interface ServerUsageWindowSummary {
  downloadedBytes: number;
  uploadedBytes: number;
  totalBytes: number;
  measuredAppsCount: number;
}

export interface ServerApplicationNetworkSummary {
  period: string;
  activeApplicationsCount: number;
  measuredApplicationsCount: number;
  totalDownloadSpeedBytesSec: number | null;
  totalUploadSpeedBytesSec: number | null;
  totalDownloadedBytes: number | null;
  totalUploadedBytes: number | null;
  topConsumer: ServerProcessHistorySummary | null;
  topDownloadApps: ServerProcessHistorySummary[];
  topUploadApps: ServerProcessHistorySummary[];
  topTotalApps: ServerProcessHistorySummary[];
  dailyUsage: ServerUsageWindowSummary;
  weeklyUsage: ServerUsageWindowSummary;
  monthlyUsage: ServerUsageWindowSummary;
  attributionStatus: ServerNetworkAttributionStatus;
  timestamp: number;
}

export interface ServerNetworkTrafficOverview {
  selectedInterface: string;
  activeInterface: string;
  includeVirtual: boolean;
  connectionStatus: 'Connected' | 'Disconnected';
  currentIpv4: string | null;
  currentIpv6: string | null;
  downloadSpeedBytesSec: number;
  uploadSpeedBytesSec: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  sessionDownloadedBytes: number;
  sessionUploadedBytes: number;
  activeInterfacesCount: number;
  disconnectedInterfacesCount: number;
  totalInterfacesCount: number;
  activeConnectionsCount: number;
  totalConnectionsCount: number;
  periodTotals: Record<string, ServerPeriodTrafficTotals>;
  statistics: ServerNetworkStatistics;
  interfaces: ServerNetworkInterface[];
  capabilities: ServerNetworkCapabilities;
  timestamp: number;
}

interface PersistedBucket {
  bucketTsMs: number;
  interfaceName: string;
  sampleCount: number;
  sumDlSpeed: number;
  sumUlSpeed: number;
  peakDlSpeed: number;
  peakUlSpeed: number;
  totalDlBytes: number;
  totalUlBytes: number;
  lastConnections: number;
}

interface PersistedAppBucket {
  bucketTsMs: number;
  applicationKey: string;
  sampleCount: number;
  sumDlSpeed: number;
  sumUlSpeed: number;
  peakDlSpeed: number;
  peakUlSpeed: number;
  totalDlBytes: number;
  totalUlBytes: number;
  activeConnections: number;
}

interface ProcNetDevRow {
  rxBytes: number;
  rxPackets: number;
  rxErrors: number;
  rxDropped: number;
  txBytes: number;
  txPackets: number;
  txErrors: number;
  txDropped: number;
}

const MAX_RAW_SAMPLES = 3600;
const MAX_1M_BUCKETS = 1440;
const MAX_15M_BUCKETS = 672;
const MAX_APP_1M_BUCKETS = 1440;
const MAX_APP_1H_BUCKETS = 720;
const MAX_CONNECTION_EVENTS = 2500;
const NEW_CONNECTION_BADGE_MS = 12_000;
const RECENTLY_CLOSED_TTL_MS = 120_000;
const MAX_RECENTLY_CLOSED = 300;
const ATTEMPT_WINDOW_MS = 60_000;
const HISTORY_FILE = path.join(process.cwd(), 'tmp', 'network-history.json');

export function classifyNetworkInterface(iface: si.Systeminformation.NetworkInterfacesData): 'wifi' | 'ethernet' | 'vpn' | 'virtual' | 'loopback' {
  const name = (iface.iface || '').toLowerCase();
  const display = (iface.ifaceName || '').toLowerCase();
  const type = (iface.type || '').toLowerCase();
  const combined = `${name} ${display} ${type}`;

  if (iface.internal || type.includes('loopback') || name === 'lo' || combined.includes('loopback')) {
    return 'loopback';
  }
  if (type.includes('wireless') || name.startsWith('wl') || combined.includes('wi-fi') || combined.includes('wifi') || combined.includes('wlan')) {
    return 'wifi';
  }
  if (
    type.includes('tunnel') ||
    name.startsWith('wg') ||
    name.startsWith('tun') ||
    name.startsWith('tap') ||
    name.startsWith('ppp') ||
    combined.includes('vpn') ||
    combined.includes('wireguard') ||
    combined.includes('tailscale') ||
    combined.includes('zerotier')
  ) {
    return 'vpn';
  }
  if (
    iface.virtual ||
    name.startsWith('docker') ||
    name.startsWith('br-') ||
    name.startsWith('veth') ||
    name.startsWith('virbr') ||
    name.startsWith('vmnet') ||
    name.startsWith('vboxnet') ||
    combined.includes('vethernet') ||
    combined.includes('hyper-v') ||
    combined.includes('wsl')
  ) {
    return 'virtual';
  }
  return 'ethernet';
}

function isIncludedInAggregate(iface: ServerNetworkInterface, includeVirtual: boolean): boolean {
  if (iface.type === 'loopback') return false;
  if (!includeVirtual && iface.type === 'virtual') return false;
  return true;
}

function isActiveState(state: string): boolean {
  return [
    'ESTABLISHED',
    'SYN_SENT',
    'SYN_RECEIVED',
    'SYN_RECV',
    'SYN_RCVD',
    'FIN_WAIT_1',
    'FIN_WAIT1',
    'FIN_WAIT_2',
    'FIN_WAIT2',
    'CLOSE_WAIT',
    'ACTIVE',
  ].includes(state.toUpperCase());
}

function isWildcardRemote(ip: string): boolean {
  return !ip || ip === '*' || ip === '0.0.0.0' || ip === '::';
}

function isLoopbackIp(ip: string): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip.startsWith('127.');
}

function normalizeState(protocol: string, rawState: string): string {
  const up = (rawState || 'UNKNOWN').toUpperCase();
  if (protocol.startsWith('UDP')) {
    return up === 'ESTABLISHED' || up === 'UDP_CONNECTED' ? 'UDP_CONNECTED' : 'STATELESS';
  }
  switch (up) {
    case 'SYN_RECV':
    case 'SYN_RCVD':
      return 'SYN_RECEIVED';
    case 'FIN_WAIT1':
      return 'FIN_WAIT_1';
    case 'FIN_WAIT2':
      return 'FIN_WAIT_2';
    case 'CLOSE':
    case 'DELETE_TCB':
      return 'CLOSED';
    default:
      return up;
  }
}

function formatTsLabel(tsMs: number, includeDay = false): string {
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  if (includeDay) {
    const mon = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${mon}/${day} ${hh}:${mm}`;
  }
  return `${hh}:${mm}:${ss}`;
}

function parseHexEndpoint(raw: string, isV6: boolean): { address: string; port: number } | null {
  const idx = raw.indexOf(':');
  if (idx === -1) return null;
  const addrHex = raw.slice(0, idx);
  const portHex = raw.slice(idx + 1);
  const port = parseInt(portHex, 16);
  if (!Number.isFinite(port)) return null;

  if (!isV6) {
    if (addrHex.length !== 8) return null;
    const num = parseInt(addrHex, 16);
    const buf = Buffer.allocUnsafe(4);
    if (os.endianness() === 'LE') {
      buf.writeUInt32LE(num, 0);
    } else {
      buf.writeUInt32BE(num, 0);
    }
    return { address: `${buf[0]}.${buf[1]}.${buf[2]}.${buf[3]}`, port };
  }

  if (addrHex.length !== 32) return null;
  const bytes = Buffer.allocUnsafe(16);
  for (let i = 0; i < 4; i++) {
    const chunk = parseInt(addrHex.slice(i * 8, (i + 1) * 8), 16);
    if (os.endianness() === 'LE') {
      bytes.writeUInt32LE(chunk, i * 4);
    } else {
      bytes.writeUInt32BE(chunk, i * 4);
    }
  }
  const groups: string[] = [];
  for (let i = 0; i < 16; i += 2) {
    groups.push(bytes.readUInt16BE(i).toString(16));
  }
  const full = groups.join(':');
  if (full === '0:0:0:0:0:0:0:0') return { address: '::', port };
  if (full === '0:0:0:0:0:0:0:1') return { address: '::1', port };
  return { address: full, port };
}

function mapLinuxTcpState(hex: string): string {
  switch (hex.toUpperCase()) {
    case '01': return 'ESTABLISHED';
    case '02': return 'SYN_SENT';
    case '03': return 'SYN_RECV';
    case '04': return 'FIN_WAIT1';
    case '05': return 'FIN_WAIT2';
    case '06': return 'TIME_WAIT';
    case '07': return 'CLOSE';
    case '08': return 'CLOSE_WAIT';
    case '09': return 'LAST_ACK';
    case '0A': return 'LISTEN';
    case '0B': return 'CLOSING';
    default: return 'UNKNOWN';
  }
}

function sumNullable(vals: Array<number | null>): number | null {
  let has = false;
  let total = 0;
  for (const v of vals) {
    if (v !== null && Number.isFinite(v)) {
      has = true;
      total += v;
    }
  }
  return has ? total : null;
}

class HostNetworkMonitor {
  private selectedInterface = 'all';
  private includeVirtual = true;
  private prevIfaceSample = new Map<string, { rx: number; tx: number; perfMs: number }>();
  private sessionIface = new Map<
    string,
    { lastRx: number | null; lastTx: number | null; sessionRx: number; sessionTx: number; peakRx: number; peakTx: number }
  >();
  private allPeakRx = 0;
  private allPeakTx = 0;

  private rawByIface = new Map<string, ServerNetworkHistoryPoint[]>();
  private buckets1m: PersistedBucket[] = [];
  private buckets15m: PersistedBucket[] = [];
  private appBuckets1m: PersistedAppBucket[] = [];
  private appBuckets1h: PersistedAppBucket[] = [];
  private rawProcByApp = new Map<string, ServerNetworkHistoryPoint[]>();
  private procHistoryByApp = new Map<string, ServerProcessHistorySummary>();
  private appSessionKeys = new Map<string, Set<string>>();
  private lastKnownByPid = new Map<number, ServerProcessNetworkUsage>();
  private iconCache = new Map<string, string | null>();
  private desktopIconMap: Map<string, string> | null = null;
  private cachedBootTimeSecs: number | null = null;
  private lastFlushMs = Date.now();
  private dirty = false;

  private cachedInterfaces: ServerNetworkInterface[] = [];
  private cachedActiveInterface = 'N/A';
  private cachedConnections: ServerNetworkConnection[] = [];
  private cachedRecentlyClosed: ServerNetworkConnection[] = [];
  private cachedProcesses: ServerProcessNetworkUsage[] = [];
  private cachedStatistics: ServerNetworkStatistics | null = null;

  private connectionsInitialized = false;
  private trackedConnections = new Map<
    string,
    {
      firstSeenMs: number;
      newUntilMs: number;
      lastSeenMs: number;
      state: string;
      pid: number | null;
      instanceKey: string;
      connection: ServerNetworkConnection;
    }
  >();
  private baselineRemotes = new Set<string>();
  private knownRemotes = new Set<string>();
  private baselineListeningPorts = new Set<string>();
  private attemptTimestamps = new Map<string, number[]>();
  private connectionEvents: ServerConnectionEvent[] = [];
  private connEventSeq = 0;
  private lastConnectionStatistics: ServerConnectionStatistics = {
    totalConnections: 0,
    tcpTotal: 0,
    tcpEstablished: 0,
    listeningSockets: 0,
    udpEndpoints: 0,
    otherProtocols: 0,
    ipv4Count: 0,
    ipv6Count: 0,
    newlyEstablishedCount: 0,
    recentlyClosedCount: 0,
    currentActivityCount: 0,
    activeApplicationsCount: 0,
    topApplication: null,
    topRemoteEndpoints: [],
    stateDistribution: {},
    timestamp: Date.now(),
  };
  private lastConnectionMonitoringStatus: ServerConnectionMonitoringStatus = {
    active: true,
    platformMethod: os.platform() === 'linux' ? 'Host /proc/net + /proc/<pid>/fd' : 'Host systeminformation Socket Table',
    perConnectionBytesSupported: false,
    packetCountsSupported: false,
    interfaceResolutionSupported: true,
    isElevated: typeof process.getuid === 'function' ? process.getuid() === 0 : false,
    unreadableProcessCount: 0,
    limitationReason:
      'Web Host API mode inspects OS socket tables and process ownership without fabricating per-connection byte/packet counters. Native Tauri builds unlock Linux Netlink SOCK_DIAG and Windows Admin TCP EStats byte accounting.',
    osNotes: [],
    pollingIntervalMs: 2000,
  };
  private lastConnectionEventsBatch: ServerConnectionEvent[] = [];
  private cachedCapabilities: ServerNetworkCapabilities = {
    level: 'connections_only',
    perProcessBytesSupported: false,
    isElevated: typeof process.getuid === 'function' ? process.getuid() === 0 : false,
    platformMethod: 'Host Socket Table Inspection',
    limitationReason: null,
    unreadableProcessCount: 0,
  };
  private cachedAttributionStatus: ServerNetworkAttributionStatus = {
    state: 'partially_supported',
    label: 'Socket Attribution Only',
    level: 'connections_only',
    perProcessBytesSupported: false,
    socketOwnershipSupported: true,
    isElevated: typeof process.getuid === 'function' ? process.getuid() === 0 : false,
    platformMethod: os.platform() === 'linux' ? 'Host /proc/net + /proc/<pid>/fd' : 'Host systeminformation Socket Table',
    kernelSupport: `${os.type()} ${os.release()} (Express Web Host mode)`,
    limitationReason:
      'Web Host API mode reports live OS socket ownership and active connections without fabricating per-process byte counters. Native Tauri desktop builds unlock Linux Netlink SOCK_DIAG (tcp_info) and Windows Administrator TCP EStats per-process byte accounting.',
    remediationHint: 'Run the native Tauri desktop binary for kernel-backed per-process download and upload speed telemetry.',
    unreadableProcessCount: 0,
  };

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (fsSync.existsSync(HISTORY_FILE)) {
        const raw = fsSync.readFileSync(HISTORY_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.buckets1m)) this.buckets1m = parsed.buckets1m;
        if (Array.isArray(parsed?.buckets15m)) this.buckets15m = parsed.buckets15m;
        if (Array.isArray(parsed?.appBuckets1m)) this.appBuckets1m = parsed.appBuckets1m;
        if (Array.isArray(parsed?.appBuckets1h)) this.appBuckets1h = parsed.appBuckets1h;
        if (parsed?.procHistoryByApp && typeof parsed.procHistoryByApp === 'object') {
          for (const [k, v] of Object.entries(parsed.procHistoryByApp)) {
            if (v && typeof v === 'object') {
              this.procHistoryByApp.set(k, v as ServerProcessHistorySummary);
            }
          }
        }
        if (Array.isArray(parsed?.connectionEvents)) {
          this.connectionEvents = parsed.connectionEvents.slice(-MAX_CONNECTION_EVENTS);
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  private async maybeFlushToDisk() {
    if (!this.dirty || Date.now() - this.lastFlushMs < 60_000) return;
    this.dirty = false;
    this.lastFlushMs = Date.now();
    try {
      await fs.mkdir(path.dirname(HISTORY_FILE), { recursive: true });
      await fs.writeFile(
        HISTORY_FILE,
        JSON.stringify({
          buckets1m: this.buckets1m,
          buckets15m: this.buckets15m,
          appBuckets1m: this.appBuckets1m,
          appBuckets1h: this.appBuckets1h,
          procHistoryByApp: Object.fromEntries(this.procHistoryByApp.entries()),
          connectionEvents: this.connectionEvents.slice(-MAX_CONNECTION_EVENTS),
        }),
        'utf8'
      );
    } catch {
      // non-fatal
    }
  }

  public setSelectedInterface(iface: string): string {
    const clean = (iface || '').trim();
    this.selectedInterface = !clean || clean.toLowerCase() === 'all' ? 'all' : clean;
    return this.selectedInterface;
  }

  public getSelectedInterface(): string {
    return this.selectedInterface;
  }

  public setIncludeVirtual(include: boolean): boolean {
    this.includeVirtual = Boolean(include);
    return this.includeVirtual;
  }

  public getIncludeVirtual(): boolean {
    return this.includeVirtual;
  }

  private async readLinuxProcNetDev(): Promise<Map<string, ProcNetDevRow>> {
    const map = new Map<string, ProcNetDevRow>();
    if (os.platform() !== 'linux') return map;
    try {
      const content = await fs.readFile('/proc/net/dev', 'utf8');
      for (const line of content.split('\n').slice(2)) {
        const colon = line.indexOf(':');
        if (colon === -1) continue;
        const name = line.slice(0, colon).trim();
        const cols = line
          .slice(colon + 1)
          .trim()
          .split(/\s+/)
          .map(Number);
        if (cols.length >= 12 && Number.isFinite(cols[0]) && Number.isFinite(cols[8])) {
          map.set(name, {
            rxBytes: cols[0],
            rxPackets: cols[1],
            rxErrors: cols[2],
            rxDropped: cols[3],
            txBytes: cols[8],
            txPackets: cols[9],
            txErrors: cols[10],
            txDropped: cols[11],
          });
        }
      }
    } catch {
      // ignore
    }
    return map;
  }

  private async readLinuxGateways(): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (os.platform() !== 'linux') return map;
    try {
      const content = await fs.readFile('/proc/net/route', 'utf8');
      for (const line of content.split('\n').slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 4) continue;
        const [iface, destHex, gwHex] = cols;
        if (destHex === '00000000' && gwHex !== '00000000' && gwHex.length === 8) {
          const val = parseInt(gwHex, 16);
          if (Number.isFinite(val)) {
            const buf = Buffer.allocUnsafe(4);
            if (os.endianness() === 'LE') buf.writeUInt32LE(val >>> 0, 0);
            else buf.writeUInt32BE(val >>> 0, 0);
            if (!map.has(iface)) {
              map.set(iface, `${buf[0]}.${buf[1]}.${buf[2]}.${buf[3]}`);
            }
          }
        }
      }
    } catch {
      // ignore
    }
    return map;
  }

  private async readLinuxDnsServers(): Promise<string[]> {
    if (os.platform() !== 'linux') return [];
    try {
      const content = await fs.readFile('/etc/resolv.conf', 'utf8');
      const servers: string[] = [];
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const parts = trimmed.split(/\s+/);
        if (parts[0] === 'nameserver' && parts[1] && !servers.includes(parts[1])) {
          servers.push(parts[1]);
        }
      }
      return servers;
    } catch {
      return [];
    }
  }

  private async readLinuxSysClassNet(
    name: string
  ): Promise<{ speedMbps: number | null; mtu: number | null; isUp: boolean | null; rxDropped: number | null; txDropped: number | null }> {
    const base = `/sys/class/net/${name}`;
    const readNum = async (p: string, allowZero = false): Promise<number | null> => {
      try {
        const s = (await fs.readFile(p, 'utf8')).trim();
        const n = Number(s);
        return Number.isFinite(n) && (allowZero ? n >= 0 : n > 0) ? n : null;
      } catch {
        return null;
      }
    };
    const [speed, mtu, operstate, rxDrop, txDrop] = await Promise.all([
      readNum(`${base}/speed`),
      readNum(`${base}/mtu`),
      fs.readFile(`${base}/operstate`, 'utf8').then((s) => s.trim().toLowerCase()).catch(() => ''),
      readNum(`${base}/statistics/rx_dropped`, true),
      readNum(`${base}/statistics/tx_dropped`, true),
    ]);
    const isUp = operstate ? operstate === 'up' || (name === 'lo' && operstate === 'unknown') : null;
    return {
      speedMbps: speed && speed < 1_000_000 ? speed : null,
      mtu,
      isUp,
      rxDropped: rxDrop,
      txDropped: txDrop,
    };
  }

  public async collectInterfaces(): Promise<{
    interfaces: ServerNetworkInterface[];
    activeInterface: string;
    totalDownloadSpeed: number;
    totalUploadSpeed: number;
    totalDownloaded: number;
    totalUploaded: number;
  }> {
    const perfNow = performance.now();
    const osIfaces = os.networkInterfaces();

    const [netIfacesRaw, procDevMap, gateways, dnsServers, siStatsRaw] = await Promise.all([
      si.networkInterfaces().catch(() => []),
      this.readLinuxProcNetDev(),
      this.readLinuxGateways(),
      this.readLinuxDnsServers(),
      os.platform() === 'linux' ? Promise.resolve([]) : si.networkStats('*').catch(() => []),
    ]);

    const netIfaces = Array.isArray(netIfacesRaw) ? netIfacesRaw : [netIfacesRaw].filter(Boolean);
    const siStats = Array.isArray(siStatsRaw) ? siStatsRaw : [siStatsRaw].filter(Boolean);

    const seenNames = new Set<string>();

    const mapped: ServerNetworkInterface[] = await Promise.all(
      netIfaces.map(async (iface) => {
        const name = iface.iface;
        seenNames.add(name);
        const type = classifyNetworkInterface(iface);
        const procRow = procDevMap.get(name);
        const siStat = siStats.find((s) => s.iface === name);

        const rxTotal = procRow ? procRow.rxBytes : siStat?.rx_bytes || 0;
        const txTotal = procRow ? procRow.txBytes : siStat?.tx_bytes || 0;

        const sysMeta =
          os.platform() === 'linux'
            ? await this.readLinuxSysClassNet(name)
            : { speedMbps: null, mtu: null, isUp: null, rxDropped: null, txDropped: null };
        const isUp = sysMeta.isUp !== null ? sysMeta.isUp : iface.operstate === 'up' || Boolean(iface.ip4);

        let rxSpeed = 0;
        let txSpeed = 0;
        const prev = this.prevIfaceSample.get(name);
        if (procRow) {
          if (prev) {
            const elapsedSecs = (perfNow - prev.perfMs) / 1000;
            if (isUp && elapsedSecs >= 0.05 && elapsedSecs <= 60) {
              const drx = rxTotal >= prev.rx ? rxTotal - prev.rx : 0;
              const dtx = txTotal >= prev.tx ? txTotal - prev.tx : 0;
              rxSpeed = Math.round(drx / elapsedSecs);
              txSpeed = Math.round(dtx / elapsedSecs);
            }
          }
          this.prevIfaceSample.set(name, { rx: rxTotal, tx: txTotal, perfMs: perfNow });
        } else {
          rxSpeed = isUp ? Math.max(0, Math.round(siStat?.rx_sec || 0)) : 0;
          txSpeed = isUp ? Math.max(0, Math.round(siStat?.tx_sec || 0)) : 0;
        }

        const speedMbps = iface.speed && iface.speed > 0 ? Math.round(iface.speed) : sysMeta.speedMbps;
        const mtu = Number.isFinite(iface.mtu) && iface.mtu > 0 ? iface.mtu : sysMeta.mtu;

        const rxPackets = procRow ? procRow.rxPackets : null;
        const txPackets = procRow ? procRow.txPackets : null;
        const rxErrors = procRow ? procRow.rxErrors : siStat?.rx_errors ?? null;
        const txErrors = procRow ? procRow.txErrors : siStat?.tx_errors ?? null;
        const rxDropped = procRow ? procRow.rxDropped : sysMeta.rxDropped;
        const txDropped = procRow ? procRow.txDropped : sysMeta.txDropped;

        let packetLossPercent: number | null = null;
        if (rxPackets !== null && txPackets !== null) {
          const tot = rxPackets + txPackets;
          const issues = (rxErrors || 0) + (txErrors || 0) + (rxDropped || 0) + (txDropped || 0);
          packetLossPercent = tot > 0 ? parseFloat(((issues / tot) * 100).toFixed(2)) : 0;
        }

        const nodeAddrs = osIfaces[name] || [];
        const nodeV4 = nodeAddrs.find((a) => a.family === 'IPv4');
        const nodeV6 = nodeAddrs.find((a) => a.family === 'IPv6' && !a.address.startsWith('fe80:')) || nodeAddrs.find((a) => a.family === 'IPv6');
        let ip6Prefix: number | null = null;
        if (nodeV6?.cidr) {
          const parts = nodeV6.cidr.split('/');
          const parsedPfx = Number(parts[1]);
          if (Number.isFinite(parsedPfx)) ip6Prefix = parsedPfx;
        }

        return {
          name,
          displayName: iface.ifaceName || name,
          type,
          ip4: iface.ip4 || nodeV4?.address || null,
          ip6: iface.ip6 || nodeV6?.address || null,
          mac: iface.mac && iface.mac !== '00:00:00:00:00:00' ? iface.mac.toUpperCase() : null,
          isUp,
          speedMbps,
          mtu,
          rxBytesTotal: rxTotal,
          txBytesTotal: txTotal,
          rxSpeedBytesSec: rxSpeed,
          txSpeedBytesSec: txSpeed,
          rxPackets,
          txPackets,
          rxErrors,
          txErrors,
          rxDropped,
          txDropped,
          packetLossPercent,
          subnetMask: iface.ip4subnet || nodeV4?.netmask || null,
          ip6Prefix,
          gateway: gateways.get(name) || null,
          dnsServers: isUp && type !== 'loopback' ? dnsServers : [],
        };
      })
    );

    // Prune disappeared interfaces from rate cache cleanly
    for (const key of Array.from(this.prevIfaceSample.keys())) {
      if (!seenNames.has(key)) this.prevIfaceSample.delete(key);
    }

    mapped.sort((a, b) => {
      const score = (i: ServerNetworkInterface) => (i.isUp && i.type !== 'loopback' ? 0 : i.isUp ? 1 : 2);
      return score(a) - score(b) || b.rxBytesTotal + b.txBytesTotal - (a.rxBytesTotal + a.txBytesTotal);
    });

    let totalDownloadSpeed = 0;
    let totalUploadSpeed = 0;
    let totalDownloaded = 0;
    let totalUploaded = 0;

    for (const iface of mapped) {
      if (isIncludedInAggregate(iface, this.includeVirtual)) {
        totalDownloadSpeed += iface.rxSpeedBytesSec;
        totalUploadSpeed += iface.txSpeedBytesSec;
        totalDownloaded += iface.rxBytesTotal;
        totalUploaded += iface.txBytesTotal;
      }
    }

    const activeIf =
      mapped.find((i) => i.isUp && i.type !== 'loopback' && i.ip4) ||
      mapped.find((i) => i.isUp && i.type !== 'loopback') ||
      mapped.find((i) => i.type !== 'loopback') ||
      mapped[0];

    this.cachedInterfaces = mapped;
    this.cachedActiveInterface = activeIf ? activeIf.name : 'N/A';

    return {
      interfaces: mapped,
      activeInterface: this.cachedActiveInterface,
      totalDownloadSpeed,
      totalUploadSpeed,
      totalDownloaded,
      totalUploaded,
    };
  }

  private buildStatistics(
    interfaces: ServerNetworkInterface[],
    selectedInterface: string,
    dlSpeed: number,
    ulSpeed: number,
    peakDl: number,
    peakUl: number,
    totalDl: number,
    totalUl: number,
    sessionDl: number,
    sessionUl: number,
    timestampMs: number
  ): ServerNetworkStatistics {
    const aggregatePool = interfaces.filter((i) => isIncludedInAggregate(i, this.includeVirtual));
    const scoped =
      selectedInterface === 'all'
        ? aggregatePool
        : interfaces.filter((i) => i.name === selectedInterface);

    const activeInterfacesCount = aggregatePool.filter((i) => i.isUp).length;
    const totalInterfacesCount = aggregatePool.length;
    const disconnectedInterfacesCount = Math.max(0, totalInterfacesCount - activeInterfacesCount);

    const totalPacketsRx = sumNullable(scoped.map((i) => i.rxPackets));
    const totalPacketsTx = sumNullable(scoped.map((i) => i.txPackets));
    const rxErrors = sumNullable(scoped.map((i) => i.rxErrors));
    const txErrors = sumNullable(scoped.map((i) => i.txErrors));
    const rxDropped = sumNullable(scoped.map((i) => i.rxDropped));
    const txDropped = sumNullable(scoped.map((i) => i.txDropped));

    let packetLossPercent: number | null = null;
    if (totalPacketsRx !== null && totalPacketsTx !== null) {
      const tot = totalPacketsRx + totalPacketsTx;
      const issues = (rxErrors || 0) + (txErrors || 0) + (rxDropped || 0) + (txDropped || 0);
      packetLossPercent = tot > 0 ? parseFloat(((issues / tot) * 100).toFixed(2)) : 0;
    }

    return {
      interfaceName: selectedInterface,
      totalBytesRx: totalDl,
      totalBytesTx: totalUl,
      sessionBytesRx: sessionDl,
      sessionBytesTx: sessionUl,
      totalPacketsRx,
      totalPacketsTx,
      rxErrors,
      txErrors,
      rxDropped,
      txDropped,
      packetLossPercent,
      currentDownloadSpeedBytesSec: dlSpeed,
      currentUploadSpeedBytesSec: ulSpeed,
      peakDownloadSpeedBytesSec: peakDl,
      peakUploadSpeedBytesSec: peakUl,
      activeInterfacesCount,
      disconnectedInterfacesCount,
      totalInterfacesCount,
      timestamp: timestampMs,
    };
  }

  private updateTrafficAggregation(interfaces: ServerNetworkInterface[], timestampMs: number, activeConns: number) {
    let allRxSpeed = 0;
    let allTxSpeed = 0;
    let allRxTotal = 0;
    let allTxTotal = 0;
    let allSessionRx = 0;
    let allSessionTx = 0;
    let allDeltaRx = 0;
    let allDeltaTx = 0;
    const deltas = new Map<string, { drx: number; dtx: number }>();

    for (const iface of interfaces) {
      let acc = this.sessionIface.get(iface.name);
      if (!acc) {
        acc = {
          lastRx: null,
          lastTx: null,
          sessionRx: 0,
          sessionTx: 0,
          peakRx: 0,
          peakTx: 0,
        };
        this.sessionIface.set(iface.name, acc);
      }

      const drx = acc.lastRx !== null ? (iface.rxBytesTotal >= acc.lastRx ? iface.rxBytesTotal - acc.lastRx : iface.rxBytesTotal) : 0;
      const dtx = acc.lastTx !== null ? (iface.txBytesTotal >= acc.lastTx ? iface.txBytesTotal - acc.lastTx : iface.txBytesTotal) : 0;

      acc.lastRx = iface.rxBytesTotal;
      acc.lastTx = iface.txBytesTotal;
      acc.sessionRx += drx;
      acc.sessionTx += dtx;
      acc.peakRx = Math.max(acc.peakRx, iface.rxSpeedBytesSec);
      acc.peakTx = Math.max(acc.peakTx, iface.txSpeedBytesSec);
      deltas.set(iface.name, { drx, dtx });

      if (isIncludedInAggregate(iface, this.includeVirtual)) {
        allRxSpeed += iface.rxSpeedBytesSec;
        allTxSpeed += iface.txSpeedBytesSec;
        allRxTotal += iface.rxBytesTotal;
        allTxTotal += iface.txBytesTotal;
        allSessionRx += acc.sessionRx;
        allSessionTx += acc.sessionTx;
        allDeltaRx += drx;
        allDeltaTx += dtx;
      }
    }

    this.allPeakRx = Math.max(this.allPeakRx, allRxSpeed);
    this.allPeakTx = Math.max(this.allPeakTx, allTxSpeed);

    let effectiveIface = this.selectedInterface;
    const target = effectiveIface !== 'all' ? interfaces.find((i) => i.name === effectiveIface) : undefined;
    if (effectiveIface !== 'all' && !target) {
      this.selectedInterface = 'all';
      effectiveIface = 'all';
    }

    const dlSpeed = target ? target.rxSpeedBytesSec : allRxSpeed;
    const ulSpeed = target ? target.txSpeedBytesSec : allTxSpeed;
    const peakDl = target ? this.sessionIface.get(target.name)?.peakRx || 0 : this.allPeakRx;
    const peakUl = target ? this.sessionIface.get(target.name)?.peakTx || 0 : this.allPeakTx;
    const totalDl = target ? target.rxBytesTotal : allRxTotal;
    const totalUl = target ? target.txBytesTotal : allTxTotal;
    const sessionDl = target ? this.sessionIface.get(target.name)?.sessionRx || 0 : allSessionRx;
    const sessionUl = target ? this.sessionIface.get(target.name)?.sessionTx || 0 : allSessionTx;

    // Record "all" aggregate AND every individual interface history cleanly (no duplicates)
    this.recordHistorySample('all', timestampMs, allRxSpeed, allTxSpeed, allDeltaRx, allDeltaTx, activeConns);
    for (const iface of interfaces) {
      const d = deltas.get(iface.name) || { drx: 0, dtx: 0 };
      this.recordHistorySample(
        iface.name,
        timestampMs,
        iface.rxSpeedBytesSec,
        iface.txSpeedBytesSec,
        d.drx,
        d.dtx,
        activeConns
      );
    }

    const statistics = this.buildStatistics(
      interfaces,
      effectiveIface,
      dlSpeed,
      ulSpeed,
      peakDl,
      peakUl,
      totalDl,
      totalUl,
      sessionDl,
      sessionUl,
      timestampMs
    );
    this.cachedStatistics = statistics;

    return {
      selectedInterface: effectiveIface,
      downloadSpeedBytesSec: dlSpeed,
      uploadSpeedBytesSec: ulSpeed,
      peakDownloadBytesSec: peakDl,
      peakUploadBytesSec: peakUl,
      totalDownloadedBytes: totalDl,
      totalUploadedBytes: totalUl,
      sessionDownloadedBytes: sessionDl,
      sessionUploadedBytes: sessionUl,
      statistics,
    };
  }

  private recordHistorySample(
    interfaceName: string,
    tsMs: number,
    dlSpeed: number,
    ulSpeed: number,
    drx: number,
    dtx: number,
    activeConns: number
  ) {
    const ring = this.rawByIface.get(interfaceName) || [];
    ring.push({
      timestamp: tsMs,
      timeLabel: formatTsLabel(tsMs, false),
      downloadBytesSec: dlSpeed,
      uploadBytesSec: ulSpeed,
      peakDownloadBytesSec: dlSpeed,
      peakUploadBytesSec: ulSpeed,
      downloadedDeltaBytes: drx,
      uploadedDeltaBytes: dtx,
      activeConnections: activeConns,
    });
    if (ring.length > MAX_RAW_SAMPLES) {
      ring.splice(0, ring.length - MAX_RAW_SAMPLES);
    }
    this.rawByIface.set(interfaceName, ring);

    const b1mTs = Math.floor(tsMs / 60_000) * 60_000;
    this.upsertBucket(this.buckets1m, b1mTs, interfaceName, dlSpeed, ulSpeed, drx, dtx, activeConns, MAX_1M_BUCKETS, tsMs - 24 * 3600_000);

    const b15mTs = Math.floor(tsMs / 900_000) * 900_000;
    this.upsertBucket(this.buckets15m, b15mTs, interfaceName, dlSpeed, ulSpeed, drx, dtx, activeConns, MAX_15M_BUCKETS, tsMs - 7 * 24 * 3600_000);

    this.dirty = true;
    void this.maybeFlushToDisk();
  }

  private upsertBucket(
    buckets: PersistedBucket[],
    bucketTsMs: number,
    interfaceName: string,
    dlSpeed: number,
    ulSpeed: number,
    drx: number,
    dtx: number,
    conns: number,
    maxLen: number,
    cutoffMs: number
  ) {
    const existing = buckets.slice(-32).find((b) => b.bucketTsMs === bucketTsMs && b.interfaceName === interfaceName);
    if (existing) {
      existing.sampleCount += 1;
      existing.sumDlSpeed += dlSpeed;
      existing.sumUlSpeed += ulSpeed;
      existing.peakDlSpeed = Math.max(existing.peakDlSpeed, dlSpeed);
      existing.peakUlSpeed = Math.max(existing.peakUlSpeed, ulSpeed);
      existing.totalDlBytes += drx;
      existing.totalUlBytes += dtx;
      existing.lastConnections = conns;
    } else {
      buckets.push({
        bucketTsMs,
        interfaceName,
        sampleCount: 1,
        sumDlSpeed: dlSpeed,
        sumUlSpeed: ulSpeed,
        peakDlSpeed: dlSpeed,
        peakUlSpeed: ulSpeed,
        totalDlBytes: drx,
        totalUlBytes: dtx,
        lastConnections: conns,
      });
      const filtered = buckets.filter((b) => b.bucketTsMs >= cutoffMs);
      if (filtered.length !== buckets.length) {
        buckets.length = 0;
        buckets.push(...filtered.slice(-maxLen * 6));
      }
    }
  }

  public async collectSocketsAndProcesses(): Promise<{
    connections: ServerNetworkConnection[];
    processes: ServerProcessNetworkUsage[];
    capabilities: ServerNetworkCapabilities;
  }> {
    const isElevated = typeof process.getuid === 'function' ? process.getuid() === 0 : false;
    const procData = await si.processes().catch(() => null);
    const procMap = new Map<number, { name: string; path: string | null; user: string | null }>();
    for (const p of procData?.list || []) {
      procMap.set(p.pid, {
        name: p.name || `PID ${p.pid}`,
        path: p.path || null,
        user: p.user || null,
      });
    }

    interface RawServerSocket {
      key: string;
      pid: number | null;
      uidLabel: string | null;
      processName: string;
      executablePath: string | null;
      protocol: string;
      addressFamily: string;
      localAddress: string;
      localPort: number;
      remoteAddress: string;
      remotePort: number | null;
      state: string;
      isLoopback: boolean;
      isListening: boolean;
      inode: number | null;
    }

    if (this.cachedInterfaces.length === 0) {
      await this.collectInterfaces().catch(() => null);
    }

    const rawSockets: RawServerSocket[] = [];
    let unreadableCount = 0;

    if (os.platform() === 'linux') {
      const inodeToPid = new Map<string, number>();
      try {
        const procDirs = await fs.readdir('/proc');
        await Promise.all(
          procDirs.map(async (dir) => {
            if (!/^\d+$/.test(dir)) return;
            const pid = Number(dir);
            try {
              const fds = await fs.readdir(`/proc/${dir}/fd`);
              await Promise.all(
                fds.map(async (fd) => {
                  try {
                    const link = await fs.readlink(`/proc/${dir}/fd/${fd}`);
                    if (link.startsWith('socket:[') && link.endsWith(']')) {
                      inodeToPid.set(link.slice(8, -1), pid);
                    }
                  } catch {
                    // ignore closed fd
                  }
                })
              );
            } catch (err: any) {
              if (err?.code === 'EACCES' || err?.code === 'EPERM') {
                unreadableCount += 1;
              }
            }
          })
        );
      } catch {
        // ignore
      }

      const files: { path: string; protocol: string; isV6: boolean }[] = [
        { path: '/proc/net/tcp', protocol: 'TCP', isV6: false },
        { path: '/proc/net/tcp6', protocol: 'TCP6', isV6: true },
        { path: '/proc/net/udp', protocol: 'UDP', isV6: false },
        { path: '/proc/net/udp6', protocol: 'UDP6', isV6: true },
      ];

      await Promise.all(
        files.map(async (file) => {
          try {
            const content = await fs.readFile(file.path, 'utf8');
            for (const line of content.split('\n').slice(1)) {
              const cols = line.trim().split(/\s+/);
              if (cols.length < 10) continue;
              const local = parseHexEndpoint(cols[1], file.isV6);
              const remote = parseHexEndpoint(cols[2], file.isV6);
              if (!local || !remote) continue;

              const rawState = file.protocol.startsWith('UDP')
                ? cols[3] === '01'
                  ? 'UDP_CONNECTED'
                  : 'STATELESS'
                : mapLinuxTcpState(cols[3]);
              const state = normalizeState(file.protocol, rawState);

              const uid = cols[7];
              const inodeStr = cols[9];
              const inodeNum = inodeStr && /^\d+$/.test(inodeStr) ? Number(inodeStr) : null;
              const pid = inodeStr && inodeStr !== '0' ? inodeToPid.get(inodeStr) ?? null : null;
              const pInfo = pid !== null ? procMap.get(pid) : undefined;
              const processName = pInfo?.name || (pid !== null ? `PID ${pid}` : `UID ${uid}`);

              const loopback =
                isLoopbackIp(local.address) &&
                (isLoopbackIp(remote.address) || remote.port === 0 || remote.address === '0.0.0.0' || remote.address === '::');
              const addressFamily = file.isV6 || local.address.includes(':') || remote.address.includes(':') ? 'IPv6' : 'IPv4';

              rawSockets.push({
                key: inodeNum && inodeNum > 0
                  ? `${file.protocol}:ino-${inodeNum}`
                  : `${file.protocol}:${pid ?? 0}:${local.address}:${local.port}:${remote.address}:${remote.port}`,
                pid,
                uidLabel: uid ? `UID ${uid}` : null,
                processName,
                executablePath: pInfo?.path || null,
                protocol: file.protocol,
                addressFamily,
                localAddress: local.address,
                localPort: local.port,
                remoteAddress: remote.address,
                remotePort: remote.port === 0 ? null : remote.port,
                state,
                isLoopback: loopback,
                isListening: state === 'LISTEN',
                inode: inodeNum,
              });
            }
          } catch {
            // file may not exist
          }
        })
      );
    }

    if (rawSockets.length === 0) {
      const siConns = await si.networkConnections().catch(() => []);
      for (let idx = 0; idx < (Array.isArray(siConns) ? siConns : []).length; idx++) {
        const c = siConns[idx];
        const pid = typeof c.pid === 'number' && c.pid > 0 ? c.pid : null;
        const pInfo = pid !== null ? procMap.get(pid) : undefined;
        const localPort = Number(c.localPort) || 0;
        const remotePortRaw = Number(c.peerPort);
        const remotePort = Number.isFinite(remotePortRaw) && remotePortRaw > 0 ? remotePortRaw : null;
        const localAddr = c.localAddress || '0.0.0.0';
        const remoteAddr = c.peerAddress || '*';
        const protocol = (c.protocol || 'TCP').toUpperCase();
        const state = normalizeState(protocol, (c.state || 'UNKNOWN').toUpperCase());
        const addressFamily = protocol.endsWith('6') || localAddr.includes(':') || remoteAddr.includes(':') ? 'IPv6' : 'IPv4';
        rawSockets.push({
          key: `${protocol}:${pid ?? 0}:${localAddr}:${localPort}-${remoteAddr}:${remotePort ?? 0}:${idx}`,
          pid,
          uidLabel: null,
          processName: c.process || pInfo?.name || (pid ? `PID ${pid}` : 'System'),
          executablePath: pInfo?.path || null,
          protocol,
          addressFamily,
          localAddress: localAddr,
          localPort,
          remoteAddress: remoteAddr,
          remotePort,
          state,
          isLoopback: isLoopbackIp(localAddr) && (isLoopbackIp(remoteAddr) || remotePort === null),
          isListening: state === 'LISTEN',
          inode: null,
        });
      }
    }

    const getLinuxBootTimeSecs = async (): Promise<number | null> => {
      if (this.cachedBootTimeSecs !== null) return this.cachedBootTimeSecs;
      if (os.platform() !== 'linux') return null;
      try {
        const statText = await fs.readFile('/proc/stat', 'utf8');
        const match = statText.match(/^btime\s+(\d+)/m);
        if (match && match[1]) {
          this.cachedBootTimeSecs = Number(match[1]);
          return this.cachedBootTimeSecs;
        }
      } catch {
        // fallback to uptime estimate
      }
      this.cachedBootTimeSecs = Math.max(0, Math.floor(Date.now() / 1000 - os.uptime()));
      return this.cachedBootTimeSecs;
    };

    const ensureDesktopIconIndex = async (): Promise<Map<string, string>> => {
      if (this.desktopIconMap) return this.desktopIconMap;
      const map = new Map<string, string>();
      if (os.platform() !== 'linux') {
        this.desktopIconMap = map;
        return map;
      }
      const dirs = [
        '/usr/share/applications',
        '/usr/local/share/applications',
        path.join(os.homedir(), '.local/share/applications'),
        '/var/lib/flatpak/exports/share/applications',
      ];
      for (const dir of dirs) {
        try {
          const entries = await fs.readdir(dir);
          for (const entry of entries) {
            if (!entry.endsWith('.desktop')) continue;
            try {
              const raw = await fs.readFile(path.join(dir, entry), 'utf8');
              let execName = '';
              let iconName = '';
              for (const line of raw.split('\n')) {
                if (line.startsWith('Exec=') && !execName) {
                  const cmd = line.slice(5).trim().split(/\s+/)[0] || '';
                  execName = path.basename(cmd).toLowerCase();
                } else if (line.startsWith('Icon=') && !iconName) {
                  iconName = line.slice(5).trim();
                }
              }
              if (iconName) {
                const desktopStem = entry.slice(0, -8).toLowerCase();
                if (!map.has(desktopStem)) map.set(desktopStem, iconName);
                if (execName && !map.has(execName)) map.set(execName, iconName);
              }
            } catch {
              // skip unreadable desktop file
            }
          }
        } catch {
          // dir absent
        }
      }
      this.desktopIconMap = map;
      return map;
    };

    const resolveLinuxIconDataUrl = async (name: string, exePath: string | null): Promise<string | null> => {
      if (os.platform() !== 'linux') return null;
      const cacheKey = `${(exePath || '').toLowerCase()}|${name.toLowerCase()}`;
      if (this.iconCache.has(cacheKey)) {
        return this.iconCache.get(cacheKey) ?? null;
      }

      const index = await ensureDesktopIconIndex();
      const exeBase = exePath ? path.basename(exePath).toLowerCase() : '';
      const cleanName = name.toLowerCase();
      const iconRef = index.get(exeBase) || index.get(cleanName) || exeBase || cleanName;
      let resolvedPath: string | null = null;

      if (iconRef.startsWith('/') && fsSync.existsSync(iconRef)) {
        resolvedPath = iconRef;
      } else if (iconRef) {
        const candidates: string[] = [];
        const sizes = ['48x48', '64x64', '32x32', '128x128', '256x256', 'scalable'];
        const themes = ['hicolor', 'Adwaita', 'breeze', 'Papirus'];
        for (const theme of themes) {
          for (const size of sizes) {
            const ext = size === 'scalable' ? 'svg' : 'png';
            candidates.push(`/usr/share/icons/${theme}/${size}/apps/${iconRef}.${ext}`);
            candidates.push(path.join(os.homedir(), `.local/share/icons/${theme}/${size}/apps/${iconRef}.${ext}`));
          }
        }
        candidates.push(`/usr/share/pixmaps/${iconRef}.png`);
        candidates.push(`/usr/share/pixmaps/${iconRef}.svg`);
        for (const c of candidates) {
          if (fsSync.existsSync(c)) {
            resolvedPath = c;
            break;
          }
        }
      }

      let dataUrl: string | null = null;
      if (resolvedPath) {
        try {
          const buf = await fs.readFile(resolvedPath);
          if (buf.length > 0 && buf.length <= 256 * 1024) {
            if (resolvedPath.endsWith('.png')) {
              dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
            } else if (resolvedPath.endsWith('.svg')) {
              const svgText = buf.toString('utf8').toLowerCase();
              if (!svgText.includes('<script')) {
                dataUrl = `data:image/svg+xml;base64,${buf.toString('base64')}`;
              }
            }
          }
        } catch {
          dataUrl = null;
        }
      }
      this.iconCache.set(cacheKey, dataUrl);
      return dataUrl;
    };

    const grouped = new Map<
      number,
      {
        name: string;
        executablePath: string | null;
        user: string | null;
        activeConnections: number;
        totalSockets: number;
        protocols: Set<string>;
      }
    >();

    for (const sock of rawSockets) {
      if (sock.pid === null || sock.pid <= 0) continue;
      let entry = grouped.get(sock.pid);
      if (!entry) {
        const pInfo = procMap.get(sock.pid);
        entry = {
          name: pInfo?.name || sock.processName,
          executablePath: pInfo?.path || sock.executablePath,
          user: pInfo?.user || null,
          activeConnections: 0,
          totalSockets: 0,
          protocols: new Set<string>(),
        };
        grouped.set(sock.pid, entry);
      }
      entry.totalSockets += 1;
      if (isActiveState(sock.state)) {
        entry.activeConnections += 1;
      }
      entry.protocols.add(sock.protocol.replace(/6$/, ''));
    }

    const nowSecs = Math.floor(Date.now() / 1000);
    const bootTimeSecs = await getLinuxBootTimeSecs();
    const connProcByPid = new Map<number, ServerConnectionProcess>();

    const processes: ServerProcessNetworkUsage[] = await Promise.all(
      Array.from(grouped.entries()).map(async ([pid, g]) => {
        const siProc = procData?.list?.find((p) => p.pid === pid);
        let executablePath = g.executablePath;
        let ppid: number | null = typeof siProc?.parentPid === 'number' && siProc.parentPid > 0 ? siProc.parentPid : null;
        let startTimeSecs: number | null = null;

        if (os.platform() === 'linux') {
          if (!executablePath || !executablePath.startsWith('/')) {
            try {
              const exeLink = await fs.readlink(`/proc/${pid}/exe`);
              if (exeLink) {
                executablePath = exeLink.replace(/ \(deleted\)$/, '');
              }
            } catch {
              // may not have readlink permissions
            }
          }
          try {
            const statLine = await fs.readFile(`/proc/${pid}/stat`, 'utf8');
            const rparen = statLine.lastIndexOf(')');
            if (rparen !== -1) {
              const fields = statLine.slice(rparen + 2).trim().split(/\s+/);
              const parsedPpid = Number(fields[1]);
              if (Number.isInteger(parsedPpid) && parsedPpid > 0) ppid = parsedPpid;
              const startTicks = Number(fields[19]);
              if (Number.isFinite(startTicks) && bootTimeSecs !== null) {
                startTimeSecs = bootTimeSecs + Math.floor(startTicks / 100);
              }
            }
          } catch {
            // ignore exited or restricted proc
          }
        }

        const applicationKey = (executablePath && executablePath.trim()
          ? executablePath.trim().toLowerCase()
          : g.name.trim().toLowerCase()) || `pid-${pid}`;
        const startTimeLabel = startTimeSecs ? new Date(startTimeSecs * 1000).toLocaleString() : siProc?.started || null;
        const uptimeSeconds = startTimeSecs && nowSecs >= startTimeSecs ? nowSecs - startTimeSecs : null;
        const instanceKey = `${pid}:${startTimeSecs ?? 0}:${applicationKey}`;
        const identity: ServerProcessIdentity = {
          applicationKey,
          instanceKey,
          pid,
          ppid,
          name: g.name,
          executablePath,
          startTimeSecs,
          startTimeLabel,
          uptimeSeconds,
          platformIdentity: os.platform() === 'linux' ? '/proc/<pid>/stat + /proc/<pid>/exe' : 'OS Process Table',
        };

        const iconDataUrl = await resolveLinuxIconDataUrl(g.name, executablePath);
        connProcByPid.set(pid, {
          pid,
          ppid,
          name: g.name,
          executablePath,
          user: g.user,
          startTimeSecs,
          startTimeLabel,
          uptimeSeconds,
          iconDataUrl,
          applicationKey,
          instanceKey,
        });

        const lower = g.name.toLowerCase();
        const category: 'app' | 'background' | 'system' =
          pid <= 4 || g.user === 'root' || lower.includes('systemd')
            ? 'system'
            : lower.endsWith('d') || lower.includes('nginx') || lower.includes('node') || lower.includes('service')
            ? 'background'
            : 'app';

        return {
          pid,
          name: g.name,
          executablePath,
          user: g.user,
          category,
          identity,
          iconDataUrl,
          downloadSpeedBytesSec: null,
          uploadSpeedBytesSec: null,
          totalDownloadedBytes: null,
          totalUploadedBytes: null,
          combinedSpeedBytesSec: null,
          combinedTotalBytes: null,
          trafficSharePercent: null,
          isMeasured: false,
          measurementSource: 'socket_ownership_only',
          activeConnections: g.activeConnections,
          totalSockets: g.totalSockets,
          protocols: Array.from(g.protocols).sort(),
          status: g.activeConnections > 0 ? 'connected' : 'unmeasured',
        };
      })
    );

    const resolveInterfaceName = (localAddress: string): string | null => {
      if (isWildcardRemote(localAddress)) return null;
      const found = this.cachedInterfaces.find(
        (iface) => iface.ip4 === localAddress || iface.ip6 === localAddress
      );
      if (found) return found.name;
      if (isLoopbackIp(localAddress)) {
        return this.cachedInterfaces.find((i) => i.type === 'loopback')?.name || 'lo';
      }
      return null;
    };

    const nowMs = Date.now();
    const attemptCutoff = nowMs - ATTEMPT_WINDOW_MS;
    for (const [k, list] of Array.from(this.attemptTimestamps.entries())) {
      const pruned = list.filter((t) => t >= attemptCutoff);
      if (pruned.length === 0) this.attemptTimestamps.delete(k);
      else this.attemptTimestamps.set(k, pruned);
    }

    const appSocketCounts = new Map<string, number>();
    const pendingRaw = rawSockets.map((sock) => {
      const procInfo: ServerConnectionProcess =
        (sock.pid !== null ? connProcByPid.get(sock.pid) : undefined) || {
          pid: sock.pid,
          ppid: null,
          name: sock.processName,
          executablePath: sock.executablePath,
          user: sock.uidLabel,
          startTimeSecs: null,
          startTimeLabel: null,
          uptimeSeconds: null,
          iconDataUrl: null,
          applicationKey: sock.processName.toLowerCase(),
          instanceKey: `${sock.pid ?? 0}:0:${sock.processName.toLowerCase()}`,
        };
      appSocketCounts.set(procInfo.applicationKey, (appSocketCounts.get(procInfo.applicationKey) || 0) + 1);
      return { sock, procInfo };
    });

    const seenKeys = new Map<string, number>();
    const nextTracked = new Map<
      string,
      {
        firstSeenMs: number;
        newUntilMs: number;
        lastSeenMs: number;
        state: string;
        pid: number | null;
        instanceKey: string;
        connection: ServerNetworkConnection;
      }
    >();
    const newEvents: ServerConnectionEvent[] = [];
    const makeConnEvent = (
      eventType: string,
      connId: string,
      sock: RawServerSocket,
      previousState: string | null,
      state: string,
      procName: string,
      exePath: string | null,
      ifaceName: string | null,
      durationSeconds: number
    ): ServerConnectionEvent => {
      this.connEventSeq += 1;
      return {
        id: `ce-${nowMs}-${this.connEventSeq}`,
        timestampMs: nowMs,
        eventType,
        connectionId: connId,
        protocol: sock.protocol,
        addressFamily: sock.addressFamily,
        localAddress: sock.localAddress,
        localPort: sock.localPort,
        remoteAddress: sock.remoteAddress,
        remotePort: sock.remotePort,
        previousState,
        state,
        pid: sock.pid,
        processName: procName,
        executablePath: exePath,
        interfaceName: ifaceName,
        durationSeconds,
      };
    };

    const connections: ServerNetworkConnection[] = pendingRaw.map(({ sock, procInfo }) => {
      const dup = seenKeys.get(sock.key) || 0;
      seenKeys.set(sock.key, dup + 1);
      const connId = dup === 0 ? sock.key : `${sock.key}:#${dup}`;
      const ifaceName = resolveInterfaceName(sock.localAddress);

      let firstSeenMs = nowMs;
      let newUntilMs = nowMs;
      let status: 'current' | 'new' | 'recently_closed' = 'current';

      const prev = this.trackedConnections.get(connId);
      if (prev) {
        if (this.connectionsInitialized) {
          if (prev.pid !== sock.pid || prev.instanceKey !== procInfo.instanceKey) {
            newEvents.push(
              makeConnEvent(
                'process_changed',
                connId,
                sock,
                prev.state,
                sock.state,
                procInfo.name,
                procInfo.executablePath,
                ifaceName,
                Math.floor(Math.max(0, nowMs - prev.firstSeenMs) / 1000)
              )
            );
          } else if (!sock.protocol.startsWith('UDP') && prev.state !== sock.state) {
            newEvents.push(
              makeConnEvent(
                sock.state === 'ESTABLISHED' ? 'tcp_established' : 'tcp_state_changed',
                connId,
                sock,
                prev.state,
                sock.state,
                procInfo.name,
                procInfo.executablePath,
                ifaceName,
                Math.floor(Math.max(0, nowMs - prev.firstSeenMs) / 1000)
              )
            );
          }
        }
        firstSeenMs = prev.firstSeenMs;
        newUntilMs = prev.newUntilMs;
        status = this.connectionsInitialized && nowMs <= prev.newUntilMs ? 'new' : 'current';
      } else if (!this.connectionsInitialized) {
        if (!sock.isListening && !sock.isLoopback && !isWildcardRemote(sock.remoteAddress)) {
          this.baselineRemotes.add(sock.remoteAddress);
          this.knownRemotes.add(sock.remoteAddress);
        }
        if (sock.isListening) {
          this.baselineListeningPorts.add(`${sock.protocol}:${sock.localPort}`);
        }
      } else {
        const evType = sock.protocol.startsWith('UDP')
          ? 'udp_endpoint_appeared'
          : sock.isListening
          ? 'listening_socket_opened'
          : sock.state === 'ESTABLISHED'
          ? 'tcp_established'
          : 'tcp_state_changed';

        newEvents.push(
          makeConnEvent(evType, connId, sock, null, sock.state, procInfo.name, procInfo.executablePath, ifaceName, 0)
        );
        if (!sock.isListening && !sock.isLoopback && !isWildcardRemote(sock.remoteAddress)) {
          const attKey = `${procInfo.applicationKey}|${sock.remoteAddress}:${sock.remotePort ?? 0}`;
          const list = this.attemptTimestamps.get(attKey) || [];
          list.push(nowMs);
          this.attemptTimestamps.set(attKey, list);
        }
        newUntilMs = nowMs + NEW_CONNECTION_BADGE_MS;
        status = 'new';
      }

      const durationSeconds = Math.floor(Math.max(0, nowMs - firstSeenMs) / 1000);
      const securityIndicators: ServerConnectionSecurityIndicator[] = [];
      const hasRemote = !sock.isListening && !sock.isLoopback && !isWildcardRemote(sock.remoteAddress);
      if (this.connectionsInitialized && hasRemote) {
        if (status === 'new' && !this.baselineRemotes.has(sock.remoteAddress)) {
          securityIndicators.push({
            kind: 'new_outbound',
            severity: 'info',
            title: 'New Outbound Endpoint',
            description: `${procInfo.name} opened a new connection to ${sock.remoteAddress}:${sock.remotePort ?? 0}.`,
          });
        }
        if (!this.knownRemotes.has(sock.remoteAddress)) {
          securityIndicators.push({
            kind: 'unfamiliar_remote',
            severity: 'notice',
            title: 'Newly Observed Remote IP',
            description: `Remote host ${sock.remoteAddress} was not present in the initial session baseline.`,
          });
        }
        const attKey = `${procInfo.applicationKey}|${sock.remoteAddress}:${sock.remotePort ?? 0}`;
        const attList = this.attemptTimestamps.get(attKey);
        if (attList && attList.length >= 3) {
          securityIndicators.push({
            kind: 'repeated_attempts',
            severity: 'notice',
            title: 'Repeated Connection Attempts',
            description: `${procInfo.name} initiated ${attList.length} connections to ${sock.remoteAddress}:${sock.remotePort ?? 0} in the last 60s.`,
          });
        }
      }

      if (
        this.connectionsInitialized &&
        sock.isListening &&
        status === 'new' &&
        !this.baselineListeningPorts.has(`${sock.protocol}:${sock.localPort}`)
      ) {
        securityIndicators.push({
          kind: 'new_listening_port',
          severity: 'notice',
          title: 'New Listening Port',
          description: `${procInfo.name} started listening on ${sock.protocol} port ${sock.localPort}.`,
        });
      }

      const appTotal = appSocketCounts.get(procInfo.applicationKey) || 0;
      if (appTotal >= 25) {
        securityIndicators.push({
          kind: 'high_connection_count',
          severity: 'info',
          title: 'High Process Socket Count',
          description: `${procInfo.name} currently holds ${appTotal} open sockets/connections.`,
        });
      }

      const conn: ServerNetworkConnection = {
        id: connId,
        pid: sock.pid,
        processName: procInfo.name,
        executablePath: procInfo.executablePath,
        protocol: sock.protocol,
        addressFamily: sock.addressFamily,
        localAddress: sock.localAddress,
        localPort: sock.localPort,
        remoteAddress: sock.remoteAddress,
        remotePort: sock.remotePort,
        state: sock.state,
        isLoopback: sock.isLoopback,
        isListening: sock.isListening,
        interfaceName: ifaceName,
        createdAtMs: firstSeenMs,
        durationSeconds,
        lastSeenMs: nowMs,
        status,
        rxBytesTotal: null,
        txBytesTotal: null,
        packetsRx: null,
        packetsTx: null,
        rxSpeedBytesSec: null,
        txSpeedBytesSec: null,
        iconDataUrl: procInfo.iconDataUrl,
        process: procInfo,
        securityIndicators,
        inode: sock.inode,
      };

      nextTracked.set(connId, {
        firstSeenMs,
        newUntilMs,
        lastSeenMs: nowMs,
        state: sock.state,
        pid: sock.pid,
        instanceKey: procInfo.instanceKey,
        connection: conn,
      });
      return conn;
    });

    if (this.connectionsInitialized) {
      for (const [oldKey, oldTracked] of this.trackedConnections.entries()) {
        if (!nextTracked.has(oldKey)) {
          const closed: ServerNetworkConnection = {
            ...oldTracked.connection,
            status: 'recently_closed',
            lastSeenMs: nowMs,
            durationSeconds: Math.floor(Math.max(0, nowMs - oldTracked.firstSeenMs) / 1000),
          };
          const procAlive = closed.pid !== null && procMap.has(closed.pid);
          const procTerminated = closed.pid !== null && !procAlive;
          const evType = procTerminated
            ? 'process_terminated'
            : closed.protocol.startsWith('UDP')
            ? 'udp_endpoint_disappeared'
            : 'connection_closed';

          if (!closed.isListening && !closed.isLoopback && !isWildcardRemote(closed.remoteAddress)) {
            this.knownRemotes.add(closed.remoteAddress);
          }

          this.connEventSeq += 1;
          newEvents.push({
            id: `ce-${nowMs}-${this.connEventSeq}`,
            timestampMs: nowMs,
            eventType: evType,
            connectionId: closed.id,
            protocol: closed.protocol,
            addressFamily: closed.addressFamily,
            localAddress: closed.localAddress,
            localPort: closed.localPort,
            remoteAddress: closed.remoteAddress,
            remotePort: closed.remotePort,
            previousState: oldTracked.state,
            state: procTerminated ? 'TERMINATED' : 'CLOSED',
            pid: closed.pid,
            processName: closed.processName,
            executablePath: closed.executablePath,
            interfaceName: closed.interfaceName,
            durationSeconds: closed.durationSeconds,
          });
          this.cachedRecentlyClosed.unshift(closed);
        }
      }
    }

    const closedCutoff = nowMs - RECENTLY_CLOSED_TTL_MS;
    this.cachedRecentlyClosed = this.cachedRecentlyClosed
      .filter((c) => c.lastSeenMs >= closedCutoff)
      .slice(0, MAX_RECENTLY_CLOSED);

    this.trackedConnections = nextTracked;
    this.connectionsInitialized = true;

    if (newEvents.length > 0) {
      const evCutoff = nowMs - 7 * 24 * 3600_000;
      this.connectionEvents.push(...newEvents);
      if (this.connectionEvents.length > MAX_CONNECTION_EVENTS) {
        this.connectionEvents = this.connectionEvents
          .filter((e) => e.timestampMs >= evCutoff)
          .slice(-MAX_CONNECTION_EVENTS);
      }
      this.dirty = true;
    }
    this.lastConnectionEventsBatch = newEvents;

    processes.sort((a, b) => b.activeConnections - a.activeConnections || b.totalSockets - a.totalSockets || a.name.localeCompare(b.name));
    connections.sort(
      (a, b) =>
        Number(isActiveState(b.state)) - Number(isActiveState(a.state)) ||
        b.createdAtMs - a.createdAtMs ||
        a.processName.localeCompare(b.processName)
    );

    const capabilities: ServerNetworkCapabilities = {
      level: 'connections_only',
      perProcessBytesSupported: false,
      isElevated,
      platformMethod:
        os.platform() === 'linux'
          ? 'Host /proc/net + /proc/<pid>/fd'
          : 'Host systeminformation Socket Table',
      limitationReason:
        'Web Host API mode reports live OS socket ownership and active connections without fabricating per-process byte counters. Native Tauri desktop builds unlock Linux Netlink SOCK_DIAG (tcp_info) and Windows Administrator TCP EStats per-process byte accounting.',
      unreadableProcessCount: unreadableCount,
    };

    const attributionStatus: ServerNetworkAttributionStatus = {
      state: 'partially_supported',
      label: 'Socket Attribution Only',
      level: capabilities.level,
      perProcessBytesSupported: false,
      socketOwnershipSupported: true,
      isElevated,
      platformMethod: capabilities.platformMethod,
      kernelSupport: `${os.type()} ${os.release()} · Express Web Host runtime`,
      limitationReason: capabilities.limitationReason,
      remediationHint:
        'Launch the native SysMon Pro Tauri desktop application for kernel-level TCP/socket byte attribution.',
      unreadableProcessCount: unreadableCount,
    };

    this.lastConnectionStatistics = this.computeConnectionStatistics(connections, this.cachedRecentlyClosed, nowMs);
    this.lastConnectionMonitoringStatus = {
      active: true,
      platformMethod: capabilities.platformMethod,
      perConnectionBytesSupported: false,
      packetCountsSupported: false,
      interfaceResolutionSupported: true,
      isElevated,
      unreadableProcessCount: unreadableCount,
      limitationReason: capabilities.limitationReason,
      osNotes: this.buildConnectionOsNotes(unreadableCount),
      pollingIntervalMs: 2000,
    };

    this.recordProcessObservations(processes, nowMs);
    for (const proc of processes) {
      this.lastKnownByPid.set(proc.pid, proc);
    }
    this.cachedConnections = connections;
    this.cachedProcesses = processes;
    this.cachedCapabilities = capabilities;
    this.cachedAttributionStatus = attributionStatus;

    return { connections, processes, capabilities };
  }

  private buildConnectionOsNotes(unreadableCount: number): string[] {
    const notes: string[] = [];
    if (os.platform() === 'linux') {
      notes.push('Enumerating IPv4/IPv6 TCP and UDP sockets via /proc/net/{tcp,tcp6,udp,udp6} and /proc/<pid>/fd socket inode attribution.');
      notes.push('Express Web Host mode does not invoke kernel Netlink SOCK_DIAG or Windows TCP EStats, so per-connection byte and packet counters remain N/A.');
      notes.push('UDP endpoints are stateless datagram sockets (labeled STATELESS or UDP_CONNECTED) and never reported as TCP ESTABLISHED.');
      try {
        const ns = fsSync.readlinkSync('/proc/self/ns/net');
        notes.push(`Network namespace scope: ${ns} (isolated container namespaces are only visible from inside that namespace).`);
      } catch {
        // ignore
      }
      if (unreadableCount > 0) {
        notes.push(`${unreadableCount} processes owned by other users denied /proc/<pid>/fd inspection.`);
      }
    } else {
      notes.push(`Enumerating active sockets via ${this.cachedAttributionStatus.platformMethod}. Per-connection traffic counters remain N/A in Web Host mode.`);
    }
    notes.push('Connection events and timestamps represent polling-observed snapshots rather than an exhaustive kernel audit log.');
    return notes;
  }

  private computeConnectionStatistics(
    connections: ServerNetworkConnection[],
    recentlyClosed: ServerNetworkConnection[],
    nowMs: number
  ): ServerConnectionStatistics {
    let tcpTotal = 0;
    let tcpEstablished = 0;
    let listeningSockets = 0;
    let udpEndpoints = 0;
    let otherProtocols = 0;
    let ipv4Count = 0;
    let ipv6Count = 0;
    let newlyEstablishedCount = 0;
    let currentActivityCount = 0;
    const stateDistribution: Record<string, number> = {};
    const appMap = new Map<string, ServerTopAppConnectionsSummary>();
    const remoteMap = new Map<string, { addr: string; port: number | null; count: number; apps: Set<string> }>();

    for (const c of connections) {
      stateDistribution[c.state] = (stateDistribution[c.state] || 0) + 1;
      if (c.addressFamily === 'IPv6') ipv6Count += 1;
      else ipv4Count += 1;

      if (c.protocol.startsWith('TCP')) {
        tcpTotal += 1;
        if (c.state === 'ESTABLISHED') tcpEstablished += 1;
        if (c.isListening) listeningSockets += 1;
        if (isActiveState(c.state)) currentActivityCount += 1;
      } else if (c.protocol.startsWith('UDP')) {
        udpEndpoints += 1;
      } else {
        otherProtocols += 1;
      }

      if (c.status === 'new') newlyEstablishedCount += 1;

      const appKey = c.process?.applicationKey || c.processName.toLowerCase();
      let appEntry = appMap.get(appKey);
      if (!appEntry) {
        appEntry = {
          applicationKey: appKey,
          name: c.processName,
          pid: c.pid,
          executablePath: c.executablePath,
          activeConnections: 0,
          totalSockets: 0,
        };
        appMap.set(appKey, appEntry);
      }
      appEntry.totalSockets += 1;
      if (isActiveState(c.state)) appEntry.activeConnections += 1;

      if (!c.isListening && !isWildcardRemote(c.remoteAddress)) {
        const rk = `${c.remoteAddress}:${c.remotePort ?? 0}`;
        let rem = remoteMap.get(rk);
        if (!rem) {
          rem = { addr: c.remoteAddress, port: c.remotePort, count: 0, apps: new Set<string>() };
          remoteMap.set(rk, rem);
        }
        rem.count += 1;
        rem.apps.add(c.processName);
      }
    }

    const appsArr = Array.from(appMap.values()).sort(
      (a, b) => b.activeConnections - a.activeConnections || b.totalSockets - a.totalSockets
    );
    const topRemoteEndpoints: ServerTopRemoteEndpointSummary[] = Array.from(remoteMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((r) => ({
        remoteAddress: r.addr,
        remotePort: r.port,
        connectionsCount: r.count,
        applications: Array.from(r.apps).sort().slice(0, 4),
      }));

    const closedCutoff = nowMs - 60_000;
    const recentlyClosedCount = recentlyClosed.filter((c) => c.lastSeenMs >= closedCutoff).length;

    return {
      totalConnections: connections.length,
      tcpTotal,
      tcpEstablished,
      listeningSockets,
      udpEndpoints,
      otherProtocols,
      ipv4Count,
      ipv6Count,
      newlyEstablishedCount,
      recentlyClosedCount,
      currentActivityCount,
      activeApplicationsCount: appsArr.length,
      topApplication: appsArr[0] || null,
      topRemoteEndpoints,
      stateDistribution,
      timestamp: nowMs,
    };
  }

  public async getConnectionsStreamPayload(): Promise<ServerConnectionsStreamPayload> {
    await this.collectSocketsAndProcesses();
    return {
      connections: this.cachedConnections,
      recentlyClosed: this.cachedRecentlyClosed,
      statistics: this.lastConnectionStatistics,
      monitoringStatus: this.lastConnectionMonitoringStatus,
      newEvents: this.lastConnectionEventsBatch,
      timestamp: Date.now(),
    };
  }

  public async getListeningSockets(): Promise<ServerNetworkConnection[]> {
    await this.collectSocketsAndProcesses();
    return this.cachedConnections.filter((c) => c.isListening);
  }

  public async getConnectionStatistics(): Promise<ServerConnectionStatistics> {
    if (this.cachedConnections.length === 0) {
      await this.collectSocketsAndProcesses();
    }
    return this.lastConnectionStatistics;
  }

  public async getConnectionMonitoringStatus(): Promise<ServerConnectionMonitoringStatus> {
    if (this.cachedConnections.length === 0) {
      await this.collectSocketsAndProcesses();
    }
    return this.lastConnectionMonitoringStatus;
  }

  public getConnectionHistory(params: {
    period?: string;
    protocol?: string;
    eventType?: string;
    application?: string;
    remoteIp?: string;
    port?: number;
  }): ServerConnectionHistoryResponse {
    const period = params.period || '5m';
    const nowMs = Date.now();
    const ranges: Record<string, number> = {
      '5m': 5 * 60_000,
      '30m': 30 * 60_000,
      '1h': 3600_000,
      '24h': 24 * 3600_000,
      '7d': 7 * 24 * 3600_000,
    };
    const cutoff = nowMs - (ranges[period] || 5 * 60_000);
    const protoQ = params.protocol && params.protocol.toUpperCase() !== 'ALL' ? params.protocol.toUpperCase() : null;
    const evQ = params.eventType && params.eventType.toLowerCase() !== 'all' ? params.eventType.toLowerCase() : null;
    const appQ = params.application?.trim().toLowerCase() || null;
    const ipQ = params.remoteIp?.trim().toLowerCase() || null;
    const portQ = params.port && Number.isInteger(params.port) && params.port > 0 ? params.port : null;

    const filtered = [...this.connectionEvents]
      .reverse()
      .filter((ev) => ev.timestampMs >= cutoff)
      .filter((ev) => !protoQ || ev.protocol.toUpperCase().startsWith(protoQ))
      .filter((ev) => !evQ || ev.eventType.toLowerCase() === evQ)
      .filter(
        (ev) =>
          !appQ ||
          ev.processName.toLowerCase().includes(appQ) ||
          (ev.executablePath || '').toLowerCase().includes(appQ) ||
          (ev.pid !== null && String(ev.pid) === appQ)
      )
      .filter((ev) => !ipQ || ev.remoteAddress.toLowerCase().includes(ipQ))
      .filter((ev) => portQ === null || ev.localPort === portQ || ev.remotePort === portQ);

    return {
      period,
      totalEvents: filtered.length,
      events: filtered.slice(0, 500),
      historyDisclaimer:
        'Events reflect differential transitions observed between polling snapshots (up to 2,500 retained entries across 7 days) and do not constitute a complete kernel socket audit.',
    };
  }

  public async getConnectionDetails(connectionId: string): Promise<ServerConnectionDetails | null> {
    if (this.cachedConnections.length === 0 && this.cachedRecentlyClosed.length === 0) {
      await this.collectSocketsAndProcesses();
    }
    const conn =
      this.cachedConnections.find((c) => c.id === connectionId) ||
      this.cachedRecentlyClosed.find((c) => c.id === connectionId);
    if (!conn) return null;

    const processInfo: ServerConnectionProcess = conn.process || {
      pid: conn.pid,
      ppid: null,
      name: conn.processName,
      executablePath: conn.executablePath,
      user: null,
      startTimeSecs: null,
      startTimeLabel: null,
      uptimeSeconds: null,
      iconDataUrl: conn.iconDataUrl,
      applicationKey: conn.processName.toLowerCase(),
      instanceKey: `${conn.pid ?? 0}:0`,
    };

    const relatedEvents = [...this.connectionEvents]
      .reverse()
      .filter(
        (ev) =>
          ev.connectionId === conn.id ||
          (ev.pid === conn.pid && ev.localPort === conn.localPort && ev.remoteAddress === conn.remoteAddress)
      )
      .slice(0, 25);

    const trafficSupported = conn.rxBytesTotal !== null || conn.txBytesTotal !== null;
    const trafficLimitationNote = trafficSupported
      ? 'Byte counters reflect genuine kernel TCP socket accounting; packet counts remain N/A without kernel packet capture.'
      : conn.protocol.startsWith('UDP')
      ? 'UDP endpoints are stateless datagram sockets; OS socket tables do not provide per-socket byte or packet counters.'
      : 'Per-connection byte and packet counters are unavailable in Express Web Host mode or this OS socket state; SysMon Pro never fabricates or estimates socket bytes from process or interface totals.';

    return {
      connection: conn,
      localEndpoint: {
        address: conn.localAddress,
        port: conn.localPort,
        addressFamily: conn.addressFamily,
      },
      remoteEndpoint: {
        address: conn.remoteAddress,
        port: conn.remotePort,
        addressFamily: conn.addressFamily,
      },
      process: processInfo,
      trafficSupported,
      trafficLimitationNote,
      relatedEvents,
      securityIndicators: conn.securityIndicators || [],
    };
  }

  private recordProcessObservations(processes: ServerProcessNetworkUsage[], tsMs: number) {
    for (const proc of processes) {
      const appKey = proc.identity.applicationKey;
      const dlSpeed = proc.downloadSpeedBytesSec ?? 0;
      const ulSpeed = proc.uploadSpeedBytesSec ?? 0;
      const ring = this.rawProcByApp.get(appKey) || [];
      ring.push({
        timestamp: tsMs,
        timeLabel: formatTsLabel(tsMs, false),
        downloadBytesSec: dlSpeed,
        uploadBytesSec: ulSpeed,
        peakDownloadBytesSec: dlSpeed,
        peakUploadBytesSec: ulSpeed,
        downloadedDeltaBytes: 0,
        uploadedDeltaBytes: 0,
        activeConnections: proc.activeConnections,
      });
      if (ring.length > 600) ring.splice(0, ring.length - 600);
      this.rawProcByApp.set(appKey, ring);

      const b1m = Math.floor(tsMs / 60_000) * 60_000;
      const ex1m = this.appBuckets1m.slice(-64).find((b) => b.bucketTsMs === b1m && b.applicationKey === appKey);
      if (ex1m) {
        ex1m.sampleCount += 1;
        ex1m.sumDlSpeed += dlSpeed;
        ex1m.sumUlSpeed += ulSpeed;
        ex1m.peakDlSpeed = Math.max(ex1m.peakDlSpeed, dlSpeed);
        ex1m.peakUlSpeed = Math.max(ex1m.peakUlSpeed, ulSpeed);
        ex1m.activeConnections = proc.activeConnections;
      } else {
        this.appBuckets1m.push({
          bucketTsMs: b1m,
          applicationKey: appKey,
          sampleCount: 1,
          sumDlSpeed: dlSpeed,
          sumUlSpeed: ulSpeed,
          peakDlSpeed: dlSpeed,
          peakUlSpeed: ulSpeed,
          totalDlBytes: 0,
          totalUlBytes: 0,
          activeConnections: proc.activeConnections,
        });
        const cutoff1m = tsMs - 24 * 3600_000;
        if (this.appBuckets1m.length > MAX_APP_1M_BUCKETS * 6) {
          this.appBuckets1m = this.appBuckets1m.filter((b) => b.bucketTsMs >= cutoff1m).slice(-MAX_APP_1M_BUCKETS * 4);
        }
      }

      const b1h = Math.floor(tsMs / 3600_000) * 3600_000;
      const ex1h = this.appBuckets1h.slice(-64).find((b) => b.bucketTsMs === b1h && b.applicationKey === appKey);
      if (ex1h) {
        ex1h.sampleCount += 1;
        ex1h.sumDlSpeed += dlSpeed;
        ex1h.sumUlSpeed += ulSpeed;
        ex1h.peakDlSpeed = Math.max(ex1h.peakDlSpeed, dlSpeed);
        ex1h.peakUlSpeed = Math.max(ex1h.peakUlSpeed, ulSpeed);
        ex1h.activeConnections = proc.activeConnections;
      } else {
        this.appBuckets1h.push({
          bucketTsMs: b1h,
          applicationKey: appKey,
          sampleCount: 1,
          sumDlSpeed: dlSpeed,
          sumUlSpeed: ulSpeed,
          peakDlSpeed: dlSpeed,
          peakUlSpeed: ulSpeed,
          totalDlBytes: 0,
          totalUlBytes: 0,
          activeConnections: proc.activeConnections,
        });
        const cutoff30d = tsMs - 30 * 24 * 3600_000;
        if (this.appBuckets1h.length > MAX_APP_1H_BUCKETS * 6) {
          this.appBuckets1h = this.appBuckets1h.filter((b) => b.bucketTsMs >= cutoff30d).slice(-MAX_APP_1H_BUCKETS * 4);
        }
      }

      let sessions = this.appSessionKeys.get(appKey);
      if (!sessions) {
        sessions = new Set<string>();
        this.appSessionKeys.set(appKey, sessions);
      }
      sessions.add(proc.identity.instanceKey);

      const prevHist = this.procHistoryByApp.get(appKey);
      this.procHistoryByApp.set(appKey, {
        applicationKey: appKey,
        instanceKey: proc.identity.instanceKey,
        pid: proc.pid,
        name: proc.name,
        executablePath: proc.executablePath,
        totalDownloadedBytes: prevHist?.totalDownloadedBytes || 0,
        totalUploadedBytes: prevHist?.totalUploadedBytes || 0,
        peakDownloadBytesSec: Math.max(prevHist?.peakDownloadBytesSec || 0, dlSpeed),
        peakUploadBytesSec: Math.max(prevHist?.peakUploadBytesSec || 0, ulSpeed),
        lastSeenMs: tsMs,
        sessionsCount: Math.max(prevHist?.sessionsCount || 1, sessions.size),
        isMeasured: proc.isMeasured || Boolean(prevHist?.isMeasured),
      });
      this.dirty = true;
    }
  }

  private computePeriodTotals(iface: string): Record<string, ServerPeriodTrafficTotals> {
    const out: Record<string, ServerPeriodTrafficTotals> = {};
    for (const period of ['5m', '30m', '1h', '24h', '7d', '30d']) {
      const h = this.getHistory(period, iface);
      out[period] = {
        downloadedBytes: h.totalDownloadedBytes,
        uploadedBytes: h.totalUploadedBytes,
      };
    }
    return out;
  }

  public async getNetworkOverview(): Promise<ServerNetworkTrafficOverview> {
    const nowMs = Date.now();
    const [ifaceData, sockData] = await Promise.all([
      this.collectInterfaces(),
      this.collectSocketsAndProcesses(),
    ]);

    const activeConns = sockData.connections.filter((c) => isActiveState(c.state)).length;
    const agg = this.updateTrafficAggregation(ifaceData.interfaces, nowMs, activeConns);

    const scopedIface =
      agg.selectedInterface === 'all'
        ? ifaceData.interfaces.find((i) => i.name === ifaceData.activeInterface) ||
          ifaceData.interfaces.find((i) => i.isUp && isIncludedInAggregate(i, this.includeVirtual))
        : ifaceData.interfaces.find((i) => i.name === agg.selectedInterface);

    const isConnected =
      agg.selectedInterface === 'all'
        ? agg.statistics.activeInterfacesCount > 0
        : Boolean(scopedIface?.isUp);

    return {
      selectedInterface: agg.selectedInterface,
      activeInterface: ifaceData.activeInterface,
      includeVirtual: this.includeVirtual,
      connectionStatus: isConnected ? 'Connected' : 'Disconnected',
      currentIpv4: scopedIface?.ip4 || null,
      currentIpv6: scopedIface?.ip6 || null,
      downloadSpeedBytesSec: agg.downloadSpeedBytesSec,
      uploadSpeedBytesSec: agg.uploadSpeedBytesSec,
      peakDownloadBytesSec: agg.peakDownloadBytesSec,
      peakUploadBytesSec: agg.peakUploadBytesSec,
      totalDownloadedBytes: agg.totalDownloadedBytes,
      totalUploadedBytes: agg.totalUploadedBytes,
      sessionDownloadedBytes: agg.sessionDownloadedBytes,
      sessionUploadedBytes: agg.sessionUploadedBytes,
      activeInterfacesCount: agg.statistics.activeInterfacesCount,
      disconnectedInterfacesCount: agg.statistics.disconnectedInterfacesCount,
      totalInterfacesCount: agg.statistics.totalInterfacesCount,
      activeConnectionsCount: activeConns,
      totalConnectionsCount: sockData.connections.length,
      periodTotals: this.computePeriodTotals(agg.selectedInterface),
      statistics: agg.statistics,
      interfaces: ifaceData.interfaces,
      capabilities: sockData.capabilities,
      timestamp: nowMs,
    };
  }

  public async getNetworkStatistics(ifaceParam?: string): Promise<ServerNetworkStatistics> {
    const target = ifaceParam?.trim() || this.selectedInterface;
    if (this.cachedInterfaces.length === 0 || !this.cachedStatistics) {
      await this.getNetworkOverview();
    }
    if (target === 'all' && this.cachedStatistics) {
      return this.cachedStatistics;
    }
    const iface = this.cachedInterfaces.find((i) => i.name === target);
    if (!iface) {
      return (await this.getNetworkOverview()).statistics;
    }
    const acc = this.sessionIface.get(iface.name);
    return this.buildStatistics(
      this.cachedInterfaces,
      iface.name,
      iface.rxSpeedBytesSec,
      iface.txSpeedBytesSec,
      acc?.peakRx || iface.rxSpeedBytesSec,
      acc?.peakTx || iface.txSpeedBytesSec,
      iface.rxBytesTotal,
      iface.txBytesTotal,
      acc?.sessionRx || 0,
      acc?.sessionTx || 0,
      Date.now()
    );
  }

  public async getInterfaceDetails(name: string, period = '5m') {
    if (this.cachedInterfaces.length === 0) {
      await this.collectInterfaces();
    }
    const iface = this.cachedInterfaces.find((i) => i.name === name);
    if (!iface) return null;
    const acc = this.sessionIface.get(iface.name);
    const statistics = this.buildStatistics(
      this.cachedInterfaces,
      iface.name,
      iface.rxSpeedBytesSec,
      iface.txSpeedBytesSec,
      acc?.peakRx || iface.rxSpeedBytesSec,
      acc?.peakTx || iface.txSpeedBytesSec,
      iface.rxBytesTotal,
      iface.txBytesTotal,
      acc?.sessionRx || 0,
      acc?.sessionTx || 0,
      Date.now()
    );
    const hist = this.getHistory(period, iface.name);
    return {
      interface: iface,
      statistics,
      history: hist.points,
      isPrimary: iface.name === this.cachedActiveInterface,
    };
  }

  public getAttributionStatus(): ServerNetworkAttributionStatus {
    return this.cachedAttributionStatus;
  }

  public async getProcessUsage(pid: number): Promise<ServerProcessNetworkUsage | null> {
    await this.collectSocketsAndProcesses();
    return this.cachedProcesses.find((p) => p.pid === pid) || this.lastKnownByPid.get(pid) || null;
  }

  public async getProcessDetails(pid: number) {
    await this.collectSocketsAndProcesses();
    const live = this.cachedProcesses.find((p) => p.pid === pid);
    const known = live || this.lastKnownByPid.get(pid);

    let terminated = false;
    if (!live) {
      try {
        process.kill(pid, 0);
        terminated = false;
      } catch {
        terminated = true;
      }
    }

    const fallbackIdentity: ServerProcessIdentity = {
      applicationKey: `pid-${pid}`,
      instanceKey: `${pid}:0:pid-${pid}`,
      pid,
      ppid: null,
      name: `PID ${pid}`,
      executablePath: null,
      startTimeSecs: null,
      startTimeLabel: null,
      uptimeSeconds: null,
      platformIdentity: 'Host Process Table',
    };

    const usage: ServerProcessNetworkUsage = known
      ? {
          ...known,
          status: terminated ? 'terminated' : known.status,
          activeConnections: terminated ? 0 : known.activeConnections,
          totalSockets: terminated ? 0 : known.totalSockets,
        }
      : {
          pid,
          name: `PID ${pid}`,
          executablePath: null,
          user: null,
          category: 'app' as const,
          identity: fallbackIdentity,
          iconDataUrl: null,
          downloadSpeedBytesSec: null,
          uploadSpeedBytesSec: null,
          totalDownloadedBytes: null,
          totalUploadedBytes: null,
          combinedSpeedBytesSec: null,
          combinedTotalBytes: null,
          trafficSharePercent: null,
          isMeasured: false,
          measurementSource: 'socket_ownership_only',
          activeConnections: 0,
          totalSockets: 0,
          protocols: [],
          status: terminated ? 'terminated' : 'unmeasured',
        };

    const connections = terminated ? [] : this.cachedConnections.filter((c) => c.pid === pid);
    const remoteAddressSet = new Set<string>();
    const remotePortSet = new Set<number>();
    for (const c of connections) {
      if (c.remoteAddress && c.remoteAddress !== '*' && c.remoteAddress !== '0.0.0.0' && c.remoteAddress !== '::') {
        remoteAddressSet.add(c.remoteAddress);
      }
      if (c.remotePort && c.remotePort > 0) {
        remotePortSet.add(c.remotePort);
      }
    }

    const hist = this.getProcessHistory('1h', pid, usage.identity.applicationKey);

    return {
      usage,
      connections,
      history: hist.points,
      capabilities: this.cachedCapabilities,
      attributionStatus: this.cachedAttributionStatus,
      terminated,
      cumulativeReceivedBytes: usage.isMeasured ? usage.totalDownloadedBytes : null,
      cumulativeTransmittedBytes: usage.isMeasured ? usage.totalUploadedBytes : null,
      remoteAddresses: Array.from(remoteAddressSet).sort(),
      remotePorts: Array.from(remotePortSet).sort((a, b) => a - b),
    };
  }

  public getProcessHistory(
    period: string,
    pid?: number,
    applicationKey?: string
  ): ServerProcessNetworkHistory {
    const nowMs = Date.now();
    const resolvedKey =
      applicationKey?.trim() ||
      (pid ? this.cachedProcesses.find((p) => p.pid === pid)?.identity.applicationKey || this.lastKnownByPid.get(pid)?.identity.applicationKey : undefined) ||
      (pid ? `pid-${pid}` : '');

    const summary = resolvedKey ? this.procHistoryByApp.get(resolvedKey) : undefined;
    const ranges: Record<string, number> = {
      '5m': 5 * 60_000,
      '30m': 30 * 60_000,
      '1h': 3600_000,
      '24h': 24 * 3600_000,
      '7d': 7 * 24 * 3600_000,
      '30d': 30 * 24 * 3600_000,
    };
    const cutoff = nowMs - (ranges[period] || 3600_000);

    let points: ServerNetworkHistoryPoint[] = [];
    if (resolvedKey) {
      if (period === '24h') {
        points = this.appBuckets1m
          .filter((b) => b.applicationKey === resolvedKey && b.bucketTsMs >= cutoff)
          .map((b) => ({
            timestamp: b.bucketTsMs,
            timeLabel: formatTsLabel(b.bucketTsMs, false),
            downloadBytesSec: Math.round(b.sumDlSpeed / Math.max(1, b.sampleCount)),
            uploadBytesSec: Math.round(b.sumUlSpeed / Math.max(1, b.sampleCount)),
            peakDownloadBytesSec: b.peakDlSpeed,
            peakUploadBytesSec: b.peakUlSpeed,
            downloadedDeltaBytes: b.totalDlBytes,
            uploadedDeltaBytes: b.totalUlBytes,
            activeConnections: b.activeConnections,
          }));
      } else if (period === '7d' || period === '30d') {
        points = this.appBuckets1h
          .filter((b) => b.applicationKey === resolvedKey && b.bucketTsMs >= cutoff)
          .map((b) => ({
            timestamp: b.bucketTsMs,
            timeLabel: formatTsLabel(b.bucketTsMs, true),
            downloadBytesSec: Math.round(b.sumDlSpeed / Math.max(1, b.sampleCount)),
            uploadBytesSec: Math.round(b.sumUlSpeed / Math.max(1, b.sampleCount)),
            peakDownloadBytesSec: b.peakDlSpeed,
            peakUploadBytesSec: b.peakUlSpeed,
            downloadedDeltaBytes: b.totalDlBytes,
            uploadedDeltaBytes: b.totalUlBytes,
            activeConnections: b.activeConnections,
          }));
      } else {
        points = (this.rawProcByApp.get(resolvedKey) || []).filter((p) => p.timestamp >= cutoff);
      }

      if (points.length === 0) {
        points = (this.rawProcByApp.get(resolvedKey) || []).filter((p) => p.timestamp >= cutoff);
      }
    }

    return {
      applicationKey: resolvedKey,
      pid: pid ?? summary?.pid ?? null,
      instanceKey: summary?.instanceKey ?? null,
      name: summary?.name || (pid ? `PID ${pid}` : resolvedKey || 'Unknown Application'),
      executablePath: summary?.executablePath ?? null,
      period,
      points,
      totalDownloadedBytes: summary?.totalDownloadedBytes || 0,
      totalUploadedBytes: summary?.totalUploadedBytes || 0,
      peakDownloadBytesSec: summary?.peakDownloadBytesSec || 0,
      peakUploadBytesSec: summary?.peakUploadBytesSec || 0,
      sessionsCount: summary?.sessionsCount || 0,
      isMeasured: Boolean(summary?.isMeasured),
    };
  }

  public getTopApplications(period = '24h', limit = 15): ServerApplicationNetworkSummary {
    const nowMs = Date.now();
    const ranges: Record<string, number> = {
      '5m': 5 * 60_000,
      '30m': 30 * 60_000,
      '1h': 3600_000,
      '24h': 24 * 3600_000,
      '7d': 7 * 24 * 3600_000,
      '30d': 30 * 24 * 3600_000,
    };
    const cutoff = nowMs - (ranges[period] || 24 * 3600_000);
    const items = Array.from(this.procHistoryByApp.values()).filter((a) => a.lastSeenMs >= cutoff);

    const byTotal = [...items].sort(
      (a, b) =>
        b.totalDownloadedBytes +
        b.totalUploadedBytes -
        (a.totalDownloadedBytes + a.totalUploadedBytes) || b.lastSeenMs - a.lastSeenMs
    );
    const byDl = [...items].sort(
      (a, b) => b.totalDownloadedBytes - a.totalDownloadedBytes || b.lastSeenMs - a.lastSeenMs
    );
    const byUl = [...items].sort(
      (a, b) => b.totalUploadedBytes - a.totalUploadedBytes || b.lastSeenMs - a.lastSeenMs
    );

    const summarizeWindow = (windowMs: number): ServerUsageWindowSummary => {
      const wCut = nowMs - windowMs;
      let dl = 0;
      let ul = 0;
      const measuredApps = new Set<string>();
      const source = windowMs <= 24 * 3600_000 ? this.appBuckets1m : this.appBuckets1h;
      for (const b of source) {
        if (b.bucketTsMs >= wCut && (b.totalDlBytes > 0 || b.totalUlBytes > 0)) {
          dl += b.totalDlBytes;
          ul += b.totalUlBytes;
          measuredApps.add(b.applicationKey);
        }
      }
      return { downloadedBytes: dl, uploadedBytes: ul, totalBytes: dl + ul, measuredAppsCount: measuredApps.size };
    };

    const measuredLive = this.cachedProcesses.filter((p) => p.isMeasured);
    const hasMeasured = measuredLive.length > 0;

    return {
      period,
      activeApplicationsCount: this.cachedProcesses.filter((p) => p.activeConnections > 0).length,
      measuredApplicationsCount: measuredLive.length,
      totalDownloadSpeedBytesSec: hasMeasured
        ? measuredLive.reduce((s, p) => s + (p.downloadSpeedBytesSec || 0), 0)
        : null,
      totalUploadSpeedBytesSec: hasMeasured
        ? measuredLive.reduce((s, p) => s + (p.uploadSpeedBytesSec || 0), 0)
        : null,
      totalDownloadedBytes: hasMeasured
        ? measuredLive.reduce((s, p) => s + (p.totalDownloadedBytes || 0), 0)
        : null,
      totalUploadedBytes: hasMeasured
        ? measuredLive.reduce((s, p) => s + (p.totalUploadedBytes || 0), 0)
        : null,
      topConsumer: byTotal.find((a) => a.isMeasured && a.totalDownloadedBytes + a.totalUploadedBytes > 0) || null,
      topDownloadApps: byDl.slice(0, limit),
      topUploadApps: byUl.slice(0, limit),
      topTotalApps: byTotal.slice(0, limit),
      dailyUsage: summarizeWindow(24 * 3600_000),
      weeklyUsage: summarizeWindow(7 * 24 * 3600_000),
      monthlyUsage: summarizeWindow(30 * 24 * 3600_000),
      attributionStatus: this.cachedAttributionStatus,
      timestamp: nowMs,
    };
  }

  public getHistory(period: string, ifaceParam?: string) {
    const interfaceName = ifaceParam?.trim() || this.selectedInterface;
    const nowMs = Date.now();
    const ranges: Record<string, number> = {
      '1m': 60_000,
      '5m': 5 * 60_000,
      '15m': 15 * 60_000,
      '30m': 30 * 60_000,
      '1h': 60 * 60_000,
      '24h': 24 * 3600_000,
      '7d': 7 * 24 * 3600_000,
      '30d': 30 * 24 * 3600_000,
    };
    const cutoff = nowMs - (ranges[period] || 5 * 60_000);

    let points: ServerNetworkHistoryPoint[];
    if (period === '24h') {
      points = this.buckets1m
        .filter((b) => b.interfaceName === interfaceName && b.bucketTsMs >= cutoff)
        .map((b) => ({
          timestamp: b.bucketTsMs,
          timeLabel: formatTsLabel(b.bucketTsMs, false),
          downloadBytesSec: Math.round(b.sumDlSpeed / Math.max(1, b.sampleCount)),
          uploadBytesSec: Math.round(b.sumUlSpeed / Math.max(1, b.sampleCount)),
          peakDownloadBytesSec: b.peakDlSpeed,
          peakUploadBytesSec: b.peakUlSpeed,
          downloadedDeltaBytes: b.totalDlBytes,
          uploadedDeltaBytes: b.totalUlBytes,
          activeConnections: b.lastConnections,
        }));
    } else if (period === '7d' || period === '30d') {
      points = this.buckets15m
        .filter((b) => b.interfaceName === interfaceName && b.bucketTsMs >= cutoff)
        .map((b) => ({
          timestamp: b.bucketTsMs,
          timeLabel: formatTsLabel(b.bucketTsMs, true),
          downloadBytesSec: Math.round(b.sumDlSpeed / Math.max(1, b.sampleCount)),
          uploadBytesSec: Math.round(b.sumUlSpeed / Math.max(1, b.sampleCount)),
          peakDownloadBytesSec: b.peakDlSpeed,
          peakUploadBytesSec: b.peakUlSpeed,
          downloadedDeltaBytes: b.totalDlBytes,
          uploadedDeltaBytes: b.totalUlBytes,
          activeConnections: b.lastConnections,
        }));
    } else {
      points = (this.rawByIface.get(interfaceName) || []).filter((p) => p.timestamp >= cutoff);
    }

    if (points.length === 0 && (period === '24h' || period === '7d' || period === '30d')) {
      points = this.rawByIface.get(interfaceName) || [];
    }

    let peakDownloadBytesSec = 0;
    let peakUploadBytesSec = 0;
    let totalDownloadedBytes = 0;
    let totalUploadedBytes = 0;

    for (const p of points) {
      peakDownloadBytesSec = Math.max(peakDownloadBytesSec, p.peakDownloadBytesSec, p.downloadBytesSec);
      peakUploadBytesSec = Math.max(peakUploadBytesSec, p.peakUploadBytesSec, p.uploadBytesSec);
      totalDownloadedBytes += p.downloadedDeltaBytes;
      totalUploadedBytes += p.uploadedDeltaBytes;
    }

    const topApplications = this.getTopApplications(period, 12).topTotalApps;

    return {
      period,
      interfaceName,
      points,
      peakDownloadBytesSec,
      peakUploadBytesSec,
      totalDownloadedBytes,
      totalUploadedBytes,
      topApplications,
    };
  }

  public getHistoryWindow(startMs: number, endMs: number, ifaceParam?: string): ServerNetworkHistoryPoint[] {
    const interfaceName = ifaceParam?.trim() || this.selectedInterface;
    const spanMs = Math.max(0, endMs - startMs);
    const raw = (this.rawByIface.get(interfaceName) || []).filter(
      (p) => p.timestamp >= startMs && p.timestamp <= endMs
    );
    if (spanMs <= 90 * 60_000 && raw.length > 0) {
      return raw;
    }
    if (spanMs <= 48 * 3600_000) {
      const m1 = this.buckets1m
        .filter((b) => b.interfaceName === interfaceName && b.bucketTsMs >= startMs && b.bucketTsMs <= endMs)
        .map((b) => ({
          timestamp: b.bucketTsMs,
          timeLabel: formatTsLabel(b.bucketTsMs, false),
          downloadBytesSec: Math.round(b.sumDlSpeed / Math.max(1, b.sampleCount)),
          uploadBytesSec: Math.round(b.sumUlSpeed / Math.max(1, b.sampleCount)),
          peakDownloadBytesSec: b.peakDlSpeed,
          peakUploadBytesSec: b.peakUlSpeed,
          downloadedDeltaBytes: b.totalDlBytes,
          uploadedDeltaBytes: b.totalUlBytes,
          activeConnections: b.lastConnections,
        }));
      if (m1.length > 0) return m1;
    }
    const m15 = this.buckets15m
      .filter((b) => b.interfaceName === interfaceName && b.bucketTsMs >= startMs && b.bucketTsMs <= endMs)
      .map((b) => ({
        timestamp: b.bucketTsMs,
        timeLabel: formatTsLabel(b.bucketTsMs, true),
        downloadBytesSec: Math.round(b.sumDlSpeed / Math.max(1, b.sampleCount)),
        uploadBytesSec: Math.round(b.sumUlSpeed / Math.max(1, b.sampleCount)),
        peakDownloadBytesSec: b.peakDlSpeed,
        peakUploadBytesSec: b.peakUlSpeed,
        downloadedDeltaBytes: b.totalDlBytes,
        uploadedDeltaBytes: b.totalUlBytes,
        activeConnections: b.lastConnections,
      }));
    return m15.length > 0 ? m15 : raw;
  }

  public getAppsWindow(startMs: number, endMs: number) {
    return Array.from(this.procHistoryByApp.values()).filter(
      (a) => a.lastSeenMs >= startMs && a.lastSeenMs <= endMs
    );
  }

  public getAllConnectionEvents(): ServerConnectionEvent[] {
    return [...this.connectionEvents];
  }
}

export const hostNetworkMonitor = new HostNetworkMonitor();
