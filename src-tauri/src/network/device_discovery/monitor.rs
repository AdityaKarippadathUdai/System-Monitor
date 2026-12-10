use super::availability::record_probe_sample;
use super::discovery::{
    build_local_network_info, execute_discovery_scan, now_ms, pick_discovery_interface,
    reconcile_discovery_results, DiscoveryScanResult,
};
use super::export::export_devices;
use super::history::{compute_display_name, effective_category, sanitize_settings, DeviceHistoryStore};
use super::icmp::probe_icmp;
use super::mac_vendor::OuiVendorDatabase;
use super::models::*;
use super::neighbor_table::build_discovery_interfaces;
use super::permissions::check_discovery_permissions;
use super::tcp_probe::{probe_tcp_ports, validate_authorized_local_target};
use crate::models::NetworkInterface;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

struct EngineInner {
    store: DeviceHistoryStore,
    oui_db: OuiVendorDatabase,
    selected_interface: String,
    selected_method: DiscoveryMethod,
    last_scan_started_ms: Option<u64>,
    last_scan_completed_ms: Option<u64>,
    last_scan_duration_ms: Option<u64>,
    last_error: Option<String>,
    paused_for_system_load: bool,
    progress: DeviceDiscoveryProgress,
    cached_interfaces: Vec<NetworkInterface>,
}

pub struct DeviceDiscoveryEngine {
    inner: Arc<Mutex<EngineInner>>,
    scanning: Arc<AtomicBool>,
    cancel_flag: Arc<AtomicBool>,
}

