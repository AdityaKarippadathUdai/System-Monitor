import { execFile } from 'child_process';
import dns from 'dns';
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import os from 'os';
import path from 'path';
import type { NetworkInterface } from './src/types/network';
import type {
  JitterMeasurement,
  JitterPoint,
  LatencyMeasurement,
  LatencyMethod,
  LatencyStatistics,
  NetworkMonitoringSettings,
  NetworkProbeTarget,
  NetworkQualityDashboard,
  NetworkQualityHistory,
  NetworkQualityScore,
  NetworkStabilityEvent,
  NetworkStabilityState,
  NetworkStabilityStatus,
  NewSpeedTestServerInput,
  PacketLossHistoryPoint,
  PacketLossMeasurement,
  PacketLossSessionConfig,
  ProbeTargetKind,
  QualityNotificationDispatch,
  QualityScoreLabel,
  QualityScoreWeights,
  SpeedTestConfig,
  SpeedTestExportResult,
  SpeedTestProgress,
  SpeedTestResult,
  SpeedTestServer,
  TargetReachabilityStatus,
} from './src/types/speed-test';

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata',
]);

export function validateHttpUrl(raw: string): URL {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 1024) {
    throw new Error('URL must be between 1 and 1024 characters.');
  }
  if (/[\s\u0000-\u001f]/.test(trimmed)) {
    throw new Error('URL contains invalid whitespace or control characters.');
  }
  const u = new URL(trimmed);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Only http:// and https:// endpoints are permitted.');
  }
  if (u.username || u.password) {
    throw new Error('Embedded credentials in URL are not allowed.');
  }
  const hostLower = u.hostname.toLowerCase();
  if (!hostLower || BLOCKED_METADATA_HOSTS.has(hostLower)) {
    throw new Error('Target hostname is empty or blocked.');
  }
  return u;
}

export function isValidProbeTarget(target: string): boolean {
  const t = String(target || '').trim();
  return t.length > 0 && t.length <= 253 && /^[a-zA-Z0-9.:_-]+$/.test(t);
}

export function computeMbps(bytes: number, elapsedSecs: number): number | null {
  if (!bytes || bytes <= 0 || !elapsedSecs || elapsedSecs <= 0.000001 || !Number.isFinite(elapsedSecs)) {
    return null;
  }
  return Math.round(((bytes * 8) / elapsedSecs / 1_000_000) * 100) / 100;
}

export function computePacketLossPercent(sent: number, received: number): number | null {
  if (sent <= 0) return null;
  const lost = Math.max(0, sent - received);
  return Math.round((lost / sent) * 100 * 100) / 100;
}

function defaultServers(): SpeedTestServer[] {
  return [
    {
      id: 'local-self-hosted-http',
      name: 'Local / Self-Hosted Test Endpoint',
      provider: 'SysMon Built-in HTTP Endpoint',
      host: '127.0.0.1',
      downloadUrl: 'http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/download?bytes=16777216',
      uploadUrl: 'http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/upload',
      latencyUrl: 'http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/ping',
      region: 'Local Loopback / Self-Hosted',
      locationVerified: true,
      priority: 100,
      isCustom: false,
      isSelfHostedTemplate: true,
      enabled: false,
      lastRttMs: null,
      available: null,
      lastCheckedMs: null,
      notes: 'Built-in HTTP streaming test endpoint for loopback/LAN verification or LibreSpeed/OpenSpeedTest self-hosted deployments.',
    },
    {
      id: 'cloudflare-speed-custom-template',
      name: 'Cloudflare Speed Endpoint (HTTPS)',
      provider: 'Cloudflare Speed',
      host: 'speed.cloudflare.com',
      downloadUrl: 'https://speed.cloudflare.com/__down?bytes=25000000',
      uploadUrl: 'https://speed.cloudflare.com/__up',
      latencyUrl: 'https://speed.cloudflare.com/__down?bytes=0',
      region: 'Anycast Edge (Subject to ISP routing)',
      locationVerified: false,
      priority: 80,
      isCustom: false,
      isSelfHostedTemplate: false,
      enabled: true,
      lastRttMs: null,
      available: null,
      lastCheckedMs: null,
      notes: 'Public speed-test endpoint; subject to network reachability and edge routing.',
    },
  ];
}

function defaultSettings(): NetworkMonitoringSettings {
  return {
    monitoringEnabled: false,
    probeIntervalSecs: 5,
    probeTimeoutMs: 2000,
    persistHistory: true,
    retentionDays: 30,
    enableQualityScore: true,
    qualityWeights: {
      latencyWeight: 0.3,
      jitterWeight: 0.25,
      packetLossWeight: 0.3,
      stabilityWeight: 0.15,
    },
    highLatencyThresholdMs: 150,
    highLossThresholdPercent: 5,
    customTargets: [
      {
        id: 'target-cloudflare-tcp',
        label: 'Cloudflare Edge (TCP 443)',
        host: '1.1.1.1',
        port: 443,
        httpUrl: null,
        kind: 'internet_endpoint',
        method: 'tcp',
        enabled: true,
      },
      {
        id: 'target-quad9-tcp',
        label: 'Quad9 Resolver (TCP 443)',
        host: '9.9.9.9',
        port: 443,
        httpUrl: null,
        kind: 'internet_endpoint',
        method: 'tcp',
        enabled: true,
      },
    ],
    notifications: {
      enabled: true,
      latencyThresholdMs: 150,
      jitterThresholdMs: 35,
      packetLossThresholdPercent: 5,
      notifyOnDisconnection: true,
      notifyOnRecovery: true,
      notifyOnDnsFailures: true,
      cooldownSeconds: 120,
    },
    bandwidthWarningAcknowledged: false,
  };
}

function windowToMs(win: string): number {
  switch (String(win || '15m').trim()) {
    case '1m':
      return 60_000;
    case '5m':
      return 5 * 60_000;
    case '15m':
      return 15 * 60_000;
    case '30m':
      return 30 * 60_000;
    case '1h':
      return 3_600_000;
    case '24h':
      return 86_400_000;
    case '7d':
      return 7 * 86_400_000;
    case '30d':
      return 30 * 86_400_000;
    case '90d':
      return 90 * 86_400_000;
    default:
      return 15 * 60_000;
  }
}

function resolveQualityPaths(): { dataFile: string; settingsFile: string } {
  const base =
    process.platform === 'win32' && process.env.APPDATA
      ? path.join(process.env.APPDATA, 'sysmon-pro')
      : path.join(os.homedir(), '.local', 'share', 'sysmon-pro');
  try {
    fs.mkdirSync(base, { recursive: true });
    const probe = path.join(base, '.write-probe');
    fs.writeFileSync(probe, '1', 'utf-8');
    fs.unlinkSync(probe);
    return {
      dataFile: path.join(base, 'speed_test_history.json'),
      settingsFile: path.join(base, 'speed_test_settings.json'),
    };
  } catch {
    const tmp = path.join(os.tmpdir(), 'sysmon-pro');
    try {
      fs.mkdirSync(tmp, { recursive: true });
    } catch {
      // ignore
    }
    return {
      dataFile: path.join(tmp, 'speed_test_history.json'),
      settingsFile: path.join(tmp, 'speed_test_settings.json'),
    };
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

export function validateQualityExportPath(rawPath: string): string {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error('Export file path is empty or invalid.');
  }
  const normalized = path.normalize(trimmed);
  if (normalized.split(path.sep).includes('..')) {
    throw new Error('Parent directory traversal (..) is not allowed in export path.');
  }
  return path.isAbsolute(normalized)
    ? normalized
    : path.join(os.tmpdir(), 'sysmon-pro-exports', normalized);
}

export async function runIcmpPingMs(target: string, timeoutMs: number): Promise<number> {
  if (!isValidProbeTarget(target)) {
    throw new Error('Invalid ICMP target');
  }
  const t = Math.max(250, Math.min(10_000, timeoutMs));
  const args =
    process.platform === 'win32'
      ? ['-n', '1', '-w', String(t), target]
      : ['-c', '1', '-W', String(Math.max(1, Math.ceil(t / 1000))), target];

  return await new Promise<number>((resolve, reject) => {
    execFile('ping', args, { timeout: t + 1000 }, (err, stdout) => {
      if (err) {
        reject(new Error('ICMP ping timed out or blocked'));
        return;
      }
      const match = String(stdout).match(/time[=<]\s*([\d.]+)\s*ms/i);
      if (match) {
        const ms = Number(match[1]);
        if (Number.isFinite(ms)) {
          resolve(Math.round(ms * 100) / 100);
          return;
        }
      }
      reject(new Error('Could not parse ICMP ping RTT'));
    });
  });
}

export async function runTcpConnectMs(host: string, port: number, timeoutMs: number): Promise<number> {
  if (!isValidProbeTarget(host)) {
    throw new Error('Invalid TCP host');
  }
  const t = Math.max(250, Math.min(15_000, timeoutMs));
  const startNs = process.hrtime.bigint();
  return await new Promise<number>((resolve, reject) => {
    const sock = net.createConnection({ host, port });
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      sock.destroy();
      if (err) {
        reject(err);
      } else {
        const ms = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        resolve(Math.round(ms * 100) / 100);
      }
    };
    sock.setTimeout(t, () => finish(new Error(`TCP connect timed out (${t}ms)`)));
    sock.on('connect', () => finish());
    sock.on('error', (err) => finish(err));
  });
}

