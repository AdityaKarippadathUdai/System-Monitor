use super::models::{
    SecurityAlert, SecurityNotificationConfig, SecurityNotificationDispatch, SecurityRuleConfig,
};
use std::collections::HashMap;

#[derive(Debug, Default)]
pub struct SecurityNotificationEvaluator {
    last_global_notify_ms: Option<u64>,
    last_notified_by_dedup: HashMap<String, u64>,
    seq: u64,
}

impl SecurityNotificationEvaluator {
    pub fn evaluate_alert(
        &mut self,
        alert: &SecurityAlert,
        is_new_or_escalated: bool,
        cfg: &SecurityNotificationConfig,
        rule_cfg: Option<&SecurityRuleConfig>,
        now_ms: u64,
    ) -> Option<SecurityNotificationDispatch> {
        if !cfg.enabled {
            return None;
        }
        if let Some(rc) = rule_cfg {
            if !rc.notify_enabled {
                return None;
            }
        }
        if !cfg.notify_categories.contains(&alert.category) {
            return None;
        }
        if alert.severity.rank() < cfg.minimum_severity.rank() {
            return None;
        }
        if cfg.notify_only_new_or_escalated && !is_new_or_escalated && alert.notification_sent {
            return None;
        }

        let cooldown_ms = cfg.cooldown_seconds.max(10) * 1000;
        if let Some(prev) = self.last_notified_by_dedup.get(&alert.dedup_key) {
            if now_ms.saturating_sub(*prev) < cooldown_ms {
                return None;
            }
        }
        // Prevent notification floods within 3 seconds
        if let Some(global_prev) = self.last_global_notify_ms {
            if now_ms.saturating_sub(global_prev) < 3_000 {
                return None;
            }
        }

        self.last_global_notify_ms = Some(now_ms);
        self.last_notified_by_dedup
            .insert(alert.dedup_key.clone(), now_ms);
        self.seq = self.seq.saturating_add(1);

        Some(SecurityNotificationDispatch {
            id: format!("secnotif-{}-{}", now_ms, self.seq),
            alert_id: alert.id.clone(),
            severity: alert.severity,
            category: alert.category,
            title: format!("[{}] {}", alert.severity.as_str().to_uppercase(), alert.title),
            body: alert.description.clone(),
            timestamp_ms: now_ms,
        })
    }
}
