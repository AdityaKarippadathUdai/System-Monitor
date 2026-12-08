use super::models::{
    LatencyMeasurement, NetworkStabilityEvent, NetworkStabilityState, NetworkStabilityStatus,
    ProbeTargetKind, TargetReachabilityStatus,
};
use std::collections::HashMap;

pub struct StabilityTracker {
    state: NetworkStabilityState,
    consecutive_failures: u32,
    interruption_count: u32,
    total_probes: u64,
    healthy_probes: u64,
    last_interruption_ms: Option<u64>,
    last_recovery_secs: Option<f64>,
    interruption_started_ms: Option<u64>,
    targets: HashMap<String, TargetReachabilityStatus>,
    events: Vec<NetworkStabilityEvent>,
    seq: u64,
}

impl StabilityTracker {
    pub fn new() -> Self {
        Self {
            state: NetworkStabilityState::NotTested,
            consecutive_failures: 0,
            interruption_count: 0,
            total_probes: 0,
            healthy_probes: 0,
            last_interruption_ms: None,
            last_recovery_secs: None,
            interruption_started_ms: None,
            targets: HashMap::new(),
            events: Vec::new(),
            seq: 1,
        }
    }

    pub fn load_events(&mut self, events: Vec<NetworkStabilityEvent>) {
        self.events = events;
    }

    pub fn events(&self) -> &[NetworkStabilityEvent] {
        &self.events
    }

    pub fn clear_events(&mut self) {
        self.events.clear();
        self.interruption_count = 0;
        self.total_probes = 0;
        self.healthy_probes = 0;
        self.consecutive_failures = 0;
        self.last_interruption_ms = None;
        self.last_recovery_secs = None;
        self.interruption_started_ms = None;
    }

    pub fn record_probe_batch(&mut self, batch: &[LatencyMeasurement], now_ms: u64) -> Option<NetworkStabilityEvent> {
        if batch.is_empty() {
            return None;
        }
        self.total_probes += 1;

        for m in batch {
            self.targets.insert(
                m.target_id.clone(),
                TargetReachabilityStatus {
                    target_id: m.target_id.clone(),
                    label: m.target_label.clone(),
                    host: m.target_host.clone(),
                    kind: m.kind,
                    method: m.method,
                    reachable: Some(m.success),
                    last_rtt_ms: m.rtt_ms,
                    last_checked_ms: Some(m.timestamp_ms),
                    error: m.error.clone(),
                },
            );
        }

        let gateway_probes: Vec<&LatencyMeasurement> = batch
            .iter()
            .filter(|m| m.kind == ProbeTargetKind::Gateway)
            .collect();
        let dns_probes: Vec<&LatencyMeasurement> = batch
            .iter()
            .filter(|m| m.kind == ProbeTargetKind::DnsServer)
            .collect();
        let internet_probes: Vec<&LatencyMeasurement> = batch
            .iter()
            .filter(|m| {
                matches!(
                    m.kind,
                    ProbeTargetKind::InternetEndpoint | ProbeTargetKind::TestServer | ProbeTargetKind::Custom
                )
            })
            .collect();

        let gateway_up = if gateway_probes.is_empty() {
            None
        } else {
            Some(gateway_probes.iter().any(|m| m.success))
        };
        let dns_up = if dns_probes.is_empty() {
            None
        } else {
            Some(dns_probes.iter().any(|m| m.success))
        };
        let internet_up = if internet_probes.is_empty() {
            None
        } else {
            Some(internet_probes.iter().any(|m| m.success))
        };

        let failed_labels: Vec<String> = batch
            .iter()
            .filter(|m| !m.success)
            .map(|m| m.target_label.clone())
            .collect();

        // Multi-target evaluation: a single endpoint failing never marks the host offline
        let next_state = match (gateway_up, internet_up, dns_up) {
            (Some(false), Some(false), _) => NetworkStabilityState::Offline,
            (_, Some(false), _) if internet_probes.len() >= 2 => NetworkStabilityState::Offline,
            (_, Some(false), _) => NetworkStabilityState::Degraded,
            (_, Some(true), Some(false)) => NetworkStabilityState::DnsDegraded,
            (Some(true), _, _) | (_, Some(true), _) => {
                if !failed_labels.is_empty() {
                    NetworkStabilityState::Degraded
                } else {
                    NetworkStabilityState::Connected
                }
            }
            _ => NetworkStabilityState::Connected,
        };

        if matches!(
            next_state,
            NetworkStabilityState::Connected | NetworkStabilityState::Degraded | NetworkStabilityState::DnsDegraded
        ) && internet_up != Some(false)
        {
            self.healthy_probes += 1;
            self.consecutive_failures = 0;
        } else {
            self.consecutive_failures += 1;
        }

        let mut emitted = None;
        if next_state != self.state {
            self.seq += 1;
            let recovery_secs = if next_state == NetworkStabilityState::Connected {
                self.interruption_started_ms
                    .take()
                    .map(|st| ((now_ms.saturating_sub(st) as f64 / 1000.0) * 100.0).round() / 100.0)
            } else {
                None
            };
            if let Some(rec) = recovery_secs {
                self.last_recovery_secs = Some(rec);
            }
            if matches!(next_state, NetworkStabilityState::Offline | NetworkStabilityState::Degraded | NetworkStabilityState::DnsDegraded)
                && self.interruption_started_ms.is_none()
            {
                self.interruption_count += 1;
                self.last_interruption_ms = Some(now_ms);
                self.interruption_started_ms = Some(now_ms);
            }

            let evt = NetworkStabilityEvent {
                id: format!("stab-{}-{}", now_ms, self.seq),
                timestamp_ms: now_ms,
                from_state: self.state,
                to_state: next_state,
                title: format!(
                    "Stability changed: {} -> {}",
                    state_label(self.state),
                    state_label(next_state)
                ),
                detail: if failed_labels.is_empty() {
                    "All configured reachability probes succeeded.".to_string()
                } else {
                    format!("Affected probe targets: {}", failed_labels.join(", "))
                },
                recovery_duration_secs: recovery_secs,
                affected_targets: failed_labels,
            };
            self.events.insert(0, evt.clone());
            if self.events.len() > 300 {
                self.events.truncate(300);
            }
            emitted = Some(evt);
            self.state = next_state;
        }
        emitted
    }

