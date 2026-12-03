use super::statistics::BandwidthRateCalculator;
use crate::models::NetworkInterface;
use std::collections::HashMap;
use sysinfo::Networks;

pub struct OsInterfaceMeta {
    pub display_name: String,
    pub iface_type: String,
    pub is_up: bool,
    pub ip4: Option<String>,
    pub ip6: Option<String>,
    pub subnet_mask: Option<String>,
    pub ip6_prefix: Option<u8>,
    pub gateway: Option<String>,
    pub dns_servers: Vec<String>,
    pub mac: Option<String>,
    pub speed_mbps: Option<u64>,
    pub mtu: Option<u32>,
    pub rx_packets: Option<u64>,
    pub tx_packets: Option<u64>,
    pub rx_errors: Option<u64>,
    pub tx_errors: Option<u64>,
    pub rx_dropped: Option<u64>,
    pub tx_dropped: Option<u64>,
}

pub fn collect_interfaces(
    networks: &Networks,
    rate_calc: &mut BandwidthRateCalculator,
) -> Vec<NetworkInterface> {
    #[cfg(target_os = "linux")]
    let os_ifaces = collect_linux_ifaces();
    #[cfg(target_os = "windows")]
    let os_ifaces = collect_windows_ifaces();
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    let os_ifaces: HashMap<String, OsInterfaceMeta> = HashMap::new();

    let mut interfaces = Vec::new();
    let mut active_names = Vec::new();

    for (name, data) in networks.iter() {
        active_names.push(name.clone());

        let meta = os_ifaces.get(name).or_else(|| {
            let lower = name.to_lowercase();
            os_ifaces
                .iter()
                .find(|(k, v)| k.to_lowercase() == lower || v.display_name.to_lowercase() == lower)
                .map(|(_, v)| v)
        });

        let iface_type = meta
            .map(|m| m.iface_type.clone())
            .unwrap_or_else(|| classify_interface_name(name));

        let is_up = meta.map(|m| m.is_up).unwrap_or(true);
        let rx_total = data.total_received();
        let tx_total = data.total_transmitted();
        let (rx_speed, tx_speed) = rate_calc.compute_rate(
            name,
            rx_total,
            tx_total,
            is_up,
            data.received(),
            data.transmitted(),
        );

        let mac = meta.and_then(|m| m.mac.clone()).or_else(|| {
            let m_str = data.mac_address().to_string();
            if m_str.is_empty() || m_str == "00:00:00:00:00:00" {
                None
            } else {
                Some(m_str.to_uppercase())
            }
        });

        let rx_packets = meta
            .and_then(|m| m.rx_packets)
            .or_else(|| Some(data.total_packets_received()));
        let tx_packets = meta
            .and_then(|m| m.tx_packets)
            .or_else(|| Some(data.total_packets_transmitted()));
        let rx_errors = meta
            .and_then(|m| m.rx_errors)
            .or_else(|| Some(data.total_errors_on_received()));
        let tx_errors = meta
            .and_then(|m| m.tx_errors)
            .or_else(|| Some(data.total_errors_on_transmitted()));
        let rx_dropped = meta.and_then(|m| m.rx_dropped);
        let tx_dropped = meta.and_then(|m| m.tx_dropped);

        let packet_loss_percent = match (rx_packets, tx_packets) {
            (Some(rp), Some(tp)) => {
                let total_pkts = rp.saturating_add(tp);
                let total_issues = rx_errors
                    .unwrap_or(0)
                    .saturating_add(tx_errors.unwrap_or(0))
                    .saturating_add(rx_dropped.unwrap_or(0))
                    .saturating_add(tx_dropped.unwrap_or(0));
                if total_pkts > 0 && total_issues > 0 {
                    Some(
                        (((total_issues as f64 / total_pkts as f64) * 100.0) * 100.0).round()
                            as f32
                            / 100.0,
                    )
                } else if total_pkts > 0 {
                    Some(0.0)
                } else {
                    None
                }
            }
            _ => None,
        };

        interfaces.push(NetworkInterface {
            name: name.clone(),
            display_name: meta
                .map(|m| m.display_name.clone())
                .unwrap_or_else(|| name.clone()),
            r#type: iface_type,
            ip4: meta.and_then(|m| m.ip4.clone()),
            ip6: meta.and_then(|m| m.ip6.clone()),
            mac,
            is_up,
            speed_mbps: meta.and_then(|m| m.speed_mbps),
            mtu: meta.and_then(|m| m.mtu),
            rx_bytes_total: rx_total,
            tx_bytes_total: tx_total,
            rx_speed_bytes_sec: rx_speed,
            tx_speed_bytes_sec: tx_speed,
            rx_packets,
            tx_packets,
            rx_errors,
            tx_errors,
            rx_dropped,
            tx_dropped,
            packet_loss_percent,
            subnet_mask: meta.and_then(|m| m.subnet_mask.clone()),
            ip6_prefix: meta.and_then(|m| m.ip6_prefix),
            gateway: meta.and_then(|m| m.gateway.clone()),
            dns_servers: meta.map(|m| m.dns_servers.clone()).unwrap_or_default(),
        });
    }

    rate_calc.retain_active(&active_names);

    // Sort active non-loopback interfaces first
    interfaces.sort_by(|a, b| {
        let score = |i: &NetworkInterface| -> (u8, u64) {
            let up_score = if i.is_up && i.r#type != "loopback" {
                0
            } else if i.is_up {
                1
            } else {
                2
            };
            (
                up_score,
                std::cmp::Reverse(i.rx_bytes_total.saturating_add(i.tx_bytes_total)).0,
            )
        };
        score(a).cmp(&score(b))
    });

    interfaces
}

