use super::models::HostnameSource;
use super::neighbor_table::is_authorized_local_ipv4;
use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};
use std::process::Command;
use std::time::Duration;

#[derive(Debug, Clone, Default)]
pub struct HostnameResolutionResult {
    pub primary_name: Option<String>,
    pub source: HostnameSource,
    pub reverse_dns: Option<String>,
    pub mdns_name: Option<String>,
    pub netbios_name: Option<String>,
}

pub struct HostHintCaches {
    pub ip_to_host: HashMap<String, String>,
    pub mac_to_host: HashMap<String, String>,
}

impl HostHintCaches {
    pub fn collect() -> Self {
        #[cfg(target_os = "linux")]
        {
            let (ip_to_host, mac_to_host) = super::linux::read_linux_host_and_dhcp_hints();
            Self {
                ip_to_host,
                mac_to_host,
            }
        }
        #[cfg(target_os = "windows")]
        {
            let ip_to_host = super::windows::read_windows_hosts_hints();
            Self {
                ip_to_host,
                mac_to_host: HashMap::new(),
            }
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        {
            Self {
                ip_to_host: HashMap::new(),
                mac_to_host: HashMap::new(),
            }
        }
    }
}

pub fn resolve_device_names(
    ip: &str,
    mac: Option<&str>,
    hints: &HostHintCaches,
) -> HostnameResolutionResult {
    let mut result = HostnameResolutionResult::default();

    let Ok(v4) = ip.parse::<Ipv4Addr>() else {
        return result;
    };
    if !is_authorized_local_ipv4(v4) {
        return result;
    }

    // 1. OS hosts / local DHCP leases
    let dhcp_hint = hints
        .ip_to_host
        .get(ip)
        .cloned()
        .or_else(|| mac.and_then(|m| hints.mac_to_host.get(m).cloned()));

    // 2. Reverse DNS via OS resolver (getent hosts on Linux, ping -a / nslookup fallback avoided, pure OS resolver)
    let rdns = resolve_reverse_dns(ip);
    result.reverse_dns = rdns.clone();

    // 3. mDNS (.local) via avahi-resolve on Linux when installed
    let mdns = resolve_mdns(ip);
    result.mdns_name = mdns.clone();

    // 4. NetBIOS NBSTAT (UDP 137 node status query, pure Rust, zero shell)
    let nbns = query_netbios_name(v4);
    result.netbios_name = nbns.clone();

    // Pick best primary resolved hostname with explicit source
    if let Some(name) = mdns {
        result.primary_name = Some(name);
        result.source = HostnameSource::Mdns;
    } else if let Some(name) = nbns {
        result.primary_name = Some(name);
        result.source = HostnameSource::Netbios;
    } else if let Some(name) = rdns {
        result.primary_name = Some(name);
        result.source = HostnameSource::ReverseDns;
    } else if let Some(name) = dhcp_hint {
        result.primary_name = Some(name);
        result.source = HostnameSource::Dhcp;
    }

    result
}

fn resolve_reverse_dns(ip: &str) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        if let Ok(out) = Command::new("getent").args(["hosts", ip]).output() {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                if let Some(host) = text
                    .split_whitespace()
                    .nth(1)
                    .map(|s| s.trim().trim_end_matches('.'))
                {
                    if !host.is_empty() && host != ip {
                        return Some(host.to_string());
                    }
                }
            }
        }
        None
    }
    #[cfg(target_os = "windows")]
    {
        // Use PowerShell-free non-interactive nslookup PTR lookup only for local IPs with short timeout
        use std::os::windows::process::CommandExt;
        let mut cmd = Command::new("nslookup");
        cmd.creation_flags(0x08000000);
        cmd.args(["-timeout=1", "-retry=1", ip]);
        if let Ok(out) = cmd.output() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let lower = line.to_ascii_lowercase();
                if lower.starts_with("name:") {
                    let host = line[5..].trim().trim_end_matches('.');
                    if !host.is_empty() && host != ip {
                        return Some(host.to_string());
                    }
                }
            }
        }
        None
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        let _ = ip;
        None
    }
}

