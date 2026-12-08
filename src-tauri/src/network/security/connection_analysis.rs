use super::endpoint_history::classify_ip_range;
use super::models::{
    DetectionKind, IpAddressRange, SecurityAlert, SecurityBaseline, SecurityCategory,
    SecurityEvidence, SecurityRuleConfig,
};
use super::port_monitor::SecurityFindingCandidate;
use crate::network::models::{ConnectionEvent, NetworkConnection};
use std::collections::{HashMap, HashSet, VecDeque};

/// Uncommon / legacy / remote-admin destination ports that merit contextual visibility
/// when initiated outbound to non-loopback endpoints.
/// Standard web/TLS ports (80, 443, 8443) and ephemeral high client ports are never treated as suspicious alone.
const UNUSUAL_OUTBOUND_SERVICE_PORTS: &[(u16, &str)] = &[
    (21, "FTP"),
    (23, "Telnet (unencrypted)"),
    (135, "MSRPC"),
    (139, "NetBIOS Session"),
    (445, "SMB"),
    (1433, "MSSQL"),
    (3389, "RDP"),
    (4444, "Non-standard reverse listener port 4444"),
    (5555, "ADB / non-standard remote port 5555"),
    (5900, "VNC"),
    (6667, "IRC"),
    (6697, "IRC/TLS"),
];

#[derive(Debug, Default)]
pub struct ConnectionSecurityAnalyzer {
    known_active_apps: HashSet<String>,
    recent_new_conn_timestamps: HashMap<String, VecDeque<u64>>,
}

