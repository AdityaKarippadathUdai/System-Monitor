export type AnalyticsTimeRange = '5m' | '15m' | '1h' | '6h' | '24h' | '7d' | '30d' | 'custom';

export type CoverageState = 'available' | 'partial' | 'unavailable';

export interface ModuleCoverageItem {
  moduleId: string;
  label: string;
  status: CoverageState;
  coveragePercent: number;
  reason: string;
  lastSampleMs: number | null;
}

export interface NetworkAnalyticsCoverage {
  overallStatus: CoverageState;
  overallCoveragePercent: number;
  windowStartMs: number;
  windowEndMs: number;
  retentionDays: number;
  observedSamples: number;
  expectedSamples: number | null;
  gapsDetected: number;
  modules: ModuleCoverageItem[];
  methodologyNotes: string[];
}

export interface PeriodMetricDelta {
  current: number | null;
  previous: number | null;
  absoluteChange: number | null;
  percentChange: number | null;
  trend: 'up' | 'down' | 'flat' | 'unavailable';
}

export interface AnalyticsFilterQuery {
  range?: AnalyticsTimeRange;
  startMs?: number | null;
  endMs?: number | null;
  interfaceName?: string | null;
  includeVirtual?: boolean;
  protocol?: string | null;
  applicationKey?: string | null;
  direction?: 'all' | 'download' | 'upload' | 'rx' | 'tx';
  deviceId?: string | null;
  wifiSsid?: string | null;
  dnsServer?: string | null;
  remoteIp?: string | null;
  comparePrevious?: boolean;
}

export interface NetworkAnalyticsOverview {
  windowLabel: string;
  windowStartMs: number;
  windowEndMs: number;
  selectedInterface: string;
  includeVirtual: boolean;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  combinedTrafficBytes: number;
  currentDownloadBytesSec: number;
  currentUploadBytesSec: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  averageDownloadBytesSec: number;
  averageUploadBytesSec: number;
  rxErrors: number | null;
  txErrors: number | null;
  rxDropped: number | null;
  txDropped: number | null;
  activeConnectionsCount: number;
  totalConnectionsCount: number;
  listeningPortsCount: number;
  activeApplicationsCount: number;
  measuredApplicationsCount: number;
  perAppBytesSupported: boolean;
  dnsTotalQueries: number;
  dnsMedianLatencyMs: number | null;
  dnsP95LatencyMs: number | null;
  dnsTimeoutRatePercent: number | null;
  dnsServerFailureRatePercent: number | null;
  activeSecurityAlerts: number;
  criticalSecurityAlerts: number;
  latestSpeedDownloadMbps: number | null;
  latestSpeedUploadMbps: number | null;
  latestLatencyMs: number | null;
  latestQualityScore: number | null;
  stabilityState: string;
  discoveredDevicesTotal: number;
  onlineDevicesCount: number;
  unknownDevicesCount: number;
  wifiConnected: boolean;
  wifiSsid: string | null;
  wifiSignalDbm: number | null;
  wifiBand: string | null;
  topApplicationName: string | null;
  topApplicationBytes: number | null;
  topProtocolLabel: string | null;
  topEndpointIp: string | null;
  topDnsDomain: string | null;
  comparison: PeriodComparison | null;
  coverage: NetworkAnalyticsCoverage;
  generatedAtMs: number;
}

export interface PeriodComparison {
  previousStartMs: number;
  previousEndMs: number;
  previousCoveragePercent: number;
  downloadedBytes: PeriodMetricDelta;
  uploadedBytes: PeriodMetricDelta;
  peakDownloadBytesSec: PeriodMetricDelta;
  peakUploadBytesSec: PeriodMetricDelta;
  dnsQueriesCount: PeriodMetricDelta;
  dnsAvgLatencyMs: PeriodMetricDelta;
  securityAlertsCount: PeriodMetricDelta;
  qualityScore: PeriodMetricDelta;
}

