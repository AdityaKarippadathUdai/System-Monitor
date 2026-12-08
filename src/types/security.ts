export type SecuritySeverity = 'informational' | 'low' | 'medium' | 'high' | 'critical';

export type SecurityCategory =
  | 'connection'
  | 'port_service'
  | 'dns'
  | 'traffic_anomaly'
  | 'endpoint'
  | 'monitoring';

export type SecurityAlertStatus =
  | 'new'
  | 'acknowledged'
  | 'investigating'
  | 'resolved'
  | 'ignored';

export type SecurityMonitoringState =
  | 'disabled'
  | 'running'
  | 'partial_visibility'
  | 'monitoring_unavailable';

export type SecurityOverallStatus =
  | 'protected_no_active_alerts'
  | 'informational_events'
  | 'warning'
  | 'critical_alerts'
  | 'monitoring_unavailable';

export type DetectionKind = 'rule_based' | 'statistical_baseline';

export type IpAddressRange =
  | 'private'
  | 'loopback'
  | 'link_local'
  | 'multicast'
  | 'unspecified'
  | 'public'
  | 'unknown';

export type PortClassification = 'expected' | 'custom' | 'requires_review' | 'ignored';

export type AllowlistRuleType =
  | 'process_path'
  | 'process_identity'
  | 'listening_port'
  | 'local_ip'
  | 'dns_server'
  | 'interface'
  | 'endpoint';

export interface SecurityEvidence {
  processName?: string;
  applicationKey?: string;
  executablePath?: string | null;
  pid?: number | null;
  localAddress?: string;
  localPort?: number | null;
  remoteAddress?: string;
  remotePort?: number | null;
  protocol?: string;
  connectionState?: string;
  domain?: string;
  dnsServer?: string;
  queryType?: string;
  responseCode?: string;
  interfaceName?: string | null;
  observedMetric?: string;
  observedValue?: number;
  thresholdValue?: number;
  connectionId?: string;
  endpointId?: string;
  summary?: string;
  timestampMs?: number;
}

export interface SecurityStatusTransition {
  timestampMs: number;
  fromStatus: SecurityAlertStatus | null;
  toStatus: SecurityAlertStatus;
  reason: string | null;
}

export interface SecurityInvestigationNote {
  id: string;
  timestampMs: number;
  text: string;
}

export interface SecurityAlert {
  id: string;
  dedupKey: string;
  ruleId: string;
  ruleName: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  status: SecurityAlertStatus;
  detectionKind: DetectionKind;
  title: string;
  description: string;
  caveat: string | null;
  recommendation: string;
  sourceModule: string;
  firstObservedMs: number;
  lastObservedMs: number;
  occurrenceCount: number;
  suppressedCount: number;
  primaryEvidence: SecurityEvidence;
  evidenceHistory: SecurityEvidence[];
  relatedEventIds: string[];
  statusHistory: SecurityStatusTransition[];
  notes: SecurityInvestigationNote[];
  notificationSent: boolean;
  lastNotifiedMs: number | null;
}

export interface SecurityAlertDetails {
  alert: SecurityAlert;
  relatedEvents: SecurityEvent[];
  rule: SecurityDetectionRule | null;
  relatedEndpoint: MonitoredEndpoint | null;
}

export interface SecurityEvent {
  id: string;
  timestampMs: number;
  category: SecurityCategory;
  severity: SecuritySeverity;
  eventType: string;
  title: string;
  description: string;
  sourceModule: string;
  alertId: string | null;
  evidence: SecurityEvidence;
}

export interface SecurityRuleConfig {
  id: string;
  enabled: boolean;
  severity: SecuritySeverity;
  thresholdValue: number | null;
  thresholdUnit: string | null;
  windowSeconds: number | null;
  cooldownSeconds: number;
  notifyEnabled: boolean;
}

export interface SecurityDetectionRule {
  id: string;
  name: string;
  category: SecurityCategory;
  detectionKind: DetectionKind;
  description: string;
  caveat: string;
  requiredSources: string[];
  available: boolean;
  unavailableReason: string | null;
  config: SecurityRuleConfig;
}

export interface SecurityCapabilitySource {
  sourceId: string;
  label: string;
  available: boolean;
  active: boolean;
  detail: string;
  remediationHint: string | null;
}

export interface SecurityMonitoringStatus {
  state: SecurityMonitoringState;
  enabled: boolean;
  overallStatus: SecurityOverallStatus;
  overallLabel: string;
  scopeDisclaimer: string;
  capabilities: SecurityCapabilitySource[];
  partialVisibilityReasons: string[];
  lastEvaluatedMs: number | null;
  evaluationIntervalMs: number;
  baselineReady: boolean;
  baselineSampleCount: number;
  baselineRequiredSamples: number;
  baselineObservationElapsedSecs: number;
  baselineMinObservationSecs: number;
  totalAlertsStored: number;
  totalEventsStored: number;
  dataFilePath: string;
  configFilePath: string;
}

export interface SecurityStatistics {
  totalAlerts: number;
  activeAlerts: number;
  criticalActive: number;
  highActive: number;
  mediumActive: number;
  lowActive: number;
  informationalActive: number;
  acknowledgedAlerts: number;
  investigatingAlerts: number;
  resolvedAlerts: number;
  ignoredAlerts: number;
  byCategory: Record<string, number>;
  suspiciousConnectionsCount: number;
  listeningPortsCount: number;
  reviewRequiredPortsCount: number;
  dnsAlertsCount: number;
  trafficAnomaliesCount: number;
  monitoredEndpointsCount: number;
  allowlistRulesCount: number;
  suppressedEventsCount: number;
  timestampMs: number;
}

