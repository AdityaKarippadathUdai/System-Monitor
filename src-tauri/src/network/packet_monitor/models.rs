use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum PacketProtocol {
    Ethernet,
    Arp,
    Ipv4,
    Ipv6,
    Tcp,
    Udp,
    Icmp,
    Icmpv6,
    Dns,
    Http,
    Tls,
    Other,
}

impl PacketProtocol {
    pub fn as_str(&self) -> &'static str {
        match self {
            PacketProtocol::Ethernet => "ETHERNET",
            PacketProtocol::Arp => "ARP",
            PacketProtocol::Ipv4 => "IPV4",
            PacketProtocol::Ipv6 => "IPV6",
            PacketProtocol::Tcp => "TCP",
            PacketProtocol::Udp => "UDP",
            PacketProtocol::Icmp => "ICMP",
            PacketProtocol::Icmpv6 => "ICMPV6",
            PacketProtocol::Dns => "DNS",
            PacketProtocol::Http => "HTTP",
            PacketProtocol::Tls => "TLS",
            PacketProtocol::Other => "OTHER",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PacketDirection {
    Incoming,
    Outgoing,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PacketCaptureState {
    Stopped,
    Running,
    PausedDisplay,
    PermissionRequired,
    BackendMissing,
    InterfaceUnavailable,
    Unavailable,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketCaptureConfig {
    pub interface_name: String,
    pub max_packets: usize,
    pub snaplen: u32,
    pub buffer_size_kb: u32,
    pub promiscuous: bool,
    pub bpf_filter: Option<String>,
    pub duration_limit_secs: Option<u64>,
    pub max_memory_mb: usize,
}

impl Default for PacketCaptureConfig {
    fn default() -> Self {
        Self {
            interface_name: String::new(),
            max_packets: 5000,
            snaplen: 2048,
            buffer_size_kb: 4096,
            promiscuous: false,
            bpf_filter: None,
            duration_limit_secs: None,
            max_memory_mb: 32,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketCaptureInterface {
    pub name: String,
    pub display_name: String,
    pub description: String,
    pub r#type: String,
    pub ip4: Option<String>,
    pub ip6: Option<String>,
    pub mac: Option<String>,
    pub is_up: bool,
    pub capture_supported: bool,
    pub unavailable_reason: Option<String>,
    pub link_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketCapturePermissions {
    pub available: bool,
    pub status: PacketCaptureState,
    pub backend: String,
    pub library_loaded: bool,
    pub is_elevated: bool,
    pub has_capture_capability: bool,
    pub bpf_filter_supported: bool,
    pub pcapng_export_supported: bool,
    pub npcap_installed: Option<bool>,
    pub dumpcap_available: Option<bool>,
    pub explanation: String,
    pub setup_instructions: Vec<String>,
    pub guidance_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketCaptureError {
    pub code: String,
    pub message: String,
    pub remediation: Option<String>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketCaptureStatus {
    pub state: PacketCaptureState,
    pub capturing: bool,
    pub display_paused: bool,
    pub active_interface: Option<String>,
    pub active_bpf_filter: Option<String>,
    pub pending_bpf_restart_required: bool,
    pub started_at_ms: Option<u64>,
    pub duration_limit_secs: Option<u64>,
    pub backend: String,
    pub link_layer: Option<String>,
    pub promiscuous: bool,
    pub snaplen: u32,
    pub max_packets: usize,
    pub max_memory_bytes: usize,
    pub memory_used_bytes: usize,
    pub retained_packets: usize,
    pub total_captured: u64,
    pub backend_dropped: Option<u64>,
    pub app_dropped: u64,
    pub bpf_filter_supported: bool,
    pub last_error: Option<PacketCaptureError>,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EthernetHeaderInfo {
    pub source_mac: String,
    pub destination_mac: String,
    pub ether_type: u16,
    pub ether_type_name: String,
    pub vlan_id: Option<u16>,
    pub header_offset: usize,
    pub header_length: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ipv4HeaderInfo {
    pub source_ip: String,
    pub destination_ip: String,
    pub header_length: u8,
    pub ttl: u8,
    pub protocol: u8,
    pub protocol_name: String,
    pub total_length: u16,
    pub identification: u16,
    pub dont_fragment: bool,
    pub more_fragments: bool,
    pub fragment_offset: u16,
    pub header_offset: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ipv6HeaderInfo {
    pub source_ip: String,
    pub destination_ip: String,
    pub hop_limit: u8,
    pub traffic_class: u8,
    pub flow_label: u32,
    pub next_header: u8,
    pub next_header_name: String,
    pub payload_length: u16,
    pub extension_headers: Vec<String>,
    pub header_offset: usize,
    pub header_length: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArpHeaderInfo {
    pub hardware_type: u16,
    pub protocol_type: u16,
    pub opcode: u16,
    pub operation: String,
    pub sender_mac: String,
    pub sender_ip: String,
    pub target_mac: String,
    pub target_ip: String,
    pub header_offset: usize,
    pub header_length: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TcpHeaderInfo {
    pub source_port: u16,
    pub destination_port: u16,
    pub sequence_number: u32,
    pub acknowledgment_number: u32,
    pub header_length: u8,
    pub window_size: u16,
    pub flags_syn: bool,
    pub flags_ack: bool,
    pub flags_fin: bool,
    pub flags_rst: bool,
    pub flags_psh: bool,
    pub flags_urg: bool,
    pub payload_length: usize,
    pub header_offset: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UdpHeaderInfo {
    pub source_port: u16,
    pub destination_port: u16,
    pub length: u16,
    pub checksum: u16,
    pub payload_length: usize,
    pub header_offset: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IcmpHeaderInfo {
    pub is_v6: bool,
    pub icmp_type: u8,
    pub code: u8,
    pub type_name: String,
    pub checksum: u16,
    pub identifier: Option<u16>,
    pub sequence: Option<u16>,
    pub header_offset: usize,
    pub header_length: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplicationMetadataInfo {
    pub protocol: String,
    pub identification_basis: String,
    pub encrypted: bool,
    pub dns_transaction_id: Option<u16>,
    pub dns_is_response: Option<bool>,
    pub dns_query_names: Vec<String>,
    pub dns_record_types: Vec<String>,
    pub http_method: Option<String>,
    pub http_path: Option<String>,
    pub http_host: Option<String>,
    pub http_status_code: Option<u16>,
    pub tls_record_type: Option<String>,
    pub tls_version: Option<String>,
    pub tls_handshake_type: Option<String>,
    pub tls_sni: Option<String>,
    pub port_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketMetadata {
    pub id: u64,
    pub timestamp_ms: u64,
    pub timestamp_us: u64,
    pub interface_name: String,
    pub link_layer: String,
    pub network_layer: Option<String>,
    pub transport_layer: Option<String>,
    pub protocol: PacketProtocol,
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
    pub direction: PacketDirection,
    pub info: String,
    pub truncated: bool,
    pub malformed: bool,
}

#[derive(Debug, Clone)]
pub struct CapturedPacket {
    pub metadata: PacketMetadata,
    pub dlt: u32,
    pub raw_bytes: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketByteRange {
    pub label: String,
    pub start: usize,
    pub end: usize,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketDetails {
    pub metadata: PacketMetadata,
    pub ethernet: Option<EthernetHeaderInfo>,
    pub arp: Option<ArpHeaderInfo>,
    pub ipv4: Option<Ipv4HeaderInfo>,
    pub ipv6: Option<Ipv6HeaderInfo>,
    pub tcp: Option<TcpHeaderInfo>,
    pub udp: Option<UdpHeaderInfo>,
    pub icmp: Option<IcmpHeaderInfo>,
    pub application: Option<ApplicationMetadataInfo>,
    pub byte_ranges: Vec<PacketByteRange>,
    pub raw_hex: String,
    pub raw_bytes: Vec<u8>,
    pub privacy_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PacketFilter {
    pub search: Option<String>,
    pub protocol: Option<String>,
    pub direction: Option<String>,
    pub address_family: Option<String>,
    pub source_ip: Option<String>,
    pub destination_ip: Option<String>,
    pub source_port: Option<u16>,
    pub destination_port: Option<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketRatePoint {
    pub timestamp_ms: u64,
    pub time_label: String,
    pub packets_per_sec: u64,
    pub incoming_per_sec: u64,
    pub outgoing_per_sec: u64,
    pub bytes_per_sec: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PacketStatistics {
    pub total_packets: u64,
    pub packets_per_sec: u64,
    pub incoming_packets: u64,
    pub outgoing_packets: u64,
    pub unknown_direction_packets: u64,
    pub total_bytes: u64,
    pub bytes_per_sec: u64,
    pub average_packet_size: u64,
    pub tcp_packets: u64,
    pub udp_packets: u64,
    pub icmp_packets: u64,
    pub other_packets: u64,
    pub retained_packets: usize,
    pub displayed_packets: usize,
    pub backend_dropped: Option<u64>,
    pub app_dropped: u64,
    pub memory_used_bytes: usize,
    pub protocol_breakdown: HashMap<String, u64>,
    pub timeline: Vec<PacketRatePoint>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketStreamBatch {
    pub packets: Vec<PacketMetadata>,
    pub dropped_from_ui_stream: u64,
    pub total_captured: u64,
    pub retained_packets: usize,
    pub memory_used_bytes: usize,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketExportProgress {
    pub format: String,
    pub total_packets: usize,
    pub exported_packets: usize,
    pub percent: f32,
    pub completed: bool,
    pub file_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PacketExportResult {
    pub success: bool,
    pub format: String,
    pub file_path: String,
    pub exported_packets: usize,
    pub file_size_bytes: u64,
    pub message: String,
}