export interface NetworkTrafficSeriesPoint {
  timestampMs: number;
  label: string;
  downloadBytesSec: number;
  uploadBytesSec: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  downloadedDeltaBytes: number;
  uploadedDeltaBytes: number;
  activeConnections: number;
  hasDataGap: boolean;
}

export interface InterfaceTrafficBreakdown {
  interfaceName: string;
  displayName: string;
  interfaceType: string;
  isUp: boolean;
  isVirtual: boolean;
  downloadedBytes: number;
  uploadedBytes: number;
  currentDownloadBytesSec: number;
  currentUploadBytesSec: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  rxErrors: number | null;
  txErrors: number | null;
  rxDropped: number | null;
  txDropped: number | null;
  sharePercent: number;
}

export interface NetworkTrafficSeries {
  bucketLabel: string;
  points: NetworkTrafficSeriesPoint[];
  peakTimestampMs: number | null;
  peakCombinedBytesSec: number;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  gapCount: number;
}

export interface NetworkTrafficAnalytics {
  windowLabel: string;
  windowStartMs: number;
  windowEndMs: number;
  selectedInterface: string;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  averageDownloadBytesSec: number;
  averageUploadBytesSec: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  series: NetworkTrafficSeries;
  interfaces: InterfaceTrafficBreakdown[];
  comparison: PeriodComparison | null;
  coverage: NetworkAnalyticsCoverage;
}

export interface ProtocolShareItem {
  protocol: string;
  layer: 'transport' | 'application' | 'network' | 'link';
  source: 'os_sockets' | 'packet_capture' | 'dns_monitor';
  connectionCount: number;
  packetCount: number | null;
  byteCount: number | null;
  sharePercent: number;
  encrypted: boolean | null;
  notes: string;
}

export interface PortDistributionItem {
  port: number;
  serviceHint: string;
  protocol: string;
  connectionCount: number;
  packetCount: number | null;
  byteCount: number | null;
}

export interface EncryptedVsPlaintextBreakdown {
  available: boolean;
  source: string;
  encryptedPackets: number;
  plaintextHeaderPackets: number;
  unclassifiedPackets: number;
  encryptedPercent: number | null;
  note: string;
}

export interface NetworkProtocolStatistics {
  windowStartMs: number;
  windowEndMs: number;
  socketBasedAvailable: boolean;
  packetBasedAvailable: boolean;
  totalActiveSockets: number;
  totalCapturedPackets: number;
  transportBreakdown: ProtocolShareItem[];
  applicationBreakdown: ProtocolShareItem[];
  topPorts: PortDistributionItem[];
  encryptedVsPlaintext: EncryptedVsPlaintextBreakdown;
  methodologyNote: string;
  coverage: NetworkAnalyticsCoverage;
}

export interface ApplicationAnalyticsEntry {
  applicationKey: string;
  name: string;
  executablePath: string | null;
  category: string;
  isMeasured: boolean;
  measurementSource: string;
  downloadedBytes: number | null;
  uploadedBytes: number | null;
  combinedBytes: number | null;
  currentDownloadBytesSec: number | null;
  currentUploadBytesSec: number | null;
  peakDownloadBytesSec: number | null;
  peakUploadBytesSec: number | null;
  sharePercent: number | null;
  activeConnections: number;
  protocols: string[];
  lastSeenMs: number;
}

export interface NetworkApplicationAnalytics {
  windowStartMs: number;
  windowEndMs: number;
  perProcessBytesSupported: boolean;
  attributionNote: string;
  totalMeasuredDownloadedBytes: number | null;
  totalMeasuredUploadedBytes: number | null;
  unattributedSystemBytes: number | null;
  applications: ApplicationAnalyticsEntry[];
  topTimelineSeries: Array<{
    applicationKey: string;
    name: string;
    points: Array<{ timestampMs: number; label: string; bytesPerSec: number }>;
  }>;
  coverage: NetworkAnalyticsCoverage;
}

