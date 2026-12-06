import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { hostNetworkMonitor } from './server-network';

export type WifiBand = '2.4ghz' | '5ghz' | '6ghz' | 'unknown';
export type WifiSecurity =
  | 'open'
  | 'wep'
  | 'wpa'
  | 'wpa2'
  | 'wpa3'
  | 'wpa2_wpa3'
  | 'enterprise'
  | 'unknown';
export type WifiStandard =
  | '802.11a'
  | '802.11b'
  | '802.11g'
  | '802.11n'
  | '802.11ac'
  | '802.11ax'
  | '802.11be'
  | 'unknown';
export type WifiSignalQuality =
  | 'excellent'
  | 'good'
  | 'fair'
  | 'weak'
  | 'very_weak'
  | 'unknown';
export type WifiCapabilityStatus =
  | 'wifi_supported'
  | 'no_wireless_adapter'
  | 'wifi_disabled'
  | 'disconnected'
  | 'scan_permission_required'
  | 'scan_in_progress'
  | 'scan_unavailable'
  | 'network_manager_unavailable'
  | 'wlan_autoconfig_unavailable'
  | 'unsupported_api'
  | 'unknown';

const BAND_LABELS: Record<WifiBand, string> = {
  '2.4ghz': '2.4 GHz',
  '5ghz': '5 GHz',
  '6ghz': '6 GHz',
  unknown: 'Unknown',
};

const SEC_LABELS: Record<WifiSecurity, string> = {
  open: 'Open',
  wep: 'WEP',
  wpa: 'WPA',
  wpa2: 'WPA2',
  wpa3: 'WPA3',
  wpa2_wpa3: 'WPA2 / WPA3 Mixed',
  enterprise: 'Enterprise (802.1X)',
  unknown: 'Unknown',
};

const STD_LABELS: Record<WifiStandard, string> = {
  '802.11a': 'Wi-Fi 2 (802.11a)',
  '802.11b': 'Wi-Fi 1 (802.11b)',
  '802.11g': 'Wi-Fi 3 (802.11g)',
  '802.11n': 'Wi-Fi 4 (802.11n)',
  '802.11ac': 'Wi-Fi 5 (802.11ac)',
  '802.11ax': 'Wi-Fi 6 / 6E (802.11ax)',
  '802.11be': 'Wi-Fi 7 (802.11be)',
  unknown: 'Unavailable',
};

const QUALITY_LABELS: Record<WifiSignalQuality, string> = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  weak: 'Weak',
  very_weak: 'Very Weak',
  unknown: 'Unknown',
};

const OUI_TABLE: Record<string, string> = {
  '00:15:6D': 'Ubiquiti Inc.',
  '00:27:22': 'Ubiquiti Inc.',
  '04:18:D6': 'Ubiquiti Inc.',
  '18:E8:29': 'Ubiquiti Inc.',
  '24:5A:4C': 'Ubiquiti Inc.',
  '24:A4:3C': 'Ubiquiti Inc.',
  '44:D9:E7': 'Ubiquiti Inc.',
  '68:72:51': 'Ubiquiti Inc.',
  '68:D7:9A': 'Ubiquiti Inc.',
  '74:83:C2': 'Ubiquiti Inc.',
  '74:AC:B9': 'Ubiquiti Inc.',
  '78:8A:20': 'Ubiquiti Inc.',
  '80:2A:A8': 'Ubiquiti Inc.',
  'B4:FB:E4': 'Ubiquiti Inc.',
  'DC:9F:DB': 'Ubiquiti Inc.',
  'E0:63:DA': 'Ubiquiti Inc.',
  'F0:9F:C2': 'Ubiquiti Inc.',
  'FC:EC:DA': 'Ubiquiti Inc.',
  '00:00:0C': 'Cisco Systems / Meraki',
  '00:18:0A': 'Cisco Systems / Meraki',
  '00:23:69': 'Cisco Systems / Meraki',
  '0C:8D:DB': 'Cisco Systems / Meraki',
  '58:AC:78': 'Cisco Systems / Meraki',
  '88:15:44': 'Cisco Systems / Meraki',
  '00:0B:86': 'Aruba (HPE)',
  '18:64:72': 'Aruba (HPE)',
  '24:DE:C6': 'Aruba (HPE)',
  '6C:F3:7F': 'Aruba (HPE)',
  '94:B4:0F': 'Aruba (HPE)',
  'D8:C7:C8': 'Aruba (HPE)',
  '10:FE:ED': 'TP-Link',
  '14:CC:20': 'TP-Link',
  '1C:3B:F3': 'TP-Link',
  '30:B5:C2': 'TP-Link',
  '50:C7:BF': 'TP-Link',
  '60:32:B1': 'TP-Link',
  '84:16:F9': 'TP-Link',
  'B0:4E:26': 'TP-Link',
  'C0:25:E9': 'TP-Link',
  'EC:08:6B': 'TP-Link',
  'F4:F2:6D': 'TP-Link',
  '04:42:1A': 'ASUSTek Computer',
  '04:92:26': 'ASUSTek Computer',
  '10:BF:48': 'ASUSTek Computer',
  '2C:4D:54': 'ASUSTek Computer',
  '38:D5:47': 'ASUSTek Computer',
  '50:46:5D': 'ASUSTek Computer',
  '70:8B:CD': 'ASUSTek Computer',
  '88:D7:F6': 'ASUSTek Computer',
  'B0:6E:BF': 'ASUSTek Computer',
  'D4:5D:64': 'ASUSTek Computer',
  '00:14:6C': 'Netgear',
  '10:DA:43': 'Netgear',
  '28:C6:8E': 'Netgear',
  '44:94:FC': 'Netgear',
  '84:1B:5E': 'Netgear',
  'A0:04:60': 'Netgear',
  'C0:3F:0E': 'Netgear',
  'DC:EF:09': 'Netgear',
  '18:EE:69': 'Apple Inc.',
  '28:CF:DA': 'Apple Inc.',
  '70:56:81': 'Apple Inc.',
  'A4:83:E7': 'Apple Inc.',
  'D0:03:4B': 'Apple Inc.',
  'F0:18:98': 'Apple Inc.',
  '1C:F2:9A': 'Google LLC',
  '30:FD:38': 'Google LLC',
  '54:60:09': 'Google LLC',
  '94:EB:2C': 'Google LLC',
  'F4:F5:D8': 'Google LLC',
  '68:54:FD': 'Amazon / eero',
  '74:C2:46': 'Amazon / eero',
  '84:D6:D0': 'Amazon / eero',
  'CC:F7:35': 'Amazon / eero',
  '00:1B:77': 'Intel Corporate',
  '48:51:B7': 'Intel Corporate',
  '80:86:F2': 'Intel Corporate',
  'A4:4C:C8': 'Intel Corporate',
  'DC:53:60': 'Intel Corporate',
  'F8:63:3F': 'Intel Corporate',
  '00:0C:42': 'MikroTik',
  '18:FD:74': 'MikroTik',
  '4C:5E:0C': 'MikroTik',
  'B8:69:F4': 'MikroTik',
  'D4:CA:6D': 'MikroTik',
  '08:96:D7': 'AVM (FRITZ!Box)',
  '24:65:11': 'AVM (FRITZ!Box)',
  '9C:C7:A6': 'AVM (FRITZ!Box)',
  'E0:28:6D': 'AVM (FRITZ!Box)',
  'B8:27:EB': 'Raspberry Pi',
  'D8:3A:DD': 'Raspberry Pi',
  'DC:A6:32': 'Raspberry Pi',
  'E4:5F:01': 'Raspberry Pi',
};

