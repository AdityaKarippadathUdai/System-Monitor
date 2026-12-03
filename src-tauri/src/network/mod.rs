pub mod connections;
pub mod history;
pub mod interfaces;
#[cfg(target_os = "linux")]
pub mod linux;
pub mod models;
pub mod processes;
pub mod statistics;
pub mod traffic;
#[cfg(target_os = "windows")]
pub mod windows;

use crate::models::{NetworkInterface, NetworkStats, PingResult};
use connections::{is_active_connection_state, ConnectionTracker};
use history::NetworkHistoryStore;
use interfaces::{collect_interfaces, pick_default_active_interface};
use models::{
    NetworkAttributionCapabilities, NetworkConnection, NetworkHistoryResponse,
    NetworkInterfaceDetails, NetworkStatistics, NetworkTrafficOverview, PlatformSocketSnapshot,
    ProcessNetworkDetails, ProcessNetworkUsage,
};
use processes::ProcessNetworkTracker;
use statistics::{
    build_network_statistics, build_single_interface_statistics, is_included_in_aggregate,
    BandwidthRateCalculator,
};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use sysinfo::{Networks, Pid, System};
use traffic::{AggregatedTraffic, TrafficAggregator};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkStreamPayload {
    pub overview: NetworkTrafficOverview,
    pub processes: Vec<ProcessNetworkUsage>,
    pub connections: Vec<NetworkConnection>,
}

pub struct NetworkMonitor {
    rate_calc: BandwidthRateCalculator,
}

impl NetworkMonitor {
    pub fn new() -> Self {
        Self {
            rate_calc: BandwidthRateCalculator::new(),
        }
    }

    pub fn collect(&mut self, networks: &Networks) -> NetworkStats {
        let interfaces = collect_interfaces(networks, &mut self.rate_calc);

        let mut total_rx_sec = 0u64;
        let mut total_tx_sec = 0u64;
        let mut total_rx_bytes = 0u64;
        let mut total_tx_bytes = 0u64;

        for iface in &interfaces {
            if iface.r#type != "loopback" {
                total_rx_sec = total_rx_sec.saturating_add(iface.rx_speed_bytes_sec);
                total_tx_sec = total_tx_sec.saturating_add(iface.tx_speed_bytes_sec);
                total_rx_bytes = total_rx_bytes.saturating_add(iface.rx_bytes_total);
                total_tx_bytes = total_tx_bytes.saturating_add(iface.tx_bytes_total);
            }
        }

        let active_interface = pick_default_active_interface(&interfaces);

        NetworkStats {
            download_speed_bytes_sec: total_rx_sec,
            upload_speed_bytes_sec: total_tx_sec,
            total_downloaded_bytes: total_rx_bytes,
            total_uploaded_bytes: total_tx_bytes,
            active_interface,
            interfaces,
        }
    }
}

pub struct AdvancedNetworkMonitor {
    traffic: TrafficAggregator,
    conn_tracker: ConnectionTracker,
    proc_tracker: ProcessNetworkTracker,
    history: NetworkHistoryStore,
    last_interfaces: Vec<NetworkInterface>,
    last_connections: Vec<NetworkConnection>,
    last_processes: Vec<ProcessNetworkUsage>,
    last_capabilities: NetworkAttributionCapabilities,
    last_overview: Option<NetworkTrafficOverview>,
    last_statistics: Option<NetworkStatistics>,
}

impl AdvancedNetworkMonitor {
    pub fn new() -> Self {
        Self {
            traffic: TrafficAggregator::new(),
            conn_tracker: ConnectionTracker::new(),
            proc_tracker: ProcessNetworkTracker::new(),
            history: NetworkHistoryStore::new(),
            last_interfaces: Vec::new(),
            last_connections: Vec::new(),
            last_processes: Vec::new(),
            last_capabilities: default_capabilities(),
            last_overview: None,
            last_statistics: None,
        }
    }

    pub fn set_interface(&mut self, iface: String) -> String {
        self.traffic.set_selected_interface(iface);
        self.traffic.selected_interface().to_string()
    }

