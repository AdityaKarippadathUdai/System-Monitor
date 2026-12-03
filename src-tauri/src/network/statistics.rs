use super::models::NetworkStatistics;
use super::traffic::AggregatedTraffic;
use crate::models::NetworkInterface;
use std::collections::HashMap;
use std::time::Instant;

/// Computes safe monotonic bandwidth rates from OS cumulative byte counters,
/// handling counter resets, disappeared interfaces, link-down states, and sleep/resume jumps.
#[derive(Clone)]
struct MonotonicSample {
    rx_bytes: u64,
    tx_bytes: u64,
    sampled_at: Instant,
}

pub struct BandwidthRateCalculator {
    samples: HashMap<String, MonotonicSample>,
}

impl BandwidthRateCalculator {
    pub fn new() -> Self {
        Self {
            samples: HashMap::new(),
        }
    }

    /// Computes instantaneous `(rx_bytes_per_sec, tx_bytes_per_sec)` using monotonic `Instant`.
    /// Returns `0` on the very first sample, on counter reset (`new < old`), or when interface is down.
    pub fn compute_rate(
        &mut self,
        iface_name: &str,
        rx_total: u64,
        tx_total: u64,
        is_up: bool,
        fallback_rx_sec: u64,
        fallback_tx_sec: u64,
    ) -> (u64, u64) {
        let now = Instant::now();
        let Some(prev) = self.samples.get(iface_name).cloned() else {
            self.samples.insert(
                iface_name.to_string(),
                MonotonicSample {
                    rx_bytes: rx_total,
                    tx_bytes: tx_total,
                    sampled_at: now,
                },
            );
            return if is_up {
                (fallback_rx_sec, fallback_tx_sec)
            } else {
                (0, 0)
            };
        };

        let elapsed = now.duration_since(prev.sampled_at).as_secs_f64();
        self.samples.insert(
            iface_name.to_string(),
            MonotonicSample {
                rx_bytes: rx_total,
                tx_bytes: tx_total,
                sampled_at: now,
            },
        );

        if !is_up || elapsed < 0.05 {
            return (0, 0);
        }

        // Guard against sleep/resume long idle gaps (> 60s) producing phantom spikes
        if elapsed > 60.0 {
            return (0, 0);
        }

        let drx = if rx_total >= prev.rx_bytes {
            rx_total - prev.rx_bytes
        } else {
            // Counter wrapped or adapter reset; treat delta safely as 0 for this tick
            0
        };
        let dtx = if tx_total >= prev.tx_bytes {
            tx_total - prev.tx_bytes
        } else {
            0
        };

        let rx_rate = ((drx as f64) / elapsed).round() as u64;
        let tx_rate = ((dtx as f64) / elapsed).round() as u64;
        (rx_rate, tx_rate)
    }

    pub fn retain_active(&mut self, current_names: &[String]) {
        self.samples
            .retain(|k, _| current_names.iter().any(|name| name == k));
    }
}

