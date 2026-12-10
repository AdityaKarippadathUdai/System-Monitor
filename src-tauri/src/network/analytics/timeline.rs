use super::collector::{format_time_label, AnalyticsInputBundle};
use super::models::NetworkTimelinePoint;
use std::collections::BTreeMap;

pub fn build_analytics_timeline(bundle: &AnalyticsInputBundle) -> Vec<NetworkTimelinePoint> {
    let w = &bundle.window;
    let span_ms = w.end_ms.saturating_sub(w.start_ms);
    let bucket_ms: u64 = if span_ms <= 65 * 60_000 {
        60_000
    } else if span_ms <= 26 * 3600 * 1000 {
        15 * 60_000
    } else {
        3600 * 1000
    };

    #[derive(Default)]
    struct Acc {
        dl_sum: u64,
        ul_sum: u64,
        dl_cnt: u64,
        conns_max: usize,
        dns_queries: u64,
        alerts: usize,
        lat_sum: f64,
        lat_cnt: u64,
        rssi_sum: i64,
        rssi_cnt: i64,
        online_dev_max: Option<usize>,
    }

    let mut map: BTreeMap<u64, Acc> = BTreeMap::new();

    for pt in &bundle.history_points_current {
        let b = (pt.timestamp / bucket_ms) * bucket_ms;
        let a = map.entry(b).or_default();
        a.dl_sum = a.dl_sum.saturating_add(pt.download_bytes_sec);
        a.ul_sum = a.ul_sum.saturating_add(pt.upload_bytes_sec);
        a.dl_cnt += 1;
        a.conns_max = a.conns_max.max(pt.active_connections);
    }

    for snap in &bundle.snapshots_current {
        let b = (snap.bucket_ts_ms / bucket_ms) * bucket_ms;
        let a = map.entry(b).or_default();
        if a.dl_cnt == 0 {
            a.dl_sum = a.dl_sum.saturating_add(snap.download_bytes_sec);
            a.ul_sum = a.ul_sum.saturating_add(snap.upload_bytes_sec);
            a.dl_cnt += 1;
        }
        a.conns_max = a.conns_max.max(snap.active_connections);
        a.online_dev_max = match (a.online_dev_max, snap.online_devices) {
            (Some(x), Some(y)) => Some(x.max(y)),
            (None, Some(y)) => Some(y),
            (x, None) => x,
        };
    }

    for q in &bundle.dns_queries {
        if q.timestamp_ms >= w.start_ms && q.timestamp_ms <= w.end_ms {
            let b = (q.timestamp_ms / bucket_ms) * bucket_ms;
            map.entry(b).or_default().dns_queries += 1;
        }
    }

    for al in &bundle.security_alerts {
        if al.last_observed_ms >= w.start_ms && al.last_observed_ms <= w.end_ms {
            let b = (al.last_observed_ms / bucket_ms) * bucket_ms;
            map.entry(b).or_default().alerts += 1;
        }
    }

    for p in &bundle.speed_history.latency_series {
        if p.timestamp_ms >= w.start_ms && p.timestamp_ms <= w.end_ms {
            if let Some(rtt) = p.rtt_ms {
                let b = (p.timestamp_ms / bucket_ms) * bucket_ms;
                let a = map.entry(b).or_default();
                a.lat_sum += rtt;
                a.lat_cnt += 1;
            }
        }
    }

    for wpt in &bundle.wifi_signal_history.points {
        if wpt.timestamp_ms >= w.start_ms && wpt.timestamp_ms <= w.end_ms {
            if let Some(rssi) = wpt.rssi_dbm {
                let b = (wpt.timestamp_ms / bucket_ms) * bucket_ms;
                let a = map.entry(b).or_default();
                a.rssi_sum += i64::from(rssi);
                a.rssi_cnt += 1;
            }
        }
    }

    for dpt in &bundle.device_history.points {
        if dpt.timestamp_ms >= w.start_ms && dpt.timestamp_ms <= w.end_ms {
            let b = (dpt.timestamp_ms / bucket_ms) * bucket_ms;
            let a = map.entry(b).or_default();
            a.online_dev_max = Some(
                a.online_dev_max
                    .map(|x| x.max(dpt.online_devices))
                    .unwrap_or(dpt.online_devices),
            );
        }
    }

    map.into_iter()
        .map(|(ts, a)| NetworkTimelinePoint {
            timestamp_ms: ts,
            label: format_time_label(ts, span_ms),
            download_bytes_sec: if a.dl_cnt > 0 { a.dl_sum / a.dl_cnt } else { 0 },
            upload_bytes_sec: if a.dl_cnt > 0 { a.ul_sum / a.dl_cnt } else { 0 },
            active_connections: a.conns_max,
            dns_queries: a.dns_queries,
            security_alerts: a.alerts,
            latency_ms: if a.lat_cnt > 0 {
                Some(((a.lat_sum / a.lat_cnt as f64) * 100.0).round() / 100.0)
            } else {
                None
            },
            wifi_signal_dbm: if a.rssi_cnt > 0 {
                Some((a.rssi_sum / a.rssi_cnt) as i32)
            } else {
                None
            },
            online_devices: a.online_dev_max,
        })
        .collect()
}
