use super::latency::now_ms;
use super::models::{QualityNotificationConfig, QualityNotificationDispatch};
use std::collections::HashMap;

pub struct QualityNotificationTracker {
    last_sent_by_kind: HashMap<String, u64>,
    seq: u64,
}

impl QualityNotificationTracker {
    pub fn new() -> Self {
        Self {
            last_sent_by_kind: HashMap::new(),
            seq: 1,
        }
    }

    pub fn maybe_emit(
        &mut self,
        cfg: &QualityNotificationConfig,
        kind: &str,
        severity: &str,
        title: String,
        body: String,
    ) -> Option<QualityNotificationDispatch> {
        if !cfg.enabled {
            return None;
        }
        let ts = now_ms();
        let cooldown_ms = cfg.cooldown_seconds.clamp(10, 3600) * 1000;
        if let Some(last) = self.last_sent_by_kind.get(kind) {
            if ts.saturating_sub(*last) < cooldown_ms {
                return None;
            }
        }
        self.last_sent_by_kind.insert(kind.to_string(), ts);
        self.seq += 1;
        Some(QualityNotificationDispatch {
            id: format!("qnotif-{}-{}", ts, self.seq),
            timestamp_ms: ts,
            kind: kind.to_string(),
            severity: severity.to_string(),
            title,
            body,
        })
    }
}
