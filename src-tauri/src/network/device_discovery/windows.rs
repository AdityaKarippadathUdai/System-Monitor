#[cfg(target_os = "windows")]
use super::mac_vendor::normalize_mac;
#[cfg(target_os = "windows")]
use super::models::NeighborEntry;
#[cfg(target_os = "windows")]
use std::collections::HashMap;
#[cfg(target_os = "windows")]
use std::net::{Ipv4Addr, Ipv6Addr};

#[cfg(target_os = "windows")]
pub fn read_windows_neighbors() -> Vec<NeighborEntry> {
    use windows::Win32::NetworkManagement::IpHelper::{
        FreeMibTable, GetIfEntry2, GetIpNetTable2, MIB_IF_ROW2, MIB_IPNET_TABLE2,
    };
    use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6, AF_UNSPEC};

    struct MibTableGuard(*mut MIB_IPNET_TABLE2);
    impl Drop for MibTableGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    FreeMibTable(self.0 as *const core::ffi::c_void);
                }
            }
        }
    }

    let mut out = Vec::new();
    let mut iface_cache: HashMap<u32, String> = HashMap::new();

    unsafe {
        let mut table_ptr: *mut MIB_IPNET_TABLE2 = std::ptr::null_mut();
        if GetIpNetTable2(AF_UNSPEC, &mut table_ptr).is_err() || table_ptr.is_null() {
            if !table_ptr.is_null() {
                FreeMibTable(table_ptr as *const core::ffi::c_void);
            }
            return out;
        }
        let _table_guard = MibTableGuard(table_ptr);

        let count = (*table_ptr).NumEntries as usize;
        let rows = std::slice::from_raw_parts((*table_ptr).Table.as_ptr(), count);

        for row in rows {
            let (ip_opt, is_v6) = if row.Address.si_family == AF_INET {
                let ip = Ipv4Addr::from(u32::from_be(row.Address.Ipv4.sin_addr.S_un.S_addr));
                (Some(ip.to_string()), false)
            } else if row.Address.si_family == AF_INET6 {
                let ip6 = Ipv6Addr::from(row.Address.Ipv6.sin6_addr.u.Byte);
                (Some(ip6.to_string()), true)
            } else {
                (None, false)
            };

            let Some(ip_str) = ip_opt else {
                continue;
            };

            let mac = if row.PhysicalAddressLength == 6 {
                let b = &row.PhysicalAddress[..6];
                normalize_mac(&format!(
                    "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
                    b[0], b[1], b[2], b[3], b[4], b[5]
                ))
            } else {
                None
            };

            let iface_name = if let Some(cached) = iface_cache.get(&row.InterfaceIndex) {
                Some(cached.clone())
            } else {
                let mut if_row: MIB_IF_ROW2 = std::mem::zeroed();
                if_row.InterfaceLuid = row.InterfaceLuid;
                if GetIfEntry2(&mut if_row).is_ok() {
                    let end = if_row
                        .Alias
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(if_row.Alias.len());
                    let alias = String::from_utf16_lossy(&if_row.Alias[..end]);
                    if !alias.is_empty() {
                        iface_cache.insert(row.InterfaceIndex, alias.clone());
                        Some(alias)
                    } else {
                        None
                    }
                } else {
                    None
                }
            };

            let (state_label, reachable) = match row.State.0 {
                5 => ("REACHABLE", true),
                6 => ("PERMANENT", true),
                3 => ("DELAY", true),
                2 => ("PROBE", true),
                4 => ("STALE", false),
                1 => ("INCOMPLETE", false),
                0 => ("UNREACHABLE", false),
                _ => ("UNKNOWN", false),
            };

            if state_label == "UNREACHABLE" && mac.is_none() {
                continue;
            }

            out.push(NeighborEntry {
                ip_address: ip_str,
                is_ipv6: is_v6,
                mac_address: mac,
                interface_name: iface_name,
                state: state_label.to_string(),
                is_reachable_state: reachable,
                rtt_ms: None,
                source: "Windows IP Helper (GetIpNetTable2)".to_string(),
            });
        }
    }

    out
}

#[cfg(target_os = "windows")]
pub fn read_windows_hosts_hints() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let sys_root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
    let hosts_path = format!("{}\\System32\\drivers\\etc\\hosts", sys_root);
    if let Ok(raw) = std::fs::read_to_string(hosts_path) {
        for line in raw.lines() {
            let trimmed = line.split('#').next().unwrap_or("").trim();
            if trimmed.is_empty() {
                continue;
            }
            let cols: Vec<&str> = trimmed.split_whitespace().collect();
            if cols.len() >= 2 && cols[0].parse::<std::net::IpAddr>().is_ok() {
                let host = cols[1].trim();
                if !host.is_empty() && !host.eq_ignore_ascii_case("localhost") {
                    map.entry(cols[0].to_string())
                        .or_insert_with(|| host.to_string());
                }
            }
        }
    }
    map
}
