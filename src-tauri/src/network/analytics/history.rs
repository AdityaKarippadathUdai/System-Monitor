use super::models::{
    NetworkAnalyticsReport, NetworkAnalyticsSettings, NetworkAnalyticsSnapshot, SavedFilterPayload,
    SavedNetworkFilter,
};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const CURRENT_ANALYTICS_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersistedAnalyticsState {
    #[serde(default = "default_schema_version")]
    schema_version: u32,
    #[serde(default)]
    settings: NetworkAnalyticsSettings,
    #[serde(default)]
    snapshots: Vec<NetworkAnalyticsSnapshot>,
    #[serde(default)]
    reports: Vec<NetworkAnalyticsReport>,
    #[serde(default)]
    saved_filters: Vec<SavedNetworkFilter>,
    #[serde(default)]
    pcap_history: Vec<serde_json::Value>,
}

fn default_schema_version() -> u32 {
    CURRENT_ANALYTICS_SCHEMA_VERSION
}

impl Default for PersistedAnalyticsState {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_ANALYTICS_SCHEMA_VERSION,
            settings: NetworkAnalyticsSettings::default(),
            snapshots: Vec::new(),
            reports: Vec::new(),
            saved_filters: default_filter_presets(0),
            pcap_history: Vec::new(),
        }
    }
}

pub struct AnalyticsStorage {
    storage_path: Option<PathBuf>,
    state: PersistedAnalyticsState,
    last_snapshot_ts_ms: u64,
    dirty: bool,
}

impl AnalyticsStorage {
    pub fn new() -> Self {
        let storage_path = resolve_analytics_storage_path();
        let mut state: PersistedAnalyticsState = storage_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<PersistedAnalyticsState>(&raw).ok())
            .unwrap_or_default();

        // Schema migration hook
        if state.schema_version == 0 || state.schema_version < CURRENT_ANALYTICS_SCHEMA_VERSION {
            state.schema_version = CURRENT_ANALYTICS_SCHEMA_VERSION;
        }
        state.settings.schema_version = CURRENT_ANALYTICS_SCHEMA_VERSION;
        state.settings.storage_path = storage_path.as_ref().map(|p| p.display().to_string());

        if state.saved_filters.is_empty() {
            state.saved_filters = default_filter_presets(now_ms());
        }

        let last_snapshot_ts_ms = state.snapshots.last().map(|s| s.bucket_ts_ms).unwrap_or(0);

