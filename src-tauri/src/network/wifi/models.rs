use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum WifiBand {
    #[serde(rename = "2.4ghz")]
    Band24Ghz,
    #[serde(rename = "5ghz")]
    Band5Ghz,
    #[serde(rename = "6ghz")]
    Band6Ghz,
    Unknown,
}

impl WifiBand {
    pub fn label(&self) -> &'static str {
        match self {
            WifiBand::Band24Ghz => "2.4 GHz",
            WifiBand::Band5Ghz => "5 GHz",
            WifiBand::Band6Ghz => "6 GHz",
            WifiBand::Unknown => "Unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum WifiSecurity {
    Open,
    Wep,
    Wpa,
    Wpa2,
    Wpa3,
    #[serde(rename = "wpa2_wpa3")]
    Wpa2Wpa3,
    Enterprise,
    Unknown,
}

impl WifiSecurity {
    pub fn label(&self) -> &'static str {
        match self {
            WifiSecurity::Open => "Open",
            WifiSecurity::Wep => "WEP",
            WifiSecurity::Wpa => "WPA",
            WifiSecurity::Wpa2 => "WPA2",
            WifiSecurity::Wpa3 => "WPA3",
            WifiSecurity::Wpa2Wpa3 => "WPA2 / WPA3 Mixed",
            WifiSecurity::Enterprise => "Enterprise (802.1X)",
            WifiSecurity::Unknown => "Unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum WifiStandard {
    #[serde(rename = "802.11a")]
    Dot11a,
    #[serde(rename = "802.11b")]
    Dot11b,
    #[serde(rename = "802.11g")]
    Dot11g,
    #[serde(rename = "802.11n")]
    Dot11n,
    #[serde(rename = "802.11ac")]
    Dot11ac,
    #[serde(rename = "802.11ax")]
    Dot11ax,
    #[serde(rename = "802.11be")]
    Dot11be,
    Unknown,
}

impl WifiStandard {
    pub fn label(&self) -> &'static str {
        match self {
            WifiStandard::Dot11a => "Wi-Fi 2 (802.11a)",
            WifiStandard::Dot11b => "Wi-Fi 1 (802.11b)",
            WifiStandard::Dot11g => "Wi-Fi 3 (802.11g)",
            WifiStandard::Dot11n => "Wi-Fi 4 (802.11n)",
            WifiStandard::Dot11ac => "Wi-Fi 5 (802.11ac)",
            WifiStandard::Dot11ax => "Wi-Fi 6 / 6E (802.11ax)",
            WifiStandard::Dot11be => "Wi-Fi 7 (802.11be)",
            WifiStandard::Unknown => "Unavailable",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WifiSignalQuality {
    Excellent,
    Good,
    Fair,
    Weak,
    VeryWeak,
    Unknown,
}

impl WifiSignalQuality {
    pub fn label(&self) -> &'static str {
        match self {
            WifiSignalQuality::Excellent => "Excellent",
            WifiSignalQuality::Good => "Good",
            WifiSignalQuality::Fair => "Fair",
            WifiSignalQuality::Weak => "Weak",
            WifiSignalQuality::VeryWeak => "Very Weak",
            WifiSignalQuality::Unknown => "Unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WifiCapabilityStatus {
    WifiSupported,
    NoWirelessAdapter,
    WifiDisabled,
    Disconnected,
    ScanPermissionRequired,
    ScanInProgress,
    ScanUnavailable,
    NetworkManagerUnavailable,
    WlanAutoconfigUnavailable,
    UnsupportedApi,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiInterface {
    pub name: String,
    pub display_name: String,
    pub mac: Option<String>,
    pub driver: Option<String>,
    pub is_up: bool,
    pub radio_enabled: Option<bool>,
    pub connected: bool,
    pub supports_scan: bool,
    pub supports_6ghz: Option<bool>,
    pub backend: String,
    pub state_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiCapabilities {
    pub status: WifiCapabilityStatus,
    pub status_label: String,
    pub supported: bool,
    pub can_scan: bool,
    pub radio_enabled: Option<bool>,
    pub network_manager_available: Option<bool>,
    pub iw_available: Option<bool>,
    pub wlan_api_available: Option<bool>,
    pub backend: String,
    pub limitation_reason: Option<String>,
    pub setup_instructions: Vec<String>,
    pub interfaces: Vec<WifiInterface>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiConnection {
    pub interface_name: String,
    pub connected: bool,
    pub status_label: String,
    pub ssid: Option<String>,
    pub hidden_ssid: bool,
    pub bssid: Option<String>,
    pub signal_percent: Option<u8>,
    pub signal_quality: WifiSignalQuality,
    pub signal_quality_label: String,
    pub rssi_dbm: Option<i32>,
    pub signal_scale_note: String,
    pub frequency_mhz: Option<u32>,
    pub band: WifiBand,
    pub band_label: String,
    pub channel: Option<u16>,
    pub channel_width_mhz: Option<u16>,
    pub standard: WifiStandard,
    pub standard_label: String,
    pub security: WifiSecurity,
    pub security_label: String,
    pub auth_method: Option<String>,
    pub link_speed_mbps: Option<u32>,
    pub rx_rate_mbps: Option<u32>,
    pub tx_rate_mbps: Option<u32>,
    pub ipv4: Option<String>,
    pub ipv6: Option<String>,
    pub gateway: Option<String>,
    pub dns_servers: Vec<String>,
    pub vendor: String,
    pub vendor_is_known: bool,
    pub mac_randomized_or_local: bool,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub id: String,
    pub ssid: String,
    pub hidden_ssid: bool,
    pub bssid: Option<String>,
    pub signal_percent: Option<u8>,
    pub signal_quality: WifiSignalQuality,
    pub signal_quality_label: String,
    pub rssi_dbm: Option<i32>,
    pub frequency_mhz: Option<u32>,
    pub channel: Option<u16>,
    pub channel_width_mhz: Option<u16>,
    pub band: WifiBand,
    pub band_label: String,
    pub security: WifiSecurity,
    pub security_label: String,
    pub security_raw: Option<String>,
    pub auth_method: Option<String>,
    pub standard: WifiStandard,
    pub standard_label: String,
    pub max_rate_mbps: Option<u32>,
    pub interface_name: String,
    pub connected: bool,
    pub currently_observed: bool,
    pub first_seen_ms: u64,
    pub last_seen_ms: u64,
    pub vendor: String,
    pub vendor_is_known: bool,
    pub mac_randomized_or_local: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiScanError {
    pub code: String,
    pub message: String,
    pub remediation: Option<String>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiScanStatus {
    pub scanning: bool,
    pub status: WifiCapabilityStatus,
    pub status_label: String,
    pub active_interface: Option<String>,
    pub last_scan_started_ms: Option<u64>,
    pub last_scan_completed_ms: Option<u64>,
    pub network_count: usize,
    pub auto_scan_enabled: bool,
    pub auto_scan_interval_secs: u64,
    pub can_stop_scan: bool,
    pub last_error: Option<WifiScanError>,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiScanResult {
    pub status: WifiScanStatus,
    pub networks: Vec<WifiNetwork>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiSignalMeasurement {
    pub timestamp_ms: u64,
    pub time_label: String,
    pub ssid: Option<String>,
    pub bssid: Option<String>,
    pub rssi_dbm: Option<i32>,
    pub signal_percent: Option<u8>,
    pub signal_quality: WifiSignalQuality,
    pub link_speed_mbps: Option<u32>,
    pub frequency_mhz: Option<u32>,
    pub channel: Option<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiSignalHistory {
    pub interface_name: Option<String>,
    pub range_secs: u64,
    pub points: Vec<WifiSignalMeasurement>,
    pub current: Option<WifiSignalMeasurement>,
    pub min_rssi_dbm: Option<i32>,
    pub max_rssi_dbm: Option<i32>,
    pub avg_rssi_dbm: Option<i32>,
    pub avg_signal_percent: Option<u8>,
    pub scale_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiChannel {
    pub channel: u16,
    pub frequency_mhz: u32,
    pub band: WifiBand,
    pub band_label: String,
    pub nearby_ap_count: usize,
    pub overlapping_ap_count: usize,
    pub overlapping_channels: Vec<u16>,
    pub is_non_overlapping_canonical: bool,
    pub congestion_indicator: String,
    pub strongest_signal_percent: Option<u8>,
    pub strongest_rssi_dbm: Option<i32>,
    pub observed_widths_mhz: Vec<u16>,
    pub network_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiBandSummary {
    pub band: WifiBand,
    pub band_label: String,
    pub ap_count: usize,
    pub share_percent: f32,
    pub average_signal_percent: Option<f32>,
    pub average_rssi_dbm: Option<f32>,
    pub strongest_ap_ssid: Option<String>,
    pub strongest_ap_bssid: Option<String>,
    pub strongest_ap_signal_percent: Option<u8>,
    pub strongest_ap_rssi_dbm: Option<i32>,
    pub channels_observed: Vec<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiChannelAnalysis {
    pub channels_24ghz: Vec<WifiChannel>,
    pub channels_5ghz: Vec<WifiChannel>,
    pub channels_6ghz: Vec<WifiChannel>,
    pub unknown_frequency_count: usize,
    pub recommended_24ghz_channels: Vec<u16>,
    pub methodology_note: String,
    pub regional_note: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiBandStatistics {
    pub bands: Vec<WifiBandSummary>,
    pub total_networks: usize,
    pub unknown_band_count: usize,
    pub supports_6ghz: Option<bool>,
    pub note: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiHistoryEntry {
    pub id: String,
    pub ssid: String,
    pub hidden_ssid: bool,
    pub bssid: Option<String>,
    pub signal_percent: Option<u8>,
    pub rssi_dbm: Option<i32>,
    pub frequency_mhz: Option<u32>,
    pub channel: Option<u16>,
    pub band: WifiBand,
    pub security: WifiSecurity,
    pub security_label: String,
    pub first_seen_ms: u64,
    pub last_seen_ms: u64,
    pub observation_count: u64,
    pub currently_observed: bool,
    pub vendor: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiHistorySignalSample {
    pub timestamp_ms: u64,
    pub signal_percent: Option<u8>,
    pub rssi_dbm: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiHistoryResponse {
    pub period: String,
    pub retention_days: u32,
    pub total_entries: usize,
    pub currently_observed_count: usize,
    pub entries: Vec<WifiHistoryEntry>,
    pub privacy_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiAccessPointDetails {
    pub network: WifiNetwork,
    pub security_description: String,
    pub security_severity: String,
    pub vendor: String,
    pub vendor_is_known: bool,
    pub mac_randomized_or_local: bool,
    pub identity_disclaimer: String,
    pub signal_observations: Vec<WifiHistorySignalSample>,
    pub observation_count: u64,
    pub channel_overlap_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiSecurityGuideItem {
    pub security: WifiSecurity,
    pub label: String,
    pub severity: String,
    pub explanation: String,
}

#[allow(dead_code)]
pub type WifiSignalMap = HashMap<String, Vec<WifiHistorySignalSample>>;
