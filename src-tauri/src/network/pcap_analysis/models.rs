use crate::network::packet_monitor::models::{PacketDirection, PacketMetadata};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapInterfaceInfo {
    pub interface_id: u32,
    pub name: Option<String>,
    pub description: Option<String>,
    pub link_type: u32,
    pub link_type_name: String,
    pub snaplen: u32,
    pub ts_resol_power: u8,
    pub ts_resol_is_binary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapFileMetadata {
    pub capture_id: String,
    pub file_name: String,
    pub file_path: String,
    pub file_size_bytes: u64,
    pub format: String,
    pub endianness: String,
    pub timestamp_precision: String,
    pub version_major: Option<u16>,
    pub version_minor: Option<u16>,
    pub snaplen: u32,
    pub link_layer: String,
    pub link_layer_type: u32,
    pub interfaces: Vec<PcapInterfaceInfo>,
    pub total_packets_parsed: usize,
    pub truncated_packets_count: usize,
    pub malformed_packets_count: usize,
    pub capture_start_ms: Option<u64>,
    pub capture_end_ms: Option<u64>,
    pub duration_ms: Option<u64>,
    pub packet_limit_reached: bool,
    pub memory_limit_reached: bool,
    pub loaded_at_ms: u64,
    pub warnings: Vec<String>,
    pub privacy_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapAnalysisStatus {
    pub capture_id: Option<String>,
    pub state: String,
    pub progress_percent: f32,
    pub packets_processed: usize,
    pub bytes_processed: u64,
    pub total_file_bytes: u64,
    pub filtered_packets_count: usize,
    pub conversations_count: usize,
    pub error_message: Option<String>,
    pub active_filter_summary: Option<String>,
}

impl Default for PcapAnalysisStatus {
    fn default() -> Self {
        Self {
            capture_id: None,
            state: "idle".to_string(),
            progress_percent: 0.0,
            packets_processed: 0,
            bytes_processed: 0,
            total_file_bytes: 0,
            filtered_packets_count: 0,
            conversations_count: 0,
            error_message: None,
            active_filter_summary: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapAnalysisProgress {
    pub capture_id: String,
    pub state: String,
    pub percent: f32,
    pub packets_processed: usize,
    pub bytes_processed: u64,
    pub total_bytes: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapPacket {
    pub id: u64,
    pub timestamp_ms: u64,
    pub timestamp_us: u64,
    pub relative_time_ms: f64,
    pub delta_time_us: Option<u64>,
    pub interface_id: u32,
    pub interface_name: Option<String>,
    pub link_layer: String,
    pub network_layer: Option<String>,
    pub transport_layer: Option<String>,
    pub protocol: String,
    pub protocol_label: String,
    pub protocol_hint: Option<String>,
    pub identification_basis: String,
    pub address_family: Option<String>,
    pub source_address: String,
    pub destination_address: String,
    pub source_port: Option<u16>,
    pub destination_port: Option<u16>,
    pub length: u32,
    pub captured_length: u32,
    pub tcp_flags: Option<String>,
    pub direction: String,
    pub info: String,
    pub truncated: boolean_compat::Bool,
    pub malformed: bool,
    pub conversation_id: Option<String>,
    pub dns_query_name: Option<String>,
    pub tls_sni: Option<String>,
}

mod boolean_compat {
    pub type Bool = bool;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapProtocolField {
    pub name: String,
    pub value: String,
    pub start: usize,
    pub end: usize,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapProtocolLayer {
    pub id: String,
    pub name: String,
    pub summary: String,
    pub start: usize,
    pub end: usize,
    pub color: String,
    pub fields: Vec<PcapProtocolField>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapByteRange {
    pub label: String,
    pub start: usize,
    pub end: usize,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapChecksumStatus {
    pub ipv4_valid: Option<bool>,
    pub tcp_valid: Option<bool>,
    pub udp_valid: Option<bool>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapPacketDetails {
    pub capture_id: String,
    pub packet: PcapPacket,
    pub layers: Vec<PcapProtocolLayer>,
    pub byte_ranges: Vec<PcapByteRange>,
    pub raw_hex: String,
    pub raw_bytes: Vec<u8>,
    pub ascii_preview: String,
    pub checksum_status: PcapChecksumStatus,
    pub privacy_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapConversation {
    pub id: String,
    pub protocol: String,
    pub endpoint_a: String,
    pub port_a: Option<u16>,
    pub endpoint_b: String,
    pub port_b: Option<u16>,
    pub packets_a_to_b: usize,
    pub packets_b_to_a: usize,
    pub bytes_a_to_b: u64,
    pub bytes_b_to_a: u64,
    pub total_packets: usize,
    pub total_bytes: u64,
    pub first_packet_id: u64,
    pub last_packet_id: u64,
    pub start_ms: u64,
    pub end_ms: u64,
    pub duration_ms: u64,
    pub syn_count: usize,
    pub fin_count: usize,
    pub rst_count: usize,
    pub retransmission_candidates: usize,
    pub reconstruction_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapProtocolStatistics {
    pub protocol: String,
    pub packet_count: usize,
    pub byte_count: u64,
    pub packet_share_percent: f32,
    pub byte_share_percent: f32,
    pub encrypted: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapEndpointStatistics {
    pub address: String,
    pub address_family: Option<String>,
    pub packets_sent: usize,
    pub packets_received: usize,
    pub bytes_sent: u64,
    pub bytes_received: u64,
    pub total_packets: usize,
    pub total_bytes: u64,
    pub unique_peers: usize,
    pub protocols: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlaggedTcpFlow {
    pub conversation_id: String,
    pub endpoint_a: String,
    pub endpoint_b: String,
    pub retransmission_candidates: usize,
    pub duplicate_ack_candidates: usize,
    pub out_of_order_candidates: usize,
    pub rst_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapTcpAnalytics {
    pub total_tcp_packets: usize,
    pub tcp_conversations: usize,
    pub syn_packets: usize,
    pub syn_ack_packets: usize,
    pub fin_packets: usize,
    pub rst_packets: usize,
    pub retransmission_candidates: usize,
    pub duplicate_ack_candidates: usize,
    pub out_of_order_candidates: usize,
    pub zero_window_events: usize,
    pub min_window_size: Option<u16>,
    pub avg_window_size: Option<f64>,
    pub max_window_size: Option<u16>,
    pub heuristic_disclaimer: String,
    pub flagged_flows: Vec<FlaggedTcpFlow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapDnsTopDomain {
    pub domain: String,
    pub query_count: usize,
    pub response_count: usize,
    pub nxdomain_count: usize,
    pub failure_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapDnsQueryTypeCount {
    pub qtype: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapDnsTransactionItem {
    pub packet_id: u64,
    pub response_packet_id: Option<u64>,
    pub transaction_id: u16,
    pub domain: String,
    pub query_type: String,
    pub response_code: Option<String>,
    pub rtt_ms: Option<f64>,
    pub source_address: String,
    pub destination_address: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapDnsAnalytics {
    pub total_dns_packets: usize,
    pub queries_count: usize,
    pub responses_count: usize,
    pub matched_pairs_count: usize,
    pub unmatched_queries_count: usize,
    pub nxdomain_count: usize,
    pub servfail_count: usize,
    pub min_rtt_ms: Option<f64>,
    pub median_rtt_ms: Option<f64>,
    pub avg_rtt_ms: Option<f64>,
    pub max_rtt_ms: Option<f64>,
    pub top_domains: Vec<PcapDnsTopDomain>,
    pub query_types: Vec<PcapDnsQueryTypeCount>,
    pub transactions: Vec<PcapDnsTransactionItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapTimelinePoint {
    pub timestamp_ms: u64,
    pub relative_sec: f64,
    pub label: String,
    pub packets_count: usize,
    pub bytes_count: u64,
    pub tcp_packets: usize,
    pub udp_packets: usize,
    pub dns_packets: usize,
    pub other_packets: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapStatistics {
    pub capture_id: String,
    pub total_packets: usize,
    pub filtered_packets: usize,
    pub total_bytes: u64,
    pub filtered_bytes: u64,
    pub average_packet_size: f64,
    pub min_packet_size: Option<u32>,
    pub max_packet_size: Option<u32>,
    pub duration_ms: u64,
    pub packets_per_sec: Option<f64>,
    pub bytes_per_sec: Option<f64>,
    pub truncated_packets: usize,
    pub malformed_packets: usize,
    pub conversations_count: usize,
    pub unique_endpoints_count: usize,
    pub protocols: Vec<PcapProtocolStatistics>,
    pub top_talkers: Vec<PcapEndpointStatistics>,
    pub timeline: Vec<PcapTimelinePoint>,
    pub tcp_analytics: PcapTcpAnalytics,
    pub dns_analytics: PcapDnsAnalytics,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PcapFilter {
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
pub struct PcapFilterValidationResult {
    pub valid: bool,
    pub error: Option<String>,
    pub matched_count: usize,
    pub total_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapPacketPage {
    pub capture_id: String,
    pub total_packets: usize,
    pub filtered_packets: usize,
    pub offset: usize,
    pub limit: usize,
    pub sort_by: String,
    pub sort_order: String,
    pub packets: Vec<PcapPacket>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapExportOptions {
    pub capture_id: String,
    pub format: String,
    pub scope: String,
    #[serde(default)]
    pub selected_packet_ids: Vec<u64>,
    pub conversation_id: Option<String>,
    pub file_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcapExportResult {
    pub success: bool,
    pub format: String,
    pub scope: String,
    pub file_path: Option<String>,
    pub exported_count: usize,
    pub bytes_written: usize,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct TcpFrameMeta {
    pub seq: u32,
    pub ack: u32,
    pub window: u16,
    pub payload_len: usize,
    pub syn: bool,
    pub ack_flag: bool,
    pub fin: bool,
    pub rst: bool,
}

#[derive(Debug, Clone)]
pub struct DnsFrameMeta {
    pub tx_id: u16,
    pub is_response: bool,
    pub domain: String,
    pub qtype: String,
    pub rcode: Option<String>,
}

#[derive(Debug, Clone)]
pub struct StoredPcapPacket {
    pub packet: PcapPacket,
    pub dlt: u32,
    pub raw_bytes: Vec<u8>,
    pub base_metadata: PacketMetadata,
    pub direction_enum: PacketDirection,
    pub tcp_meta: Option<TcpFrameMeta>,
    pub dns_meta: Option<DnsFrameMeta>,
    pub is_encrypted: Option<bool>,
}

pub struct RawFrameRecord {
    pub interface_id: u32,
    pub interface_name: String,
    pub dlt: u32,
    pub timestamp_us: u64,
    pub orig_len: u32,
    pub data: Vec<u8>,
    pub truncated: bool,
}

pub struct ParsedCaptureRaw {
    pub format: String,
    pub endianness: String,
    pub timestamp_precision: String,
    pub version_major: Option<u16>,
    pub version_minor: Option<u16>,
    pub snaplen: u32,
    pub primary_dlt: u32,
    pub interfaces: Vec<PcapInterfaceInfo>,
    pub frames: Vec<RawFrameRecord>,
    pub truncated_count: usize,
    pub packet_limit_reached: bool,
    pub memory_limit_reached: bool,
    pub warnings: Vec<String>,
    pub bytes_processed: u64,
}