    pub fn set_include_virtual(&mut self, include: bool) -> bool {
        self.traffic.set_include_virtual(include)
    }

    fn record_all_interface_histories(
        &mut self,
        agg: &AggregatedTraffic,
        interfaces: &[NetworkInterface],
        timestamp_ms: u64,
        active_conns: usize,
        processes: &[ProcessNetworkUsage],
    ) {
        self.history.record_sample(
            &agg.selected_interface,
            timestamp_ms,
            agg.download_speed,
            agg.upload_speed,
            agg.delta_rx,
            agg.delta_tx,
            active_conns,
            processes,
        );

        // Record background history for every individual interface (skipping whichever matches selected_interface)
        for (iface_name, (dl_spd, ul_spd, drx, dtx, _, _)) in &agg.per_iface_snapshots {
            if iface_name != &agg.selected_interface {
                self.history.record_interface_sample(
                    iface_name,
                    timestamp_ms,
                    *dl_spd,
                    *ul_spd,
                    *drx,
                    *dtx,
                    active_conns,
                );
            }
        }

        // Also keep "all" stream continuously populated even when viewing a single interface
        if agg.selected_interface != "all" {
            let mut sum_dl = 0u64;
            let mut sum_ul = 0u64;
            let mut sum_drx = 0u64;
            let mut sum_dtx = 0u64;
            for iface in interfaces {
                if is_included_in_aggregate(iface, agg.include_virtual) {
                    if let Some(&(dl, ul, drx, dtx, _, _)) = agg.per_iface_snapshots.get(&iface.name)
                    {
                        sum_dl = sum_dl.saturating_add(dl);
                        sum_ul = sum_ul.saturating_add(ul);
                        sum_drx = sum_drx.saturating_add(drx);
                        sum_dtx = sum_dtx.saturating_add(dtx);
                    }
                }
            }
            self.history.record_interface_sample(
                "all",
                timestamp_ms,
                sum_dl,
                sum_ul,
                sum_drx,
                sum_dtx,
                active_conns,
            );
        }
    }

    fn build_overview(
        &self,
        agg: &AggregatedTraffic,
        net_stats: &NetworkStats,
        active_conns: usize,
        total_conns: usize,
        capabilities: NetworkAttributionCapabilities,
        timestamp_ms: u64,
    ) -> NetworkTrafficOverview {
        let statistics = build_network_statistics(
            &net_stats.interfaces,
            &agg.selected_interface,
            agg.include_virtual,
            agg,
            timestamp_ms,
        );

        let scoped_iface = if agg.selected_interface == "all" {
            net_stats
                .interfaces
                .iter()
                .find(|i| i.name == net_stats.active_interface)
                .or_else(|| {
                    net_stats
                        .interfaces
                        .iter()
                        .find(|i| i.is_up && is_included_in_aggregate(i, agg.include_virtual))
                })
        } else {
            net_stats
                .interfaces
                .iter()
                .find(|i| i.name == agg.selected_interface)
        };

        let is_connected = if agg.selected_interface == "all" {
            statistics.active_interfaces_count > 0
        } else {
            scoped_iface.map(|i| i.is_up).unwrap_or(false)
        };

        let period_totals = self
            .history
            .compute_period_totals(&agg.selected_interface, timestamp_ms);

        NetworkTrafficOverview {
            selected_interface: agg.selected_interface.clone(),
            active_interface: net_stats.active_interface.clone(),
            include_virtual: agg.include_virtual,
            connection_status: if is_connected {
                "Connected".to_string()
            } else {
                "Disconnected".to_string()
            },
            current_ipv4: scoped_iface.and_then(|i| i.ip4.clone()),
            current_ipv6: scoped_iface.and_then(|i| i.ip6.clone()),
            download_speed_bytes_sec: agg.download_speed,
            upload_speed_bytes_sec: agg.upload_speed,
            peak_download_bytes_sec: agg.peak_download_speed,
            peak_upload_bytes_sec: agg.peak_upload_speed,
            total_downloaded_bytes: agg.total_downloaded,
            total_uploaded_bytes: agg.total_uploaded,
            session_downloaded_bytes: agg.session_downloaded,
            session_uploaded_bytes: agg.session_uploaded,
            active_interfaces_count: statistics.active_interfaces_count,
            disconnected_interfaces_count: statistics.disconnected_interfaces_count,
            total_interfaces_count: statistics.total_interfaces_count,
            active_connections_count: active_conns,
            total_connections_count: total_conns,
            period_totals,
            statistics,
            interfaces: net_stats.interfaces.clone(),
            capabilities,
            timestamp: timestamp_ms,
        }
    }

