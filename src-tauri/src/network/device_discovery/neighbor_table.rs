use super::models::{DeviceDiscoveryInterface, NeighborEntry};
use crate::models::NetworkInterface;
use std::net::Ipv4Addr;

pub const MAX_ALLOWED_SCAN_HOSTS: usize = 1024;

pub fn collect_neighbor_table() -> Vec<NeighborEntry> {
    #[cfg(target_os = "linux")]
    {
        super::linux::read_linux_neighbors()
    }
    #[cfg(target_os = "windows")]
    {
        super::windows::read_windows_neighbors()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        Vec::new()
    }
}

pub fn subnet_mask_to_prefix(mask: &str) -> Option<u8> {
    let ip: Ipv4Addr = mask.trim().parse().ok()?;
    let bits = u32::from(ip);
    let ones = bits.count_ones() as u8;
    let expected = if ones == 0 {
        0u32
    } else {
        (!0u32).checked_shl((32 - ones) as u32).unwrap_or(0)
    };
    if bits == expected {
        Some(ones)
    } else {
        None
    }
}

pub fn compute_ipv4_subnet(ip_str: &str, mask_str: &str) -> Option<(u8, String, String, Vec<Ipv4Addr>)> {
    let ip: Ipv4Addr = ip_str.trim().parse().ok()?;
    let prefix = subnet_mask_to_prefix(mask_str)?;
    let mask = if prefix == 0 {
        0u32
    } else {
        (!0u32).checked_shl((32 - prefix) as u32).unwrap_or(0)
    };
    let ip_u32 = u32::from(ip);
    let net_u32 = ip_u32 & mask;
    let bcast_u32 = net_u32 | !mask;
    let net_ip = Ipv4Addr::from(net_u32);
    let bcast_ip = Ipv4Addr::from(bcast_u32);

    let mut hosts = Vec::new();
    if prefix >= 31 {
        if prefix == 32 {
            hosts.push(ip);
        }
        return Some((prefix, net_ip.to_string(), bcast_ip.to_string(), hosts));
    }

    let first_host = net_u32.saturating_add(1);
    let last_host = bcast_u32.saturating_sub(1);
    if last_host >= first_host {
        let count = (last_host - first_host + 1) as usize;
        if count <= MAX_ALLOWED_SCAN_HOSTS {
            hosts.reserve(count);
            for addr in first_host..=last_host {
                hosts.push(Ipv4Addr::from(addr));
            }
        } else {
            // For oversized subnets (e.g. /16), only bound around the local host /24 window
            let local_24_net = ip_u32 & 0xFFFF_FF00;
            for offset in 1..=254u32 {
                let cand = local_24_net | offset;
                if cand >= first_host && cand <= last_host {
                    hosts.push(Ipv4Addr::from(cand));
                }
            }
        }
    }

    Some((prefix, net_ip.to_string(), bcast_ip.to_string(), hosts))
}

pub fn is_authorized_local_ipv4(ip: Ipv4Addr) -> bool {
    if ip.is_loopback() || ip.is_multicast() || ip.is_unspecified() || ip.is_broadcast() {
        return false;
    }
    if ip.is_private() || ip.is_link_local() {
        return true;
    }
    // RFC 6598 Shared Address Space / CGNAT (100.64.0.0/10)
    let octets = ip.octets();
    octets[0] == 100 && (octets[1] & 0b1100_0000) == 64
}

pub fn build_discovery_interfaces(
    interfaces: &[NetworkInterface],
    max_subnet_hosts: usize,
) -> Vec<DeviceDiscoveryInterface> {
    interfaces
        .iter()
        .map(|iface| {
            let mut cidr_prefix = None;
            let mut network_address = None;
            let mut broadcast_address = None;
            let mut scannable = iface.is_up && iface.r#type != "loopback";
            let mut unavailable_reason = None;

            if iface.r#type == "loopback" {
                scannable = false;
                unavailable_reason = Some("Loopback interface does not host external LAN devices.".to_string());
            } else if !iface.is_up {
                scannable = false;
                unavailable_reason = Some("Interface is currently disconnected.".to_string());
            } else if let Some(ip4) = iface.ip4.as_deref() {
                let mask = iface.subnet_mask.as_deref().unwrap_or("255.255.255.0");
                if let Some((pfx, net, bcast, _hosts)) = compute_ipv4_subnet(ip4, mask) {
                    cidr_prefix = Some(pfx);
                    network_address = Some(format!("{}/{}", net, pfx));
                    broadcast_address = Some(bcast);
                } else {
                    scannable = false;
                    unavailable_reason = Some("Invalid IPv4 subnet mask on interface.".to_string());
                }
            } else {
                scannable = false;
                unavailable_reason = Some("No active IPv4 address assigned to interface.".to_string());
            }

            let limit = max_subnet_hosts.clamp(16, MAX_ALLOWED_SCAN_HOSTS);
            DeviceDiscoveryInterface {
                name: iface.name.clone(),
                display_name: iface.display_name.clone(),
                interface_type: iface.r#type.clone(),
                is_up: iface.is_up,
                ip4: iface.ip4.clone(),
                ip6: iface.ip6.clone(),
                subnet_mask: iface.subnet_mask.clone(),
                cidr_prefix,
                network_address,
                broadcast_address,
                gateway: iface.gateway.clone(),
                mac: iface.mac.clone(),
                scan_host_limit: limit,
                scannable,
                unavailable_reason,
            }
        })
        .collect()
}

pub fn filter_valid_neighbor_ip(ip_str: &str) -> bool {
    let Ok(ip) = ip_str.parse::<std::net::IpAddr>() else {
        return false;
    };
    match ip {
        std::net::IpAddr::V4(v4) => {
            !v4.is_multicast()
                && !v4.is_broadcast()
                && !v4.is_unspecified()
                && !v4.is_loopback()
                && v4.octets()[3] != 255
        }
        std::net::IpAddr::V6(v6) => {
            !v6.is_multicast() && !v6.is_unspecified() && !v6.is_loopback()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_subnet_cidr_and_rejects_public_ips() {
        let (pfx, net, bcast, hosts) =
            compute_ipv4_subnet("192.168.10.42", "255.255.255.0").unwrap();
        assert_eq!(pfx, 24);
        assert_eq!(net, "192.168.10.0");
        assert_eq!(bcast, "192.168.10.255");
        assert_eq!(hosts.len(), 254);

        assert!(is_authorized_local_ipv4("192.168.1.55".parse().unwrap()));
        assert!(is_authorized_local_ipv4("10.0.0.1".parse().unwrap()));
        assert!(is_authorized_local_ipv4("172.16.4.10".parse().unwrap()));
        assert!(!is_authorized_local_ipv4("8.8.8.8".parse().unwrap()));
        assert!(!is_authorized_local_ipv4("1.1.1.1".parse().unwrap()));
    }
}
