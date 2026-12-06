use super::linux::{OsScanFailure, OsScanOutcome};
use super::models::{
    WifiBand, WifiCapabilityStatus, WifiNetwork, WifiScanError, WifiScanResult, WifiScanStatus,
    WifiSecurity, WifiStandard,
};
use super::signal::classify_signal;
use std::collections::HashMap;

const MIN_ACTIVE_SCAN_INTERVAL_MS: u64 = 8_000;

pub fn deduplicate_networks(raw: Vec<WifiNetwork>) -> Vec<WifiNetwork> {
    let mut by_key: HashMap<String, WifiNetwork> = HashMap::new();

    for item in raw {
        let key = item
            .bssid
            .as_ref()
            .map(|b| b.to_ascii_uppercase())
            .unwrap_or_else(|| item.id.clone());

        if let Some(existing) = by_key.get_mut(&key) {
            existing.connected |= item.connected;
            existing.currently_observed |= item.currently_observed;
            existing.first_seen_ms = existing.first_seen_ms.min(item.first_seen_ms);
            existing.last_seen_ms = existing.last_seen_ms.max(item.last_seen_ms);

            if existing.hidden_ssid && !item.hidden_ssid {
                existing.ssid = item.ssid;
                existing.hidden_ssid = false;
            }
            if existing.rssi_dbm.is_none()
                || item.rssi_dbm.unwrap_or(i32::MIN) > existing.rssi_dbm.unwrap_or(i32::MIN)
            {
                existing.rssi_dbm = item.rssi_dbm.or(existing.rssi_dbm);
            }
            if existing.signal_percent.is_none()
                || item.signal_percent.unwrap_or(0) > existing.signal_percent.unwrap_or(0)
            {
                existing.signal_percent = item.signal_percent.or(existing.signal_percent);
            }
            if existing.frequency_mhz.is_none() {
                existing.frequency_mhz = item.frequency_mhz;
            }
            if existing.channel.is_none() {
                existing.channel = item.channel;
            }
            if existing.channel_width_mhz.is_none() {
                existing.channel_width_mhz = item.channel_width_mhz;
            }
            if existing.band == WifiBand::Unknown && item.band != WifiBand::Unknown {
                existing.band = item.band;
                existing.band_label = item.band.label().to_string();
            }
            if existing.security == WifiSecurity::Unknown && item.security != WifiSecurity::Unknown {
                existing.security = item.security;
                existing.security_label = item.security.label().to_string();
                existing.security_raw = item.security_raw.or(existing.security_raw.take());
                existing.auth_method = item.auth_method.or(existing.auth_method.take());
            }
            if existing.standard == WifiStandard::Unknown && item.standard != WifiStandard::Unknown {
                existing.standard = item.standard;
                existing.standard_label = item.standard.label().to_string();
            }
            if existing.max_rate_mbps.is_none() {
                existing.max_rate_mbps = item.max_rate_mbps;
            }
            let q = classify_signal(existing.rssi_dbm, existing.signal_percent);
            existing.signal_quality = q;
            existing.signal_quality_label = q.label().to_string();
        } else {
            by_key.insert(key, item);
        }
    }

    let mut list: Vec<WifiNetwork> = by_key.into_values().collect();
    list.sort_by(|a, b| {
        b.connected
            .cmp(&a.connected)
            .then_with(|| {
                b.rssi_dbm
                    .unwrap_or(-200)
                    .cmp(&a.rssi_dbm.unwrap_or(-200))
            })
            .then_with(|| {
                b.signal_percent
                    .unwrap_or(0)
                    .cmp(&a.signal_percent.unwrap_or(0))
            })
            .then_with(|| a.ssid.to_lowercase().cmp(&b.ssid.to_lowercase()))
    });
    list
}

pub struct WifiScannerState {
    pub scanning: bool,
    pub stop_requested: bool,
    pub status: WifiCapabilityStatus,
    pub status_label: String,
    pub active_interface: Option<String>,
    pub last_scan_started_ms: Option<u64>,
    pub last_scan_completed_ms: Option<u64>,
    pub auto_scan_enabled: bool,
    pub auto_scan_interval_secs: u64,
    pub last_error: Option<WifiScanError>,
    pub warning: Option<String>,
    pub networks: Vec<WifiNetwork>,
    first_seen_cache: HashMap<String, u64>,
}

impl WifiScannerState {
    pub fn new() -> Self {
        Self {
            scanning: false,
            stop_requested: false,
            status: WifiCapabilityStatus::WifiSupported,
            status_label: "Idle (Manual Scan)".to_string(),
            active_interface: None,
            last_scan_started_ms: None,
            last_scan_completed_ms: None,
            auto_scan_enabled: false,
            auto_scan_interval_secs: 30,
            last_error: None,
            warning: None,
            networks: Vec::new(),
            first_seen_cache: HashMap::new(),
        }
    }

    pub fn scan_status(&self) -> WifiScanStatus {
        WifiScanStatus {
            scanning: self.scanning,
            status: self.status,
            status_label: self.status_label.clone(),
            active_interface: self.active_interface.clone(),
            last_scan_started_ms: self.last_scan_started_ms,
            last_scan_completed_ms: self.last_scan_completed_ms,
            network_count: self.networks.len(),
            auto_scan_enabled: self.auto_scan_enabled,
            auto_scan_interval_secs: self.auto_scan_interval_secs,
            can_stop_scan: self.scanning,
            last_error: self.last_error.clone(),
            warning: self.warning.clone(),
        }
    }