export interface SecurityOverview {
  status: SecurityMonitoringStatus;
  statistics: SecurityStatistics;
  recentAlerts: SecurityAlert[];
  recentAnomalies: NetworkAnomaly[];
  listeningPortsSummary: ListeningPortRecord[];
  timestampMs: number;
}

export interface BaselineProcessUsage {
  applicationKey: string;
  processName: string;
  sampleCount: number;
  avgDownloadBytesSec: number;
  avgUploadBytesSec: number;
  maxObservedCombinedBytesSec: number;
  typicalConnectionCount: number;
  lastSeenMs: number;
}

export interface SecurityBaseline {
  observationStartedMs: number;
  lastUpdatedMs: number;
  sampleCount: number;
  minObservationSecs: number;
  minSamplesRequired: number;
  ready: boolean;
  avgDownloadBytesSec: number;
  avgUploadBytesSec: number;
  avgActiveConnections: number;
  avgNewConnectionsPerTick: number;
  commonEndpoints: string[];
  processProfiles: Record<string, BaselineProcessUsage>;
}

export interface NetworkAnomaly {
  id: string;
  timestampMs: number;
  detectionKind: DetectionKind;
  ruleId: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  title: string;
  description: string;
  caveat: string;
  metricName: string;
  observedValue: number;
  baselineValue: number | null;
  thresholdValue: number | null;
  processName: string | null;
  applicationKey: string | null;
  relatedAlertId: string | null;
}

export interface MonitoredEndpoint {
  id: string;
  ipAddress: string;
  addressFamily: string;
  ipRange: IpAddressRange;
  portsObserved: number[];
  protocolsObserved: string[];
  processNames: string[];
  applicationKeys: string[];
  firstSeenMs: number;
  lastSeenMs: number;
  connectionCount: number;
  observedDnsNames: string[];
  reverseDnsLabel: string;
  relatedAlertIds: string[];
  activeNow: boolean;
  allowlisted: boolean;
}

export interface EndpointDetails {
  endpoint: MonitoredEndpoint;
  relatedAlerts: SecurityAlert[];
  recentEvents: SecurityEvent[];
  visibilityNote: string;
}

export interface ListeningPortRecord {
  id: string;
  protocol: string;
  addressFamily: string;
  bindAddress: string;
  port: number;
  pid: number | null;
  processName: string;
  applicationKey: string;
  executablePath: string | null;
  interfaceName: string | null;
  exposureScope: string;
  classification: PortClassification;
  userClassified: boolean;
  serviceHint: string | null;
  firstSeenMs: number;
  lastSeenMs: number;
  activeNow: boolean;
  changeNote: string | null;
}

export interface ListeningPortEvent {
  id: string;
  timestampMs: number;
  eventType: string;
  protocol: string;
  port: number;
  bindAddress: string;
  processName: string;
  previousProcessName: string | null;
  detail: string;
}

export interface PortSecuritySnapshot {
  listeningPorts: ListeningPortRecord[];
  recentEvents: ListeningPortEvent[];
  totalActive: number;
  expectedCount: number;
  customCount: number;
  reviewRequiredCount: number;
  ignoredCount: number;
  timestampMs: number;
}

export interface AllowlistRule {
  id: string;
  ruleType: AllowlistRuleType;
  value: string;
  secondaryValue: string | null;
  protocol: string | null;
  label: string;
  reason: string;
  enabled: boolean;
  createdAtMs: number;
  lastMatchedMs: number | null;
  matchCount: number;
}

export interface NewAllowlistRuleInput {
  ruleType: AllowlistRuleType;
  value: string;
  secondaryValue?: string | null;
  protocol?: string | null;
  label?: string | null;
  reason?: string | null;
}

export interface SecurityNotificationConfig {
  enabled: boolean;
  minimumSeverity: SecuritySeverity;
  cooldownSeconds: number;
  notifyCategories: SecurityCategory[];
  osNotificationsSupported: boolean;
  notifyOnlyNewOrEscalated: boolean;
}

export interface SecuritySettings {
  monitoringEnabled: boolean;
  persistHistory: boolean;
  retentionDays: number;
  maxStoredAlerts: number;
  maxStoredEvents: number;
  alertDeduplicationSecs: number;
  baselineMinObservationSecs: number;
  baselineMinSamples: number;
  enableStatisticalBaseline: boolean;
  notifications: SecurityNotificationConfig;
  ruleConfigs: SecurityRuleConfig[];
}

export interface SecurityAlertFilter {
  search?: string;
  severity?: string;
  category?: string;
  status?: string;
  sourceModule?: string;
  limit?: number;
}

export interface SecurityEventFilter {
  search?: string;
  severity?: string;
  category?: string;
  timeRange?: string;
  limit?: number;
}

export interface SecurityNotificationDispatch {
  id: string;
  alertId: string;
  severity: SecuritySeverity;
  category: SecurityCategory;
  title: string;
  body: string;
  timestampMs: number;
}

export interface SecurityExportResult {
  success: boolean;
  format: string;
  path: string;
  recordsExported: number;
  bytesWritten: number;
  error: string | null;
}

export interface SecurityStreamPayload {
  overview: SecurityOverview;
  newAlerts: SecurityAlert[];
  updatedAlerts: SecurityAlert[];
  newEvents: SecurityEvent[];
  notifications: SecurityNotificationDispatch[];
  timestampMs: number;
}