export interface EndpointAnalyticsEntry {
  remoteIp: string;
  resolvedDomain: string | null;
  ipClassification: 'private' | 'loopback' | 'link_local' | 'multicast' | 'public' | 'unknown';
  activeConnections: number;
  historicalEvents: number;
  protocols: string[];
  remotePorts: number[];
  associatedApps: string[];
  packetBytesObserved: number | null;
  packetCountObserved: number | null;
  dnsQueriesObserved: number;
  alertCount: number;
  firstSeenMs: number | null;
  lastSeenMs: number | null;
  active: boolean;
}

export interface NetworkEndpointAnalytics {
  windowStartMs: number;
  windowEndMs: number;
  totalUniqueEndpoints: number;
  activeEndpointsCount: number;
  publicEndpointsCount: number;
  privateEndpointsCount: number;
  endpointsWithAlerts: number;
  byteMeasurementNote: string;
  endpoints: EndpointAnalyticsEntry[];
  topPorts: PortDistributionItem[];
  coverage: NetworkAnalyticsCoverage;
}

export interface DnsTimeSeriesPoint {
  timestampMs: number;
  label: string;
  totalQueries: number;
  answeredCount: number;
  nxdomainCount: number;
  servfailCount: number;
  timeoutCount: number;
  medianLatencyMs: number | null;
}

export interface NetworkDnsAnalytics {
  windowStartMs: number;
  windowEndMs: number;
  monitoringActive: boolean;
  captureStatus: string;
  totalQueries: number;
  answeredCount: number;
  nxdomainCount: number;
  servfailCount: number;
  timeoutCount: number;
  timeoutRatePercent: number | null;
  serverFailureRatePercent: number | null;
  nxdomainRatePercent: number | null;
  latencyMinMs: number | null;
  latencyMedianMs: number | null;
  latencyAverageMs: number | null;
  latencyP95Ms: number | null;
  latencyMaxMs: number | null;
  encryptedTransportCount: number;
  plainDnsCount: number;
  topDomains: Array<{
    domain: string;
    queryCount: number;
    nxdomainCount: number;
    failureCount: number;
    timeoutCount: number;
    avgLatencyMs: number | null;
    lastSeenMs: number;
  }>;
  queryTypeBreakdown: Array<{ queryType: string; count: number; sharePercent: number }>;
  responseCodeBreakdown: Array<{ responseCode: string; count: number; sharePercent: number }>;
  serverBreakdown: Array<{
    server: string;
    queryCount: number;
    avgLatencyMs: number | null;
    failureCount: number;
    timeoutCount: number;
  }>;
  timeline: DnsTimeSeriesPoint[];
  limitationsNote: string;
  coverage: NetworkAnalyticsCoverage;
}

export interface NetworkDeviceAnalytics {
  windowStartMs: number;
  windowEndMs: number;
  totalDiscovered: number;
  onlineCount: number;
  offlineCount: number;
  trustedCount: number;
  unknownCount: number;
  ignoredCount: number;
  ipChangesCount: number;
  vendorBreakdown: Array<{ vendor: string; count: number }>;
  categoryBreakdown: Array<{ category: string; count: number }>;
  availabilityTimeline: Array<{
    timestampMs: number;
    label: string;
    onlineCount: number;
    offlineCount: number;
    totalCount: number;
  }>;
  recentChanges: Array<{
    id: string;
    timestampMs: number;
    deviceName: string;
    ipAddress: string;
    macAddress: string | null;
    eventType: string;
    summary: string;
  }>;
  coverage: NetworkAnalyticsCoverage;
}