pub fn build_network_statistics(
    interfaces: &[NetworkInterface],
    selected_interface: &str,
    include_virtual: bool,
    agg: &AggregatedTraffic,
    timestamp_ms: u64,
) -> NetworkStatistics {
    let scoped: Vec<&NetworkInterface> = if selected_interface == "all" {
        interfaces
            .iter()
            .filter(|i| is_included_in_aggregate(i, include_virtual))
            .collect()
    } else {
        interfaces
            .iter()
            .filter(|i| i.name == selected_interface)
            .collect()
    };

    let non_loopback: Vec<&NetworkInterface> = interfaces
        .iter()
        .filter(|i| is_included_in_aggregate(i, include_virtual))
        .collect();

    let active_interfaces_count = non_loopback.iter().filter(|i| i.is_up).count();
    let total_interfaces_count = non_loopback.len();
    let disconnected_interfaces_count = total_interfaces_count.saturating_sub(active_interfaces_count);

    let total_packets_rx = sum_opt(scoped.iter().map(|i| i.rx_packets));
    let total_packets_tx = sum_opt(scoped.iter().map(|i| i.tx_packets));
    let rx_errors = sum_opt(scoped.iter().map(|i| i.rx_errors));
    let tx_errors = sum_opt(scoped.iter().map(|i| i.tx_errors));
    let rx_dropped = sum_opt(scoped.iter().map(|i| i.rx_dropped));
    let tx_dropped = sum_opt(scoped.iter().map(|i| i.tx_dropped));

    let packet_loss_percent = match (total_packets_rx, total_packets_tx) {
        (Some(rp), Some(tp)) => {
            let total_pkts = rp.saturating_add(tp);
            let issues = rx_errors
                .unwrap_or(0)
                .saturating_add(tx_errors.unwrap_or(0))
                .saturating_add(rx_dropped.unwrap_or(0))
                .saturating_add(tx_dropped.unwrap_or(0));
            if total_pkts > 0 && issues > 0 {
                Some((((issues as f64 / total_pkts as f64) * 100.0) * 100.0).round() as f32 / 100.0)
            } else if total_pkts > 0 {
                Some(0.0)
            } else {
                None
            }
        }
        _ => None,
    };

    NetworkStatistics {
        interface_name: agg.selected_interface.clone(),
        total_bytes_rx: agg.total_downloaded,
        total_bytes_tx: agg.total_uploaded,
        session_bytes_rx: agg.session_downloaded,
        session_bytes_tx: agg.session_uploaded,
        total_packets_rx,
        total_packets_tx,
        rx_errors,
        tx_errors,
        rx_dropped,
        tx_dropped,
        packet_loss_percent,
        current_download_speed_bytes_sec: agg.download_speed,
        current_upload_speed_bytes_sec: agg.upload_speed,
        peak_download_speed_bytes_sec: agg.peak_download_speed,
        peak_upload_speed_bytes_sec: agg.peak_upload_speed,
        active_interfaces_count,
        disconnected_interfaces_count,
        total_interfaces_count,
        timestamp: timestamp_ms,
    }
}

pub fn build_single_interface_statistics(
    iface: &NetworkInterface,
    session_rx: u64,
    session_tx: u64,
    peak_rx: u64,
    peak_tx: u64,
    active_count: usize,
    disconnected_count: usize,
    total_count: usize,
    timestamp_ms: u64,
) -> NetworkStatistics {
    NetworkStatistics {
        interface_name: iface.name.clone(),
        total_bytes_rx: iface.rx_bytes_total,
        total_bytes_tx: iface.tx_bytes_total,
        session_bytes_rx: session_rx,
        session_bytes_tx: session_tx,
        total_packets_rx: iface.rx_packets,
        total_packets_tx: iface.tx_packets,
        rx_errors: iface.rx_errors,
        tx_errors: iface.tx_errors,
        rx_dropped: iface.rx_dropped,
        tx_dropped: iface.tx_dropped,
        packet_loss_percent: iface.packet_loss_percent,
        current_download_speed_bytes_sec: iface.rx_speed_bytes_sec,
        current_upload_speed_bytes_sec: iface.tx_speed_bytes_sec,
        peak_download_speed_bytes_sec: peak_rx.max(iface.rx_speed_bytes_sec),
        peak_upload_speed_bytes_sec: peak_tx.max(iface.tx_speed_bytes_sec),
        active_interfaces_count: active_count,
        disconnected_interfaces_count: disconnected_count,
        total_interfaces_count: total_count,
        timestamp: timestamp_ms,
    }
}

pub fn is_included_in_aggregate(iface: &NetworkInterface, include_virtual: bool) -> bool {
    if iface.r#type == "loopback" {
        return false;
    }
    if !include_virtual && iface.r#type == "virtual" {
        return false;
    }
    true
}

fn sum_opt<I: Iterator<Item = Option<u64>>>(iter: I) -> Option<u64> {
    let mut any = false;
    let mut total = 0u64;
    for item in iter {
        if let Some(v) = item {
            any = true;
            total = total.saturating_add(v);
        }
    }
    if any { Some(total) } else { None }
}
