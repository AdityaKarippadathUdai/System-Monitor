use super::alerts::{parse_alert_status, AlertManager, UpsertAlertOutcome};
use super::allowlist::AllowlistStore;
use super::baseline::{reset_baseline, update_baseline};
use super::connection_analysis::ConnectionSecurityAnalyzer;
use super::dns_analysis::DnsSecurityAnalyzer;
use super::endpoint_history::EndpointHistoryTracker;
use super::models::{
    AllowlistRule, EndpointDetails, ListeningPortEvent, ListeningPortRecord, MonitoredEndpoint,
    NetworkAnomaly, NewAllowlistRuleInput, PortClassification, PortSecuritySnapshot, SecurityAlert,
    SecurityAlertDetails, SecurityAlertFilter, SecurityAlertStatus, SecurityBaseline,
    SecurityCapabilitySource, SecurityCategory, SecurityDetectionRule, SecurityEvent,
    SecurityEventFilter, SecurityExportResult, SecurityMonitoringState, SecurityMonitoringStatus,
    SecurityNotificationDispatch, SecurityOverallStatus, SecurityOverview, SecurityRuleConfig,
    SecuritySettings, SecuritySeverity, SecurityStatistics, SecurityStreamPayload,
};
use super::notifications::SecurityNotificationEvaluator;
use super::port_monitor::{PortSecurityMonitor, SecurityFindingCandidate};
use super::rules::{rule_map_from_settings, update_rule_config};
use super::settings::{
    build_detection_rules, default_security_settings, merge_settings_with_defaults,
};
use super::timeline::SecurityTimeline;
use super::traffic_analysis::TrafficAnomalyAnalyzer;
use crate::network::dns::models::{
    DnsMonitoringState, DnsMonitoringStatus, DnsServerConfiguration, DnsTransaction,
};
use crate::network::models::{
    ConnectionEvent, NetworkConnection, NetworkTrafficOverview, ProcessNetworkUsage,
};
use crate::network::packet_monitor::models::{PacketCapturePermissions, PacketCaptureStatus};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const MAX_RECENT_ANOMALIES: usize = 200;
const FLUSH_INTERVAL_SECS: u64 = 20;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PersistedSecurityConfig {
    settings: Option<SecuritySettings>,
    allowlist: Vec<AllowlistRule>,
    suppressed_events_count: u64,
    user_port_classifications: HashMap<String, PortClassification>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct PersistedSecurityData {
    alerts: Vec<SecurityAlert>,
    events: Vec<SecurityEvent>,
    endpoints: Vec<MonitoredEndpoint>,
    listening_ports: Vec<ListeningPortRecord>,
    listening_port_events: Vec<ListeningPortEvent>,
    baseline: SecurityBaseline,
}

#[derive(Debug, Clone)]
pub struct SecurityEvaluationInput<'a> {
    pub overview: &'a NetworkTrafficOverview,
    pub processes: &'a [ProcessNetworkUsage],
    pub connections: &'a [NetworkConnection],
    pub new_connection_events: &'a [ConnectionEvent],
    pub dns_status: &'a DnsMonitoringStatus,
    pub dns_servers: &'a DnsServerConfiguration,
    pub dns_transactions: &'a [DnsTransaction],
    pub packet_status: &'a PacketCaptureStatus,
    pub packet_permissions: &'a PacketCapturePermissions,
    pub now_ms: u64,
}

pub struct SecurityMonitorManager {
    config_path: Option<PathBuf>,
    data_path: Option<PathBuf>,
    pub settings: SecuritySettings,
    pub allowlist: AllowlistStore,
    pub alerts: AlertManager,
    pub timeline: SecurityTimeline,
    pub port_monitor: PortSecurityMonitor,
    pub endpoints: EndpointHistoryTracker,
    pub baseline: SecurityBaseline,
    anomalies: VecDeque<NetworkAnomaly>,
    conn_analyzer: ConnectionSecurityAnalyzer,
    dns_analyzer: DnsSecurityAnalyzer,
    traffic_analyzer: TrafficAnomalyAnalyzer,
    notifier: SecurityNotificationEvaluator,
    last_evaluated_ms: Option<u64>,
    evaluation_interval_ms: u64,
    last_overview: Option<SecurityOverview>,
    last_rules: Vec<SecurityDetectionRule>,
    dirty_config: bool,
    dirty_data: bool,
    last_flush: Instant,
}

impl SecurityMonitorManager {
    pub fn new() -> Self {
        let (cfg_path, data_path) = resolve_security_storage_paths();
        Self::with_storage_paths(cfg_path, data_path)
    }

