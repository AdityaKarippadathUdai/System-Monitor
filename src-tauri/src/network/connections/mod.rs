#[cfg(target_os = "linux")]
pub mod linux;
#[cfg(target_os = "windows")]
pub mod windows;

use super::models::RawSocketEntry;
use crate::models::NetworkInterface;

#[allow(dead_code)]
pub fn make_socket_key(sock: &RawSocketEntry) -> String {
    if let Some(inode) = sock.inode {
        format!("{}:{}:{}", sock.protocol, sock.pid.unwrap_or(0), inode)
    } else {
        format!(
            "{}:{}:{}:{}:{}:{}",
            sock.protocol,
            sock.pid.unwrap_or(0),
            sock.local_address,
            sock.local_port,
            sock.remote_address,
            sock.remote_port.unwrap_or(0)
        )
    }
}

pub fn is_active_connection_state(state: &str) -> bool {
    matches!(
        state,
        "ESTABLISHED"
            | "SYN_SENT"
            | "SYN_RECEIVED"
            | "SYN_RECV"
            | "SYN_RCVD"
            | "FIN_WAIT_1"
            | "FIN_WAIT1"
            | "FIN_WAIT_2"
            | "FIN_WAIT2"
            | "CLOSE_WAIT"
            | "ACTIVE"
    )
}

pub fn is_listening_state(state: &str) -> bool {
    matches!(state, "LISTEN")
}

pub fn infer_address_family(protocol: &str, local_addr: &str, remote_addr: &str) -> String {
    if protocol.ends_with('6') || local_addr.contains(':') || remote_addr.contains(':') {
        "IPv6".to_string()
    } else {
        "IPv4".to_string()
    }
}

pub fn normalize_connection_state(protocol: &str, raw_state: &str) -> String {
    #[cfg(target_os = "linux")]
    {
        linux::normalize_linux_state(protocol, raw_state)
    }
    #[cfg(target_os = "windows")]
    {
        windows::normalize_windows_state(protocol, raw_state)
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        if protocol.starts_with("UDP") {
            "STATELESS".to_string()
        } else {
            match raw_state {
                "SYN_RECV" | "SYN_RCVD" => "SYN_RECEIVED".to_string(),
                "FIN_WAIT1" => "FIN_WAIT_1".to_string(),
                "FIN_WAIT2" => "FIN_WAIT_2".to_string(),
                "CLOSE" | "DELETE_TCB" => "CLOSED".to_string(),
                other => other.to_string(),
            }
        }
    }
}

pub fn resolve_socket_interface(
    sock: &RawSocketEntry,
    interfaces: &[NetworkInterface],
) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        linux::resolve_linux_interface(sock, interfaces)
    }
    #[cfg(target_os = "windows")]
    {
        windows::resolve_windows_interface(sock, interfaces)
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        let _ = (sock, interfaces);
        None
    }
}

pub fn platform_connection_notes(
    is_elevated: bool,
    unreadable_process_count: usize,
    per_connection_bytes_supported: bool,
) -> Vec<String> {
    #[cfg(target_os = "linux")]
    {
        let _ = is_elevated;
        linux::linux_connection_notes(unreadable_process_count, per_connection_bytes_supported)
    }
    #[cfg(target_os = "windows")]
    {
        let _ = unreadable_process_count;
        windows::windows_connection_notes(is_elevated, per_connection_bytes_supported)
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        let _ = (
            is_elevated,
            unreadable_process_count,
            per_connection_bytes_supported,
        );
        vec![
            "Connection inspection is optimized for Linux and Windows targets.".to_string(),
            "Connection events represent polling-observed snapshots rather than an exhaustive OS audit."
                .to_string(),
        ]
    }
}
