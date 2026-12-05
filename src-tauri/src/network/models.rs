use crate::models::NetworkInterface;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAttributionCapabilities {
    /// "full" | "partial" | "connections_only" | "unavailable"
    pub level: String,
    pub per_process_bytes_supported: bool,
    pub is_elevated: bool,
    pub platform_method: String,
    pub limitation_reason: Option<String>,
    pub unreadable_process_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAttributionStatus {
    /// "fully_supported" | "partially_supported" | "permission_required" | "unsupported" | "monitoring_unavailable"
    pub state: String,
    /// Human-readable status badge label
    pub label: String,
    /// "full" | "partial" | "connections_only" | "unavailable"
    pub level: String,
    pub per_process_bytes_supported: bool,
    pub socket_ownership_supported: bool,
    pub is_elevated: bool,
    pub platform_method: String,
    pub kernel_support: String,
    pub limitation_reason: Option<String>,
    pub remediation_hint: Option<String>,
    pub unreadable_process_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProcessIdentity {
    /// Stable application grouping key across restarts (normalized exe path or name)
    pub application_key: String,
    /// Unique per-execution identity combining PID and OS start time (resilient to PID reuse)
    pub instance_key: String,
    pub pid: u32,
    pub ppid: Option<u32>,
    pub name: String,
    pub executable_path: Option<String>,
    pub start_time_secs: Option<u64>,
    pub start_time_label: Option<String>,
    pub uptime_seconds: Option<u64>,
    pub platform_identity: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PeriodTrafficTotals {
    pub downloaded_bytes: u64,
    pub uploaded_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NetworkStatistics {
    pub interface_name: String,
    pub total_bytes_rx: u64,
    pub total_bytes_tx: u64,
    pub session_bytes_rx: u64,
    pub session_bytes_tx: u64,
    pub total_packets_rx: Option<u64>,
    pub total_packets_tx: Option<u64>,
    pub rx_errors: Option<u64>,
    pub tx_errors: Option<u64>,
    pub rx_dropped: Option<u64>,
    pub tx_dropped: Option<u64>,
    pub packet_loss_percent: Option<f32>,
    pub current_download_speed_bytes_sec: u64,
    pub current_upload_speed_bytes_sec: u64,
    pub peak_download_speed_bytes_sec: u64,
    pub peak_upload_speed_bytes_sec: u64,
    pub active_interfaces_count: usize,
    pub disconnected_interfaces_count: usize,
    pub total_interfaces_count: usize,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkTrafficOverview {
    pub selected_interface: String,
    pub active_interface: String,
    pub include_virtual: bool,
    pub connection_status: String,
    pub current_ipv4: Option<String>,
    pub current_ipv6: Option<String>,
    pub download_speed_bytes_sec: u64,
    pub upload_speed_bytes_sec: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub session_downloaded_bytes: u64,
    pub session_uploaded_bytes: u64,
    pub active_interfaces_count: usize,
    pub disconnected_interfaces_count: usize,
    pub total_interfaces_count: usize,
    pub active_connections_count: usize,
    pub total_connections_count: usize,
    pub period_totals: std::collections::HashMap<String, PeriodTrafficTotals>,
    pub statistics: NetworkStatistics,
    pub interfaces: Vec<NetworkInterface>,
    pub capabilities: NetworkAttributionCapabilities,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInterfaceDetails {
    pub interface: NetworkInterface,
    pub statistics: NetworkStatistics,
    pub history: Vec<NetworkHistoryPoint>,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionEndpoint {
    pub address: String,
    pub port: Option<u16>,
    /// "IPv4" | "IPv6"
    pub address_family: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionProcess {
    pub pid: Option<u32>,
    pub ppid: Option<u32>,
    pub name: String,
    pub executable_path: Option<String>,
    pub user: Option<String>,
    pub start_time_secs: Option<u64>,
    pub start_time_label: Option<String>,
    pub uptime_seconds: Option<u64>,
    pub icon_data_url: Option<String>,
    pub application_key: String,
    pub instance_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionSecurityIndicator {
    /// "new_outbound" | "new_listening_port" | "unfamiliar_remote" | "high_connection_count" | "repeated_attempts"
    pub kind: String,
    /// "info" | "notice"
    pub severity: String,
    pub title: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionEvent {
    pub id: String,
    pub timestamp_ms: u64,
    /// "tcp_established" | "tcp_state_changed" | "connection_closed" | "listening_socket_opened" | "udp_endpoint_appeared" | "udp_endpoint_disappeared" | "process_changed" | "process_terminated"
    pub event_type: String,
    pub connection_id: String,
    pub protocol: String,
    pub address_family: String,
    pub local_address: String,
    pub local_port: u16,
    pub remote_address: String,
    pub remote_port: Option<u16>,
    pub previous_state: Option<String>,
    pub state: String,
    pub pid: Option<u32>,
    pub process_name: String,
    pub executable_path: Option<String>,
    pub interface_name: Option<String>,
    pub duration_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopAppConnectionsSummary {
    pub application_key: String,
    pub name: String,
    pub pid: Option<u32>,
    pub executable_path: Option<String>,
    pub active_connections: usize,
    pub total_sockets: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopRemoteEndpointSummary {
    pub remote_address: String,
    pub remote_port: Option<u16>,
    pub connections_count: usize,
    pub applications: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStatistics {
    pub total_connections: usize,
    pub tcp_total: usize,
    pub tcp_established: usize,
    pub listening_sockets: usize,
    pub udp_endpoints: usize,
    pub other_protocols: usize,
    pub ipv4_count: usize,
    pub ipv6_count: usize,
    pub newly_established_count: usize,
    pub recently_closed_count: usize,
    pub current_activity_count: usize,
    pub active_applications_count: usize,
    pub top_application: Option<TopAppConnectionsSummary>,
    pub top_remote_endpoints: Vec<TopRemoteEndpointSummary>,
    pub state_distribution: std::collections::HashMap<String, usize>,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionMonitoringStatus {
    pub active: bool,
    pub platform_method: String,
    pub per_connection_bytes_supported: bool,
    pub packet_counts_supported: bool,
    pub interface_resolution_supported: bool,
    pub is_elevated: bool,
    pub unreadable_process_count: usize,
    pub limitation_reason: Option<String>,
    pub os_notes: Vec<String>,
    pub polling_interval_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkConnection {
    pub id: String,
    pub pid: Option<u32>,
    pub process_name: String,
    pub executable_path: Option<String>,
    pub protocol: String,
    pub address_family: String,
    pub local_address: String,
    pub local_port: u16,
    pub remote_address: String,
    pub remote_port: Option<u16>,
    pub state: String,
    pub is_loopback: bool,
    pub is_listening: bool,
    pub interface_name: Option<String>,
    pub created_at_ms: u64,
    pub duration_seconds: u64,
    pub last_seen_ms: u64,
    /// "current" | "new" | "recently_closed"
    pub status: String,
    pub rx_bytes_total: Option<u64>,
    pub tx_bytes_total: Option<u64>,
    pub packets_rx: Option<u64>,
    pub packets_tx: Option<u64>,
    pub rx_speed_bytes_sec: Option<u64>,
    pub tx_speed_bytes_sec: Option<u64>,
    pub icon_data_url: Option<String>,
    pub process: Option<ConnectionProcess>,
    pub security_indicators: Vec<ConnectionSecurityIndicator>,
    pub inode: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionDetails {
    pub connection: NetworkConnection,
    pub local_endpoint: ConnectionEndpoint,
    pub remote_endpoint: ConnectionEndpoint,
    pub process: ConnectionProcess,
    pub traffic_supported: bool,
    pub traffic_limitation_note: Option<String>,
    pub related_events: Vec<ConnectionEvent>,
    pub security_indicators: Vec<ConnectionSecurityIndicator>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionHistoryResponse {
    pub period: String,
    pub total_events: usize,
    pub events: Vec<ConnectionEvent>,
    pub history_disclaimer: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionsStreamPayload {
    pub connections: Vec<NetworkConnection>,
    pub recently_closed: Vec<NetworkConnection>,
    pub statistics: ConnectionStatistics,
    pub monitoring_status: ConnectionMonitoringStatus,
    pub new_events: Vec<ConnectionEvent>,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessNetworkUsage {
    pub pid: u32,
    pub name: String,
    pub executable_path: Option<String>,
    pub user: Option<String>,
    pub category: String,
    pub identity: ProcessIdentity,
    pub icon_data_url: Option<String>,
    pub download_speed_bytes_sec: Option<u64>,
    pub upload_speed_bytes_sec: Option<u64>,
    pub total_downloaded_bytes: Option<u64>,
    pub total_uploaded_bytes: Option<u64>,
    pub combined_speed_bytes_sec: Option<u64>,
    pub combined_total_bytes: Option<u64>,
    pub traffic_share_percent: Option<f32>,
    pub is_measured: bool,
    pub measurement_source: String,
    pub active_connections: usize,
    pub total_sockets: usize,
    pub protocols: Vec<String>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkHistoryPoint {
    pub timestamp: u64,
    pub time_label: String,
    pub download_bytes_sec: u64,
    pub upload_bytes_sec: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub downloaded_delta_bytes: u64,
    pub uploaded_delta_bytes: u64,
    pub active_connections: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessHistorySummary {
    pub application_key: String,
    pub instance_key: String,
    pub pid: u32,
    pub name: String,
    pub executable_path: Option<String>,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub last_seen_ms: u64,
    pub sessions_count: usize,
    pub is_measured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkHistoryResponse {
    pub period: String,
    pub interface_name: String,
    pub points: Vec<NetworkHistoryPoint>,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub top_applications: Vec<ProcessHistorySummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessNetworkDetails {
    pub usage: ProcessNetworkUsage,
    pub connections: Vec<NetworkConnection>,
    pub history: Vec<NetworkHistoryPoint>,
    pub capabilities: NetworkAttributionCapabilities,
    pub attribution_status: NetworkAttributionStatus,
    pub terminated: bool,
    pub cumulative_received_bytes: Option<u64>,
    pub cumulative_transmitted_bytes: Option<u64>,
    pub remote_addresses: Vec<String>,
    pub remote_ports: Vec<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessNetworkHistory {
    pub application_key: String,
    pub pid: Option<u32>,
    pub instance_key: Option<String>,
    pub name: String,
    pub executable_path: Option<String>,
    pub period: String,
    pub points: Vec<NetworkHistoryPoint>,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub peak_download_bytes_sec: u64,
    pub peak_upload_bytes_sec: u64,
    pub sessions_count: usize,
    pub is_measured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UsageWindowSummary {
    pub downloaded_bytes: u64,
    pub uploaded_bytes: u64,
    pub total_bytes: u64,
    pub measured_apps_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplicationNetworkSummary {
    pub period: String,
    pub active_applications_count: usize,
    pub measured_applications_count: usize,
    pub total_download_speed_bytes_sec: Option<u64>,
    pub total_upload_speed_bytes_sec: Option<u64>,
    pub total_downloaded_bytes: Option<u64>,
    pub total_uploaded_bytes: Option<u64>,
    pub top_consumer: Option<ProcessHistorySummary>,
    pub top_download_apps: Vec<ProcessHistorySummary>,
    pub top_upload_apps: Vec<ProcessHistorySummary>,
    pub top_total_apps: Vec<ProcessHistorySummary>,
    pub daily_usage: UsageWindowSummary,
    pub weekly_usage: UsageWindowSummary,
    pub monthly_usage: UsageWindowSummary,
    pub attribution_status: NetworkAttributionStatus,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessNetworkStreamPayload {
    pub overview: NetworkTrafficOverview,
    pub processes: Vec<ProcessNetworkUsage>,
    pub connections: Vec<NetworkConnection>,
    pub attribution_status: NetworkAttributionStatus,
    pub summary: ApplicationNetworkSummary,
    pub timestamp: u64,
}

/// Internal raw socket entry collected by platform backends before attribution/rate calculation.
#[derive(Debug, Clone)]
pub struct RawSocketEntry {
    pub protocol: String,
    pub local_address: String,
    pub local_port: u16,
    pub remote_address: String,
    pub remote_port: Option<u16>,
    pub state: String,
    pub pid: Option<u32>,
    pub uid: Option<u32>,
    pub inode: Option<u64>,
    pub is_loopback: bool,
    /// Measured cumulative bytes received on this socket (if provided by kernel)
    pub rx_bytes: Option<u64>,
    /// Measured cumulative bytes sent/acked on this socket (if provided by kernel)
    pub tx_bytes: Option<u64>,
    /// Optional OS interface index (e.g., Linux Netlink idiag_if)
    pub interface_index: Option<u32>,
    /// Optional measured packet counts (None when unavailable)
    pub packets_rx: Option<u64>,
    pub packets_tx: Option<u64>,
}

/// Internal platform snapshot of socket ownership + optional kernel byte counters.
#[derive(Debug, Clone)]
pub struct PlatformSocketSnapshot {
    pub sockets: Vec<RawSocketEntry>,
    pub capabilities: NetworkAttributionCapabilities,
    pub attribution_status: NetworkAttributionStatus,
}
