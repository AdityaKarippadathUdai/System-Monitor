use super::collector::{compute_coverage, format_time_label, percentile, AnalyticsInputBundle};
use super::models::{
    DnsQueryTypeBreakdownItem, DnsResponseCodeBreakdownItem, DnsServerBreakdownItem,
    DnsTimeSeriesPoint, DnsTopDomainAnalytics, NetworkDnsAnalytics,
};
use crate::network::dns::models::{DnsMonitoringState, DnsTransactionStatus, DnsTransport};
use std::collections::{BTreeMap, HashMap};

pub fn build_dns_analytics(bundle: &AnalyticsInputBundle) -> NetworkDnsAnalytics {
    let w = &bundle.window;
    let span_ms = w.end_ms.saturating_sub(w.start_ms);

    let in_win: Vec<_> = bundle
        .dns_queries
        .iter()
        .filter(|q| q.timestamp_ms >= w.start_ms && q.timestamp_ms <= w.end_ms)
        .collect();

    let total_queries = in_win.len() as u64;
    let mut answered = 0u64;
    let mut nxdomain = 0u64;
    let mut servfail = 0u64;
    let mut timeout = 0u64;
    let mut encrypted_count = 0u64;
    let mut plain_count = 0u64;
    let mut rtts: Vec<f64> = Vec::new();

    struct DomAcc {
        count: u64,
        nxdomain: u64,
        failure: u64,
        timeout: u64,
        rtt_sum: f64,
        rtt_cnt: u64,
        last_seen: u64,
    }
    let mut dom_map: HashMap<String, DomAcc> = HashMap::new();
    let mut qtype_map: HashMap<String, u64> = HashMap::new();
    let mut rcode_map: HashMap<String, u64> = HashMap::new();
    struct SrvAcc {
        count: u64,
        rtt_sum: f64,
        rtt_cnt: u64,
        failure: u64,
        timeout: u64,
    }
    let mut srv_map: HashMap<String, SrvAcc> = HashMap::new();

    let bucket_ms: u64 = if span_ms <= 65 * 60_000 {
        60_000
    } else if span_ms <= 26 * 3600 * 1000 {
        15 * 60_000
    } else {
        3600 * 1000
    };
    struct BucketAcc {
        total: u64,
        answered: u64,
        nxdomain: u64,
        servfail: u64,
        timeout: u64,
        rtts: Vec<f64>,
    }
    let mut buckets: BTreeMap<u64, BucketAcc> = BTreeMap::new();

    for q in &in_win {
        let is_timeout = matches!(q.status, DnsTransactionStatus::Timeout);
        let rcode = q
            .response_code
            .as_deref()
            .map(|r| r.to_ascii_uppercase())
            .unwrap_or_else(|| {
                if is_timeout {
                    "TIMEOUT".to_string()
                } else {
                    "PENDING".to_string()
                }
            });

        if is_timeout {
            timeout += 1;
        } else if rcode == "NXDOMAIN" {
            nxdomain += 1;
            answered += 1;
        } else if rcode == "SERVFAIL" {
            servfail += 1;
            answered += 1;
        } else if matches!(q.status, DnsTransactionStatus::Completed) {
            answered += 1;
        }

        if matches!(
            q.transport,
            DnsTransport::DoH | DnsTransport::DoT | DnsTransport::DoQ
        ) {
            encrypted_count += 1;
        } else if matches!(q.transport, DnsTransport::Udp | DnsTransport::Tcp) {
            plain_count += 1;
        }

        if let Some(rtt) = q.response_time_ms {
            rtts.push(rtt);
        }

        let dom = dom_map.entry(q.domain.clone()).or_insert(DomAcc {
            count: 0,
            nxdomain: 0,
            failure: 0,
            timeout: 0,
            rtt_sum: 0.0,
            rtt_cnt: 0,
            last_seen: q.timestamp_ms,
        });
        dom.count += 1;
        dom.last_seen = dom.last_seen.max(q.timestamp_ms);
        if rcode == "NXDOMAIN" {
            dom.nxdomain += 1;
        }
        if rcode == "SERVFAIL" || rcode == "REFUSED" {
            dom.failure += 1;
        }
        if is_timeout {
            dom.timeout += 1;
        }
        if let Some(rtt) = q.response_time_ms {
            dom.rtt_sum += rtt;
            dom.rtt_cnt += 1;
        }

        *qtype_map.entry(q.query_type.clone()).or_insert(0) += 1;
        *rcode_map.entry(rcode.clone()).or_insert(0) += 1;

        let srv = srv_map.entry(q.dns_server.clone()).or_insert(SrvAcc {
            count: 0,
            rtt_sum: 0.0,
            rtt_cnt: 0,
            failure: 0,
            timeout: 0,
        });
        srv.count += 1;
        if rcode == "SERVFAIL" || rcode == "REFUSED" {
            srv.failure += 1;
        }
        if is_timeout {
            srv.timeout += 1;
        }
        if let Some(rtt) = q.response_time_ms {
            srv.rtt_sum += rtt;
            srv.rtt_cnt += 1;
        }

        let b_ts = (q.timestamp_ms / bucket_ms) * bucket_ms;
        let b = buckets.entry(b_ts).or_insert(BucketAcc {
            total: 0,
            answered: 0,
            nxdomain: 0,
            servfail: 0,
            timeout: 0,
            rtts: Vec::new(),
        });
        b.total += 1;
        if is_timeout {
            b.timeout += 1;
        } else if rcode == "NXDOMAIN" {
            b.nxdomain += 1;
            b.answered += 1;
        } else if rcode == "SERVFAIL" {
            b.servfail += 1;
            b.answered += 1;
        } else if matches!(q.status, DnsTransactionStatus::Completed) {
            b.answered += 1;
        }
        if let Some(rtt) = q.response_time_ms {
            b.rtts.push(rtt);
        }
    }

    rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let latency_min_ms = rtts.first().copied();
    let latency_max_ms = rtts.last().copied();
    let latency_average_ms = if !rtts.is_empty() {
        Some((rtts.iter().sum::<f64>() / rtts.len() as f64 * 100.0).round() / 100.0)
    } else {
        None
    };
    let latency_median_ms = percentile(&rtts, 0.5);
    let latency_p95_ms = percentile(&rtts, 0.95);

    let mut top_domains: Vec<DnsTopDomainAnalytics> = dom_map
        .into_iter()
        .map(|(domain, acc)| DnsTopDomainAnalytics {
            domain,
            query_count: acc.count,
            nxdomain_count: acc.nxdomain,
            failure_count: acc.failure,
            timeout_count: acc.timeout,
            avg_latency_ms: if acc.rtt_cnt > 0 {
                Some(((acc.rtt_sum / acc.rtt_cnt as f64) * 100.0).round() / 100.0)
            } else {
                None
            },
            last_seen_ms: acc.last_seen,
        })
        .collect();
    top_domains.sort_by(|a, b| b.query_count.cmp(&a.query_count));
    top_domains.truncate(25);

    let total_f = total_queries.max(1) as f64;
    let mut query_type_breakdown: Vec<DnsQueryTypeBreakdownItem> = qtype_map
        .into_iter()
        .map(|(query_type, count)| DnsQueryTypeBreakdownItem {
            query_type,
            count,
            share_percent: ((count as f64 / total_f) * 1000.0).round() as f32 / 10.0,
        })
        .collect();
    query_type_breakdown.sort_by(|a, b| b.count.cmp(&a.count));

    let mut response_code_breakdown: Vec<DnsResponseCodeBreakdownItem> = rcode_map
        .into_iter()
        .map(|(response_code, count)| DnsResponseCodeBreakdownItem {
            response_code,
            count,
            share_percent: ((count as f64 / total_f) * 1000.0).round() as f32 / 10.0,
        })
        .collect();
    response_code_breakdown.sort_by(|a, b| b.count.cmp(&a.count));

    let mut server_breakdown: Vec<DnsServerBreakdownItem> = srv_map
        .into_iter()
        .map(|(server, acc)| DnsServerBreakdownItem {
            server,
            query_count: acc.count,
            avg_latency_ms: if acc.rtt_cnt > 0 {
                Some(((acc.rtt_sum / acc.rtt_cnt as f64) * 100.0).round() / 100.0)
            } else {
                None
            },
            failure_count: acc.failure,
            timeout_count: acc.timeout,
        })
        .collect();
    server_breakdown.sort_by(|a, b| b.query_count.cmp(&a.query_count));

    let timeline: Vec<DnsTimeSeriesPoint> = buckets
        .into_iter()
        .map(|(ts, mut b)| {
            b.rtts
                .sort_by(|x, y| x.partial_cmp(y).unwrap_or(std::cmp::Ordering::Equal));
            DnsTimeSeriesPoint {
                timestamp_ms: ts,
                label: format_time_label(ts, span_ms),
                total_queries: b.total,
                answered_count: b.answered,
                nxdomain_count: b.nxdomain,
                servfail_count: b.servfail,
                timeout_count: b.timeout,
                median_latency_ms: percentile(&b.rtts, 0.5),
            }
        })
        .collect();

    let capture_status = match bundle.dns_status.state {
        DnsMonitoringState::Running => "running".to_string(),
        DnsMonitoringState::Disabled => "disabled".to_string(),
        DnsMonitoringState::PermissionRequired => "permission_required".to_string(),
        DnsMonitoringState::DriverUnavailable => "driver_unavailable".to_string(),
        DnsMonitoringState::Failed => "failed".to_string(),
    };

    NetworkDnsAnalytics {
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        monitoring_active: bundle.dns_status.enabled,
        capture_status,
        total_queries,
        answered_count: answered,
        nxdomain_count: nxdomain,
        servfail_count: servfail,
        timeout_count: timeout,
        timeout_rate_percent: if total_queries > 0 {
            Some(((timeout as f64 / total_queries as f64) * 1000.0).round() / 10.0)
        } else {
            None
        },
        server_failure_rate_percent: if total_queries > 0 {
            Some(((servfail as f64 / total_queries as f64) * 1000.0).round() / 10.0)
        } else {
            None
        },
        nxdomain_rate_percent: if total_queries > 0 {
            Some(((nxdomain as f64 / total_queries as f64) * 1000.0).round() / 10.0)
        } else {
            None
        },
        latency_min_ms,
        latency_median_ms,
        latency_average_ms,
        latency_p95_ms,
        latency_max_ms,
        encrypted_transport_count: encrypted_count,
        plain_dns_count: plain_count,
        top_domains,
        query_type_breakdown,
        response_code_breakdown,
        server_breakdown,
        timeline,
        limitations_note:
            "Timeouts represent unmatched local queries within the timeout window and are reported separately from authoritative SERVFAIL/NXDOMAIN responses. Encrypted DoH/DoT/DoQ payloads are not decrypted."
                .to_string(),
        coverage: compute_coverage(bundle, 0),
    }
}
