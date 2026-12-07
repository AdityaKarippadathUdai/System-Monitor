export type DnsObservationSource = 'packet_capture' | 'os_api' | 'diagnostic_probe' | 'unavailable';

export type DnsMonitoringState =
  | 'disabled'
  | 'running'
  | 'permission_required'
  | 'driver_unavailable'
  | 'failed';

export type DnsTransport = 'UDP' | 'TCP' | 'DoH' | 'DoT' | 'DoQ' | 'Unknown';

export type DnsTransactionStatus = 'completed' | 'pending' | 'timeout' | 'truncated';

export type DnsServerRole = 'local_stub' | 'upstream' | 'interface' | 'vpn' | 'custom' | 'unknown';

export type DnsDiagnosticStatus = 'passed' | 'failed' | 'warning' | 'unsupported' | 'not_tested';

export type DnsTimeWindow = '1m' | '5m' | '15m' | '30m' | '1h' | '24h' | '7d' | '30d';

export type DnsSortField = 'timestamp' | 'domain' | 'queryType' | 'responseTime' | 'status';

export interface DnsQuestionRecord {
  name: string;
  qtype: string;
  qtypeCode: number;
  qclass: string;
  qclassCode: number;
}

export interface DnsResourceRecord {
  name: string;
  rtype: string;
  rtypeCode: number;
  rclass: string;
  rclassCode: number;
  ttl: number;
  rdlength: number;
  summary: string;
  rawHex: string | null;
}

export interface DnsMessageSummary {
  transactionId: number;
  isResponse: boolean;
  opcode: string;
  authoritativeAnswer: boolean;
  truncated: boolean;
  recursionDesired: boolean;
  recursionAvailable: boolean;
  rcode: string;
  rcodeValue: number;
  qdCount: number;
  anCount: number;
  nsCount: number;
  arCount: number;
  packetSizeBytes: number;
  questions: DnsQuestionRecord[];
  answers: DnsResourceRecord[];
  authority: DnsResourceRecord[];
  additional: DnsResourceRecord[];
}

export interface DnsTransaction {
  id: number;
  timestampMs: number;
  responseTimestampMs: number | null;
  transactionId: number;
  domain: string;
  tld: string;
  queryType: string;
  queryClass: string;
  clientIp: string | null;
  clientPort: number | null;
  dnsServer: string;
  serverPort: number | null;
  transport: DnsTransport;
  status: DnsTransactionStatus;
  responseCode: string | null;
  responseTimeMs: number | null;
  answerSummary: string;
  resolvedIps: string[];
  retransmissionCount: number;
  truncated: boolean;
  observationSource: DnsObservationSource;
  interfaceName: string | null;
  querySizeBytes: number;
  responseSizeBytes: number | null;
  minTtl: number | null;
  processName: string | null;
}

export interface DnsTransactionDetails {
  transaction: DnsTransaction;
  queryMessage: DnsMessageSummary | null;
  responseMessage: DnsMessageSummary | null;
  correlationNote: string;
  visibilityNote: string;
}

export interface DnsServer {
  address: string;
  port: number;
  role: DnsServerRole;
  interfaceName: string | null;
  protocol: string;
  isPrimary: boolean;
  isReachable: boolean | null;
  lastResponseTimeMs: number | null;
  source: string;
  dohTemplate: string | null;
  notes: string | null;
}

export interface DnsServerConfiguration {
  servers: DnsServer[];
  searchDomains: string[];
  localStubDetected: boolean;
  stubAddresses: string[];
  vpnDnsDetected: boolean;
  encryptedDnsConfigured: boolean;
  encryptedDnsNote: string;
  osSource: string;
  warnings: string[];
  timestampMs: number;
}

export interface DnsRcodeCount {
  rcode: string;
  count: number;
  percent: number;
}

export interface DnsTypeCount {
  queryType: string;
  count: number;
  percent: number;
}

export interface DnsTransportCount {
  transport: string;
  count: number;
  percent: number;
}

export interface DnsStatistics {
  totalQueriesObserved: number;
  queriesPerSec: number;
  successfulResponses: number;
  failedQueries: number;
  nxdomainCount: number;
  servfailCount: number;
  refusedCount: number;
  timeoutCount: number;
  pendingCount: number;
  retransmissionCount: number;
  avgResponseTimeMs: number | null;
  slowestResponseTimeMs: number | null;
  uniqueDomainsCount: number;
  activeDnsServersCount: number;
  rcodeBreakdown: DnsRcodeCount[];
  queryTypeBreakdown: DnsTypeCount[];
  transportBreakdown: DnsTransportCount[];
  cacheSummaryAvailable: boolean;
  cacheHits: number | null;
  cacheMisses: number | null;
  cacheCurrentSize: number | null;
  observationNote: string;
  timestampMs: number;
}