    /// Lightweight update from SystemOverview loop so 24h/7d traffic history stays populated
    /// without running expensive socket/fd scans when Network page is inactive.
    pub fn record_lightweight_tick(&mut self, net_stats: &NetworkStats, timestamp_ms: u64) {
        self.last_interfaces = net_stats.interfaces.clone();
        let agg = self.traffic.update(&net_stats.interfaces);
        let active_conns = self
            .last_connections
            .iter()
            .filter(|c| is_active_connection_state(&c.state))
            .count();

        self.record_all_interface_histories(
            &agg,
            &net_stats.interfaces,
            timestamp_ms,
            active_conns,
            &[],
        );

        let overview = self.build_overview(
            &agg,
            net_stats,
            active_conns,
            self.last_connections.len(),
            self.last_capabilities.clone(),
            timestamp_ms,
        );
        self.last_statistics = Some(overview.statistics.clone());
        self.last_overview = Some(overview);
    }

    /// Full native socket, connection, and per-process network telemetry collection.
    pub fn collect_full(&mut self, net_stats: &NetworkStats, sys: &System) -> NetworkStreamPayload {
        let now_ms = current_timestamp_ms();
        self.last_interfaces = net_stats.interfaces.clone();
        let agg = self.traffic.update(&net_stats.interfaces);

        let snapshot = collect_platform_sockets();
        self.last_capabilities = snapshot.capabilities.clone();

        let connections = self.conn_tracker.build_connections(&snapshot, sys);
        let active_conns = connections
            .iter()
            .filter(|c| is_active_connection_state(&c.state))
            .count();

        let system_total_speed = agg.download_speed.saturating_add(agg.upload_speed);
        let processes = self
            .proc_tracker
            .collect(&snapshot, sys, system_total_speed);

        self.record_all_interface_histories(
            &agg,
            &net_stats.interfaces,
            now_ms,
            active_conns,
            &processes,
        );

        let overview = self.build_overview(
            &agg,
            net_stats,
            active_conns,
            connections.len(),
            snapshot.capabilities,
            now_ms,
        );

        self.last_statistics = Some(overview.statistics.clone());
        self.last_overview = Some(overview.clone());
        self.last_connections = connections.clone();
        self.last_processes = processes.clone();

        NetworkStreamPayload {
            overview,
            processes,
            connections,
        }
    }

    pub fn get_statistics(&self, interface_name: Option<&str>) -> Option<NetworkStatistics> {
        let target = interface_name
            .map(str::trim)
            .filter(|s| !s.is_empty());
        if let Some(name) = target {
            if name != "all" {
                let iface = self.last_interfaces.iter().find(|i| i.name == name)?;
                let (sess_rx, sess_tx, peak_rx, peak_tx) = self.traffic.get_iface_stats(name);
                let active_count = self
                    .last_interfaces
                    .iter()
                    .filter(|i| is_included_in_aggregate(i, self.traffic.include_virtual()) && i.is_up)
                    .count();
                let total_count = self
                    .last_interfaces
                    .iter()
                    .filter(|i| is_included_in_aggregate(i, self.traffic.include_virtual()))
                    .count();
                return Some(build_single_interface_statistics(
                    iface,
                    sess_rx,
                    sess_tx,
                    peak_rx,
                    peak_tx,
                    active_count,
                    total_count.saturating_sub(active_count),
                    total_count,
                    current_timestamp_ms(),
                ));
            }
        }
        self.last_statistics.clone()
    }

