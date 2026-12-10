import type {
  ApplicationNetworkSummary,
  NetworkAttributionStatus,
  ProcessIdentity,
} from './application-network';
import type {
  ConnectionAddressFamily,
  ConnectionEndpoint,
  ConnectionEvent,
  ConnectionLifecycleStatus,
  ConnectionMonitoringStatus,
  ConnectionProcess,
  ConnectionSecurityIndicator,
  ConnectionStatistics,
} from './connection';

export type {
  NetworkAttributionState,
  NetworkAttributionStatus,
  ProcessIdentity,
  ApplicationTimePeriod,
  AppUsageStatusFilter,
  AppUsageSortField,
  UsageWindowSummary,
  ApplicationProcessHistorySummary,
  ProcessNetworkHistory,
  ApplicationNetworkSummary,
  ApplicationAlertRule,
  ApplicationAlertConfig,
  ApplicationAlertKind,
  ApplicationAlertEvent,
} from './application-network';

export type {
  ConnectionAddressFamily,
  ConnectionLifecycleStatus,
  ConnectionSecurityIndicatorKind,
  ConnectionEndpoint,
  ConnectionProcess,
  ConnectionSecurityIndicator,
  ConnectionEventType,
  ConnectionEvent,
  TopAppConnectionsSummary,
  TopRemoteEndpointSummary,
  ConnectionStatistics,
  ConnectionMonitoringStatus,
  ConnectionTimePeriod,
  ConnectionSortField,
  ConnectionProtocolFilter,
  ConnectionAddressFamilyFilter,
  ConnectionStatePreset,
  ConnectionFilterState,
  ConnectionHistoryFilterState,
} from './connection';

export type {
  PacketProtocol,
  PacketDirection,
  PacketCaptureState,
  PacketCaptureConfig,
  PacketCaptureInterface,
  PacketCapturePermissions,
  PacketCaptureError,
  PacketCaptureStatus,
  EthernetHeaderInfo,
  Ipv4HeaderInfo,
  Ipv6HeaderInfo,
  ArpHeaderInfo,
  TcpHeaderInfo,
  UdpHeaderInfo,
  IcmpHeaderInfo,
  ApplicationMetadataInfo,
  PacketMetadata,
  PacketByteRange,
  PacketDetails,
  PacketFilter,
  PacketRatePoint,
  PacketStatistics,
  PacketStreamBatch,
  PacketExportProgress,
  PacketExportResult,
  BpfValidationResult,
  PacketSortField,
  PacketTimeRange,
} from './packet';

export type {
  WifiBand,
  WifiSecurity,
  WifiStandard,
  WifiSignalQuality,
  WifiCapabilityStatus,
  WifiInterface,
  WifiCapabilities,
  WifiConnection,
  WifiNetwork,
  WifiScanError,
  WifiScanStatus,
  WifiScanResult,
  WifiSignalMeasurement,
  WifiSignalHistory,
  WifiChannel,
  WifiBandSummary,
  WifiChannelAnalysis,
  WifiBandStatistics,
  WifiHistoryEntry,
  WifiHistorySignalSample,
  WifiHistoryResponse,
  WifiAccessPointDetails,
  WifiSecurityGuideItem,
  WifiHistoryPeriod,
  WifiSignalRange,
  WifiSortField,
  WifiSignalUnitMode,
} from './wifi';

export type {
  DnsObservationSource,
  DnsMonitoringState,
  DnsTransport,
  DnsTransactionStatus,
  DnsServerRole,
  DnsDiagnosticStatus,
  DnsTimeWindow,
  DnsSortField,
  DnsQuestionRecord,
  DnsResourceRecord,
  DnsMessageSummary,
  DnsTransaction,
  DnsTransactionDetails,
  DnsServer,
  DnsServerConfiguration,
  DnsRcodeCount,
  DnsTypeCount,
  DnsTransportCount,
  DnsStatistics,
  DnsServerLatency,
  DnsResponseTimePoint,
  DnsPerformanceMetrics,
  DnsDomainCount,
  DnsTldCount,
  DnsDomainAnalytics,
  DnsDomainDetails,
  DnsDiagnosticItem,
  DnsDiagnosticsReport,
  DnsCacheEntry,
  DnsCacheInfo,
  DnsPrivacySettings,
  DnsMonitoringStatus,
  DnsQueryFilter,
  DnsHistoryResponse,
  DnsExportResult,
  DnsStreamBatch,
} from './dns';

export * from './security';
export * from './speed-test';
export * from './devices';

export type NetworkInterfaceType = 'wifi' | 'ethernet' | 'vpn' | 'virtual' | 'loopback';

export interface NetworkInterface {
  name: string;
  displayName: string;
  type: NetworkInterfaceType;
  ip4: string | null;
  ip6: string | null;
  mac: string | null;
  isUp: boolean;
  speedMbps?: number | null;
  mtu?: number | null;
  rxBytesTotal: number;
  txBytesTotal: number;
  rxSpeedBytesSec: number;
  txSpeedBytesSec: number;
  rxPackets?: number | null;
  txPackets?: number | null;
  rxErrors?: number | null;
  txErrors?: number | null;
  rxDropped?: number | null;
  txDropped?: number | null;
  packetLossPercent: number | null;
  subnetMask?: string | null;
  ip6Prefix?: number | null;
  gateway?: string | null;
  dnsServers?: string[];
}

export interface NetworkStats {
  downloadSpeedBytesSec: number;
  uploadSpeedBytesSec: number;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  activeInterface: string;
  interfaces: NetworkInterface[];
}

