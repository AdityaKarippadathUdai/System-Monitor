use super::models::{AllowlistRule, AllowlistRuleType, NewAllowlistRuleInput, SecurityEvidence};

#[derive(Debug, Clone, Default)]
pub struct AllowlistStore {
    pub rules: Vec<AllowlistRule>,
    pub suppressed_events_count: u64,
    next_seq: u64,
}

impl AllowlistStore {
    pub fn from_persisted(rules: Vec<AllowlistRule>, suppressed_events_count: u64) -> Self {
        Self {
            rules,
            suppressed_events_count,
            next_seq: 1,
        }
    }

    pub fn add_rule(
        &mut self,
        input: NewAllowlistRuleInput,
        now_ms: u64,
    ) -> Result<AllowlistRule, String> {
        let value = input.value.trim().to_string();
        if value.is_empty() || value.len() > 260 {
            return Err("Allowlist target value must be between 1 and 260 characters.".to_string());
        }
        // Reject broad catch-all wildcards so users don't accidentally blind all security rules
        if matches!(value.as_str(), "*" | "*.*" | "0.0.0.0/0" | "::/0" | "all") {
            return Err("Broad wildcard allowlist entries are disallowed. Specify an exact process, port, IP, server, or endpoint.".to_string());
        }

        let secondary = input
            .secondary_value
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let protocol = input
            .protocol
            .map(|s| s.trim().to_uppercase())
            .filter(|s| !s.is_empty());

        // Avoid duplicate identical rule
        if let Some(existing) = self.rules.iter().find(|r| {
            r.rule_type == input.rule_type
                && r.value.eq_ignore_ascii_case(&value)
                && r.secondary_value.as_deref().map(|x| x.to_lowercase())
                    == secondary.as_deref().map(|x| x.to_lowercase())
                && r.protocol == protocol
        }) {
            return Ok(existing.clone());
        }

        self.next_seq = self.next_seq.saturating_add(1);
        let id = format!("allow-{}-{}", now_ms, self.next_seq);
        let label = input
            .label
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("{:?}: {}", input.rule_type, value));
        let reason = input
            .reason
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "User-created local exception".to_string());

        let rule = AllowlistRule {
            id,
            rule_type: input.rule_type,
            value,
            secondary_value: secondary,
            protocol,
            label,
            reason,
            enabled: true,
            created_at_ms: now_ms,
            last_matched_ms: None,
            match_count: 0,
        };
        self.rules.push(rule.clone());
        Ok(rule)
    }

    pub fn remove_rule(&mut self, id: &str) -> bool {
        let before = self.rules.len();
        self.rules.retain(|r| r.id != id);
        self.rules.len() != before
    }

    pub fn set_rule_enabled(&mut self, id: &str, enabled: bool) -> Option<AllowlistRule> {
        if let Some(rule) = self.rules.iter_mut().find(|r| r.id == id) {
            rule.enabled = enabled;
            return Some(rule.clone());
        }
        None
    }

    /// Evaluates whether evidence matches any active allowlist rule.
    /// When matched, updates match counters cleanly and returns the matched rule ID.
    pub fn match_and_record(&mut self, evidence: &SecurityEvidence, now_ms: u64) -> Option<String> {
        let mut matched_idx: Option<usize> = None;

        for (idx, rule) in self.rules.iter().enumerate() {
            if !rule.enabled {
                continue;
            }
            if rule_matches_evidence(rule, evidence) {
                matched_idx = Some(idx);
                break;
            }
        }

        if let Some(idx) = matched_idx {
            self.rules[idx].match_count = self.rules[idx].match_count.saturating_add(1);
            self.rules[idx].last_matched_ms = Some(now_ms);
            self.suppressed_events_count = self.suppressed_events_count.saturating_add(1);
            return Some(self.rules[idx].id.clone());
        }
        None
    }

    /// Non-mutating check (e.g., to annotate endpoint history)
    pub fn is_endpoint_allowlisted(&self, ip_address: &str) -> bool {
        self.rules.iter().any(|r| {
            r.enabled
                && matches!(
                    r.rule_type,
                    AllowlistRuleType::Endpoint | AllowlistRuleType::LocalIp | AllowlistRuleType::DnsServer
                )
                && r.value.eq_ignore_ascii_case(ip_address)
        })
    }

    pub fn is_dns_server_allowlisted(&self, server_ip: &str) -> bool {
        self.rules.iter().any(|r| {
            r.enabled
                && r.rule_type == AllowlistRuleType::DnsServer
                && r.value.eq_ignore_ascii_case(server_ip)
        })
    }
}

fn rule_matches_evidence(rule: &AllowlistRule, ev: &SecurityEvidence) -> bool {
    let val = rule.value.trim();
    match rule.rule_type {
        AllowlistRuleType::ProcessPath => ev
            .executable_path
            .as_deref()
            .map(|p| p.eq_ignore_ascii_case(val))
            .unwrap_or(false),
        AllowlistRuleType::ProcessIdentity => {
            let matches_key = ev
                .application_key
                .as_deref()
                .map(|k| k.eq_ignore_ascii_case(val))
                .unwrap_or(false);
            let matches_name = ev
                .process_name
                .as_deref()
                .map(|n| n.eq_ignore_ascii_case(val))
                .unwrap_or(false);
            matches_key || matches_name
        }
        AllowlistRuleType::ListeningPort => {
            let Ok(target_port) = val.parse::<u16>() else {
                return false;
            };
            let port_matches = ev.local_port == Some(target_port);
            if !port_matches {
                return false;
            }
            if let Some(ref proto) = rule.protocol {
                if ev
                    .protocol
                    .as_deref()
                    .map(|p| !p.eq_ignore_ascii_case(proto))
                    .unwrap_or(false)
                {
                    return false;
                }
            }
            true
        }
        AllowlistRuleType::LocalIp => ev
            .local_address
            .as_deref()
            .map(|ip| ip.eq_ignore_ascii_case(val))
            .unwrap_or(false),
        AllowlistRuleType::DnsServer => ev
            .dns_server
            .as_deref()
            .map(|s| s.eq_ignore_ascii_case(val))
            .unwrap_or(false),
        AllowlistRuleType::Interface => ev
            .interface_name
            .as_deref()
            .map(|i| i.eq_ignore_ascii_case(val))
            .unwrap_or(false),
        AllowlistRuleType::Endpoint => {
            let ip_match = ev
                .remote_address
                .as_deref()
                .map(|ip| ip.eq_ignore_ascii_case(val))
                .unwrap_or(false);
            if !ip_match {
                return false;
            }
            if let Some(ref sec_port) = rule.secondary_value {
                if let Ok(port) = sec_port.parse::<u16>() {
                    return ev.remote_port == Some(port);
                }
            }
            true
        }
    }
}
