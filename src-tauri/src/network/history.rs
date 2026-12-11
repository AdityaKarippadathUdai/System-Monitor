use super::models::{
    ApplicationNetworkSummary, ConnectionEvent, ConnectionHistoryResponse,
    NetworkAttributionStatus, NetworkHistoryPoint, NetworkHistoryResponse, ProcessHistorySummary,
    ProcessNetworkHistory, ProcessNetworkUsage, UsageWindowSummary,
};
use chrono::{DateTime, Local, TimeZone};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

const MAX_RAW_SAMPLES: usize = 3600; // 1 hour @ 1 Hz
const MAX_1M_BUCKETS: usize = 1440; // 24 hours @ 1 min
const MAX_15M_BUCKETS: usize = 672; // 7 days @ 15 min
const MAX_PROC_SAMPLES: usize = 600;
const MAX_APP_1M_BUCKETS: usize = 6000;
const MAX_APP_1H_BUCKETS: usize = 15000; // 30 days @ 1h across tracked apps
const MAX_CONNECTION_EVENTS: usize = 2500;
const DISK_FLUSH_INTERVAL_SECS: u64 = 60;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedBucket {
    bucket_ts_ms: u64,
    interface_name: String,
    sample_count: u64,
    sum_dl_speed: u64,
    sum_ul_speed: u64,
    peak_dl_speed: u64,
    peak_ul_speed: u64,
    total_dl_bytes: u64,
    total_ul_bytes: u64,
    last_connections: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PersistedAppTotal {
    #[serde(default)]
    application_key: String,
    #[serde(default)]
    instance_key: String,
    pid: u32,
    name: String,
    #[serde(default)]
    executable_path: Option<String>,
    total_downloaded_bytes: u64,
    total_uploaded_bytes: u64,
    peak_download_bytes_sec: u64,
    peak_upload_bytes_sec: u64,
    is_measured: bool,
    last_seen_ms: u64,
    #[serde(default)]
    sessions_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedAppBucket {
    bucket_ts_ms: u64,
    application_key: String,
    name: String,
    executable_path: Option<String>,
    last_pid: u32,
    sample_count: u64,
    sum_dl_speed: u64,
    sum_ul_speed: u64,
    peak_dl_speed: u64,
    peak_ul_speed: u64,
    total_dl_bytes: u64,
    total_ul_bytes: u64,
    #[serde(default)]
    instance_keys: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PersistedStore {
    #[serde(default)]
    buckets_1m: Vec<PersistedBucket>,
    #[serde(default)]
    buckets_15m: Vec<PersistedBucket>,
    #[serde(default)]
    app_totals: Vec<PersistedAppTotal>,
    #[serde(default)]
    app_buckets_1m: Vec<PersistedAppBucket>,
    #[serde(default)]
    app_buckets_1h: Vec<PersistedAppBucket>,
    #[serde(default)]
    connection_events: Vec<ConnectionEvent>,
}

pub struct NetworkHistoryStore {
    storage_path: Option<PathBuf>,
    raw_by_iface: HashMap<String, VecDeque<NetworkHistoryPoint>>,
    proc_history_by_app: HashMap<String, VecDeque<NetworkHistoryPoint>>,
    proc_history_by_instance: HashMap<String, VecDeque<NetworkHistoryPoint>>,
    last_instance_bytes: HashMap<String, (u64, u64)>,
    last_known_by_pid: HashMap<u32, ProcessNetworkUsage>,
    buckets_1m: Vec<PersistedBucket>,
    buckets_15m: Vec<PersistedBucket>,
    app_totals: HashMap<String, PersistedAppTotal>,
    app_buckets_1m: Vec<PersistedAppBucket>,
    app_buckets_1h: Vec<PersistedAppBucket>,
    connection_events: VecDeque<ConnectionEvent>,
    last_flush: Instant,
    dirty: bool,
}

impl NetworkHistoryStore {
    pub fn new() -> Self {
        let storage_path = resolve_history_path();
        let loaded = storage_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<PersistedStore>(&raw).ok())
            .unwrap_or_default();

        let mut app_totals = HashMap::new();
        for mut item in loaded.app_totals {
            if item.application_key.is_empty() {
                item.application_key = item.name.to_lowercase();
            }
            if item.instance_key.is_empty() {
                item.instance_key = format!("{}:0:{}", item.pid, item.application_key);
            }
            if item.sessions_count == 0 {
                item.sessions_count = 1;
            }
            app_totals.insert(item.application_key.clone(), item);
        }

        let mut conn_events: VecDeque<ConnectionEvent> = loaded.connection_events.into();
        while conn_events.len() > MAX_CONNECTION_EVENTS {
            conn_events.pop_front();
        }

        Self {
            storage_path,
            raw_by_iface: HashMap::new(),
            proc_history_by_app: HashMap::new(),
            proc_history_by_instance: HashMap::new(),
            last_instance_bytes: HashMap::new(),
            last_known_by_pid: HashMap::new(),
            buckets_1m: loaded.buckets_1m,
            buckets_15m: loaded.buckets_15m,
            app_totals,
            app_buckets_1m: loaded.app_buckets_1m,
            app_buckets_1h: loaded.app_buckets_1h,
            connection_events: conn_events,
            last_flush: Instant::now(),
            dirty: false,
        }
    }

    pub fn record_sample(
        &mut self,
        interface_name: &str,
        timestamp_ms: u64,
        download_speed: u64,
        upload_speed: u64,
        delta_rx: u64,
        delta_tx: u64,
        active_connections: usize,
        processes: &[ProcessNetworkUsage],
    ) {
        let point = NetworkHistoryPoint {
            timestamp: timestamp_ms,
            time_label: format_ts_label(timestamp_ms, false),
            download_bytes_sec: download_speed,
            upload_bytes_sec: upload_speed,
            peak_download_bytes_sec: download_speed,
            peak_upload_bytes_sec: upload_speed,
            downloaded_delta_bytes: delta_rx,
            uploaded_delta_bytes: delta_tx,
            active_connections,
        };

        let ring = self
            .raw_by_iface
            .entry(interface_name.to_string())
            .or_default();
        ring.push_back(point);
        while ring.len() > MAX_RAW_SAMPLES {
            ring.pop_front();
        }

        let bucket_1m_ts = (timestamp_ms / 60_000) * 60_000;
        Self::upsert_bucket(
            &mut self.buckets_1m,
            bucket_1m_ts,
            interface_name,
            download_speed,
            upload_speed,
            delta_rx,
            delta_tx,
            active_connections,
            MAX_1M_BUCKETS,
            timestamp_ms.saturating_sub(24 * 3600 * 1000),
        );

        let bucket_15m_ts = (timestamp_ms / 900_000) * 900_000;
        Self::upsert_bucket(
            &mut self.buckets_15m,
            bucket_15m_ts,
            interface_name,
            download_speed,
            upload_speed,
            delta_rx,
            delta_tx,
            active_connections,
            MAX_15M_BUCKETS,
            timestamp_ms.saturating_sub(7 * 24 * 3600 * 1000),
        );

        let bucket_1h_ts = (timestamp_ms / 3_600_000) * 3_600_000;

        for proc_usage in processes {
            self.last_known_by_pid
                .insert(proc_usage.pid, proc_usage.clone());

            let dl = proc_usage.download_speed_bytes_sec.unwrap_or(0);
            let ul = proc_usage.upload_speed_bytes_sec.unwrap_or(0);
            let app_key = if proc_usage.identity.application_key.is_empty() {
                proc_usage.name.to_lowercase()
            } else {
                proc_usage.identity.application_key.clone()
            };
            let inst_key = if proc_usage.identity.instance_key.is_empty() {
                format!("{}:0:{}", proc_usage.pid, app_key)
            } else {
                proc_usage.identity.instance_key.clone()
            };

            let (inst_drx, inst_dtx) = if proc_usage.is_measured {
                let cur_rx = proc_usage.total_downloaded_bytes.unwrap_or(0);
                let cur_tx = proc_usage.total_uploaded_bytes.unwrap_or(0);
                let res = if let Some(&(prev_rx, prev_tx)) = self.last_instance_bytes.get(&inst_key)
                {
                    (
                        cur_rx.saturating_sub(prev_rx),
                        cur_tx.saturating_sub(prev_tx),
                    )
                } else {
                    (0, 0)
                };
                self.last_instance_bytes.insert(inst_key.clone(), (cur_rx, cur_tx));
                res
            } else {
                (0, 0)
            };

            let pt = NetworkHistoryPoint {
                timestamp: timestamp_ms,
                time_label: format_ts_label(timestamp_ms, false),
                download_bytes_sec: dl,
                upload_bytes_sec: ul,
                peak_download_bytes_sec: dl,
                peak_upload_bytes_sec: ul,
                downloaded_delta_bytes: inst_drx,
                uploaded_delta_bytes: inst_dtx,
                active_connections: proc_usage.active_connections,
            };

            let inst_ring = self
                .proc_history_by_instance
                .entry(inst_key.clone())
                .or_default();
            inst_ring.push_back(pt.clone());
            while inst_ring.len() > MAX_PROC_SAMPLES {
                inst_ring.pop_front();
            }

            let app_ring = self
                .proc_history_by_app
                .entry(app_key.clone())
                .or_default();
            app_ring.push_back(pt);
            while app_ring.len() > MAX_PROC_SAMPLES {
                app_ring.pop_front();
            }

            if proc_usage.is_measured {
                let entry = self
                    .app_totals
                    .entry(app_key.clone())
                    .or_insert_with(|| PersistedAppTotal {
                        application_key: app_key.clone(),
                        instance_key: inst_key.clone(),
                        pid: proc_usage.pid,
                        name: proc_usage.name.clone(),
                        executable_path: proc_usage.executable_path.clone(),
                        total_downloaded_bytes: 0,
                        total_uploaded_bytes: 0,
                        peak_download_bytes_sec: 0,
                        peak_upload_bytes_sec: 0,
                        is_measured: true,
                        last_seen_ms: timestamp_ms,
                        sessions_count: 1,
                    });

                if entry.instance_key != inst_key {
                    entry.instance_key = inst_key.clone();
                    entry.pid = proc_usage.pid;
                    entry.sessions_count = entry.sessions_count.saturating_add(1);
                }
                entry.total_downloaded_bytes = entry
                    .total_downloaded_bytes
                    .saturating_add(inst_drx)
                    .max(proc_usage.total_downloaded_bytes.unwrap_or(0));
                entry.total_uploaded_bytes = entry
                    .total_uploaded_bytes
                    .saturating_add(inst_dtx)
                    .max(proc_usage.total_uploaded_bytes.unwrap_or(0));
                entry.peak_download_bytes_sec = entry.peak_download_bytes_sec.max(dl);
                entry.peak_upload_bytes_sec = entry.peak_upload_bytes_sec.max(ul);
                entry.last_seen_ms = timestamp_ms;
                if entry.executable_path.is_none() {
                    entry.executable_path = proc_usage.executable_path.clone();
                }

                Self::upsert_app_bucket(
                    &mut self.app_buckets_1m,
                    bucket_1m_ts,
                    &app_key,
                    &inst_key,
                    proc_usage,
                    dl,
                    ul,
                    inst_drx,
                    inst_dtx,
                    MAX_APP_1M_BUCKETS,
                    timestamp_ms.saturating_sub(24 * 3600 * 1000),
                );
                Self::upsert_app_bucket(
                    &mut self.app_buckets_1h,
                    bucket_1h_ts,
                    &app_key,
                    &inst_key,
                    proc_usage,
                    dl,
                    ul,
                    inst_drx,
                    inst_dtx,
                    MAX_APP_1H_BUCKETS,
                    timestamp_ms.saturating_sub(30 * 24 * 3600 * 1000),
                );
            }
        }

        // Bound in-memory caches cleanly
        if self.proc_history_by_instance.len() > 256 {
            let cutoff = timestamp_ms.saturating_sub(30 * 60_000);
            let expired_keys: Vec<String> = self
                .proc_history_by_instance
                .iter()
                .filter(|(_, deque)| !deque.back().map(|pt| pt.timestamp >= cutoff).unwrap_or(false))
                .map(|(k, _)| k.clone())
                .collect();
            for k in expired_keys {
                self.proc_history_by_instance.remove(&k);
                self.last_instance_bytes.remove(&k);
            }
        }
        if self.proc_history_by_app.len() > 256 {
            let cutoff = timestamp_ms.saturating_sub(60 * 60_000);
            self.proc_history_by_app.retain(|_, deque| {
                deque.back().map(|pt| pt.timestamp >= cutoff).unwrap_or(false)
            });
        }
        if self.last_known_by_pid.len() > 512 {
            self.last_known_by_pid.clear();
        }
        if self.app_totals.len() > 500 {
            let cutoff = timestamp_ms.saturating_sub(30 * 24 * 3600 * 1000);
            self.app_totals.retain(|_, v| v.last_seen_ms >= cutoff);
        }

        self.dirty = true;
        if self.last_flush.elapsed() >= Duration::from_secs(DISK_FLUSH_INTERVAL_SECS) {
            self.flush_to_disk();
        }
    }

    pub fn record_interface_sample(
        &mut self,
        interface_name: &str,
        timestamp_ms: u64,
        download_speed: u64,
        upload_speed: u64,
        delta_rx: u64,
        delta_tx: u64,
        active_connections: usize,
    ) {
        let point = NetworkHistoryPoint {
            timestamp: timestamp_ms,
            time_label: format_ts_label(timestamp_ms, false),
            download_bytes_sec: download_speed,
            upload_bytes_sec: upload_speed,
            peak_download_bytes_sec: download_speed,
            peak_upload_bytes_sec: upload_speed,
            downloaded_delta_bytes: delta_rx,
            uploaded_delta_bytes: delta_tx,
            active_connections,
        };

        let ring = self
            .raw_by_iface
            .entry(interface_name.to_string())
            .or_default();
        ring.push_back(point);
        while ring.len() > MAX_RAW_SAMPLES {
            ring.pop_front();
        }

        let bucket_1m_ts = (timestamp_ms / 60_000) * 60_000;
        Self::upsert_bucket(
            &mut self.buckets_1m,
            bucket_1m_ts,
            interface_name,
            download_speed,
            upload_speed,
            delta_rx,
            delta_tx,
            active_connections,
            MAX_1M_BUCKETS,
            timestamp_ms.saturating_sub(24 * 3600 * 1000),
        );

        let bucket_15m_ts = (timestamp_ms / 900_000) * 900_000;
        Self::upsert_bucket(
            &mut self.buckets_15m,
            bucket_15m_ts,
            interface_name,
            download_speed,
            upload_speed,
            delta_rx,
            delta_tx,
            active_connections,
            MAX_15M_BUCKETS,
            timestamp_ms.saturating_sub(7 * 24 * 3600 * 1000),
        );
    }

    pub fn get_last_known_by_pid(&self, pid: u32) -> Option<ProcessNetworkUsage> {
        self.last_known_by_pid.get(&pid).cloned()
    }

    pub fn compute_period_totals(
        &self,
        interface_name: &str,
        now_ms: u64,
    ) -> HashMap<String, super::models::PeriodTrafficTotals> {
        let mut out = HashMap::new();
        for period in ["5m", "30m", "1h", "24h", "7d"] {
            let resp = self.query_history(period, interface_name, now_ms, &[]);
            out.insert(
                period.to_string(),
                super::models::PeriodTrafficTotals {
                    downloaded_bytes: resp.total_downloaded_bytes,
                    uploaded_bytes: resp.total_uploaded_bytes,
                },
            );
        }
        out
    }

    pub fn get_interface_history(
        &self,
        interface_name: &str,
        period: &str,
        now_ms: u64,
    ) -> Vec<NetworkHistoryPoint> {
        self.query_history(period, interface_name, now_ms, &[]).points
    }

    pub fn flush_to_disk(&mut self) {
        if !self.dirty {
            return;
        }
        let Some(path) = &self.storage_path else {
            return;
        };
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }

        let mut app_list: Vec<PersistedAppTotal> = self.app_totals.values().cloned().collect();
        app_list.sort_by(|a, b| {
            (b.total_downloaded_bytes + b.total_uploaded_bytes)
                .cmp(&(a.total_downloaded_bytes + a.total_uploaded_bytes))
        });
        app_list.truncate(250);

        let payload = PersistedStore {
            buckets_1m: self.buckets_1m.clone(),
            buckets_15m: self.buckets_15m.clone(),
            app_totals: app_list,
            app_buckets_1m: self.app_buckets_1m.clone(),
            app_buckets_1h: self.app_buckets_1h.clone(),
            connection_events: self.connection_events.iter().cloned().collect(),
        };

        if let Ok(json) = serde_json::to_string(&payload) {
            let tmp = path.with_extension("json.tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(&tmp, path);
            }
        }
        self.last_flush = Instant::now();
        self.dirty = false;
    }

    pub fn append_connection_events(&mut self, events: &[ConnectionEvent], now_ms: u64) {
        if events.is_empty() {
            return;
        }
        let cutoff = now_ms.saturating_sub(7 * 24 * 3600 * 1000);
        for ev in events {
            self.connection_events.push_back(ev.clone());
        }
        while let Some(front) = self.connection_events.front() {
            if front.timestamp_ms < cutoff || self.connection_events.len() > MAX_CONNECTION_EVENTS {
                self.connection_events.pop_front();
            } else {
                break;
            }
        }
        self.dirty = true;
    }

    #[allow(clippy::too_many_arguments)]
    pub fn query_connection_history(
        &self,
        period: &str,
        now_ms: u64,
        protocol: Option<&str>,
        event_type: Option<&str>,
        application: Option<&str>,
        remote_ip: Option<&str>,
        port: Option<u16>,
    ) -> ConnectionHistoryResponse {
        let cutoff = period_to_cutoff(period, now_ms);
        let proto_q = protocol
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_uppercase);
        let event_q = event_type
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_lowercase);
        let app_q = application
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase);
        let ip_q = remote_ip
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase);

        let mut filtered: Vec<ConnectionEvent> = self
            .connection_events
            .iter()
            .rev()
            .filter(|ev| ev.timestamp_ms >= cutoff)
            .filter(|ev| match &proto_q {
                Some(p) => ev.protocol.to_uppercase() == *p || ev.protocol.to_uppercase().starts_with(p),
                None => true,
            })
            .filter(|ev| match &event_q {
                Some(et) => ev.event_type.to_lowercase() == *et,
                None => true,
            })
            .filter(|ev| match &app_q {
                Some(aq) => {
                    ev.process_name.to_lowercase().contains(aq)
                        || ev
                            .executable_path
                            .as_deref()
                            .unwrap_or("")
                            .to_lowercase()
                            .contains(aq)
                        || ev.pid.map(|p| p.to_string() == *aq).unwrap_or(false)
                }
                None => true,
            })
            .filter(|ev| match &ip_q {
                Some(iq) => ev.remote_address.to_lowercase().contains(iq),
                None => true,
            })
            .filter(|ev| match port {
                Some(pt) => ev.local_port == pt || ev.remote_port == Some(pt),
                None => true,
            })
            .cloned()
            .collect();

        let total_events = filtered.len();
        filtered.truncate(500);

        ConnectionHistoryResponse {
            period: period.to_string(),
            total_events,
            events: filtered,
            history_disclaimer: "Events reflect differential transitions observed between polling snapshots (up to 2,500 retained entries across 7 days) and do not constitute a complete kernel socket audit.".to_string(),
        }
    }

    pub fn get_all_connection_events(&self, now_ms: u64) -> Vec<ConnectionEvent> {
        let cutoff = period_to_cutoff("30d", now_ms);
        self.connection_events
            .iter()
            .filter(|ev| ev.timestamp_ms >= cutoff)
            .cloned()
            .collect()
    }

    pub fn related_events_for_connection(&self, conn_id: &str, pid: Option<u32>, remote_ip: &str, local_port: u16) -> Vec<ConnectionEvent> {
        let mut out: Vec<ConnectionEvent> = self
            .connection_events
            .iter()
            .rev()
            .filter(|ev| {
                ev.connection_id == conn_id
                    || (ev.pid == pid && ev.local_port == local_port && ev.remote_address == remote_ip)
            })
            .take(25)
            .cloned()
            .collect();
        out.sort_by(|a, b| b.timestamp_ms.cmp(&a.timestamp_ms));
        out
    }

    pub fn get_process_history(&self, pid: u32, instance_key: Option<&str>) -> Vec<NetworkHistoryPoint> {
        if let Some(ik) = instance_key {
            if let Some(deque) = self.proc_history_by_instance.get(ik) {
                return deque.iter().cloned().collect();
            }
        }
        if let Some(last) = self.last_known_by_pid.get(&pid) {
            if let Some(deque) = self.proc_history_by_instance.get(&last.identity.instance_key) {
                return deque.iter().cloned().collect();
            }
            if let Some(deque) = self.proc_history_by_app.get(&last.identity.application_key) {
                return deque.iter().cloned().collect();
            }
        }
        Vec::new()
    }

    pub fn query_process_history(
        &self,
        period: &str,
        pid: Option<u32>,
        application_key: Option<&str>,
        now_ms: u64,
    ) -> ProcessNetworkHistory {
        let resolved_app_key = application_key
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or_else(|| {
                pid.and_then(|p| self.last_known_by_pid.get(&p))
                    .map(|u| u.identity.application_key.clone())
            })
            .or_else(|| {
                pid.and_then(|p| {
                    self.app_totals
                        .values()
                        .find(|a| a.pid == p)
                        .map(|a| a.application_key.clone())
                })
            })
            .unwrap_or_else(|| {
                pid.map(|p| format!("pid:{}", p))
                    .unwrap_or_else(|| "unknown".to_string())
            });

        let last_proc = pid.and_then(|p| self.last_known_by_pid.get(&p));
        let stored_app = self.app_totals.get(&resolved_app_key);

        let cutoff = period_to_cutoff(period, now_ms);
        let mut points: Vec<NetworkHistoryPoint> = match period {
            "24h" => self
                .app_buckets_1m
                .iter()
                .filter(|b| b.application_key == resolved_app_key && b.bucket_ts_ms >= cutoff)
                .map(|b| NetworkHistoryPoint {
                    timestamp: b.bucket_ts_ms,
                    time_label: format_ts_label(b.bucket_ts_ms, false),
                    download_bytes_sec: b.sum_dl_speed / b.sample_count.max(1),
                    upload_bytes_sec: b.sum_ul_speed / b.sample_count.max(1),
                    peak_download_bytes_sec: b.peak_dl_speed,
                    peak_upload_bytes_sec: b.peak_ul_speed,
                    downloaded_delta_bytes: b.total_dl_bytes,
                    uploaded_delta_bytes: b.total_ul_bytes,
                    active_connections: 0,
                })
                .collect(),
            "7d" | "30d" => self
                .app_buckets_1h
                .iter()
                .filter(|b| b.application_key == resolved_app_key && b.bucket_ts_ms >= cutoff)
                .map(|b| NetworkHistoryPoint {
                    timestamp: b.bucket_ts_ms,
                    time_label: format_ts_label(b.bucket_ts_ms, true),
                    download_bytes_sec: b.sum_dl_speed / b.sample_count.max(1),
                    upload_bytes_sec: b.sum_ul_speed / b.sample_count.max(1),
                    peak_download_bytes_sec: b.peak_dl_speed,
                    peak_upload_bytes_sec: b.peak_ul_speed,
                    downloaded_delta_bytes: b.total_dl_bytes,
                    uploaded_delta_bytes: b.total_ul_bytes,
                    active_connections: 0,
                })
                .collect(),
            _ => {
                let raw: Vec<NetworkHistoryPoint> = self
                    .proc_history_by_app
                    .get(&resolved_app_key)
                    .map(|ring| {
                        ring.iter()
                            .filter(|pt| pt.timestamp >= cutoff)
                            .cloned()
                            .collect()
                    })
                    .unwrap_or_default();
                if raw.len() > 240 {
                    downsample_points(&raw, 180)
                } else {
                    raw
                }
            }
        };

        // Fallback to live raw samples if hourly buckets have not accumulated yet
        if points.is_empty() && matches!(period, "24h" | "7d" | "30d") {
            if let Some(ring) = self.proc_history_by_app.get(&resolved_app_key) {
                points = ring.iter().cloned().collect();
            }
        }

        let mut total_dl = 0u64;
        let mut total_ul = 0u64;
        let mut peak_dl = 0u64;
        let mut peak_ul = 0u64;

        for p in &points {
            total_dl = total_dl.saturating_add(p.downloaded_delta_bytes);
            total_ul = total_ul.saturating_add(p.uploaded_delta_bytes);
            peak_dl = peak_dl.max(p.peak_download_bytes_sec.max(p.download_bytes_sec));
            peak_ul = peak_ul.max(p.peak_upload_bytes_sec.max(p.upload_bytes_sec));
        }

        if let Some(s) = stored_app {
            if total_dl == 0 {
                total_dl = s.total_downloaded_bytes;
            }
            if total_ul == 0 {
                total_ul = s.total_uploaded_bytes;
            }
            peak_dl = peak_dl.max(s.peak_download_bytes_sec);
            peak_ul = peak_ul.max(s.peak_upload_bytes_sec);
        } else if let Some(lp) = last_proc {
            total_dl = total_dl.max(lp.total_downloaded_bytes.unwrap_or(0));
            total_ul = total_ul.max(lp.total_uploaded_bytes.unwrap_or(0));
        }

        ProcessNetworkHistory {
            application_key: resolved_app_key,
            pid: pid.or_else(|| stored_app.map(|s| s.pid)),
            instance_key: last_proc
                .map(|p| p.identity.instance_key.clone())
                .or_else(|| stored_app.map(|s| s.instance_key.clone())),
            name: last_proc
                .map(|p| p.name.clone())
                .or_else(|| stored_app.map(|s| s.name.clone()))
                .unwrap_or_else(|| "Unknown Application".to_string()),
            executable_path: last_proc
                .and_then(|p| p.executable_path.clone())
                .or_else(|| stored_app.and_then(|s| s.executable_path.clone())),
            period: period.to_string(),
            points,
            total_downloaded_bytes: total_dl,
            total_uploaded_bytes: total_ul,
            peak_download_bytes_sec: peak_dl,
            peak_upload_bytes_sec: peak_ul,
            sessions_count: stored_app.map(|s| s.sessions_count).unwrap_or(1),
            is_measured: last_proc
                .map(|p| p.is_measured)
                .or_else(|| stored_app.map(|s| s.is_measured))
                .unwrap_or(false),
        }
    }

    pub fn query_application_summary(
        &self,
        period: &str,
        limit: usize,
        now_ms: u64,
        live_processes: &[ProcessNetworkUsage],
        attribution_status: NetworkAttributionStatus,
    ) -> ApplicationNetworkSummary {
        let cap = limit.clamp(1, 50);
        let top_list = self.aggregate_apps_for_period(period, now_ms, live_processes);

        let mut top_download_apps = top_list.clone();
        top_download_apps.sort_by(|a, b| {
            b.total_downloaded_bytes
                .cmp(&a.total_downloaded_bytes)
                .then_with(|| b.peak_download_bytes_sec.cmp(&a.peak_download_bytes_sec))
        });
        top_download_apps.truncate(cap);

        let mut top_upload_apps = top_list.clone();
        top_upload_apps.sort_by(|a, b| {
            b.total_uploaded_bytes
                .cmp(&a.total_uploaded_bytes)
                .then_with(|| b.peak_upload_bytes_sec.cmp(&a.peak_upload_bytes_sec))
        });
        top_upload_apps.truncate(cap);

        let mut top_total_apps = top_list;
        top_total_apps.sort_by(|a, b| {
            (b.total_downloaded_bytes + b.total_uploaded_bytes)
                .cmp(&(a.total_downloaded_bytes + a.total_uploaded_bytes))
        });
        let top_consumer = top_total_apps.first().cloned();
        top_total_apps.truncate(cap);

        let active_applications_count = live_processes
            .iter()
            .filter(|p| {
                p.download_speed_bytes_sec.unwrap_or(0) > 0
                    || p.upload_speed_bytes_sec.unwrap_or(0) > 0
                    || p.active_connections > 0
            })
            .count();

        let measured_procs: Vec<&ProcessNetworkUsage> =
            live_processes.iter().filter(|p| p.is_measured).collect();
        let measured_applications_count = measured_procs.len();

        let (
            total_download_speed_bytes_sec,
            total_upload_speed_bytes_sec,
            total_downloaded_bytes,
            total_uploaded_bytes,
        ) = if attribution_status.per_process_bytes_supported {
            let dl_spd: u64 = measured_procs
                .iter()
                .map(|p| p.download_speed_bytes_sec.unwrap_or(0))
                .sum();
            let ul_spd: u64 = measured_procs
                .iter()
                .map(|p| p.upload_speed_bytes_sec.unwrap_or(0))
                .sum();
            let dl_tot: u64 = measured_procs
                .iter()
                .map(|p| p.total_downloaded_bytes.unwrap_or(0))
                .sum();
            let ul_tot: u64 = measured_procs
                .iter()
                .map(|p| p.total_uploaded_bytes.unwrap_or(0))
                .sum();
            (Some(dl_spd), Some(ul_spd), Some(dl_tot), Some(ul_tot))
        } else {
            (None, None, None, None)
        };

        let daily_usage = self.compute_window_summary("24h", now_ms, live_processes);
        let weekly_usage = self.compute_window_summary("7d", now_ms, live_processes);
        let monthly_usage = self.compute_window_summary("30d", now_ms, live_processes);

        ApplicationNetworkSummary {
            period: period.to_string(),
            active_applications_count,
            measured_applications_count,
            total_download_speed_bytes_sec,
            total_upload_speed_bytes_sec,
            total_downloaded_bytes,
            total_uploaded_bytes,
            top_consumer,
            top_download_apps,
            top_upload_apps,
            top_total_apps,
            daily_usage,
            weekly_usage,
            monthly_usage,
            attribution_status,
            timestamp: now_ms,
        }
    }

    fn compute_window_summary(
        &self,
        period: &str,
        now_ms: u64,
        live_processes: &[ProcessNetworkUsage],
    ) -> UsageWindowSummary {
        let items = self.aggregate_apps_for_period(period, now_ms, live_processes);
        let dl: u64 = items.iter().map(|i| i.total_downloaded_bytes).sum();
        let ul: u64 = items.iter().map(|i| i.total_uploaded_bytes).sum();
        UsageWindowSummary {
            downloaded_bytes: dl,
            uploaded_bytes: ul,
            total_bytes: dl.saturating_add(ul),
            measured_apps_count: items.len(),
        }
    }

    fn aggregate_apps_for_period(
        &self,
        period: &str,
        now_ms: u64,
        live_processes: &[ProcessNetworkUsage],
    ) -> Vec<ProcessHistorySummary> {
        let cutoff = period_to_cutoff(period, now_ms);
        let mut app_map: HashMap<String, ProcessHistorySummary> = HashMap::new();

        let source_buckets: &[PersistedAppBucket] = match period {
            "7d" | "30d" => &self.app_buckets_1h,
            _ => &self.app_buckets_1m,
        };

        for b in source_buckets {
            if b.bucket_ts_ms < cutoff {
                continue;
            }
            let entry = app_map
                .entry(b.application_key.clone())
                .or_insert_with(|| ProcessHistorySummary {
                    application_key: b.application_key.clone(),
                    instance_key: b
                        .instance_keys
                        .last()
                        .cloned()
                        .unwrap_or_else(|| format!("{}:0:{}", b.last_pid, b.application_key)),
                    pid: b.last_pid,
                    name: b.name.clone(),
                    executable_path: b.executable_path.clone(),
                    total_downloaded_bytes: 0,
                    total_uploaded_bytes: 0,
                    peak_download_bytes_sec: 0,
                    peak_upload_bytes_sec: 0,
                    last_seen_ms: b.bucket_ts_ms,
                    sessions_count: b.instance_keys.len().max(1),
                    is_measured: true,
                });
            entry.total_downloaded_bytes = entry
                .total_downloaded_bytes
                .saturating_add(b.total_dl_bytes);
            entry.total_uploaded_bytes =
                entry.total_uploaded_bytes.saturating_add(b.total_ul_bytes);
            entry.peak_download_bytes_sec = entry.peak_download_bytes_sec.max(b.peak_dl_speed);
            entry.peak_upload_bytes_sec = entry.peak_upload_bytes_sec.max(b.peak_ul_speed);
            if b.bucket_ts_ms >= entry.last_seen_ms {
                entry.last_seen_ms = b.bucket_ts_ms;
                entry.pid = b.last_pid;
            }
        }

        // Also include short-window raw samples / cumulative persisted totals when buckets haven't rolled up yet
        for a in self.app_totals.values() {
            if a.last_seen_ms >= cutoff && a.is_measured {
                let entry = app_map
                    .entry(a.application_key.clone())
                    .or_insert_with(|| ProcessHistorySummary {
                        application_key: a.application_key.clone(),
                        instance_key: a.instance_key.clone(),
                        pid: a.pid,
                        name: a.name.clone(),
                        executable_path: a.executable_path.clone(),
                        total_downloaded_bytes: a.total_downloaded_bytes,
                        total_uploaded_bytes: a.total_uploaded_bytes,
                        peak_download_bytes_sec: a.peak_download_bytes_sec,
                        peak_upload_bytes_sec: a.peak_upload_bytes_sec,
                        last_seen_ms: a.last_seen_ms,
                        sessions_count: a.sessions_count.max(1),
                        is_measured: true,
                    });
                entry.peak_download_bytes_sec =
                    entry.peak_download_bytes_sec.max(a.peak_download_bytes_sec);
                entry.peak_upload_bytes_sec =
                    entry.peak_upload_bytes_sec.max(a.peak_upload_bytes_sec);
                entry.sessions_count = entry.sessions_count.max(a.sessions_count.max(1));
                if matches!(period, "24h" | "7d" | "30d") {
                    entry.total_downloaded_bytes = entry
                        .total_downloaded_bytes
                        .max(a.total_downloaded_bytes);
                    entry.total_uploaded_bytes =
                        entry.total_uploaded_bytes.max(a.total_uploaded_bytes);
                }
            }
        }

        for p in live_processes {
            if p.is_measured {
                let key = if p.identity.application_key.is_empty() {
                    p.name.to_lowercase()
                } else {
                    p.identity.application_key.clone()
                };
                let entry = app_map
                    .entry(key.clone())
                    .or_insert_with(|| ProcessHistorySummary {
                        application_key: key,
                        instance_key: p.identity.instance_key.clone(),
                        pid: p.pid,
                        name: p.name.clone(),
                        executable_path: p.executable_path.clone(),
                        total_downloaded_bytes: p.total_downloaded_bytes.unwrap_or(0),
                        total_uploaded_bytes: p.total_uploaded_bytes.unwrap_or(0),
                        peak_download_bytes_sec: p.download_speed_bytes_sec.unwrap_or(0),
                        peak_upload_bytes_sec: p.upload_speed_bytes_sec.unwrap_or(0),
                        last_seen_ms: now_ms,
                        sessions_count: 1,
                        is_measured: true,
                    });
                entry.pid = p.pid;
                entry.total_downloaded_bytes = entry
                    .total_downloaded_bytes
                    .max(p.total_downloaded_bytes.unwrap_or(0));
                entry.total_uploaded_bytes = entry
                    .total_uploaded_bytes
                    .max(p.total_uploaded_bytes.unwrap_or(0));
                entry.peak_download_bytes_sec = entry
                    .peak_download_bytes_sec
                    .max(p.download_speed_bytes_sec.unwrap_or(0));
                entry.peak_upload_bytes_sec = entry
                    .peak_upload_bytes_sec
                    .max(p.upload_speed_bytes_sec.unwrap_or(0));
            }
        }

        let mut list: Vec<ProcessHistorySummary> = app_map.into_values().collect();
        list.sort_by(|a, b| {
            (b.total_downloaded_bytes + b.total_uploaded_bytes)
                .cmp(&(a.total_downloaded_bytes + a.total_uploaded_bytes))
        });
        list
    }

    pub fn query_history(
        &self,
        period: &str,
        interface_name: &str,
        now_ms: u64,
        live_processes: &[ProcessNetworkUsage],
    ) -> NetworkHistoryResponse {
        let cutoff = period_to_cutoff(period, now_ms);

        let mut points: Vec<NetworkHistoryPoint> = match period {
            "24h" => self
                .buckets_1m
                .iter()
                .filter(|b| b.interface_name == interface_name && b.bucket_ts_ms >= cutoff)
                .map(|b| NetworkHistoryPoint {
                    timestamp: b.bucket_ts_ms,
                    time_label: format_ts_label(b.bucket_ts_ms, false),
                    download_bytes_sec: b.sum_dl_speed / b.sample_count.max(1),
                    upload_bytes_sec: b.sum_ul_speed / b.sample_count.max(1),
                    peak_download_bytes_sec: b.peak_dl_speed,
                    peak_upload_bytes_sec: b.peak_ul_speed,
                    downloaded_delta_bytes: b.total_dl_bytes,
                    uploaded_delta_bytes: b.total_ul_bytes,
                    active_connections: b.last_connections,
                })
                .collect(),
            "7d" | "30d" => self
                .buckets_15m
                .iter()
                .filter(|b| b.interface_name == interface_name && b.bucket_ts_ms >= cutoff)
                .map(|b| NetworkHistoryPoint {
                    timestamp: b.bucket_ts_ms,
                    time_label: format_ts_label(b.bucket_ts_ms, true),
                    download_bytes_sec: b.sum_dl_speed / b.sample_count.max(1),
                    upload_bytes_sec: b.sum_ul_speed / b.sample_count.max(1),
                    peak_download_bytes_sec: b.peak_dl_speed,
                    peak_upload_bytes_sec: b.peak_ul_speed,
                    downloaded_delta_bytes: b.total_dl_bytes,
                    uploaded_delta_bytes: b.total_ul_bytes,
                    active_connections: b.last_connections,
                })
                .collect(),
            _ => {
                let raw: Vec<NetworkHistoryPoint> = self
                    .raw_by_iface
                    .get(interface_name)
                    .map(|ring| {
                        ring.iter()
                            .filter(|p| p.timestamp >= cutoff)
                            .cloned()
                            .collect()
                    })
                    .unwrap_or_default();

                if raw.len() > 240 {
                    downsample_points(&raw, 180)
                } else {
                    raw
                }
            }
        };

        if points.is_empty() && matches!(period, "24h" | "7d" | "30d") {
            if let Some(ring) = self.raw_by_iface.get(interface_name) {
                points = ring.iter().cloned().collect();
            }
        }

        let mut peak_dl = 0u64;
        let mut peak_ul = 0u64;
        let mut total_dl = 0u64;
        let mut total_ul = 0u64;

        for p in &points {
            peak_dl = peak_dl.max(p.peak_download_bytes_sec.max(p.download_bytes_sec));
            peak_ul = peak_ul.max(p.peak_upload_bytes_sec.max(p.upload_bytes_sec));
            total_dl = total_dl.saturating_add(p.downloaded_delta_bytes);
            total_ul = total_ul.saturating_add(p.uploaded_delta_bytes);
        }

        let mut top_applications = self.aggregate_apps_for_period(period, now_ms, live_processes);
        top_applications.truncate(15);

        NetworkHistoryResponse {
            period: period.to_string(),
            interface_name: interface_name.to_string(),
            points,
            peak_download_bytes_sec: peak_dl,
            peak_upload_bytes_sec: peak_ul,
            total_downloaded_bytes: total_dl,
            total_uploaded_bytes: total_ul,
            top_applications,
        }
    }

    pub fn query_window_points(
        &self,
        start_ms: u64,
        end_ms: u64,
        interface_name: &str,
    ) -> Vec<NetworkHistoryPoint> {
        let span = end_ms.saturating_sub(start_ms);
        let mut points: Vec<NetworkHistoryPoint> = if span <= 65 * 60 * 1000 {
            let raw: Vec<NetworkHistoryPoint> = self
                .raw_by_iface
                .get(interface_name)
                .map(|ring| {
                    ring.iter()
                        .filter(|p| p.timestamp >= start_ms && p.timestamp <= end_ms)
                        .cloned()
                        .collect()
                })
                .unwrap_or_default();
            if raw.is_empty() {
                self.buckets_1m
                    .iter()
                    .filter(|b| {
                        b.interface_name == interface_name
                            && b.bucket_ts_ms >= start_ms
                            && b.bucket_ts_ms <= end_ms
                    })
                    .map(|b| NetworkHistoryPoint {
                        timestamp: b.bucket_ts_ms,
                        time_label: format_ts_label(b.bucket_ts_ms, false),
                        download_bytes_sec: b.sum_dl_speed / b.sample_count.max(1),
                        upload_bytes_sec: b.sum_ul_speed / b.sample_count.max(1),
                        peak_download_bytes_sec: b.peak_dl_speed,
                        peak_upload_bytes_sec: b.peak_ul_speed,
                        downloaded_delta_bytes: b.total_dl_bytes,
                        uploaded_delta_bytes: b.total_ul_bytes,
                        active_connections: b.last_connections,
                    })
                    .collect()
            } else if raw.len() > 240 {
                downsample_points(&raw, 180)
            } else {
                raw
            }
        } else if span <= 26 * 3600 * 1000 {
            self.buckets_1m
                .iter()
                .filter(|b| {
                    b.interface_name == interface_name
                        && b.bucket_ts_ms >= start_ms
                        && b.bucket_ts_ms <= end_ms
                })
                .map(|b| NetworkHistoryPoint {
                    timestamp: b.bucket_ts_ms,
                    time_label: format_ts_label(b.bucket_ts_ms, false),
                    download_bytes_sec: b.sum_dl_speed / b.sample_count.max(1),
                    upload_bytes_sec: b.sum_ul_speed / b.sample_count.max(1),
                    peak_download_bytes_sec: b.peak_dl_speed,
                    peak_upload_bytes_sec: b.peak_ul_speed,
                    downloaded_delta_bytes: b.total_dl_bytes,
                    uploaded_delta_bytes: b.total_ul_bytes,
                    active_connections: b.last_connections,
                })
                .collect()
        } else {
            self.buckets_15m
                .iter()
                .filter(|b| {
                    b.interface_name == interface_name
                        && b.bucket_ts_ms >= start_ms
                        && b.bucket_ts_ms <= end_ms
                })
                .map(|b| NetworkHistoryPoint {
                    timestamp: b.bucket_ts_ms,
                    time_label: format_ts_label(b.bucket_ts_ms, true),
                    download_bytes_sec: b.sum_dl_speed / b.sample_count.max(1),
                    upload_bytes_sec: b.sum_ul_speed / b.sample_count.max(1),
                    peak_download_bytes_sec: b.peak_dl_speed,
                    peak_upload_bytes_sec: b.peak_ul_speed,
                    downloaded_delta_bytes: b.total_dl_bytes,
                    uploaded_delta_bytes: b.total_ul_bytes,
                    active_connections: b.last_connections,
                })
                .collect()
        };

        if points.is_empty() && span > 65 * 60 * 1000 {
            if let Some(ring) = self.raw_by_iface.get(interface_name) {
                points = ring
                    .iter()
                    .filter(|p| p.timestamp >= start_ms && p.timestamp <= end_ms)
                    .cloned()
                    .collect();
            }
        }
        points
    }

    pub fn query_apps_window(
        &self,
        start_ms: u64,
        end_ms: u64,
        live_processes: &[ProcessNetworkUsage],
    ) -> Vec<ProcessHistorySummary> {
        let span = end_ms.saturating_sub(start_ms);
        let source: &[PersistedAppBucket] = if span > 48 * 3600 * 1000 {
            &self.app_buckets_1h
        } else {
            &self.app_buckets_1m
        };
        let mut map: HashMap<String, ProcessHistorySummary> = HashMap::new();
        for b in source {
            if b.bucket_ts_ms < start_ms || b.bucket_ts_ms > end_ms {
                continue;
            }
            let entry = map
                .entry(b.application_key.clone())
                .or_insert_with(|| ProcessHistorySummary {
                    application_key: b.application_key.clone(),
                    instance_key: b
                        .instance_keys
                        .last()
                        .cloned()
                        .unwrap_or_else(|| format!("{}:0:{}", b.last_pid, b.application_key)),
                    pid: b.last_pid,
                    name: b.name.clone(),
                    executable_path: b.executable_path.clone(),
                    total_downloaded_bytes: 0,
                    total_uploaded_bytes: 0,
                    peak_download_bytes_sec: 0,
                    peak_upload_bytes_sec: 0,
                    last_seen_ms: b.bucket_ts_ms,
                    sessions_count: b.instance_keys.len().max(1),
                    is_measured: true,
                });
            entry.total_downloaded_bytes = entry.total_downloaded_bytes.saturating_add(b.total_dl_bytes);
            entry.total_uploaded_bytes = entry.total_uploaded_bytes.saturating_add(b.total_ul_bytes);
            entry.peak_download_bytes_sec = entry.peak_download_bytes_sec.max(b.peak_dl_speed);
            entry.peak_upload_bytes_sec = entry.peak_upload_bytes_sec.max(b.peak_ul_speed);
            if b.bucket_ts_ms >= entry.last_seen_ms {
                entry.last_seen_ms = b.bucket_ts_ms;
                entry.pid = b.last_pid;
            }
        }
        for p in live_processes {
            if !p.is_measured {
                continue;
            }
            let key = if p.identity.application_key.is_empty() {
                p.name.to_lowercase()
            } else {
                p.identity.application_key.clone()
            };
            if let Some(entry) = map.get_mut(&key) {
                entry.pid = p.pid;
                entry.peak_download_bytes_sec = entry
                    .peak_download_bytes_sec
                    .max(p.download_speed_bytes_sec.unwrap_or(0));
                entry.peak_upload_bytes_sec = entry
                    .peak_upload_bytes_sec
                    .max(p.upload_speed_bytes_sec.unwrap_or(0));
            }
        }
        let mut out: Vec<ProcessHistorySummary> = map.into_values().collect();
        out.sort_by(|a, b| {
            (b.total_downloaded_bytes + b.total_uploaded_bytes)
                .cmp(&(a.total_downloaded_bytes + a.total_uploaded_bytes))
        });
        out
    }

    fn upsert_bucket(
        buckets: &mut Vec<PersistedBucket>,
        bucket_ts_ms: u64,
        interface_name: &str,
        dl_speed: u64,
        ul_speed: u64,
        delta_rx: u64,
        delta_tx: u64,
        active_connections: usize,
        max_len: usize,
        cutoff_ms: u64,
    ) {
        if let Some(existing) = buckets
            .iter_mut()
            .rev()
            .take(16)
            .find(|b| b.bucket_ts_ms == bucket_ts_ms && b.interface_name == interface_name)
        {
            existing.sample_count += 1;
            existing.sum_dl_speed = existing.sum_dl_speed.saturating_add(dl_speed);
            existing.sum_ul_speed = existing.sum_ul_speed.saturating_add(ul_speed);
            existing.peak_dl_speed = existing.peak_dl_speed.max(dl_speed);
            existing.peak_ul_speed = existing.peak_ul_speed.max(ul_speed);
            existing.total_dl_bytes = existing.total_dl_bytes.saturating_add(delta_rx);
            existing.total_ul_bytes = existing.total_ul_bytes.saturating_add(delta_tx);
            existing.last_connections = active_connections;
        } else {
            buckets.push(PersistedBucket {
                bucket_ts_ms,
                interface_name: interface_name.to_string(),
                sample_count: 1,
                sum_dl_speed: dl_speed,
                sum_ul_speed: ul_speed,
                peak_dl_speed: dl_speed,
                peak_ul_speed: ul_speed,
                total_dl_bytes: delta_rx,
                total_ul_bytes: delta_tx,
                last_connections: active_connections,
            });
            buckets.retain(|b| b.bucket_ts_ms >= cutoff_ms);
            if buckets.len() > max_len * 4 {
                let drain = buckets.len() - max_len * 4;
                buckets.drain(0..drain);
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn upsert_app_bucket(
        buckets: &mut Vec<PersistedAppBucket>,
        bucket_ts_ms: u64,
        application_key: &str,
        instance_key: &str,
        proc_usage: &ProcessNetworkUsage,
        dl_speed: u64,
        ul_speed: u64,
        delta_rx: u64,
        delta_tx: u64,
        max_len: usize,
        cutoff_ms: u64,
    ) {
        if let Some(existing) = buckets
            .iter_mut()
            .rev()
            .take(64)
            .find(|b| b.bucket_ts_ms == bucket_ts_ms && b.application_key == application_key)
        {
            existing.sample_count += 1;
            existing.last_pid = proc_usage.pid;
            existing.sum_dl_speed = existing.sum_dl_speed.saturating_add(dl_speed);
            existing.sum_ul_speed = existing.sum_ul_speed.saturating_add(ul_speed);
            existing.peak_dl_speed = existing.peak_dl_speed.max(dl_speed);
            existing.peak_ul_speed = existing.peak_ul_speed.max(ul_speed);
            existing.total_dl_bytes = existing.total_dl_bytes.saturating_add(delta_rx);
            existing.total_ul_bytes = existing.total_ul_bytes.saturating_add(delta_tx);
            if !existing.instance_keys.iter().any(|k| k == instance_key) {
                if existing.instance_keys.len() < 16 {
                    existing.instance_keys.push(instance_key.to_string());
                }
            }
        } else {
            buckets.push(PersistedAppBucket {
                bucket_ts_ms,
                application_key: application_key.to_string(),
                name: proc_usage.name.clone(),
                executable_path: proc_usage.executable_path.clone(),
                last_pid: proc_usage.pid,
                sample_count: 1,
                sum_dl_speed: dl_speed,
                sum_ul_speed: ul_speed,
                peak_dl_speed: dl_speed,
                peak_ul_speed: ul_speed,
                total_dl_bytes: delta_rx,
                total_ul_bytes: delta_tx,
                instance_keys: vec![instance_key.to_string()],
            });
            buckets.retain(|b| b.bucket_ts_ms >= cutoff_ms);
            if buckets.len() > max_len {
                let drain = buckets.len() - max_len;
                buckets.drain(0..drain);
            }
        }
    }
}

fn period_to_cutoff(period: &str, now_ms: u64) -> u64 {
    match period {
        "1m" => now_ms.saturating_sub(60_000),
        "5m" => now_ms.saturating_sub(5 * 60_000),
        "15m" => now_ms.saturating_sub(15 * 60_000),
        "30m" => now_ms.saturating_sub(30 * 60_000),
        "1h" => now_ms.saturating_sub(60 * 60_000),
        "24h" => now_ms.saturating_sub(24 * 3600 * 1000),
        "7d" => now_ms.saturating_sub(7 * 24 * 3600 * 1000),
        "30d" => now_ms.saturating_sub(30 * 24 * 3600 * 1000),
        _ => now_ms.saturating_sub(5 * 60_000),
    }
}

pub fn collect_unique_remote_endpoints<'a>(
    connections: impl Iterator<Item = &'a super::models::NetworkConnection>,
) -> (Vec<String>, Vec<u16>) {
    let mut addrs = HashSet::new();
    let mut ports = HashSet::new();
    for c in connections {
        if c.remote_address != "*"
            && c.remote_address != "0.0.0.0"
            && c.remote_address != "::"
            && !c.remote_address.is_empty()
        {
            addrs.insert(c.remote_address.clone());
        }
        if let Some(p) = c.remote_port {
            if p > 0 {
                ports.insert(p);
            }
        }
    }
    let mut addr_list: Vec<String> = addrs.into_iter().collect();
    addr_list.sort();
    addr_list.truncate(50);
    let mut port_list: Vec<u16> = ports.into_iter().collect();
    port_list.sort_unstable();
    port_list.truncate(50);
    (addr_list, port_list)
}

fn downsample_points(points: &[NetworkHistoryPoint], target: usize) -> Vec<NetworkHistoryPoint> {
    if points.len() <= target || target == 0 {
        return points.to_vec();
    }
    let chunk_size = (points.len() as f64 / target as f64).ceil() as usize;
    points
        .chunks(chunk_size.max(1))
        .map(|chunk| {
            let count = chunk.len() as u64;
            let last = chunk.last().unwrap();
            let sum_dl: u64 = chunk.iter().map(|p| p.download_bytes_sec).sum();
            let sum_ul: u64 = chunk.iter().map(|p| p.upload_bytes_sec).sum();
            let peak_dl = chunk.iter().map(|p| p.peak_download_bytes_sec).max().unwrap_or(0);
            let peak_ul = chunk.iter().map(|p| p.peak_upload_bytes_sec).max().unwrap_or(0);
            let delta_dl: u64 = chunk.iter().map(|p| p.downloaded_delta_bytes).sum();
            let delta_ul: u64 = chunk.iter().map(|p| p.uploaded_delta_bytes).sum();

            NetworkHistoryPoint {
                timestamp: last.timestamp,
                time_label: last.time_label.clone(),
                download_bytes_sec: sum_dl / count.max(1),
                upload_bytes_sec: sum_ul / count.max(1),
                peak_download_bytes_sec: peak_dl,
                peak_upload_bytes_sec: peak_ul,
                downloaded_delta_bytes: delta_dl,
                uploaded_delta_bytes: delta_ul,
                active_connections: last.active_connections,
            }
        })
        .collect()
}

fn format_ts_label(ts_ms: u64, include_day: bool) -> String {
    let secs = (ts_ms / 1000) as i64;
    if let Some(dt) = Local.timestamp_opt(secs, 0).single() {
        let dt: DateTime<Local> = dt;
        if include_day {
            dt.format("%m/%d %H:%M").to_string()
        } else {
            dt.format("%H:%M:%S").to_string()
        }
    } else {
        "00:00:00".to_string()
    }
}

fn resolve_history_path() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("APPDATA")
            .or_else(|| std::env::var_os("LOCALAPPDATA"))
            .map(|dir| PathBuf::from(dir).join("sysmon-pro").join("network_history.json"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
            .map(|dir| dir.join("sysmon-pro").join("network_history.json"))
    }
}
