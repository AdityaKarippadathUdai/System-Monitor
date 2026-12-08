use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SecuritySeverity {
    Informational,
    Low,
    Medium,
    High,
    Critical,
}

impl SecuritySeverity {
    pub fn as_str(&self) -> &'static str {
        match self {
            SecuritySeverity::Informational => "informational",
            SecuritySeverity::Low => "low",
            SecuritySeverity::Medium => "medium",
            SecuritySeverity::High => "high",
            SecuritySeverity::Critical => "critical",
        }
    }

    pub fn rank(&self) -> u8 {
        match self {
            SecuritySeverity::Informational => 0,
            SecuritySeverity::Low => 1,
            SecuritySeverity::Medium => 2,
            SecuritySeverity::High => 3,
            SecuritySeverity::Critical => 4,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SecurityCategory {
    Connection,
    PortService,
    Dns,
    TrafficAnomaly,
    Endpoint,
    Monitoring,
}

impl SecurityCategory {
    pub fn as_str(&self) -> &'static str {
        match self {
            SecurityCategory::Connection => "connection",
            SecurityCategory::PortService => "port_service",
            SecurityCategory::Dns => "dns",
            SecurityCategory::TrafficAnomaly => "traffic_anomaly",
            SecurityCategory::Endpoint => "endpoint",
            SecurityCategory::Monitoring => "monitoring",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SecurityAlertStatus {
    New,
    Acknowledged,
    Investigating,
    Resolved,
    Ignored,
}

impl SecurityAlertStatus {
    pub fn is_active(&self) -> bool {
        matches!(
            self,
            SecurityAlertStatus::New
                | SecurityAlertStatus::Acknowledged
                | SecurityAlertStatus::Investigating
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SecurityMonitoringState {
    Disabled,
    Running,
    PartialVisibility,
    MonitoringUnavailable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SecurityOverallStatus {
    ProtectedNoActiveAlerts,
    InformationalEvents,
    Warning,
    CriticalAlerts,
    MonitoringUnavailable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DetectionKind {
    RuleBased,
    StatisticalBaseline,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SecurityEvidence {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub process_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub application_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub executable_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pid: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub local_address: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub local_port: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remote_address: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remote_port: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub protocol: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub connection_state: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub domain: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dns_server: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub query_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub response_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub interface_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub observed_metric: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub observed_value: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub threshold_value: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub connection_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endpoint_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timestamp_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityStatusTransition {
    pub timestamp_ms: u64,
    pub from_status: Option<SecurityAlertStatus>,
    pub to_status: SecurityAlertStatus,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityInvestigationNote {
    pub id: String,
    pub timestamp_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityAlert {
    pub id: String,
    pub dedup_key: String,
    pub rule_id: String,
    pub rule_name: String,
    pub category: SecurityCategory,
    pub severity: SecuritySeverity,
    pub status: SecurityAlertStatus,
    pub detection_kind: DetectionKind,
    pub title: String,
    pub description: String,
    pub caveat: Option<String>,
    pub recommendation: String,
    pub source_module: String,
    pub first_observed_ms: u64,
    pub last_observed_ms: u64,
    pub occurrence_count: u64,
    pub suppressed_count: u64,
    pub primary_evidence: SecurityEvidence,
    pub evidence_history: Vec<SecurityEvidence>,
    pub related_event_ids: Vec<String>,
    pub status_history: Vec<SecurityStatusTransition>,
    pub notes: Vec<SecurityInvestigationNote>,
    pub notification_sent: bool,
    pub last_notified_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityAlertDetails {
    pub alert: SecurityAlert,
    pub related_events: Vec<SecurityEvent>,
    pub rule: Option<SecurityDetectionRule>,
    pub related_endpoint: Option<MonitoredEndpoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityEvent {
    pub id: String,
    pub timestamp_ms: u64,
    pub category: SecurityCategory,
    pub severity: SecuritySeverity,
    pub event_type: String,
    pub title: String,
    pub description: String,
    pub source_module: String,
    pub alert_id: Option<String>,
    pub evidence: SecurityEvidence,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityRuleConfig {
    pub id: String,
    pub enabled: bool,
    pub severity: SecuritySeverity,
    pub threshold_value: Option<f64>,
    pub threshold_unit: Option<String>,
    pub window_seconds: Option<u64>,
    pub cooldown_seconds: u64,
    pub notify_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityDetectionRule {
    pub id: String,
    pub name: String,
    pub category: SecurityCategory,
    pub detection_kind: DetectionKind,
    pub description: String,
    pub caveat: String,
    pub required_sources: Vec<String>,
    pub available: bool,
    pub unavailable_reason: Option<String>,
    pub config: SecurityRuleConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityCapabilitySource {
    pub source_id: String,
    pub label: String,
    pub available: bool,
    pub active: bool,
    pub detail: String,
    pub remediation_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityMonitoringStatus {
    pub state: SecurityMonitoringState,
    pub enabled: bool,
    pub overall_status: SecurityOverallStatus,
    pub overall_label: String,
    pub scope_disclaimer: String,
    pub capabilities: Vec<SecurityCapabilitySource>,
    pub partial_visibility_reasons: Vec<String>,
    pub last_evaluated_ms: Option<u64>,
    pub evaluation_interval_ms: u64,
    pub baseline_ready: bool,
    pub baseline_sample_count: u64,
    pub baseline_required_samples: u64,
    pub baseline_observation_elapsed_secs: u64,
    pub baseline_min_observation_secs: u64,
    pub total_alerts_stored: usize,
    pub total_events_stored: usize,
    pub data_file_path: String,
    pub config_file_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SecurityStatistics {
    pub total_alerts: usize,
    pub active_alerts: usize,
    pub critical_active: usize,
    pub high_active: usize,
    pub medium_active: usize,
    pub low_active: usize,
    pub informational_active: usize,
    pub acknowledged_alerts: usize,
    pub investigating_alerts: usize,
    pub resolved_alerts: usize,
    pub ignored_alerts: usize,
    pub by_category: HashMap<String, usize>,
    pub suspicious_connections_count: usize,
    pub listening_ports_count: usize,
    pub review_required_ports_count: usize,
    pub dns_alerts_count: usize,
    pub traffic_anomalies_count: usize,
    pub monitored_endpoints_count: usize,
    pub allowlist_rules_count: usize,
    pub suppressed_events_count: u64,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityOverview {
    pub status: SecurityMonitoringStatus,
    pub statistics: SecurityStatistics,
    pub recent_alerts: Vec<SecurityAlert>,
    pub recent_anomalies: Vec<NetworkAnomaly>,
    pub listening_ports_summary: Vec<ListeningPortRecord>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BaselineProcessUsage {
    pub application_key: String,
    pub process_name: String,
    pub sample_count: u64,
    pub avg_download_bytes_sec: f64,
    pub avg_upload_bytes_sec: f64,
    pub max_observed_combined_bytes_sec: f64,
    pub typical_connection_count: f64,
    pub last_seen_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SecurityBaseline {
    pub observation_started_ms: u64,
    pub last_updated_ms: u64,
    pub sample_count: u64,
    pub min_observation_secs: u64,
    pub min_samples_required: u64,
    pub ready: bool,
    pub avg_download_bytes_sec: f64,
    pub avg_upload_bytes_sec: f64,
    pub avg_active_connections: f64,
    pub avg_new_connections_per_tick: f64,
    pub common_endpoints: Vec<String>,
    pub process_profiles: HashMap<String, BaselineProcessUsage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAnomaly {
    pub id: String,
    pub timestamp_ms: u64,
    pub detection_kind: DetectionKind,
    pub rule_id: String,
    pub category: SecurityCategory,
    pub severity: SecuritySeverity,
    pub title: String,
    pub description: String,
    pub caveat: String,
    pub metric_name: String,
    pub observed_value: f64,
    pub baseline_value: Option<f64>,
    pub threshold_value: Option<f64>,
    pub process_name: Option<String>,
    pub application_key: Option<String>,
    pub related_alert_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IpAddressRange {
    Private,
    Loopback,
    LinkLocal,
    Multicast,
    Unspecified,
    Public,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitoredEndpoint {
    pub id: String,
    pub ip_address: String,
    pub address_family: String,
    pub ip_range: IpAddressRange,
    pub ports_observed: Vec<u16>,
    pub protocols_observed: Vec<String>,
    pub process_names: Vec<String>,
    pub application_keys: Vec<String>,
    pub first_seen_ms: u64,
    pub last_seen_ms: u64,
    pub connection_count: u64,
    pub observed_dns_names: Vec<String>,
    pub reverse_dns_label: String,
    pub related_alert_ids: Vec<String>,
    pub active_now: bool,
    pub allowlisted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EndpointDetails {
    pub endpoint: MonitoredEndpoint,
    pub related_alerts: Vec<SecurityAlert>,
    pub recent_events: Vec<SecurityEvent>,
    pub visibility_note: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PortClassification {
    Expected,
    Custom,
    RequiresReview,
    Ignored,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningPortRecord {
    pub id: String,
    pub protocol: String,
    pub address_family: String,
    pub bind_address: String,
    pub port: u16,
    pub pid: Option<u32>,
    pub process_name: String,
    pub application_key: String,
    pub executable_path: Option<String>,
    pub interface_name: Option<String>,
    pub exposure_scope: String,
    pub classification: PortClassification,
    pub user_classified: bool,
    pub service_hint: Option<String>,
    pub first_seen_ms: u64,
    pub last_seen_ms: u64,
    pub active_now: bool,
    pub change_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningPortEvent {
    pub id: String,
    pub timestamp_ms: u64,
    pub event_type: String,
    pub protocol: String,
    pub port: u16,
    pub bind_address: String,
    pub process_name: String,
    pub previous_process_name: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortSecuritySnapshot {
    pub listening_ports: Vec<ListeningPortRecord>,
    pub recent_events: Vec<ListeningPortEvent>,
    pub total_active: usize,
    pub expected_count: usize,
    pub custom_count: usize,
    pub review_required_count: usize,
    pub ignored_count: usize,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AllowlistRuleType {
    ProcessPath,
    ProcessIdentity,
    ListeningPort,
    LocalIp,
    DnsServer,
    Interface,
    Endpoint,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AllowlistRule {
    pub id: String,
    pub rule_type: AllowlistRuleType,
    pub value: String,
    pub secondary_value: Option<String>,
    pub protocol: Option<String>,
    pub label: String,
    pub reason: String,
    pub enabled: bool,
    pub created_at_ms: u64,
    pub last_matched_ms: Option<u64>,
    pub match_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewAllowlistRuleInput {
    pub rule_type: AllowlistRuleType,
    pub value: String,
    pub secondary_value: Option<String>,
    pub protocol: Option<String>,
    pub label: Option<String>,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityNotificationConfig {
    pub enabled: bool,
    pub minimum_severity: SecuritySeverity,
    pub cooldown_seconds: u64,
    pub notify_categories: Vec<SecurityCategory>,
    pub os_notifications_supported: bool,
    pub notify_only_new_or_escalated: bool,
}

impl Default for SecurityNotificationConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            minimum_severity: SecuritySeverity::Medium,
            cooldown_seconds: 120,
            notify_categories: vec![
                SecurityCategory::Connection,
                SecurityCategory::PortService,
                SecurityCategory::Dns,
                SecurityCategory::TrafficAnomaly,
                SecurityCategory::Endpoint,
            ],
            os_notifications_supported: true,
            notify_only_new_or_escalated: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecuritySettings {
    pub monitoring_enabled: bool,
    pub persist_history: bool,
    pub retention_days: u32,
    pub max_stored_alerts: usize,
    pub max_stored_events: usize,
    pub alert_deduplication_secs: u64,
    pub baseline_min_observation_secs: u64,
    pub baseline_min_samples: u64,
    pub enable_statistical_baseline: bool,
    pub notifications: SecurityNotificationConfig,
    pub rule_configs: Vec<SecurityRuleConfig>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityAlertFilter {
    pub search: Option<String>,
    pub severity: Option<String>,
    pub category: Option<String>,
    pub status: Option<String>,
    pub source_module: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityEventFilter {
    pub search: Option<String>,
    pub severity: Option<String>,
    pub category: Option<String>,
    pub time_range: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityNotificationDispatch {
    pub id: String,
    pub alert_id: String,
    pub severity: SecuritySeverity,
    pub category: SecurityCategory,
    pub title: String,
    pub body: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityExportResult {
    pub success: bool,
    pub format: String,
    pub path: String,
    pub records_exported: usize,
    pub bytes_written: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityStreamPayload {
    pub overview: SecurityOverview,
    pub new_alerts: Vec<SecurityAlert>,
    pub updated_alerts: Vec<SecurityAlert>,
    pub new_events: Vec<SecurityEvent>,
    pub notifications: Vec<SecurityNotificationDispatch>,
    pub timestamp_ms: u64,
}
