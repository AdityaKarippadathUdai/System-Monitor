pub mod channels;
pub mod connection;
pub mod history;
pub mod linux;
pub mod models;
pub mod oui;
pub mod permissions;
pub mod scanner;
pub mod security;
pub mod signal;
pub mod windows;

use crate::models::NetworkInterface;
use channels::{build_band_statistics, build_channel_analysis};
use connection::read_current_wifi_connection;
use history::WifiHistoryStore;
use models::{
    WifiAccessPointDetails, WifiBand, WifiBandStatistics, WifiCapabilities, WifiChannelAnalysis,
    WifiConnection, WifiHistoryResponse, WifiInterface, WifiNetwork, WifiScanResult, WifiScanStatus,
    WifiSignalHistory, WifiSignalMeasurement,
};
use permissions::{evaluate_capabilities, PlatformCapabilityProbe};
use scanner::WifiScannerState;
use security::{security_explanation, security_severity};
use signal::WifiSignalTracker;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub struct WifiManager {
    pub selected_interface: Option<String>,
    pub scanner: WifiScannerState,
    pub signal_tracker: WifiSignalTracker,
    pub history: WifiHistoryStore,
    last_connection: Option<WifiConnection>,
    cached_capabilities: Option<WifiCapabilities>,
    last_capability_probe_ms: u64,
}

impl WifiManager {
    pub fn new() -> Self {
        Self {
            selected_interface: None,
            scanner: WifiScannerState::new(),
            signal_tracker: WifiSignalTracker::new(),
            history: WifiHistoryStore::new(),
            last_connection: None,
            cached_capabilities: None,
            last_capability_probe_ms: 0,
        }
    }

    pub fn get_capabilities(&mut self, force_refresh: bool) -> WifiCapabilities {
        let now_ms = now_epoch_ms();
        if !force_refresh {
            if let Some(ref caps) = self.cached_capabilities {
                if now_ms.saturating_sub(self.last_capability_probe_ms) < 5_000 {
                    return caps.clone();
                }
            }
        }

        let probe = probe_platform_capabilities();
        let caps = evaluate_capabilities(probe);

        if self.selected_interface.is_none() {
            self.selected_interface = caps
                .interfaces
                .iter()
                .find(|i| i.connected)
                .or_else(|| caps.interfaces.first())
                .map(|i| i.name.clone());
        }

        self.cached_capabilities = Some(caps.clone());
        self.last_capability_probe_ms = now_ms;
        caps
    }

    pub fn get_interfaces(&mut self) -> Vec<WifiInterface> {
        self.get_capabilities(false).interfaces
    }

    pub fn set_active_interface(&mut self, interface_name: Option<String>) {
        self.selected_interface = interface_name
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
    }

    pub fn get_connection(&mut self, sys_interfaces: &[NetworkInterface], iface_override: Option<&str>) -> WifiConnection {
        let now_ms = now_epoch_ms();
        let caps = self.get_capabilities(false);
        let target = iface_override
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or_else(|| self.selected_interface.clone());

        let conn = read_current_wifi_connection(
            target.as_deref(),
            sys_interfaces,
            &caps.interfaces,
            now_ms,
        )
        .unwrap_or_else(|| {
            connection::disconnected_connection(
                target.as_deref().unwrap_or("Unavailable"),
                None,
                now_ms,
            )
        });

        self.signal_tracker.record_connection(&conn);
        self.last_connection = Some(conn.clone());
        conn
    }

    pub fn tick_signal_only(&mut self, sys_interfaces: &[NetworkInterface]) -> Option<WifiConnection> {
        let caps = self.get_capabilities(false);
        if !caps.supported || caps.interfaces.is_empty() {
            return None;
        }
        let conn = self.get_connection(sys_interfaces, None);
        Some(conn)
    }

    pub fn scan_networks(&mut self, iface_override: Option<&str>, force_rescan: bool) -> WifiScanResult {
        let now_ms = now_epoch_ms();
        let caps = self.get_capabilities(true);

        let target = iface_override
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or_else(|| self.selected_interface.clone())
            .or_else(|| caps.interfaces.first().map(|i| i.name.clone()));

        if let Some(ref t) = target {
            self.selected_interface = Some(t.clone());
        }

        let res = self.scanner.run_scan(target.as_deref(), force_rescan, now_ms);
        if res.status.last_error.is_none() {
            self.history.record_scan(&res.networks, now_ms);
        }
        res
    }

