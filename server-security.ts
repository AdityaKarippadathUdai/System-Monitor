import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import type {
  AllowlistRule,
  AllowlistRuleType,
  BaselineProcessUsage,
  DetectionKind,
  EndpointDetails,
  IpAddressRange,
  ListeningPortEvent,
  ListeningPortRecord,
  MonitoredEndpoint,
  NetworkAnomaly,
  NewAllowlistRuleInput,
  PortClassification,
  PortSecuritySnapshot,
  SecurityAlert,
  SecurityAlertDetails,
  SecurityAlertFilter,
  SecurityAlertStatus,
  SecurityBaseline,
  SecurityCapabilitySource,
  SecurityCategory,
  SecurityDetectionRule,
  SecurityEvent,
  SecurityEventFilter,
  SecurityEvidence,
  SecurityExportResult,
  SecurityMonitoringState,
  SecurityMonitoringStatus,
  SecurityNotificationDispatch,
  SecurityOverallStatus,
  SecurityOverview,
  SecurityRuleConfig,
  SecuritySettings,
  SecuritySeverity,
  SecurityStatistics,
  SecurityStreamPayload,
} from './src/types/security';
import type {
  NetworkConnection,
  NetworkTrafficOverview,
  ProcessNetworkUsage,
  ConnectionEvent,
} from './src/types/network';
import type { DnsMonitoringStatus, DnsServerConfiguration, DnsTransaction } from './src/types/dns';
import type { PacketCapturePermissions, PacketCaptureStatus } from './src/types/packet';

function severityRank(s: SecuritySeverity): number {
  switch (s) {
    case 'informational':
      return 0;
    case 'low':
      return 1;
    case 'medium':
      return 2;
    case 'high':
      return 3;
    case 'critical':
      return 4;
  }
}

function defaultRuleConfigs(): SecurityRuleConfig[] {
  return [
    {
      id: 'conn_unfamiliar_remote_ip',
      enabled: true,
      severity: 'low',
      thresholdValue: 1,
      thresholdUnit: 'endpoint',
      windowSeconds: 300,
      cooldownSeconds: 300,
      notifyEnabled: false,
    },
    {
      id: 'conn_high_connection_count',
      enabled: true,
      severity: 'medium',
      thresholdValue: 60,
      thresholdUnit: 'connections',
      windowSeconds: 60,
      cooldownSeconds: 180,
      notifyEnabled: true,
    },
    {
      id: 'conn_repeated_failed_attempts',
      enabled: true,
      severity: 'medium',
      thresholdValue: 8,
      thresholdUnit: 'failures',
      windowSeconds: 60,
      cooldownSeconds: 180,
      notifyEnabled: true,
    },
    {
      id: 'conn_risky_plain_port',
      enabled: true,
      severity: 'medium',
      thresholdValue: 1,
      thresholdUnit: 'connection',
      windowSeconds: 60,
      cooldownSeconds: 300,
      notifyEnabled: true,
    },
    {
      id: 'conn_new_app_network_activity',
      enabled: true,
      severity: 'informational',
      thresholdValue: 1,
      thresholdUnit: 'process',
      windowSeconds: 300,
      cooldownSeconds: 600,
      notifyEnabled: false,
    },
    {
      id: 'port_new_listening_service',
      enabled: true,
      severity: 'medium',
      thresholdValue: 1,
      thresholdUnit: 'port',
      windowSeconds: 60,
      cooldownSeconds: 300,
      notifyEnabled: true,
    },
    {
      id: 'port_public_bind_exposure',
      enabled: true,
      severity: 'medium',
      thresholdValue: 1,
      thresholdUnit: 'port',
      windowSeconds: 60,
      cooldownSeconds: 600,
      notifyEnabled: false,
    },
    {
      id: 'port_process_or_binding_changed',
      enabled: true,
      severity: 'high',
      thresholdValue: 1,
      thresholdUnit: 'port',
      windowSeconds: 60,
      cooldownSeconds: 300,
      notifyEnabled: true,
    },
    {
      id: 'dns_resolver_degraded',
      enabled: true,
      severity: 'medium',
      thresholdValue: 35,
      thresholdUnit: 'percent',
      windowSeconds: 120,
      cooldownSeconds: 300,
      notifyEnabled: true,
    },
    {
      id: 'dns_nxdomain_spike',
      enabled: true,
      severity: 'high',
      thresholdValue: 12,
      thresholdUnit: 'nxdomain',
      windowSeconds: 60,
      cooldownSeconds: 240,
      notifyEnabled: true,
    },
    {
      id: 'dns_unfamiliar_server_observed',
      enabled: true,
      severity: 'high',
      thresholdValue: 1,
      thresholdUnit: 'server',
      windowSeconds: 120,
      cooldownSeconds: 300,
      notifyEnabled: true,
    },
    {
      id: 'dns_suspicious_domain_pattern',
      enabled: true,
      severity: 'medium',
      thresholdValue: 55,
      thresholdUnit: 'chars_or_entropy',
      windowSeconds: 120,
      cooldownSeconds: 300,
      notifyEnabled: true,
    },
    {
      id: 'traffic_upload_spike',
      enabled: true,
      severity: 'high',
      thresholdValue: 15,
      thresholdUnit: 'MB/s',
      windowSeconds: 30,
      cooldownSeconds: 180,
      notifyEnabled: true,
    },
    {
      id: 'traffic_app_bandwidth_anomaly',
      enabled: true,
      severity: 'medium',
      thresholdValue: 4.5,
      thresholdUnit: 'x_baseline',
      windowSeconds: 60,
      cooldownSeconds: 240,
      notifyEnabled: true,
    },
    {
      id: 'traffic_baseline_deviation',
      enabled: true,
      severity: 'medium',
      thresholdValue: 4.0,
      thresholdUnit: 'x_baseline',
      windowSeconds: 60,
      cooldownSeconds: 300,
      notifyEnabled: false,
    },
    {
      id: 'device_new_discovered',
      enabled: true,
      severity: 'informational',
      thresholdValue: 1,
      thresholdUnit: 'devices',
      windowSeconds: 60,
      cooldownSeconds: 300,
      notifyEnabled: false,
    },
    {
      id: 'device_unknown_discovered',
      enabled: true,
      severity: 'low',
      thresholdValue: 1,
      thresholdUnit: 'devices',
      windowSeconds: 60,
      cooldownSeconds: 600,
      notifyEnabled: true,
    },
    {
      id: 'device_ip_changed',
      enabled: true,
      severity: 'informational',
      thresholdValue: 1,
      thresholdUnit: 'changes',
      windowSeconds: 60,
      cooldownSeconds: 300,
      notifyEnabled: false,
    },
    {
      id: 'device_flapping_presence',
      enabled: true,
      severity: 'low',
      thresholdValue: 4,
      thresholdUnit: 'transitions',
      windowSeconds: 300,
      cooldownSeconds: 600,
      notifyEnabled: false,
    },
  ];
}

function defaultSettings(): SecuritySettings {
  return {
    monitoringEnabled: true,
    persistHistory: true,
    retentionDays: 14,
    maxStoredAlerts: 1500,
    maxStoredEvents: 3000,
    alertDeduplicationSecs: 300,
    baselineMinObservationSecs: 300,
    baselineMinSamples: 20,
    enableStatisticalBaseline: true,
    notifications: {
      enabled: true,
      minimumSeverity: 'medium',
      cooldownSeconds: 120,
      notifyCategories: ['connection', 'port_service', 'dns', 'traffic_anomaly', 'endpoint', 'monitoring'],
      osNotificationsSupported: true,
      notifyOnlyNewOrEscalated: true,
    },
    ruleConfigs: defaultRuleConfigs(),
  };
}

export function classifyIpRange(rawIp: string): IpAddressRange {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0];
  if (!ip) return 'unknown';
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 127) return 'loopback';
    if (a === 0) return 'unspecified';
    if (a === 10) return 'private';
    if (a === 172 && b >= 16 && b <= 31) return 'private';
    if (a === 192 && b === 168) return 'private';
    if (a === 169 && b === 254) return 'link_local';
    if (a >= 224 && a <= 239) return 'multicast';
    if (a === 100 && b >= 64 && b <= 127) return 'private';
    return 'public';
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1') return 'loopback';
    if (lower === '::') return 'unspecified';
    if (lower.startsWith('fe80:')) return 'link_local';
    if (lower.startsWith('fc') || lower.startsWith('fd')) return 'private';
    if (lower.startsWith('ff')) return 'multicast';
    return 'public';
  }
  return 'unknown';
}

function isRiskyPlainPort(port: number): { label: string } | null {
  switch (port) {
    case 21:
      return { label: 'FTP (unencrypted control channel)' };
    case 23:
      return { label: 'Telnet (unencrypted remote shell)' };
    case 69:
      return { label: 'TFTP (unauthenticated trivial file transfer)' };
    case 135:
      return { label: 'MSRPC Endpoint Mapper' };
    case 445:
      return { label: 'SMB over TCP' };
    case 1433:
      return { label: 'Microsoft SQL Server' };
    case 2375:
      return { label: 'Unencrypted Docker API' };
    case 3389:
      return { label: 'RDP Remote Desktop' };
    case 5900:
      return { label: 'VNC Remote Display' };
    case 6379:
      return { label: 'Redis plaintext protocol' };
    default:
      return null;
  }
}

function isExpectedPort(port: number): string | null {
  switch (port) {
    case 22:
      return 'SSH server';
    case 53:
      return 'Local DNS service/stub';
    case 67:
    case 68:
      return 'DHCP client/service';
    case 80:
      return 'Local HTTP server';
    case 443:
      return 'Local HTTPS server';
    case 631:
      return 'CUPS printing service (IPP)';
    case 5353:
      return 'mDNS / Avahi / Bonjour discovery';
    case 5432:
      return 'PostgreSQL local database';
    case 3000:
    case 5173:
    case 8080:
    case 8443:
      return 'Local web/dev server';
    default:
      return null;
  }
}

function isWildcardBind(addr: string): boolean {
  const c = addr.trim();
  return c === '0.0.0.0' || c === '::' || c === '*' || c === '[::]';
}