export function normalizeBssid(raw?: string | null): string | null {
  if (!raw) return null;
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) return null;
  return hex.match(/.{2}/g)!.join(':');
}

export function resolveVendor(bssid?: string | null): {
  vendor: string;
  vendorIsKnown: boolean;
  macRandomizedOrLocal: boolean;
} {
  const norm = normalizeBssid(bssid);
  if (!norm) {
    return { vendor: 'Unknown vendor', vendorIsKnown: false, macRandomizedOrLocal: false };
  }
  const firstOctet = parseInt(norm.slice(0, 2), 16) || 0;
  const local = (firstOctet & 0x02) !== 0;
  const known = OUI_TABLE[norm.slice(0, 8)];
  if (known) {
    return { vendor: known, vendorIsKnown: true, macRandomizedOrLocal: local };
  }
  return {
    vendor: local ? 'Unknown vendor (Locally administered MAC)' : 'Unknown vendor',
    vendorIsKnown: false,
    macRandomizedOrLocal: local,
  };
}

export function frequencyToBand(freqMhz?: number | null): WifiBand {
  if (freqMhz == null) return 'unknown';
  if (freqMhz >= 2400 && freqMhz <= 2500) return '2.4ghz';
  if (freqMhz >= 4900 && freqMhz <= 5925) return '5ghz';
  if (freqMhz > 5925 && freqMhz <= 7125) return '6ghz';
  return 'unknown';
}

export function frequencyToChannel(freqMhz?: number | null): number | null {
  if (freqMhz == null) return null;
  if (freqMhz === 2484) return 14;
  if (freqMhz >= 2412 && freqMhz <= 2472 && (freqMhz - 2407) % 5 === 0) {
    return (freqMhz - 2407) / 5;
  }
  if (freqMhz >= 5005 && freqMhz <= 5920 && (freqMhz - 5000) % 5 === 0) {
    return (freqMhz - 5000) / 5;
  }
  if (freqMhz === 5935) return 2;
  if (freqMhz >= 5955 && freqMhz <= 7115 && (freqMhz - 5950) % 5 === 0) {
    return (freqMhz - 5950) / 5;
  }
  return null;
}

export function channelToFreqMhz(channel: number, band: WifiBand): number | null {
  if (band === '2.4ghz') {
    if (channel === 14) return 2484;
    if (channel >= 1 && channel <= 13) return 2407 + channel * 5;
  } else if (band === '5ghz') {
    if (channel >= 7 && channel <= 177) return 5000 + channel * 5;
  } else if (band === '6ghz') {
    if (channel === 2) return 5935;
    if (channel >= 1 && channel <= 233) return 5950 + channel * 5;
  } else {
    if (channel === 14) return 2484;
    if (channel >= 1 && channel <= 13) return 2407 + channel * 5;
    if (channel >= 32 && channel <= 177) return 5000 + channel * 5;
  }
  return null;
}

export function classifySignal(rssi?: number | null, pct?: number | null): WifiSignalQuality {
  if (rssi != null) {
    if (rssi >= -55) return 'excellent';
    if (rssi >= -67) return 'good';
    if (rssi >= -75) return 'fair';
    if (rssi >= -85) return 'weak';
    return 'very_weak';
  }
  if (pct != null) {
    if (pct >= 80) return 'excellent';
    if (pct >= 60) return 'good';
    if (pct >= 40) return 'fair';
    if (pct >= 20) return 'weak';
    return 'very_weak';
  }
  return 'unknown';
}

export function classifySecurity(raw?: string | null): WifiSecurity {
  const up = (raw || '').trim().toUpperCase();
  if (!up || up === '--' || up === 'NONE' || up === 'OPEN') return 'open';
  if (up.includes('802.1X') || up.includes('EAP') || up.includes('ENTERPRISE') || up.includes('MGT')) {
    return 'enterprise';
  }
  const has3 = up.includes('WPA3') || up.includes('SAE');
  const has2 = up.includes('WPA2') || up.includes('RSN');
  const has1 = up.includes('WPA1') || (up.includes('WPA') && !has2 && !has3);
  if (has3 && has2) return 'wpa2_wpa3';
  if (has3) return 'wpa3';
  if (has2) return 'wpa2';
  if (has1) return 'wpa';
  if (up.includes('WEP')) return 'wep';
  return 'unknown';
}

const SECURITY_EXPLANATIONS: Record<WifiSecurity, { severity: string; explanation: string }> = {
  wpa3: {
    severity: 'ok',
    explanation: 'WPA3 uses Simultaneous Authentication of Equals (SAE) and protected management frames.',
  },
  wpa2_wpa3: {
    severity: 'ok',
    explanation: 'Transition mode advertising both WPA2 (PSK) and WPA3 (SAE) for backward compatibility.',
  },
  wpa2: {
    severity: 'ok',
    explanation: 'WPA2 typically uses AES-CCMP encryption for personal or enterprise networks.',
  },
  enterprise: {
    severity: 'ok',
    explanation: 'IEEE 802.1X / EAP authentication using centralized identity credentials (RADIUS).',
  },
  wpa: {
    severity: 'caution',
    explanation: 'Legacy WPA (TKIP/RC4) is an older Wi-Fi security generation largely replaced by WPA2-AES and WPA3.',
  },
  wep: {
    severity: 'warning',
    explanation: 'Legacy Wired Equivalent Privacy (WEP) uses deprecated RC4 framing and is superseded by WPA2/WPA3.',
  },
  open: {
    severity: 'warning',
    explanation: 'No link-layer encryption is advertised by this SSID; application traffic should rely on TLS/HTTPS.',
  },
  unknown: {
    severity: 'caution',
    explanation: 'The operating system or driver did not expose complete authentication/cipher details for this network.',
  },
};

export function buildSecurityGuide() {
  const order: WifiSecurity[] = ['wpa3', 'wpa2_wpa3', 'wpa2', 'enterprise', 'wpa', 'wep', 'open', 'unknown'];
  return order.map((sec) => ({
    security: sec,
    label: SEC_LABELS[sec],
    severity: SECURITY_EXPLANATIONS[sec].severity,
    explanation: SECURITY_EXPLANATIONS[sec].explanation,
  }));
}

