/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CpuStats,
  MemoryStats,
  GpuStats,
  DiskStats,
  NetworkStats,
  NetworkInterface,
  NetworkTrafficOverview,
  NetworkConnection,
  NetworkHistoryResponse,
  NetworkInterfaceDetails,
  NetworkStatistics,
  ProcessNetworkDetails,
  ProcessNetworkHistory,
  ProcessNetworkStreamPayload,
  ProcessNetworkUsage,
  ApplicationNetworkSummary,
  ApplicationTimePeriod,
  ConnectionDetails,
  ConnectionEvent,
  ConnectionHistoryResponse,
  ConnectionMonitoringStatus,
  ConnectionStatistics,
  ConnectionsStreamPayload,
  ConnectionTimePeriod,
  NetworkAttributionStatus,
  NetworkStreamPayload,
  NetworkTimePeriod,
  PacketCaptureConfig,
  PacketCaptureInterface,
  PacketCapturePermissions,
  PacketCaptureStatus,
  PacketDetails,
  PacketExportProgress,
  PacketExportResult,
  PacketFilter,
  PacketMetadata,
  PacketStatistics,
  PacketStreamBatch,
  BpfValidationResult,
  WifiInterface,
  WifiCapabilities,
  WifiConnection,
  WifiScanStatus,
  WifiScanResult,
  WifiScanError,
  WifiNetwork,
  WifiAccessPointDetails,
  WifiSignalMeasurement,
  WifiSignalHistory,
  WifiChannelAnalysis,
  WifiBandStatistics,
  WifiHistoryResponse,
  WifiSecurityGuideItem,
  DnsMonitoringStatus,
  DnsTransaction,
  DnsTransactionDetails,
  DnsQueryFilter,
  DnsServerConfiguration,
  DnsStatistics,
  DnsDomainAnalytics,
  DnsDomainDetails,
  DnsPerformanceMetrics,
  DnsHistoryResponse,
  DnsPrivacySettings,
  DnsExportResult,
  DnsDiagnosticsReport,
  DnsCacheInfo,
  DnsStreamBatch,
  SystemInfo,
  SystemOverview,
  PingResult,
} from '../types/system';
import type {
  AllowlistRule,
  EndpointDetails,
  ListeningPortRecord,
  MonitoredEndpoint,
  NetworkAnomaly,
  NewAllowlistRuleInput,
  PortClassification,
  PortSecuritySnapshot,
  SecurityAlert,
  SecurityAlertDetails,
  SecurityAlertFilter,
  SecurityBaseline,
  SecurityDetectionRule,
  SecurityEvent,
  SecurityEventFilter,
  SecurityExportResult,
  SecurityMonitoringStatus,
  SecurityNotificationDispatch,
  SecurityOverview,
  SecurityRuleConfig,
  SecuritySettings,
  SecurityStatistics,
} from '../types/security';
import type {
  JitterMeasurement,
  LatencyMeasurement,
  LatencyMethod,
  LatencyStatistics,
  NetworkMonitoringSettings,
  NetworkQualityDashboard,
  NetworkQualityHistory,
  NetworkStabilityStatus,
  NewSpeedTestServerInput,
  PacketLossMeasurement,
  PacketLossSessionConfig,
  QualityNotificationDispatch,
  SpeedTestConfig,
  SpeedTestExportResult,
  SpeedTestProgress,
  SpeedTestResult,
  SpeedTestServer,
} from '../types/speed-test';
import type {
  DeviceDetails,
  DeviceDiscoveryDashboard,
  DeviceDiscoveryInterface,
  DeviceDiscoveryPermissions,
  DeviceDiscoveryProgress,
  DeviceDiscoverySettings,
  DeviceDiscoveryStatistics,
  DeviceDiscoveryStatus,
  DeviceEvent,
  DeviceExportResult,
  DeviceExportScope,
  DeviceFilter,
  DeviceHistory,
  DeviceUpdateInput,
  DiscoveryMethod,
  NetworkDevice,
  OuiImportResult,
} from '../types/devices';
import type {
  AnalyticsFilterQuery,
  NetworkAnalyticsCoverage,
  NetworkAnalyticsExportResult,
  NetworkAnalyticsOverview,
  NetworkAnalyticsReport,
  NetworkAnalyticsReportRequest,
  NetworkAnalyticsSettings,
  NetworkApplicationAnalytics,
  NetworkConversation,
  NetworkDeviceAnalytics,
  NetworkDnsAnalytics,
  NetworkEndpointAnalytics,
  NetworkProtocolStatistics,
  NetworkQualityAnalytics,
  NetworkTimelinePoint,
  NetworkTrafficAnalytics,
  NetworkTrafficSeries,
  NetworkWifiAnalytics,
} from '../types/analytics';
import type {
  PcapAnalysisProgress,
  PcapAnalysisStatus,
  PcapConversation,
  PcapExportOptions,
  PcapExportResult,
  PcapFileMetadata,
  PcapFilter,
  PcapFilterValidationResult,
  PcapPacketDetails,
  PcapPacketPage,
  PcapStatistics,
  SavedNetworkFilter,
} from '../types/pcap';
import { ProcessInfo } from '../types/process';
import {
  isTauriEnvironment,
  invokeTauriCommand,
  listenToTauriStream,
  getTauriIpcStats,
  runIpcBenchmark,
  TauriIpcStats,
} from './tauriBridge';
import type { UnlistenFn } from '@tauri-apps/api/event';

export interface ISystemMonitorService {
  getSystemOverview(): Promise<SystemOverview>;
  getCpuStats(): Promise<CpuStats>;
  getMemoryStats(): Promise<MemoryStats>;
  getGpuStats(): Promise<GpuStats[]>;
  getDiskStats(): Promise<DiskStats[]>;
  getNetworkStats(): Promise<NetworkStats>;
  getSystemInfo(): Promise<SystemInfo>;
  getProcesses(): Promise<ProcessInfo[]>;
  killProcess(pid: number): Promise<{ success: boolean; message: string }>;
  setPollingInterval(intervalMs: number): Promise<void>;
  subscribeToOverviewStream(handler: (overview: SystemOverview) => void): Promise<UnlistenFn>;
  pingTarget(target: string, port?: number): Promise<PingResult>;
  isTauriAvailable(): boolean;
  getIpcStats(turbo?: boolean): TauriIpcStats;
  runBenchmark(): Promise<{
    avgLatencyMs: number;
    minLatencyMs: number;
    maxLatencyMs: number;
    opsPerSec: number;
  }>;

  // Enhanced Network Monitoring APIs
  setNetworkMonitoringActive(active: boolean, intervalMs?: number): Promise<void>;
  subscribeToNetworkStream(handler: (payload: NetworkStreamPayload) => void): Promise<UnlistenFn>;
  subscribeToProcessNetworkStream(
    handler: (payload: ProcessNetworkStreamPayload) => void
  ): Promise<UnlistenFn>;
  getNetworkInterfaces(): Promise<NetworkInterface[]>;
  getNetworkOverview(): Promise<NetworkTrafficOverview>;
  getNetworkProcesses(): Promise<ProcessNetworkUsage[]>;
  getProcessNetworkUsage(pid: number): Promise<ProcessNetworkUsage | null>;
  getNetworkConnections(): Promise<NetworkConnection[]>;
  getProcessNetworkDetails(pid: number): Promise<ProcessNetworkDetails | null>;
  getProcessNetworkHistory(
    period?: ApplicationTimePeriod,
    pid?: number | null,
    applicationKey?: string | null
  ): Promise<ProcessNetworkHistory>;
  getTopNetworkProcesses(
    period?: ApplicationTimePeriod,
    limit?: number
  ): Promise<ApplicationNetworkSummary>;
  getNetworkAttributionStatus(): Promise<NetworkAttributionStatus>;
  setNetworkInterface(interfaceName: string): Promise<string>;
  setIncludeVirtualInterfaces(include: boolean): Promise<boolean>;
  getNetworkStatistics(interfaceName?: string): Promise<NetworkStatistics>;
  getNetworkInterfaceDetails(
    interfaceName: string,
    period?: NetworkTimePeriod
  ): Promise<NetworkInterfaceDetails | null>;
  getNetworkHistory(period: NetworkTimePeriod, interfaceName?: string): Promise<NetworkHistoryResponse>;

  // Phase 3 Connection Inspector APIs
  subscribeToConnectionsStream(handler: (payload: ConnectionsStreamPayload) => void): Promise<UnlistenFn>;
  subscribeToConnectionEvents(handler: (events: ConnectionEvent[]) => void): Promise<UnlistenFn>;
  getConnectionsStreamSnapshot(): Promise<ConnectionsStreamPayload>;
  getConnectionDetails(connectionId: string): Promise<ConnectionDetails | null>;
  getConnectionHistory(
    period?: ConnectionTimePeriod,
    filters?: {
      protocol?: string;
      eventType?: string;
      application?: string;
      remoteIp?: string;
      port?: number;
    }
  ): Promise<ConnectionHistoryResponse>;
  getListeningSockets(): Promise<NetworkConnection[]>;
  getConnectionStatistics(): Promise<ConnectionStatistics>;
  getConnectionMonitoringStatus(): Promise<ConnectionMonitoringStatus>;

  // Phase 4 Live Packet Monitor APIs
  subscribeToPacketStream(handler: (batch: PacketStreamBatch) => void): Promise<UnlistenFn>;
  subscribeToPacketCaptureStatus(handler: (status: PacketCaptureStatus) => void): Promise<UnlistenFn>;
  subscribeToPacketStatisticsStream(handler: (stats: PacketStatistics) => void): Promise<UnlistenFn>;
  subscribeToPacketCaptureError(handler: (error: string) => void): Promise<UnlistenFn>;
  subscribeToPacketExportProgress(handler: (progress: PacketExportProgress) => void): Promise<UnlistenFn>;
  getPacketCaptureInterfaces(): Promise<PacketCaptureInterface[]>;
  getPacketCapturePermissions(): Promise<PacketCapturePermissions>;
  getPacketCaptureStatus(): Promise<PacketCaptureStatus>;
  startPacketCapture(config: PacketCaptureConfig): Promise<PacketCaptureStatus>;
  stopPacketCapture(): Promise<PacketCaptureStatus>;
  pausePacketDisplay(): Promise<PacketCaptureStatus>;
  resumePacketDisplay(): Promise<PacketCaptureStatus>;
  clearPacketCapture(): Promise<PacketCaptureStatus>;
  getCapturedPackets(limit?: number): Promise<PacketMetadata[]>;
  getPacketDetails(packetId: number): Promise<PacketDetails | null>;
  applyPacketDisplayFilter(filter: PacketFilter): Promise<PacketMetadata[]>;
  applyPacketCaptureFilter(filterExpr: string): Promise<BpfValidationResult>;
  getPacketStatistics(rangeSecs?: number): Promise<PacketStatistics>;
  exportPacketCapture(
    format: 'pcap' | 'pcapng',
    filePath?: string
  ): Promise<PacketExportResult>;

  // Phase 5 Wi-Fi Analyzer APIs
  setWifiMonitoringActive(active: boolean): Promise<boolean>;
  subscribeToWifiConnectionStream(handler: (conn: WifiConnection) => void): Promise<UnlistenFn>;
  subscribeToWifiSignalStream(handler: (sig: WifiSignalMeasurement) => void): Promise<UnlistenFn>;
  subscribeToWifiScanStarted(handler: (status: WifiScanStatus) => void): Promise<UnlistenFn>;
  subscribeToWifiScanCompleted(handler: (res: WifiScanResult | WifiScanStatus) => void): Promise<UnlistenFn>;
  subscribeToWifiScanError(handler: (err: WifiScanError) => void): Promise<UnlistenFn>;
  subscribeToWifiNetworksUpdated(handler: (nets: WifiNetwork[]) => void): Promise<UnlistenFn>;
  getWifiInterfaces(): Promise<WifiInterface[]>;
  setWifiInterface(interfaceName: string | null): Promise<void>;
  getWifiCapabilities(forceRefresh?: boolean): Promise<WifiCapabilities>;
  getWifiConnection(interfaceName?: string): Promise<WifiConnection>;
  getWifiScanStatus(): Promise<WifiScanStatus>;
  scanWifiNetworks(interfaceName?: string, forceRescan?: boolean): Promise<WifiScanResult>;
  stopWifiScan(): Promise<WifiScanStatus>;
  setWifiAutoScanConfig(enabled: boolean, intervalSecs?: number): Promise<WifiScanStatus>;
  getWifiNetworks(): Promise<WifiNetwork[]>;
  getWifiNetworkDetails(networkId: string): Promise<WifiAccessPointDetails | null>;
  getWifiSignal(): Promise<WifiSignalMeasurement | null>;
  getWifiSignalHistory(rangeSecs?: number): Promise<WifiSignalHistory>;
  getWifiChannelAnalysis(): Promise<WifiChannelAnalysis>;
  getWifiBandStatistics(): Promise<WifiBandStatistics>;
  getWifiHistory(period?: string): Promise<WifiHistoryResponse>;
  setWifiRetentionDays(days: number): Promise<number>;
  clearWifiHistory(): Promise<WifiHistoryResponse>;
  getWifiSecurityGuide(): Promise<WifiSecurityGuideItem[]>;

