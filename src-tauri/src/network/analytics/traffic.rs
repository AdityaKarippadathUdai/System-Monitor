use super::collector::{
    compute_coverage, compute_metric_delta, format_time_label, AnalyticsInputBundle,
};
use super::models::{
    InterfaceTrafficBreakdown, NetworkAnalyticsOverview, NetworkTrafficAnalytics,
    NetworkTrafficSeries, NetworkTrafficSeriesPoint, PeriodComparison,
};
use crate::network::connections::is_active_connection_state;
use crate::network::statistics::is_included_in_aggregate;

pub fn build_traffic_series(bundle: &AnalyticsInputBundle) -> (NetworkTrafficSeries, usize) {
    let w = &bundle.window;
    let span_ms = w.end_ms.saturating_sub(w.start_ms);
    let expected_step_ms: u64 = if span_ms <= 65 * 60_000 {
        5_000
    } else if span_ms <= 26 * 3600 * 1000 {
        60_000
    } else {
        900_000
    };

    let bucket_label = if span_ms <= 65 * 60_000 {
        "Live samples".to_string()
    } else if span_ms <= 26 * 3600 * 1000 {
        "1-minute buckets".to_string()
    } else {
        "15-minute buckets".to_string()
    };

    let mut points: Vec<NetworkTrafficSeriesPoint> = Vec::new();
    let mut prev_ts: Option<u64> = None;
    let mut gap_count = 0usize;
    let mut peak_ts: Option<u64> = None;
    let mut peak_combined = 0u64;
    let mut total_dl = 0u64;
    let mut total_ul = 0u64;

    if !bundle.history_points_current.is_empty() {
        for pt in &bundle.history_points_current {
            let has_gap = prev_ts
                .map(|p| pt.timestamp.saturating_sub(p) > expected_step_ms.saturating_mul(3))
                .unwrap_or(false);
            if has_gap {
                gap_count += 1;
            }
            prev_ts = Some(pt.timestamp);

            let combined = pt.download_bytes_sec.saturating_add(pt.upload_bytes_sec);
            if combined >= peak_combined {
                peak_combined = combined;
                peak_ts = Some(pt.timestamp);
            }
            total_dl = total_dl.saturating_add(pt.downloaded_delta_bytes);
            total_ul = total_ul.saturating_add(pt.uploaded_delta_bytes);

            points.push(NetworkTrafficSeriesPoint {
                timestamp_ms: pt.timestamp,
                label: format_time_label(pt.timestamp, span_ms),
                download_bytes_sec: pt.download_bytes_sec,
                upload_bytes_sec: pt.upload_bytes_sec,
                peak_download_bytes_sec: pt.peak_download_bytes_sec,
                peak_upload_bytes_sec: pt.peak_upload_bytes_sec,
                downloaded_delta_bytes: pt.downloaded_delta_bytes,
                uploaded_delta_bytes: pt.uploaded_delta_bytes,
                active_connections: pt.active_connections,
                has_data_gap: has_gap,
            });
        }
    } else {
        for snap in &bundle.snapshots_current {
            let has_gap = prev_ts
                .map(|p| snap.bucket_ts_ms.saturating_sub(p) > 180_000)
                .unwrap_or(false);
            if has_gap {
                gap_count += 1;
            }
            prev_ts = Some(snap.bucket_ts_ms);
            let combined = snap.download_bytes_sec.saturating_add(snap.upload_bytes_sec);
            if combined >= peak_combined {
                peak_combined = combined;
                peak_ts = Some(snap.bucket_ts_ms);
            }
            total_dl = total_dl.saturating_add(snap.downloaded_delta_bytes);
            total_ul = total_ul.saturating_add(snap.uploaded_delta_bytes);

            points.push(NetworkTrafficSeriesPoint {
                timestamp_ms: snap.bucket_ts_ms,
                label: format_time_label(snap.bucket_ts_ms, span_ms),
                download_bytes_sec: snap.download_bytes_sec,
                upload_bytes_sec: snap.upload_bytes_sec,
                peak_download_bytes_sec: snap.download_bytes_sec,
                peak_upload_bytes_sec: snap.upload_bytes_sec,
                downloaded_delta_bytes: snap.downloaded_delta_bytes,
                uploaded_delta_bytes: snap.uploaded_delta_bytes,
                active_connections: snap.active_connections,
                has_data_gap: has_gap,
            });
        }
    }

    (
        NetworkTrafficSeries {
            bucket_label,
            points,
            peak_timestamp_ms: peak_ts,
            peak_combined_bytes_sec: peak_combined,
            total_downloaded_bytes: total_dl,
            total_uploaded_bytes: total_ul,
            gap_count,
        },
        gap_count,
    )
}

