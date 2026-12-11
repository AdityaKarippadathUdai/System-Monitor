use super::models::{DnsCacheEntry, DnsCacheInfo, DnsServer, DnsServerRole};
use crate::models::NetworkInterface;
use std::collections::HashSet;

#[derive(Debug, Clone, Default)]
pub struct WindowsDnsDiscovery {
    pub servers: Vec<DnsServer>,
    pub search_domains: Vec<String>,
    pub source: String,
    pub encrypted_dns_configured: bool,
    pub encrypted_dns_note: Option<String>,
    pub warnings: Vec<String>,
}

pub fn discover_windows_dns(interfaces: &[NetworkInterface]) -> WindowsDnsDiscovery {
    let mut discovery = WindowsDnsDiscovery::default();
    let mut seen: HashSet<(String, Option<String>)> = HashSet::new();
    let mut sources = Vec::new();

    // 1. Primary source: per-interface DNS servers already collected by GetAdaptersAddresses in interfaces.rs
    for iface in interfaces {
        if iface.dns_servers.is_empty() {
            continue;
        }
        if !sources.contains(&"GetAdaptersAddresses".to_string()) {
            sources.push("GetAdaptersAddresses".to_string());
        }
        let is_vpn = iface.r#type == "vpn"
            || iface.name.to_ascii_lowercase().contains("vpn")
            || iface.display_name.to_ascii_lowercase().contains("vpn")
            || iface.display_name.to_ascii_lowercase().contains("wireguard")
            || iface.display_name.to_ascii_lowercase().contains("openvpn")
            || iface.display_name.to_ascii_lowercase().contains("tailscale");

        for (idx, addr) in iface.dns_servers.iter().enumerate() {
            let trimmed = addr.trim();
            if trimmed.is_empty() {
                continue;
            }
            if !seen.insert((trimmed.to_string(), Some(iface.name.clone()))) {
                continue;
            }
            let is_stub = trimmed == "127.0.0.1" || trimmed == "::1";
            let role = if is_stub {
                DnsServerRole::LocalStub
            } else if is_vpn {
                DnsServerRole::Vpn
            } else {
                DnsServerRole::Interface
            };
            discovery.servers.push(DnsServer {
                address: trimmed.to_string(),
                port: 53,
                role,
                interface_name: Some(iface.name.clone()),
                protocol: "UDP/TCP".to_string(),
                is_primary: idx == 0 && iface.is_up,
                is_reachable: None,
                last_response_time_ms: None,
                source: "Windows IP Helper (GetAdaptersAddresses)".to_string(),
                doh_template: None,
                notes: if is_vpn {
                    Some("VPN adapter DNS configuration".to_string())
                } else {
                    None
                },
            });
        }
    }

    // 2. Windows Registry DoH & search suffix inspection
    #[cfg(target_os = "windows")]
    {
        inspect_windows_registry_dns(&mut discovery, &mut sources);
    }

    discovery.source = if sources.is_empty() {
        "unavailable".to_string()
    } else {
        sources.join(" + ")
    };

    if discovery.servers.is_empty() {
        discovery.warnings.push(
            "No DNS server addresses were reported by Windows network adapters.".to_string(),
        );
    }

    discovery
}