  // Phase 6 DNS Monitor APIs
  subscribeToDnsQueryStream(handler: (batch: DnsStreamBatch) => void): Promise<UnlistenFn>;
  subscribeToDnsStatisticsStream(handler: (stats: DnsStatistics) => void): Promise<UnlistenFn>;
  subscribeToDnsPerformanceStream(handler: (perf: DnsPerformanceMetrics) => void): Promise<UnlistenFn>;
  subscribeToDnsMonitorStatus(handler: (status: DnsMonitoringStatus) => void): Promise<UnlistenFn>;
  subscribeToDnsMonitorError(handler: (err: string) => void): Promise<UnlistenFn>;
  subscribeToDnsDiagnosticCompleted(handler: (report: DnsDiagnosticsReport) => void): Promise<UnlistenFn>;
  getDnsMonitorStatus(): Promise<DnsMonitoringStatus>;
  startDnsMonitoring(interfaceName?: string | null): Promise<DnsMonitoringStatus>;
  stopDnsMonitoring(): Promise<DnsMonitoringStatus>;
  getDnsQueries(filter?: DnsQueryFilter): Promise<DnsTransaction[]>;
  getDnsQueryDetails(queryId: number): Promise<DnsTransactionDetails | null>;
  getDnsServers(): Promise<DnsServerConfiguration>;
  getDnsStatistics(): Promise<DnsStatistics>;
  getDnsDomainAnalytics(window?: string): Promise<DnsDomainAnalytics>;
  getDnsDomainDetails(domain: string): Promise<DnsDomainDetails>;
  getDnsPerformance(window?: string, dnsServer?: string, queryType?: string): Promise<DnsPerformanceMetrics>;
  getDnsHistory(period?: string, limit?: number): Promise<DnsHistoryResponse>;
  setDnsRetentionDays(days: number): Promise<number>;
  setDnsPrivacyConfig(
    persistHistory: boolean,
    retentionDays: number,
    maxInMemoryQueries?: number
  ): Promise<DnsPrivacySettings>;
  clearDnsHistory(): Promise<DnsHistoryResponse>;
  exportDnsHistory(format: 'csv' | 'json', filePath?: string): Promise<DnsExportResult>;
  getDnsDiagnostics(): Promise<DnsDiagnosticsReport>;
  runDnsDiagnostic(targetServer?: string, testDomain?: string): Promise<DnsDiagnosticsReport>;
  getDnsCacheInformation(): Promise<DnsCacheInfo>;

  // Phase 7 Network Security Monitor APIs
  subscribeToSecurityOverviewStream(handler: (overview: SecurityOverview) => void): Promise<UnlistenFn>;
  subscribeToSecurityMonitorStatus(handler: (status: SecurityMonitoringStatus) => void): Promise<UnlistenFn>;
  subscribeToSecurityStatisticsStream(handler: (stats: SecurityStatistics) => void): Promise<UnlistenFn>;
  subscribeToSecurityAlertCreated(handler: (alert: SecurityAlert) => void): Promise<UnlistenFn>;
  subscribeToSecurityAlertUpdated(handler: (alert: SecurityAlert) => void): Promise<UnlistenFn>;
  subscribeToSecurityEventStream(handler: (events: SecurityEvent[]) => void): Promise<UnlistenFn>;
  subscribeToSecurityNotificationDispatch(handler: (notif: SecurityNotificationDispatch) => void): Promise<UnlistenFn>;
  getSecurityOverview(): Promise<SecurityOverview>;
  getSecurityStatus(): Promise<SecurityMonitoringStatus>;
  getSecurityStatistics(): Promise<SecurityStatistics>;
  getSecurityAlerts(filter?: SecurityAlertFilter): Promise<SecurityAlert[]>;
  getSecurityAlertDetails(alertId: string): Promise<SecurityAlertDetails | null>;
  updateSecurityAlertStatus(alertId: string, status: string, reason?: string): Promise<SecurityAlert>;
  addSecurityAlertNote(alertId: string, note: string): Promise<SecurityAlert>;
  getSecurityEvents(filter?: SecurityEventFilter): Promise<SecurityEvent[]>;
  getSecurityRules(): Promise<SecurityDetectionRule[]>;
  updateSecurityRule(rule: SecurityRuleConfig): Promise<SecurityDetectionRule[]>;
  getSecuritySettings(): Promise<SecuritySettings>;
  updateSecuritySettings(settings: SecuritySettings): Promise<SecuritySettings>;
  setSecurityMonitoringEnabled(enabled: boolean): Promise<SecurityMonitoringStatus>;
  getSecurityAllowlist(): Promise<AllowlistRule[]>;
  addSecurityAllowlistRule(input: NewAllowlistRuleInput): Promise<AllowlistRule>;
  removeSecurityAllowlistRule(id: string): Promise<boolean>;
  toggleSecurityAllowlistRule(id: string, enabled: boolean): Promise<AllowlistRule | null>;
  getSecurityListeningPorts(): Promise<PortSecuritySnapshot>;
  classifySecurityListeningPort(portKey: string, classification: PortClassification): Promise<ListeningPortRecord>;
  getSecurityEndpoints(): Promise<MonitoredEndpoint[]>;
  getSecurityEndpointDetails(ipOrId: string): Promise<EndpointDetails | null>;
  getSecurityBaseline(): Promise<SecurityBaseline>;
  resetSecurityBaseline(): Promise<SecurityBaseline>;
  getSecurityAnomalies(): Promise<NetworkAnomaly[]>;
  clearSecurityHistory(): Promise<SecurityOverview>;
  exportSecurityAlerts(format: 'csv' | 'json', filePath?: string): Promise<SecurityExportResult>;

  // Phase 8 Network Speed & Quality APIs
  subscribeToSpeedTestProgress(handler: (progress: SpeedTestProgress) => void): Promise<UnlistenFn>;
  subscribeToSpeedTestCompleted(handler: (result: SpeedTestResult) => void): Promise<UnlistenFn>;
  subscribeToSpeedTestError(handler: (error: string) => void): Promise<UnlistenFn>;
  subscribeToQualityLatencySample(handler: (sample: LatencyMeasurement) => void): Promise<UnlistenFn>;
  subscribeToQualityStabilityStatus(handler: (status: NetworkStabilityStatus) => void): Promise<UnlistenFn>;
  subscribeToQualityPacketLossUpdate(handler: (loss: PacketLossMeasurement) => void): Promise<UnlistenFn>;
  subscribeToQualityNotificationDispatch(handler: (notif: QualityNotificationDispatch) => void): Promise<UnlistenFn>;
  getNetworkQualityDashboard(window?: string): Promise<NetworkQualityDashboard>;
  startNetworkSpeedTest(config?: Partial<SpeedTestConfig>): Promise<SpeedTestResult>;
  cancelNetworkSpeedTest(): Promise<SpeedTestProgress>;
  getSpeedTestProgress(): Promise<SpeedTestProgress>;
  refreshSpeedTestServers(): Promise<SpeedTestServer[]>;
  addSpeedTestServer(input: NewSpeedTestServerInput): Promise<SpeedTestServer[]>;
  removeSpeedTestServer(serverId: string): Promise<SpeedTestServer[]>;
  selectSpeedTestServer(serverId: string): Promise<SpeedTestServer>;
  measureLatencyNow(
    host: string,
    port?: number | null,
    method?: LatencyMethod,
    httpUrl?: string | null
  ): Promise<LatencyMeasurement>;
  getLatencyStatistics(window?: string, targetId?: string | null): Promise<LatencyStatistics>;
  getJitterMetrics(window?: string, targetId?: string | null): Promise<JitterMeasurement>;
  startPacketLossMonitor(config: PacketLossSessionConfig): Promise<PacketLossMeasurement>;
  stopPacketLossMonitor(): Promise<PacketLossMeasurement>;
  getPacketLossStatus(): Promise<PacketLossMeasurement>;
  getNetworkStabilityStatus(): Promise<NetworkStabilityStatus>;
  getNetworkQualityHistory(period?: string): Promise<NetworkQualityHistory>;
  getNetworkQualitySettings(): Promise<NetworkMonitoringSettings>;
  updateNetworkQualitySettings(settings: NetworkMonitoringSettings): Promise<NetworkMonitoringSettings>;
  clearNetworkQualityHistory(): Promise<NetworkQualityHistory>;
  exportNetworkQualityHistory(
    format: 'csv' | 'json',
    filePath?: string
  ): Promise<SpeedTestExportResult>;

  // Phase 9 Network Device Discovery APIs
  subscribeToDeviceDiscoveryStarted(handler: (status: DeviceDiscoveryStatus) => void): Promise<UnlistenFn>;
  subscribeToDeviceDiscoveryProgress(handler: (progress: DeviceDiscoveryProgress) => void): Promise<UnlistenFn>;
  subscribeToDeviceDiscoveryCompleted(handler: (dashboard: DeviceDiscoveryDashboard) => void): Promise<UnlistenFn>;
  subscribeToDeviceDiscoveryError(handler: (error: string) => void): Promise<UnlistenFn>;
  subscribeToDeviceDiscovered(handler: (device: NetworkDevice) => void): Promise<UnlistenFn>;
  subscribeToDeviceUpdated(handler: (device: NetworkDevice) => void): Promise<UnlistenFn>;
  subscribeToDeviceStatusChanged(handler: (event: DeviceEvent) => void): Promise<UnlistenFn>;
  subscribeToDeviceHistoryUpdated(handler: (history: DeviceHistory) => void): Promise<UnlistenFn>;
  getDeviceDiscoveryDashboard(interfaceName?: string | null): Promise<DeviceDiscoveryDashboard>;
  getDeviceDiscoveryInterfaces(): Promise<DeviceDiscoveryInterface[]>;
  getDeviceDiscoveryStatus(): Promise<DeviceDiscoveryStatus>;
  getDeviceDiscoveryPermissions(): Promise<DeviceDiscoveryPermissions>;
  startDeviceDiscovery(
    interfaceName?: string | null,
    method?: DiscoveryMethod | null,
    tcpPorts?: number[] | null
  ): Promise<DeviceDiscoveryDashboard>;
  stopDeviceDiscovery(): Promise<DeviceDiscoveryStatus>;
  refreshDiscoveredDevices(interfaceName?: string | null): Promise<DeviceDiscoveryDashboard>;
  getDiscoveredDevices(filter?: DeviceFilter | null): Promise<NetworkDevice[]>;
  getUnknownDevices(): Promise<NetworkDevice[]>;
  getDeviceDetails(deviceId: string): Promise<DeviceDetails | null>;
  updateDiscoveredDevice(input: DeviceUpdateInput): Promise<NetworkDevice>;
  probeSingleDevice(
    deviceId: string,
    includeTcpPorts?: boolean,
    tcpPorts?: number[] | null
  ): Promise<NetworkDevice>;
  getDeviceDiscoveryHistory(period?: string | null, deviceId?: string | null): Promise<DeviceHistory>;
  getDeviceDiscoveryStatistics(): Promise<DeviceDiscoveryStatistics>;
  getDeviceDiscoverySettings(): Promise<DeviceDiscoverySettings>;
  updateDeviceDiscoverySettings(settings: DeviceDiscoverySettings): Promise<DeviceDiscoverySettings>;
  setAutoDiscoveryConfig(enabled: boolean, intervalSecs?: number | null): Promise<DeviceDiscoverySettings>;
  clearDeviceDiscoveryHistory(): Promise<DeviceHistory>;
  importOuiVendorDatabase(filePath: string): Promise<OuiImportResult>;
  exportDiscoveredDevices(
    format: 'csv' | 'json',
    scope?: DeviceExportScope,
    selectedIds?: string[],
    filePath?: string
  ): Promise<DeviceExportResult>;
  setDeviceDiscoveryInterface(interfaceName: string): Promise<string>;

  // Phase 10 Network Analytics & PCAP Analysis APIs
  subscribeToNetworkAnalyticsUpdated(handler: (payload: any) => void): Promise<UnlistenFn>;
  subscribeToNetworkAnalyticsReportReady(handler: (report: NetworkAnalyticsReport) => void): Promise<UnlistenFn>;
  subscribeToPcapAnalysisStarted(handler: (payload: any) => void): Promise<UnlistenFn>;
  subscribeToPcapAnalysisProgress(handler: (progress: PcapAnalysisProgress) => void): Promise<UnlistenFn>;
  subscribeToPcapAnalysisCompleted(handler: (meta: PcapFileMetadata) => void): Promise<UnlistenFn>;
  subscribeToPcapAnalysisCancelled(handler: (message: string) => void): Promise<UnlistenFn>;
  subscribeToPcapAnalysisError(handler: (error: string) => void): Promise<UnlistenFn>;
  subscribeToPcapExportProgress(handler: (progress: PacketExportProgress) => void): Promise<UnlistenFn>;

  getNetworkAnalyticsOverview(filter?: AnalyticsFilterQuery): Promise<NetworkAnalyticsOverview>;
  getNetworkAnalyticsTraffic(filter?: AnalyticsFilterQuery): Promise<NetworkTrafficAnalytics>;
  getNetworkAnalyticsTrafficSeries(filter?: AnalyticsFilterQuery): Promise<NetworkTrafficSeries>;
  getNetworkAnalyticsProtocols(filter?: AnalyticsFilterQuery): Promise<NetworkProtocolStatistics>;
  getNetworkAnalyticsApplications(filter?: AnalyticsFilterQuery): Promise<NetworkApplicationAnalytics>;
  getNetworkAnalyticsEndpoints(filter?: AnalyticsFilterQuery): Promise<NetworkEndpointAnalytics>;
  getNetworkAnalyticsDns(filter?: AnalyticsFilterQuery): Promise<NetworkDnsAnalytics>;
  getNetworkAnalyticsDevices(filter?: AnalyticsFilterQuery): Promise<NetworkDeviceAnalytics>;
  getNetworkAnalyticsWifi(filter?: AnalyticsFilterQuery): Promise<NetworkWifiAnalytics>;
  getNetworkAnalyticsQuality(filter?: AnalyticsFilterQuery): Promise<NetworkQualityAnalytics>;
  getNetworkAnalyticsConversations(filter?: AnalyticsFilterQuery): Promise<NetworkConversation[]>;
  getNetworkAnalyticsTimeline(filter?: AnalyticsFilterQuery): Promise<NetworkTimelinePoint[]>;
  getNetworkAnalyticsCoverage(filter?: AnalyticsFilterQuery): Promise<NetworkAnalyticsCoverage>;
  generateNetworkAnalyticsReport(request: NetworkAnalyticsReportRequest): Promise<NetworkAnalyticsReport>;
  listNetworkAnalyticsReports(): Promise<NetworkAnalyticsReport[]>;
  exportNetworkAnalyticsSection(
    section: string,
    format: 'json' | 'csv' | 'markdown',
    filePath?: string,
    filter?: AnalyticsFilterQuery
  ): Promise<NetworkAnalyticsExportResult>;
  getNetworkAnalyticsSettings(): Promise<NetworkAnalyticsSettings>;
  updateNetworkAnalyticsSettings(settings: NetworkAnalyticsSettings): Promise<NetworkAnalyticsSettings>;
  listSavedNetworkFilters(scope?: 'analytics' | 'pcap'): Promise<SavedNetworkFilter[]>;
  saveNetworkFilter(
    name: string,
    scope: 'analytics' | 'pcap',
    description: string,
    filter: PcapFilter
  ): Promise<SavedNetworkFilter>;
  deleteSavedNetworkFilter(id: string): Promise<boolean>;
  clearNetworkAnalyticsHistory(): Promise<void>;

