use super::connections::{
    infer_address_family, is_active_connection_state, is_listening_state,
    normalize_connection_state, platform_connection_notes, resolve_socket_interface,
};
use super::history::NetworkHistoryStore;
use super::models::{
    ConnectionDetails, ConnectionEndpoint, ConnectionEvent, ConnectionMonitoringStatus,
    ConnectionProcess, ConnectionSecurityIndicator, ConnectionStatistics,
    ConnectionsStreamPayload, NetworkConnection, PlatformSocketSnapshot, TopAppConnectionsSummary,
    TopRemoteEndpointSummary,
};
use super::processes::ProcessNetworkTracker;
use crate::models::NetworkInterface;
use std::collections::{HashMap, HashSet, VecDeque};
use std::time::Instant;
use sysinfo::{Pid, System};

const NEW_CONNECTION_BADGE_MS: u64 = 12_000;
const RECENTLY_CLOSED_TTL_MS: u64 = 120_000;
const MAX_RECENTLY_CLOSED: usize = 300;
const ATTEMPT_WINDOW_MS: u64 = 60_000;

#[derive(Clone, Copy)]
struct PrevSocketCounters {
    rx_bytes: u64,
    tx_bytes: u64,
}

#[derive(Clone)]
struct TrackedConnection {
    first_seen_ms: u64,
    new_until_ms: u64,
    last_seen_ms: u64,
    state: String,
    pid: Option<u32>,
    instance_key: String,
    connection: NetworkConnection,
}

pub struct ConnectionMonitor {
    initialized: bool,
    prev_counters: HashMap<String, PrevSocketCounters>,
    tracked: HashMap<String, TrackedConnection>,
    recently_closed: VecDeque<NetworkConnection>,
    baseline_remotes: HashSet<String>,
    known_remotes: HashSet<String>,
    baseline_listening_ports: HashSet<(String, u16)>,
    attempt_timestamps: HashMap<String, VecDeque<u64>>,
    last_sample: Instant,
    event_seq: u64,
    last_statistics: ConnectionStatistics,
    last_status: ConnectionMonitoringStatus,
}

impl ConnectionMonitor {
    pub fn new() -> Self {
        Self {
            initialized: false,
            prev_counters: HashMap::new(),
            tracked: HashMap::new(),
            recently_closed: VecDeque::new(),
            baseline_remotes: HashSet::new(),
            known_remotes: HashSet::new(),
            baseline_listening_ports: HashSet::new(),
            attempt_timestamps: HashMap::new(),
            last_sample: Instant::now(),
            event_seq: 0,
            last_statistics: ConnectionStatistics::default(),
            last_status: ConnectionMonitoringStatus {
                active: false,
                platform_method: "Initializing".to_string(),
                per_connection_bytes_supported: false,
                packet_counts_supported: false,
                interface_resolution_supported: true,
                is_elevated: false,
                unreadable_process_count: 0,
                limitation_reason: None,
                os_notes: Vec::new(),
                polling_interval_ms: 2000,
            },
        }
    }

