use super::collector::{compute_coverage, format_time_label, AnalyticsInputBundle};
use super::models::{
    NetworkWifiAnalytics, WifiBandAnalyticsItem, WifiChannelCongestionItem,
    WifiSignalTimelinePoint,
};

pub fn build_wifi_analytics(bundle: &AnalyticsInputBundle) -> NetworkWifiAnalytics {
    let w = &bundle.window;
    let span_ms = w.end_ms.saturating_sub(w.start_ms);

    let pts_in_win: Vec<_> = bundle
        .wifi_signal_history
        .points
        .iter()
        .filter(|p| p.timestamp_ms >= w.start_ms && p.timestamp_ms <= w.end_ms)
        .collect();

    let rssi_vals: Vec<i32> = pts_in_win.iter().filter_map(|p| p.rssi_dbm).collect();
    let min_signal = rssi_vals.iter().copied().min();
    let max_signal = rssi_vals.iter().copied().max();
    let avg_signal = if !rssi_vals.is_empty() {
        let sum: i64 = rssi_vals.iter().map(|&v| i64::from(v)).sum();
        Some(((sum as f64 / rssi_vals.len() as f64) * 10.0).round() / 10.0)
    } else {
        bundle.wifi_conn.rssi_dbm.map(f64::from)
    };

    let mut ap_switches = 0usize;
    let mut prev_bssid: Option<&str> = None;
    for p in &pts_in_win {
        if let Some(b) = p.bssid.as_deref() {
            if let Some(prev) = prev_bssid {
                if prev != b {
                    ap_switches += 1;
                }
            }
            prev_bssid = Some(b);
        }
    }

    let band_stats: Vec<WifiBandAnalyticsItem> = bundle
        .wifi_bands
        .bands
        .iter()
        .map(|b| WifiBandAnalyticsItem {
            band: b.band_label.clone(),
            network_count: b.ap_count,
            congestion_label: if b.ap_count == 0 {
                "Clear".to_string()
            } else if b.ap_count <= 3 {
                "Low".to_string()
            } else if b.ap_count <= 8 {
                "Moderate".to_string()
            } else {
                "Congested".to_string()
            },
        })
        .collect();

    let mut channel_congestion: Vec<WifiChannelCongestionItem> = Vec::new();
    for ch in bundle
        .wifi_channels
        .channels_24ghz
        .iter()
        .chain(bundle.wifi_channels.channels_5ghz.iter())
        .chain(bundle.wifi_channels.channels_6ghz.iter())
    {
        if ch.nearby_ap_count > 0 || ch.overlapping_ap_count > 0 {
            channel_congestion.push(WifiChannelCongestionItem {
                channel: ch.channel,
                band: ch.band_label.clone(),
                ap_count: ch.nearby_ap_count,
                overlapping_count: ch.overlapping_ap_count,
            });
        }
    }
    channel_congestion.sort_by(|a, b| b.ap_count.cmp(&a.ap_count));

    let signal_timeline: Vec<WifiSignalTimelinePoint> = pts_in_win
        .iter()
        .map(|p| WifiSignalTimelinePoint {
            timestamp_ms: p.timestamp_ms,
            label: format_time_label(p.timestamp_ms, span_ms),
            rssi_dbm: p.rssi_dbm,
            signal_percent: p.signal_percent,
            tx_rate_mbps: p.link_speed_mbps,
            rx_rate_mbps: None,
        })
        .collect();

    NetworkWifiAnalytics {
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        supported: bundle.wifi_caps.supported,
        connected: bundle.wifi_conn.connected,
        active_interface: if bundle.wifi_conn.interface_name.is_empty() {
            None
        } else {
            Some(bundle.wifi_conn.interface_name.clone())
        },
        current_ssid: bundle.wifi_conn.ssid.clone(),
        current_bssid: bundle.wifi_conn.bssid.clone(),
        current_band: if bundle.wifi_conn.connected {
            Some(bundle.wifi_conn.band_label.clone())
        } else {
            None
        },
        current_channel: bundle.wifi_conn.channel,
        current_rssi_dbm: bundle.wifi_conn.rssi_dbm,
        current_signal_quality_percent: bundle.wifi_conn.signal_percent,
        tx_rate_mbps: bundle.wifi_conn.tx_rate_mbps,
        rx_rate_mbps: bundle.wifi_conn.rx_rate_mbps,
        security: if bundle.wifi_conn.connected {
            Some(bundle.wifi_conn.security_label.clone())
        } else {
            None
        },
        min_signal_dbm: min_signal,
        avg_signal_dbm: avg_signal,
        max_signal_dbm: max_signal,
        ap_switches_count: ap_switches,
        band_stats,
        channel_congestion,
        signal_timeline,
        limitations_note: bundle
            .wifi_caps
            .limitation_reason
            .clone()
            .unwrap_or_else(|| {
                "Channel congestion reflects nearby AP beacons observed by the host wireless scan backend."
                    .to_string()
            }),
        coverage: compute_coverage(bundle, 0),
    }
}