export interface NetworkWifiAnalytics {
  windowStartMs: number;
  windowEndMs: number;
  supported: boolean;
  connected: boolean;
  activeInterface: string | null;
  currentSsid: string | null;
  currentBssid: string | null;
  currentBand: string | null;
  currentChannel: number | null;
  currentRssiDbm: number | null;
  currentSignalQualityPercent: number | null;
  txRateMbps: number | null;
  rxRateMbps: number | null;
  security: string | null;
  minSignalDbm: number | null;
  avgSignalDbm: number | null;
  maxSignalDbm: number | null;
  apSwitchesCount: number;
  bandStats: Array<{ band: string; networkCount: number; congestionLabel: string }>;
  channelCongestion: Array<{ channel: number; band: string; apCount: number; overlappingCount: number }>;
  signalTimeline: Array<{
    timestampMs: number;
    label: string;
    rssiDbm: number | null;
    signalPercent: number | null;
    txRateMbps: number | null;
    rxRateMbps: number | null;
  }>;
  limitationsNote: string;
  coverage: NetworkAnalyticsCoverage;
}

export interface NetworkQualityAnalytics {
  windowStartMs: number;
  windowEndMs: number;
  testsCompleted: number;
  probesRecorded: number;
  latestDownloadMbps: number | null;
  latestUploadMbps: number | null;
  avgDownloadMbps: number | null;
  avgUploadMbps: number | null;
  latestLatencyMs: number | null;
  medianLatencyMs: number | null;
  p95LatencyMs: number | null;
  latestJitterMs: number | null;
  packetLossPercent: number | null;
  latestQualityScore: number | null;
  stabilityState: string;
  probeMethodsObserved: string[];
  speedTimeline: Array<{
    timestampMs: number;
    label: string;
    downloadMbps: number | null;
    uploadMbps: number | null;
    idleLatencyMs: number | null;
    loadedLatencyMs: number | null;
    qualityScore: number | null;
    serverName: string;
    status: string;
  }>;
  latencyTimeline: Array<{
    timestampMs: number;
    label: string;
    rttMs: number | null;
    target: string;
    method: string;
    success: boolean;
  }>;
  limitationsNote: string;
  coverage: NetworkAnalyticsCoverage;
}

export interface NetworkConversation {
  id: string;
  protocol: string;
  addressA: string;
  portA: number | null;
  addressB: string;
  portB: number | null;
  source: 'os_socket' | 'packet_capture';
  state: string;
  applicationName: string | null;
  pid: number | null;
  packetsAtoB: number | null;
  packetsBtoA: number | null;
  bytesAtoB: number | null;
  bytesBtoA: number | null;
  totalPackets: number | null;
  totalBytes: number | null;
  firstSeenMs: number | null;
  lastSeenMs: number | null;
}

export interface NetworkTimelinePoint {
  timestampMs: number;
  label: string;
  downloadBytesSec: number;
  uploadBytesSec: number;
  activeConnections: number;
  dnsQueries: number;
  securityAlerts: number;
  latencyMs: number | null;
  wifiSignalDbm: number | null;
  onlineDevices: number | null;
}

export interface NetworkAnalyticsReportRequest {
  title?: string | null;
  format: 'json' | 'csv' | 'markdown';
  filter?: AnalyticsFilterQuery | null;
  includeSections?: string[];
  saveToFilePath?: string | null;
}

export interface NetworkAnalyticsReport {
  id: string;
  title: string;
  generatedAtMs: number;
  format: 'json' | 'csv' | 'markdown';
  windowLabel: string;
  windowStartMs: number;
  windowEndMs: number;
  filePath: string | null;
  bytesSize: number;
  previewContent: string;
  overview: NetworkAnalyticsOverview;
}

export interface NetworkAnalyticsExportResult {
  success: boolean;
  format: 'json' | 'csv' | 'markdown';
  section: string;
  filePath: string | null;
  recordsExported: number;
  bytesWritten: number;
  content: string | null;
  error: string | null;
}

export interface NetworkAnalyticsSettings {
  retentionDays: number;
  maxSnapshotCount: number;
  snapshotIntervalSecs: number;
  enablePeriodicSnapshots: boolean;
  pcapMaxFileSizeMb: number;
  pcapMaxPackets: number;
  pcapMaxMemoryMb: number;
  autoClearOldReportsDays: number;
  schemaVersion: number;
  storagePath: string | null;
}

export interface NetworkAnalyticsProgress {
  task: string;
  percent: number;
  message: string;
  completed: boolean;
}