    pub fn update(
        &mut self,
        snapshot: &PlatformSocketSnapshot,
        interfaces: &[NetworkInterface],
        sys: &System,
        proc_tracker: &mut ProcessNetworkTracker,
        now_ms: u64,
        polling_interval_ms: u64,
    ) -> (Vec<NetworkConnection>, Vec<ConnectionEvent>, ConnectionsStreamPayload) {
        let elapsed_secs = self.last_sample.elapsed().as_secs_f64().max(0.05);
        self.last_sample = Instant::now();
        let now_secs = now_ms / 1000;

        // Cache per-(pid, uid) process metadata within this single snapshot
        let mut proc_cache: HashMap<(Option<u32>, Option<u32>), ConnectionProcess> = HashMap::new();
        let mut next_counters: HashMap<String, PrevSocketCounters> =
            HashMap::with_capacity(snapshot.sockets.len());
        let mut next_tracked: HashMap<String, TrackedConnection> =
            HashMap::with_capacity(snapshot.sockets.len());
        let mut seen_keys_this_tick: HashMap<String, usize> =
            HashMap::with_capacity(snapshot.sockets.len());
        let mut new_events: Vec<ConnectionEvent> = Vec::new();

        // First pass: resolve process metadata, normalize states, and count connections per app
        struct PendingEntry {
            key: String,
            proto: String,
            address_family: String,
            state: String,
            is_listening: bool,
            is_loopback: bool,
            interface_name: Option<String>,
            proc_info: ConnectionProcess,
            rx_bytes: Option<u64>,
            tx_bytes: Option<u64>,
            packets_rx: Option<u64>,
            packets_tx: Option<u64>,
            rx_speed: Option<u64>,
            tx_speed: Option<u64>,
            local_address: String,
            local_port: u16,
            remote_address: String,
            remote_port: Option<u16>,
            pid: Option<u32>,
            inode: Option<u64>,
        }

        let mut app_conn_counts: HashMap<String, usize> = HashMap::new();
        let mut pending: Vec<PendingEntry> = Vec::with_capacity(snapshot.sockets.len());

        for sock in &snapshot.sockets {
            let proc_info = proc_cache
                .entry((sock.pid, sock.uid))
                .or_insert_with(|| {
                    proc_tracker.resolve_connection_process(sock.pid, sock.uid, sys, now_secs)
                })
                .clone();

            *app_conn_counts
                .entry(proc_info.application_key.clone())
                .or_insert(0) += 1;

            let base_key = if let Some(inode) = sock.inode.filter(|&i| i > 0) {
                format!("{}:ino-{}", sock.protocol, inode)
            } else {
                format!(
                    "{}:{}:{}:{}:{}:{}",
                    sock.protocol,
                    proc_info.instance_key,
                    sock.local_address,
                    sock.local_port,
                    sock.remote_address,
                    sock.remote_port.unwrap_or(0)
                )
            };
            let dup_count = seen_keys_this_tick
                .entry(base_key.clone())
                .and_modify(|c| *c += 1)
                .or_insert(0);
            let conn_id = if *dup_count == 0 {
                base_key
            } else {
                format!("{}:#{}", base_key, dup_count)
            };

            let state = normalize_connection_state(&sock.protocol, &sock.state);
            let address_family =
                infer_address_family(&sock.protocol, &sock.local_address, &sock.remote_address);
            let is_listening = is_listening_state(&state);
            let interface_name = resolve_socket_interface(sock, interfaces);

            let (rx_speed, tx_speed) = match (sock.rx_bytes, sock.tx_bytes) {
                (Some(rx), Some(tx)) => {
                    next_counters.insert(
                        conn_id.clone(),
                        PrevSocketCounters {
                            rx_bytes: rx,
                            tx_bytes: tx,
                        },
                    );
                    if let Some(prev) = self.prev_counters.get(&conn_id) {
                        let drx = if rx >= prev.rx_bytes {
                            rx - prev.rx_bytes
                        } else {
                            0
                        };
                        let dtx = if tx >= prev.tx_bytes {
                            tx - prev.tx_bytes
                        } else {
                            0
                        };
                        (
                            Some(((drx as f64) / elapsed_secs).round() as u64),
                            Some(((dtx as f64) / elapsed_secs).round() as u64),
                        )
                    } else {
                        (Some(0), Some(0))
                    }
                }
                _ => (None, None),
            };

            pending.push(PendingEntry {
                key: conn_id,
                proto: sock.protocol.clone(),
                address_family,
                state,
                is_listening,
                is_loopback: sock.is_loopback,
                interface_name,
                proc_info,
                rx_bytes: sock.rx_bytes,
                tx_bytes: sock.tx_bytes,
                packets_rx: sock.packets_rx,
                packets_tx: sock.packets_tx,
                rx_speed,
                tx_speed,
                local_address: sock.local_address.clone(),
                local_port: sock.local_port,
                remote_address: sock.remote_address.clone(),
                remote_port: sock.remote_port,
                pid: sock.pid,
                inode: sock.inode,
            });
        }

        // Prune stale attempt windows
        let attempt_cutoff = now_ms.saturating_sub(ATTEMPT_WINDOW_MS);
        self.attempt_timestamps.retain(|_, q| {
            while let Some(&front) = q.front() {
                if front < attempt_cutoff {
                    q.pop_front();
                } else {
                    break;
                }
            }
            !q.is_empty()
        });

        let initialized = self.initialized;
        let mut connections: Vec<NetworkConnection> = Vec::with_capacity(pending.len());

        for entry in pending {
            let app_total_conns = app_conn_counts
                .get(&entry.proc_info.application_key)
                .copied()
                .unwrap_or(0);

            let prev_snapshot = self.tracked.get(&entry.key).map(|prev| {
                (
                    prev.first_seen_ms,
                    prev.new_until_ms,
                    prev.state.clone(),
                    prev.pid,
                    prev.instance_key.clone(),
                )
            });

            let (first_seen_ms, new_until_ms, status) =
                if let Some((prev_first_seen_ms, prev_new_until_ms, prev_state, prev_pid, prev_instance_key)) = prev_snapshot {
                    if initialized {
                        if prev_pid != entry.pid || prev_instance_key != entry.proc_info.instance_key
                        {
                            new_events.push(Self::make_event(
                                &mut self.event_seq,
                                now_ms,
                                "process_changed",
                                &entry.key,
                                &entry.proto,
                                &entry.address_family,
                                &entry.local_address,
                                entry.local_port,
                                &entry.remote_address,
                                entry.remote_port,
                                Some(prev_state),
                                &entry.state,
                                entry.pid,
                                &entry.proc_info.name,
                                entry.proc_info.executable_path.clone(),
                                entry.interface_name.clone(),
                                now_ms.saturating_sub(prev_first_seen_ms) / 1000,
                            ));
                        } else if !entry.proto.starts_with("UDP") && prev_state != entry.state {
                            let ev_type = if entry.state == "ESTABLISHED" {
                                "tcp_established"
                            } else {
                                "tcp_state_changed"
                            };
                            new_events.push(Self::make_event(
                                &mut self.event_seq,
                                now_ms,
                                ev_type,
                                &entry.key,
                                &entry.proto,
                                &entry.address_family,
                                &entry.local_address,
                                entry.local_port,
                                &entry.remote_address,
                                entry.remote_port,
                                Some(prev_state),
                                &entry.state,
                                entry.pid,
                                &entry.proc_info.name,
                                entry.proc_info.executable_path.clone(),
                                entry.interface_name.clone(),
                                now_ms.saturating_sub(prev_first_seen_ms) / 1000,
                            ));
                        }
                    }

                    let st = if now_ms <= prev_new_until_ms && initialized {
                        "new".to_string()
                    } else {
                        "current".to_string()
                    };
                    (prev_first_seen_ms, prev_new_until_ms, st)
                } else {
                    if !initialized {
                        if !entry.is_listening
                            && !entry.is_loopback
                            && !is_wildcard_remote(&entry.remote_address)
                        {
                            self.baseline_remotes.insert(entry.remote_address.clone());
                            self.known_remotes.insert(entry.remote_address.clone());
                        }
                        if entry.is_listening {
                            self.baseline_listening_ports
                                .insert((entry.proto.clone(), entry.local_port));
                        }
                        (now_ms, now_ms, "current".to_string())
                    } else {
                        let ev_type = if entry.proto.starts_with("UDP") {
                            "udp_endpoint_appeared"
                        } else if entry.is_listening {
                            "listening_socket_opened"
                        } else if entry.state == "ESTABLISHED" {
                            "tcp_established"
                        } else {
                            "tcp_state_changed"
                        };

                        new_events.push(Self::make_event(
                            &mut self.event_seq,
                            now_ms,
                            ev_type,
                            &entry.key,
                            &entry.proto,
                            &entry.address_family,
                            &entry.local_address,
                            entry.local_port,
                            &entry.remote_address,
                            entry.remote_port,
                            None,
                            &entry.state,
                            entry.pid,
                            &entry.proc_info.name,
                            entry.proc_info.executable_path.clone(),
                            entry.interface_name.clone(),
                            0,
                        ));

                        if !entry.is_listening
                            && !entry.is_loopback
                            && !is_wildcard_remote(&entry.remote_address)
                        {
                            let attempt_key = format!(
                                "{}|{}:{}",
                                entry.proc_info.application_key,
                                entry.remote_address,
                                entry.remote_port.unwrap_or(0)
                            );
                            self.attempt_timestamps
                                .entry(attempt_key)
                                .or_default()
                                .push_back(now_ms);
                        }

                        (
                            now_ms,
                            now_ms.saturating_add(NEW_CONNECTION_BADGE_MS),
                            "new".to_string(),
                        )
                    }
                };

            let duration_seconds = now_ms.saturating_sub(first_seen_ms) / 1000;
            let mut security_indicators: Vec<ConnectionSecurityIndicator> = Vec::new();

            let has_remote_peer = !entry.is_listening
                && !entry.is_loopback
                && !is_wildcard_remote(&entry.remote_address);

            if self.initialized && has_remote_peer {
                if status == "new" && !self.baseline_remotes.contains(&entry.remote_address) {
                    security_indicators.push(ConnectionSecurityIndicator {
                        kind: "new_outbound".to_string(),
                        severity: "info".to_string(),
                        title: "New Outbound Endpoint".to_string(),
                        description: format!(
                            "{} opened a new connection to {}:{}.",
                            entry.proc_info.name,
                            entry.remote_address,
                            entry.remote_port.unwrap_or(0)
                        ),
                    });
                }

                if !self.known_remotes.contains(&entry.remote_address) {
                    security_indicators.push(ConnectionSecurityIndicator {
                        kind: "unfamiliar_remote".to_string(),
                        severity: "notice".to_string(),
                        title: "Newly Observed Remote IP".to_string(),
                        description: format!(
                            "Remote host {} was not present in the initial session baseline.",
                            entry.remote_address
                        ),
                    });
                }

                let attempt_key = format!(
                    "{}|{}:{}",
                    entry.proc_info.application_key,
                    entry.remote_address,
                    entry.remote_port.unwrap_or(0)
                );
                if let Some(q) = self.attempt_timestamps.get(&attempt_key) {
                    if q.len() >= 3 {
                        security_indicators.push(ConnectionSecurityIndicator {
                            kind: "repeated_attempts".to_string(),
                            severity: "notice".to_string(),
                            title: "Repeated Connection Attempts".to_string(),
                            description: format!(
                                "{} initiated {} connections to {}:{} in the last 60s.",
                                entry.proc_info.name,
                                q.len(),
                                entry.remote_address,
                                entry.remote_port.unwrap_or(0)
                            ),
                        });
                    }
                }
            }

            if self.initialized
                && entry.is_listening
                && status == "new"
                && !self
                    .baseline_listening_ports
                    .contains(&(entry.proto.clone(), entry.local_port))
            {
                security_indicators.push(ConnectionSecurityIndicator {
                    kind: "new_listening_port".to_string(),
                    severity: "notice".to_string(),
                    title: "New Listening Port".to_string(),
                    description: format!(
                        "{} started listening on {} port {}.",
                        entry.proc_info.name, entry.proto, entry.local_port
                    ),
                });
            }

            if app_total_conns >= 25 {
                security_indicators.push(ConnectionSecurityIndicator {
                    kind: "high_connection_count".to_string(),
                    severity: "info".to_string(),
                    title: "High Process Socket Count".to_string(),
                    description: format!(
                        "{} currently holds {} open sockets/connections.",
                        entry.proc_info.name, app_total_conns
                    ),
                });
            }

            let conn = NetworkConnection {
                id: entry.key.clone(),
                pid: entry.pid,
                process_name: entry.proc_info.name.clone(),
                executable_path: entry.proc_info.executable_path.clone(),
                protocol: entry.proto.clone(),
                address_family: entry.address_family.clone(),
                local_address: entry.local_address.clone(),
                local_port: entry.local_port,
                remote_address: entry.remote_address.clone(),
                remote_port: entry.remote_port,
                state: entry.state.clone(),
                is_loopback: entry.is_loopback,
                is_listening: entry.is_listening,
                interface_name: entry.interface_name.clone(),
                created_at_ms: first_seen_ms,
                duration_seconds,
                last_seen_ms: now_ms,
                status: status.clone(),
                rx_bytes_total: entry.rx_bytes,
                tx_bytes_total: entry.tx_bytes,
                packets_rx: entry.packets_rx,
                packets_tx: entry.packets_tx,
                rx_speed_bytes_sec: entry.rx_speed,
                tx_speed_bytes_sec: entry.tx_speed,
                icon_data_url: entry.proc_info.icon_data_url.clone(),
                process: Some(entry.proc_info.clone()),
                security_indicators,
                inode: entry.inode,
            };

            next_tracked.insert(
                entry.key.clone(),
                TrackedConnection {
                    first_seen_ms,
                    new_until_ms,
                    last_seen_ms: now_ms,
                    state: entry.state,
                    pid: entry.pid,
                    instance_key: entry.proc_info.instance_key,
                    connection: conn.clone(),
                },
            );
            connections.push(conn);
        }

        // Detect disappeared connections & terminated owning processes
        if initialized {
            for (old_key, old_tracked) in &self.tracked {
                if !next_tracked.contains_key(old_key) {
                    let mut closed_conn = old_tracked.connection.clone();
                    closed_conn.status = "recently_closed".to_string();
                    closed_conn.last_seen_ms = now_ms;
                    closed_conn.duration_seconds =
                        now_ms.saturating_sub(old_tracked.first_seen_ms) / 1000;
                    closed_conn.rx_speed_bytes_sec = closed_conn.rx_speed_bytes_sec.map(|_| 0);
                    closed_conn.tx_speed_bytes_sec = closed_conn.tx_speed_bytes_sec.map(|_| 0);

                    let proc_terminated = closed_conn
                        .pid
                        .map(|p| sys.process(Pid::from_u32(p)).is_none())
                        .unwrap_or(false);

                    let ev_type = if proc_terminated {
                        "process_terminated"
                    } else if closed_conn.protocol.starts_with("UDP") {
                        "udp_endpoint_disappeared"
                    } else {
                        "connection_closed"
                    };

                    if !closed_conn.is_listening
                        && !closed_conn.is_loopback
                        && !is_wildcard_remote(&closed_conn.remote_address)
                    {
                        self.known_remotes.insert(closed_conn.remote_address.clone());
                    }

                    new_events.push(Self::make_event(
                        &mut self.event_seq,
                        now_ms,
                        ev_type,
                        &closed_conn.id,
                        &closed_conn.protocol,
                        &closed_conn.address_family,
                        &closed_conn.local_address,
                        closed_conn.local_port,
                        &closed_conn.remote_address,
                        closed_conn.remote_port,
                        Some(old_tracked.state.clone()),
                        if proc_terminated { "TERMINATED" } else { "CLOSED" },
                        closed_conn.pid,
                        &closed_conn.process_name,
                        closed_conn.executable_path.clone(),
                        closed_conn.interface_name.clone(),
                        closed_conn.duration_seconds,
                    ));

                    self.recently_closed.push_front(closed_conn);
                }
            }
        }

        let closed_cutoff = now_ms.saturating_sub(RECENTLY_CLOSED_TTL_MS);
        while let Some(back) = self.recently_closed.back() {
            if back.last_seen_ms < closed_cutoff || self.recently_closed.len() > MAX_RECENTLY_CLOSED
            {
                self.recently_closed.pop_back();
            } else {
                break;
            }
        }

        self.prev_counters = next_counters;
        self.tracked = next_tracked;
        self.initialized = true;

        connections.sort_by(|a, b| {
            let a_active = is_active_connection_state(&a.state);
            let b_active = is_active_connection_state(&b.state);
            b_active
                .cmp(&a_active)
                .then_with(|| {
                    let a_rate = a.rx_speed_bytes_sec.unwrap_or(0) + a.tx_speed_bytes_sec.unwrap_or(0);
                    let b_rate = b.rx_speed_bytes_sec.unwrap_or(0) + b.tx_speed_bytes_sec.unwrap_or(0);
                    b_rate.cmp(&a_rate)
                })
                .then_with(|| b.created_at_ms.cmp(&a.created_at_ms))
                .then_with(|| a.process_name.cmp(&b.process_name))
        });

        let recently_closed_vec: Vec<NetworkConnection> =
            self.recently_closed.iter().cloned().collect();

        let statistics = compute_connection_statistics(
            &connections,
            &recently_closed_vec,
            now_ms,
        );
        self.last_statistics = statistics.clone();

        let os_notes = platform_connection_notes(
            snapshot.capabilities.is_elevated,
            snapshot.capabilities.unreadable_process_count,
            snapshot.capabilities.per_process_bytes_supported,
        );

        let monitoring_status = ConnectionMonitoringStatus {
            active: true,
            platform_method: snapshot.capabilities.platform_method.clone(),
            per_connection_bytes_supported: snapshot.capabilities.per_process_bytes_supported,
            packet_counts_supported: false,
            interface_resolution_supported: true,
            is_elevated: snapshot.capabilities.is_elevated,
            unreadable_process_count: snapshot.capabilities.unreadable_process_count,
            limitation_reason: snapshot.capabilities.limitation_reason.clone(),
            os_notes,
            polling_interval_ms,
        };
        self.last_status = monitoring_status.clone();

        let stream_payload = ConnectionsStreamPayload {
            connections: connections.clone(),
            recently_closed: recently_closed_vec,
            statistics,
            monitoring_status,
            new_events: new_events.clone(),
            timestamp: now_ms,
        };

        (connections, new_events, stream_payload)
    }