  loadPcapFile(filePath: string): Promise<PcapFileMetadata>;
  uploadPcapFile(file: File): Promise<PcapFileMetadata>;
  cancelPcapAnalysis(): Promise<void>;
  getPcapAnalysisStatus(captureId?: string): Promise<PcapAnalysisStatus>;
  getPcapFileMetadata(captureId?: string): Promise<PcapFileMetadata | null>;
  getRecentPcapFiles(): Promise<PcapFileMetadata[]>;
  validatePcapFilter(captureId: string | undefined, filter: PcapFilter): Promise<PcapFilterValidationResult>;
  getPcapPackets(
    captureId?: string,
    filter?: PcapFilter,
    offset?: number,
    limit?: number,
    sortBy?: string,
    sortOrder?: 'asc' | 'desc'
  ): Promise<PcapPacketPage>;
  getPcapPacketDetails(captureId: string | undefined, packetId: number): Promise<PcapPacketDetails>;
  getPcapConversations(captureId?: string): Promise<PcapConversation[]>;
  getPcapStatistics(captureId?: string, filter?: PcapFilter): Promise<PcapStatistics>;
  exportPcapSubset(options: PcapExportOptions, filter?: PcapFilter): Promise<PcapExportResult>;
  closePcapCapture(captureId?: string): Promise<void>;
}

class RealSystemMonitorService implements ISystemMonitorService {
  isTauriAvailable(): boolean {
    return isTauriEnvironment();
  }

  getIpcStats(turbo: boolean = false): TauriIpcStats {
    return getTauriIpcStats(turbo);
  }

  async runBenchmark() {
    return await runIpcBenchmark(25);
  }

  async setPollingInterval(intervalMs: number): Promise<void> {
    if (this.isTauriAvailable()) {
      try {
        await invokeTauriCommand<number>('set_polling_interval', { intervalMs });
      } catch (err) {
        console.warn('[SystemMonitor] Failed to update Tauri polling interval:', err);
      }
    }
  }

  async subscribeToOverviewStream(handler: (overview: SystemOverview) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<SystemOverview>('system_metrics_stream', handler);
  }

