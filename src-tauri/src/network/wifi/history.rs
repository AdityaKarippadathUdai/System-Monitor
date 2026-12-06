use super::models::{
    WifiBand, WifiHistoryEntry, WifiHistoryResponse, WifiHistorySignalSample, WifiNetwork,
    WifiSecurity,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

const MAX_HISTORY_ENTRIES: usize = 500;
const MAX_AP_SAMPLES: usize = 120;
const DEFAULT_RETENTION_DAYS: u32 = 7;
const FLUSH_INTERVAL_SECS: u64 = 15;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedWifiRecord {
    id: String,
    ssid: String,
    hidden_ssid: bool,
    bssid: Option<String>,
    signal_percent: Option<u8>,
    rssi_dbm: Option<i32>,
    frequency_mhz: Option<u32>,
    channel: Option<u16>,
    band: WifiBand,
    security: WifiSecurity,
    security_label: String,
    first_seen_ms: u64,
    last_seen_ms: u64,
    observation_count: u64,
    vendor: String,
    #[serde(default)]
    samples: Vec<WifiHistorySignalSample>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedWifiStore {
    #[serde(default = "default_retention")]
    retention_days: u32,
    #[serde(default)]
    entries: Vec<PersistedWifiRecord>,
}

fn default_retention() -> u32 {
    DEFAULT_RETENTION_DAYS
}

impl Default for PersistedWifiStore {
    fn default() -> Self {
        Self {
            retention_days: DEFAULT_RETENTION_DAYS,
            entries: Vec::new(),
        }
    }
}

pub struct WifiHistoryStore {
    storage_path: Option<PathBuf>,
    retention_days: u32,
    records: HashMap<String, PersistedWifiRecord>,
    currently_observed_ids: HashMap<String, bool>,
    last_flush: Instant,
    dirty: bool,
}

impl WifiHistoryStore {
    pub fn new() -> Self {
        Self::with_storage_path(resolve_wifi_history_path())
    }

    pub fn with_storage_path(storage_path: Option<PathBuf>) -> Self {
        let loaded = storage_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<PersistedWifiStore>(&raw).ok())
            .unwrap_or_default();

        let retention_days = loaded.retention_days.clamp(1, 30);
        let mut records = HashMap::new();
        for rec in loaded.entries {
            records.insert(rec.id.clone(), rec);
        }

        Self {
            storage_path,
            retention_days,
            records,
            currently_observed_ids: HashMap::new(),
            last_flush: Instant::now(),
            dirty: false,
        }
    }

    pub fn retention_days(&self) -> u32 {
        self.retention_days
    }

    pub fn set_retention_days(&mut self, days: u32, now_ms: u64) -> u32 {
        self.retention_days = days.clamp(1, 30);
        self.prune_expired(now_ms);
        self.dirty = true;
        self.flush_if_needed(true);
        self.retention_days
    }

    pub fn record_scan(&mut self, networks: &[WifiNetwork], now_ms: u64) {
        self.currently_observed_ids.clear();

        for net in networks {
            if !net.currently_observed {
                continue;
            }
            self.currently_observed_ids.insert(net.id.clone(), true);

            let sample = WifiHistorySignalSample {
                timestamp_ms: now_ms,
                signal_percent: net.signal_percent,
                rssi_dbm: net.rssi_dbm,
            };

            let rec = self
                .records
                .entry(net.id.clone())
                .or_insert_with(|| PersistedWifiRecord {
                    id: net.id.clone(),
                    ssid: net.ssid.clone(),
                    hidden_ssid: net.hidden_ssid,
                    bssid: net.bssid.clone(),
                    signal_percent: net.signal_percent,
                    rssi_dbm: net.rssi_dbm,
                    frequency_mhz: net.frequency_mhz,
                    channel: net.channel,
                    band: net.band,
                    security: net.security,
                    security_label: net.security_label.clone(),
                    first_seen_ms: now_ms,
                    last_seen_ms: now_ms,
                    observation_count: 0,
                    vendor: net.vendor.clone(),
                    samples: Vec::new(),
                });

            rec.ssid = net.ssid.clone();
            rec.hidden_ssid = net.hidden_ssid;
            if net.bssid.is_some() {
                rec.bssid = net.bssid.clone();
            }
            rec.signal_percent = net.signal_percent.or(rec.signal_percent);
            rec.rssi_dbm = net.rssi_dbm.or(rec.rssi_dbm);
            rec.frequency_mhz = net.frequency_mhz.or(rec.frequency_mhz);
            rec.channel = net.channel.or(rec.channel);
            if net.band != WifiBand::Unknown {
                rec.band = net.band;
            }
            if net.security != WifiSecurity::Unknown {
                rec.security = net.security;
                rec.security_label = net.security_label.clone();
            }
            rec.vendor = net.vendor.clone();
            rec.last_seen_ms = now_ms;
            rec.observation_count = rec.observation_count.saturating_add(1);

            if sample.signal_percent.is_some() || sample.rssi_dbm.is_some() {
                rec.samples.push(sample);
                if rec.samples.len() > MAX_AP_SAMPLES {
                    let drop_count = rec.samples.len() - MAX_AP_SAMPLES;
                    rec.samples.drain(0..drop_count);
                }
            }
        }

        self.prune_expired(now_ms);
        self.dirty = true;
        self.flush_if_needed(false);
    }

    pub fn prune_expired(&mut self, now_ms: u64) {
        let retention_ms = (self.retention_days as u64) * 24 * 3600 * 1000;
        let cutoff = now_ms.saturating_sub(retention_ms);
        self.records.retain(|_, rec| rec.last_seen_ms >= cutoff);

        for rec in self.records.values_mut() {
            rec.samples.retain(|s| s.timestamp_ms >= cutoff);
        }

        if self.records.len() > MAX_HISTORY_ENTRIES {
            let mut keys_by_age: Vec<(String, u64)> = self
                .records
                .iter()
                .map(|(k, v)| (k.clone(), v.last_seen_ms))
                .collect();
            keys_by_age.sort_by_key(|(_, ts)| *ts);
            let remove_n = keys_by_age.len() - MAX_HISTORY_ENTRIES;
            for (k, _) in keys_by_age.into_iter().take(remove_n) {
                self.records.remove(&k);
                self.currently_observed_ids.remove(&k);
            }
        }
    }

    pub fn get_ap_samples(&self, id: &str) -> (Vec<WifiHistorySignalSample>, u64) {
        if let Some(rec) = self.records.get(id) {
            (rec.samples.clone(), rec.observation_count)
        } else {
            (Vec::new(), 0)
        }
    }

    pub fn query(&self, period: &str, now_ms: u64) -> WifiHistoryResponse {
        let cutoff = period_to_cutoff_ms(period, self.retention_days, now_ms);

        let mut entries: Vec<WifiHistoryEntry> = self
            .records
            .values()
            .filter(|rec| rec.last_seen_ms >= cutoff)
            .map(|rec| WifiHistoryEntry {
                id: rec.id.clone(),
                ssid: rec.ssid.clone(),
                hidden_ssid: rec.hidden_ssid,
                bssid: rec.bssid.clone(),
                signal_percent: rec.signal_percent,
                rssi_dbm: rec.rssi_dbm,
                frequency_mhz: rec.frequency_mhz,
                channel: rec.channel,
                band: rec.band,
                security: rec.security,
                security_label: rec.security_label.clone(),
                first_seen_ms: rec.first_seen_ms,
                last_seen_ms: rec.last_seen_ms,
                observation_count: rec.observation_count,
                currently_observed: self
                    .currently_observed_ids
                    .get(&rec.id)
                    .copied()
                    .unwrap_or(false),
                vendor: rec.vendor.clone(),
            })
            .collect();

        entries.sort_by(|a, b| {
            b.currently_observed
                .cmp(&a.currently_observed)
                .then_with(|| b.last_seen_ms.cmp(&a.last_seen_ms))
        });

        let total_entries = entries.len();
        let currently_observed_count = entries.iter().filter(|e| e.currently_observed).count();

        WifiHistoryResponse {
            period: period.to_string(),
            retention_days: self.retention_days,
            total_entries,
            currently_observed_count,
            entries,
            privacy_note: "Wi-Fi observation history is stored locally on this device only. Access point BSSIDs and SSIDs are never transmitted to external services.".to_string(),
        }
    }

    pub fn clear(&mut self) {
        self.records.clear();
        self.currently_observed_ids.clear();
        self.dirty = true;
        self.flush_if_needed(true);
    }

    pub fn flush_if_needed(&mut self, force: bool) {
        if !self.dirty {
            return;
        }
        if !force && self.last_flush.elapsed() < Duration::from_secs(FLUSH_INTERVAL_SECS) {
            return;
        }
        let Some(path) = &self.storage_path else {
            self.dirty = false;
            return;
        };
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }

        let mut list: Vec<PersistedWifiRecord> = self.records.values().cloned().collect();
        list.sort_by(|a, b| b.last_seen_ms.cmp(&a.last_seen_ms));
        list.truncate(MAX_HISTORY_ENTRIES);

        let store = PersistedWifiStore {
            retention_days: self.retention_days,
            entries: list,
        };

        if let Ok(json) = serde_json::to_string(&store) {
            let tmp = path.with_extension("json.tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(&tmp, path);
            }
        }
        self.last_flush = Instant::now();
        self.dirty = false;
    }
}

fn period_to_cutoff_ms(period: &str, retention_days: u32, now_ms: u64) -> u64 {
    let secs: u64 = match period.trim().to_lowercase().as_str() {
        "1h" => 3600,
        "24h" | "1d" => 24 * 3600,
        "7d" => 7 * 24 * 3600,
        "30d" => 30 * 24 * 3600,
        _ => (retention_days as u64) * 24 * 3600,
    };
    now_ms.saturating_sub(secs * 1000)
}

fn resolve_wifi_history_path() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("APPDATA")
            .or_else(|| std::env::var_os("LOCALAPPDATA"))
            .map(|dir| PathBuf::from(dir).join("sysmon-pro").join("wifi_history.json"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
            .map(|dir| dir.join("sysmon-pro").join("wifi_history.json"))
    }
}
