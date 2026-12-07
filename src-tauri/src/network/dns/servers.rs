use super::models::{DnsCacheInfo, DnsServer, DnsServerConfiguration, DnsServerRole};
use crate::models::NetworkInterface;
use std::collections::HashSet;

#[cfg(target_os = "linux")]
use super::linux::{collect_linux_dns_cache, discover_linux_dns};
#[cfg(target_os = "windows")]
use super::windows::{collect_windows_dns_cache, discover_windows_dns};

pub fn collect_dns_server_configuration(
    interfaces: &[NetworkInterface],
) -> DnsServerConfiguration {
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    #[cfg(target_os = "linux")]
    let (mut servers, search_domains, os_source, enc_cfg, enc_note_opt, mut warnings) = {
        let d = discover_linux_dns(interfaces);
        (
            d.servers,
            d.search_domains,
            d.source,
            d.encrypted_dns_configured,
            d.encrypted_dns_note,
            d.warnings,
        )
    };

    #[cfg(target_os = "windows")]
    let (mut servers, search_domains, os_source, enc_cfg, enc_note_opt, mut warnings) = {
        let d = discover_windows_dns(interfaces);
        (
            d.servers,
            d.search_domains,
            d.source,
            d.encrypted_dns_configured,
            d.encrypted_dns_note,
            d.warnings,
        )
    };

    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    let (mut servers, search_domains, os_source, enc_cfg, enc_note_opt, mut warnings): (
        Vec<DnsServer>,
        Vec<String>,
        String,
        bool,
        Option<String>,
        Vec<String>,
    ) = (
        Vec::new(),
        Vec::new(),
        "unsupported".to_string(),
        false,
        None,
        vec!["DNS server discovery is supported on Linux and Windows.".to_string()],
    );

    // Ensure any interface-level DNS servers from NetworkInterface are merged if missing
    let mut seen: HashSet<(String, Option<String>)> = servers
        .iter()
        .map(|s| (s.address.clone(), s.interface_name.clone()))
        .collect();
    for iface in interfaces {
        let is_vpn = iface.r#type == "vpn";
        for addr in &iface.dns_servers {
            let trimmed = addr.trim();
            if !trimmed.is_empty() && seen.insert((trimmed.to_string(), Some(iface.name.clone()))) {
                let role = if super::linux::is_local_stub_ip(trimmed) {
                    DnsServerRole::LocalStub
                } else if is_vpn {
                    DnsServerRole::Vpn
                } else {
                    DnsServerRole::Interface
                };
                servers.push(DnsServer {
                    address: trimmed.to_string(),
                    port: 53,
                    role,
                    interface_name: Some(iface.name.clone()),
                    protocol: "UDP/TCP".to_string(),
                    is_primary: false,
                    is_reachable: None,
                    last_response_time_ms: None,
                    source: "Interface Config".to_string(),
                    doh_template: None,
                    notes: None,
                });
            }
        }
    }

    let stub_addresses: Vec<String> = servers
        .iter()
        .filter(|s| s.role == DnsServerRole::LocalStub)
        .map(|s| s.address.clone())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();

    let local_stub_detected = !stub_addresses.is_empty();
    let vpn_dns_detected = servers.iter().any(|s| s.role == DnsServerRole::Vpn);

    if local_stub_detected {
        warnings.push(format!(
            "Local stub resolver detected ({}). Capturing only loopback may hide upstream DNS server hops unless monitoring the physical/VPN interface as well.",
            stub_addresses.join(", ")
        ));
    }

    let encrypted_dns_note = enc_note_opt.unwrap_or_else(|| {
        "Plaintext DNS (UDP/TCP) can be inspected via packet capture. Browser or OS DoH (HTTPS), DoT (TLS 853), DoQ, or tunnel-encrypted VPN DNS traffic is not decrypted."
            .to_string()
    });

    DnsServerConfiguration {
        servers,
        search_domains,
        local_stub_detected,
        stub_addresses,
        vpn_dns_detected,
        encrypted_dns_configured: enc_cfg,
        encrypted_dns_note,
        os_source,
        warnings,
        timestamp_ms: now_ms,
    }
}

pub fn collect_os_dns_cache() -> DnsCacheInfo {
    #[cfg(target_os = "linux")]
    {
        return collect_linux_dns_cache();
    }

    #[cfg(target_os = "windows")]
    {
        return collect_windows_dns_cache();
    }

    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        DnsCacheInfo {
            supported: false,
            source: "unavailable".to_string(),
            cache_hits: None,
            cache_misses: None,
            current_cache_size: None,
            entries_available: false,
            entries: Vec::new(),
            limitation_note: "OS DNS cache inspection is supported on Linux and Windows."
                .to_string(),
            timestamp_ms: 0,
        }
    }
}
