pub mod analytics;
pub mod attribution;
pub mod connection_monitor;
pub mod connections;
pub mod device_discovery;
pub mod dns;
pub mod history;
pub mod icons;
pub mod interfaces;
pub mod models;
pub mod packet_monitor;
pub mod pcap_analysis;
pub mod processes;
pub mod security;
pub mod speed_test;
pub mod statistics;
pub mod traffic;
pub mod wifi;

use crate::models::{NetworkInterface, NetworkStats, PingResult};
use attribution::{capabilities::default_unsupported_status, collect_platform_sockets};
use connection_monitor::ConnectionMonitor;
use connections::is_active_connection_state;
use history::{collect_unique_remote_endpoints, NetworkHistoryStore};
use interfaces::{collect_interfaces, pick_default_active_interface};
use models::{
    ApplicationNetworkSummary, ConnectionDetails, ConnectionEvent, ConnectionHistoryResponse,
    ConnectionMonitoringStatus, ConnectionStatistics, ConnectionsStreamPayload,
    NetworkAttributionCapabilities, NetworkAttributionStatus, NetworkConnection,
    NetworkHistoryPoint, NetworkHistoryResponse, NetworkInterfaceDetails, NetworkStatistics,
    NetworkTrafficOverview, ProcessHistorySummary, ProcessNetworkDetails, ProcessNetworkHistory,
    ProcessNetworkStreamPayload, ProcessNetworkUsage,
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
    conn_monitor: ConnectionMonitor,
    proc_tracker: ProcessNetworkTracker,
    history: NetworkHistoryStore,
    last_interfaces: Vec<NetworkInterface>,
    last_connections: Vec<NetworkConnection>,
    last_processes: Vec<ProcessNetworkUsage>,
    last_capabilities: NetworkAttributionCapabilities,
    last_attribution_status: NetworkAttributionStatus,
    last_overview: Option<NetworkTrafficOverview>,
    last_statistics: Option<NetworkStatistics>,
    last_connection_stream: Option<ConnectionsStreamPayload>,
    polling_interval_ms: u64,
}

impl AdvancedNetworkMonitor {
    pub fn new() -> Self {
        let (default_caps, default_status) = default_unsupported_status();
        Self {
            traffic: TrafficAggregator::new(),
            conn_monitor: ConnectionMonitor::new(),
            proc_tracker: ProcessNetworkTracker::new(),
            history: NetworkHistoryStore::new(),
            last_interfaces: Vec::new(),
            last_connections: Vec::new(),
            last_processes: Vec::new(),
            last_capabilities: default_caps,
            last_attribution_status: default_status,
            last_overview: None,
            last_statistics: None,
            last_connection_stream: None,
            polling_interval_ms: 2000,
        }
    }

    pub fn set_interface(&mut self, iface: String) -> String {
        self.traffic.set_selected_interface(iface);
        self.traffic.selected_interface().to_string()
    }

    pub fn set_include_virtual(&mut self, include: bool) -> bool {
        self.traffic.set_include_virtual(include)
    }