pub fn pick_default_active_interface(interfaces: &[NetworkInterface]) -> String {
    interfaces
        .iter()
        .find(|i| i.is_up && i.r#type != "loopback" && i.ip4.is_some())
        .or_else(|| interfaces.iter().find(|i| i.is_up && i.r#type != "loopback"))
        .or_else(|| interfaces.iter().find(|i| i.r#type != "loopback"))
        .or_else(|| interfaces.first())
        .map(|i| i.name.clone())
        .unwrap_or_else(|| "N/A".to_string())
}

pub fn classify_interface_name(name: &str) -> String {
    let lower = name.to_lowercase();
    if lower == "lo" || lower.contains("loopback") {
        "loopback".to_string()
    } else if lower.starts_with("wl")
        || lower.contains("wi-fi")
        || lower.contains("wifi")
        || lower.contains("wlan")
        || lower.contains("wireless")
    {
        "wifi".to_string()
    } else if lower.starts_with("wg")
        || lower.starts_with("tun")
        || lower.starts_with("tap")
        || lower.starts_with("ppp")
        || lower.contains("vpn")
        || lower.contains("tailscale")
        || lower.contains("wireguard")
        || lower.contains("zerotier")
        || lower.contains("openvpn")
    {
        "vpn".to_string()
    } else if lower.starts_with("docker")
        || lower.starts_with("br-")
        || lower.starts_with("veth")
        || lower.starts_with("virbr")
        || lower.starts_with("vmnet")
        || lower.starts_with("vboxnet")
        || lower.contains("vethernet")
        || lower.contains("hyper-v")
        || lower.contains("virtual")
        || lower.contains("wsl")
    {
        "virtual".to_string()
    } else {
        "ethernet".to_string()
    }
}

#[cfg(target_os = "linux")]
fn read_sysfs_u64(path: &std::path::Path) -> Option<u64> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| s.trim().parse::<i64>().ok())
        .and_then(|v| if v >= 0 { Some(v as u64) } else { None })
}

#[cfg(target_os = "linux")]
fn read_linux_gateways() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Ok(content) = std::fs::read_to_string("/proc/net/route") else {
        return map;
    };
    for line in content.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 4 {
            continue;
        }
        let iface = cols[0];
        let dest_hex = cols[1];
        let gw_hex = cols[2];
        // Prefer default route (00000000) with non-zero gateway
        if dest_hex == "00000000" && gw_hex != "00000000" {
            if let Ok(raw) = u32::from_str_radix(gw_hex, 16) {
                let b = raw.to_ne_bytes();
                map.entry(iface.to_string())
                    .or_insert_with(|| format!("{}.{}.{}.{}", b[0], b[1], b[2], b[3]));
            }
        }
    }
    map
}

#[cfg(target_os = "linux")]
fn read_linux_dns_servers() -> Vec<String> {
    let Ok(content) = std::fs::read_to_string("/etc/resolv.conf") else {
        return Vec::new();
    };
    let mut servers = Vec::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('#') || trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        if parts.next() == Some("nameserver") {
            if let Some(addr) = parts.next() {
                let s = addr.to_string();
                if !servers.contains(&s) {
                    servers.push(s);
                }
            }
        }
    }
    servers
}

