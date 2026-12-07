use super::models::{DnsCacheInfo, DnsServer, DnsServerRole};
use crate::models::NetworkInterface;
use std::collections::HashSet;
use std::fs;
use std::process::Command;

#[derive(Debug, Clone, Default)]
pub struct LinuxDnsDiscovery {
    pub servers: Vec<DnsServer>,
    pub search_domains: Vec<String>,
    pub source: String,
    pub encrypted_dns_configured: bool,
    pub encrypted_dns_note: Option<String>,
    pub warnings: Vec<String>,
}

pub fn is_local_stub_ip(addr: &str) -> bool {
    let trimmed = addr.trim();
    trimmed == "127.0.0.53"
        || trimmed == "127.0.0.54"
        || trimmed == "127.0.0.1"
        || trimmed == "::1"
        || trimmed.starts_with("127.0.0.")
}

pub fn is_vpn_interface_name(name: &str, interfaces: &[NetworkInterface]) -> bool {
    if let Some(found) = interfaces.iter().find(|i| i.name == name) {
        if found.r#type == "vpn" {
            return true;
        }
    }
    let lower = name.to_ascii_lowercase();
    lower.starts_with("wg")
        || lower.starts_with("tun")
        || lower.starts_with("tap")
        || lower.starts_with("ppp")
        || lower.contains("vpn")
        || lower.contains("tailscale")
        || lower.contains("nordlynx")
        || lower.contains("proton")
}

/// Parses `/etc/resolv.conf` or `/run/systemd/resolve/resolv.conf` text cleanly without panicking.
pub fn parse_resolv_conf(content: &str, source_label: &str) -> (Vec<DnsServer>, Vec<String>) {
    let mut servers = Vec::new();
    let mut search_domains = Vec::new();
    let mut seen = HashSet::new();

    for raw_line in content.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        let mut parts = line.split_whitespace();
        let Some(keyword) = parts.next() else {
            continue;
        };
        match keyword {
            "nameserver" => {
                if let Some(addr_raw) = parts.next() {
                    let addr = addr_raw.split('%').next().unwrap_or(addr_raw).trim().to_string();
                    if !addr.is_empty() && seen.insert(addr.clone()) {
                        let is_stub = is_local_stub_ip(&addr);
                        servers.push(DnsServer {
                            address: addr,
                            port: 53,
                            role: if is_stub {
                                DnsServerRole::LocalStub
                            } else {
                                DnsServerRole::Upstream
                            },
                            interface_name: None,
                            protocol: "UDP/TCP".to_string(),
                            is_primary: servers.is_empty(),
                            is_reachable: None,
                            last_response_time_ms: None,
                            source: source_label.to_string(),
                            doh_template: None,
                            notes: if is_stub {
                                Some("Local stub resolver (forwards to upstream servers)".to_string())
                            } else {
                                None
                            },
                        });
                    }
                }
            }
            "search" | "domain" => {
                for dom in parts {
                    let cleaned = dom.trim().to_string();
                    if !cleaned.is_empty() && !search_domains.contains(&cleaned) {
                        search_domains.push(cleaned);
                    }
                }
            }
            _ => {}
        }
    }

    (servers, search_domains)
}

