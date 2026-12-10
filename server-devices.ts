import fsSync from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import net from 'net';
import dgram from 'dgram';
import dns from 'dns';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { hostNetworkMonitor, type ServerNetworkInterface } from './server-network';
import { hostSecurityMonitor } from './server-security';
import type {
  ConfidenceLevel,
  DeviceCategory,
  DeviceDetails,
  DeviceDiscoveryDashboard,
  DeviceDiscoveryInterface,
  DeviceDiscoveryPermissions,
  DeviceDiscoveryProgress,
  DeviceDiscoverySettings,
  DeviceDiscoveryStatistics,
  DeviceDiscoveryStatus,
  DeviceEvent,
  DeviceEventType,
  DeviceExportResult,
  DeviceExportScope,
  DeviceFilter,
  DeviceHistory,
  DeviceHistoryPoint,
  DeviceService,
  DeviceStatus,
  DeviceUpdateInput,
  DiscoveryMethod,
  HostnameSource,
  LocalNetworkInfo,
  NetworkDevice,
  OuiImportResult,
} from './src/types/devices';

const execFileAsync = promisify(execFile);

const MAX_STORED_DEVICES = 512;
const MAX_STORED_EVENTS = 2000;
const MAX_STORED_POINTS = 720;

const DATA_FILE = path.join(os.tmpdir(), 'sysmon-pro-device-discovery-data.json');
const SETTINGS_FILE = path.join(os.tmpdir(), 'sysmon-pro-device-discovery-settings.json');

const BUILTIN_OUI_PAIRS: Array<[string, string]> = [
  ['00:50:56', 'VMware, Inc.'],
  ['00:0C:29', 'VMware, Inc.'],
  ['00:05:69', 'VMware, Inc.'],
  ['08:00:27', 'Oracle VirtualBox'],
  ['52:54:00', 'QEMU / KVM Virtual NIC'],
  ['00:15:5D', 'Microsoft Hyper-V'],
  ['00:16:3E', 'Xen Virtual NIC'],
  ['00:03:93', 'Apple, Inc.'],
  ['00:1C:B3', 'Apple, Inc.'],
  ['04:0C:CE', 'Apple, Inc.'],
  ['14:10:9F', 'Apple, Inc.'],
  ['28:CF:DA', 'Apple, Inc.'],
  ['3C:15:C2', 'Apple, Inc.'],
  ['5C:F9:38', 'Apple, Inc.'],
  ['68:A8:6D', 'Apple, Inc.'],
  ['78:7B:8A', 'Apple, Inc.'],
  ['88:66:5A', 'Apple, Inc.'],
  ['A4:83:E7', 'Apple, Inc.'],
  ['AC:BC:32', 'Apple, Inc.'],
  ['DC:A9:04', 'Apple, Inc.'],
  ['F0:18:98', 'Apple, Inc.'],
  ['00:1B:21', 'Intel Corporate'],
  ['3C:97:0E', 'Wistron / Intel'],
  ['48:51:B7', 'Intel Corporate'],
  ['5C:E0:C5', 'Intel Corporate'],
  ['8C:EC:4B', 'Dell Inc.'],
  ['D4:BE:D9', 'Dell Inc.'],
  ['F8:B1:56', 'Dell Inc.'],
  ['00:21:5A', 'Hewlett Packard'],
  ['3C:D9:2B', 'Hewlett Packard'],
  ['B4:B5:2F', 'Hewlett Packard'],
  ['28:D2:44', 'LCFC / Lenovo'],
  ['50:7B:9D', 'LCFC / Lenovo'],
  ['98:FA:9B', 'LCFC / Lenovo'],
  ['00:0D:3A', 'Microsoft Corporation'],
  ['28:18:78', 'Microsoft Corporation'],
  ['00:E0:4C', 'Realtek Semiconductor Corp.'],
  ['50:EB:F6', 'ASUSTek Computer Inc.'],
  ['2C:FD:A1', 'ASUSTek Computer Inc.'],
  ['04:D4:C4', 'ASUSTek Computer Inc.'],
  ['00:09:5B', 'Netgear'],
  ['20:E5:2A', 'Netgear'],
  ['A0:04:60', 'Netgear'],
  ['14:CC:20', 'TP-Link Corporation'],
  ['50:C7:BF', 'TP-Link Corporation'],
  ['60:E3:27', 'TP-Link Corporation'],
  ['84:16:F9', 'TP-Link Corporation'],
  ['B0:BE:76', 'TP-Link Corporation'],
  ['D8:0D:17', 'TP-Link Corporation'],
  ['04:18:D6', 'Ubiquiti Inc.'],
  ['18:E8:29', 'Ubiquiti Inc.'],
  ['24:A4:3C', 'Ubiquiti Inc.'],
  ['44:D9:E7', 'Ubiquiti Inc.'],
  ['74:83:C2', 'Ubiquiti Inc.'],
  ['80:2A:A8', 'Ubiquiti Inc.'],
  ['F0:9F:C2', 'Ubiquiti Inc.'],
  ['00:1A:2B', 'Ayecom / Cisco Linksys'],
  ['00:1E:58', 'D-Link International'],
  ['24:5E:BE', 'QNAP Systems, Inc.'],
  ['00:11:32', 'Synology Incorporated'],
  ['90:09:D0', 'Synology Incorporated'],
  ['48:8F:5A', 'MikroTikls SIA'],
  ['00:12:FB', 'Samsung Electronics'],
  ['18:3A:2D', 'Samsung Electronics'],
  ['34:23:BA', 'Samsung Electronics'],
  ['50:F5:DA', 'Amazon Technologies Inc.'],
  ['74:C2:46', 'Amazon Technologies Inc.'],
  ['3C:5A:B4', 'Google, Inc.'],
  ['54:60:09', 'Google, Inc.'],
  ['F4:F5:D8', 'Google, Inc.'],
  ['B8:27:EB', 'Raspberry Pi Foundation'],
  ['DC:A6:32', 'Raspberry Pi Trading Ltd'],
  ['E4:5F:01', 'Raspberry Pi Trading Ltd'],
  ['2C:CF:67', 'Raspberry Pi (Trading) Ltd'],
  ['24:0A:C4', 'Espressif Inc.'],
  ['30:AE:A4', 'Espressif Inc.'],
  ['7C:DF:A1', 'Espressif Inc.'],
  ['A4:CF:12', 'Espressif Inc.'],
  ['00:0E:58', 'Sonos, Inc.'],
  ['5C:AA:FD', 'Sonos, Inc.'],
  ['B0:A7:37', 'Roku, Inc.'],
  ['D8:31:34', 'Roku, Inc.'],
  ['00:1E:8F', 'Canon Inc.'],
  ['00:80:77', 'Brother Industries, Ltd.'],
  ['30:05:5C', 'Brother Industries, Ltd.'],
  ['00:26:AB', 'Seiko Epson Corporation'],
  ['A8:13:74', 'LG Electronics'],
  ['00:19:C5', 'Sony Interactive Entertainment'],
  ['98:B6:E9', 'Nintendo Co.,Ltd'],
];

export function normalizeMac(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) return null;
  if (hex === '000000000000' || hex === 'FFFFFFFFFFFF') return null;
  return `${hex.slice(0, 2)}:${hex.slice(2, 4)}:${hex.slice(4, 6)}:${hex.slice(6, 8)}:${hex.slice(8, 10)}:${hex.slice(10, 12)}`;
}

export function isLocallyAdministeredMac(mac: string): boolean {
  const norm = normalizeMac(mac);
  if (!norm) return false;
  const first = parseInt(norm.slice(0, 2), 16);
  return (first & 0x02) !== 0;
}

export function normalizeOuiPrefix(raw: string): string | null {
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length < 6) return null;
  return `${hex.slice(0, 2)}:${hex.slice(2, 4)}:${hex.slice(4, 6)}`;
}

