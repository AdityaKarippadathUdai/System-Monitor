use super::mac_vendor::normalize_mac;
use super::models::NeighborEntry;
use std::collections::HashMap;
use std::fs;
use std::net::Ipv4Addr;
#[cfg(target_os = "linux")]
use std::net::Ipv6Addr;
use std::process::Command;

#[cfg(target_os = "linux")]
#[repr(C)]
#[derive(Clone, Copy)]
struct NdMsg {
    ndm_family: u8,
    ndm_pad1: u8,
    ndm_pad2: u16,
    ndm_ifindex: i32,
    ndm_state: u16,
    ndm_flags: u8,
    ndm_type: u8,
}

#[cfg(target_os = "linux")]
#[repr(C)]
#[derive(Clone, Copy)]
struct RtAttr {
    rta_len: u16,
    rta_type: u16,
}

#[cfg(target_os = "linux")]
#[repr(C)]
struct NetlinkNeighRequest {
    hdr: libc::nlmsghdr,
    ndm: NdMsg,
}

#[cfg(target_os = "linux")]
fn nl_align(len: usize) -> usize {
    (len + 3) & !3
}

#[cfg(target_os = "linux")]
fn linux_nud_state_label(state: u16) -> (&'static str, bool) {
    if (state & 0x80) != 0 {
        ("PERMANENT", true)
    } else if (state & 0x02) != 0 {
        ("REACHABLE", true)
    } else if (state & 0x08) != 0 {
        ("DELAY", true)
    } else if (state & 0x10) != 0 {
        ("PROBE", true)
    } else if (state & 0x04) != 0 {
        ("STALE", false)
    } else if (state & 0x01) != 0 {
        ("INCOMPLETE", false)
    } else if (state & 0x20) != 0 {
        ("FAILED", false)
    } else if (state & 0x40) != 0 {
        ("NOARP", true)
    } else {
        ("UNKNOWN", false)
    }
}

