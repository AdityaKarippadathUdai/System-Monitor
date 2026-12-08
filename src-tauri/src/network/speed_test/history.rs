use super::latency::window_secs;
use super::models::{
    JitterPoint, LatencyMeasurement, NetworkMonitoringSettings, NetworkQualityHistory,
    NetworkStabilityEvent, PacketLossHistoryPoint, SpeedTestExportResult, SpeedTestResult,
    SpeedTestServer,
};
use super::servers::default_speed_test_servers;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PersistedQualityStore {
    #[serde(default)]
    speed_tests: Vec<SpeedTestResult>,
    #[serde(default)]
    latency_series: Vec<LatencyMeasurement>,
    #[serde(default)]
    packet_loss_series: Vec<PacketLossHistoryPoint>,
    #[serde(default)]
    stability_events: Vec<NetworkStabilityEvent>,
    #[serde(default)]
    custom_servers: Vec<SpeedTestServer>,
}

pub struct SpeedTestHistoryStore {
    data_path: Option<PathBuf>,
    settings_path: Option<PathBuf>,
    pub speed_tests: VecDeque<SpeedTestResult>,
    pub latency_series: VecDeque<LatencyMeasurement>,
    pub packet_loss_series: VecDeque<PacketLossHistoryPoint>,
    pub stability_events: VecDeque<NetworkStabilityEvent>,
    pub servers: Vec<SpeedTestServer>,
    pub settings: NetworkMonitoringSettings,
    pub dirty: bool,
}

impl SpeedTestHistoryStore {
    pub fn new() -> Self {
        let (data_path, settings_path) = resolve_paths();
        Self::with_paths(data_path, settings_path)
    }

    pub fn with_paths(data_path: Option<PathBuf>, settings_path: Option<PathBuf>) -> Self {
        let settings = settings_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<NetworkMonitoringSettings>(&raw).ok())
            .unwrap_or_default();

        let loaded = if settings.persist_history {
            data_path
                .as_ref()
                .and_then(|p| fs::read_to_string(p).ok())
                .and_then(|raw| serde_json::from_str::<PersistedQualityStore>(&raw).ok())
                .unwrap_or_default()
        } else {
            PersistedQualityStore::default()
        };

        let mut servers = default_speed_test_servers();
        for cs in loaded.custom_servers {
            if !servers.iter().any(|s| s.id == cs.id) {
                servers.push(cs);
            }
        }

