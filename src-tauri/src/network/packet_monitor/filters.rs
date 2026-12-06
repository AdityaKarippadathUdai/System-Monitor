use super::models::{PacketDirection, PacketFilter, PacketMetadata, PacketProtocol};
use std::net::IpAddr;

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BpfValidationResult {
    pub valid: bool,
    pub normalized: String,
    pub error: Option<String>,
}

/// Validates user-entered BPF syntax cleanly before passing it to libpcap/Npcap
/// so malformed parentheses, quotes, unknown operators, or oversized expressions
/// fail fast with helpful feedback.
pub fn validate_bpf_expression(raw: &str) -> BpfValidationResult {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return BpfValidationResult {
            valid: true,
            normalized: String::new(),
            error: None,
        };
    }

    if trimmed.len() > 512 {
        return BpfValidationResult {
            valid: false,
            normalized: trimmed.to_string(),
            error: Some("Capture filter exceeds maximum length of 512 characters.".to_string()),
        };
    }

    if trimmed.chars().any(|c| c.is_control() || matches!(c, ';' | '`' | '$')) {
        return BpfValidationResult {
            valid: false,
            normalized: trimmed.to_string(),
            error: Some("Capture filter contains unsupported control or shell characters.".to_string()),
        };
    }

    // Check balanced parentheses
    let mut depth = 0i32;
    for ch in trimmed.chars() {
        match ch {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth < 0 {
                    return BpfValidationResult {
                        valid: false,
                        normalized: trimmed.to_string(),
                        error: Some("Unmatched closing parenthesis ')' in BPF filter.".to_string()),
                    };
                }
            }
            _ => {}
        }
    }
    if depth != 0 {
        return BpfValidationResult {
            valid: false,
            normalized: trimmed.to_string(),
            error: Some("Unclosed opening parenthesis '(' in BPF filter.".to_string()),
        };
    }

    // Tokenize and perform structural validation on common BPF primitives
    let spaced = trimmed.replace('(', " ( ").replace(')', " ) ");
    let tokens: Vec<&str> = spaced.split_whitespace().collect();
    if tokens.is_empty() {
        return BpfValidationResult {
            valid: true,
            normalized: String::new(),
            error: None,
        };
    }

    if matches!(tokens.first().copied(), Some("and" | "&&" | "or" | "||")) {
        return BpfValidationResult {
            valid: false,
            normalized: trimmed.to_string(),
            error: Some("BPF expression cannot begin with a binary logical operator.".to_string()),
        };
    }
    if matches!(tokens.last().copied(), Some("and" | "&&" | "or" | "||" | "not" | "!")) {
        return BpfValidationResult {
            valid: false,
            normalized: trimmed.to_string(),
            error: Some("BPF expression ends abruptly after an operator.".to_string()),
        };
    }

    let mut i = 0usize;
    while i < tokens.len() {
        let tok = tokens[i].to_ascii_lowercase();
        match tok.as_str() {
            "port" | "src" | "dst" | "host" | "net" | "portrange" | "vlan" | "ether" | "proto" => {
                if tok == "src" || tok == "dst" {
                    // May be followed by "host", "net", "port", "or dst", etc.
                    if i + 1 >= tokens.len() {
                        return BpfValidationResult {
                            valid: false,
                            normalized: trimmed.to_string(),
                            error: Some(format!("Expected qualifier or value after '{}'.", tokens[i])),
                        };
                    }
                } else if i + 1 >= tokens.len() || matches!(tokens[i + 1], "and" | "or" | "&&" | "||" | ")") {
                    return BpfValidationResult {
                        valid: false,
                        normalized: trimmed.to_string(),
                        error: Some(format!("Missing value after BPF keyword '{}'.", tokens[i])),
                    };
                } else if tok == "port" {
                    let p_str = tokens[i + 1];
                    if p_str.parse::<u16>().is_err() {
                        return BpfValidationResult {
                            valid: false,
                            normalized: trimmed.to_string(),
                            error: Some(format!("Invalid port number '{}' in BPF filter.", p_str)),
                        };
                    }
                    i += 1;
                } else if tok == "host" {
                    let h = tokens[i + 1];
                    if h.parse::<IpAddr>().is_err() && !is_hostname_like(h) {
                        return BpfValidationResult {
                            valid: false,
                            normalized: trimmed.to_string(),
                            error: Some(format!("Invalid host address '{}' in BPF filter.", h)),
                        };
                    }
                    i += 1;
                } else if tok == "net" {
                    let net_str = tokens[i + 1];
                    if !is_valid_cidr_or_net(net_str) {
                        return BpfValidationResult {
                            valid: false,
                            normalized: trimmed.to_string(),
                            error: Some(format!("Invalid network/CIDR '{}' in BPF filter (expected e.g. 192.168.1.0/24).", net_str)),
                        };
                    }
                    i += 1;
                }
            }
            "tcp" | "udp" | "icmp" | "icmp6" | "arp" | "ip" | "ip6" | "rarp" | "broadcast"
            | "multicast" | "inbound" | "outbound" | "and" | "&&" | "or" | "||" | "not" | "!"
            | "(" | ")" | "less" | "greater" => {}
            other => {
                // Allow IP/port/protocol comparison operators like tcp[13] or port 80
                if other.starts_with("tcp[") || other.starts_with("ip[") || other.parse::<u16>().is_ok() {
                    // allowed
                } else if !other.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | ':' | '/' | '-' | '[' | ']')) {
                    return BpfValidationResult {
                        valid: false,
                        normalized: trimmed.to_string(),
                        error: Some(format!("Unexpected token '{}' in BPF filter.", tokens[i])),
                    };
                }
            }
        }
        i += 1;
    }

    BpfValidationResult {
        valid: true,
        normalized: trimmed.to_string(),
        error: None,
    }
}

