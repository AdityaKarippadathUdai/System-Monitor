use super::models::{DeviceService, TcpPortState};
use super::neighbor_table::is_authorized_local_ipv4;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub fn validate_authorized_local_target(ip_str: &str) -> Result<IpAddr, String> {
    let ip: IpAddr = ip_str
        .trim()
        .parse()
        .map_err(|_| "Target is not a valid IP address.".to_string())?;
    match ip {
        IpAddr::V4(v4) if is_authorized_local_ipv4(v4) => Ok(IpAddr::V4(v4)),
        IpAddr::V6(v6) => {
            let seg0 = v6.segments()[0];
            // Only allow link-local (fe80::/10) or ULA (fc00::/7) local addresses
            if (seg0 & 0xffc0) == 0xfe80 || (seg0 & 0xfe00) == 0xfc00 {
                Ok(IpAddr::V6(v6))
            } else {
                Err("Public IPv6 scanning is blocked by policy.".to_string())
            }
        }
        _ => Err("Scanning arbitrary public IP ranges is not permitted.".to_string()),
    }
}

pub async fn probe_tcp_ports(
    target_ip: &str,
    ports: &[u16],
    timeout_ms: u64,
    now_ms: u64,
    cancel: &Arc<AtomicBool>,
) -> Vec<DeviceService> {
    let Ok(ip) = validate_authorized_local_target(target_ip) else {
        return Vec::new();
    };
    let clean_ports: Vec<u16> = ports
        .iter()
        .copied()
        .filter(|&p| p > 0)
        .take(32)
        .collect();
    if clean_ports.is_empty() {
        return Vec::new();
    }

    let timeout = Duration::from_millis(timeout_ms.clamp(150, 2500));
    let mut services = Vec::new();

    for port in clean_ports {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        let sa = SocketAddr::new(ip, port);
        let _start = Instant::now();
        let state = match tokio::time::timeout(timeout, tokio::net::TcpStream::connect(sa)).await {
            Ok(Ok(_stream)) => TcpPortState::Open,
            Ok(Err(e)) => {
                if e.kind() == std::io::ErrorKind::ConnectionRefused {
                    TcpPortState::Closed
                } else {
                    TcpPortState::Unknown
                }
            }
            Err(_) => TcpPortState::Filtered,
        };

        if state == TcpPortState::Open {
            services.push(DeviceService {
                port,
                protocol: "tcp".to_string(),
                state,
                observed_banner_or_source: None,
                common_port_label: common_port_hint(port).map(str::to_string),
                last_checked_ms: now_ms,
            });
        }
    }

    services
}

pub fn common_port_hint(port: u16) -> Option<&'static str> {
    match port {
        22 => Some("Common port 22 (SSH)"),
        53 => Some("Common port 53 (DNS)"),
        80 => Some("Common port 80 (HTTP)"),
        139 => Some("Common port 139 (NetBIOS)"),
        443 => Some("Common port 443 (HTTPS)"),
        445 => Some("Common port 445 (SMB)"),
        548 => Some("Common port 548 (AFP)"),
        554 => Some("Common port 554 (RTSP)"),
        631 => Some("Common port 631 (IPP Printing)"),
        3389 => Some("Common port 3389 (RDP)"),
        5000 => Some("Common port 5000 (Web/UPnP)"),
        8008 | 8009 => Some("Common port (Cast)"),
        8080 => Some("Common port 8080 (HTTP-Alt)"),
        9100 => Some("Common port 9100 (Raw Printer)"),
        _ => None,
    }
}

pub fn is_valid_ipv4_string(raw: &str) -> bool {
    raw.parse::<Ipv4Addr>().is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_public_targets_for_tcp_probe() {
        assert!(validate_authorized_local_target("192.168.1.10").is_ok());
        assert!(validate_authorized_local_target("10.0.2.15").is_ok());
        assert!(validate_authorized_local_target("fe80::1").is_ok());
        assert!(validate_authorized_local_target("8.8.8.8").is_err());
        assert!(validate_authorized_local_target("1.1.1.1").is_err());
    }
}
