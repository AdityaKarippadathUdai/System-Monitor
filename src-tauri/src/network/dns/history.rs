use super::models::{
    DnsExportResult, DnsHistoryResponse, DnsPrivacySettings, DnsTransaction,
};
use super::performance::window_duration_ms;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const MAX_HISTORY_RECORDS: usize = 25_000;
const FLUSH_INTERVAL_SECS: u64 = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedDnsStore {
    #[serde(default)]
    persist_history: bool,
    #[serde(default = "default_retention_days")]
    retention_days: u32,
    #[serde(default = "default_max_in_memory")]
    max_in_memory_queries: usize,
    #[serde(default)]
    records: Vec<DnsTransaction>,
}

fn default_retention_days() -> u32 {
    7
}

fn default_max_in_memory() -> usize {
    5_000
}

impl Default for PersistedDnsStore {
    fn default() -> Self {
        Self {
            persist_history: false,
            retention_days: 7,
            max_in_memory_queries: 5_000,
            records: Vec::new(),
        }
    }
}

pub struct DnsHistoryStore {
    storage_path: Option<PathBuf>,
    persist_history: bool,
    retention_days: u32,
    max_in_memory_queries: usize,
    records: VecDeque<DnsTransaction>,
    dirty: bool,
    last_flush: Instant,
}

impl DnsHistoryStore {
    pub fn new() -> Self {
        Self::with_storage_path(resolve_dns_history_path())
    }

    pub fn with_storage_path(storage_path: Option<PathBuf>) -> Self {
        let loaded = storage_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<PersistedDnsStore>(&raw).ok())
            .unwrap_or_default();

