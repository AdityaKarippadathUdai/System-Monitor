export type DiscoveryMethod = 'neighbor_table' | 'arp' | 'icmp' | 'tcp_ports' | 'combined';

export type DeviceCategory =
  | 'computer'
  | 'laptop'
  | 'smartphone'
  | 'tablet'
  | 'router'
  | 'access_point'
  | 'printer'
  | 'smart_tv'
  | 'iot_device'
  | 'server'
  | 'network_equipment'
  | 'unknown';

export type DeviceStatus = 'online' | 'offline' | 'unknown';

export type ConfidenceLevel = 'low' | 'medium' | 'high' | 'user_verified';

export type HostnameSource =
  | 'reverse_dns'
  | 'mdns'
  | 'netbios'
  | 'dhcp'
  | 'os_hosts'
  | 'user_custom'
  | 'none';

export type DeviceEventType =
  | 'discovered'
  | 'online'
  | 'offline'
  | 'ip_changed'
  | 'mac_changed'
  | 'hostname_changed'
  | 'flapping'
  | 'disappeared';

export type TcpPortState = 'open' | 'closed' | 'filtered' | 'unknown';

export type DeviceTimePeriod = '1h' | '24h' | '7d' | '30d' | 'all';

export type DeviceSortField = 'name' | 'ip' | 'last_seen' | 'response_time';

export type DeviceExportScope = 'all' | 'online' | 'unknown' | 'selected';

export interface DeviceDiscoveryInterface {
  name: string;
  displayName: string;
  interfaceType: string;
  isUp: boolean;
  ip4: string | null;
  ip6: string | null;
  subnetMask: string | null;
  cidrPrefix: number | null;
  networkAddress: string | null;
  broadcastAddress: string | null;
  gateway: string | null;
  mac: string | null;
  scanHostLimit: number;
  scannable: boolean;
  unavailableReason: string | null;
}

export interface LocalNetworkInfo {
  interfaceName: string;
  displayName: string;
  interfaceType: string;
  isUp: boolean;
  ipv4Address: string | null;
  ipv6Address: string | null;
  subnetMask: string | null;
  cidrPrefix: number | null;
  networkAddress: string | null;
  gatewayIp: string | null;
  hostCountEstimate: number;
  scanStatusLabel: string;
  lastScanTimestampMs: number | null;
}

export interface DeviceIdentity {
  macAddress: string | null;
  macRandomized: boolean;
  vendor: string;
  vendorPrefix: string | null;
  resolvedHostname: string | null;
  hostnameSource: HostnameSource;
  customName: string | null;
  deviceCategory: DeviceCategory;
  userCategory: DeviceCategory | null;
  effectiveCategory: DeviceCategory;
  operatingSystemHint: string | null;
  identificationConfidence: ConfidenceLevel;
  evidenceNotes: string[];
}

export interface DeviceNetworkInformation {
  ipv4Address: string | null;
  ipv6Address: string | null;
  previousIpv4Addresses: string[];
  macAddress: string | null;
  previousMacAddresses: string[];
  interfaceName: string;
  subnet: string | null;
  isGateway: boolean;
  isLocalHost: boolean;
  discoverySource: string;
  discoverySources: string[];
  reverseDns: string | null;
  mdnsName: string | null;
  netbiosName: string | null;
}

export interface DeviceRttSample {
  timestampMs: number;
  rttMs: number | null;
  reachable: boolean;
  method: string;
}

export interface DeviceAvailability {
  status: DeviceStatus;
  lastResponseMs: number | null;
  minResponseMs: number | null;
  avgResponseMs: number | null;
  maxResponseMs: number | null;
  sampleCount: number;
  successfulProbes: number;
  uptimePercentage: number | null;
  uptimeCaveat: string | null;
  lastOnlineMs: number | null;
  lastOfflineMs: number | null;
  statusTransitions: number;
  recentRttSamples: DeviceRttSample[];
}

export interface DeviceService {
  port: number;
  protocol: 'tcp' | 'udp' | string;
  state: TcpPortState;
  observedBannerOrSource: string | null;
  commonPortLabel: string | null;
  lastCheckedMs: number;
}

export interface NetworkDevice {
  id: string;
  displayName: string;
  identity: DeviceIdentity;
  network: DeviceNetworkInformation;
  availability: DeviceAvailability;
  observedServices: DeviceService[];
  firstSeenMs: number;
  lastSeenMs: number;
  isNew: boolean;
  isUnknown: boolean;
  ipChangedRecently: boolean;
  macChangedRecently: boolean;
  isTrusted: boolean;
  isIgnored: boolean;
  isFavorite: boolean;
  notes: string;
}

