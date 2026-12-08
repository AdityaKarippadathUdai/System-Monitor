use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpeedTestStage {
    Idle,
    PreparingTest,
    MeasuringIdleLatency,
    TestingDownload,
    TestingUpload,
    CalculatingResults,
    Completed,
    Cancelled,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpeedTestStatus {
    NotTested,
    Running,
    Completed,
    PartialMeasurements,
    Cancelled,
    Unavailable,
    Timeout,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LatencyMethod {
    Icmp,
    Tcp,
    Http,
    Dns,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProbeTargetKind {
    Gateway,
    DnsServer,
    TestServer,
    InternetEndpoint,
    Custom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NetworkStabilityState {
    NotTested,
    Connected,
    Degraded,
    DnsDegraded,
    Offline,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QualityScoreLabel {
    InsufficientData,
    Excellent,
    Good,
    Fair,
    Poor,
    SeverelyDegraded,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestServer {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub host: String,
    pub download_url: String,
    pub upload_url: String,
    pub latency_url: String,
    pub region: String,
    pub location_verified: bool,
    pub priority: u32,
    pub is_custom: bool,
    pub is_self_hosted_template: bool,
    pub enabled: bool,
    pub last_rtt_ms: Option<f64>,
    pub available: Option<bool>,
    pub last_checked_ms: Option<u64>,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSpeedTestServerInput {
    pub name: String,
    pub provider: String,
    pub download_url: String,
    pub upload_url: String,
    pub latency_url: String,
    pub region: Option<String>,
    pub priority: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestConfig {
    pub server_id: Option<String>,
    pub auto_select_server: bool,
    pub run_download: bool,
    pub run_upload: bool,
    pub download_duration_secs: u64,
    pub upload_duration_secs: u64,
    pub max_transfer_bytes: u64,
    pub timeout_secs: u64,
    pub idle_latency_samples: u32,
    pub probe_method: LatencyMethod,
}

impl Default for SpeedTestConfig {
    fn default() -> Self {
        Self {
            server_id: None,
            auto_select_server: true,
            run_download: true,
            run_upload: true,
            download_duration_secs: 8,
            upload_duration_secs: 6,
            max_transfer_bytes: 256 * 1024 * 1024,
            timeout_secs: 20,
            idle_latency_samples: 5,
            probe_method: LatencyMethod::Tcp,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestProgress {
    pub run_id: String,
    pub stage: SpeedTestStage,
    pub stage_label: String,
    pub percent_complete: f64,
    pub server_name: Option<String>,
    pub current_download_mbps: Option<f64>,
    pub current_upload_mbps: Option<f64>,
    pub current_latency_ms: Option<f64>,
    pub download_latency_ms: Option<f64>,
    pub upload_latency_ms: Option<f64>,
    pub bytes_downloaded: u64,
    pub bytes_uploaded: u64,
    pub elapsed_secs: f64,
    pub is_running: bool,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestResult {
    pub id: String,
    pub timestamp_ms: u64,
    pub status: SpeedTestStatus,
    pub status_detail: String,
    pub server_id: String,
    pub server_name: String,
    pub server_provider: String,
    pub server_region: String,
    pub interface_name: Option<String>,
    pub probe_method: LatencyMethod,
    pub download_mbps: Option<f64>,
    pub upload_mbps: Option<f64>,
    pub idle_latency_ms: Option<f64>,
    pub download_latency_ms: Option<f64>,
    pub upload_latency_ms: Option<f64>,
    pub jitter_ms: Option<f64>,
    pub packet_loss_percent: Option<f64>,
    pub downloaded_bytes: u64,
    pub uploaded_bytes: u64,
    pub duration_secs: f64,
    pub partial_measurement: bool,
    pub measurement_notes: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkProbeTarget {
    pub id: String,
    pub label: String,
    pub host: String,
    pub port: Option<u16>,
    pub http_url: Option<String>,
    pub kind: ProbeTargetKind,
    pub method: LatencyMethod,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LatencyMeasurement {
    pub id: String,
    pub timestamp_ms: u64,
    pub target_id: String,
    pub target_label: String,
    pub target_host: String,
    pub kind: ProbeTargetKind,
    pub method: LatencyMethod,
    pub rtt_ms: Option<f64>,
    pub dns_lookup_ms: Option<f64>,
    pub success: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LatencyStatistics {
    pub window: String,
    pub target_id: Option<String>,
    pub method: Option<LatencyMethod>,
    pub current_ms: Option<f64>,
    pub avg_ms: Option<f64>,
    pub min_ms: Option<f64>,
    pub max_ms: Option<f64>,
    pub median_ms: Option<f64>,
    pub p95_ms: Option<f64>,
    pub sample_count: usize,
    pub valid_count: usize,
    pub failed_count: usize,
    pub points: Vec<LatencyMeasurement>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JitterMeasurement {
    pub window: String,
    pub current_jitter_ms: Option<f64>,
    pub avg_jitter_ms: Option<f64>,
    pub max_jitter_ms: Option<f64>,
    pub sample_count: usize,
    pub method_note: String,
    pub points: Vec<JitterPoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JitterPoint {
    pub timestamp_ms: u64,
    pub jitter_ms: f64,
    pub rtt_ms: f64,
    pub target_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketLossSessionConfig {
    pub target: String,
    pub port: Option<u16>,
    pub method: LatencyMethod,
    pub interval_ms: u64,
    pub count: u32,
    pub timeout_ms: u64,
}

impl Default for PacketLossSessionConfig {
    fn default() -> Self {
        Self {
            target: "1.1.1.1".to_string(),
            port: Some(443),
            method: LatencyMethod::Icmp,
            interval_ms: 1000,
            count: 20,
            timeout_ms: 1500,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketLossMeasurement {
    pub session_id: String,
    pub running: bool,
    pub target: String,
    pub method: LatencyMethod,
    pub probes_sent: u32,
    pub probes_received: u32,
    pub probes_timed_out: u32,
    pub packet_loss_percent: Option<f64>,
    pub started_at_ms: Option<u64>,
    pub last_updated_ms: Option<u64>,
    pub last_rtt_ms: Option<f64>,
    pub caveat: String,
    pub history: Vec<PacketLossHistoryPoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketLossHistoryPoint {
    pub timestamp_ms: u64,
    pub target: String,
    pub method: LatencyMethod,
    pub probes_sent: u32,
    pub probes_received: u32,
    pub packet_loss_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkStabilityEvent {
    pub id: String,
    pub timestamp_ms: u64,
    pub from_state: NetworkStabilityState,
    pub to_state: NetworkStabilityState,
    pub title: String,
    pub detail: String,
    pub recovery_duration_secs: Option<f64>,
    pub affected_targets: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetReachabilityStatus {
    pub target_id: String,
    pub label: String,
    pub host: String,
    pub kind: ProbeTargetKind,
    pub method: LatencyMethod,
    pub reachable: Option<bool>,
    pub last_rtt_ms: Option<f64>,
    pub last_checked_ms: Option<u64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkStabilityStatus {
    pub state: NetworkStabilityState,
    pub label: String,
    pub gateway_reachable: Option<bool>,
    pub dns_available: Option<bool>,
    pub internet_reachable: Option<bool>,
    pub consecutive_failures: u32,
    pub interruption_count: u32,
    pub uptime_percent: Option<f64>,
    pub last_interruption_ms: Option<u64>,
    pub last_recovery_secs: Option<f64>,
    pub total_probes: u64,
    pub target_statuses: Vec<TargetReachabilityStatus>,
    pub recent_events: Vec<NetworkStabilityEvent>,
    pub disclaimer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityScoreWeights {
    pub latency_weight: f64,
    pub jitter_weight: f64,
    pub packet_loss_weight: f64,
    pub stability_weight: f64,
}

impl Default for QualityScoreWeights {
    fn default() -> Self {
        Self {
            latency_weight: 0.30,
            jitter_weight: 0.25,
            packet_loss_weight: 0.30,
            stability_weight: 0.15,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkQualityScore {
    pub score: Option<f64>,
    pub label: QualityScoreLabel,
    pub available: bool,
    pub missing_metrics: Vec<String>,
    pub latency_component: Option<f64>,
    pub jitter_component: Option<f64>,
    pub packet_loss_component: Option<f64>,
    pub stability_component: Option<f64>,
    pub weights: QualityScoreWeights,
    pub formula_note: String,
    pub disclaimer: String,
    pub calculated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityNotificationConfig {
    pub enabled: bool,
    pub latency_threshold_ms: f64,
    pub jitter_threshold_ms: f64,
    pub packet_loss_threshold_percent: f64,
    pub notify_on_disconnection: bool,
    pub notify_on_recovery: bool,
    pub notify_on_dns_failures: bool,
    pub cooldown_seconds: u64,
}

impl Default for QualityNotificationConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            latency_threshold_ms: 150.0,
            jitter_threshold_ms: 35.0,
            packet_loss_threshold_percent: 5.0,
            notify_on_disconnection: true,
            notify_on_recovery: true,
            notify_on_dns_failures: true,
            cooldown_seconds: 120,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityNotificationDispatch {
    pub id: String,
    pub timestamp_ms: u64,
    pub kind: String,
    pub severity: String,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkMonitoringSettings {
    pub monitoring_enabled: bool,
    pub probe_interval_secs: u64,
    pub probe_timeout_ms: u64,
    pub persist_history: bool,
    pub retention_days: u32,
    pub enable_quality_score: bool,
    pub quality_weights: QualityScoreWeights,
    pub high_latency_threshold_ms: f64,
    pub high_loss_threshold_percent: f64,
    pub custom_targets: Vec<NetworkProbeTarget>,
    pub notifications: QualityNotificationConfig,
    pub bandwidth_warning_acknowledged: bool,
}

impl Default for NetworkMonitoringSettings {
    fn default() -> Self {
        Self {
            monitoring_enabled: false,
            probe_interval_secs: 5,
            probe_timeout_ms: 2000,
            persist_history: true,
            retention_days: 30,
            enable_quality_score: true,
            quality_weights: QualityScoreWeights::default(),
            high_latency_threshold_ms: 150.0,
            high_loss_threshold_percent: 5.0,
            custom_targets: vec![
                NetworkProbeTarget {
                    id: "target-cloudflare-tcp".to_string(),
                    label: "Cloudflare Edge (TCP 443)".to_string(),
                    host: "1.1.1.1".to_string(),
                    port: Some(443),
                    http_url: None,
                    kind: ProbeTargetKind::InternetEndpoint,
                    method: LatencyMethod::Tcp,
                    enabled: true,
                },
                NetworkProbeTarget {
                    id: "target-quad9-tcp".to_string(),
                    label: "Quad9 Resolver (TCP 443)".to_string(),
                    host: "9.9.9.9".to_string(),
                    port: Some(443),
                    http_url: None,
                    kind: ProbeTargetKind::InternetEndpoint,
                    method: LatencyMethod::Tcp,
                    enabled: true,
                },
            ],
            notifications: QualityNotificationConfig::default(),
            bandwidth_warning_acknowledged: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkQualityHistory {
    pub period: String,
    pub speed_tests: Vec<SpeedTestResult>,
    pub latency_samples_count: usize,
    pub latency_series: Vec<LatencyMeasurement>,
    pub jitter_series: Vec<JitterPoint>,
    pub packet_loss_series: Vec<PacketLossHistoryPoint>,
    pub stability_events: Vec<NetworkStabilityEvent>,
    pub data_file_path: String,
    pub retention_days: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestExportResult {
    pub success: bool,
    pub format: String,
    pub path: String,
    pub records_exported: usize,
    pub bytes_written: usize,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkQualityDashboard {
    pub active_interface: String,
    pub connection_status: String,
    pub latest_speed_test: Option<SpeedTestResult>,
    pub progress: SpeedTestProgress,
    pub latency_stats: LatencyStatistics,
    pub jitter: JitterMeasurement,
    pub packet_loss: PacketLossMeasurement,
    pub stability: NetworkStabilityStatus,
    pub quality_score: NetworkQualityScore,
    pub servers: Vec<SpeedTestServer>,
    pub selected_server_id: Option<String>,
    pub active_targets: Vec<NetworkProbeTarget>,
    pub settings: NetworkMonitoringSettings,
    pub timestamp_ms: u64,
}