    pub fn get_scan_status(&self) -> WifiScanStatus {
        self.scanner.scan_status()
    }

    pub fn stop_scan(&mut self) -> WifiScanStatus {
        self.scanner.stop_scan()
    }

    pub fn set_auto_scan_config(&mut self, enabled: bool, interval_secs: Option<u64>) -> WifiScanStatus {
        self.scanner.set_auto_scan(enabled, interval_secs);
        self.scanner.scan_status()
    }

    pub fn get_networks(&self) -> Vec<WifiNetwork> {
        self.scanner.networks.clone()
    }

    pub fn get_network_details(&self, id: &str) -> Option<WifiAccessPointDetails> {
        let net = self
            .scanner
            .networks
            .iter()
            .find(|n| n.id.eq_ignore_ascii_case(id) || n.bssid.as_deref().map(|b| b.eq_ignore_ascii_case(id)).unwrap_or(false))?
            .clone();

        let (samples, obs_count) = self.history.get_ap_samples(&net.id);
        let channel_overlap_note = if net.band == WifiBand::Band24Ghz {
            net.channel.map(|ch| {
                if matches!(ch, 1 | 6 | 11 | 14) {
                    format!("Channel {} is one of the canonical non-overlapping 2.4 GHz channels (assuming 20 MHz width).", ch)
                } else {
                    format!("Channel {} in 2.4 GHz partially overlaps adjacent channels, which can increase co-channel contention with nearby APs.", ch)
                }
            })
        } else {
            None
        };

        Some(WifiAccessPointDetails {
            security_description: security_explanation(net.security).to_string(),
            security_severity: security_severity(net.security).to_string(),
            vendor: net.vendor.clone(),
            vendor_is_known: net.vendor_is_known,
            mac_randomized_or_local: net.mac_randomized_or_local,
            identity_disclaimer: "Vendor attribution is derived strictly from a local IEEE OUI prefix registry matching the BSSID's first 3 octets. Some routers, hotspots, and mesh nodes use randomized or locally administered MACs; vendor identification is an indicator rather than guaranteed hardware identity.".to_string(),
            signal_observations: samples,
            observation_count: obs_count.max(1),
            channel_overlap_note,
            network: net,
        })
    }

    pub fn get_signal(&mut self, sys_interfaces: &[NetworkInterface]) -> Option<WifiSignalMeasurement> {
        let conn = self.get_connection(sys_interfaces, None);
        self.signal_tracker
            .query_history(60, Some(&conn), conn.timestamp_ms)
            .current
    }

    pub fn get_signal_history(
        &mut self,
        range_secs: Option<u64>,
        sys_interfaces: &[NetworkInterface],
    ) -> WifiSignalHistory {
        let conn = self.get_connection(sys_interfaces, None);
        self.signal_tracker
            .query_history(range_secs.unwrap_or(300), Some(&conn), conn.timestamp_ms)
    }

    pub fn get_channel_analysis(&self) -> WifiChannelAnalysis {
        build_channel_analysis(&self.scanner.networks, now_epoch_ms())
    }

    pub fn get_band_statistics(&mut self) -> WifiBandStatistics {
        let caps = self.get_capabilities(false);
        let active_name = self.selected_interface.as_deref();
        let supports_6ghz = caps
            .interfaces
            .iter()
            .find(|i| active_name.map(|n| n == i.name).unwrap_or(true))
            .and_then(|i| i.supports_6ghz);

        build_band_statistics(&self.scanner.networks, supports_6ghz, now_epoch_ms())
    }

    pub fn get_history(&self, period: Option<&str>) -> WifiHistoryResponse {
        self.history.query(period.unwrap_or("7d"), now_epoch_ms())
    }

    pub fn set_retention_days(&mut self, days: u32) -> u32 {
        self.history.set_retention_days(days, now_epoch_ms())
    }