impl ConnectionSecurityAnalyzer {
    pub fn evaluate(
        &mut self,
        connections: &[NetworkConnection],
        new_events: &[ConnectionEvent],
        baseline: &SecurityBaseline,
        active_alerts: &[SecurityAlert],
        rules: &HashMap<String, SecurityRuleConfig>,
        now_ms: u64,
    ) -> Vec<SecurityFindingCandidate> {
        let mut findings = Vec::new();

        // Endpoints linked to existing active alerts on this host
        let alerted_ips: HashSet<String> = active_alerts
            .iter()
            .filter(|a| a.status.is_active())
            .filter_map(|a| a.primary_evidence.remote_address.clone())
            .collect();

        // 1. Track newly opened connection events in sliding 60s window per app for churn detection
        let cutoff_60s = now_ms.saturating_sub(60_000);
        for ev in new_events {
            if matches!(
                ev.event_type.as_str(),
                "tcp_established" | "tcp_state_changed" | "udp_endpoint_appeared"
            ) {
                let app_key = ev.process_name.to_lowercase();
                let queue = self.recent_new_conn_timestamps.entry(app_key).or_default();
                queue.push_back(ev.timestamp_ms.max(now_ms));
            }
        }
        for q in self.recent_new_conn_timestamps.values_mut() {
            while q.front().map(|ts| *ts < cutoff_60s).unwrap_or(false) {
                q.pop_front();
            }
        }

        let mut syn_failures_by_app: HashMap<String, (usize, &NetworkConnection)> = HashMap::new();
        let mut all_conns_by_app: HashMap<String, (usize, &NetworkConnection)> = HashMap::new();

        for conn in connections {
            if conn.is_listening {
                continue;
            }
            let app_key = conn
                .process
                .as_ref()
                .map(|p| p.application_key.clone())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| conn.process_name.to_lowercase());

            let entry = all_conns_by_app.entry(app_key.clone()).or_insert((0, conn));
            entry.0 += 1;

            let remote_range = classify_ip_range(&conn.remote_address);
            let is_public = remote_range == IpAddressRange::Public;

            // Rule A: Observable SYN_SENT / failed handshake / retry accumulation
            if matches!(conn.state.as_str(), "SYN_SENT" | "SYN_RECV") {
                let fentry = syn_failures_by_app.entry(app_key.clone()).or_insert((0, conn));
                fentry.0 += 1;
            }

            // Rule B: Connection to an endpoint that already has prior active local alerts
            if !conn.remote_address.is_empty()
                && conn.remote_address != "*"
                && alerted_ips.contains(&conn.remote_address)
            {
                if let Some(rule) = rules.get("conn_alert_linked_endpoint") {
                    if rule.enabled {
                        findings.push(SecurityFindingCandidate {
                            dedup_key: format!("conn_alerted_ep:{}:{}", app_key, conn.remote_address),
                            rule_id: rule.id.clone(),
                            rule_name: "Activity To Endpoint Linked With Prior Alerts".to_string(),
                            category: SecurityCategory::Connection,
                            severity: rule.severity,
                            detection_kind: DetectionKind::RuleBased,
                            title: format!(
                                "{} communicating with previously alerted endpoint {}",
                                conn.process_name, conn.remote_address
                            ),
                            description: format!(
                                "{} (PID {}) has an active {} socket to {} which is already linked with an unresolved local alert.",
                                conn.process_name,
                                conn.pid.map(|p| p.to_string()).unwrap_or_else(|| "unknown".to_string()),
                                conn.protocol,
                                conn.remote_address
                            ),
                            caveat: Some(
                                "Correlation is based solely on local alert history; verify whether the destination belongs to a shared CDN or cloud provider."
                                    .to_string(),
                            ),
                            recommendation: "Inspect the related alert and endpoint history, or allowlist the endpoint if verified.".to_string(),
                            source_module: "Connection Security Analyzer".to_string(),
                            evidence: build_conn_evidence(conn, &app_key),
                        });
                    }
                }
            }

            // Rule C: Unusual outbound legacy / administrative service port
            if is_public {
                if let Some(rport) = conn.remote_port {
                    if let Some((_, svc_name)) = UNUSUAL_OUTBOUND_SERVICE_PORTS
                        .iter()
                        .find(|(p, _)| *p == rport)
                    {
                        if let Some(rule) = rules.get("conn_unusual_outbound_port") {
                            if rule.enabled {
                                findings.push(SecurityFindingCandidate {
                                    dedup_key: format!(
                                        "conn_unusual_port:{}:{}:{}",
                                        app_key, conn.remote_address, rport
                                    ),
                                    rule_id: rule.id.clone(),
                                    rule_name: "Non-Standard Outbound Service Port".to_string(),
                                    category: SecurityCategory::Connection,
                                    severity: rule.severity,
                                    detection_kind: DetectionKind::RuleBased,
                                    title: format!(
                                        "Outbound {} connection to {} ({}:{})",
                                        svc_name, conn.process_name, conn.remote_address, rport
                                    ),
                                    description: format!(
                                        "{} established a {} connection to public IP {}:{} ({}).",
                                        conn.process_name, conn.protocol, conn.remote_address, rport, svc_name
                                    ),
                                    caveat: Some(
                                        "Administrative and remote-access tools legitimately use these ports; high ephemeral ports alone are never flagged."
                                            .to_string(),
                                    ),
                                    recommendation: "Confirm this outbound service port matches intended software or add an allowlist exception.".to_string(),
                                    source_module: "Connection Security Analyzer".to_string(),
                                    evidence: build_conn_evidence(conn, &app_key),
                                });
                            }
                        }
                    }
                }
            }

            // Rule D: Previously inactive process initiating public network activity (after baseline ready)
            if is_public && baseline.ready && !self.known_active_apps.contains(&app_key) {
                if let Some(rule) = rules.get("conn_newly_active_process") {
                    if rule.enabled && !baseline.process_profiles.contains_key(&app_key) {
                        findings.push(SecurityFindingCandidate {
                            dedup_key: format!("conn_new_app:{}", app_key),
                            rule_id: rule.id.clone(),
                            rule_name: "Previously Inactive Process Network Activity".to_string(),
                            category: SecurityCategory::Connection,
                            severity: rule.severity,
                            detection_kind: DetectionKind::RuleBased,
                            title: format!(
                                "Previously idle process {} opened public connection",
                                conn.process_name
                            ),
                            description: format!(
                                "{} initiated external {} communication with {}:{} after local baseline observation.",
                                conn.process_name,
                                conn.protocol,
                                conn.remote_address,
                                conn.remote_port.map(|p| p.to_string()).unwrap_or_else(|| "-".to_string())
                            ),
                            caveat: Some(
                                "Updaters, background helpers, and newly launched user apps trigger this informational notice."
                                    .to_string(),
                            ),
                            recommendation: "No action required unless this executable is unfamiliar.".to_string(),
                            source_module: "Connection Security Analyzer".to_string(),
                            evidence: build_conn_evidence(conn, &app_key),
                        });
                    }
                }
            }

            if is_public {
                self.known_active_apps.insert(app_key);
            }
        }