pub fn build_interface_breakdown(bundle: &AnalyticsInputBundle) -> Vec<InterfaceTrafficBreakdown> {
    let mut filtered = Vec::new();
    let mut sum_bytes: u64 = 0;

    for iface in &bundle.interfaces {
        if iface.r#type == "loopback" && bundle.selected_interface != iface.name {
            continue;
        }
        if !bundle.include_virtual && iface.r#type == "virtual" && bundle.selected_interface != iface.name {
            continue;
        }
        if bundle.selected_interface != "all" && iface.name != bundle.selected_interface {
            continue;
        }
        sum_bytes = sum_bytes.saturating_add(iface.rx_bytes_total.saturating_add(iface.tx_bytes_total));
        filtered.push(iface);
    }

    let mut out: Vec<InterfaceTrafficBreakdown> = filtered
        .into_iter()
        .map(|iface| {
            let total = iface.rx_bytes_total.saturating_add(iface.tx_bytes_total);
            let share = if sum_bytes > 0 {
                ((total as f64 / sum_bytes as f64) * 1000.0).round() as f32 / 10.0
            } else {
                0.0
            };
            InterfaceTrafficBreakdown {
                interface_name: iface.name.clone(),
                display_name: iface.display_name.clone(),
                interface_type: iface.r#type.clone(),
                is_up: iface.is_up,
                is_virtual: iface.r#type == "virtual",
                downloaded_bytes: iface.rx_bytes_total,
                uploaded_bytes: iface.tx_bytes_total,
                current_download_bytes_sec: iface.rx_speed_bytes_sec,
                current_upload_bytes_sec: iface.tx_speed_bytes_sec,
                peak_download_bytes_sec: iface.rx_speed_bytes_sec,
                peak_upload_bytes_sec: iface.tx_speed_bytes_sec,
                rx_errors: iface.rx_errors,
                tx_errors: iface.tx_errors,
                rx_dropped: iface.rx_dropped,
                tx_dropped: iface.tx_dropped,
                share_percent: share,
            }
        })
        .collect();

    out.sort_by(|a, b| {
        (b.downloaded_bytes + b.uploaded_bytes).cmp(&(a.downloaded_bytes + a.uploaded_bytes))
    });
    out
}