    pub fn get_statistics(&self) -> ConnectionStatistics {
        self.last_statistics.clone()
    }

    pub fn get_monitoring_status(&self) -> ConnectionMonitoringStatus {
        self.last_status.clone()
    }

    pub fn get_listening_sockets(&self) -> Vec<NetworkConnection> {
        self.tracked
            .values()
            .filter(|t| t.connection.is_listening)
            .map(|t| t.connection.clone())
            .collect()
    }

    pub fn get_connection_details(
        &self,
        connection_id: &str,
        history: &NetworkHistoryStore,
    ) -> Option<ConnectionDetails> {
        let conn = self
            .tracked
            .get(connection_id)
            .map(|t| t.connection.clone())
            .or_else(|| {
                self.recently_closed
                    .iter()
                    .find(|c| c.id == connection_id)
                    .cloned()
            })?;

        let process = conn.process.clone().unwrap_or_else(|| ConnectionProcess {
            pid: conn.pid,
            ppid: None,
            name: conn.process_name.clone(),
            executable_path: conn.executable_path.clone(),
            user: None,
            start_time_secs: None,
            start_time_label: None,
            uptime_seconds: None,
            icon_data_url: conn.icon_data_url.clone(),
            application_key: conn.process_name.to_lowercase(),
            instance_key: format!("{}:0", conn.pid.unwrap_or(0)),
        });

        let traffic_supported =
            conn.rx_bytes_total.is_some() || conn.tx_bytes_total.is_some();
        let traffic_limitation_note = if traffic_supported {
            Some(
                "Byte counters reflect genuine kernel TCP socket accounting; packet counts remain N/A without an eBPF/ETW packet tap."
                    .to_string(),
            )
        } else if conn.protocol.starts_with("UDP") {
            Some(
                "UDP endpoints are stateless datagram sockets; OS socket tables do not provide per-socket byte or packet counters without kernel packet capture."
                    .to_string(),
            )
        } else {
            Some(
                "Per-connection byte and packet counters are unavailable for this socket state or privilege level; SysMon Pro never fabricates or estimates socket bytes from process/interface totals."
                    .to_string(),
            )
        };

        let related_events = history.related_events_for_connection(
            &conn.id,
            conn.pid,
            &conn.remote_address,
            conn.local_port,
        );

        let local_endpoint = ConnectionEndpoint {
            address: conn.local_address.clone(),
            port: Some(conn.local_port),
            address_family: conn.address_family.clone(),
        };
        let remote_endpoint = ConnectionEndpoint {
            address: conn.remote_address.clone(),
            port: conn.remote_port,
            address_family: conn.address_family.clone(),
        };
        let security_indicators = conn.security_indicators.clone();

        Some(ConnectionDetails {
            connection: conn,
            local_endpoint,
            remote_endpoint,
            process,
            traffic_supported,
            traffic_limitation_note,
            related_events,
            security_indicators,
        })
    }