    pub fn with_storage_paths(cfg_path: Option<PathBuf>, data_path: Option<PathBuf>) -> Self {
        let loaded_cfg: PersistedSecurityConfig = cfg_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();

        let loaded_data: PersistedSecurityData = data_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();

        let settings = loaded_cfg
            .settings
            .map(merge_settings_with_defaults)
            .unwrap_or_else(default_security_settings);

        let allowlist = AllowlistStore::from_persisted(
            loaded_cfg.allowlist,
            loaded_cfg.suppressed_events_count,
        );
        let mut alerts = AlertManager::from_persisted(loaded_data.alerts);
        let mut timeline = SecurityTimeline::from_persisted(loaded_data.events);
        let port_monitor = PortSecurityMonitor::from_persisted(
            loaded_data.listening_ports,
            loaded_data.listening_port_events,
            loaded_cfg.user_port_classifications,
        );
        let endpoints = EndpointHistoryTracker::from_persisted(loaded_data.endpoints);
        let mut baseline = loaded_data.baseline;
        baseline.min_observation_secs = settings.baseline_min_observation_secs;
        baseline.min_samples_required = settings.baseline_min_samples;

        let now = now_ms();
        let cutoff = now.saturating_sub((settings.retention_days as u64) * 86_400_000);
        alerts.prune_older_than(cutoff, settings.max_stored_alerts);
        timeline.prune_older_than(cutoff, settings.max_stored_events);

        let default_rules = build_detection_rules(&settings, true, false, false, None);

        Self {
            config_path: cfg_path,
            data_path,
            settings,
            allowlist,
            alerts,
            timeline,
            port_monitor,
            endpoints,
            baseline,
            anomalies: VecDeque::new(),
            conn_analyzer: ConnectionSecurityAnalyzer::default(),
            dns_analyzer: DnsSecurityAnalyzer,
            traffic_analyzer: TrafficAnomalyAnalyzer::default(),
            notifier: SecurityNotificationEvaluator::default(),
            last_evaluated_ms: None,
            evaluation_interval_ms: 2000,
            last_overview: None,
            last_rules: default_rules,
            dirty_config: false,
            dirty_data: false,
            last_flush: Instant::now(),
        }
    }

