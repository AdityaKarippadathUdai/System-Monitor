use super::models::{
    DnsCacheInfo, DnsPerformanceMetrics, DnsRcodeCount, DnsResponseTimePoint, DnsServerLatency,
    DnsStatistics, DnsTransaction, DnsTransactionStatus, DnsTransportCount, DnsTypeCount,
};
use std::collections::{HashMap, HashSet};

const SLOW_QUERY_THRESHOLD_MS: f64 = 200.0;

pub fn window_duration_ms(window: &str) -> u64 {
    match window {
        "1m" => 60_000,
        "5m" => 5 * 60_000,
        "15m" => 15 * 60_000,
        "30m" => 30 * 60_000,
        "1h" => 60 * 60_000,
        "24h" => 24 * 60 * 60_000,
        "7d" => 7 * 24 * 60 * 60_000,
        "30d" => 30 * 24 * 60 * 60_000,
        _ => 15 * 60_000,
    }
}

pub fn percentile_sorted(sorted: &[f64], p: f64) -> Option<f64> {
    if sorted.is_empty() {
        return None;
    }
    if sorted.len() == 1 {
        return Some(round2(sorted[0]));
    }
    let idx = ((sorted.len() - 1) as f64 * p).round() as usize;
    Some(round2(sorted[idx.min(sorted.len() - 1)]))
}

pub fn median_sorted(sorted: &[f64]) -> Option<f64> {
    if sorted.is_empty() {
        return None;
    }
    let mid = sorted.len() / 2;
    if sorted.len() % 2 == 1 {
        Some(round2(sorted[mid]))
    } else {
        Some(round2((sorted[mid - 1] + sorted[mid]) / 2.0))
    }
}

#[inline]
pub fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

pub fn compute_statistics(
    transactions: &[DnsTransaction],
    configured_servers_count: usize,
    cache_info: Option<&DnsCacheInfo>,
    now_ms: u64,
) -> DnsStatistics {
    let total = transactions.len() as u64;
    let recent_cutoff = now_ms.saturating_sub(10_000);
    let recent_10s = transactions
        .iter()
        .filter(|t| t.timestamp_ms >= recent_cutoff)
        .count();
    let queries_per_sec = round2(recent_10s as f64 / 10.0);

    let mut successful = 0u64;
    let mut failed = 0u64;
    let mut nxdomain = 0u64;
    let mut servfail = 0u64;
    let mut refused = 0u64;
    let mut timeouts = 0u64;
    let mut pending = 0u64;
    let mut retransmissions = 0u64;
    let mut rtts: Vec<f64> = Vec::new();
    let mut unique_domains: HashSet<String> = HashSet::new();
    let mut servers_seen: HashSet<String> = HashSet::new();
    let mut rcode_map: HashMap<String, u64> = HashMap::new();
    let mut type_map: HashMap<String, u64> = HashMap::new();
    let mut transport_map: HashMap<String, u64> = HashMap::new();

    for tx in transactions {
        unique_domains.insert(tx.domain.clone());
        servers_seen.insert(tx.dns_server.clone());
        retransmissions += tx.retransmission_count as u64;
        *type_map.entry(tx.query_type.clone()).or_insert(0) += 1;
        *transport_map
            .entry(tx.transport.as_str().to_string())
            .or_insert(0) += 1;

        match tx.status {
            DnsTransactionStatus::Pending => {
                pending += 1;
                *rcode_map.entry("PENDING".to_string()).or_insert(0) += 1;
            }
            DnsTransactionStatus::Timeout => {
                timeouts += 1;
                *rcode_map.entry("TIMEOUT".to_string()).or_insert(0) += 1;
            }
            DnsTransactionStatus::Completed | DnsTransactionStatus::Truncated => {
                let code = tx
                    .response_code
                    .clone()
                    .unwrap_or_else(|| "UNKNOWN".to_string());
                *rcode_map.entry(code.clone()).or_insert(0) += 1;
                if code == "NOERROR" {
                    successful += 1;
                } else {
                    failed += 1;
                    if code == "NXDOMAIN" {
                        nxdomain += 1;
                    } else if code == "SERVFAIL" {
                        servfail += 1;
                    } else if code == "REFUSED" {
                        refused += 1;
                    }
                }
            }
        }

        if let Some(rtt) = tx.response_time_ms {
            if rtt.is_finite() && rtt >= 0.0 {
                rtts.push(rtt);
            }
        }
    }

    let avg_response_time_ms = if rtts.is_empty() {
        None
    } else {
        Some(round2(rtts.iter().sum::<f64>() / rtts.len() as f64))
    };
    let slowest_response_time_ms = rtts
        .iter()
        .copied()
        .reduce(f64::max)
        .map(round2);

    let denom = total.max(1) as f64;
    let mut rcode_breakdown: Vec<DnsRcodeCount> = rcode_map
        .into_iter()
        .map(|(rcode, count)| DnsRcodeCount {
            rcode,
            count,
            percent: round2((count as f64 / denom) * 100.0),
        })
        .collect();
    rcode_breakdown.sort_by(|a, b| b.count.cmp(&a.count));

    let mut query_type_breakdown: Vec<DnsTypeCount> = type_map
        .into_iter()
        .map(|(query_type, count)| DnsTypeCount {
            query_type,
            count,
            percent: round2((count as f64 / denom) * 100.0),
        })
        .collect();
    query_type_breakdown.sort_by(|a, b| b.count.cmp(&a.count));

    let mut transport_breakdown: Vec<DnsTransportCount> = transport_map
        .into_iter()
        .map(|(transport, count)| DnsTransportCount {
            transport,
            count,
            percent: round2((count as f64 / denom) * 100.0),
        })
        .collect();
    transport_breakdown.sort_by(|a, b| b.count.cmp(&a.count));

    let (cache_summary_available, cache_hits, cache_misses, cache_current_size) =
        if let Some(ci) = cache_info {
            (
                ci.supported && (ci.cache_hits.is_some() || ci.current_cache_size.is_some()),
                ci.cache_hits,
                ci.cache_misses,
                ci.current_cache_size,
            )
        } else {
            (false, None, None, None)
        };

    DnsStatistics {
        total_queries_observed: total,
        queries_per_sec,
        successful_responses: successful,
        failed_queries: failed,
        nxdomain_count: nxdomain,
        servfail_count: servfail,
        refused_count: refused,
        timeout_count: timeouts,
        pending_count: pending,
        retransmission_count: retransmissions,
        avg_response_time_ms,
        slowest_response_time_ms,
        unique_domains_count: unique_domains.len() as u64,
        active_dns_servers_count: (servers_seen.len().max(configured_servers_count)) as u64,
        rcode_breakdown,
        query_type_breakdown,
        transport_breakdown,
        cache_summary_available,
        cache_hits,
        cache_misses,
        cache_current_size,
        observation_note:
            "Metrics reflect correlated DNS traffic observed by packet capture. Encrypted DoH/DoT/DoQ or VPN-tunneled queries are not counted unless visible on the selected interface."
                .to_string(),
        timestamp_ms: now_ms,
    }
}

