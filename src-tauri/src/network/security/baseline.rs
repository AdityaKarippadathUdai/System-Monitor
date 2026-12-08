use super::models::{BaselineProcessUsage, SecurityBaseline};
use crate::network::models::{NetworkConnection, ProcessNetworkUsage};
use std::collections::{HashMap, HashSet};

const MAX_COMMON_ENDPOINTS: usize = 250;
const MAX_PROCESS_PROFILES: usize = 250;

pub fn update_baseline(
    baseline: &mut SecurityBaseline,
    now_ms: u64,
    download_speed: u64,
    upload_speed: u64,
    active_connections: usize,
    new_connections_count: usize,
    connections: &[NetworkConnection],
    processes: &[ProcessNetworkUsage],
    min_observation_secs: u64,
    min_samples_required: u64,
) {
    if baseline.observation_started_ms == 0 {
        baseline.observation_started_ms = now_ms;
    }
    baseline.last_updated_ms = now_ms;
    baseline.min_observation_secs = min_observation_secs;
    baseline.min_samples_required = min_samples_required;

    let n = baseline.sample_count as f64;
    let alpha = if n < 30.0 { 1.0 / (n + 1.0) } else { 0.05 };

    baseline.avg_download_bytes_sec =
        baseline.avg_download_bytes_sec * (1.0 - alpha) + (download_speed as f64) * alpha;
    baseline.avg_upload_bytes_sec =
        baseline.avg_upload_bytes_sec * (1.0 - alpha) + (upload_speed as f64) * alpha;
    baseline.avg_active_connections =
        baseline.avg_active_connections * (1.0 - alpha) + (active_connections as f64) * alpha;
    baseline.avg_new_connections_per_tick =
        baseline.avg_new_connections_per_tick * (1.0 - alpha) + (new_connections_count as f64) * alpha;

    baseline.sample_count = baseline.sample_count.saturating_add(1);

    let elapsed_secs = now_ms.saturating_sub(baseline.observation_started_ms) / 1000;
    baseline.ready = baseline.sample_count >= min_samples_required && elapsed_secs >= min_observation_secs;

    // Track common remote endpoints seen during baseline samples
    let mut existing_ep: HashSet<String> = baseline.common_endpoints.iter().cloned().collect();
    for conn in connections {
        if !conn.is_listening
            && !conn.remote_address.is_empty()
            && conn.remote_address != "*"
            && conn.remote_address != "0.0.0.0"
            && conn.remote_address != "::"
            && existing_ep.len() < MAX_COMMON_ENDPOINTS
            && existing_ep.insert(conn.remote_address.clone())
        {
            baseline.common_endpoints.push(conn.remote_address.clone());
        }
    }

    // Track per-application traffic & connection baseline
    for proc in processes {
        let key = if proc.identity.application_key.is_empty() {
            proc.name.to_lowercase()
        } else {
            proc.identity.application_key.clone()
        };

        let dl = proc.download_speed_bytes_sec.unwrap_or(0) as f64;
        let ul = proc.upload_speed_bytes_sec.unwrap_or(0) as f64;
        let combined = dl + ul;

        if let Some(entry) = baseline.process_profiles.get_mut(&key) {
            let pa = if entry.sample_count < 20 {
                1.0 / (entry.sample_count as f64 + 1.0)
            } else {
                0.08
            };
            entry.avg_download_bytes_sec = entry.avg_download_bytes_sec * (1.0 - pa) + dl * pa;
            entry.avg_upload_bytes_sec = entry.avg_upload_bytes_sec * (1.0 - pa) + ul * pa;
            entry.typical_connection_count =
                entry.typical_connection_count * (1.0 - pa) + (proc.active_connections as f64) * pa;
            if combined > entry.max_observed_combined_bytes_sec {
                entry.max_observed_combined_bytes_sec = combined;
            }
            entry.sample_count = entry.sample_count.saturating_add(1);
            entry.last_seen_ms = now_ms;
        } else {
            if baseline.process_profiles.len() >= MAX_PROCESS_PROFILES {
                // Evict oldest seen profile
                if let Some(oldest_key) = baseline
                    .process_profiles
                    .iter()
                    .min_by_key(|(_, v)| v.last_seen_ms)
                    .map(|(k, _)| k.clone())
                {
                    baseline.process_profiles.remove(&oldest_key);
                }
            }
            baseline.process_profiles.insert(
                key.clone(),
                BaselineProcessUsage {
                    application_key: key,
                    process_name: proc.name.clone(),
                    sample_count: 1,
                    avg_download_bytes_sec: dl,
                    avg_upload_bytes_sec: ul,
                    max_observed_combined_bytes_sec: combined,
                    typical_connection_count: proc.active_connections as f64,
                    last_seen_ms: now_ms,
                },
            );
        }
    }
}

pub fn reset_baseline() -> SecurityBaseline {
    SecurityBaseline {
        observation_started_ms: 0,
        last_updated_ms: 0,
        sample_count: 0,
        min_observation_secs: 120,
        min_samples_required: 20,
        ready: false,
        avg_download_bytes_sec: 0.0,
        avg_upload_bytes_sec: 0.0,
        avg_active_connections: 0.0,
        avg_new_connections_per_tick: 0.0,
        common_endpoints: Vec::new(),
        process_profiles: HashMap::new(),
    }
}
