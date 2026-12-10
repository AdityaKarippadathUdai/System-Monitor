use super::collector::{compute_coverage, AnalyticsInputBundle};
use super::models::{EndpointAnalyticsEntry, NetworkEndpointAnalytics, PortDistributionItem};
use super::protocols::service_hint_for_port;
use crate::network::connections::is_active_connection_state;
use std::collections::{BTreeSet, HashMap};
use std::net::IpAddr;

pub fn build_endpoint_analytics(bundle: &AnalyticsInputBundle) -> NetworkEndpointAnalytics {
    let w = &bundle.window;

    struct EndpointAcc {
        resolved_domain: Option<String>,
        ip_classification: String,
        active_connections: usize,
        historical_events: usize,
        protocols: BTreeSet<String>,
        ports: BTreeSet<u16>,
        apps: BTreeSet<String>,
        packet_bytes: Option<u64>,
        packet_count: Option<u64>,
        dns_queries: u64,
        alert_count: usize,
        first_seen_ms: Option<u64>,
        last_seen_ms: Option<u64>,
        active: bool,
    }

    let mut map: HashMap<String, EndpointAcc> = HashMap::new();
    let mut port_counts: HashMap<(u16, String), (usize, Option<u64>, Option<u64>)> = HashMap::new();

    // Seed from security monitored endpoints (has reverse DNS & DNS associations)
    for ep in &bundle.security_endpoints {
        if ep.ip_address.is_empty() || ep.ip_address == "*" || ep.ip_address == "0.0.0.0" {
            continue;
        }
        let acc = map.entry(ep.ip_address.clone()).or_insert_with(|| EndpointAcc {
            resolved_domain: ep.observed_dns_names.first().cloned().or_else(|| {
                if ep.reverse_dns_label.is_empty() || ep.reverse_dns_label == ep.ip_address {
                    None
                } else {
                    Some(ep.reverse_dns_label.clone())
                }
            }),
            ip_classification: classify_ip(&ep.ip_address),
            active_connections: 0,
            historical_events: ep.connection_count as usize,
            protocols: BTreeSet::new(),
            ports: BTreeSet::new(),
            apps: BTreeSet::new(),
            packet_bytes: None,
            packet_count: None,
            dns_queries: ep.observed_dns_names.len() as u64,
            alert_count: ep.related_alert_ids.len(),
            first_seen_ms: Some(ep.first_seen_ms),
            last_seen_ms: Some(ep.last_seen_ms),
            active: ep.active_now,
        });
        for p in &ep.protocols_observed {
            acc.protocols.insert(p.to_ascii_uppercase());
        }
        for port in &ep.ports_observed {
            acc.ports.insert(*port);
        }
        for app in &ep.process_names {
            acc.apps.insert(app.clone());
        }
    }

    // Active OS socket connections
    for c in &bundle.connections {
        let ip = c.remote_address.trim();
        if ip.is_empty() || ip == "*" || ip == "0.0.0.0" || ip == "::" {
            continue;
        }
        let is_act = is_active_connection_state(&c.state);
        let acc = map.entry(ip.to_string()).or_insert_with(|| EndpointAcc {
            resolved_domain: None,
            ip_classification: classify_ip(ip),
            active_connections: 0,
            historical_events: 0,
            protocols: BTreeSet::new(),
            ports: BTreeSet::new(),
            apps: BTreeSet::new(),
            packet_bytes: None,
            packet_count: None,
            dns_queries: 0,
            alert_count: 0,
            first_seen_ms: Some(c.first_seen_ms),
            last_seen_ms: Some(c.last_seen_ms),
            active: is_act,
        });
        if is_act {
            acc.active_connections += 1;
            acc.active = true;
        }
        acc.protocols.insert(c.protocol.to_ascii_uppercase());
        if let Some(rp) = c.remote_port {
            if rp > 0 {
                acc.ports.insert(rp);
                let e = port_counts
                    .entry((rp, c.protocol.to_ascii_uppercase()))
                    .or_insert((0, None, None));
                e.0 += 1;
            }
        }
        if !c.process_name.is_empty() {
            acc.apps.insert(c.process_name.clone());
        }
        acc.first_seen_ms = Some(
            acc.first_seen_ms
                .map(|t| t.min(c.first_seen_ms))
                .unwrap_or(c.first_seen_ms),
        );
        acc.last_seen_ms = Some(
            acc.last_seen_ms
                .map(|t| t.max(c.last_seen_ms))
                .unwrap_or(c.last_seen_ms),
        );
    }

    // Connection events within window
    for ev in &bundle.connection_events {
        if ev.timestamp_ms < w.start_ms || ev.timestamp_ms > w.end_ms {
            continue;
        }
        let ip = ev.remote_address.trim();
        if ip.is_empty() || ip == "*" || ip == "0.0.0.0" || ip == "::" {
            continue;
        }
        let acc = map.entry(ip.to_string()).or_insert_with(|| EndpointAcc {
            resolved_domain: None,
            ip_classification: classify_ip(ip),
            active_connections: 0,
            historical_events: 0,
            protocols: BTreeSet::new(),
            ports: BTreeSet::new(),
            apps: BTreeSet::new(),
            packet_bytes: None,
            packet_count: None,
            dns_queries: 0,
            alert_count: 0,
            first_seen_ms: Some(ev.timestamp_ms),
            last_seen_ms: Some(ev.timestamp_ms),
            active: false,
        });
        acc.historical_events += 1;
        acc.protocols.insert(ev.protocol.to_ascii_uppercase());
        if let Some(rp) = ev.remote_port {
            if rp > 0 {
                acc.ports.insert(rp);
            }
        }
        if !ev.process_name.is_empty() {
            acc.apps.insert(ev.process_name.clone());
        }
        acc.last_seen_ms = Some(
            acc.last_seen_ms
                .map(|t| t.max(ev.timestamp_ms))
                .unwrap_or(ev.timestamp_ms),
        );
    }

    // Correlate resolved DNS IPs
    for q in &bundle.dns_queries {
        if q.timestamp_ms < w.start_ms || q.timestamp_ms > w.end_ms {
            continue;
        }
        for ip in &q.resolved_ips {
            if let Some(acc) = map.get_mut(ip) {
                if acc.resolved_domain.is_none() && !q.domain.is_empty() {
                    acc.resolved_domain = Some(q.domain.clone());
                }
                acc.dns_queries = acc.dns_queries.saturating_add(1);
            }
        }
    }

    // Correlate active security alerts
    for alert in &bundle.security_alerts {
        if let Some(ip) = alert.primary_evidence.remote_address.as_deref() {
            if let Some(acc) = map.get_mut(ip) {
                acc.alert_count += 1;
            }
        }
    }

    // Packet capture bytes ONLY when actual packets exist
    for pkt in &bundle.packet_recent {
        if pkt.timestamp_ms < w.start_ms || pkt.timestamp_ms > w.end_ms {
            continue;
        }
        for addr in [&pkt.source_address, &pkt.destination_address] {
            let trimmed = addr.trim();
            if trimmed.is_empty() || trimmed == "*" {
                continue;
            }
            if let Some(acc) = map.get_mut(trimmed) {
                acc.packet_bytes = Some(acc.packet_bytes.unwrap_or(0) + pkt.captured_length as u64);
                acc.packet_count = Some(acc.packet_count.unwrap_or(0) + 1);
            }
        }
    }

    let mut endpoints: Vec<EndpointAnalyticsEntry> = map
        .into_iter()
        .map(|(ip, acc)| EndpointAnalyticsEntry {
            remote_ip: ip,
            resolved_domain: acc.resolved_domain,
            ip_classification: acc.ip_classification,
            active_connections: acc.active_connections,
            historical_events: acc.historical_events,
            protocols: acc.protocols.into_iter().collect(),
            remote_ports: acc.ports.into_iter().collect(),
            associated_apps: acc.apps.into_iter().collect(),
            packet_bytes_observed: acc.packet_bytes,
            packet_count_observed: acc.packet_count,
            dns_queries_observed: acc.dns_queries,
            alert_count: acc.alert_count,
            first_seen_ms: acc.first_seen_ms,
            last_seen_ms: acc.last_seen_ms,
            active: acc.active,
        })
        .collect();

    endpoints.sort_by(|a, b| {
        b.active_connections
            .cmp(&a.active_connections)
            .then_with(|| {
                b.packet_bytes_observed
                    .unwrap_or(0)
                    .cmp(&a.packet_bytes_observed.unwrap_or(0))
            })
            .then_with(|| b.historical_events.cmp(&a.historical_events))
    });

    let active_endpoints_count = endpoints.iter().filter(|e| e.active).count();
    let public_endpoints_count = endpoints
        .iter()
        .filter(|e| e.ip_classification == "public")
        .count();
    let private_endpoints_count = endpoints
        .iter()
        .filter(|e| e.ip_classification == "private" || e.ip_classification == "loopback")
        .count();
    let endpoints_with_alerts = endpoints.iter().filter(|e| e.alert_count > 0).count();

    let mut top_ports: Vec<PortDistributionItem> = port_counts
        .into_iter()
        .map(|((port, protocol), (conns, pkts, bytes))| PortDistributionItem {
            port,
            service_hint: service_hint_for_port(port, &protocol)
                .map(|(s, _)| s.to_string())
                .unwrap_or_else(|| format!("Port {}", port)),
            protocol,
            connection_count: conns,
            packet_count: pkts,
            byte_count: bytes,
        })
        .collect();
    top_ports.sort_by(|a, b| b.connection_count.cmp(&a.connection_count));
    top_ports.truncate(15);

    let total_unique = endpoints.len();
    endpoints.truncate(200);

    NetworkEndpointAnalytics {
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        total_unique_endpoints: total_unique,
        active_endpoints_count,
        public_endpoints_count,
        private_endpoints_count,
        endpoints_with_alerts,
        byte_measurement_note: if bundle.packet_recent.is_empty() {
            "OS socket tables provide connection and process associations without per-remote-IP byte counters; packet bytes are null until Live Packet Capture or a PCAP file provides packet-level counts.".to_string()
        } else {
            "Packet byte totals reflect only frames retained in Live Packet Monitor during this window.".to_string()
        },
        endpoints,
        top_ports,
        coverage: compute_coverage(bundle, 0),
    }
}

pub fn classify_ip(raw: &str) -> String {
    let clean = raw.split('%').next().unwrap_or(raw).trim();
    match clean.parse::<IpAddr>() {
        Ok(IpAddr::V4(v4)) => {
            if v4.is_loopback() {
                "loopback".to_string()
            } else if v4.is_private() {
                "private".to_string()
            } else if v4.is_link_local() {
                "link_local".to_string()
            } else if v4.is_multicast() {
                "multicast".to_string()
            } else if v4.is_unspecified() {
                "unspecified".to_string()
            } else {
                "public".to_string()
            }
        }
        Ok(IpAddr::V6(v6)) => {
            if v6.is_loopback() {
                "loopback".to_string()
            } else if v6.is_multicast() {
                "multicast".to_string()
            } else if v6.is_unspecified() {
                "unspecified".to_string()
            } else {
                let seg0 = v6.segments()[0];
                if (seg0 & 0xfe00) == 0xfc00 {
                    "private".to_string()
                } else if (seg0 & 0xffc0) == 0xfe80 {
                    "link_local".to_string()
                } else {
                    "public".to_string()
                }
            }
        }
        Err(_) => "unknown".to_string(),
    }
}
