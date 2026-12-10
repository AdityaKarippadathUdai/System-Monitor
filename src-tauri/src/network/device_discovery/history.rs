use super::mac_vendor::{is_locally_administered_mac, normalize_mac};
use super::models::{
    DeviceCategory, DeviceDiscoverySettings, DeviceEvent, DeviceEventType, DeviceHistory,
    DeviceHistoryPoint, NetworkDevice,
};
use chrono::{DateTime, Local, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_STORED_DEVICES: usize = 512;
const MAX_STORED_EVENTS: usize = 2000;
const MAX_STORED_POINTS: usize = 720;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PersistedDiscoveryData {
    pub devices: Vec<NetworkDevice>,
    pub events: Vec<DeviceEvent>,
    pub points: Vec<DeviceHistoryPoint>,
}

pub struct DeviceHistoryStore {
    pub data_path: Option<PathBuf>,
    pub settings_path: Option<PathBuf>,
    pub settings: DeviceDiscoverySettings,
    pub devices: HashMap<String, NetworkDevice>,
    pub events: VecDeque<DeviceEvent>,
    pub points: VecDeque<DeviceHistoryPoint>,
    seq: u64,
}

impl DeviceHistoryStore {
    pub fn new() -> Self {
        let (data_path, settings_path) = resolve_storage_paths();
        Self::with_paths(data_path, settings_path)
    }

    pub fn with_paths(data_path: Option<PathBuf>, settings_path: Option<PathBuf>) -> Self {
        let settings = settings_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<DeviceDiscoverySettings>(&raw).ok())
            .map(sanitize_settings)
            .unwrap_or_default();

        let persisted: PersistedDiscoveryData = data_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();

        let mut devices = HashMap::new();
        for mut dev in persisted.devices {
            dev.is_new = false;
            devices.insert(dev.id.clone(), dev);
        }

        let mut store = Self {
            data_path,
            settings_path,
            settings,
            devices,
            events: persisted.events.into_iter().collect(),
            points: persisted.points.into_iter().collect(),
            seq: 1,
        };
        let now_ms = current_ms();
        store.prune_expired(now_ms);
        store
    }

    pub fn save_settings(&self) {
        if let Some(ref p) = self.settings_path {
            atomic_write_json(p, &self.settings);
        }
    }

    pub fn save_data(&self) {
        if let Some(ref p) = self.data_path {
            let mut devs: Vec<NetworkDevice> = self.devices.values().cloned().collect();
            devs.sort_by(|a, b| b.last_seen_ms.cmp(&a.last_seen_ms));
            devs.truncate(MAX_STORED_DEVICES);
            let payload = PersistedDiscoveryData {
                devices: devs,
                events: self.events.iter().cloned().collect(),
                points: self.points.iter().cloned().collect(),
            };
            atomic_write_json(p, &payload);
        }
    }

    /// Resolves a stable device key safely:
    /// - If MAC is non-randomized hardware OUI: `mac:<MAC>` (handles DHCP IP reassignments cleanly!)
    /// - If MAC is locally-administered/randomized OR unavailable: key includes `iface` + `ip` or randomized MAC
    ///   so unrelated randomized-MAC hosts are never falsely merged.
    pub fn find_matching_device_id(
        &self,
        ip4: Option<&str>,
        ip6: Option<&str>,
        mac: Option<&str>,
        interface_name: &str,
    ) -> Option<String> {
        let norm_mac = mac.and_then(normalize_mac);
        if let Some(ref m) = norm_mac {
            if !is_locally_administered_mac(m) {
                if let Some(found) = self
                    .devices
                    .values()
                    .find(|d| d.network.mac_address.as_deref() == Some(m.as_str()))
                {
                    return Some(found.id.clone());
                }
            } else if let Some(found) = self.devices.values().find(|d| {
                d.network.mac_address.as_deref() == Some(m.as_str())
                    && d.network.interface_name == interface_name
            }) {
                return Some(found.id.clone());
            }
        }

        if let Some(ip) = ip4 {
            if let Some(found) = self.devices.values().find(|d| {
                d.network.interface_name == interface_name
                    && d.network.ipv4_address.as_deref() == Some(ip)
                    && (norm_mac.is_none()
                        || d.network.mac_address.is_none()
                        || d.network.mac_address == norm_mac)
            }) {
                return Some(found.id.clone());
            }
        }

        if let Some(ip) = ip6 {
            if let Some(found) = self.devices.values().find(|d| {
                d.network.interface_name == interface_name
                    && d.network.ipv6_address.as_deref() == Some(ip)
            }) {
                return Some(found.id.clone());
            }
        }

        None
    }

    pub fn build_new_device_id(
        &mut self,
        ip4: Option<&str>,
        ip6: Option<&str>,
        mac: Option<&str>,
        interface_name: &str,
    ) -> String {
        if let Some(m) = mac.and_then(normalize_mac) {
            if !is_locally_administered_mac(&m) {
                return format!("dev-mac-{}", m.replace(':', "").to_ascii_lowercase());
            }
            return format!(
                "dev-rmac-{}-{}",
                sanitize_id_part(interface_name),
                m.replace(':', "").to_ascii_lowercase()
            );
        }
        if let Some(ip) = ip4 {
            return format!(
                "dev-ip-{}-{}",
                sanitize_id_part(interface_name),
                ip.replace('.', "_")
            );
        }
        if let Some(ip) = ip6 {
            return format!(
                "dev-ip6-{}-{}",
                sanitize_id_part(interface_name),
                sanitize_id_part(ip)
            );
        }
        self.seq = self.seq.saturating_add(1);
        format!("dev-{}", self.seq)
    }

    pub fn push_event(
        &mut self,
        device_id: &str,
        device_label: &str,
        event_type: DeviceEventType,
        previous_value: Option<String>,
        new_value: Option<String>,
        interface_name: Option<String>,
        detail: String,
        timestamp_ms: u64,
    ) -> DeviceEvent {
        self.seq = self.seq.saturating_add(1);
        let ev = DeviceEvent {
            id: format!("dev-ev-{}-{}", timestamp_ms, self.seq),
            device_id: device_id.to_string(),
            device_label: device_label.to_string(),
            timestamp_ms,
            event_type,
            previous_value,
            new_value,
            interface_name,
            detail,
        };
        self.events.push_front(ev.clone());
        while self.events.len() > MAX_STORED_EVENTS {
            self.events.pop_back();
        }
        ev
    }

    pub fn record_snapshot_point(&mut self, timestamp_ms: u64) {
        let total = self.devices.len();
        let online = self
            .devices
            .values()
            .filter(|d| d.availability.status == super::models::DeviceStatus::Online)
            .count();
        let offline = self
            .devices
            .values()
            .filter(|d| d.availability.status == super::models::DeviceStatus::Offline)
            .count();
        let rtts: Vec<f32> = self
            .devices
            .values()
            .filter_map(|d| d.availability.last_response_ms)
            .collect();
        let avg_response_ms = if rtts.is_empty() {
            None
        } else {
            let sum: f32 = rtts.iter().sum();
            Some(((sum / rtts.len() as f32) * 100.0).round() / 100.0)
        };

        self.points.push_back(DeviceHistoryPoint {
            timestamp_ms,
            time_label: format_time_label(timestamp_ms),
            total_devices: total,
            online_devices: online,
            offline_devices: offline,
            avg_response_ms,
        });
        while self.points.len() > MAX_STORED_POINTS {
            self.points.pop_front();
        }
    }

    pub fn prune_expired(&mut self, now_ms: u64) {
        let cutoff = now_ms.saturating_sub((self.settings.retention_days as u64) * 86_400_000);
        self.events.retain(|e| e.timestamp_ms >= cutoff);
        self.points.retain(|p| p.timestamp_ms >= cutoff);
        self.devices
            .retain(|_, d| d.is_trusted || d.is_favorite || d.last_seen_ms >= cutoff);
        if self.devices.len() > MAX_STORED_DEVICES {
            let mut keys: Vec<(String, u64)> = self
                .devices
                .iter()
                .map(|(k, v)| (k.clone(), v.last_seen_ms))
                .collect();
            keys.sort_by_key(|k| k.1);
            let remove_count = keys.len().saturating_sub(MAX_STORED_DEVICES);
            for (k, _) in keys.into_iter().take(remove_count) {
                self.devices.remove(&k);
            }
        }
    }

    pub fn query_history(
        &self,
        period: &str,
        device_id: Option<&str>,
        now_ms: u64,
    ) -> DeviceHistory {
        let cutoff = period_to_cutoff(period, now_ms);
        let events: Vec<DeviceEvent> = self
            .events
            .iter()
            .filter(|e| {
                e.timestamp_ms >= cutoff
                    && device_id.map(|id| e.device_id == id).unwrap_or(true)
            })
            .take(500)
            .cloned()
            .collect();
        let points: Vec<DeviceHistoryPoint> = self
            .points
            .iter()
            .filter(|p| p.timestamp_ms >= cutoff)
            .cloned()
            .collect();

        DeviceHistory {
            period: period.to_string(),
            total_events: events.len(),
            events,
            points,
            retention_days: self.settings.retention_days,
            disclaimer:
                "History reflects observed discovery scans only. Devices using OS MAC randomization or sleeping Wi-Fi power-saving may appear as separate MAC entries or intermittent offline transitions."
                    .to_string(),
        }
    }

    pub fn clear_history(&mut self) {
        self.devices.clear();
        self.events.clear();
        self.points.clear();
        self.save_data();
    }
}