impl DeviceDiscoveryEngine {
    pub fn new() -> Self {
        let store = DeviceHistoryStore::new();
        let oui_db = OuiVendorDatabase::with_builtin(store.settings.oui_db_path.as_deref());
        let selected_method = store.settings.default_method;
        Self {
            inner: Arc::new(Mutex::new(EngineInner {
                store,
                oui_db,
                selected_interface: "auto".to_string(),
                selected_method,
                last_scan_started_ms: None,
                last_scan_completed_ms: None,
                last_scan_duration_ms: None,
                last_error: None,
                paused_for_system_load: false,
                progress: DeviceDiscoveryProgress {
                    scan_id: String::new(),
                    running: false,
                    paused_for_system_load: false,
                    cancelled: false,
                    phase: "Idle".to_string(),
                    percent_complete: 0.0,
                    hosts_scanned: 0,
                    hosts_total: 0,
                    devices_found: 0,
                    started_at_ms: None,
                    completed_at_ms: None,
                    duration_ms: None,
                    selected_method,
                    selected_interface: "auto".to_string(),
                },
                cached_interfaces: Vec::new(),
            })),
            scanning: Arc::new(AtomicBool::new(false)),
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn update_cached_interfaces(&self, interfaces: Vec<NetworkInterface>) {
        let mut g = self.inner.lock().unwrap();
        g.cached_interfaces = interfaces;
    }

    pub fn get_interfaces(&self, interfaces: &[NetworkInterface]) -> Vec<DeviceDiscoveryInterface> {
        let g = self.inner.lock().unwrap();
        let src = if interfaces.is_empty() {
            &g.cached_interfaces
        } else {
            interfaces
        };
        build_discovery_interfaces(src, g.store.settings.max_subnet_hosts)
    }

    pub fn set_selected_interface(&self, interface_name: String) -> String {
        let mut g = self.inner.lock().unwrap();
        let clean = interface_name.trim();
        g.selected_interface = if clean.is_empty() {
            "auto".to_string()
        } else {
            clean.to_string()
        };
        g.selected_interface.clone()
    }

    pub fn get_permissions(&self) -> DeviceDiscoveryPermissions {
        check_discovery_permissions()
    }

    pub fn get_status(&self) -> DeviceDiscoveryStatus {
        let g = self.inner.lock().unwrap();
        self.build_status_locked(&g)
    }

    fn build_status_locked(&self, g: &EngineInner) -> DeviceDiscoveryStatus {
        let perms = check_discovery_permissions();
        DeviceDiscoveryStatus {
            scanning: self.scanning.load(Ordering::Relaxed),
            paused_for_system_load: g.paused_for_system_load,
            last_scan_started_ms: g.last_scan_started_ms,
            last_scan_completed_ms: g.last_scan_completed_ms,
            last_scan_duration_ms: g.last_scan_duration_ms,
            last_error: g.last_error.clone(),
            auto_discovery_enabled: g.store.settings.auto_discovery_enabled,
            auto_discovery_interval_secs: g.store.settings.auto_discovery_interval_secs,
            selected_method: g.selected_method,
            selected_interface: g.selected_interface.clone(),
            permissions: perms,
            progress: g.progress.clone(),
            oui_database_entries: g.oui_db.len(),
            oui_database_source: g.oui_db.source_label.clone(),
            oui_database_updated_ms: g.oui_db.updated_ms,
            data_file_path: g
                .store
                .data_path
                .as_ref()
                .map(|p| p.display().to_string())
                .unwrap_or_else(|| "in-memory".to_string()),
            settings_file_path: g
                .store
                .settings_path
                .as_ref()
                .map(|p| p.display().to_string())
                .unwrap_or_else(|| "in-memory".to_string()),
        }
    }

    pub fn get_statistics(&self) -> DeviceDiscoveryStatistics {
        let g = self.inner.lock().unwrap();
        build_statistics(&g.store.devices)
    }

    pub fn get_devices(&self, filter: Option<DeviceFilter>) -> Vec<NetworkDevice> {
        let g = self.inner.lock().unwrap();
        let all: Vec<NetworkDevice> = g.store.devices.values().cloned().collect();
        filter_and_sort_devices(all, filter.unwrap_or_default())
    }

    pub fn get_unknown_devices(&self) -> Vec<NetworkDevice> {
        let g = self.inner.lock().unwrap();
        let all: Vec<NetworkDevice> = g
            .store
            .devices
            .values()
            .filter(|d| d.is_unknown)
            .cloned()
            .collect();
        filter_and_sort_devices(all, DeviceFilter::default())
    }

    pub fn get_device_details(&self, device_id: &str) -> Option<DeviceDetails> {
        let g = self.inner.lock().unwrap();
        let device = g.store.devices.get(device_id)?.clone();
        let events: Vec<DeviceEvent> = g
            .store
            .events
            .iter()
            .filter(|e| e.device_id == device_id)
            .take(100)
            .cloned()
            .collect();

        Some(DeviceDetails {
            device,
            events,
            oui_caveat: "IEEE OUI prefix identifies only the network interface hardware vendor; OS MAC randomization replaces the OUI with a locally administered address.".to_string(),
            trust_caveat: "'Trusted' is strictly a user organization preference and label—not cryptographic verification or security authorization.".to_string(),
            availability_caveat: "Probe timeouts can be caused by host firewalls blocking ICMP/TCP or wireless power saving; timeout alone never proves a device is powered off.".to_string(),
        })
    }

    pub fn update_device(&self, input: DeviceUpdateInput) -> Result<NetworkDevice, String> {
        let mut g = self.inner.lock().unwrap();
        let dev = g
            .store
            .devices
            .get_mut(&input.device_id)
            .ok_or_else(|| format!("Device '{}' not found.", input.device_id))?;

        if let Some(custom) = input.custom_name {
            let trimmed = custom.trim().to_string();
            dev.identity.custom_name = if trimmed.is_empty() { None } else { Some(trimmed) };
            if dev.identity.custom_name.is_some() {
                dev.identity.hostname_source = HostnameSource::UserCustom;
            }
        }
        if let Some(cat) = input.user_category {
            dev.identity.user_category = if cat == DeviceCategory::Unknown {
                None
            } else {
                Some(cat)
            };
            dev.identity.effective_category = effective_category(dev);
        }
        if let Some(notes) = input.notes {
            dev.notes = notes.trim().chars().take(1000).collect();
        }
        if let Some(trusted) = input.is_trusted {
            dev.is_trusted = trusted;
        }
        if let Some(ignored) = input.is_ignored {
            dev.is_ignored = ignored;
        }
        if let Some(fav) = input.is_favorite {
            dev.is_favorite = fav;
        }

        if dev.is_trusted || dev.identity.custom_name.is_some() || dev.identity.user_category.is_some() {
            dev.identity.identification_confidence = ConfidenceLevel::UserVerified;
        }
        dev.display_name = compute_display_name(dev);
        dev.is_unknown = !dev.is_trusted
            && !dev.is_ignored
            && dev.identity.custom_name.is_none()
            && (dev.identity.effective_category == DeviceCategory::Unknown
                || (dev.identity.vendor.starts_with("Unknown vendor")
                    && dev.identity.resolved_hostname.is_none()));

        let updated = dev.clone();
        g.store.save_data();
        Ok(updated)
    }

    pub fn get_dashboard(
        &self,
        interfaces: &[NetworkInterface],
        interface_override: Option<String>,
    ) -> DeviceDiscoveryDashboard {
        let mut g = self.inner.lock().unwrap();
        if !interfaces.is_empty() {
            g.cached_interfaces = interfaces.to_vec();
        }
        if let Some(ref req) = interface_override {
            let trimmed = req.trim();
            if !trimmed.is_empty() {
                g.selected_interface = trimmed.to_string();
            }
        }

        let disc_ifaces = build_discovery_interfaces(
            &g.cached_interfaces,
            g.store.settings.max_subnet_hosts,
        );
        let active_iface =
            pick_discovery_interface(&disc_ifaces, Some(&g.selected_interface));
        let local_network = build_local_network_info(
            active_iface.as_ref(),
            self.scanning.load(Ordering::Relaxed),
            g.paused_for_system_load,
            g.last_scan_completed_ms,
        );

        let all_devs: Vec<NetworkDevice> = g.store.devices.values().cloned().collect();
        let devices = filter_and_sort_devices(all_devs.clone(), DeviceFilter::default());
        let unknown_devices: Vec<NetworkDevice> = devices
            .iter()
            .filter(|d| d.is_unknown)
            .cloned()
            .collect();
        let statistics = build_statistics(&g.store.devices);
        let recent_events: Vec<DeviceEvent> = g.store.events.iter().take(60).cloned().collect();

        DeviceDiscoveryDashboard {
            status: self.build_status_locked(&g),
            statistics,
            local_network,
            interfaces: disc_ifaces,
            devices,
            unknown_devices,
            recent_events,
            settings: g.store.settings.clone(),
            timestamp_ms: now_ms(),
        }
    }

    pub fn get_history(&self, period: Option<&str>, device_id: Option<&str>) -> DeviceHistory {
        let g = self.inner.lock().unwrap();
        g.store
            .query_history(period.unwrap_or("24h"), device_id, now_ms())
    }

    pub fn get_settings(&self) -> DeviceDiscoverySettings {
        let g = self.inner.lock().unwrap();
        g.store.settings.clone()
    }

    pub fn update_settings(&self, settings: DeviceDiscoverySettings) -> DeviceDiscoverySettings {
        let mut g = self.inner.lock().unwrap();
        let clean = sanitize_settings(settings);
        g.selected_method = clean.default_method;
        g.store.settings = clean.clone();
        g.store.save_settings();
        clean
    }

    pub fn set_auto_discovery(
        &self,
        enabled: bool,
        interval_secs: Option<u64>,
    ) -> DeviceDiscoverySettings {
        let mut g = self.inner.lock().unwrap();
        g.store.settings.auto_discovery_enabled = enabled;
        if let Some(secs) = interval_secs {
            g.store.settings.auto_discovery_interval_secs = secs.clamp(30, 86_400);
        }
        g.store.save_settings();
        g.store.settings.clone()
    }

    pub fn clear_history(&self) -> DeviceHistory {
        let mut g = self.inner.lock().unwrap();
        g.store.clear_history();
        g.store.query_history("all", None, now_ms())
    }

    pub fn import_oui_database(&self, file_path: &str) -> OuiImportResult {
        let mut g = self.inner.lock().unwrap();
        let res = g.oui_db.import_from_file(file_path, now_ms());
        if res.success {
            g.store.settings.oui_db_path = Some(file_path.trim().to_string());
            g.store.save_settings();
        }
        res
    }

    pub fn export(
        &self,
        file_path: &str,
        format: &str,
        scope: DeviceExportScope,
        selected_ids: &[String],
    ) -> DeviceExportResult {
        let g = self.inner.lock().unwrap();
        let devs: Vec<NetworkDevice> = g.store.devices.values().cloned().collect();
        export_devices(&devs, file_path, format, scope, selected_ids)
    }

    pub fn stop_discovery(&self) -> DeviceDiscoveryStatus {
        self.cancel_flag.store(true, Ordering::SeqCst);
        let mut g = self.inner.lock().unwrap();
        g.progress.cancelled = true;
        g.progress.phase = "Cancellation requested".to_string();
        self.build_status_locked(&g)
    }

    pub fn set_paused_for_load(&self, paused: bool) {
        let mut g = self.inner.lock().unwrap();
        g.paused_for_system_load = paused;
        g.progress.paused_for_system_load = paused;
    }

    pub fn should_auto_run_now(&self, cpu_usage_percent: f32) -> Option<(u64, String, DiscoveryMethod)> {
        let mut g = self.inner.lock().unwrap();
        if !g.store.settings.auto_discovery_enabled {
            g.paused_for_system_load = false;
            return None;
        }
        if self.scanning.load(Ordering::Relaxed) {
            return None;
        }
        if cpu_usage_percent >= g.store.settings.pause_under_high_cpu_percent {
            g.paused_for_system_load = true;
            g.progress.paused_for_system_load = true;
            return None;
        }
        g.paused_for_system_load = false;
        g.progress.paused_for_system_load = false;

        let interval_ms = g.store.settings.auto_discovery_interval_secs.max(30) * 1000;
        let now = now_ms();
        let due = g
            .last_scan_completed_ms
            .map(|prev| now.saturating_sub(prev) >= interval_ms)
            .unwrap_or(true);
        if due {
            Some((
                g.store.settings.auto_discovery_interval_secs,
                g.selected_interface.clone(),
                g.store.settings.default_method,
            ))
        } else {
            None
        }
    }

    pub async fn run_discovery<F>(
        &self,
        interfaces: Vec<NetworkInterface>,
        interface_override: Option<String>,
        method_override: Option<DiscoveryMethod>,
        tcp_ports_override: Option<Vec<u16>>,
        progress_emitter: F,
    ) -> Result<DiscoveryScanResult, String>
    where
        F: Fn(DeviceDiscoveryProgress) + Send + Sync + 'static,
    {
        if self
            .scanning
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err("A device discovery scan is already running.".to_string());
        }

        self.cancel_flag.store(false, Ordering::SeqCst);

        let (settings, chosen_iface, chosen_method, raw_ifaces) = {
            let mut g = self.inner.lock().unwrap();
            if !interfaces.is_empty() {
                g.cached_interfaces = interfaces;
            }
            if let Some(ref req) = interface_override {
                if !req.trim().is_empty() {
                    g.selected_interface = req.trim().to_string();
                }
            }
            if let Some(m) = method_override {
                g.selected_method = m;
            }
            g.last_error = None;
            g.paused_for_system_load = false;
            g.last_scan_started_ms = Some(now_ms());
            (
                g.store.settings.clone(),
                g.selected_interface.clone(),
                g.selected_method,
                g.cached_interfaces.clone(),
            )
        };

        let inner_ref = self.inner.clone();
        let scan_res = execute_discovery_scan(
            &raw_ifaces,
            Some(chosen_iface.clone()),
            chosen_method,
            settings,
            tcp_ports_override,
            self.cancel_flag.clone(),
            move |prog| {
                if let Ok(mut g) = inner_ref.lock() {
                    g.progress = prog.clone();
                }
                progress_emitter(prog);
            },
        )
        .await;

        let result = match scan_res {
            Ok((hosts, total_probed, cancelled, duration_ms)) => {
                let disc_ifaces = build_discovery_interfaces(&raw_ifaces, 512);
                let resolved_iface_name = pick_discovery_interface(&disc_ifaces, Some(&chosen_iface))
                    .map(|i| i.name)
                    .unwrap_or_else(|| chosen_iface.clone());

                let mut g = self.inner.lock().unwrap();
                let EngineInner {
                    ref mut store,
                    ref oui_db,
                    ..
                } = *g;
                let recon = reconcile_discovery_results(
                    store,
                    oui_db,
                    hosts,
                    &resolved_iface_name,
                    duration_ms,
                    cancelled,
                    total_probed,
                );
                let end_ts = now_ms();
                g.last_scan_completed_ms = Some(end_ts);
                g.last_scan_duration_ms = Some(duration_ms);
                g.progress.running = false;
                g.progress.cancelled = cancelled;
                g.progress.percent_complete = 100.0;
                g.progress.completed_at_ms = Some(end_ts);
                g.progress.duration_ms = Some(duration_ms);
                g.progress.devices_found = g.store.devices.len();
                g.progress.phase = if cancelled {
                    "Stopped by user".to_string()
                } else {
                    "Completed".to_string()
                };
                Ok(recon)
            }
            Err(err) => {
                let mut g = self.inner.lock().unwrap();
                g.last_error = Some(err.clone());
                g.progress.running = false;
                g.progress.phase = "Failed".to_string();
                Err(err)
            }
        };

        self.scanning.store(false, Ordering::SeqCst);
        result
    }

    pub async fn probe_single_device(
        &self,
        device_id: &str,
        include_tcp_ports: bool,
        tcp_ports: Option<Vec<u16>>,
    ) -> Result<NetworkDevice, String> {
        let (target_ip, timeout_ms, ports) = {
            let g = self.inner.lock().unwrap();
            let dev = g
                .store
                .devices
                .get(device_id)
                .ok_or_else(|| format!("Device '{}' not found.", device_id))?;
            let ip = dev
                .network
                .ipv4_address
                .clone()
                .or_else(|| dev.network.ipv6_address.clone())
                .ok_or_else(|| "Device does not have an IP address to probe.".to_string())?;
            validate_authorized_local_target(&ip)?;
            let ports = tcp_ports
                .filter(|p| !p.is_empty())
                .unwrap_or_else(|| g.store.settings.tcp_probe_ports.clone());
            (ip, g.store.settings.probe_timeout_ms, ports)
        };

        let rtt = tokio::task::spawn_blocking({
            let ip_c = target_ip.clone();
            move || probe_icmp(&ip_c, timeout_ms)
        })
        .await
        .ok()
        .flatten();

        let ts = now_ms();
        let svcs = if include_tcp_ports {
            probe_tcp_ports(&target_ip, &ports, timeout_ms, ts, &self.cancel_flag).await
        } else {
            Vec::new()
        };

        let mut g = self.inner.lock().unwrap();
        let has_open_tcp = !svcs.is_empty();
        let reachable = rtt.is_some() || has_open_tcp;

        let mut ev_params: Option<(String, DeviceEventType, String)> = None;
        let updated = {
            let dev = g
                .store
                .devices
                .get_mut(device_id)
                .ok_or_else(|| format!("Device '{}' not found.", device_id))?;
            if !svcs.is_empty() {
                dev.observed_services = svcs;
            }
            if let Some(next_st) = record_probe_sample(
                &mut dev.availability,
                reachable,
                rtt,
                if include_tcp_ports { "ICMP+TCP Probe" } else { "ICMP Probe" },
                ts,
            ) {
                let ev_type = if next_st == DeviceStatus::Online {
                    DeviceEventType::Online
                } else {
                    DeviceEventType::Offline
                };
                ev_params = Some((dev.display_name.clone(), ev_type, dev.network.interface_name.clone()));
            }
            dev.last_seen_ms = ts;
            dev.clone()
        };

        if let Some((label, ev_type, iface)) = ev_params {
            g.store.push_event(
                device_id,
                &label,
                ev_type,
                None,
                Some(updated.availability.status.as_str().to_string()),
                Some(iface),
                format!("Manual probe updated status of {} to {}.", label, updated.availability.status.as_str()),
                ts,
            );
        }

        g.store.save_data();
        Ok(updated)
    }

    pub fn flush(&self) {
        let g = self.inner.lock().unwrap();
        g.store.save_data();
        g.store.save_settings();
    }
}

fn build_statistics(devices: &HashMap<String, NetworkDevice>) -> DeviceDiscoveryStatistics {
    let mut online_count = 0usize;
    let mut offline_count = 0usize;
    let mut unknown_status_count = 0usize;
    let mut new_devices_count = 0usize;
    let mut unknown_devices_count = 0usize;
    let mut changed_ip_count = 0usize;
    let mut trusted_count = 0usize;
    let mut ignored_count = 0usize;
    let mut by_category: HashMap<String, usize> = HashMap::new();
    let mut vendor_counts: HashMap<String, usize> = HashMap::new();
    let mut rtts = Vec::new();

    for d in devices.values() {
        match d.availability.status {
            DeviceStatus::Online => online_count += 1,
            DeviceStatus::Offline => offline_count += 1,
            DeviceStatus::Unknown => unknown_status_count += 1,
        }
        if d.is_new {
            new_devices_count += 1;
        }
        if d.is_unknown {
            unknown_devices_count += 1;
        }
        if d.ip_changed_recently || !d.network.previous_ipv4_addresses.is_empty() {
            changed_ip_count += 1;
        }
        if d.is_trusted {
            trusted_count += 1;
        }
        if d.is_ignored {
            ignored_count += 1;
        }
        *by_category
            .entry(d.identity.effective_category.as_str().to_string())
            .or_insert(0) += 1;
        *vendor_counts.entry(d.identity.vendor.clone()).or_insert(0) += 1;
        if let Some(rtt) = d.availability.last_response_ms {
            rtts.push(rtt);
        }
    }

    let mut by_vendor: Vec<DeviceVendorCount> = vendor_counts
        .into_iter()
        .map(|(vendor, count)| DeviceVendorCount { vendor, count })
        .collect();
    by_vendor.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.vendor.cmp(&b.vendor)));
    by_vendor.truncate(12);

    let avg_response_ms = if rtts.is_empty() {
        None
    } else {
        let sum: f32 = rtts.iter().sum();
        Some(((sum / rtts.len() as f32) * 100.0).round() / 100.0)
    };

    DeviceDiscoveryStatistics {
        total_discovered: devices.len(),
        online_count,
        offline_count,
        unknown_status_count,
        new_devices_count,
        unknown_devices_count,
        changed_ip_count,
        trusted_count,
        ignored_count,
        by_category,
        by_vendor,
        avg_response_ms,
        timestamp_ms: now_ms(),
    }
}