/// Parses `resolvectl status` output into Global + Link DNS servers, search domains, and DoT mode.
pub fn parse_resolvectl_status(
    output: &str,
    interfaces: &[NetworkInterface],
) -> LinuxDnsDiscovery {
    let mut discovery = LinuxDnsDiscovery {
        source: "systemd-resolved (resolvectl)".to_string(),
        ..Default::default()
    };
    let mut current_iface: Option<String> = None;
    let mut dot_enabled = false;
    let mut seen: HashSet<(String, Option<String>)> = HashSet::new();
    let mut in_dns_servers_cont = false;
    let mut in_domain_cont = false;

    for raw_line in output.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            in_dns_servers_cont = false;
            in_domain_cont = false;
            continue;
        }

        if raw_line.starts_with("Global") {
            current_iface = None;
            in_dns_servers_cont = false;
            in_domain_cont = false;
            continue;
        }

        if let Some(rest) = raw_line.strip_prefix("Link ") {
            // Format: "Link 2 (eth0)" or "Link 3 (wlan0)"
            if let (Some(l), Some(r)) = (rest.find('('), rest.find(')')) {
                if r > l + 1 {
                    current_iface = Some(rest[l + 1..r].trim().to_string());
                }
            }
            in_dns_servers_cont = false;
            in_domain_cont = false;
            continue;
        }

        if trimmed.starts_with("DNSOverTLS setting:") {
            let val = trimmed.split(':').nth(1).unwrap_or("").trim().to_ascii_lowercase();
            if val == "yes" || val == "opportunistic" {
                dot_enabled = true;
                discovery.encrypted_dns_note = Some(format!(
                    "systemd-resolved DNSOverTLS setting is '{}'. Encrypted DoT queries cannot be inspected via plaintext packet capture.",
                    val
                ));
            }
            in_dns_servers_cont = false;
            in_domain_cont = false;
            continue;
        }

        if let Some(val) = trimmed
            .strip_prefix("Current DNS Server:")
            .or_else(|| trimmed.strip_prefix("DNS Servers:"))
            .or_else(|| trimmed.strip_prefix("Fallback DNS Servers:"))
        {
            let is_primary = trimmed.starts_with("Current DNS Server:");
            let is_fallback = trimmed.starts_with("Fallback DNS Servers:");
            in_dns_servers_cont = !is_primary;
            in_domain_cont = false;

            for token in val.split_whitespace() {
                add_resolvectl_server(
                    token,
                    &current_iface,
                    is_primary,
                    is_fallback,
                    dot_enabled,
                    interfaces,
                    &mut seen,
                    &mut discovery.servers,
                );
            }
            continue;
        }

        if let Some(val) = trimmed.strip_prefix("DNS Domain:") {
            in_domain_cont = true;
            in_dns_servers_cont = false;
            for dom in val.split_whitespace() {
                let d = dom.trim_start_matches('~').to_string();
                if !d.is_empty() && d != "." && !discovery.search_domains.contains(&d) {
                    discovery.search_domains.push(d);
                }
            }
            continue;
        }

        if trimmed.contains(':') {
            in_dns_servers_cont = false;
            in_domain_cont = false;
            continue;
        }

        if in_dns_servers_cont {
            for token in trimmed.split_whitespace() {
                add_resolvectl_server(
                    token,
                    &current_iface,
                    false,
                    false,
                    dot_enabled,
                    interfaces,
                    &mut seen,
                    &mut discovery.servers,
                );
            }
        } else if in_domain_cont {
            for dom in trimmed.split_whitespace() {
                let d = dom.trim_start_matches('~').to_string();
                if !d.is_empty() && d != "." && !discovery.search_domains.contains(&d) {
                    discovery.search_domains.push(d);
                }
            }
        }
    }

    discovery.encrypted_dns_configured = dot_enabled;
    discovery
}

