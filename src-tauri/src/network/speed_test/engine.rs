use super::download::run_streaming_download;
use super::history::SpeedTestHistoryStore;
use super::jitter::compute_jitter_metrics;
use super::latency::{
    compute_latency_statistics, is_valid_probe_target, measure_target, now_ms,
    probe_http_or_tcp_rtt,
};
use super::models::*;
use super::notifications::QualityNotificationTracker;
use super::packet_loss::{default_packet_loss_measurement, spawn_packet_loss_session};
use super::quality_score::compute_quality_score;
use super::scheduler::build_probe_targets;
use super::servers::{build_custom_server, probe_servers_and_select};
use super::stability::StabilityTracker;
use super::upload::run_streaming_upload;
use crate::models::NetworkInterface;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::time::Instant;

struct InnerState {
    history: SpeedTestHistoryStore,
    stability: StabilityTracker,
    notifications: QualityNotificationTracker,
    progress: SpeedTestProgress,
    selected_server_id: Option<String>,
    pending_notifications: Vec<QualityNotificationDispatch>,
}

pub struct SpeedTestEngine {
    inner: Arc<Mutex<InnerState>>,
    packet_loss_state: Arc<Mutex<PacketLossMeasurement>>,
    packet_loss_cancel: Arc<AtomicBool>,
    test_running: Arc<AtomicBool>,
    test_cancel: Arc<AtomicBool>,
}

impl SpeedTestEngine {
    pub fn new() -> Self {
        Self::with_store(SpeedTestHistoryStore::new())
    }

