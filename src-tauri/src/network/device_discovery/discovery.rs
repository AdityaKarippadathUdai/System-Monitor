use super::arp::{merge_arp_into_neighbor_entries, probe_local_arp, ArpProbeResult};
use super::availability::record_probe_sample;
use super::device_identification::identify_device;
use super::history::{compute_display_name, effective_category, DeviceHistoryStore};
use super::hostname::{resolve_device_names, HostHintCaches};
use super::icmp::probe_icmp;
use super::mac_vendor::{normalize_mac, OuiVendorDatabase};
use super::models::*;
use super::neighbor_table::{
    build_discovery_interfaces, collect_neighbor_table, compute_ipv4_subnet,
    filter_valid_neighbor_ip, is_authorized_local_ipv4,
};
use super::tcp_probe::probe_tcp_ports;
use crate::models::NetworkInterface;
use crate::network::security::models::{
    DetectionKind, SecurityCategory, SecurityEvidence, SecuritySeverity,
};
use crate::network::security::port_monitor::SecurityFindingCandidate;
use std::collections::HashMap;
use std::net::Ipv4Addr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::sync::Semaphore;

pub struct DiscoveryScanResult {
    pub newly_discovered: Vec<NetworkDevice>,
    pub updated_devices: Vec<NetworkDevice>,
    pub new_events: Vec<DeviceEvent>,
    pub security_candidates: Vec<SecurityFindingCandidate>,
    pub scan_duration_ms: u64,
    pub cancelled: bool,
    pub total_probed: usize,
}

#[derive(Clone)]
pub(super) struct RawObservedHost {
    ipv4: Option<String>,
    ipv6: Option<String>,
    mac: Option<String>,
    interface_name: String,
    subnet: Option<String>,
    is_gateway: bool,
    is_local_host: bool,
    sources: Vec<String>,
    reachable: bool,
    rtt_ms: Option<f32>,
    services: Vec<DeviceService>,
}

pub fn pick_discovery_interface(
    interfaces: &[DeviceDiscoveryInterface],
    requested: Option<&str>,
) -> Option<DeviceDiscoveryInterface> {
    if let Some(req) = requested.map(str::trim).filter(|s| !s.is_empty() && *s != "auto") {
        if let Some(found) = interfaces.iter().find(|i| i.name == req) {
            return Some(found.clone());
        }
    }
    interfaces
        .iter()
        .find(|i| i.scannable && i.gateway.is_some())
        .or_else(|| interfaces.iter().find(|i| i.scannable))
        .or_else(|| interfaces.iter().find(|i| i.is_up && i.interface_type != "loopback"))
        .cloned()
}

pub fn build_local_network_info(
    iface: Option<&DeviceDiscoveryInterface>,
    scanning: bool,
    paused_for_load: bool,
    last_scan_ms: Option<u64>,
) -> Option<LocalNetworkInfo> {
    let iface = iface?;
    let host_est = if let (Some(ip4), Some(mask)) = (&iface.ip4, &iface.subnet_mask) {
        compute_ipv4_subnet(ip4, mask)
            .map(|(_, _, _, hosts)| hosts.len())
            .unwrap_or(0)
    } else {
        0
    };
    let status_label = if paused_for_load {
        "Paused (High System CPU Load)".to_string()
    } else if scanning {
        "Scanning local subnet...".to_string()
    } else if !iface.scannable {
        iface
            .unavailable_reason
            .clone()
            .unwrap_or_else(|| "Not ready for active subnet scan".to_string())
    } else {
        "Ready (Local subnet authorized)".to_string()
    };

    Some(LocalNetworkInfo {
        interface_name: iface.name.clone(),
        display_name: iface.display_name.clone(),
        interface_type: iface.interface_type.clone(),
        is_up: iface.is_up,
        ipv4_address: iface.ip4.clone(),
        ipv6_address: iface.ip6.clone(),
        subnet_mask: iface.subnet_mask.clone(),
        cidr_prefix: iface.cidr_prefix,
        network_address: iface.network_address.clone(),
        gateway_ip: iface.gateway.clone(),
        host_count_estimate: host_est,
        scan_status_label: status_label,
        last_scan_timestamp_ms: last_scan_ms,
    })
}

