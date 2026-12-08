export type SpeedTestStage =
  | 'idle'
  | 'preparing_test'
  | 'measuring_idle_latency'
  | 'testing_download'
  | 'testing_upload'
  | 'calculating_results'
  | 'completed'
  | 'cancelled'
  | 'error';

export type SpeedTestStatus =
  | 'not_tested'
  | 'running'
  | 'completed'
  | 'partial_measurements'
  | 'cancelled'
  | 'unavailable'
  | 'timeout'
  | 'error';

export type LatencyMethod = 'icmp' | 'tcp' | 'http' | 'dns';

export type ProbeTargetKind =
  | 'gateway'
  | 'dns_server'
  | 'test_server'
  | 'internet_endpoint'
  | 'custom';

export type NetworkStabilityState =
  | 'not_tested'
  | 'connected'
  | 'degraded'
  | 'dns_degraded'
  | 'offline';

export type QualityScoreLabel =
  | 'insufficient_data'
  | 'excellent'
  | 'good'
  | 'fair'
  | 'poor'
  | 'severely_degraded';

export interface SpeedTestServer {
  id: string;
  name: string;
  provider: string;
  host: string;
  downloadUrl: string;
  uploadUrl: string;
  latencyUrl: string;
  region: string;
  locationVerified: boolean;
  priority: number;
  isCustom: boolean;
  isSelfHostedTemplate: boolean;
  enabled: boolean;
  lastRttMs: number | null;
  available: boolean | null;
  lastCheckedMs: number | null;
  notes: string;
}

export interface NewSpeedTestServerInput {
  name: string;
  provider: string;
  downloadUrl: string;
  uploadUrl: string;
  latencyUrl: string;
  region?: string | null;
  priority?: number | null;
}

export interface SpeedTestConfig {
  serverId: string | null;
  autoSelectServer: boolean;
  runDownload: boolean;
  runUpload: boolean;
  downloadDurationSecs: number;
  uploadDurationSecs: number;
  maxTransferBytes: number;
  timeoutSecs: number;
  idleLatencySamples: number;
  probeMethod: LatencyMethod;
}

export interface SpeedTestProgress {
  runId: string;
  stage: SpeedTestStage;
  stageLabel: string;
  percentComplete: number;
  serverName: string | null;
  currentDownloadMbps: number | null;
  currentUploadMbps: number | null;
  currentLatencyMs: number | null;
  downloadLatencyMs: number | null;
  uploadLatencyMs: number | null;
  bytesDownloaded: number;
  bytesUploaded: number;
  elapsedSecs: number;
  isRunning: boolean;
  warning: string | null;
}

export interface SpeedTestResult {
  id: string;
  timestampMs: number;
  status: SpeedTestStatus;
  statusDetail: string;
  serverId: string;
  serverName: string;
  serverProvider: string;
  serverRegion: string;
  interfaceName: string | null;
  probeMethod: LatencyMethod;
  downloadMbps: number | null;
  uploadMbps: number | null;
  idleLatencyMs: number | null;
  downloadLatencyMs: number | null;
  uploadLatencyMs: number | null;
  jitterMs: number | null;
  packetLossPercent: number | null;
  downloadedBytes: number;
  uploadedBytes: number;
  durationSecs: number;
  partialMeasurement: boolean;
  measurementNotes: string[];
  error: string | null;
}

export interface NetworkProbeTarget {
  id: string;
  label: string;
  host: string;
  port: number | null;
  httpUrl: string | null;
  kind: ProbeTargetKind;
  method: LatencyMethod;
  enabled: boolean;
}

export interface LatencyMeasurement {
  id: string;
  timestampMs: number;
  targetId: string;
  targetLabel: string;
  targetHost: string;
  kind: ProbeTargetKind;
  method: LatencyMethod;
  rttMs: number | null;
  dnsLookupMs: number | null;
  success: boolean;
  error: string | null;
}

export interface LatencyStatistics {
  window: string;
  targetId: string | null;
  method: LatencyMethod | null;
  currentMs: number | null;
  avgMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  medianMs: number | null;
  p95Ms: number | null;
  sampleCount: number;
  validCount: number;
  failedCount: number;
  points: LatencyMeasurement[];
}

export interface JitterPoint {
  timestampMs: number;
  jitterMs: number;
  rttMs: number;
  targetLabel: string;
}

export interface JitterMeasurement {
  window: string;
  currentJitterMs: number | null;
  avgJitterMs: number | null;
  maxJitterMs: number | null;
  sampleCount: number;
  methodNote: string;
  points: JitterPoint[];
}

