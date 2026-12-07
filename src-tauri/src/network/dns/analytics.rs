use super::models::{
    DnsDomainAnalytics, DnsDomainCount, DnsDomainDetails, DnsObservationSource, DnsQueryFilter,
    DnsTldCount, DnsTransaction, DnsTransactionStatus, DnsTypeCount,
};
use super::parser::extract_tld;
use super::performance::{round2, window_duration_ms};
use std::collections::{HashMap, HashSet};

pub fn filter_transactions(
    transactions: &[DnsTransaction],
    filter: &DnsQueryFilter,
    now_ms: u64,
) -> Vec<DnsTransaction> {
    let cutoff = filter
        .time_range
        .as_deref()
        .filter(|r| !r.is_empty() && *r != "all")
        .map(|r| now_ms.saturating_sub(window_duration_ms(r)));

    let search_lower = filter
        .search
        .as_deref()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty());

    let mut out: Vec<DnsTransaction> = transactions
        .iter()
        .filter(|tx| {
            if let Some(c) = cutoff {
                if tx.timestamp_ms < c {
                    return false;
                }
            }
            if let Some(ref needle) = search_lower {
                let dom = tx.domain.to_ascii_lowercase();
                let tld = tx.tld.to_ascii_lowercase();
                let ans = tx.answer_summary.to_ascii_lowercase();
                if !dom.contains(needle) && !tld.contains(needle) && !ans.contains(needle) {
                    return false;
                }
            }
            if let Some(ref qt) = filter.query_type {
                if !qt.is_empty() && qt != "all" && !tx.query_type.eq_ignore_ascii_case(qt) {
                    return false;
                }
            }
            if let Some(ref st) = filter.status {
                if !st.is_empty() && st != "all" {
                    let matched = match st.to_ascii_lowercase().as_str() {
                        "successful" | "noerror" => tx.response_code.as_deref() == Some("NOERROR"),
                        "nxdomain" => tx.response_code.as_deref() == Some("NXDOMAIN"),
                        "servfail" => tx.response_code.as_deref() == Some("SERVFAIL"),
                        "refused" => tx.response_code.as_deref() == Some("REFUSED"),
                        "timeout" => tx.status == DnsTransactionStatus::Timeout,
                        "pending" => tx.status == DnsTransactionStatus::Pending,
                        "truncated" => tx.truncated,
                        "other" => {
                            tx.status == DnsTransactionStatus::Completed
                                && !matches!(
                                    tx.response_code.as_deref(),
                                    Some("NOERROR")
                                        | Some("NXDOMAIN")
                                        | Some("SERVFAIL")
                                        | Some("REFUSED")
                                )
                        }
                        _ => true,
                    };
                    if !matched {
                        return false;
                    }
                }
            }
            if let Some(ref tr) = filter.transport {
                if !tr.is_empty()
                    && tr != "all"
                    && !tx.transport.as_str().eq_ignore_ascii_case(tr)
                {
                    return false;
                }
            }
            if let Some(ref srv) = filter.dns_server {
                if !srv.is_empty() && srv != "all" && !tx.dns_server.contains(srv.trim()) {
                    return false;
                }
            }
            if let Some(ref cip) = filter.client_ip {
                if !cip.is_empty() && cip != "all" {
                    let matches_cip = tx
                        .client_ip
                        .as_deref()
                        .map(|c| c.contains(cip.trim()))
                        .unwrap_or(false);
                    if !matches_cip {
                        return false;
                    }
                }
            }
            if let Some(min_ms) = filter.min_response_ms {
                match tx.response_time_ms {
                    Some(rtt) if rtt >= min_ms => {}
                    _ => return false,
                }
            }
            if let Some(max_ms) = filter.max_response_ms {
                match tx.response_time_ms {
                    Some(rtt) if rtt <= max_ms => {}
                    _ => return false,
                }
            }
            true
        })
        .cloned()
        .collect();

    // Newest first
    out.sort_by(|a, b| b.timestamp_ms.cmp(&a.timestamp_ms).then(b.id.cmp(&a.id)));
    if let Some(lim) = filter.limit {
        if lim > 0 && out.len() > lim {
            out.truncate(lim);
        }
    }
    out
}

