use super::models::{
    WifiConnection, WifiSignalHistory, WifiSignalMeasurement, WifiSignalQuality,
};
use chrono::{DateTime, Local, TimeZone};
use std::collections::VecDeque;

const MAX_SIGNAL_SAMPLES: usize = 3600; // 1 hour at 1 Hz

pub fn classify_signal(rssi_dbm: Option<i32>, signal_percent: Option<u8>) -> WifiSignalQuality {
    if let Some(rssi) = rssi_dbm {
        if rssi >= -55 {
            WifiSignalQuality::Excellent
        } else if rssi >= -67 {
            WifiSignalQuality::Good
        } else if rssi >= -75 {
            WifiSignalQuality::Fair
        } else if rssi >= -85 {
            WifiSignalQuality::Weak
        } else {
            WifiSignalQuality::VeryWeak
        }
    } else if let Some(pct) = signal_percent {
        if pct >= 80 {
            WifiSignalQuality::Excellent
        } else if pct >= 60 {
            WifiSignalQuality::Good
        } else if pct >= 40 {
            WifiSignalQuality::Fair
        } else if pct >= 20 {
            WifiSignalQuality::Weak
        } else {
            WifiSignalQuality::VeryWeak
        }
    } else {
        WifiSignalQuality::Unknown
    }
}

pub struct WifiSignalTracker {
    samples: VecDeque<WifiSignalMeasurement>,
    last_interface: Option<String>,
}

impl WifiSignalTracker {
    pub fn new() -> Self {
        Self {
            samples: VecDeque::with_capacity(512),
            last_interface: None,
        }
    }

    pub fn record_connection(&mut self, conn: &WifiConnection) {
        if !conn.connected {
            return;
        }
        if conn.rssi_dbm.is_none() && conn.signal_percent.is_none() {
            return;
        }

        // Avoid recording identical sub-second duplicates
        if let Some(last) = self.samples.back() {
            if conn.timestamp_ms.saturating_sub(last.timestamp_ms) < 900 {
                return;
            }
        }

        self.last_interface = Some(conn.interface_name.clone());
        let sample = WifiSignalMeasurement {
            timestamp_ms: conn.timestamp_ms,
            time_label: format_time_label(conn.timestamp_ms),
            ssid: conn.ssid.clone(),
            bssid: conn.bssid.clone(),
            rssi_dbm: conn.rssi_dbm,
            signal_percent: conn.signal_percent,
            signal_quality: conn.signal_quality,
            link_speed_mbps: conn.link_speed_mbps,
            frequency_mhz: conn.frequency_mhz,
            channel: conn.channel,
        };
        self.samples.push_back(sample);
        while self.samples.len() > MAX_SIGNAL_SAMPLES {
            self.samples.pop_front();
        }
    }

    pub fn query_history(
        &self,
        range_secs: u64,
        current_conn: Option<&WifiConnection>,
        now_ms: u64,
    ) -> WifiSignalHistory {
        let clamped_range = range_secs.clamp(60, 3600);
        let cutoff = now_ms.saturating_sub(clamped_range * 1000);
        let points: Vec<WifiSignalMeasurement> = self
            .samples
            .iter()
            .filter(|s| s.timestamp_ms >= cutoff)
            .cloned()
            .collect();

        let rssi_vals: Vec<i32> = points.iter().filter_map(|p| p.rssi_dbm).collect();
        let pct_vals: Vec<u32> = points
            .iter()
            .filter_map(|p| p.signal_percent.map(|v| v as u32))
            .collect();

        let min_rssi_dbm = rssi_vals.iter().copied().min();
        let max_rssi_dbm = rssi_vals.iter().copied().max();
        let avg_rssi_dbm = if !rssi_vals.is_empty() {
            Some((rssi_vals.iter().map(|&v| v as i64).sum::<i64>() / rssi_vals.len() as i64) as i32)
        } else {
            None
        };
        let avg_signal_percent = if !pct_vals.is_empty() {
            Some((pct_vals.iter().sum::<u32>() / pct_vals.len() as u32) as u8)
        } else {
            None
        };

        let current = current_conn
            .filter(|c| c.connected)
            .map(|c| WifiSignalMeasurement {
                timestamp_ms: c.timestamp_ms,
                time_label: format_time_label(c.timestamp_ms),
                ssid: c.ssid.clone(),
                bssid: c.bssid.clone(),
                rssi_dbm: c.rssi_dbm,
                signal_percent: c.signal_percent,
                signal_quality: c.signal_quality,
                link_speed_mbps: c.link_speed_mbps,
                frequency_mhz: c.frequency_mhz,
                channel: c.channel,
            })
            .or_else(|| points.last().cloned());

        WifiSignalHistory {
            interface_name: current_conn
                .map(|c| c.interface_name.clone())
                .or_else(|| self.last_interface.clone()),
            range_secs: clamped_range,
            points,
            current,
            min_rssi_dbm,
            max_rssi_dbm,
            avg_rssi_dbm,
            avg_signal_percent,
            scale_note: "Signal percentages are reported directly by the OS/adapter driver and may differ across wireless chipsets; RSSI (dBm) is shown directly whenever exposed.".to_string(),
        }
    }
}

fn format_time_label(ts_ms: u64) -> String {
    let secs = (ts_ms / 1000) as i64;
    if let Some(dt) = Local.timestamp_opt(secs, 0).single() {
        let dt: DateTime<Local> = dt;
        dt.format("%H:%M:%S").to_string()
    } else {
        "00:00:00".to_string()
    }
}
