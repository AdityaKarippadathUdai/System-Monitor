use super::channels::{channel_to_frequency_mhz, frequency_to_band, frequency_to_channel};
use super::linux::OsWifiConnection;
use super::models::{WifiBand, WifiConnection, WifiSecurity, WifiSignalQuality, WifiStandard};
use super::oui::resolve_vendor_from_bssid;
use super::signal::classify_signal;
use crate::models::NetworkInterface;

pub const SIGNAL_SCALE_NOTE: &str =
    "Signal percentage uses the reporting OS/driver scale and may vary by adapter; RSSI (dBm) is shown directly when available.";

pub fn read_current_wifi_connection(
    preferred_iface: Option<&str>,
    sys_interfaces: &[NetworkInterface],
    wifi_ifaces: &[super::models::WifiInterface],
    now_ms: u64,
) -> Option<WifiConnection> {
    let target_iface = preferred_iface
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or_else(|| {
            wifi_ifaces
                .iter()
                .find(|w| w.connected)
                .or_else(|| wifi_ifaces.first())
                .map(|w| w.name.clone())
        })?;

    #[cfg(target_os = "linux")]
    let os_conn: Option<OsWifiConnection> =
        super::linux::read_current_connection(&target_iface, now_ms);

    #[cfg(target_os = "windows")]
    let os_conn: Option<OsWifiConnection> =
        super::windows::read_current_connection(&target_iface, now_ms);

    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    let os_conn: Option<OsWifiConnection> = None;

    let matching_net_iface = sys_interfaces.iter().find(|i| {
        i.name.eq_ignore_ascii_case(&target_iface)
            || i.display_name.eq_ignore_ascii_case(&target_iface)
    });

    if let Some(conn) = os_conn {
        Some(merge_os_connection(conn, matching_net_iface, now_ms))
    } else {
        Some(disconnected_connection(
            &target_iface,
            matching_net_iface,
            now_ms,
        ))
    }
}

pub fn merge_os_connection(
    conn: OsWifiConnection,
    sys_iface: Option<&NetworkInterface>,
    now_ms: u64,
) -> WifiConnection {
    let ipv4 = sys_iface.and_then(|i| i.ip4.clone());
    let ipv6 = sys_iface.and_then(|i| i.ip6.clone());
    let gateway = sys_iface.and_then(|i| i.gateway.clone());
    let dns_servers = sys_iface.map(|i| i.dns_servers.clone()).unwrap_or_default();

    let mut freq = conn.frequency_mhz;
    let channel = conn.channel.or_else(|| frequency_to_channel(freq));
    if freq.is_none() {
        if let Some(ch) = channel {
            let inferred_band = if (1..=14).contains(&ch) {
                WifiBand::Band24Ghz
            } else {
                WifiBand::Band5Ghz
            };
            freq = channel_to_frequency_mhz(ch, inferred_band);
        }
    }

    let band = frequency_to_band(freq);
    let quality = if conn.connected {
        classify_signal(conn.rssi_dbm, conn.signal_percent)
    } else {
        WifiSignalQuality::Unknown
    };
    let vendor_res = resolve_vendor_from_bssid(conn.bssid.as_deref());

    let link_speed_mbps = conn
        .link_speed_mbps
        .or_else(|| sys_iface.and_then(|i| i.speed_mbps.map(|s| s as u32)));

    WifiConnection {
        interface_name: conn.interface_name,
        connected: conn.connected,
        status_label: conn.status_label,
        ssid: if conn.connected && conn.hidden_ssid {
            Some("Hidden Network".to_string())
        } else {
            conn.ssid
        },
        hidden_ssid: conn.hidden_ssid,
        bssid: conn.bssid,
        signal_percent: conn.signal_percent,
        signal_quality: quality,
        signal_quality_label: quality.label().to_string(),
        rssi_dbm: conn.rssi_dbm,
        signal_scale_note: SIGNAL_SCALE_NOTE.to_string(),
        frequency_mhz: freq,
        band,
        band_label: band.label().to_string(),
        channel,
        channel_width_mhz: conn.channel_width_mhz,
        standard: conn.standard,
        standard_label: conn.standard.label().to_string(),
        security: conn.security,
        security_label: if conn.security == WifiSecurity::Unknown {
            conn.security_raw
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| conn.security.label().to_string())
        } else {
            conn.security.label().to_string()
        },
        auth_method: conn.auth_method,
        link_speed_mbps,
        rx_rate_mbps: conn.rx_rate_mbps,
        tx_rate_mbps: conn.tx_rate_mbps,
        ipv4,
        ipv6,
        gateway,
        dns_servers,
        vendor: vendor_res.vendor,
        vendor_is_known: vendor_res.is_known,
        mac_randomized_or_local: vendor_res.is_locally_administered,
        timestamp_ms: now_ms,
    }
}

pub fn disconnected_connection(
    interface_name: &str,
    sys_iface: Option<&NetworkInterface>,
    now_ms: u64,
) -> WifiConnection {
    WifiConnection {
        interface_name: interface_name.to_string(),
        connected: false,
        status_label: "Disconnected".to_string(),
        ssid: None,
        hidden_ssid: false,
        bssid: None,
        signal_percent: None,
        signal_quality: WifiSignalQuality::Unknown,
        signal_quality_label: WifiSignalQuality::Unknown.label().to_string(),
        rssi_dbm: None,
        signal_scale_note: SIGNAL_SCALE_NOTE.to_string(),
        frequency_mhz: None,
        band: WifiBand::Unknown,
        band_label: WifiBand::Unknown.label().to_string(),
        channel: None,
        channel_width_mhz: None,
        standard: WifiStandard::Unknown,
        standard_label: WifiStandard::Unknown.label().to_string(),
        security: WifiSecurity::Unknown,
        security_label: WifiSecurity::Unknown.label().to_string(),
        auth_method: None,
        link_speed_mbps: None,
        rx_rate_mbps: None,
        tx_rate_mbps: None,
        ipv4: sys_iface.and_then(|i| i.ip4.clone()),
        ipv6: sys_iface.and_then(|i| i.ip6.clone()),
        gateway: sys_iface.and_then(|i| i.gateway.clone()),
        dns_servers: sys_iface.map(|i| i.dns_servers.clone()).unwrap_or_default(),
        vendor: "Unknown vendor".to_string(),
        vendor_is_known: false,
        mac_randomized_or_local: false,
        timestamp_ms: now_ms,
    }
}
