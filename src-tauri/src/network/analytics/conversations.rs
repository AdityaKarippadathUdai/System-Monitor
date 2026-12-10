use super::collector::AnalyticsInputBundle;
use super::models::NetworkConversation;
use crate::network::packet_monitor::models::PacketMetadata;
use std::collections::HashMap;

pub fn build_analytics_conversations(bundle: &AnalyticsInputBundle) -> Vec<NetworkConversation> {
    let mut map: HashMap<String, NetworkConversation> = HashMap::new();

    // 1. Live packet capture packets (have real packet/byte counts)
    for pkt in &bundle.packet_recent {
        if pkt.source_address.is_empty() || pkt.destination_address.is_empty() {
            continue;
        }
        let proto = pkt
            .transport_layer
            .clone()
            .unwrap_or_else(|| pkt.protocol_label.clone())
            .to_ascii_uppercase();
        let (addr_a, port_a, addr_b, port_b, a_to_b) = canonical_tuple(
            &pkt.source_address,
            pkt.source_port,
            &pkt.destination_address,
            pkt.destination_port,
        );
        let key = format!(
            "pkt|{}|{}:{:?}|{}:{:?}",
            proto, addr_a, port_a, addr_b, port_b
        );
        let entry = map.entry(key.clone()).or_insert(NetworkConversation {
            id: key,
            protocol: proto,
            address_a: addr_a,
            port_a,
            address_b: addr_b,
            port_b,
            source: "packet_capture".to_string(),
            state: "ACTIVE_CAPTURE".to_string(),
            application_name: None,
            pid: None,
            packets_a_to_b: Some(0),
            packets_b_to_a: Some(0),
            bytes_a_to_b: Some(0),
            bytes_b_to_a: Some(0),
            total_packets: Some(0),
            total_bytes: Some(0),
            first_seen_ms: Some(pkt.timestamp_ms),
            last_seen_ms: Some(pkt.timestamp_ms),
        });
        update_pkt_counts(entry, pkt, a_to_b);
    }

    // 2. OS Socket connections (explicitly tagged source="os_socket", packet/byte fields remain None)
    for c in &bundle.connections {
        if c.remote_address.is_empty() || c.remote_address == "*" || c.remote_address == "0.0.0.0" {
            continue;
        }
        let proto = c.protocol.to_ascii_uppercase();
        let key = format!(
            "os|{}|{}:{}|{}:{:?}",
            proto, c.local_address, c.local_port, c.remote_address, c.remote_port
        );
        map.entry(key.clone()).or_insert(NetworkConversation {
            id: key,
            protocol: proto,
            address_a: c.local_address.clone(),
            port_a: Some(c.local_port),
            address_b: c.remote_address.clone(),
            port_b: c.remote_port,
            source: "os_socket".to_string(),
            state: c.state.clone(),
            application_name: Some(c.process_name.clone()),
            pid: c.pid,
            packets_a_to_b: None,
            packets_b_to_a: None,
            bytes_a_to_b: None,
            bytes_b_to_a: None,
            total_packets: None,
            total_bytes: None,
            first_seen_ms: Some(c.created_at_ms),
            last_seen_ms: Some(c.last_seen_ms),
        });
    }

    let mut out: Vec<NetworkConversation> = map.into_values().collect();
    out.sort_by(|a, b| {
        b.total_bytes
            .unwrap_or(0)
            .cmp(&a.total_bytes.unwrap_or(0))
            .then_with(|| b.last_seen_ms.unwrap_or(0).cmp(&a.last_seen_ms.unwrap_or(0)))
    });
    out.truncate(200);
    out
}

fn update_pkt_counts(entry: &mut NetworkConversation, pkt: &PacketMetadata, a_to_b: bool) {
    let bytes = u64::from(pkt.length.max(pkt.captured_length));
    if a_to_b {
        entry.packets_a_to_b = Some(entry.packets_a_to_b.unwrap_or(0) + 1);
        entry.bytes_a_to_b = Some(entry.bytes_a_to_b.unwrap_or(0) + bytes);
    } else {
        entry.packets_b_to_a = Some(entry.packets_b_to_a.unwrap_or(0) + 1);
        entry.bytes_b_to_a = Some(entry.bytes_b_to_a.unwrap_or(0) + bytes);
    }
    entry.total_packets = Some(entry.total_packets.unwrap_or(0) + 1);
    entry.total_bytes = Some(entry.total_bytes.unwrap_or(0) + bytes);
    entry.first_seen_ms = Some(
        entry
            .first_seen_ms
            .map(|t| t.min(pkt.timestamp_ms))
            .unwrap_or(pkt.timestamp_ms),
    );
    entry.last_seen_ms = Some(
        entry
            .last_seen_ms
            .map(|t| t.max(pkt.timestamp_ms))
            .unwrap_or(pkt.timestamp_ms),
    );
}

fn canonical_tuple(
    src_ip: &str,
    src_port: Option<u16>,
    dst_ip: &str,
    dst_port: Option<u16>,
) -> (String, Option<u16>, String, Option<u16>, bool) {
    let left = (src_ip, src_port.unwrap_or(0));
    let right = (dst_ip, dst_port.unwrap_or(0));
    if left <= right {
        (src_ip.to_string(), src_port, dst_ip.to_string(), dst_port, true)
    } else {
        (dst_ip.to_string(), dst_port, src_ip.to_string(), src_port, false)
    }
}
