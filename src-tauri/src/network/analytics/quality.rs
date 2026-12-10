use super::collector::{compute_coverage, format_time_label, percentile, AnalyticsInputBundle};
use super::models::{
    NetworkQualityAnalytics, QualityLatencyTimelinePoint, QualitySpeedTimelinePoint,
};
use std::collections::BTreeSet;

pub fn build_quality_analytics(bundle: &AnalyticsInputBundle) -> NetworkQualityAnalytics {
    let w = &bundle.window;
    let span_ms = w.end_ms.saturating_sub(w.start_ms);

    let tests_in_win: Vec<_> = bundle
        .speed_history
        .speed_tests
        .iter()
        .filter(|t| t.timestamp_ms >= w.start_ms && t.timestamp_ms <= w.end_ms)
        .collect();

    let probes_in_win: Vec<_> = bundle
        .speed_history
        .latency_series
        .iter()
        .filter(|p| p.timestamp_ms >= w.start_ms && p.timestamp_ms <= w.end_ms)
        .collect();

    let dl_vals: Vec<f64> = tests_in_win.iter().filter_map(|t| t.download_mbps).collect();
    let ul_vals: Vec<f64> = tests_in_win.iter().filter_map(|t| t.upload_mbps).collect();
    let avg_dl = if !dl_vals.is_empty() {
        Some(((dl_vals.iter().sum::<f64>() / dl_vals.len() as f64) * 100.0).round() / 100.0)
    } else {
        None
    };
    let avg_ul = if !ul_vals.is_empty() {
        Some(((ul_vals.iter().sum::<f64>() / ul_vals.len() as f64) * 100.0).round() / 100.0)
    } else {
        None
    };

    let mut rtts: Vec<f64> = probes_in_win.iter().filter_map(|p| p.rtt_ms).collect();
    rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

    let mut methods: BTreeSet<String> = BTreeSet::new();
    for p in &probes_in_win {
        methods.insert(format!("{:?}", p.method).to_ascii_uppercase());
    }
    for t in &tests_in_win {
        methods.insert(format!("{:?}", t.probe_method).to_ascii_uppercase());
    }

    let speed_timeline: Vec<QualitySpeedTimelinePoint> = tests_in_win
        .iter()
        .map(|t| QualitySpeedTimelinePoint {
            timestamp_ms: t.timestamp_ms,
            label: format_time_label(t.timestamp_ms, span_ms),
            download_mbps: t.download_mbps,
            upload_mbps: t.upload_mbps,
            idle_latency_ms: t.idle_latency_ms,
            loaded_latency_ms: t.download_latency_ms.or(t.upload_latency_ms),
            quality_score: bundle.speed_dashboard.quality_score.score,
            server_name: t.server_name.clone(),
            status: format!("{:?}", t.status).to_ascii_lowercase(),
        })
        .collect();

    let latency_timeline: Vec<QualityLatencyTimelinePoint> = probes_in_win
        .iter()
        .rev()
        .take(200)
        .rev()
        .map(|p| QualityLatencyTimelinePoint {
            timestamp_ms: p.timestamp_ms,
            label: format_time_label(p.timestamp_ms, span_ms),
            rtt_ms: p.rtt_ms,
            target: p.target_host.clone(),
            method: format!("{:?}", p.method).to_ascii_uppercase(),
            success: p.success,
        })
        .collect();

    NetworkQualityAnalytics {
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        tests_completed: tests_in_win.len(),
        probes_recorded: probes_in_win.len(),
        latest_download_mbps: bundle
            .speed_dashboard
            .latest_speed_test
            .as_ref()
            .and_then(|s| s.download_mbps),
        latest_upload_mbps: bundle
            .speed_dashboard
            .latest_speed_test
            .as_ref()
            .and_then(|s| s.upload_mbps),
        avg_download_mbps: avg_dl,
        avg_upload_mbps: avg_ul,
        latest_latency_ms: bundle.speed_dashboard.latency_stats.current_ms,
        median_latency_ms: percentile(&rtts, 0.5).or(bundle.speed_dashboard.latency_stats.median_ms),
        p95_latency_ms: percentile(&rtts, 0.95).or(bundle.speed_dashboard.latency_stats.p95_ms),
        latest_jitter_ms: bundle.speed_dashboard.jitter.current_jitter_ms,
        packet_loss_percent: bundle.speed_dashboard.packet_loss.packet_loss_percent,
        latest_quality_score: bundle.speed_dashboard.quality_score.score,
        stability_state: bundle.speed_dashboard.stability.label.clone(),
        probe_methods_observed: methods.into_iter().collect(),
        speed_timeline,
        latency_timeline,
        limitations_note: bundle.speed_dashboard.quality_score.disclaimer.clone(),
        coverage: compute_coverage(bundle, 0),
    }
}
