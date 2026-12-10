use super::models::{PcapTimelinePoint, StoredPcapPacket};
use std::collections::BTreeMap;

pub fn build_pcap_timeline(packets: &[&StoredPcapPacket]) -> Vec<PcapTimelinePoint> {
    if packets.is_empty() {
        return Vec::new();
    }
    let min_us = packets
        .iter()
        .map(|p| p.packet.timestamp_us)
        .min()
        .unwrap_or(0);
    let max_us = packets
        .iter()
        .map(|p| p.packet.timestamp_us)
        .max()
        .unwrap_or(0);
    let span_us = max_us.saturating_sub(min_us);

    // Choose adaptive bucket size targeting ~30-90 buckets
    let bucket_us: u64 = if span_us <= 10_000_000 {
        250_000 // 250ms
    } else if span_us <= 120_000_000 {
        1_000_000 // 1s
    } else if span_us <= 3_600_000_000 {
        15_000_000 // 15s
    } else {
        60_000_000 // 60s
    };

    #[derive(Default)]
    struct Acc {
        pkts: usize,
        bytes: u64,
        tcp: usize,
        udp: usize,
        dns: usize,
        other: usize,
    }

    let mut map: BTreeMap<u64, Acc> = BTreeMap::new();

    for stored in packets {
        let p = &stored.packet;
        let offset_us = p.timestamp_us.saturating_sub(min_us);
        let bucket_idx = offset_us / bucket_us;
        let acc = map.entry(bucket_idx).or_default();
        acc.pkts += 1;
        acc.bytes += u64::from(p.length.max(p.captured_length));
        if stored.dns_meta.is_some() || p.protocol_label.eq_ignore_ascii_case("DNS") {
            acc.dns += 1;
        } else if p.transport_layer.as_deref() == Some("TCP") {
            acc.tcp += 1;
        } else if p.transport_layer.as_deref() == Some("UDP") {
            acc.udp += 1;
        } else {
            acc.other += 1;
        }
    }

    map.into_iter()
        .map(|(idx, acc)| {
            let b_us = min_us.saturating_add(idx * bucket_us);
            let rel_sec = ((idx * bucket_us) as f64) / 1_000_000.0;
            PcapTimelinePoint {
                timestamp_ms: b_us / 1000,
                relative_sec: (rel_sec * 100.0).round() / 100.0,
                label: format!("+{:.2}s", rel_sec),
                packets_count: acc.pkts,
                bytes_count: acc.bytes,
                tcp_packets: acc.tcp,
                udp_packets: acc.udp,
                dns_packets: acc.dns,
                other_packets: acc.other,
            }
        })
        .collect()
}