#[cfg(target_os = "linux")]
pub fn read_linux_netlink_neighbors() -> Vec<NeighborEntry> {
    const RTM_GETNEIGH: u16 = 30;
    const NDA_DST: u16 = 1;
    const NDA_LLADDR: u16 = 2;

    let mut out = Vec::new();
    unsafe {
        let fd = libc::socket(libc::AF_NETLINK, libc::SOCK_RAW, libc::NETLINK_ROUTE);
        if fd < 0 {
            return out;
        }

        let tv = libc::timeval {
            tv_sec: 1,
            tv_usec: 500_000,
        };
        libc::setsockopt(
            fd,
            libc::SOL_SOCKET,
            libc::SO_RCVTIMEO,
            &tv as *const libc::timeval as *const libc::c_void,
            std::mem::size_of::<libc::timeval>() as libc::socklen_t,
        );

        let mut local_addr: libc::sockaddr_nl = std::mem::zeroed();
        local_addr.nl_family = libc::AF_NETLINK as libc::sa_family_t;
        if libc::bind(
            fd,
            &local_addr as *const libc::sockaddr_nl as *const libc::sockaddr,
            std::mem::size_of::<libc::sockaddr_nl>() as libc::socklen_t,
        ) < 0
        {
            libc::close(fd);
            return out;
        }

        let mut req: NetlinkNeighRequest = std::mem::zeroed();
        req.hdr.nlmsg_len = std::mem::size_of::<NetlinkNeighRequest>() as u32;
        req.hdr.nlmsg_type = RTM_GETNEIGH;
        req.hdr.nlmsg_flags = (libc::NLM_F_REQUEST | libc::NLM_F_DUMP) as u16;
        req.hdr.nlmsg_seq = 1;
        req.ndm.ndm_family = libc::AF_UNSPEC as u8;

        let sent = libc::send(
            fd,
            &req as *const NetlinkNeighRequest as *const libc::c_void,
            std::mem::size_of::<NetlinkNeighRequest>(),
            0,
        );
        if sent < 0 {
            libc::close(fd);
            return out;
        }

        let mut buf = vec![0u8; 65_536];
        let mut done = false;
        while !done {
            let n = libc::recv(fd, buf.as_mut_ptr() as *mut libc::c_void, buf.len(), 0);
            if n <= 0 {
                break;
            }
            let total = n as usize;
            let mut offset = 0usize;
            while offset + std::mem::size_of::<libc::nlmsghdr>() <= total {
                let hdr_ptr = buf.as_ptr().add(offset) as *const libc::nlmsghdr;
                let hdr = *hdr_ptr;
                let msg_len = hdr.nlmsg_len as usize;
                if msg_len < std::mem::size_of::<libc::nlmsghdr>() || offset + msg_len > total {
                    break;
                }
                if hdr.nlmsg_type == libc::NLMSG_DONE as u16
                    || hdr.nlmsg_type == libc::NLMSG_ERROR as u16
                {
                    done = true;
                    break;
                }

                let hdr_size = nl_align(std::mem::size_of::<libc::nlmsghdr>());
                let ndm_size = nl_align(std::mem::size_of::<NdMsg>());
                if msg_len >= hdr_size + std::mem::size_of::<NdMsg>() {
                    let ndm = *(buf.as_ptr().add(offset + hdr_size) as *const NdMsg);
                    let family = ndm.ndm_family as i32;
                    if family == libc::AF_INET || family == libc::AF_INET6 {
                        let mut iface_buf = [0 as libc::c_char; libc::IF_NAMESIZE + 1];
                        let iface_name = if ndm.ndm_ifindex > 0
                            && !libc::if_indextoname(
                                ndm.ndm_ifindex as libc::c_uint,
                                iface_buf.as_mut_ptr(),
                            )
                            .is_null()
                        {
                            Some(
                                std::ffi::CStr::from_ptr(iface_buf.as_ptr())
                                    .to_string_lossy()
                                    .to_string(),
                            )
                        } else {
                            None
                        };

                        let mut attr_off = offset + hdr_size + ndm_size;
                        let msg_end = offset + msg_len;
                        let mut dst_ip: Option<String> = None;
                        let mut mac: Option<String> = None;

                        while attr_off + std::mem::size_of::<RtAttr>() <= msg_end {
                            let rta = *(buf.as_ptr().add(attr_off) as *const RtAttr);
                            let rta_len = rta.rta_len as usize;
                            if rta_len < std::mem::size_of::<RtAttr>()
                                || attr_off + rta_len > msg_end
                            {
                                break;
                            }
                            let payload_off = attr_off + std::mem::size_of::<RtAttr>();
                            let payload_len = rta_len - std::mem::size_of::<RtAttr>();
                            let payload = &buf[payload_off..payload_off + payload_len];

                            if rta.rta_type == NDA_DST {
                                if family == libc::AF_INET && payload.len() >= 4 {
                                    let ip = Ipv4Addr::new(
                                        payload[0], payload[1], payload[2], payload[3],
                                    );
                                    dst_ip = Some(ip.to_string());
                                } else if family == libc::AF_INET6 && payload.len() >= 16 {
                                    let mut arr = [0u8; 16];
                                    arr.copy_from_slice(&payload[..16]);
                                    let ip6 = Ipv6Addr::from(arr);
                                    dst_ip = Some(ip6.to_string());
                                }
                            } else if rta.rta_type == NDA_LLADDR && payload.len() >= 6 {
                                let raw_mac = format!(
                                    "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
                                    payload[0],
                                    payload[1],
                                    payload[2],
                                    payload[3],
                                    payload[4],
                                    payload[5]
                                );
                                mac = normalize_mac(&raw_mac);
                            }

                            attr_off += nl_align(rta_len);
                        }

                        if let Some(ip) = dst_ip {
                            let (state_label, reachable) = linux_nud_state_label(ndm.ndm_state);
                            out.push(NeighborEntry {
                                ip_address: ip,
                                is_ipv6: family == libc::AF_INET6,
                                mac_address: mac,
                                interface_name: iface_name,
                                state: state_label.to_string(),
                                is_reachable_state: reachable,
                                rtt_ms: None,
                                source: "Linux Netlink".to_string(),
                            });
                        }
                    }
                }

                offset += nl_align(msg_len);
            }
        }

        libc::close(fd);
    }
    out
}

pub fn parse_proc_net_arp(content: &str) -> Vec<NeighborEntry> {
    let mut out = Vec::new();
    for line in content.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 6 {
            continue;
        }
        let ip = cols[0].trim();
        let flags = cols[2].trim();
        let mac = normalize_mac(cols[3]);
        let dev = cols[5].trim();
        if ip.parse::<Ipv4Addr>().is_err() {
            continue;
        }
        // Flags 0x0 == incomplete entry
        if flags == "0x0" && mac.is_none() {
            continue;
        }
        let is_complete = flags != "0x0" && mac.is_some();
        out.push(NeighborEntry {
            ip_address: ip.to_string(),
            is_ipv6: false,
            mac_address: mac,
            interface_name: if dev.is_empty() {
                None
            } else {
                Some(dev.to_string())
            },
            state: if is_complete {
                "REACHABLE".to_string()
            } else {
                "INCOMPLETE".to_string()
            },
            is_reachable_state: is_complete,
            rtt_ms: None,
            source: "/proc/net/arp".to_string(),
        });
    }
    out
}