    pub fn with_store(history: SpeedTestHistoryStore) -> Self {
        let mut stability = StabilityTracker::new();
        stability.load_events(history.stability_events.iter().cloned().collect());
        let selected_server_id = history
            .servers
            .iter()
            .find(|s| s.enabled)
            .map(|s| s.id.clone());

        Self {
            inner: Arc::new(Mutex::new(InnerState {
                history,
                stability,
                notifications: QualityNotificationTracker::new(),
                progress: SpeedTestProgress {
                    run_id: String::new(),
                    stage: SpeedTestStage::Idle,
                    stage_label: "Idle — Not tested".to_string(),
                    percent_complete: 0.0,
                    server_name: None,
                    current_download_mbps: None,
                    current_upload_mbps: None,
                    current_latency_ms: None,
                    download_latency_ms: None,
                    upload_latency_ms: None,
                    bytes_downloaded: 0,
                    bytes_uploaded: 0,
                    elapsed_secs: 0.0,
                    is_running: false,
                    warning: None,
                },
                selected_server_id,
                pending_notifications: Vec::new(),
            })),
            packet_loss_state: Arc::new(Mutex::new(default_packet_loss_measurement())),
            packet_loss_cancel: Arc::new(AtomicBool::new(false)),
            test_running: Arc::new(AtomicBool::new(false)),
            test_cancel: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn get_dashboard(
        &self,
        interfaces: &[NetworkInterface],
        dns_servers: &[String],
        connection_status: &str,
        active_interface: &str,
        window: &str,
    ) -> NetworkQualityDashboard {
        let now = now_ms();
        let pkt_loss = self.packet_loss_state.lock().unwrap().clone();
        let guard = self.inner.lock().unwrap();
        let lat_samples: Vec<LatencyMeasurement> =
            guard.history.latency_series.iter().cloned().collect();
        let latency_stats = compute_latency_statistics(&lat_samples, window, None, now);
        let jitter = compute_jitter_metrics(&lat_samples, window, None, now);
        let stability = guard.stability.snapshot();
        let quality_score = compute_quality_score(
            guard.history.settings.enable_quality_score,
            latency_stats.current_ms.or(latency_stats.avg_ms),
            jitter.current_jitter_ms.or(jitter.avg_jitter_ms),
            pkt_loss.packet_loss_percent,
            stability.uptime_percent,
            &guard.history.settings.quality_weights,
            now,
        );
        let selected_host = guard
            .selected_server_id
            .as_deref()
            .and_then(|sid| guard.history.servers.iter().find(|s| s.id == sid))
            .map(|s| s.host.as_str());
        let active_targets = build_probe_targets(
            interfaces,
            dns_servers,
            selected_host,
            &guard.history.settings,
        );

        NetworkQualityDashboard {
            active_interface: active_interface.to_string(),
            connection_status: connection_status.to_string(),
            latest_speed_test: guard.history.speed_tests.front().cloned(),
            progress: guard.progress.clone(),
            latency_stats,
            jitter,
            packet_loss: pkt_loss,
            stability,
            quality_score,
            servers: guard.history.servers.clone(),
            selected_server_id: guard.selected_server_id.clone(),
            active_targets,
            settings: guard.history.settings.clone(),
            timestamp_ms: now,
        }
    }

    pub fn get_progress(&self) -> SpeedTestProgress {
        self.inner.lock().unwrap().progress.clone()
    }

    pub fn cancel_speed_test(&self) -> SpeedTestProgress {
        self.test_cancel.store(true, Ordering::SeqCst);
        let mut guard = self.inner.lock().unwrap();
        if guard.progress.is_running {
            guard.progress.stage = SpeedTestStage::Cancelled;
            guard.progress.stage_label = "Cancelling transfer...".to_string();
        }
        guard.progress.clone()
    }

    pub fn is_test_running(&self) -> bool {
        self.test_running.load(Ordering::SeqCst)
    }

    pub async fn refresh_servers(&self, timeout_ms: u64) -> Vec<SpeedTestServer> {
        let mut servers = {
            let guard = self.inner.lock().unwrap();
            guard.history.servers.clone()
        };
        let selected = probe_servers_and_select(&mut servers, timeout_ms, None, true).await;
        let mut guard = self.inner.lock().unwrap();
        guard.history.servers = servers.clone();
        if guard.selected_server_id.is_none() {
            guard.selected_server_id = selected.map(|s| s.id);
        }
        servers
    }

    pub fn add_custom_server(&self, input: NewSpeedTestServerInput) -> Result<Vec<SpeedTestServer>, String> {
        let server = build_custom_server(input)?;
        let mut guard = self.inner.lock().unwrap();
        guard.selected_server_id = Some(server.id.clone());
        guard.history.servers.push(server);
        guard.history.dirty = true;
        guard.history.flush();
        Ok(guard.history.servers.clone())
    }

    pub fn remove_custom_server(&self, server_id: &str) -> Result<Vec<SpeedTestServer>, String> {
        let mut guard = self.inner.lock().unwrap();
        let before = guard.history.servers.len();
        guard
            .history
            .servers
            .retain(|s| !(s.id == server_id && s.is_custom));
        if guard.history.servers.len() == before {
            return Err("Only user-created custom servers can be deleted.".to_string());
        }
        if guard.selected_server_id.as_deref() == Some(server_id) {
            guard.selected_server_id = guard.history.servers.iter().find(|s| s.enabled).map(|s| s.id.clone());
        }
        guard.history.dirty = true;
        guard.history.flush();
        Ok(guard.history.servers.clone())
    }

    pub fn select_server(&self, server_id: &str) -> Result<SpeedTestServer, String> {
        let mut guard = self.inner.lock().unwrap();
        let srv = guard
            .history
            .servers
            .iter_mut()
            .find(|s| s.id == server_id)
            .ok_or_else(|| format!("Speed test server '{}' not found.", server_id))?;
        srv.enabled = true;
        let out = srv.clone();
        guard.selected_server_id = Some(server_id.to_string());
        guard.history.dirty = true;
        guard.history.flush();
        Ok(out)
    }

    pub async fn run_speed_test(
        &self,
        config: SpeedTestConfig,
        active_interface: Option<String>,
    ) -> Result<SpeedTestResult, String> {
        if self
            .test_running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err("A speed test is already in progress. Wait or cancel the active run first.".to_string());
        }
        self.test_cancel.store(false, Ordering::SeqCst);

        struct ResetGuard(Arc<AtomicBool>);
        impl Drop for ResetGuard {
            fn drop(&mut self) {
                self.0.store(false, Ordering::SeqCst);
            }
        }
        let _active_guard = ResetGuard(self.test_running.clone());

        let run_id = format!("st-{}", now_ms());
        let overall_start = Instant::now();

        let (mut servers, preferred_id) = {
            let mut guard = self.inner.lock().unwrap();
            guard.progress = SpeedTestProgress {
                run_id: run_id.clone(),
                stage: SpeedTestStage::PreparingTest,
                stage_label: "Preparing test & probing endpoint...".to_string(),
                percent_complete: 5.0,
                server_name: None,
                current_download_mbps: None,
                current_upload_mbps: None,
                current_latency_ms: None,
                download_latency_ms: None,
                upload_latency_ms: None,
                bytes_downloaded: 0,
                bytes_uploaded: 0,
                elapsed_secs: 0.0,
                is_running: true,
                warning: None,
            };
            (
                guard.history.servers.clone(),
                config.server_id.clone().or_else(|| guard.selected_server_id.clone()),
            )
        };

        let server = probe_servers_and_select(
            &mut servers,
            4000,
            preferred_id.as_deref(),
            config.auto_select_server,
        )
        .await
        .ok_or_else(|| "No enabled speed test endpoint is configured.".to_string())?;

        {
            let mut guard = self.inner.lock().unwrap();
            guard.history.servers = servers;
            guard.selected_server_id = Some(server.id.clone());
            guard.progress.server_name = Some(server.name.clone());
        }

        // Check cancellation
        if self.test_cancel.load(Ordering::SeqCst) {
            return Ok(self.finish_cancelled(&run_id, &server, active_interface, config.probe_method, overall_start.elapsed().as_secs_f64()));
        }

        // Stage 2: Idle latency + jitter
        {
            let mut guard = self.inner.lock().unwrap();
            guard.progress.stage = SpeedTestStage::MeasuringIdleLatency;
            guard.progress.stage_label = format!("Measuring idle latency to {}...", server.host);
            guard.progress.percent_complete = 15.0;
        }

        let lat_samples_count = config.idle_latency_samples.clamp(2, 15);
        let mut idle_rtts: Vec<f64> = Vec::new();
        for _ in 0..lat_samples_count {
            if self.test_cancel.load(Ordering::SeqCst) {
                return Ok(self.finish_cancelled(&run_id, &server, active_interface, config.probe_method, overall_start.elapsed().as_secs_f64()));
            }
            if let Ok(parsed) = super::servers::validate_http_url(&server.latency_url) {
                let effective_method = if parsed.scheme == "http" && config.probe_method == LatencyMethod::Http {
                    LatencyMethod::Http
                } else {
                    config.probe_method
                };
                if let Ok(ms) = probe_http_or_tcp_rtt(
                    &parsed.host,
                    parsed.port,
                    Some(&server.latency_url),
                    effective_method,
                    3000,
                )
                .await
                {
                    idle_rtts.push(ms);
                    let mut guard = self.inner.lock().unwrap();
                    guard.progress.current_latency_ms = Some(ms);
                }
            }
            tokio::time::sleep(std::time::Duration::from_millis(80)).await;
        }

        let idle_latency_ms = if idle_rtts.is_empty() {
            None
        } else {
            Some(((idle_rtts.iter().sum::<f64>() / idle_rtts.len() as f64) * 100.0).round() / 100.0)
        };
        let idle_jitter_ms = if idle_rtts.len() >= 2 {
            let diffs: Vec<f64> = idle_rtts.windows(2).map(|w| (w[1] - w[0]).abs()).collect();
            Some(((diffs.iter().sum::<f64>() / diffs.len() as f64) * 100.0).round() / 100.0)
        } else {
            None
        };

        // Stage 3: Download test
        let mut notes: Vec<String> = Vec::new();
        let mut dl_mbps = None;
        let mut dl_latency = None;
        let mut dl_bytes = 0u64;
        let mut partial = false;
        let mut dl_error: Option<String> = None;

        if config.run_download {
            {
                let mut guard = self.inner.lock().unwrap();
                guard.progress.stage = SpeedTestStage::TestingDownload;
                guard.progress.stage_label = format!("Testing download from {}...", server.name);
                guard.progress.percent_complete = 35.0;
            }
            let inner_clone = self.inner.clone();
            match run_streaming_download(
                &server.download_url,
                config.download_duration_secs,
                config.max_transfer_bytes,
                config.timeout_secs,
                config.probe_method,
                &server.latency_url,
                self.test_cancel.clone(),
                |sample| {
                    let mut g = inner_clone.lock().unwrap();
                    g.progress.current_download_mbps = Some(sample.mbps);
                    g.progress.bytes_downloaded = sample.bytes;
                    g.progress.download_latency_ms = sample.loaded_latency_ms;
                    g.progress.elapsed_secs = overall_start.elapsed().as_secs_f64();
                    g.progress.percent_complete = 35.0 + ((sample.elapsed_secs / config.download_duration_secs.max(1) as f64).min(1.0) * 30.0);
                },
            )
            .await
            {
                Ok(out) => {
                    dl_mbps = out.mbps;
                    dl_latency = out.loaded_latency_ms;
                    dl_bytes = out.bytes_received;
                    partial |= out.partial;
                    notes.push(out.note);
                    if out.cancelled || self.test_cancel.load(Ordering::SeqCst) {
                        return Ok(self.finish_cancelled(&run_id, &server, active_interface, config.probe_method, overall_start.elapsed().as_secs_f64()));
                    }
                }
                Err(e) => {
                    dl_error = Some(e.clone());
                    notes.push(format!("Download failed: {}", e));
                }
            }
        }

        // Stage 4: Upload test
        let mut ul_mbps = None;
        let mut ul_latency = None;
        let mut ul_bytes = 0u64;
        let mut ul_error: Option<String> = None;

        if config.run_upload {
            if self.test_cancel.load(Ordering::SeqCst) {
                return Ok(self.finish_cancelled(&run_id, &server, active_interface, config.probe_method, overall_start.elapsed().as_secs_f64()));
            }
            {
                let mut guard = self.inner.lock().unwrap();
                guard.progress.stage = SpeedTestStage::TestingUpload;
                guard.progress.stage_label = format!("Testing upload to {}...", server.name);
                guard.progress.percent_complete = 70.0;
            }
            let inner_clone = self.inner.clone();
            match run_streaming_upload(
                &server.upload_url,
                config.upload_duration_secs,
                config.max_transfer_bytes,
                config.timeout_secs,
                config.probe_method,
                &server.latency_url,
                self.test_cancel.clone(),
                |sample| {
                    let mut g = inner_clone.lock().unwrap();
                    g.progress.current_upload_mbps = Some(sample.mbps);
                    g.progress.bytes_uploaded = sample.bytes;
                    g.progress.upload_latency_ms = sample.loaded_latency_ms;
                    g.progress.elapsed_secs = overall_start.elapsed().as_secs_f64();
                    g.progress.percent_complete = 70.0 + ((sample.elapsed_secs / config.upload_duration_secs.max(1) as f64).min(1.0) * 25.0);
                },
            )
            .await
            {
                Ok(out) => {
                    ul_mbps = out.mbps;
                    ul_latency = out.loaded_latency_ms;
                    ul_bytes = out.bytes_uploaded;
                    partial |= out.partial;
                    notes.push(out.note);
                    if out.cancelled || self.test_cancel.load(Ordering::SeqCst) {
                        return Ok(self.finish_cancelled(&run_id, &server, active_interface, config.probe_method, overall_start.elapsed().as_secs_f64()));
                    }
                }
                Err(e) => {
                    ul_error = Some(e.clone());
                    notes.push(format!("Upload failed: {}", e));
                }
            }
        }

        // Stage 5: Finalize
        let duration_secs = (overall_start.elapsed().as_secs_f64() * 100.0).round() / 100.0;
        let status = if dl_error.is_some() && ul_error.is_some() {
            SpeedTestStatus::Error
        } else if dl_error.is_some() || ul_error.is_some() || partial {
            SpeedTestStatus::PartialMeasurements
        } else {
            SpeedTestStatus::Completed
        };

        let combined_err = match (dl_error, ul_error) {
            (Some(de), Some(ue)) => Some(format!("Download: {} | Upload: {}", de, ue)),
            (Some(de), None) => Some(de),
            (None, Some(ue)) => Some(ue),
            (None, None) => None,
        };

        let pkt_loss_pct = self.packet_loss_state.lock().unwrap().packet_loss_percent;

        let result = SpeedTestResult {
            id: run_id.clone(),
            timestamp_ms: now_ms(),
            status,
            status_detail: match status {
                SpeedTestStatus::Completed => "Speed test completed cleanly.".to_string(),
                SpeedTestStatus::PartialMeasurements => "Completed with partial measurements; check notes.".to_string(),
                _ => combined_err.clone().unwrap_or_else(|| "Speed test failed.".to_string()),
            },
            server_id: server.id.clone(),
            server_name: server.name.clone(),
            server_provider: server.provider.clone(),
            server_region: server.region.clone(),
            interface_name: active_interface,
            probe_method: config.probe_method,
            download_mbps: dl_mbps,
            upload_mbps: ul_mbps,
            idle_latency_ms,
            download_latency_ms: dl_latency,
            upload_latency_ms: ul_latency,
            jitter_ms: idle_jitter_ms,
            packet_loss_percent: pkt_loss_pct,
            downloaded_bytes: dl_bytes,
            uploaded_bytes: ul_bytes,
            duration_secs,
            partial_measurement: status == SpeedTestStatus::PartialMeasurements,
            measurement_notes: notes,
            error: combined_err,
        };

        let mut guard = self.inner.lock().unwrap();
        guard.progress.stage = if status == SpeedTestStatus::Error {
            SpeedTestStage::Error
        } else {
            SpeedTestStage::Completed
        };
        guard.progress.stage_label = result.status_detail.clone();
        guard.progress.percent_complete = 100.0;
        guard.progress.is_running = false;
        guard.progress.current_download_mbps = dl_mbps;
        guard.progress.current_upload_mbps = ul_mbps;
        guard.progress.current_latency_ms = idle_latency_ms;
        guard.progress.download_latency_ms = dl_latency;
        guard.progress.upload_latency_ms = ul_latency;
        guard.progress.bytes_downloaded = dl_bytes;
        guard.progress.bytes_uploaded = ul_bytes;
        guard.progress.elapsed_secs = duration_secs;
        guard.history.push_speed_test(result.clone());
        guard.history.flush();

        Ok(result)
    }

    fn finish_cancelled(
        &self,
        run_id: &str,
        server: &SpeedTestServer,
        active_interface: Option<String>,
        probe_method: LatencyMethod,
        duration_secs: f64,
    ) -> SpeedTestResult {
        let res = SpeedTestResult {
            id: run_id.to_string(),
            timestamp_ms: now_ms(),
            status: SpeedTestStatus::Cancelled,
            status_detail: "Speed test cancelled by user.".to_string(),
            server_id: server.id.clone(),
            server_name: server.name.clone(),
            server_provider: server.provider.clone(),
            server_region: server.region.clone(),
            interface_name: active_interface,
            probe_method,
            download_mbps: None,
            upload_mbps: None,
            idle_latency_ms: None,
            download_latency_ms: None,
            upload_latency_ms: None,
            jitter_ms: None,
            packet_loss_percent: None,
            downloaded_bytes: 0,
            uploaded_bytes: 0,
            duration_secs: (duration_secs * 100.0).round() / 100.0,
            partial_measurement: false,
            measurement_notes: vec!["Cancelled immediately before completion.".to_string()],
            error: None,
        };
        let mut guard = self.inner.lock().unwrap();
        guard.progress.stage = SpeedTestStage::Cancelled;
        guard.progress.stage_label = "Cancelled".to_string();
        guard.progress.is_running = false;
        guard.progress.percent_complete = 0.0;
        guard.history.push_speed_test(res.clone());
        guard.history.flush();
        res
    }

    pub async fn run_probe_cycle(
        &self,
        interfaces: &[NetworkInterface],
        dns_servers: &[String],
    ) -> (Vec<LatencyMeasurement>, Vec<QualityNotificationDispatch>) {
        let (targets, timeout_ms, notif_cfg) = {
            let guard = self.inner.lock().unwrap();
            let sel_host = guard
                .selected_server_id
                .as_deref()
                .and_then(|sid| guard.history.servers.iter().find(|s| s.id == sid))
                .map(|s| s.host.as_str());
            let t = build_probe_targets(
                interfaces,
                dns_servers,
                sel_host,
                &guard.history.settings,
            );
            (
                t,
                guard.history.settings.probe_timeout_ms,
                guard.history.settings.notifications.clone(),
            )
        };

        let mut join_set = tokio::task::JoinSet::new();
        for t in targets {
            join_set.spawn(async move { measure_target(&t, timeout_ms).await });
        }
        let mut results = Vec::new();
        while let Some(res) = join_set.join_next().await {
            if let Ok(m) = res {
                results.push(m);
            }
        }

        let now = now_ms();
        let mut guard = self.inner.lock().unwrap();
        for m in &results {
            guard.history.push_latency(m.clone());
        }
        let stab_evt = guard.stability.record_probe_batch(&results, now);
        if let Some(ref evt) = stab_evt {
            guard.history.push_stability_event(evt.clone());
        }
        let mut notifs = Vec::new();
        if let Some(ref evt) = stab_evt {
            if evt.to_state == NetworkStabilityState::Offline && notif_cfg.notify_on_disconnection {
                if let Some(n) = guard.notifications.maybe_emit(
                    &notif_cfg,
                    "disconnection",
                    "critical",
                    "Internet Connectivity Interrupted".to_string(),
                    evt.detail.clone(),
                ) {
                    notifs.push(n);
                }
            } else if evt.to_state == NetworkStabilityState::Connected && notif_cfg.notify_on_recovery {
                if let Some(n) = guard.notifications.maybe_emit(
                    &notif_cfg,
                    "recovery",
                    "info",
                    "Network Connectivity Restored".to_string(),
                    evt.detail.clone(),
                ) {
                    notifs.push(n);
                }
            } else if evt.to_state == NetworkStabilityState::DnsDegraded && notif_cfg.notify_on_dns_failures {
                if let Some(n) = guard.notifications.maybe_emit(
                    &notif_cfg,
                    "dns_degraded",
                    "warning",
                    "DNS Resolver Reachability Degraded".to_string(),
                    evt.detail.clone(),
                ) {
                    notifs.push(n);
                }
            }
        }

        if let Some(high_lat) = results
            .iter()
            .filter_map(|r| r.rtt_ms.map(|ms| (r, ms)))
            .find(|(_, ms)| *ms >= notif_cfg.latency_threshold_ms)
        {
            if let Some(n) = guard.notifications.maybe_emit(
                &notif_cfg,
                "high_latency",
                "warning",
                format!("High Latency ({:.1} ms)", high_lat.1),
                format!("Probe to {} took {:.1} ms.", high_lat.0.target_label, high_lat.1),
            ) {
                notifs.push(n);
            }
        }

        let lat_slice: Vec<LatencyMeasurement> = guard.history.latency_series.iter().cloned().collect();
        let jit = compute_jitter_metrics(&lat_slice, "5m", None, now);
        if let Some(cur_jit) = jit.current_jitter_ms {
            if cur_jit >= notif_cfg.jitter_threshold_ms {
                if let Some(n) = guard.notifications.maybe_emit(
                    &notif_cfg,
                    "high_jitter",
                    "warning",
                    format!("High Jitter ({:.1} ms)", cur_jit),
                    format!("Measured consecutive probe jitter reached {:.1} ms.", cur_jit),
                ) {
                    notifs.push(n);
                }
            }
        }

        guard.history.prune(now);
        guard.history.flush();
        guard.pending_notifications.extend(notifs.clone());
        (results, notifs)
    }

    pub async fn measure_single_target(
        &self,
        host: String,
        port: Option<u16>,
        method: LatencyMethod,
        http_url: Option<String>,
    ) -> Result<LatencyMeasurement, String> {
        let clean = host.trim().to_string();
        if !is_valid_probe_target(&clean) {
            return Err("Invalid probe target host.".to_string());
        }
        let target = NetworkProbeTarget {
            id: format!("adhoc-{}", clean),
            label: format!("Ad-hoc ({})", clean),
            host: clean,
            port,
            http_url,
            kind: ProbeTargetKind::Custom,
            method,
            enabled: true,
        };
        let m = measure_target(&target, 2500).await;
        let mut guard = self.inner.lock().unwrap();
        guard.history.push_latency(m.clone());
        guard.history.flush();
        Ok(m)
    }

    pub fn get_latency_statistics(&self, window: &str, target_id: Option<&str>) -> LatencyStatistics {
        let guard = self.inner.lock().unwrap();
        let samples: Vec<LatencyMeasurement> = guard.history.latency_series.iter().cloned().collect();
        compute_latency_statistics(&samples, window, target_id, now_ms())
    }

    pub fn get_jitter_metrics(&self, window: &str, target_id: Option<&str>) -> JitterMeasurement {
        let guard = self.inner.lock().unwrap();
        let samples: Vec<LatencyMeasurement> = guard.history.latency_series.iter().cloned().collect();
        compute_jitter_metrics(&samples, window, target_id, now_ms())
    }

    pub fn start_packet_loss_monitor(&self, config: PacketLossSessionConfig) -> Result<PacketLossMeasurement, String> {
        spawn_packet_loss_session(
            config,
            self.packet_loss_state.clone(),
            self.packet_loss_cancel.clone(),
        )?;
        Ok(self.packet_loss_state.lock().unwrap().clone())
    }

    pub fn stop_packet_loss_monitor(&self) -> PacketLossMeasurement {
        self.packet_loss_cancel.store(true, Ordering::SeqCst);
        let mut st = self.packet_loss_state.lock().unwrap();
        st.running = false;
        st.clone()
    }

    pub fn get_packet_loss_status(&self) -> PacketLossMeasurement {
        self.packet_loss_state.lock().unwrap().clone()
    }

    pub fn get_stability_status(&self) -> NetworkStabilityStatus {
        self.inner.lock().unwrap().stability.snapshot()
    }

    pub fn get_history(&self, period: &str) -> NetworkQualityHistory {
        let now = now_ms();
        let guard = self.inner.lock().unwrap();
        let lat_samples: Vec<LatencyMeasurement> = guard.history.latency_series.iter().cloned().collect();
        let jit = compute_jitter_metrics(&lat_samples, period, None, now);
        guard.history.query_history(period, jit.points, now)
    }

    pub fn get_settings(&self) -> NetworkMonitoringSettings {
        self.inner.lock().unwrap().history.settings.clone()
    }

    pub fn update_settings(&self, settings: NetworkMonitoringSettings) -> NetworkMonitoringSettings {
        let mut guard = self.inner.lock().unwrap();
        guard.history.settings = NetworkMonitoringSettings {
            probe_interval_secs: settings.probe_interval_secs.clamp(2, 300),
            probe_timeout_ms: settings.probe_timeout_ms.clamp(300, 10_000),
            retention_days: settings.retention_days.clamp(1, 90),
            ..settings
        };
        guard.history.save_settings();
        guard.history.flush();
        guard.history.settings.clone()
    }

    pub fn clear_history(&self) -> NetworkQualityHistory {
        let mut guard = self.inner.lock().unwrap();
        guard.history.clear();
        guard.stability.clear_events();
        guard.history.query_history("24h", Vec::new(), now_ms())
    }

    pub fn export_history(&self, file_path: &str, format: &str) -> SpeedTestExportResult {
        self.inner.lock().unwrap().history.export_history(file_path, format)
    }

    pub fn flush(&self) {
        self.inner.lock().unwrap().history.flush();
    }
}
