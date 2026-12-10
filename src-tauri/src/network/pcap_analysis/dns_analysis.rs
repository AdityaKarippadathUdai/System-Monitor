use super::models::{
    PcapDnsAnalytics, PcapDnsQueryTypeCount, PcapDnsTopDomain, PcapDnsTransactionItem,
    StoredPcapPacket,
};
use std::collections::HashMap;

pub fn analyze_dns(packets: &[&StoredPcapPacket]) -> PcapDnsAnalytics {
    let mut total_dns = 0usize;
    let mut queries_count = 0usize;
    let mut responses_count = 0usize;
    let mut matched_pairs = 0usize;
    let mut nxdomain_count = 0usize;
    let mut servfail_count = 0usize;

    struct PendingQ {
        pkt_id: u64,
        ts_us: u64,
        ts_ms: u64,
        tx_id: u16,
        domain: String,
        qtype: String,
        src: String,
        dst: String,
    }

    let mut pending: HashMap<(String, u16), PendingQ> = HashMap::new();
    let mut rtts: Vec<f64> = Vec::new();
    let mut transactions: Vec<PcapDnsTransactionItem> = Vec::new();

    #[derive(Default)]
    struct DomAcc {
        queries: usize,
        responses: usize,
        nxdomain: usize,
        failures: usize,
    }
    let mut dom_map: HashMap<String, DomAcc> = HashMap::new();
    let mut qtype_map: HashMap<String, usize> = HashMap::new();

    for stored in packets {
        let Some(dns) = &stored.dns_meta else {
            continue;
        };
        total_dns += 1;
        let p = &stored.packet;
        let conv = p.conversation_id.clone().unwrap_or_default();

        if !dns.is_response {
            queries_count += 1;
            *qtype_map.entry(dns.qtype.clone()).or_insert(0) += 1;
            dom_map.entry(dns.domain.clone()).or_default().queries += 1;

            pending.insert(
                (conv, dns.tx_id),
                PendingQ {
                    pkt_id: p.id,
                    ts_us: p.timestamp_us,
                    ts_ms: p.timestamp_ms,
                    tx_id: dns.tx_id,
                    domain: dns.domain.clone(),
                    qtype: dns.qtype.clone(),
                    src: p.source_address.clone(),
                    dst: p.destination_address.clone(),
                },
            );
        } else {
            responses_count += 1;
            let rc = dns.rcode.as_deref().unwrap_or("NOERROR");
            let d = dom_map.entry(dns.domain.clone()).or_default();
            d.responses += 1;
            if rc == "NXDOMAIN" {
                nxdomain_count += 1;
                d.nxdomain += 1;
            } else if rc == "SERVFAIL" || rc == "REFUSED" {
                servfail_count += 1;
                d.failures += 1;
            }

            if let Some(q) = pending.remove(&(conv, dns.tx_id)) {
                matched_pairs += 1;
                let rtt = (p.timestamp_us.saturating_sub(q.ts_us) as f64) / 1000.0;
                let rounded = (rtt * 1000.0).round() / 1000.0;
                rtts.push(rounded);
                transactions.push(PcapDnsTransactionItem {
                    packet_id: q.pkt_id,
                    response_packet_id: Some(p.id),
                    transaction_id: q.tx_id,
                    domain: if q.domain.is_empty() {
                        dns.domain.clone()
                    } else {
                        q.domain
                    },
                    query_type: q.qtype,
                    response_code: dns.rcode.clone(),
                    rtt_ms: Some(rounded),
                    source_address: q.src,
                    destination_address: q.dst,
                    timestamp_ms: q.ts_ms,
                });
            }
        }
    }

    let unmatched_queries_count = pending.len();
    for (_, q) in pending {
        transactions.push(PcapDnsTransactionItem {
            packet_id: q.pkt_id,
            response_packet_id: None,
            transaction_id: q.tx_id,
            domain: q.domain,
            query_type: q.qtype,
            response_code: None,
            rtt_ms: None,
            source_address: q.src,
            destination_address: q.dst,
            timestamp_ms: q.ts_ms,
        });
    }
    transactions.sort_by_key(|t| t.packet_id);
    transactions.truncate(150);

    rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let min_rtt_ms = rtts.first().copied();
    let max_rtt_ms = rtts.last().copied();
    let avg_rtt_ms = if !rtts.is_empty() {
        Some(((rtts.iter().sum::<f64>() / rtts.len() as f64) * 1000.0).round() / 1000.0)
    } else {
        None
    };
    let median_rtt_ms = if !rtts.is_empty() {
        Some(rtts[rtts.len() / 2])
    } else {
        None
    };

    let mut top_domains: Vec<PcapDnsTopDomain> = dom_map
        .into_iter()
        .map(|(domain, acc)| PcapDnsTopDomain {
            domain,
            query_count: acc.queries,
            response_count: acc.responses,
            nxdomain_count: acc.nxdomain,
            failure_count: acc.failures,
        })
        .collect();
    top_domains.sort_by(|a, b| (b.query_count + b.response_count).cmp(&(a.query_count + a.response_count)));
    top_domains.truncate(25);

    let mut query_types: Vec<PcapDnsQueryTypeCount> = qtype_map
        .into_iter()
        .map(|(qtype, count)| PcapDnsQueryTypeCount { qtype, count })
        .collect();
    query_types.sort_by(|a, b| b.count.cmp(&a.count));

    PcapDnsAnalytics {
        total_dns_packets: total_dns,
        queries_count,
        responses_count,
        matched_pairs_count: matched_pairs,
        unmatched_queries_count,
        nxdomain_count,
        servfail_count,
        min_rtt_ms,
        median_rtt_ms,
        avg_rtt_ms,
        max_rtt_ms,
        top_domains,
        query_types,
        transactions,
    }
}