export interface PacketLossSessionConfig {
  target: string;
  port?: number | null;
  method: LatencyMethod;
  intervalMs: number;
  count: number;
  timeoutMs: number;
}

export interface PacketLossHistoryPoint {
  timestampMs: number;
  target: string;
  method: LatencyMethod;
  probesSent: number;
  probesReceived: number;
  packetLossPercent: number;
}

export interface PacketLossMeasurement {
  sessionId: string;
  running: boolean;
  target: string;
  method: LatencyMethod;
  probesSent: number;
  probesReceived: number;
  probesTimedOut: number;
  packetLossPercent: number | null;
  startedAtMs: number | null;
  lastUpdatedMs: number | null;
  lastRttMs: number | null;
  caveat: string;
  history: PacketLossHistoryPoint[];
}

export interface NetworkStabilityEvent {
  id: string;
  timestampMs: number;
  fromState: NetworkStabilityState;
  toState: NetworkStabilityState;
  title: string;
  detail: string;
  recoveryDurationSecs: number | null;
  affectedTargets: string[];
}

export interface TargetReachabilityStatus {
  targetId: string;
  label: string;
  host: string;
  kind: ProbeTargetKind;
  method: LatencyMethod;
  reachable: boolean | null;
  lastRttMs: number | null;
  lastCheckedMs: number | null;
  error: string | null;
}

export interface NetworkStabilityStatus {
  state: NetworkStabilityState;
  label: string;
  gatewayReachable: boolean | null;
  dnsAvailable: boolean | null;
  internetReachable: boolean | null;
  consecutiveFailures: number;
  interruptionCount: number;
  uptimePercent: number | null;
  lastInterruptionMs: number | null;
  lastRecoverySecs: number | null;
  totalProbes: number;
  targetStatuses: TargetReachabilityStatus[];
  recentEvents: NetworkStabilityEvent[];
  disclaimer: string;
}

export interface QualityScoreWeights {
  latencyWeight: number;
  jitterWeight: number;
  packetLossWeight: number;
  stabilityWeight: number;
}

export interface NetworkQualityScore {
  score: number | null;
  label: QualityScoreLabel;
  available: boolean;
  missingMetrics: string[];
  latencyComponent: number | null;
  jitterComponent: number | null;
  packetLossComponent: number | null;
  stabilityComponent: number | null;
  weights: QualityScoreWeights;
  formulaNote: string;
  disclaimer: string;
  calculatedAtMs: number;
}

export interface QualityNotificationConfig {
  enabled: boolean;
  latencyThresholdMs: number;
  jitterThresholdMs: number;
  packetLossThresholdPercent: number;
  notifyOnDisconnection: boolean;
  notifyOnRecovery: boolean;
  notifyOnDnsFailures: boolean;
  cooldownSeconds: number;
}

export interface QualityNotificationDispatch {
  id: string;
  timestampMs: number;
  kind: string;
  severity: string;
  title: string;
  body: string;
}

export interface NetworkMonitoringSettings {
  monitoringEnabled: boolean;
  probeIntervalSecs: number;
  probeTimeoutMs: number;
  persistHistory: boolean;
  retentionDays: number;
  enableQualityScore: boolean;
  qualityWeights: QualityScoreWeights;
  highLatencyThresholdMs: number;
  highLossThresholdPercent: number;
  customTargets: NetworkProbeTarget[];
  notifications: QualityNotificationConfig;
  bandwidthWarningAcknowledged: boolean;
}

export interface NetworkQualityHistory {
  period: string;
  speedTests: SpeedTestResult[];
  latencySamplesCount: number;
  latencySeries: LatencyMeasurement[];
  jitterSeries: JitterPoint[];
  packetLossSeries: PacketLossHistoryPoint[];
  stabilityEvents: NetworkStabilityEvent[];
  dataFilePath: string;
  retentionDays: number;
}

export interface SpeedTestExportResult {
  success: boolean;
  format: string;
  path: string;
  recordsExported: number;
  bytesWritten: number;
  error: string | null;
}

export interface NetworkQualityDashboard {
  activeInterface: string;
  connectionStatus: string;
  latestSpeedTest: SpeedTestResult | null;
  progress: SpeedTestProgress;
  latencyStats: LatencyStatistics;
  jitter: JitterMeasurement;
  packetLoss: PacketLossMeasurement;
  stability: NetworkStabilityStatus;
  qualityScore: NetworkQualityScore;
  servers: SpeedTestServer[];
  selectedServerId: string | null;
  activeTargets: NetworkProbeTarget[];
  settings: NetworkMonitoringSettings;
  timestampMs: number;
}