    pub fn get_interface_details(
        &self,
        interface_name: &str,
        period: &str,
    ) -> Option<NetworkInterfaceDetails> {
        let iface = self
            .last_interfaces
            .iter()
            .find(|i| i.name == interface_name)?
            .clone();
        let active_primary = pick_default_active_interface(&self.last_interfaces);
        let now_ms = current_timestamp_ms();
        let (sess_rx, sess_tx, peak_rx, peak_tx) = self.traffic.get_iface_stats(interface_name);
        let active_count = self
            .last_interfaces
            .iter()
            .filter(|i| is_included_in_aggregate(i, self.traffic.include_virtual()) && i.is_up)
            .count();
        let total_count = self
            .last_interfaces
            .iter()
            .filter(|i| is_included_in_aggregate(i, self.traffic.include_virtual()))
            .count();
        let statistics = build_single_interface_statistics(
            &iface,
            sess_rx,
            sess_tx,
            peak_rx,
            peak_tx,
            active_count,
            total_count.saturating_sub(active_count),
            total_count,
            now_ms,
        );
        let history = self
            .history
            .get_interface_history(interface_name, period, now_ms);

        Some(NetworkInterfaceDetails {
            is_primary: iface.name == active_primary,
            interface: iface,
            statistics,
            history,
        })
    }

    pub fn get_cached_interfaces(&self) -> Vec<NetworkInterface> {
        self.last_interfaces.clone()
    }

    pub fn get_cached_connections(&self) -> Vec<NetworkConnection> {
        self.last_connections.clone()
    }

    pub fn get_cached_processes(&self) -> Vec<ProcessNetworkUsage> {
        self.last_processes.clone()
    }

    pub fn get_process_details(&self, pid: u32, sys: &System) -> Option<ProcessNetworkDetails> {
        let usage = self
            .last_processes
            .iter()
            .find(|p| p.pid == pid)
            .cloned()
            .or_else(|| {
                sys.process(Pid::from_u32(pid)).map(|p| ProcessNetworkUsage {
                    pid,
                    name: p.name().to_string(),
                    executable_path: p
                        .exe()
                        .map(|e| e.to_string_lossy().to_string())
                        .filter(|s| !s.is_empty()),
                    user: None,
                    category: "app".to_string(),
                    download_speed_bytes_sec: if self.last_capabilities.per_process_bytes_supported {
                        Some(0)
                    } else {
                        None
                    },
                    upload_speed_bytes_sec: if self.last_capabilities.per_process_bytes_supported {
                        Some(0)
                    } else {
                        None
                    },
                    total_downloaded_bytes: if self.last_capabilities.per_process_bytes_supported {
                        Some(0)
                    } else {
                        None
                    },
                    total_uploaded_bytes: if self.last_capabilities.per_process_bytes_supported {
                        Some(0)
                    } else {
                        None
                    },
                    combined_speed_bytes_sec: if self.last_capabilities.per_process_bytes_supported {
                        Some(0)
                    } else {
                        None
                    },
                    combined_total_bytes: if self.last_capabilities.per_process_bytes_supported {
                        Some(0)
                    } else {
                        None
                    },
                    traffic_share_percent: if self.last_capabilities.per_process_bytes_supported {
                        Some(0.0)
                    } else {
                        None
                    },
                    is_measured: self.last_capabilities.per_process_bytes_supported,
                    measurement_source: if self.last_capabilities.per_process_bytes_supported {
                        "kernel".to_string()
                    } else {
                        "socket_ownership_only".to_string()
                    },
                    active_connections: 0,
                    total_sockets: 0,
                    protocols: vec![],
                    status: "idle".to_string(),
                })
            })?;

        let connections: Vec<NetworkConnection> = self
            .last_connections
            .iter()
            .filter(|c| c.pid == Some(pid))
            .cloned()
            .collect();

        let history = self.history.get_process_history(pid);

        Some(ProcessNetworkDetails {
            usage,
            connections,
            history,
            capabilities: self.last_capabilities.clone(),
        })
    }