        let retention_days = loaded.retention_days.clamp(1, 30);
        let max_in_memory_queries = loaded.max_in_memory_queries.clamp(200, 50_000);
        let mut records: VecDeque<DnsTransaction> = loaded.records.into_iter().collect();
        let mut store = Self {
            storage_path,
            persist_history: loaded.persist_history,
            retention_days,
            max_in_memory_queries,
            records: VecDeque::new(),
            dirty: false,
            last_flush: Instant::now(),
        };
        let now_ms = current_ms();
        store.prune_records_vec(&mut records, now_ms);
        store.records = records;
        store
    }

    pub fn storage_path_string(&self) -> String {
        self.storage_path
            .as_ref()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| "unavailable".to_string())
    }

    pub fn privacy_settings(&self, monitoring_enabled: bool) -> DnsPrivacySettings {
        DnsPrivacySettings {
            monitoring_enabled,
            persist_history: self.persist_history,
            retention_days: self.retention_days,
            max_in_memory_queries: self.max_in_memory_queries,
            history_file_path: self.storage_path_string(),
            local_only_notice:
                "DNS monitoring is opt-in and disabled by default. Observed metadata stays strictly on this device and is never uploaded."
                    .to_string(),
        }
    }

    pub fn set_privacy_config(
        &mut self,
        persist_history: bool,
        retention_days: u32,
        max_in_memory_queries: Option<usize>,
    ) {
        self.persist_history = persist_history;
        self.retention_days = retention_days.clamp(1, 30);
        if let Some(m) = max_in_memory_queries {
            self.max_in_memory_queries = m.clamp(200, 50_000);
        }
        let now = current_ms();
        let mut tmp = std::mem::take(&mut self.records);
        self.prune_records_vec(&mut tmp, now);
        self.records = tmp;
        self.dirty = true;
        self.flush_to_disk();
    }

    pub fn set_retention_days(&mut self, days: u32) -> u32 {
        self.retention_days = days.clamp(1, 30);
        let now = current_ms();
        let mut tmp = std::mem::take(&mut self.records);
        self.prune_records_vec(&mut tmp, now);
        self.records = tmp;
        self.dirty = true;
        self.flush_to_disk();
        self.retention_days
    }

    pub fn max_in_memory_queries(&self) -> usize {
        self.max_in_memory_queries
    }

    pub fn upsert_transaction(&mut self, tx: &DnsTransaction) {
        if !self.persist_history {
            return;
        }
        if let Some(existing) = self.records.iter_mut().rev().take(256).find(|r| r.id == tx.id) {
            *existing = tx.clone();
        } else {
            self.records.push_back(tx.clone());
            while self.records.len() > MAX_HISTORY_RECORDS {
                self.records.pop_front();
            }
        }
        self.dirty = true;
        if self.last_flush.elapsed() >= Duration::from_secs(FLUSH_INTERVAL_SECS) {
            self.flush_to_disk();
        }
    }

    pub fn max_seen_id(&self) -> u64 {
        self.records.iter().map(|r| r.id).max().unwrap_or(0)
    }

    pub fn stored_count(&self) -> usize {
        self.records.len()
    }

    pub fn all_records(&self) -> Vec<DnsTransaction> {
        self.records.iter().cloned().collect()
    }

    pub fn query_history(&self, period: &str, limit: usize) -> DnsHistoryResponse {
        let now = current_ms();
        let cutoff = now.saturating_sub(window_duration_ms(period));
        let mut matching: Vec<DnsTransaction> = self
            .records
            .iter()
            .filter(|r| r.timestamp_ms >= cutoff)
            .cloned()
            .collect();
        matching.sort_by(|a, b| b.timestamp_ms.cmp(&a.timestamp_ms).then(b.id.cmp(&a.id)));
        let total_matching = matching.len();
        if limit > 0 && matching.len() > limit {
            matching.truncate(limit);
        }

        DnsHistoryResponse {
            period: period.to_string(),
            total_matching,
            total_stored: self.records.len(),
            retention_days: self.retention_days,
            persist_history: self.persist_history,
            transactions: matching,
            history_file_path: self.storage_path_string(),
        }
    }

    pub fn clear(&mut self) {
        self.records.clear();
        self.dirty = true;
        self.flush_to_disk();
    }

    pub fn prune_old(&mut self, now_ms: u64) {
        let before = self.records.len();
        let mut tmp = std::mem::take(&mut self.records);
        self.prune_records_vec(&mut tmp, now_ms);
        self.records = tmp;
        if self.records.len() != before {
            self.dirty = true;
        }
    }

    fn prune_records_vec(&self, records: &mut VecDeque<DnsTransaction>, now_ms: u64) {
        let retention_ms = (self.retention_days as u64) * 24 * 3600 * 1000;
        let cutoff = now_ms.saturating_sub(retention_ms);
        records.retain(|r| r.timestamp_ms >= cutoff);
        while records.len() > MAX_HISTORY_RECORDS {
            records.pop_front();
        }
    }

    pub fn flush_to_disk(&mut self) {
        if !self.dirty {
            return;
        }
        let Some(ref path) = self.storage_path else {
            return;
        };
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }

        let store = PersistedDnsStore {
            persist_history: self.persist_history,
            retention_days: self.retention_days,
            max_in_memory_queries: self.max_in_memory_queries,
            records: if self.persist_history {
                self.records.iter().cloned().collect()
            } else {
                Vec::new()
            },
        };

        if let Ok(json) = serde_json::to_string(&store) {
            let tmp = path.with_extension("json.tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(&tmp, path);
            }
        }
        self.dirty = false;
        self.last_flush = Instant::now();
    }
}

pub fn validate_export_path(raw_path: &str, format: &str) -> Result<PathBuf, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("Export path cannot be empty.".to_string());
    }
    if trimmed.contains('\0') {
        return Err("Export path contains an invalid null byte.".to_string());
    }
    let path = Path::new(trimmed);
    for comp in path.components() {
        if matches!(comp, Component::ParentDir) {
            return Err("Export path cannot contain '..' directory traversal segments.".to_string());
        }
    }
    let ext_ok = match format.to_ascii_lowercase().as_str() {
        "csv" => trimmed.to_ascii_lowercase().ends_with(".csv"),
        "json" => trimmed.to_ascii_lowercase().ends_with(".json"),
        _ => return Err("Unsupported export format. Use 'csv' or 'json'.".to_string()),
    };
    if !ext_ok {
        return Err(format!("Export filename must end with .{}", format.to_ascii_lowercase()));
    }
    Ok(path.to_path_buf())
}

