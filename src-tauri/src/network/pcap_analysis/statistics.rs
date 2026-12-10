use super::dns_analysis::analyze_dns;
use super::models::{
    PcapEndpointStatistics, PcapProtocolStatistics, PcapStatistics, StoredPcapPacket,
};
use super::tcp_analysis::analyze_tcp;
use super::timeline::build_pcap_timeline;
use std::collections::{BTreeSet, HashMap, HashSet};

pub fn compute_pcap_statistics(
    capture_id: &str,
    all_packets: &[StoredPcapPacket],
    filtered_packets: &[&StoredPcapPacket],
    conversations_count: usize,
) -> PcapStatistics {
    let total_packets = all_packets.len();
    let filtered_count = filtered_packets.len();
    let total_bytes: u64 = all_packets
        .iter()
        .map(|p| u64::from(p.packet.length.max(p.packet.captured_length)))
        .sum();

    let mut filtered_bytes = 0u64;
    let mut min_sz: Option<u32> = None;
    let mut max_sz: Option<u32> = None;
    let mut truncated_packets = 0usize;
    let mut malformed_packets = 0usize;
    let mut min_us: Option<u64> = None;
    let mut max_us: Option<u64> = None;

    let mut proto_map: HashMap<String, (usize, u64, Option<bool>)> = HashMap::new();

    struct TalkerAcc {
        family: Option<String>,
        pkts_sent: usize,
        pkts_recv: usize,
        bytes_sent: u64,
        bytes_recv: u64,
        peers: HashSet<String>,
        protocols: BTreeSet<String>,
    }
    let mut talkers: HashMap<String, TalkerAcc> = HashMap::new();

    for stored in filtered_packets {
        let p = &stored.packet;
        let len = p.length.max(p.captured_length);
        filtered_bytes = filtered_bytes.saturating_add(u64::from(len));
        min_sz = Some(min_sz.map(|m| m.min(len)).unwrap_or(len));
        max_sz = Some(max_sz.map(|m| m.max(len)).unwrap_or(len));
        if p.truncated {
            truncated_packets += 1;
        }
        if p.malformed {
            malformed_packets += 1;
        }
        min_us = Some(min_us.map(|m| m.min(p.timestamp_us)).unwrap_or(p.timestamp_us));
        max_us = Some(max_us.map(|m| m.max(p.timestamp_us)).unwrap_or(p.timestamp_us));

        let label = p.protocol_label.clone();
        let entry = proto_map
            .entry(label)
            .or_insert((0, 0, stored.is_encrypted));
        entry.0 += 1;
        entry.1 = entry.1.saturating_add(u64::from(len));

        if !p.source_address.is_empty() && p.source_address != "Unknown" {
            let s = talkers
                .entry(p.source_address.clone())
                .or_insert_with(|| TalkerAcc {
                    family: p.address_family.clone(),
                    pkts_sent: 0,
                    pkts_recv: 0,
                    bytes_sent: 0,
                    bytes_recv: 0,
                    peers: HashSet::new(),
                    protocols: BTreeSet::new(),
                });
            s.pkts_sent += 1;
            s.bytes_sent = s.bytes_sent.saturating_add(u64::from(len));
            if !p.destination_address.is_empty() && p.destination_address != "Unknown" {
                s.peers.insert(p.destination_address.clone());
            }
            s.protocols.insert(p.protocol_label.clone());
        }

        if !p.destination_address.is_empty() && p.destination_address != "Unknown" {
            let d = talkers
                .entry(p.destination_address.clone())
                .or_insert_with(|| TalkerAcc {
                    family: p.address_family.clone(),
                    pkts_sent: 0,
                    pkts_recv: 0,
                    bytes_sent: 0,
                    bytes_recv: 0,
                    peers: HashSet::new(),
                    protocols: BTreeSet::new(),
                });
            d.pkts_recv += 1;
            d.bytes_recv = d.bytes_recv.saturating_add(u64::from(len));
            if !p.source_address.is_empty() && p.source_address != "Unknown" {
                d.peers.insert(p.source_address.clone());
            }
            d.protocols.insert(p.protocol_label.clone());
        }
    }

    let duration_ms = match (min_us, max_us) {
        (Some(a), Some(b)) if b > a => (b - a) / 1000,
        _ => 0,
    };
    let duration_secs = (duration_ms as f64) / 1000.0;

    let pkts_f = filtered_count.max(1) as f64;
    let bytes_f = filtered_bytes.max(1) as f64;

    let mut protocols: Vec<PcapProtocolStatistics> = proto_map
        .into_iter()
        .map(|(protocol, (packet_count, byte_count, encrypted))| PcapProtocolStatistics {
            protocol,
            packet_count,
            byte_count,
            packet_share_percent: ((packet_count as f64 / pkts_f) * 1000.0).round() as f32 / 10.0,
            byte_share_percent: ((byte_count as f64 / bytes_f) * 1000.0).round() as f32 / 10.0,
            encrypted,
        })
        .collect();
    protocols.sort_by(|a, b| b.packet_count.cmp(&a.packet_count));

    let unique_endpoints_count = talkers.len();
    let mut top_talkers: Vec<PcapEndpointStatistics> = talkers
        .into_iter()
        .map(|(address, t)| PcapEndpointStatistics {
            address,
            address_family: t.family,
            packets_sent: t.pkts_sent,
            packets_received: t.pkts_recv,
            bytes_sent: t.bytes_sent,
            bytes_received: t.bytes_recv,
            total_packets: t.pkts_sent + t.pkts_recv,
            total_bytes: t.bytes_sent + t.bytes_recv,
            unique_peers: t.peers.len(),
            protocols: t.protocols.into_iter().collect(),
        })
        .collect();
    top_talkers.sort_by(|a, b| b.total_bytes.cmp(&a.total_bytes));
    top_talkers.truncate(25);

    let (tcp_analytics, _) = analyze_tcp(filtered_packets);
    let dns_analytics = analyze_dns(filtered_packets);
    let timeline = build_pcap_timeline(filtered_packets);

    PcapStatistics {
        capture_id: capture_id.to_string(),
        total_packets,
        filtered_packets: filtered_count,
        total_bytes,
        filtered_bytes,
        average_packet_size: if filtered_count > 0 {
            ((filtered_bytes as f64 / filtered_count as f64) * 10.0).round() / 10.0
        } else {
            0.0
        },
        min_packet_size: min_sz,
        max_packet_size: max_sz,
        duration_ms,
        packets_per_sec: if duration_secs > 0.001 {
            Some(((filtered_count as f64 / duration_secs) * 100.0).round() / 100.0)
        } else {
            None
        },
        bytes_per_sec: if duration_secs > 0.001 {
            Some(((filtered_bytes as f64 / duration_secs) * 100.0).round() / 100.0)
        } else {
            None
        },
        truncated_packets,
        malformed_packets,
        conversations_count,
        unique_endpoints_count,
        protocols,
        top_talkers,
        timeline,
        tcp_analytics,
        dns_analytics,
    }
}