    pub fn stop_scan(&mut self) -> WifiScanStatus {
        if self.scanning {
            self.stop_requested = true;
            self.scanning = false;
            self.status_label = "Scan cancelled by user".to_string();
        }
        self.auto_scan_enabled = false;
        self.scan_status()
    }

    pub fn set_auto_scan(&mut self, enabled: bool, interval_secs: Option<u64>) {
        self.auto_scan_enabled = enabled;
        if let Some(iv) = interval_secs {
            self.auto_scan_interval_secs = iv.clamp(15, 300);
        }
    }

    pub fn run_scan(
        &mut self,
        iface_name: Option<&str>,
        force_rescan: bool,
        now_ms: u64,
    ) -> WifiScanResult {
        let Some(iface) = iface_name.map(str::trim).filter(|s| !s.is_empty()) else {
            let err = WifiScanError {
                code: "no_wireless_adapter".to_string(),
                message: "No wireless interface available for scanning.".to_string(),
                remediation: Some(
                    "Connect or enable a Wi-Fi adapter and refresh capabilities.".to_string(),
                ),
                timestamp_ms: now_ms,
            };
            self.status = WifiCapabilityStatus::NoWirelessAdapter;
            self.status_label = "No Wireless Adapter".to_string();
            self.last_error = Some(err);
            return WifiScanResult {
                status: self.scan_status(),
                networks: self.networks.clone(),
                timestamp_ms: now_ms,
            };
        };

        if self.scanning {
            self.status = WifiCapabilityStatus::ScanInProgress;
            return WifiScanResult {
                status: self.scan_status(),
                networks: self.networks.clone(),
                timestamp_ms: now_ms,
            };
        }

        // Throttle hardware rescans to respect driver limits
        let should_trigger_rescan = if !force_rescan {
            false
        } else if let Some(prev) = self.last_scan_started_ms {
            now_ms.saturating_sub(prev) >= MIN_ACTIVE_SCAN_INTERVAL_MS
        } else {
            true
        };

        self.scanning = true;
        self.stop_requested = false;
        self.active_interface = Some(iface.to_string());
        self.last_scan_started_ms = Some(now_ms);
        self.last_error = None;
        self.warning = if force_rescan && !should_trigger_rescan {
            Some("Showing recent scan cache (hardware scan throttled to >= 8s intervals).".to_string())
        } else {
            None
        };

        #[cfg(target_os = "linux")]
        let outcome: Result<OsScanOutcome, OsScanFailure> =
            super::linux::scan_networks(iface, should_trigger_rescan, now_ms);

        #[cfg(target_os = "windows")]
        let outcome: Result<OsScanOutcome, OsScanFailure> =
            super::windows::scan_networks(iface, should_trigger_rescan, now_ms);

        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        let outcome: Result<OsScanOutcome, OsScanFailure> = Err(OsScanFailure::Unavailable(
            "Wi-Fi scanning is supported on Linux and Windows hosts.".to_string(),
        ));

        self.scanning = false;

        if self.stop_requested {
            self.stop_requested = false;
            return WifiScanResult {
                status: self.scan_status(),
                networks: self.networks.clone(),
                timestamp_ms: now_ms,
            };
        }

        match outcome {
            Ok(res) => {
                let mut deduped = deduplicate_networks(res.networks);
                for net in &mut deduped {
                    let first = *self.first_seen_cache.entry(net.id.clone()).or_insert(now_ms);
                    net.first_seen_ms = first;
                    net.last_seen_ms = now_ms;
                }
                self.networks = deduped;
                self.last_scan_completed_ms = Some(now_ms);
                self.status = WifiCapabilityStatus::WifiSupported;
                self.status_label = format!("Scan Complete ({} APs)", self.networks.len());
                if res.warning.is_some() {
                    self.warning = res.warning;
                }
            }
            Err(fail) => {
                let (status, code, msg, remediation) = match fail {
                    OsScanFailure::PermissionDenied(m) => (
                        WifiCapabilityStatus::ScanPermissionRequired,
                        "permission_required",
                        m,
                        Some("Grant NetworkManager scan permission (`org.freedesktop.NetworkManager.wifi.scan`), CAP_NET_ADMIN, or Windows Location access.".to_string()),
                    ),
                    OsScanFailure::WifiDisabled(m) => (
                        WifiCapabilityStatus::WifiDisabled,
                        "wifi_disabled",
                        m,
                        Some("Enable Wi-Fi in OS network settings or via `nmcli radio wifi on`.".to_string()),
                    ),
                    OsScanFailure::NoAdapter(m) => (
                        WifiCapabilityStatus::NoWirelessAdapter,
                        "no_wireless_adapter",
                        m,
                        Some("Verify a wireless adapter is connected and enabled.".to_string()),
                    ),
                    OsScanFailure::Unavailable(m) => (
                        WifiCapabilityStatus::ScanUnavailable,
                        "scan_unavailable",
                        m,
                        None,
                    ),
                };
                self.status = status;
                self.status_label = msg.clone();
                self.last_error = Some(WifiScanError {
                    code: code.to_string(),
                    message: msg,
                    remediation,
                    timestamp_ms: now_ms,
                });
            }
        }

        WifiScanResult {
            status: self.scan_status(),
            networks: self.networks.clone(),
            timestamp_ms: now_ms,
        }
    }
}