pub fn build_period_comparison(
    bundle: &AnalyticsInputBundle,
    cur_dl_bytes: u64,
    cur_ul_bytes: u64,
    cur_peak_dl: u64,
    cur_peak_ul: u64,
    dns_cur_count: u64,
    dns_cur_avg: Option<f64>,
    sec_cur_alerts: usize,
    cur_quality_score: Option<f64>,
) -> PeriodComparison {
    let w = &bundle.window;
    let prev_dl: Option<f64> = if !bundle.history_points_prev.is_empty() {
        Some(
            bundle
                .history_points_prev
                .iter()
                .map(|p| p.downloaded_delta_bytes as f64)
                .sum(),
        )
    } else if !bundle.snapshots_prev.is_empty() {
        Some(
            bundle
                .snapshots_prev
                .iter()
                .map(|s| s.downloaded_delta_bytes as f64)
                .sum(),
        )
    } else {
        None
    };

    let prev_ul: Option<f64> = if !bundle.history_points_prev.is_empty() {
        Some(
            bundle
                .history_points_prev
                .iter()
                .map(|p| p.uploaded_delta_bytes as f64)
                .sum(),
        )
    } else if !bundle.snapshots_prev.is_empty() {
        Some(
            bundle
                .snapshots_prev
                .iter()
                .map(|s| s.uploaded_delta_bytes as f64)
                .sum(),
        )
    } else {
        None
    };

    let prev_peak_dl: Option<f64> = if !bundle.history_points_prev.is_empty() {
        bundle
            .history_points_prev
            .iter()
            .map(|p| p.peak_download_bytes_sec.max(p.download_bytes_sec) as f64)
            .reduce(f64::max)
    } else {
        bundle
            .snapshots_prev
            .iter()
            .map(|s| s.download_bytes_sec as f64)
            .reduce(f64::max)
    };

    let prev_peak_ul: Option<f64> = if !bundle.history_points_prev.is_empty() {
        bundle
            .history_points_prev
            .iter()
            .map(|p| p.peak_upload_bytes_sec.max(p.upload_bytes_sec) as f64)
            .reduce(f64::max)
    } else {
        bundle
            .snapshots_prev
            .iter()
            .map(|s| s.upload_bytes_sec as f64)
            .reduce(f64::max)
    };

    let dns_prev: Vec<_> = bundle
        .dns_queries
        .iter()
        .filter(|q| q.timestamp_ms >= w.prev_start_ms && q.timestamp_ms < w.prev_end_ms)
        .collect();
    let dns_prev_count = if !dns_prev.is_empty() {
        Some(dns_prev.len() as f64)
    } else if !bundle.snapshots_prev.is_empty() {
        Some(bundle.snapshots_prev.iter().map(|s| s.dns_queries as f64).sum())
    } else {
        None
    };
    let dns_prev_rtts: Vec<f64> = dns_prev.iter().filter_map(|q| q.response_time_ms).collect();
    let dns_prev_avg = if !dns_prev_rtts.is_empty() {
        Some(dns_prev_rtts.iter().sum::<f64>() / dns_prev_rtts.len() as f64)
    } else {
        None
    };

    let prev_alerts_in_win = bundle
        .security_alerts
        .iter()
        .filter(|a| a.last_observed_ms >= w.prev_start_ms && a.last_observed_ms < w.prev_end_ms)
        .count();
    let sec_prev_count = if prev_alerts_in_win > 0 || !bundle.snapshots_prev.is_empty() {
        Some(prev_alerts_in_win as f64)
    } else {
        None
    };

    let prev_qual_samples: Vec<f64> = bundle
        .snapshots_prev
        .iter()
        .filter_map(|s| s.quality_score)
        .collect();
    let prev_quality = if !prev_qual_samples.is_empty() {
        Some(prev_qual_samples.iter().sum::<f64>() / prev_qual_samples.len() as f64)
    } else {
        None
    };

    let span_ms = w.prev_end_ms.saturating_sub(w.prev_start_ms).max(1);
    let expected = ((span_ms / 60_000).max(1) as f32).min(2000.0);
    let obs = bundle
        .history_points_prev
        .len()
        .max(bundle.snapshots_prev.len()) as f32;
    let prev_cov = ((obs / expected) * 100.0).clamp(0.0, 100.0);

    PeriodComparison {
        previous_start_ms: w.prev_start_ms,
        previous_end_ms: w.prev_end_ms,
        previous_coverage_percent: (prev_cov * 10.0).round() / 10.0,
        downloaded_bytes: compute_metric_delta(Some(cur_dl_bytes as f64), prev_dl),
        uploaded_bytes: compute_metric_delta(Some(cur_ul_bytes as f64), prev_ul),
        peak_download_bytes_sec: compute_metric_delta(Some(cur_peak_dl as f64), prev_peak_dl),
        peak_upload_bytes_sec: compute_metric_delta(Some(cur_peak_ul as f64), prev_peak_ul),
        dns_queries_count: compute_metric_delta(Some(dns_cur_count as f64), dns_prev_count),
        dns_avg_latency_ms: compute_metric_delta(dns_cur_avg, dns_prev_avg),
        security_alerts_count: compute_metric_delta(Some(sec_cur_alerts as f64), sec_prev_count),
        quality_score: compute_metric_delta(cur_quality_score, prev_quality),
    }
}

