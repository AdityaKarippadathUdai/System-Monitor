use super::models::{
    DetectionKind, ListeningPortEvent, ListeningPortRecord, PortClassification,
    PortSecuritySnapshot, SecurityCategory, SecurityEvidence, SecurityRuleConfig,
    SecuritySeverity,
};
use crate::network::models::NetworkConnection;
use std::collections::{HashMap, VecDeque};

const MAX_PORT_EVENTS: usize = 300;
const MAX_PORT_RECORDS: usize = 500;

#[derive(Debug, Clone)]
pub struct SecurityFindingCandidate {
    pub dedup_key: String,
    pub rule_id: String,
    pub rule_name: String,
    pub category: SecurityCategory,
    pub severity: SecuritySeverity,
    pub detection_kind: DetectionKind,
    pub title: String,
    pub description: String,
    pub caveat: Option<String>,
    pub recommendation: String,
    pub source_module: String,
    pub evidence: SecurityEvidence,
}

#[derive(Debug, Clone, Default)]
pub struct PortSecurityMonitor {
    pub records: HashMap<String, ListeningPortRecord>,
    pub events: VecDeque<ListeningPortEvent>,
    pub user_classifications: HashMap<String, PortClassification>,
    initialized: bool,
    event_seq: u64,
}

impl PortSecurityMonitor {
    pub fn from_persisted(
        records: Vec<ListeningPortRecord>,
        events: Vec<ListeningPortEvent>,
        user_classifications: HashMap<String, PortClassification>,
    ) -> Self {
        let mut map = HashMap::new();
        for mut r in records {
            r.active_now = false;
            map.insert(r.id.clone(), r);
        }
        Self {
            records: map,
            events: events.into_iter().collect(),
            user_classifications,
            initialized: false,
            event_seq: 1,
        }
    }

    pub fn set_classification(&mut self, port_key: &str, classification: PortClassification) -> Option<ListeningPortRecord> {
        self.user_classifications
            .insert(port_key.to_string(), classification);
        if let Some(rec) = self.records.get_mut(port_key) {
            rec.classification = classification;
            rec.user_classified = true;
            return Some(rec.clone());
        }
        // Also allow classifying by port number alone
        let mut updated: Option<ListeningPortRecord> = None;
        for rec in self.records.values_mut() {
            if rec.id == port_key || format!("{}:{}", rec.protocol, rec.port) == port_key {
                rec.classification = classification;
                rec.user_classified = true;
                self.user_classifications.insert(rec.id.clone(), classification);
                updated = Some(rec.clone());
            }
        }
        updated
    }