export function splitNmcliTerseLine(line: string): string[] {
  const fields: string[] = [];
  let cur = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && i + 1 < line.length) {
      cur += line[i + 1];
      i++;
    } else if (ch === ':') {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

export function channelsOverlap24Ghz(
  chA: number,
  widthA: number | null,
  chB: number,
  widthB: number | null
): boolean {
  const ha = (widthA ?? 20) >= 40 ? 4 : 2;
  const hb = (widthB ?? 20) >= 40 ? 4 : 2;
  const fa = chA === 14 ? 2484 : 2407 + chA * 5;
  const fb = chB === 14 ? 2484 : 2407 + chB * 5;
  return Math.abs(fa - fb) < (ha + hb) * 5 + 2;
}

function runCmd(bin: string, args: string[], timeoutMs = 6000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
      });
    });
  });
}

function resolveHistoryFile(): string {
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || process.env.LOCALAPPDATA || os.tmpdir();
    return path.join(base, 'sysmon-pro', 'wifi_history.json');
  }
  const base = process.env.XDG_DATA_HOME || path.join(os.homedir() || os.tmpdir(), '.local', 'share');
  return path.join(base, 'sysmon-pro', 'wifi_history.json');
}

interface PersistedRecord {
  id: string;
  ssid: string;
  hiddenSsid: boolean;
  bssid: string | null;
  signalPercent: number | null;
  rssiDbm: number | null;
  frequencyMhz: number | null;
  channel: number | null;
  band: WifiBand;
  security: WifiSecurity;
  securityLabel: string;
  firstSeenMs: number;
  lastSeenMs: number;
  observationCount: number;
  vendor: string;
  samples: Array<{ timestampMs: number; signalPercent: number | null; rssiDbm: number | null }>;
}

export class HostWifiMonitor {
  private selectedInterface: string | null = null;
  private scanning = false;
  private stopRequested = false;
  private lastScanStartedMs: number | null = null;
  private lastScanCompletedMs: number | null = null;
  private autoScanEnabled = false;
  private autoScanIntervalSecs = 30;
  private lastError: any = null;
  private warning: string | null = null;
  private networks: any[] = [];
  private signalSamples: any[] = [];
  private retentionDays = 7;
  private historyRecords = new Map<string, PersistedRecord>();
  private currentlyObservedIds = new Set<string>();
  private historyPath = resolveHistoryFile();

  constructor() {
    this.loadHistory();
  }

