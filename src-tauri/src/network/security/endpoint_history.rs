use super::allowlist::AllowlistStore;
use super::models::{EndpointDetails, IpAddressRange, MonitoredEndpoint, SecurityAlert, SecurityEvent};
use crate::network::dns::models::DnsTransaction;
use crate::network::models::NetworkConnection;
use std::collections::{HashMap, HashSet};
use std::net::IpAddr;

const MAX_ENDPOINTS: usize = 600;

#[derive(Debug, Clone, Default)]
pub struct EndpointHistoryTracker {
    pub endpoints: HashMap<String, MonitoredEndpoint>,
    dns_ip_to_domains: HashMap<String, Vec<String>>,
}

impl EndpointHistoryTracker {
    pub fn from_persisted(items: Vec<MonitoredEndpoint>) -> Self {
        let mut map = HashMap::new();
        for mut ep in items {
            ep.active_now = false;
            map.insert(ep.ip_address.clone(), ep);
        }
        Self {
            endpoints: map,
            dns_ip_to_domains: HashMap::new(),
        }
    }

    /// Updates endpoint observations using ONLY active OS connections and already-observed Phase 6 DNS answers.
    /// Zero external DNS, reverse-DNS, or GeoIP network lookups are ever triggered here.
    pub fn update(
        &mut self,
        connections: &[NetworkConnection],
        dns_transactions: &[DnsTransaction],
        allowlist: &AllowlistStore,
        alerts: &[SecurityAlert],
        now_ms: u64,
    ) {
        // 1. Index passive DNS A/AAAA/PTR domain observations already collected locally
        for tx in dns_transactions.iter().take(500) {
            let domain = tx.domain.trim().trim_end_matches('.').to_string();
            if domain.is_empty() {
                continue;
            }
            for ip in &tx.resolved_ips {
                let clean_ip = ip.trim().to_string();
                if clean_ip.is_empty() {
                    continue;
                }
                let list = self.dns_ip_to_domains.entry(clean_ip).or_default();
                if !list.contains(&domain) && list.len() < 12 {
                    list.push(domain.clone());
                }
            }
        }

        // 2. Mark existing endpoints inactive until matched in this snapshot
        for ep in self.endpoints.values_mut() {
            ep.active_now = false;
            ep.allowlisted = allowlist.is_endpoint_allowlisted(&ep.ip_address);
        }

        let mut seen_this_tick: HashSet<String> = HashSet::new();

        for conn in connections {
            if conn.is_listening {
                continue;
            }
            let ip = conn.remote_address.trim();
            if ip.is_empty() || ip == "*" || ip == "0.0.0.0" || ip == "::" {
                continue;
            }

            let is_new_tick_visit = seen_this_tick.insert(ip.to_string());
            let app_key = conn
                .process
                .as_ref()
                .map(|p| p.application_key.clone())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| conn.process_name.to_lowercase());

            let observed_domains = self
                .dns_ip_to_domains
                .get(ip)
                .cloned()
                .unwrap_or_default();
            let reverse_label = if let Some(first_domain) = observed_domains.first() {
                first_domain.clone()
            } else {
                "Unknown".to_string()
            };

            if let Some(ep) = self.endpoints.get_mut(ip) {
                ep.last_seen_ms = now_ms;
                ep.active_now = true;
                ep.allowlisted = allowlist.is_endpoint_allowlisted(ip);
                if is_new_tick_visit {
                    ep.connection_count = ep.connection_count.saturating_add(1);
                }
                if let Some(rp) = conn.remote_port {
                    if !ep.ports_observed.contains(&rp) && ep.ports_observed.len() < 64 {
                        ep.ports_observed.push(rp);
                    }
                }
                if !ep.protocols_observed.contains(&conn.protocol) {
                    ep.protocols_observed.push(conn.protocol.clone());
                }
                if !conn.process_name.is_empty()
                    && !ep.process_names.contains(&conn.process_name)
                    && ep.process_names.len() < 24
                {
                    ep.process_names.push(conn.process_name.clone());
                }
                if !app_key.is_empty()
                    && !ep.application_keys.contains(&app_key)
                    && ep.application_keys.len() < 24
                {
                    ep.application_keys.push(app_key);
                }
                for dom in observed_domains {
                    if !ep.observed_dns_names.contains(&dom) && ep.observed_dns_names.len() < 12 {
                        ep.observed_dns_names.push(dom);
                    }
                }
                if ep.reverse_dns_label == "Unknown" && !ep.observed_dns_names.is_empty() {
                    ep.reverse_dns_label = ep.observed_dns_names[0].clone();
                }
            } else {
                let ep = MonitoredEndpoint {
                    id: format!("ep-{}", ip),
                    ip_address: ip.to_string(),
                    address_family: conn.address_family.clone(),
                    ip_range: classify_ip_range(ip),
                    ports_observed: conn.remote_port.into_iter().collect(),
                    protocols_observed: vec![conn.protocol.clone()],
                    process_names: vec![conn.process_name.clone()],
                    application_keys: vec![app_key],
                    first_seen_ms: now_ms,
                    last_seen_ms: now_ms,
                    connection_count: 1,
                    observed_dns_names: observed_domains,
                    reverse_dns_label: reverse_label,
                    related_alert_ids: Vec::new(),
                    active_now: true,
                    allowlisted: allowlist.is_endpoint_allowlisted(ip),
                };
                self.endpoints.insert(ip.to_string(), ep);
            }
        }

