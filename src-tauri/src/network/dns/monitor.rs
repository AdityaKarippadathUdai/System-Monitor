use super::analytics::{compute_domain_analytics, compute_domain_details, filter_transactions};
use super::correlation::DnsCorrelator;
use super::diagnostics::{build_passive_diagnostics, run_active_dns_tests};
use super::history::{export_transactions_to_file, DnsHistoryStore};
use super::models::{
    DnsCacheInfo, DnsDiagnosticItem, DnsDiagnosticsReport, DnsDomainAnalytics, DnsDomainDetails,
    DnsExportResult, DnsHistoryResponse, DnsMonitoringState, DnsMonitoringStatus,
    DnsObservationSource, DnsPerformanceMetrics, DnsPrivacySettings, DnsQueryFilter,
    DnsServerConfiguration, DnsStatistics, DnsStreamBatch, DnsTransaction, DnsTransactionDetails,
};
use super::parser::extract_dns_messages_from_frame;
use super::performance::{compute_performance, compute_statistics};
use super::servers::{collect_dns_server_configuration, collect_os_dns_cache};
use crate::models::NetworkInterface;
use crate::network::packet_monitor::capture::{
    run_capture_session, CaptureSessionParams, CaptureWorkerMessage, RawCapturedFrame,
};
use crate::network::packet_monitor::permissions::inspect_packet_capture_permissions;
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, SyncSender};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

const MAX_DNS_QUEUE: usize = 2048;

pub struct DnsMonitorManager {
    state: DnsMonitoringState,
    enabled: bool,
    sharing_packet_capture: bool,
    active_interface: Option<String>,
    capture_backend: String,
    started_at_ms: Option<u64>,
    total_observed: u64,
    dropped_frames: u64,
    last_error: Option<String>,
    correlator: DnsCorrelator,
    history: DnsHistoryStore,
    stop_flag: Option<Arc<AtomicBool>>,
    worker_handle: Option<JoinHandle<()>>,
    rx: Option<Receiver<CaptureWorkerMessage>>,
    tap_rx: Option<Receiver<RawCapturedFrame>>,
    known_dns_ports: Vec<u16>,
    active_diagnostic_results: Vec<DnsDiagnosticItem>,
    pending_stream_updates: Vec<DnsTransaction>,
    cached_server_config: Option<(Instant, DnsServerConfiguration)>,
    cached_cache_info: Option<(Instant, DnsCacheInfo)>,
}