#[cfg(target_os = "windows")]
fn inspect_windows_registry_dns(discovery: &mut WindowsDnsDiscovery, sources: &mut Vec<String>) {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE,
        KEY_READ, REG_EXPAND_SZ, REG_SZ, REG_VALUE_TYPE,
    };

    fn to_wide(s: &str) -> Vec<u16> {
        use std::os::windows::ffi::OsStrExt;
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn read_reg_sz(hkey: HKEY, name: &str) -> Option<String> {
        let wname = to_wide(name);
        let mut typ = REG_VALUE_TYPE::default();
        let mut size = 0u32;
        let rc = unsafe {
            RegQueryValueExW(
                hkey,
                PCWSTR(wname.as_ptr()),
                None,
                Some(&mut typ),
                None,
                Some(&mut size),
            )
        };
        if rc.is_err() || size < 2 || size > 4096 || (typ != REG_SZ && typ != REG_EXPAND_SZ) {
            return None;
        }
        let mut buf = vec![0u16; (size as usize) / 2 + 1];
        let rc2 = unsafe {
            RegQueryValueExW(
                hkey,
                PCWSTR(wname.as_ptr()),
                None,
                Some(&mut typ),
                Some(buf.as_mut_ptr() as *mut u8),
                Some(&mut size),
            )
        };
        if rc2.is_err() || size < 2 || (typ != REG_SZ && typ != REG_EXPAND_SZ) {
            return None;
        }
        let actual_len = (size as usize / 2).min(buf.len());
        let end = buf[..actual_len]
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(actual_len);
        let val = String::from_utf16_lossy(&buf[..end]).trim().to_string();
        if val.is_empty() {
            None
        } else {
            Some(val)
        }
    }

    unsafe {
        // Read Tcpip Parameters SearchList
        let tcpip_path = to_wide("SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters");
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(tcpip_path.as_ptr()),
            0,
            KEY_READ,
            &mut hkey,
        )
        .is_ok()
        {
            if let Some(search_list) = read_reg_sz(hkey, "SearchList") {
                for dom in search_list.split([',', ' ']) {
                    let trimmed = dom.trim().to_string();
                    if !trimmed.is_empty() && !discovery.search_domains.contains(&trimmed) {
                        discovery.search_domains.push(trimmed);
                    }
                }
            }
            let _ = RegCloseKey(hkey);
        }

        // Check configured Windows 11 DoH server entries under Dnscache\InterfaceSpecificParameters or DohWellKnownServers
        let doh_path = to_wide(
            "SYSTEM\\CurrentControlSet\\Services\\Dnscache\\Parameters\\DohWellKnownServers",
        );
        let mut doh_key = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(doh_path.as_ptr()),
            0,
            KEY_READ,
            &mut doh_key,
        )
        .is_ok()
        {
            let mut matched_doh_addrs: Vec<(String, Option<String>)> = Vec::new();
            let mut idx = 0u32;
            loop {
                let mut name_buf = [0u16; 128];
                let mut name_len = name_buf.len() as u32;
                let rc = RegEnumKeyExW(
                    doh_key,
                    idx,
                    windows::core::PWSTR(name_buf.as_mut_ptr()),
                    &mut name_len,
                    None,
                    windows::core::PWSTR::null(),
                    None,
                    None,
                );
                if rc.is_err() {
                    break;
                }
                idx += 1;
                let sub_name = String::from_utf16_lossy(&name_buf[..name_len as usize]);
                if discovery.servers.iter().any(|s| s.address == sub_name) {
                    let sub_w = to_wide(&sub_name);
                    let mut sub_key = HKEY::default();
                    let tmpl = if RegOpenKeyExW(
                        doh_key,
                        PCWSTR(sub_w.as_ptr()),
                        0,
                        KEY_READ,
                        &mut sub_key,
                    )
                    .is_ok()
                    {
                        let t = read_reg_sz(sub_key, "Template");
                        let _ = RegCloseKey(sub_key);
                        t
                    } else {
                        None
                    };
                    matched_doh_addrs.push((sub_name, tmpl));
                }
            }
            let _ = RegCloseKey(doh_key);

            if !matched_doh_addrs.is_empty() {
                if !sources.contains(&"Windows Registry".to_string()) {
                    sources.push("Windows Registry".to_string());
                }
                for (addr, tmpl) in matched_doh_addrs {
                    for srv in discovery.servers.iter_mut().filter(|s| s.address == addr) {
                        if let Some(ref t) = tmpl {
                            srv.doh_template = Some(t.clone());
                            srv.notes = Some(
                                "Known Windows DoH template present (check adapter DoH policy in Windows Settings)"
                                    .to_string(),
                            );
                        }
                    }
                }
            }
        }
    }
}

/// Safely reads Windows DNS Client resolver cache entries via `dnsapi.dll` (`DnsGetCacheDataTable`).
/// Strictly read-only: never flushes or modifies OS cache.
pub fn collect_windows_dns_cache() -> DnsCacheInfo {
    #[cfg(target_os = "windows")]
    {
        return unsafe { read_windows_dns_cache_table() };
    }

    #[cfg(not(target_os = "windows"))]
    {
        DnsCacheInfo {
            supported: false,
            source: "unavailable".to_string(),
            cache_hits: None,
            cache_misses: None,
            current_cache_size: None,
            entries_available: false,
            entries: Vec::new(),
            limitation_note: "Windows DNS cache API is only available on Windows.".to_string(),
            timestamp_ms: now_ms(),
        }
    }
}