#[cfg(target_os = "linux")]
fn collect_linux_ifaces() -> HashMap<String, OsInterfaceMeta> {
    use std::ffi::CStr;
    use std::fs;
    use std::path::Path;

    let mut map: HashMap<String, OsInterfaceMeta> = HashMap::new();
    let gateways = read_linux_gateways();
    let dns_servers = read_linux_dns_servers();

    if let Ok(entries) = fs::read_dir("/sys/class/net") {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let path = entry.path();

            let operstate = fs::read_to_string(path.join("operstate"))
                .unwrap_or_default()
                .trim()
                .to_lowercase();
            let is_up = operstate == "up" || (name == "lo" && operstate == "unknown");

            let mac = fs::read_to_string(path.join("address"))
                .ok()
                .map(|s| s.trim().to_uppercase())
                .filter(|s| !s.is_empty() && s != "00:00:00:00:00:00");

            let speed_mbps = read_sysfs_u64(&path.join("speed")).filter(|&s| s > 0 && s < 1_000_000);
            let mtu = read_sysfs_u64(&path.join("mtu")).map(|m| m as u32);
            let stats_dir = path.join("statistics");
            let rx_packets = read_sysfs_u64(&stats_dir.join("rx_packets"));
            let tx_packets = read_sysfs_u64(&stats_dir.join("tx_packets"));
            let rx_errors = read_sysfs_u64(&stats_dir.join("rx_errors"));
            let tx_errors = read_sysfs_u64(&stats_dir.join("tx_errors"));
            let rx_dropped = read_sysfs_u64(&stats_dir.join("rx_dropped"));
            let tx_dropped = read_sysfs_u64(&stats_dir.join("tx_dropped"));

            let iface_type = if name == "lo" {
                "loopback".to_string()
            } else if Path::new(&format!("/sys/class/net/{}/wireless", name)).exists() {
                "wifi".to_string()
            } else if Path::new(&format!("/sys/class/net/{}/tun_flags", name)).exists() {
                "vpn".to_string()
            } else {
                classify_interface_name(&name)
            };

            let iface_dns = if is_up && iface_type != "loopback" {
                dns_servers.clone()
            } else {
                Vec::new()
            };

            map.insert(
                name.clone(),
                OsInterfaceMeta {
                    display_name: name.clone(),
                    iface_type,
                    is_up,
                    ip4: None,
                    ip6: None,
                    subnet_mask: None,
                    ip6_prefix: None,
                    gateway: gateways.get(&name).cloned(),
                    dns_servers: iface_dns,
                    mac,
                    speed_mbps,
                    mtu,
                    rx_packets,
                    tx_packets,
                    rx_errors,
                    tx_errors,
                    rx_dropped,
                    tx_dropped,
                },
            );
        }
    }

    unsafe {
        let mut ifap: *mut libc::ifaddrs = std::ptr::null_mut();
        if libc::getifaddrs(&mut ifap) == 0 && !ifap.is_null() {
            let mut cur = ifap;
            while !cur.is_null() {
                let ifa = &*cur;
                if !ifa.ifa_name.is_null() && !ifa.ifa_addr.is_null() {
                    let name = CStr::from_ptr(ifa.ifa_name).to_string_lossy().to_string();
                    let family = (*ifa.ifa_addr).sa_family as i32;
                    let is_up_flag = (ifa.ifa_flags as i32 & libc::IFF_UP) != 0;
                    let iface_type_guess = classify_interface_name(&name);
                    let entry = map.entry(name.clone()).or_insert_with(|| OsInterfaceMeta {
                        display_name: name.clone(),
                        iface_type: iface_type_guess.clone(),
                        is_up: is_up_flag,
                        ip4: None,
                        ip6: None,
                        subnet_mask: None,
                        ip6_prefix: None,
                        gateway: gateways.get(&name).cloned(),
                        dns_servers: if is_up_flag && iface_type_guess != "loopback" {
                            dns_servers.clone()
                        } else {
                            Vec::new()
                        },
                        mac: None,
                        speed_mbps: None,
                        mtu: None,
                        rx_packets: None,
                        tx_packets: None,
                        rx_errors: None,
                        tx_errors: None,
                        rx_dropped: None,
                        tx_dropped: None,
                    });

                    if family == libc::AF_INET {
                        let sa = &*(ifa.ifa_addr as *const libc::sockaddr_in);
                        let bytes = sa.sin_addr.s_addr.to_ne_bytes();
                        if entry.ip4.is_none() {
                            entry.ip4 =
                                Some(format!("{}.{}.{}.{}", bytes[0], bytes[1], bytes[2], bytes[3]));
                            if !ifa.ifa_netmask.is_null() {
                                let nm = &*(ifa.ifa_netmask as *const libc::sockaddr_in);
                                let nb = nm.sin_addr.s_addr.to_ne_bytes();
                                entry.subnet_mask =
                                    Some(format!("{}.{}.{}.{}", nb[0], nb[1], nb[2], nb[3]));
                            }
                        }
                    } else if family == libc::AF_INET6 {
                        let sa6 = &*(ifa.ifa_addr as *const libc::sockaddr_in6);
                        let ip6 = std::net::Ipv6Addr::from(sa6.sin6_addr.s6_addr);
                        let should_replace = entry.ip6.is_none()
                            || entry
                                .ip6
                                .as_deref()
                                .map(|s| s.starts_with("fe80:"))
                                .unwrap_or(false);
                        if should_replace {
                            entry.ip6 = Some(ip6.to_string());
                            if !ifa.ifa_netmask.is_null() {
                                let nm6 = &*(ifa.ifa_netmask as *const libc::sockaddr_in6);
                                let pfx: u8 = nm6
                                    .sin6_addr
                                    .s6_addr
                                    .iter()
                                    .map(|b| b.count_ones() as u8)
                                    .sum();
                                entry.ip6_prefix = Some(pfx);
                            }
                        }
                    }
                }
                cur = ifa.ifa_next;
            }
            libc::freeifaddrs(ifap);
        }
    }

    map
}

