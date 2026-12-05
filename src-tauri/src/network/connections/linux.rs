use crate::models::NetworkInterface;
use crate::network::models::RawSocketEntry;
use std::ffi::CStr;
use std::fs;
use std::net::IpAddr;

pub fn normalize_linux_state(protocol: &str, raw_state: &str) -> String {
    if protocol.starts_with("UDP") {
        if raw_state == "ESTABLISHED" {
            return "UDP_CONNECTED".to_string();
        }
        return "STATELESS".to_string();
    }

    match raw_state {
        "SYN_RECV" | "SYN_RCVD" => "SYN_RECEIVED".to_string(),
        "FIN_WAIT1" => "FIN_WAIT_1".to_string(),
        "FIN_WAIT2" => "FIN_WAIT_2".to_string(),
        "CLOSE" | "DELETE_TCB" => "CLOSED".to_string(),
        other => other.to_string(),
    }
}

pub fn resolve_linux_interface(
    sock: &RawSocketEntry,
    interfaces: &[NetworkInterface],
) -> Option<String> {
    if let Some(if_idx) = sock.interface_index {
        if if_idx > 0 {
            let mut buf = [0u8; 64];
            let ptr = unsafe {
                libc::if_indextoname(if_idx, buf.as_mut_ptr() as *mut libc::c_char)
            };
            if !ptr.is_null() {
                let name = unsafe { CStr::from_ptr(ptr) }
                    .to_string_lossy()
                    .trim()
                    .to_string();
                if !name.is_empty() {
                    return Some(name);
                }
            }
        }
    }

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
            .or_else(|| Some("lo".to_string()));
    }

    None
}

pub fn linux_connection_notes(
    unreadable_process_count: usize,
    per_connection_bytes_supported: bool,
) -> Vec<String> {
    let mut notes = Vec::new();
    notes.push(
        "Enumerating IPv4/IPv6 TCP and UDP sockets via /proc/net/{tcp,tcp6,udp,udp6} and /proc/<pid>/fd socket inode attribution."
            .to_string(),
    );
    if per_connection_bytes_supported {
        notes.push(
            "Per-connection TCP byte counters come from Linux Netlink SOCK_DIAG (tcp_info). Kernel packet counters per socket are not exposed without eBPF."
                .to_string(),
        );
    } else {
        notes.push(
            "Per-connection traffic counters are unavailable in this kernel environment; byte and packet fields remain N/A."
                .to_string(),
        );
    }
    notes.push(
        "UDP sockets are connectionless/stateless endpoints (labeled STATELESS or UDP_CONNECTED) and never reported as TCP ESTABLISHED."
            .to_string(),
    );

    if let Ok(ns_link) = fs::read_link("/proc/self/ns/net") {
        notes.push(format!(
            "Network namespace scope: {} (isolated container namespaces are only visible when running inside that namespace).",
            ns_link.to_string_lossy()
        ));
    }

    if unreadable_process_count > 0 {
        notes.push(format!(
            "{} processes owned by other users denied /proc/<pid>/fd inspection; grant CAP_DAC_READ_SEARCH/CAP_SYS_PTRACE for complete PID ownership.",
            unreadable_process_count
        ));
    }

    notes.push(
        "Connection events and timestamps represent polling-observed snapshots rather than an exhaustive kernel audit log; sub-interval ephemeral sockets may close between samples."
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