        let mut storage = Self {
            storage_path,
            state,
            last_snapshot_ts_ms,
            dirty: false,
        };
        storage.prune(now_ms());
        storage
    }

    pub fn settings(&self) -> NetworkAnalyticsSettings {
        self.state.settings.clone()
    }

    pub fn update_settings(&mut self, mut next: NetworkAnalyticsSettings) -> NetworkAnalyticsSettings {
        next.retention_days = next.retention_days.clamp(1, 365);
        next.max_snapshot_count = next.max_snapshot_count.clamp(100, 100_000);
        next.snapshot_interval_secs = next.snapshot_interval_secs.clamp(10, 3600);
        next.pcap_max_file_size_mb = next.pcap_max_file_size_mb.clamp(4, 2048);
        next.pcap_max_packets = next.pcap_max_packets.clamp(500, 500_000);
        next.pcap_max_memory_mb = next.pcap_max_memory_mb.clamp(16, 1024);
        next.auto_clear_old_reports_days = next.auto_clear_old_reports_days.clamp(1, 365);
        next.schema_version = CURRENT_ANALYTICS_SCHEMA_VERSION;
        next.storage_path = self.storage_path.as_ref().map(|p| p.display().to_string());
        self.state.settings = next.clone();
        self.prune(now_ms());
        self.dirty = true;
        self.flush();
        next
    }

    pub fn should_record_snapshot(&self, current_ms: u64) -> bool {
        if !self.state.settings.enable_periodic_snapshots {
            return false;
        }
        let interval_ms = self.state.settings.snapshot_interval_secs.saturating_mul(1000);
        current_ms.saturating_sub(self.last_snapshot_ts_ms) >= interval_ms
    }

    pub fn record_snapshot(&mut self, snap: NetworkAnalyticsSnapshot) {
        let bucket = (snap.bucket_ts_ms / 60_000) * 60_000;
        let mut normalized = snap;
        normalized.bucket_ts_ms = bucket;

        if let Some(existing) = self
            .state
            .snapshots
            .iter_mut()
            .rev()
            .take(8)
            .find(|s| s.bucket_ts_ms == bucket && s.interface_name == normalized.interface_name)
        {
            existing.download_bytes_sec = normalized.download_bytes_sec;
            existing.upload_bytes_sec = normalized.upload_bytes_sec;
            existing.downloaded_delta_bytes = existing
                .downloaded_delta_bytes
                .saturating_add(normalized.downloaded_delta_bytes);
            existing.uploaded_delta_bytes = existing
                .uploaded_delta_bytes
                .saturating_add(normalized.uploaded_delta_bytes);
            existing.active_connections = normalized.active_connections;
            existing.dns_queries = existing.dns_queries.max(normalized.dns_queries);
            existing.dns_avg_latency_ms = normalized.dns_avg_latency_ms.or(existing.dns_avg_latency_ms);
            existing.security_alerts = normalized.security_alerts;
            existing.quality_score = normalized.quality_score.or(existing.quality_score);
            existing.latency_ms = normalized.latency_ms.or(existing.latency_ms);
            existing.wifi_signal_dbm = normalized.wifi_signal_dbm.or(existing.wifi_signal_dbm);
            existing.online_devices = normalized.online_devices.or(existing.online_devices);
        } else {
            self.state.snapshots.push(normalized);
        }

        self.last_snapshot_ts_ms = bucket.max(self.last_snapshot_ts_ms);
        self.prune(now_ms());
        self.dirty = true;
    }

    pub fn snapshots_in_range(
        &self,
        start_ms: u64,
        end_ms: u64,
        iface: &str,
    ) -> Vec<NetworkAnalyticsSnapshot> {
        self.state
            .snapshots
            .iter()
            .filter(|s| {
                s.bucket_ts_ms >= start_ms
                    && s.bucket_ts_ms <= end_ms
                    && (iface == "all" || s.interface_name == iface || s.interface_name == "all")
            })
            .cloned()
            .collect()
    }

    pub fn list_reports(&self) -> Vec<NetworkAnalyticsReport> {
        let mut out = self.state.reports.clone();
        out.sort_by(|a, b| b.generated_at_ms.cmp(&a.generated_at_ms));
        out
    }

    pub fn save_report(&mut self, report: NetworkAnalyticsReport) {
        self.state.reports.insert(0, report);
        self.state.reports.truncate(50);
        self.dirty = true;
        self.flush();
    }

    pub fn list_filters(&self, scope: Option<&str>) -> Vec<SavedNetworkFilter> {
        self.state
            .saved_filters
            .iter()
            .filter(|f| scope.map(|s| s == f.scope).unwrap_or(true))
            .cloned()
            .collect()
    }

    pub fn save_filter(
        &mut self,
        name: String,
        scope: String,
        description: String,
        filter: SavedFilterPayload,
    ) -> SavedNetworkFilter {
        let ts = now_ms();
        let clean_scope = if scope == "analytics" { "analytics" } else { "pcap" };
        let id = format!("flt-{}-{}", clean_scope, ts);
        let item = SavedNetworkFilter {
            id,
            name: name.trim().to_string(),
            scope: clean_scope.to_string(),
            description: description.trim().to_string(),
            filter,
            created_at_ms: ts,
            updated_at_ms: ts,
        };
        self.state.saved_filters.insert(0, item.clone());
        self.state.saved_filters.truncate(100);
        self.dirty = true;
        self.flush();
        item
    }

    pub fn delete_filter(&mut self, id: &str) -> bool {
        let before = self.state.saved_filters.len();
        self.state.saved_filters.retain(|f| f.id != id);
        let removed = self.state.saved_filters.len() != before;
        if removed {
            self.dirty = true;
            self.flush();
        }
        removed
    }

    pub fn record_pcap_metadata(&mut self, metadata: serde_json::Value) {
        if let Some(cid) = metadata.get("captureId").and_then(|v| v.as_str()) {
            self.state
                .pcap_history
                .retain(|m| m.get("captureId").and_then(|v| v.as_str()) != Some(cid));
        }
        self.state.pcap_history.insert(0, metadata);
        self.state.pcap_history.truncate(25);
        self.dirty = true;
        self.flush();
    }

    pub fn recent_pcap_metadata(&self) -> Vec<serde_json::Value> {
        self.state.pcap_history.clone()
    }

    pub fn clear_history(&mut self) {
        self.state.snapshots.clear();
        self.state.reports.clear();
        self.dirty = true;
        self.flush();
    }

    pub fn prune(&mut self, current_ms: u64) {
        let snap_cutoff = current_ms.saturating_sub(
            u64::from(self.state.settings.retention_days.max(1)) * 24 * 3600 * 1000,
        );
        self.state
            .snapshots
            .retain(|s| s.bucket_ts_ms >= snap_cutoff);
        let max_snaps = self.state.settings.max_snapshot_count.max(100);
        if self.state.snapshots.len() > max_snaps {
            let drain = self.state.snapshots.len() - max_snaps;
            self.state.snapshots.drain(0..drain);
        }

        let report_cutoff = current_ms.saturating_sub(
            u64::from(self.state.settings.auto_clear_old_reports_days.max(1)) * 24 * 3600 * 1000,
        );
        self.state
            .reports
            .retain(|r| r.generated_at_ms >= report_cutoff);
    }

    pub fn flush(&mut self) {
        if !self.dirty {
            return;
        }
        let Some(path) = &self.storage_path else {
            return;
        };
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string(&self.state) {
            let tmp = path.with_extension("json.tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(&tmp, path);
            }
        }
        self.dirty = false;
    }
}