export function ipv4ToUint32(ip: string): number | null {
  if (net.isIPv4(ip) === false) return null;
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function uint32ToIpv4(num: number): string {
  return [
    (num >>> 24) & 0xff,
    (num >>> 16) & 0xff,
    (num >>> 8) & 0xff,
    num & 0xff,
  ].join('.');
}

export function isAuthorizedLocalIpv4(ip: string): boolean {
  if (!net.isIPv4(ip)) return false;
  const p = ip.split('.').map(Number);
  if (p[0] === 127 || p[0] === 0 || p[0] >= 224) return false;
  if (p[0] === 10) return true;
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
  if (p[0] === 192 && p[1] === 168) return true;
  if (p[0] === 169 && p[1] === 254) return true;
  if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
  return false;
}

export function isAuthorizedLocalTarget(ip: string): boolean {
  const clean = ip.trim();
  if (net.isIPv4(clean)) return isAuthorizedLocalIpv4(clean);
  if (net.isIPv6(clean)) {
    const lower = clean.toLowerCase();
    return lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd');
  }
  return false;
}

export function computeIpv4Subnet(ip: string, mask: string) {
  const ipU = ipv4ToUint32(ip);
  const maskU = ipv4ToUint32(mask);
  if (ipU === null || maskU === null) return null;
  let prefix = 0;
  for (let i = 31; i >= 0; i--) {
    if (((maskU >>> i) & 1) === 1) prefix++;
    else break;
  }
  const netU = (ipU & maskU) >>> 0;
  const bcastU = (netU | (~maskU >>> 0)) >>> 0;
  const hosts: string[] = [];
  if (prefix < 31) {
    const first = (netU + 1) >>> 0;
    const last = (bcastU - 1) >>> 0;
    const count = last >= first ? last - first + 1 : 0;
    if (count <= 1024) {
      for (let a = first; a <= last; a++) hosts.push(uint32ToIpv4(a >>> 0));
    } else {
      const local24 = (ipU & 0xffffff00) >>> 0;
      for (let i = 1; i <= 254; i++) {
        const cand = (local24 | i) >>> 0;
        if (cand >= first && cand <= last) hosts.push(uint32ToIpv4(cand));
      }
    }
  }
  return {
    prefix,
    networkAddress: uint32ToIpv4(netU),
    broadcastAddress: uint32ToIpv4(bcastU),
    hosts,
  };
}

interface NeighborRow {
  ipAddress: string;
  isIpv6: boolean;
  macAddress: string | null;
  interfaceName: string | null;
  state: string;
  isReachable: boolean;
  source: string;
}

function defaultSettings(): DeviceDiscoverySettings {
  return {
    autoDiscoveryEnabled: false,
    autoDiscoveryIntervalSecs: 300,
    defaultMethod: 'combined',
    enableIcmpProbes: true,
    enableTcpPortProbes: false,
    tcpProbePorts: [22, 53, 80, 443, 445, 548, 631, 3389, 8080],
    probeConcurrency: 24,
    probeTimeoutMs: 450,
    maxSubnetHosts: 512,
    pauseUnderHighCpuPercent: 85,
    retentionDays: 30,
    enableSecurityIntegration: true,
    ouiDbPath: null,
  };
}

function sanitizeSettings(raw: Partial<DeviceDiscoverySettings>): DeviceDiscoverySettings {
  const def = defaultSettings();
  return {
    autoDiscoveryEnabled: Boolean(raw.autoDiscoveryEnabled ?? def.autoDiscoveryEnabled),
    autoDiscoveryIntervalSecs: Math.max(30, Math.min(86400, Number(raw.autoDiscoveryIntervalSecs ?? def.autoDiscoveryIntervalSecs))),
    defaultMethod: (['neighbor_table', 'arp', 'icmp', 'tcp_ports', 'combined'].includes(String(raw.defaultMethod))
      ? raw.defaultMethod
      : def.defaultMethod) as DiscoveryMethod,
    enableIcmpProbes: raw.enableIcmpProbes ?? def.enableIcmpProbes,
    enableTcpPortProbes: raw.enableTcpPortProbes ?? def.enableTcpPortProbes,
    tcpProbePorts: Array.isArray(raw.tcpProbePorts)
      ? raw.tcpProbePorts.map(Number).filter((p) => Number.isInteger(p) && p > 0 && p <= 65535).slice(0, 32)
      : def.tcpProbePorts,
    probeConcurrency: Math.max(4, Math.min(64, Number(raw.probeConcurrency ?? def.probeConcurrency))),
    probeTimeoutMs: Math.max(150, Math.min(3000, Number(raw.probeTimeoutMs ?? def.probeTimeoutMs))),
    maxSubnetHosts: Math.max(16, Math.min(1024, Number(raw.maxSubnetHosts ?? def.maxSubnetHosts))),
    pauseUnderHighCpuPercent: Math.max(40, Math.min(99, Number(raw.pauseUnderHighCpuPercent ?? def.pauseUnderHighCpuPercent))),
    retentionDays: Math.max(1, Math.min(365, Number(raw.retentionDays ?? def.retentionDays))),
    enableSecurityIntegration: raw.enableSecurityIntegration ?? def.enableSecurityIntegration,
    ouiDbPath: raw.ouiDbPath ? String(raw.ouiDbPath) : null,
  };
}

function commonPortHint(port: number): string | null {
  switch (port) {
    case 22: return 'Common port 22 (SSH)';
    case 53: return 'Common port 53 (DNS)';
    case 80: return 'Common port 80 (HTTP)';
    case 139: return 'Common port 139 (NetBIOS)';
    case 443: return 'Common port 443 (HTTPS)';
    case 445: return 'Common port 445 (SMB)';
    case 548: return 'Common port 548 (AFP)';
    case 631: return 'Common port 631 (IPP Printing)';
    case 3389: return 'Common port 3389 (RDP)';
    case 8080: return 'Common port 8080 (HTTP-Alt)';
    case 9100: return 'Common port 9100 (Raw Printer)';
    default: return null;
  }
}

export class HostDeviceDiscoveryMonitor {
  private devices = new Map<string, NetworkDevice>();
  private events: DeviceEvent[] = [];
  private points: DeviceHistoryPoint[] = [];
  private settings: DeviceDiscoverySettings = defaultSettings();
  private ouiMap = new Map<string, string>(BUILTIN_OUI_PAIRS);
  private ouiSource = 'Built-in Offline IEEE OUI Subset';
  private ouiUpdatedMs: number | null = null;
  private selectedInterface = 'auto';
  private selectedMethod: DiscoveryMethod = 'combined';
  private scanning = false;
  private cancelRequested = false;
  private pausedForSystemLoad = false;
  private lastScanStartedMs: number | null = null;
  private lastScanCompletedMs: number | null = null;
  private lastScanDurationMs: number | null = null;
  private lastError: string | null = null;
  private progress: DeviceDiscoveryProgress;
  private cachedInterfaces: ServerNetworkInterface[] = [];
  private seq = 1;
  private autoTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.progress = {
      scanId: '',
      running: false,
      pausedForSystemLoad: false,
      cancelled: false,
      phase: 'Idle',
      percentComplete: 0,
      hostsScanned: 0,
      hostsTotal: 0,
      devicesFound: 0,
      startedAtMs: null,
      completedAtMs: null,
      durationMs: null,
      selectedMethod: this.selectedMethod,
      selectedInterface: this.selectedInterface,
    };
    this.loadFromDisk();
    this.syncAutoTimer();
  }

  private loadFromDisk() {
    try {
      if (fsSync.existsSync(SETTINGS_FILE)) {
        const parsed = JSON.parse(fsSync.readFileSync(SETTINGS_FILE, 'utf-8'));
        this.settings = sanitizeSettings(parsed);
        this.selectedMethod = this.settings.defaultMethod;
        if (this.settings.ouiDbPath && fsSync.existsSync(this.settings.ouiDbPath)) {
          this.importOuiDatabase(this.settings.ouiDbPath);
        }
      }
    } catch {
      // ignore
    }
    try {
      if (fsSync.existsSync(DATA_FILE)) {
        const parsed = JSON.parse(fsSync.readFileSync(DATA_FILE, 'utf-8'));
        for (const d of parsed.devices || []) {
          d.isNew = false;
          this.devices.set(d.id, d);
        }
        this.events = Array.isArray(parsed.events) ? parsed.events : [];
        this.points = Array.isArray(parsed.points) ? parsed.points : [];
        this.pruneExpired(Date.now());
      }
    } catch {
      // ignore
    }
  }

  private saveSettings() {
    try {
      const tmp = `${SETTINGS_FILE}.tmp`;
      fsSync.writeFileSync(tmp, JSON.stringify(this.settings, null, 2), 'utf-8');
      fsSync.renameSync(tmp, SETTINGS_FILE);
    } catch {
      // ignore
    }
  }

  private saveData() {
    try {
      const tmp = `${DATA_FILE}.tmp`;
      const payload = {
        devices: Array.from(this.devices.values()).slice(0, MAX_STORED_DEVICES),
        events: this.events.slice(0, MAX_STORED_EVENTS),
        points: this.points.slice(-MAX_STORED_POINTS),
      };
      fsSync.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8');
      fsSync.renameSync(tmp, DATA_FILE);
    } catch {
      // ignore
    }
  }

  public stopAll() {
    this.cancelRequested = true;
    if (this.autoTimer) {
      clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
    this.saveData();
    this.saveSettings();
  }

  private syncAutoTimer() {
    if (this.autoTimer) {
      clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
    if (!this.settings.autoDiscoveryEnabled) return;
    this.autoTimer = setInterval(() => {
      if (this.scanning) return;
      const loadAvg = os.loadavg()[0] || 0;
      const cores = Math.max(1, os.cpus().length);
      const cpuPctEst = (loadAvg / cores) * 100;
      if (cpuPctEst >= this.settings.pauseUnderHighCpuPercent) {
        this.pausedForSystemLoad = true;
        this.progress.pausedForSystemLoad = true;
        return;
      }
      this.pausedForSystemLoad = false;
      this.progress.pausedForSystemLoad = false;
      const now = Date.now();
      const intervalMs = this.settings.autoDiscoveryIntervalSecs * 1000;
      if (!this.lastScanCompletedMs || now - this.lastScanCompletedMs >= intervalMs) {
        void this.startDiscovery(this.selectedInterface, this.settings.defaultMethod).catch(() => {});
      }
    }, 5000);
  }

  private async ensureInterfaces(): Promise<ServerNetworkInterface[]> {
    const data = await hostNetworkMonitor.collectInterfaces();
    const ifaces = data.interfaces || [];
    this.cachedInterfaces = ifaces;
    return ifaces;
  }

  public buildDiscoveryInterfaces(ifaces: ServerNetworkInterface[]): DeviceDiscoveryInterface[] {
    return ifaces.map((iface) => {
      let cidrPrefix: number | null = null;
      let networkAddress: string | null = null;
      let broadcastAddress: string | null = null;
      let scannable = iface.isUp && iface.type !== 'loopback';
      let unavailableReason: string | null = null;

      if (iface.type === 'loopback') {
        scannable = false;
        unavailableReason = 'Loopback interface does not host external LAN devices.';
      } else if (!iface.isUp) {
        scannable = false;
        unavailableReason = 'Interface is currently disconnected.';
      } else if (iface.ip4) {
        const sub = computeIpv4Subnet(iface.ip4, iface.subnetMask || '255.255.255.0');
        if (sub) {
          cidrPrefix = sub.prefix;
          networkAddress = `${sub.networkAddress}/${sub.prefix}`;
          broadcastAddress = sub.broadcastAddress;
        } else {
          scannable = false;
          unavailableReason = 'Invalid IPv4 subnet mask.';
        }
      } else {
        scannable = false;
        unavailableReason = 'No active IPv4 address assigned.';
      }

      return {
        name: iface.name,
        displayName: iface.displayName,
        interfaceType: iface.type,
        isUp: iface.isUp,
        ip4: iface.ip4,
        ip6: iface.ip6,
        subnetMask: iface.subnetMask,
        cidrPrefix,
        networkAddress,
        broadcastAddress,
        gateway: iface.gateway,
        mac: iface.mac,
        scanHostLimit: this.settings.maxSubnetHosts,
        scannable,
        unavailableReason,
      };
    });
  }

  private pickInterface(list: DeviceDiscoveryInterface[], requested?: string | null): DeviceDiscoveryInterface | null {
    const req = (requested || '').trim();
    if (req && req !== 'auto') {
      const exact = list.find((i) => i.name === req);
      if (exact) return exact;
    }
    return (
      list.find((i) => i.scannable && Boolean(i.gateway)) ||
      list.find((i) => i.scannable) ||
      list.find((i) => i.isUp && i.interfaceType !== 'loopback') ||
      null
    );
  }

  public async getInterfaces(): Promise<DeviceDiscoveryInterface[]> {
    const ifaces = await this.ensureInterfaces();
    return this.buildDiscoveryInterfaces(ifaces);
  }

  public setSelectedInterface(name: string): string {
    this.selectedInterface = name.trim() || 'auto';
    return this.selectedInterface;
  }

  public getPermissions(): DeviceDiscoveryPermissions {
    const isWin = os.platform() === 'win32';
    const isElevated = typeof process.getuid === 'function' ? process.getuid() === 0 : false;
    return {
      neighborTableAvailable: true,
      arpScanAvailable: isWin || isElevated,
      icmpAvailable: true,
      tcpProbeAvailable: true,
      isElevated,
      platformLabel: isWin ? 'Windows (ARP/Neighbor Cache + ICMP)' : 'Linux/POSIX (Netlink/proc + Ping)',
      explanation: isWin || isElevated
        ? 'Neighbor cache, ARP table lookups, OS ICMP probes, and local TCP connect checks are available.'
        : 'Unprivileged mode: Reading OS ARP/neighbor cache (/proc/net/arp & ip neigh), UDP neighbor warmup, OS ping, and local TCP connect checks.',
      limitationReasons: isWin || isElevated
        ? []
        : ['Raw ARP frame broadcast requires root or CAP_NET_RAW; using OS neighbor cache + UDP trigger probes.'],
    };
  }

  public getStatus(): DeviceDiscoveryStatus {
    return {
      scanning: this.scanning,
      pausedForSystemLoad: this.pausedForSystemLoad,
      lastScanStartedMs: this.lastScanStartedMs,
      lastScanCompletedMs: this.lastScanCompletedMs,
      lastScanDurationMs: this.lastScanDurationMs,
      lastError: this.lastError,
      autoDiscoveryEnabled: this.settings.autoDiscoveryEnabled,
      autoDiscoveryIntervalSecs: this.settings.autoDiscoveryIntervalSecs,
      selectedMethod: this.selectedMethod,
      selectedInterface: this.selectedInterface,
      permissions: this.getPermissions(),
      progress: { ...this.progress },
      ouiDatabaseEntries: this.ouiMap.size,
      ouiDatabaseSource: this.ouiSource,
      ouiDatabaseUpdatedMs: this.ouiUpdatedMs,
      dataFilePath: DATA_FILE,
      settingsFilePath: SETTINGS_FILE,
    };
  }

  public getStatistics(): DeviceDiscoveryStatistics {
    const all = Array.from(this.devices.values());
    const byCategory: Record<string, number> = {};
    const vendorMap = new Map<string, number>();
    const rtts: number[] = [];
    let onlineCount = 0;
    let offlineCount = 0;
    let unknownStatusCount = 0;
    let newDevicesCount = 0;
    let unknownDevicesCount = 0;
    let changedIpCount = 0;
    let trustedCount = 0;
    let ignoredCount = 0;

    for (const d of all) {
      if (d.availability.status === 'online') onlineCount++;
      else if (d.availability.status === 'offline') offlineCount++;
      else unknownStatusCount++;
      if (d.isNew) newDevicesCount++;
      if (d.isUnknown) unknownDevicesCount++;
      if (d.ipChangedRecently || d.network.previousIpv4Addresses.length > 0) changedIpCount++;
      if (d.isTrusted) trustedCount++;
      if (d.isIgnored) ignoredCount++;
      byCategory[d.identity.effectiveCategory] = (byCategory[d.identity.effectiveCategory] || 0) + 1;
      vendorMap.set(d.identity.vendor, (vendorMap.get(d.identity.vendor) || 0) + 1);
      if (d.availability.lastResponseMs != null) rtts.push(d.availability.lastResponseMs);
    }

    const byVendor = Array.from(vendorMap.entries())
      .map(([vendor, count]) => ({ vendor, count }))
      .sort((a, b) => b.count - a.count || a.vendor.localeCompare(b.vendor))
      .slice(0, 12);

    const avgResponseMs =
      rtts.length > 0
        ? Math.round((rtts.reduce((s, v) => s + v, 0) / rtts.length) * 100) / 100
        : null;

    return {
      totalDiscovered: all.length,
      onlineCount,
      offlineCount,
      unknownStatusCount,
      newDevicesCount,
      unknownDevicesCount,
      changedIpCount,
      trustedCount,
      ignoredCount,
      byCategory,
      byVendor,
      avgResponseMs,
      timestampMs: Date.now(),
    };
  }

  public getDevices(filter?: DeviceFilter): NetworkDevice[] {
    let list = Array.from(this.devices.values());
    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      list = list.filter(
        (d) =>
          d.displayName.toLowerCase().includes(q) ||
          d.identity.vendor.toLowerCase().includes(q) ||
          (d.network.ipv4Address || '').toLowerCase().includes(q) ||
          (d.network.macAddress || '').toLowerCase().includes(q) ||
          (d.identity.resolvedHostname || '').toLowerCase().includes(q)
      );
    }
    if (filter?.category && filter.category !== 'all') {
      list = list.filter((d) => d.identity.effectiveCategory === filter.category);
    }
    if (filter?.status && filter.status !== 'all') {
      list = list.filter((d) => d.availability.status === filter.status);
    }
    if (filter?.interfaceName && filter.interfaceName !== 'all') {
      list = list.filter((d) => d.network.interfaceName === filter.interfaceName);
    }
    if (filter?.trustFilter && filter.trustFilter !== 'all') {
      if (filter.trustFilter === 'trusted') list = list.filter((d) => d.isTrusted);
      else if (filter.trustFilter === 'unknown') list = list.filter((d) => d.isUnknown);
      else if (filter.trustFilter === 'ignored') list = list.filter((d) => d.isIgnored);
      else if (filter.trustFilter === 'new') list = list.filter((d) => d.isNew);
      else if (filter.trustFilter === 'ip_changed')
        list = list.filter((d) => d.ipChangedRecently || d.network.previousIpv4Addresses.length > 0);
      else if (filter.trustFilter === 'favorites') list = list.filter((d) => d.isFavorite);
    }

    const sortBy = filter?.sortBy || 'last_seen';
    const asc = filter?.sortOrder === 'asc';
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase());
      else if (sortBy === 'ip') {
        const ia = ipv4ToUint32(a.network.ipv4Address || '') ?? Number.MAX_SAFE_INTEGER;
        const ib = ipv4ToUint32(b.network.ipv4Address || '') ?? Number.MAX_SAFE_INTEGER;
        cmp = ia - ib;
      } else if (sortBy === 'response_time') {
        cmp = (a.availability.lastResponseMs ?? Number.MAX_SAFE_INTEGER) - (b.availability.lastResponseMs ?? Number.MAX_SAFE_INTEGER);
      } else {
        cmp = a.lastSeenMs - b.lastSeenMs;
      }
      return asc ? cmp : -cmp;
    });
    return list;
  }

  public getUnknownDevices(): NetworkDevice[] {
    return this.getDevices({ trustFilter: 'unknown' });
  }

  public getDeviceDetails(deviceId: string): DeviceDetails | null {
    const dev = this.devices.get(deviceId);
    if (!dev) return null;
    return {
      device: dev,
      events: this.events.filter((e) => e.deviceId === deviceId).slice(0, 100),
      ouiCaveat: 'IEEE OUI prefix identifies only the network interface hardware vendor; OS MAC randomization replaces the OUI with a locally administered address.',
      trustCaveat: "'Trusted' is strictly a user organization preference and label—not cryptographic verification or security authorization.",
      availabilityCaveat: 'Probe timeouts can be caused by host firewalls blocking ICMP/TCP or wireless power saving; timeout alone never proves a device is powered off.',
    };
  }

  public updateDevice(input: DeviceUpdateInput): NetworkDevice {
    const dev = this.devices.get(input.deviceId);
    if (!dev) throw new Error(`Device '${input.deviceId}' not found.`);

    if (input.customName !== undefined) {
      const clean = (input.customName || '').trim();
      dev.identity.customName = clean || null;
      if (clean) dev.identity.hostnameSource = 'user_custom';
    }
    if (input.userCategory !== undefined) {
      dev.identity.userCategory = input.userCategory === 'unknown' ? null : input.userCategory;
      dev.identity.effectiveCategory = dev.identity.userCategory || dev.identity.deviceCategory;
    }
    if (input.notes !== undefined && input.notes !== null) {
      dev.notes = input.notes.trim().slice(0, 1000);
    }
    if (input.isTrusted !== undefined && input.isTrusted !== null) dev.isTrusted = input.isTrusted;
    if (input.isIgnored !== undefined && input.isIgnored !== null) dev.isIgnored = input.isIgnored;
    if (input.isFavorite !== undefined && input.isFavorite !== null) dev.isFavorite = input.isFavorite;

    if (dev.isTrusted || dev.identity.customName || dev.identity.userCategory) {
      dev.identity.identificationConfidence = 'user_verified';
    }
    dev.displayName = this.computeDisplayName(dev);
    dev.isUnknown =
      !dev.isTrusted &&
      !dev.isIgnored &&
      !dev.identity.customName &&
      (dev.identity.effectiveCategory === 'unknown' ||
        (dev.identity.vendor.startsWith('Unknown vendor') && !dev.identity.resolvedHostname));
    this.saveData();
    return dev;
  }

  public async getDashboard(interfaceName?: string | null): Promise<DeviceDiscoveryDashboard> {
    if (interfaceName?.trim()) {
      this.selectedInterface = interfaceName.trim();
    }
    const rawIfaces = await this.ensureInterfaces();
    const interfaces = this.buildDiscoveryInterfaces(rawIfaces);
    const chosen = this.pickInterface(interfaces, this.selectedInterface);

    let localNetwork: LocalNetworkInfo | null = null;
    if (chosen) {
      const sub = chosen.ip4 ? computeIpv4Subnet(chosen.ip4, chosen.subnetMask || '255.255.255.0') : null;
      localNetwork = {
        interfaceName: chosen.name,
        displayName: chosen.displayName,
        interfaceType: chosen.interfaceType,
        isUp: chosen.isUp,
        ipv4Address: chosen.ip4,
        ipv6Address: chosen.ip6,
        subnetMask: chosen.subnetMask,
        cidrPrefix: chosen.cidrPrefix,
        networkAddress: chosen.networkAddress,
        gatewayIp: chosen.gateway,
        hostCountEstimate: sub?.hosts.length || 0,
        scanStatusLabel: this.pausedForSystemLoad
          ? 'Paused (High System CPU Load)'
          : this.scanning
          ? 'Scanning local subnet...'
          : chosen.scannable
          ? 'Ready (Local subnet authorized)'
          : chosen.unavailableReason || 'Unavailable',
        lastScanTimestampMs: this.lastScanCompletedMs,
      };
    }

    const devices = this.getDevices();
    return {
      status: this.getStatus(),
      statistics: this.getStatistics(),
      localNetwork,
      interfaces,
      devices,
      unknownDevices: devices.filter((d) => d.isUnknown),
      recentEvents: this.events.slice(0, 60),
      settings: this.getSettings(),
      timestampMs: Date.now(),
    };
  }

  public getHistory(period = '24h', deviceId?: string | null): DeviceHistory {
    const now = Date.now();
    const cutoff =
      period === '1h'
        ? now - 3600_000
        : period === '24h'
        ? now - 86400_000
        : period === '7d'
        ? now - 7 * 86400_000
        : period === '30d'
        ? now - 30 * 86400_000
        : 0;
    const events = this.events
      .filter((e) => e.timestampMs >= cutoff && (!deviceId || e.deviceId === deviceId))
      .slice(0, 500);
    const points = this.points.filter((p) => p.timestampMs >= cutoff);
    return {
      period,
      events,
      points,
      totalEvents: events.length,
      retentionDays: this.settings.retentionDays,
      disclaimer:
        'History reflects observed discovery scans only. Devices using OS MAC randomization or sleeping Wi-Fi power-saving may appear as separate MAC entries or intermittent offline transitions.',
    };
  }

  public getSettings(): DeviceDiscoverySettings {
    return { ...this.settings };
  }

  public updateSettings(next: Partial<DeviceDiscoverySettings>): DeviceDiscoverySettings {
    this.settings = sanitizeSettings({ ...this.settings, ...next });
    this.selectedMethod = this.settings.defaultMethod;
    this.saveSettings();
    this.syncAutoTimer();
    return this.getSettings();
  }

  public setAutoDiscovery(enabled: boolean, intervalSecs?: number): DeviceDiscoverySettings {
    return this.updateSettings({
      autoDiscoveryEnabled: enabled,
      autoDiscoveryIntervalSecs: intervalSecs ?? this.settings.autoDiscoveryIntervalSecs,
    });
  }

  public clearHistory(): DeviceHistory {
    this.devices.clear();
    this.events = [];
    this.points = [];
    this.saveData();
    return this.getHistory('all');
  }

  public importOuiDatabase(filePath: string): OuiImportResult {
    const clean = (filePath || '').trim();
    if (!clean || clean.includes('\0') || clean.includes('..')) {
      return {
        success: false,
        entriesLoaded: 0,
        sourceLabel: this.ouiSource,
        error: 'Invalid local OUI database file path.',
      };
    }
    try {
      if (!fsSync.existsSync(clean)) {
        return { success: false, entriesLoaded: 0, sourceLabel: this.ouiSource, error: 'File does not exist.' };
      }
      const stat = fsSync.statSync(clean);
      if (stat.size > 32 * 1024 * 1024) {
        return { success: false, entriesLoaded: 0, sourceLabel: this.ouiSource, error: 'OUI file exceeds 32 MB limit.' };
      }
      const raw = fsSync.readFileSync(clean, 'utf-8');
      let loaded = 0;
      if (clean.toLowerCase().endsWith('.json')) {
        const obj = JSON.parse(raw);
        for (const [k, v] of Object.entries(obj)) {
          const pfx = normalizeOuiPrefix(k);
          if (pfx && typeof v === 'string' && v.trim()) {
            this.ouiMap.set(pfx, v.trim());
            loaded++;
          }
        }
      } else {
        for (const line of raw.split(/\r?\n/)) {
          const t = line.trim();
          if (!t || t.startsWith('#')) continue;
          const hexIdx = t.indexOf('(hex)');
          if (hexIdx !== -1) {
            const pfx = normalizeOuiPrefix(t.slice(0, hexIdx));
            const name = t.slice(hexIdx + 5).trim();
            if (pfx && name) {
              this.ouiMap.set(pfx, name);
              loaded++;
            }
          } else if (t.includes(',')) {
            const parts = t.split(',');
            const pfxStr = parts[0].trim().toUpperCase() === 'MA-L' && parts.length >= 3 ? parts[1] : parts[0];
            const venStr = parts[0].trim().toUpperCase() === 'MA-L' && parts.length >= 3 ? parts[2] : parts[1];
            const pfx = normalizeOuiPrefix(pfxStr || '');
            const ven = (venStr || '').trim().replace(/^"|"$/g, '');
            if (pfx && ven) {
              this.ouiMap.set(pfx, ven);
              loaded++;
            }
          }
        }
      }
      if (loaded === 0) {
        return { success: false, entriesLoaded: 0, sourceLabel: this.ouiSource, error: 'No valid OUI entries found.' };
      }
      this.ouiSource = `Local OUI DB (${path.basename(clean)})`;
      this.ouiUpdatedMs = Date.now();
      this.settings.ouiDbPath = clean;
      this.saveSettings();
      return { success: true, entriesLoaded: loaded, sourceLabel: this.ouiSource, error: null };
    } catch (err: any) {
      return { success: false, entriesLoaded: 0, sourceLabel: this.ouiSource, error: err?.message || 'Import failed.' };
    }
  }

  public stopDiscovery(): DeviceDiscoveryStatus {
    this.cancelRequested = true;
    this.progress.cancelled = true;
    this.progress.phase = 'Cancellation requested';
    return this.getStatus();
  }

  public async startDiscovery(
    interfaceName?: string | null,
    method?: DiscoveryMethod | null,
    tcpPorts?: number[] | null
  ): Promise<DeviceDiscoveryDashboard> {
    if (this.scanning) {
      throw new Error('A device discovery scan is already running.');
    }
    this.scanning = true;
    this.cancelRequested = false;
    this.lastError = null;
    this.lastScanStartedMs = Date.now();
    if (interfaceName?.trim()) this.selectedInterface = interfaceName.trim();
    if (method) this.selectedMethod = method;

    try {
      const rawIfaces = await this.ensureInterfaces();
      const dIfaces = this.buildDiscoveryInterfaces(rawIfaces);
      const targetIface = this.pickInterface(dIfaces, this.selectedInterface);
      if (!targetIface) {
        throw new Error('No active non-loopback network interface available for discovery.');
      }

      const scanMethod = this.selectedMethod;
      const scanId = `scan-${Date.now()}`;
      this.progress = {
        scanId,
        running: true,
        pausedForSystemLoad: false,
        cancelled: false,
        phase: 'Reading OS neighbor table',
        percentComplete: 15,
        hostsScanned: 0,
        hostsTotal: 0,
        devicesFound: this.devices.size,
        startedAtMs: this.lastScanStartedMs,
        completedAtMs: null,
        durationMs: null,
        selectedMethod: scanMethod,
        selectedInterface: targetIface.name,
      };

      let neighbors = await this.readOsNeighbors();
      const hostMap = new Map<
        string,
        {
          ipv4: string | null;
          ipv6: string | null;
          mac: string | null;
          interfaceName: string;
          subnet: string | null;
          isGateway: boolean;
          isLocalHost: boolean;
          sources: string[];
          reachable: boolean;
          rttMs: number | null;
          services: DeviceService[];
        }
      >();

      if (targetIface.ip4) {
        hostMap.set(targetIface.ip4, {
          ipv4: targetIface.ip4,
          ipv6: targetIface.ip6,
          mac: normalizeMac(targetIface.mac),
          interfaceName: targetIface.name,
          subnet: targetIface.networkAddress,
          isGateway: false,
          isLocalHost: true,
          sources: ['Local Host Interface'],
          reachable: true,
          rttMs: 0.1,
          services: [],
        });
      }

      for (const n of neighbors) {
        if (n.interfaceName && n.interfaceName.toLowerCase() !== targetIface.name.toLowerCase()) continue;
        if (!isAuthorizedLocalTarget(n.ipAddress)) continue;
        if (n.isIpv6) {
          if (n.macAddress) {
            const existing = Array.from(hostMap.values()).find((v) => v.mac === n.macAddress);
            if (existing && !existing.ipv6) {
              existing.ipv6 = n.ipAddress;
              if (!existing.sources.includes(n.source)) existing.sources.push(n.source);
              continue;
            }
          }
        }
        const existing = hostMap.get(n.ipAddress);
        if (existing) {
          if (!existing.mac && n.macAddress) existing.mac = n.macAddress;
          if (!existing.sources.includes(n.source)) existing.sources.push(n.source);
          if (n.isReachable) existing.reachable = true;
        } else {
          hostMap.set(n.ipAddress, {
            ipv4: n.isIpv6 ? null : n.ipAddress,
            ipv6: n.isIpv6 ? n.ipAddress : null,
            mac: n.macAddress,
            interfaceName: n.interfaceName || targetIface.name,
            subnet: targetIface.networkAddress,
            isGateway: targetIface.gateway === n.ipAddress,
            isLocalHost: targetIface.ip4 === n.ipAddress,
            sources: [n.source],
            reachable: n.isReachable,
            rttMs: null,
            services: [],
          });
        }
      }

      const sub = targetIface.ip4
        ? computeIpv4Subnet(targetIface.ip4, targetIface.subnetMask || '255.255.255.0')
        : null;
      const subnetHosts = (sub?.hosts || []).slice(0, this.settings.maxSubnetHosts);

      const shouldIcmp =
        (scanMethod === 'icmp' || (scanMethod === 'combined' && this.settings.enableIcmpProbes)) &&
        !this.cancelRequested;

      if (shouldIcmp && subnetHosts.length > 0) {
        const probeTargets =
          scanMethod === 'icmp'
            ? subnetHosts
            : Array.from(
                new Set([
                  ...Array.from(hostMap.values())
                    .map((h) => h.ipv4)
                    .filter((x): x is string => Boolean(x)),
                  ...subnetHosts.slice(0, Math.min(128, subnetHosts.length)),
                ])
              );
        this.progress.phase = `ICMP probing ${probeTargets.length} local hosts`;
        this.progress.hostsTotal = probeTargets.length;
        this.progress.percentComplete = 45;

        const conc = Math.min(24, Math.max(4, this.settings.probeConcurrency));
        for (let i = 0; i < probeTargets.length; i += conc) {
          if (this.cancelRequested) break;
          const chunk = probeTargets.slice(i, i + conc);
          const results = await Promise.all(
            chunk.map(async (ip) => ({ ip, rtt: await this.pingHost(ip, this.settings.probeTimeoutMs) }))
          );
          for (const { ip, rtt } of results) {
            if (rtt !== null) {
              const cur = hostMap.get(ip);
              if (cur) {
                cur.reachable = true;
                cur.rttMs = rtt;
                if (!cur.sources.includes('ICMP Probe')) cur.sources.push('ICMP Probe');
              } else {
                hostMap.set(ip, {
                  ipv4: ip,
                  ipv6: null,
                  mac: null,
                  interfaceName: targetIface.name,
                  subnet: targetIface.networkAddress,
                  isGateway: targetIface.gateway === ip,
                  isLocalHost: targetIface.ip4 === ip,
                  sources: ['ICMP Probe'],
                  reachable: true,
                  rttMs: rtt,
                  services: [],
                });
              }
            }
          }
          this.progress.hostsScanned = Math.min(probeTargets.length, i + chunk.length);
          this.progress.devicesFound = hostMap.size;
          this.progress.percentComplete = 45 + Math.round((this.progress.hostsScanned / probeTargets.length) * 35);
        }

        // Refresh neighbor cache after ICMP to pick up newly populated MAC entries
        neighbors = await this.readOsNeighbors();
        for (const n of neighbors) {
          const cur = hostMap.get(n.ipAddress);
          if (cur && !cur.mac && n.macAddress) cur.mac = n.macAddress;
        }
      }

      const shouldTcp =
        scanMethod === 'tcp_ports' || (scanMethod === 'combined' && this.settings.enableTcpPortProbes);
      if (shouldTcp && !this.cancelRequested) {
        const ports = (tcpPorts && tcpPorts.length > 0 ? tcpPorts : this.settings.tcpProbePorts).slice(0, 24);
        const ips = Array.from(hostMap.values())
          .filter((h) => h.reachable && !h.isLocalHost && h.ipv4)
          .map((h) => h.ipv4 as string)
          .slice(0, 64);
        this.progress.phase = `Checking configured TCP ports on ${ips.length} reachable hosts`;
        this.progress.percentComplete = 85;
        const nowTs = Date.now();
        for (const ip of ips) {
          if (this.cancelRequested) break;
          const svcs = await this.probeTcpPorts(ip, ports, this.settings.probeTimeoutMs, nowTs);
          const cur = hostMap.get(ip);
          if (cur && svcs.length > 0) {
            cur.services = svcs;
            if (!cur.sources.includes('TCP Connect')) cur.sources.push('TCP Connect');
          }
        }
      }

      await this.reconcileObservedHosts(Array.from(hostMap.values()), targetIface.name);

      const endMs = Date.now();
      this.lastScanCompletedMs = endMs;
      this.lastScanDurationMs = endMs - (this.lastScanStartedMs || endMs);
      this.progress.running = false;
      this.progress.percentComplete = 100;
      this.progress.completedAtMs = endMs;
      this.progress.durationMs = this.lastScanDurationMs;
      this.progress.devicesFound = this.devices.size;
      this.progress.phase = this.cancelRequested ? 'Stopped by user' : 'Completed';
    } catch (err: any) {
      this.lastError = err?.message || 'Discovery failed.';
      this.progress.running = false;
      this.progress.phase = 'Failed';
      throw err;
    } finally {
      this.scanning = false;
    }

    return await this.getDashboard(this.selectedInterface);
  }

  public async probeSingleDevice(
    deviceId: string,
    includeTcpPorts = false,
    tcpPorts?: number[]
  ): Promise<NetworkDevice> {
    const dev = this.devices.get(deviceId);
    if (!dev) throw new Error(`Device '${deviceId}' not found.`);
    const ip = dev.network.ipv4Address || dev.network.ipv6Address;
    if (!ip || !isAuthorizedLocalTarget(ip)) {
      throw new Error('Device has no authorized local IP address to probe.');
    }

    const rtt = await this.pingHost(ip, this.settings.probeTimeoutMs);
    const nowTs = Date.now();
    const svcs = includeTcpPorts
      ? await this.probeTcpPorts(
          ip,
          (tcpPorts && tcpPorts.length > 0 ? tcpPorts : this.settings.tcpProbePorts).slice(0, 24),
          this.settings.probeTimeoutMs,
          nowTs
        )
      : [];
    if (svcs.length > 0) dev.observedServices = svcs;

    const reachable = rtt !== null || svcs.length > 0;
    const prev = dev.availability.status;
    this.recordProbeSample(
      dev,
      reachable,
      rtt,
      includeTcpPorts ? 'ICMP+TCP Probe' : 'ICMP Probe',
      nowTs
    );
    dev.lastSeenMs = nowTs;

    if (prev !== 'unknown' && prev !== dev.availability.status) {
      this.pushEvent(
        dev.id,
        dev.displayName,
        dev.availability.status === 'online' ? 'online' : 'offline',
        prev,
        dev.availability.status,
        dev.network.interfaceName,
        `Manual probe updated status of ${dev.displayName} to ${dev.availability.status}.`,
        nowTs
      );
    }

    this.saveData();
    return dev;
  }

  private recordProbeSample(
    dev: NetworkDevice,
    reachable: boolean,
    rttMs: number | null,
    method: string,
    ts: number
  ) {
    const avail = dev.availability;
    const prev = avail.status;
    const next: DeviceStatus = reachable
      ? 'online'
      : avail.sampleCount === 0 && prev === 'unknown'
      ? 'unknown'
      : 'offline';

    avail.sampleCount += 1;
    if (reachable) {
      avail.successfulProbes += 1;
      avail.lastOnlineMs = ts;
      if (rttMs !== null) avail.lastResponseMs = rttMs;
    } else {
      avail.lastOfflineMs = ts;
    }
    avail.recentRttSamples.push({
      timestampMs: ts,
      rttMs: reachable ? rttMs : null,
      reachable,
      method,
    });
    if (avail.recentRttSamples.length > 60) {
      avail.recentRttSamples = avail.recentRttSamples.slice(-60);
    }
    const validRtts = avail.recentRttSamples
      .map((s) => s.rttMs)
      .filter((v): v is number => v !== null);
    if (validRtts.length > 0) {
      avail.minResponseMs = Math.round(Math.min(...validRtts) * 100) / 100;
      avail.maxResponseMs = Math.round(Math.max(...validRtts) * 100) / 100;
      avail.avgResponseMs =
        Math.round((validRtts.reduce((a, b) => a + b, 0) / validRtts.length) * 100) / 100;
    }
    if (avail.sampleCount >= 3) {
      avail.uptimePercentage = Math.round((avail.successfulProbes / avail.sampleCount) * 1000) / 10;
      avail.uptimeCaveat =
        'Observed probe reachability across local monitoring samples; ICMP timeouts may reflect host firewall rules rather than actual power-off.';
    } else {
      avail.uptimePercentage = null;
      avail.uptimeCaveat = `Availability percentage requires at least 3 observation cycles (${avail.sampleCount}/3 collected).`;
    }
    avail.status = next;
    if (prev !== 'unknown' && prev !== next) {
      avail.statusTransitions += 1;
    }
  }

  private async reconcileObservedHosts(
    hosts: Array<{
      ipv4: string | null;
      ipv6: string | null;
      mac: string | null;
      interfaceName: string;
      subnet: string | null;
      isGateway: boolean;
      isLocalHost: boolean;
      sources: string[];
      reachable: boolean;
      rttMs: number | null;
      services: DeviceService[];
    }>,
    ifaceName: string
  ) {
    const now = Date.now();
    for (const d of this.devices.values()) {
      d.isNew = false;
      d.ipChangedRecently = false;
      d.macChangedRecently = false;
    }

    const seenIds = new Set<string>();
    const securityCandidates: any[] = [];

    for (const h of hosts) {
      const existingId = this.findMatchingDeviceId(h.ipv4, h.ipv6, h.mac, h.interfaceName);
      const resolvedNames = h.ipv4 ? await this.resolveNames(h.ipv4) : { primary: null, source: 'none' as HostnameSource, rdns: null, nbns: null };
      const ident = this.identifyHost(h.mac, resolvedNames.primary, resolvedNames.nbns, h.isGateway, h.services);
      const primarySource = h.sources[0] || 'Neighbor Table';

      if (existingId) {
        seenIds.add(existingId);
        const dev = this.devices.get(existingId)!;
        const prevStatus = dev.availability.status;
        dev.lastSeenMs = now;
        dev.network.isGateway = h.isGateway;
        dev.network.isLocalHost = h.isLocalHost;
        dev.network.discoverySource = primarySource;
        for (const s of h.sources) {
          if (!dev.network.discoverySources.includes(s)) dev.network.discoverySources.push(s);
        }

        if (h.ipv4 && dev.network.ipv4Address && dev.network.ipv4Address !== h.ipv4) {
          const oldIp = dev.network.ipv4Address;
          if (!dev.network.previousIpv4Addresses.includes(oldIp)) {
            dev.network.previousIpv4Addresses.push(oldIp);
          }
          dev.network.ipv4Address = h.ipv4;
          dev.ipChangedRecently = true;
          this.pushEvent(dev.id, dev.displayName, 'ip_changed', oldIp, h.ipv4, ifaceName, `Device ${dev.displayName} IP changed from ${oldIp} to ${h.ipv4}.`, now);
          if (!dev.isIgnored && this.settings.enableSecurityIntegration) {
            securityCandidates.push({
              dedupKey: `device_ip_changed:${dev.id}`,
              ruleId: 'device_ip_changed',
              ruleName: 'Local Device IP Address Changed',
              category: 'endpoint',
              severity: 'informational',
              detectionKind: 'rule_based',
              title: `Device '${dev.displayName}' IP changed (${oldIp} -> ${h.ipv4})`,
              description: `Discovered device changed IPv4 from ${oldIp} to ${h.ipv4} on ${ifaceName}.`,
              caveat: 'DHCP lease renewals normally cause IP changes.',
              recommendation: 'Verify device identity in Network > Devices.',
              sourceModule: 'Device Discovery',
              evidence: { remoteAddress: h.ipv4, interfaceName: ifaceName, endpointId: dev.id, timestampMs: now },
            });
          }
        } else if (h.ipv4 && !dev.network.ipv4Address) {
          dev.network.ipv4Address = h.ipv4;
        }

        if (h.ipv6) dev.network.ipv6Address = h.ipv6;
        if (h.mac && dev.network.macAddress && dev.network.macAddress !== h.mac) {
          const oldMac = dev.network.macAddress;
          if (!dev.network.previousMacAddresses.includes(oldMac)) dev.network.previousMacAddresses.push(oldMac);
          dev.network.macAddress = h.mac;
          dev.identity.macAddress = h.mac;
          dev.macChangedRecently = true;
          this.pushEvent(dev.id, dev.displayName, 'mac_changed', oldMac, h.mac, ifaceName, `Device MAC changed from ${oldMac} to ${h.mac}.`, now);
        } else if (h.mac && !dev.network.macAddress) {
          dev.network.macAddress = h.mac;
          dev.identity.macAddress = h.mac;
        }

        if (resolvedNames.rdns) dev.network.reverseDns = resolvedNames.rdns;
        if (resolvedNames.nbns) dev.network.netbiosName = resolvedNames.nbns;
        if (resolvedNames.primary && dev.identity.resolvedHostname !== resolvedNames.primary) {
          if (dev.identity.resolvedHostname) {
            this.pushEvent(dev.id, dev.displayName, 'hostname_changed', dev.identity.resolvedHostname, resolvedNames.primary, ifaceName, `Hostname updated for ${dev.displayName}.`, now);
          }
          dev.identity.resolvedHostname = resolvedNames.primary;
          dev.identity.hostnameSource = resolvedNames.source;
        }

        if (dev.identity.vendor === 'Unknown vendor' || !ident.macRandomized) {
          dev.identity.vendor = ident.vendor;
          dev.identity.vendorPrefix = ident.vendorPrefix;
          dev.identity.macRandomized = ident.macRandomized;
        }
        if (!dev.identity.userCategory && ident.category !== 'unknown') {
          dev.identity.deviceCategory = ident.category;
        }
        dev.identity.effectiveCategory = dev.identity.userCategory || dev.identity.deviceCategory;
        dev.identity.identificationConfidence =
          dev.isTrusted || dev.identity.customName || dev.identity.userCategory ? 'user_verified' : ident.confidence;
        dev.identity.evidenceNotes = ident.evidenceNotes;
        if (h.services.length > 0) dev.observedServices = h.services;

        this.recordProbeSample(dev, h.reachable, h.rttMs, primarySource, now);
        if (prevStatus !== 'unknown' && prevStatus !== dev.availability.status) {
          this.pushEvent(dev.id, dev.displayName, dev.availability.status === 'online' ? 'online' : 'offline', prevStatus, dev.availability.status, ifaceName, `${dev.displayName} transitioned to ${dev.availability.status}.`, now);
        }
        dev.displayName = this.computeDisplayName(dev);
        dev.isUnknown =
          !dev.isTrusted &&
          !dev.isIgnored &&
          !dev.identity.customName &&
          (dev.identity.effectiveCategory === 'unknown' ||
            (dev.identity.vendor.startsWith('Unknown vendor') && !dev.identity.resolvedHostname));
      } else {
        const newId = this.buildNewDeviceId(h.ipv4, h.ipv6, h.mac, h.interfaceName);
        seenIds.add(newId);
        const isLocalOrGw = h.isLocalHost || h.isGateway;
        const dev: NetworkDevice = {
          id: newId,
          displayName: '',
          identity: {
            macAddress: h.mac,
            macRandomized: ident.macRandomized,
            vendor: ident.vendor,
            vendorPrefix: ident.vendorPrefix,
            resolvedHostname: resolvedNames.primary,
            hostnameSource: resolvedNames.source,
            customName: null,
            deviceCategory: ident.category,
            userCategory: null,
            effectiveCategory: ident.category,
            operatingSystemHint: ident.osHint,
            identificationConfidence: ident.confidence,
            evidenceNotes: ident.evidenceNotes,
          },
          network: {
            ipv4Address: h.ipv4,
            ipv6Address: h.ipv6,
            previousIpv4Addresses: [],
            macAddress: h.mac,
            previousMacAddresses: [],
            interfaceName: h.interfaceName,
            subnet: h.subnet,
            isGateway: h.isGateway,
            isLocalHost: h.isLocalHost,
            discoverySource: primarySource,
            discoverySources: h.sources,
            reverseDns: resolvedNames.rdns,
            mdnsName: null,
            netbiosName: resolvedNames.nbns,
          },
          availability: {
            status: 'unknown',
            lastResponseMs: null,
            minResponseMs: null,
            avgResponseMs: null,
            maxResponseMs: null,
            sampleCount: 0,
            successfulProbes: 0,
            uptimePercentage: null,
            uptimeCaveat: null,
            lastOnlineMs: null,
            lastOfflineMs: null,
            statusTransitions: 0,
            recentRttSamples: [],
          },
          observedServices: h.services,
          firstSeenMs: now,
          lastSeenMs: now,
          isNew: true,
          isUnknown: false,
          ipChangedRecently: false,
          macChangedRecently: false,
          isTrusted: isLocalOrGw,
          isIgnored: false,
          isFavorite: false,
          notes: '',
        };
        this.recordProbeSample(dev, h.reachable, h.rttMs, primarySource, now);
        dev.displayName = this.computeDisplayName(dev);
        dev.isUnknown =
          !dev.isTrusted &&
          (dev.identity.effectiveCategory === 'unknown' ||
            (dev.identity.vendor.startsWith('Unknown vendor') && !dev.identity.resolvedHostname));
        this.devices.set(newId, dev);
        this.pushEvent(newId, dev.displayName, 'discovered', null, h.ipv4, h.interfaceName, `Discovered ${dev.displayName} via ${primarySource}.`, now);

        if (!dev.network.isLocalHost && this.settings.enableSecurityIntegration) {
          securityCandidates.push({
            dedupKey: `${dev.isUnknown ? 'device_unknown_discovered' : 'device_new_discovered'}:${dev.id}`,
            ruleId: dev.isUnknown ? 'device_unknown_discovered' : 'device_new_discovered',
            ruleName: dev.isUnknown ? 'Unknown Local Network Device Discovered' : 'New Local Network Device Discovered',
            category: 'endpoint',
            severity: dev.isUnknown ? 'low' : 'informational',
            detectionKind: 'rule_based',
            title: `${dev.isUnknown ? 'Unknown' : 'New'} device ${dev.displayName} discovered on ${h.interfaceName}`,
            description: `Observed ${dev.displayName} (vendor: ${dev.identity.vendor}) on local subnet.`,
            caveat: 'Informational local network visibility notice; randomized MAC phones/laptops often appear unknown.',
            recommendation: 'Review or custom-label this device in Network > Devices.',
            sourceModule: 'Device Discovery',
            evidence: { remoteAddress: h.ipv4 || undefined, interfaceName: h.interfaceName, endpointId: dev.id, timestampMs: now },
          });
        }
      }
    }

    for (const dev of this.devices.values()) {
      if (
        dev.network.interfaceName === ifaceName &&
        !seenIds.has(dev.id) &&
        !dev.network.isLocalHost &&
        dev.availability.status === 'online'
      ) {
        const prev = dev.availability.status;
        this.recordProbeSample(dev, false, null, 'Scan absence', now);
        if (dev.availability.status !== prev) {
          this.pushEvent(dev.id, dev.displayName, 'offline', dev.network.ipv4Address, 'offline', ifaceName, `${dev.displayName} did not respond during latest discovery scan.`, now);
        }
      }
    }

    if (securityCandidates.length > 0) {
      hostSecurityMonitor.ingestExternalCandidates(securityCandidates, now);
    }

    const rtts = Array.from(this.devices.values())
      .map((d) => d.availability.lastResponseMs)
      .filter((v): v is number => v !== null);
    this.points.push({
      timestampMs: now,
      timeLabel: new Date(now).toTimeString().slice(0, 8),
      totalDevices: this.devices.size,
      onlineDevices: Array.from(this.devices.values()).filter((d) => d.availability.status === 'online').length,
      offlineDevices: Array.from(this.devices.values()).filter((d) => d.availability.status === 'offline').length,
      avgResponseMs: rtts.length > 0 ? Math.round((rtts.reduce((a, b) => a + b, 0) / rtts.length) * 100) / 100 : null,
    });
    if (this.points.length > MAX_STORED_POINTS) this.points = this.points.slice(-MAX_STORED_POINTS);
    this.pruneExpired(now);
    this.saveData();
  }

  private findMatchingDeviceId(
    ip4: string | null,
    ip6: string | null,
    mac: string | null,
    iface: string
  ): string | null {
    const normMac = normalizeMac(mac);
    if (normMac) {
      if (!isLocallyAdministeredMac(normMac)) {
        for (const d of this.devices.values()) {
          if (d.network.macAddress === normMac) return d.id;
        }
      } else {
        for (const d of this.devices.values()) {
          if (d.network.macAddress === normMac && d.network.interfaceName === iface) return d.id;
        }
      }
    }
    if (ip4) {
      for (const d of this.devices.values()) {
        if (
          d.network.interfaceName === iface &&
          d.network.ipv4Address === ip4 &&
          (!normMac || !d.network.macAddress || d.network.macAddress === normMac)
        ) {
          return d.id;
        }
      }
    }
    if (ip6) {
      for (const d of this.devices.values()) {
        if (d.network.interfaceName === iface && d.network.ipv6Address === ip6) return d.id;
      }
    }
    return null;
  }

  private buildNewDeviceId(ip4: string | null, ip6: string | null, mac: string | null, iface: string): string {
    const norm = normalizeMac(mac);
    if (norm) {
      const hex = norm.replace(/:/g, '').toLowerCase();
      return isLocallyAdministeredMac(norm)
        ? `dev-rmac-${iface.replace(/[^a-zA-Z0-9]/g, '_')}-${hex}`
        : `dev-mac-${hex}`;
    }
    if (ip4) return `dev-ip-${iface.replace(/[^a-zA-Z0-9]/g, '_')}-${ip4.replace(/\./g, '_')}`;
    if (ip6) return `dev-ip6-${iface.replace(/[^a-zA-Z0-9]/g, '_')}-${ip6.replace(/[^a-zA-Z0-9]/g, '_')}`;
    this.seq += 1;
    return `dev-${this.seq}`;
  }

  private computeDisplayName(dev: NetworkDevice): string {
    return (
      dev.identity.customName?.trim() ||
      dev.identity.resolvedHostname?.trim() ||
      dev.network.ipv4Address ||
      dev.network.ipv6Address ||
      dev.network.macAddress ||
      'Unknown Device'
    );
  }

  private identifyHost(
    mac: string | null,
    resolvedHostname: string | null,
    netbiosName: string | null,
    isGateway: boolean,
    services: DeviceService[]
  ): {
    vendor: string;
    vendorPrefix: string | null;
    macRandomized: boolean;
    category: DeviceCategory;
    osHint: string | null;
    confidence: ConfidenceLevel;
    evidenceNotes: string[];
  } {
    const norm = normalizeMac(mac);
    const macRandomized = norm ? isLocallyAdministeredMac(norm) : false;
    const prefix = norm ? norm.slice(0, 8) : null;
    let vendor = prefix ? this.ouiMap.get(prefix) || 'Unknown vendor' : 'Unknown vendor';
    if (vendor === 'Unknown vendor' && macRandomized) {
      vendor = 'Unknown vendor (Locally Administered / Randomized MAC)';
    }

    const notes: string[] = [];
    if (prefix) {
      notes.push(
        macRandomized
          ? `MAC ${prefix} has locally-administered bit set (OS privacy randomization); OUI unavailable.`
          : vendor.startsWith('Unknown vendor')
          ? `MAC prefix ${prefix} not found in local OUI table.`
          : `MAC prefix ${prefix} matches IEEE OUI '${vendor}' (hardware NIC vendor only).`
      );
    }

    const hostL = `${resolvedHostname || ''} ${netbiosName || ''}`.toLowerCase();
    const venL = vendor.toLowerCase();
    let category: DeviceCategory = 'unknown';
    let osHint: string | null = null;
    let confidence: ConfidenceLevel = 'low';

    if (isGateway) {
      category = 'router';
      confidence = 'high';
      notes.push('IP matches default gateway for active interface.');
    } else if (/printer|laserjet|epson|brother|canon/.test(hostL + ' ' + venL) || services.some((s) => s.port === 631 || s.port === 9100)) {
      category = 'printer';
      confidence = 'medium';
    } else if (/iphone|pixel|galaxy|android|phone/.test(hostL)) {
      category = 'smartphone';
      confidence = 'medium';
    } else if (/ipad|tablet/.test(hostL)) {
      category = 'tablet';
      confidence = 'medium';
    } else if (/macbook|thinkpad|laptop/.test(hostL)) {
      category = 'laptop';
      confidence = 'medium';
    } else if (/desktop|workstation|imac/.test(hostL) || Boolean(netbiosName)) {
      category = 'computer';
      confidence = 'medium';
    } else if (/ubiquiti|mikrotik|netgear|tp-link|linksys|router|gateway/.test(hostL + ' ' + venL)) {
      category = 'network_equipment';
      confidence = 'medium';
    } else if (/synology|qnap|raspberry pi|server|nas/.test(hostL + ' ' + venL)) {
      category = 'server';
      confidence = 'medium';
    } else if (/espressif|amazon|google/.test(venL)) {
      category = 'iot_device';
      confidence = 'low';
    } else if (/apple|intel|dell|hewlett|lenovo|asus|microsoft|vmware|virtualbox|qemu/.test(venL)) {
      category = 'computer';
      confidence = 'low';
    }

    return { vendor, vendorPrefix: prefix, macRandomized, category, osHint, confidence, evidenceNotes: notes };
  }

  private pushEvent(
    deviceId: string,
    deviceLabel: string,
    eventType: DeviceEventType,
    previousValue: string | null,
    newValue: string | null,
    interfaceName: string | null,
    detail: string,
    timestampMs: number
  ) {
    this.seq += 1;
    this.events.unshift({
      id: `dev-ev-${timestampMs}-${this.seq}`,
      deviceId,
      deviceLabel,
      timestampMs,
      eventType,
      previousValue,
      newValue,
      interfaceName,
      detail,
    });
    if (this.events.length > MAX_STORED_EVENTS) this.events.length = MAX_STORED_EVENTS;
  }

  private pruneExpired(now: number) {
    const cutoff = now - this.settings.retentionDays * 86400_000;
    this.events = this.events.filter((e) => e.timestampMs >= cutoff);
    this.points = this.points.filter((p) => p.timestampMs >= cutoff);
    for (const [id, d] of this.devices.entries()) {
      if (!d.isTrusted && !d.isFavorite && d.lastSeenMs < cutoff) {
        this.devices.delete(id);
      }
    }
  }

  private async readOsNeighbors(): Promise<NeighborRow[]> {
    const rows: NeighborRow[] = [];
    if (os.platform() === 'linux') {
      try {
        const arpRaw = await fs.readFile('/proc/net/arp', 'utf-8');
        for (const line of arpRaw.split(/\r?\n/).slice(1)) {
          const cols = line.trim().split(/\s+/);
          if (cols.length >= 6 && net.isIPv4(cols[0])) {
            const mac = normalizeMac(cols[3]);
            if (cols[2] === '0x0' && !mac) continue;
            rows.push({
              ipAddress: cols[0],
              isIpv6: false,
              macAddress: mac,
              interfaceName: cols[5],
              state: cols[2] !== '0x0' && mac ? 'REACHABLE' : 'INCOMPLETE',
              isReachable: cols[2] !== '0x0' && Boolean(mac),
              source: '/proc/net/arp',
            });
          }
        }
      } catch {
        // ignore
      }
      try {
        const { stdout } = await execFileAsync('ip', ['neigh', 'show'], { timeout: 2500 });
        for (const line of stdout.split(/\r?\n/)) {
          const tok = line.trim().split(/\s+/);
          if (tok.length < 3 || !net.isIP(tok[0])) continue;
          const devIdx = tok.indexOf('dev');
          const llIdx = tok.indexOf('lladdr');
          const state = (tok[tok.length - 1] || 'UNKNOWN').toUpperCase();
          const mac = llIdx !== -1 ? normalizeMac(tok[llIdx + 1]) : null;
          if (state === 'FAILED' && !mac) continue;
          const iface = devIdx !== -1 ? tok[devIdx + 1] : null;
          if (!rows.some((r) => r.ipAddress === tok[0] && r.interfaceName === iface)) {
            rows.push({
              ipAddress: tok[0],
              isIpv6: net.isIPv6(tok[0]),
              macAddress: mac,
              interfaceName: iface,
              state,
              isReachable: ['REACHABLE', 'PERMANENT', 'DELAY', 'PROBE'].includes(state),
              source: 'ip neigh',
            });
          }
        }
      } catch {
        // ignore
      }
    } else {
      try {
        const { stdout } = await execFileAsync('arp', ['-a'], { timeout: 2500 });
        for (const line of stdout.split(/\r?\n/)) {
          const match = line.match(/(\d{1,3}(?:\.\d{1,3}){3})\s+.*?([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})/);
          if (match && net.isIPv4(match[1])) {
            const mac = normalizeMac(match[2]);
            if (mac) {
              rows.push({
                ipAddress: match[1],
                isIpv6: false,
                macAddress: mac,
                interfaceName: null,
                state: 'REACHABLE',
                isReachable: true,
                source: 'arp -a',
              });
            }
          }
        }
      } catch {
        // ignore
      }
    }
    return rows;
  }

  private async pingHost(ip: string, timeoutMs: number): Promise<number | null> {
    if (!isAuthorizedLocalTarget(ip)) return null;
    try {
      const isWin = os.platform() === 'win32';
      const args = isWin
        ? ['-n', '1', '-w', String(Math.max(200, Math.min(3000, timeoutMs))), ip]
        : ['-c', '1', '-W', String(Math.max(1, Math.ceil(timeoutMs / 1000))), ip];
      const { stdout } = await execFileAsync('ping', args, { timeout: timeoutMs + 1000 });
      const m = stdout.match(/time[=<]\s*([\d.]+)\s*ms/i);
      if (m) return Math.round(parseFloat(m[1]) * 100) / 100;
      if (/time<1ms/i.test(stdout)) return 0.5;
      return 1.0;
    } catch {
      return null;
    }
  }

  private async probeTcpPorts(ip: string, ports: number[], timeoutMs: number, nowTs: number): Promise<DeviceService[]> {
    if (!isAuthorizedLocalTarget(ip)) return [];
    const out: DeviceService[] = [];
    for (const port of ports) {
      if (this.cancelRequested) break;
      const open = await new Promise<boolean>((resolve) => {
        const sock = new net.Socket();
        let settled = false;
        const done = (val: boolean) => {
          if (settled) return;
          settled = true;
          sock.destroy();
          resolve(val);
        };
        sock.setTimeout(Math.max(150, Math.min(2000, timeoutMs)));
        sock.once('connect', () => done(true));
        sock.once('timeout', () => done(false));
        sock.once('error', () => done(false));
        sock.connect(port, ip);
      });
      if (open) {
        out.push({
          port,
          protocol: 'tcp',
          state: 'open',
          observedBannerOrSource: null,
          commonPortLabel: commonPortHint(port),
          lastCheckedMs: nowTs,
        });
      }
    }
    return out;
  }

  private async resolveNames(ip: string): Promise<{
    primary: string | null;
    source: HostnameSource;
    rdns: string | null;
    nbns: string | null;
  }> {
    let rdns: string | null = null;
    try {
      const names = await Promise.race([
        dns.promises.reverse(ip),
        new Promise<string[]>((res) => setTimeout(() => res([]), 350)),
      ]);
      if (names.length > 0 && names[0]) rdns = names[0].replace(/\.$/, '');
    } catch {
      // ignore
    }

    const nbns = net.isIPv4(ip) ? await this.queryNetbios(ip) : null;
    if (nbns) return { primary: nbns, source: 'netbios', rdns, nbns };
    if (rdns) return { primary: rdns, source: 'reverse_dns', rdns, nbns };
    return { primary: null, source: 'none', rdns, nbns };
  }

  private queryNetbios(ip: string): Promise<string | null> {
    return new Promise((resolve) => {
      const sock = dgram.createSocket('udp4');
      let done = false;
      const finish = (val: string | null) => {
        if (done) return;
        done = true;
        try {
          sock.close();
        } catch {
          // ignore
        }
        resolve(val);
      };
      const timer = setTimeout(() => finish(null), 180);
      const pkt = Buffer.alloc(50, 0);
      pkt.writeUInt16BE(0x1337, 0);
      pkt.writeUInt16BE(0x0001, 4);
      pkt[12] = 0x20;
      pkt[13] = 0x43;
      pkt[14] = 0x4b;
      pkt.fill(0x41, 15, 45);
      pkt.writeUInt16BE(0x0021, 46);
      pkt.writeUInt16BE(0x0001, 48);

      sock.on('message', (msg) => {
        clearTimeout(timer);
        if (msg.length < 58) return finish(null);
        let idx = 12;
        while (idx < msg.length) {
          const len = msg[idx];
          if (len === 0) {
            idx += 1;
            break;
          }
          if ((len & 0xc0) === 0xc0) {
            idx += 2;
            break;
          }
          idx += 1 + len;
        }
        idx += 10;
        if (idx >= msg.length) return finish(null);
        const count = msg[idx++];
        for (let i = 0; i < Math.min(count, 16) && idx + 18 <= msg.length; i++) {
          const rawName = msg.subarray(idx, idx + 15).toString('utf8').trim();
          const suffix = msg[idx + 15];
          const flags = msg.readUInt16BE(idx + 16);
          idx += 18;
          if ((flags & 0x8000) === 0 && (suffix === 0x00 || suffix === 0x20) && rawName) {
            return finish(rawName);
          }
        }
        finish(null);
      });
      sock.on('error', () => {
        clearTimeout(timer);
        finish(null);
      });
      sock.send(pkt, 137, ip, (err) => {
        if (err) {
          clearTimeout(timer);
          finish(null);
        }
      });
    });
  }

  public exportBuffer(format: string, scope: DeviceExportScope, selectedIds: string[] = []) {
    const fmt = format.toLowerCase() === 'json' ? 'json' : 'csv';
    let list = Array.from(this.devices.values());
    if (scope === 'online') list = list.filter((d) => d.availability.status === 'online');
    else if (scope === 'unknown') list = list.filter((d) => d.isUnknown);
    else if (scope === 'selected') list = list.filter((d) => selectedIds.includes(d.id));

    if (fmt === 'json') {
      return {
        format: 'json',
        mime: 'application/json; charset=utf-8',
        content: JSON.stringify(list, null, 2),
        count: list.length,
      };
    }

    const esc = (v: unknown) => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) {
        s = `'${s}`;
      }
      return s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header =
      'id,displayName,status,ipv4Address,ipv6Address,macAddress,macRandomized,vendor,resolvedHostname,hostnameSource,category,confidence,interfaceName,isGateway,lastResponseMs,uptimePercentage,isTrusted,isUnknown,isIgnored,firstSeenMs,lastSeenMs';
    const rows = list.map((d) =>
      [
        d.id,
        d.displayName,
        d.availability.status,
        d.network.ipv4Address || '',
        d.network.ipv6Address || '',
        d.network.macAddress || '',
        d.identity.macRandomized,
        d.identity.vendor,
        d.identity.resolvedHostname || '',
        d.identity.hostnameSource,
        d.identity.effectiveCategory,
        d.identity.identificationConfidence,
        d.network.interfaceName,
        d.network.isGateway,
        d.availability.lastResponseMs ?? '',
        d.availability.uptimePercentage ?? '',
        d.isTrusted,
        d.isUnknown,
        d.isIgnored,
        d.firstSeenMs,
        d.lastSeenMs,
      ]
        .map(esc)
        .join(',')
    );
    return {
      format: 'csv',
      mime: 'text/csv; charset=utf-8',
      content: [header, ...rows].join('\n'),
      count: list.length,
    };
  }

  public exportToFile(
    filePath: string,
    format: string,
    scope: DeviceExportScope,
    selectedIds: string[] = []
  ): DeviceExportResult {
    const trimmed = (filePath || '').trim();
    if (!trimmed || trimmed.includes('\0') || trimmed.includes('..')) {
      return {
        success: false,
        format,
        scope,
        path: filePath,
        recordsExported: 0,
        bytesWritten: 0,
        error: 'Invalid export path (empty or contains disallowed traversal).',
      };
    }
    const fmt = format.toLowerCase() === 'json' ? 'json' : 'csv';
    const buf = this.exportBuffer(fmt, scope, selectedIds);
    const resolved = path.isAbsolute(trimmed) ? trimmed : path.join(os.homedir(), 'Downloads', trimmed);
    try {
      fsSync.mkdirSync(path.dirname(resolved), { recursive: true });
      fsSync.writeFileSync(resolved, buf.content, 'utf-8');
      return {
        success: true,
        format: fmt,
        scope,
        path: resolved,
        recordsExported: buf.count,
        bytesWritten: Buffer.byteLength(buf.content, 'utf-8'),
        error: null,
      };
    } catch (err: any) {
      return {
        success: false,
        format: fmt,
        scope,
        path: resolved,
        recordsExported: 0,
        bytesWritten: 0,
        error: err?.message || 'Failed to write export file',
      };
    }
  }
}

export const hostDeviceDiscoveryMonitor = new HostDeviceDiscoveryMonitor();