pub fn build_traffic_analytics(
    bundle: &AnalyticsInputBundle,
    compare_previous: bool,
) -> NetworkTrafficAnalytics {
    let (series, gap_count) = build_traffic_series(bundle);
    let interfaces = build_interface_breakdown(bundle);
    let coverage = compute_coverage(bundle, gap_count);

    let pt_count = series.points.len() as u64;
    let avg_dl = if pt_count > 0 {
        series.points.iter().map(|p| p.download_bytes_sec).sum::<u64>() / pt_count
    } else {
        bundle
            .overview
            .as_ref()
            .map(|o| o.download_speed_bytes_sec)
            .unwrap_or(0)
    };
    let avg_ul = if pt_count > 0 {
        series.points.iter().map(|p| p.upload_bytes_sec).sum::<u64>() / pt_count
    } else {
        bundle
            .overview
            .as_ref()
            .map(|o| o.upload_speed_bytes_sec)
            .unwrap_or(0)
    };
    let peak_dl = series
        .points
        .iter()
        .map(|p| p.peak_download_bytes_sec.max(p.download_bytes_sec))
        .max()
        .unwrap_or_else(|| {
            bundle
                .overview
                .as_ref()
                .map(|o| o.peak_download_bytes_sec)
                .unwrap_or(0)
        });
    let peak_ul = series
        .points
        .iter()
        .map(|p| p.peak_upload_bytes_sec.max(p.upload_bytes_sec))
        .max()
        .unwrap_or_else(|| {
            bundle
                .overview
                .as_ref()
                .map(|o| o.peak_upload_bytes_sec)
                .unwrap_or(0)
        });

    let total_dl = if series.total_downloaded_bytes > 0 {
        series.total_downloaded_bytes
    } else {
        bundle
            .overview
            .as_ref()
            .map(|o| o.session_downloaded_bytes)
            .unwrap_or(0)
    };
    let total_ul = if series.total_uploaded_bytes > 0 {
        series.total_uploaded_bytes
    } else {
        bundle
            .overview
            .as_ref()
            .map(|o| o.session_uploaded_bytes)
            .unwrap_or(0)
    };

    let comparison = if compare_previous {
        Some(build_period_comparison(
            bundle,
            total_dl,
            total_ul,
            peak_dl,
            peak_ul,
            0,
            None,
            0,
            bundle.speed_dashboard.quality_score.score,
        ))
    } else {
        None
    };

    NetworkTrafficAnalytics {
        window_label: bundle.window.label.clone(),
        window_start_ms: bundle.window.start_ms,
        window_end_ms: bundle.window.end_ms,
        selected_interface: bundle.selected_interface.clone(),
        total_downloaded_bytes: total_dl,
        total_uploaded_bytes: total_ul,
        average_download_bytes_sec: avg_dl,
        average_upload_bytes_sec: avg_ul,
        peak_download_bytes_sec: peak_dl,
        peak_upload_bytes_sec: peak_ul,
        series,
        interfaces,
        comparison,
        coverage,
    }
}