pub fn compute_performance(
    transactions: &[DnsTransaction],
    window: &str,
    dns_server_filter: Option<&str>,
    query_type_filter: Option<&str>,
    now_ms: u64,
) -> DnsPerformanceMetrics {
    let win_ms = window_duration_ms(window);
    let cutoff = now_ms.saturating_sub(win_ms);

    let filtered: Vec<&DnsTransaction> = transactions
        .iter()
        .filter(|tx| tx.timestamp_ms >= cutoff)
        .filter(|tx| match dns_server_filter {
            Some(s) if !s.trim().is_empty() && s != "all" => tx.dns_server == s.trim(),
            _ => true,
        })
        .filter(|tx| match query_type_filter {
            Some(qt) if !qt.trim().is_empty() && qt != "all" => {
                tx.query_type.eq_ignore_ascii_case(qt.trim())
            }
            _ => true,
        })
        .collect();

    let mut rtts: Vec<f64> = filtered
        .iter()
        .filter_map(|tx| tx.response_time_ms)
        .filter(|v| v.is_finite() && *v >= 0.0)
        .collect();
    rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

    let sample_count = rtts.len() as u64;
    let avg_ms = if rtts.is_empty() {
        None
    } else {
        Some(round2(rtts.iter().sum::<f64>() / rtts.len() as f64))
    };
    let median_ms = median_sorted(&rtts);
    let min_ms = rtts.first().copied().map(round2);
    let max_ms = rtts.last().copied().map(round2);
    let p95_ms = percentile_sorted(&rtts, 0.95);
    let slow_queries_count = rtts
        .iter()
        .filter(|&&v| v >= SLOW_QUERY_THRESHOLD_MS)
        .count() as u64;
    let timeout_count = filtered
        .iter()
        .filter(|tx| tx.status == DnsTransactionStatus::Timeout)
        .count() as u64;

    // Breakdown by DNS server
    let mut by_server: HashMap<String, (u64, Vec<f64>, u64)> = HashMap::new();
    for tx in &filtered {
        let entry = by_server
            .entry(tx.dns_server.clone())
            .or_insert_with(|| (0, Vec::new(), 0));
        entry.0 += 1;
        if let Some(rtt) = tx.response_time_ms {
            if rtt.is_finite() && rtt >= 0.0 {
                entry.1.push(rtt);
            }
        }
        if matches!(
            tx.response_code.as_deref(),
            Some("NXDOMAIN") | Some("SERVFAIL") | Some("REFUSED") | Some("FORMERR")
        ) {
            entry.2 += 1;
        }
    }

    let mut server_latency_breakdown: Vec<DnsServerLatency> = by_server
        .into_iter()
        .map(|(server, (qcount, mut srtts, fcount))| {
            srtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            let s_avg = if srtts.is_empty() {
                None
            } else {
                Some(round2(srtts.iter().sum::<f64>() / srtts.len() as f64))
            };
            DnsServerLatency {
                server,
                query_count: qcount,
                avg_ms: s_avg,
                p95_ms: percentile_sorted(&srtts, 0.95),
                failure_count: fcount,
            }
        })
        .collect();
    server_latency_breakdown.sort_by(|a, b| b.query_count.cmp(&a.query_count));

    // Bucket time series into 24 intervals across the selected window
    let buckets_count: u64 = 24;
    let bucket_span = (win_ms / buckets_count).max(1_000);
    let mut bucket_map: HashMap<u64, (Vec<f64>, u64, u64, u64)> = HashMap::new();

    for tx in &filtered {
        let b_idx = tx.timestamp_ms / bucket_span;
        let e = bucket_map
            .entry(b_idx)
            .or_insert_with(|| (Vec::new(), 0, 0, 0));
        e.1 += 1;
        if let Some(rtt) = tx.response_time_ms {
            if rtt.is_finite() && rtt >= 0.0 {
                e.0.push(rtt);
            }
        }
        if tx.status == DnsTransactionStatus::Timeout {
            e.3 += 1;
        } else if matches!(
            tx.response_code.as_deref(),
            Some("SERVFAIL") | Some("REFUSED") | Some("FORMERR") | Some("NXDOMAIN")
        ) {
            e.2 += 1;
        }
    }

    let end_bucket = now_ms / bucket_span;
    let start_bucket = end_bucket.saturating_sub(buckets_count - 1);
    let mut series = Vec::with_capacity(buckets_count as usize);

    for b_idx in start_bucket..=end_bucket {
        let ts = b_idx * bucket_span;
        let time_label = format_time_label(ts, win_ms > 24 * 60 * 60_000);
        if let Some((mut brtts, qcount, fcount, tcount)) = bucket_map.remove(&b_idx) {
            brtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            let b_avg = if brtts.is_empty() {
                None
            } else {
                Some(round2(brtts.iter().sum::<f64>() / brtts.len() as f64))
            };
            series.push(DnsResponseTimePoint {
                timestamp_ms: ts,
                time_label,
                avg_response_time_ms: b_avg,
                p95_response_time_ms: percentile_sorted(&brtts, 0.95),
                query_count: qcount,
                failure_count: fcount,
                timeout_count: tcount,
            });
        } else {
            series.push(DnsResponseTimePoint {
                timestamp_ms: ts,
                time_label,
                avg_response_time_ms: None,
                p95_response_time_ms: None,
                query_count: 0,
                failure_count: 0,
                timeout_count: 0,
            });
        }
    }

    DnsPerformanceMetrics {
        window: window.to_string(),
        sample_count,
        avg_ms,
        median_ms,
        min_ms,
        max_ms,
        p95_ms,
        slow_queries_count,
        slow_threshold_ms: SLOW_QUERY_THRESHOLD_MS,
        timeout_count,
        server_latency_breakdown,
        series,
        disclaimer:
            "Wire response time reflects DNS packet query-to-response round-trip time measured monotonically on correlated packets. It excludes OS stub/browser cache hits or full application connection latency."
                .to_string(),
    }
}

fn format_time_label(ts_ms: u64, include_date: bool) -> String {
    use chrono::{DateTime, Local};
    let secs = (ts_ms / 1000) as i64;
    let nanos = ((ts_ms % 1000) * 1_000_000) as u32;
    if let Some(utc) = DateTime::from_timestamp(secs, nanos) {
        let local: DateTime<Local> = utc.into();
        if include_date {
            local.format("%m-%d %H:%M").to_string()
        } else {
            local.format("%H:%M:%S").to_string()
        }
    } else {
        ts_ms.to_string()
    }
}