    pub fn snapshot(&self) -> NetworkStabilityStatus {
        let mut target_statuses: Vec<TargetReachabilityStatus> = self.targets.values().cloned().collect();
        target_statuses.sort_by(|a, b| a.label.cmp(&b.label));

        let gateway_reachable = latest_group_up(&target_statuses, ProbeTargetKind::Gateway);
        let dns_available = latest_group_up(&target_statuses, ProbeTargetKind::DnsServer);
        let internet_reachable = if target_statuses.iter().any(|t| {
            matches!(
                t.kind,
                ProbeTargetKind::InternetEndpoint | ProbeTargetKind::TestServer | ProbeTargetKind::Custom
            )
        }) {
            Some(target_statuses.iter().any(|t| {
                matches!(
                    t.kind,
                    ProbeTargetKind::InternetEndpoint | ProbeTargetKind::TestServer | ProbeTargetKind::Custom
                ) && t.reachable == Some(true)
            }))
        } else {
            None
        };

        let uptime_percent = if self.total_probes > 0 {
            Some(((self.healthy_probes as f64 / self.total_probes as f64) * 100.0 * 100.0).round() / 100.0)
        } else {
            None
        };

        NetworkStabilityStatus {
            state: self.state,
            label: state_label(self.state).to_string(),
            gateway_reachable,
            dns_available,
            internet_reachable,
            consecutive_failures: self.consecutive_failures,
            interruption_count: self.interruption_count,
            uptime_percent,
            last_interruption_ms: self.last_interruption_ms,
            last_recovery_secs: self.last_recovery_secs,
            total_probes: self.total_probes,
            target_statuses,
            recent_events: self.events.iter().take(40).cloned().collect(),
            disclaimer: "Multi-target probing distinguishes single-endpoint or ICMP blocks from local gateway or DNS outage.".to_string(),
        }
    }
}

fn latest_group_up(items: &[TargetReachabilityStatus], kind: ProbeTargetKind) -> Option<bool> {
    let matches: Vec<&TargetReachabilityStatus> = items.iter().filter(|t| t.kind == kind).collect();
    if matches.is_empty() {
        None
    } else {
        Some(matches.iter().any(|t| t.reachable == Some(true)))
    }
}

fn state_label(state: NetworkStabilityState) -> &'static str {
    match state {
        NetworkStabilityState::NotTested => "Not Tested",
        NetworkStabilityState::Connected => "Connected",
        NetworkStabilityState::Degraded => "Degraded",
        NetworkStabilityState::DnsDegraded => "DNS Degraded",
        NetworkStabilityState::Offline => "Offline",
    }
}