pub fn parse_ip_neigh_output(content: &str) -> Vec<NeighborEntry> {
    let mut out = Vec::new();
    for line in content.lines() {
        let tokens: Vec<&str> = line.split_whitespace().collect();
        if tokens.is_empty() {
            continue;
        }
        let ip = tokens[0].trim();
        let parsed_ip = ip.parse::<std::net::IpAddr>();
        if parsed_ip.is_err() {
            continue;
        }
        let is_ipv6 = matches!(parsed_ip, Ok(std::net::IpAddr::V6(_)));
        let mut iface: Option<String> = None;
        let mut mac: Option<String> = None;
        let mut i = 1;
        while i < tokens.len() {
            if tokens[i] == "dev" && i + 1 < tokens.len() {
                iface = Some(tokens[i + 1].to_string());
                i += 2;
            } else if tokens[i] == "lladdr" && i + 1 < tokens.len() {
                mac = normalize_mac(tokens[i + 1]);
                i += 2;
            } else {
                i += 1;
            }
        }
        let state = tokens
            .last()
            .copied()
            .unwrap_or("UNKNOWN")
            .to_ascii_uppercase();
        if state == "FAILED" && mac.is_none() {
            continue;
        }
        let reachable = matches!(state.as_str(), "REACHABLE" | "PERMANENT" | "DELAY" | "PROBE");
        out.push(NeighborEntry {
            ip_address: ip.to_string(),
            is_ipv6,
            mac_address: mac,
            interface_name: iface,
            state,
            is_reachable_state: reachable,
            rtt_ms: None,
            source: "ip neigh".to_string(),
        });
    }
    out
}

pub fn read_linux_neighbors() -> Vec<NeighborEntry> {
    #[cfg(target_os = "linux")]
    let mut entries: Vec<NeighborEntry> = read_linux_netlink_neighbors();
    #[cfg(not(target_os = "linux"))]
    let mut entries: Vec<NeighborEntry> = Vec::new();
    if let Ok(proc_arp) = fs::read_to_string("/proc/net/arp") {
        for item in parse_proc_net_arp(&proc_arp) {
            if !entries.iter().any(|e| {
                e.ip_address == item.ip_address && e.interface_name == item.interface_name
            }) {
                entries.push(item);
            }
        }
    }
    if entries.is_empty() {
        if let Ok(output) = Command::new("ip").args(["neigh", "show"]).output() {
            if output.status.success() {
                entries = parse_ip_neigh_output(&String::from_utf8_lossy(&output.stdout));
            }
        }
    }
    entries
}

pub fn read_linux_host_and_dhcp_hints() -> (HashMap<String, String>, HashMap<String, String>) {
    let mut ip_to_host = HashMap::new();
    let mut mac_to_host = HashMap::new();

    if let Ok(hosts) = fs::read_to_string("/etc/hosts") {
        for line in hosts.lines() {
            let trimmed = line.split('#').next().unwrap_or("").trim();
            if trimmed.is_empty() {
                continue;
            }
            let cols: Vec<&str> = trimmed.split_whitespace().collect();
            if cols.len() >= 2 && cols[0].parse::<std::net::IpAddr>().is_ok() {
                let host = cols[1].trim();
                if !host.is_empty() && host != "localhost" {
                    ip_to_host
                        .entry(cols[0].to_string())
                        .or_insert_with(|| host.to_string());
                }
            }
        }
    }

    // Best-effort read of dhclient / dnsmasq lease files when readable
    for lease_path in [
        "/var/lib/misc/dnsmasq.leases",
        "/var/lib/dhcp/dhcpd.leases",
        "/var/lib/NetworkManager/dnsmasq-eth0.leases",
    ] {
        if let Ok(raw) = fs::read_to_string(lease_path) {
            for line in raw.lines() {
                let cols: Vec<&str> = line.split_whitespace().collect();
                // dnsmasq format: <expiry> <mac> <ip> <hostname> <client-id>
                if cols.len() >= 4 {
                    if let Some(mac) = normalize_mac(cols[1]) {
                        let ip = cols[2];
                        let name = cols[3];
                        if name != "*" && !name.is_empty() {
                            mac_to_host.entry(mac).or_insert_with(|| name.to_string());
                            if ip.parse::<std::net::IpAddr>().is_ok() {
                                ip_to_host
                                    .entry(ip.to_string())
                                    .or_insert_with(|| name.to_string());
                            }
                        }
                    }
                }
            }
        }
    }

    (ip_to_host, mac_to_host)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_proc_net_arp_cleanly() {
        let sample = "\
IP address       HW type     Flags       HW address            Mask     Device
192.168.1.1      0x1         0x2         d8:0d:17:aa:bb:cc     *        wlan0
192.168.1.99     0x1         0x0         00:00:00:00:00:00     *        wlan0
";
        let entries = parse_proc_net_arp(sample);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].ip_address, "192.168.1.1");
        assert_eq!(entries[0].mac_address.as_deref(), Some("D8:0D:17:AA:BB:CC"));
        assert_eq!(entries[0].interface_name.as_deref(), Some("wlan0"));
    }

    #[test]
    fn parses_ip_neigh_output_cleanly() {
        let sample = "\
192.168.1.1 dev eth0 lladdr 14:cc:20:01:02:03 REACHABLE
fe80::1 dev eth0 lladdr 14:cc:20:01:02:03 STALE
192.168.1.50 dev eth0 FAILED
";
        let entries = parse_ip_neigh_output(sample);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].state, "REACHABLE");
        assert!(entries[0].is_reachable_state);
        assert!(entries[1].is_ipv6);
    }
}