pub fn compute_domain_analytics(
    transactions: &[DnsTransaction],
    window: &str,
    now_ms: u64,
) -> DnsDomainAnalytics {
    let win_ms = window_duration_ms(window);
    let cutoff = now_ms.saturating_sub(win_ms);

    let scoped: Vec<&DnsTransaction> = transactions
        .iter()
        .filter(|tx| tx.timestamp_ms >= cutoff)
        .collect();

    struct DomainAcc {
        count: u64,
        success: u64,
        failure: u64,
        nxdomain: u64,
        timeout: u64,
        rtt_sum: f64,
        rtt_count: u64,
        last_seen: u64,
        qtypes: HashSet<String>,
    }

    let mut dom_map: HashMap<String, DomainAcc> = HashMap::new();
    let mut tld_map: HashMap<String, u64> = HashMap::new();

    for tx in &scoped {
        *tld_map.entry(tx.tld.clone()).or_insert(0) += 1;
        let e = dom_map.entry(tx.domain.clone()).or_insert_with(|| DomainAcc {
            count: 0,
            success: 0,
            failure: 0,
            nxdomain: 0,
            timeout: 0,
            rtt_sum: 0.0,
            rtt_count: 0,
            last_seen: 0,
            qtypes: HashSet::new(),
        });
        e.count += 1;
        e.last_seen = e.last_seen.max(tx.timestamp_ms);
        e.qtypes.insert(tx.query_type.clone());

        if tx.status == DnsTransactionStatus::Timeout {
            e.timeout += 1;
        } else if let Some(ref rc) = tx.response_code {
            if rc == "NOERROR" {
                e.success += 1;
            } else {
                e.failure += 1;
                if rc == "NXDOMAIN" {
                    e.nxdomain += 1;
                }
            }
        }

        if let Some(rtt) = tx.response_time_ms {
            if rtt.is_finite() && rtt >= 0.0 {
                e.rtt_sum += rtt;
                e.rtt_count += 1;
            }
        }
    }

    let total_queries = scoped.len() as u64;
    let unique_domains = dom_map.len() as u64;

    let mut all_domains: Vec<DnsDomainCount> = dom_map
        .into_iter()
        .map(|(domain, acc)| {
            let mut qtypes: Vec<String> = acc.qtypes.into_iter().collect();
            qtypes.sort();
            DnsDomainCount {
                domain,
                count: acc.count,
                success_count: acc.success,
                failure_count: acc.failure,
                nxdomain_count: acc.nxdomain,
                timeout_count: acc.timeout,
                avg_response_time_ms: if acc.rtt_count > 0 {
                    Some(round2(acc.rtt_sum / acc.rtt_count as f64))
                } else {
                    None
                },
                last_seen_ms: acc.last_seen,
                query_types: qtypes,
            }
        })
        .collect();

    all_domains.sort_by(|a, b| b.count.cmp(&a.count).then(a.domain.cmp(&b.domain)));
    let top_domains = all_domains.iter().take(25).cloned().collect();

    let mut nxdomain_domains: Vec<DnsDomainCount> = all_domains
        .iter()
        .filter(|d| d.nxdomain_count > 0)
        .cloned()
        .collect();
    nxdomain_domains.sort_by(|a, b| b.nxdomain_count.cmp(&a.nxdomain_count));
    nxdomain_domains.truncate(15);

    let mut slow_domains: Vec<DnsDomainCount> = all_domains
        .iter()
        .filter(|d| d.avg_response_time_ms.unwrap_or(0.0) > 0.0)
        .cloned()
        .collect();
    slow_domains.sort_by(|a, b| {
        b.avg_response_time_ms
            .unwrap_or(0.0)
            .partial_cmp(&a.avg_response_time_ms.unwrap_or(0.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    slow_domains.truncate(15);

    let mut failing_domains: Vec<DnsDomainCount> = all_domains
        .iter()
        .filter(|d| d.failure_count > 0 || d.timeout_count > 0)
        .cloned()
        .collect();
    failing_domains.sort_by(|a, b| {
        (b.failure_count + b.timeout_count).cmp(&(a.failure_count + a.timeout_count))
    });
    failing_domains.truncate(15);

    let denom = total_queries.max(1) as f64;
    let mut top_tlds: Vec<DnsTldCount> = tld_map
        .into_iter()
        .map(|(tld, count)| DnsTldCount {
            tld,
            count,
            percent: round2((count as f64 / denom) * 100.0),
        })
        .collect();
    top_tlds.sort_by(|a, b| b.count.cmp(&a.count));
    top_tlds.truncate(15);

    DnsDomainAnalytics {
        window: window.to_string(),
        total_queries,
        unique_domains,
        top_domains,
        top_tlds,
        nxdomain_domains,
        slow_domains,
        failing_domains,
        notice:
            "Counts reflect observed plaintext DNS lookups in the selected window. High frequency or NXDOMAIN responses alone do not imply malicious activity."
                .to_string(),
    }
}

pub fn compute_domain_details(transactions: &[DnsTransaction], domain: &str) -> DnsDomainDetails {
    let target = domain.trim().trim_end_matches('.');
    let matching: Vec<DnsTransaction> = transactions
        .iter()
        .filter(|tx| tx.domain.trim_end_matches('.').eq_ignore_ascii_case(target))
        .cloned()
        .collect();

    if matching.is_empty() {
        return DnsDomainDetails {
            domain: domain.to_string(),
            tld: extract_tld(domain),
            total_queries: 0,
            query_types: Vec::new(),
            first_seen_ms: 0,
            last_seen_ms: 0,
            success_count: 0,
            failure_count: 0,
            timeout_count: 0,
            avg_response_time_ms: None,
            dns_servers_used: Vec::new(),
            resolved_ips: Vec::new(),
            recent_transactions: Vec::new(),
            observation_note:
                "No DNS queries for this domain exist in the current retained window."
                    .to_string(),
        };
    }

    let mut qtype_counts: HashMap<String, u64> = HashMap::new();
    let mut first_seen = u64::MAX;
    let mut last_seen = 0u64;
    let mut success_count = 0u64;
    let mut failure_count = 0u64;
    let mut timeout_count = 0u64;
    let mut rtt_sum = 0.0f64;
    let mut rtt_count = 0u64;
    let mut servers_used: Vec<String> = Vec::new();
    let mut resolved_ips: Vec<String> = Vec::new();

    for tx in &matching {
        *qtype_counts.entry(tx.query_type.clone()).or_insert(0) += 1;
        first_seen = first_seen.min(tx.timestamp_ms);
        last_seen = last_seen.max(tx.timestamp_ms);

        if tx.status == DnsTransactionStatus::Timeout {
            timeout_count += 1;
        } else if let Some(ref rc) = tx.response_code {
            if rc == "NOERROR" {
                success_count += 1;
            } else {
                failure_count += 1;
            }
        }

        if let Some(rtt) = tx.response_time_ms {
            if rtt.is_finite() && rtt >= 0.0 {
                rtt_sum += rtt;
                rtt_count += 1;
            }
        }
        if !servers_used.contains(&tx.dns_server) {
            servers_used.push(tx.dns_server.clone());
        }
        for ip in &tx.resolved_ips {
            if !resolved_ips.contains(ip) {
                resolved_ips.push(ip.clone());
            }
        }
    }

    let total = matching.len() as u64;
    let denom = total.max(1) as f64;
    let mut query_types: Vec<DnsTypeCount> = qtype_counts
        .into_iter()
        .map(|(query_type, count)| DnsTypeCount {
            query_type,
            count,
            percent: round2((count as f64 / denom) * 100.0),
        })
        .collect();
    query_types.sort_by(|a, b| b.count.cmp(&a.count));

    let mut recent = matching;
    recent.sort_by(|a, b| b.timestamp_ms.cmp(&a.timestamp_ms));
    recent.truncate(50);

    let source_label = recent
        .first()
        .map(|t| match t.observation_source {
            DnsObservationSource::PacketCapture => "packet capture",
            DnsObservationSource::DiagnosticProbe => "diagnostic probe",
            _ => "OS telemetry",
        })
        .unwrap_or("packet capture");

    DnsDomainDetails {
        domain: target.to_string(),
        tld: extract_tld(target),
        total_queries: total,
        query_types,
        first_seen_ms: first_seen,
        last_seen_ms: last_seen,
        success_count,
        failure_count,
        timeout_count,
        avg_response_time_ms: if rtt_count > 0 {
            Some(round2(rtt_sum / rtt_count as f64))
        } else {
            None
        },
        dns_servers_used: servers_used,
        resolved_ips,
        recent_transactions: recent,
        observation_note: format!(
            "Aggregated strictly from observed {} entries in memory and retained local history.",
            source_label
        ),
    }
}