        // Sync related local alert IDs strictly from actual alerts
        for ep in self.endpoints.values_mut() {
            ep.related_alert_ids = alerts
                .iter()
                .filter(|a| a.primary_evidence.remote_address.as_deref() == Some(&ep.ip_address))
                .map(|a| a.id.clone())
                .take(25)
                .collect();
        }

        // Enforce retention cap on inactive endpoints without prior alerts
        if self.endpoints.len() > MAX_ENDPOINTS {
            let mut candidates: Vec<(String, u64)> = self
                .endpoints
                .iter()
                .filter(|(_, e)| !e.active_now && e.related_alert_ids.is_empty())
                .map(|(k, e)| (k.clone(), e.last_seen_ms))
                .collect();
            candidates.sort_by_key(|(_, ts)| *ts);
            let excess = self.endpoints.len().saturating_sub(MAX_ENDPOINTS);
            for (k, _) in candidates.into_iter().take(excess) {
                self.endpoints.remove(&k);
            }
        }
    }

    pub fn list(&self) -> Vec<MonitoredEndpoint> {
        let mut items: Vec<MonitoredEndpoint> = self.endpoints.values().cloned().collect();
        items.sort_by(|a, b| {
            b.active_now
                .cmp(&a.active_now)
                .then_with(|| b.related_alert_ids.len().cmp(&a.related_alert_ids.len()))
                .then_with(|| b.last_seen_ms.cmp(&a.last_seen_ms))
        });
        items
    }

    pub fn get_details(
        &self,
        ip_or_id: &str,
        alerts: &[SecurityAlert],
        events: &[SecurityEvent],
    ) -> Option<EndpointDetails> {
        let key = ip_or_id.strip_prefix("ep-").unwrap_or(ip_or_id);
        let endpoint = self
            .endpoints
            .get(key)
            .or_else(|| self.endpoints.values().find(|e| e.id == ip_or_id))?
            .clone();

        let related_alerts: Vec<SecurityAlert> = alerts
            .iter()
            .filter(|a| a.primary_evidence.remote_address.as_deref() == Some(&endpoint.ip_address))
            .cloned()
            .collect();

        let recent_events: Vec<SecurityEvent> = events
            .iter()
            .filter(|ev| ev.evidence.remote_address.as_deref() == Some(&endpoint.ip_address))
            .take(50)
            .cloned()
            .collect();

        Some(EndpointDetails {
            endpoint,
            related_alerts,
            recent_events,
            visibility_note:
                "Reverse DNS names are correlated strictly from passive local DNS answers; no automatic external GeoIP, WHOIS, or reverse-DNS lookups are performed."
                    .to_string(),
        })
    }

    pub fn endpoints_with_active_alerts(&self, alerts: &[SecurityAlert]) -> HashSet<String> {
        alerts
            .iter()
            .filter(|a| a.status.is_active())
            .filter_map(|a| a.primary_evidence.remote_address.clone())
            .collect()
    }
}

pub fn classify_ip_range(raw: &str) -> IpAddressRange {
    let Ok(ip) = raw.trim().parse::<IpAddr>() else {
        return IpAddressRange::Unknown;
    };
    match ip {
        IpAddr::V4(v4) => {
            if v4.is_loopback() {
                IpAddressRange::Loopback
            } else if v4.is_private() || is_rfc6598_cgnat(v4.octets()) {
                IpAddressRange::Private
            } else if v4.is_link_local() {
                IpAddressRange::LinkLocal
            } else if v4.is_multicast() {
                IpAddressRange::Multicast
            } else if v4.is_unspecified() {
                IpAddressRange::Unspecified
            } else {
                IpAddressRange::Public
            }
        }
        IpAddr::V6(v6) => {
            if v6.is_loopback() {
                IpAddressRange::Loopback
            } else if v6.is_unspecified() {
                IpAddressRange::Unspecified
            } else if v6.is_multicast() {
                IpAddressRange::Multicast
            } else {
                let seg0 = v6.segments()[0];
                if (seg0 & 0xfe00) == 0xfc00 {
                    IpAddressRange::Private // Unique local fc00::/7
                } else if (seg0 & 0xffc0) == 0xfe80 {
                    IpAddressRange::LinkLocal
                } else {
                    IpAddressRange::Public
                }
            }
        }
    }
}

fn is_rfc6598_cgnat(octets: [u8; 4]) -> bool {
    octets[0] == 100 && (octets[1] & 0xC0) == 64
}
