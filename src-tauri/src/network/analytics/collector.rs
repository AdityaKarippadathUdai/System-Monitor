use super::models::{
    AnalyticsFilterQuery, CoverageState, ModuleCoverageItem, NetworkAnalyticsCoverage,
    NetworkAnalyticsSnapshot, PeriodMetricDelta,
};
use crate::models::NetworkInterface;
use crate::network::device_discovery::models::{
    DeviceDiscoveryStatistics, DeviceHistory, NetworkDevice,
};
use crate::network::dns::models::{
    DnsMonitoringStatus, DnsServerConfiguration, DnsStatistics, DnsTransaction,
};
use crate::network::models::{
    ConnectionEvent, NetworkAttributionCapabilities, NetworkAttributionStatus, NetworkConnection,
    NetworkHistoryPoint, NetworkTrafficOverview, ProcessHistorySummary, ProcessNetworkUsage,
};
use crate::network::packet_monitor::models::{
    PacketCaptureStatus, PacketMetadata, PacketStatistics,
};
use crate::network::security::models::{
    ListeningPortRecord, MonitoredEndpoint, SecurityAlert, SecurityStatistics,
};
use crate::network::speed_test::models::{NetworkQualityDashboard, NetworkQualityHistory};
use crate::network::wifi::models::{
    WifiBandStatistics, WifiCapabilities, WifiChannelAnalysis, WifiConnection, WifiHistoryResponse,
    WifiNetwork, WifiSignalHistory,
};

#[derive(Debug, Clone)]
pub struct AnalyticsWindow {
    pub label: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub prev_start_ms: u64,
    pub prev_end_ms: u64,
}

pub struct AnalyticsInputBundle {
    pub now_ms: u64,
    pub window: AnalyticsWindow,
    pub selected_interface: String,
    pub include_virtual: bool,
    pub overview: Option<NetworkTrafficOverview>,
    pub interfaces: Vec<NetworkInterface>,
    pub history_points_current: Vec<NetworkHistoryPoint>,
    pub history_points_prev: Vec<NetworkHistoryPoint>,
    pub connections: Vec<NetworkConnection>,
    pub listening_sockets: Vec<ListeningPortRecord>,
    pub connection_events: Vec<ConnectionEvent>,
    pub processes: Vec<ProcessNetworkUsage>,
    pub apps_current: Vec<ProcessHistorySummary>,
    pub attribution_status: NetworkAttributionStatus,
    pub capabilities: NetworkAttributionCapabilities,
    pub packet_status: PacketCaptureStatus,
    pub packet_stats: PacketStatistics,
    pub packet_recent: Vec<PacketMetadata>,
    pub wifi_caps: WifiCapabilities,
    pub wifi_conn: WifiConnection,
    pub wifi_networks: Vec<WifiNetwork>,
    pub wifi_signal_history: WifiSignalHistory,
    pub wifi_bands: WifiBandStatistics,
    pub wifi_channels: WifiChannelAnalysis,
    pub wifi_history: WifiHistoryResponse,
    pub dns_status: DnsMonitoringStatus,
    pub dns_servers: DnsServerConfiguration,
    pub dns_stats: DnsStatistics,
    pub dns_queries: Vec<DnsTransaction>,
    pub security_stats: SecurityStatistics,
    pub security_alerts: Vec<SecurityAlert>,
    pub security_endpoints: Vec<MonitoredEndpoint>,
    pub speed_dashboard: NetworkQualityDashboard,
    pub speed_history: NetworkQualityHistory,
    pub device_stats: DeviceDiscoveryStatistics,
    pub device_list: Vec<NetworkDevice>,
    pub device_history: DeviceHistory,
    pub snapshots_current: Vec<NetworkAnalyticsSnapshot>,
    pub snapshots_prev: Vec<NetworkAnalyticsSnapshot>,
    pub retention_days: u32,
}

