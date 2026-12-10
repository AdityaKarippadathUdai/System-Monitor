use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum CoverageState {
    Available,
    Partial,
    Unavailable,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleCoverageItem {
    pub module_id: String,
    pub label: String,
    pub status: CoverageState,
    pub coverage_percent: f32,
    pub reason: String,
    pub last_sample_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnalyticsCoverage {
    pub overall_status: CoverageState,
    pub overall_coverage_percent: f32,
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub retention_days: u32,
    pub observed_samples: usize,
    pub expected_samples: Option<usize>,
    pub gaps_detected: usize,
    pub modules: Vec<ModuleCoverageItem>,
    pub methodology_notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodMetricDelta {
    pub current: Option<f64>,
    pub previous: Option<f64>,
    pub absolute_change: Option<f64>,
    pub percent_change: Option<f64>,
    pub trend: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsFilterQuery {
    pub range: Option<String>,
    pub start_ms: Option<u64>,
    pub end_ms: Option<u64>,
    pub interface_name: Option<String>,
    pub include_virtual: Option<bool>,
    pub protocol: Option<String>,
    pub application_key: Option<String>,
    pub direction: Option<String>,
    pub device_id: Option<String>,
    pub wifi_ssid: Option<String>,
    pub dns_server: Option<String>,
    pub remote_ip: Option<String>,
    pub compare_previous: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodComparison {
    pub previous_start_ms: u64,
    pub previous_end_ms: u64,
    pub previous_coverage_percent: f32,
    pub downloaded_bytes: PeriodMetricDelta,
    pub uploaded_bytes: PeriodMetricDelta,
    pub peak_download_bytes_sec: PeriodMetricDelta,
    pub peak_upload_bytes_sec: PeriodMetricDelta,
    pub dns_queries_count: PeriodMetricDelta,
    pub dns_avg_latency_ms: PeriodMetricDelta,
    pub security_alerts_count: PeriodMetricDelta,
    pub quality_score: PeriodMetricDelta,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnalyticsOverview {
    pub window_label: String,
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub selected_interface: String,
    pub include_virtual: bool,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub combined_traffic_bytes: u64,
    pub current_download_bytes_sec: u64,
    pub current_upload_bytes_sec: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub average_download_bytes_sec: u64,
    pub average_upload_bytes_sec: u64,
    pub rx_errors: Option<u64>,
    pub tx_errors: Option<u64>,
    pub rx_dropped: Option<u64>,
    pub tx_dropped: Option<u64>,
    pub active_connections_count: usize,
    pub total_connections_count: usize,
    pub listening_ports_count: usize,
    pub active_applications_count: usize,
    pub measured_applications_count: usize,
    pub per_app_bytes_supported: bool,
    pub dns_total_queries: u64,
    pub dns_median_latency_ms: Option<f64>,
    pub dns_p95_latency_ms: Option<f64>,
    pub dns_timeout_rate_percent: Option<f64>,
    pub dns_server_failure_rate_percent: Option<f64>,
    pub active_security_alerts: usize,
    pub critical_security_alerts: usize,
    pub latest_speed_download_mbps: Option<f64>,
    pub latest_speed_upload_mbps: Option<f64>,
    pub latest_latency_ms: Option<f64>,
    pub latest_quality_score: Option<f64>,
    pub stability_state: String,
    pub discovered_devices_total: usize,
    pub online_devices_count: usize,
    pub unknown_devices_count: usize,
    pub wifi_connected: bool,
    pub wifi_ssid: Option<String>,
    pub wifi_signal_dbm: Option<i32>,
    pub wifi_band: Option<String>,
    pub top_application_name: Option<String>,
    pub top_application_bytes: Option<u64>,
    pub top_protocol_label: Option<String>,
    pub top_endpoint_ip: Option<String>,
    pub top_dns_domain: Option<String>,
    pub comparison: Option<PeriodComparison>,
    pub coverage: NetworkAnalyticsCoverage,
    pub generated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkTrafficSeriesPoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub download_bytes_sec: u64,
    pub upload_bytes_sec: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub downloaded_delta_bytes: u64,
    pub uploaded_delta_bytes: u64,
    pub active_connections: usize,
    pub has_data_gap: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InterfaceTrafficBreakdown {
    pub interface_name: String,
    pub display_name: String,
    pub interface_type: String,
    pub is_up: bool,
    pub is_virtual: bool,
    pub downloaded_bytes: u64,
    pub uploaded_bytes: u64,
    pub current_download_bytes_sec: u64,
    pub current_upload_bytes_sec: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub rx_errors: Option<u64>,
    pub tx_errors: Option<u64>,
    pub rx_dropped: Option<u64>,
    pub tx_dropped: Option<u64>,
    pub share_percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkTrafficSeries {
    pub bucket_label: String,
    pub points: Vec<NetworkTrafficSeriesPoint>,
    pub peak_timestamp_ms: Option<u64>,
    pub peak_combined_bytes_sec: u64,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub gap_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkTrafficAnalytics {
    pub window_label: String,
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub selected_interface: String,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub average_download_bytes_sec: u64,
    pub average_upload_bytes_sec: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub series: NetworkTrafficSeries,
    pub interfaces: Vec<InterfaceTrafficBreakdown>,
    pub comparison: Option<PeriodComparison>,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolShareItem {
    pub protocol: String,
    pub layer: String,
    pub source: String,
    pub connection_count: usize,
    pub packet_count: Option<u64>,
    pub byte_count: Option<u64>,
    pub share_percent: f32,
    pub encrypted: Option<bool>,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortDistributionItem {
    pub port: u16,
    pub service_hint: String,
    pub protocol: String,
    pub connection_count: usize,
    pub packet_count: Option<u64>,
    pub byte_count: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncryptedVsPlaintextBreakdown {
    pub available: bool,
    pub source: String,
    pub encrypted_packets: u64,
    pub plaintext_header_packets: u64,
    pub unclassified_packets: u64,
    pub encrypted_percent: Option<f32>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkProtocolStatistics {
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub socket_based_available: bool,
    pub packet_based_available: bool,
    pub total_active_sockets: usize,
    pub total_captured_packets: u64,
    pub transport_breakdown: Vec<ProtocolShareItem>,
    pub application_breakdown: Vec<ProtocolShareItem>,
    pub top_ports: Vec<PortDistributionItem>,
    pub encrypted_vs_plaintext: EncryptedVsPlaintextBreakdown,
    pub methodology_note: String,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplicationAnalyticsEntry {
    pub application_key: String,
    pub name: String,
    pub executable_path: Option<String>,
    pub category: String,
    pub is_measured: bool,
    pub measurement_source: String,
    pub downloaded_bytes: Option<u64>,
    pub uploaded_bytes: Option<u64>,
    pub combined_bytes: Option<u64>,
    pub current_download_bytes_sec: Option<u64>,
    pub current_upload_bytes_sec: Option<u64>,
    pub peak_download_bytes_sec: Option<u64>,
    pub peak_upload_bytes_sec: Option<u64>,
    pub share_percent: Option<f32>,
    pub active_connections: usize,
    pub protocols: Vec<String>,
    pub last_seen_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppTimelinePoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub bytes_per_sec: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppTimelineSeries {
    pub application_key: String,
    pub name: String,
    pub points: Vec<AppTimelinePoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkApplicationAnalytics {
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub per_process_bytes_supported: bool,
    pub attribution_note: String,
    pub total_measured_downloaded_bytes: Option<u64>,
    pub total_measured_uploaded_bytes: Option<u64>,
    pub unattributed_system_bytes: Option<u64>,
    pub applications: Vec<ApplicationAnalyticsEntry>,
    pub top_timeline_series: Vec<AppTimelineSeries>,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EndpointAnalyticsEntry {
    pub remote_ip: String,
    pub resolved_domain: Option<String>,
    pub ip_classification: String,
    pub active_connections: usize,
    pub historical_events: usize,
    pub protocols: Vec<String>,
    pub remote_ports: Vec<u16>,
    pub associated_apps: Vec<String>,
    pub packet_bytes_observed: Option<u64>,
    pub packet_count_observed: Option<u64>,
    pub dns_queries_observed: u64,
    pub alert_count: usize,
    pub first_seen_ms: Option<u64>,
    pub last_seen_ms: Option<u64>,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkEndpointAnalytics {
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub total_unique_endpoints: usize,
    pub active_endpoints_count: usize,
    pub public_endpoints_count: usize,
    pub private_endpoints_count: usize,
    pub endpoints_with_alerts: usize,
    pub byte_measurement_note: String,
    pub endpoints: Vec<EndpointAnalyticsEntry>,
    pub top_ports: Vec<PortDistributionItem>,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsTopDomainAnalytics {
    pub domain: String,
    pub query_count: u64,
    pub nxdomain_count: u64,
    pub failure_count: u64,
    pub timeout_count: u64,
    pub avg_latency_ms: Option<f64>,
    pub last_seen_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsQueryTypeBreakdownItem {
    pub query_type: String,
    pub count: u64,
    pub share_percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsResponseCodeBreakdownItem {
    pub response_code: String,
    pub count: u64,
    pub share_percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsServerBreakdownItem {
    pub server: String,
    pub query_count: u64,
    pub avg_latency_ms: Option<f64>,
    pub failure_count: u64,
    pub timeout_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsTimeSeriesPoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub total_queries: u64,
    pub answered_count: u64,
    pub nxdomain_count: u64,
    pub servfail_count: u64,
    pub timeout_count: u64,
    pub median_latency_ms: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkDnsAnalytics {
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub monitoring_active: bool,
    pub capture_status: String,
    pub total_queries: u64,
    pub answered_count: u64,
    pub nxdomain_count: u64,
    pub servfail_count: u64,
    pub timeout_count: u64,
    pub timeout_rate_percent: Option<f64>,
    pub server_failure_rate_percent: Option<f64>,
    pub nxdomain_rate_percent: Option<f64>,
    pub latency_min_ms: Option<f64>,
    pub latency_median_ms: Option<f64>,
    pub latency_average_ms: Option<f64>,
    pub latency_p95_ms: Option<f64>,
    pub latency_max_ms: Option<f64>,
    pub encrypted_transport_count: u64,
    pub plain_dns_count: u64,
    pub top_domains: Vec<DnsTopDomainAnalytics>,
    pub query_type_breakdown: Vec<DnsQueryTypeBreakdownItem>,
    pub response_code_breakdown: Vec<DnsResponseCodeBreakdownItem>,
    pub server_breakdown: Vec<DnsServerBreakdownItem>,
    pub timeline: Vec<DnsTimeSeriesPoint>,
    pub limitations_note: String,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceVendorAnalyticsItem {
    pub vendor: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCategoryAnalyticsItem {
    pub category: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceAvailabilityPoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub online_count: usize,
    pub offline_count: usize,
    pub total_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceRecentChangeItem {
    pub id: String,
    pub timestamp_ms: u64,
    pub device_name: String,
    pub ip_address: String,
    pub mac_address: Option<String>,
    pub event_type: String,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkDeviceAnalytics {
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub total_discovered: usize,
    pub online_count: usize,
    pub offline_count: usize,
    pub trusted_count: usize,
    pub unknown_count: usize,
    pub ignored_count: usize,
    pub ip_changes_count: usize,
    pub vendor_breakdown: Vec<DeviceVendorAnalyticsItem>,
    pub category_breakdown: Vec<DeviceCategoryAnalyticsItem>,
    pub availability_timeline: Vec<DeviceAvailabilityPoint>,
    pub recent_changes: Vec<DeviceRecentChangeItem>,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiBandAnalyticsItem {
    pub band: String,
    pub network_count: usize,
    pub congestion_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiChannelCongestionItem {
    pub channel: u16,
    pub band: String,
    pub ap_count: usize,
    pub overlapping_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiSignalTimelinePoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub rssi_dbm: Option<i32>,
    pub signal_percent: Option<u8>,
    pub tx_rate_mbps: Option<u32>,
    pub rx_rate_mbps: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkWifiAnalytics {
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub supported: bool,
    pub connected: bool,
    pub active_interface: Option<String>,
    pub current_ssid: Option<String>,
    pub current_bssid: Option<String>,
    pub current_band: Option<String>,
    pub current_channel: Option<u16>,
    pub current_rssi_dbm: Option<i32>,
    pub current_signal_quality_percent: Option<u8>,
    pub tx_rate_mbps: Option<u32>,
    pub rx_rate_mbps: Option<u32>,
    pub security: Option<String>,
    pub min_signal_dbm: Option<i32>,
    pub avg_signal_dbm: Option<f64>,
    pub max_signal_dbm: Option<i32>,
    pub ap_switches_count: usize,
    pub band_stats: Vec<WifiBandAnalyticsItem>,
    pub channel_congestion: Vec<WifiChannelCongestionItem>,
    pub signal_timeline: Vec<WifiSignalTimelinePoint>,
    pub limitations_note: String,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualitySpeedTimelinePoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub download_mbps: Option<f64>,
    pub upload_mbps: Option<f64>,
    pub idle_latency_ms: Option<f64>,
    pub loaded_latency_ms: Option<f64>,
    pub quality_score: Option<f64>,
    pub server_name: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityLatencyTimelinePoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub rtt_ms: Option<f64>,
    pub target: String,
    pub method: String,
    pub success: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkQualityAnalytics {
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub tests_completed: usize,
    pub probes_recorded: usize,
    pub latest_download_mbps: Option<f64>,
    pub latest_upload_mbps: Option<f64>,
    pub avg_download_mbps: Option<f64>,
    pub avg_upload_mbps: Option<f64>,
    pub latest_latency_ms: Option<f64>,
    pub median_latency_ms: Option<f64>,
    pub p95_latency_ms: Option<f64>,
    pub latest_jitter_ms: Option<f64>,
    pub packet_loss_percent: Option<f64>,
    pub latest_quality_score: Option<f64>,
    pub stability_state: String,
    pub probe_methods_observed: Vec<String>,
    pub speed_timeline: Vec<QualitySpeedTimelinePoint>,
    pub latency_timeline: Vec<QualityLatencyTimelinePoint>,
    pub limitations_note: String,
    pub coverage: NetworkAnalyticsCoverage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkConversation {
    pub id: String,
    pub protocol: String,
    pub address_a: String,
    pub port_a: Option<u16>,
    pub address_b: String,
    pub port_b: Option<u16>,
    pub source: String,
    pub state: String,
    pub application_name: Option<String>,
    pub pid: Option<u32>,
    pub packets_a_to_b: Option<u64>,
    pub packets_b_to_a: Option<u64>,
    pub bytes_a_to_b: Option<u64>,
    pub bytes_b_to_a: Option<u64>,
    pub total_packets: Option<u64>,
    pub total_bytes: Option<u64>,
    pub first_seen_ms: Option<u64>,
    pub last_seen_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkTimelinePoint {
    pub timestamp_ms: u64,
    pub label: String,
    pub download_bytes_sec: u64,
    pub upload_bytes_sec: u64,
    pub active_connections: usize,
    pub dns_queries: u64,
    pub security_alerts: usize,
    pub latency_ms: Option<f64>,
    pub wifi_signal_dbm: Option<i32>,
    pub online_devices: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnalyticsSnapshot {
    pub bucket_ts_ms: u64,
    pub interface_name: String,
    pub download_bytes_sec: u64,
    pub upload_bytes_sec: u64,
    pub downloaded_delta_bytes: u64,
    pub uploaded_delta_bytes: u64,
    pub active_connections: usize,
    pub dns_queries: u64,
    pub dns_avg_latency_ms: Option<f64>,
    pub security_alerts: usize,
    pub quality_score: Option<f64>,
    pub latency_ms: Option<f64>,
    pub wifi_signal_dbm: Option<i32>,
    pub online_devices: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnalyticsReportRequest {
    pub title: Option<String>,
    pub format: String,
    pub filter: Option<AnalyticsFilterQuery>,
    #[serde(default)]
    pub include_sections: Vec<String>,
    pub save_to_file_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnalyticsReport {
    pub id: String,
    pub title: String,
    pub generated_at_ms: u64,
    pub format: String,
    pub window_label: String,
    pub window_start_ms: u64,
    pub window_end_ms: u64,
    pub file_path: Option<String>,
    pub bytes_size: usize,
    pub preview_content: String,
    pub overview: NetworkAnalyticsOverview,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnalyticsExportResult {
    pub success: bool,
    pub format: String,
    pub section: String,
    pub file_path: Option<String>,
    pub records_exported: usize,
    pub bytes_written: usize,
    pub content: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnalyticsSettings {
    pub retention_days: u32,
    pub max_snapshot_count: usize,
    pub snapshot_interval_secs: u64,
    pub enable_periodic_snapshots: bool,
    pub pcap_max_file_size_mb: u64,
    pub pcap_max_packets: usize,
    pub pcap_max_memory_mb: usize,
    pub auto_clear_old_reports_days: u32,
    pub schema_version: u32,
    pub storage_path: Option<String>,
}

impl Default for NetworkAnalyticsSettings {
    fn default() -> Self {
        Self {
            retention_days: 30,
            max_snapshot_count: 10_000,
            snapshot_interval_secs: 60,
            enable_periodic_snapshots: true,
            pcap_max_file_size_mb: 256,
            pcap_max_packets: 100_000,
            pcap_max_memory_mb: 128,
            auto_clear_old_reports_days: 30,
            schema_version: 1,
            storage_path: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedFilterPayload {
    pub search: Option<String>,
    pub expression: Option<String>,
    pub protocol: Option<String>,
    pub source_ip: Option<String>,
    pub destination_ip: Option<String>,
    pub source_port: Option<u16>,
    pub destination_port: Option<u16>,
    pub tcp_flag: Option<String>,
    pub min_size: Option<u32>,
    pub max_size: Option<u32>,
    pub start_ms: Option<u64>,
    pub end_ms: Option<u64>,
    pub direction: Option<String>,
    pub dns_domain: Option<String>,
    pub conversation_id: Option<String>,
    pub malformed_only: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedNetworkFilter {
    pub id: String,
    pub name: String,
    pub scope: String,
    pub description: String,
    pub filter: SavedFilterPayload,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
}
