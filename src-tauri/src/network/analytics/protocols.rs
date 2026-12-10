use super::collector::{compute_coverage, AnalyticsInputBundle};
use super::models::{
    EncryptedVsPlaintextBreakdown, NetworkProtocolStatistics, PortDistributionItem,
    ProtocolShareItem,
};
use crate::network::dns::models::DnsTransport;
use std::collections::HashMap;

pub fn build_protocol_analytics(bundle: &AnalyticsInputBundle) -> NetworkProtocolStatistics {
    let w = &bundle.window;
    let total_sockets = bundle.connections.len();
    let total_packets = bundle.packet_stats.total_packets;

    let mut transport_map: HashMap<String, (usize, Option<u64>, Option<u64>, &'static str)> =
        HashMap::new();

    for c in &bundle.connections {
        let key = normalize_transport(&c.protocol);
        let entry = transport_map
            .entry(key)
            .or_insert((0, None, None, "os_sockets"));
        entry.0 += 1;
    }

    if total_packets > 0 {
        if bundle.packet_stats.tcp_packets > 0 {
            let e = transport_map
                .entry("TCP".to_string())
                .or_insert((0, Some(0), None, "packet_capture"));
            e.1 = Some(e.1.unwrap_or(0) + bundle.packet_stats.tcp_packets);
            e.3 = "packet_capture";
        }
        if bundle.packet_stats.udp_packets > 0 {
            let e = transport_map
                .entry("UDP".to_string())
                .or_insert((0, Some(0), None, "packet_capture"));
            e.1 = Some(e.1.unwrap_or(0) + bundle.packet_stats.udp_packets);
            e.3 = "packet_capture";
        }
        if bundle.packet_stats.icmp_packets > 0 {
            let e = transport_map
                .entry("ICMP".to_string())
                .or_insert((0, Some(0), None, "packet_capture"));
            e.1 = Some(e.1.unwrap_or(0) + bundle.packet_stats.icmp_packets);
            e.3 = "packet_capture";
        }
        if bundle.packet_stats.other_packets > 0 {
            let e = transport_map
                .entry("OTHER".to_string())
                .or_insert((0, Some(0), None, "packet_capture"));
            e.1 = Some(e.1.unwrap_or(0) + bundle.packet_stats.other_packets);
            e.3 = "packet_capture";
        }
    }

    let denom = if total_sockets > 0 {
        total_sockets as f64
    } else if total_packets > 0 {
        total_packets as f64
    } else {
        1.0
    };

    let mut transport_breakdown: Vec<ProtocolShareItem> = transport_map
        .into_iter()
        .map(|(proto, (conns, pkts, bytes, src))| {
            let basis = if total_sockets > 0 {
                conns as f64
            } else {
                pkts.unwrap_or(0) as f64
            };
            ProtocolShareItem {
                protocol: proto.clone(),
                layer: "transport".to_string(),
                source: src.to_string(),
                connection_count: conns,
                packet_count: pkts,
                byte_count: bytes,
                share_percent: ((basis / denom) * 1000.0).round() as f32 / 10.0,
                encrypted: None,
                notes: if src == "os_sockets" {
                    "Derived from active OS socket table".to_string()
                } else {
                    "Combined OS sockets and captured packet counts (separate layers)".to_string()
                },
            }
        })
        .collect();
    transport_breakdown.sort_by(|a, b| {
        b.connection_count
            .cmp(&a.connection_count)
            .then_with(|| b.packet_count.unwrap_or(0).cmp(&a.packet_count.unwrap_or(0)))
    });

    // Application / port-hint & packet header breakdown
    let mut app_map: HashMap<String, (usize, u64, u64, Option<bool>, &'static str, String)> =
        HashMap::new();

    for pkt in &bundle.packet_recent {
        if pkt.timestamp_ms < w.start_ms || pkt.timestamp_ms > w.end_ms {
            continue;
        }
        let label = pkt.protocol_label.to_ascii_uppercase();
        if matches!(label.as_str(), "DNS" | "MDNS" | "HTTP" | "TLS" | "ARP") {
            let enc = match label.as_str() {
                "TLS" => Some(true),
                "DNS" | "MDNS" | "HTTP" => Some(false),
                _ => None,
            };
            let entry = app_map.entry(label.clone()).or_insert((
                0,
                0,
                0,
                enc,
                "packet_capture",
                format!("Observable {} protocol header", label),
            ));
            entry.1 += 1;
            entry.2 += pkt.captured_length as u64;
        }
    }

    for q in &bundle.dns_queries {
        if q.timestamp_ms < w.start_ms || q.timestamp_ms > w.end_ms {
            continue;
        }
        let (key, enc) = match q.transport {
            DnsTransport::DoH => ("DNS over HTTPS (DoH)", Some(true)),
            DnsTransport::DoT => ("DNS over TLS (DoT)", Some(true)),
            DnsTransport::DoQ => ("DNS over QUIC (DoQ)", Some(true)),
            _ => ("DNS (UDP/TCP)", Some(false)),
        };
        let e = app_map.entry(key.to_string()).or_insert((
            0,
            0,
            0,
            enc,
            "dns_monitor",
            "Observed by DNS Monitor".to_string(),
        ));
        e.0 += 1;
    }

    // Well-known port hints from OS connections when deep packet payload is unavailable
    for c in &bundle.connections {
        let port = c.remote_port.unwrap_or(c.local_port);
        if let Some((svc, enc)) = service_hint_for_port(port, &c.protocol) {
            let e = app_map.entry(svc.to_string()).or_insert((
                0,
                0,
                0,
                enc,
                "os_sockets",
                format!("Port {} service hint from OS socket table", port),
            ));
            e.0 += 1;
        }
    }

    let app_total: f64 = app_map
        .values()
        .map(|(conns, pkts, _, _, _, _)| (*conns as u64).max(*pkts) as f64)
        .sum::<f64>()
        .max(1.0);

    let mut application_breakdown: Vec<ProtocolShareItem> = app_map
        .into_iter()
        .map(|(proto, (conns, pkts, bytes, enc, src, notes))| {
            let weight = (conns as u64).max(pkts) as f64;
            ProtocolShareItem {
                protocol: proto,
                layer: "application".to_string(),
                source: src.to_string(),
                connection_count: conns,
                packet_count: if pkts > 0 { Some(pkts) } else { None },
                byte_count: if bytes > 0 { Some(bytes) } else { None },
                share_percent: ((weight / app_total) * 1000.0).round() as f32 / 10.0,
                encrypted: enc,
                notes,
            }
        })
        .collect();
    application_breakdown.sort_by(|a, b| {
        (b.connection_count as u64)
            .max(b.packet_count.unwrap_or(0))
            .cmp(&(a.connection_count as u64).max(a.packet_count.unwrap_or(0)))
    });

    // Top ports from OS sockets & packets
    let mut port_map: HashMap<(u16, String), (usize, Option<u64>, Option<u64>)> = HashMap::new();
    for c in &bundle.connections {
        let p = c.remote_port.unwrap_or(c.local_port);
        if p == 0 {
            continue;
        }
        let e = port_map
            .entry((p, normalize_transport(&c.protocol)))
            .or_insert((0, None, None));
        e.0 += 1;
    }
    for pkt in &bundle.packet_recent {
        if pkt.timestamp_ms < w.start_ms || pkt.timestamp_ms > w.end_ms {
            continue;
        }
        let p = pkt.destination_port.or(pkt.source_port).unwrap_or(0);
        if p == 0 {
            continue;
        }
        let proto = pkt
            .transport_layer
            .clone()
            .unwrap_or_else(|| pkt.protocol_label.clone());
        let e = port_map.entry((p, proto)).or_insert((0, Some(0), Some(0)));
        e.1 = Some(e.1.unwrap_or(0) + 1);
        e.2 = Some(e.2.unwrap_or(0) + pkt.captured_length as u64);
    }

    let mut top_ports: Vec<PortDistributionItem> = port_map
        .into_iter()
        .map(|((port, proto), (conns, pkts, bytes))| PortDistributionItem {
            port,
            service_hint: service_hint_for_port(port, &proto)
                .map(|(s, _)| s.to_string())
                .unwrap_or_else(|| format!("Port {}", port)),
            protocol: proto,
            connection_count: conns,
            packet_count: pkts,
            byte_count: bytes,
        })
        .collect();
    top_ports.sort_by(|a, b| {
        b.connection_count
            .cmp(&a.connection_count)
            .then_with(|| b.packet_count.unwrap_or(0).cmp(&a.packet_count.unwrap_or(0)))
    });
    top_ports.truncate(15);

    // Encrypted vs Plaintext Header Breakdown (strictly factual)
    let mut enc_pkts = 0u64;
    let mut plain_pkts = 0u64;
    let mut unclass_pkts = 0u64;
    for pkt in &bundle.packet_recent {
        let lbl = pkt.protocol_label.to_ascii_uppercase();
        if lbl == "TLS" {
            enc_pkts += 1;
        } else if matches!(lbl.as_str(), "DNS" | "MDNS" | "HTTP" | "ARP") {
            plain_pkts += 1;
        } else {
            unclass_pkts += 1;
        }
    }
    let pkt_sum = enc_pkts + plain_pkts + unclass_pkts;
    let encrypted_vs_plaintext = EncryptedVsPlaintextBreakdown {
        available: pkt_sum > 0,
        source: if pkt_sum > 0 {
            "packet_capture_headers".to_string()
        } else {
            "unavailable".to_string()
        },
        encrypted_packets: enc_pkts,
        plaintext_header_packets: plain_pkts,
        unclassified_packets: unclass_pkts,
        encrypted_percent: if pkt_sum > 0 {
            Some(((enc_pkts as f64 / pkt_sum as f64) * 1000.0).round() as f32 / 10.0)
        } else {
            None
        },
        note: if pkt_sum > 0 {
            "Based strictly on observable TLS record headers vs plaintext DNS/HTTP/ARP headers in retained live packets. Payloads are never decrypted.".to_string()
        } else {
            "Start Live Packet Monitor or load a PCAP file to classify encrypted TLS records vs plaintext protocol headers.".to_string()
        },
    };

    NetworkProtocolStatistics {
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        socket_based_available: total_sockets > 0,
        packet_based_available: total_packets > 0,
        total_active_sockets: total_sockets,
        total_captured_packets: total_packets,
        transport_breakdown,
        application_breakdown,
        top_ports,
        encrypted_vs_plaintext,
        methodology_note: "Transport counts reflect OS socket records and retained packet capture metadata independently; uncaptured connections do not fabricate packet counts or byte totals.".to_string(),
        coverage: compute_coverage(bundle, 0),
    }
}

fn normalize_transport(raw: &str) -> String {
    let up = raw.trim().to_ascii_uppercase();
    if up.starts_with("TCP") {
        "TCP".to_string()
    } else if up.starts_with("UDP") {
        "UDP".to_string()
    } else if up.contains("ICMP6") || up.contains("ICMPV6") {
        "ICMPv6".to_string()
    } else if up.contains("ICMP") {
        "ICMP".to_string()
    } else if up.is_empty() {
        "UNKNOWN".to_string()
    } else {
        up
    }
}

pub fn service_hint_for_port(port: u16, proto: &str) -> Option<(&'static str, Option<bool>)> {
    let up = proto.to_ascii_uppercase();
    match port {
        443 => Some((
            if up.starts_with("UDP") {
                "HTTPS / QUIC (443)"
            } else {
                "HTTPS / TLS (443)"
            },
            Some(true),
        )),
        80 => Some(("HTTP (80)", Some(false))),
        53 => Some(("DNS (53)", Some(false))),
        853 => Some(("DNS over TLS / QUIC (853)", Some(true))),
        5353 => Some(("mDNS (5353)", Some(false))),
        22 => Some(("SSH (22)", Some(true))),
        123 => Some(("NTP (123)", Some(false))),
        67 | 68 => Some(("DHCP (67/68)", Some(false))),
        993 => Some(("IMAPS (993)", Some(true))),
        465 | 587 => Some(("SMTP TLS (465/587)", Some(true))),
        3389 => Some(("RDP (3389)", Some(true))),
        _ => None,
    }
}