fn add_resolvectl_server(
    raw_token: &str,
    iface: &Option<String>,
    is_primary: bool,
    is_fallback: bool,
    dot_enabled: bool,
    interfaces: &[NetworkInterface],
    seen: &mut HashSet<(String, Option<String>)>,
    out: &mut Vec<DnsServer>,
) {
    // Strip optional `#sni` and `%ifname`
    let before_hash = raw_token.split('#').next().unwrap_or(raw_token);
    let addr = before_hash.split('%').next().unwrap_or(before_hash).trim();
    if addr.is_empty() || addr.parse::<std::net::IpAddr>().is_err() {
        return;
    }

    if !seen.insert((addr.to_string(), iface.clone())) {
        if is_primary {
            if let Some(existing) = out
                .iter_mut()
                .find(|s| s.address == addr && s.interface_name == *iface)
            {
                existing.is_primary = true;
            }
        }
        return;
    }

    let role = if is_local_stub_ip(addr) {
        DnsServerRole::LocalStub
    } else if let Some(ref ifname) = iface {
        if is_vpn_interface_name(ifname, interfaces) {
            DnsServerRole::Vpn
        } else {
            DnsServerRole::Interface
        }
    } else {
        DnsServerRole::Upstream
    };

    out.push(DnsServer {
        address: addr.to_string(),
        port: if dot_enabled { 853 } else { 53 },
        role,
        interface_name: iface.clone(),
        protocol: if dot_enabled {
            "DoT / UDP".to_string()
        } else {
            "UDP/TCP".to_string()
        },
        is_primary,
        is_reachable: None,
        last_response_time_ms: None,
        source: "systemd-resolved (resolvectl)".to_string(),
        doh_template: None,
        notes: if is_fallback {
            Some("Configured fallback DNS server".to_string())
        } else if role == DnsServerRole::Vpn {
            Some("DNS configured on VPN tunnel interface".to_string())
        } else {
            None
        },
    });
}

/// Parses `resolvectl statistics` output for OS-exposed DNS cache metrics.
pub fn parse_resolvectl_statistics(output: &str) -> DnsCacheInfo {
    let mut hits: Option<u64> = None;
    let mut misses: Option<u64> = None;
    let mut size: Option<u64> = None;

    for line in output.lines() {
        let lower = line.to_ascii_lowercase();
        if let Some((_, rhs)) = line.split_once(':') {
            let num = rhs
                .trim()
                .split_whitespace()
                .next()
                .and_then(|s| s.parse::<u64>().ok());
            if lower.contains("current cache size") {
                size = num;
            } else if lower.contains("cache hits") {
                hits = num;
            } else if lower.contains("cache misses") {
                misses = num;
            }
        }
    }

    let supported = hits.is_some() || misses.is_some() || size.is_some();
    DnsCacheInfo {
        supported,
        source: if supported {
            "systemd-resolved (resolvectl statistics)".to_string()
        } else {
            "unavailable".to_string()
        },
        cache_hits: hits,
        cache_misses: misses,
        current_cache_size: size,
        entries_available: false,
        entries: Vec::new(),
        limitation_note: if supported {
            "systemd-resolved exposes aggregate DNS cache size, hits, and misses, but does not expose individual cached domain entries without debug signaling."
                .to_string()
        } else {
            "systemd-resolved cache statistics are not available on this host.".to_string()
        },
        timestamp_ms: now_ms(),
    }
}