    pub fn evaluate(
        &mut self,
        connections: &[NetworkConnection],
        rules: &HashMap<String, SecurityRuleConfig>,
        now_ms: u64,
    ) -> Vec<SecurityFindingCandidate> {
        let mut findings = Vec::new();
        let mut current_map: HashMap<String, &NetworkConnection> = HashMap::new();

        for conn in connections {
            let is_tcp_listen = conn.protocol.eq_ignore_ascii_case("TCP") && conn.is_listening;
            let is_udp_bound = conn.protocol.eq_ignore_ascii_case("UDP") && conn.local_port > 0;
            if !is_tcp_listen && !is_udp_bound {
                continue;
            }
            let key = port_record_key(&conn.protocol, &conn.local_address, conn.local_port);
            current_map.entry(key).or_insert(conn);
        }

        // Mark previously active endpoints inactive if disappeared
        let mut disappeared: Vec<(String, String, u16, String, String)> = Vec::new();
        for (key, rec) in self.records.iter_mut() {
            if rec.active_now && !current_map.contains_key(key) {
                rec.active_now = false;
                disappeared.push((
                    rec.protocol.clone(),
                    rec.bind_address.clone(),
                    rec.port,
                    rec.process_name.clone(),
                    rec.id.clone(),
                ));
            }
        }

        for (protocol, bind_address, port, process_name, _) in disappeared {
            self.push_event(
                now_ms,
                "listening_port_closed",
                &protocol,
                port,
                &bind_address,
                &process_name,
                None,
                format!("{} listener {}:{} ({}) stopped listening", protocol, bind_address, port, process_name),
            );
        }

        for (key, conn) in current_map {
            let protocol = conn.protocol.to_uppercase();
            let exposure_scope = classify_exposure(&conn.local_address);
            let app_key = conn
                .process
                .as_ref()
                .map(|p| p.application_key.clone())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| conn.process_name.to_lowercase());
            let service_hint = known_service_hint(&protocol, conn.local_port);

            if let Some(existing) = self.records.get_mut(&key) {
                let proc_changed = existing.application_key != app_key
                    || (existing.executable_path != conn.executable_path
                        && conn.executable_path.is_some());
                let was_inactive = !existing.active_now;
                let prev_proc = existing.process_name.clone();

                existing.pid = conn.pid;
                existing.process_name = conn.process_name.clone();
                existing.application_key = app_key.clone();
                existing.executable_path = conn.executable_path.clone();
                existing.interface_name = conn.interface_name.clone();
                existing.last_seen_ms = now_ms;
                existing.active_now = true;

                if proc_changed {
                    let note = format!(
                        "Owning process changed from '{}' to '{}' on {} {}:{}",
                        prev_proc, conn.process_name, protocol, conn.local_address, conn.local_port
                    );
                    existing.change_note = Some(note.clone());
                    let existing_classification = existing.classification;
                    let ev = ListeningPortEvent {
                        id: self.next_event_id(now_ms),
                        timestamp_ms: now_ms,
                        event_type: "listening_process_changed".to_string(),
                        protocol: protocol.clone(),
                        port: conn.local_port,
                        bind_address: conn.local_address.clone(),
                        process_name: conn.process_name.clone(),
                        previous_process_name: Some(prev_proc.clone()),
                        detail: note.clone(),
                    };
                    self.push_raw_event(ev);

                    if existing_classification != PortClassification::Ignored {
                        if let Some(rule) = rules.get("port_process_or_binding_changed") {
                            if rule.enabled {
                                findings.push(SecurityFindingCandidate {
                                    dedup_key: format!("port_proc_chg:{}:{}:{}", protocol, conn.local_port, app_key),
                                    rule_id: rule.id.clone(),
                                    rule_name: "Listening Port Process or Binding Changed".to_string(),
                                    category: SecurityCategory::PortService,
                                    severity: rule.severity,
                                    detection_kind: DetectionKind::RuleBased,
                                    title: format!(
                                        "Port {} ({}) process changed to {}",
                                        conn.local_port, protocol, conn.process_name
                                    ),
                                    description: note,
                                    caveat: Some(
                                        "Process restarts, worker respawns, or local proxy handoffs can legitimately rebind the same port."
                                            .to_string(),
                                    ),
                                    recommendation: "Verify the executable path and confirm the new service process is expected.".to_string(),
                                    source_module: "Port & Service Monitor".to_string(),
                                    evidence: build_port_evidence(conn, &app_key),
                                });
                            }
                        }
                    }
                } else if was_inactive {
                    self.push_event(
                        now_ms,
                        "listening_port_reopened",
                        &protocol,
                        conn.local_port,
                        &conn.local_address,
                        &conn.process_name,
                        None,
                        format!(
                            "{} listener {}:{} ({}) became active again",
                            protocol, conn.local_address, conn.local_port, conn.process_name
                        ),
                    );
                }
            } else {
                let default_class = default_port_classification(
                    &protocol,
                    conn.local_port,
                    &exposure_scope,
                    service_hint.is_some(),
                );
                let user_class = self.user_classifications.get(&key).copied();
                let classification = user_class.unwrap_or(default_class);

                let record = ListeningPortRecord {
                    id: key.clone(),
                    protocol: protocol.clone(),
                    address_family: conn.address_family.clone(),
                    bind_address: conn.local_address.clone(),
                    port: conn.local_port,
                    pid: conn.pid,
                    process_name: conn.process_name.clone(),
                    application_key: app_key.clone(),
                    executable_path: conn.executable_path.clone(),
                    interface_name: conn.interface_name.clone(),
                    exposure_scope: exposure_scope.clone(),
                    classification,
                    user_classified: user_class.is_some(),
                    service_hint: service_hint.map(|s| s.to_string()),
                    first_seen_ms: now_ms,
                    last_seen_ms: now_ms,
                    active_now: true,
                    change_note: None,
                };
                self.records.insert(key.clone(), record);

                if self.initialized {
                    self.push_event(
                        now_ms,
                        "listening_port_opened",
                        &protocol,
                        conn.local_port,
                        &conn.local_address,
                        &conn.process_name,
                        None,
                        format!(
                            "New {} listener on {}:{} ({})",
                            protocol, conn.local_address, conn.local_port, conn.process_name
                        ),
                    );

                    if classification != PortClassification::Ignored
                        && classification != PortClassification::Expected
                    {
                        if exposure_scope == "Wildcard / All Interfaces"
                            && service_hint.is_none()
                        {
                            if let Some(rule) = rules.get("port_unexpected_wildcard") {
                                if rule.enabled {
                                    findings.push(SecurityFindingCandidate {
                                        dedup_key: format!("port_wildcard:{}:{}:{}", protocol, conn.local_port, app_key),
                                        rule_id: rule.id.clone(),
                                        rule_name: "Non-Standard Public / Wildcard Listening Port".to_string(),
                                        category: SecurityCategory::PortService,
                                        severity: rule.severity,
                                        detection_kind: DetectionKind::RuleBased,
                                        title: format!(
                                            "Wildcard {} listening socket on port {} ({})",
                                            protocol, conn.local_port, conn.process_name
                                        ),
                                        description: format!(
                                            "{} bound {} port {} on {} (all interfaces).",
                                            conn.process_name, protocol, conn.local_port, conn.local_address
                                        ),
                                        caveat: Some(
                                            "OS firewall or NAT rules may still block external access; SysMon Pro does not probe external reachability."
                                                .to_string(),
                                        ),
                                        recommendation: "Confirm this listener is intentional or mark the port as Expected/Allowlisted.".to_string(),
                                        source_module: "Port & Service Monitor".to_string(),
                                        evidence: build_port_evidence(conn, &app_key),
                                    });
                                }
                            }
                        } else if let Some(rule) = rules.get("port_new_listening") {
                            if rule.enabled && protocol == "TCP" {
                                findings.push(SecurityFindingCandidate {
                                    dedup_key: format!("port_new:{}:{}:{}", protocol, conn.local_port, app_key),
                                    rule_id: rule.id.clone(),
                                    rule_name: "New Listening Port / Service Exposed".to_string(),
                                    category: SecurityCategory::PortService,
                                    severity: rule.severity,
                                    detection_kind: DetectionKind::RuleBased,
                                    title: format!(
                                        "New {} listening port {} ({})",
                                        protocol, conn.local_port, conn.process_name
                                    ),
                                    description: format!(
                                        "{} opened {} listening socket on {}:{} ({}).",
                                        conn.process_name,
                                        protocol,
                                        conn.local_address,
                                        conn.local_port,
                                        exposure_scope
                                    ),
                                    caveat: Some(
                                        "Development servers, IDE helpers, and local IPC listeners commonly open new ports."
                                            .to_string(),
                                    ),
                                    recommendation: "Review the owning executable path and classify as Expected or Ignore if authorized.".to_string(),
                                    source_module: "Port & Service Monitor".to_string(),
                                    evidence: build_port_evidence(conn, &app_key),
                                });
                            }
                        }
                    }
                }
            }
        }