export async function runHttpProbeMs(urlStr: string, timeoutMs: number): Promise<number> {
  const u = validateHttpUrl(urlStr);
  const mod = u.protocol === 'https:' ? https : http;
  const t = Math.max(250, Math.min(15_000, timeoutMs));
  const startNs = process.hrtime.bigint();
  return await new Promise<number>((resolve, reject) => {
    const req = mod.request(
      u,
      { method: 'GET', timeout: t, headers: { 'User-Agent': 'SysMon-Pro/1.3' } },
      (res) => {
        res.resume();
        res.on('end', () => {
          if ((res.statusCode || 0) >= 500) {
            reject(new Error(`HTTP status ${res.statusCode}`));
            return;
          }
          const ms = Number(process.hrtime.bigint() - startNs) / 1_000_000;
          resolve(Math.round(ms * 100) / 100);
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error(`HTTP probe timed out (${t}ms)`));
    });
    req.on('error', reject);
    req.end();
  });
}

export async function runDnsLookupMs(host: string): Promise<number> {
  if (!isValidProbeTarget(host)) throw new Error('Invalid DNS lookup host');
  const startNs = process.hrtime.bigint();
  await dns.promises.lookup(host);
  const ms = Number(process.hrtime.bigint() - startNs) / 1_000_000;
  return Math.round(ms * 100) / 100;
}

export function computeQualityScore(
  enabled: boolean,
  latencyMs: number | null,
  jitterMs: number | null,
  packetLossPercent: number | null,
  uptimePercent: number | null,
  weights: QualityScoreWeights,
  nowMs = Date.now()
): NetworkQualityScore {
  const missingMetrics: string[] = [];
  if (latencyMs == null) missingMetrics.push('latency');
  if (jitterMs == null) missingMetrics.push('jitter');
  if (packetLossPercent == null) missingMetrics.push('packet_loss');
  if (uptimePercent == null) missingMetrics.push('stability');

  const scoreLatency = (ms: number) =>
    ms <= 20 ? 100 : ms >= 250 ? 0 : Math.round((100 - ((ms - 20) / 230) * 100) * 10) / 10;
  const scoreJitter = (ms: number) =>
    ms <= 5 ? 100 : ms >= 80 ? 0 : Math.round((100 - ((ms - 5) / 75) * 100) * 10) / 10;
  const scoreLoss = (pct: number) =>
    pct <= 0 ? 100 : pct >= 10 ? 0 : Math.round((100 - (pct / 10) * 100) * 10) / 10;

  const formulaNote =
    'Weighted normalized score: latency (<=20ms=100, >=250ms=0), jitter (<=5ms=100, >=80ms=0), packet loss (0%=100, >=10%=0), stability (uptime%). Never assumes unmeasured packet loss is 0%.';
  const disclaimer =
    'Local comparative quality heuristic based strictly on active probes; not an industry certification.';

  if (!enabled || missingMetrics.length > 0) {
    return {
      score: null,
      label: 'insufficient_data',
      available: false,
      missingMetrics,
      latencyComponent: latencyMs != null ? scoreLatency(latencyMs) : null,
      jitterComponent: jitterMs != null ? scoreJitter(jitterMs) : null,
      packetLossComponent: packetLossPercent != null ? scoreLoss(packetLossPercent) : null,
      stabilityComponent: uptimePercent != null ? Math.max(0, Math.min(100, uptimePercent)) : null,
      weights,
      formulaNote,
      disclaimer,
      calculatedAtMs: nowMs,
    };
  }

  const latC = scoreLatency(latencyMs!);
  const jitC = scoreJitter(jitterMs!);
  const lossC = scoreLoss(packetLossPercent!);
  const stabC = Math.max(0, Math.min(100, uptimePercent!));

  const wSum = Math.max(
    0.0001,
    Math.max(0, weights.latencyWeight) +
      Math.max(0, weights.jitterWeight) +
      Math.max(0, weights.packetLossWeight) +
      Math.max(0, weights.stabilityWeight)
  );
  const combined =
    Math.round(
      ((latC * Math.max(0, weights.latencyWeight) +
        jitC * Math.max(0, weights.jitterWeight) +
        lossC * Math.max(0, weights.packetLossWeight) +
        stabC * Math.max(0, weights.stabilityWeight)) /
        wSum) *
        10
    ) / 10;

  let label: QualityScoreLabel = 'severely_degraded';
  if (combined >= 90) label = 'excellent';
  else if (combined >= 75) label = 'good';
  else if (combined >= 55) label = 'fair';
  else if (combined >= 35) label = 'poor';

  return {
    score: combined,
    label,
    available: true,
    missingMetrics: [],
    latencyComponent: latC,
    jitterComponent: jitC,
    packetLossComponent: lossC,
    stabilityComponent: stabC,
    weights,
    formulaNote,
    disclaimer,
    calculatedAtMs: nowMs,
  };
}

function syntheticUploadChunk(): Buffer {
  const buf = Buffer.allocUnsafe(65_536);
  let s = 0x5a179c3d;
  for (let i = 0; i < buf.length; i++) {
    s ^= (s << 13) >>> 0;
    s ^= s >>> 17;
    s ^= (s << 5) >>> 0;
    buf[i] = s & 0xff;
  }
  return buf;
}

const STATIC_SYNTHETIC_CHUNK = syntheticUploadChunk();

export class HostSpeedTestMonitor {
  private settings: NetworkMonitoringSettings;
  private servers: SpeedTestServer[];
  private selectedServerId: string | null;
  private speedTests: SpeedTestResult[] = [];
  private latencySeries: LatencyMeasurement[] = [];
  private stabilityEvents: NetworkStabilityEvent[] = [];
  private targetReachability = new Map<string, TargetReachabilityStatus>();
  private stabilityState: NetworkStabilityState = 'not_tested';
  private interruptionCount = 0;
  private consecutiveFailures = 0;
  private totalStabilityProbes = 0;
  private healthyStabilityProbes = 0;
  private lastInterruptionMs: number | null = null;
  private lastRecoverySecs: number | null = null;
  private interruptionStartedMs: number | null = null;

  private packetLoss: PacketLossMeasurement = {
    sessionId: 'idle',
    running: false,
    target: '1.1.1.1',
    method: 'icmp',
    probesSent: 0,
    probesReceived: 0,
    probesTimedOut: 0,
    packetLossPercent: null,
    startedAtMs: null,
    lastUpdatedMs: null,
    lastRttMs: null,
    caveat:
      'Packet loss is measured only against the selected endpoint; ICMP rate-limiting or host firewall drops do not necessarily represent application-level TCP loss.',
    history: [],
  };
  private packetLossTimer: NodeJS.Timeout | null = null;
  private packetLossCancel = false;

  private testRunning = false;
  private testCancel = false;
  private progress: SpeedTestProgress = {
    runId: '',
    stage: 'idle',
    stageLabel: 'Idle — Not tested',
    percentComplete: 0,
    serverName: null,
    currentDownloadMbps: null,
    currentUploadMbps: null,
    currentLatencyMs: null,
    downloadLatencyMs: null,
    uploadLatencyMs: null,
    bytesDownloaded: 0,
    bytesUploaded: 0,
    elapsedSecs: 0,
    isRunning: false,
    warning: null,
  };

  private schedulerTimer: NodeJS.Timeout | null = null;
  private dataFilePath: string;
  private settingsFilePath: string;
  private idSeq = 1;
  private lastNotifByKind = new Map<string, number>();

  constructor(customPaths?: { dataFile?: string; settingsFile?: string } | null) {
    if (customPaths && (!customPaths.dataFile || !customPaths.settingsFile)) {
      this.dataFilePath = '';
      this.settingsFilePath = '';
    } else {
      const p =
        customPaths?.dataFile && customPaths?.settingsFile
          ? { dataFile: customPaths.dataFile, settingsFile: customPaths.settingsFile }
          : resolveQualityPaths();
      this.dataFilePath = p.dataFile;
      this.settingsFilePath = p.settingsFile;
    }

    this.settings = this.loadSettings();
    this.servers = defaultServers();
    this.loadData();
    this.selectedServerId = this.servers.find((s) => s.enabled)?.id || null;
  }

  private loadSettings(): NetworkMonitoringSettings {
    const def = defaultSettings();
    if (!this.settingsFilePath) return def;
    try {
      if (fs.existsSync(this.settingsFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.settingsFilePath, 'utf-8'));
        return {
          ...def,
          ...parsed,
          qualityWeights: { ...def.qualityWeights, ...(parsed.qualityWeights || {}) },
          notifications: { ...def.notifications, ...(parsed.notifications || {}) },
        };
      }
    } catch {
      // ignore
    }
    return def;
  }

  private loadData(): void {
    if (!this.dataFilePath || !this.settings.persistHistory) return;
    try {
      if (fs.existsSync(this.dataFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.dataFilePath, 'utf-8'));
        if (Array.isArray(parsed.speedTests)) this.speedTests = parsed.speedTests;
        if (Array.isArray(parsed.latencySeries)) this.latencySeries = parsed.latencySeries;
        if (Array.isArray(parsed.packetLossSeries)) this.packetLoss.history = parsed.packetLossSeries;
        if (Array.isArray(parsed.stabilityEvents)) this.stabilityEvents = parsed.stabilityEvents;
        if (Array.isArray(parsed.customServers)) {
          for (const cs of parsed.customServers) {
            if (cs?.id && !this.servers.some((s) => s.id === cs.id)) {
              this.servers.push(cs);
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  public flushToDisk(): void {
    if (!this.dataFilePath || !this.settings.persistHistory) return;
    try {
      writeJsonAtomic(this.dataFilePath, {
        speedTests: this.speedTests,
        latencySeries: this.latencySeries,
        packetLossSeries: this.packetLoss.history,
        stabilityEvents: this.stabilityEvents,
        customServers: this.servers.filter((s) => s.isCustom),
      });
    } catch {
      // ignore
    }
  }

  public syncScheduler(
    collectContext: () => Promise<{ interfaces: NetworkInterface[]; dnsServers: string[] }>
  ): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (!this.settings.monitoringEnabled) return;
    const ms = Math.max(2000, Math.min(300_000, this.settings.probeIntervalSecs * 1000));
    this.schedulerTimer = setInterval(() => {
      if (!this.settings.monitoringEnabled) return;
      void collectContext()
        .then((ctx) => this.runProbeCycle(ctx.interfaces, ctx.dnsServers))
        .catch(() => null);
    }, ms);
  }

  public stopAll(): void {
    this.testCancel = true;
    this.packetLossCancel = true;
    if (this.packetLossTimer) {
      clearTimeout(this.packetLossTimer);
      this.packetLossTimer = null;
    }
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.flushToDisk();
  }

  public buildProbeTargets(
    interfaces: NetworkInterface[],
    dnsServers: string[]
  ): NetworkProbeTarget[] {
    const out: NetworkProbeTarget[] = [];
    const seen = new Set<string>();
    const activeGw = interfaces.find((i) => i.isUp && i.type !== 'loopback' && i.gateway)?.gateway;
    if (activeGw && !seen.has(`gw:${activeGw}`)) {
      seen.add(`gw:${activeGw}`);
      out.push({
        id: `target-gateway-${activeGw}`,
        label: `Default Gateway (${activeGw})`,
        host: activeGw,
        port: null,
        httpUrl: null,
        kind: 'gateway',
        method: 'icmp',
        enabled: true,
      });
    }
    for (const d of dnsServers.slice(0, 2)) {
      if (!d || d === '127.0.0.53' || d === '::1') continue;
      if (!seen.has(`dns:${d}`)) {
        seen.add(`dns:${d}`);
        out.push({
          id: `target-dns-${d}`,
          label: `Configured DNS (${d})`,
          host: d,
          port: 53,
          httpUrl: null,
          kind: 'dns_server',
          method: 'tcp',
          enabled: true,
        });
      }
    }
    const selSrv = this.servers.find((s) => s.id === this.selectedServerId && s.enabled);
    if (selSrv && !seen.has(`srv:${selSrv.host}`)) {
      seen.add(`srv:${selSrv.host}`);
      out.push({
        id: `target-server-${selSrv.host}`,
        label: `Test Server (${selSrv.host})`,
        host: selSrv.host,
        port: selSrv.latencyUrl.startsWith('http://') ? new URL(selSrv.latencyUrl).port ? Number(new URL(selSrv.latencyUrl).port) : 80 : 443,
        httpUrl: selSrv.latencyUrl,
        kind: 'test_server',
        method: selSrv.latencyUrl.startsWith('http://') ? 'http' : 'tcp',
        enabled: true,
      });
    }
    for (const c of this.settings.customTargets) {
      if (c.enabled) out.push(c);
    }
    return out;
  }

  public async probeHostMethod(
    host: string,
    port: number,
    method: LatencyMethod,
    httpUrl: string | null,
    timeoutMs: number
  ): Promise<number> {
    switch (method) {
      case 'icmp':
        return await runIcmpPingMs(host, timeoutMs);
      case 'tcp':
        return await runTcpConnectMs(host, port, timeoutMs);
      case 'http':
        return await runHttpProbeMs(httpUrl || `http://${host}:${port}/`, timeoutMs);
      case 'dns':
        return await runDnsLookupMs(host);
    }
  }

  public async measureTarget(target: NetworkProbeTarget): Promise<LatencyMeasurement> {
    const ts = Date.now();
    let dnsLookupMs: number | null = null;
    if (net.isIP(target.host) === 0) {
      dnsLookupMs = await runDnsLookupMs(target.host).catch(() => null);
    }
    const port = target.port || (target.kind === 'dns_server' ? 53 : 443);
    try {
      const rtt = await this.probeHostMethod(
        target.host,
        port,
        target.method,
        target.httpUrl,
        this.settings.probeTimeoutMs
      );
      return {
        id: `lat-${target.id}-${ts}-${++this.idSeq}`,
        timestampMs: ts,
        targetId: target.id,
        targetLabel: target.label,
        targetHost: target.host,
        kind: target.kind,
        method: target.method,
        rttMs: rtt,
        dnsLookupMs,
        success: true,
        error: null,
      };
    } catch (err: any) {
      return {
        id: `lat-${target.id}-${ts}-${++this.idSeq}`,
        timestampMs: ts,
        targetId: target.id,
        targetLabel: target.label,
        targetHost: target.host,
        kind: target.kind,
        method: target.method,
        rttMs: null,
        dnsLookupMs,
        success: false,
        error: err?.message || 'Probe failed',
      };
    }
  }

  public async measureSingleNow(
    host: string,
    port?: number | null,
    method: LatencyMethod = 'tcp',
    httpUrl?: string | null
  ): Promise<LatencyMeasurement> {
    if (!isValidProbeTarget(host)) {
      throw new Error('Invalid probe target hostname or IP.');
    }
    const target: NetworkProbeTarget = {
      id: `adhoc-${host}`,
      label: `Ad-hoc (${host})`,
      host,
      port: port ?? (method === 'http' ? 80 : 443),
      httpUrl: httpUrl || null,
      kind: 'custom',
      method,
      enabled: true,
    };
    const m = await this.measureTarget(target);
    this.latencySeries.push(m);
    if (this.latencySeries.length > 5000) this.latencySeries.shift();
    this.flushToDisk();
    return m;
  }

  public async runProbeCycle(
    interfaces: NetworkInterface[],
    dnsServers: string[]
  ): Promise<{ samples: LatencyMeasurement[]; notifications: QualityNotificationDispatch[] }> {
    const targets = this.buildProbeTargets(interfaces, dnsServers);
    const samples = await Promise.all(targets.map((t) => this.measureTarget(t)));
    const nowMs = Date.now();
    for (const s of samples) {
      this.latencySeries.push(s);
    }
    while (this.latencySeries.length > 5000) this.latencySeries.shift();
    const evt = this.recordStabilityBatch(samples, nowMs);
    const notifications: QualityNotificationDispatch[] = [];
    if (evt) {
      this.stabilityEvents.unshift(evt);
      if (this.stabilityEvents.length > 300) this.stabilityEvents.pop();
    }
    this.pruneExpired(nowMs);
    this.flushToDisk();
    return { samples, notifications };
  }

  public recordStabilityBatch(batch: LatencyMeasurement[], nowMs = Date.now()): NetworkStabilityEvent | null {
    if (batch.length === 0) return null;
    this.totalStabilityProbes += 1;

    for (const m of batch) {
      this.targetReachability.set(m.targetId, {
        targetId: m.targetId,
        label: m.targetLabel,
        host: m.targetHost,
        kind: m.kind,
        method: m.method,
        reachable: m.success,
        lastRttMs: m.rttMs,
        lastCheckedMs: m.timestampMs,
        error: m.error,
      });
    }

    const gw = batch.filter((b) => b.kind === 'gateway');
    const dnsBatch = batch.filter((b) => b.kind === 'dns_server');
    const inet = batch.filter(
      (b) => b.kind === 'internet_endpoint' || b.kind === 'test_server' || b.kind === 'custom'
    );
    const gwUp = gw.length ? gw.some((b) => b.success) : null;
    const dnsUp = dnsBatch.length ? dnsBatch.some((b) => b.success) : null;
    const inetUp = inet.length ? inet.some((b) => b.success) : null;
    const failedLabels = batch.filter((b) => !b.success).map((b) => b.targetLabel);

    let nextState: NetworkStabilityState = 'connected';
    if (gwUp === false && inetUp === false) nextState = 'offline';
    else if (inetUp === false && inet.length >= 2) nextState = 'offline';
    else if (inetUp === false) nextState = 'degraded';
    else if (inetUp === true && dnsUp === false) nextState = 'dns_degraded';
    else if (failedLabels.length > 0) nextState = 'degraded';

    if (nextState !== 'offline' && inetUp !== false) {
      this.healthyStabilityProbes += 1;
      this.consecutiveFailures = 0;
    } else {
      this.consecutiveFailures += 1;
    }

    if (nextState !== this.stabilityState) {
      let recoverySecs: number | null = null;
      if (nextState === 'connected' && this.interruptionStartedMs != null) {
        recoverySecs = Math.round(((nowMs - this.interruptionStartedMs) / 1000) * 100) / 100;
        this.lastRecoverySecs = recoverySecs;
        this.interruptionStartedMs = null;
      }
      if (nextState !== 'connected' && this.interruptionStartedMs == null) {
        this.interruptionCount += 1;
        this.lastInterruptionMs = nowMs;
        this.interruptionStartedMs = nowMs;
      }
      const evt: NetworkStabilityEvent = {
        id: `stab-${nowMs}-${++this.idSeq}`,
        timestampMs: nowMs,
        fromState: this.stabilityState,
        toState: nextState,
        title: `Stability changed: ${this.stabilityState} -> ${nextState}`,
        detail:
          failedLabels.length > 0
            ? `Affected probe targets: ${failedLabels.join(', ')}`
            : 'All configured reachability probes succeeded.',
        recoveryDurationSecs: recoverySecs,
        affectedTargets: failedLabels,
      };
      this.stabilityState = nextState;
      return evt;
    }
    return null;
  }

  public getLatencyStatistics(win = '15m', targetId?: string | null): LatencyStatistics {
    const cutoff = Date.now() - windowToMs(win);
    const filtered = this.latencySeries.filter(
      (s) => s.timestampMs >= cutoff && (!targetId || s.targetId === targetId)
    );
    const valid = filtered.filter((s) => s.rttMs != null).map((s) => s.rttMs as number).sort((a, b) => a - b);
    const currentMs = [...filtered].reverse().find((s) => s.rttMs != null)?.rttMs ?? null;
    if (valid.length === 0) {
      return {
        window: win,
        targetId: targetId || null,
        method: filtered.length ? filtered[filtered.length - 1].method : null,
        currentMs: null,
        avgMs: null,
        minMs: null,
        maxMs: null,
        medianMs: null,
        p95Ms: null,
        sampleCount: filtered.length,
        validCount: 0,
        failedCount: filtered.length,
        points: filtered.slice(-300),
      };
    }
    const avgMs = Math.round((valid.reduce((s, n) => s + n, 0) / valid.length) * 100) / 100;
    const medianMs =
      valid.length % 2 === 1
        ? valid[Math.floor(valid.length / 2)]
        : Math.round(((valid[valid.length / 2 - 1] + valid[valid.length / 2]) / 2) * 100) / 100;
    const p95Idx = Math.min(valid.length - 1, Math.max(0, Math.ceil(valid.length * 0.95) - 1));
    return {
      window: win,
      targetId: targetId || null,
      method: filtered[filtered.length - 1].method,
      currentMs,
      avgMs,
      minMs: valid[0],
      maxMs: valid[valid.length - 1],
      medianMs,
      p95Ms: valid[p95Idx],
      sampleCount: filtered.length,
      validCount: valid.length,
      failedCount: filtered.length - valid.length,
      points: filtered.slice(-300),
    };
  }

  public getJitterMetrics(win = '15m', targetId?: string | null): JitterMeasurement {
    const cutoff = Date.now() - windowToMs(win);
    const prevByStream = new Map<string, number>();
    const points: JitterPoint[] = [];
    for (const s of this.latencySeries) {
      if (s.timestampMs < cutoff || s.rttMs == null) continue;
      if (targetId && s.targetId !== targetId) continue;
      const key = `${s.targetId}:${s.method}`;
      const prev = prevByStream.get(key);
      if (prev != null) {
        const j = Math.round(Math.abs(s.rttMs - prev) * 100) / 100;
        points.push({
          timestampMs: s.timestampMs,
          jitterMs: j,
          rttMs: s.rttMs,
          targetLabel: s.targetLabel,
        });
      }
      prevByStream.set(key, s.rttMs);
    }
    const count = points.length;
    if (count === 0) {
      return {
        window: win,
        currentJitterMs: null,
        avgJitterMs: null,
        maxJitterMs: null,
        sampleCount: 0,
        methodNote:
          'Calculated as Average(|RTT[n] - RTT[n-1]|) over consecutive valid RTT samples from the same target & method.',
        points: [],
      };
    }
    return {
      window: win,
      currentJitterMs: points[count - 1].jitterMs,
      avgJitterMs: Math.round((points.reduce((s, p) => s + p.jitterMs, 0) / count) * 100) / 100,
      maxJitterMs: Math.max(...points.map((p) => p.jitterMs)),
      sampleCount: count,
      methodNote:
        'Calculated as Average(|RTT[n] - RTT[n-1]|) over consecutive valid RTT samples from the same target & method.',
      points: points.slice(-300),
    };
  }

  public getStabilityStatus(): NetworkStabilityStatus {
    const statuses = Array.from(this.targetReachability.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
    const groupUp = (kinds: ProbeTargetKind[]) => {
      const m = statuses.filter((t) => kinds.includes(t.kind));
      return m.length ? m.some((t) => t.reachable === true) : null;
    };
    const labelMap: Record<NetworkStabilityState, string> = {
      not_tested: 'Not Tested',
      connected: 'Connected',
      degraded: 'Degraded',
      dns_degraded: 'DNS Degraded',
      offline: 'Offline',
    };
    return {
      state: this.stabilityState,
      label: labelMap[this.stabilityState],
      gatewayReachable: groupUp(['gateway']),
      dnsAvailable: groupUp(['dns_server']),
      internetReachable: groupUp(['internet_endpoint', 'test_server', 'custom']),
      consecutiveFailures: this.consecutiveFailures,
      interruptionCount: this.interruptionCount,
      uptimePercent:
        this.totalStabilityProbes > 0
          ? Math.round((this.healthyStabilityProbes / this.totalStabilityProbes) * 100 * 100) / 100
          : null,
      lastInterruptionMs: this.lastInterruptionMs,
      lastRecoverySecs: this.lastRecoverySecs,
      totalProbes: this.totalStabilityProbes,
      targetStatuses: statuses,
      recentEvents: this.stabilityEvents.slice(0, 40),
      disclaimer:
        'Multi-target probing distinguishes single-endpoint or ICMP blocks from local gateway or DNS outage.',
    };
  }

  public async refreshServers(): Promise<SpeedTestServer[]> {
    const nowMs = Date.now();
    await Promise.all(
      this.servers.map(async (srv) => {
        if (!srv.enabled) return;
        try {
          const u = validateHttpUrl(srv.latencyUrl);
          const port = u.port ? Number(u.port) : u.protocol === 'https:' ? 443 : 80;
          const rtt =
            u.protocol === 'http:'
              ? await runHttpProbeMs(srv.latencyUrl, 2500)
              : await runTcpConnectMs(u.hostname, port, 2500);
          srv.available = true;
          srv.lastRttMs = rtt;
          srv.lastCheckedMs = nowMs;
        } catch {
          srv.available = false;
          srv.lastRttMs = null;
          srv.lastCheckedMs = nowMs;
        }
      })
    );
    return this.servers.map((s) => ({ ...s }));
  }

  public addCustomServer(input: NewSpeedTestServerInput): SpeedTestServer[] {
    const name = String(input.name || '').trim();
    if (!name || name.length > 80) throw new Error('Server name must be 1 to 80 characters.');
    const dl = validateHttpUrl(input.downloadUrl);
    validateHttpUrl(input.uploadUrl);
    validateHttpUrl(input.latencyUrl);
    const srv: SpeedTestServer = {
      id: `custom-${Date.now()}-${++this.idSeq}`,
      name,
      provider: String(input.provider || 'Custom Server').trim() || 'Custom Server',
      host: dl.hostname,
      downloadUrl: input.downloadUrl.trim(),
      uploadUrl: input.uploadUrl.trim(),
      latencyUrl: input.latencyUrl.trim(),
      region: String(input.region || 'User-Configured').trim() || 'User-Configured',
      locationVerified: false,
      priority: Math.min(100, Math.max(1, Number(input.priority || 90))),
      isCustom: true,
      isSelfHostedTemplate: false,
      enabled: true,
      lastRttMs: null,
      available: null,
      lastCheckedMs: null,
      notes: 'User-configured HTTP/HTTPS speed test endpoint.',
    };
    this.servers.push(srv);
    this.selectedServerId = srv.id;
    this.flushToDisk();
    return this.servers.map((s) => ({ ...s }));
  }

  public removeCustomServer(id: string): SpeedTestServer[] {
    const idx = this.servers.findIndex((s) => s.id === id && s.isCustom);
    if (idx === -1) throw new Error('Only user-created custom servers can be deleted.');
    this.servers.splice(idx, 1);
    if (this.selectedServerId === id) {
      this.selectedServerId = this.servers.find((s) => s.enabled)?.id || null;
    }
    this.flushToDisk();
    return this.servers.map((s) => ({ ...s }));
  }

  public selectServer(id: string): SpeedTestServer {
    const srv = this.servers.find((s) => s.id === id);
    if (!srv) throw new Error(`Speed test server "${id}" not found.`);
    srv.enabled = true;
    this.selectedServerId = srv.id;
    this.flushToDisk();
    return { ...srv };
  }

  public getProgress(): SpeedTestProgress {
    return { ...this.progress };
  }

  public cancelSpeedTest(): SpeedTestProgress {
    this.testCancel = true;
    if (this.progress.isRunning) {
      this.progress.stage = 'cancelled';
      this.progress.stageLabel = 'Cancelling transfer...';
    }
    return { ...this.progress };
  }

  public async runSpeedTest(
    partialCfg: Partial<SpeedTestConfig> = {},
    activeInterface: string | null = null
  ): Promise<SpeedTestResult> {
    if (this.testRunning) {
      throw new Error('A speed test is already in progress. Cancel or wait before starting another.');
    }
    this.testRunning = true;
    this.testCancel = false;
    const cfg: SpeedTestConfig = {
      serverId: partialCfg.serverId ?? this.selectedServerId,
      autoSelectServer: partialCfg.autoSelectServer ?? true,
      runDownload: partialCfg.runDownload ?? true,
      runUpload: partialCfg.runUpload ?? true,
      downloadDurationSecs: Math.max(2, Math.min(30, Number(partialCfg.downloadDurationSecs || 8))),
      uploadDurationSecs: Math.max(2, Math.min(30, Number(partialCfg.uploadDurationSecs || 6))),
      maxTransferBytes: Math.max(65_536, Math.min(512 * 1024 * 1024, Number(partialCfg.maxTransferBytes || 256 * 1024 * 1024))),
      timeoutSecs: Math.max(5, Math.min(60, Number(partialCfg.timeoutSecs || 20))),
      idleLatencySamples: Math.max(2, Math.min(15, Number(partialCfg.idleLatencySamples || 5))),
      probeMethod: partialCfg.probeMethod || 'tcp',
    };

    const runId = `st-${Date.now()}-${++this.idSeq}`;
    const startMs = Date.now();
    try {
      this.progress = {
        runId,
        stage: 'preparing_test',
        stageLabel: 'Preparing test & probing endpoint...',
        percentComplete: 5,
        serverName: null,
        currentDownloadMbps: null,
        currentUploadMbps: null,
        currentLatencyMs: null,
        downloadLatencyMs: null,
        uploadLatencyMs: null,
        bytesDownloaded: 0,
        bytesUploaded: 0,
        elapsedSecs: 0,
        isRunning: true,
        warning: null,
      };

      await this.refreshServers();
      const server =
        (!cfg.autoSelectServer && cfg.serverId
          ? this.servers.find((s) => s.id === cfg.serverId && s.enabled)
          : null) ||
        this.servers
          .filter((s) => s.enabled && s.available)
          .sort((a, b) => (a.lastRttMs ?? 9999) - a.priority * 0.15 - ((b.lastRttMs ?? 9999) - b.priority * 0.15))[0] ||
        this.servers.find((s) => s.enabled);

      if (!server) {
        throw new Error('No enabled speed test server is configured.');
      }
      this.selectedServerId = server.id;
      this.progress.serverName = server.name;

      // Stage 2: Idle latency
      this.progress.stage = 'measuring_idle_latency';
      this.progress.stageLabel = `Measuring idle latency to ${server.host}...`;
      this.progress.percentComplete = 15;
      const latParsed = validateHttpUrl(server.latencyUrl);
      const latPort = latParsed.port ? Number(latParsed.port) : latParsed.protocol === 'https:' ? 443 : 80;
      const idleRtts: number[] = [];
      for (let i = 0; i < cfg.idleLatencySamples; i++) {
        if (this.testCancel) break;
        const m =
          latParsed.protocol === 'http:' && cfg.probeMethod === 'http'
            ? await runHttpProbeMs(server.latencyUrl, 2500).catch(() => null)
            : await runTcpConnectMs(latParsed.hostname, latPort, 2500).catch(() => null);
        if (m != null) {
          idleRtts.push(m);
          this.progress.currentLatencyMs = m;
        }
      }
      const idleLatencyMs =
        idleRtts.length > 0
          ? Math.round((idleRtts.reduce((s, v) => s + v, 0) / idleRtts.length) * 100) / 100
          : null;
      let jitterMs: number | null = null;
      if (idleRtts.length >= 2) {
        let diffSum = 0;
        for (let i = 1; i < idleRtts.length; i++) diffSum += Math.abs(idleRtts[i] - idleRtts[i - 1]);
        jitterMs = Math.round((diffSum / (idleRtts.length - 1)) * 100) / 100;
      }

      if (this.testCancel) {
        return this.finishCancelled(runId, server, activeInterface, cfg.probeMethod, (Date.now() - startMs) / 1000);
      }

      const notes: string[] = [];
      let dlMbps: number | null = null;
      let dlBytes = 0;
      let dlLatency: number | null = null;
      let dlErr: string | null = null;
      let partial = false;

      // Stage 3: Streaming download
      if (cfg.runDownload) {
        this.progress.stage = 'testing_download';
        this.progress.stageLabel = `Testing download from ${server.name}...`;
        this.progress.percentComplete = 35;
        try {
          const dlRes = await this.streamDownload(server.downloadUrl, cfg.downloadDurationSecs, cfg.maxTransferBytes, cfg.timeoutSecs, server.latencyUrl);
          dlMbps = dlRes.mbps;
          dlBytes = dlRes.bytes;
          dlLatency = dlRes.loadedLatencyMs;
          partial ||= dlRes.partial;
          notes.push(dlRes.note);
          if (dlRes.cancelled || this.testCancel) {
            return this.finishCancelled(runId, server, activeInterface, cfg.probeMethod, (Date.now() - startMs) / 1000);
          }
        } catch (err: any) {
          dlErr = err?.message || 'Download failed';
          notes.push(`Download failed: ${dlErr}`);
        }
      }

      // Stage 4: Streaming upload
      let ulMbps: number | null = null;
      let ulBytes = 0;
      let ulLatency: number | null = null;
      let ulErr: string | null = null;
      if (cfg.runUpload) {
        if (this.testCancel) {
          return this.finishCancelled(runId, server, activeInterface, cfg.probeMethod, (Date.now() - startMs) / 1000);
        }
        this.progress.stage = 'testing_upload';
        this.progress.stageLabel = `Testing upload to ${server.name}...`;
        this.progress.percentComplete = 70;
        try {
          const ulRes = await this.streamUpload(server.uploadUrl, cfg.uploadDurationSecs, cfg.maxTransferBytes, cfg.timeoutSecs, server.latencyUrl);
          ulMbps = ulRes.mbps;
          ulBytes = ulRes.bytes;
          ulLatency = ulRes.loadedLatencyMs;
          partial ||= ulRes.partial;
          notes.push(ulRes.note);
          if (ulRes.cancelled || this.testCancel) {
            return this.finishCancelled(runId, server, activeInterface, cfg.probeMethod, (Date.now() - startMs) / 1000);
          }
        } catch (err: any) {
          ulErr = err?.message || 'Upload failed';
          notes.push(`Upload failed: ${ulErr}`);
        }
      }

      const durationSecs = Math.round(((Date.now() - startMs) / 1000) * 100) / 100;
      const status =
        dlErr && ulErr
          ? 'error'
          : dlErr || ulErr || partial
          ? 'partial_measurements'
          : 'completed';
      const combinedError = dlErr && ulErr ? `Download: ${dlErr} | Upload: ${ulErr}` : dlErr || ulErr || null;

      const result: SpeedTestResult = {
        id: runId,
        timestampMs: Date.now(),
        status,
        statusDetail:
          status === 'completed'
            ? 'Speed test completed cleanly.'
            : status === 'partial_measurements'
            ? 'Completed with partial measurements; check notes.'
            : combinedError || 'Speed test failed.',
        serverId: server.id,
        serverName: server.name,
        serverProvider: server.provider,
        serverRegion: server.region,
        interfaceName: activeInterface,
        probeMethod: cfg.probeMethod,
        downloadMbps: dlMbps,
        uploadMbps: ulMbps,
        idleLatencyMs,
        downloadLatencyMs: dlLatency,
        uploadLatencyMs: ulLatency,
        jitterMs,
        packetLossPercent: this.packetLoss.packetLossPercent,
        downloadedBytes: dlBytes,
        uploadedBytes: ulBytes,
        durationSecs,
        partialMeasurement: status === 'partial_measurements',
        measurementNotes: notes,
        error: combinedError,
      };

      this.progress = {
        runId,
        stage: status === 'error' ? 'error' : 'completed',
        stageLabel: result.statusDetail,
        percentComplete: 100,
        serverName: server.name,
        currentDownloadMbps: dlMbps,
        currentUploadMbps: ulMbps,
        currentLatencyMs: idleLatencyMs,
        downloadLatencyMs: dlLatency,
        uploadLatencyMs: ulLatency,
        bytesDownloaded: dlBytes,
        bytesUploaded: ulBytes,
        elapsedSecs: durationSecs,
        isRunning: false,
        warning: null,
      };

      this.speedTests.unshift(result);
      if (this.speedTests.length > 500) this.speedTests.pop();
      this.flushToDisk();
      return result;
    } finally {
      this.testRunning = false;
    }
  }

  private finishCancelled(
    runId: string,
    server: SpeedTestServer,
    activeInterface: string | null,
    probeMethod: LatencyMethod,
    durationSecs: number
  ): SpeedTestResult {
    const res: SpeedTestResult = {
      id: runId,
      timestampMs: Date.now(),
      status: 'cancelled',
      statusDetail: 'Speed test cancelled by user.',
      serverId: server.id,
      serverName: server.name,
      serverProvider: server.provider,
      serverRegion: server.region,
      interfaceName: activeInterface,
      probeMethod,
      downloadMbps: null,
      uploadMbps: null,
      idleLatencyMs: null,
      downloadLatencyMs: null,
      uploadLatencyMs: null,
      jitterMs: null,
      packetLossPercent: null,
      downloadedBytes: 0,
      uploadedBytes: 0,
      durationSecs: Math.round(durationSecs * 100) / 100,
      partialMeasurement: false,
      measurementNotes: ['Cancelled immediately before completion.'],
      error: null,
    };
    this.progress.stage = 'cancelled';
    this.progress.stageLabel = 'Cancelled';
    this.progress.isRunning = false;
    this.progress.percentComplete = 0;
    this.speedTests.unshift(res);
    this.flushToDisk();
    return res;
  }

  private async streamDownload(
    urlStr: string,
    durationSecs: number,
    maxBytes: number,
    timeoutSecs: number,
    latencyUrl: string
  ): Promise<{ bytes: number; mbps: number | null; loadedLatencyMs: number | null; cancelled: boolean; partial: boolean; note: string }> {
    const u = validateHttpUrl(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const latU = validateHttpUrl(latencyUrl);
    const latPort = latU.port ? Number(latU.port) : latU.protocol === 'https:' ? 443 : 80;

    return await new Promise((resolve, reject) => {
      const deadlineMs = Date.now() + durationSecs * 1000;
      const startNs = process.hrtime.bigint();
      let bytes = 0;
      let loadedSamples: number[] = [];
      let lastPing = 0;
      let settled = false;

      const req = mod.request(
        u,
        { method: 'GET', timeout: timeoutSecs * 1000, headers: { 'User-Agent': 'SysMon-Pro/1.3' } },
        (res) => {
          if ((res.statusCode || 0) >= 400) {
            settled = true;
            res.resume();
            reject(new Error(`Download endpoint returned HTTP ${res.statusCode}`));
            return;
          }
          const finish = (cancelled: boolean, partial: boolean, note: string) => {
            if (settled) return;
            settled = true;
            req.destroy();
            const elapsed = Number(process.hrtime.bigint() - startNs) / 1_000_000_000;
            const mbps = computeMbps(bytes, elapsed);
            const avgLat = loadedSamples.length
              ? Math.round((loadedSamples.reduce((s, n) => s + n, 0) / loadedSamples.length) * 100) / 100
              : null;
            resolve({ bytes, mbps, loadedLatencyMs: avgLat, cancelled, partial, note });
          };

          res.on('data', (chunk: Buffer) => {
            if (this.testCancel) {
              finish(true, true, 'Download cancelled.');
              return;
            }
            bytes += chunk.length;
            const elapsed = Number(process.hrtime.bigint() - startNs) / 1_000_000_000;
            const liveMbps = computeMbps(bytes, elapsed);
            this.progress.bytesDownloaded = bytes;
            this.progress.currentDownloadMbps = liveMbps;
            this.progress.elapsedSecs = Math.round(elapsed * 10) / 10;
            this.progress.percentComplete = Math.min(65, 35 + (elapsed / durationSecs) * 30);

            const now = Date.now();
            if (now - lastPing >= 900) {
              lastPing = now;
              void runTcpConnectMs(latU.hostname, latPort, 1200)
                .then((rtt) => {
                  loadedSamples.push(rtt);
                  this.progress.downloadLatencyMs =
                    Math.round((loadedSamples.reduce((s, n) => s + n, 0) / loadedSamples.length) * 100) / 100;
                })
                .catch(() => null);
            }

            if (Date.now() >= deadlineMs || bytes >= maxBytes) {
              finish(false, false, 'Streaming HTTP download completed.');
            }
          });
          res.on('end', () => finish(false, false, 'Streaming HTTP download completed.'));
          res.on('error', (err) => {
            if (bytes > 0) finish(false, true, `Download interrupted: ${err.message}`);
            else if (!settled) {
              settled = true;
              reject(err);
            }
          });
        }
      );
      req.on('timeout', () => {
        if (!settled) {
          settled = true;
          req.destroy(new Error(`Download timed out after ${timeoutSecs}s`));
        }
      });
      req.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
      req.end();
    });
  }

  private async streamUpload(
    urlStr: string,
    durationSecs: number,
    maxBytes: number,
    timeoutSecs: number,
    latencyUrl: string
  ): Promise<{ bytes: number; mbps: number | null; loadedLatencyMs: number | null; cancelled: boolean; partial: boolean; note: string }> {
    const u = validateHttpUrl(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const latU = validateHttpUrl(latencyUrl);
    const latPort = latU.port ? Number(latU.port) : latU.protocol === 'https:' ? 443 : 80;

    return await new Promise((resolve, reject) => {
      const deadlineMs = Date.now() + durationSecs * 1000;
      const startNs = process.hrtime.bigint();
      let bytes = 0;
      const loadedSamples: number[] = [];
      let lastPing = 0;
      let settled = false;

      const finish = (cancelled: boolean, partial: boolean, note: string) => {
        if (settled) return;
        settled = true;
        const elapsed = Number(process.hrtime.bigint() - startNs) / 1_000_000_000;
        const mbps = computeMbps(bytes, elapsed);
        const avgLat = loadedSamples.length
          ? Math.round((loadedSamples.reduce((s, n) => s + n, 0) / loadedSamples.length) * 100) / 100
          : null;
        resolve({ bytes, mbps, loadedLatencyMs: avgLat, cancelled, partial, note });
      };

      const req = mod.request(
        u,
        {
          method: 'POST',
          timeout: timeoutSecs * 1000,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Transfer-Encoding': 'chunked',
            'User-Agent': 'SysMon-Pro/1.3',
          },
        },
        (res) => {
          res.resume();
          res.on('end', () => finish(false, false, 'Streaming HTTP upload completed using generated non-PII bytes.'));
        }
      );

      req.on('timeout', () => {
        if (bytes > 0) finish(false, true, 'Upload timed out with partial bytes uploaded.');
        else if (!settled) {
          settled = true;
          reject(new Error(`Upload timed out after ${timeoutSecs}s`));
        }
      });
      req.on('error', (err) => {
        if (bytes > 0) finish(false, true, `Upload ended early: ${err.message}`);
        else if (!settled) {
          settled = true;
          reject(err);
        }
      });

      const writeMore = () => {
        while (!settled) {
          if (this.testCancel) {
            req.destroy();
            finish(true, true, 'Upload cancelled.');
            return;
          }
          if (Date.now() >= deadlineMs || bytes >= maxBytes) {
            req.end();
            return;
          }
          const ok = req.write(STATIC_SYNTHETIC_CHUNK);
          bytes += STATIC_SYNTHETIC_CHUNK.length;
          const elapsed = Number(process.hrtime.bigint() - startNs) / 1_000_000_000;
          this.progress.bytesUploaded = bytes;
          this.progress.currentUploadMbps = computeMbps(bytes, elapsed);
          this.progress.elapsedSecs = Math.round(elapsed * 10) / 10;
          this.progress.percentComplete = Math.min(96, 70 + (elapsed / durationSecs) * 26);

          const now = Date.now();
          if (now - lastPing >= 900) {
            lastPing = now;
            void runTcpConnectMs(latU.hostname, latPort, 1200)
              .then((rtt) => {
                loadedSamples.push(rtt);
                this.progress.uploadLatencyMs =
                  Math.round((loadedSamples.reduce((s, n) => s + n, 0) / loadedSamples.length) * 100) / 100;
              })
              .catch(() => null);
          }

          if (!ok) {
            req.once('drain', writeMore);
            return;
          }
        }
      };

      writeMore();
    });
  }

  public startPacketLossMonitor(cfg: PacketLossSessionConfig): PacketLossMeasurement {
    if (this.packetLoss.running) {
      throw new Error('A packet loss monitor session is already running.');
    }
    const target = String(cfg.target || '').trim();
    if (!isValidProbeTarget(target)) {
      throw new Error('Invalid packet loss target hostname or IP.');
    }
    const count = Math.max(5, Math.min(200, Number(cfg.count || 20)));
    const intervalMs = Math.max(250, Math.min(10_000, Number(cfg.intervalMs || 1000)));
    const timeoutMs = Math.max(250, Math.min(10_000, Number(cfg.timeoutMs || 1500)));
    const port = Number(cfg.port || 443);

    this.packetLossCancel = false;
    this.packetLoss = {
      ...this.packetLoss,
      sessionId: `loss-${Date.now()}`,
      running: true,
      target,
      method: cfg.method || 'icmp',
      probesSent: 0,
      probesReceived: 0,
      probesTimedOut: 0,
      packetLossPercent: null,
      startedAtMs: Date.now(),
      lastUpdatedMs: Date.now(),
      lastRttMs: null,
    };

    const runOne = async (idx: number) => {
      if (this.packetLossCancel || idx >= count) {
        this.packetLoss.running = false;
        this.packetLoss.lastUpdatedMs = Date.now();
        if (this.packetLoss.packetLossPercent != null) {
          const point: PacketLossHistoryPoint = {
            timestampMs: Date.now(),
            target: this.packetLoss.target,
            method: this.packetLoss.method,
            probesSent: this.packetLoss.probesSent,
            probesReceived: this.packetLoss.probesReceived,
            packetLossPercent: this.packetLoss.packetLossPercent,
          };
          this.packetLoss.history.push(point);
          if (this.packetLoss.history.length > 200) this.packetLoss.history.shift();
          this.flushToDisk();
        }
        return;
      }
      try {
        const rtt = await this.probeHostMethod(target, port, cfg.method || 'icmp', null, timeoutMs);
        this.packetLoss.probesSent += 1;
        this.packetLoss.probesReceived += 1;
        this.packetLoss.lastRttMs = rtt;
      } catch {
        this.packetLoss.probesSent += 1;
        this.packetLoss.probesTimedOut += 1;
      }
      this.packetLoss.lastUpdatedMs = Date.now();
      this.packetLoss.packetLossPercent = computePacketLossPercent(
        this.packetLoss.probesSent,
        this.packetLoss.probesReceived
      );
      if (!this.packetLossCancel && idx + 1 < count) {
        this.packetLossTimer = setTimeout(() => {
          void runOne(idx + 1);
        }, intervalMs);
      } else {
        void runOne(count);
      }
    };

    void runOne(0);
    return { ...this.packetLoss };
  }

  public stopPacketLossMonitor(): PacketLossMeasurement {
    this.packetLossCancel = true;
    if (this.packetLossTimer) {
      clearTimeout(this.packetLossTimer);
      this.packetLossTimer = null;
    }
    this.packetLoss.running = false;
    this.packetLoss.lastUpdatedMs = Date.now();
    return { ...this.packetLoss };
  }

  public getPacketLossStatus(): PacketLossMeasurement {
    return { ...this.packetLoss, history: [...this.packetLoss.history] };
  }

  public getDashboard(
    interfaces: NetworkInterface[],
    dnsServers: string[],
    connectionStatus: string,
    activeInterface: string,
    win = '15m'
  ): NetworkQualityDashboard {
    const lat = this.getLatencyStatistics(win, null);
    const jit = this.getJitterMetrics(win, null);
    const stab = this.getStabilityStatus();
    const pkt = this.getPacketLossStatus();
    const qualityScore = computeQualityScore(
      this.settings.enableQualityScore,
      lat.currentMs ?? lat.avgMs,
      jit.currentJitterMs ?? jit.avgJitterMs,
      pkt.packetLossPercent,
      stab.uptimePercent,
      this.settings.qualityWeights
    );
    return {
      activeInterface,
      connectionStatus,
      latestSpeedTest: this.speedTests[0] ? { ...this.speedTests[0] } : null,
      progress: this.getProgress(),
      latencyStats: lat,
      jitter: jit,
      packetLoss: pkt,
      stability: stab,
      qualityScore,
      servers: this.servers.map((s) => ({ ...s })),
      selectedServerId: this.selectedServerId,
      activeTargets: this.buildProbeTargets(interfaces, dnsServers),
      settings: structuredClone(this.settings),
      timestampMs: Date.now(),
    };
  }

  public getHistory(period = '24h'): NetworkQualityHistory {
    const durMs = Math.max(86_400_000, windowToMs(period));
    const cutoff = Date.now() - durMs;
    const jit = this.getJitterMetrics(period, null);
    return {
      period,
      speedTests: this.speedTests.filter((r) => r.timestampMs >= cutoff),
      latencySamplesCount: this.latencySeries.filter((s) => s.timestampMs >= cutoff).length,
      latencySeries: this.latencySeries.filter((s) => s.timestampMs >= cutoff).slice(-400),
      jitterSeries: jit.points,
      packetLossSeries: this.packetLoss.history.filter((p) => p.timestampMs >= cutoff),
      stabilityEvents: this.stabilityEvents.filter((e) => e.timestampMs >= cutoff),
      dataFilePath: this.dataFilePath || 'in-memory',
      retentionDays: this.settings.retentionDays,
    };
  }

  public getSettings(): NetworkMonitoringSettings {
    return structuredClone(this.settings);
  }

  public updateSettings(
    next: NetworkMonitoringSettings,
    collectContext?: () => Promise<{ interfaces: NetworkInterface[]; dnsServers: string[] }>
  ): NetworkMonitoringSettings {
    this.settings = {
      ...this.settings,
      ...next,
      probeIntervalSecs: Math.max(2, Math.min(300, Number(next.probeIntervalSecs || 5))),
      probeTimeoutMs: Math.max(300, Math.min(10_000, Number(next.probeTimeoutMs || 2000))),
      retentionDays: Math.max(1, Math.min(90, Number(next.retentionDays || 30))),
      qualityWeights: {
        ...this.settings.qualityWeights,
        ...(next.qualityWeights || {}),
      },
      notifications: {
        ...this.settings.notifications,
        ...(next.notifications || {}),
      },
    };
    if (this.settingsFilePath) {
      try {
        writeJsonAtomic(this.settingsFilePath, this.settings);
      } catch {
        // ignore
      }
    }
    this.flushToDisk();
    if (collectContext) {
      this.syncScheduler(collectContext);
    }
    return this.getSettings();
  }

  private pruneExpired(nowMs: number): void {
    const cutoff = nowMs - Math.max(1, Math.min(90, this.settings.retentionDays)) * 86_400_000;
    this.speedTests = this.speedTests.filter((s) => s.timestampMs >= cutoff);
    this.latencySeries = this.latencySeries.filter((s) => s.timestampMs >= cutoff);
    this.packetLoss.history = this.packetLoss.history.filter((p) => p.timestampMs >= cutoff);
    this.stabilityEvents = this.stabilityEvents.filter((e) => e.timestampMs >= cutoff);
  }

  public clearHistory(): NetworkQualityHistory {
    this.speedTests = [];
    this.latencySeries = [];
    this.packetLoss.history = [];
    this.stabilityEvents = [];
    this.interruptionCount = 0;
    this.totalStabilityProbes = 0;
    this.healthyStabilityProbes = 0;
    this.consecutiveFailures = 0;
    this.lastInterruptionMs = null;
    this.lastRecoverySecs = null;
    this.flushToDisk();
    return this.getHistory('24h');
  }

  public exportHistoryBuffer(format: 'csv' | 'json'): { content: string; mime: string; count: number } {
    if (format === 'json') {
      return {
        content: JSON.stringify(this.speedTests, null, 2),
        mime: 'application/json; charset=utf-8',
        count: this.speedTests.length,
      };
    }
    const header =
      'id,timestampMs,status,serverName,provider,probeMethod,downloadMbps,uploadMbps,idleLatencyMs,downloadLatencyMs,uploadLatencyMs,jitterMs,packetLossPercent,durationSecs';
    const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = this.speedTests.map((r) =>
      [
        csvEscape(r.id),
        r.timestampMs,
        csvEscape(r.status),
        csvEscape(r.serverName),
        csvEscape(r.serverProvider),
        csvEscape(r.probeMethod),
        r.downloadMbps ?? '',
        r.uploadMbps ?? '',
        r.idleLatencyMs ?? '',
        r.downloadLatencyMs ?? '',
        r.uploadLatencyMs ?? '',
        r.jitterMs ?? '',
        r.packetLossPercent ?? '',
        r.durationSecs,
      ].join(',')
    );
    return {
      content: [header, ...rows].join('\n'),
      mime: 'text/csv; charset=utf-8',
      count: this.speedTests.length,
    };
  }

  public exportHistoryToFile(filePath: string, format: 'csv' | 'json'): SpeedTestExportResult {
    try {
      const target = validateQualityExportPath(filePath);
      const buf = this.exportHistoryBuffer(format);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf.content, 'utf-8');
      return {
        success: true,
        format,
        path: target,
        recordsExported: buf.count,
        bytesWritten: Buffer.byteLength(buf.content, 'utf-8'),
        error: null,
      };
    } catch (err: any) {
      return {
        success: false,
        format,
        path: filePath,
        recordsExported: 0,
        bytesWritten: 0,
        error: err?.message || 'Failed to export speed test history',
      };
    }
  }
}

export const hostSpeedTestMonitor = new HostSpeedTestMonitor();