    pub fn evaluate_tick(&mut self, input: SecurityEvaluationInput<'_>) -> SecurityStreamPayload {
        let now_ms = input.now_ms;
        self.last_evaluated_ms = Some(now_ms);

        // Build source capabilities honestly from Phases 1-6
        let conns_available = input.overview.capabilities.level != "unavailable";
        let apps_measured = input.overview.capabilities.per_process_bytes_supported;
        let dns_available = input.dns_status.enabled && input.dns_status.state == DnsMonitoringState::Running;
        let dns_reason = if !input.dns_status.enabled {
            Some("DNS Monitor is currently disabled (opt-in).")
        } else if input.dns_servers.encrypted_dns_configured {
            Some(input.dns_servers.encrypted_dns_note.as_str())
        } else {
            None
        };

        let rules = build_detection_rules(
            &self.settings,
            conns_available,
            apps_measured,
            dns_available,
            dns_reason,
        );
        self.last_rules = rules;

        let mut new_alerts: Vec<SecurityAlert> = Vec::new();
        let mut updated_alerts: Vec<SecurityAlert> = Vec::new();
        let mut new_events: Vec<SecurityEvent> = Vec::new();
        let mut notifications: Vec<SecurityNotificationDispatch> = Vec::new();

        // Passive endpoint tracking & baseline still update cleanly when monitoring enabled
        if self.settings.monitoring_enabled {
            update_baseline(
                &mut self.baseline,
                now_ms,
                input.overview.download_speed_bytes_sec,
                input.overview.upload_speed_bytes_sec,
                input.overview.active_connections_count,
                input.new_connection_events.len(),
                input.connections,
                input.processes,
                self.settings.baseline_min_observation_secs,
                self.settings.baseline_min_samples,
            );

            self.endpoints.update(
                input.connections,
                input.dns_transactions,
                &self.allowlist,
                &self.alerts.alerts,
                now_ms,
            );

            let rule_map = rule_map_from_settings(&self.settings);

            let mut candidates: Vec<SecurityFindingCandidate> = Vec::new();
            if conns_available {
                candidates.extend(self.port_monitor.evaluate(
                    input.connections,
                    &rule_map,
                    now_ms,
                ));
                candidates.extend(self.conn_analyzer.evaluate(
                    input.connections,
                    input.new_connection_events,
                    &self.baseline,
                    &self.alerts.alerts,
                    &rule_map,
                    now_ms,
                ));
            }

            if dns_available {
                candidates.extend(self.dns_analyzer.evaluate(
                    input.dns_status,
                    input.dns_servers,
                    input.dns_transactions,
                    &self.allowlist,
                    &rule_map,
                    now_ms,
                ));
            }

            let (traffic_cands, traffic_anoms) = self.traffic_analyzer.evaluate(
                input.overview,
                input.processes,
                &self.baseline,
                self.settings.enable_statistical_baseline,
                &rule_map,
                now_ms,
            );
            candidates.extend(traffic_cands);

            // Process candidates through allowlist -> deduplicated AlertManager -> timeline -> notifications
            let mut candidate_alert_links: HashMap<String, String> = HashMap::new();
            for cand in candidates {
                if self
                    .allowlist
                    .match_and_record(&cand.evidence, now_ms)
                    .is_some()
                {
                    self.dirty_config = true;
                    continue;
                }

                let dedup_k = cand.dedup_key.clone();
                let rule_id = cand.rule_id.clone();
                let rule_cd = rule_map
                    .get(&rule_id)
                    .map(|r| r.cooldown_seconds)
                    .unwrap_or(180);
                let prev_sev = self
                    .alerts
                    .alerts
                    .iter()
                    .find(|a| a.dedup_key == dedup_k && a.status.is_active())
                    .map(|a| a.severity);

                match self.alerts.upsert_candidate(
                    cand,
                    self.settings.alert_deduplication_secs,
                    rule_cd,
                    now_ms,
                    self.settings.max_stored_alerts,
                ) {
                    UpsertAlertOutcome::Created(alert) => {
                        candidate_alert_links.insert(rule_id.clone(), alert.id.clone());
                        let ev = self.timeline.push(
                            now_ms,
                            alert.category,
                            alert.severity,
                            "alert_created",
                            alert.title.clone(),
                            alert.description.clone(),
                            &alert.source_module,
                            Some(alert.id.clone()),
                            alert.primary_evidence.clone(),
                            self.settings.max_stored_events,
                        );
                        self.alerts.link_event_id(&alert.id, &ev.id);
                        new_events.push(ev);

                        if let Some(notif) = self.notifier.evaluate_alert(
                            &alert,
                            true,
                            &self.settings.notifications,
                            rule_map.get(&rule_id),
                            now_ms,
                        ) {
                            self.alerts.mark_notified(&alert.id, now_ms);
                            notifications.push(notif);
                        }
                        new_alerts.push(alert);
                        self.dirty_data = true;
                    }
                    UpsertAlertOutcome::Updated(alert) => {
                        candidate_alert_links.insert(rule_id.clone(), alert.id.clone());
                        let escalated = prev_sev
                            .map(|ps| alert.severity.rank() > ps.rank())
                            .unwrap_or(false);
                        if escalated {
                            if let Some(notif) = self.notifier.evaluate_alert(
                                &alert,
                                true,
                                &self.settings.notifications,
                                rule_map.get(&rule_id),
                                now_ms,
                            ) {
                                self.alerts.mark_notified(&alert.id, now_ms);
                                notifications.push(notif);
                            }
                        }
                        updated_alerts.push(alert);
                        self.dirty_data = true;
                    }
                    UpsertAlertOutcome::SuppressedByCooldown => {}
                }
            }

            // Record anomalies that were not allowlisted
            for mut anom in traffic_anoms {
                let fake_ev = super::models::SecurityEvidence {
                    process_name: anom.process_name.clone(),
                    application_key: anom.application_key.clone(),
                    interface_name: Some(input.overview.selected_interface.clone()),
                    ..Default::default()
                };
                if self.allowlist.is_endpoint_allowlisted(&input.overview.selected_interface) {
                    continue;
                }
                let _ = fake_ev;
                if let Some(aid) = candidate_alert_links.get(&anom.rule_id) {
                    anom.related_alert_id = Some(aid.clone());
                }
                self.anomalies.push_front(anom);
                while self.anomalies.len() > MAX_RECENT_ANOMALIES {
                    self.anomalies.pop_back();
                }
            }

            // Keep endpoint alert backlinks fresh
            for ep in self.endpoints.endpoints.values_mut() {
                ep.related_alert_ids = self
                    .alerts
                    .alerts
                    .iter()
                    .filter(|a| a.primary_evidence.remote_address.as_deref() == Some(&ep.ip_address))
                    .map(|a| a.id.clone())
                    .take(25)
                    .collect();
            }

            let cutoff = now_ms.saturating_sub((self.settings.retention_days as u64) * 86_400_000);
            self.alerts
                .prune_older_than(cutoff, self.settings.max_stored_alerts);
            self.timeline
                .prune_older_than(cutoff, self.settings.max_stored_events);
            self.dirty_data = true;
        }

        self.flush_if_needed(false);

        let overview = self.build_overview_with_inputs(
            Some(input.overview),
            Some(input.dns_status),
            Some(input.dns_servers),
            Some(input.packet_status),
            Some(input.packet_permissions),
            now_ms,
        );
        self.last_overview = Some(overview.clone());

        SecurityStreamPayload {
            overview,
            new_alerts,
            updated_alerts,
            new_events,
            notifications,
            timestamp_ms: now_ms,
        }
    }