impl DnsMonitorManager {
    pub fn new() -> Self {
        let perms = inspect_packet_capture_permissions();
        let history = DnsHistoryStore::new();
        let max_mem = history.max_in_memory_queries();
        let mut correlator = DnsCorrelator::new(max_mem);
        correlator.set_next_id_at_least(history.max_seen_id() + 1);

        Self {
            state: DnsMonitoringState::Disabled,
            enabled: false,
            sharing_packet_capture: false,
            active_interface: None,
            capture_backend: perms.backend,
            started_at_ms: None,
            total_observed: 0,
            dropped_frames: 0,
            last_error: None,
            correlator,
            history,
            stop_flag: None,
            worker_handle: None,
            rx: None,
            tap_rx: None,
            known_dns_ports: vec![53],
            active_diagnostic_results: Vec::new(),
            pending_stream_updates: Vec::new(),
            cached_server_config: None,
            cached_cache_info: None,
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    pub fn get_status(&mut self, interfaces: &[NetworkInterface]) -> DnsMonitoringStatus {
        let perms = inspect_packet_capture_permissions();
        if self.state == DnsMonitoringState::Disabled {
            self.capture_backend = perms.backend.clone();
        }
        let srv_cfg = self.get_server_configuration(interfaces);

        DnsMonitoringStatus {
            state: self.state,
            enabled: self.enabled,
            active_interface: self.active_interface.clone(),
            capture_backend: self.capture_backend.clone(),
            sharing_packet_capture: self.sharing_packet_capture,
            permission_available: perms.available,
            permission_explanation: perms.explanation,
            setup_instructions: perms.setup_instructions,
            encrypted_dns_warning: srv_cfg.encrypted_dns_note,
            total_observed: self.total_observed,
            retained_in_memory: self.correlator.len(),
            history_stored_count: self.history.stored_count(),
            dropped_frames: self.dropped_frames,
            last_error: self.last_error.clone(),
            started_at_ms: self.started_at_ms,
            privacy: self.history.privacy_settings(self.enabled),
        }
    }

    pub fn start_monitoring(
        &mut self,
        interface_name: Option<String>,
        host_ifaces: &[NetworkInterface],
        packet_capture_active: bool,
    ) -> Result<(DnsMonitoringStatus, Option<SyncSender<RawCapturedFrame>>), String> {
        if self.enabled && self.state == DnsMonitoringState::Running {
            return Ok((self.get_status(host_ifaces), None));
        }

        self.stop_monitoring_internal();

        let srv_cfg = self.get_server_configuration(host_ifaces);
        let mut ports = vec![53u16];
        for s in &srv_cfg.servers {
            if s.port != 0 && s.port != 853 && s.port != 443 && !ports.contains(&s.port) {
                ports.push(s.port);
            }
        }
        self.known_dns_ports = ports;

        // If Phase 4 PacketCaptureManager is already running, tap its frames directly without opening a duplicate socket
        if packet_capture_active {
            let (tap_tx, tap_rx) = mpsc::sync_channel::<RawCapturedFrame>(MAX_DNS_QUEUE);
            self.tap_rx = Some(tap_rx);
            self.sharing_packet_capture = true;
            self.enabled = true;
            self.state = DnsMonitoringState::Running;
            self.started_at_ms = Some(now_ms());
            self.last_error = None;
            self.capture_backend = "Shared Phase 4 Packet Capture Stream".to_string();
            return Ok((self.get_status(host_ifaces), Some(tap_tx)));
        }

        let perms = inspect_packet_capture_permissions();
        if !perms.available {
            self.enabled = false;
            self.state = match perms.status {
                crate::network::packet_monitor::models::PacketCaptureState::PermissionRequired => {
                    DnsMonitoringState::PermissionRequired
                }
                crate::network::packet_monitor::models::PacketCaptureState::BackendMissing
                | crate::network::packet_monitor::models::PacketCaptureState::InterfaceUnavailable
                | crate::network::packet_monitor::models::PacketCaptureState::Unavailable => {
                    DnsMonitoringState::DriverUnavailable
                }
                _ => DnsMonitoringState::Failed,
            };
            self.last_error = Some(perms.explanation.clone());
            return Err(perms.explanation);
        }

        let target_iface = select_capture_interface(interface_name.as_deref(), host_ifaces)?;

        let (tx, rx) = mpsc::sync_channel::<CaptureWorkerMessage>(MAX_DNS_QUEUE);
        let stop_flag = Arc::new(AtomicBool::new(false));
        let worker_stop = stop_flag.clone();

        // Use BPF filter on libpcap/Npcap backends to minimize CPU overhead; AF_PACKET fallback omits kernel BPF cleanly
        let bpf_filter = if perms.bpf_filter_supported {
            Some("udp port 53 or tcp port 53".to_string())
        } else {
            None
        };

        let session_params = CaptureSessionParams {
            interface: target_iface.clone(),
            snaplen: 2048,
            buffer_size_kb: 4096,
            promiscuous: false,
            bpf_filter,
            duration_limit_secs: None,
        };

        let handle = std::thread::Builder::new()
            .name("sysmon-dns-capture".to_string())
            .spawn(move || {
                run_capture_session(session_params, worker_stop, tx);
            })
            .map_err(|e| {
                self.state = DnsMonitoringState::Failed;
                format!("Failed to spawn DNS capture worker: {}", e)
            })?;

        self.active_interface = Some(target_iface.name);
        self.sharing_packet_capture = false;
        self.enabled = true;
        self.state = DnsMonitoringState::Running;
        self.started_at_ms = Some(now_ms());
        self.last_error = None;
        self.capture_backend = perms.backend;
        self.stop_flag = Some(stop_flag);
        self.worker_handle = Some(handle);
        self.rx = Some(rx);

        Ok((self.get_status(host_ifaces), None))
    }

    pub fn stop_monitoring(&mut self, host_ifaces: &[NetworkInterface]) -> DnsMonitoringStatus {
        self.stop_monitoring_internal();
        self.get_status(host_ifaces)
    }

    fn stop_monitoring_internal(&mut self) {
        if let Some(flag) = self.stop_flag.take() {
            flag.store(true, Ordering::Relaxed);
        }
        if let Some(handle) = self.worker_handle.take() {
            let _ = handle.join();
        }
        self.rx = None;
        self.tap_rx = None;
        self.sharing_packet_capture = false;
        self.enabled = false;
        self.state = DnsMonitoringState::Disabled;
        self.history.flush_to_disk();
    }

    /// Re-attaches tap if Packet Capture starts while DNS monitoring is already active,
    /// or detaches cleanly.
    pub fn attach_shared_tap(&mut self) -> SyncSender<RawCapturedFrame> {
        if let Some(flag) = self.stop_flag.take() {
            flag.store(true, Ordering::Relaxed);
        }
        if let Some(handle) = self.worker_handle.take() {
            let _ = handle.join();
        }
        self.rx = None;
        let (tap_tx, tap_rx) = mpsc::sync_channel::<RawCapturedFrame>(MAX_DNS_QUEUE);
        self.tap_rx = Some(tap_rx);
        self.sharing_packet_capture = true;
        self.capture_backend = "Shared Phase 4 Packet Capture Stream".to_string();
        tap_tx
    }

    pub fn poll_and_drain(
        &mut self,
        interfaces: &[NetworkInterface],
    ) -> (Option<DnsStreamBatch>, Option<String>) {
        let now = now_ms();
        let mono_now = Instant::now();
        let mut emitted_err: Option<String> = None;

        // 1. Drain dedicated capture worker messages if active
        let mut raw_frames: Vec<RawCapturedFrame> = Vec::new();
        let mut stopped = false;

        if let Some(ref rx) = self.rx {
            while let Ok(msg) = rx.try_recv() {
                match msg {
                    CaptureWorkerMessage::Started { backend, .. } => {
                        self.capture_backend = backend;
                        self.state = DnsMonitoringState::Running;
                    }
                    CaptureWorkerMessage::Frame(frame) => {
                        if raw_frames.len() < 512 {
                            raw_frames.push(frame);
                        } else {
                            self.dropped_frames += 1;
                        }
                    }
                    CaptureWorkerMessage::BackendStats { .. } => {}
                    CaptureWorkerMessage::Error { code, message, .. } => {
                        self.last_error = Some(message.clone());
                        self.state = match code.as_str() {
                            "permission_required" => DnsMonitoringState::PermissionRequired,
                            "driver_unavailable" | "backend_missing" => DnsMonitoringState::DriverUnavailable,
                            _ => DnsMonitoringState::Failed,
                        };
                        self.enabled = false;
                        emitted_err = Some(message);
                    }
                    CaptureWorkerMessage::Stopped => {
                        stopped = true;
                    }
                }
            }
        }

        // 2. Drain shared packet tap frames if active
        if let Some(ref tap_rx) = self.tap_rx {
            while let Ok(frame) = tap_rx.try_recv() {
                if raw_frames.len() < 512 {
                    raw_frames.push(frame);
                } else {
                    self.dropped_frames += 1;
                }
            }
        }

        if stopped {
            self.stop_monitoring_internal();
        }

        for frame in raw_frames {
            let wall_ms = (frame.timestamp_us / 1000).max(now.saturating_sub(5_000));
            let extracted = extract_dns_messages_from_frame(
                frame.dlt,
                &frame.data,
                &self.known_dns_ports,
            );
            for msg in extracted {
                if let Some(tx) = self.correlator.process_wire_message(
                    msg,
                    wall_ms,
                    mono_now,
                    self.active_interface.clone(),
                    DnsObservationSource::PacketCapture,
                ) {
                    self.total_observed += 1;
                    self.history.upsert_transaction(&tx);
                    self.pending_stream_updates.push(tx);
                }
            }
        }

        // Sweep timed out pending queries
        let timed_out = self.correlator.sweep_timeouts(mono_now, now);
        for tx in timed_out {
            self.history.upsert_transaction(&tx);
            self.pending_stream_updates.push(tx);
        }

        self.history.prune_old(now);

        if self.pending_stream_updates.is_empty() && emitted_err.is_none() && !self.enabled {
            return (None, None);
        }

        if self.pending_stream_updates.is_empty() && emitted_err.is_none() {
            return (None, None);
        }

        let updated = std::mem::take(&mut self.pending_stream_updates);
        let stats = self.get_statistics(interfaces);
        let status = self.get_status(interfaces);

        (
            Some(DnsStreamBatch {
                transactions: updated,
                statistics: stats,
                status,
                timestamp_ms: now,
            }),
            emitted_err,
        )
    }

    pub fn get_queries(&self, filter: &DnsQueryFilter) -> Vec<DnsTransaction> {
        let now = now_ms();
        let all = self.combined_transactions();
        filter_transactions(&all, filter, now)
    }

    pub fn get_query_details(&self, id: u64) -> Option<DnsTransactionDetails> {
        if let Some(details) = self.correlator.get_details(id) {
            return Some(details);
        }
        // Fallback to persisted history summary if evicted from active correlator ring
        self.history
            .all_records()
            .into_iter()
            .find(|tx| tx.id == id)
            .map(|tx| DnsTransactionDetails {
                transaction: tx,
                query_message: None,
                response_message: None,
                correlation_note:
                    "Loaded from local retained DNS history; raw packet sections are retained only for in-memory session queries."
                        .to_string(),
                visibility_note:
                    "Local persisted summary record (no external storage).".to_string(),
            })
    }

    pub fn get_server_configuration(
        &mut self,
        interfaces: &[NetworkInterface],
    ) -> DnsServerConfiguration {
        if let Some((ts, ref cached)) = self.cached_server_config {
            if ts.elapsed().as_secs() < 5 {
                return cached.clone();
            }
        }
        let mut cfg = collect_dns_server_configuration(interfaces);
        // Enrich with last known diagnostic latency per server
        for srv in &mut cfg.servers {
            if let Some(diag) = self
                .active_diagnostic_results
                .iter()
                .find(|d| d.target.as_deref() == Some(&srv.address) && d.latency_ms.is_some())
            {
                srv.last_response_time_ms = diag.latency_ms;
                srv.is_reachable = Some(
                    diag.status == super::models::DnsDiagnosticStatus::Passed
                        || diag.status == super::models::DnsDiagnosticStatus::Warning,
                );
            }
        }
        self.cached_server_config = Some((Instant::now(), cfg.clone()));
        cfg
    }

    pub fn get_cache_information(&mut self) -> DnsCacheInfo {
        if let Some((ts, ref cached)) = self.cached_cache_info {
            if ts.elapsed().as_secs() < 5 {
                return cached.clone();
            }
        }
        let info = collect_os_dns_cache();
        self.cached_cache_info = Some((Instant::now(), info.clone()));
        info
    }

    pub fn get_statistics(&mut self, interfaces: &[NetworkInterface]) -> DnsStatistics {
        let srv_count = self.get_server_configuration(interfaces).servers.len();
        let cache = self.get_cache_information();
        let all = self.combined_transactions();
        compute_statistics(&all, srv_count, Some(&cache), now_ms())
    }

    pub fn get_domain_analytics(&self, window: &str) -> DnsDomainAnalytics {
        let all = self.combined_transactions();
        compute_domain_analytics(&all, window, now_ms())
    }

    pub fn get_domain_details(&self, domain: &str) -> DnsDomainDetails {
        let all = self.combined_transactions();
        compute_domain_details(&all, domain)
    }

    pub fn get_performance(
        &self,
        window: &str,
        dns_server: Option<&str>,
        query_type: Option<&str>,
    ) -> DnsPerformanceMetrics {
        let all = self.combined_transactions();
        compute_performance(&all, window, dns_server, query_type, now_ms())
    }

    pub fn get_history(&self, period: &str, limit: Option<usize>) -> DnsHistoryResponse {
        self.history.query_history(period, limit.unwrap_or(500))
    }

    pub fn set_retention_days(&mut self, days: u32) -> u32 {
        self.history.set_retention_days(days)
    }

    pub fn set_privacy_config(
        &mut self,
        persist_history: bool,
        retention_days: u32,
        max_in_memory_queries: Option<usize>,
    ) -> DnsPrivacySettings {
        self.history
            .set_privacy_config(persist_history, retention_days, max_in_memory_queries);
        self.correlator
            .set_max_records(self.history.max_in_memory_queries());
        self.history.privacy_settings(self.enabled)
    }

    pub fn clear_history(&mut self) {
        self.correlator.clear();
        self.history.clear();
        self.total_observed = 0;
    }

    pub fn export_history(&self, path: &str, format: &str) -> DnsExportResult {
        let all = self.combined_transactions();
        export_transactions_to_file(&all, path, format)
    }

    pub fn get_diagnostics(&mut self, interfaces: &[NetworkInterface]) -> DnsDiagnosticsReport {
        let cfg = self.get_server_configuration(interfaces);
        let mut report = build_passive_diagnostics(&cfg);
        if !self.active_diagnostic_results.is_empty() {
            report.active_tests = self.active_diagnostic_results.clone();
        }
        report
    }

    pub fn run_diagnostics(
        &mut self,
        target_server: Option<&str>,
        test_domain: Option<&str>,
        interfaces: &[NetworkInterface],
    ) -> Result<DnsDiagnosticsReport, String> {
        let cfg = self.get_server_configuration(interfaces);
        let active = run_active_dns_tests(target_server, test_domain, &cfg)?;
        self.active_diagnostic_results = active;
        self.cached_server_config = None;
        Ok(self.get_diagnostics(interfaces))
    }

    pub fn flush_history(&mut self) {
        self.history.flush_to_disk();
    }

    fn combined_transactions(&self) -> Vec<DnsTransaction> {
        let live = self.correlator.transactions();
        let mut seen_ids: HashSet<u64> = live.iter().map(|t| t.id).collect();
        let mut out = live;
        for hist in self.history.all_records() {
            if seen_ids.insert(hist.id) {
                out.push(hist);
            }
        }
        out
    }
}

fn select_capture_interface(
    requested: Option<&str>,
    host_ifaces: &[NetworkInterface],
) -> Result<NetworkInterface, String> {
    if let Some(name) = requested.map(|s| s.trim()).filter(|s| !s.is_empty() && *s != "all") {
        let iface = host_ifaces
            .iter()
            .find(|i| i.name == name)
            .cloned()
            .ok_or_else(|| format!("Selected interface '{}' does not exist.", name))?;
        if !iface.is_up {
            return Err(format!("Selected interface '{}' is currently DOWN.", name));
        }
        return Ok(iface);
    }

    host_ifaces
        .iter()
        .find(|i| i.is_up && i.r#type != "loopback" && i.r#type != "virtual" && i.ip4.is_some())
        .or_else(|| host_ifaces.iter().find(|i| i.is_up && i.r#type != "loopback"))
        .or_else(|| host_ifaces.iter().find(|i| i.is_up))
        .cloned()
        .ok_or_else(|| "No active network interface is available for DNS capture.".to_string())
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