    pub fn set_connection_polling_interval(&mut self, ms: u64) {
        self.polling_interval_ms = ms.clamp(500, 10_000);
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

    pub fn collect_full(&mut self, net_stats: &NetworkStats, sys: &System) -> NetworkStreamPayload {
        let now_ms = current_timestamp_ms();
        self.last_interfaces = net_stats.interfaces.clone();
        let agg = self.traffic.update(&net_stats.interfaces);

        let snapshot = collect_platform_sockets();
        self.last_capabilities = snapshot.capabilities.clone();
        self.last_attribution_status = snapshot.attribution_status.clone();

        let (connections, new_events, conn_stream) = self.conn_monitor.update(
            &snapshot,
            &net_stats.interfaces,
            sys,
            &mut self.proc_tracker,
            now_ms,
            self.polling_interval_ms,
        );
        self.history.append_connection_events(&new_events, now_ms);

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
        self.last_connection_stream = Some(conn_stream);

        NetworkStreamPayload {
            overview,
            processes,
            connections,
        }
    }

    pub fn build_process_stream_payload(
        &self,
        stream: &NetworkStreamPayload,
    ) -> ProcessNetworkStreamPayload {
        let now_ms = stream.overview.timestamp;
        let summary = self.history.query_application_summary(
            "24h",
            15,
            now_ms,
            &stream.processes,
            self.last_attribution_status.clone(),
        );
        ProcessNetworkStreamPayload {
            overview: stream.overview.clone(),
            processes: stream.processes.clone(),
            connections: stream.connections.clone(),
            attribution_status: self.last_attribution_status.clone(),
            summary,
            timestamp: now_ms,
        }
    }

    pub fn build_connections_stream_payload(&self) -> Option<ConnectionsStreamPayload> {
        self.last_connection_stream.clone()
    }

    pub fn get_connection_details(&self, connection_id: &str) -> Option<ConnectionDetails> {
        self.conn_monitor
            .get_connection_details(connection_id, &self.history)
    }

    pub fn get_connection_history(
        &self,
        period: &str,
        protocol: Option<&str>,
        event_type: Option<&str>,
        application: Option<&str>,
        remote_ip: Option<&str>,
        port: Option<u16>,
    ) -> ConnectionHistoryResponse {
        self.history.query_connection_history(
            period,
            current_timestamp_ms(),
            protocol,
            event_type,
            application,
            remote_ip,
            port,
        )
    }

    pub fn get_listening_sockets(&self) -> Vec<NetworkConnection> {
        self.conn_monitor.get_listening_sockets()
    }

    pub fn get_connection_statistics(&self) -> ConnectionStatistics {
        self.conn_monitor.get_statistics()
    }

    pub fn get_connection_monitoring_status(
        &self,
        active: bool,
        polling_interval_ms: u64,
    ) -> ConnectionMonitoringStatus {
        let mut st = self.conn_monitor.get_monitoring_status();
        st.active = active;
        st.polling_interval_ms = polling_interval_ms;
        st
    }

    pub fn get_attribution_status(&self) -> NetworkAttributionStatus {
        self.last_attribution_status.clone()
    }

    pub fn get_process_usage(&self, pid: u32, sys: &System) -> Option<ProcessNetworkUsage> {
        if let Some(live) = self.last_processes.iter().find(|p| p.pid == pid) {
            return Some(live.clone());
        }
        if let Some(proc_ref) = sys.process(Pid::from_u32(pid)) {
            let now_secs = current_timestamp_ms() / 1000;
            let identity = self.proc_tracker.build_identity(pid, proc_ref, now_secs);
            return Some(ProcessNetworkUsage {
                pid,
                name: identity.name.clone(),
                executable_path: identity.executable_path.clone(),
                user: None,
                category: "app".to_string(),
                identity,
                icon_data_url: None,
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
            });
        }
        self.history.get_last_known_by_pid(pid)
    }

    pub fn get_statistics(&self, interface_name: Option<&str>) -> Option<NetworkStatistics> {
        let target = interface_name.map(str::trim).filter(|s| !s.is_empty());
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

    pub fn get_cached_overview(&self) -> Option<NetworkTrafficOverview> {
        self.last_overview.clone()
    }

    pub fn get_last_connection_events(&self) -> Vec<ConnectionEvent> {
        self.last_connection_stream
            .as_ref()
            .map(|s| s.new_events.clone())
            .unwrap_or_default()
    }

    pub fn get_process_details(&self, pid: u32, sys: &System) -> Option<ProcessNetworkDetails> {
        let is_alive = sys.process(Pid::from_u32(pid)).is_some();
        let mut usage = self.get_process_usage(pid, sys)?;
        let terminated = !is_alive;
        if terminated {
            usage.download_speed_bytes_sec = usage.download_speed_bytes_sec.map(|_| 0);
            usage.upload_speed_bytes_sec = usage.upload_speed_bytes_sec.map(|_| 0);
            usage.combined_speed_bytes_sec = usage.combined_speed_bytes_sec.map(|_| 0);
            usage.active_connections = 0;
            usage.total_sockets = 0;
            usage.status = "terminated".to_string();
        }

        let connections: Vec<NetworkConnection> = if terminated {
            Vec::new()
        } else {
            self.last_connections
                .iter()
                .filter(|c| c.pid == Some(pid))
                .cloned()
                .collect()
        };

        let (remote_addresses, remote_ports) = collect_unique_remote_endpoints(connections.iter());
        let history = self
            .history
            .get_process_history(pid, Some(&usage.identity.instance_key));
        let proc_hist = self.history.query_process_history(
            "30d",
            Some(pid),
            Some(&usage.identity.application_key),
            current_timestamp_ms(),
        );

        Some(ProcessNetworkDetails {
            cumulative_received_bytes: if usage.is_measured {
                Some(
                    usage
                        .total_downloaded_bytes
                        .unwrap_or(0)
                        .max(proc_hist.total_downloaded_bytes),
                )
            } else {
                None
            },
            cumulative_transmitted_bytes: if usage.is_measured {
                Some(
                    usage
                        .total_uploaded_bytes
                        .unwrap_or(0)
                        .max(proc_hist.total_uploaded_bytes),
                )
            } else {
                None
            },
            usage,
            connections,
            history,
            capabilities: self.last_capabilities.clone(),
            attribution_status: self.last_attribution_status.clone(),
            terminated,
            remote_addresses,
            remote_ports,
        })
    }

    pub fn get_process_history(
        &self,
        period: &str,
        pid: Option<u32>,
        application_key: Option<&str>,
    ) -> ProcessNetworkHistory {
        self.history
            .query_process_history(period, pid, application_key, current_timestamp_ms())
    }

    pub fn get_top_applications(
        &self,
        period: &str,
        limit: usize,
    ) -> ApplicationNetworkSummary {
        self.history.query_application_summary(
            period,
            limit,
            current_timestamp_ms(),
            &self.last_processes,
            self.last_attribution_status.clone(),
        )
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

    pub fn get_history_window(
        &self,
        start_ms: u64,
        end_ms: u64,
        interface_name: Option<&str>,
    ) -> Vec<NetworkHistoryPoint> {
        let iface = interface_name
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| self.traffic.selected_interface());
        self.history.query_window_points(start_ms, end_ms, iface)
    }

    pub fn get_apps_window(&self, start_ms: u64, end_ms: u64) -> Vec<ProcessHistorySummary> {
        self.history
            .query_apps_window(start_ms, end_ms, &self.last_processes)
    }

    pub fn get_cached_capabilities(&self) -> NetworkAttributionCapabilities {
        self.last_capabilities.clone()
    }

    pub fn get_cached_attribution_status(&self) -> NetworkAttributionStatus {
        self.last_attribution_status.clone()
    }

    pub fn get_selected_interface_and_virtual(&self) -> (String, bool) {
        (
            self.traffic.selected_interface().to_string(),
            self.traffic.include_virtual(),
        )
    }

    pub fn get_all_connection_events(&self) -> Vec<ConnectionEvent> {
        self.conn_monitor.query_history("30d", None, None, None, None, None).events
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