pub fn sanitize_settings(mut s: DeviceDiscoverySettings) -> DeviceDiscoverySettings {
    s.auto_discovery_interval_secs = s.auto_discovery_interval_secs.clamp(30, 86_400);
    s.probe_concurrency = s.probe_concurrency.clamp(4, 64);
    s.probe_timeout_ms = s.probe_timeout_ms.clamp(150, 3000);
    s.max_subnet_hosts = s.max_subnet_hosts.clamp(16, 1024);
    s.pause_under_high_cpu_percent = s.pause_under_high_cpu_percent.clamp(40.0, 99.0);
    s.retention_days = s.retention_days.clamp(1, 365);
    s.tcp_probe_ports = s
        .tcp_probe_ports
        .into_iter()
        .filter(|&p| p > 0)
        .take(32)
        .collect();
    if s.tcp_probe_ports.is_empty() {
        s.tcp_probe_ports = DeviceDiscoverySettings::default().tcp_probe_ports;
    }
    s
}

pub fn effective_category(dev: &NetworkDevice) -> DeviceCategory {
    dev.identity
        .user_category
        .unwrap_or(dev.identity.device_category)
}

pub fn compute_display_name(dev: &NetworkDevice) -> String {
    if let Some(ref custom) = dev.identity.custom_name {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    if let Some(ref host) = dev.identity.resolved_hostname {
        let trimmed = host.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    if let Some(ref ip) = dev.network.ipv4_address {
        return ip.clone();
    }
    if let Some(ref ip6) = dev.network.ipv6_address {
        return ip6.clone();
    }
    dev.network
        .mac_address
        .clone()
        .unwrap_or_else(|| "Unknown Device".to_string())
}

fn period_to_cutoff(period: &str, now_ms: u64) -> u64 {
    match period {
        "1h" => now_ms.saturating_sub(3_600_000),
        "24h" => now_ms.saturating_sub(86_400_000),
        "7d" => now_ms.saturating_sub(7 * 86_400_000),
        "30d" => now_ms.saturating_sub(30 * 86_400_000),
        _ => 0,
    }
}

fn format_time_label(ts_ms: u64) -> String {
    let secs = (ts_ms / 1000) as i64;
    let dt = DateTime::<Utc>::from_timestamp(secs, 0)
        .map(|u| u.with_timezone(&Local))
        .unwrap_or_else(Local::now);
    dt.format("%H:%M:%S").to_string()
}

fn sanitize_id_part(raw: &str) -> String {
    raw.chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect()
}

fn current_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn resolve_storage_paths() -> (Option<PathBuf>, Option<PathBuf>) {
    let base = if cfg!(target_os = "windows") {
        std::env::var_os("LOCALAPPDATA")
            .or_else(|| std::env::var_os("APPDATA"))
            .map(PathBuf::from)
    } else {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
    };
    let dir = base.map(|b| b.join("sysmon-pro"));
    if let Some(ref d) = dir {
        let _ = fs::create_dir_all(d);
    }
    (
        dir.as_ref().map(|d| d.join("device_discovery_history.json")),
        dir.as_ref().map(|d| d.join("device_discovery_settings.json")),
    )
}

fn atomic_write_json<T: Serialize>(target: &Path, val: &T) {
    let Some(parent) = target.parent() else {
        return;
    };
    let _ = fs::create_dir_all(parent);
    let tmp = parent.join(format!(
        "{}.tmp",
        target
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("discovery")
    ));
    if let Ok(json) = serde_json::to_string_pretty(val) {
        if fs::write(&tmp, json).is_ok() {
            let _ = fs::rename(&tmp, target);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::models::*;

    fn sample_device(id: &str, ip: &str, mac: Option<&str>, randomized: bool) -> NetworkDevice {
        NetworkDevice {
            id: id.to_string(),
            display_name: ip.to_string(),
            identity: DeviceIdentity {
                mac_address: mac.map(str::to_string),
                mac_randomized: randomized,
                vendor: "Test Vendor".to_string(),
                vendor_prefix: None,
                resolved_hostname: None,
                hostname_source: HostnameSource::None,
                custom_name: None,
                device_category: DeviceCategory::Unknown,
                user_category: None,
                effective_category: DeviceCategory::Unknown,
                operating_system_hint: None,
                identification_confidence: ConfidenceLevel::Low,
                evidence_notes: vec![],
            },
            network: DeviceNetworkInformation {
                ipv4_address: Some(ip.to_string()),
                ipv6_address: None,
                previous_ipv4_addresses: vec![],
                mac_address: mac.map(str::to_string),
                previous_mac_addresses: vec![],
                interface_name: "eth0".to_string(),
                subnet: Some("192.168.1.0/24".to_string()),
                is_gateway: false,
                is_local_host: false,
                discovery_source: "neighbor".to_string(),
                discovery_sources: vec!["neighbor".to_string()],
                reverse_dns: None,
                mdns_name: None,
                netbios_name: None,
            },
            availability: DeviceAvailability::default(),
            observed_services: vec![],
            first_seen_ms: 1000,
            last_seen_ms: 1000,
            is_new: true,
            is_unknown: true,
            ip_changed_recently: false,
            mac_changed_recently: false,
            is_trusted: false,
            is_ignored: false,
            is_favorite: false,
            notes: String::new(),
        }
    }

    #[test]
    fn matches_non_randomized_mac_across_ip_change_without_merging_randomized_macs() {
        let mut store = DeviceHistoryStore::with_paths(None, None);
        let d1 = sample_device("dev-mac-b827eb010203", "192.168.1.10", Some("B8:27:EB:01:02:03"), false);
        let d2 = sample_device("dev-rmac-eth0-021122334455", "192.168.1.20", Some("02:11:22:33:44:55"), true);
        store.devices.insert(d1.id.clone(), d1);
        store.devices.insert(d2.id.clone(), d2);

        // Same real hardware MAC moving to .15 matches existing d1
        assert_eq!(
            store.find_matching_device_id(Some("192.168.1.15"), None, Some("B8:27:EB:01:02:03"), "eth0").as_deref(),
            Some("dev-mac-b827eb010203")
        );

        // Different randomized MAC on same IP .20 must NOT merge with d2
        assert_eq!(
            store.find_matching_device_id(Some("192.168.1.20"), None, Some("02:AA:BB:CC:DD:EE"), "eth0"),
            None
        );
    }
}