pub(super) async fn execute_discovery_scan<F>(
    raw_interfaces: &[NetworkInterface],
    target_iface_name: Option<String>,
    method: DiscoveryMethod,
    settings: DeviceDiscoverySettings,
    custom_tcp_ports: Option<Vec<u16>>,
    cancel: Arc<AtomicBool>,
    progress_cb: F,
) -> Result<(Vec<RawObservedHost>, usize, bool, u64), String>
where
    F: Fn(DeviceDiscoveryProgress) + Send + Sync + 'static,
{
    let started_ms = now_ms();
    let scan_id = format!("scan-{}", started_ms);
    let d_ifaces = build_discovery_interfaces(raw_interfaces, settings.max_subnet_hosts);
    let selected_iface = pick_discovery_interface(&d_ifaces, target_iface_name.as_deref())
        .ok_or_else(|| "No active non-loopback network interface available for discovery.".to_string())?;

    let mut progress = DeviceDiscoveryProgress {
        scan_id: scan_id.clone(),
        running: true,
        paused_for_system_load: false,
        cancelled: false,
        phase: "Reading OS neighbor table".to_string(),
        percent_complete: 10.0,
        hosts_scanned: 0,
        hosts_total: 0,
        devices_found: 0,
        started_at_ms: Some(started_ms),
        completed_at_ms: None,
        duration_ms: None,
        selected_method: method,
        selected_interface: selected_iface.name.clone(),
    };
    progress_cb(progress.clone());

    let mut neighbors = tokio::task::spawn_blocking(collect_neighbor_table)
        .await
        .map_err(|e| format!("Failed reading neighbor table: {}", e))?;

    // Target host IPv4 list strictly scoped to selected local subnet
    let subnet_hosts: Vec<Ipv4Addr> = if let Some(ref ip4) = selected_iface.ip4 {
        let mask = selected_iface
            .subnet_mask
            .as_deref()
            .unwrap_or("255.255.255.0");
        if let Some((_, _, _, mut hosts)) = compute_ipv4_subnet(ip4, mask) {
            let cap = settings.max_subnet_hosts.clamp(16, 1024);
            hosts.truncate(cap);
            hosts
        } else {
            Vec::new()
        }
    } else {
        Vec::new()
    };

    let local_ip4: Option<Ipv4Addr> = selected_iface.ip4.as_deref().and_then(|s| s.parse().ok());
    let should_arp = matches!(method, DiscoveryMethod::Arp | DiscoveryMethod::Combined);
    let should_icmp = matches!(method, DiscoveryMethod::Icmp | DiscoveryMethod::Combined)
        && settings.enable_icmp_probes;
    let should_tcp = matches!(method, DiscoveryMethod::TcpPorts)
        || (method == DiscoveryMethod::Combined && settings.enable_tcp_port_probes);

    if should_arp && !subnet_hosts.is_empty() && !cancel.load(Ordering::Relaxed) {
        if let Some(src_ip) = local_ip4 {
            progress.phase = "Probing local ARP/neighbor cache".to_string();
            progress.percent_complete = 25.0;
            progress.hosts_total = subnet_hosts.len();
            progress_cb(progress.clone());

            let hosts_clone = subnet_hosts.clone();
            let cancel_clone = cancel.clone();
            let arp_results: Vec<ArpProbeResult> = tokio::task::spawn_blocking(move || {
                let mut found = Vec::new();
                for target in hosts_clone {
                    if cancel_clone.load(Ordering::Relaxed) {
                        break;
                    }
                    if target == src_ip || !is_authorized_local_ipv4(target) {
                        continue;
                    }
                    if let Some(hit) = probe_local_arp(target, src_ip, &cancel_clone) {
                        found.push(hit);
                    }
                }
                found
            })
            .await
            .unwrap_or_default();

            merge_arp_into_neighbor_entries(arp_results, &mut neighbors, &selected_iface.name);

            // Re-read OS neighbor cache once after Linux UDP triggers / SendARP warm-up
            if !cancel.load(Ordering::Relaxed) {
                tokio::time::sleep(tokio::time::Duration::from_millis(120)).await;
                if let Ok(fresh) = tokio::task::spawn_blocking(collect_neighbor_table).await {
                    for entry in fresh {
                        if !neighbors.iter().any(|n| {
                            n.ip_address == entry.ip_address
                                && n.interface_name == entry.interface_name
                        }) {
                            neighbors.push(entry);
                        }
                    }
                }
            }
        }
    }

    // Build initial host map from valid local neighbors + always include local host + gateway
    let mut host_map: HashMap<String, RawObservedHost> = HashMap::new();
    let subnet_cidr = selected_iface.network_address.clone();

    if let Some(ref lip) = selected_iface.ip4 {
        host_map.insert(
            lip.clone(),
            RawObservedHost {
                ipv4: Some(lip.clone()),
                ipv6: selected_iface.ip6.clone(),
                mac: selected_iface.mac.as_deref().and_then(normalize_mac),
                interface_name: selected_iface.name.clone(),
                subnet: subnet_cidr.clone(),
                is_gateway: false,
                is_local_host: true,
                sources: vec!["Local Host Interface".to_string()],
                reachable: true,
                rtt_ms: Some(0.1),
                services: vec![],
            },
        );
    }

    for n in &neighbors {
        if !filter_valid_neighbor_ip(&n.ip_address) {
            continue;
        }
        if let Some(ref iface) = n.interface_name {
            if !iface.eq_ignore_ascii_case(&selected_iface.name) && n.interface_name.is_some() {
                // Keep neighbors belonging to selected interface unless neighbor matches interface subnet
                continue;
            }
        }
        if !n.is_ipv6 {
            if let Ok(v4) = n.ip_address.parse::<Ipv4Addr>() {
                if !is_authorized_local_ipv4(v4) {
                    continue;
                }
            }
        }

        let key = if n.is_ipv6 {
            // Link IPv6 neighbor to matching MAC entry if already discovered
            if let Some(ref m) = n.mac_address {
                if let Some((existing_k, existing)) = host_map
                    .iter_mut()
                    .find(|(_, v)| v.mac.as_deref() == Some(m.as_str()))
                {
                    if existing.ipv6.is_none() {
                        existing.ipv6 = Some(n.ip_address.clone());
                    }
                    if !existing.sources.contains(&n.source) {
                        existing.sources.push(n.source.clone());
                    }
                    let _ = existing_k;
                    continue;
                }
            }
            n.ip_address.clone()
        } else {
            n.ip_address.clone()
        };

        let entry = host_map.entry(key).or_insert_with(|| RawObservedHost {
            ipv4: if n.is_ipv6 { None } else { Some(n.ip_address.clone()) },
            ipv6: if n.is_ipv6 { Some(n.ip_address.clone()) } else { None },
            mac: n.mac_address.clone(),
            interface_name: n
                .interface_name
                .clone()
                .unwrap_or_else(|| selected_iface.name.clone()),
            subnet: subnet_cidr.clone(),
            is_gateway: selected_iface.gateway.as_deref() == Some(n.ip_address.as_str()),
            is_local_host: selected_iface.ip4.as_deref() == Some(n.ip_address.as_str()),
            sources: vec![n.source.clone()],
            reachable: n.is_reachable_state,
            rtt_ms: n.rtt_ms,
            services: vec![],
        });

        if entry.mac.is_none() && n.mac_address.is_some() {
            entry.mac = n.mac_address.clone();
        }
        if !entry.sources.contains(&n.source) {
            entry.sources.push(n.source.clone());
        }
        if n.is_reachable_state {
            entry.reachable = true;
        }
        if entry.rtt_ms.is_none() && n.rtt_ms.is_some() {
            entry.rtt_ms = n.rtt_ms;
        }
    }

    // Optional bounded ICMP probes for active subnet discovery / RTT measurement
    let mut probe_targets: Vec<Ipv4Addr> = Vec::new();
    if method == DiscoveryMethod::Icmp {
        probe_targets = subnet_hosts.clone();
    } else if should_icmp {
        // In combined mode, ping discovered hosts + gateway + small subnet slice
        for h in host_map.values() {
            if let Some(ip) = h.ipv4.as_deref().and_then(|s| s.parse::<Ipv4Addr>().ok()) {
                if !probe_targets.contains(&ip) {
                    probe_targets.push(ip);
                }
            }
        }
        for ip in subnet_hosts.iter().take(settings.max_subnet_hosts.min(256)) {
            if !probe_targets.contains(ip) {
                probe_targets.push(*ip);
            }
        }
    }

    let mut total_probed = 0usize;
    if should_icmp && !probe_targets.is_empty() && !cancel.load(Ordering::Relaxed) {
        progress.phase = format!("ICMP probing {} local hosts", probe_targets.len());
        progress.hosts_total = probe_targets.len();
        progress.percent_complete = 45.0;
        progress.devices_found = host_map.len();
        progress_cb(progress.clone());

        let sem = Arc::new(Semaphore::new(settings.probe_concurrency.clamp(4, 32)));
        let mut tasks = Vec::with_capacity(probe_targets.len());
        let timeout_ms = settings.probe_timeout_ms;

        for target in &probe_targets {
            if cancel.load(Ordering::Relaxed) {
                break;
            }
            let ip = *target;
            let sem_c = sem.clone();
            let cancel_c = cancel.clone();
            tasks.push(tokio::spawn(async move {
                let _permit = sem_c.acquire_owned().await.ok()?;
                if cancel_c.load(Ordering::Relaxed) {
                    return None;
                }
                let ip_str = ip.to_string();
                let rtt = tokio::task::spawn_blocking(move || probe_icmp(&ip_str, timeout_ms))
                    .await
                    .ok()
                    .flatten();
                Some((ip, rtt))
            }));
        }

        let mut completed_count = 0usize;
        for t in tasks {
            if let Ok(Some((ip, rtt_opt))) = t.await {
                completed_count += 1;
                total_probed += 1;
                if let Some(rtt) = rtt_opt {
                    let ip_s = ip.to_string();
                    let entry = host_map.entry(ip_s.clone()).or_insert_with(|| RawObservedHost {
                        ipv4: Some(ip_s.clone()),
                        ipv6: None,
                        mac: None,
                        interface_name: selected_iface.name.clone(),
                        subnet: subnet_cidr.clone(),
                        is_gateway: selected_iface.gateway.as_deref() == Some(ip_s.as_str()),
                        is_local_host: selected_iface.ip4.as_deref() == Some(ip_s.as_str()),
                        sources: vec!["ICMP Probe".to_string()],
                        reachable: true,
                        rtt_ms: Some(rtt),
                        services: vec![],
                    });
                    entry.reachable = true;
                    entry.rtt_ms = Some(rtt);
                    if !entry.sources.iter().any(|s| s == "ICMP Probe") {
                        entry.sources.push("ICMP Probe".to_string());
                    }
                }
                if completed_count % 16 == 0 {
                    progress.hosts_scanned = completed_count;
                    progress.devices_found = host_map.len();
                    progress.percent_complete =
                        45.0 + ((completed_count as f32 / probe_targets.len().max(1) as f32) * 35.0);
                    progress_cb(progress.clone());
                }
            }
        }

        // Refresh neighbor cache once more after ICMP echo so newly responded hosts inherit MACs
        if !cancel.load(Ordering::Relaxed) {
            if let Ok(fresh) = tokio::task::spawn_blocking(collect_neighbor_table).await {
                for n in fresh {
                    if let Some(h) = host_map.get_mut(&n.ip_address) {
                        if h.mac.is_none() && n.mac_address.is_some() {
                            h.mac = n.mac_address;
                        }
                    }
                }
            }
        }
    }

    // Optional conservative TCP port check ONLY on discovered local hosts when user enabled TCP probing
    if should_tcp && !cancel.load(Ordering::Relaxed) {
        let ports = custom_tcp_ports
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| settings.tcp_probe_ports.clone());
        let target_ips: Vec<String> = host_map
            .values()
            .filter(|h| h.reachable && !h.is_local_host)
            .filter_map(|h| h.ipv4.clone())
            .take(64)
            .collect();

        if !target_ips.is_empty() && !ports.is_empty() {
            progress.phase = format!("Checking {} local hosts on configured TCP ports", target_ips.len());
            progress.percent_complete = 85.0;
            progress_cb(progress.clone());

            let ts_now = now_ms();
            for ip in target_ips {
                if cancel.load(Ordering::Relaxed) {
                    break;
                }
                let svcs = probe_tcp_ports(&ip, &ports, settings.probe_timeout_ms, ts_now, &cancel).await;
                if let Some(h) = host_map.get_mut(&ip) {
                    if !svcs.is_empty() {
                        h.reachable = true;
                        if !h.sources.iter().any(|s| s == "TCP Connect") {
                            h.sources.push("TCP Connect".to_string());
                        }
                    }
                    h.services = svcs;
                }
            }
        }
    }

    let cancelled = cancel.load(Ordering::Relaxed);
    let duration_ms = now_ms().saturating_sub(started_ms);
    let observed: Vec<RawObservedHost> = host_map.into_values().collect();
    Ok((observed, total_probed, cancelled, duration_ms))
}