    pub fn clear_history(&mut self) -> WifiHistoryResponse {
        self.history.clear();
        self.history.query("7d", now_epoch_ms())
    }
}

fn probe_platform_capabilities() -> PlatformCapabilityProbe {
    #[cfg(target_os = "linux")]
    {
        linux::probe_capabilities_and_interfaces()
    }
    #[cfg(target_os = "windows")]
    {
        windows::probe_capabilities_and_interfaces()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        PlatformCapabilityProbe {
            interfaces: Vec::new(),
            radio_enabled: None,
            network_manager_available: None,
            iw_available: None,
            wlan_api_available: Some(false),
            wlan_service_running: None,
            permission_denied: false,
            backend: "Unsupported".to_string(),
            notes: vec!["Wi-Fi monitoring is supported on Linux and Windows.".to_string()],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::wifi::channels::{
        channels_overlap_24ghz, frequency_to_band, frequency_to_channel,
    };
    use crate::network::wifi::linux::{
        parse_iw_scan_output, parse_nmcli_wifi_list, split_nmcli_terse_line,
    };
    use crate::network::wifi::models::{WifiCapabilityStatus, WifiSecurity, WifiSignalQuality, WifiStandard};
    use crate::network::wifi::oui::resolve_vendor_from_bssid;
    use crate::network::wifi::permissions::evaluate_capabilities;
    use crate::network::wifi::scanner::deduplicate_networks;
    use crate::network::wifi::security::classify_security_label;
    use crate::network::wifi::signal::classify_signal;

    #[test]
    fn test_nmcli_terse_escaped_colons_bssid_and_ssid() {
        let line = "*:AA\\:BB\\:CC\\:DD\\:EE\\:FF:Home\\:WiFi:36:5180 MHz:866 Mbit/s:82:WPA2";
        let fields = split_nmcli_terse_line(line);
        assert_eq!(fields.len(), 8);
        assert_eq!(fields[0], "*");
        assert_eq!(fields[1], "AA:BB:CC:DD:EE:FF");
        assert_eq!(fields[2], "Home:WiFi");
        assert_eq!(fields[4], "5180 MHz");
    }

    #[test]
    fn test_parse_nmcli_wifi_list_and_hidden_ssid() {
        let sample = concat!(
            "*:18\\:E8\\:29\\:11\\:22\\:33:StudioNet:6:2437 MHz:144 Mbit/s:74:WPA2\n",
            " :00\\:11\\:22\\:33\\:44\\:55:--:149:5745 MHz:866 Mbit/s:48:WPA3\n",
            " :02\\:00\\:00\\:00\\:00\\:01::11:2462 MHz:54 Mbit/s:30:--\n"
        );
        let parsed = parse_nmcli_wifi_list(sample, "wlan0", 1_000_000);
        assert_eq!(parsed.len(), 3);

        assert!(parsed[0].connected);
        assert_eq!(parsed[0].ssid, "StudioNet");
        assert!(!parsed[0].hidden_ssid);
        assert_eq!(parsed[0].band, WifiBand::Band24Ghz);
        assert_eq!(parsed[0].channel, Some(6));
        assert_eq!(parsed[0].security, WifiSecurity::Wpa2);
        assert_eq!(parsed[0].vendor, "Ubiquiti Inc.");

        assert_eq!(parsed[1].ssid, "Hidden Network");
        assert!(parsed[1].hidden_ssid);
        assert_eq!(parsed[1].band, WifiBand::Band5Ghz);
        assert_eq!(parsed[1].security, WifiSecurity::Wpa3);

        assert_eq!(parsed[2].ssid, "Hidden Network");
        assert!(parsed[2].hidden_ssid);
        assert_eq!(parsed[2].security, WifiSecurity::Open);
        assert!(parsed[2].mac_randomized_or_local);
    }

    #[test]
    fn test_parse_iw_scan_output_6ghz_and_standards() {
        let iw_sample = "\
BSS 74:83:c2:aa:bb:cc(on wlan0) -- associated
\tfreq: 5975
\tsignal: -52.00 dBm
\tSSID: Lab6E
\tcapability: ESS Privacy (0x0011)
\tRSN:
\t\t * Authentication suites: SAE
\tHE capabilities:
\tHE Operation:
\tVHT operation:
\t\t * channel width: 2 (160 MHz)
BSS aa:bb:cc:11:22:33(on wlan0)
\tfreq: 2412
\tsignal: -79.00 dBm
\tSSID: LegacyNet
\tDS Parameter set: channel 1
\tcapability: ESS (0x0001)
";
        let nets = parse_iw_scan_output(iw_sample, "wlan0", 2_000_000);
        assert_eq!(nets.len(), 2);

        assert!(nets[0].connected);
        assert_eq!(nets[0].band, WifiBand::Band6Ghz);
        assert_eq!(nets[0].channel, Some(5));
        assert_eq!(nets[0].rssi_dbm, Some(-52));
        assert_eq!(nets[0].standard, WifiStandard::Dot11ax);
        assert_eq!(nets[0].security, WifiSecurity::Wpa3);
        assert_eq!(nets[0].channel_width_mhz, Some(160));
        assert_eq!(nets[0].signal_quality, WifiSignalQuality::Excellent);

        assert!(!nets[1].connected);
        assert_eq!(nets[1].band, WifiBand::Band24Ghz);
        assert_eq!(nets[1].channel, Some(1));
        assert_eq!(nets[1].security, WifiSecurity::Open);
        assert_eq!(nets[1].signal_quality, WifiSignalQuality::Weak);
    }

    #[test]
    fn test_signal_quality_classification_boundaries() {
        assert_eq!(classify_signal(Some(-50), None), WifiSignalQuality::Excellent);
        assert_eq!(classify_signal(Some(-60), None), WifiSignalQuality::Good);
        assert_eq!(classify_signal(Some(-72), None), WifiSignalQuality::Fair);
        assert_eq!(classify_signal(Some(-80), None), WifiSignalQuality::Weak);
        assert_eq!(classify_signal(Some(-92), None), WifiSignalQuality::VeryWeak);
        assert_eq!(classify_signal(None, Some(85)), WifiSignalQuality::Excellent);
        assert_eq!(classify_signal(None, None), WifiSignalQuality::Unknown);
    }

    #[test]
    fn test_frequency_to_band_and_channel_mappings() {
        assert_eq!(frequency_to_band(Some(2412)), WifiBand::Band24Ghz);
        assert_eq!(frequency_to_channel(Some(2412)), Some(1));
        assert_eq!(frequency_to_channel(Some(2484)), Some(14));

        assert_eq!(frequency_to_band(Some(5180)), WifiBand::Band5Ghz);
        assert_eq!(frequency_to_channel(Some(5180)), Some(36));

        assert_eq!(frequency_to_band(Some(5955)), WifiBand::Band6Ghz);
        assert_eq!(frequency_to_channel(Some(5955)), Some(1));
        assert_eq!(frequency_to_channel(Some(5935)), Some(2));

        assert_eq!(frequency_to_band(None), WifiBand::Unknown);
        assert_eq!(frequency_to_channel(Some(9999)), None);
    }

    #[test]
    fn test_security_classification() {
        assert_eq!(classify_security_label(""), WifiSecurity::Open);
        assert_eq!(classify_security_label("WEP"), WifiSecurity::Wep);
        assert_eq!(classify_security_label("WPA"), WifiSecurity::Wpa);
        assert_eq!(classify_security_label("WPA2"), WifiSecurity::Wpa2);
        assert_eq!(classify_security_label("WPA3"), WifiSecurity::Wpa3);
        assert_eq!(classify_security_label("WPA2 WPA3 SAE"), WifiSecurity::Wpa2Wpa3);
        assert_eq!(classify_security_label("WPA2 802.1X"), WifiSecurity::Enterprise);
        assert_eq!(classify_security_label("SOMETHING_CUSTOM"), WifiSecurity::Unknown);
    }

    #[test]
    fn test_bssid_deduplication_and_multiple_aps_same_ssid() {
        let mut a = parse_nmcli_wifi_list("*:18\\:E8\\:29\\:11\\:22\\:33:Corp:6:2437 MHz:144 Mbit/s:70:WPA2", "wlan0", 100);
        let b = parse_nmcli_wifi_list(" :18\\:E8\\:29\\:11\\:22\\:33:Corp:6:2437 MHz:144 Mbit/s:78:WPA2", "wlan0", 110);
        let c = parse_nmcli_wifi_list(" :18\\:E8\\:29\\:99\\:88\\:77:Corp:36:5180 MHz:866 Mbit/s:80:WPA2", "wlan0", 110);
        a.extend(b);
        a.extend(c);

        let deduped = deduplicate_networks(a);
        // Same SSID "Corp" with TWO different BSSIDs stays 2 APs; duplicate BSSID merged into 1
        assert_eq!(deduped.len(), 2);
        let connected_ap = deduped.iter().find(|n| n.bssid.as_deref() == Some("18:E8:29:11:22:33")).unwrap();
        assert!(connected_ap.connected);
        assert_eq!(connected_ap.signal_percent, Some(78));
    }

    #[test]
    fn test_24ghz_channel_overlap_and_recommendations() {
        assert!(channels_overlap_24ghz(1, Some(20), 3, Some(20)));
        assert!(!channels_overlap_24ghz(1, Some(20), 6, Some(20)));
        assert!(!channels_overlap_24ghz(6, Some(20), 11, Some(20)));

        let nets = parse_nmcli_wifi_list(
            concat!(
                " :18\\:E8\\:29\\:00\\:00\\:01:Net1:1:2412 MHz:144 Mbit/s:80:WPA2\n",
                " :18\\:E8\\:29\\:00\\:00\\:02:Net2:1:2412 MHz:144 Mbit/s:70:WPA2\n",
                " :18\\:E8\\:29\\:00\\:00\\:03:Net3:6:2437 MHz:144 Mbit/s:65:WPA2\n"
            ),
            "wlan0",
            500,
        );
        let analysis = build_channel_analysis(&nets, 500);
        assert!(analysis.recommended_24ghz_channels.contains(&11));
        assert!(!analysis.recommended_24ghz_channels.contains(&1));
    }

    #[test]
    fn test_history_retention_and_currently_observed_transitions() {
        let mut store = WifiHistoryStore::with_storage_path(None);
        let scan1 = parse_nmcli_wifi_list(
            concat!(
                "*:18\\:E8\\:29\\:00\\:00\\:01:Office:6:2437 MHz:144 Mbit/s:80:WPA2\n",
                " :18\\:E8\\:29\\:00\\:00\\:02:Cafe:11:2462 MHz:144 Mbit/s:50:WPA2\n"
            ),
            "wlan0",
            1_000_000,
        );
        store.record_scan(&scan1, 1_000_000);

        let scan2 = parse_nmcli_wifi_list(
            "*:18\\:E8\\:29\\:00\\:00\\:01:Office:6:2437 MHz:144 Mbit/s:82:WPA2\n",
            "wlan0",
            1_060_000,
        );
        store.record_scan(&scan2, 1_060_000);

        let q = store.query("7d", 1_060_000);
        assert_eq!(q.total_entries, 2);
        assert_eq!(q.currently_observed_count, 1);

        let cafe = q.entries.iter().find(|e| e.ssid == "Cafe").unwrap();
        assert!(!cafe.currently_observed);

        // Advance time 10 days -> retention=7d should expire records
        let ten_days_later = 1_060_000 + 10 * 24 * 3600 * 1000;
        let q_expired = store.query("30d", ten_days_later);
        assert_eq!(q_expired.entries.len(), 2); // before prune
        store.set_retention_days(7, ten_days_later);
        let q_pruned = store.query("30d", ten_days_later);
        assert_eq!(q_pruned.entries.len(), 0);
    }

    #[test]
    fn test_oui_vendor_lookup_and_local_mac_flag() {
        let ubnt = resolve_vendor_from_bssid(Some("18:E8:29:AA:BB:CC"));
        assert_eq!(ubnt.vendor, "Ubiquiti Inc.");
        assert!(ubnt.is_known);
        assert!(!ubnt.is_locally_administered);

        let randomized = resolve_vendor_from_bssid(Some("02:12:34:56:78:9A"));
        assert!(!randomized.is_known);
        assert!(randomized.is_locally_administered);
    }

    #[test]
    fn test_capability_evaluation_states() {
        let no_hw = evaluate_capabilities(PlatformCapabilityProbe {
            interfaces: vec![],
            radio_enabled: None,
            network_manager_available: Some(true),
            iw_available: Some(true),
            wlan_api_available: None,
            wlan_service_running: None,
            permission_denied: false,
            backend: "NetworkManager".to_string(),
            notes: vec![],
        });
        assert_eq!(no_hw.status, WifiCapabilityStatus::NoWirelessAdapter);
        assert!(!no_hw.supported);

        let disabled = evaluate_capabilities(PlatformCapabilityProbe {
            interfaces: vec![WifiInterface {
                name: "wlan0".to_string(),
                display_name: "wlan0".to_string(),
                mac: None,
                driver: None,
                is_up: false,
                radio_enabled: Some(false),
                connected: false,
                supports_scan: false,
                supports_6ghz: None,
                backend: "nmcli".to_string(),
                state_label: "unavailable".to_string(),
            }],
            radio_enabled: Some(false),
            network_manager_available: Some(true),
            iw_available: Some(true),
            wlan_api_available: None,
            wlan_service_running: None,
            permission_denied: false,
            backend: "nmcli".to_string(),
            notes: vec![],
        });
        assert_eq!(disabled.status, WifiCapabilityStatus::WifiDisabled);
        assert!(!disabled.can_scan);
    }

    #[test]
    fn test_windows_wifi_enum_and_ie_helpers() {
        assert_eq!(super::windows::map_dot11_phy_type(8), WifiStandard::Dot11ac);
        assert_eq!(super::windows::map_dot11_phy_type(10), WifiStandard::Dot11ax);
        assert_eq!(super::windows::map_dot11_phy_type(99), WifiStandard::Unknown);

        let (sec_open, _, lbl_open) = super::windows::map_windows_auth_cipher(1, 0, false, false);
        assert_eq!(sec_open, WifiSecurity::Open);
        assert_eq!(lbl_open, "Open");

        let (sec_wpa2, auth_wpa2, lbl_wpa2) = super::windows::map_windows_auth_cipher(7, 4, true, false);
        assert_eq!(sec_wpa2, WifiSecurity::Wpa2);
        assert_eq!(auth_wpa2.as_deref(), Some("PSK"));
        assert_eq!(lbl_wpa2, "WPA2-PSK");

        let (sec_sae, auth_sae, lbl_sae) = super::windows::map_windows_auth_cipher(9, 4, true, false);
        assert_eq!(sec_sae, WifiSecurity::Wpa3);
        assert_eq!(auth_sae.as_deref(), Some("SAE"));
        assert_eq!(lbl_sae, "WPA3-SAE");
        assert_eq!(classify_security_label("WPA3-SAE"), WifiSecurity::Wpa3);

        let (sec_ent, auth_ent, lbl_ent) = super::windows::map_windows_auth_cipher(11, 4, true, false);
        assert_eq!(sec_ent, WifiSecurity::Enterprise);
        assert_eq!(auth_ent.as_deref(), Some("802.1X / EAP"));
        assert_eq!(lbl_ent, "WPA3-Enterprise");
        assert_eq!(classify_security_label("WPA3-Enterprise"), WifiSecurity::Enterprise);

        let (sec_unk, auth_unk, lbl_unk) = super::windows::map_windows_auth_cipher(99, 4, true, false);
        assert_eq!(sec_unk, WifiSecurity::Unknown);
        assert_eq!(auth_unk, None);
        assert_eq!(lbl_unk, "Unknown");

        // HT Operation IE (id=61, len=2, sec_offset=1 -> 40 MHz) + VHT Operation IE (id=192, len=1, width=1 -> 80 MHz)
        let ies = [61u8, 2, 36, 1, 192, 1, 1];
        assert_eq!(super::windows::parse_ie_channel_width(&ies), Some(80));
    }
}