#[cfg(target_os = "windows")]
fn prefix_len_to_ipv4_mask(prefix_len: u8) -> Option<String> {
    if prefix_len > 32 {
        return None;
    }
    let mask = if prefix_len == 0 {
        0u32
    } else {
        (!0u32).checked_shl((32 - prefix_len) as u32).unwrap_or(0)
    };
    let addr = std::net::Ipv4Addr::from(mask);
    Some(addr.to_string())
}

#[cfg(target_os = "windows")]
unsafe fn sockaddr_to_ip_string(sa: *const windows::Win32::Networking::WinSock::SOCKADDR) -> Option<(bool, String)> {
    use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6, SOCKADDR_IN, SOCKADDR_IN6};
    if sa.is_null() {
        return None;
    }
    let family = (*sa).sa_family;
    if family == AF_INET {
        let sa_in = &*(sa as *const SOCKADDR_IN);
        let addr4 = std::net::Ipv4Addr::from(u32::from_be(sa_in.sin_addr.S_un.S_addr));
        Some((false, addr4.to_string()))
    } else if family == AF_INET6 {
        let sa_in6 = &*(sa as *const SOCKADDR_IN6);
        let addr6 = std::net::Ipv6Addr::from(sa_in6.sin6_addr.u.Byte);
        Some((true, addr6.to_string()))
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn collect_windows_ifaces() -> HashMap<String, OsInterfaceMeta> {
    use windows::Win32::Foundation::{ERROR_BUFFER_OVERFLOW, NO_ERROR};
    use windows::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GetIfEntry2, GAA_FLAG_INCLUDE_GATEWAYS, GAA_FLAG_INCLUDE_PREFIX,
        IP_ADAPTER_ADDRESSES_LH, MIB_IF_ROW2,
    };
    use windows::Win32::Networking::WinSock::{
        AF_INET, AF_INET6, AF_UNSPEC, SOCKADDR_IN, SOCKADDR_IN6,
    };

    let mut map = HashMap::new();

    unsafe {
        let flags = GAA_FLAG_INCLUDE_PREFIX | GAA_FLAG_INCLUDE_GATEWAYS;
        let mut buf_len: u32 = 32_768;
        let mut buffer = vec![0u8; buf_len as usize];

        let mut res = GetAdaptersAddresses(
            AF_UNSPEC.0 as u32,
            flags,
            None,
            Some(buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
            &mut buf_len,
        );
        if res == ERROR_BUFFER_OVERFLOW.0 {
            buffer.resize(buf_len as usize, 0);
            res = GetAdaptersAddresses(
                AF_UNSPEC.0 as u32,
                flags,
                None,
                Some(buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
                &mut buf_len,
            );
        }

        if res != NO_ERROR.0 {
            return map;
        }

        let mut curr = buffer.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
        while !curr.is_null() {
            let adapter = &*curr;
            let friendly = if !adapter.FriendlyName.is_null() {
                adapter.FriendlyName.to_string().unwrap_or_default()
            } else {
                String::new()
            };
            let desc = if !adapter.Description.is_null() {
                adapter.Description.to_string().unwrap_or_default()
            } else {
                friendly.clone()
            };

            let key = if !friendly.is_empty() {
                friendly.clone()
            } else {
                desc.clone()
            };

            let iface_type = match adapter.IfType {
                24 => "loopback".to_string(),
                71 => "wifi".to_string(),
                131 => "vpn".to_string(),
                _ => {
                    let hint = format!("{} {}", friendly, desc);
                    classify_interface_name(&hint)
                }
            };

            let is_up = adapter.OperStatus.0 == 1;

            let mac = if adapter.PhysicalAddressLength == 6 {
                let b = &adapter.PhysicalAddress[..6];
                if b.iter().all(|&x| x == 0) {
                    None
                } else {
                    Some(format!(
                        "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
                        b[0], b[1], b[2], b[3], b[4], b[5]
                    ))
                }
            } else {
                None
            };

            let link_bps = if adapter.ReceiveLinkSpeed > 0 && adapter.ReceiveLinkSpeed != u64::MAX {
                Some(adapter.ReceiveLinkSpeed)
            } else if adapter.TransmitLinkSpeed > 0 && adapter.TransmitLinkSpeed != u64::MAX {
                Some(adapter.TransmitLinkSpeed)
            } else {
                None
            };
            let speed_mbps = link_bps.map(|bps| bps / 1_000_000).filter(|&m| m > 0);
            let mtu = if adapter.Mtu > 0 && adapter.Mtu < u32::MAX {
                Some(adapter.Mtu)
            } else {
                None
            };

            let mut ip4: Option<String> = None;
            let mut ip6: Option<String> = None;
            let mut subnet_mask: Option<String> = None;
            let mut ip6_prefix: Option<u8> = None;

            let mut unicast = adapter.FirstUnicastAddress;
            while !unicast.is_null() {
                let u = &*unicast;
                let sa = u.Address.lpSockaddr;
                if !sa.is_null() {
                    let family = (*sa).sa_family;
                    if family == AF_INET && ip4.is_none() {
                        let sa_in = &*(sa as *const SOCKADDR_IN);
                        let addr4 = std::net::Ipv4Addr::from(u32::from_be(sa_in.sin_addr.S_un.S_addr));
                        ip4 = Some(addr4.to_string());
                        subnet_mask = prefix_len_to_ipv4_mask(u.OnLinkPrefixLength);
                    } else if family == AF_INET6 {
                        let sa_in6 = &*(sa as *const SOCKADDR_IN6);
                        let addr6 = std::net::Ipv6Addr::from(sa_in6.sin6_addr.u.Byte);
                        if ip6.is_none()
                            || ip6.as_deref().map(|s| s.starts_with("fe80:")).unwrap_or(false)
                        {
                            ip6 = Some(addr6.to_string());
                            ip6_prefix = Some(u.OnLinkPrefixLength);
                        }
                    }
                }
                unicast = u.Next;
            }

            let mut gateway: Option<String> = None;
            let mut gw_ptr = adapter.FirstGatewayAddress;
            while !gw_ptr.is_null() {
                let gw = &*gw_ptr;
                if let Some((is_v6, addr_str)) = sockaddr_to_ip_string(gw.Address.lpSockaddr) {
                    if !is_v6 {
                        gateway = Some(addr_str);
                        break;
                    } else if gateway.is_none() {
                        gateway = Some(addr_str);
                    }
                }
                gw_ptr = gw.Next;
            }

            let mut dns_servers: Vec<String> = Vec::new();
            let mut dns_ptr = adapter.FirstDnsServerAddress;
            while !dns_ptr.is_null() {
                let dns = &*dns_ptr;
                if let Some((_is_v6, addr_str)) = sockaddr_to_ip_string(dns.Address.lpSockaddr) {
                    if !addr_str.starts_with("fec0:0:0:ffff::") && !dns_servers.contains(&addr_str) {
                        dns_servers.push(addr_str);
                    }
                }
                dns_ptr = dns.Next;
            }

            // Query MIB_IF_ROW2 for packets, errors, and discarded/dropped counters
            let mut rx_packets: Option<u64> = None;
            let mut tx_packets: Option<u64> = None;
            let mut rx_errors: Option<u64> = None;
            let mut tx_errors: Option<u64> = None;
            let mut rx_dropped: Option<u64> = None;
            let mut tx_dropped: Option<u64> = None;

            let mut row: MIB_IF_ROW2 = std::mem::zeroed();
            row.InterfaceLuid = adapter.Luid;
            if GetIfEntry2(&mut row) == NO_ERROR {
                rx_packets = Some(row.InUcastPkts.saturating_add(row.InNUcastPkts));
                tx_packets = Some(row.OutUcastPkts.saturating_add(row.OutNUcastPkts));
                rx_errors = Some(row.InErrors);
                tx_errors = Some(row.OutErrors);
                rx_dropped = Some(row.InDiscards);
                tx_dropped = Some(row.OutDiscards);
            }

            if !key.is_empty() {
                map.insert(
                    key.clone(),
                    OsInterfaceMeta {
                        display_name: if !desc.is_empty() { desc } else { key },
                        iface_type,
                        is_up,
                        ip4,
                        ip6,
                        subnet_mask,
                        ip6_prefix,
                        gateway,
                        dns_servers,
                        mac,
                        speed_mbps,
                        mtu,
                        rx_packets,
                        tx_packets,
                        rx_errors,
                        tx_errors,
                        rx_dropped,
                        tx_dropped,
                    },
                );
            }

            curr = adapter.Next;
        }
    }

    map
}