pub(super) fn reconcile_discovery_results(
    store: &mut DeviceHistoryStore,
    oui_db: &OuiVendorDatabase,
    raw_hosts: Vec<RawObservedHost>,
    interface_name: &str,
    scan_duration_ms: u64,
    cancelled: bool,
    total_probed: usize,
) -> DiscoveryScanResult {
    let ts_now = now_ms();
    let hints = HostHintCaches::collect();

    // Clear "new" marker on previously seen entries once a new scan runs
    for dev in store.devices.values_mut() {
        dev.is_new = false;
        dev.ip_changed_recently = false;
        dev.mac_changed_recently = false;
    }

    let mut newly_discovered = Vec::new();
    let mut updated_devices = Vec::new();
    let mut new_events = Vec::new();
    let mut security_candidates = Vec::new();
    let mut seen_ids = Vec::new();

    for raw in raw_hosts {
        let existing_id = store.find_matching_device_id(
            raw.ipv4.as_deref(),
            raw.ipv6.as_deref(),
            raw.mac.as_deref(),
            &raw.interface_name,
        );

        let name_res = resolve_device_names(
            raw.ipv4.as_deref().unwrap_or(""),
            raw.mac.as_deref(),
            &hints,
        );

        let ident = identify_device(
            raw.mac.as_deref(),
            oui_db,
            name_res.primary_name.as_deref(),
            name_res.mdns_name.as_deref(),
            name_res.netbios_name.as_deref(),
            raw.is_gateway,
            &raw.services,
        );

        let primary_source = raw
            .sources
            .first()
            .cloned()
            .unwrap_or_else(|| "Neighbor Table".to_string());

        if let Some(id) = existing_id {
            seen_ids.push(id.clone());
            let mut changed_ip: Option<(String, String)> = None;
            let mut changed_mac: Option<(String, String)> = None;
            let mut changed_host: Option<(String, String)> = None;
            let mut status_transition: Option<DeviceStatus> = None;
            let mut label_for_events = String::new();
            let mut is_flapping = false;
            let mut sec_dev_snapshot: Option<NetworkDevice> = None;

            if let Some(dev) = store.devices.get_mut(&id) {
                dev.last_seen_ms = ts_now;
                dev.network.interface_name = raw.interface_name.clone();
                dev.network.is_gateway = raw.is_gateway;
                dev.network.is_local_host = raw.is_local_host;
                dev.network.discovery_source = primary_source;
                for s in &raw.sources {
                    if !dev.network.discovery_sources.contains(s) {
                        dev.network.discovery_sources.push(s.clone());
                    }
                }

                if let Some(ref new_ip4) = raw.ipv4 {
                    if let Some(ref prev_ip4) = dev.network.ipv4_address {
                        if prev_ip4 != new_ip4 {
                            let old = prev_ip4.clone();
                            if !dev.network.previous_ipv4_addresses.contains(&old) {
                                dev.network.previous_ipv4_addresses.push(old.clone());
                            }
                            dev.network.ipv4_address = Some(new_ip4.clone());
                            dev.ip_changed_recently = true;
                            changed_ip = Some((old, new_ip4.clone()));
                        }
                    } else {
                        dev.network.ipv4_address = Some(new_ip4.clone());
                    }
                }

                if raw.ipv6.is_some() {
                    dev.network.ipv6_address = raw.ipv6.clone();
                }

                if let Some(ref new_mac) = raw.mac {
                    if let Some(ref prev_mac) = dev.network.mac_address {
                        if prev_mac != new_mac {
                            let old = prev_mac.clone();
                            if !dev.network.previous_mac_addresses.contains(&old) {
                                dev.network.previous_mac_addresses.push(old.clone());
                            }
                            dev.network.mac_address = Some(new_mac.clone());
                            dev.identity.mac_address = Some(new_mac.clone());
                            dev.mac_changed_recently = true;
                            changed_mac = Some((old, new_mac.clone()));
                        }
                    } else {
                        dev.network.mac_address = Some(new_mac.clone());
                        dev.identity.mac_address = Some(new_mac.clone());
                    }
                }

                if name_res.reverse_dns.is_some() {
                    dev.network.reverse_dns = name_res.reverse_dns.clone();
                }
                if name_res.mdns_name.is_some() {
                    dev.network.mdns_name = name_res.mdns_name.clone();
                }
                if name_res.netbios_name.is_some() {
                    dev.network.netbios_name = name_res.netbios_name.clone();
                }

                if let Some(ref new_name) = name_res.primary_name {
                    if dev.identity.resolved_hostname.as_deref() != Some(new_name.as_str()) {
                        let prev = dev
                            .identity
                            .resolved_hostname
                            .clone()
                            .unwrap_or_else(|| "Unresolved".to_string());
                        if dev.identity.resolved_hostname.is_some() {
                            changed_host = Some((prev, new_name.clone()));
                        }
                        dev.identity.resolved_hostname = Some(new_name.clone());
                        dev.identity.hostname_source = name_res.source;
                    }
                }

                if !ident.vendor.is_empty()
                    && (dev.identity.vendor == "Unknown vendor" || !ident.mac_randomized)
                {
                    dev.identity.vendor = ident.vendor;
                    dev.identity.vendor_prefix = ident.vendor_prefix;
                    dev.identity.mac_randomized = ident.mac_randomized;
                }
                if dev.identity.user_category.is_none() && ident.category != DeviceCategory::Unknown {
                    dev.identity.device_category = ident.category;
                }
                dev.identity.effective_category = effective_category(dev);
                if dev.identity.operating_system_hint.is_none() {
                    dev.identity.operating_system_hint = ident.operating_system_hint;
                }
                if dev.is_trusted || dev.identity.custom_name.is_some() || dev.identity.user_category.is_some() {
                    dev.identity.identification_confidence = ConfidenceLevel::UserVerified;
                } else {
                    dev.identity.identification_confidence = ident.confidence;
                }
                dev.identity.evidence_notes = ident.evidence_notes;

                if !raw.services.is_empty() {
                    dev.observed_services = raw.services;
                }

                status_transition = record_probe_sample(
                    &mut dev.availability,
                    raw.reachable,
                    raw.rtt_ms,
                    &dev.network.discovery_source,
                    ts_now,
                );
                is_flapping = dev.availability.status_transitions >= 4;
                dev.display_name = compute_display_name(dev);
                dev.is_unknown = !dev.is_trusted
                    && !dev.is_ignored
                    && dev.identity.custom_name.is_none()
                    && (dev.identity.effective_category == DeviceCategory::Unknown
                        || (dev.identity.vendor.starts_with("Unknown vendor")
                            && dev.identity.resolved_hostname.is_none()));
                label_for_events = dev.display_name.clone();
                sec_dev_snapshot = Some(dev.clone());
                updated_devices.push(dev.clone());
            }

            if let Some((old_ip, new_ip)) = changed_ip {
                let ev = store.push_event(
                    &id,
                    &label_for_events,
                    DeviceEventType::IpChanged,
                    Some(old_ip.clone()),
                    Some(new_ip.clone()),
                    Some(interface_name.to_string()),
                    format!("Device {} IP changed from {} to {}.", label_for_events, old_ip, new_ip),
                    ts_now,
                );
                new_events.push(ev);
                if let Some(ref d) = sec_dev_snapshot {
                    if !d.is_ignored {
                        security_candidates.push(build_device_security_candidate(
                            "device_ip_changed",
                            "Local Device IP Address Changed",
                            SecuritySeverity::Informational,
                            format!("Device '{}' IP changed ({} -> {})", label_for_events, old_ip, new_ip),
                            format!(
                                "Discovered device {} changed IPv4 from {} to {} on interface {}. This normally reflects DHCP lease renewal.",
                                label_for_events, old_ip, new_ip, interface_name
                            ),
                            d,
                            ts_now,
                        ));
                    }
                }
            }

            if let Some((old_mac, new_mac)) = changed_mac {
                let ev = store.push_event(
                    &id,
                    &label_for_events,
                    DeviceEventType::MacChanged,
                    Some(old_mac.clone()),
                    Some(new_mac.clone()),
                    Some(interface_name.to_string()),
                    format!("Device {} MAC changed from {} to {}.", label_for_events, old_mac, new_mac),
                    ts_now,
                );
                new_events.push(ev);
            }

            if let Some((old_h, new_h)) = changed_host {
                let ev = store.push_event(
                    &id,
                    &label_for_events,
                    DeviceEventType::HostnameChanged,
                    Some(old_h),
                    Some(new_h),
                    Some(interface_name.to_string()),
                    format!("Hostname updated for {}.", label_for_events),
                    ts_now,
                );
                new_events.push(ev);
            }

            if let Some(next_st) = status_transition {
                let ev_type = if next_st == DeviceStatus::Online {
                    DeviceEventType::Online
                } else {
                    DeviceEventType::Offline
                };
                let ev = store.push_event(
                    &id,
                    &label_for_events,
                    ev_type,
                    None,
                    Some(next_st.as_str().to_string()),
                    Some(interface_name.to_string()),
                    format!("Device {} transitioned to {}.", label_for_events, next_st.as_str()),
                    ts_now,
                );
                new_events.push(ev);
            }

            if is_flapping {
                if let Some(ref d) = sec_dev_snapshot {
                    if !d.is_ignored {
                        security_candidates.push(build_device_security_candidate(
                            "device_flapping_presence",
                            "Local Device Repeatedly Appearing / Disappearing",
                            SecuritySeverity::Low,
                            format!("Device '{}' availability flapping ({} transitions)", label_for_events, d.availability.status_transitions),
                            format!(
                                "Device {} has recorded {} online/offline transitions on {}. Wireless sleep modes or weak Wi-Fi signal frequently cause intermittent responses.",
                                label_for_events, d.availability.status_transitions, interface_name
                            ),
                            d,
                            ts_now,
                        ));
                    }
                }
            }
        } else {
            // Brand new discovered device
            let new_id = store.build_new_device_id(
                raw.ipv4.as_deref(),
                raw.ipv6.as_deref(),
                raw.mac.as_deref(),
                &raw.interface_name,
            );
            seen_ids.push(new_id.clone());

            let mut avail = DeviceAvailability::default();
            record_probe_sample(&mut avail, raw.reachable, raw.rtt_ms, &primary_source, ts_now);

            let is_local_or_gw = raw.is_local_host || raw.is_gateway;
            let mut dev = NetworkDevice {
                id: new_id.clone(),
                display_name: String::new(),
                identity: DeviceIdentity {
                    mac_address: raw.mac.clone(),
                    mac_randomized: ident.mac_randomized,
                    vendor: ident.vendor,
                    vendor_prefix: ident.vendor_prefix,
                    resolved_hostname: name_res.primary_name,
                    hostname_source: name_res.source,
                    custom_name: None,
                    device_category: ident.category,
                    user_category: None,
                    effective_category: ident.category,
                    operating_system_hint: ident.operating_system_hint,
                    identification_confidence: ident.confidence,
                    evidence_notes: ident.evidence_notes,
                },
                network: DeviceNetworkInformation {
                    ipv4_address: raw.ipv4.clone(),
                    ipv6_address: raw.ipv6.clone(),
                    previous_ipv4_addresses: vec![],
                    mac_address: raw.mac.clone(),
                    previous_mac_addresses: vec![],
                    interface_name: raw.interface_name.clone(),
                    subnet: raw.subnet,
                    is_gateway: raw.is_gateway,
                    is_local_host: raw.is_local_host,
                    discovery_source: primary_source,
                    discovery_sources: raw.sources,
                    reverse_dns: name_res.reverse_dns,
                    mdns_name: name_res.mdns_name,
                    netbios_name: name_res.netbios_name,
                },
                availability: avail,
                observed_services: raw.services,
                first_seen_ms: ts_now,
                last_seen_ms: ts_now,
                is_new: true,
                is_unknown: false,
                ip_changed_recently: false,
                mac_changed_recently: false,
                is_trusted: is_local_or_gw,
                is_ignored: false,
                is_favorite: false,
                notes: String::new(),
            };
            dev.display_name = compute_display_name(&dev);
            dev.is_unknown = !dev.is_trusted
                && (dev.identity.effective_category == DeviceCategory::Unknown
                    || (dev.identity.vendor.starts_with("Unknown vendor")
                        && dev.identity.resolved_hostname.is_none()));

            let ev = store.push_event(
                &new_id,
                &dev.display_name,
                DeviceEventType::Discovered,
                None,
                dev.network.ipv4_address.clone(),
                Some(dev.network.interface_name.clone()),
                format!(
                    "Discovered {} ({}) via {}.",
                    dev.display_name,
                    dev.network
                        .mac_address
                        .as_deref()
                        .unwrap_or("MAC unavailable"),
                    dev.network.discovery_source
                ),
                ts_now,
            );
            new_events.push(ev);

            if !dev.network.is_local_host && !dev.is_ignored {
                if dev.is_unknown {
                    security_candidates.push(build_device_security_candidate(
                        "device_unknown_discovered",
                        "Unknown Local Network Device Discovered",
                        SecuritySeverity::Low,
                        format!("Unknown device {} joined {}", dev.display_name, dev.network.interface_name),
                        format!(
                            "A previously unseen device ({}) was discovered on {} without a recognized hostname or hardware OUI match. Informational only—randomized mobile MACs commonly trigger unknown identification.",
                            dev.display_name, dev.network.interface_name
                        ),
                        &dev,
                        ts_now,
                    ));
                } else {
                    security_candidates.push(build_device_security_candidate(
                        "device_new_discovered",
                        "New Local Network Device Discovered",
                        SecuritySeverity::Informational,
                        format!("New device {} discovered on {}", dev.display_name, dev.network.interface_name),
                        format!(
                            "Discovered {} (vendor: {}) on local subnet {}.",
                            dev.display_name, dev.identity.vendor, dev.network.interface_name
                        ),
                        &dev,
                        ts_now,
                    ));
                }
            }

            newly_discovered.push(dev.clone());
            store.devices.insert(new_id, dev);
        }
    }

    // Mark devices on the scanned interface that were NOT observed in this pass as offline
    let mut offline_transitions: Vec<(String, String, Option<String>)> = Vec::new();
    for dev in store.devices.values_mut() {
        if dev.network.interface_name == interface_name
            && !seen_ids.contains(&dev.id)
            && !dev.network.is_local_host
            && dev.availability.status == DeviceStatus::Online
        {
            if let Some(DeviceStatus::Offline) =
                record_probe_sample(&mut dev.availability, false, None, "Scan absence", ts_now)
            {
                offline_transitions.push((
                    dev.id.clone(),
                    dev.display_name.clone(),
                    dev.network.ipv4_address.clone(),
                ));
            }
        }
    }

    for (did, dlabel, dip) in offline_transitions {
        let ev = store.push_event(
            &did,
            &dlabel,
            DeviceEventType::Offline,
            dip,
            Some("offline".to_string()),
            Some(interface_name.to_string()),
            format!("{} did not respond during the latest discovery pass.", dlabel),
            ts_now,
        );
        new_events.push(ev);
    }

    store.record_snapshot_point(ts_now);
    store.prune_expired(ts_now);
    store.save_data();

    DiscoveryScanResult {
        newly_discovered,
        updated_devices,
        new_events,
        security_candidates,
        scan_duration_ms,
        cancelled,
        total_probed,
    }
}

