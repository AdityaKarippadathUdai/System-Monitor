use super::collector::{compute_coverage, format_time_label, AnalyticsInputBundle};
use super::models::{
    DeviceAvailabilityPoint, DeviceCategoryAnalyticsItem, DeviceRecentChangeItem,
    DeviceVendorAnalyticsItem, NetworkDeviceAnalytics,
};
use crate::network::device_discovery::models::{DeviceEventType, DeviceStatus};
use std::collections::HashMap;

pub fn build_device_analytics(bundle: &AnalyticsInputBundle) -> NetworkDeviceAnalytics {
    let w = &bundle.window;
    let span_ms = w.end_ms.saturating_sub(w.start_ms);

    let mut vendor_map: HashMap<String, usize> = HashMap::new();
    let mut cat_map: HashMap<String, usize> = HashMap::new();
    let mut online_count = 0usize;
    let mut offline_count = 0usize;
    let mut trusted_count = 0usize;
    let mut unknown_count = 0usize;
    let mut ignored_count = 0usize;

    for d in &bundle.device_list {
        match d.availability.status {
            DeviceStatus::Online => online_count += 1,
            DeviceStatus::Offline | DeviceStatus::Unknown => offline_count += 1,
        }
        if d.is_trusted {
            trusted_count += 1;
        }
        if d.is_unknown {
            unknown_count += 1;
        }
        if d.is_ignored {
            ignored_count += 1;
        }
        let v = if d.identity.vendor.trim().is_empty() {
            "Unknown".to_string()
        } else {
            d.identity.vendor.clone()
        };
        *vendor_map.entry(v).or_insert(0) += 1;

        let cat = d.identity.effective_category.as_str().to_string();
        *cat_map.entry(cat).or_insert(0) += 1;
    }

    let mut vendor_breakdown: Vec<DeviceVendorAnalyticsItem> = vendor_map
        .into_iter()
        .map(|(vendor, count)| DeviceVendorAnalyticsItem { vendor, count })
        .collect();
    vendor_breakdown.sort_by(|a, b| b.count.cmp(&a.count));
    vendor_breakdown.truncate(15);

    let mut category_breakdown: Vec<DeviceCategoryAnalyticsItem> = cat_map
        .into_iter()
        .map(|(category, count)| DeviceCategoryAnalyticsItem { category, count })
        .collect();
    category_breakdown.sort_by(|a, b| b.count.cmp(&a.count));

    let availability_timeline: Vec<DeviceAvailabilityPoint> = bundle
        .device_history
        .points
        .iter()
        .filter(|p| p.timestamp_ms >= w.start_ms && p.timestamp_ms <= w.end_ms)
        .map(|p| DeviceAvailabilityPoint {
            timestamp_ms: p.timestamp_ms,
            label: format_time_label(p.timestamp_ms, span_ms),
            online_count: p.online_devices,
            offline_count: p.offline_devices,
            total_count: p.total_devices,
        })
        .collect();

    let ip_changes_count = bundle
        .device_history
        .events
        .iter()
        .filter(|e| {
            e.timestamp_ms >= w.start_ms
                && e.timestamp_ms <= w.end_ms
                && matches!(e.event_type, DeviceEventType::IpChanged)
        })
        .count();

    let recent_changes: Vec<DeviceRecentChangeItem> = bundle
        .device_history
        .events
        .iter()
        .filter(|e| e.timestamp_ms >= w.start_ms && e.timestamp_ms <= w.end_ms)
        .take(40)
        .map(|e| DeviceRecentChangeItem {
            id: e.id.clone(),
            timestamp_ms: e.timestamp_ms,
            device_name: e.device_label.clone(),
            ip_address: e.new_value.clone().unwrap_or_default(),
            mac_address: None,
            event_type: format!("{:?}", e.event_type).to_ascii_lowercase(),
            summary: e.detail.clone(),
        })
        .collect();

    NetworkDeviceAnalytics {
        window_start_ms: w.start_ms,
        window_end_ms: w.end_ms,
        total_discovered: bundle.device_list.len(),
        online_count,
        offline_count,
        trusted_count,
        unknown_count,
        ignored_count,
        ip_changes_count,
        vendor_breakdown,
        category_breakdown,
        availability_timeline,
        recent_changes,
        coverage: compute_coverage(bundle, 0),
    }
}
