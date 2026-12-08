use super::allowlist::AllowlistStore;
use super::models::{DetectionKind, SecurityCategory, SecurityEvidence, SecurityRuleConfig};
use super::port_monitor::SecurityFindingCandidate;
use crate::network::dns::models::{DnsMonitoringStatus, DnsServerConfiguration, DnsTransaction};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Default)]
pub struct DnsSecurityAnalyzer;

impl DnsSecurityAnalyzer {
    pub fn evaluate(
        &self,
        dns_status: &DnsMonitoringStatus,
        dns_servers: &DnsServerConfiguration,
        transactions: &[DnsTransaction],
        allowlist: &AllowlistStore,
        rules: &HashMap<String, SecurityRuleConfig>,
        now_ms: u64,
    ) -> Vec<SecurityFindingCandidate> {
        let mut findings = Vec::new();
        if !dns_status.enabled {
            return findings;
        }

        let recent_60s: Vec<&DnsTransaction> = transactions
            .iter()
            .filter(|tx| now_ms.saturating_sub(tx.timestamp_ms) <= 60_000)
            .collect();

        if recent_60s.is_empty() {
            return findings;
        }

        // 1. Repeated NXDOMAIN responses
        let nxdomain_list: Vec<&&DnsTransaction> = recent_60s
            .iter()
            .filter(|tx| tx.response_code.as_deref() == Some("NXDOMAIN"))
            .collect();
        if let Some(rule) = rules.get("dns_nxdomain_spike") {
            if rule.enabled {
                let thresh = rule.threshold_value.unwrap_or(12.0).max(3.0) as usize;
                if nxdomain_list.len() >= thresh {
                    let sample_domain = nxdomain_list
                        .first()
                        .map(|tx| tx.domain.clone())
                        .unwrap_or_default();
                    let sample_server = nxdomain_list
                        .first()
                        .map(|tx| tx.dns_server.clone())
                        .unwrap_or_default();
                    findings.push(SecurityFindingCandidate {
                        dedup_key: "dns_nxdomain_spike".to_string(),
                        rule_id: rule.id.clone(),
                        rule_name: "Repeated DNS NXDOMAIN Failures".to_string(),
                        category: SecurityCategory::Dns,
                        severity: rule.severity,
                        detection_kind: DetectionKind::RuleBased,
                        title: format!(
                            "{} NXDOMAIN DNS failures in the last 60s",
                            nxdomain_list.len()
                        ),
                        description: format!(
                            "Observed {} unresolved NXDOMAIN responses within 60 seconds (threshold: {}, recent: {}).",
                            nxdomain_list.len(),
                            thresh,
                            sample_domain
                        ),
                        caveat: Some(
                            "Ad-blockers, local search-domain probes, or stale application URLs can produce elevated NXDOMAIN counts legitimately."
                                .to_string(),
                        ),
                        recommendation: "Inspect the failing domains in DNS Monitor > Domain Analytics to identify stale lookups or retries.".to_string(),
                        source_module: "DNS Security Analyzer".to_string(),
                        evidence: SecurityEvidence {
                            domain: Some(sample_domain),
                            dns_server: Some(sample_server),
                            response_code: Some("NXDOMAIN".to_string()),
                            observed_metric: Some("nxdomain_per_min".to_string()),
                            observed_value: Some(nxdomain_list.len() as f64),
                            threshold_value: Some(thresh as f64),
                            timestamp_ms: Some(now_ms),
                            ..SecurityEvidence::default()
                        },
                    });
                }
            }
        }

        // 2. Overall query frequency spike
        if let Some(rule) = rules.get("dns_query_frequency_spike") {
            if rule.enabled {
                let thresh = rule.threshold_value.unwrap_or(60.0).max(10.0) as usize;
                if recent_60s.len() >= thresh {
                    findings.push(SecurityFindingCandidate {
                        dedup_key: "dns_query_frequency_spike".to_string(),
                        rule_id: rule.id.clone(),
                        rule_name: "DNS Query Frequency Spike".to_string(),
                        category: SecurityCategory::Dns,
                        severity: rule.severity,
                        detection_kind: DetectionKind::RuleBased,
                        title: format!("DNS query rate reached {}/min", recent_60s.len()),
                        description: format!(
                            "Observed {} plaintext DNS transactions over the past 60 seconds (threshold: {}).",
                            recent_60s.len(),
                            thresh
                        ),
                        caveat: Some(
                            "Encrypted DoH/DoT queries are excluded from packet capture; browser page loads often burst DNS lookups."
                                .to_string(),
                        ),
                        recommendation: "Review recent queries in DNS Monitor if this spike occurred while idle.".to_string(),
                        source_module: "DNS Security Analyzer".to_string(),
                        evidence: SecurityEvidence {
                            observed_metric: Some("dns_queries_per_min".to_string()),
                            observed_value: Some(recent_60s.len() as f64),
                            threshold_value: Some(thresh as f64),
                            timestamp_ms: Some(now_ms),
                            ..SecurityEvidence::default()
                        },
                    });
                }
            }
        }

        // 3. Rapidly changing distinct domains
        let unique_domains: HashSet<&str> = recent_60s
            .iter()
            .map(|tx| tx.domain.trim())
            .filter(|d| !d.is_empty())
            .collect();
        if let Some(rule) = rules.get("dns_rapid_domain_churn") {
            if rule.enabled {
                let thresh = rule.threshold_value.unwrap_or(30.0).max(5.0) as usize;
                if unique_domains.len() >= thresh {
                    findings.push(SecurityFindingCandidate {
                        dedup_key: "dns_rapid_domain_churn".to_string(),
                        rule_id: rule.id.clone(),
                        rule_name: "Rapidly Changing Distinct Queried Domains".to_string(),
                        category: SecurityCategory::Dns,
                        severity: rule.severity,
                        detection_kind: DetectionKind::RuleBased,
                        title: format!(
                            "{} distinct domains queried within 60s",
                            unique_domains.len()
                        ),
                        description: format!(
                            "Plaintext DNS monitor observed {} unique domain names queried in the last 60 seconds (threshold: {}).",
                            unique_domains.len(),
                            thresh
                        ),
                        caveat: Some(
                            "CDN sharding, web browsing, and package builds routinely resolve dozens of distinct subdomains."
                                .to_string(),
                        ),
                        recommendation: "Inspect Domain Analytics for high-churn domain patterns.".to_string(),
                        source_module: "DNS Security Analyzer".to_string(),
                        evidence: SecurityEvidence {
                            observed_metric: Some("unique_domains_per_min".to_string()),
                            observed_value: Some(unique_domains.len() as f64),
                            threshold_value: Some(thresh as f64),
                            timestamp_ms: Some(now_ms),
                            ..SecurityEvidence::default()
                        },
                    });
                }
            }
        }

        // 4. Unusual / non-configured DNS servers
        if let Some(rule) = rules.get("dns_unusual_server") {
            if rule.enabled && !dns_servers.servers.is_empty() {
                let configured_ips: HashSet<&str> = dns_servers
                    .servers
                    .iter()
                    .map(|s| s.address.as_str())
                    .collect();

                let mut seen_unusual: HashSet<String> = HashSet::new();
                for tx in &recent_60s {
                    let srv = tx.dns_server.trim();
                    if srv.is_empty()
                        || configured_ips.contains(srv)
                        || allowlist.is_dns_server_allowlisted(srv)
                        || srv.starts_with("127.")
                        || srv == "::1"
                    {
                        continue;
                    }
                    if seen_unusual.insert(srv.to_string()) {
                        findings.push(SecurityFindingCandidate {
                            dedup_key: format!("dns_unusual_server:{}", srv),
                            rule_id: rule.id.clone(),
                            rule_name: "DNS Traffic To Non-Configured Resolver".to_string(),
                            category: SecurityCategory::Dns,
                            severity: rule.severity,
                            detection_kind: DetectionKind::RuleBased,
                            title: format!("DNS query sent to non-configured server {}", srv),
                            description: format!(
                                "Observed DNS lookup for '{}' directed to {} instead of OS-configured DNS servers.",
                                tx.domain, srv
                            ),
                            caveat: Some(
                                "Containers, VPN split-tunneling, or apps with custom fallback resolvers may contact alternate DNS servers."
                                    .to_string(),
                            ),
                            recommendation: "Verify whether an application intentionally overrides system DNS, or allowlist the resolver.".to_string(),
                            source_module: "DNS Security Analyzer".to_string(),
                            evidence: SecurityEvidence {
                                domain: Some(tx.domain.clone()),
                                dns_server: Some(srv.to_string()),
                                query_type: Some(tx.query_type.clone()),
                                process_name: tx.process_name.clone(),
                                interface_name: tx.interface_name.clone(),
                                timestamp_ms: Some(tx.timestamp_ms),
                                ..SecurityEvidence::default()
                            },
                        });
                    }
                }
            }
        }

        // 5. Elevated TXT query volume
        let txt_queries: Vec<&&DnsTransaction> = recent_60s
            .iter()
            .filter(|tx| tx.query_type.eq_ignore_ascii_case("TXT"))
            .collect();
        if let Some(rule) = rules.get("dns_txt_query_increase") {
            if rule.enabled {
                let thresh = rule.threshold_value.unwrap_or(8.0).max(2.0) as usize;
                if txt_queries.len() >= thresh {
                    let sample = txt_queries.first().unwrap();
                    findings.push(SecurityFindingCandidate {
                        dedup_key: "dns_txt_query_increase".to_string(),
                        rule_id: rule.id.clone(),
                        rule_name: "Elevated DNS TXT Query Volume".to_string(),
                        category: SecurityCategory::Dns,
                        severity: rule.severity,
                        detection_kind: DetectionKind::RuleBased,
                        title: format!("{} DNS TXT queries observed in 60s", txt_queries.len()),
                        description: format!(
                            "Observed {} TXT lookups within 60 seconds (threshold: {}, sample: {}).",
                            txt_queries.len(),
                            thresh,
                            sample.domain
                        ),
                        caveat: Some(
                            "DNS-SD/mDNS discovery, certificate verification, and mail/SRV checks use TXT records legitimately."
                                .to_string(),
                        ),
                        recommendation: "Inspect the queried domain names in DNS Monitor to confirm expected TXT usage.".to_string(),
                        source_module: "DNS Security Analyzer".to_string(),
                        evidence: SecurityEvidence {
                            domain: Some(sample.domain.clone()),
                            query_type: Some("TXT".to_string()),
                            dns_server: Some(sample.dns_server.clone()),
                            observed_metric: Some("txt_queries_per_min".to_string()),
                            observed_value: Some(txt_queries.len() as f64),
                            threshold_value: Some(thresh as f64),
                            timestamp_ms: Some(now_ms),
                            ..SecurityEvidence::default()
                        },
                    });
                }
            }
        }

        findings
    }
}
