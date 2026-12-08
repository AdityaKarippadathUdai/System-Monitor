use super::models::{
    SecurityAlert, SecurityAlertFilter, SecurityAlertStatus, SecurityCategory, SecurityEvidence,
    SecurityInvestigationNote, SecuritySeverity, SecurityStatusTransition,
};
use super::port_monitor::SecurityFindingCandidate;

const MAX_EVIDENCE_HISTORY: usize = 20;

#[derive(Debug, Clone)]
pub enum UpsertAlertOutcome {
    Created(SecurityAlert),
    Updated(SecurityAlert),
    SuppressedByCooldown,
}

#[derive(Debug, Clone, Default)]
pub struct AlertManager {
    pub alerts: Vec<SecurityAlert>,
    seq: u64,
}

impl AlertManager {
    pub fn from_persisted(mut alerts: Vec<SecurityAlert>) -> Self {
        alerts.sort_by(|a, b| b.last_observed_ms.cmp(&a.last_observed_ms));
        Self { alerts, seq: 1 }
    }

    pub fn upsert_candidate(
        &mut self,
        cand: SecurityFindingCandidate,
        dedup_window_secs: u64,
        rule_cooldown_secs: u64,
        now_ms: u64,
        max_stored: usize,
    ) -> UpsertAlertOutcome {
        let dedup_ms = dedup_window_secs.max(10) * 1000;
        let cooldown_ms = rule_cooldown_secs.max(10) * 1000;

        // Look for an unresolved or recently observed alert with the exact same dedup_key
        if let Some(pos) = self.alerts.iter().position(|a| {
            a.dedup_key == cand.dedup_key
                && (a.status.is_active()
                    || a.status == SecurityAlertStatus::Ignored
                    || now_ms.saturating_sub(a.last_observed_ms) <= dedup_ms)
        }) {
            let alert = &mut self.alerts[pos];

            // If explicitly ignored by user, suppress increment cleanly without resurfacing
            if alert.status == SecurityAlertStatus::Ignored {
                alert.suppressed_count = alert.suppressed_count.saturating_add(1);
                alert.last_observed_ms = now_ms;
                return UpsertAlertOutcome::SuppressedByCooldown;
            }

            // Respect cooldown between evidence appends when resolved recently
            if alert.status == SecurityAlertStatus::Resolved
                && now_ms.saturating_sub(alert.last_observed_ms) < cooldown_ms
            {
                return UpsertAlertOutcome::SuppressedByCooldown;
            }

            alert.occurrence_count = alert.occurrence_count.saturating_add(1);
            alert.last_observed_ms = now_ms;
            alert.primary_evidence = cand.evidence.clone();
            if cand.severity.rank() > alert.severity.rank() {
                alert.severity = cand.severity;
            }
            if alert.status == SecurityAlertStatus::Resolved {
                alert.status = SecurityAlertStatus::New;
                alert.status_history.push(SecurityStatusTransition {
                    timestamp_ms: now_ms,
                    from_status: Some(SecurityAlertStatus::Resolved),
                    to_status: SecurityAlertStatus::New,
                    reason: Some("Observed again after cooldown".to_string()),
                });
            }
            push_bounded_evidence(&mut alert.evidence_history, cand.evidence);
            let updated = alert.clone();
            return UpsertAlertOutcome::Updated(updated);
        }

        // Create a brand new alert
        self.seq = self.seq.saturating_add(1);
        let id = format!("sec-alert-{}-{}", now_ms, self.seq);
        let alert = SecurityAlert {
            id,
            dedup_key: cand.dedup_key,
            rule_id: cand.rule_id,
            rule_name: cand.rule_name,
            category: cand.category,
            severity: cand.severity,
            status: SecurityAlertStatus::New,
            detection_kind: cand.detection_kind,
            title: cand.title,
            description: cand.description,
            caveat: cand.caveat,
            recommendation: cand.recommendation,
            source_module: cand.source_module,
            first_observed_ms: now_ms,
            last_observed_ms: now_ms,
            occurrence_count: 1,
            suppressed_count: 0,
            primary_evidence: cand.evidence.clone(),
            evidence_history: vec![cand.evidence],
            related_event_ids: Vec::new(),
            status_history: vec![SecurityStatusTransition {
                timestamp_ms: now_ms,
                from_status: None,
                to_status: SecurityAlertStatus::New,
                reason: Some("Initial detection".to_string()),
            }],
            notes: Vec::new(),
            notification_sent: false,
            last_notified_ms: None,
        };

        self.alerts.insert(0, alert.clone());
        self.enforce_limits(max_stored);
        UpsertAlertOutcome::Created(alert)
    }

    pub fn transition_status(
        &mut self,
        alert_id: &str,
        next_status: SecurityAlertStatus,
        reason: Option<String>,
        now_ms: u64,
    ) -> Result<SecurityAlert, String> {
        let Some(alert) = self.alerts.iter_mut().find(|a| a.id == alert_id) else {
            return Err(format!("Security alert '{}' not found.", alert_id));
        };
        let prev = alert.status;
        if prev != next_status {
            alert.status = next_status;
            alert.status_history.push(SecurityStatusTransition {
                timestamp_ms: now_ms,
                from_status: Some(prev),
                to_status: next_status,
                reason: reason.filter(|r| !r.trim().is_empty()),
            });
        }
        Ok(alert.clone())
    }

    pub fn add_note(
        &mut self,
        alert_id: &str,
        note_text: &str,
        now_ms: u64,
    ) -> Result<SecurityAlert, String> {
        let clean = note_text.trim();
        if clean.is_empty() || clean.len() > 2000 {
            return Err("Investigation note must be between 1 and 2000 characters.".to_string());
        }
        let Some(alert) = self.alerts.iter_mut().find(|a| a.id == alert_id) else {
            return Err(format!("Security alert '{}' not found.", alert_id));
        };
        self.seq = self.seq.saturating_add(1);
        alert.notes.push(SecurityInvestigationNote {
            id: format!("note-{}-{}", now_ms, self.seq),
            timestamp_ms: now_ms,
            text: clean.to_string(),
        });
        Ok(alert.clone())
    }