pub fn discover_linux_dns(interfaces: &[NetworkInterface]) -> LinuxDnsDiscovery {
    let mut combined = LinuxDnsDiscovery::default();
    let mut sources = Vec::new();

    // 1. Query `resolvectl status` via safe arg array
    if let Ok(output) = Command::new("resolvectl").arg("status").output() {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            let parsed = parse_resolvectl_status(&text, interfaces);
            if !parsed.servers.is_empty() {
                sources.push("resolvectl".to_string());
                combined.servers.extend(parsed.servers);
            }
            for dom in parsed.search_domains {
                if !combined.search_domains.contains(&dom) {
                    combined.search_domains.push(dom);
                }
            }
            combined.encrypted_dns_configured |= parsed.encrypted_dns_configured;
            if combined.encrypted_dns_note.is_none() {
                combined.encrypted_dns_note = parsed.encrypted_dns_note;
            }
        }
    }

    // 2. Check `/run/systemd/resolve/resolv.conf` for real upstream servers behind local stub
    if let Ok(upstream_resolv) = fs::read_to_string("/run/systemd/resolve/resolv.conf") {
        let (upstreams, domains) =
            parse_resolv_conf(&upstream_resolv, "/run/systemd/resolve/resolv.conf");
        if !upstreams.is_empty() {
            sources.push("/run/systemd/resolve/resolv.conf".to_string());
        }
        for srv in upstreams {
            if !combined.servers.iter().any(|s| s.address == srv.address) {
                combined.servers.push(srv);
            }
        }
        for dom in domains {
            if !combined.search_domains.contains(&dom) {
                combined.search_domains.push(dom);
            }
        }
    }

    // 3. Always read `/etc/resolv.conf` (captures stub resolver 127.0.0.53 or direct upstream config)
    if let Ok(etc_resolv) = fs::read_to_string("/etc/resolv.conf") {
        let (etc_servers, domains) = parse_resolv_conf(&etc_resolv, "/etc/resolv.conf");
        if !etc_servers.is_empty() {
            sources.push("/etc/resolv.conf".to_string());
        }
        for srv in etc_servers {
            if !combined.servers.iter().any(|s| s.address == srv.address) {
                combined.servers.push(srv);
            }
        }
        for dom in domains {
            if !combined.search_domains.contains(&dom) {
                combined.search_domains.push(dom);
            }
        }
    }

    // 4. NetworkManager (`nmcli -t -f DEVICE,IP4.DNS,IP6.DNS dev show`) if no per-interface entries found yet
    if let Ok(nm_out) = Command::new("nmcli")
        .args(["-t", "-f", "GENERAL.DEVICE,IP4.DNS,IP6.DNS", "device", "show"])
        .output()
    {
        if nm_out.status.success() {
            let text = String::from_utf8_lossy(&nm_out.stdout);
            let mut active_dev: Option<String> = None;
            let mut found_nm = false;
            for line in text.lines() {
                if let Some((k, v)) = line.split_once(':') {
                    let val = v.trim();
                    if k == "GENERAL.DEVICE" {
                        active_dev = if val.is_empty() {
                            None
                        } else {
                            Some(val.to_string())
                        };
                    } else if (k.starts_with("IP4.DNS") || k.starts_with("IP6.DNS"))
                        && !val.is_empty()
                    {
                        found_nm = true;
                        let is_vpn = active_dev
                            .as_deref()
                            .map(|d| is_vpn_interface_name(d, interfaces))
                            .unwrap_or(false);
                        let role = if is_local_stub_ip(val) {
                            DnsServerRole::LocalStub
                        } else if is_vpn {
                            DnsServerRole::Vpn
                        } else if active_dev.is_some() {
                            DnsServerRole::Interface
                        } else {
                            DnsServerRole::Upstream
                        };
                        if !combined
                            .servers
                            .iter()
                            .any(|s| s.address == val && s.interface_name == active_dev)
                        {
                            combined.servers.push(DnsServer {
                                address: val.to_string(),
                                port: 53,
                                role,
                                interface_name: active_dev.clone(),
                                protocol: "UDP/TCP".to_string(),
                                is_primary: combined.servers.is_empty(),
                                is_reachable: None,
                                last_response_time_ms: None,
                                source: "NetworkManager (nmcli)".to_string(),
                                doh_template: None,
                                notes: if is_vpn {
                                    Some("DNS configured on VPN interface".to_string())
                                } else {
                                    None
                                },
                            });
                        }
                    }
                }
            }
            if found_nm {
                sources.push("nmcli".to_string());
            }
        }
    }

    combined.source = if sources.is_empty() {
        "unavailable".to_string()
    } else {
        sources.join(" + ")
    };

    if combined.servers.is_empty() {
        combined.warnings.push(
            "No system DNS servers were discovered from resolvectl, /etc/resolv.conf, or NetworkManager."
                .to_string(),
        );
    }

    combined
}

pub fn collect_linux_dns_cache() -> DnsCacheInfo {
    if let Ok(output) = Command::new("resolvectl").arg("statistics").output() {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            return parse_resolvectl_statistics(&text);
        }
    }

    DnsCacheInfo {
        supported: false,
        source: "unavailable".to_string(),
        cache_hits: None,
        cache_misses: None,
        current_cache_size: None,
        entries_available: false,
        entries: Vec::new(),
        limitation_note:
            "Linux glibc nsswitch does not maintain a central queryable DNS cache unless systemd-resolved, dnsmasq, or nscd is active and exposing statistics."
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
