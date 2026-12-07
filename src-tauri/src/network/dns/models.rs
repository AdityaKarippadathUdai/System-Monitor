use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DnsObservationSource {
    PacketCapture,
    OsApi,
    DiagnosticProbe,
    Unavailable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DnsMonitoringState {
    Disabled,
    Running,
    PermissionRequired,
    DriverUnavailable,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum DnsTransport {
    #[serde(rename = "UDP")]
    Udp,
    #[serde(rename = "TCP")]
    Tcp,
    #[serde(rename = "DoH")]
    DoH,
    #[serde(rename = "DoT")]
    DoT,
    #[serde(rename = "DoQ")]
    DoQ,
    #[serde(rename = "Unknown")]
    Unknown,
}

impl DnsTransport {
    pub fn as_str(&self) -> &'static str {
        match self {
            DnsTransport::Udp => "UDP",
            DnsTransport::Tcp => "TCP",
            DnsTransport::DoH => "DoH",
            DnsTransport::DoT => "DoT",
            DnsTransport::DoQ => "DoQ",
            DnsTransport::Unknown => "Unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DnsTransactionStatus {
    Completed,
    Pending,
    Timeout,
    Truncated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DnsServerRole {
    LocalStub,
    Upstream,
    Interface,
    Vpn,
    Custom,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DnsDiagnosticStatus {
    Passed,
    Failed,
    Warning,
    Unsupported,
    NotTested,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsQuestionRecord {
    pub name: String,
    pub qtype: String,
    pub qtype_code: u16,
    pub qclass: String,
    pub qclass_code: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsResourceRecord {
    pub name: String,
    pub rtype: String,
    pub rtype_code: u16,
    pub rclass: String,
    pub rclass_code: u16,
    pub ttl: u32,
    pub rdlength: u16,
    pub summary: String,
    pub raw_hex: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsMessageSummary {
    pub transaction_id: u16,
    pub is_response: bool,
    pub opcode: String,
    pub authoritative_answer: bool,
    pub truncated: bool,
    pub recursion_desired: bool,
    pub recursion_available: bool,
    pub rcode: String,
    pub rcode_value: u16,
    pub qd_count: u16,
    pub an_count: u16,
    pub ns_count: u16,
    pub ar_count: u16,
    pub packet_size_bytes: u32,
    pub questions: Vec<DnsQuestionRecord>,
    pub answers: Vec<DnsResourceRecord>,
    pub authority: Vec<DnsResourceRecord>,
    pub additional: Vec<DnsResourceRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsTransaction {
    pub id: u64,
    pub timestamp_ms: u64,
    pub response_timestamp_ms: Option<u64>,
    pub transaction_id: u16,
    pub domain: String,
    pub tld: String,
    pub query_type: String,
    pub query_class: String,
    pub client_ip: Option<String>,
    pub client_port: Option<u16>,
    pub dns_server: String,
    pub server_port: Option<u16>,
    pub transport: DnsTransport,
    pub status: DnsTransactionStatus,
    pub response_code: Option<String>,
    pub response_time_ms: Option<f64>,
    pub answer_summary: String,
    pub resolved_ips: Vec<String>,
    pub retransmission_count: u32,
    pub truncated: bool,
    pub observation_source: DnsObservationSource,
    pub interface_name: Option<String>,
    pub query_size_bytes: u32,
    pub response_size_bytes: Option<u32>,
    pub min_ttl: Option<u32>,
    pub process_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsTransactionDetails {
    pub transaction: DnsTransaction,
    pub query_message: Option<DnsMessageSummary>,
    pub response_message: Option<DnsMessageSummary>,
    pub correlation_note: String,
    pub visibility_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsServer {
    pub address: String,
    pub port: u16,
    pub role: DnsServerRole,
    pub interface_name: Option<String>,
    pub protocol: String,
    pub is_primary: bool,
    pub is_reachable: Option<bool>,
    pub last_response_time_ms: Option<f64>,
    pub source: String,
    pub doh_template: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsServerConfiguration {
    pub servers: Vec<DnsServer>,
    pub search_domains: Vec<String>,
    pub local_stub_detected: bool,
    pub stub_addresses: Vec<String>,
    pub vpn_dns_detected: bool,
    pub encrypted_dns_configured: bool,
    pub encrypted_dns_note: String,
    pub os_source: String,
    pub warnings: Vec<String>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsRcodeCount {
    pub rcode: String,
    pub count: u64,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsTypeCount {
    pub query_type: String,
    pub count: u64,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsTransportCount {
    pub transport: String,
    pub count: u64,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsStatistics {
    pub total_queries_observed: u64,
    pub queries_per_sec: f64,
    pub successful_responses: u64,
    pub failed_queries: u64,
    pub nxdomain_count: u64,
    pub servfail_count: u64,
    pub refused_count: u64,
    pub timeout_count: u64,
    pub pending_count: u64,
    pub retransmission_count: u64,
    pub avg_response_time_ms: Option<f64>,
    pub slowest_response_time_ms: Option<f64>,
    pub unique_domains_count: u64,
    pub active_dns_servers_count: u64,
    pub rcode_breakdown: Vec<DnsRcodeCount>,
    pub query_type_breakdown: Vec<DnsTypeCount>,
    pub transport_breakdown: Vec<DnsTransportCount>,
    pub cache_summary_available: bool,
    pub cache_hits: Option<u64>,
    pub cache_misses: Option<u64>,
    pub cache_current_size: Option<u64>,
    pub observation_note: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsServerLatency {
    pub server: String,
    pub query_count: u64,
    pub avg_ms: Option<f64>,
    pub p95_ms: Option<f64>,
    pub failure_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsResponseTimePoint {
    pub timestamp_ms: u64,
    pub time_label: String,
    pub avg_response_time_ms: Option<f64>,
    pub p95_response_time_ms: Option<f64>,
    pub query_count: u64,
    pub failure_count: u64,
    pub timeout_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsPerformanceMetrics {
    pub window: String,
    pub sample_count: u64,
    pub avg_ms: Option<f64>,
    pub median_ms: Option<f64>,
    pub min_ms: Option<f64>,
    pub max_ms: Option<f64>,
    pub p95_ms: Option<f64>,
    pub slow_queries_count: u64,
    pub slow_threshold_ms: f64,
    pub timeout_count: u64,
    pub server_latency_breakdown: Vec<DnsServerLatency>,
    pub series: Vec<DnsResponseTimePoint>,
    pub disclaimer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsDomainCount {
    pub domain: String,
    pub count: u64,
    pub success_count: u64,
    pub failure_count: u64,
    pub nxdomain_count: u64,
    pub timeout_count: u64,
    pub avg_response_time_ms: Option<f64>,
    pub last_seen_ms: u64,
    pub query_types: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsTldCount {
    pub tld: String,
    pub count: u64,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsDomainAnalytics {
    pub window: String,
    pub total_queries: u64,
    pub unique_domains: u64,
    pub top_domains: Vec<DnsDomainCount>,
    pub top_tlds: Vec<DnsTldCount>,
    pub nxdomain_domains: Vec<DnsDomainCount>,
    pub slow_domains: Vec<DnsDomainCount>,
    pub failing_domains: Vec<DnsDomainCount>,
    pub notice: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsDomainDetails {
    pub domain: String,
    pub tld: String,
    pub total_queries: u64,
    pub query_types: Vec<DnsTypeCount>,
    pub first_seen_ms: u64,
    pub last_seen_ms: u64,
    pub success_count: u64,
    pub failure_count: u64,
    pub timeout_count: u64,
    pub avg_response_time_ms: Option<f64>,
    pub dns_servers_used: Vec<String>,
    pub resolved_ips: Vec<String>,
    pub recent_transactions: Vec<DnsTransaction>,
    pub observation_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsDiagnosticItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub status: DnsDiagnosticStatus,
    pub summary: String,
    pub details: String,
    pub target: Option<String>,
    pub latency_ms: Option<f64>,
    pub observation_source: DnsObservationSource,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsDiagnosticsReport {
    pub timestamp_ms: u64,
    pub passive_checks: Vec<DnsDiagnosticItem>,
    pub active_tests: Vec<DnsDiagnosticItem>,
    pub encrypted_dns_notice: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsCacheEntry {
    pub name: String,
    pub record_type: Option<String>,
    pub flags: Option<u32>,
    pub data_preview: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsCacheInfo {
    pub supported: bool,
    pub source: String,
    pub cache_hits: Option<u64>,
    pub cache_misses: Option<u64>,
    pub current_cache_size: Option<u64>,
    pub entries_available: bool,
    pub entries: Vec<DnsCacheEntry>,
    pub limitation_note: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsPrivacySettings {
    pub monitoring_enabled: bool,
    pub persist_history: bool,
    pub retention_days: u32,
    pub max_in_memory_queries: usize,
    pub history_file_path: String,
    pub local_only_notice: String,
}

impl Default for DnsPrivacySettings {
    fn default() -> Self {
        Self {
            monitoring_enabled: false,
            persist_history: false,
            retention_days: 7,
            max_in_memory_queries: 5_000,
            history_file_path: String::new(),
            local_only_notice:
                "DNS monitoring is opt-in and disabled by default. Observed metadata stays strictly on this device and is never uploaded."
                    .to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsMonitoringStatus {
    pub state: DnsMonitoringState,
    pub enabled: bool,
    pub active_interface: Option<String>,
    pub capture_backend: String,
    pub sharing_packet_capture: bool,
    pub permission_available: bool,
    pub permission_explanation: String,
    pub setup_instructions: Vec<String>,
    pub encrypted_dns_warning: String,
    pub total_observed: u64,
    pub retained_in_memory: usize,
    pub history_stored_count: usize,
    pub dropped_frames: u64,
    pub last_error: Option<String>,
    pub started_at_ms: Option<u64>,
    pub privacy: DnsPrivacySettings,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsQueryFilter {
    pub search: Option<String>,
    pub query_type: Option<String>,
    pub status: Option<String>,
    pub transport: Option<String>,
    pub dns_server: Option<String>,
    pub client_ip: Option<String>,
    pub min_response_ms: Option<f64>,
    pub max_response_ms: Option<f64>,
    pub time_range: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsHistoryResponse {
    pub period: String,
    pub total_matching: usize,
    pub total_stored: usize,
    pub retention_days: u32,
    pub persist_history: bool,
    pub transactions: Vec<DnsTransaction>,
    pub history_file_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsExportResult {
    pub success: bool,
    pub format: String,
    pub path: String,
    pub records_exported: usize,
    pub bytes_written: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsStreamBatch {
    pub transactions: Vec<DnsTransaction>,
    pub statistics: DnsStatistics,
    pub status: DnsMonitoringStatus,
    pub timestamp_ms: u64,
}