export interface DnsServerLatency {
  server: string;
  queryCount: number;
  avgMs: number | null;
  p95Ms: number | null;
  failureCount: number;
}

export interface DnsResponseTimePoint {
  timestampMs: number;
  timeLabel: string;
  avgResponseTimeMs: number | null;
  p95ResponseTimeMs: number | null;
  queryCount: number;
  failureCount: number;
  timeoutCount: number;
}

export interface DnsPerformanceMetrics {
  window: string;
  sampleCount: number;
  avgMs: number | null;
  medianMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  p95Ms: number | null;
  slowQueriesCount: number;
  slowThresholdMs: number;
  timeoutCount: number;
  serverLatencyBreakdown: DnsServerLatency[];
  series: DnsResponseTimePoint[];
  disclaimer: string;
}

export interface DnsDomainCount {
  domain: string;
  count: number;
  successCount: number;
  failureCount: number;
  nxdomainCount: number;
  timeoutCount: number;
  avgResponseTimeMs: number | null;
  lastSeenMs: number;
  queryTypes: string[];
}

export interface DnsTldCount {
  tld: string;
  count: number;
  percent: number;
}

export interface DnsDomainAnalytics {
  window: string;
  totalQueries: number;
  uniqueDomains: number;
  topDomains: DnsDomainCount[];
  topTlds: DnsTldCount[];
  nxdomainDomains: DnsDomainCount[];
  slowDomains: DnsDomainCount[];
  failingDomains: DnsDomainCount[];
  notice: string;
}

export interface DnsDomainDetails {
  domain: string;
  tld: string;
  totalQueries: number;
  queryTypes: DnsTypeCount[];
  firstSeenMs: number;
  lastSeenMs: number;
  successCount: number;
  failureCount: number;
  timeoutCount: number;
  avgResponseTimeMs: number | null;
  dnsServersUsed: string[];
  resolvedIps: string[];
  recentTransactions: DnsTransaction[];
  observationNote: string;
}

export interface DnsDiagnosticItem {
  id: string;
  name: string;
  category: string;
  status: DnsDiagnosticStatus;
  summary: string;
  details: string;
  target: string | null;
  latencyMs: number | null;
  observationSource: DnsObservationSource;
}

export interface DnsDiagnosticsReport {
  timestampMs: number;
  passiveChecks: DnsDiagnosticItem[];
  activeTests: DnsDiagnosticItem[];
  encryptedDnsNotice: string;
}

export interface DnsCacheEntry {
  name: string;
  recordType: string | null;
  flags: number | null;
  dataPreview: string | null;
}

export interface DnsCacheInfo {
  supported: boolean;
  source: string;
  cacheHits: number | null;
  cacheMisses: number | null;
  currentCacheSize: number | null;
  entriesAvailable: boolean;
  entries: DnsCacheEntry[];
  limitationNote: string;
  timestampMs: number;
}

export interface DnsPrivacySettings {
  monitoringEnabled: boolean;
  persistHistory: boolean;
  retentionDays: number;
  maxInMemoryQueries: number;
  historyFilePath: string;
  localOnlyNotice: string;
}

export interface DnsMonitoringStatus {
  state: DnsMonitoringState;
  enabled: boolean;
  activeInterface: string | null;
  captureBackend: string;
  sharingPacketCapture: boolean;
  permissionAvailable: boolean;
  permissionExplanation: string;
  setupInstructions: string[];
  encryptedDnsWarning: string;
  totalObserved: number;
  retainedInMemory: number;
  historyStoredCount: number;
  droppedFrames: number;
  lastError: string | null;
  startedAtMs: number | null;
  privacy: DnsPrivacySettings;
}

export interface DnsQueryFilter {
  search?: string;
  queryType?: string;
  status?: string;
  transport?: string;
  dnsServer?: string;
  clientIp?: string;
  minResponseMs?: number | null;
  maxResponseMs?: number | null;
  timeRange?: string;
  limit?: number;
}

export interface DnsHistoryResponse {
  period: string;
  totalMatching: number;
  totalStored: number;
  retentionDays: number;
  persistHistory: boolean;
  transactions: DnsTransaction[];
  historyFilePath: string;
}

export interface DnsExportResult {
  success: boolean;
  format: string;
  path: string;
  recordsExported: number;
  bytesWritten: number;
  error: string | null;
}

export interface DnsStreamBatch {
  transactions: DnsTransaction[];
  statistics: DnsStatistics;
  status: DnsMonitoringStatus;
  timestampMs: number;
}
