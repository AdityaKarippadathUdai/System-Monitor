use super::models::{FlaggedTcpFlow, PcapTcpAnalytics, StoredPcapPacket};
use std::collections::{HashMap, HashSet};

pub fn analyze_tcp(packets: &[&StoredPcapPacket]) -> (PcapTcpAnalytics, HashMap<String, usize>) {
    let mut total_tcp = 0usize;
    let mut syn_packets = 0usize;
    let mut syn_ack_packets = 0usize;
    let mut fin_packets = 0usize;
    let mut rst_packets = 0usize;
    let mut zero_window_events = 0usize;
    let mut win_sum = 0u64;
    let mut min_win: Option<u16> = None;
    let mut max_win: Option<u16> = None;

    let mut retrans_total = 0usize;
    let mut dup_ack_total = 0usize;
    let mut ooo_total = 0usize;
    let mut retrans_by_conv: HashMap<String, usize> = HashMap::new();

    #[derive(Default)]
    struct DirState {
        max_seq_end: Option<u32>,
        seen_data_seqs: HashSet<(u32, usize)>,
        last_ack: Option<u32>,
        same_ack_streak: usize,
    }

    struct FlowAcc {
        ep_a: String,
        ep_b: String,
        retrans: usize,
        dup_ack: usize,
        ooo: usize,
        rst: usize,
        dir_a: DirState,
        dir_b: DirState,
    }

    let mut flows: HashMap<String, FlowAcc> = HashMap::new();

    for stored in packets {
        let Some(tcp) = &stored.tcp_meta else {
            continue;
        };
        total_tcp += 1;

        if tcp.syn && tcp.ack_flag {
            syn_ack_packets += 1;
        } else if tcp.syn {
            syn_packets += 1;
        }
        if tcp.fin {
            fin_packets += 1;
        }
        if tcp.rst {
            rst_packets += 1;
        }
        if tcp.window == 0 && !tcp.rst {
            zero_window_events += 1;
        }
        win_sum += u64::from(tcp.window);
        min_win = Some(min_win.map(|m| m.min(tcp.window)).unwrap_or(tcp.window));
        max_win = Some(max_win.map(|m| m.max(tcp.window)).unwrap_or(tcp.window));

        let p = &stored.packet;
        let Some(cid) = p.conversation_id.as_ref() else {
            continue;
        };

        let left = (p.source_address.as_str(), p.source_port.unwrap_or(0));
        let right = (p.destination_address.as_str(), p.destination_port.unwrap_or(0));
        let is_forward = left <= right;

        let flow = flows.entry(cid.clone()).or_insert_with(|| FlowAcc {
            ep_a: format!(
                "{}:{}",
                if is_forward { &p.source_address } else { &p.destination_address },
                if is_forward { p.source_port.unwrap_or(0) } else { p.destination_port.unwrap_or(0) }
            ),
            ep_b: format!(
                "{}:{}",
                if is_forward { &p.destination_address } else { &p.source_address },
                if is_forward { p.destination_port.unwrap_or(0) } else { p.source_port.unwrap_or(0) }
            ),
            retrans: 0,
            dup_ack: 0,
            ooo: 0,
            rst: 0,
            dir_a: DirState::default(),
            dir_b: DirState::default(),
        });

        if tcp.rst {
            flow.rst += 1;
        }

        let dir = if is_forward {
            &mut flow.dir_a
        } else {
            &mut flow.dir_b
        };

        if tcp.payload_len > 0 || tcp.syn || tcp.fin {
            let key = (tcp.seq, tcp.payload_len);
            if tcp.payload_len > 0 && dir.seen_data_seqs.contains(&key) {
                flow.retrans += 1;
                retrans_total += 1;
                *retrans_by_conv.entry(cid.clone()).or_insert(0) += 1;
            } else {
                if tcp.payload_len > 0 && dir.seen_data_seqs.len() < 4096 {
                    dir.seen_data_seqs.insert(key);
                }
                if let Some(prev_end) = dir.max_seq_end {
                    // Signed wrapping difference to detect out-of-order segment arrival
                    let diff = (tcp.seq as i32).wrapping_sub(prev_end as i32);
                    if diff < 0 && tcp.payload_len > 0 {
                        flow.ooo += 1;
                        ooo_total += 1;
                    }
                }
                let seg_advance = tcp.payload_len as u32 + u32::from(tcp.syn) + u32::from(tcp.fin);
                let next_end = tcp.seq.wrapping_add(seg_advance);
                if let Some(prev_end) = dir.max_seq_end {
                    if (next_end as i32).wrapping_sub(prev_end as i32) > 0 {
                        dir.max_seq_end = Some(next_end);
                    }
                } else {
                    dir.max_seq_end = Some(next_end);
                }
            }
        } else if tcp.ack_flag {
            // Pure ACK duplicate detection heuristic
            if dir.last_ack == Some(tcp.ack) {
                dir.same_ack_streak += 1;
                if dir.same_ack_streak >= 2 {
                    flow.dup_ack += 1;
                    dup_ack_total += 1;
                }
            } else {
                dir.last_ack = Some(tcp.ack);
                dir.same_ack_streak = 0;
            }
        }
    }

    let tcp_conversations = flows.len();
    let mut flagged_flows: Vec<FlaggedTcpFlow> = flows
        .into_iter()
        .filter(|(_, f)| f.retrans > 0 || f.dup_ack > 0 || f.ooo > 0 || f.rst > 0)
        .map(|(cid, f)| FlaggedTcpFlow {
            conversation_id: cid,
            endpoint_a: f.ep_a,
            endpoint_b: f.ep_b,
            retransmission_candidates: f.retrans,
            duplicate_ack_candidates: f.dup_ack,
            out_of_order_candidates: f.ooo,
            rst_count: f.rst,
        })
        .collect();
    flagged_flows.sort_by(|a, b| {
        (b.retransmission_candidates + b.duplicate_ack_candidates + b.rst_count)
            .cmp(&(a.retransmission_candidates + a.duplicate_ack_candidates + a.rst_count))
    });
    flagged_flows.truncate(25);

    let analytics = PcapTcpAnalytics {
        total_tcp_packets: total_tcp,
        tcp_conversations,
        syn_packets,
        syn_ack_packets,
        fin_packets,
        rst_packets,
        retransmission_candidates: retrans_total,
        duplicate_ack_candidates: dup_ack_total,
        out_of_order_candidates: ooo_total,
        zero_window_events,
        min_window_size: min_win,
        avg_window_size: if total_tcp > 0 {
            Some(((win_sum as f64 / total_tcp as f64) * 10.0).round() / 10.0)
        } else {
            None
        },
        max_window_size: max_win,
        heuristic_disclaimer: "Retransmission, duplicate-ACK, and out-of-order counts are capture-vantage heuristics based on observed TCP sequence/ACK progression; host NIC offloading or duplicate tap vantage points can mimic retransmissions.".to_string(),
        flagged_flows,
    };

    (analytics, retrans_by_conv)
}
