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

export interface WifiInterface {
  name: string;
  displayName: string;
  mac: string | null;
  driver: string | null;
  isUp: boolean;
  radioEnabled: boolean | null;
  connected: boolean;
  supportsScan: boolean;
  supports6ghz: boolean | null;
  backend: string;
  stateLabel: string;
}

export interface WifiCapabilities {
  status: WifiCapabilityStatus;
  statusLabel: string;
  supported: boolean;
  canScan: boolean;
  radioEnabled: boolean | null;
  networkManagerAvailable: boolean | null;
  iwAvailable: boolean | null;
  wlanApiAvailable: boolean | null;
  backend: string;
  limitationReason: string | null;
  setupInstructions: string[];
  interfaces: WifiInterface[];
}

export interface WifiConnection {
  interfaceName: string;
  connected: boolean;
  statusLabel: string;
  ssid: string | null;
  hiddenSsid: boolean;
  bssid: string | null;
  signalPercent: number | null;
  signalQuality: WifiSignalQuality;
  signalQualityLabel: string;
  rssiDbm: number | null;
  signalScaleNote: string;
  frequencyMhz: number | null;
  band: WifiBand;
  bandLabel: string;
  channel: number | null;
  channelWidthMhz: number | null;
  standard: WifiStandard;
  standardLabel: string;
  security: WifiSecurity;
  securityLabel: string;
  authMethod: string | null;
  linkSpeedMbps: number | null;
  rxRateMbps: number | null;
  txRateMbps: number | null;
  ipv4: string | null;
  ipv6: string | null;
  gateway: string | null;
  dnsServers: string[];
  vendor: string;
  vendorIsKnown: boolean;
  macRandomizedOrLocal: boolean;
  timestampMs: number;
}

export interface WifiNetwork {
  id: string;
  ssid: string;
  hiddenSsid: boolean;
  bssid: string | null;
  signalPercent: number | null;
  signalQuality: WifiSignalQuality;
  signalQualityLabel: string;
  rssiDbm: number | null;
  frequencyMhz: number | null;
  channel: number | null;
  channelWidthMhz: number | null;
  band: WifiBand;
  bandLabel: string;
  security: WifiSecurity;
  securityLabel: string;
  securityRaw: string | null;
  authMethod: string | null;
  standard: WifiStandard;
  standardLabel: string;
  maxRateMbps: number | null;
  interfaceName: string;
  connected: boolean;
  currentlyObserved: boolean;
  firstSeenMs: number;
  lastSeenMs: number;
  vendor: string;
  vendorIsKnown: boolean;
  macRandomizedOrLocal: boolean;
}

export interface WifiScanError {
  code: string;
  message: string;
  remediation: string | null;
  timestampMs: number;
}

export interface WifiScanStatus {
  scanning: boolean;
  status: WifiCapabilityStatus | string;
  statusLabel: string;
  activeInterface: string | null;
  lastScanStartedMs: number | null;
  lastScanCompletedMs: number | null;
  networkCount: number;
  autoScanEnabled: boolean;
  autoScanIntervalSecs: number;
  canStopScan: boolean;
  lastError: WifiScanError | null;
  warning: string | null;
}

export interface WifiScanResult {
  status: WifiScanStatus;
  networks: WifiNetwork[];
  timestampMs: number;
}

export interface WifiSignalMeasurement {
  timestampMs: number;
  timeLabel: string;
  ssid: string | null;
  bssid: string | null;
  rssiDbm: number | null;
  signalPercent: number | null;
  signalQuality: WifiSignalQuality;
  linkSpeedMbps: number | null;
  frequencyMhz: number | null;
  channel: number | null;
}

export interface WifiSignalHistory {
  interfaceName: string | null;
  rangeSecs: number;
  points: WifiSignalMeasurement[];
  current: WifiSignalMeasurement | null;
  minRssiDbm: number | null;
  maxRssiDbm: number | null;
  avgRssiDbm: number | null;
  avgSignalPercent: number | null;
  scaleNote: string;
}

export interface WifiChannel {
  channel: number;
  frequencyMhz: number;
  band: WifiBand;
  bandLabel: string;
  nearbyApCount: number;
  overlappingApCount: number;
  overlappingChannels: number[];
  isNonOverlappingCanonical: boolean;
  congestionIndicator: string;
  strongestSignalPercent: number | null;
  strongestRssiDbm: number | null;
  observedWidthsMhz: number[];
  networkIds: string[];
}

export interface WifiBandSummary {
  band: WifiBand;
  bandLabel: string;
  apCount: number;
  sharePercent: number;
  averageSignalPercent: number | null;
  averageRssiDbm: number | null;
  strongestApSsid: string | null;
  strongestApBssid: string | null;
  strongestApSignalPercent: number | null;
  strongestApRssiDbm: number | null;
  channelsObserved: number[];
}

export interface WifiChannelAnalysis {
  channels24ghz: WifiChannel[];
  channels5ghz: WifiChannel[];
  channels6ghz: WifiChannel[];
  unknownFrequencyCount: number;
  recommended24ghzChannels: number[];
  methodologyNote: string;
  regionalNote: string;
  timestampMs: number;
}

export interface WifiBandStatistics {
  bands: WifiBandSummary[];
  totalNetworks: number;
  unknownBandCount: number;
  supports6ghz: boolean | null;
  note: string;
  timestampMs: number;
}

export interface WifiHistoryEntry {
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
  currentlyObserved: boolean;
  vendor: string;
}

export interface WifiHistorySignalSample {
  timestampMs: number;
  signalPercent: number | null;
  rssiDbm: number | null;
}

export interface WifiHistoryResponse {
  period: string;
  retentionDays: number;
  totalEntries: number;
  currentlyObservedCount: number;
  entries: WifiHistoryEntry[];
  privacyNote: string;
}

export interface WifiAccessPointDetails {
  network: WifiNetwork;
  securityDescription: string;
  securitySeverity: string;
  vendor: string;
  vendorIsKnown: boolean;
  macRandomizedOrLocal: boolean;
  identityDisclaimer: string;
  signalObservations: WifiHistorySignalSample[];
  observationCount: number;
  channelOverlapNote: string | null;
}

export interface WifiSecurityGuideItem {
  security: WifiSecurity;
  label: string;
  severity: string;
  explanation: string;
}

export type WifiHistoryPeriod = '1h' | '24h' | '7d' | '30d';
export type WifiSignalRange = 60 | 300 | 900 | 1800 | 3600;
export type WifiSortField = 'signal' | 'ssid' | 'channel' | 'frequency' | 'security' | 'band';
export type WifiSignalUnitMode = 'percent' | 'dbm';
