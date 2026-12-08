use super::models::{SecurityRuleConfig, SecuritySettings};
use std::collections::HashMap;

pub fn rule_map_from_settings(settings: &SecuritySettings) -> HashMap<String, SecurityRuleConfig> {
    settings
        .rule_configs
        .iter()
        .cloned()
        .map(|r| (r.id.clone(), r))
        .collect()
}

pub fn update_rule_config(
    settings: &mut SecuritySettings,
    patch: SecurityRuleConfig,
) -> Result<SecurityRuleConfig, String> {
    if let Some(existing) = settings
        .rule_configs
        .iter_mut()
        .find(|r| r.id == patch.id)
    {
        existing.enabled = patch.enabled;
        existing.severity = patch.severity;
        existing.threshold_value = patch.threshold_value.map(|v| v.max(0.0));
        existing.window_seconds = patch.window_seconds.map(|w| w.clamp(5, 86_400));
        existing.cooldown_seconds = patch.cooldown_seconds.clamp(10, 86_400);
        existing.notify_enabled = patch.notify_enabled;
        return Ok(existing.clone());
    }
    Err(format!("Security detection rule '{}' not found.", patch.id))
}