  async setNetworkMonitoringActive(active: boolean, intervalMs?: number): Promise<void> {
    if (this.isTauriAvailable()) {
      try {
        await invokeTauriCommand<boolean>('set_network_monitoring_active', {
          active,
          intervalMs: intervalMs ?? null,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Failed to toggle network monitoring state:', err);
      }
    }
  }

  async subscribeToNetworkStream(handler: (payload: NetworkStreamPayload) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<NetworkStreamPayload>('network_metrics_stream', handler);
  }

  async subscribeToProcessNetworkStream(
    handler: (payload: ProcessNetworkStreamPayload) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<ProcessNetworkStreamPayload>(
      'process_network_metrics_stream',
      handler
    );
  }

  async getNetworkInterfaces(): Promise<NetworkInterface[]> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkInterface[]>('get_network_interfaces');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_interfaces fallback:', err);
      }
    }
    const res = await fetch('/api/network/interfaces');
    if (!res.ok) throw new Error(`Failed to fetch network interfaces: ${res.statusText}`);
    return await res.json();
  }

  async getNetworkOverview(): Promise<NetworkTrafficOverview> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkTrafficOverview>('get_network_overview');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_overview fallback:', err);
      }
    }
    const res = await fetch('/api/network/overview');
    if (!res.ok) throw new Error(`Failed to fetch network overview: ${res.statusText}`);
    return await res.json();
  }

  async getNetworkProcesses(): Promise<ProcessNetworkUsage[]> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ProcessNetworkUsage[]>('get_network_processes');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_processes fallback:', err);
      }
    }
    const res = await fetch('/api/network/processes');
    if (!res.ok) throw new Error(`Failed to fetch network processes: ${res.statusText}`);
    return await res.json();
  }

  async getProcessNetworkUsage(pid: number): Promise<ProcessNetworkUsage | null> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ProcessNetworkUsage | null>('get_process_network_usage', {
          pid,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_process_network_usage fallback:', err);
      }
    }
    const res = await fetch(`/api/network/process/${pid}/usage`);
    if (!res.ok) return null;
    return await res.json();
  }

  async getNetworkConnections(): Promise<NetworkConnection[]> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkConnection[]>('get_network_connections');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_connections fallback:', err);
      }
    }
    const res = await fetch('/api/network/connections');
    if (!res.ok) throw new Error(`Failed to fetch network connections: ${res.statusText}`);
    return await res.json();
  }

  async getProcessNetworkDetails(pid: number): Promise<ProcessNetworkDetails | null> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ProcessNetworkDetails | null>('get_process_network_details', {
          pid,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_process_network_details fallback:', err);
      }
    }
    const res = await fetch(`/api/network/process/${pid}`);
    if (!res.ok) return null;
    return await res.json();
  }

  async getProcessNetworkHistory(
    period: ApplicationTimePeriod = '1h',
    pid?: number | null,
    applicationKey?: string | null
  ): Promise<ProcessNetworkHistory> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ProcessNetworkHistory>('get_process_network_history', {
          period,
          pid: pid ?? null,
          applicationKey: applicationKey ?? null,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_process_network_history fallback:', err);
      }
    }
    const params = new URLSearchParams({ period });
    if (pid != null) params.set('pid', String(pid));
    if (applicationKey) params.set('applicationKey', applicationKey);
    const res = await fetch(`/api/network/applications/process-history?${params.toString()}`);
    if (!res.ok) throw new Error(`Failed to fetch process network history: ${res.statusText}`);
    return await res.json();
  }

  async getTopNetworkProcesses(
    period: ApplicationTimePeriod = '24h',
    limit = 15
  ): Promise<ApplicationNetworkSummary> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ApplicationNetworkSummary>('get_top_network_processes', {
          period,
          limit,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_top_network_processes fallback:', err);
      }
    }
    const params = new URLSearchParams({ period, limit: String(limit) });
    const res = await fetch(`/api/network/applications/history?${params.toString()}`);
    if (!res.ok) throw new Error(`Failed to fetch top network applications: ${res.statusText}`);
    return await res.json();
  }

  async getNetworkAttributionStatus(): Promise<NetworkAttributionStatus> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkAttributionStatus>('get_network_attribution_status');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_attribution_status fallback:', err);
      }
    }
    const res = await fetch('/api/network/attribution-status');
    if (!res.ok) throw new Error(`Failed to fetch network attribution status: ${res.statusText}`);
    return await res.json();
  }

  async setNetworkInterface(interfaceName: string): Promise<string> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<string>('set_network_interface', { interfaceName });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri set_network_interface fallback:', err);
      }
    }
    const res = await fetch('/api/network/interface', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interfaceName }),
    });
    const data = await res.json();
    return data.selectedInterface || interfaceName;
  }

  async setIncludeVirtualInterfaces(include: boolean): Promise<boolean> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<boolean>('set_include_virtual_interfaces', { include });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri set_include_virtual_interfaces fallback:', err);
      }
    }
    const res = await fetch('/api/network/virtual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ includeVirtual: include }),
    });
    const data = await res.json();
    return Boolean(data.includeVirtual);
  }

  async getNetworkStatistics(interfaceName?: string): Promise<NetworkStatistics> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkStatistics>('get_network_statistics', {
          interfaceName: interfaceName ?? null,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_statistics fallback:', err);
      }
    }
    const params = new URLSearchParams();
    if (interfaceName) params.set('iface', interfaceName);
    const qs = params.toString();
    const res = await fetch(`/api/network/statistics${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error(`Failed to fetch network statistics: ${res.statusText}`);
    return await res.json();
  }

  async getNetworkInterfaceDetails(
    interfaceName: string,
    period: NetworkTimePeriod = '5m'
  ): Promise<NetworkInterfaceDetails | null> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkInterfaceDetails | null>(
          'get_network_interface_details',
          { interfaceName, period }
        );
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_interface_details fallback:', err);
      }
    }
    const params = new URLSearchParams({ period });
    const res = await fetch(
      `/api/network/interface/${encodeURIComponent(interfaceName)}?${params.toString()}`
    );
    if (!res.ok) return null;
    return await res.json();
  }

  async getNetworkHistory(
    period: NetworkTimePeriod,
    interfaceName?: string
  ): Promise<NetworkHistoryResponse> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkHistoryResponse>('get_network_history', {
          period,
          interfaceName: interfaceName ?? null,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_network_history fallback:', err);
      }
    }
    const params = new URLSearchParams({ period });
    if (interfaceName) params.set('iface', interfaceName);
    const res = await fetch(`/api/network/history?${params.toString()}`);
    if (!res.ok) throw new Error(`Failed to fetch network history: ${res.statusText}`);
    return await res.json();
  }

  async subscribeToConnectionsStream(
    handler: (payload: ConnectionsStreamPayload) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<ConnectionsStreamPayload>(
      'network_connections_stream',
      handler
    );
  }

  async subscribeToConnectionEvents(
    handler: (events: ConnectionEvent[]) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<ConnectionEvent[]>(
      'network_connection_event',
      handler
    );
  }

  async getConnectionsStreamSnapshot(): Promise<ConnectionsStreamPayload> {
    if (this.isTauriAvailable()) {
      const [connections, statistics, monitoringStatus] = await Promise.all([
        this.getNetworkConnections(),
        this.getConnectionStatistics(),
        this.getConnectionMonitoringStatus(),
      ]);
      return {
        connections,
        recentlyClosed: [],
        statistics,
        monitoringStatus,
        newEvents: [],
        timestamp: Date.now(),
      };
    }
    const res = await fetch('/api/network/connections/stream');
    if (!res.ok) throw new Error(`Failed to fetch connection stream: ${res.statusText}`);
    return await res.json();
  }

  async getConnectionDetails(connectionId: string): Promise<ConnectionDetails | null> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ConnectionDetails | null>('get_connection_details', {
          connectionId,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_connection_details fallback:', err);
      }
    }
    const res = await fetch(`/api/network/connections/${encodeURIComponent(connectionId)}`);
    if (!res.ok) return null;
    return await res.json();
  }

  async getConnectionHistory(
    period: ConnectionTimePeriod = '5m',
    filters?: {
      protocol?: string;
      eventType?: string;
      application?: string;
      remoteIp?: string;
      port?: number;
    }
  ): Promise<ConnectionHistoryResponse> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ConnectionHistoryResponse>('get_connection_history', {
          period,
          protocol: filters?.protocol ?? null,
          eventType: filters?.eventType ?? null,
          application: filters?.application ?? null,
          remoteIp: filters?.remoteIp ?? null,
          port: filters?.port ?? null,
        });
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_connection_history fallback:', err);
      }
    }
    const params = new URLSearchParams({ period });
    if (filters?.protocol && filters.protocol !== 'ALL') params.set('protocol', filters.protocol);
    if (filters?.eventType && filters.eventType !== 'ALL') params.set('eventType', filters.eventType);
    if (filters?.application) params.set('application', filters.application);
    if (filters?.remoteIp) params.set('remoteIp', filters.remoteIp);
    if (filters?.port) params.set('port', String(filters.port));
    const res = await fetch(`/api/network/connections/history?${params.toString()}`);
    if (!res.ok) throw new Error(`Failed to fetch connection history: ${res.statusText}`);
    return await res.json();
  }

  async getListeningSockets(): Promise<NetworkConnection[]> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<NetworkConnection[]>('get_listening_sockets');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_listening_sockets fallback:', err);
      }
    }
    const res = await fetch('/api/network/connections/listening');
    if (!res.ok) throw new Error(`Failed to fetch listening sockets: ${res.statusText}`);
    return await res.json();
  }

  async getConnectionStatistics(): Promise<ConnectionStatistics> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ConnectionStatistics>('get_connection_statistics');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_connection_statistics fallback:', err);
      }
    }
    const res = await fetch('/api/network/connections/statistics');
    if (!res.ok) throw new Error(`Failed to fetch connection statistics: ${res.statusText}`);
    return await res.json();
  }

  async getConnectionMonitoringStatus(): Promise<ConnectionMonitoringStatus> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ConnectionMonitoringStatus>('get_connection_monitoring_status');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri get_connection_monitoring_status fallback:', err);
      }
    }
    const res = await fetch('/api/network/connections/status');
    if (!res.ok) throw new Error(`Failed to fetch connection monitoring status: ${res.statusText}`);
    return await res.json();
  }

  async subscribeToPacketStream(handler: (batch: PacketStreamBatch) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<PacketStreamBatch>('packet_stream', handler);
  }

  async subscribeToPacketCaptureStatus(
    handler: (status: PacketCaptureStatus) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<PacketCaptureStatus>('packet_capture_status', handler);
  }

  async subscribeToPacketStatisticsStream(
    handler: (stats: PacketStatistics) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<PacketStatistics>('packet_statistics_stream', handler);
  }

  async subscribeToPacketCaptureError(handler: (error: string) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<string>('packet_capture_error', handler);
  }

  async subscribeToPacketExportProgress(
    handler: (progress: PacketExportProgress) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<PacketExportProgress>('packet_export_progress', handler);
  }

  async getPacketCaptureInterfaces(): Promise<PacketCaptureInterface[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCaptureInterface[]>('get_packet_capture_interfaces');
    }
    const res = await fetch('/api/network/packets/interfaces');
    if (!res.ok) throw new Error(`Failed to list packet capture interfaces: ${res.statusText}`);
    return await res.json();
  }

  async getPacketCapturePermissions(): Promise<PacketCapturePermissions> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCapturePermissions>('get_packet_capture_permissions');
    }
    const res = await fetch('/api/network/packets/permissions');
    if (!res.ok) throw new Error(`Failed to check packet capture permissions: ${res.statusText}`);
    return await res.json();
  }

  async getPacketCaptureStatus(): Promise<PacketCaptureStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCaptureStatus>('get_packet_capture_status');
    }
    const res = await fetch('/api/network/packets/status');
    if (!res.ok) throw new Error(`Failed to fetch packet capture status: ${res.statusText}`);
    return await res.json();
  }

  async startPacketCapture(config: PacketCaptureConfig): Promise<PacketCaptureStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCaptureStatus>('start_packet_capture', { config });
    }
    const res = await fetch('/api/network/packets/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Failed to start packet capture: ${res.statusText}`);
    }
    return data;
  }

  async stopPacketCapture(): Promise<PacketCaptureStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCaptureStatus>('stop_packet_capture');
    }
    const res = await fetch('/api/network/packets/stop', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to stop packet capture: ${res.statusText}`);
    return await res.json();
  }

  async pausePacketDisplay(): Promise<PacketCaptureStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCaptureStatus>('pause_packet_display');
    }
    const res = await fetch('/api/network/packets/pause', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to pause packet display: ${res.statusText}`);
    return await res.json();
  }

  async resumePacketDisplay(): Promise<PacketCaptureStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCaptureStatus>('resume_packet_display');
    }
    const res = await fetch('/api/network/packets/resume', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to resume packet display: ${res.statusText}`);
    return await res.json();
  }

  async clearPacketCapture(): Promise<PacketCaptureStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketCaptureStatus>('clear_packet_capture');
    }
    const res = await fetch('/api/network/packets/clear', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to clear packet capture: ${res.statusText}`);
    return await res.json();
  }

  async getCapturedPackets(limit?: number): Promise<PacketMetadata[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketMetadata[]>('get_captured_packets', {
        limit: limit ?? null,
      });
    }
    const qs = limit != null ? `?limit=${encodeURIComponent(String(limit))}` : '';
    const res = await fetch(`/api/network/packets${qs}`);
    if (!res.ok) throw new Error(`Failed to fetch captured packets: ${res.statusText}`);
    return await res.json();
  }

  async getPacketDetails(packetId: number): Promise<PacketDetails | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketDetails | null>('get_packet_details', {
        packetId,
      });
    }
    const res = await fetch(`/api/network/packets/${encodeURIComponent(String(packetId))}`);
    if (!res.ok) return null;
    return await res.json();
  }

  async applyPacketDisplayFilter(filter: PacketFilter): Promise<PacketMetadata[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketMetadata[]>('apply_packet_display_filter', {
        filter,
      });
    }
    const res = await fetch('/api/network/packets/filter/display', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(filter),
    });
    if (!res.ok) throw new Error(`Failed to apply packet display filter: ${res.statusText}`);
    return await res.json();
  }

  async applyPacketCaptureFilter(filterExpr: string): Promise<BpfValidationResult> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<BpfValidationResult>('apply_packet_capture_filter', {
        filterExpr,
      });
    }
    const res = await fetch('/api/network/packets/filter/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filterExpr }),
    });
    if (!res.ok) throw new Error(`Failed to validate packet capture filter: ${res.statusText}`);
    return await res.json();
  }

  async getPacketStatistics(rangeSecs?: number): Promise<PacketStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketStatistics>('get_packet_statistics', {
        rangeSecs: rangeSecs ?? null,
      });
    }
    const qs = rangeSecs != null ? `?range=${encodeURIComponent(String(rangeSecs))}` : '';
    const res = await fetch(`/api/network/packets/statistics${qs}`);
    if (!res.ok) throw new Error(`Failed to fetch packet statistics: ${res.statusText}`);
    return await res.json();
  }

  async exportPacketCapture(
    format: 'pcap' | 'pcapng',
    filePath?: string
  ): Promise<PacketExportResult> {
    const cleanName =
      (filePath && filePath.trim()) ||
      `sysmon-capture-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`;

    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketExportResult>('export_packet_capture', {
        format,
        filePath: cleanName,
      });
    }

    // If user specified an explicit filesystem directory path in Web host mode, write directly via POST
    if (filePath && (filePath.includes('/') || filePath.includes('\\'))) {
      const res = await fetch('/api/network/packets/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, filePath: cleanName }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Failed to export ${format.toUpperCase()} capture`);
      }
      return data;
    }

    // Standard browser save flow via native file save picker or download anchor
    const res = await fetch(`/api/network/packets/export?format=${encodeURIComponent(format)}`);
    if (!res.ok) {
      let msg = res.statusText;
      try {
        const j = await res.json();
        if (j?.error) msg = j.error;
      } catch {
        // ignore
      }
      throw new Error(msg || 'Failed to export capture');
    }

    const exportedCount = Number(res.headers.get('X-Export-Count') || '0');
    const blob = await res.blob();
    const suggestedName = cleanName.endsWith(`.${format}`) ? cleanName : `${cleanName}.${format}`;

    const winAny = window as unknown as {
      showSaveFilePicker?: (opts: unknown) => Promise<{
        createWritable: () => Promise<{
          write: (data: Blob) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    };

    if (typeof winAny.showSaveFilePicker === 'function') {
      try {
        const handle = await winAny.showSaveFilePicker({
          suggestedName,
          types: [
            {
              description: format === 'pcapng' ? 'PCAPNG Capture File' : 'PCAP Capture File',
              accept: { 'application/vnd.tcpdump.pcap': [`.${format}`] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return {
          success: true,
          format,
          filePath: suggestedName,
          exportedPackets: exportedCount,
          fileSizeBytes: blob.size,
          message: `Saved ${exportedCount} packet(s) (${blob.size} bytes) as ${suggestedName}`,
        };
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw new Error('Export cancelled by user.');
        }
        // Fallback to browser download if showSaveFilePicker is blocked inside iframe
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return {
      success: true,
      format,
      filePath: suggestedName,
      exportedPackets: exportedCount,
      fileSizeBytes: blob.size,
      message: `Downloaded ${exportedCount} packet(s) (${blob.size} bytes) as ${suggestedName}`,
    };
  }

  // Phase 5: Wi-Fi Analyzer APIs
  async setWifiMonitoringActive(active: boolean): Promise<boolean> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<boolean>('set_wifi_monitoring_active', { active });
    }
    return active;
  }

  async subscribeToWifiConnectionStream(handler: (conn: WifiConnection) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<WifiConnection>('wifi_connection_stream', handler);
  }

  async subscribeToWifiSignalStream(handler: (sig: WifiSignalMeasurement) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<WifiSignalMeasurement>('wifi_signal_stream', handler);
  }

  async subscribeToWifiScanStarted(handler: (status: WifiScanStatus) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<WifiScanStatus>('wifi_scan_started', handler);
  }

  async subscribeToWifiScanCompleted(
    handler: (res: WifiScanResult | WifiScanStatus) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<WifiScanResult | WifiScanStatus>('wifi_scan_completed', handler);
  }

  async subscribeToWifiScanError(handler: (err: WifiScanError) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<WifiScanError>('wifi_scan_error', handler);
  }

  async subscribeToWifiNetworksUpdated(handler: (nets: WifiNetwork[]) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<WifiNetwork[]>('wifi_networks_updated', handler);
  }

  async getWifiInterfaces(): Promise<WifiInterface[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiInterface[]>('get_wifi_interfaces');
    }
    const res = await fetch('/api/network/wifi/interfaces');
    if (!res.ok) throw new Error(`Failed to list Wi-Fi interfaces: ${res.statusText}`);
    return await res.json();
  }

  async setWifiInterface(interfaceName: string | null): Promise<void> {
    if (this.isTauriAvailable()) {
      await invokeTauriCommand<void>('set_wifi_interface', { interfaceName });
      return;
    }
    await fetch('/api/network/wifi/interface', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interfaceName }),
    });
  }

  async getWifiCapabilities(forceRefresh?: boolean): Promise<WifiCapabilities> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiCapabilities>('get_wifi_capabilities', {
        forceRefresh: forceRefresh ?? null,
      });
    }
    const res = await fetch('/api/network/wifi/capabilities');
    if (!res.ok) throw new Error(`Failed to check Wi-Fi capabilities: ${res.statusText}`);
    return await res.json();
  }

  async getWifiConnection(interfaceName?: string): Promise<WifiConnection> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiConnection>('get_wifi_connection', {
        interfaceName: interfaceName ?? null,
      });
    }
    const qs = interfaceName ? `?iface=${encodeURIComponent(interfaceName)}` : '';
    const res = await fetch(`/api/network/wifi/connection${qs}`);
    if (!res.ok) throw new Error(`Failed to read current Wi-Fi connection: ${res.statusText}`);
    return await res.json();
  }

  async getWifiScanStatus(): Promise<WifiScanStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiScanStatus>('get_wifi_scan_status');
    }
    const res = await fetch('/api/network/wifi/scan/status');
    if (!res.ok) throw new Error(`Failed to read Wi-Fi scan status: ${res.statusText}`);
    return await res.json();
  }

  async scanWifiNetworks(interfaceName?: string, forceRescan?: boolean): Promise<WifiScanResult> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiScanResult>('scan_wifi_networks', {
        interfaceName: interfaceName ?? null,
        forceRescan: forceRescan ?? true,
      });
    }
    const res = await fetch('/api/network/wifi/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interfaceName: interfaceName ?? null, forceRescan: forceRescan ?? true }),
    });
    if (!res.ok) throw new Error(`Failed to scan Wi-Fi networks: ${res.statusText}`);
    return await res.json();
  }

  async stopWifiScan(): Promise<WifiScanStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiScanStatus>('stop_wifi_scan');
    }
    const res = await fetch('/api/network/wifi/scan/stop', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to stop Wi-Fi scan: ${res.statusText}`);
    return await res.json();
  }

  async setWifiAutoScanConfig(enabled: boolean, intervalSecs?: number): Promise<WifiScanStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiScanStatus>('set_wifi_auto_scan_config', {
        enabled,
        intervalSecs: intervalSecs ?? null,
      });
    }
    const res = await fetch('/api/network/wifi/scan/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, intervalSecs }),
    });
    if (!res.ok) throw new Error(`Failed to update auto-scan config: ${res.statusText}`);
    return await res.json();
  }

  async getWifiNetworks(): Promise<WifiNetwork[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiNetwork[]>('get_wifi_networks');
    }
    const res = await fetch('/api/network/wifi/networks');
    if (!res.ok) throw new Error(`Failed to read Wi-Fi networks: ${res.statusText}`);
    return await res.json();
  }

  async getWifiNetworkDetails(networkId: string): Promise<WifiAccessPointDetails | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiAccessPointDetails | null>('get_wifi_network_details', {
        networkId,
      });
    }
    const res = await fetch(`/api/network/wifi/networks/${encodeURIComponent(networkId)}`);
    if (!res.ok) return null;
    return await res.json();
  }

  async getWifiSignal(): Promise<WifiSignalMeasurement | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiSignalMeasurement | null>('get_wifi_signal');
    }
    const res = await fetch('/api/network/wifi/signal');
    if (!res.ok) return null;
    return await res.json();
  }

  async getWifiSignalHistory(rangeSecs?: number): Promise<WifiSignalHistory> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiSignalHistory>('get_wifi_signal_history', {
        rangeSecs: rangeSecs ?? null,
      });
    }
    const qs = rangeSecs != null ? `?range=${encodeURIComponent(String(rangeSecs))}` : '';
    const res = await fetch(`/api/network/wifi/signal/history${qs}`);
    if (!res.ok) throw new Error(`Failed to read Wi-Fi signal history: ${res.statusText}`);
    return await res.json();
  }

  async getWifiChannelAnalysis(): Promise<WifiChannelAnalysis> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiChannelAnalysis>('get_wifi_channel_analysis');
    }
    const res = await fetch('/api/network/wifi/channels');
    if (!res.ok) throw new Error(`Failed to analyze Wi-Fi channels: ${res.statusText}`);
    return await res.json();
  }

  async getWifiBandStatistics(): Promise<WifiBandStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiBandStatistics>('get_wifi_band_statistics');
    }
    const res = await fetch('/api/network/wifi/bands');
    if (!res.ok) throw new Error(`Failed to analyze Wi-Fi bands: ${res.statusText}`);
    return await res.json();
  }

  async getWifiHistory(period?: string): Promise<WifiHistoryResponse> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiHistoryResponse>('get_wifi_history', {
        period: period ?? null,
      });
    }
    const qs = period ? `?period=${encodeURIComponent(period)}` : '';
    const res = await fetch(`/api/network/wifi/history${qs}`);
    if (!res.ok) throw new Error(`Failed to read Wi-Fi history: ${res.statusText}`);
    return await res.json();
  }

  async setWifiRetentionDays(days: number): Promise<number> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<number>('set_wifi_retention_days', { days });
    }
    const res = await fetch('/api/network/wifi/history/retention', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    });
    const data = await res.json();
    return Number(data?.retentionDays ?? days);
  }

  async clearWifiHistory(): Promise<WifiHistoryResponse> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiHistoryResponse>('clear_wifi_history');
    }
    const res = await fetch('/api/network/wifi/history', { method: 'DELETE' });
    if (!res.ok) throw new Error(`Failed to clear Wi-Fi history: ${res.statusText}`);
    return await res.json();
  }

  async getWifiSecurityGuide(): Promise<WifiSecurityGuideItem[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<WifiSecurityGuideItem[]>('get_wifi_security_guide');
    }
    const res = await fetch('/api/network/wifi/security/guide');
    if (!res.ok) throw new Error(`Failed to load Wi-Fi security guide: ${res.statusText}`);
    return await res.json();
  }

  // Phase 6: DNS Monitor APIs
  async subscribeToDnsQueryStream(handler: (batch: DnsStreamBatch) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<DnsStreamBatch>('dns_query_stream', handler);
  }

  async subscribeToDnsStatisticsStream(handler: (stats: DnsStatistics) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<DnsStatistics>('dns_statistics_stream', handler);
  }

  async subscribeToDnsPerformanceStream(
    handler: (perf: DnsPerformanceMetrics) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<DnsPerformanceMetrics>('dns_performance_stream', handler);
  }

  async subscribeToDnsMonitorStatus(
    handler: (status: DnsMonitoringStatus) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<DnsMonitoringStatus>('dns_monitor_status', handler);
  }

  async subscribeToDnsMonitorError(handler: (err: string) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<string>('dns_monitor_error', handler);
  }

  async subscribeToDnsDiagnosticCompleted(
    handler: (report: DnsDiagnosticsReport) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<DnsDiagnosticsReport>('dns_diagnostic_completed', handler);
  }

  async getDnsMonitorStatus(): Promise<DnsMonitoringStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsMonitoringStatus>('get_dns_monitor_status');
    }
    const res = await fetch('/api/network/dns/status');
    if (!res.ok) throw new Error(`Failed to fetch DNS monitor status: ${res.statusText}`);
    return await res.json();
  }

  async startDnsMonitoring(interfaceName?: string | null): Promise<DnsMonitoringStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsMonitoringStatus>('start_dns_monitoring', {
        interfaceName: interfaceName ?? null,
      });
    }
    const res = await fetch('/api/network/dns/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interfaceName: interfaceName ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to start DNS monitoring');
    return data;
  }

  async stopDnsMonitoring(): Promise<DnsMonitoringStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsMonitoringStatus>('stop_dns_monitoring');
    }
    const res = await fetch('/api/network/dns/stop', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to stop DNS monitoring: ${res.statusText}`);
    return await res.json();
  }

  async getDnsQueries(filter?: DnsQueryFilter): Promise<DnsTransaction[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsTransaction[]>('get_dns_queries', {
        filter: filter ?? null,
      });
    }
    const qs = new URLSearchParams();
    if (filter?.search) qs.set('search', filter.search);
    if (filter?.queryType && filter.queryType !== 'all') qs.set('queryType', filter.queryType);
    if (filter?.status && filter.status !== 'all') qs.set('status', filter.status);
    if (filter?.transport && filter.transport !== 'all') qs.set('transport', filter.transport);
    if (filter?.dnsServer && filter.dnsServer !== 'all') qs.set('dnsServer', filter.dnsServer);
    if (filter?.clientIp && filter.clientIp !== 'all') qs.set('clientIp', filter.clientIp);
    if (filter?.timeRange && filter.timeRange !== 'all') qs.set('timeRange', filter.timeRange);
    if (filter?.minResponseMs != null) qs.set('minResponseMs', String(filter.minResponseMs));
    if (filter?.maxResponseMs != null) qs.set('maxResponseMs', String(filter.maxResponseMs));
    if (filter?.limit != null) qs.set('limit', String(filter.limit));
    const q = qs.toString();
    const res = await fetch(`/api/network/dns/queries${q ? `?${q}` : ''}`);
    if (!res.ok) throw new Error(`Failed to read DNS queries: ${res.statusText}`);
    return await res.json();
  }

  async getDnsQueryDetails(queryId: number): Promise<DnsTransactionDetails | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsTransactionDetails | null>('get_dns_query_details', {
        queryId,
      });
    }
    const res = await fetch(`/api/network/dns/queries/${encodeURIComponent(String(queryId))}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Failed to read DNS query details: ${res.statusText}`);
    return await res.json();
  }

  async getDnsServers(): Promise<DnsServerConfiguration> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsServerConfiguration>('get_dns_servers');
    }
    const res = await fetch('/api/network/dns/servers');
    if (!res.ok) throw new Error(`Failed to read DNS servers: ${res.statusText}`);
    return await res.json();
  }

  async getDnsStatistics(): Promise<DnsStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsStatistics>('get_dns_statistics');
    }
    const res = await fetch('/api/network/dns/statistics');
    if (!res.ok) throw new Error(`Failed to read DNS statistics: ${res.statusText}`);
    return await res.json();
  }

  async getDnsDomainAnalytics(window?: string): Promise<DnsDomainAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsDomainAnalytics>('get_dns_domain_analytics', {
        window: window ?? null,
      });
    }
    const qs = window ? `?window=${encodeURIComponent(window)}` : '';
    const res = await fetch(`/api/network/dns/analytics/domains${qs}`);
    if (!res.ok) throw new Error(`Failed to read domain analytics: ${res.statusText}`);
    return await res.json();
  }

  async getDnsDomainDetails(domain: string): Promise<DnsDomainDetails> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsDomainDetails>('get_dns_domain_details', { domain });
    }
    const res = await fetch(
      `/api/network/dns/analytics/domain?domain=${encodeURIComponent(domain)}`
    );
    if (!res.ok) throw new Error(`Failed to read domain details: ${res.statusText}`);
    return await res.json();
  }

  async getDnsPerformance(
    window?: string,
    dnsServer?: string,
    queryType?: string
  ): Promise<DnsPerformanceMetrics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsPerformanceMetrics>('get_dns_performance', {
        window: window ?? null,
        dnsServer: dnsServer ?? null,
        queryType: queryType ?? null,
      });
    }
    const qs = new URLSearchParams();
    if (window) qs.set('window', window);
    if (dnsServer && dnsServer !== 'all') qs.set('dnsServer', dnsServer);
    if (queryType && queryType !== 'all') qs.set('queryType', queryType);
    const res = await fetch(`/api/network/dns/performance?${qs.toString()}`);
    if (!res.ok) throw new Error(`Failed to read DNS performance: ${res.statusText}`);
    return await res.json();
  }

  async getDnsHistory(period?: string, limit?: number): Promise<DnsHistoryResponse> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsHistoryResponse>('get_dns_history', {
        period: period ?? null,
        limit: limit ?? null,
      });
    }
    const qs = new URLSearchParams();
    if (period) qs.set('period', period);
    if (limit != null) qs.set('limit', String(limit));
    const res = await fetch(`/api/network/dns/history?${qs.toString()}`);
    if (!res.ok) throw new Error(`Failed to read DNS history: ${res.statusText}`);
    return await res.json();
  }

  async setDnsRetentionDays(days: number): Promise<number> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<number>('set_dns_retention_days', { days });
    }
    const res = await fetch('/api/network/dns/history/retention', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days }),
    });
    const data = await res.json();
    return Number(data?.retentionDays ?? days);
  }

  async setDnsPrivacyConfig(
    persistHistory: boolean,
    retentionDays: number,
    maxInMemoryQueries?: number
  ): Promise<DnsPrivacySettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsPrivacySettings>('set_dns_privacy_config', {
        persistHistory,
        retentionDays,
        maxInMemoryQueries: maxInMemoryQueries ?? null,
      });
    }
    const res = await fetch('/api/network/dns/privacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persistHistory, retentionDays, maxInMemoryQueries }),
    });
    if (!res.ok) throw new Error(`Failed to update DNS privacy settings: ${res.statusText}`);
    return await res.json();
  }

  async clearDnsHistory(): Promise<DnsHistoryResponse> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsHistoryResponse>('clear_dns_history');
    }
    const res = await fetch('/api/network/dns/history', { method: 'DELETE' });
    if (!res.ok) throw new Error(`Failed to clear DNS history: ${res.statusText}`);
    return await res.json();
  }

  async exportDnsHistory(format: 'csv' | 'json', filePath?: string): Promise<DnsExportResult> {
    const cleanName =
      (filePath && filePath.trim()) ||
      `sysmon-dns-history-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`;
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsExportResult>('export_dns_history', {
        filePath: cleanName,
        format,
      });
    }
    if (filePath && (filePath.includes('/') || filePath.includes('\\'))) {
      const res = await fetch('/api/network/dns/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, filePath: cleanName }),
      });
      return await res.json();
    }
    const res = await fetch(`/api/network/dns/export?format=${encodeURIComponent(format)}`);
    if (!res.ok) throw new Error(`Failed to export DNS history: ${res.statusText}`);
    const count = Number(res.headers.get('X-Export-Count') || '0');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = cleanName.endsWith(`.${format}`) ? cleanName : `${cleanName}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return {
      success: true,
      format,
      path: a.download,
      recordsExported: count,
      bytesWritten: blob.size,
      error: null,
    };
  }

  async getDnsDiagnostics(): Promise<DnsDiagnosticsReport> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsDiagnosticsReport>('get_dns_diagnostics');
    }
    const res = await fetch('/api/network/dns/diagnostics');
    if (!res.ok) throw new Error(`Failed to load DNS diagnostics: ${res.statusText}`);
    return await res.json();
  }

  async runDnsDiagnostic(targetServer?: string, testDomain?: string): Promise<DnsDiagnosticsReport> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsDiagnosticsReport>('run_dns_diagnostic', {
        targetServer: targetServer ?? null,
        testDomain: testDomain ?? null,
      });
    }
    const res = await fetch('/api/network/dns/diagnostics/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetServer: targetServer ?? null, testDomain: testDomain ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to execute DNS diagnostics');
    return data;
  }

  async getDnsCacheInformation(): Promise<DnsCacheInfo> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DnsCacheInfo>('get_dns_cache_information');
    }
    const res = await fetch('/api/network/dns/cache');
    if (!res.ok) throw new Error(`Failed to inspect DNS cache: ${res.statusText}`);
    return await res.json();
  }

  // Phase 7: Network Security Monitor APIs
  async subscribeToSecurityOverviewStream(
    handler: (overview: SecurityOverview) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<SecurityOverview>('security_overview_stream', handler);
  }

  async subscribeToSecurityMonitorStatus(
    handler: (status: SecurityMonitoringStatus) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<SecurityMonitoringStatus>('security_monitor_status', handler);
  }

  async subscribeToSecurityStatisticsStream(
    handler: (stats: SecurityStatistics) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<SecurityStatistics>('security_statistics_stream', handler);
  }

  async subscribeToSecurityAlertCreated(
    handler: (alert: SecurityAlert) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<SecurityAlert>('security_alert_created', handler);
  }

  async subscribeToSecurityAlertUpdated(
    handler: (alert: SecurityAlert) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<SecurityAlert>('security_alert_updated', handler);
  }

  async subscribeToSecurityEventStream(
    handler: (events: SecurityEvent[]) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<SecurityEvent[]>('security_event_stream', handler);
  }

  async subscribeToSecurityNotificationDispatch(
    handler: (notif: SecurityNotificationDispatch) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<SecurityNotificationDispatch>(
      'security_notification_dispatch',
      handler
    );
  }

  async getSecurityOverview(): Promise<SecurityOverview> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityOverview>('get_security_overview');
    }
    const res = await fetch('/api/network/security/overview');
    if (!res.ok) throw new Error(`Failed to fetch security overview: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityStatus(): Promise<SecurityMonitoringStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityMonitoringStatus>('get_security_status');
    }
    const res = await fetch('/api/network/security/status');
    if (!res.ok) throw new Error(`Failed to fetch security status: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityStatistics(): Promise<SecurityStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityStatistics>('get_security_statistics');
    }
    const res = await fetch('/api/network/security/statistics');
    if (!res.ok) throw new Error(`Failed to fetch security statistics: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityAlerts(filter?: SecurityAlertFilter): Promise<SecurityAlert[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityAlert[]>('get_security_alerts', {
        filter: filter ?? null,
      });
    }
    const qs = new URLSearchParams();
    if (filter?.search) qs.set('search', filter.search);
    if (filter?.severity && filter.severity !== 'all') qs.set('severity', filter.severity);
    if (filter?.category && filter.category !== 'all') qs.set('category', filter.category);
    if (filter?.status && filter.status !== 'all') qs.set('status', filter.status);
    if (filter?.sourceModule && filter.sourceModule !== 'all') {
      qs.set('sourceModule', filter.sourceModule);
    }
    if (filter?.limit != null) qs.set('limit', String(filter.limit));
    const q = qs.toString();
    const res = await fetch(`/api/network/security/alerts${q ? `?${q}` : ''}`);
    if (!res.ok) throw new Error(`Failed to fetch security alerts: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityAlertDetails(alertId: string): Promise<SecurityAlertDetails | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityAlertDetails | null>(
        'get_security_alert_details',
        { alertId }
      );
    }
    const res = await fetch(`/api/network/security/alerts/${encodeURIComponent(alertId)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Failed to fetch security alert details: ${res.statusText}`);
    return await res.json();
  }

  async updateSecurityAlertStatus(
    alertId: string,
    status: string,
    reason?: string
  ): Promise<SecurityAlert> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityAlert>('update_security_alert_status', {
        alertId,
        status,
        reason: reason ?? null,
      });
    }
    const res = await fetch(`/api/network/security/alerts/${encodeURIComponent(alertId)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, reason: reason ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to update security alert status');
    return data;
  }

  async addSecurityAlertNote(alertId: string, note: string): Promise<SecurityAlert> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityAlert>('add_security_alert_note', {
        alertId,
        note,
      });
    }
    const res = await fetch(`/api/network/security/alerts/${encodeURIComponent(alertId)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to add investigation note');
    return data;
  }

  async getSecurityEvents(filter?: SecurityEventFilter): Promise<SecurityEvent[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityEvent[]>('get_security_events', {
        filter: filter ?? null,
      });
    }
    const qs = new URLSearchParams();
    if (filter?.search) qs.set('search', filter.search);
    if (filter?.severity && filter.severity !== 'all') qs.set('severity', filter.severity);
    if (filter?.category && filter.category !== 'all') qs.set('category', filter.category);
    if (filter?.timeRange && filter.timeRange !== 'all') qs.set('timeRange', filter.timeRange);
    if (filter?.limit != null) qs.set('limit', String(filter.limit));
    const q = qs.toString();
    const res = await fetch(`/api/network/security/events${q ? `?${q}` : ''}`);
    if (!res.ok) throw new Error(`Failed to fetch security events: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityRules(): Promise<SecurityDetectionRule[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityDetectionRule[]>('get_security_rules');
    }
    const res = await fetch('/api/network/security/rules');
    if (!res.ok) throw new Error(`Failed to fetch security rules: ${res.statusText}`);
    return await res.json();
  }

  async updateSecurityRule(rule: SecurityRuleConfig): Promise<SecurityDetectionRule[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityDetectionRule[]>('update_security_rule', { rule });
    }
    const res = await fetch('/api/network/security/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rule),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to update security rule');
    return data;
  }

  async getSecuritySettings(): Promise<SecuritySettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecuritySettings>('get_security_settings');
    }
    const res = await fetch('/api/network/security/settings');
    if (!res.ok) throw new Error(`Failed to fetch security settings: ${res.statusText}`);
    return await res.json();
  }

  async updateSecuritySettings(settings: SecuritySettings): Promise<SecuritySettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecuritySettings>('update_security_settings', { settings });
    }
    const res = await fetch('/api/network/security/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error(`Failed to save security settings: ${res.statusText}`);
    return await res.json();
  }

  async setSecurityMonitoringEnabled(enabled: boolean): Promise<SecurityMonitoringStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityMonitoringStatus>(
        'set_security_monitoring_enabled',
        { enabled }
      );
    }
    const res = await fetch('/api/network/security/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) throw new Error(`Failed to toggle security monitoring: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityAllowlist(): Promise<AllowlistRule[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<AllowlistRule[]>('get_security_allowlist');
    }
    const res = await fetch('/api/network/security/allowlist');
    if (!res.ok) throw new Error(`Failed to fetch allowlist: ${res.statusText}`);
    return await res.json();
  }

  async addSecurityAllowlistRule(input: NewAllowlistRuleInput): Promise<AllowlistRule> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<AllowlistRule>('add_security_allowlist_rule', { input });
    }
    const res = await fetch('/api/network/security/allowlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to add allowlist rule');
    return data;
  }

  async removeSecurityAllowlistRule(id: string): Promise<boolean> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<boolean>('remove_security_allowlist_rule', { id });
    }
    const res = await fetch(`/api/network/security/allowlist/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`Failed to remove allowlist rule: ${res.statusText}`);
    const data = await res.json();
    return Boolean(data?.removed);
  }

  async toggleSecurityAllowlistRule(id: string, enabled: boolean): Promise<AllowlistRule | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<AllowlistRule | null>('toggle_security_allowlist_rule', {
        id,
        enabled,
      });
    }
    const res = await fetch(`/api/network/security/allowlist/${encodeURIComponent(id)}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) throw new Error(`Failed to toggle allowlist rule: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityListeningPorts(): Promise<PortSecuritySnapshot> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PortSecuritySnapshot>('get_security_listening_ports');
    }
    const res = await fetch('/api/network/security/ports');
    if (!res.ok) throw new Error(`Failed to inspect listening ports: ${res.statusText}`);
    return await res.json();
  }

  async classifySecurityListeningPort(
    portKey: string,
    classification: PortClassification
  ): Promise<ListeningPortRecord> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<ListeningPortRecord>('classify_security_listening_port', {
        portKey,
        classification,
      });
    }
    const res = await fetch('/api/network/security/ports/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ portKey, classification }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to classify listening port');
    return data;
  }

  async getSecurityEndpoints(): Promise<MonitoredEndpoint[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<MonitoredEndpoint[]>('get_security_endpoints');
    }
    const res = await fetch('/api/network/security/endpoints');
    if (!res.ok) throw new Error(`Failed to fetch monitored endpoints: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityEndpointDetails(ipOrId: string): Promise<EndpointDetails | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<EndpointDetails | null>(
        'get_security_endpoint_details',
        { ipOrId }
      );
    }
    const res = await fetch(`/api/network/security/endpoints/${encodeURIComponent(ipOrId)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Failed to fetch endpoint details: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityBaseline(): Promise<SecurityBaseline> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityBaseline>('get_security_baseline');
    }
    const res = await fetch('/api/network/security/baseline');
    if (!res.ok) throw new Error(`Failed to fetch security baseline: ${res.statusText}`);
    return await res.json();
  }

  async resetSecurityBaseline(): Promise<SecurityBaseline> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityBaseline>('reset_security_baseline');
    }
    const res = await fetch('/api/network/security/baseline/reset', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to reset security baseline: ${res.statusText}`);
    return await res.json();
  }

  async getSecurityAnomalies(): Promise<NetworkAnomaly[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnomaly[]>('get_security_anomalies');
    }
    const res = await fetch('/api/network/security/anomalies');
    if (!res.ok) throw new Error(`Failed to fetch network anomalies: ${res.statusText}`);
    return await res.json();
  }

  async clearSecurityHistory(): Promise<SecurityOverview> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityOverview>('clear_security_history');
    }
    const res = await fetch('/api/network/security/history', { method: 'DELETE' });
    if (!res.ok) throw new Error(`Failed to clear security history: ${res.statusText}`);
    return await res.json();
  }

  async exportSecurityAlerts(
    format: 'csv' | 'json',
    filePath?: string
  ): Promise<SecurityExportResult> {
    const cleanName =
      (filePath && filePath.trim()) ||
      `sysmon-security-alerts-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`;
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SecurityExportResult>('export_security_alerts', {
        filePath: cleanName,
        format,
      });
    }
    if (filePath && (filePath.includes('/') || filePath.includes('\\'))) {
      const res = await fetch('/api/network/security/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, filePath: cleanName }),
      });
      return await res.json();
    }
    const res = await fetch(`/api/network/security/export?format=${encodeURIComponent(format)}`);
    if (!res.ok) throw new Error(`Failed to export security alerts: ${res.statusText}`);
    const count = Number(res.headers.get('X-Export-Count') || '0');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = cleanName.endsWith(`.${format}`) ? cleanName : `${cleanName}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return {
      success: true,
      format,
      path: a.download,
      recordsExported: count,
      bytesWritten: blob.size,
      error: null,
    };
  }

  // Phase 8: Network Speed & Quality APIs
  async subscribeToSpeedTestProgress(handler: (progress: SpeedTestProgress) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<SpeedTestProgress>('speed_test_progress', handler);
  }

  async subscribeToSpeedTestCompleted(handler: (result: SpeedTestResult) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<SpeedTestResult>('speed_test_completed', handler);
  }

  async subscribeToSpeedTestError(handler: (error: string) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<string>('speed_test_error', handler);
  }

  async subscribeToQualityLatencySample(handler: (sample: LatencyMeasurement) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<LatencyMeasurement>('quality_latency_sample', handler);
  }

  async subscribeToQualityStabilityStatus(handler: (status: NetworkStabilityStatus) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<NetworkStabilityStatus>('quality_stability_status', handler);
  }

  async subscribeToQualityPacketLossUpdate(handler: (loss: PacketLossMeasurement) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<PacketLossMeasurement>('quality_packet_loss_update', handler);
  }

  async subscribeToQualityNotificationDispatch(
    handler: (notif: QualityNotificationDispatch) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<QualityNotificationDispatch>(
      'quality_notification_dispatch',
      handler
    );
  }

  async getNetworkQualityDashboard(window?: string): Promise<NetworkQualityDashboard> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkQualityDashboard>('get_network_quality_dashboard', {
        window: window ?? null,
      });
    }
    const qs = window ? `?window=${encodeURIComponent(window)}` : '';
    const res = await fetch(`/api/network/speed-test/dashboard${qs}`);
    if (!res.ok) throw new Error(`Failed to load network quality dashboard: ${res.statusText}`);
    return await res.json();
  }

  async startNetworkSpeedTest(config?: Partial<SpeedTestConfig>): Promise<SpeedTestResult> {
    const fullConfig: SpeedTestConfig = {
      serverId: config?.serverId ?? null,
      autoSelectServer: config?.autoSelectServer ?? true,
      runDownload: config?.runDownload ?? true,
      runUpload: config?.runUpload ?? true,
      downloadDurationSecs: config?.downloadDurationSecs ?? 8,
      uploadDurationSecs: config?.uploadDurationSecs ?? 6,
      maxTransferBytes: config?.maxTransferBytes ?? 256 * 1024 * 1024,
      timeoutSecs: config?.timeoutSecs ?? 20,
      idleLatencySamples: config?.idleLatencySamples ?? 5,
      probeMethod: config?.probeMethod ?? 'tcp',
    };
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestResult>('start_network_speed_test', {
        config: fullConfig,
      });
    }
    const res = await fetch('/api/network/speed-test/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fullConfig),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to run speed test: ${res.statusText}`);
    return data;
  }

  async cancelNetworkSpeedTest(): Promise<SpeedTestProgress> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestProgress>('cancel_network_speed_test');
    }
    const res = await fetch('/api/network/speed-test/cancel', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to cancel speed test: ${res.statusText}`);
    return await res.json();
  }

  async getSpeedTestProgress(): Promise<SpeedTestProgress> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestProgress>('get_speed_test_progress');
    }
    const res = await fetch('/api/network/speed-test/progress');
    if (!res.ok) throw new Error(`Failed to read speed test progress: ${res.statusText}`);
    return await res.json();
  }

  async refreshSpeedTestServers(): Promise<SpeedTestServer[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestServer[]>('refresh_speed_test_servers');
    }
    const res = await fetch('/api/network/speed-test/servers/refresh', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to refresh speed test servers: ${res.statusText}`);
    return await res.json();
  }

  async addSpeedTestServer(input: NewSpeedTestServerInput): Promise<SpeedTestServer[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestServer[]>('add_speed_test_server', { input });
    }
    const res = await fetch('/api/network/speed-test/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to add custom server: ${res.statusText}`);
    return data;
  }

  async removeSpeedTestServer(serverId: string): Promise<SpeedTestServer[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestServer[]>('remove_speed_test_server', { serverId });
    }
    const res = await fetch(`/api/network/speed-test/servers/${encodeURIComponent(serverId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to remove custom server: ${res.statusText}`);
    return data;
  }

  async selectSpeedTestServer(serverId: string): Promise<SpeedTestServer> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestServer>('select_speed_test_server', { serverId });
    }
    const res = await fetch(`/api/network/speed-test/servers/${encodeURIComponent(serverId)}/select`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to select speed test server: ${res.statusText}`);
    return data;
  }

  async measureLatencyNow(
    host: string,
    port?: number | null,
    method: LatencyMethod = 'tcp',
    httpUrl?: string | null
  ): Promise<LatencyMeasurement> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<LatencyMeasurement>('measure_latency_now', {
        host,
        port: port ?? null,
        method,
        httpUrl: httpUrl ?? null,
      });
    }
    const res = await fetch('/api/network/speed-test/latency/measure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host, port: port ?? null, method, httpUrl: httpUrl ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Latency measurement failed: ${res.statusText}`);
    return data;
  }

  async getLatencyStatistics(window?: string, targetId?: string | null): Promise<LatencyStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<LatencyStatistics>('get_latency_statistics', {
        window: window ?? null,
        targetId: targetId ?? null,
      });
    }
    const params = new URLSearchParams();
    if (window) params.set('window', window);
    if (targetId) params.set('targetId', targetId);
    const qs = params.toString();
    const res = await fetch(`/api/network/speed-test/latency/statistics${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error(`Failed to fetch latency statistics: ${res.statusText}`);
    return await res.json();
  }

  async getJitterMetrics(window?: string, targetId?: string | null): Promise<JitterMeasurement> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<JitterMeasurement>('get_jitter_metrics', {
        window: window ?? null,
        targetId: targetId ?? null,
      });
    }
    const params = new URLSearchParams();
    if (window) params.set('window', window);
    if (targetId) params.set('targetId', targetId);
    const qs = params.toString();
    const res = await fetch(`/api/network/speed-test/jitter${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error(`Failed to fetch jitter metrics: ${res.statusText}`);
    return await res.json();
  }

  async startPacketLossMonitor(config: PacketLossSessionConfig): Promise<PacketLossMeasurement> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketLossMeasurement>('start_packet_loss_monitor', { config });
    }
    const res = await fetch('/api/network/speed-test/packet-loss/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to start packet loss monitor: ${res.statusText}`);
    return data;
  }

  async stopPacketLossMonitor(): Promise<PacketLossMeasurement> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketLossMeasurement>('stop_packet_loss_monitor');
    }
    const res = await fetch('/api/network/speed-test/packet-loss/stop', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to stop packet loss monitor: ${res.statusText}`);
    return await res.json();
  }

  async getPacketLossStatus(): Promise<PacketLossMeasurement> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PacketLossMeasurement>('get_packet_loss_status');
    }
    const res = await fetch('/api/network/speed-test/packet-loss/status');
    if (!res.ok) throw new Error(`Failed to fetch packet loss status: ${res.statusText}`);
    return await res.json();
  }

  async getNetworkStabilityStatus(): Promise<NetworkStabilityStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkStabilityStatus>('get_network_stability_status');
    }
    const res = await fetch('/api/network/speed-test/stability');
    if (!res.ok) throw new Error(`Failed to fetch stability status: ${res.statusText}`);
    return await res.json();
  }

  async getNetworkQualityHistory(period?: string): Promise<NetworkQualityHistory> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkQualityHistory>('get_network_quality_history', {
        period: period ?? null,
      });
    }
    const qs = period ? `?period=${encodeURIComponent(period)}` : '';
    const res = await fetch(`/api/network/speed-test/history${qs}`);
    if (!res.ok) throw new Error(`Failed to fetch network quality history: ${res.statusText}`);
    return await res.json();
  }

  async getNetworkQualitySettings(): Promise<NetworkMonitoringSettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkMonitoringSettings>('get_network_quality_settings');
    }
    const res = await fetch('/api/network/speed-test/settings');
    if (!res.ok) throw new Error(`Failed to fetch network quality settings: ${res.statusText}`);
    return await res.json();
  }

  async updateNetworkQualitySettings(
    settings: NetworkMonitoringSettings
  ): Promise<NetworkMonitoringSettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkMonitoringSettings>('update_network_quality_settings', {
        settings,
      });
    }
    const res = await fetch('/api/network/speed-test/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to save quality settings: ${res.statusText}`);
    return data;
  }

  async clearNetworkQualityHistory(): Promise<NetworkQualityHistory> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkQualityHistory>('clear_network_quality_history');
    }
    const res = await fetch('/api/network/speed-test/history', { method: 'DELETE' });
    if (!res.ok) throw new Error(`Failed to clear network quality history: ${res.statusText}`);
    return await res.json();
  }

  async exportNetworkQualityHistory(
    format: 'csv' | 'json',
    filePath?: string
  ): Promise<SpeedTestExportResult> {
    const cleanName =
      (filePath && filePath.trim()) ||
      `sysmon-speed-quality-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`;
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SpeedTestExportResult>('export_network_quality_history', {
        filePath: cleanName,
        format,
      });
    }
    if (filePath && (filePath.includes('/') || filePath.includes('\\'))) {
      const res = await fetch('/api/network/speed-test/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, filePath: cleanName }),
      });
      return await res.json();
    }
    const res = await fetch(`/api/network/speed-test/export?format=${encodeURIComponent(format)}`);
    if (!res.ok) throw new Error(`Failed to export quality history: ${res.statusText}`);
    const count = Number(res.headers.get('X-Export-Count') || '0');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = cleanName.endsWith(`.${format}`) ? cleanName : `${cleanName}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return {
      success: true,
      format,
      path: a.download,
      recordsExported: count,
      bytesWritten: blob.size,
      error: null,
    };
  }

  // =========================================================================
  // Phase 9: Network Device Discovery
  // =========================================================================

  async subscribeToDeviceDiscoveryStarted(
    handler: (status: DeviceDiscoveryStatus) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<DeviceDiscoveryStatus>('device_discovery_started', handler);
  }

  async subscribeToDeviceDiscoveryProgress(
    handler: (progress: DeviceDiscoveryProgress) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<DeviceDiscoveryProgress>('device_discovery_progress', handler);
  }

  async subscribeToDeviceDiscoveryCompleted(
    handler: (dashboard: DeviceDiscoveryDashboard) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<DeviceDiscoveryDashboard>('device_discovery_completed', handler);
  }

  async subscribeToDeviceDiscoveryError(handler: (error: string) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<string>('device_discovery_error', handler);
  }

  async subscribeToDeviceDiscovered(handler: (device: NetworkDevice) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<NetworkDevice>('device_discovered', handler);
  }

  async subscribeToDeviceUpdated(handler: (device: NetworkDevice) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<NetworkDevice>('device_updated', handler);
  }

  async subscribeToDeviceStatusChanged(handler: (event: DeviceEvent) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<DeviceEvent>('device_status_changed', handler);
  }

  async subscribeToDeviceHistoryUpdated(
    handler: (history: DeviceHistory) => void
  ): Promise<UnlistenFn> {
    return await listenToTauriStream<DeviceHistory>('device_discovery_history_updated', handler);
  }

  async getDeviceDiscoveryDashboard(
    interfaceName?: string | null
  ): Promise<DeviceDiscoveryDashboard> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryDashboard>('get_device_discovery_dashboard', {
        interfaceName: interfaceName ?? null,
      });
    }
    const qs = interfaceName ? `?interfaceName=${encodeURIComponent(interfaceName)}` : '';
    const res = await fetch(`/api/network/devices/dashboard${qs}`);
    if (!res.ok) throw new Error(`Failed to fetch device discovery dashboard: ${res.statusText}`);
    return await res.json();
  }

  async getDeviceDiscoveryInterfaces(): Promise<DeviceDiscoveryInterface[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryInterface[]>('get_device_discovery_interfaces');
    }
    const res = await fetch('/api/network/devices/interfaces');
    if (!res.ok) throw new Error(`Failed to fetch discovery interfaces: ${res.statusText}`);
    return await res.json();
  }

  async getDeviceDiscoveryStatus(): Promise<DeviceDiscoveryStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryStatus>('get_device_discovery_status');
    }
    const res = await fetch('/api/network/devices/status');
    if (!res.ok) throw new Error(`Failed to fetch device discovery status: ${res.statusText}`);
    return await res.json();
  }

  async getDeviceDiscoveryPermissions(): Promise<DeviceDiscoveryPermissions> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryPermissions>('get_device_discovery_permissions');
    }
    const res = await fetch('/api/network/devices/permissions');
    if (!res.ok) throw new Error(`Failed to fetch discovery permissions: ${res.statusText}`);
    return await res.json();
  }

  async startDeviceDiscovery(
    interfaceName?: string | null,
    method?: DiscoveryMethod | null,
    tcpPorts?: number[] | null
  ): Promise<DeviceDiscoveryDashboard> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryDashboard>('start_device_discovery', {
        interfaceName: interfaceName ?? null,
        method: method ?? null,
        tcpPorts: tcpPorts ?? null,
      });
    }
    const res = await fetch('/api/network/devices/scan/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        interfaceName: interfaceName ?? null,
        method: method ?? null,
        tcpPorts: tcpPorts ?? null,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Device discovery failed: ${res.statusText}`);
    return data;
  }

  async stopDeviceDiscovery(): Promise<DeviceDiscoveryStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryStatus>('stop_device_discovery');
    }
    const res = await fetch('/api/network/devices/scan/stop', { method: 'POST' });
    if (!res.ok) throw new Error(`Failed to stop device discovery: ${res.statusText}`);
    return await res.json();
  }

  async refreshDiscoveredDevices(
    interfaceName?: string | null
  ): Promise<DeviceDiscoveryDashboard> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryDashboard>('refresh_discovered_devices', {
        interfaceName: interfaceName ?? null,
      });
    }
    const res = await fetch('/api/network/devices/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interfaceName: interfaceName ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to refresh devices: ${res.statusText}`);
    return data;
  }

  async getDiscoveredDevices(filter?: DeviceFilter | null): Promise<NetworkDevice[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkDevice[]>('get_discovered_devices', {
        filter: filter ?? null,
      });
    }
    const params = new URLSearchParams();
    if (filter?.search) params.set('search', filter.search);
    if (filter?.category) params.set('category', filter.category);
    if (filter?.status) params.set('status', filter.status);
    if (filter?.trustFilter) params.set('trustFilter', filter.trustFilter);
    if (filter?.interfaceName) params.set('interfaceName', filter.interfaceName);
    if (filter?.sortBy) params.set('sortBy', filter.sortBy);
    if (filter?.sortOrder) params.set('sortOrder', filter.sortOrder);
    const qs = params.toString();
    const res = await fetch(`/api/network/devices/list${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error(`Failed to fetch discovered devices: ${res.statusText}`);
    return await res.json();
  }

  async getUnknownDevices(): Promise<NetworkDevice[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkDevice[]>('get_unknown_devices');
    }
    const res = await fetch('/api/network/devices/unknown');
    if (!res.ok) throw new Error(`Failed to fetch unknown devices: ${res.statusText}`);
    return await res.json();
  }

  async getDeviceDetails(deviceId: string): Promise<DeviceDetails | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDetails | null>('get_device_details', { deviceId });
    }
    const res = await fetch(`/api/network/devices/${encodeURIComponent(deviceId)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Failed to fetch device details: ${res.statusText}`);
    return await res.json();
  }

  async updateDiscoveredDevice(input: DeviceUpdateInput): Promise<NetworkDevice> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkDevice>('update_discovered_device', { input });
    }
    const res = await fetch(`/api/network/devices/${encodeURIComponent(input.deviceId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to update device: ${res.statusText}`);
    return data;
  }

  async probeSingleDevice(
    deviceId: string,
    includeTcpPorts = false,
    tcpPorts?: number[] | null
  ): Promise<NetworkDevice> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkDevice>('probe_single_device', {
        deviceId,
        includeTcpPorts,
        tcpPorts: tcpPorts ?? null,
      });
    }
    const res = await fetch(`/api/network/devices/${encodeURIComponent(deviceId)}/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ includeTcpPorts, tcpPorts: tcpPorts ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to probe device: ${res.statusText}`);
    return data;
  }

  async getDeviceDiscoveryHistory(
    period?: string | null,
    deviceId?: string | null
  ): Promise<DeviceHistory> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceHistory>('get_device_discovery_history', {
        period: period ?? null,
        deviceId: deviceId ?? null,
      });
    }
    const params = new URLSearchParams();
    if (period) params.set('period', period);
    if (deviceId) params.set('deviceId', deviceId);
    const qs = params.toString();
    const res = await fetch(`/api/network/devices/history${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error(`Failed to fetch device history: ${res.statusText}`);
    return await res.json();
  }

  async getDeviceDiscoveryStatistics(): Promise<DeviceDiscoveryStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoveryStatistics>('get_device_discovery_statistics');
    }
    const res = await fetch('/api/network/devices/statistics');
    if (!res.ok) throw new Error(`Failed to fetch device statistics: ${res.statusText}`);
    return await res.json();
  }

  async getDeviceDiscoverySettings(): Promise<DeviceDiscoverySettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoverySettings>('get_device_discovery_settings');
    }
    const res = await fetch('/api/network/devices/settings');
    if (!res.ok) throw new Error(`Failed to fetch discovery settings: ${res.statusText}`);
    return await res.json();
  }

  async updateDeviceDiscoverySettings(
    settings: DeviceDiscoverySettings
  ): Promise<DeviceDiscoverySettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoverySettings>('update_device_discovery_settings', {
        settings,
      });
    }
    const res = await fetch('/api/network/devices/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to save discovery settings: ${res.statusText}`);
    return data;
  }

  async setAutoDiscoveryConfig(
    enabled: boolean,
    intervalSecs?: number | null
  ): Promise<DeviceDiscoverySettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceDiscoverySettings>('set_auto_discovery_config', {
        enabled,
        intervalSecs: intervalSecs ?? null,
      });
    }
    const res = await fetch('/api/network/devices/auto-discovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, intervalSecs: intervalSecs ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to configure auto discovery: ${res.statusText}`);
    return data;
  }

  async clearDeviceDiscoveryHistory(): Promise<DeviceHistory> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceHistory>('clear_device_discovery_history');
    }
    const res = await fetch('/api/network/devices/history', { method: 'DELETE' });
    if (!res.ok) throw new Error(`Failed to clear device history: ${res.statusText}`);
    return await res.json();
  }

  async importOuiVendorDatabase(filePath: string): Promise<OuiImportResult> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<OuiImportResult>('import_oui_vendor_database', { filePath });
    }
    const res = await fetch('/api/network/devices/oui-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath }),
    });
    const data = await res.json();
    if (!res.ok && !data?.error) throw new Error(`Failed to import OUI database: ${res.statusText}`);
    return data;
  }

  async exportDiscoveredDevices(
    format: 'csv' | 'json',
    scope: DeviceExportScope = 'all',
    selectedIds: string[] = [],
    filePath?: string
  ): Promise<DeviceExportResult> {
    const cleanName =
      (filePath && filePath.trim()) ||
      `sysmon-devices-${scope}-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`;
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<DeviceExportResult>('export_discovered_devices', {
        filePath: cleanName,
        format,
        scope,
        selectedIds: selectedIds.length > 0 ? selectedIds : null,
      });
    }
    if (filePath && (filePath.includes('/') || filePath.includes('\\'))) {
      const res = await fetch('/api/network/devices/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: cleanName, format, scope, selectedIds }),
      });
      return await res.json();
    }
    const params = new URLSearchParams({ format, scope });
    if (selectedIds.length > 0) params.set('selectedIds', selectedIds.join(','));
    const res = await fetch(`/api/network/devices/export?${params.toString()}`);
    if (!res.ok) throw new Error(`Failed to export devices: ${res.statusText}`);
    const count = Number(res.headers.get('X-Export-Count') || '0');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = cleanName.endsWith(`.${format}`) ? cleanName : `${cleanName}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return {
      success: true,
      format,
      scope,
      path: a.download,
      recordsExported: count,
      bytesWritten: blob.size,
      error: null,
    };
  }

  async setDeviceDiscoveryInterface(interfaceName: string): Promise<string> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<string>('set_device_discovery_interface', { interfaceName });
    }
    const res = await fetch('/api/network/devices/interface', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interfaceName }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Failed to set discovery interface: ${res.statusText}`);
    return data?.interfaceName || interfaceName;
  }

  // ===========================================================================
  // Phase 10: Network Analytics & PCAP Analysis
  // ===========================================================================

  private buildAnalyticsQueryParams(filter?: AnalyticsFilterQuery): string {
    if (!filter) return '';
    const params = new URLSearchParams();
    if (filter.range) params.set('range', filter.range);
    if (filter.startMs != null) params.set('startMs', String(filter.startMs));
    if (filter.endMs != null) params.set('endMs', String(filter.endMs));
    if (filter.interfaceName) params.set('interfaceName', filter.interfaceName);
    if (filter.includeVirtual !== undefined) params.set('includeVirtual', String(filter.includeVirtual));
    if (filter.protocol) params.set('protocol', filter.protocol);
    if (filter.applicationKey) params.set('applicationKey', filter.applicationKey);
    if (filter.direction) params.set('direction', filter.direction);
    if (filter.comparePrevious !== undefined) params.set('comparePrevious', String(filter.comparePrevious));
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  async subscribeToNetworkAnalyticsUpdated(handler: (payload: any) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<any>('network_analytics_updated', handler);
  }

  async subscribeToNetworkAnalyticsReportReady(handler: (report: NetworkAnalyticsReport) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<NetworkAnalyticsReport>('network_analytics_report_ready', handler);
  }

  async subscribeToPcapAnalysisStarted(handler: (payload: any) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<any>('pcap_analysis_started', handler);
  }

  async subscribeToPcapAnalysisProgress(handler: (progress: PcapAnalysisProgress) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<PcapAnalysisProgress>('pcap_analysis_progress', handler);
  }

  async subscribeToPcapAnalysisCompleted(handler: (meta: PcapFileMetadata) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<PcapFileMetadata>('pcap_analysis_completed', handler);
  }

  async subscribeToPcapAnalysisCancelled(handler: (message: string) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<string>('pcap_analysis_cancelled', handler);
  }

  async subscribeToPcapAnalysisError(handler: (error: string) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<string>('pcap_analysis_error', handler);
  }

  async subscribeToPcapExportProgress(handler: (progress: PacketExportProgress) => void): Promise<UnlistenFn> {
    return await listenToTauriStream<PacketExportProgress>('pcap_export_progress', handler);
  }

  async getNetworkAnalyticsOverview(filter?: AnalyticsFilterQuery): Promise<NetworkAnalyticsOverview> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnalyticsOverview>('get_network_analytics_overview', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/overview${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load network analytics overview');
    return data;
  }

  async getNetworkAnalyticsTraffic(filter?: AnalyticsFilterQuery): Promise<NetworkTrafficAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkTrafficAnalytics>('get_network_analytics_traffic', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/traffic${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load traffic analytics');
    return data;
  }

  async getNetworkAnalyticsTrafficSeries(filter?: AnalyticsFilterQuery): Promise<NetworkTrafficSeries> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkTrafficSeries>('get_network_analytics_traffic_series', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/traffic/series${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load traffic series');
    return data;
  }

  async getNetworkAnalyticsProtocols(filter?: AnalyticsFilterQuery): Promise<NetworkProtocolStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkProtocolStatistics>('get_network_analytics_protocols', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/protocols${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load protocol analytics');
    return data;
  }

  async getNetworkAnalyticsApplications(filter?: AnalyticsFilterQuery): Promise<NetworkApplicationAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkApplicationAnalytics>('get_network_analytics_applications', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/applications${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load application analytics');
    return data;
  }

  async getNetworkAnalyticsEndpoints(filter?: AnalyticsFilterQuery): Promise<NetworkEndpointAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkEndpointAnalytics>('get_network_analytics_endpoints', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/endpoints${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load endpoint analytics');
    return data;
  }

  async getNetworkAnalyticsDns(filter?: AnalyticsFilterQuery): Promise<NetworkDnsAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkDnsAnalytics>('get_network_analytics_dns', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/dns${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load DNS analytics');
    return data;
  }

  async getNetworkAnalyticsDevices(filter?: AnalyticsFilterQuery): Promise<NetworkDeviceAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkDeviceAnalytics>('get_network_analytics_devices', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/devices${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load device analytics');
    return data;
  }

  async getNetworkAnalyticsWifi(filter?: AnalyticsFilterQuery): Promise<NetworkWifiAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkWifiAnalytics>('get_network_analytics_wifi', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/wifi${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load Wi-Fi analytics');
    return data;
  }

  async getNetworkAnalyticsQuality(filter?: AnalyticsFilterQuery): Promise<NetworkQualityAnalytics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkQualityAnalytics>('get_network_analytics_quality', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/quality${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load quality analytics');
    return data;
  }

  async getNetworkAnalyticsConversations(filter?: AnalyticsFilterQuery): Promise<NetworkConversation[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkConversation[]>('get_network_analytics_conversations', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/conversations${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load analytics conversations');
    return data;
  }

  async getNetworkAnalyticsTimeline(filter?: AnalyticsFilterQuery): Promise<NetworkTimelinePoint[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkTimelinePoint[]>('get_network_analytics_timeline', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/timeline${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load analytics timeline');
    return data;
  }

  async getNetworkAnalyticsCoverage(filter?: AnalyticsFilterQuery): Promise<NetworkAnalyticsCoverage> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnalyticsCoverage>('get_network_analytics_coverage', {
        filter: filter ?? null,
      });
    }
    const res = await fetch(`/api/network/analytics/coverage${this.buildAnalyticsQueryParams(filter)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed to load monitoring coverage');
    return data;
  }

  async generateNetworkAnalyticsReport(request: NetworkAnalyticsReportRequest): Promise<NetworkAnalyticsReport> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnalyticsReport>('generate_network_analytics_report', {
        request,
      });
    }
    const res = await fetch('/api/network/analytics/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed generating report');
    return data;
  }

  async listNetworkAnalyticsReports(): Promise<NetworkAnalyticsReport[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnalyticsReport[]>('list_network_analytics_reports');
    }
    const res = await fetch('/api/network/analytics/reports');
    if (!res.ok) throw new Error('Failed loading analytics reports');
    return await res.json();
  }

  async exportNetworkAnalyticsSection(
    section: string,
    format: 'json' | 'csv' | 'markdown',
    filePath?: string,
    filter?: AnalyticsFilterQuery
  ): Promise<NetworkAnalyticsExportResult> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnalyticsExportResult>('export_network_analytics_section', {
        section,
        format,
        filePath: filePath ?? null,
        filter: filter ?? null,
      });
    }
    const res = await fetch('/api/network/analytics/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section, format, filePath: filePath ?? null, filter: filter ?? null }),
    });
    const data: NetworkAnalyticsExportResult = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data?.error || 'Failed exporting analytics section');
    }
    if (!filePath && data.content != null && typeof document !== 'undefined') {
      const ext = format === 'markdown' ? 'md' : format;
      const mime = format === 'csv' ? 'text/csv;charset=utf-8' : format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8';
      const blob = new Blob([data.content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sysmon-analytics-${section}-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    return data;
  }

  async getNetworkAnalyticsSettings(): Promise<NetworkAnalyticsSettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnalyticsSettings>('get_network_analytics_settings');
    }
    const res = await fetch('/api/network/analytics/settings');
    if (!res.ok) throw new Error('Failed fetching analytics settings');
    return await res.json();
  }

  async updateNetworkAnalyticsSettings(settings: NetworkAnalyticsSettings): Promise<NetworkAnalyticsSettings> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<NetworkAnalyticsSettings>('update_network_analytics_settings', { settings });
    }
    const res = await fetch('/api/network/analytics/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed saving analytics settings');
    return data;
  }

  async listSavedNetworkFilters(scope?: 'analytics' | 'pcap'): Promise<SavedNetworkFilter[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SavedNetworkFilter[]>('list_saved_network_filters', {
        scope: scope ?? null,
      });
    }
    const qs = scope ? `?scope=${encodeURIComponent(scope)}` : '';
    const res = await fetch(`/api/network/analytics/filters${qs}`);
    if (!res.ok) throw new Error('Failed fetching saved filters');
    return await res.json();
  }

  async saveNetworkFilter(
    name: string,
    scope: 'analytics' | 'pcap',
    description: string,
    filter: PcapFilter
  ): Promise<SavedNetworkFilter> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<SavedNetworkFilter>('save_network_filter', {
        name,
        scope,
        description,
        filter,
      });
    }
    const res = await fetch('/api/network/analytics/filters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, scope, description, filter }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed saving filter preset');
    return data;
  }

  async deleteSavedNetworkFilter(id: string): Promise<boolean> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<boolean>('delete_saved_network_filter', { id });
    }
    const res = await fetch(`/api/network/analytics/filters/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    return Boolean(data?.removed);
  }

  async clearNetworkAnalyticsHistory(): Promise<void> {
    if (this.isTauriAvailable()) {
      await invokeTauriCommand<void>('clear_network_analytics_history');
      return;
    }
    await fetch('/api/network/analytics/history', { method: 'DELETE' });
  }

  async loadPcapFile(filePath: string): Promise<PcapFileMetadata> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapFileMetadata>('load_pcap_file', { filePath });
    }
    const res = await fetch('/api/network/pcap/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed opening PCAP file');
    return data;
  }

  async uploadPcapFile(file: File): Promise<PcapFileMetadata> {
    if (this.isTauriAvailable() && (file as any).path) {
      return await this.loadPcapFile(String((file as any).path));
    }
    const buf = await file.arrayBuffer();
    const res = await fetch('/api/network/pcap/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name || 'capture.pcap'),
      },
      body: buf,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed parsing PCAP file');
    return data;
  }

  async cancelPcapAnalysis(): Promise<void> {
    if (this.isTauriAvailable()) {
      await invokeTauriCommand<void>('cancel_pcap_analysis');
      return;
    }
    await fetch('/api/network/pcap/cancel', { method: 'POST' });
  }

  async getPcapAnalysisStatus(captureId?: string): Promise<PcapAnalysisStatus> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapAnalysisStatus>('get_pcap_analysis_status', {
        captureId: captureId ?? null,
      });
    }
    const qs = captureId ? `?captureId=${encodeURIComponent(captureId)}` : '';
    const res = await fetch(`/api/network/pcap/status${qs}`);
    if (!res.ok) throw new Error('Failed reading PCAP analysis status');
    return await res.json();
  }

  async getPcapFileMetadata(captureId?: string): Promise<PcapFileMetadata | null> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapFileMetadata | null>('get_pcap_file_metadata', {
        captureId: captureId ?? null,
      });
    }
    const qs = captureId ? `?captureId=${encodeURIComponent(captureId)}` : '';
    const res = await fetch(`/api/network/pcap/metadata${qs}`);
    if (!res.ok) return null;
    return await res.json();
  }

  async getRecentPcapFiles(): Promise<PcapFileMetadata[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapFileMetadata[]>('get_recent_pcap_files');
    }
    const res = await fetch('/api/network/pcap/recent');
    if (!res.ok) return [];
    return await res.json();
  }

  async validatePcapFilter(
    captureId: string | undefined,
    filter: PcapFilter
  ): Promise<PcapFilterValidationResult> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapFilterValidationResult>('validate_pcap_filter', {
        captureId: captureId ?? null,
        filter,
      });
    }
    const res = await fetch('/api/network/pcap/filter/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ captureId: captureId ?? null, filter }),
    });
    return await res.json();
  }

  async getPcapPackets(
    captureId?: string,
    filter?: PcapFilter,
    offset = 0,
    limit = 200,
    sortBy = 'id',
    sortOrder: 'asc' | 'desc' = 'asc'
  ): Promise<PcapPacketPage> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapPacketPage>('get_pcap_packets', {
        captureId: captureId ?? null,
        filter: filter ?? null,
        offset,
        limit,
        sortBy,
        sortOrder,
      });
    }
    const res = await fetch('/api/network/pcap/packets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ captureId: captureId ?? null, filter: filter ?? null, offset, limit, sortBy, sortOrder }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed loading PCAP packets');
    return data;
  }

  async getPcapPacketDetails(captureId: string | undefined, packetId: number): Promise<PcapPacketDetails> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapPacketDetails>('get_pcap_packet_details', {
        captureId: captureId ?? null,
        packetId,
      });
    }
    const qs = captureId ? `?captureId=${encodeURIComponent(captureId)}` : '';
    const res = await fetch(`/api/network/pcap/packets/${packetId}${qs}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed loading packet details');
    return data;
  }

  async getPcapConversations(captureId?: string): Promise<PcapConversation[]> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapConversation[]>('get_pcap_conversations', {
        captureId: captureId ?? null,
      });
    }
    const qs = captureId ? `?captureId=${encodeURIComponent(captureId)}` : '';
    const res = await fetch(`/api/network/pcap/conversations${qs}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed loading conversations');
    return data;
  }

  async getPcapStatistics(captureId?: string, filter?: PcapFilter): Promise<PcapStatistics> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapStatistics>('get_pcap_statistics', {
        captureId: captureId ?? null,
        filter: filter ?? null,
      });
    }
    const res = await fetch('/api/network/pcap/statistics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ captureId: captureId ?? null, filter: filter ?? null }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Failed loading PCAP statistics');
    return data;
  }

  async exportPcapSubset(options: PcapExportOptions, filter?: PcapFilter): Promise<PcapExportResult> {
    if (this.isTauriAvailable()) {
      return await invokeTauriCommand<PcapExportResult>('export_pcap_subset', {
        options,
        filter: filter ?? null,
      });
    }
    const res = await fetch('/api/network/pcap/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ options, filter: filter ?? null }),
    });
    if (options.filePath && (options.filePath.includes('/') || options.filePath.includes('\\'))) {
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed exporting PCAP');
      return data;
    }
    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new Error(errData?.error || 'Failed exporting PCAP');
    }
    const count = Number(res.headers.get('X-Export-Count') || '0');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sysmon-pcap-export-${options.scope}-${new Date().toISOString().replace(/[:.]/g, '-')}.${options.format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return {
      success: true,
      format: options.format,
      scope: options.scope,
      filePath: a.download,
      exportedCount: count,
      bytesWritten: blob.size,
      error: null,
    };
  }

  async closePcapCapture(captureId?: string): Promise<void> {
    if (this.isTauriAvailable()) {
      await invokeTauriCommand<void>('close_pcap_capture', { captureId: captureId ?? null });
      return;
    }
    const qs = captureId ? `?captureId=${encodeURIComponent(captureId)}` : '';
    await fetch(`/api/network/pcap/capture${qs}`, { method: 'DELETE' });
  }

  async pingTarget(target: string, port?: number): Promise<PingResult> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<PingResult>('ping_target', {
          target,
          port: port ?? null,
        });
      } catch (err) {
        return {
          target,
          latencyMs: null,
          reachable: false,
          method: 'IPC',
          error: err instanceof Error ? err.message : String(err),
          timestamp: Date.now(),
        };
      }
    }

    const params = new URLSearchParams({ target });
    if (port) params.set('port', String(port));
    const res = await fetch(`/api/system/network-ping?${params.toString()}`);
    return await res.json();
  }

  async getSystemOverview(): Promise<SystemOverview> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<SystemOverview>('get_system_overview');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri IPC overview failed, falling back to HTTP API:', err);
      }
    }

    const res = await fetch('/api/system/overview');
    if (!res.ok) {
      throw new Error(`Failed to fetch system overview: ${res.statusText}`);
    }
    return await res.json();
  }

  async getSystemInfo(): Promise<SystemInfo> {
    const overview = await this.getSystemOverview();
    return overview.systemInfo;
  }

  async getCpuStats(): Promise<CpuStats> {
    const overview = await this.getSystemOverview();
    return overview.cpu;
  }

  async getMemoryStats(): Promise<MemoryStats> {
    const overview = await this.getSystemOverview();
    return overview.memory;
  }

  async getGpuStats(): Promise<GpuStats[]> {
    const overview = await this.getSystemOverview();
    return overview.gpus;
  }

  async getDiskStats(): Promise<DiskStats[]> {
    const overview = await this.getSystemOverview();
    return overview.disks;
  }

  async getNetworkStats(): Promise<NetworkStats> {
    const overview = await this.getSystemOverview();
    return overview.network;
  }

  async getProcesses(): Promise<ProcessInfo[]> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<ProcessInfo[]>('get_processes');
      } catch (err) {
        console.warn('[SystemMonitor] Tauri IPC processes failed, falling back to HTTP API:', err);
      }
    }

    const res = await fetch('/api/system/processes');
    if (!res.ok) {
      throw new Error(`Failed to fetch processes: ${res.statusText}`);
    }
    return await res.json();
  }

  async killProcess(pid: number): Promise<{ success: boolean; message: string }> {
    if (this.isTauriAvailable()) {
      try {
        return await invokeTauriCommand<{ success: boolean; message: string }>('kill_process', { pid });
      } catch (err) {
        return {
          success: false,
          message: `Tauri IPC Error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    try {
      const res = await fetch('/api/system/kill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pid }),
      });
      return await res.json();
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Failed to communicate with host process manager.',
      };
    }
  }
}

export const systemMonitorService: ISystemMonitorService = new RealSystemMonitorService();