    pub fn get_history(&self, period: &str, interface_name: Option<&str>) -> NetworkHistoryResponse {
        let iface = interface_name
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| self.traffic.selected_interface());
        self.history
            .query_history(period, iface, current_timestamp_ms(), &self.last_processes)
    }

    pub fn flush_history(&mut self) {
        self.history.flush_to_disk();
    }
}

fn collect_platform_sockets() -> PlatformSocketSnapshot {
    #[cfg(target_os = "linux")]
    {
        linux::collect_linux_sockets()
    }
    #[cfg(target_os = "windows")]
    {
        windows::collect_windows_sockets()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        PlatformSocketSnapshot {
            sockets: Vec::new(),
            capabilities: default_capabilities(),
        }
    }
}

fn default_capabilities() -> NetworkAttributionCapabilities {
    NetworkAttributionCapabilities {
        level: "unavailable".to_string(),
        per_process_bytes_supported: false,
        is_elevated: false,
        platform_method: "Unsupported Platform".to_string(),
        limitation_reason: Some(
            "Per-process network attribution is currently implemented for Linux and Windows."
                .to_string(),
        ),
        unreadable_process_count: 0,
    }
}

fn current_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn is_valid_ping_target(target: &str) -> bool {
    !target.is_empty()
        && target.len() <= 253
        && target
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':'))
}

pub async fn ping_target(target: String, port: Option<u16>) -> PingResult {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        * 1000;

    let clean_target = target.trim().to_string();
    if !is_valid_ping_target(&clean_target) {
        return PingResult {
            target: clean_target,
            latency_ms: None,
            reachable: false,
            method: "validation".to_string(),
            error: Some("Invalid ping target hostname or IP address.".to_string()),
            timestamp,
        };
    }

    let icmp_res = tokio::task::spawn_blocking({
        let t = clean_target.clone();
        move || run_native_icmp_ping(&t)
    })
    .await
    .ok()
    .flatten();

    if let Some(rtt) = icmp_res {
        return PingResult {
            target: clean_target,
            latency_ms: Some(rtt),
            reachable: true,
            method: "ICMP".to_string(),
            error: None,
            timestamp,
        };
    }

    let probe_port = port.unwrap_or(443);
    let addr = if clean_target.contains(':') && !clean_target.starts_with('[') {
        format!("[{}]:{}", clean_target, probe_port)
    } else {
        format!("{}:{}", clean_target, probe_port)
    };

    let start = Instant::now();
    match tokio::time::timeout(
        std::time::Duration::from_millis(2000),
        tokio::net::TcpStream::connect(&addr),
    )
    .await
    {
        Ok(Ok(_stream)) => {
            let rtt = ((start.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0;
            PingResult {
                target: clean_target,
                latency_ms: Some(rtt as f32),
                reachable: true,
                method: format!("TCP:{}", probe_port),
                error: None,
                timestamp,
            }
        }
        Ok(Err(e)) => PingResult {
            target: clean_target,
            latency_ms: None,
            reachable: false,
            method: format!("TCP:{}", probe_port),
            error: Some(e.to_string()),
            timestamp,
        },
        Err(_) => PingResult {
            target: clean_target,
            latency_ms: None,
            reachable: false,
            method: format!("TCP:{}", probe_port),
            error: Some("Connection timed out (2000ms)".to_string()),
            timestamp,
        },
    }
}

fn run_native_icmp_ping(target: &str) -> Option<f32> {
    let mut cmd = std::process::Command::new("ping");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.args(["-n", "1", "-w", "2000", target]);
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(target_os = "windows"))]
    {
        cmd.args(["-c", "1", "-W", "2", target]);
    }

    let output = cmd.output().ok()?;
    if !output.status.success() {
        return None;
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    for token in stdout.split_whitespace() {
        let lower = token.to_lowercase();
        if let Some(val) = lower.strip_prefix("time=") {
            let num_str = val.trim_end_matches("ms");
            if let Ok(ms) = num_str.parse::<f32>() {
                return Some((ms * 100.0).round() / 100.0);
            }
        } else if lower.starts_with("time<1ms") {
            return Some(0.5);
        }
    }
    None
}