export type NetworkAttributionLevel = 'full' | 'partial' | 'connections_only' | 'unavailable';

export interface NetworkAttributionCapabilities {
  level: NetworkAttributionLevel;
  perProcessBytesSupported: boolean;
  isElevated: boolean;
  platformMethod: string;
  limitationReason: string | null;
  unreadableProcessCount: number;
}

export interface PeriodTrafficTotals {
  downloadedBytes: number;
  uploadedBytes: number;
}

export interface NetworkStatistics {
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

export interface NetworkTrafficOverview {
  selectedInterface: string;
  activeInterface: string;
  includeVirtual?: boolean;
  connectionStatus?: 'Connected' | 'Disconnected' | string;
  currentIpv4?: string | null;
  currentIpv6?: string | null;
  downloadSpeedBytesSec: number;
  uploadSpeedBytesSec: number;
  peakDownloadBytesSec: number;
  uploadSpeedPeakBytesSec?: number;
  peakUploadBytesSec: number;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  sessionDownloadedBytes: number;
  sessionUploadedBytes: number;
  activeInterfacesCount?: number;
  disconnectedInterfacesCount?: number;
  totalInterfacesCount?: number;
  activeConnectionsCount: number;
  totalConnectionsCount: number;
  periodTotals?: Record<string, PeriodTrafficTotals>;
  statistics?: NetworkStatistics;
  interfaces: NetworkInterface[];
  capabilities: NetworkAttributionCapabilities;
  timestamp: number;
}

export interface NetworkConnection {
  id: string;
  pid: number | null;
  processName: string;
  executablePath: string | null;
  protocol: string;
  addressFamily?: ConnectionAddressFamily;
  localAddress: string;
  localPort: number;
  remoteAddress: string;
  remotePort: number | null;
  state: string;
  isLoopback: boolean;
  isListening?: boolean;
  interfaceName?: string | null;
  createdAtMs?: number;
  durationSeconds?: number;
  lastSeenMs?: number;
  status?: ConnectionLifecycleStatus | string;
  rxBytesTotal: number | null;
  txBytesTotal: number | null;
  packetsRx?: number | null;
  packetsTx?: number | null;
  rxSpeedBytesSec: number | null;
  txSpeedBytesSec: number | null;
  iconDataUrl?: string | null;
  process?: ConnectionProcess | null;
  securityIndicators?: ConnectionSecurityIndicator[];
  inode?: number | null;
}

export interface ConnectionDetails {
  connection: NetworkConnection;
  localEndpoint: ConnectionEndpoint;
  remoteEndpoint: ConnectionEndpoint;
  process: ConnectionProcess;
  trafficSupported: boolean;
  trafficLimitationNote: string | null;
  relatedEvents: ConnectionEvent[];
  securityIndicators: ConnectionSecurityIndicator[];
}

export interface ConnectionHistoryResponse {
  period: string;
  totalEvents: number;
  events: ConnectionEvent[];
  historyDisclaimer: string;
}

export interface ConnectionsStreamPayload {
  connections: NetworkConnection[];
  recentlyClosed: NetworkConnection[];
  statistics: ConnectionStatistics;
  monitoringStatus: ConnectionMonitoringStatus;
  newEvents: ConnectionEvent[];
  timestamp: number;
}

export interface ProcessNetworkUsage {
  pid: number;
  name: string;
  executablePath: string | null;
  user: string | null;
  category: 'app' | 'background' | 'system' | string;
  identity?: ProcessIdentity;
  iconDataUrl?: string | null;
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

export type NetworkTimePeriod = '1m' | '5m' | '15m' | '30m' | '1h' | '24h' | '7d' | '30d';
export type TrackingTotalPeriod = 'session' | '5m' | '30m' | '1h' | '24h' | '7d' | 'total';
export type BandwidthUnit = 'B/s' | 'KB/s' | 'MB/s' | 'Bits/s' | 'Mbps' | 'bytes' | 'bits';

export interface NetworkHistoryPoint {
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

export interface ProcessHistorySummary {
  applicationKey?: string;
  instanceKey?: string;
  pid: number;
  name: string;
  executablePath?: string | null;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  lastSeenMs?: number;
  sessionsCount?: number;
  isMeasured: boolean;
}

export interface NetworkHistoryResponse {
  period: NetworkTimePeriod | string;
  interfaceName: string;
  points: NetworkHistoryPoint[];
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  topApplications: ProcessHistorySummary[];
}

export interface ProcessNetworkDetails {
  usage: ProcessNetworkUsage;
  connections: NetworkConnection[];
  history: NetworkHistoryPoint[];
  capabilities: NetworkAttributionCapabilities;
  attributionStatus?: NetworkAttributionStatus;
  terminated?: boolean;
  cumulativeReceivedBytes?: number | null;
  cumulativeTransmittedBytes?: number | null;
  remoteAddresses?: string[];
  remotePorts?: number[];
}

export interface NetworkInterfaceDetails {
  interface: NetworkInterface;
  statistics: NetworkStatistics;
  history: NetworkHistoryPoint[];
  isPrimary: boolean;
}

export interface NetworkStreamPayload {
  overview: NetworkTrafficOverview;
  processes: ProcessNetworkUsage[];
  connections: NetworkConnection[];
}

export interface ProcessNetworkStreamPayload {
  overview: NetworkTrafficOverview;
  processes: ProcessNetworkUsage[];
  connections: NetworkConnection[];
  attributionStatus: NetworkAttributionStatus;
  summary: ApplicationNetworkSummary;
  timestamp: number;
}

export * from './analytics';
export * from './pcap';