pub fn validate_analytics_export_path(raw: &str, ext: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.contains('\0') {
        return Err("Export path contains null byte.".to_string());
    }
    let candidate = if trimmed.is_empty() {
        let base = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        base.join("Downloads")
            .join(format!("sysmon-analytics-report.{}", ext))
    } else {
        let p = Path::new(trimmed);
        for comp in p.components() {
            if matches!(comp, std::path::Component::ParentDir) {
                return Err("Export path must not contain '..' traversal components.".to_string());
            }
        }
        if p.is_absolute() {
            p.to_path_buf()
        } else {
            let base = std::env::var_os("HOME")
                .or_else(|| std::env::var_os("USERPROFILE"))
                .map(PathBuf::from)
                .unwrap_or_else(std::env::temp_dir);
            base.join("Downloads").join(p)
        }
    };
    let final_path = if candidate
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case(ext))
        .unwrap_or(false)
    {
        candidate
    } else {
        candidate.with_extension(ext)
    };
    Ok(final_path)
}

pub fn csv_escape(val: &str) -> String {
    let first = val.chars().next();
    let needs_prefix = matches!(first, Some('=' | '+' | '-' | '@' | '\t' | '\r'));
    let neutralized = if needs_prefix {
        format!("'{}", val)
    } else {
        val.to_string()
    };
    let escaped = neutralized.replace('"', "\"\"");
    if escaped.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", escaped)
    } else {
        escaped
    }
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn default_filter_presets(ts: u64) -> Vec<SavedNetworkFilter> {
    vec![
        SavedNetworkFilter {
            id: "preset-pcap-dns".to_string(),
            name: "DNS Queries & Responses".to_string(),
            scope: "pcap".to_string(),
            description: "Inspect DNS and mDNS packets".to_string(),
            filter: SavedFilterPayload {
                search: None,
                expression: Some("proto == DNS".to_string()),
                protocol: Some("DNS".to_string()),
                source_ip: None,
                destination_ip: None,
                source_port: None,
                destination_port: None,
                tcp_flag: None,
                min_size: None,
                max_size: None,
                start_ms: None,
                end_ms: None,
                direction: None,
                dns_domain: None,
                conversation_id: None,
                malformed_only: None,
            },
            created_at_ms: ts,
            updated_at_ms: ts,
        },
        SavedNetworkFilter {
            id: "preset-pcap-tcp-rst".to_string(),
            name: "TCP Resets (RST)".to_string(),
            scope: "pcap".to_string(),
            description: "Show TCP segments with RST flag set".to_string(),
            filter: SavedFilterPayload {
                search: None,
                expression: Some("proto == TCP && tcp.flag == RST".to_string()),
                protocol: Some("TCP".to_string()),
                source_ip: None,
                destination_ip: None,
                source_port: None,
                destination_port: None,
                tcp_flag: Some("RST".to_string()),
                min_size: None,
                max_size: None,
                start_ms: None,
                end_ms: None,
                direction: None,
                dns_domain: None,
                conversation_id: None,
                malformed_only: None,
            },
            created_at_ms: ts,
            updated_at_ms: ts,
        },
        SavedNetworkFilter {
            id: "preset-pcap-tls".to_string(),
            name: "TLS Handshakes & Encrypted Flows".to_string(),
            scope: "pcap".to_string(),
            description: "Filter TLS records and ClientHello SNI metadata".to_string(),
            filter: SavedFilterPayload {
                search: None,
                expression: Some("proto == TLS".to_string()),
                protocol: Some("TLS".to_string()),
                source_ip: None,
                destination_ip: None,
                source_port: None,
                destination_port: None,
                tcp_flag: None,
                min_size: None,
                max_size: None,
                start_ms: None,
                end_ms: None,
                direction: None,
                dns_domain: None,
                conversation_id: None,
                malformed_only: None,
            },
            created_at_ms: ts,
            updated_at_ms: ts,
        },
    ]
}

fn resolve_analytics_storage_path() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("APPDATA")
            .or_else(|| std::env::var_os("LOCALAPPDATA"))
            .map(|dir| PathBuf::from(dir).join("sysmon-pro").join("network_analytics.json"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
            .map(|dir| dir.join("sysmon-pro").join("network_analytics.json"))
    }
}