  private loadHistory() {
    try {
      if (fs.existsSync(this.historyPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf-8'));
        if (typeof parsed.retentionDays === 'number') {
          this.retentionDays = Math.max(1, Math.min(30, parsed.retentionDays));
        }
        for (const rec of parsed.entries || []) {
          if (rec?.id) this.historyRecords.set(rec.id, rec);
        }
      }
    } catch {
      // ignore corrupted history file
    }
  }

  private saveHistory() {
    try {
      fs.mkdirSync(path.dirname(this.historyPath), { recursive: true });
      const entries = Array.from(this.historyRecords.values())
        .sort((a, b) => b.lastSeenMs - a.lastSeenMs)
        .slice(0, 500);
      fs.writeFileSync(
        this.historyPath,
        JSON.stringify({ retentionDays: this.retentionDays, entries }),
        'utf-8'
      );
    } catch {
      // ignore disk write failures in restricted containers
    }
  }

  private pruneHistory(nowMs: number) {
    const cutoff = nowMs - this.retentionDays * 24 * 3600 * 1000;
    for (const [id, rec] of this.historyRecords.entries()) {
      if (rec.lastSeenMs < cutoff) {
        this.historyRecords.delete(id);
      } else {
        rec.samples = (rec.samples || []).filter((s) => s.timestampMs >= cutoff);
      }
    }
  }

  async getCapabilities(): Promise<any> {
    const platform = os.platform();
    if (platform === 'linux') {
      return this.probeLinuxCapabilities();
    }
    if (platform === 'win32') {
      return this.probeWindowsCapabilities();
    }
    return {
      status: 'unsupported_api',
      statusLabel: 'Unsupported Platform',
      supported: false,
      canScan: false,
      radioEnabled: null,
      networkManagerAvailable: null,
      iwAvailable: null,
      wlanApiAvailable: false,
      backend: 'Unsupported OS',
      limitationReason: 'Native Wi-Fi analyzer supports Linux and Windows hosts.',
      setupInstructions: [],
      interfaces: [],
    };
  }

  private async probeLinuxCapabilities(): Promise<any> {
    const [nmStatus, nmRadio, iwDev] = await Promise.all([
      runCmd('nmcli', ['-t', '-e', 'yes', '-f', 'DEVICE,TYPE,STATE,CONNECTION', 'device', 'status'], 2500),
      runCmd('nmcli', ['radio', 'wifi'], 2000),
      runCmd('iw', ['dev'], 2500),
    ]);

    const nmAvailable = nmStatus.ok || !nmStatus.stderr.includes('ENOENT');
    const iwAvailable = iwDev.ok;
    const radioStr = nmRadio.stdout.trim().toLowerCase();
    let radioEnabled: boolean | null =
      radioStr === 'enabled' ? true : radioStr === 'disabled' ? false : null;

    const ifacesMap = new Map<string, any>();

    try {
      const entries = fs.readdirSync('/sys/class/net');
      for (const name of entries) {
        const base = path.join('/sys/class/net', name);
        if (fs.existsSync(path.join(base, 'wireless')) || fs.existsSync(path.join(base, 'phy80211'))) {
          let oper = 'unknown';
          try {
            oper = fs.readFileSync(path.join(base, 'operstate'), 'utf-8').trim();
          } catch {}
          ifacesMap.set(name, {
            name,
            displayName: name,
            mac: null,
            driver: null,
            isUp: oper === 'up',
            radioEnabled,
            connected: false,
            supportsScan: nmAvailable || iwAvailable,
            supports6ghz: null,
            backend: nmAvailable ? 'NetworkManager (nmcli) + iw' : 'Linux nl80211 (iw)',
            stateLabel: oper,
          });
        }
      }
    } catch {
      // /sys/class/net may not exist in sandbox containers
    }

    if (nmStatus.ok) {
      for (const line of nmStatus.stdout.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const cols = splitNmcliTerseLine(line);
        if (cols.length >= 4 && cols[1].toLowerCase() === 'wifi') {
          const name = cols[0].trim();
          const state = cols[2].trim();
          const connected = state.toLowerCase() === 'connected';
          ifacesMap.set(name, {
            name,
            displayName: name,
            mac: null,
            driver: null,
            isUp: connected || state !== 'unavailable',
            radioEnabled,
            connected,
            supportsScan: radioEnabled !== false,
            supports6ghz: null,
            backend: 'NetworkManager (nmcli)',
            stateLabel: state,
          });
        }
      }
    }

    if (iwDev.ok) {
      for (const line of iwDev.stdout.split(/\r?\n/)) {
        const t = line.trim();
        if (t.startsWith('Interface ')) {
          const name = t.slice('Interface '.length).trim();
          if (name && !ifacesMap.has(name)) {
            ifacesMap.set(name, {
              name,
              displayName: name,
              mac: null,
              driver: null,
              isUp: true,
              radioEnabled,
              connected: false,
              supportsScan: true,
              supports6ghz: null,
              backend: 'nl80211 (iw)',
              stateLabel: 'ready',
            });
          }
        }
      }
    }

    const interfaces = Array.from(ifacesMap.values());
    if (!this.selectedInterface && interfaces.length > 0) {
      this.selectedInterface = (interfaces.find((i) => i.connected) || interfaces[0]).name;
    }

    if (interfaces.length === 0) {
      return {
        status: 'no_wireless_adapter',
        statusLabel: 'No Wireless Adapter Detected',
        supported: false,
        canScan: false,
        radioEnabled,
        networkManagerAvailable: nmAvailable,
        iwAvailable,
        wlanApiAvailable: null,
        backend: nmAvailable ? 'NetworkManager (nmcli)' : iwAvailable ? 'iw' : 'Linux sysfs/procfs',
        limitationReason: 'No IEEE 802.11 wireless adapter was found on this Linux host.',
        setupInstructions: [
          'Verify a Wi-Fi adapter is connected and recognized by the kernel (`iw dev` or `/sys/class/net`).',
        ],
        interfaces: [],
      };
    }

    if (radioEnabled === false) {
      return {
        status: 'wifi_disabled',
        statusLabel: 'Wi-Fi Radio Disabled',
        supported: true,
        canScan: false,
        radioEnabled: false,
        networkManagerAvailable: nmAvailable,
        iwAvailable,
        wlanApiAvailable: null,
        backend: 'NetworkManager (nmcli)',
        limitationReason: 'The wireless radio is currently disabled.',
        setupInstructions: ['Enable Wi-Fi via desktop network settings or `nmcli radio wifi on`.'],
        interfaces,
      };
    }

    return {
      status: 'wifi_supported',
      statusLabel: interfaces.some((i) => i.connected) ? 'Wi-Fi Ready (Connected)' : 'Wi-Fi Ready (Disconnected)',
      supported: true,
      canScan: interfaces.some((i) => i.supportsScan),
      radioEnabled,
      networkManagerAvailable: nmAvailable,
      iwAvailable,
      wlanApiAvailable: null,
      backend: nmAvailable ? 'NetworkManager (nmcli) + iw' : 'Linux nl80211 (iw)',
      limitationReason: null,
      setupInstructions: [],
      interfaces,
    };
  }

  private async probeWindowsCapabilities(): Promise<any> {
    const out = await runCmd('netsh', ['wlan', 'show', 'interfaces'], 3500);
    if (!out.ok || out.stdout.includes('no wireless interface')) {
      const stopped = out.stderr.toLowerCase().includes('wlansvc') || out.stdout.toLowerCase().includes('not running');
      return {
        status: stopped ? 'wlan_autoconfig_unavailable' : 'no_wireless_adapter',
        statusLabel: stopped ? 'WLAN AutoConfig Service Stopped' : 'No Wireless Adapter Detected',
        supported: false,
        canScan: false,
        radioEnabled: null,
        networkManagerAvailable: null,
        iwAvailable: null,
        wlanApiAvailable: !stopped,
        backend: 'Windows WLAN (netsh / wlanapi)',
        limitationReason: stopped
          ? 'Windows WLAN AutoConfig service (Wlansvc) is not running.'
          : 'No wireless network interface was detected on this Windows host.',
        setupInstructions: [],
        interfaces: [],
      };
    }
    const nameMatch = out.stdout.match(/^\s*Name\s*:\s*(.+)$/m);
    const stateMatch = out.stdout.match(/^\s*State\s*:\s*(.+)$/m);
    const name = nameMatch ? nameMatch[1].trim() : 'Wi-Fi';
    const state = stateMatch ? stateMatch[1].trim() : 'connected';
    const connected = state.toLowerCase() === 'connected';
    if (!this.selectedInterface) this.selectedInterface = name;
    return {
      status: 'wifi_supported',
      statusLabel: connected ? 'Wi-Fi Ready (Connected)' : 'Wi-Fi Ready (Disconnected)',
      supported: true,
      canScan: true,
      radioEnabled: true,
      networkManagerAvailable: null,
      iwAvailable: null,
      wlanApiAvailable: true,
      backend: 'Windows WLAN (netsh)',
      limitationReason: null,
      setupInstructions: [],
      interfaces: [
        {
          name,
          displayName: name,
          mac: null,
          driver: null,
          isUp: true,
          radioEnabled: true,
          connected,
          supportsScan: true,
          supports6ghz: null,
          backend: 'Windows WLAN',
          stateLabel: state,
        },
      ],
    };
  }

  setInterface(iface?: string | null) {
    this.selectedInterface = iface && iface.trim() ? iface.trim() : null;
  }

  async getConnection(ifaceOverride?: string): Promise<any> {
    const nowMs = Date.now();
    const caps = await this.getCapabilities();
    const target =
      (ifaceOverride && ifaceOverride.trim()) ||
      this.selectedInterface ||
      caps.interfaces?.[0]?.name ||
      'Unavailable';

    const netIfaces = await hostNetworkMonitor.collectInterfaces().catch(() => ({ interfaces: [] as any[] }));
    const matchingNet = netIfaces.interfaces.find(
      (i: any) => i.name.toLowerCase() === target.toLowerCase() || (i.displayName || '').toLowerCase() === target.toLowerCase()
    );

    const baseDisconnected = {
      interfaceName: target,
      connected: false,
      statusLabel: caps.interfaces?.length ? 'Disconnected' : caps.statusLabel,
      ssid: null,
      hiddenSsid: false,
      bssid: null,
      signalPercent: null,
      signalQuality: 'unknown',
      signalQualityLabel: 'Unknown',
      rssiDbm: null,
      signalScaleNote:
        'Signal percentage uses the reporting OS/driver scale and may vary by adapter; RSSI (dBm) is shown directly when available.',
      frequencyMhz: null,
      band: 'unknown',
      bandLabel: 'Unknown',
      channel: null,
      channelWidthMhz: null,
      standard: 'unknown',
      standardLabel: 'Unavailable',
      security: 'unknown',
      securityLabel: 'Unknown',
      authMethod: null,
      linkSpeedMbps: null,
      rxRateMbps: null,
      txRateMbps: null,
      ipv4: matchingNet?.ip4 || null,
      ipv6: matchingNet?.ip6 || null,
      gateway: matchingNet?.gateway || null,
      dnsServers: matchingNet?.dnsServers || [],
      vendor: 'Unknown vendor',
      vendorIsKnown: false,
      macRandomizedOrLocal: false,
      timestampMs: nowMs,
    };

    if (!caps.supported || !caps.interfaces?.length) {
      return baseDisconnected;
    }

    if (os.platform() === 'linux') {
      const [iwOut, nmOut] = await Promise.all([
        runCmd('iw', ['dev', target, 'link'], 2500),
        runCmd(
          'nmcli',
          ['-t', '-e', 'yes', '-f', 'IN-USE,BSSID,SSID,CHAN,FREQ,RATE,SIGNAL,SECURITY', 'device', 'wifi', 'list', '--rescan', 'no', 'ifname', target],
          2500
        ),
      ]);
      const nmNets = nmOut.ok ? this.parseNmcliList(nmOut.stdout, target, nowMs) : [];
      const activeNm = nmNets.find((n) => n.connected);
      const iwConnected = iwOut.ok && !iwOut.stdout.includes('Not connected') && iwOut.stdout.includes('Connected to ');

      if (!iwConnected && !activeNm) {
        return baseDisconnected;
      }

      const bssidMatch = iwOut.stdout.match(/Connected to\s+([0-9a-fA-F:]{17})/);
      const ssidMatch = iwOut.stdout.match(/^\s*SSID:\s*(.+)$/m);
      const freqMatch = iwOut.stdout.match(/^\s*freq:\s*(\d+)/m);
      const sigMatch = iwOut.stdout.match(/^\s*signal:\s*(-?\d+(?:\.\d+)?)/m);
      const bssid = normalizeBssid(bssidMatch?.[1] || activeNm?.bssid);
      const freqMhz = freqMatch ? Number(freqMatch[1]) : activeNm?.frequencyMhz ?? null;
      const band = frequencyToBand(freqMhz);
      const channel = activeNm?.channel ?? frequencyToChannel(freqMhz);
      const rssiDbm = sigMatch ? Math.round(Number(sigMatch[1])) : null;
      const signalPercent = activeNm?.signalPercent ?? (rssiDbm != null ? Math.max(0, Math.min(100, 2 * (rssiDbm + 100))) : null);
      const qual = classifySignal(rssiDbm, signalPercent);
      const vend = resolveVendor(bssid);

      const conn = {
        ...baseDisconnected,
        connected: true,
        statusLabel: 'Connected',
        ssid: ssidMatch?.[1]?.trim() || activeNm?.ssid || null,
        hiddenSsid: activeNm?.hiddenSsid ?? false,
        bssid,
        signalPercent,
        signalQuality: qual,
        signalQualityLabel: QUALITY_LABELS[qual],
        rssiDbm,
        frequencyMhz: freqMhz,
        band,
        bandLabel: BAND_LABELS[band],
        channel,
        security: activeNm?.security || 'unknown',
        securityLabel: SEC_LABELS[(activeNm?.security || 'unknown') as WifiSecurity],
        authMethod: activeNm?.authMethod || null,
        linkSpeedMbps: activeNm?.maxRateMbps || null,
        vendor: vend.vendor,
        vendorIsKnown: vend.vendorIsKnown,
        macRandomizedOrLocal: vend.macRandomizedOrLocal,
      };
      this.recordSignalSample(conn);
      return conn;
    }

    if (os.platform() === 'win32') {
      const out = await runCmd('netsh', ['wlan', 'show', 'interfaces'], 3000);
      if (!out.ok || !/State\s*:\s*connected/i.test(out.stdout)) {
        return baseDisconnected;
      }
      const getField = (re: RegExp) => out.stdout.match(re)?.[1]?.trim() || null;
      const ssid = getField(/^\s*SSID\s*:\s*(.+)$/m);
      const bssid = normalizeBssid(getField(/^\s*BSSID\s*:\s*(.+)$/m) || getField(/^\s*AP BSSID\s*:\s*(.+)$/m));
      const chanStr = getField(/^\s*Channel\s*:\s*(\d+)/m);
      const channel = chanStr ? Number(chanStr) : null;
      const bandRaw = (getField(/^\s*Band\s*:\s*(.+)$/m) || '').toLowerCase();
      const band: WifiBand = bandRaw.includes('6') ? '6ghz' : bandRaw.includes('5') ? '5ghz' : bandRaw.includes('2.4') ? '2.4ghz' : 'unknown';
      const freqMhz = channel != null ? channelToFreqMhz(channel, band) : null;
      const sigStr = getField(/^\s*Signal\s*:\s*(\d+)%/m);
      const signalPercent = sigStr ? Number(sigStr) : null;
      const qual = classifySignal(null, signalPercent);
      const sec = classifySecurity(getField(/^\s*Authentication\s*:\s*(.+)$/m));
      const vend = resolveVendor(bssid);
      const conn = {
        ...baseDisconnected,
        connected: true,
        statusLabel: 'Connected',
        ssid,
        bssid,
        signalPercent,
        signalQuality: qual,
        signalQualityLabel: QUALITY_LABELS[qual],
        frequencyMhz: freqMhz,
        band: freqMhz ? frequencyToBand(freqMhz) : band,
        bandLabel: BAND_LABELS[freqMhz ? frequencyToBand(freqMhz) : band],
        channel,
        security: sec,
        securityLabel: SEC_LABELS[sec],
        linkSpeedMbps: Number(getField(/^\s*Transmit rate \(Mbps\)\s*:\s*(\d+)/m)) || null,
        vendor: vend.vendor,
        vendorIsKnown: vend.vendorIsKnown,
        macRandomizedOrLocal: vend.macRandomizedOrLocal,
      };
      this.recordSignalSample(conn);
      return conn;
    }

    return baseDisconnected;
  }

  private recordSignalSample(conn: any) {
    if (!conn.connected || (conn.rssiDbm == null && conn.signalPercent == null)) return;
    const prev = this.signalSamples[this.signalSamples.length - 1];
    if (prev && conn.timestampMs - prev.timestampMs < 900) return;
    const d = new Date(conn.timestampMs);
    this.signalSamples.push({
      timestampMs: conn.timestampMs,
      timeLabel: d.toTimeString().slice(0, 8),
      ssid: conn.ssid,
      bssid: conn.bssid,
      rssiDbm: conn.rssiDbm,
      signalPercent: conn.signalPercent,
      signalQuality: conn.signalQuality,
      linkSpeedMbps: conn.linkSpeedMbps,
      frequencyMhz: conn.frequencyMhz,
      channel: conn.channel,
    });
    if (this.signalSamples.length > 3600) {
      this.signalSamples.shift();
    }
  }

  getScanStatus() {
    return {
      scanning: this.scanning,
      status: this.lastError?.code || 'wifi_supported',
      statusLabel: this.lastError ? this.lastError.message : `Idle (${this.networks.length} APs cached)`,
      activeInterface: this.selectedInterface,
      lastScanStartedMs: this.lastScanStartedMs,
      lastScanCompletedMs: this.lastScanCompletedMs,
      networkCount: this.networks.length,
      autoScanEnabled: this.autoScanEnabled,
      autoScanIntervalSecs: this.autoScanIntervalSecs,
      canStopScan: this.scanning,
      lastError: this.lastError,
      warning: this.warning,
    };
  }

  setAutoScanConfig(enabled: boolean, intervalSecs?: number) {
    this.autoScanEnabled = Boolean(enabled);
    if (typeof intervalSecs === 'number' && Number.isFinite(intervalSecs)) {
      this.autoScanIntervalSecs = Math.max(15, Math.min(300, Math.round(intervalSecs)));
    }
    return this.getScanStatus();
  }

  stopScan() {
    if (this.scanning) {
      this.stopRequested = true;
      this.scanning = false;
    }
    this.autoScanEnabled = false;
    return this.getScanStatus();
  }

  async scanNetworks(ifaceOverride?: string, forceRescan = true): Promise<any> {
    const nowMs = Date.now();
    const caps = await this.getCapabilities();
    const target = (ifaceOverride && ifaceOverride.trim()) || this.selectedInterface || caps.interfaces?.[0]?.name;

    if (!caps.supported || !target) {
      this.lastError = {
        code: caps.status || 'no_wireless_adapter',
        message: caps.limitationReason || 'No wireless adapter available for scanning.',
        remediation: caps.setupInstructions?.[0] || null,
        timestampMs: nowMs,
      };
      return { status: this.getScanStatus(), networks: this.networks, timestampMs: nowMs };
    }

    if (caps.radioEnabled === false) {
      this.lastError = {
        code: 'wifi_disabled',
        message: 'Wi-Fi radio is disabled.',
        remediation: 'Turn on Wi-Fi in OS network settings.',
        timestampMs: nowMs,
      };
      return { status: this.getScanStatus(), networks: this.networks, timestampMs: nowMs };
    }

    this.selectedInterface = target;
    this.scanning = true;
    this.stopRequested = false;
    this.lastScanStartedMs = nowMs;
    this.lastError = null;
    this.warning = null;

    try {
      if (os.platform() === 'linux') {
        if (forceRescan) {
          await runCmd('nmcli', ['device', 'wifi', 'rescan', 'ifname', target], 5000);
        }
        const list = await runCmd(
          'nmcli',
          ['-t', '-e', 'yes', '-f', 'IN-USE,BSSID,SSID,CHAN,FREQ,RATE,SIGNAL,SECURITY', 'device', 'wifi', 'list', '--rescan', 'no', 'ifname', target],
          4000
        );
        if (list.ok) {
          this.networks = this.deduplicateNetworks(this.parseNmcliList(list.stdout, target, nowMs));
        } else {
          const iwScan = await runCmd('iw', ['dev', target, forceRescan ? 'scan' : 'scan', ...(forceRescan ? [] : ['dump'])], 5000);
          if (!iwScan.ok) {
            throw new Error(iwScan.stderr.trim() || list.stderr.trim() || 'Linux Wi-Fi scan failed');
          }
          this.networks = [];
        }
      } else if (os.platform() === 'win32') {
        const netsh = await runCmd('netsh', ['wlan', 'show', 'networks', 'mode=bssid'], 5000);
        if (!netsh.ok) throw new Error(netsh.stderr.trim() || 'Windows Wi-Fi scan failed');
        this.networks = this.deduplicateNetworks(this.parseWindowsNetsh(netsh.stdout, target, nowMs));
      }

      if (!this.stopRequested) {
        this.lastScanCompletedMs = nowMs;
        this.recordHistoryScan(this.networks, nowMs);
      }
    } catch (err: any) {
      this.lastError = {
        code: 'scan_unavailable',
        message: err?.message || 'Wi-Fi scan failed',
        remediation: null,
        timestampMs: nowMs,
      };
    } finally {
      this.scanning = false;
    }

    return {
      status: this.getScanStatus(),
      networks: this.networks,
      timestampMs: nowMs,
    };
  }

  private parseNmcliList(output: string, iface: string, nowMs: number): any[] {
    const res: any[] = [];
    for (const raw of output.split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const cols = splitNmcliTerseLine(raw);
      if (cols.length < 8) continue;
      const inUse = cols[0].trim() === '*';
      const bssid = normalizeBssid(cols[1].trim());
      const rawSsid = cols[2].trim();
      const hiddenSsid = !rawSsid || rawSsid === '--';
      const ssid = hiddenSsid ? 'Hidden Network' : rawSsid;
      const chParsed = parseInt(cols[3], 10);
      const chan = Number.isFinite(chParsed) && chParsed > 0 ? chParsed : null;
      const fParsed = parseInt(cols[4], 10);
      const freqMhz = Number.isFinite(fParsed) && fParsed >= 2400 ? fParsed : chan ? channelToFreqMhz(chan, chan <= 14 ? '2.4ghz' : '5ghz') : null;
      const band = frequencyToBand(freqMhz);
      const rate = parseInt(cols[5], 10);
      const sig = parseInt(cols[6], 10);
      const signalPercent = Number.isFinite(sig) ? Math.max(0, Math.min(100, sig)) : null;
      const secRaw = cols[7].trim();
      const security = classifySecurity(secRaw);
      const quality = classifySignal(null, signalPercent);
      const vend = resolveVendor(bssid);
      const id = bssid || `${iface}:${ssid}:${freqMhz ?? chan ?? 0}`;
      res.push({
        id,
        ssid,
        hiddenSsid,
        bssid,
        signalPercent,
        signalQuality: quality,
        signalQualityLabel: QUALITY_LABELS[quality],
        rssiDbm: null,
        frequencyMhz: freqMhz,
        channel: chan ?? frequencyToChannel(freqMhz),
        channelWidthMhz: null,
        band,
        bandLabel: BAND_LABELS[band],
        security,
        securityLabel: SEC_LABELS[security],
        securityRaw: secRaw || null,
        authMethod: null,
        standard: 'unknown',
        standardLabel: 'Unavailable',
        maxRateMbps: Number.isFinite(rate) && rate > 0 ? rate : null,
        interfaceName: iface,
        connected: inUse,
        currentlyObserved: true,
        firstSeenMs: nowMs,
        lastSeenMs: nowMs,
        vendor: vend.vendor,
        vendorIsKnown: vend.vendorIsKnown,
        macRandomizedOrLocal: vend.macRandomizedOrLocal,
      });
    }
    return res;
  }

  private parseWindowsNetsh(output: string, iface: string, nowMs: number): any[] {
    const out: any[] = [];
    let curSsid = '';
    let curSec = 'unknown' as WifiSecurity;
    let curSecRaw = '';
    for (const rawLine of output.split(/\r?\n/)) {
      const line = rawLine.trim();
      const ssidMatch = line.match(/^SSID\s+\d+\s*:\s*(.*)$/i);
      if (ssidMatch) {
        curSsid = ssidMatch[1].trim();
        continue;
      }
      const authMatch = line.match(/^Authentication\s*:\s*(.+)$/i);
      if (authMatch) {
        curSecRaw = authMatch[1].trim();
        curSec = classifySecurity(curSecRaw);
        continue;
      }
      const bssidMatch = line.match(/^BSSID\s+\d+\s*:\s*([0-9a-fA-F:]{17})$/i);
      if (bssidMatch) {
        const bssid = normalizeBssid(bssidMatch[1])!;
        const hiddenSsid = !curSsid;
        const ssid = hiddenSsid ? 'Hidden Network' : curSsid;
        const vend = resolveVendor(bssid);
        out.push({
          id: bssid,
          ssid,
          hiddenSsid,
          bssid,
          signalPercent: null,
          signalQuality: 'unknown',
          signalQualityLabel: 'Unknown',
          rssiDbm: null,
          frequencyMhz: null,
          channel: null,
          channelWidthMhz: null,
          band: 'unknown',
          bandLabel: 'Unknown',
          security: curSec,
          securityLabel: SEC_LABELS[curSec],
          securityRaw: curSecRaw || null,
          authMethod: null,
          standard: 'unknown',
          standardLabel: 'Unavailable',
          maxRateMbps: null,
          interfaceName: iface,
          connected: false,
          currentlyObserved: true,
          firstSeenMs: nowMs,
          lastSeenMs: nowMs,
          vendor: vend.vendor,
          vendorIsKnown: vend.vendorIsKnown,
          macRandomizedOrLocal: vend.macRandomizedOrLocal,
        });
        continue;
      }
      const last = out[out.length - 1];
      if (!last) continue;
      const sigM = line.match(/^Signal\s*:\s*(\d+)%/i);
      if (sigM) {
        last.signalPercent = Math.min(100, Number(sigM[1]));
        last.signalQuality = classifySignal(null, last.signalPercent);
        last.signalQualityLabel = QUALITY_LABELS[last.signalQuality as WifiSignalQuality];
      }
      const chM = line.match(/^Channel\s*:\s*(\d+)/i);
      if (chM) {
        last.channel = Number(chM[1]);
        const bandGuess: WifiBand = last.channel <= 14 ? '2.4ghz' : '5ghz';
        last.frequencyMhz = channelToFreqMhz(last.channel, bandGuess);
        last.band = frequencyToBand(last.frequencyMhz);
        last.bandLabel = BAND_LABELS[last.band as WifiBand];
      }
    }
    return out;
  }

  private deduplicateNetworks(list: any[]): any[] {
    const map = new Map<string, any>();
    for (const item of list) {
      const key = item.bssid || item.id;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, item);
      } else {
        existing.connected = existing.connected || item.connected;
        if ((item.signalPercent ?? -1) > (existing.signalPercent ?? -1)) {
          existing.signalPercent = item.signalPercent;
          existing.signalQuality = item.signalQuality;
          existing.signalQualityLabel = item.signalQualityLabel;
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => Number(b.connected) - Number(a.connected) || (b.signalPercent ?? -1) - (a.signalPercent ?? -1)
    );
  }

  private recordHistoryScan(networks: any[], nowMs: number) {
    this.currentlyObservedIds.clear();
    for (const net of networks) {
      this.currentlyObservedIds.add(net.id);
      const existing = this.historyRecords.get(net.id);
      if (!existing) {
        this.historyRecords.set(net.id, {
          id: net.id,
          ssid: net.ssid,
          hiddenSsid: net.hiddenSsid,
          bssid: net.bssid,
          signalPercent: net.signalPercent,
          rssiDbm: net.rssiDbm,
          frequencyMhz: net.frequencyMhz,
          channel: net.channel,
          band: net.band,
          security: net.security,
          securityLabel: net.securityLabel,
          firstSeenMs: nowMs,
          lastSeenMs: nowMs,
          observationCount: 1,
          vendor: net.vendor,
          samples:
            net.signalPercent != null || net.rssiDbm != null
              ? [{ timestampMs: nowMs, signalPercent: net.signalPercent, rssiDbm: net.rssiDbm }]
              : [],
        });
      } else {
        existing.ssid = net.ssid;
        existing.lastSeenMs = nowMs;
        existing.observationCount += 1;
        existing.signalPercent = net.signalPercent ?? existing.signalPercent;
        existing.rssiDbm = net.rssiDbm ?? existing.rssiDbm;
        if (net.signalPercent != null || net.rssiDbm != null) {
          existing.samples.push({ timestampMs: nowMs, signalPercent: net.signalPercent, rssiDbm: net.rssiDbm });
          if (existing.samples.length > 120) existing.samples.shift();
        }
      }
    }
    this.pruneHistory(nowMs);
    this.saveHistory();
  }

  getNetworks() {
    return this.networks;
  }

  getNetworkDetails(id: string) {
    const net = this.networks.find((n) => n.id.toLowerCase() === id.toLowerCase() || (n.bssid || '').toLowerCase() === id.toLowerCase());
    if (!net) return null;
    const hist = this.historyRecords.get(net.id);
    const secInfo = SECURITY_EXPLANATIONS[net.security as WifiSecurity] || SECURITY_EXPLANATIONS.unknown;
    return {
      network: net,
      securityDescription: secInfo.explanation,
      securitySeverity: secInfo.severity,
      vendor: net.vendor,
      vendorIsKnown: net.vendorIsKnown,
      macRandomizedOrLocal: net.macRandomizedOrLocal,
      identityDisclaimer:
        "Vendor attribution is derived strictly from a local IEEE OUI prefix registry matching the BSSID's first 3 octets. Some routers, hotspots, and mesh nodes use randomized or locally administered MACs; vendor identification is an indicator rather than guaranteed hardware identity.",
      signalObservations: hist?.samples || [],
      observationCount: hist?.observationCount || 1,
      channelOverlapNote:
        net.band === '2.4ghz' && net.channel != null
          ? [1, 6, 11, 14].includes(net.channel)
            ? `Channel ${net.channel} is one of the canonical non-overlapping 2.4 GHz channels (assuming 20 MHz width).`
            : `Channel ${net.channel} in 2.4 GHz partially overlaps adjacent channels.`
          : null,
    };
  }

  async getSignalHistory(rangeSecs = 300) {
    const conn = await this.getConnection();
    const nowMs = Date.now();
    const clamped = Math.max(60, Math.min(3600, rangeSecs));
    const cutoff = nowMs - clamped * 1000;
    const points = this.signalSamples.filter((s) => s.timestampMs >= cutoff);
    const rssiVals = points.map((p) => p.rssiDbm).filter((v): v is number => v != null);
    const pctVals = points.map((p) => p.signalPercent).filter((v): v is number => v != null);
    return {
      interfaceName: conn.interfaceName,
      rangeSecs: clamped,
      points,
      current: points[points.length - 1] || null,
      minRssiDbm: rssiVals.length ? Math.min(...rssiVals) : null,
      maxRssiDbm: rssiVals.length ? Math.max(...rssiVals) : null,
      avgRssiDbm: rssiVals.length ? Math.round(rssiVals.reduce((a, b) => a + b, 0) / rssiVals.length) : null,
      avgSignalPercent: pctVals.length ? Math.round(pctVals.reduce((a, b) => a + b, 0) / pctVals.length) : null,
      scaleNote:
        'Signal percentages are reported directly by the OS/adapter driver and may differ across wireless chipsets; RSSI (dBm) is shown directly whenever exposed.',
    };
  }

  getChannelAnalysis() {
    const nowMs = Date.now();
    const observed = this.networks.filter((n) => n.currentlyObserved);
    const buildBand = (band: WifiBand) => {
      const bandNets = observed.filter((n) => n.band === band);
      const map = new Map<number, any[]>();
      for (const n of bandNets) {
        if (n.channel != null) {
          if (!map.has(n.channel)) map.set(n.channel, []);
          map.get(n.channel)!.push(n);
        }
      }
      const channels = Array.from(map.entries()).map(([ch, nets]) => {
        const overlapSet = new Set<number>();
        let overlapCount = 0;
        if (band === '2.4ghz') {
          for (const other of bandNets) {
            if (other.channel != null && other.channel !== ch && channelsOverlap24Ghz(ch, 20, other.channel, other.channelWidthMhz)) {
              overlapCount++;
              overlapSet.add(other.channel);
            }
          }
        }
        const total = nets.length + overlapCount;
        const congestionIndicator =
          nets.length === 0 && overlapCount === 0
            ? 'Clear (no nearby APs observed)'
            : total <= 2
            ? 'Low observed AP density'
            : total <= 5
            ? 'Moderate observed AP density'
            : 'High observed AP density';
        return {
          channel: ch,
          frequencyMhz: nets[0]?.frequencyMhz ?? channelToFreqMhz(ch, band) ?? 0,
          band,
          bandLabel: BAND_LABELS[band],
          nearbyApCount: nets.length,
          overlappingApCount: overlapCount,
          overlappingChannels: Array.from(overlapSet).sort((a, b) => a - b),
          isNonOverlappingCanonical: band !== '2.4ghz' || [1, 6, 11, 14].includes(ch),
          congestionIndicator,
          strongestSignalPercent: Math.max(...nets.map((n) => n.signalPercent ?? -1)) >= 0 ? Math.max(...nets.map((n) => n.signalPercent ?? -1)) : null,
          strongestRssiDbm: null,
          observedWidthsMhz: Array.from(new Set(nets.map((n) => n.channelWidthMhz).filter((w) => w != null))),
          networkIds: nets.map((n) => n.id),
        };
      });
      return channels.sort((a, b) => a.channel - b.channel);
    };

    const channels24ghz = buildBand('2.4ghz');
    for (let ch = 1; ch <= 11; ch++) {
      if (!channels24ghz.some((c) => c.channel === ch)) {
        const bandNets = observed.filter((n) => n.band === '2.4ghz');
        const overlapSet = new Set<number>();
        let overlapCount = 0;
        for (const other of bandNets) {
          if (other.channel != null && channelsOverlap24Ghz(ch, 20, other.channel, other.channelWidthMhz)) {
            overlapCount++;
            overlapSet.add(other.channel);
          }
        }
        channels24ghz.push({
          channel: ch,
          frequencyMhz: channelToFreqMhz(ch, '2.4ghz')!,
          band: '2.4ghz',
          bandLabel: '2.4 GHz',
          nearbyApCount: 0,
          overlappingApCount: overlapCount,
          overlappingChannels: Array.from(overlapSet).sort((a, b) => a - b),
          isNonOverlappingCanonical: [1, 6, 11].includes(ch),
          congestionIndicator: overlapCount === 0 ? 'Clear (no nearby APs observed)' : overlapCount <= 2 ? 'Low observed AP density' : 'Moderate observed AP density',
          strongestSignalPercent: null,
          strongestRssiDbm: null,
          observedWidthsMhz: [],
          networkIds: [],
        });
      }
    }
    channels24ghz.sort((a, b) => a.channel - b.channel);

    const scored = [1, 6, 11].map((ch) => {
      const c = channels24ghz.find((x) => x.channel === ch);
      return { ch, score: (c?.nearbyApCount ?? 0) * 2 + (c?.overlappingApCount ?? 0) };
    });
    const minScore = Math.min(...scored.map((s) => s.score));

    return {
      channels24ghz,
      channels5ghz: buildBand('5ghz'),
      channels6ghz: buildBand('6ghz'),
      unknownFrequencyCount: observed.filter((n) => n.band === 'unknown' || n.channel == null).length,
      recommended24ghzChannels: scored.filter((s) => s.score === minScore).map((s) => s.ch),
      methodologyNote:
        'Channel metrics show nearby AP counts and spectral channel overlap derived from observed scan beacons. A Wi-Fi scan does not measure real-time radio airtime utilization or non-Wi-Fi RF interference.',
      regionalNote:
        '5 GHz DFS channels (52–144), upper 5 GHz channels (149–177), and 6 GHz availability depend on your hardware capabilities and local regulatory domain.',
      timestampMs: nowMs,
    };
  }

  getBandStatistics() {
    const nowMs = Date.now();
    const observed = this.networks.filter((n) => n.currentlyObserved);
    const total = observed.length;
    const bands = (['2.4ghz', '5ghz', '6ghz'] as WifiBand[]).map((band) => {
      const m = observed.filter((n) => n.band === band);
      const pcts = m.map((n) => n.signalPercent).filter((v): v is number => v != null);
      const rssis = m.map((n) => n.rssiDbm).filter((v): v is number => v != null);
      const strongest = [...m].sort((a, b) => (b.signalPercent ?? -1) - (a.signalPercent ?? -1))[0];
      return {
        band,
        bandLabel: BAND_LABELS[band],
        apCount: m.length,
        sharePercent: total > 0 ? Math.round((m.length / total) * 1000) / 10 : 0,
        averageSignalPercent: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null,
        averageRssiDbm: rssis.length ? Math.round((rssis.reduce((a, b) => a + b, 0) / rssis.length) * 10) / 10 : null,
        strongestApSsid: strongest?.ssid || null,
        strongestApBssid: strongest?.bssid || null,
        strongestApSignalPercent: strongest?.signalPercent ?? null,
        strongestApRssiDbm: strongest?.rssiDbm ?? null,
        channelsObserved: Array.from(new Set(m.map((n) => n.channel).filter((c): c is number => c != null))).sort((a, b) => a - b),
      };
    });
    return {
      bands,
      totalNetworks: total,
      unknownBandCount: observed.filter((n) => n.band === 'unknown').length,
      supports6ghz: null,
      note: 'Band classification is derived strictly from operating center frequency (MHz) reported by the OS wireless driver, never inferred from SSID names.',
      timestampMs: nowMs,
    };
  }

  getHistory(period = '7d') {
    const nowMs = Date.now();
    const secs =
      period === '1h' ? 3600 : period === '24h' ? 24 * 3600 : period === '30d' ? 30 * 24 * 3600 : 7 * 24 * 3600;
    const cutoff = nowMs - secs * 1000;
    const entries = Array.from(this.historyRecords.values())
      .filter((r) => r.lastSeenMs >= cutoff)
      .map((r) => ({
        ...r,
        currentlyObserved: this.currentlyObservedIds.has(r.id),
      }))
      .sort((a, b) => Number(b.currentlyObserved) - Number(a.currentlyObserved) || b.lastSeenMs - a.lastSeenMs);
    return {
      period,
      retentionDays: this.retentionDays,
      totalEntries: entries.length,
      currentlyObservedCount: entries.filter((e) => e.currentlyObserved).length,
      entries,
      privacyNote:
        'Wi-Fi observation history is stored locally on this device only. Access point BSSIDs and SSIDs are never transmitted to external services.',
    };
  }

  setRetentionDays(days: number) {
    this.retentionDays = Math.max(1, Math.min(30, Math.round(days)));
    this.pruneHistory(Date.now());
    this.saveHistory();
    return this.retentionDays;
  }

  clearHistory() {
    this.historyRecords.clear();
    this.currentlyObservedIds.clear();
    this.saveHistory();
    return this.getHistory('7d');
  }
}

export const hostWifiMonitor = new HostWifiMonitor();
