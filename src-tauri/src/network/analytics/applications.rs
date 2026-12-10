use super::collector::{compute_coverage, AnalyticsInputBundle};
use super::models::{
    AppTimelinePoint, AppTimelineSeries, ApplicationAnalyticsEntry, NetworkApplicationAnalytics,
};
use std::collections::{HashMap, HashSet};

pub fn build_application_analytics(bundle: &AnalyticsInputBundle) -> NetworkApplicationAnalytics {
    let w = &bundle.window;
    let supported = bundle.capabilities.per_process_bytes_supported;

    let mut live_by_app: HashMap<String, &crate::network::models::ProcessNetworkUsage> =
        HashMap::new();
    for p in &bundle.processes {
        let key = if p.identity.application_key.is_empty() {
            p.name.to_lowercase()
        } else {
            p.identity.application_key.clone()
        };
        live_by_app.entry(key).or_insert(p);
    }

    let mut hist_by_app: HashMap<String, &crate::network::models::ProcessHistorySummary> =
        HashMap::new();
    for h in &bundle.apps_current {
        hist_by_app.insert(h.application_key.clone(), h);
    }

    let mut all_keys: HashSet<String> = HashSet::new();
    all_keys.extend(live_by_app.keys().cloned());
    all_keys.extend(hist_by_app.keys().cloned());

    let mut total_measured_dl: u64 = 0;
    let mut total_measured_ul: u64 = 0;
    let mut raw_entries: Vec<ApplicationAnalyticsEntry> = Vec::new();

    for key in all_keys {
        let live = live_by_app.get(&key).copied();
        let hist = hist_by_app.get(&key).copied();

        let is_measured = live
            .map(|p| p.is_measured)
            .or_else(|| hist.map(|h| h.is_measured))
            .unwrap_or(false);

        let dl = if is_measured {
            Some(
                hist.map(|h| h.total_downloaded_bytes)
                    .unwrap_or(0)
                    .max(live.and_then(|p| p.total_downloaded_bytes).unwrap_or(0)),
            )
        } else {
            None
        };
        let ul = if is_measured {
            Some(
                hist.map(|h| h.total_uploaded_bytes)
                    .unwrap_or(0)
                    .max(live.and_then(|p| p.total_uploaded_bytes).unwrap_or(0)),
            )
        } else {
            None
        };
        let combined = match (dl, ul) {
            (Some(d), Some(u)) => Some(d.saturating_add(u)),
            _ => None,
        };

        if let Some(d) = dl {
            total_measured_dl = total_measured_dl.saturating_add(d);
        }
        if let Some(u) = ul {
            total_measured_ul = total_measured_ul.saturating_add(u);
        }

        let name = live
            .map(|p| p.name.clone())
            .or_else(|| hist.map(|h| h.name.clone()))
            .unwrap_or_else(|| key.clone());
        let exec = live
            .and_then(|p| p.executable_path.clone())
            .or_else(|| hist.and_then(|h| h.executable_path.clone()));
        let last_seen = hist
            .map(|h| h.last_seen_ms)
            .unwrap_or(bundle.now_ms);

        raw_entries.push(ApplicationAnalyticsEntry {
            application_key: key,
            name,
            executable_path: exec,
            category: live
                .map(|p| p.category.clone())
                .unwrap_or_else(|| "app".to_string()),
            is_measured,
            measurement_source: live
                .map(|p| p.measurement_source.clone())
                .unwrap_or_else(|| {
                    if is_measured {
                        "kernel".to_string()
                    } else {
                        "socket_ownership_only".to_string()
                    }
                }),
            downloaded_bytes: dl,
            uploaded_bytes: ul,
            combined_bytes: combined,
            current_download_bytes_sec: live.and_then(|p| p.download_speed_bytes_sec),
            current_upload_bytes_sec: live.and_then(|p| p.upload_speed_bytes_sec),
            peak_download_bytes_sec: hist
                .map(|h| h.peak_download_bytes_sec)
                .or_else(|| live.and_then(|p| p.download_speed_bytes_sec)),
            peak_upload_bytes_sec: hist
                .map(|h| h.peak_upload_bytes_sec)
                .or_else(|| live.and_then(|p| p.upload_speed_bytes_sec)),
            share_percent: None,
            active_connections: live.map(|p| p.active_connections).unwrap_or(0),
            protocols: live.map(|p| p.protocols.clone()).unwrap_or_default(),
            last_seen_ms: last_seen,
        });
    }

    let grand_measured = total_measured_dl.saturating_add(total_measured_ul);
    for entry in &mut raw_entries {
        if let Some(c) = entry.combined_bytes {
            entry.share_percent = if grand_measured > 0 {
                Some(((c as f64 / grand_measured as f64) * 1000.0).round() as f32 / 10.0)
            } else {
                Some(0.0)
            };
        }
    }

    raw_entries.sort_by(|a, b| {
        b.combined_bytes
            .unwrap_or(0)
            .cmp(&a.combined_bytes.unwrap_or(0))
            .then_with(|| b.active_connections.cmp(&a.active_connections))
    });
    raw_entries.truncate(50);

    let iface_total_window: u64 = bundle
        .history_points_current
        .iter()
        .map(|p| {
            p.downloaded_delta_bytes
                .saturating_add(p.uploaded_delta_bytes)
        })
        .sum();
    let unattributed = if supported && iface_total_window > grand_measured {
        Some(iface_total_window.saturating_sub(grand_measured))
    } else {
        None
    };

    // Simple current point timeline for top 5 apps
    let label_now = super::collector::format_time_label(
        bundle.now_ms,
        w.end_ms.saturating_sub(w.start_ms),
    );
    let top_timeline_series: Vec<AppTimelineSeries> = raw_entries
        .iter()
        .filter(|e| e.is_measured)
        .take(5)
        .map(|e| {
            let speed = e
                .current_download_bytes_sec
                .unwrap_or(0)
                .saturating_add(e.current_upload_bytes_sec.unwrap_or(0));
            AppTimelineSeries {
                application_key: e.application_key.clone(),
                name: e.name.clone(),
                points: vec![AppTimelinePoint {
                    timestamp_ms: bundle.now_ms,
                    label: label_now.clone(),
                    bytes_per_sec: speed,
                }],
            }
        })
        .collect();

    NetworkApplicationAnalytics {
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        per_process_bytes_supported: supported,
        attribution_note: if supported {
            "Per-application byte counters come from verified OS process I/O attribution. Unattributed kernel/link overhead is kept separate and never divided across applications.".to_string()
        } else {
            format!(
                "Per-application byte counters are unavailable on this host without elevated/kernel attribution ({}). Only active socket ownership is shown.",
                bundle
                    .attribution_status
                    .limitation_reason
                    .as_deref()
                    .unwrap_or(bundle.attribution_status.label.as_str())
            )
        },
        total_measured_downloaded_bytes: if supported { Some(total_measured_dl) } else { None },
        total_measured_uploaded_bytes: if supported { Some(total_measured_ul) } else { None },
        unattributed_system_bytes: unattributed,
        applications: raw_entries,
        top_timeline_series,
        coverage: compute_coverage(bundle, 0),
    }
}
