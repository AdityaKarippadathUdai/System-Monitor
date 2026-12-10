use super::models::{PcapConversation, StoredPcapPacket};
use std::collections::HashMap;

pub fn reconstruct_conversations(
    packets: &[StoredPcapPacket],
    retrans_by_conv: &HashMap<String, usize>,
) -> Vec<PcapConversation> {
    struct Acc {
        protocol: String,
        endpoint_a: String,
        port_a: Option<u16>,
        endpoint_b: String,
        port_b: Option<u16>,
        packets_a_to_b: usize,
        packets_b_to_a: usize,
        bytes_a_to_b: u64,
        bytes_b_to_a: u64,
        first_pkt: u64,
        last_pkt: u64,
        start_ms: u64,
        end_ms: u64,
        syn_count: usize,
        fin_count: usize,
        rst_count: usize,
    }

    let mut map: HashMap<String, Acc> = HashMap::new();

    for stored in packets {
        let p = &stored.packet;
        let Some(cid) = p.conversation_id.as_ref() else {
            continue;
        };
        let proto = p
            .transport_layer
            .clone()
            .unwrap_or_else(|| p.protocol_label.clone());

        let left = (p.source_address.as_str(), p.source_port.unwrap_or(0));
        let right = (p.destination_address.as_str(), p.destination_port.unwrap_or(0));
        let (ep_a, p_a, ep_b, p_b, a_to_b) = if left <= right {
            (
                p.source_address.clone(),
                p.source_port,
                p.destination_address.clone(),
                p.destination_port,
                true,
            )
        } else {
            (
                p.destination_address.clone(),
                p.destination_port,
                p.source_address.clone(),
                p.source_port,
                false,
            )
        };

        let acc = map.entry(cid.clone()).or_insert_with(|| Acc {
            protocol: proto,
            endpoint_a: ep_a,
            port_a: p_a,
            endpoint_b: ep_b,
            port_b: p_b,
            packets_a_to_b: 0,
            packets_b_to_a: 0,
            bytes_a_to_b: 0,
            bytes_b_to_a: 0,
            first_pkt: p.id,
            last_pkt: p.id,
            start_ms: p.timestamp_ms,
            end_ms: p.timestamp_ms,
            syn_count: 0,
            fin_count: 0,
            rst_count: 0,
        });

        let pkt_bytes = u64::from(p.length.max(p.captured_length));
        if a_to_b {
            acc.packets_a_to_b += 1;
            acc.bytes_a_to_b += pkt_bytes;
        } else {
            acc.packets_b_to_a += 1;
            acc.bytes_b_to_a += pkt_bytes;
        }
        acc.first_pkt = acc.first_pkt.min(p.id);
        acc.last_pkt = acc.last_pkt.max(p.id);
        acc.start_ms = acc.start_ms.min(p.timestamp_ms);
        acc.end_ms = acc.end_ms.max(p.timestamp_ms);

        if let Some(tcp) = &stored.tcp_meta {
            if tcp.syn {
                acc.syn_count += 1;
            }
            if tcp.fin {
                acc.fin_count += 1;
            }
            if tcp.rst {
                acc.rst_count += 1;
            }
        }
    }

    let mut out: Vec<PcapConversation> = map
        .into_iter()
        .map(|(id, acc)| {
            let retrans = retrans_by_conv.get(&id).copied().unwrap_or(0);
            let total_packets = acc.packets_a_to_b + acc.packets_b_to_a;
            let total_bytes = acc.bytes_a_to_b + acc.bytes_b_to_a;
            let note = if acc.protocol.eq_ignore_ascii_case("TCP") {
                "Bidirectional 5-tuple TCP flow reconstructed from capture headers; retransmission counts are sequence/payload heuristics."
            } else {
                "Bidirectional packet flow grouped by normalized endpoint tuple."
            };
            PcapConversation {
                id,
                protocol: acc.protocol,
                endpoint_a: acc.endpoint_a,
                port_a: acc.port_a,
                endpoint_b: acc.endpoint_b,
                port_b: acc.port_b,
                packets_a_to_b: acc.packets_a_to_b,
                packets_b_to_a: acc.packets_b_to_a,
                bytes_a_to_b: acc.bytes_a_to_b,
                bytes_b_to_a: acc.bytes_b_to_a,
                total_packets,
                total_bytes,
                first_packet_id: acc.first_pkt,
                last_packet_id: acc.last_pkt,
                start_ms: acc.start_ms,
                end_ms: acc.end_ms,
                duration_ms: acc.end_ms.saturating_sub(acc.start_ms),
                syn_count: acc.syn_count,
                fin_count: acc.fin_count,
                rst_count: acc.rst_count,
                retransmission_candidates: retrans,
                reconstruction_note: note.to_string(),
            }
        })
        .collect();

    out.sort_by(|a, b| b.total_bytes.cmp(&a.total_bytes).then_with(|| b.total_packets.cmp(&a.total_packets)));
    out
}