        // Bound map size
        if self.records.len() > MAX_PORT_RECORDS {
            let mut inactive: Vec<(String, u64)> = self
                .records
                .iter()
                .filter(|(_, r)| !r.active_now)
                .map(|(k, r)| (k.clone(), r.last_seen_ms))
                .collect();
            inactive.sort_by_key(|(_, ts)| *ts);
            let remove_count = self.records.len().saturating_sub(MAX_PORT_RECORDS);
            for (k, _) in inactive.into_iter().take(remove_count) {
                self.records.remove(&k);
            }
        }

        self.initialized = true;
        findings
    }

    pub fn snapshot(&self, now_ms: u64) -> PortSecuritySnapshot {
        let mut list: Vec<ListeningPortRecord> = self.records.values().cloned().collect();
        list.sort_by(|a, b| {
            b.active_now
                .cmp(&a.active_now)
                .then_with(|| a.port.cmp(&b.port))
                .then_with(|| a.protocol.cmp(&b.protocol))
        });

        let active: Vec<&ListeningPortRecord> = list.iter().filter(|r| r.active_now).collect();
        PortSecuritySnapshot {
            total_active: active.len(),
            expected_count: active
                .iter()
                .filter(|r| r.classification == PortClassification::Expected)
                .count(),
            custom_count: active
                .iter()
                .filter(|r| r.classification == PortClassification::Custom)
                .count(),
            review_required_count: active
                .iter()
                .filter(|r| r.classification == PortClassification::RequiresReview)
                .count(),
            ignored_count: active
                .iter()
                .filter(|r| r.classification == PortClassification::Ignored)
                .count(),
            listening_ports: list,
            recent_events: self.events.iter().cloned().collect(),
            timestamp_ms: now_ms,
        }
    }

    fn next_event_id(&mut self, now_ms: u64) -> String {
        self.event_seq = self.event_seq.saturating_add(1);
        format!("pevt-{}-{}", now_ms, self.event_seq)
    }

    fn push_event(
        &mut self,
        now_ms: u64,
        event_type: &str,
        protocol: &str,
        port: u16,
        bind_address: &str,
        process_name: &str,
        previous_process_name: Option<String>,
        detail: String,
    ) {
        let ev = ListeningPortEvent {
            id: self.next_event_id(now_ms),
            timestamp_ms: now_ms,
            event_type: event_type.to_string(),
            protocol: protocol.to_string(),
            port,
            bind_address: bind_address.to_string(),
            process_name: process_name.to_string(),
            previous_process_name,
            detail,
        };
        self.push_raw_event(ev);
    }

    fn push_raw_event(&mut self, ev: ListeningPortEvent) {
        self.events.push_front(ev);
        while self.events.len() > MAX_PORT_EVENTS {
            self.events.pop_back();
        }
    }
}

