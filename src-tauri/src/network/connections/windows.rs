use crate::models::NetworkInterface;
use crate::network::models::RawSocketEntry;
use std::net::IpAddr;

pub fn normalize_windows_state(protocol: &str, raw_state: &str) -> String {
    if protocol.starts_with("UDP") {
        return "STATELESS".to_string();
    }

    match raw_state {
        "SYN_RCVD" | "SYN_RECV" => "SYN_RECEIVED".to_string(),
        "FIN_WAIT1" => "FIN_WAIT_1".to_string(),
        "FIN_WAIT2" => "FIN_WAIT_2".to_string(),
        "DELETE_TCB" | "CLOSE" => "CLOSED".to_string(),
        other => other.to_string(),
    }
}

pub fn resolve_windows_interface(
    sock: &RawSocketEntry,
    interfaces: &[NetworkInterface],
) -> Option<String> {
    if sock.local_address == "0.0.0.0" || sock.local_address == "::" || sock.local_address == "*" {
        return None;
    }

    if let Some(found) = interfaces.iter().find(|iface| {
        iface.ip4.as_deref() == Some(sock.local_address.as_str())
            || iface.ip6.as_deref() == Some(sock.local_address.as_str())
    }) {
        return Some(found.name.clone());
    }

    if is_loopback_addr(&sock.local_address) {
        return interfaces
            .iter()
            .find(|i| i.r#type == "loopback")
            .map(|i| i.name.clone())
            .or_else(|| Some("Loopback".to_string()));
    }

    None
}

pub fn windows_connection_notes(is_elevated: bool, per_connection_bytes_supported: bool) -> Vec<String> {
    let mut notes = Vec::new();
    notes.push(
        "Enumerating IPv4/IPv6 TCP and UDP tables via Windows IP Helper (GetExtendedTcpTable / GetExtendedUdpTable)."
            .to_string(),
    );
    if per_connection_bytes_supported {
        notes.push(
            "Established TCP connection byte counters are measured via Windows TCP EStats. Per-socket packet counts require an ETW kernel trace session."
                .to_string(),
        );
    } else if !is_elevated {
        notes.push(
            "Windows TCP EStats per-connection traffic counters require Administrator privileges; connection ownership and states remain active."
                .to_string(),
        );
    } else {
        notes.push(
            "Per-connection traffic counters appear when established TCP streams expose TCP EStats."
                .to_string(),
        );
    }
    notes.push(
        "UDP endpoints are stateless sockets (labeled STATELESS) and do not participate in TCP connection state transitions."
            .to_string(),
    );
    notes.push(
        "Connection events and timestamps represent polling-observed snapshots rather than an exhaustive ETW audit; very short-lived connections may close between intervals."
            .to_string(),
    );
    notes
}

fn is_loopback_addr(ip_str: &str) -> bool {
    if let Ok(ip) = ip_str.parse::<IpAddr>() {
        return ip.is_loopback();
    }
    ip_str == "127.0.0.1" || ip_str == "::1"
}