fn resolve_mdns(ip: &str) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        if let Ok(out) = Command::new("avahi-resolve").args(["-a", ip]).output() {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                if let Some(host) = text
                    .split_whitespace()
                    .nth(1)
                    .map(|s| s.trim().trim_end_matches('.'))
                {
                    if !host.is_empty() && host != ip {
                        return Some(host.to_string());
                    }
                }
            }
        }
        None
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = ip;
        None
    }
}

/// Sends a standard RFC 1002 NetBIOS Node Status (NBSTAT) UDP request to port 137.
pub fn query_netbios_name(target: Ipv4Addr) -> Option<String> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    let _ = sock.set_read_timeout(Some(Duration::from_millis(180)));
    let _ = sock.set_write_timeout(Some(Duration::from_millis(120)));

    // Transaction ID (2) + Flags (2) + Questions=1 (2) + Ans/Auth/Add=0 (6)
    // Encoded wildcard '*' NBSTAT name (34 bytes) + Type NBSTAT (0x0021) + Class IN (0x0001)
    let mut pkt = vec![
        0x13, 0x37, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x20, b'C', b'K',
    ];
    pkt.extend(std::iter::repeat(b'A').take(30));
    pkt.extend_from_slice(&[0x00, 0x00, 0x21, 0x00, 0x01]);

    sock.send_to(&pkt, SocketAddr::from((target, 137))).ok()?;
    let mut buf = [0u8; 512];
    let (len, _) = sock.recv_from(&mut buf).ok()?;
    parse_nbstat_response(&buf[..len])
}

pub fn parse_nbstat_response(pkt: &[u8]) -> Option<String> {
    // Minimal header 12 bytes + encoded name (~34 bytes) + type/class/ttl/rdlen (10 bytes) + num_names (1 byte)
    if pkt.len() < 58 {
        return None;
    }
    // Walk answer name from byte 12
    let mut idx = 12usize;
    while idx < pkt.len() {
        let label_len = pkt[idx];
        if label_len == 0 {
            idx += 1;
            break;
        }
        if (label_len & 0xC0) == 0xC0 {
            idx += 2;
            break;
        }
        idx += 1 + label_len as usize;
    }
    // Skip Type(2) + Class(2) + TTL(4) + RDLength(2) = 10 bytes
    idx += 10;
    if idx >= pkt.len() {
        return None;
    }
    let num_names = pkt[idx] as usize;
    idx += 1;
    for _ in 0..num_names.min(16) {
        if idx + 18 > pkt.len() {
            break;
        }
        let raw_name = &pkt[idx..idx + 15];
        let suffix = pkt[idx + 15];
        let flags = u16::from_be_bytes([pkt[idx + 16], pkt[idx + 17]]);
        idx += 18;
        let is_group = (flags & 0x8000) != 0;
        // Unique workstation/file-server name (0x00 or 0x20)
        if !is_group && (suffix == 0x00 || suffix == 0x20) {
            let name = String::from_utf8_lossy(raw_name).trim().to_string();
            if !name.is_empty() {
                return Some(name);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_nbstat_payload() {
        let mut buf = vec![0u8; 12];
        buf.extend_from_slice(&[0xC0, 0x0C]); // compressed name pointer
        buf.extend_from_slice(&[0u8; 10]); // type/class/ttl/rdlen
        buf.push(1); // 1 name
        buf.extend_from_slice(b"WORKSTATION    "); // 15 bytes
        buf.push(0x00); // workstation suffix
        buf.extend_from_slice(&[0x04, 0x00]); // unique active flags
        assert_eq!(parse_nbstat_response(&buf).as_deref(), Some("WORKSTATION"));
    }
}