function shannonEntropy(input: string): number {
  if (!input) return 0;
  const freq = new Map<string, number>();
  for (const ch of input) {
    freq.set(ch, (freq.get(ch) || 0) + 1);
  }
  const len = input.length;
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function looksSuspiciousDomain(domain: string): string | null {
  const clean = domain.trim().replace(/\.$/, '').toLowerCase();
  if (!clean || clean.endsWith('.local') || clean.endsWith('.arpa')) return null;
  const labels = clean.split('.').filter(Boolean);
  if (labels.length === 0) return null;
  const longest = labels.reduce((m, l) => Math.max(m, l.length), 0);
  const entropy = shannonEntropy(labels[0]);
  if (longest >= 38) {
    return `Unusually long DNS label (${longest} characters) observed for ${clean}`;
  }
  if (clean.length >= 60 && entropy >= 3.85) {
    return `High-entropy (${entropy.toFixed(2)}) long domain (${clean.length} chars): ${clean}`;
  }
  if (labels[0].length >= 24 && entropy >= 4.0) {
    return `High-entropy leftmost DNS label (${entropy.toFixed(2)}): ${clean}`;
  }
  return null;
}

interface SecurityCandidate {
  dedupKey: string;
  ruleId: string;
  ruleName: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  detectionKind: DetectionKind;
  title: string;
  description: string;
  caveat: string | null;
  recommendation: string;
  sourceModule: string;
  evidence: SecurityEvidence;
}

function resolveSecurityPaths(): { dataFile: string; settingsFile: string } {
  const baseDir =
    process.platform === 'win32' && process.env.APPDATA
      ? path.join(process.env.APPDATA, 'sysmon-pro')
      : path.join(os.homedir(), '.local', 'share', 'sysmon-pro');

  try {
    fs.mkdirSync(baseDir, { recursive: true });
    const testProbe = path.join(baseDir, '.write-check');
    fs.writeFileSync(testProbe, '1', 'utf-8');
    fs.unlinkSync(testProbe);
    return {
      dataFile: path.join(baseDir, 'security_data.json'),
      settingsFile: path.join(baseDir, 'security_settings.json'),
    };
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'sysmon-pro');
    try {
      fs.mkdirSync(fallbackDir, { recursive: true });
    } catch {
      // ignore
    }
    return {
      dataFile: path.join(fallbackDir, 'security_data.json'),
      settingsFile: path.join(fallbackDir, 'security_settings.json'),
    };
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

export function validateSecurityExportPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) throw new Error('Export path cannot be empty.');
  if (trimmed.includes('\0')) throw new Error('Invalid null byte in export path.');
  const normalized = path.normalize(trimmed);
  if (normalized.split(path.sep).includes('..')) {
    throw new Error('Parent directory traversal (..) is not allowed in export path.');
  }
  const abs = path.isAbsolute(normalized) ? normalized : path.join(os.tmpdir(), 'sysmon-pro-exports', normalized);
  return abs;
}

export interface HostSecurityEvaluationInput {
  overview: NetworkTrafficOverview;
  processes: ProcessNetworkUsage[];
  connections: NetworkConnection[];
  newConnectionEvents: ConnectionEvent[];
  dnsStatus: DnsMonitoringStatus;
  dnsServers: DnsServerConfiguration;
  dnsTransactions: DnsTransaction[];
  packetStatus: PacketCaptureStatus;
  packetPermissions: PacketCapturePermissions;
  nowMs?: number;
}

export class HostSecurityMonitor {
  private settings: SecuritySettings;
  private allowlist: AllowlistRule[] = [];
  private baseline: SecurityBaseline;
  private alerts: SecurityAlert[] = [];
  private events: SecurityEvent[] = [];
  private anomalies: NetworkAnomaly[] = [];
  private listeningPorts = new Map<string, ListeningPortRecord>();
  private portEvents: ListeningPortEvent[] = [];
  private portBaselineBootstrapped = false;
  private endpoints = new Map<string, MonitoredEndpoint>();
  private knownProcesses = new Set<string>();
  private processBaselinesInitialized = false;
  private lastFailedAttemptsAlertCount = 0;
  private lastEvaluatedMs: number | null = null;
  private suppressedEventsCount = 0;
  private lastPayload: SecurityStreamPayload | null = null;
  private dataFilePath: string;
  private settingsFilePath: string;
  private idSeq = 1;
  private dirtyData = false;
  private lastFlushMs = 0;

  // Baseline running stats
  private prevTotalConns = 0;

  constructor(customPaths?: { dataFile?: string; settingsFile?: string } | null) {
    if (customPaths && (!customPaths.dataFile || !customPaths.settingsFile)) {
      this.dataFilePath = '';
      this.settingsFilePath = '';
    } else {
      const resolved = customPaths?.dataFile && customPaths?.settingsFile
        ? { dataFile: customPaths.dataFile, settingsFile: customPaths.settingsFile }
        : resolveSecurityPaths();
      this.dataFilePath = resolved.dataFile;
      this.settingsFilePath = resolved.settingsFile;
    }

    this.settings = this.loadSettings();
    this.baseline = this.createEmptyBaseline();
    this.loadData();
  }

  private createEmptyBaseline(): SecurityBaseline {
    return {
      observationStartedMs: 0,
      lastUpdatedMs: 0,
      sampleCount: 0,
      minObservationSecs: this.settings.baselineMinObservationSecs,
      minSamplesRequired: this.settings.baselineMinSamples,
      ready: false,
      avgDownloadBytesSec: 0,
      avgUploadBytesSec: 0,
      avgActiveConnections: 0,
      avgNewConnectionsPerTick: 0,
      commonEndpoints: [],
      processProfiles: {},
    };
  }