export interface DeviceEvent {
  id: string;
  deviceId: string;
  deviceLabel: string;
  timestampMs: number;
  eventType: DeviceEventType;
  previousValue: string | null;
  newValue: string | null;
  interfaceName: string | null;
  detail: string;
}

export interface DeviceHistoryPoint {
  timestampMs: number;
  timeLabel: string;
  totalDevices: number;
  onlineDevices: number;
  offlineDevices: number;
  avgResponseMs: number | null;
}

export interface DeviceHistory {
  period: DeviceTimePeriod | string;
  events: DeviceEvent[];
  points: DeviceHistoryPoint[];
  totalEvents: number;
  retentionDays: number;
  disclaimer: string;
}

export interface DeviceVendorCount {
  vendor: string;
  count: number;
}

export interface DeviceDiscoveryStatistics {
  totalDiscovered: number;
  onlineCount: number;
  offlineCount: number;
  unknownStatusCount: number;
  newDevicesCount: number;
  unknownDevicesCount: number;
  changedIpCount: number;
  trustedCount: number;
  ignoredCount: number;
  byCategory: Record<string, number>;
  byVendor: DeviceVendorCount[];
  avgResponseMs: number | null;
  timestampMs: number;
}

export interface DeviceDiscoveryPermissions {
  neighborTableAvailable: boolean;
  arpScanAvailable: boolean;
  icmpAvailable: boolean;
  tcpProbeAvailable: boolean;
  isElevated: boolean;
  platformLabel: string;
  explanation: string;
  limitationReasons: string[];
}

export interface DeviceDiscoveryProgress {
  scanId: string;
  running: boolean;
  pausedForSystemLoad: boolean;
  cancelled: boolean;
  phase: string;
  percentComplete: number;
  hostsScanned: number;
  hostsTotal: number;
  devicesFound: number;
  startedAtMs: number | null;
  completedAtMs: number | null;
  durationMs: number | null;
  selectedMethod: DiscoveryMethod;
  selectedInterface: string;
}

export interface DeviceDiscoveryStatus {
  scanning: boolean;
  pausedForSystemLoad: boolean;
  lastScanStartedMs: number | null;
  lastScanCompletedMs: number | null;
  lastScanDurationMs: number | null;
  lastError: string | null;
  autoDiscoveryEnabled: boolean;
  autoDiscoveryIntervalSecs: number;
  selectedMethod: DiscoveryMethod;
  selectedInterface: string;
  permissions: DeviceDiscoveryPermissions;
  progress: DeviceDiscoveryProgress;
  ouiDatabaseEntries: number;
  ouiDatabaseSource: string;
  ouiDatabaseUpdatedMs: number | null;
  dataFilePath: string;
  settingsFilePath: string;
}

export interface DeviceDiscoverySettings {
  autoDiscoveryEnabled: boolean;
  autoDiscoveryIntervalSecs: number;
  defaultMethod: DiscoveryMethod;
  enableIcmpProbes: boolean;
  enableTcpPortProbes: boolean;
  tcpProbePorts: number[];
  probeConcurrency: number;
  probeTimeoutMs: number;
  maxSubnetHosts: number;
  pauseUnderHighCpuPercent: number;
  retentionDays: number;
  enableSecurityIntegration: boolean;
  ouiDbPath: string | null;
}

export interface DeviceDiscoveryDashboard {
  status: DeviceDiscoveryStatus;
  statistics: DeviceDiscoveryStatistics;
  localNetwork: LocalNetworkInfo | null;
  interfaces: DeviceDiscoveryInterface[];
  devices: NetworkDevice[];
  unknownDevices: NetworkDevice[];
  recentEvents: DeviceEvent[];
  settings: DeviceDiscoverySettings;
  timestampMs: number;
}

export interface DeviceDetails {
  device: NetworkDevice;
  events: DeviceEvent[];
  ouiCaveat: string;
  trustCaveat: string;
  availabilityCaveat: string;
}

export interface DeviceUpdateInput {
  deviceId: string;
  customName?: string | null;
  userCategory?: DeviceCategory | null;
  notes?: string | null;
  isTrusted?: boolean | null;
  isIgnored?: boolean | null;
  isFavorite?: boolean | null;
}

export interface DeviceFilter {
  search?: string | null;
  category?: string | null;
  status?: string | null;
  trustFilter?: 'all' | 'trusted' | 'unknown' | 'ignored' | 'new' | 'ip_changed' | 'favorites' | null;
  interfaceName?: string | null;
  sortBy?: DeviceSortField | null;
  sortOrder?: 'asc' | 'desc' | null;
}

export interface DeviceExportResult {
  success: boolean;
  format: string;
  scope: string;
  path: string;
  recordsExported: number;
  bytesWritten: number;
  error: string | null;
}

export interface OuiImportResult {
  success: boolean;
  entriesLoaded: number;
  sourceLabel: string;
  error: string | null;
}