#[cfg(target_os = "windows")]
unsafe fn read_windows_dns_cache_table() -> DnsCacheInfo {
    use std::ffi::{c_char, c_int, c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;

    #[repr(C)]
    struct DnsCacheDataEntry {
        next: *mut DnsCacheDataEntry,
        psz_name: *mut u16,
        w_type: u16,
        w_data_length: u16,
        dw_flags: u32,
    }

    extern "system" {
        fn LoadLibraryW(lpLibFileName: *const u16) -> *mut c_void;
        fn FreeLibrary(hLibModule: *mut c_void) -> i32;
        fn GetProcAddress(hModule: *mut c_void, lpProcName: *const c_char) -> *mut c_void;
    }

    type FnDnsGetCacheDataTable = unsafe extern "system" fn(*mut *mut DnsCacheDataEntry) -> c_int;
    type FnDnsRecordListFree = unsafe extern "system" fn(*mut c_void, c_int);

    let dll_w: Vec<u16> = OsStr::new("dnsapi.dll")
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let hmod = LoadLibraryW(dll_w.as_ptr());
    if hmod.is_null() {
        return DnsCacheInfo {
            supported: false,
            source: "unavailable".to_string(),
            cache_hits: None,
            cache_misses: None,
            current_cache_size: None,
            entries_available: false,
            entries: Vec::new(),
            limitation_note: "Failed to load dnsapi.dll for Windows DNS cache inspection."
                .to_string(),
            timestamp_ms: now_ms(),
        };
    }

    let sym_get =
        GetProcAddress(hmod, b"DnsGetCacheDataTable\0".as_ptr() as *const c_char);
    let sym_free =
        GetProcAddress(hmod, b"DnsRecordListFree\0".as_ptr() as *const c_char);

    if sym_get.is_null() {
        FreeLibrary(hmod);
        return DnsCacheInfo {
            supported: false,
            source: "unavailable".to_string(),
            cache_hits: None,
            cache_misses: None,
            current_cache_size: None,
            entries_available: false,
            entries: Vec::new(),
            limitation_note: "DnsGetCacheDataTable symbol is unavailable on this Windows version."
                .to_string(),
            timestamp_ms: now_ms(),
        };
    }

    let get_table: FnDnsGetCacheDataTable = std::mem::transmute(sym_get);
    let free_list: Option<FnDnsRecordListFree> = if sym_free.is_null() {
        None
    } else {
        Some(std::mem::transmute(sym_free))
    };

    let mut head: *mut DnsCacheDataEntry = std::ptr::null_mut();
    let ok = get_table(&mut head);
    let mut entries: Vec<DnsCacheEntry> = Vec::new();
    let mut count = 0u64;

    if ok != 0 && !head.is_null() {
        let mut cur = head;
        while !cur.is_null() && count < 2000 {
            let entry = &*cur;
            count += 1;
            if entries.len() < 250 && !entry.psz_name.is_null() {
                let mut len = 0usize;
                while len < 256 && *entry.psz_name.add(len) != 0 {
                    len += 1;
                }
                let name = String::from_utf16_lossy(std::slice::from_raw_parts(entry.psz_name, len));
                entries.push(DnsCacheEntry {
                    name,
                    record_type: Some(super::parser::dns_type_name(entry.w_type)),
                    flags: Some(entry.dw_flags),
                    data_preview: None,
                });
            }
            cur = entry.next;
        }
        if let Some(f) = free_list {
            // DnsFreeRecordList = 1
            f(head as *mut c_void, 1);
        }
    }

    FreeLibrary(hmod);

    DnsCacheInfo {
        supported: true,
        source: "Windows DNS Client (dnsapi.dll DnsGetCacheDataTable)".to_string(),
        cache_hits: None,
        cache_misses: None,
        current_cache_size: Some(count),
        entries_available: !entries.is_empty(),
        entries,
        limitation_note:
            "Windows DNS Client exposes active cached entry names/types via DnsGetCacheDataTable, but does not expose global cache hit/miss counters."
                .to_string(),
        timestamp_ms: now_ms(),
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