  private loadSettings(): SecuritySettings {
    const def = defaultSettings();
    if (!this.settingsFilePath) return def;
    try {
      if (fs.existsSync(this.settingsFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.settingsFilePath, 'utf-8'));
        const mergedRules = def.ruleConfigs.map((dr) => {
          const match = Array.isArray(parsed.ruleConfigs)
            ? parsed.ruleConfigs.find((r: any) => r?.id === dr.id)
            : null;
          return match ? { ...dr, ...match } : dr;
        });
        return {
          ...def,
          ...parsed,
          notifications: { ...def.notifications, ...(parsed.notifications || {}) },
          ruleConfigs: mergedRules,
        };
      }
    } catch {
      // fall back
    }
    return def;
  }

  private loadData(): void {
    if (!this.dataFilePath || !this.settings.persistHistory) return;
    try {
      if (fs.existsSync(this.dataFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.dataFilePath, 'utf-8'));
        if (Array.isArray(parsed.allowlist)) this.allowlist = parsed.allowlist;
        if (Array.isArray(parsed.alerts)) this.alerts = parsed.alerts;
        if (Array.isArray(parsed.events)) this.events = parsed.events;
        if (Array.isArray(parsed.anomalies)) this.anomalies = parsed.anomalies;
        if (Array.isArray(parsed.portEvents)) this.portEvents = parsed.portEvents;
        if (Array.isArray(parsed.listeningPorts)) {
          for (const rec of parsed.listeningPorts) {
            if (rec?.id) this.listeningPorts.set(rec.id, rec);
          }
          this.portBaselineBootstrapped = this.listeningPorts.size > 0;
        }
        if (Array.isArray(parsed.endpoints)) {
          for (const ep of parsed.endpoints) {
            if (ep?.ipAddress) this.endpoints.set(ep.ipAddress, ep);
          }
        }
        if (parsed.baseline) {
          this.baseline = { ...this.createEmptyBaseline(), ...parsed.baseline };
        }
        if (typeof parsed.suppressedEventsCount === 'number') {
          this.suppressedEventsCount = parsed.suppressedEventsCount;
        }
        this.pruneExpired(Date.now());
      }
    } catch {
      // ignore corrupted file
    }
  }

  private saveSettings(): void {
    if (!this.settingsFilePath) return;
    try {
      writeJsonAtomic(this.settingsFilePath, this.settings);
    } catch {
      // ignore
    }
  }

  public flushToDisk(force = false): void {
    if (!this.dataFilePath || !this.settings.persistHistory) return;
    const now = Date.now();
    if (!force && (!this.dirtyData || now - this.lastFlushMs < 15_000)) return;
    try {
      writeJsonAtomic(this.dataFilePath, {
        allowlist: this.allowlist,
        alerts: this.alerts,
        events: this.events,
        anomalies: this.anomalies,
        portEvents: this.portEvents,
        listeningPorts: Array.from(this.listeningPorts.values()),
        endpoints: Array.from(this.endpoints.values()),
        baseline: this.baseline,
        suppressedEventsCount: this.suppressedEventsCount,
      });
      this.dirtyData = false;
      this.lastFlushMs = now;
    } catch {
      // ignore disk failure
    }
  }

  private pruneExpired(nowMs: number): void {
    const cutoff = nowMs - Math.max(1, this.settings.retentionDays) * 86_400_000;
    this.alerts = this.alerts
      .filter((a) => a.lastObservedMs >= cutoff)
      .slice(0, this.settings.maxStoredAlerts);
    this.events = this.events
      .filter((e) => e.timestampMs >= cutoff)
      .slice(0, this.settings.maxStoredEvents);
    this.anomalies = this.anomalies.filter((a) => a.timestampMs >= cutoff).slice(0, 600);
    this.portEvents = this.portEvents.filter((p) => p.timestampMs >= cutoff).slice(0, 400);
  }

  private nextId(prefix: string, nowMs: number): string {
    this.idSeq += 1;
    return `${prefix}-${nowMs}-${this.idSeq}`;
  }

  private getRuleMap(): Map<string, SecurityRuleConfig> {
    return new Map(this.settings.ruleConfigs.map((r) => [r.id, r]));
  }

  private isAllowlisted(ev: SecurityEvidence, category: SecurityCategory): AllowlistRule | null {
    for (const rule of this.allowlist) {
      if (!rule.enabled) continue;
      const val = rule.value.trim().toLowerCase();
      if (!val || val === '*') continue;
      let matched = false;
      switch (rule.ruleType) {
        case 'process_path':
          matched = Boolean(ev.executablePath && ev.executablePath.toLowerCase() === val);
          break;
        case 'process_identity':
          matched =
            (ev.applicationKey && ev.applicationKey.toLowerCase() === val) ||
            (ev.processName && ev.processName.toLowerCase() === val);
          break;
        case 'listening_port':
          if (category === 'port_service' && ev.localPort != null && String(ev.localPort) === val) {
            matched =
              !rule.protocol ||
              (Boolean(ev.protocol) && ev.protocol!.toLowerCase() === rule.protocol.toLowerCase());
          }
          break;
        case 'local_ip':
          matched = Boolean(ev.localAddress && ev.localAddress.toLowerCase() === val);
          break;
        case 'dns_server':
          matched = Boolean(ev.dnsServer && ev.dnsServer.toLowerCase() === val);
          break;
        case 'interface':
          matched = Boolean(ev.interfaceName && ev.interfaceName.toLowerCase() === val);
          break;
        case 'endpoint':
          matched =
            (ev.remoteAddress && ev.remoteAddress.toLowerCase() === val) ||
            (ev.domain && ev.domain.toLowerCase() === val);
          break;
      }
      if (matched) {
        return rule;
      }
    }
    return null;
  }

  public evaluateTick(input: HostSecurityEvaluationInput): SecurityStreamPayload {
    const nowMs = input.nowMs ?? Date.now();
    this.lastEvaluatedMs = nowMs;

    const ruleMap = this.getRuleMap();
    const candidates: SecurityCandidate[] = [];

    // 1. Update endpoints from active connections & DNS answers
    this.updateEndpoints(input.connections, input.dnsTransactions, nowMs);

    // 2. Port monitoring
    this.evaluateListeningPorts(input.connections, ruleMap, nowMs, candidates);

    // 3. Connection security
    this.evaluateConnections(input.connections, input.newConnectionEvents, ruleMap, nowMs, candidates);

    // 4. DNS security
    this.evaluateDnsSecurity(input.dnsStatus, input.dnsServers, input.dnsTransactions, ruleMap, nowMs, candidates);

    // 5. Baseline & traffic anomalies
    this.updateAndEvaluateTrafficBaseline(input.overview, input.processes, input.connections, ruleMap, nowMs, candidates);

    const newAlerts: SecurityAlert[] = [];
    const updatedAlerts: SecurityAlert[] = [];
    const newEvents: SecurityEvent[] = [];
    const notifications: SecurityNotificationDispatch[] = [];

    if (this.settings.monitoringEnabled) {
      for (const c of candidates) {
        const ruleCfg = ruleMap.get(c.ruleId);
        if (ruleCfg && !ruleCfg.enabled) continue;
        const matchedAllow = this.isAllowlisted(c.evidence, c.category);
        if (matchedAllow) {
          matchedAllow.lastMatchedMs = nowMs;
          matchedAllow.matchCount += 1;
          this.suppressedEventsCount += 1;
          this.dirtyData = true;
          continue;
        }

        const effectiveSeverity = ruleCfg ? ruleCfg.severity : c.severity;
        const cooldownMs = (ruleCfg ? ruleCfg.cooldownSeconds : this.settings.alertDeduplicationSecs) * 1000;

        // Deduplicate against active (non-resolved/ignored) alerts with same dedupKey inside cooldown/lifetime
        const existing = this.alerts.find(
          (a) =>
            a.dedupKey === c.dedupKey &&
            a.status !== 'resolved' &&
            a.status !== 'ignored'
        );

        if (existing) {
          existing.lastObservedMs = nowMs;
          existing.occurrenceCount += 1;
          existing.description = c.description;
          existing.primaryEvidence = c.evidence;
          if (severityRank(effectiveSeverity) > severityRank(existing.severity)) {
            existing.severity = effectiveSeverity;
          }
          if (existing.evidenceHistory.length < 15) {
            existing.evidenceHistory.push(c.evidence);
          }
          if (!updatedAlerts.some((u) => u.id === existing.id)) {
            updatedAlerts.push({ ...existing });
          }

          if (c.category === 'traffic_anomaly') {
            this.anomalies.unshift({
              id: this.nextId('anom', nowMs),
              timestampMs: nowMs,
              detectionKind: c.detectionKind,
              ruleId: c.ruleId,
              category: c.category,
              severity: effectiveSeverity,
              title: c.title,
              description: c.description,
              caveat: c.caveat || 'Observed deviation from local baseline/threshold.',
              metricName: c.evidence.observedMetric || 'rate',
              observedValue: c.evidence.observedValue ?? 0,
              baselineValue: null,
              thresholdValue: c.evidence.thresholdValue ?? null,
              processName: c.evidence.processName ?? null,
              applicationKey: c.evidence.applicationKey ?? null,
              relatedAlertId: existing.id,
            });
          }

          const shouldRenotify =
            !this.settings.notifications.notifyOnlyNewOrEscalated &&
            (existing.lastNotifiedMs == null || nowMs - existing.lastNotifiedMs >= cooldownMs);
          if (shouldRenotify && this.shouldNotify(effectiveSeverity, c.category, ruleCfg)) {
            existing.lastNotifiedMs = nowMs;
            existing.notificationSent = true;
            notifications.push({
              id: this.nextId('notif', nowMs),
              alertId: existing.id,
              severity: effectiveSeverity,
              category: c.category,
              title: existing.title,
              body: existing.description,
              timestampMs: nowMs,
            });
          }
          this.dirtyData = true;
        } else {
          // Skip reopening within cooldown if recently suppressed/created
          const recentSame = this.alerts.find(
            (a) => a.dedupKey === c.dedupKey && nowMs - a.lastObservedMs < Math.min(cooldownMs, 60_000)
          );
          if (recentSame) continue;

          const alertId = this.nextId('sec-alert', nowMs);
          const eventId = this.nextId('sec-evt', nowMs);
          const notifyNow = this.shouldNotify(effectiveSeverity, c.category, ruleCfg);

          const alert: SecurityAlert = {
            id: alertId,
            dedupKey: c.dedupKey,
            ruleId: c.ruleId,
            ruleName: c.ruleName,
            category: c.category,
            severity: effectiveSeverity,
            status: 'new',
            detectionKind: c.detectionKind,
            title: c.title,
            description: c.description,
            caveat: c.caveat,
            recommendation: c.recommendation,
            sourceModule: c.sourceModule,
            firstObservedMs: nowMs,
            lastObservedMs: nowMs,
            occurrenceCount: 1,
            suppressedCount: 0,
            primaryEvidence: c.evidence,
            evidenceHistory: [c.evidence],
            relatedEventIds: [eventId],
            statusHistory: [
              {
                timestampMs: nowMs,
                fromStatus: null,
                toStatus: 'new',
                reason: 'Detected by rule evaluation',
              },
            ],
            notes: [],
            notificationSent: notifyNow,
            lastNotifiedMs: notifyNow ? nowMs : null,
          };

          const secEvent: SecurityEvent = {
            id: eventId,
            timestampMs: nowMs,
            category: c.category,
            severity: effectiveSeverity,
            eventType: c.ruleId,
            title: c.title,
            description: c.description,
            sourceModule: c.sourceModule,
            alertId,
            evidence: c.evidence,
          };

          this.alerts.unshift(alert);
          this.events.unshift(secEvent);
          newAlerts.push({ ...alert });
          newEvents.push({ ...secEvent });

          if (c.category === 'traffic_anomaly') {
            this.anomalies.unshift({
              id: this.nextId('anom', nowMs),
              timestampMs: nowMs,
              detectionKind: c.detectionKind,
              ruleId: c.ruleId,
              category: c.category,
              severity: effectiveSeverity,
              title: c.title,
              description: c.description,
              caveat: c.caveat || 'Observed deviation from local threshold.',
              metricName: c.evidence.observedMetric || 'rate',
              observedValue: c.evidence.observedValue ?? 0,
              baselineValue: null,
              thresholdValue: c.evidence.thresholdValue ?? null,
              processName: c.evidence.processName ?? null,
              applicationKey: c.evidence.applicationKey ?? null,
              relatedAlertId: alertId,
            });
          }

          if (notifyNow) {
            notifications.push({
              id: this.nextId('notif', nowMs),
              alertId,
              severity: effectiveSeverity,
              category: c.category,
              title: alert.title,
              body: alert.description,
              timestampMs: nowMs,
            });
          }

          this.dirtyData = true;
        }
      }
    }

    this.pruneExpired(nowMs);
    this.flushToDisk(false);

    const overview = this.buildOverview(input, nowMs);
    const payload: SecurityStreamPayload = {
      overview,
      newAlerts,
      updatedAlerts,
      newEvents,
      notifications,
      timestampMs: nowMs,
    };
    this.lastPayload = payload;
    return payload;
  }

  private shouldNotify(
    sev: SecuritySeverity,
    cat: SecurityCategory,
    rule?: SecurityRuleConfig
  ): boolean {
    if (!this.settings.notifications.enabled) return false;
    if (rule && !rule.notifyEnabled) return false;
    if (!this.settings.notifications.notifyCategories.includes(cat)) return false;
    return severityRank(sev) >= severityRank(this.settings.notifications.minimumSeverity);
  }

  private updateEndpoints(
    connections: NetworkConnection[],
    dnsTransactions: DnsTransaction[],
    nowMs: number
  ): void {
    const activeIps = new Set<string>();
    const ipDomains = new Map<string, Set<string>>();
    for (const tx of dnsTransactions) {
      for (const rip of tx.resolvedIps || []) {
        if (!ipDomains.has(rip)) ipDomains.set(rip, new Set());
        ipDomains.get(rip)!.add(tx.domain);
      }
    }

    for (const conn of connections) {
      const remote = conn.remoteAddress?.trim();
      if (!remote || remote === '0.0.0.0' || remote === '::' || remote === '*') continue;
      activeIps.add(remote);
      let ep = this.endpoints.get(remote);
      const procName = conn.process?.name || conn.processName || 'Unknown';
      const appKey = conn.process?.applicationKey || procName.toLowerCase();
      if (!ep) {
        ep = {
          id: `ep-${remote}`,
          ipAddress: remote,
          addressFamily: conn.addressFamily || (remote.includes(':') ? 'IPv6' : 'IPv4'),
          ipRange: classifyIpRange(remote),
          portsObserved: conn.remotePort ? [conn.remotePort] : [],
          protocolsObserved: [conn.protocol],
          processNames: [procName],
          applicationKeys: [appKey],
          firstSeenMs: nowMs,
          lastSeenMs: nowMs,
          connectionCount: 1,
          observedDnsNames: Array.from(ipDomains.get(remote) || []),
          reverseDnsLabel:
            Array.from(ipDomains.get(remote) || [])[0] ||
            (classifyIpRange(remote) === 'loopback'
              ? 'Loopback host'
              : classifyIpRange(remote) === 'private'
              ? 'Private LAN address'
              : 'Unresolved (public IP)'),
          relatedAlertIds: [],
          activeNow: true,
          allowlisted: this.allowlist.some(
            (r) => r.enabled && r.ruleType === 'endpoint' && r.value.toLowerCase() === remote.toLowerCase()
          ),
        };
        this.endpoints.set(remote, ep);
      } else {
        ep.lastSeenMs = nowMs;
        ep.connectionCount += 1;
        ep.activeNow = true;
        if (conn.remotePort && !ep.portsObserved.includes(conn.remotePort)) {
          ep.portsObserved.push(conn.remotePort);
        }
        if (conn.protocol && !ep.protocolsObserved.includes(conn.protocol)) {
          ep.protocolsObserved.push(conn.protocol);
        }
        if (!ep.processNames.includes(procName)) ep.processNames.push(procName);
        if (!ep.applicationKeys.includes(appKey)) ep.applicationKeys.push(appKey);
        const dnsSet = ipDomains.get(remote);
        if (dnsSet) {
          for (const d of dnsSet) {
            if (!ep.observedDnsNames.includes(d)) ep.observedDnsNames.push(d);
          }
          if (ep.observedDnsNames.length > 0) ep.reverseDnsLabel = ep.observedDnsNames[0];
        }
      }
    }

    for (const ep of this.endpoints.values()) {
      ep.activeNow = activeIps.has(ep.ipAddress);
    }

    if (this.endpoints.size > 1000) {
      const sorted = Array.from(this.endpoints.values()).sort((a, b) => a.lastSeenMs - b.lastSeenMs);
      for (const old of sorted.slice(0, sorted.length - 1000)) {
        if (!old.activeNow) this.endpoints.delete(old.ipAddress);
      }
    }
  }

  private evaluateListeningPorts(
    connections: NetworkConnection[],
    _ruleMap: Map<string, SecurityRuleConfig>,
    nowMs: number,
    out: SecurityCandidate[]
  ): void {
    const activeKeys = new Set<string>();
    const listeners = connections.filter((c) => c.isListening || c.state.toUpperCase() === 'LISTEN');

    for (const c of listeners) {
      const portKey = `${c.protocol}:${c.localAddress}:${c.localPort}`;
      activeKeys.add(portKey);
      const procName = c.process?.name || c.processName || 'Unknown';
      const appKey = c.process?.applicationKey || procName.toLowerCase();
      const serviceHint = isExpectedPort(c.localPort);
      const isWild = isWildcardBind(c.localAddress);
      const exposureScope = isWild
        ? 'All Interfaces (LAN/Public reachable if firewall permits)'
        : classifyIpRange(c.localAddress) === 'loopback'
        ? 'Loopback only'
        : 'Interface-scoped';

      const prev = this.listeningPorts.get(portKey);
      if (!prev) {
        const record: ListeningPortRecord = {
          id: portKey,
          protocol: c.protocol,
          addressFamily: c.addressFamily,
          bindAddress: c.localAddress,
          port: c.localPort,
          pid: c.pid ?? null,
          processName: procName,
          applicationKey: appKey,
          executablePath: c.executablePath ?? null,
          interfaceName: c.interfaceName ?? null,
          exposureScope,
          classification: serviceHint ? 'expected' : isWild ? 'requires_review' : 'custom',
          userClassified: false,
          serviceHint,
          firstSeenMs: nowMs,
          lastSeenMs: nowMs,
          activeNow: true,
          changeNote: null,
        };
        this.listeningPorts.set(portKey, record);

        if (this.portBaselineBootstrapped) {
          this.portEvents.unshift({
            id: this.nextId('pevt', nowMs),
            timestampMs: nowMs,
            eventType: 'port_opened',
            protocol: c.protocol,
            port: c.localPort,
            bindAddress: c.localAddress,
            processName: procName,
            previousProcessName: null,
            detail: `Listening socket opened on ${c.localAddress}:${c.localPort} (${c.protocol}) by ${procName}`,
          });

          out.push({
            dedupKey: `port_new:${portKey}:${procName.toLowerCase()}`,
            ruleId: 'port_new_listening_service',
            ruleName: 'New Listening Port / Service Detected',
            category: 'port_service',
            severity: 'medium',
            detectionKind: 'rule_based',
            title: `New listening port ${c.protocol} :${c.localPort} (${procName})`,
            description: `Process "${procName}" opened ${c.protocol} listening socket on ${c.localAddress}:${c.localPort}.`,
            caveat: 'New listeners may belong to newly launched development tools, services, or updates.',
            recommendation:
              'Verify you intentionally started this service; classify as Expected or add an allowlist rule if legitimate.',
            sourceModule: 'Connection Inspector',
            evidence: {
              processName: procName,
              applicationKey: appKey,
              executablePath: c.executablePath ?? null,
              pid: c.pid ?? null,
              localAddress: c.localAddress,
              localPort: c.localPort,
              protocol: c.protocol,
              interfaceName: c.interfaceName ?? null,
              timestampMs: nowMs,
            },
          });

          if (isWild && !serviceHint) {
            out.push({
              dedupKey: `port_public_bind:${portKey}`,
              ruleId: 'port_public_bind_exposure',
              ruleName: 'Unexpected Wildcard / Network-Exposed Listener',
              category: 'port_service',
              severity: 'medium',
              detectionKind: 'rule_based',
              title: `Wildcard listening bind on ${c.localAddress}:${c.localPort}`,
              description: `Process "${procName}" bound ${c.protocol} port ${c.localPort} to ${c.localAddress} (all interfaces).`,
              caveat: 'Host firewall rules may still block inbound packets; wildcard bind alone indicates socket exposure scope.',
              recommendation:
                'Bind local-only services to 127.0.0.1/::1 when external LAN/WAN access is unnecessary.',
              sourceModule: 'Connection Inspector',
              evidence: {
                processName: procName,
                applicationKey: appKey,
                localAddress: c.localAddress,
                localPort: c.localPort,
                protocol: c.protocol,
                timestampMs: nowMs,
              },
            });
          }
        }
      } else {
        const processChanged =
          prev.processName.toLowerCase() !== procName.toLowerCase() &&
          prev.processName !== 'Unknown' &&
          procName !== 'Unknown';
        if (processChanged) {
          this.portEvents.unshift({
            id: this.nextId('pevt', nowMs),
            timestampMs: nowMs,
            eventType: 'process_changed',
            protocol: c.protocol,
            port: c.localPort,
            bindAddress: c.localAddress,
            processName: procName,
            previousProcessName: prev.processName,
            detail: `Port ${c.localPort} owner changed from ${prev.processName} to ${procName}`,
          });
          out.push({
            dedupKey: `port_owner_changed:${portKey}`,
            ruleId: 'port_process_or_binding_changed',
            ruleName: 'Listening Port Process Changed',
            category: 'port_service',
            severity: 'high',
            detectionKind: 'rule_based',
            title: `Listener process changed on port ${c.localPort}`,
            description: `Listening port ${c.localAddress}:${c.localPort} (${c.protocol}) switched from "${prev.processName}" to "${procName}".`,
            caveat: 'Can occur after restarting a daemon with another runtime or service wrapper.',
            recommendation: 'Confirm the new process legitimately owns this listening port.',
            sourceModule: 'Connection Inspector',
            evidence: {
              processName: procName,
              applicationKey: appKey,
              pid: c.pid ?? null,
              localAddress: c.localAddress,
              localPort: c.localPort,
              protocol: c.protocol,
              timestampMs: nowMs,
            },
          });
          prev.changeNote = `Changed from ${prev.processName} to ${procName}`;
        }
        prev.processName = procName;
        prev.applicationKey = appKey;
        prev.pid = c.pid ?? null;
        prev.lastSeenMs = nowMs;
        prev.activeNow = true;
        prev.exposureScope = exposureScope;
      }
    }

    for (const [k, rec] of this.listeningPorts.entries()) {
      if (!activeKeys.has(k) && rec.activeNow) {
        rec.activeNow = false;
      }
    }
    this.portBaselineBootstrapped = true;
  }

  private evaluateConnections(
    connections: NetworkConnection[],
    newEvents: ConnectionEvent[],
    ruleMap: Map<string, SecurityRuleConfig>,
    nowMs: number,
    out: SecurityCandidate[]
  ): void {
    const byApp = new Map<string, { name: string; appKey: string; exe: string | null; count: number; pid: number | null }>();
    let failedCount = 0;

    for (const c of connections) {
      const procName = c.process?.name || c.processName || 'Unknown';
      const appKey = c.process?.applicationKey || procName.toLowerCase();
      const entry = byApp.get(appKey) || {
        name: procName,
        appKey,
        exe: c.executablePath ?? null,
        count: 0,
        pid: c.pid ?? null,
      };
      entry.count += 1;
      byApp.set(appKey, entry);

      const st = c.state.toUpperCase();
      if (st === 'SYN_SENT' || st === 'SYN_RECV') {
        failedCount += 1;
      }

      if (!c.isListening && c.remotePort) {
        const risky = isRiskyPlainPort(c.remotePort);
        if (risky && classifyIpRange(c.remoteAddress) !== 'loopback') {
          out.push({
            dedupKey: `risky_port:${appKey}:${c.remoteAddress}:${c.remotePort}`,
            ruleId: 'conn_risky_plain_port',
            ruleName: 'Unencrypted / Sensitive Port Communication',
            category: 'connection',
            severity: 'medium',
            detectionKind: 'rule_based',
            title: `${procName} connected to port ${c.remotePort} (${risky.label})`,
            description: `Observed outbound ${c.protocol} connection from "${procName}" to ${c.remoteAddress}:${c.remotePort}.`,
            caveat: 'Port number alone identifies common plaintext/administrative protocols; encrypted tunnels may coexist.',
            recommendation: 'Confirm whether this plaintext or remote administration connection is authorized.',
            sourceModule: 'Connection Inspector',
            evidence: {
              processName: procName,
              applicationKey: appKey,
              executablePath: c.executablePath ?? null,
              pid: c.pid ?? null,
              localAddress: c.localAddress,
              localPort: c.localPort,
              remoteAddress: c.remoteAddress,
              remotePort: c.remotePort,
              protocol: c.protocol,
              connectionState: c.state,
              connectionId: c.id,
              timestampMs: nowMs,
            },
          });
        }
      }
    }

    const highConnThreshold = ruleMap.get('conn_high_connection_count')?.thresholdValue ?? 60;
    for (const entry of byApp.values()) {
      if (entry.count >= highConnThreshold && entry.name !== 'Unknown') {
        out.push({
          dedupKey: `high_conn:${entry.appKey}`,
          ruleId: 'conn_high_connection_count',
          ruleName: 'High Concurrent Connection Count',
          category: 'connection',
          severity: 'medium',
          detectionKind: 'rule_based',
          title: `High socket count for ${entry.name} (${entry.count} sockets)`,
          description: `"${entry.name}" maintains ${entry.count} concurrent sockets (threshold: ${Math.round(highConnThreshold)}).`,
          caveat: 'Web browsers, torrent clients, and build tools commonly hold many concurrent connections.',
          recommendation: 'Inspect active connections for this application if unexpected.',
          sourceModule: 'Connection Inspector',
          evidence: {
            processName: entry.name,
            applicationKey: entry.appKey,
            executablePath: entry.exe,
            pid: entry.pid,
            observedMetric: 'concurrent_sockets',
            observedValue: entry.count,
            thresholdValue: highConnThreshold,
            timestampMs: nowMs,
          },
        });
      }

      if (this.processBaselinesInitialized && !this.knownProcesses.has(entry.appKey) && entry.name !== 'Unknown') {
        out.push({
          dedupKey: `new_proc_net:${entry.appKey}`,
          ruleId: 'conn_new_app_network_activity',
          ruleName: 'First-Seen Network Activity by Application',
          category: 'connection',
          severity: 'informational',
          detectionKind: 'rule_based',
          title: `New application network activity: ${entry.name}`,
          description: `First observed network activity for "${entry.name}" in this monitoring session.`,
          caveat: 'Normal whenever you launch a program for the first time.',
          recommendation: 'Informational notice; no action needed unless the application is unfamiliar.',
          sourceModule: 'Connection Inspector',
          evidence: {
            processName: entry.name,
            applicationKey: entry.appKey,
            executablePath: entry.exe,
            pid: entry.pid,
            timestampMs: nowMs,
          },
        });
      }
      this.knownProcesses.add(entry.appKey);
    }
    this.processBaselinesInitialized = true;

    const failThresh = ruleMap.get('conn_repeated_failed_attempts')?.thresholdValue ?? 8;
    const extraFailed = newEvents.filter((e) => e.eventType === 'terminated' && e.durationSeconds <= 2).length;
    const totalPending = failedCount + extraFailed;
    if (totalPending >= failThresh && totalPending !== this.lastFailedAttemptsAlertCount) {
      this.lastFailedAttemptsAlertCount = totalPending;
      out.push({
        dedupKey: 'conn_repeated_failed_attempts',
        ruleId: 'conn_repeated_failed_attempts',
        ruleName: 'Repeated Short-Lived / Handshake Attempts',
        category: 'connection',
        severity: 'medium',
        detectionKind: 'rule_based',
        title: `Elevated pending or rapid-close connections (${totalPending})`,
        description: `Detected ${totalPending} half-open/handshake or immediately terminated connections.`,
        caveat: 'Can result from captive portals, offline DNS, or firewall drops.',
        recommendation: 'Check Connection Inspector for repeated target ports or unreachable services.',
        sourceModule: 'Connection Inspector',
        evidence: {
          observedMetric: 'failed_or_pending_connections',
          observedValue: totalPending,
          thresholdValue: failThresh,
          timestampMs: nowMs,
        },
      });
    }
  }

  private evaluateDnsSecurity(
    dnsStatus: DnsMonitoringStatus,
    dnsServers: DnsServerConfiguration,
    dnsTransactions: DnsTransaction[],
    ruleMap: Map<string, SecurityRuleConfig>,
    nowMs: number,
    out: SecurityCandidate[]
  ): void {
    const windowMs = (ruleMap.get('dns_nxdomain_spike')?.windowSeconds ?? 60) * 1000;
    const cutoff = nowMs - windowMs;
    const recent = dnsTransactions.filter((t) => t.timestampMs >= cutoff);

    if (recent.length > 0) {
      const nxCount = recent.filter((t) => t.responseCode === 'NXDOMAIN').length;
      const nxThresh = ruleMap.get('dns_nxdomain_spike')?.thresholdValue ?? 12;
      if (nxCount >= nxThresh) {
        out.push({
          dedupKey: 'dns_nxdomain_spike',
          ruleId: 'dns_nxdomain_spike',
          ruleName: 'Elevated NXDOMAIN Failure Burst',
          category: 'dns',
          severity: 'high',
          detectionKind: 'rule_based',
          title: `NXDOMAIN burst detected (${nxCount} in ${Math.round(windowMs / 1000)}s)`,
          description: `${nxCount} DNS queries returned NXDOMAIN in the recent window (threshold: ${Math.round(nxThresh)}).`,
          caveat: 'Browser preloaders, adblockers, or Chromium DNS randomization checks also generate NXDOMAIN responses.',
          recommendation: 'Inspect recent NXDOMAIN domain names in DNS Monitor.',
          sourceModule: 'DNS Monitor',
          evidence: {
            observedMetric: 'nxdomain_count',
            observedValue: nxCount,
            thresholdValue: nxThresh,
            timestampMs: nowMs,
          },
        });
      }

      if (recent.length >= 10) {
        const failed = recent.filter(
          (t) => t.status === 'timeout' || t.responseCode === 'SERVFAIL' || t.responseCode === 'REFUSED'
        ).length;
        const pct = (failed / recent.length) * 100;
        const degThresh = ruleMap.get('dns_resolver_degraded')?.thresholdValue ?? 35;
        if (pct >= degThresh) {
          out.push({
            dedupKey: 'dns_resolver_degraded',
            ruleId: 'dns_resolver_degraded',
            ruleName: 'DNS Resolver Error / Timeout Degradation',
            category: 'dns',
            severity: 'medium',
            detectionKind: 'rule_based',
            title: `DNS resolution failures elevated (${pct.toFixed(1)}%)`,
            description: `${failed} of ${recent.length} recent DNS queries failed or timed out.`,
            caveat: 'May indicate upstream ISP resolver outages, VPN split-DNS issues, or firewall filtering.',
            recommendation: 'Run DNS Diagnostics or test alternate OS DNS servers.',
            sourceModule: 'DNS Monitor',
            evidence: {
              observedMetric: 'dns_failure_percent',
              observedValue: Number(pct.toFixed(1)),
              thresholdValue: degThresh,
              timestampMs: nowMs,
            },
          });
        }
      }

      const configuredIps = new Set(dnsServers.servers.map((s) => s.address));
      for (const tx of recent.slice(0, 60)) {
        if (tx.dnsServer && configuredIps.size > 0 && !configuredIps.has(tx.dnsServer)) {
          out.push({
            dedupKey: `dns_unfamiliar_server:${tx.dnsServer}`,
            ruleId: 'dns_unfamiliar_server_observed',
            ruleName: 'Unfamiliar DNS Server IP Observed',
            category: 'dns',
            severity: 'high',
            detectionKind: 'rule_based',
            title: `DNS traffic observed to non-configured resolver ${tx.dnsServer}`,
            description: `Observed DNS transaction for ${tx.domain} sent to ${tx.dnsServer}, which is not listed in current OS resolver settings.`,
            caveat: 'Some browsers, VPNs, or local Docker containers query alternate resolvers directly.',
            recommendation: 'Verify whether an application intentionally bypasses system DNS.',
            sourceModule: 'DNS Monitor',
            evidence: {
              domain: tx.domain,
              dnsServer: tx.dnsServer,
              queryType: tx.queryType,
              interfaceName: tx.interfaceName,
              timestampMs: tx.timestampMs,
            },
          });
        }

        const suspReason = looksSuspiciousDomain(tx.domain);
        if (suspReason) {
          out.push({
            dedupKey: `dns_suspicious_domain:${tx.domain}`,
            ruleId: 'dns_suspicious_domain_pattern',
            ruleName: 'High-Entropy / Oversized Domain Pattern',
            category: 'dns',
            severity: 'medium',
            detectionKind: 'rule_based',
            title: `Unusual DNS domain structure: ${tx.domain.slice(0, 48)}`,
            description: suspReason,
            caveat: 'CDNs, cloud telemetry tokens, and email DKIM/SPF TXT lookups legitimately use long subdomains.',
            recommendation: 'Review the domain context and issuing interface in DNS Monitor.',
            sourceModule: 'DNS Monitor',
            evidence: {
              domain: tx.domain,
              dnsServer: tx.dnsServer,
              queryType: tx.queryType,
              responseCode: tx.responseCode ?? undefined,
              timestampMs: tx.timestampMs,
            },
          });
        }
      }
    }
    void dnsStatus;
  }

  private updateAndEvaluateTrafficBaseline(
    overview: NetworkTrafficOverview,
    processes: ProcessNetworkUsage[],
    connections: NetworkConnection[],
    ruleMap: Map<string, SecurityRuleConfig>,
    nowMs: number,
    out: SecurityCandidate[]
  ): void {
    const uploadThreshBytesSec =
      (ruleMap.get('traffic_upload_spike')?.thresholdValue ?? 15) * 1024 * 1024;
    if (overview.uploadSpeedBytesSec >= uploadThreshBytesSec) {
      out.push({
        dedupKey: 'traffic_upload_spike',
        ruleId: 'traffic_upload_spike',
        ruleName: 'High Outbound Upload Rate Spike',
        category: 'traffic_anomaly',
        severity: 'high',
        detectionKind: 'rule_based',
        title: `High outbound throughput (${(overview.uploadSpeedBytesSec / (1024 * 1024)).toFixed(2)} MB/s)`,
        description: `Host upload throughput reached ${(overview.uploadSpeedBytesSec / (1024 * 1024)).toFixed(2)} MB/s (threshold: ${(uploadThreshBytesSec / (1024 * 1024)).toFixed(1)} MB/s).`,
        caveat: 'Normal during cloud backups, video calls, file transfers, or Docker/git pushes.',
        recommendation: 'Review top uploading applications in Application Network Monitor.',
        sourceModule: 'Network Overview',
        evidence: {
          interfaceName: overview.activeInterface,
          observedMetric: 'upload_speed_bytes_sec',
          observedValue: overview.uploadSpeedBytesSec,
          thresholdValue: uploadThreshBytesSec,
          timestampMs: nowMs,
        },
      });
    }

    if (!this.settings.enableStatisticalBaseline) return;

    if (this.baseline.observationStartedMs === 0) {
      this.baseline.observationStartedMs = nowMs;
    }

    const activeConns = connections.length;
    const newConnDelta = Math.max(0, activeConns - this.prevTotalConns);
    this.prevTotalConns = activeConns;

    const prevSamples = this.baseline.sampleCount;
    const nextSamples = prevSamples + 1;
    const elapsedSecs = Math.floor((nowMs - this.baseline.observationStartedMs) / 1000);

    // Check deviations ONLY once baseline is ready
    if (this.baseline.ready && this.baseline.avgUploadBytesSec > 64 * 1024) {
      const mult = ruleMap.get('traffic_baseline_deviation')?.thresholdValue ?? 4.0;
      if (overview.uploadSpeedBytesSec > this.baseline.avgUploadBytesSec * mult && overview.uploadSpeedBytesSec > 1024 * 1024) {
        out.push({
          dedupKey: 'traffic_baseline_deviation',
          ruleId: 'traffic_baseline_deviation',
          ruleName: 'Statistical Traffic Baseline Deviation',
          category: 'traffic_anomaly',
          severity: 'medium',
          detectionKind: 'statistical_baseline',
          title: `Upload rate ${(overview.uploadSpeedBytesSec / this.baseline.avgUploadBytesSec).toFixed(1)}× baseline`,
          description: `Upload speed ${(overview.uploadSpeedBytesSec / (1024 * 1024)).toFixed(2)} MB/s exceeded local average ${(this.baseline.avgUploadBytesSec / (1024 * 1024)).toFixed(2)} MB/s.`,
          caveat: 'Statistical heuristic derived from your rolling local baseline; not an attack signature.',
          recommendation: 'Check active applications to confirm expected large transfers.',
          sourceModule: 'Network Overview',
          evidence: {
            interfaceName: overview.activeInterface,
            observedMetric: 'upload_baseline_ratio',
            observedValue: Number((overview.uploadSpeedBytesSec / Math.max(1, this.baseline.avgUploadBytesSec)).toFixed(2)),
            thresholdValue: mult,
            timestampMs: nowMs,
          },
        });
      }
    }

    // Per-app baseline anomaly check ONLY when process measurement is supported and proc.isMeasured is true
    if (overview.capabilities.perProcessBytesSupported) {
      const appMult = ruleMap.get('traffic_app_bandwidth_anomaly')?.thresholdValue ?? 4.5;
      for (const proc of processes) {
        if (!proc.isMeasured) continue;
        const appKey = proc.identity?.applicationKey || proc.name.toLowerCase();
        const combined = proc.combinedSpeedBytesSec ?? 0;
        const prof = this.baseline.processProfiles[appKey];
        if (
          this.baseline.ready &&
          prof &&
          prof.sampleCount >= 10 &&
          prof.avgUploadBytesSec + prof.avgDownloadBytesSec > 100 * 1024 &&
          combined > (prof.avgUploadBytesSec + prof.avgDownloadBytesSec) * appMult &&
          combined > 2 * 1024 * 1024
        ) {
          out.push({
            dedupKey: `app_bw_anom:${appKey}`,
            ruleId: 'traffic_app_bandwidth_anomaly',
            ruleName: 'Per-Application Bandwidth Anomaly',
            category: 'traffic_anomaly',
            severity: 'medium',
            detectionKind: 'statistical_baseline',
            title: `Unusual bandwidth spike for ${proc.name}`,
            description: `"${proc.name}" reached ${(combined / (1024 * 1024)).toFixed(2)} MB/s versus its baseline mean.`,
            caveat: 'Updates, downloads, and media streaming naturally raise app throughput.',
            recommendation: 'Inspect Application Details if traffic for this app is unexpected.',
            sourceModule: 'Application Monitor',
            evidence: {
              processName: proc.name,
              applicationKey: appKey,
              executablePath: proc.executablePath ?? null,
              pid: proc.pid,
              observedMetric: 'app_combined_bytes_sec',
              observedValue: combined,
              thresholdValue: (prof.avgUploadBytesSec + prof.avgDownloadBytesSec) * appMult,
              timestampMs: nowMs,
            },
          });
        }

        // Update EWMA process baseline profile
        const dl = proc.downloadSpeedBytesSec ?? 0;
        const ul = proc.uploadSpeedBytesSec ?? 0;
        if (!prof) {
          this.baseline.processProfiles[appKey] = {
            applicationKey: appKey,
            processName: proc.name,
            sampleCount: 1,
            avgDownloadBytesSec: dl,
            avgUploadBytesSec: ul,
            maxObservedCombinedBytesSec: combined,
            typicalConnectionCount: proc.activeConnections,
            lastSeenMs: nowMs,
          };
        } else {
          const alpha = 0.08;
          prof.sampleCount += 1;
          prof.avgDownloadBytesSec = prof.avgDownloadBytesSec * (1 - alpha) + dl * alpha;
          prof.avgUploadBytesSec = prof.avgUploadBytesSec * (1 - alpha) + ul * alpha;
          prof.maxObservedCombinedBytesSec = Math.max(prof.maxObservedCombinedBytesSec, combined);
          prof.typicalConnectionCount = prof.typicalConnectionCount * (1 - alpha) + proc.activeConnections * alpha;
          prof.lastSeenMs = nowMs;
        }
      }
    }

    const alpha = Math.max(0.05, 1 / Math.min(nextSamples, 60));
    this.baseline.sampleCount = nextSamples;
    this.baseline.lastUpdatedMs = nowMs;
    this.baseline.avgDownloadBytesSec =
      prevSamples === 0
        ? overview.downloadSpeedBytesSec
        : this.baseline.avgDownloadBytesSec * (1 - alpha) + overview.downloadSpeedBytesSec * alpha;
    this.baseline.avgUploadBytesSec =
      prevSamples === 0
        ? overview.uploadSpeedBytesSec
        : this.baseline.avgUploadBytesSec * (1 - alpha) + overview.uploadSpeedBytesSec * alpha;
    this.baseline.avgActiveConnections =
      prevSamples === 0
        ? activeConns
        : this.baseline.avgActiveConnections * (1 - alpha) + activeConns * alpha;
    this.baseline.avgNewConnectionsPerTick =
      prevSamples === 0
        ? newConnDelta
        : this.baseline.avgNewConnectionsPerTick * (1 - alpha) + newConnDelta * alpha;

    this.baseline.ready =
      this.baseline.sampleCount >= this.settings.baselineMinSamples &&
      elapsedSecs >= this.settings.baselineMinObservationSecs;
  }

  private buildOverview(input: HostSecurityEvaluationInput, nowMs: number): SecurityOverview {
    const partialReasons: string[] = [];
    const capabilities: SecurityCapabilitySource[] = [
      {
        sourceId: 'network_overview',
        label: 'Interface Bandwidth & Stats',
        available: true,
        active: true,
        detail: `${input.overview.activeInterfacesCount} active interfaces monitored (${input.overview.capabilities.platformMethod}).`,
        remediationHint: null,
      },
      {
        sourceId: 'connections',
        label: 'OS Sockets & Listening Ports',
        available: true,
        active: true,
        detail: `${input.connections.length} sockets (${Array.from(this.listeningPorts.values()).filter((p) => p.activeNow).length} active listeners).`,
        remediationHint: null,
      },
      {
        sourceId: 'process_attribution',
        label: 'Per-Process Bandwidth Attribution',
        available: input.overview.capabilities.perProcessBytesSupported,
        active: input.overview.capabilities.perProcessBytesSupported,
        detail: input.overview.capabilities.perProcessBytesSupported
          ? 'Per-process bandwidth metrics active.'
          : input.overview.capabilities.limitationReason || 'Per-process byte rates unavailable without elevated host support.',
        remediationHint: input.overview.capabilities.perProcessBytesSupported
          ? null
          : 'Run with elevated capabilities or native desktop helper for per-process byte attribution.',
      },
      {
        sourceId: 'dns_monitor',
        label: 'DNS Transaction Telemetry',
        available: input.dnsStatus.permissionAvailable,
        active: input.dnsStatus.enabled,
        detail: input.dnsStatus.enabled
          ? `Observing live DNS queries (${input.dnsTransactions.length} retained).`
          : 'DNS packet inspection is opt-in and currently off.',
        remediationHint: input.dnsStatus.enabled
          ? null
          : 'Enable DNS Monitor to evaluate live NXDOMAIN bursts, suspicious domains, and off-config resolvers.',
      },
      {
        sourceId: 'packet_capture',
        label: 'Deep Packet Capture',
        available: input.packetPermissions.available,
        active: input.packetStatus.capturing,
        detail: input.packetStatus.capturing
          ? `Capturing frames on ${input.packetStatus.activeInterface || 'interface'}.`
          : input.packetPermissions.explanation || 'Packet capture stopped.',
        remediationHint: input.packetPermissions.available
          ? null
          : 'Packet inspection requires capture privileges (e.g. CAP_NET_RAW / Npcap).',
      },
    ];

    if (!input.overview.capabilities.perProcessBytesSupported) {
      partialReasons.push('Per-process bandwidth rates unavailable on current host; traffic baseline uses interface totals only.');
    }
    if (!input.dnsStatus.enabled) {
      partialReasons.push('DNS live packet monitor is opt-in disabled; DNS anomaly rules inspect cached/future traffic only when enabled.');
    }

    const state: SecurityMonitoringState = !this.settings.monitoringEnabled
      ? 'disabled'
      : partialReasons.length > 0
      ? 'partial_visibility'
      : 'running';

    const active = this.alerts.filter((a) => a.status !== 'resolved' && a.status !== 'ignored');
    const criticalActive = active.filter((a) => a.severity === 'critical').length;
    const highActive = active.filter((a) => a.severity === 'high').length;
    const mediumActive = active.filter((a) => a.severity === 'medium').length;
    const lowActive = active.filter((a) => a.severity === 'low').length;
    const informationalActive = active.filter((a) => a.severity === 'informational').length;

    let overallStatus: SecurityOverallStatus = 'protected_no_active_alerts';
    let overallLabel = 'Protected — No Active Alerts';
    if (!this.settings.monitoringEnabled) {
      overallStatus = 'monitoring_unavailable';
      overallLabel = 'Security Monitoring Paused';
    } else if (criticalActive > 0 || highActive > 0) {
      overallStatus = 'critical_alerts';
      overallLabel = `${criticalActive + highActive} High / Critical Alert(s)`;
    } else if (mediumActive > 0 || lowActive > 0) {
      overallStatus = 'warning';
      overallLabel = `${mediumActive + lowActive} Warning Alert(s) Active`;
    } else if (informationalActive > 0) {
      overallStatus = 'informational_events';
      overallLabel = `${informationalActive} Informational Notice(s)`;
    }

    const byCategory: Record<string, number> = {};
    for (const a of this.alerts) {
      byCategory[a.category] = (byCategory[a.category] || 0) + 1;
    }

    const portsArr = Array.from(this.listeningPorts.values()).filter((p) => p.activeNow);

    const statistics: SecurityStatistics = {
      totalAlerts: this.alerts.length,
      activeAlerts: active.length,
      criticalActive,
      highActive,
      mediumActive,
      lowActive,
      informationalActive,
      acknowledgedAlerts: this.alerts.filter((a) => a.status === 'acknowledged').length,
      investigatingAlerts: this.alerts.filter((a) => a.status === 'investigating').length,
      resolvedAlerts: this.alerts.filter((a) => a.status === 'resolved').length,
      ignoredAlerts: this.alerts.filter((a) => a.status === 'ignored').length,
      byCategory,
      suspiciousConnectionsCount: this.alerts.filter((a) => a.category === 'connection' && a.status !== 'resolved').length,
      listeningPortsCount: portsArr.length,
      reviewRequiredPortsCount: portsArr.filter((p) => p.classification === 'requires_review').length,
      dnsAlertsCount: this.alerts.filter((a) => a.category === 'dns' && a.status !== 'resolved').length,
      trafficAnomaliesCount: this.anomalies.length,
      monitoredEndpointsCount: this.endpoints.size,
      allowlistRulesCount: this.allowlist.length,
      suppressedEventsCount: this.suppressedEventsCount,
      timestampMs: nowMs,
    };

    const elapsedSecs =
      this.baseline.observationStartedMs > 0
        ? Math.floor((nowMs - this.baseline.observationStartedMs) / 1000)
        : 0;

    const status: SecurityMonitoringStatus = {
      state,
      enabled: this.settings.monitoringEnabled,
      overallStatus,
      overallLabel,
      scopeDisclaimer:
        'SysMon Pro Security Monitor provides host-level rule and local baseline observability from system telemetry. It does not replace kernel firewall, EDR, or antivirus enforcement.',
      capabilities,
      partialVisibilityReasons: partialReasons,
      lastEvaluatedMs: this.lastEvaluatedMs,
      evaluationIntervalMs: 2000,
      baselineReady: this.baseline.ready,
      baselineSampleCount: this.baseline.sampleCount,
      baselineRequiredSamples: this.settings.baselineMinSamples,
      baselineObservationElapsedSecs: elapsedSecs,
      baselineMinObservationSecs: this.settings.baselineMinObservationSecs,
      totalAlertsStored: this.alerts.length,
      totalEventsStored: this.events.length,
      dataFilePath: this.dataFilePath || 'in-memory',
      configFilePath: this.settingsFilePath || 'in-memory',
    };

    return {
      status,
      statistics,
      recentAlerts: this.alerts.slice(0, 20),
      recentAnomalies: this.anomalies.slice(0, 20),
      listeningPortsSummary: portsArr.slice(0, 30),
      timestampMs: nowMs,
    };
  }

  public getOverview(input: HostSecurityEvaluationInput): SecurityOverview {
    if (this.lastEvaluatedMs === null) {
      return this.evaluateTick(input).overview;
    }
    return this.buildOverview(input, Date.now());
  }

  public getAlerts(filter?: SecurityAlertFilter): SecurityAlert[] {
    let list = [...this.alerts];
    if (filter?.severity && filter.severity !== 'all') {
      list = list.filter((a) => a.severity === filter.severity);
    }
    if (filter?.category && filter.category !== 'all') {
      list = list.filter((a) => a.category === filter.category);
    }
    if (filter?.status && filter.status !== 'all') {
      if (filter.status === 'active') {
        list = list.filter((a) => a.status !== 'resolved' && a.status !== 'ignored');
      } else {
        list = list.filter((a) => a.status === filter.status);
      }
    }
    if (filter?.sourceModule && filter.sourceModule !== 'all') {
      list = list.filter((a) => a.sourceModule === filter.sourceModule);
    }
    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.ruleName.toLowerCase().includes(q) ||
          (a.primaryEvidence.processName || '').toLowerCase().includes(q) ||
          (a.primaryEvidence.remoteAddress || '').toLowerCase().includes(q) ||
          (a.primaryEvidence.domain || '').toLowerCase().includes(q)
      );
    }
    const lim = filter?.limit && filter.limit > 0 ? Math.min(filter.limit, 1000) : 500;
    return list.slice(0, lim);
  }

  public getAlertDetails(id: string): SecurityAlertDetails | null {
    const alert = this.alerts.find((a) => a.id === id);
    if (!alert) return null;
    const relatedEvents = this.events.filter((e) => e.alertId === alert.id || alert.relatedEventIds.includes(e.id));
    const rule = this.getRules().find((r) => r.id === alert.ruleId) || null;
    const relatedEndpoint = alert.primaryEvidence.remoteAddress
      ? this.endpoints.get(alert.primaryEvidence.remoteAddress) || null
      : null;
    return { alert, relatedEvents, rule, relatedEndpoint };
  }

  public updateAlertStatus(id: string, status: string, reason?: string | null): SecurityAlert {
    const allowed: SecurityAlertStatus[] = ['new', 'acknowledged', 'investigating', 'resolved', 'ignored'];
    if (!allowed.includes(status as SecurityAlertStatus)) {
      throw new Error(`Invalid alert status "${status}"`);
    }
    const alert = this.alerts.find((a) => a.id === id);
    if (!alert) throw new Error(`Alert "${id}" not found`);
    const prev = alert.status;
    alert.status = status as SecurityAlertStatus;
    alert.statusHistory.push({
      timestampMs: Date.now(),
      fromStatus: prev,
      toStatus: alert.status,
      reason: reason?.trim() || null,
    });
    this.dirtyData = true;
    this.flushToDisk(true);
    return { ...alert };
  }

  public addAlertNote(id: string, note: string): SecurityAlert {
    const clean = note.trim();
    if (!clean) throw new Error('Note cannot be empty.');
    const alert = this.alerts.find((a) => a.id === id);
    if (!alert) throw new Error(`Alert "${id}" not found`);
    const nowMs = Date.now();
    alert.notes.push({
      id: this.nextId('note', nowMs),
      timestampMs: nowMs,
      text: clean.slice(0, 1000),
    });
    this.dirtyData = true;
    this.flushToDisk(true);
    return { ...alert };
  }

  public getEvents(filter?: SecurityEventFilter): SecurityEvent[] {
    let list = [...this.events];
    const nowMs = Date.now();
    if (filter?.timeRange && filter.timeRange !== 'all') {
      const durMap: Record<string, number> = {
        '15m': 15 * 60_000,
        '1h': 3600_000,
        '24h': 24 * 3600_000,
        '7d': 7 * 24 * 3600_000,
      };
      const ms = durMap[filter.timeRange];
      if (ms) list = list.filter((e) => e.timestampMs >= nowMs - ms);
    }
    if (filter?.severity && filter.severity !== 'all') {
      list = list.filter((e) => e.severity === filter.severity);
    }
    if (filter?.category && filter.category !== 'all') {
      list = list.filter((e) => e.category === filter.category);
    }
    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      list = list.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          (e.evidence.processName || '').toLowerCase().includes(q) ||
          (e.evidence.remoteAddress || '').toLowerCase().includes(q) ||
          (e.evidence.domain || '').toLowerCase().includes(q)
      );
    }
    const lim = filter?.limit && filter.limit > 0 ? Math.min(filter.limit, 1000) : 400;
    return list.slice(0, lim);
  }

  public getRules(): SecurityDetectionRule[] {
    const meta: Record<string, { name: string; cat: SecurityCategory; kind: DetectionKind; desc: string; caveat: string; src: string[] }> = {
      conn_unfamiliar_remote_ip: {
        name: 'Unfamiliar Remote IP',
        cat: 'connection',
        kind: 'rule_based',
        desc: 'Tracks newly encountered remote IP endpoints across local processes.',
        caveat: 'Many benign cloud CDNs rotate IPs frequently.',
        src: ['Connection Inspector'],
      },
      conn_high_connection_count: {
        name: 'High Concurrent Connection Count',
        cat: 'connection',
        kind: 'rule_based',
        desc: 'Flags applications opening unusually high simultaneous sockets.',
        caveat: 'Browsers and package managers often open dozens of parallel sockets.',
        src: ['Connection Inspector'],
      },
      conn_repeated_failed_attempts: {
        name: 'Repeated Pending / Rapid-Close Connections',
        cat: 'connection',
        kind: 'rule_based',
        desc: 'Detects elevated SYN_SENT / handshake failures or immediate closes.',
        caveat: 'Occurs naturally when offline or behind captive portals.',
        src: ['Connection Inspector'],
      },
      conn_risky_plain_port: {
        name: 'Unencrypted / Sensitive Port Communication',
        cat: 'connection',
        kind: 'rule_based',
        desc: 'Alerts on outbound connections to legacy plaintext/remote-admin ports.',
        caveat: 'Port number indicates protocol convention only.',
        src: ['Connection Inspector'],
      },
      conn_new_app_network_activity: {
        name: 'First-Seen Application Network Activity',
        cat: 'connection',
        kind: 'rule_based',
        desc: 'Records informational event when a process opens sockets for the first time.',
        caveat: 'Normal for freshly opened user applications.',
        src: ['Connection Inspector'],
      },
      port_new_listening_service: {
        name: 'New Listening Port / Service Detected',
        cat: 'port_service',
        kind: 'rule_based',
        desc: 'Detects newly bound TCP/UDP listening sockets on the host.',
        caveat: 'Dev servers and local containers frequently bind listening sockets.',
        src: ['Connection Inspector'],
      },
      port_public_bind_exposure: {
        name: 'Unexpected Wildcard / All-Interface Bind',
        cat: 'port_service',
        kind: 'rule_based',
        desc: 'Flags non-standard services binding 0.0.0.0 or :: instead of loopback.',
        caveat: 'Host firewall settings may still block inbound external traffic.',
        src: ['Connection Inspector'],
      },
      port_process_or_binding_changed: {
        name: 'Listening Port Process Changed',
        cat: 'port_service',
        kind: 'rule_based',
        desc: 'Alerts when an existing listening port changes owning executable/process.',
        caveat: 'Can happen when restarting a daemon under a wrapper.',
        src: ['Connection Inspector'],
      },
      dns_resolver_degraded: {
        name: 'DNS Resolver Error / Timeout Degradation',
        cat: 'dns',
        kind: 'rule_based',
        desc: 'Monitors failure/timeout percentage across live DNS queries.',
        caveat: 'Requires live DNS capture enabled.',
        src: ['DNS Monitor'],
      },
      dns_nxdomain_spike: {
        name: 'Elevated NXDOMAIN Failure Burst',
        cat: 'dns',
        kind: 'rule_based',
        desc: 'Detects spikes in nonexistent domain (NXDOMAIN) responses.',
        caveat: 'Browsers and adblockers routinely cause NXDOMAIN queries.',
        src: ['DNS Monitor'],
      },
      dns_unfamiliar_server_observed: {
        name: 'Unfamiliar DNS Server Observed',
        cat: 'dns',
        kind: 'rule_based',
        desc: 'Alerts when DNS traffic targets resolvers outside OS-configured DNS servers.',
        caveat: 'Custom DoH/Do53 resolvers or VPN clients may intentionally use other servers.',
        src: ['DNS Monitor'],
      },
      dns_suspicious_domain_pattern: {
        name: 'High-Entropy / Oversized Domain Pattern',
        cat: 'dns',
        kind: 'rule_based',
        desc: 'Identifies unusually long or high-entropy subdomain labels consistent with tunneling/DGA.',
        caveat: 'CDNs and DKIM records also produce long high-entropy labels.',
        src: ['DNS Monitor'],
      },
      traffic_upload_spike: {
        name: 'High Outbound Upload Rate Spike',
        cat: 'traffic_anomaly',
        kind: 'rule_based',
        desc: 'Flags host upload rates exceeding the configured MB/s threshold.',
        caveat: 'Cloud sync, backups, or large uploads naturally trigger this rule.',
        src: ['Network Overview'],
      },
      traffic_app_bandwidth_anomaly: {
        name: 'Per-Application Bandwidth Anomaly',
        cat: 'traffic_anomaly',
        kind: 'statistical_baseline',
        desc: 'Compares per-app rate against its learned local baseline.',
        caveat: 'Skipped when per-process bandwidth measurement is unsupported.',
        src: ['Application Monitor'],
      },
      traffic_baseline_deviation: {
        name: 'Statistical Traffic Baseline Deviation',
        cat: 'traffic_anomaly',
        kind: 'statistical_baseline',
        desc: 'Compares host throughput against learned rolling local baseline.',
        caveat: 'Wait for baseline observation window to complete before anomalies fire.',
        src: ['Network Overview'],
      },
    };

    return this.settings.ruleConfigs.map((cfg) => {
      const m = meta[cfg.id];
      return {
        id: cfg.id,
        name: m?.name || cfg.id,
        category: m?.cat || 'monitoring',
        detectionKind: m?.kind || 'rule_based',
        description: m?.desc || '',
        caveat: m?.caveat || '',
        requiredSources: m?.src || [],
        available: true,
        unavailableReason: null,
        config: { ...cfg },
      };
    });
  }

  public updateRule(patch: SecurityRuleConfig): SecurityDetectionRule[] {
    const idx = this.settings.ruleConfigs.findIndex((r) => r.id === patch.id);
    if (idx === -1) throw new Error(`Rule "${patch.id}" not found.`);
    this.settings.ruleConfigs[idx] = {
      ...this.settings.ruleConfigs[idx],
      enabled: Boolean(patch.enabled),
      severity: patch.severity,
      thresholdValue:
        patch.thresholdValue != null && Number.isFinite(patch.thresholdValue)
          ? Math.max(0, patch.thresholdValue)
          : null,
      windowSeconds:
        patch.windowSeconds != null && Number.isFinite(patch.windowSeconds)
          ? Math.max(5, Math.min(86400, Math.round(patch.windowSeconds)))
          : null,
      cooldownSeconds: Math.max(10, Math.min(86400, Math.round(patch.cooldownSeconds || 60))),
      notifyEnabled: Boolean(patch.notifyEnabled),
    };
    this.saveSettings();
    return this.getRules();
  }

  public getSettings(): SecuritySettings {
    return structuredClone(this.settings);
  }

  public updateSettings(next: SecuritySettings): SecuritySettings {
    this.settings = {
      ...this.settings,
      ...next,
      retentionDays: Math.max(1, Math.min(90, Math.round(next.retentionDays || 14))),
      notifications: {
        ...this.settings.notifications,
        ...(next.notifications || {}),
      },
    };
    this.saveSettings();
    this.flushToDisk(true);
    return this.getSettings();
  }

  public setMonitoringEnabled(enabled: boolean, input: HostSecurityEvaluationInput): SecurityMonitoringStatus {
    this.settings.monitoringEnabled = Boolean(enabled);
    this.saveSettings();
    return this.buildOverview(input, Date.now()).status;
  }

  public getAllowlist(): AllowlistRule[] {
    return [...this.allowlist];
  }

  public addAllowlistRule(input: NewAllowlistRuleInput): AllowlistRule {
    const validTypes: AllowlistRuleType[] = [
      'process_path',
      'process_identity',
      'listening_port',
      'local_ip',
      'dns_server',
      'interface',
      'endpoint',
    ];
    if (!validTypes.includes(input.ruleType)) {
      throw new Error(`Invalid allowlist ruleType "${input.ruleType}"`);
    }
    const cleanVal = String(input.value || '').trim();
    if (!cleanVal || cleanVal === '*' || cleanVal.length > 255) {
      throw new Error('Allowlist value must be a non-empty specific identifier (broad "*" wildcards are disallowed).');
    }
    if (input.ruleType === 'listening_port') {
      const port = Number(cleanVal);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Listening port allowlist value must be a valid port between 1 and 65535.');
      }
    }

    const nowMs = Date.now();
    const rule: AllowlistRule = {
      id: this.nextId('allow', nowMs),
      ruleType: input.ruleType,
      value: cleanVal,
      secondaryValue: input.secondaryValue?.trim() || null,
      protocol: input.protocol?.trim() || null,
      label: input.label?.trim() || cleanVal,
      reason: input.reason?.trim() || 'User-defined allowlist exception',
      enabled: true,
      createdAtMs: nowMs,
      lastMatchedMs: null,
      matchCount: 0,
    };
    this.allowlist.unshift(rule);
    this.dirtyData = true;
    this.flushToDisk(true);
    return { ...rule };
  }

  public removeAllowlistRule(id: string): boolean {
    const before = this.allowlist.length;
    this.allowlist = this.allowlist.filter((r) => r.id !== id);
    const removed = this.allowlist.length < before;
    if (removed) {
      this.dirtyData = true;
      this.flushToDisk(true);
    }
    return removed;
  }

  public toggleAllowlistRule(id: string, enabled: boolean): AllowlistRule | null {
    const rule = this.allowlist.find((r) => r.id === id);
    if (!rule) return null;
    rule.enabled = Boolean(enabled);
    this.dirtyData = true;
    this.flushToDisk(true);
    return { ...rule };
  }

  public getListeningPortsSnapshot(): PortSecuritySnapshot {
    const list = Array.from(this.listeningPorts.values()).sort(
      (a, b) => Number(b.activeNow) - Number(a.activeNow) || a.port - b.port
    );
    const activeList = list.filter((p) => p.activeNow);
    return {
      listeningPorts: list,
      recentEvents: this.portEvents.slice(0, 100),
      totalActive: activeList.length,
      expectedCount: activeList.filter((p) => p.classification === 'expected').length,
      customCount: activeList.filter((p) => p.classification === 'custom').length,
      reviewRequiredCount: activeList.filter((p) => p.classification === 'requires_review').length,
      ignoredCount: activeList.filter((p) => p.classification === 'ignored').length,
      timestampMs: Date.now(),
    };
  }

  public classifyListeningPort(portKey: string, classification: PortClassification): ListeningPortRecord {
    const valid: PortClassification[] = ['expected', 'custom', 'requires_review', 'ignored'];
    if (!valid.includes(classification)) {
      throw new Error(`Invalid port classification "${classification}"`);
    }
    const rec = this.listeningPorts.get(portKey);
    if (!rec) throw new Error(`Listening port "${portKey}" not found.`);
    rec.classification = classification;
    rec.userClassified = true;
    this.dirtyData = true;
    this.flushToDisk(true);
    return { ...rec };
  }

  public getEndpoints(): MonitoredEndpoint[] {
    return Array.from(this.endpoints.values()).sort(
      (a, b) => Number(b.activeNow) - Number(a.activeNow) || b.lastSeenMs - a.lastSeenMs
    );
  }

  public getEndpointDetails(ipOrId: string): EndpointDetails | null {
    const clean = ipOrId.trim();
    const ep =
      this.endpoints.get(clean) ||
      Array.from(this.endpoints.values()).find((e) => e.id === clean || e.ipAddress === clean);
    if (!ep) return null;
    const relatedAlerts = this.alerts.filter((a) => a.primaryEvidence.remoteAddress === ep.ipAddress);
    const recentEvents = this.events.filter((e) => e.evidence.remoteAddress === ep.ipAddress).slice(0, 50);
    return {
      endpoint: ep,
      relatedAlerts,
      recentEvents,
      visibilityNote:
        'Observed purely from local socket endpoints and locally observed DNS answers; no external IP reputation feed is queried.',
    };
  }

  public getBaseline(): SecurityBaseline {
    return structuredClone(this.baseline);
  }

  public resetBaseline(): SecurityBaseline {
    this.baseline = this.createEmptyBaseline();
    this.dirtyData = true;
    this.flushToDisk(true);
    return this.getBaseline();
  }

  public getAnomalies(): NetworkAnomaly[] {
    return [...this.anomalies];
  }

  public clearHistory(input: HostSecurityEvaluationInput): SecurityOverview {
    this.alerts = [];
    this.events = [];
    this.anomalies = [];
    this.portEvents = [];
    this.suppressedEventsCount = 0;
    // Allowlist and user settings are preserved cleanly
    this.dirtyData = true;
    this.flushToDisk(true);
    return this.buildOverview(input, Date.now());
  }

  public exportAlertsBuffer(format: 'csv' | 'json'): { content: string; mime: string; count: number } {
    if (format === 'json') {
      return {
        content: JSON.stringify(this.alerts, null, 2),
        mime: 'application/json; charset=utf-8',
        count: this.alerts.length,
      };
    }
    const header = [
      'id',
      'firstObservedMs',
      'lastObservedMs',
      'severity',
      'category',
      'status',
      'ruleId',
      'title',
      'processName',
      'remoteAddress',
      'domain',
      'occurrenceCount',
    ].join(',');
    const csvEscape = (v: unknown) => {
      const s = v == null ? '' : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = this.alerts.map((a) =>
      [
        a.id,
        a.firstObservedMs,
        a.lastObservedMs,
        a.severity,
        a.category,
        a.status,
        a.ruleId,
        a.title,
        a.primaryEvidence.processName || '',
        a.primaryEvidence.remoteAddress || '',
        a.primaryEvidence.domain || '',
        a.occurrenceCount,
      ]
        .map(csvEscape)
        .join(',')
    );
    return {
      content: [header, ...rows].join('\n'),
      mime: 'text/csv; charset=utf-8',
      count: this.alerts.length,
    };
  }

  public exportAlertsToFile(filePath: string, format: 'csv' | 'json'): SecurityExportResult {
    try {
      const target = validateSecurityExportPath(filePath);
      const buf = this.exportAlertsBuffer(format);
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
        error: err?.message || 'Failed to export alerts',
      };
    }
  }

  public ingestExternalCandidates(candidates: SecurityCandidate[], nowMs: number): void {
    if (!this.settings.monitoringEnabled || candidates.length === 0) return;
    const ruleMap = new Map(this.settings.ruleConfigs.map((r) => [r.id, r]));

    for (const c of candidates) {
      const ruleCfg = ruleMap.get(c.ruleId);
      if (ruleCfg && !ruleCfg.enabled) continue;
      if (this.isAllowlisted(c.evidence, c.category)) {
        this.suppressedEventsCount += 1;
        this.dirtyData = true;
        continue;
      }

      const effectiveSeverity = ruleCfg ? ruleCfg.severity : c.severity;
      const cooldownMs = (ruleCfg ? ruleCfg.cooldownSeconds : 300) * 1000;
      const existing = this.alerts.find(
        (a) => a.dedupKey === c.dedupKey && a.status !== 'resolved' && a.status !== 'ignored'
      );

      if (existing) {
        existing.lastObservedMs = nowMs;
        existing.occurrenceCount += 1;
        existing.description = c.description;
        existing.primaryEvidence = c.evidence;
        if (severityRank(effectiveSeverity) > severityRank(existing.severity)) {
          existing.severity = effectiveSeverity;
        }
        this.dirtyData = true;
      } else {
        const recentSame = this.alerts.find(
          (a) => a.dedupKey === c.dedupKey && nowMs - a.lastObservedMs < Math.min(cooldownMs, 60_000)
        );
        if (recentSame) continue;

        const alertId = this.nextId('sec-alert', nowMs);
        const eventId = this.nextId('sec-evt', nowMs);
        const notifyNow = this.shouldNotify(effectiveSeverity, c.category, ruleCfg);

        const alert: SecurityAlert = {
          id: alertId,
          dedupKey: c.dedupKey,
          ruleId: c.ruleId,
          ruleName: c.ruleName,
          category: c.category,
          severity: effectiveSeverity,
          status: 'new',
          detectionKind: c.detectionKind,
          title: c.title,
          description: c.description,
          caveat: c.caveat,
          recommendation: c.recommendation,
          sourceModule: c.sourceModule,
          firstObservedMs: nowMs,
          lastObservedMs: nowMs,
          occurrenceCount: 1,
          suppressedCount: 0,
          primaryEvidence: c.evidence,
          evidenceHistory: [c.evidence],
          relatedEventIds: [eventId],
          statusHistory: [
            {
              timestampMs: nowMs,
              fromStatus: null,
              toStatus: 'new',
              reason: 'Detected by device discovery',
            },
          ],
          notes: [],
          notificationSent: notifyNow,
          lastNotifiedMs: notifyNow ? nowMs : null,
        };

        const secEvent: SecurityEvent = {
          id: eventId,
          timestampMs: nowMs,
          category: c.category,
          severity: effectiveSeverity,
          eventType: c.ruleId,
          title: c.title,
          description: c.description,
          sourceModule: c.sourceModule,
          alertId,
          evidence: c.evidence,
        };

        this.alerts.unshift(alert);
        this.events.unshift(secEvent);
        this.dirtyData = true;
      }
    }
    if (this.dirtyData) {
      this.flushToDisk(false);
    }
  }
}

export const hostSecurityMonitor = new HostSecurityMonitor();
