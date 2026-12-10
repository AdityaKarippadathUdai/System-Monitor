use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiscoveryMethod {
    NeighborTable,
    Arp,
    Icmp,
    TcpPorts,
    Combined,
}

impl Default for DiscoveryMethod {
    fn default() -> Self {
        Self::Combined
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceCategory {
    Computer,
    Laptop,
    Smartphone,
    Tablet,
    Router,
    AccessPoint,
    Printer,
    SmartTv,
    IotDevice,
    Server,
    NetworkEquipment,
    Unknown,
}

impl Default for DeviceCategory {
    fn default() -> Self {
        Self::Unknown
    }
}

impl DeviceCategory {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Computer => "computer",
            Self::Laptop => "laptop",
            Self::Smartphone => "smartphone",
            Self::Tablet => "tablet",
            Self::Router => "router",
            Self::AccessPoint => "access_point",
            Self::Printer => "printer",
            Self::SmartTv => "smart_tv",
            Self::IotDevice => "iot_device",
            Self::Server => "server",
            Self::NetworkEquipment => "network_equipment",
            Self::Unknown => "unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceStatus {
    Online,
    Offline,
    Unknown,
}

impl Default for DeviceStatus {
    fn default() -> Self {
        Self::Unknown
    }
}

impl DeviceStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Online => "online",
            Self::Offline => "offline",
            Self::Unknown => "unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConfidenceLevel {
    Low,
    Medium,
    High,
    UserVerified,
}

impl Default for ConfidenceLevel {
    fn default() -> Self {
        Self::Low
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HostnameSource {
    ReverseDns,
    Mdns,
    Netbios,
    Dhcp,
    OsHosts,
    UserCustom,
    None,
}

impl Default for HostnameSource {
    fn default() -> Self {
        Self::None
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceEventType {
    Discovered,
    Online,
    Offline,
    IpChanged,
    MacChanged,
    HostnameChanged,
    Flapping,
    Disappeared,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TcpPortState {
    Open,
    Closed,
    Filtered,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceSortField {
    Name,
    Ip,
    LastSeen,
    ResponseTime,
}

impl Default for DeviceSortField {
    fn default() -> Self {
        Self::LastSeen
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceExportScope {
    All,
    Online,
    Unknown,
    Selected,
}

impl Default for DeviceExportScope {
    fn default() -> Self {
        Self::All
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDiscoveryInterface {
    pub name: String,
    pub display_name: String,
    pub interface_type: String,
    pub is_up: bool,
    pub ip4: Option<String>,
    pub ip6: Option<String>,
    pub subnet_mask: Option<String>,
    pub cidr_prefix: Option<u8>,
    pub network_address: Option<String>,
    pub broadcast_address: Option<String>,
    pub gateway: Option<String>,
    pub mac: Option<String>,
    pub scan_host_limit: usize,
    pub scannable: bool,
    pub unavailable_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalNetworkInfo {
    pub interface_name: String,
    pub display_name: String,
    pub interface_type: String,
    pub is_up: bool,
    pub ipv4_address: Option<String>,
    pub ipv6_address: Option<String>,
    pub subnet_mask: Option<String>,
    pub cidr_prefix: Option<u8>,
    pub network_address: Option<String>,
    pub gateway_ip: Option<String>,
    pub host_count_estimate: usize,
    pub scan_status_label: String,
    pub last_scan_timestamp_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceIdentity {
    pub mac_address: Option<String>,
    pub mac_randomized: bool,
    pub vendor: String,
    pub vendor_prefix: Option<String>,
    pub resolved_hostname: Option<String>,
    pub hostname_source: HostnameSource,
    pub custom_name: Option<String>,
    pub device_category: DeviceCategory,
    pub user_category: Option<DeviceCategory>,
    pub effective_category: DeviceCategory,
    pub operating_system_hint: Option<String>,
    pub identification_confidence: ConfidenceLevel,
    pub evidence_notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceNetworkInformation {
    pub ipv4_address: Option<String>,
    pub ipv6_address: Option<String>,
    pub previous_ipv4_addresses: Vec<String>,
    pub mac_address: Option<String>,
    pub previous_mac_addresses: Vec<String>,
    pub interface_name: String,
    pub subnet: Option<String>,
    pub is_gateway: bool,
    pub is_local_host: bool,
    pub discovery_source: String,
    pub discovery_sources: Vec<String>,
    pub reverse_dns: Option<String>,
    pub mdns_name: Option<String>,
    pub netbios_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceRttSample {
    pub timestamp_ms: u64,
    pub rtt_ms: Option<f32>,
    pub reachable: bool,
    pub method: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DeviceAvailability {
    pub status: DeviceStatus,
    pub last_response_ms: Option<f32>,
    pub min_response_ms: Option<f32>,
    pub avg_response_ms: Option<f32>,
    pub max_response_ms: Option<f32>,
    pub sample_count: u64,
    pub successful_probes: u64,
    pub uptime_percentage: Option<f32>,
    pub uptime_caveat: Option<String>,
    pub last_online_ms: Option<u64>,
    pub last_offline_ms: Option<u64>,
    pub status_transitions: u64,
    pub recent_rtt_samples: Vec<DeviceRttSample>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceService {
    pub port: u16,
    pub protocol: String,
    pub state: TcpPortState,
    pub observed_banner_or_source: Option<String>,
    pub common_port_label: Option<String>,
    pub last_checked_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkDevice {
    pub id: String,
    pub display_name: String,
    pub identity: DeviceIdentity,
    pub network: DeviceNetworkInformation,
    pub availability: DeviceAvailability,
    pub observed_services: Vec<DeviceService>,
    pub first_seen_ms: u64,
    pub last_seen_ms: u64,
    pub is_new: boolean_false_compat::BoolField,
    pub is_unknown: bool,
    pub ip_changed_recently: bool,
    pub mac_changed_recently: bool,
    pub is_trusted: bool,
    pub is_ignored: bool,
    pub is_favorite: bool,
    pub notes: String,
}

mod boolean_false_compat {
    pub type BoolField = bool;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceEvent {
    pub id: String,
    pub device_id: String,
    pub device_label: String,
    pub timestamp_ms: u64,
    pub event_type: DeviceEventType,
    pub previous_value: Option<String>,
    pub new_value: Option<String>,
    pub interface_name: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceHistoryPoint {
    pub timestamp_ms: u64,
    pub time_label: String,
    pub total_devices: usize,
    pub online_devices: usize,
    pub offline_devices: usize,
    pub avg_response_ms: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceHistory {
    pub period: String,
    pub events: Vec<DeviceEvent>,
    pub points: Vec<DeviceHistoryPoint>,
    pub total_events: usize,
    pub retention_days: u32,
    pub disclaimer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceVendorCount {
    pub vendor: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDiscoveryStatistics {
    pub total_discovered: usize,
    pub online_count: usize,
    pub offline_count: usize,
    pub unknown_status_count: usize,
    pub new_devices_count: usize,
    pub unknown_devices_count: usize,
    pub changed_ip_count: usize,
    pub trusted_count: usize,
    pub ignored_count: usize,
    pub by_category: HashMap<String, usize>,
    pub by_vendor: Vec<DeviceVendorCount>,
    pub avg_response_ms: Option<f32>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDiscoveryPermissions {
    pub neighbor_table_available: bool,
    pub arp_scan_available: bool,
    pub icmp_available: bool,
    pub tcp_probe_available: bool,
    pub is_elevated: bool,
    pub platform_label: String,
    pub explanation: String,
    pub limitation_reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDiscoveryProgress {
    pub scan_id: String,
    pub running: bool,
    pub paused_for_system_load: bool,
    pub cancelled: bool,
    pub phase: String,
    pub percent_complete: f32,
    pub hosts_scanned: usize,
    pub hosts_total: usize,
    pub devices_found: usize,
    pub started_at_ms: Option<u64>,
    pub completed_at_ms: Option<u64>,
    pub duration_ms: Option<u64>,
    pub selected_method: DiscoveryMethod,
    pub selected_interface: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDiscoveryStatus {
    pub scanning: bool,
    pub paused_for_system_load: bool,
    pub last_scan_started_ms: Option<u64>,
    pub last_scan_completed_ms: Option<u64>,
    pub last_scan_duration_ms: Option<u64>,
    pub last_error: Option<String>,
    pub auto_discovery_enabled: bool,
    pub auto_discovery_interval_secs: u64,
    pub selected_method: DiscoveryMethod,
    pub selected_interface: String,
    pub permissions: DeviceDiscoveryPermissions,
    pub progress: DeviceDiscoveryProgress,
    pub oui_database_entries: usize,
    pub oui_database_source: String,
    pub oui_database_updated_ms: Option<u64>,
    pub data_file_path: String,
    pub settings_file_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDiscoverySettings {
    pub auto_discovery_enabled: bool,
    pub auto_discovery_interval_secs: u64,
    pub default_method: DiscoveryMethod,
    pub enable_icmp_probes: boolean_true_compat::BoolField,
    pub enable_tcp_port_probes: bool,
    pub tcp_probe_ports: Vec<u16>,
    pub probe_concurrency: usize,
    pub probe_timeout_ms: u64,
    pub max_subnet_hosts: usize,
    pub pause_under_high_cpu_percent: f32,
    pub retention_days: u32,
    pub enable_security_integration: bool,
    pub oui_db_path: Option<String>,
}

mod boolean_true_compat {
    pub type BoolField = bool;
}

impl Default for DeviceDiscoverySettings {
    fn default() -> Self {
        Self {
            auto_discovery_enabled: false,
            auto_discovery_interval_secs: 300,
            default_method: DiscoveryMethod::Combined,
            enable_icmp_probes: true,
            enable_tcp_port_probes: false,
            tcp_probe_ports: vec![22, 53, 80, 443, 445, 548, 631, 3389, 8080],
            probe_concurrency: 24,
            probe_timeout_ms: 450,
            max_subnet_hosts: 512,
            pause_under_high_cpu_percent: 85.0,
            retention_days: 30,
            enable_security_integration: true,
            oui_db_path: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDiscoveryDashboard {
    pub status: DeviceDiscoveryStatus,
    pub statistics: DeviceDiscoveryStatistics,
    pub local_network: Option<LocalNetworkInfo>,
    pub interfaces: Vec<DeviceDiscoveryInterface>,
    pub devices: Vec<NetworkDevice>,
    pub unknown_devices: Vec<NetworkDevice>,
    pub recent_events: Vec<DeviceEvent>,
    pub settings: DeviceDiscoverySettings,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDetails {
    pub device: NetworkDevice,
    pub events: Vec<DeviceEvent>,
    pub oui_caveat: String,
    pub trust_caveat: String,
    pub availability_caveat: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DeviceUpdateInput {
    pub device_id: String,
    pub custom_name: Option<String>,
    pub user_category: Option<DeviceCategory>,
    pub notes: Option<String>,
    pub is_trusted: Option<bool>,
    pub is_ignored: Option<bool>,
    pub is_favorite: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DeviceFilter {
    pub search: Option<String>,
    pub category: Option<String>,
    pub status: Option<String>,
    pub trust_filter: Option<String>,
    pub interface_name: Option<String>,
    pub sort_by: Option<DeviceSortField>,
    pub sort_order: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceExportResult {
    pub success: bool,
    pub format: String,
    pub scope: String,
    pub path: String,
    pub records_exported: usize,
    pub bytes_written: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OuiImportResult {
    pub success: bool,
    pub entries_loaded: usize,
    pub source_label: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct NeighborEntry {
    pub ip_address: String,
    pub is_ipv6: bool,
    pub mac_address: Option<String>,
    pub interface_name: Option<String>,
    pub state: String,
    pub is_reachable_state: bool,
    pub source: String,
}

#[derive(Debug, Clone)]
pub struct DeviceProbeResponse {
    pub ipv4_address: Option<String>,
    pub ipv6_address: Option<String>,
    pub mac_address: Option<String>,
    pub interface_name: String,
    pub rtt_ms: Option<f32>,
    pub reachable: bool,
    pub source: String,
    pub services: Vec<DeviceService>,
}

#[derive(Debug, Clone)]
pub struct DeviceIdentificationResult {
    pub vendor: String,
    pub vendor_prefix: Option<String>,
    pub mac_randomized: bool,
    pub category: DeviceCategory,
    pub operating_system_hint: Option<String>,
    pub confidence: ConfidenceLevel,
    pub evidence_notes: Vec<String>,
}