pub fn port_record_key(protocol: &str, bind_address: &str, port: u16) -> String {
    format!("{}:{}:{}", protocol.to_uppercase(), bind_address, port)
}

fn classify_exposure(bind_address: &str) -> String {
    let addr = bind_address.trim();
    if addr == "127.0.0.1" || addr == "::1" || addr.starts_with("127.") {
        "Loopback Only".to_string()
    } else if addr == "0.0.0.0" || addr == "::" || addr == "*" {
        "Wildcard / All Interfaces".to_string()
    } else {
        "Specific Local Interface".to_string()
    }
}

fn default_port_classification(
    protocol: &str,
    port: u16,
    exposure_scope: &str,
    has_service_hint: bool,
) -> PortClassification {
    if exposure_scope == "Loopback Only" {
        return PortClassification::Expected;
    }
    if has_service_hint {
        return PortClassification::Expected;
    }
    if protocol == "UDP" && (port == 5353 || port == 1900 || port == 68 || port == 546) {
        return PortClassification::Expected;
    }
    if exposure_scope == "Wildcard / All Interfaces" && protocol == "TCP" {
        return PortClassification::RequiresReview;
    }
    PortClassification::Custom
}

fn known_service_hint(protocol: &str, port: u16) -> Option<&'static str> {
    match (protocol, port) {
        ("TCP", 22) => Some("SSH"),
        ("TCP", 53) | ("UDP", 53) => Some("DNS"),
        ("TCP", 80) => Some("HTTP"),
        ("TCP", 443) => Some("HTTPS"),
        ("TCP", 631) => Some("IPP / CUPS Printing"),
        ("TCP", 3000) | ("TCP", 5173) | ("TCP", 8080) => Some("Local Dev Server"),
        ("UDP", 67) | ("UDP", 68) => Some("DHCP"),
        ("UDP", 123) => Some("NTP"),
        ("UDP", 137) | ("UDP", 138) => Some("NetBIOS"),
        ("UDP", 1900) => Some("SSDP / UPnP"),
        ("UDP", 5353) => Some("mDNS"),
        ("UDP", 5355) => Some("LLMNR"),
        ("TCP", 3389) => Some("RDP"),
        ("TCP", 5900) => Some("VNC"),
        _ => None,
    }
}

fn build_port_evidence(conn: &NetworkConnection, app_key: &str) -> SecurityEvidence {
    SecurityEvidence {
        process_name: Some(conn.process_name.clone()),
        application_key: Some(app_key.to_string()),
        executable_path: conn.executable_path.clone(),
        pid: conn.pid,
        local_address: Some(conn.local_address.clone()),
        local_port: Some(conn.local_port),
        protocol: Some(conn.protocol.clone()),
        connection_state: Some(conn.state.clone()),
        interface_name: conn.interface_name.clone(),
        connection_id: Some(conn.id.clone()),
        timestamp_ms: Some(conn.last_seen_ms),
        ..SecurityEvidence::default()
    }
}
