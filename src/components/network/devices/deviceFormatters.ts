import { DeviceCategory, DeviceEventType, DeviceStatus, DiscoveryMethod } from '../../../types/devices';

export const CATEGORY_LABELS: Record<DeviceCategory, string> = {
  computer: 'Computer',
  laptop: 'Laptop',
  smartphone: 'Smartphone',
  tablet: 'Tablet',
  router: 'Router / Gateway',
  access_point: 'Access Point',
  printer: 'Printer',
  smart_tv: 'Smart TV / Media',
  iot_device: 'IoT Device',
  server: 'Server / NAS',
  network_equipment: 'Network Equipment',
  unknown: 'Unknown',
};

export const DISCOVERY_METHOD_LABELS: Record<DiscoveryMethod, string> = {
  combined: 'Combined (Neighbor + ARP + ICMP)',
  neighbor_table: 'OS Neighbor / ARP Cache Only',
  arp: 'ARP Sweep + Neighbor Table',
  icmp: 'ICMP Ping Sweep (Local Subnet)',
  tcp_ports: 'Combined + Conservative TCP Ports',
};

export const EVENT_TYPE_LABELS: Record<DeviceEventType, string> = {
  discovered: 'Discovered',
  online: 'Came Online',
  offline: 'Went Offline',
  ip_changed: 'IP Changed',
  mac_changed: 'MAC Changed',
  hostname_changed: 'Hostname Changed',
  flapping: 'Flapping State',
  disappeared: 'Disappeared',
};

export function formatTimestamp(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatShortTime(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatRtt(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  return ms < 1 ? `${ms.toFixed(2)} ms` : `${ms.toFixed(1)} ms`;
}

export function ipv4SortKey(ip: string | null | undefined): number {
  if (!ip) return Number.MAX_SAFE_INTEGER;
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return Number.MAX_SAFE_INTEGER - 1;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

export function statusDotClass(status: DeviceStatus): string {
  switch (status) {
    case 'online':
      return 'bg-emerald-500';
    case 'offline':
      return 'bg-slate-400 dark:bg-slate-500';
    default:
      return 'bg-amber-500';
  }
}

export function statusTextClass(status: DeviceStatus): string {
  switch (status) {
    case 'online':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'offline':
      return 'text-slate-500 dark:text-slate-400';
    default:
      return 'text-amber-600 dark:text-amber-300';
  }
}
