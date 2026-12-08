use super::models::{
    SecurityCategory, SecurityEvent, SecurityEventFilter, SecurityEvidence, SecuritySeverity,
};
use std::collections::VecDeque;

#[derive(Debug, Clone, Default)]
pub struct SecurityTimeline {
    pub events: VecDeque<SecurityEvent>,
    seq: u64,
}

impl SecurityTimeline {
    pub fn from_persisted(mut items: Vec<SecurityEvent>) -> Self {
        items.sort_by(|a, b| b.timestamp_ms.cmp(&a.timestamp_ms));
        Self {
            events: items.into_iter().collect(),
            seq: 1,
        }
    }

    pub fn push(
        &mut self,
        timestamp_ms: u64,
        category: SecurityCategory,
        severity: SecuritySeverity,
        event_type: &str,
        title: String,
        description: String,
        source_module: &str,
        alert_id: Option<String>,
        evidence: SecurityEvidence,
        max_stored: usize,
    ) -> SecurityEvent {
        self.seq = self.seq.saturating_add(1);
        let ev = SecurityEvent {
            id: format!("secevt-{}-{}", timestamp_ms, self.seq),
            timestamp_ms,
            category,
            severity,
            event_type: event_type.to_string(),
            title,
            description,
            source_module: source_module.to_string(),
            alert_id,
            evidence,
        };
        self.events.push_front(ev.clone());
        while self.events.len() > max_stored {
            self.events.pop_back();
        }
        ev
    }

    pub fn filter(&self, f: &SecurityEventFilter, now_ms: u64) -> Vec<SecurityEvent> {
        let cutoff_ms = match f.time_range.as_deref() {
            Some("15m") => now_ms.saturating_sub(15 * 60_000),
            Some("1h") => now_ms.saturating_sub(3_600_000),
            Some("24h") => now_ms.saturating_sub(86_400_000),
            Some("7d") => now_ms.saturating_sub(7 * 86_400_000),
            _ => 0,
        };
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
        let limit = f.limit.unwrap_or(250).clamp(1, 2000);

        self.events
            .iter()
            .filter(|ev| {
                if ev.timestamp_ms < cutoff_ms {
                    return false;
                }
                if let Some(ref sev) = sev_lc {
                    if ev.severity.as_str() != sev {
                        return false;
                    }
                }
                if let Some(ref cat) = cat_lc {
                    if ev.category.as_str() != cat {
                        return false;
                    }
                }
                if let Some(ref q) = search_lc {
                    let hay = format!(
                        "{} {} {} {} {} {}",
                        ev.title,
                        ev.description,
                        ev.source_module,
                        ev.evidence.process_name.as_deref().unwrap_or(""),
                        ev.evidence.remote_address.as_deref().unwrap_or(""),
                        ev.evidence.domain.as_deref().unwrap_or("")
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
        self.events.retain(|e| e.timestamp_ms >= cutoff_ms);
        while self.events.len() > max_stored {
            self.events.pop_back();
        }
    }
}