        Self {
            data_path,
            settings_path,
            speed_tests: loaded.speed_tests.into_iter().collect(),
            latency_series: loaded.latency_series.into_iter().collect(),
            packet_loss_series: loaded.packet_loss_series.into_iter().collect(),
            stability_events: loaded.stability_events.into_iter().collect(),
            servers,
            settings,
            dirty: false,
        }
    }

    pub fn data_file_string(&self) -> String {
        self.data_path
            .as_ref()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| "in-memory".to_string())
    }

    pub fn push_speed_test(&mut self, res: SpeedTestResult) {
        self.speed_tests.push_front(res);
        while self.speed_tests.len() > 500 {
            self.speed_tests.pop_back();
        }
        self.dirty = true;
    }

    pub fn push_latency(&mut self, sample: LatencyMeasurement) {
        self.latency_series.push_back(sample);
        while self.latency_series.len() > 6000 {
            self.latency_series.pop_front();
        }
        self.dirty = true;
    }

    pub fn push_packet_loss(&mut self, point: PacketLossHistoryPoint) {
        self.packet_loss_series.push_back(point);
        while self.packet_loss_series.len() > 500 {
            self.packet_loss_series.pop_front();
        }
        self.dirty = true;
    }

    pub fn push_stability_event(&mut self, evt: NetworkStabilityEvent) {
        self.stability_events.push_front(evt);
        while self.stability_events.len() > 500 {
            self.stability_events.pop_back();
        }
        self.dirty = true;
    }

    pub fn prune(&mut self, now_ms: u64) {
        let cutoff = now_ms.saturating_sub(self.settings.retention_days.clamp(1, 90) as u64 * 86_400_000);
        self.speed_tests.retain(|r| r.timestamp_ms >= cutoff);
        self.latency_series.retain(|s| s.timestamp_ms >= cutoff);
        self.packet_loss_series.retain(|p| p.timestamp_ms >= cutoff);
        self.stability_events.retain(|e| e.timestamp_ms >= cutoff);
    }

    pub fn save_settings(&self) {
        if let Some(ref p) = self.settings_path {
            write_atomic_json(p, &self.settings);
        }
    }

    pub fn flush(&mut self) {
        if !self.dirty || !self.settings.persist_history {
            return;
        }
        if let Some(ref p) = self.data_path {
            let payload = PersistedQualityStore {
                speed_tests: self.speed_tests.iter().cloned().collect(),
                latency_series: self.latency_series.iter().cloned().collect(),
                packet_loss_series: self.packet_loss_series.iter().cloned().collect(),
                stability_events: self.stability_events.iter().cloned().collect(),
                custom_servers: self.servers.iter().filter(|s| s.is_custom).cloned().collect(),
            };
            write_atomic_json(p, &payload);
            self.dirty = false;
        }
    }

    pub fn query_history(&self, period: &str, jitter_points: Vec<JitterPoint>, now_ms: u64) -> NetworkQualityHistory {
        let dur_ms = window_secs(period).max(86_400) * 1000;
        let cutoff = now_ms.saturating_sub(dur_ms);
        NetworkQualityHistory {
            period: period.to_string(),
            speed_tests: self
                .speed_tests
                .iter()
                .filter(|r| r.timestamp_ms >= cutoff)
                .cloned()
                .collect(),
            latency_samples_count: self
                .latency_series
                .iter()
                .filter(|s| s.timestamp_ms >= cutoff)
                .count(),
            latency_series: self
                .latency_series
                .iter()
                .filter(|s| s.timestamp_ms >= cutoff)
                .rev()
                .take(400)
                .cloned()
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect(),
            jitter_series: jitter_points,
            packet_loss_series: self
                .packet_loss_series
                .iter()
                .filter(|p| p.timestamp_ms >= cutoff)
                .cloned()
                .collect(),
            stability_events: self
                .stability_events
                .iter()
                .filter(|e| e.timestamp_ms >= cutoff)
                .cloned()
                .collect(),
            data_file_path: self.data_file_string(),
            retention_days: self.settings.retention_days,
        }
    }

    pub fn clear(&mut self) {
        self.speed_tests.clear();
        self.latency_series.clear();
        self.packet_loss_series.clear();
        self.stability_events.clear();
        self.dirty = true;
        self.flush();
    }

    pub fn export_history(&self, file_path: &str, format: &str) -> SpeedTestExportResult {
        let fmt = if format.eq_ignore_ascii_case("json") {
            "json"
        } else {
            "csv"
        };
        let target = match validate_export_path(file_path) {
            Ok(p) => p,
            Err(err) => {
                return SpeedTestExportResult {
                    success: false,
                    format: fmt.to_string(),
                    path: file_path.to_string(),
                    records_exported: 0,
                    bytes_written: 0,
                    error: Some(err),
                };
            }
        };

        let content = if fmt == "json" {
            serde_json::to_string_pretty(&self.speed_tests).unwrap_or_else(|_| "[]".to_string())
        } else {
            let mut lines = vec![
                "id,timestampMs,status,serverName,provider,probeMethod,downloadMbps,uploadMbps,idleLatencyMs,downloadLatencyMs,uploadLatencyMs,jitterMs,packetLossPercent,durationSecs"
                    .to_string(),
            ];
            for r in &self.speed_tests {
                lines.push(format!(
                    "\"{}\",{},\"{:?}\",\"{}\",\"{}\",\"{:?}\",{},{},{},{},{},{},{},{}",
                    r.id.replace('"', "\"\""),
                    r.timestamp_ms,
                    r.status,
                    r.server_name.replace('"', "\"\""),
                    r.server_provider.replace('"', "\"\""),
                    r.probe_method,
                    opt_f64(r.download_mbps),
                    opt_f64(r.upload_mbps),
                    opt_f64(r.idle_latency_ms),
                    opt_f64(r.download_latency_ms),
                    opt_f64(r.upload_latency_ms),
                    opt_f64(r.jitter_ms),
                    opt_f64(r.packet_loss_percent),
                    r.duration_secs
                ));
            }
            lines.join("\n")
        };

        if let Some(parent) = target.parent() {
            let _ = fs::create_dir_all(parent);
        }
        match fs::write(&target, content.as_bytes()) {
            Ok(()) => SpeedTestExportResult {
                success: true,
                format: fmt.to_string(),
                path: target.to_string_lossy().to_string(),
                records_exported: self.speed_tests.len(),
                bytes_written: content.len(),
                error: None,
            },
            Err(e) => SpeedTestExportResult {
                success: false,
                format: fmt.to_string(),
                path: target.to_string_lossy().to_string(),
                records_exported: 0,
                bytes_written: 0,
                error: Some(format!("Failed writing export file: {}", e)),
            },
        }
    }
}

fn opt_f64(v: Option<f64>) -> String {
    v.map(|n| format!("{:.2}", n)).unwrap_or_default()
}

fn resolve_paths() -> (Option<PathBuf>, Option<PathBuf>) {
    let base = if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join("sysmon-pro")
    } else {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join(".local")
            .join("share")
            .join("sysmon-pro")
    };

    if fs::create_dir_all(&base).is_ok() {
        return (
            Some(base.join("speed_test_history.json")),
            Some(base.join("speed_test_settings.json")),
        );
    }
    let tmp = std::env::temp_dir().join("sysmon-pro");
    let _ = fs::create_dir_all(&tmp);
    (
        Some(tmp.join("speed_test_history.json")),
        Some(tmp.join("speed_test_settings.json")),
    )
}

fn write_atomic_json<T: Serialize>(path: &Path, val: &T) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(val) {
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, json.as_bytes()).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }
}

pub fn validate_export_path(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err("Export path is empty or invalid.".to_string());
    }
    let p = Path::new(trimmed);
    if p.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("Parent directory traversal (..) is prohibited in export path.".to_string());
    }
    if p.is_absolute() {
        Ok(p.to_path_buf())
    } else {
        Ok(std::env::temp_dir().join("sysmon-pro-exports").join(p))
    }
}