fn is_hostname_like(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 253
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-'))
}

fn is_valid_cidr_or_net(s: &str) -> bool {
    if let Some((ip_part, prefix_part)) = s.split_once('/') {
        if let Ok(ip) = ip_part.parse::<IpAddr>() {
            if let Ok(prefix) = prefix_part.parse::<u8>() {
                return match ip {
                    IpAddr::V4(_) => prefix <= 32,
                    IpAddr::V6(_) => prefix <= 128,
                };
            }
        }
        false
    } else {
        s.parse::<IpAddr>().is_ok()
    }
}

pub fn matches_display_filter(pkt: &PacketMetadata, filter: &PacketFilter) -> bool {
    if let Some(proto_f) = filter.protocol.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let pf = proto_f.to_ascii_uppercase();
        if pf != "ALL" {
            let label_upper = pkt.protocol_label.to_ascii_uppercase();
            let proto_str = pkt.protocol.as_str();
            let hint_upper = pkt
                .protocol_hint
                .as_deref()
                .unwrap_or("")
                .to_ascii_uppercase();

            let matched = match pf.as_str() {
                "TCP" => pkt.transport_layer.as_deref() == Some("TCP") || proto_str == "TCP",
                "UDP" => pkt.transport_layer.as_deref() == Some("UDP") || proto_str == "UDP",
                "ICMP" => proto_str == "ICMP",
                "ICMPV6" => proto_str == "ICMPV6",
                "ARP" => proto_str == "ARP",
                "DNS" => proto_str == "DNS" || label_upper == "MDNS",
                "HTTP" => proto_str == "HTTP",
                "HTTPS" => proto_str == "TLS" || hint_upper.contains("HTTPS"),
                "TLS" => proto_str == "TLS",
                "OTHER" => matches!(
                    pkt.protocol,
                    PacketProtocol::Other | PacketProtocol::Ethernet | PacketProtocol::Ipv4 | PacketProtocol::Ipv6
                ),
                other => proto_str == other || label_upper == other,
            };
            if !matched {
                return false;
            }
        }
    }

    if let Some(dir_f) = filter.direction.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let df = dir_f.to_ascii_lowercase();
        if df != "all" {
            let matched = match df.as_str() {
                "incoming" => pkt.direction == PacketDirection::Incoming,
                "outgoing" => pkt.direction == PacketDirection::Outgoing,
                "unknown" => pkt.direction == PacketDirection::Unknown,
                _ => true,
            };
            if !matched {
                return false;
            }
        }
    }

    if let Some(af) = filter.address_family.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let af_up = af.to_ascii_uppercase();
        if af_up != "ALL" {
            let pkt_af = pkt.address_family.as_deref().unwrap_or("").to_ascii_uppercase();
            if pkt_af != af_up {
                return false;
            }
        }
    }

    if let Some(src_ip) = filter.source_ip.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !pkt.source_address.to_ascii_lowercase().contains(&src_ip.to_ascii_lowercase()) {
            return false;
        }
    }

    if let Some(dst_ip) = filter.destination_ip.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !pkt.destination_address.to_ascii_lowercase().contains(&dst_ip.to_ascii_lowercase()) {
            return false;
        }
    }

    if let Some(sp) = filter.source_port {
        if pkt.source_port != Some(sp) {
            return false;
        }
    }

    if let Some(dp) = filter.destination_port {
        if pkt.destination_port != Some(dp) {
            return false;
        }
    }

    if let Some(search) = filter.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let q = search.to_ascii_lowercase();
        let sport_str = pkt.source_port.map(|p| p.to_string()).unwrap_or_default();
        let dport_str = pkt.destination_port.map(|p| p.to_string()).unwrap_or_default();
        let matches = pkt.source_address.to_ascii_lowercase().contains(&q)
            || pkt.destination_address.to_ascii_lowercase().contains(&q)
            || pkt.protocol_label.to_ascii_lowercase().contains(&q)
            || pkt.info.to_ascii_lowercase().contains(&q)
            || sport_str.contains(&q)
            || dport_str.contains(&q);
        if !matches {
            return false;
        }
    }

    true
}