    pub fn ingest_external_candidates(
        &mut self,
        candidates: Vec<SecurityFindingCandidate>,
        now_ms: u64,
    ) -> (
        Vec<SecurityAlert>,
        Vec<SecurityAlert>,
        Vec<SecurityEvent>,
        Vec<SecurityNotificationDispatch>,
    ) {
        if !self.settings.monitoring_enabled || candidates.is_empty() {
            return (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        }

        let rule_map = rule_map_from_settings(&self.settings);
        let mut new_alerts = Vec::new();
        let mut updated_alerts = Vec::new();
        let mut new_events = Vec::new();
        let mut notifications = Vec::new();

        for mut cand in candidates {
            if let Some(cfg) = rule_map.get(&cand.rule_id) {
                if !cfg.enabled {
                    continue;
                }
                cand.severity = cfg.severity;
            }
            if self
                .allowlist
                .match_and_record(&cand.evidence, now_ms)
                .is_some()
            {
                self.dirty_config = true;
                continue;
            }

            let rule_id = cand.rule_id.clone();
            let rule_cd = rule_map
                .get(&rule_id)
                .map(|r| r.cooldown_seconds)
                .unwrap_or(300);

            match self.alerts.upsert_candidate(
                cand,
                self.settings.alert_deduplication_secs,
                rule_cd,
                now_ms,
                self.settings.max_stored_alerts,
            ) {
                UpsertAlertOutcome::Created(alert) => {
                    let ev = self.timeline.push(
                        now_ms,
                        alert.category,
                        alert.severity,
                        "alert_created",
                        alert.title.clone(),
                        alert.description.clone(),
                        &alert.source_module,
                        Some(alert.id.clone()),
                        alert.primary_evidence.clone(),
                        self.settings.max_stored_events,
                    );
                    self.alerts.link_event_id(&alert.id, &ev.id);
                    new_events.push(ev);
                    if let Some(notif) = self.notifier.evaluate_alert(
                        &alert,
                        true,
                        &self.settings.notifications,
                        rule_map.get(&rule_id),
                        now_ms,
                    ) {
                        self.alerts.mark_notified(&alert.id, now_ms);
                        notifications.push(notif);
                    }
                    new_alerts.push(alert);
                    self.dirty_data = true;
                }
                UpsertAlertOutcome::Updated(alert) => {
                    updated_alerts.push(alert);
                    self.dirty_data = true;
                }
                UpsertAlertOutcome::SuppressedByCooldown => {}
            }
        }

        self.flush_if_needed(false);
        (new_alerts, updated_alerts, new_events, notifications)
    }

    pub fn build_overview_with_inputs(
        &self,
        net_overview: Option<&NetworkTrafficOverview>,
        dns_status: Option<&DnsMonitoringStatus>,
        dns_servers: Option<&DnsServerConfiguration>,
        pkt_status: Option<&PacketCaptureStatus>,
        pkt_perms: Option<&PacketCapturePermissions>,
        now_ms: u64,
    ) -> SecurityOverview {
        let status = self.build_status(
            net_overview,
            dns_status,
            dns_servers,
            pkt_status,
            pkt_perms,
            now_ms,
        );
        let statistics = self.compute_statistics(now_ms);
        let recent_alerts = self.alerts.alerts.iter().take(15).cloned().collect();
        let recent_anomalies = self.anomalies.iter().take(15).cloned().collect();
        let listening_ports_summary = self
            .port_monitor
            .snapshot(now_ms)
            .listening_ports
            .into_iter()
            .take(15)
            .collect();

        SecurityOverview {
            status,
            statistics,
            recent_alerts,
            recent_anomalies,
            listening_ports_summary,
            timestamp_ms: now_ms,
        }
    }

    pub fn build_status(
        &self,
        net_overview: Option<&NetworkTrafficOverview>,
        dns_status: Option<&DnsMonitoringStatus>,
        dns_servers: Option<&DnsServerConfiguration>,
        pkt_status: Option<&PacketCaptureStatus>,
        pkt_perms: Option<&PacketCapturePermissions>,
        now_ms: u64,
    ) -> SecurityMonitoringStatus {
        let mut capabilities = Vec::new();
        let mut partial_reasons = Vec::new();

        let (conn_ok, app_ok, net_detail, net_remed) = if let Some(ov) = net_overview {
            let level = ov.capabilities.level.as_str();
            (
                level != "unavailable",
                ov.capabilities.per_process_bytes_supported,
                format!("{} (Level: {})", ov.capabilities.platform_method, level),
                ov.capabilities.limitation_reason.clone(),
            )
        } else {
            (
                true,
                false,
                "Awaiting initial network collector tick".to_string(),
                None,
            )
        };

        capabilities.push(SecurityCapabilitySource {
            source_id: "connections".to_string(),
            label: "Connections & Listening Ports (Phase 3)".to_string(),
            available: conn_ok,
            active: self.settings.monitoring_enabled && conn_ok,
            detail: net_detail.clone(),
            remediation_hint: net_remed.clone(),
        });

        capabilities.push(SecurityCapabilitySource {
            source_id: "applications".to_string(),
            label: "Per-Process Bandwidth Attribution (Phase 2)".to_string(),
            available: app_ok,
            active: self.settings.monitoring_enabled && app_ok,
            detail: if app_ok {
                "Kernel per-process byte counters active".to_string()
            } else {
                "Socket ownership available; per-process byte throughput unmeasured without kernel stats/elevation".to_string()
            },
            remediation_hint: if app_ok { None } else { net_remed },
        });
        if !app_ok {
            partial_reasons.push(
                "Per-application bandwidth anomaly detection is degraded because OS per-process byte counters are unavailable."
                    .to_string(),
            );
        }

        let (dns_avail, dns_active, dns_detail, dns_hint) = if let Some(ds) = dns_status {
            let running = ds.enabled && ds.state == DnsMonitoringState::Running;
            let encrypted_note = dns_servers
                .filter(|s| s.encrypted_dns_configured)
                .map(|s| s.encrypted_dns_note.clone());
            if running {
                (
                    true,
                    true,
                    format!("Active via {}", ds.capture_backend),
                    encrypted_note,
                )
            } else {
                (
                    ds.permission_available,
                    false,
                    if ds.enabled {
                        ds.last_error.clone().unwrap_or_else(|| "DNS monitor paused".to_string())
                    } else {
                        "DNS monitoring is opt-in and currently disabled".to_string()
                    },
                    ds.setup_instructions.first().cloned(),
                )
            }
        } else {
            (
                false,
                false,
                "DNS monitor disabled (opt-in in DNS Monitor tab)".to_string(),
                None,
            )
        };
        capabilities.push(SecurityCapabilitySource {
            source_id: "dns".to_string(),
            label: "DNS Security Inspection (Phase 6)".to_string(),
            available: dns_avail && dns_active,
            active: dns_active,
            detail: dns_detail,
            remediation_hint: dns_hint,
        });
        if !dns_active {
            partial_reasons.push(
                "DNS security rules are inactive until DNS Monitoring is enabled in the DNS Monitor tab."
                    .to_string(),
            );
        } else if dns_servers.map(|s| s.encrypted_dns_configured).unwrap_or(false) {
            partial_reasons.push(
                "Encrypted DNS (DoH/DoT/DoQ) is configured; encrypted resolver queries are invisible to local packet inspection."
                    .to_string(),
            );
        }

        let (pkt_avail, pkt_active, pkt_detail) = match (pkt_perms, pkt_status) {
            (Some(perms), Some(st)) => (
                perms.available,
                st.capturing,
                if st.capturing {
                    format!("Capturing via {}", st.backend)
                } else if perms.available {
                    format!("Ready ({})", perms.backend)
                } else {
                    perms.explanation.clone()
                },
            ),
            _ => (
                false,
                false,
                "Live Packet Monitor is idle (on-demand metadata only)".to_string(),
            ),
        };
        capabilities.push(SecurityCapabilitySource {
            source_id: "packets".to_string(),
            label: "Packet Capture Metadata (Phase 4)".to_string(),
            available: pkt_avail,
            active: pkt_active,
            detail: pkt_detail,
            remediation_hint: pkt_perms.and_then(|p| p.setup_instructions.first().cloned()),
        });

        let stats = self.compute_statistics(now_ms);
        let state = if !self.settings.monitoring_enabled {
            SecurityMonitoringState::Disabled
        } else if !conn_ok && !dns_active {
            SecurityMonitoringState::MonitoringUnavailable
        } else if !partial_reasons.is_empty() {
            SecurityMonitoringState::PartialVisibility
        } else {
            SecurityMonitoringState::Running
        };

        let (overall_status, overall_label) = if !self.settings.monitoring_enabled
            || state == SecurityMonitoringState::MonitoringUnavailable
        {
            (
                SecurityOverallStatus::MonitoringUnavailable,
                if !self.settings.monitoring_enabled {
                    "Security monitoring paused".to_string()
                } else {
                    "Monitoring unavailable".to_string()
                },
            )
        } else if stats.critical_active > 0 || stats.high_active > 0 {
            (
                SecurityOverallStatus::CriticalAlerts,
                format!(
                    "{} high/critical alert(s) require attention",
                    stats.critical_active + stats.high_active
                ),
            )
        } else if stats.medium_active > 0 || stats.low_active > 0 || stats.review_required_ports_count > 0 {
            (
                SecurityOverallStatus::Warning,
                format!(
                    "{} active security notice(s) to review",
                    stats.medium_active + stats.low_active
                ),
            )
        } else if stats.informational_active > 0 {
            (
                SecurityOverallStatus::InformationalEvents,
                format!(
                    "{} informational event(s) observed",
                    stats.informational_active
                ),
            )
        } else {
            (
                SecurityOverallStatus::ProtectedNoActiveAlerts,
                "No active alerts observed".to_string(),
            )
        };

        let elapsed_secs = if self.baseline.observation_started_ms > 0 {
            now_ms.saturating_sub(self.baseline.observation_started_ms) / 1000
        } else {
            0
        };

        SecurityMonitoringStatus {
            state,
            enabled: self.settings.monitoring_enabled,
            overall_status,
            overall_label,
            scope_disclaimer: "SysMon Pro provides local network visibility and rule/baseline alerting. It is not an antivirus, IDS, or firewall replacement and does not block connections or terminate processes automatically.".to_string(),
            capabilities,
            partial_visibility_reasons: partial_reasons,
            last_evaluated_ms: self.last_evaluated_ms,
            evaluation_interval_ms: self.evaluation_interval_ms,
            baseline_ready: self.baseline.ready,
            baseline_sample_count: self.baseline.sample_count,
            baseline_required_samples: self.settings.baseline_min_samples,
            baseline_observation_elapsed_secs: elapsed_secs,
            baseline_min_observation_secs: self.settings.baseline_min_observation_secs,
            total_alerts_stored: self.alerts.alerts.len(),
            total_events_stored: self.timeline.events.len(),
            data_file_path: self
                .data_path
                .as_ref()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| "unavailable".to_string()),
            config_file_path: self
                .config_path
                .as_ref()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| "unavailable".to_string()),
        }
    }

    pub fn compute_statistics(&self, now_ms: u64) -> SecurityStatistics {
        let mut by_category: HashMap<String, usize> = HashMap::new();
        let mut critical_active = 0;
        let mut high_active = 0;
        let mut medium_active = 0;
        let mut low_active = 0;
        let mut informational_active = 0;
        let mut acknowledged_alerts = 0;
        let mut investigating_alerts = 0;
        let mut resolved_alerts = 0;
        let mut ignored_alerts = 0;
        let mut active_alerts = 0;
        let mut suspicious_connections_count = 0;
        let mut dns_alerts_count = 0;
        let mut traffic_anomalies_count = 0;

        for a in &self.alerts.alerts {
            *by_category
                .entry(a.category.as_str().to_string())
                .or_insert(0) += 1;

            match a.status {
                SecurityAlertStatus::New => active_alerts += 1,
                SecurityAlertStatus::Acknowledged => {
                    active_alerts += 1;
                    acknowledged_alerts += 1;
                }
                SecurityAlertStatus::Investigating => {
                    active_alerts += 1;
                    investigating_alerts += 1;
                }
                SecurityAlertStatus::Resolved => resolved_alerts += 1,
                SecurityAlertStatus::Ignored => ignored_alerts += 1,
            }

            if a.status.is_active() {
                match a.severity {
                    SecuritySeverity::Critical => critical_active += 1,
                    SecuritySeverity::High => high_active += 1,
                    SecuritySeverity::Medium => medium_active += 1,
                    SecuritySeverity::Low => low_active += 1,
                    SecuritySeverity::Informational => informational_active += 1,
                }
                match a.category {
                    SecurityCategory::Connection => suspicious_connections_count += 1,
                    SecurityCategory::Dns => dns_alerts_count += 1,
                    SecurityCategory::TrafficAnomaly => traffic_anomalies_count += 1,
                    _ => {}
                }
            }
        }

        let port_snap = self.port_monitor.snapshot(now_ms);
        SecurityStatistics {
            total_alerts: self.alerts.alerts.len(),
            active_alerts,
            critical_active,
            high_active,
            medium_active,
            low_active,
            informational_active,
            acknowledged_alerts,
            investigating_alerts,
            resolved_alerts,
            ignored_alerts,
            by_category,
            suspicious_connections_count,
            listening_ports_count: port_snap.total_active,
            review_required_ports_count: port_snap.review_required_count,
            dns_alerts_count,
            traffic_anomalies_count: traffic_anomalies_count.max(self.anomalies.len()),
            monitored_endpoints_count: self.endpoints.endpoints.len(),
            allowlist_rules_count: self.allowlist.rules.iter().filter(|r| r.enabled).count(),
            suppressed_events_count: self.allowlist.suppressed_events_count,
            timestamp_ms: now_ms,
        }
    }

    pub fn get_overview(&self) -> SecurityOverview {
        self.last_overview
            .clone()
            .unwrap_or_else(|| self.build_overview_with_inputs(None, None, None, None, None, now_ms()))
    }

    pub fn get_alerts(&self, filter: Option<SecurityAlertFilter>) -> Vec<SecurityAlert> {
        self.alerts.filter(&filter.unwrap_or_default())
    }

    pub fn get_alert_details(&self, alert_id: &str) -> Option<SecurityAlertDetails> {
        let alert = self.alerts.alerts.iter().find(|a| a.id == alert_id)?.clone();
        let related_events = self
            .timeline
            .events
            .iter()
            .filter(|ev| {
                ev.alert_id.as_deref() == Some(alert_id)
                    || alert.related_event_ids.iter().any(|rid| rid == &ev.id)
            })
            .cloned()
            .collect();
        let rule = self.last_rules.iter().find(|r| r.id == alert.rule_id).cloned();
        let related_endpoint = alert
            .primary_evidence
            .remote_address
            .as_deref()
            .and_then(|ip| self.endpoints.endpoints.get(ip))
            .cloned();

        Some(SecurityAlertDetails {
            alert,
            related_events,
            rule,
            related_endpoint,
        })
    }

    pub fn update_alert_status(
        &mut self,
        alert_id: &str,
        status_str: &str,
        reason: Option<String>,
    ) -> Result<SecurityAlert, String> {
        let now = now_ms();
        let next = parse_alert_status(status_str)?;
        let updated = self.alerts.transition_status(alert_id, next, reason.clone(), now)?;
        let ev = self.timeline.push(
            now,
            updated.category,
            SecuritySeverity::Informational,
            "alert_status_changed",
            format!("Alert marked as {:?}", next),
            reason.unwrap_or_else(|| format!("Status updated for '{}'", updated.title)),
            "Security Alert Lifecycle",
            Some(updated.id.clone()),
            updated.primary_evidence.clone(),
            self.settings.max_stored_events,
        );
        self.alerts.link_event_id(&updated.id, &ev.id);
        self.dirty_data = true;
        self.flush_if_needed(true);
        Ok(updated)
    }

    pub fn add_alert_note(&mut self, alert_id: &str, text: &str) -> Result<SecurityAlert, String> {
        let now = now_ms();
        let updated = self.alerts.add_note(alert_id, text, now)?;
        self.dirty_data = true;
        self.flush_if_needed(true);
        Ok(updated)
    }

    pub fn get_events(&self, filter: Option<SecurityEventFilter>) -> Vec<SecurityEvent> {
        self.timeline.filter(&filter.unwrap_or_default(), now_ms())
    }

    pub fn get_rules(&self) -> Vec<SecurityDetectionRule> {
        self.last_rules.clone()
    }

    pub fn update_rule(&mut self, patch: SecurityRuleConfig) -> Result<Vec<SecurityDetectionRule>, String> {
        let _ = update_rule_config(&mut self.settings, patch)?;
        self.last_rules = build_detection_rules(
            &self.settings,
            true,
            true,
            true,
            None,
        );
        self.dirty_config = true;
        self.flush_if_needed(true);
        Ok(self.last_rules.clone())
    }

    pub fn update_settings(&mut self, next: SecuritySettings) -> SecuritySettings {
        self.settings = merge_settings_with_defaults(next);
        self.baseline.min_observation_secs = self.settings.baseline_min_observation_secs;
        self.baseline.min_samples_required = self.settings.baseline_min_samples;
        self.dirty_config = true;
        self.flush_if_needed(true);
        self.settings.clone()
    }

    pub fn set_monitoring_enabled(&mut self, enabled: bool) -> SecurityMonitoringStatus {
        self.settings.monitoring_enabled = enabled;
        self.dirty_config = true;
        self.flush_if_needed(true);
        self.build_status(None, None, None, None, None, now_ms())
    }

    pub fn get_allowlist(&self) -> Vec<AllowlistRule> {
        self.allowlist.rules.clone()
    }

    pub fn add_allowlist_rule(&mut self, input: NewAllowlistRuleInput) -> Result<AllowlistRule, String> {
        let now = now_ms();
        let rule = self.allowlist.add_rule(input, now)?;
        self.timeline.push(
            now,
            SecurityCategory::Monitoring,
            SecuritySeverity::Informational,
            "allowlist_rule_added",
            format!("Allowlist rule added: {}", rule.label),
            rule.reason.clone(),
            "Allowlist Manager",
            None,
            super::models::SecurityEvidence::default(),
            self.settings.max_stored_events,
        );
        self.dirty_config = true;
        self.flush_if_needed(true);
        Ok(rule)
    }

    pub fn remove_allowlist_rule(&mut self, id: &str) -> bool {
        let removed = self.allowlist.remove_rule(id);
        if removed {
            self.dirty_config = true;
            self.flush_if_needed(true);
        }
        removed
    }

    pub fn toggle_allowlist_rule(&mut self, id: &str, enabled: bool) -> Option<AllowlistRule> {
        let res = self.allowlist.set_rule_enabled(id, enabled);
        if res.is_some() {
            self.dirty_config = true;
            self.flush_if_needed(true);
        }
        res
    }

    pub fn get_listening_ports_snapshot(&self) -> PortSecuritySnapshot {
        self.port_monitor.snapshot(now_ms())
    }

    pub fn classify_listening_port(
        &mut self,
        port_key: &str,
        classification: PortClassification,
    ) -> Result<ListeningPortRecord, String> {
        let updated = self
            .port_monitor
            .set_classification(port_key, classification)
            .ok_or_else(|| format!("Listening port record '{}' not found.", port_key))?;
        self.dirty_config = true;
        self.dirty_data = true;
        self.flush_if_needed(true);
        Ok(updated)
    }

    pub fn get_monitored_endpoints(&self) -> Vec<MonitoredEndpoint> {
        self.endpoints.list()
    }

    pub fn get_endpoint_details(&self, ip_or_id: &str) -> Option<EndpointDetails> {
        let events: Vec<SecurityEvent> = self.timeline.events.iter().cloned().collect();
        self.endpoints
            .get_details(ip_or_id, &self.alerts.alerts, &events)
    }

    pub fn get_baseline(&self) -> SecurityBaseline {
        self.baseline.clone()
    }

    pub fn reset_baseline_data(&mut self) -> SecurityBaseline {
        self.baseline = reset_baseline();
        self.baseline.min_observation_secs = self.settings.baseline_min_observation_secs;
        self.baseline.min_samples_required = self.settings.baseline_min_samples;
        self.dirty_data = true;
        self.flush_if_needed(true);
        self.baseline.clone()
    }

    pub fn get_anomalies(&self) -> Vec<NetworkAnomaly> {
        self.anomalies.iter().cloned().collect()
    }

    /// Clears recorded alerts, timeline events, anomalies, port events, endpoints, and baseline
    /// while explicitly preserving allowlist rules, rule configs, port classifications, and settings.
    pub fn clear_security_history(&mut self) -> SecurityOverview {
        self.alerts.alerts.clear();
        self.timeline.events.clear();
        self.anomalies.clear();
        self.endpoints.endpoints.clear();
        self.port_monitor.events.clear();
        self.baseline = reset_baseline();
        self.baseline.min_observation_secs = self.settings.baseline_min_observation_secs;
        self.baseline.min_samples_required = self.settings.baseline_min_samples;
        self.dirty_data = true;
        self.flush_if_needed(true);
        self.get_overview()
    }

    pub fn export_alerts(&self, file_path: &str, format: &str) -> SecurityExportResult {
        let fmt = if format.trim().eq_ignore_ascii_case("csv") {
            "csv"
        } else {
            "json"
        };
        let target = match validate_export_path(file_path, fmt) {
            Ok(p) => p,
            Err(err) => {
                return SecurityExportResult {
                    success: false,
                    format: fmt.to_string(),
                    path: file_path.to_string(),
                    records_exported: 0,
                    bytes_written: 0,
                    error: Some(err),
                }
            }
        };

        let content = if fmt == "json" {
            serde_json::to_string_pretty(&self.alerts.alerts).unwrap_or_else(|_| "[]".to_string())
        } else {
            let mut out = String::from(
                "id,ruleId,category,severity,status,detectionKind,title,firstObservedMs,lastObservedMs,occurrenceCount,processName,remoteAddress,localPort,domain\n",
            );
            for a in &self.alerts.alerts {
                out.push_str(&format!(
                    "{},{},{},{},{},{:?},{},{},{},{},{},{},{},{}\n",
                    csv_esc(&a.id),
                    csv_esc(&a.rule_id),
                    csv_esc(a.category.as_str()),
                    csv_esc(a.severity.as_str()),
                    csv_esc(&format!("{:?}", a.status)),
                    a.detection_kind,
                    csv_esc(&a.title),
                    a.first_observed_ms,
                    a.last_observed_ms,
                    a.occurrence_count,
                    csv_esc(a.primary_evidence.process_name.as_deref().unwrap_or("")),
                    csv_esc(a.primary_evidence.remote_address.as_deref().unwrap_or("")),
                    a.primary_evidence
                        .local_port
                        .map(|p| p.to_string())
                        .unwrap_or_default(),
                    csv_esc(a.primary_evidence.domain.as_deref().unwrap_or(""))
                ));
            }
            out
        };

        match fs::write(&target, content.as_bytes()) {
            Ok(_) => SecurityExportResult {
                success: true,
                format: fmt.to_string(),
                path: target.to_string_lossy().to_string(),
                records_exported: self.alerts.alerts.len(),
                bytes_written: content.len() as u64,
                error: None,
            },
            Err(e) => SecurityExportResult {
                success: false,
                format: fmt.to_string(),
                path: target.to_string_lossy().to_string(),
                records_exported: 0,
                bytes_written: 0,
                error: Some(format!("Failed to write security export: {}", e)),
            },
        }
    }

    pub fn flush_if_needed(&mut self, force: bool) {
        if !force && self.last_flush.elapsed() < Duration::from_secs(FLUSH_INTERVAL_SECS) {
            return;
        }

        if self.dirty_config {
            if let Some(ref cfg_path) = self.config_path {
                let payload = PersistedSecurityConfig {
                    settings: Some(self.settings.clone()),
                    allowlist: self.allowlist.rules.clone(),
                    suppressed_events_count: self.allowlist.suppressed_events_count,
                    user_port_classifications: self.port_monitor.user_classifications.clone(),
                };
                let _ = write_json_atomic(cfg_path, &payload);
            }
            self.dirty_config = false;
        }

        if self.dirty_data && self.settings.persist_history {
            if let Some(ref data_path) = self.data_path {
                let port_snap = self.port_monitor.snapshot(now_ms());
                let payload = PersistedSecurityData {
                    alerts: self.alerts.alerts.clone(),
                    events: self.timeline.events.iter().cloned().collect(),
                    endpoints: self.endpoints.endpoints.values().cloned().collect(),
                    listening_ports: port_snap.listening_ports,
                    listening_port_events: port_snap.recent_events,
                    baseline: self.baseline.clone(),
                };
                let _ = write_json_atomic(data_path, &payload);
            }
            self.dirty_data = false;
        }
        self.last_flush = Instant::now();
    }
}

fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string(value).map_err(|e| e.to_string())?;
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

pub fn validate_export_path(raw: &str, ext: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err("Export path cannot be empty.".to_string());
    }
    let path = PathBuf::from(trimmed);
    for comp in path.components() {
        if matches!(comp, Component::ParentDir) {
            return Err("Parent directory traversal (..) is not allowed in export path.".to_string());
        }
    }
    if !trimmed.to_lowercase().ends_with(&format!(".{}", ext)) {
        return Err(format!("Filename must end with .{}", ext));
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("Invalid directory: {}", e))?;
        }
    }
    Ok(path)
}

fn resolve_security_storage_paths() -> (Option<PathBuf>, Option<PathBuf>) {
    let base: Option<PathBuf> = {
        #[cfg(target_os = "windows")]
        {
            std::env::var_os("APPDATA")
                .map(PathBuf::from)
                .map(|p| p.join("sysmon-pro"))
        }
        #[cfg(not(target_os = "windows"))]
        {
            std::env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .or_else(|| {
                    std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share"))
                })
                .map(|p| p.join("sysmon-pro"))
        }
    };
    match base {
        Some(dir) => (
            Some(dir.join("security_config.json")),
            Some(dir.join("security_data.json")),
        ),
        None => (None, None),
    }
}

fn csv_esc(val: &str) -> String {
    let safe = if val.starts_with('=') || val.starts_with('+') || val.starts_with('-') || val.starts_with('@') {
        format!("'{}", val)
    } else {
        val.to_string()
    };
    if safe.contains(',') || safe.contains('"') || safe.contains('\n') {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