        // Rule E: Repeated connection attempts / churn per process in 60s
        if let Some(rule) = rules.get("conn_repeated_attempts") {
            if rule.enabled {
                let threshold = rule.threshold_value.unwrap_or(25.0).max(5.0) as usize;
                for (app_key, (_count, sample_conn)) in &all_conns_by_app {
                    let proc_lc = sample_conn.process_name.to_lowercase();
                    let recent_burst = self
                        .recent_new_conn_timestamps
                        .get(&proc_lc)
                        .map(|q| q.len())
                        .unwrap_or(0);
                    if recent_burst >= threshold {
                        let mut ev = build_conn_evidence(sample_conn, app_key);
                        ev.observed_metric = Some("new_connections_60s".to_string());
                        ev.observed_value = Some(recent_burst as f64);
                        ev.threshold_value = Some(threshold as f64);

                        findings.push(SecurityFindingCandidate {
                            dedup_key: format!("conn_churn:{}", app_key),
                            rule_id: rule.id.clone(),
                            rule_name: "Repeated Connection Attempts / High Churn".to_string(),
                            category: SecurityCategory::Connection,
                            severity: rule.severity,
                            detection_kind: DetectionKind::RuleBased,
                            title: format!(
                                "High connection churn by {} ({} in 60s)",
                                sample_conn.process_name, recent_burst
                            ),
                            description: format!(
                                "{} opened {} connections in the last 60 seconds (threshold: {}).",
                                sample_conn.process_name, recent_burst, threshold
                            ),
                            caveat: Some(
                                "Web browsers loading rich pages and package managers frequently open bursts of connections."
                                    .to_string(),
                            ),
                            recommendation: "Check the Connection Inspector for this application if the rate is unexpected.".to_string(),
                            source_module: "Connection Security Analyzer".to_string(),
                            evidence: ev,
                        });
                    }
                }
            }
        }

        // Rule F: Repeated SYN / failed handshake accumulation
        if let Some(rule) = rules.get("conn_repeated_failures") {
            if rule.enabled {
                let threshold = rule.threshold_value.unwrap_or(10.0).max(2.0) as usize;
                for (app_key, (syn_count, sample_conn)) in syn_failures_by_app {
                    if syn_count >= threshold {
                        let mut ev = build_conn_evidence(sample_conn, &app_key);
                        ev.observed_metric = Some("pending_syn_sockets".to_string());
                        ev.observed_value = Some(syn_count as f64);
                        ev.threshold_value = Some(threshold as f64);

                        findings.push(SecurityFindingCandidate {
                            dedup_key: format!("conn_syn_fail:{}", app_key),
                            rule_id: rule.id.clone(),
                            rule_name: "Repeated Connection Failures / SYN Backlog".to_string(),
                            category: SecurityCategory::Connection,
                            severity: rule.severity,
                            detection_kind: DetectionKind::RuleBased,
                            title: format!(
                                "{} has {} pending SYN / stalled handshakes",
                                sample_conn.process_name, syn_count
                            ),
                            description: format!(
                                "{} currently holds {} sockets in SYN_SENT/SYN_RECV state (threshold: {}).",
                                sample_conn.process_name, syn_count, threshold
                            ),
                            caveat: Some(
                                "Network outages, firewalls, or unreachable upstream servers can trigger legitimate retry backlogs."
                                    .to_string(),
                            ),
                            recommendation: "Verify target service reachability or inspect retry behavior in the application.".to_string(),
                            source_module: "Connection Security Analyzer".to_string(),
                            evidence: ev,
                        });
                    }
                }
            }
        }

        findings
    }
}

fn build_conn_evidence(conn: &NetworkConnection, app_key: &str) -> SecurityEvidence {
    SecurityEvidence {
        process_name: Some(conn.process_name.clone()),
        application_key: Some(app_key.to_string()),
        executable_path: conn.executable_path.clone(),
        pid: conn.pid,
        local_address: Some(conn.local_address.clone()),
        local_port: Some(conn.local_port),
        remote_address: if conn.remote_address.is_empty() || conn.remote_address == "*" {
            None
        } else {
            Some(conn.remote_address.clone())
        },
        remote_port: conn.remote_port,
        protocol: Some(conn.protocol.clone()),
        connection_state: Some(conn.state.clone()),
        interface_name: conn.interface_name.clone(),
        connection_id: Some(conn.id.clone()),
        timestamp_ms: Some(conn.last_seen_ms),
        ..SecurityEvidence::default()
    }
}