    #[allow(clippy::too_many_arguments)]
    fn make_event(
        event_seq: &mut u64,
        timestamp_ms: u64,
        event_type: &str,
        connection_id: &str,
        protocol: &str,
        address_family: &str,
        local_address: &str,
        local_port: u16,
        remote_address: &str,
        remote_port: Option<u16>,
        previous_state: Option<String>,
        state: &str,
        pid: Option<u32>,
        process_name: &str,
        executable_path: Option<String>,
        interface_name: Option<String>,
        duration_seconds: u64,
    ) -> ConnectionEvent {
        *event_seq = event_seq.wrapping_add(1);
        ConnectionEvent {
            id: format!("ce-{}-{}", timestamp_ms, *event_seq),
            timestamp_ms,
            event_type: event_type.to_string(),
            connection_id: connection_id.to_string(),
            protocol: protocol.to_string(),
            address_family: address_family.to_string(),
            local_address: local_address.to_string(),
            local_port,
            remote_address: remote_address.to_string(),
            remote_port,
            previous_state,
            state: state.to_string(),
            pid,
            process_name: process_name.to_string(),
            executable_path,
            interface_name,
            duration_seconds,
        }
    }
}

fn is_wildcard_remote(addr: &str) -> bool {
    addr.is_empty() || addr == "*" || addr == "0.0.0.0" || addr == "::"
}