pub fn export_transactions_to_file(
    transactions: &[DnsTransaction],
    raw_path: &str,
    format: &str,
) -> DnsExportResult {
    let fmt = format.trim().to_ascii_lowercase();
    let dest = match validate_export_path(raw_path, &fmt) {
        Ok(p) => p,
        Err(err) => {
            return DnsExportResult {
                success: false,
                format: fmt,
                path: raw_path.to_string(),
                records_exported: 0,
                bytes_written: 0,
                error: Some(err),
            }
        }
    };

    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            if let Err(e) = fs::create_dir_all(parent) {
                return DnsExportResult {
                    success: false,
                    format: fmt,
                    path: dest.to_string_lossy().to_string(),
                    records_exported: 0,
                    bytes_written: 0,
                    error: Some(format!("Failed to create destination folder: {}", e)),
                };
            }
        }
    }

    let payload = if fmt == "json" {
        match serde_json::to_string_pretty(transactions) {
            Ok(s) => s,
            Err(e) => {
                return DnsExportResult {
                    success: false,
                    format: fmt,
                    path: dest.to_string_lossy().to_string(),
                    records_exported: 0,
                    bytes_written: 0,
                    error: Some(format!("JSON serialization failed: {}", e)),
                }
            }
        }
    } else {
        let mut out = String::from(
            "id,timestampMs,transactionId,domain,tld,queryType,queryClass,clientIp,dnsServer,transport,status,responseCode,responseTimeMs,answerSummary,retransmissionCount,truncated,observationSource\n",
        );
        for tx in transactions {
            out.push_str(&format!(
                "{},{},{},{},{},{},{},{},{},{},{:?},{},{},{},{},{},{:?}\n",
                tx.id,
                tx.timestamp_ms,
                tx.transaction_id,
                csv_escape(&tx.domain),
                csv_escape(&tx.tld),
                csv_escape(&tx.query_type),
                csv_escape(&tx.query_class),
                csv_escape(tx.client_ip.as_deref().unwrap_or("")),
                csv_escape(&tx.dns_server),
                tx.transport.as_str(),
                tx.status,
                csv_escape(tx.response_code.as_deref().unwrap_or("")),
                tx.response_time_ms
                    .map(|v| format!("{:.2}", v))
                    .unwrap_or_default(),
                csv_escape(&tx.answer_summary),
                tx.retransmission_count,
                tx.truncated,
                tx.observation_source,
            ));
        }
        out
    };

    let bytes_len = payload.len() as u64;
    match fs::write(&dest, payload) {
        Ok(_) => DnsExportResult {
            success: true,
            format: fmt,
            path: dest.to_string_lossy().to_string(),
            records_exported: transactions.len(),
            bytes_written: bytes_len,
            error: None,
        },
        Err(e) => DnsExportResult {
            success: false,
            format: fmt,
            path: dest.to_string_lossy().to_string(),
            records_exported: 0,
            bytes_written: 0,
            error: Some(format!("Failed to write export file: {}", e)),
        },
    }
}

fn csv_escape(input: &str) -> String {
    let trimmed = input.replace(['\r', '\n'], " ");
    // Neutralize formula injection in spreadsheet tools when cells start with =, +, -, @
    let safe = if trimmed.starts_with(['=', '+', '-', '@']) {
        format!("'{}", trimmed)
    } else {
        trimmed
    };
    if safe.contains(',') || safe.contains('"') {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

fn resolve_dns_history_path() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("APPDATA")
            .or_else(|| std::env::var_os("LOCALAPPDATA"))
            .map(|dir| PathBuf::from(dir).join("sysmon-pro").join("dns_history.json"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
            .map(|dir| dir.join("sysmon-pro").join("dns_history.json"))
    }
}

fn current_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