fn build_device_security_candidate(
    rule_id: &str,
    rule_name: &str,
    severity: SecuritySeverity,
    title: String,
    description: String,
    dev: &NetworkDevice,
    ts_now: u64,
) -> SecurityFindingCandidate {
    SecurityFindingCandidate {
        dedup_key: format!("{}:{}", rule_id, dev.id),
        rule_id: rule_id.to_string(),
        rule_name: rule_name.to_string(),
        category: SecurityCategory::Endpoint,
        severity,
        detection_kind: DetectionKind::RuleBased,
        title,
        description,
        caveat: Some(
            "Informational local network discovery notice. Unknown or randomized-MAC phones/laptops on shared networks are normal and are not automatically malicious."
                .to_string(),
        ),
        recommendation:
            "Review device identity, MAC randomization status, or custom-label/trust it in Network > Devices."
                .to_string(),
        source_module: "Device Discovery".to_string(),
        evidence: SecurityEvidence {
            remote_address: dev.network.ipv4_address.clone().or_else(|| dev.network.ipv6_address.clone()),
            interface_name: Some(dev.network.interface_name.clone()),
            endpoint_id: Some(dev.id.clone()),
            summary: Some(format!(
                "MAC: {}, Vendor: {}",
                dev.network.mac_address.as_deref().unwrap_or("Unavailable"),
                dev.identity.vendor
            )),
            timestamp_ms: Some(ts_now),
            ..Default::default()
        },
    }
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconciles_raw_observed_hosts_into_devices_and_updates_rtt() {
        let mut store = DeviceHistoryStore::with_paths(None, None);
        let oui_db = OuiVendorDatabase::with_builtin(None);

        let initial_hosts = vec![RawObservedHost {
            ipv4: Some("192.168.1.50".to_string()),
            ipv6: None,
            mac: Some("B8:27:EB:11:22:33".to_string()),
            interface_name: "eth0".to_string(),
            subnet: Some("192.168.1.0/24".to_string()),
            is_gateway: false,
            is_local_host: false,
            sources: vec!["ARP Probe".to_string()],
            reachable: true,
            rtt_ms: Some(1.5),
            services: vec![],
        }];

        let first = reconcile_discovery_results(
            &mut store,
            &oui_db,
            initial_hosts,
            "eth0",
            42,
            false,
            1,
        );
        assert_eq!(first.newly_discovered.len(), 1);
        assert_eq!(first.updated_devices.len(), 0);
        assert_eq!(first.newly_discovered[0].availability.last_response_ms, Some(1.5));
        assert_eq!(first.newly_discovered[0].availability.min_response_ms, Some(1.5));
        assert_eq!(first.newly_discovered[0].availability.avg_response_ms, Some(1.5));
        assert_eq!(first.newly_discovered[0].availability.max_response_ms, Some(1.5));
        assert_eq!(
            first.newly_discovered[0].network.subnet.as_deref(),
            Some("192.168.1.0/24")
        );

        let follow_up = vec![RawObservedHost {
            ipv4: Some("192.168.1.50".to_string()),
            ipv6: None,
            mac: Some("B8:27:EB:11:22:33".to_string()),
            interface_name: "eth0".to_string(),
            subnet: Some("192.168.1.0/24".to_string()),
            is_gateway: false,
            is_local_host: false,
            sources: vec!["ICMP Probe".to_string()],
            reachable: true,
            rtt_ms: Some(2.5),
            services: vec![],
        }];

        let second = reconcile_discovery_results(
            &mut store,
            &oui_db,
            follow_up,
            "eth0",
            18,
            false,
            1,
        );
        assert_eq!(second.newly_discovered.len(), 0);
        assert_eq!(second.updated_devices.len(), 1);
        assert_eq!(second.updated_devices[0].availability.last_response_ms, Some(2.5));
        assert_eq!(second.updated_devices[0].availability.min_response_ms, Some(1.5));
        assert_eq!(second.updated_devices[0].availability.avg_response_ms, Some(2.0));
        assert_eq!(second.updated_devices[0].availability.max_response_ms, Some(2.5));
        assert!(!second.updated_devices[0].is_new);
    }
}