pub fn resolve_window(filter: &Option<AnalyticsFilterQuery>, now_ms: u64) -> AnalyticsWindow {
    let range = filter
        .as_ref()
        .and_then(|f| f.range.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("24h");

    if range.eq_ignore_ascii_case("custom") {
        if let Some(f) = filter {
            if let (Some(s), Some(e)) = (f.start_ms, f.end_ms) {
                let end = e.max(s + 1000).min(now_ms + 60_000);
                let start = s.min(end.saturating_sub(1000));
                let span = end.saturating_sub(start).max(60_000);
                return AnalyticsWindow {
                    label: "custom".to_string(),
                    start_ms: start,
                    end_ms: end,
                    prev_start_ms: start.saturating_sub(span),
                    prev_end_ms: start,
                };
            }
        }
    }

    let duration_ms: u64 = match range {
        "5m" => 5 * 60_000,
        "15m" => 15 * 60_000,
        "1h" => 60 * 60_000,
        "6h" => 6 * 3600 * 1000,
        "24h" => 24 * 3600 * 1000,
        "7d" => 7 * 24 * 3600 * 1000,
        "30d" => 30 * 24 * 3600 * 1000,
        _ => 24 * 3600 * 1000,
    };

    let start = now_ms.saturating_sub(duration_ms);
    AnalyticsWindow {
        label: match range {
            "5m" | "15m" | "1h" | "6h" | "24h" | "7d" | "30d" => range.to_string(),
            _ => "24h".to_string(),
        },
        start_ms: start,
        end_ms: now_ms,
        prev_start_ms: start.saturating_sub(duration_ms),
        prev_end_ms: start,
    }
}

pub fn period_to_short_str(window: &AnalyticsWindow) -> &'static str {
    let span = window.end_ms.saturating_sub(window.start_ms);
    if span <= 5 * 60_000 + 5_000 {
        "5m"
    } else if span <= 15 * 60_000 + 5_000 {
        "15m"
    } else if span <= 65 * 60_000 {
        "1h"
    } else if span <= 25 * 3600 * 1000 {
        "24h"
    } else if span <= 8 * 24 * 3600 * 1000 {
        "7d"
    } else {
        "30d"
    }
}

pub fn compute_metric_delta(current: Option<f64>, previous: Option<f64>) -> PeriodMetricDelta {
    match (current, previous) {
        (Some(c), Some(p)) => {
            let abs = c - p;
            let pct = if p.abs() > 1e-9 {
                Some(((abs / p) * 1000.0).round() / 10.0)
            } else {
                None
            };
            let trend = if abs.abs() < 1e-6 {
                "flat"
            } else if abs > 0.0 {
                "up"
            } else {
                "down"
            };
            PeriodMetricDelta {
                current: Some(c),
                previous: Some(p),
                absolute_change: Some(abs),
                percent_change: pct,
                trend: trend.to_string(),
            }
        }
        (Some(c), None) => PeriodMetricDelta {
            current: Some(c),
            previous: None,
            absolute_change: None,
            percent_change: None,
            trend: "unavailable".to_string(),
        },
        (None, Some(p)) => PeriodMetricDelta {
            current: None,
            previous: Some(p),
            absolute_change: None,
            percent_change: None,
            trend: "unavailable".to_string(),
        },
        (None, None) => PeriodMetricDelta {
            current: None,
            previous: None,
            absolute_change: None,
            percent_change: None,
            trend: "unavailable".to_string(),
        },
    }
}

