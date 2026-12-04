export type NetworkAttributionState =
  | 'fully_supported'
  | 'partially_supported'
  | 'permission_required'
  | 'unsupported'
  | 'monitoring_unavailable';

export interface NetworkAttributionStatus {
  state: NetworkAttributionState;
  label: string;
  level: 'full' | 'partial' | 'connections_only' | 'unavailable';
  perProcessBytesSupported: boolean;
  socketOwnershipSupported: boolean;
  isElevated: boolean;
  platformMethod: string;
  kernelSupport: string;
  limitationReason: string | null;
  remediationHint: string | null;
  unreadableProcessCount: number;
}

export interface ProcessIdentity {
  applicationKey: string;
  instanceKey: string;
  pid: number;
  ppid: number | null;
  name: string;
  executablePath: string | null;
  startTimeSecs: number | null;
  startTimeLabel: string | null;
  uptimeSeconds: number | null;
  platformIdentity: string;
}

export type ApplicationTimePeriod = '5m' | '30m' | '1h' | '24h' | '7d' | '30d';

export type AppUsageStatusFilter = 'all' | 'active' | 'inactive';

export type AppUsageSortField =
  | 'downloadSpeed'
  | 'uploadSpeed'
  | 'totalTraffic'
  | 'received'
  | 'transmitted'
  | 'name'
  | 'pid'
  | 'status';

export interface UsageWindowSummary {
  downloadedBytes: number;
  uploadedBytes: number;
  totalBytes: number;
  measuredAppsCount: number;
}

export interface ProcessNetworkHistoryPoint {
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

export interface ApplicationProcessHistorySummary {
  applicationKey: string;
  instanceKey: string;
  pid: number;
  name: string;
  executablePath: string | null;
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  lastSeenMs: number;
  sessionsCount: number;
  isMeasured: boolean;
}

export interface ProcessNetworkHistory {
  applicationKey: string;
  pid: number | null;
  instanceKey: string | null;
  name: string;
  executablePath: string | null;
  period: ApplicationTimePeriod | string;
  points: ProcessNetworkHistoryPoint[];
  totalDownloadedBytes: number;
  totalUploadedBytes: number;
  peakDownloadBytesSec: number;
  peakUploadBytesSec: number;
  sessionsCount: number;
  isMeasured: boolean;
}

export interface ApplicationNetworkSummary {
  period: ApplicationTimePeriod | string;
  activeApplicationsCount: number;
  measuredApplicationsCount: number;
  totalDownloadSpeedBytesSec: number | null;
  totalUploadSpeedBytesSec: number | null;
  totalDownloadedBytes: number | null;
  totalUploadedBytes: number | null;
  topConsumer: ApplicationProcessHistorySummary | null;
  topDownloadApps: ApplicationProcessHistorySummary[];
  topUploadApps: ApplicationProcessHistorySummary[];
  topTotalApps: ApplicationProcessHistorySummary[];
  dailyUsage: UsageWindowSummary;
  weeklyUsage: UsageWindowSummary;
  monthlyUsage: UsageWindowSummary;
  attributionStatus: NetworkAttributionStatus;
  timestamp: number;
}

export interface ApplicationAlertRule {
  muted: boolean;
  downloadThresholdBytesSec: number | null;
  uploadThresholdBytesSec: number | null;
  totalDataThresholdBytes: number | null;
}

export interface ApplicationAlertConfig {
  enabled: boolean;
  downloadThresholdBytesSec: number | null;
  uploadThresholdBytesSec: number | null;
  totalDataThresholdBytes: number | null;
  alertOnNewActivity: boolean;
  cooldownSeconds: number;
  perAppRules: Record<string, ApplicationAlertRule>;
}

export type ApplicationAlertKind =
  | 'download_speed'
  | 'upload_speed'
  | 'total_data'
  | 'new_activity';

export interface ApplicationAlertEvent {
  id: string;
  timestamp: number;
  applicationKey: string;
  pid: number;
  appName: string;
  kind: ApplicationAlertKind;
  message: string;
  observedValue: number;
  thresholdValue: number | null;
}