pub fn build_overview_analytics(
    bundle: &AnalyticsInputBundle,
    compare_previous: bool,
) -> NetworkAnalyticsOverview {
    let w = &bundle.window;
    let traffic = build_traffic_analytics(bundle, false);

    let sum_opt = |acc: Option<u64>, val: Option<u64>| match (acc, val) {
        (Some(a), Some(b)) => Some(a.saturating_add(b)),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    };

    let (rx_err, tx_err, rx_drop, tx_drop) = bundle
        .interfaces
        .iter()
        .filter(|i| {
            if bundle.selected_interface != "all" {
                i.name == bundle.selected_interface
            } else {
                is_included_in_aggregate(i, bundle.include_virtual)
            }
        })
        .fold((None, None, None, None), |acc, i| {
            (
                sum_opt(acc.0, i.rx_errors),
                sum_opt(acc.1, i.tx_errors),
                sum_opt(acc.2, i.rx_dropped),
                sum_opt(acc.3, i.tx_dropped),
            )
        });

    let active_conns = bundle
        .connections
        .iter()
        .filter(|c| is_active_connection_state(&c.state))
        .count();

    let active_apps = bundle
        .processes
        .iter()
        .filter(|p| {
            p.download_speed_bytes_sec.unwrap_or(0) > 0
                || p.upload_speed_bytes_sec.unwrap_or(0) > 0
                || p.active_connections > 0
        })
        .count();
    let measured_apps = bundle.processes.iter().filter(|p| p.is_measured).count();

    let dns_win: Vec<_> = bundle
        .dns_queries
        .iter()
        .filter(|q| q.timestamp_ms >= w.start_ms && q.timestamp_ms <= w.end_ms)
        .collect();
    let dns_total = dns_win.len() as u64;
    let mut dns_rtts: Vec<f64> = dns_win.iter().filter_map(|q| q.response_time_ms).collect();
    dns_rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let dns_avg = if !dns_rtts.is_empty() {
        Some(dns_rtts.iter().sum::<f64>() / dns_rtts.len() as f64)
    } else {
        None
    };
    let dns_median = super::collector::percentile(&dns_rtts, 0.5);
    let dns_p95 = super::collector::percentile(&dns_rtts, 0.95);
    let timeouts = dns_win
        .iter()
        .filter(|q| matches!(q.status, crate::network::dns::models::DnsTransactionStatus::Timeout))
        .count();
    let servfails = dns_win
        .iter()
        .filter(|q| q.response_code.as_deref() == Some("SERVFAIL"))
        .count();

    let top_app = bundle.apps_current.first();
    let top_app_name = top_app.map(|a| a.name.clone()).or_else(|| {
        bundle
            .processes
            .iter()
            .max_by_key(|p| {
                p.combined_total_bytes
                    .unwrap_or_else(|| p.active_connections as u64)
            })
            .map(|p| p.name.clone())
    });
    let top_app_bytes = top_app
        .map(|a| a.total_downloaded_bytes.saturating_add(a.total_uploaded_bytes))
        .or_else(|| bundle.processes.iter().filter_map(|p| p.combined_total_bytes).max());

    let mut proto_counts: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for c in &bundle.connections {
        *proto_counts.entry(c.protocol.to_ascii_uppercase()).or_insert(0) += 1;
    }
    let top_protocol = proto_counts
        .into_iter()
        .max_by_key(|(_, n)| *n)
        .map(|(k, _)| k);

    let mut ip_counts: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for c in &bundle.connections {
        if !c.remote_address.is_empty() && c.remote_address != "*" && c.remote_address != "0.0.0.0" {
            *ip_counts.entry(c.remote_address.clone()).or_insert(0) += 1;
        }
    }
    let top_endpoint = ip_counts
        .into_iter()
        .max_by_key(|(_, n)| *n)
        .map(|(k, _)| k);

    let mut domain_counts: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for q in &dns_win {
        *domain_counts.entry(q.domain.clone()).or_insert(0) += 1;
    }
    let top_dns = domain_counts
        .into_iter()
        .max_by_key(|(_, n)| *n)
        .map(|(k, _)| k);

    let alerts_in_win = bundle
        .security_alerts
        .iter()
        .filter(|a| a.last_observed_ms >= w.start_ms && a.last_observed_ms <= w.end_ms)
        .count();

    let comparison = if compare_previous {
        Some(build_period_comparison(
            bundle,
            traffic.total_downloaded_bytes,
            traffic.total_uploaded_bytes,
            traffic.peak_download_bytes_sec,
            traffic.peak_upload_bytes_sec,
            dns_total,
            dns_avg,
            alerts_in_win,
            bundle.speed_dashboard.quality_score.score,
        ))
    } else {
        None
    };

    let cur_dl_spd = bundle
        .overview
        .as_ref()
        .map(|o| o.download_speed_bytes_sec)
        .unwrap_or(0);
    let cur_ul_spd = bundle
        .overview
        .as_ref()
        .map(|o| o.upload_speed_bytes_sec)
        .unwrap_or(0);

    NetworkAnalyticsOverview {
        window_label: w.label.clone(),
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        selected_interface: bundle.selected_interface.clone(),
        include_virtual: bundle.include_virtual,
        total_downloaded_bytes: traffic.total_downloaded_bytes,
        total_uploaded_bytes: traffic.total_uploaded_bytes,
        combined_traffic_bytes: traffic
            .total_downloaded_bytes
            .saturating_add(traffic.total_uploaded_bytes),
        current_download_bytes_sec: cur_dl_spd,
        current_upload_bytes_sec: cur_ul_spd,
        peak_download_bytes_sec: traffic.peak_download_bytes_sec,
        peak_upload_bytes_sec: traffic.peak_upload_bytes_sec,
        average_download_bytes_sec: traffic.average_download_bytes_sec,
        average_upload_bytes_sec: traffic.average_upload_bytes_sec,
        rx_errors: rx_err,
        tx_errors: tx_err,
        rx_dropped: rx_drop,
        tx_dropped: tx_drop,
        active_connections_count: active_conns,
        total_connections_count: bundle.connections.len(),
        listening_ports_count: bundle.listening_sockets.len(),
        active_applications_count: active_apps,
        measured_applications_count: measured_apps,
        per_app_bytes_supported: bundle.capabilities.per_process_bytes_supported,
        dns_total_queries: dns_total,
        dns_median_latency_ms: dns_median,
        dns_p95_latency_ms: dns_p95,
        dns_timeout_rate_percent: if dns_total > 0 {
            Some(((timeouts as f64 / dns_total as f64) * 1000.0).round() / 10.0)
        } else {
            None
        },
        dns_server_failure_rate_percent: if dns_total > 0 {
            Some(((servfails as f64 / dns_total as f64) * 1000.0).round() / 10.0)
        } else {
            None
        },
        active_security_alerts: bundle.security_stats.active_alerts,
        critical_security_alerts: bundle.security_stats.critical_active,
        latest_speed_download_mbps: bundle
            .speed_dashboard
            .latest_speed_test
            .as_ref()
            .and_then(|s| s.download_mbps),
        latest_speed_upload_mbps: bundle
            .speed_dashboard
            .latest_speed_test
            .as_ref()
            .and_then(|s| s.upload_mbps),
        latest_latency_ms: bundle.speed_dashboard.latency_stats.current_ms,
        latest_quality_score: bundle.speed_dashboard.quality_score.score,
        stability_state: bundle.speed_dashboard.stability.label.clone(),
        discovered_devices_total: bundle.device_stats.total_discovered,
        online_devices_count: bundle.device_stats.online_count,
        unknown_devices_count: bundle.device_stats.unknown_devices_count,
        wifi_connected: bundle.wifi_conn.connected,
        wifi_ssid: bundle.wifi_conn.ssid.clone(),
        wifi_signal_dbm: bundle.wifi_conn.rssi_dbm,
        wifi_band: if bundle.wifi_conn.connected {
            Some(bundle.wifi_conn.band_label.clone())
        } else {
            None
        },
        top_application_name: top_app_name,
        top_application_bytes: top_app_bytes,
        top_protocol_label: top_protocol,
        top_endpoint_ip: top_endpoint,
        top_dns_domain: top_dns,
        comparison,
        coverage: traffic.coverage,
        generated_at_ms: bundle.now_ms,
    }
}