pub fn compute_coverage(bundle: &AnalyticsInputBundle, gaps_detected: usize) -> NetworkAnalyticsCoverage {
    let w = &bundle.window;
    let span_ms = w.end_ms.saturating_sub(w.start_ms).max(1);
    let expected_bucket_ms: u64 = if span_ms <= 65 * 60_000 {
        5_000
    } else if span_ms <= 26 * 3600 * 1000 {
        60_000
    } else {
        900_000
    };
    let expected_samples = ((span_ms / expected_bucket_ms).max(1) as usize).min(20_000);
    let observed_samples = bundle
        .history_points_current
        .len()
        .max(bundle.snapshots_current.len());

    let traffic_pct = if observed_samples == 0 {
        if bundle.overview.is_some() {
            15.0
        } else {
            0.0
        }
    } else {
        ((observed_samples as f32 / expected_samples as f32) * 100.0).clamp(5.0, 100.0)
    };

    let traffic_status = if observed_samples >= 3 && gaps_detected == 0 {
        CoverageState::Available
    } else if observed_samples > 0 || bundle.overview.is_some() {
        CoverageState::Partial
    } else {
        CoverageState::Unavailable
    };

    let apps_status = if bundle.capabilities.per_process_bytes_supported {
        if !bundle.apps_current.is_empty() || !bundle.processes.is_empty() {
            CoverageState::Available
        } else {
            CoverageState::Partial
        }
    } else if !bundle.processes.is_empty() {
        CoverageState::Partial
    } else {
        CoverageState::Unavailable
    };
    let apps_pct = match apps_status {
        CoverageState::Available => 100.0,
        CoverageState::Partial => 55.0,
        CoverageState::Unavailable => 0.0,
    };

    let packet_running = bundle.packet_status.retained_packets > 0 || bundle.packet_stats.total_packets > 0;
    let packet_status = if packet_running {
        CoverageState::Available
    } else if bundle.packet_status.last_error.is_none() {
        CoverageState::Partial
    } else {
        CoverageState::Unavailable
    };
    let packet_pct = match packet_status {
        CoverageState::Available => 100.0,
        CoverageState::Partial => 25.0,
        CoverageState::Unavailable => 0.0,
    };

    let dns_in_win = bundle
        .dns_queries
        .iter()
        .filter(|q| q.timestamp_ms >= w.start_ms && q.timestamp_ms <= w.end_ms)
        .count();
    let dns_status = if dns_in_win > 0 {
        CoverageState::Available
    } else if !bundle.dns_servers.servers.is_empty() {
        CoverageState::Partial
    } else {
        CoverageState::Unavailable
    };
    let dns_pct = if dns_in_win > 0 {
        100.0
    } else if !bundle.dns_servers.servers.is_empty() {
        35.0
    } else {
        0.0
    };

    let wifi_status = if bundle.wifi_caps.supported && bundle.wifi_conn.connected {
        CoverageState::Available
    } else if bundle.wifi_caps.supported {
        CoverageState::Partial
    } else {
        CoverageState::Unavailable
    };
    let wifi_pct = match wifi_status {
        CoverageState::Available => 100.0,
        CoverageState::Partial => 40.0,
        CoverageState::Unavailable => 0.0,
    };

    let quality_probes = bundle
        .speed_history
        .latency_series
        .iter()
        .filter(|l| l.timestamp_ms >= w.start_ms && l.timestamp_ms <= w.end_ms)
        .count();
    let quality_tests = bundle
        .speed_history
        .speed_tests
        .iter()
        .filter(|t| t.timestamp_ms >= w.start_ms && t.timestamp_ms <= w.end_ms)
        .count();
    let quality_status = if quality_tests > 0 || quality_probes > 0 {
        CoverageState::Available
    } else {
        CoverageState::Partial
    };
    let quality_pct = if quality_tests > 0 && quality_probes > 0 {
        100.0
    } else if quality_tests > 0 || quality_probes > 0 {
        65.0
    } else {
        20.0
    };

    let dev_status = if bundle.device_stats.total_discovered > 0 {
        CoverageState::Available
    } else {
        CoverageState::Partial
    };
    let dev_pct = if bundle.device_stats.total_discovered > 0 {
        100.0
    } else {
        25.0
    };

    let modules = vec![
        ModuleCoverageItem {
            module_id: "traffic".to_string(),
            label: "Interface Traffic History".to_string(),
            status: traffic_status.clone(),
            coverage_percent: (traffic_pct * 10.0).round() / 10.0,
            reason: if observed_samples == 0 {
                "Waiting for historical telemetry samples in this window.".to_string()
            } else if gaps_detected > 0 {
                format!(
                    "{} historical samples recorded ({} sampling gap(s) detected).",
                    observed_samples, gaps_detected
                )
            } else {
                format!("{} continuous interface samples recorded.", observed_samples)
            },
            last_sample_ms: bundle.history_points_current.last().map(|p| p.timestamp),
        },
        ModuleCoverageItem {
            module_id: "applications".to_string(),
            label: "Application Bandwidth Attribution".to_string(),
            status: apps_status,
            coverage_percent: apps_pct,
            reason: bundle
                .attribution_status
                .limitation_reason
                .clone()
                .unwrap_or_else(|| bundle.attribution_status.label.clone()),
            last_sample_ms: bundle.apps_current.iter().map(|a| a.last_seen_ms).max(),
        },
        ModuleCoverageItem {
            module_id: "connections".to_string(),
            label: "OS Socket & Endpoint Telemetry".to_string(),
            status: if !bundle.connections.is_empty() || !bundle.connection_events.is_empty() {
                CoverageState::Available
            } else {
                CoverageState::Partial
            },
            coverage_percent: if !bundle.connections.is_empty() { 100.0 } else { 40.0 },
            reason: format!(
                "{} active/recent OS sockets, {} historical events.",
                bundle.connections.len(),
                bundle.connection_events.len()
            ),
            last_sample_ms: bundle.overview.as_ref().map(|o| o.timestamp),
        },
        ModuleCoverageItem {
            module_id: "packets".to_string(),
            label: "Live Packet Capture Metadata".to_string(),
            status: packet_status,
            coverage_percent: packet_pct,
            reason: if packet_running {
                format!(
                    "{} packet(s) retained in ring buffer.",
                    bundle.packet_status.retained_packets
                )
            } else {
                "Live capture not started or no packets retained; protocol breakdown falls back to OS sockets.".to_string()
            },
            last_sample_ms: bundle.packet_recent.last().map(|p| p.timestamp_ms),
        },
        ModuleCoverageItem {
            module_id: "dns".to_string(),
            label: "DNS Monitor".to_string(),
            status: dns_status,
            coverage_percent: dns_pct,
            reason: format!(
                "{} DNS transaction(s) in window; {} configured server(s).",
                dns_in_win,
                bundle.dns_servers.servers.len()
            ),
            last_sample_ms: bundle.dns_queries.iter().map(|q| q.timestamp_ms).max(),
        },
        ModuleCoverageItem {
            module_id: "security".to_string(),
            label: "Security Monitor".to_string(),
            status: CoverageState::Available,
            coverage_percent: 100.0,
            reason: format!(
                "{} stored alerts, {} monitored endpoints.",
                bundle.security_stats.total_alerts,
                bundle.security_endpoints.len()
            ),
            last_sample_ms: bundle.security_alerts.iter().map(|a| a.last_observed_ms).max(),
        },
        ModuleCoverageItem {
            module_id: "wifi".to_string(),
            label: "Wi-Fi Analyzer".to_string(),
            status: wifi_status,
            coverage_percent: wifi_pct,
            reason: if bundle.wifi_conn.connected {
                format!(
                    "Connected to {} ({}).",
                    bundle.wifi_conn.ssid.as_deref().unwrap_or("hidden SSID"),
                    bundle.wifi_conn.band_label
                )
            } else if !bundle.wifi_caps.supported {
                bundle
                    .wifi_caps
                    .limitation_reason
                    .clone()
                    .unwrap_or_else(|| "No wireless adapter detected on this host.".to_string())
            } else {
                "Wireless adapter available but currently disconnected.".to_string()
            },
            last_sample_ms: bundle.wifi_signal_history.points.last().map(|p| p.timestamp_ms),
        },
        ModuleCoverageItem {
            module_id: "quality".to_string(),
            label: "Speed & Network Quality".to_string(),
            status: quality_status,
            coverage_percent: quality_pct,
            reason: format!(
                "{} speed test(s) and {} latency probe(s) in window.",
                quality_tests, quality_probes
            ),
            last_sample_ms: bundle
                .speed_history
                .latency_series
                .last()
                .map(|l| l.timestamp_ms)
                .or_else(|| bundle.speed_history.speed_tests.last().map(|s| s.timestamp_ms)),
        },
        ModuleCoverageItem {
            module_id: "devices".to_string(),
            label: "Local Device Discovery".to_string(),
            status: dev_status,
            coverage_percent: dev_pct,
            reason: format!(
                "{} discovered device(s) ({} online).",
                bundle.device_stats.total_discovered, bundle.device_stats.online_count
            ),
            last_sample_ms: bundle.device_list.iter().map(|d| d.last_seen_ms).max(),
        },
    ];

    let avg_pct = if modules.is_empty() {
        0.0
    } else {
        let sum: f32 = modules.iter().map(|m| m.coverage_percent).sum();
        ((sum / modules.len() as f32) * 10.0).round() / 10.0
    };

    let overall_status = if avg_pct >= 80.0 && traffic_status == CoverageState::Available {
        CoverageState::Available
    } else if avg_pct > 15.0 {
        CoverageState::Partial
    } else {
        CoverageState::Unavailable
    };

    NetworkAnalyticsCoverage {
        overall_status,
        overall_coverage_percent: avg_pct,
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        retention_days: bundle.retention_days,
        observed_samples,
        expected_samples: Some(expected_samples),
        gaps_detected,
        modules,
        methodology_notes: vec![
            "Analytics reflects actual telemetry observed while SysMon Pro was running; missing intervals are marked as gaps rather than filled with zero traffic.".to_string(),
            "OS interface counters and per-process socket counters are never summed across layers to avoid double-counting.".to_string(),
            "Encrypted TLS, DoH, DoT, and DoQ payloads are never decrypted; only visible header metadata is summarized.".to_string(),
        ],
    }
}

pub fn format_time_label(ts_ms: u64, span_ms: u64) -> String {
    use chrono::{DateTime, Local, TimeZone};
    let secs = (ts_ms / 1000) as i64;
    if let Some(dt) = Local.timestamp_opt(secs, 0).single() {
        let dt: DateTime<Local> = dt;
        if span_ms > 24 * 3600 * 1000 {
            dt.format("%m/%d %H:%M").to_string()
        } else if span_ms > 2 * 3600 * 1000 {
            dt.format("%H:%M").to_string()
        } else {
            dt.format("%H:%M:%S").to_string()
        }
    } else {
        "00:00:00".to_string()
    }
}

pub fn percentile(sorted_vals: &[f64], p: f64) -> Option<f64> {
    if sorted_vals.is_empty() {
        return None;
    }
    let idx = ((p.clamp(0.0, 1.0)) * ((sorted_vals.len() - 1) as f64)).round() as usize;
    sorted_vals.get(idx).copied()
}