fn compute_connection_statistics(
    connections: &[NetworkConnection],
    recently_closed: &[NetworkConnection],
    now_ms: u64,
) -> ConnectionStatistics {
    let mut tcp_total = 0usize;
    let mut tcp_established = 0usize;
    let mut listening_sockets = 0usize;
    let mut udp_endpoints = 0usize;
    let mut other_protocols = 0usize;
    let mut ipv4_count = 0usize;
    let mut ipv6_count = 0usize;
    let mut newly_established_count = 0usize;
    let mut current_activity_count = 0usize;

    let mut state_distribution: HashMap<String, usize> = HashMap::new();
    let mut app_map: HashMap<String, TopAppConnectionsSummary> = HashMap::new();
    let mut remote_map: HashMap<(String, Option<u16>), (usize, HashSet<String>)> = HashMap::new();

    for c in connections {
        *state_distribution.entry(c.state.clone()).or_insert(0) += 1;

        if c.address_family == "IPv6" {
            ipv6_count += 1;
        } else {
            ipv4_count += 1;
        }

        if c.protocol.starts_with("TCP") {
            tcp_total += 1;
            if c.state == "ESTABLISHED" {
                tcp_established += 1;
            }
            if c.is_listening {
                listening_sockets += 1;
            }
            if is_active_connection_state(&c.state) {
                current_activity_count += 1;
            }
        } else if c.protocol.starts_with("UDP") {
            udp_endpoints += 1;
        } else {
            other_protocols += 1;
        }

        if c.status == "new" {
            newly_established_count += 1;
        }

        let app_key = c
            .process
            .as_ref()
            .map(|p| p.application_key.clone())
            .unwrap_or_else(|| c.process_name.to_lowercase());
        let app_entry = app_map
            .entry(app_key.clone())
            .or_insert_with(|| TopAppConnectionsSummary {
                application_key: app_key,
                name: c.process_name.clone(),
                pid: c.pid,
                executable_path: c.executable_path.clone(),
                active_connections: 0,
                total_sockets: 0,
            });
        app_entry.total_sockets += 1;
        if is_active_connection_state(&c.state) {
            app_entry.active_connections += 1;
        }

        if !c.is_listening && !is_wildcard_remote(&c.remote_address) {
            let r_entry = remote_map
                .entry((c.remote_address.clone(), c.remote_port))
                .or_insert_with(|| (0, HashSet::new()));
            r_entry.0 += 1;
            r_entry.1.insert(c.process_name.clone());
        }
    }

    let active_applications_count = app_map.len();
    let top_application = app_map
        .into_values()
        .max_by(|a, b| {
            a.active_connections
                .cmp(&b.active_connections)
                .then_with(|| a.total_sockets.cmp(&b.total_sockets))
        });

    let mut top_remote_endpoints: Vec<TopRemoteEndpointSummary> = remote_map
        .into_iter()
        .map(|((addr, port), (count, apps))| {
            let mut app_list: Vec<String> = apps.into_iter().collect();
            app_list.sort();
            app_list.truncate(4);
            TopRemoteEndpointSummary {
                remote_address: addr,
                remote_port: port,
                connections_count: count,
                applications: app_list,
            }
        })
        .collect();
    top_remote_endpoints.sort_by(|a, b| b.connections_count.cmp(&a.connections_count));
    top_remote_endpoints.truncate(5);

    let closed_cutoff = now_ms.saturating_sub(60_000);
    let recently_closed_count = recently_closed
        .iter()
        .filter(|c| c.last_seen_ms >= closed_cutoff)
        .count();

    ConnectionStatistics {
        total_connections: connections.len(),
        tcp_total,
        tcp_established,
        listening_sockets,
        udp_endpoints,
        other_protocols,
        ipv4_count,
        ipv6_count,
        newly_established_count,
        recently_closed_count,
        current_activity_count,
        active_applications_count,
        top_application,
        top_remote_endpoints,
        state_distribution,
        timestamp: now_ms,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::models::{
        NetworkAttributionCapabilities, NetworkAttributionStatus, RawSocketEntry,
    };

    fn test_snapshot(sockets: Vec<RawSocketEntry>) -> PlatformSocketSnapshot {
        PlatformSocketSnapshot {
            sockets,
            capabilities: NetworkAttributionCapabilities {
                level: "connections_only".to_string(),
                per_process_bytes_supported: false,
                is_elevated: false,
                platform_method: "test".to_string(),
                limitation_reason: None,
                unreadable_process_count: 0,
            },
            attribution_status: NetworkAttributionStatus {
                state: "partially_supported".to_string(),
                label: "Test".to_string(),
                level: "connections_only".to_string(),
                per_process_bytes_supported: false,
                socket_ownership_supported: true,
                is_elevated: false,
                platform_method: "test".to_string(),
                kernel_support: "test".to_string(),
                limitation_reason: None,
                remediation_hint: None,
                unreadable_process_count: 0,
            },
        }
    }

    fn raw_sock(
        protocol: &str,
        local_port: u16,
        remote_address: &str,
        remote_port: Option<u16>,
        state: &str,
        pid: Option<u32>,
        inode: Option<u64>,
    ) -> RawSocketEntry {
        RawSocketEntry {
            protocol: protocol.to_string(),
            local_address: "192.168.1.10".to_string(),
            local_port,
            remote_address: remote_address.to_string(),
            remote_port,
            state: state.to_string(),
            pid,
            uid: Some(1000),
            inode,
            is_loopback: false,
            rx_bytes: None,
            tx_bytes: None,
            interface_index: None,
            packets_rx: None,
            packets_tx: None,
        }
    }

    #[test]
    fn test_connection_monitor_lifecycle_events_and_no_fabricated_bytes() {
        let mut monitor = ConnectionMonitor::new();
        let mut tracker = ProcessNetworkTracker::new();
        let sys = System::new();
        let ifaces: Vec<NetworkInterface> = Vec::new();

        // Tick 1 (baseline): suppresses startup flood events and keeps unavailable bytes as None
        let s1 = test_snapshot(vec![raw_sock(
            "TCP",
            51000,
            "93.184.216.34",
            Some(443),
            "SYN_SENT",
            Some(100),
            Some(1001),
        )]);
        let (conns1, evts1, _) = monitor.update(&s1, &ifaces, &sys, &mut tracker, 1_000, 2_000);
        assert!(evts1.is_empty());
        assert_eq!(conns1.len(), 1);
        assert_eq!(conns1[0].rx_bytes_total, None);
        assert_eq!(conns1[0].tx_bytes_total, None);

        // Tick 2: transition existing TCP socket -> ESTABLISHED, plus new listening TCP & new UDP endpoint
        let s2 = test_snapshot(vec![
            raw_sock("TCP", 51000, "93.184.216.34", Some(443), "ESTABLISHED", Some(100), Some(1001)),
            raw_sock("TCP", 8080, "0.0.0.0", None, "LISTEN", Some(200), Some(1002)),
            raw_sock("UDP", 5353, "*", None, "UNCONN", Some(300), Some(1003)),
        ]);
        let (_, evts2, _) = monitor.update(&s2, &ifaces, &sys, &mut tracker, 3_000, 2_000);
        let types2: Vec<&str> = evts2.iter().map(|e| e.event_type.as_str()).collect();
        assert!(types2.contains(&"tcp_established"));
        assert!(types2.contains(&"listening_socket_opened"));
        assert!(types2.contains(&"udp_endpoint_appeared"));

        // Tick 3: inode 1001 hands off to PID 101 (process_changed), UDP 1003 disappears (process_terminated when sys has no PID 300)
        let s3 = test_snapshot(vec![
            raw_sock("TCP", 51000, "93.184.216.34", Some(443), "ESTABLISHED", Some(101), Some(1001)),
            raw_sock("TCP", 8080, "0.0.0.0", None, "LISTEN", Some(200), Some(1002)),
        ]);
        let (_, evts3, _) = monitor.update(&s3, &ifaces, &sys, &mut tracker, 5_000, 2_000);
        let types3: Vec<&str> = evts3.iter().map(|e| e.event_type.as_str()).collect();
        assert!(types3.contains(&"process_changed"));
        assert!(types3.contains(&"process_terminated"));
    }
}