fn filter_and_sort_devices(mut list: Vec<NetworkDevice>, filter: DeviceFilter) -> Vec<NetworkDevice> {
    if let Some(ref search) = filter.search {
        let q = search.trim().to_ascii_lowercase();
        if !q.is_empty() {
            list.retain(|d| {
                d.display_name.to_ascii_lowercase().contains(&q)
                    || d.identity.vendor.to_ascii_lowercase().contains(&q)
                    || d.network
                        .ipv4_address
                        .as_deref()
                        .unwrap_or("")
                        .to_ascii_lowercase()
                        .contains(&q)
                    || d.network
                        .mac_address
                        .as_deref()
                        .unwrap_or("")
                        .to_ascii_lowercase()
                        .contains(&q)
                    || d.identity
                        .resolved_hostname
                        .as_deref()
                        .unwrap_or("")
                        .to_ascii_lowercase()
                        .contains(&q)
            });
        }
    }

    if let Some(ref cat) = filter.category {
        if !cat.is_empty() && cat != "all" {
            list.retain(|d| d.identity.effective_category.as_str() == cat);
        }
    }

    if let Some(ref st) = filter.status {
        if !st.is_empty() && st != "all" {
            list.retain(|d| d.availability.status.as_str() == st);
        }
    }

    if let Some(ref iface) = filter.interface_name {
        if !iface.is_empty() && iface != "all" {
            list.retain(|d| d.network.interface_name == *iface);
        }
    }

    if let Some(ref tf) = filter.trust_filter {
        match tf.as_str() {
            "trusted" => list.retain(|d| d.is_trusted),
            "unknown" => list.retain(|d| d.is_unknown),
            "ignored" => list.retain(|d| d.is_ignored),
            "new" => list.retain(|d| d.is_new),
            "ip_changed" => list.retain(|d| {
                d.ip_changed_recently || !d.network.previous_ipv4_addresses.is_empty()
            }),
            "favorites" => list.retain(|d| d.is_favorite),
            _ => {}
        }
    }

    let sort_field = filter.sort_by.unwrap_or(DeviceSortField::LastSeen);
    let asc = filter.sort_order.as_deref() == Some("asc");

    list.sort_by(|a, b| {
        let ord = match sort_field {
            DeviceSortField::Name => a
                .display_name
                .to_ascii_lowercase()
                .cmp(&b.display_name.to_ascii_lowercase()),
            DeviceSortField::Ip => compare_ip_opt(
                a.network.ipv4_address.as_deref(),
                b.network.ipv4_address.as_deref(),
            ),
            DeviceSortField::ResponseTime => {
                let ra = a.availability.last_response_ms.unwrap_or(f32::MAX);
                let rb = b.availability.last_response_ms.unwrap_or(f32::MAX);
                ra.partial_cmp(&rb).unwrap_or(std::cmp::Ordering::Equal)
            }
            DeviceSortField::LastSeen => a.last_seen_ms.cmp(&b.last_seen_ms),
        };
        if asc {
            ord
        } else {
            ord.reverse()
        }
    });

    list
}

fn compare_ip_opt(a: Option<&str>, b: Option<&str>) -> std::cmp::Ordering {
    let pa = a.and_then(|s| s.parse::<IpAddr>().ok());
    let pb = b.and_then(|s| s.parse::<IpAddr>().ok());
    match (pa, pb) {
        (Some(IpAddr::V4(va)), Some(IpAddr::V4(vb))) => u32::from(va).cmp(&u32::from(vb)),
        (Some(va), Some(vb)) => va.cmp(&vb),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => std::cmp::Ordering::Equal,
    }
}