    pub fn link_event_id(&mut self, alert_id: &str, event_id: &str) {
        if let Some(alert) = self.alerts.iter_mut().find(|a| a.id == alert_id) {
            if !alert.related_event_ids.iter().any(|id| id == event_id) {
                alert.related_event_ids.push(event_id.to_string());
                if alert.related_event_ids.len() > 50 {
                    alert.related_event_ids.remove(0);
                }
            }
        }
    }

    pub fn mark_notified(&mut self, alert_id: &str, now_ms: u64) {
        if let Some(alert) = self.alerts.iter_mut().find(|a| a.id == alert_id) {
            alert.notification_sent = true;
            alert.last_notified_ms = Some(now_ms);
        }
    }

    pub fn filter(&self, f: &SecurityAlertFilter) -> Vec<SecurityAlert> {
        let search_lc = f
            .search
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase);
        let sev_lc = f
            .severity
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_lowercase);
        let cat_lc = f
            .category
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_lowercase);
        let status_lc = f
            .status
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_lowercase);
        let src_lc = f
            .source_module
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_lowercase);

        let limit = f.limit.unwrap_or(200).clamp(1, 2000);
        self.alerts
            .iter()
            .filter(|a| {
                if let Some(ref sev) = sev_lc {
                    if a.severity.as_str() != sev {
                        return false;
                    }
                }
                if let Some(ref cat) = cat_lc {
                    if a.category.as_str() != cat {
                        return false;
                    }
                }
                if let Some(ref st) = status_lc {
                    let s = status_to_str(a.status);
                    if st == "active" {
                        if !a.status.is_active() {
                            return false;
                        }
                    } else if s != st {
                        return false;
                    }
                }
                if let Some(ref src) = src_lc {
                    if !a.source_module.to_lowercase().contains(src) {
                        return false;
                    }
                }
                if let Some(ref q) = search_lc {
                    let hay = format!(
                        "{} {} {} {} {} {} {}",
                        a.title,
                        a.description,
                        a.rule_name,
                        a.primary_evidence.process_name.as_deref().unwrap_or(""),
                        a.primary_evidence.remote_address.as_deref().unwrap_or(""),
                        a.primary_evidence.domain.as_deref().unwrap_or(""),
                        a.primary_evidence.local_port.map(|p| p.to_string()).unwrap_or_default()
                    )
                    .to_lowercase();
                    if !hay.contains(q) {
                        return false;
                    }
                }
                true
            })
            .take(limit)
            .cloned()
            .collect()
    }

    pub fn prune_older_than(&mut self, cutoff_ms: u64, max_stored: usize) {
        self.alerts
            .retain(|a| a.status.is_active() || a.last_observed_ms >= cutoff_ms);
        self.enforce_limits(max_stored);
    }

    fn enforce_limits(&mut self, max_stored: usize) {
        self.alerts.sort_by(|a, b| b.last_observed_ms.cmp(&a.last_observed_ms));
        if self.alerts.len() > max_stored {
            self.alerts.truncate(max_stored);
        }
    }
}

pub fn status_to_str(st: SecurityAlertStatus) -> &'static str {
    match st {
        SecurityAlertStatus::New => "new",
        SecurityAlertStatus::Acknowledged => "acknowledged",
        SecurityAlertStatus::Investigating => "investigating",
        SecurityAlertStatus::Resolved => "resolved",
        SecurityAlertStatus::Ignored => "ignored",
    }
}

pub fn parse_alert_status(raw: &str) -> Result<SecurityAlertStatus, String> {
    match raw.trim().to_lowercase().as_str() {
        "new" => Ok(SecurityAlertStatus::New),
        "acknowledged" => Ok(SecurityAlertStatus::Acknowledged),
        "investigating" => Ok(SecurityAlertStatus::Investigating),
        "resolved" => Ok(SecurityAlertStatus::Resolved),
        "ignored" => Ok(SecurityAlertStatus::Ignored),
        other => Err(format!("Unsupported alert status '{}'.", other)),
    }
}

pub fn parse_severity(raw: &str) -> Result<SecuritySeverity, String> {
    match raw.trim().to_lowercase().as_str() {
        "informational" | "info" => Ok(SecuritySeverity::Informational),
        "low" => Ok(SecuritySeverity::Low),
        "medium" => Ok(SecuritySeverity::Medium),
        "high" => Ok(SecuritySeverity::High),
        "critical" => Ok(SecuritySeverity::Critical),
        other => Err(format!("Unsupported severity '{}'.", other)),
    }
}

pub fn parse_category(raw: &str) -> Result<SecurityCategory, String> {
    match raw.trim().to_lowercase().as_str() {
        "connection" => Ok(SecurityCategory::Connection),
        "port_service" => Ok(SecurityCategory::PortService),
        "dns" => Ok(SecurityCategory::Dns),
        "traffic_anomaly" => Ok(SecurityCategory::TrafficAnomaly),
        "endpoint" => Ok(SecurityCategory::Endpoint),
        "monitoring" => Ok(SecurityCategory::Monitoring),
        other => Err(format!("Unsupported security category '{}'.", other)),
    }
}

fn push_bounded_evidence(history: &mut Vec<SecurityEvidence>, ev: SecurityEvidence) {
    history.insert(0, ev);
    if history.len() > MAX_EVIDENCE_HISTORY {
        history.truncate(MAX_EVIDENCE_HISTORY);
    }
}
