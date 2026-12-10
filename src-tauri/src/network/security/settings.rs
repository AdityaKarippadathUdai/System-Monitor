use super::models::{
    DetectionKind, SecurityCategory, SecurityDetectionRule, SecurityNotificationConfig,
    SecurityRuleConfig, SecuritySettings, SecuritySeverity,
};

pub fn default_rule_definitions() -> Vec<(
    &'static str,
    &'static str,
    SecurityCategory,
    DetectionKind,
    &'static str,
    &'static str,
    Vec<&'static str>,
    SecurityRuleConfig,
)> {
    vec![
        (
            "conn_unusual_outbound_port",
            "Non-Standard Outbound Service Port",
            SecurityCategory::Connection,
            DetectionKind::RuleBased,
            "Detects outbound connections to uncommon unencrypted or administrative service ports (e.g. Telnet 23, SMB 445, RDP 3389, IRC 6667) paired with newly observed remote endpoints.",
            "Ephemeral source ports and high remote ports are normal for web, media, and P2P traffic and are not flagged alone.",
            vec!["connections"],
            SecurityRuleConfig {
                id: "conn_unusual_outbound_port".to_string(),
                enabled: true,
                severity: SecuritySeverity::Low,
                threshold_value: Some(1.0),
                threshold_unit: Some("connections".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 300,
                notify_enabled: true,
            },
        ),
        (
            "conn_repeated_attempts",
            "Repeated Connection Attempts / High Churn",
            SecurityCategory::Connection,
            DetectionKind::RuleBased,
            "Identifies a single process opening or cycling many connections or connection attempts to remote endpoints within a short window.",
            "Browsers, package managers, and cloud sync agents routinely open bursts of parallel sockets.",
            vec!["connections"],
            SecurityRuleConfig {
                id: "conn_repeated_attempts".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(25.0),
                threshold_unit: Some("attempts/min".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 180,
                notify_enabled: true,
            },
        ),
        (
            "conn_repeated_failures",
            "Repeated Connection Failures / SYN Backlog",
            SecurityCategory::Connection,
            DetectionKind::RuleBased,
            "Detects elevated numbers of SYN_SENT or short-lived closed sockets per application indicating unreachable targets or retry loops.",
            "Offline services or captive portals can cause legitimate retry storms without malicious cause.",
            vec!["connections"],
            SecurityRuleConfig {
                id: "conn_repeated_failures".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(10.0),
                threshold_unit: Some("failures".to_string()),
                window_seconds: Some(120),
                cooldown_seconds: 240,
                notify_enabled: true,
            },
        ),
        (
            "conn_newly_active_process",
            "Previously Inactive Process Network Activity",
            SecurityCategory::Connection,
            DetectionKind::RuleBased,
            "Records when an application that was previously idle on this system establishes external public connections after baseline observation.",
            "OS updaters, background helpers, or newly launched tools naturally trigger this informational notice.",
            vec!["connections", "applications"],
            SecurityRuleConfig {
                id: "conn_newly_active_process".to_string(),
                enabled: true,
                severity: SecuritySeverity::Informational,
                threshold_value: Some(1.0),
                threshold_unit: Some("public_conns".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 600,
                notify_enabled: false,
            },
        ),
        (
            "conn_alert_linked_endpoint",
            "Activity To Endpoint Linked With Prior Alerts",
            SecurityCategory::Connection,
            DetectionKind::RuleBased,
            "Alerts when a local process initiates communication with a remote IP address that already has active local security alerts on this device.",
            "Driven strictly by local alert correlation; external threat feeds are not queried.",
            vec!["connections"],
            SecurityRuleConfig {
                id: "conn_alert_linked_endpoint".to_string(),
                enabled: true,
                severity: SecuritySeverity::High,
                threshold_value: Some(1.0),
                threshold_unit: Some("matches".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 300,
                notify_enabled: true,
            },
        ),
        (
            "port_new_listening",
            "New Listening Port / Service Exposed",
            SecurityCategory::PortService,
            DetectionKind::RuleBased,
            "Detects new TCP listening sockets or UDP service endpoints exposed on local or wildcard addresses.",
            "Local development servers, printers, and mDNS listeners regularly open listening sockets.",
            vec!["connections"],
            SecurityRuleConfig {
                id: "port_new_listening".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(1.0),
                threshold_unit: Some("ports".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 180,
                notify_enabled: true,
            },
        ),
        (
            "port_unexpected_wildcard",
            "Non-Standard Public / Wildcard Listening Port",
            SecurityCategory::PortService,
            DetectionKind::RuleBased,
            "Flags listening sockets bound to 0.0.0.0 or :: on uncommon ports that are not in the Expected service list or local Allowlist.",
            "Wildcard binding does not mean firewall exposure if the OS firewall blocks inbound traffic.",
            vec!["connections"],
            SecurityRuleConfig {
                id: "port_unexpected_wildcard".to_string(),
                enabled: true,
                severity: SecuritySeverity::High,
                threshold_value: Some(1.0),
                threshold_unit: Some("ports".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 300,
                notify_enabled: true,
            },
        ),
        (
            "port_process_or_binding_changed",
            "Listening Port Process or Binding Changed",
            SecurityCategory::PortService,
            DetectionKind::RuleBased,
            "Detects when an existing listening port changes owning application identity, executable path, protocol, or bind scope.",
            "Restarting services or switching local dev proxies on the same port triggers this check.",
            vec!["connections"],
            SecurityRuleConfig {
                id: "port_process_or_binding_changed".to_string(),
                enabled: true,
                severity: SecuritySeverity::High,
                threshold_value: Some(1.0),
                threshold_unit: Some("changes".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 180,
                notify_enabled: true,
            },
        ),
        (
            "dns_nxdomain_spike",
            "Repeated DNS NXDOMAIN Failures",
            SecurityCategory::Dns,
            DetectionKind::RuleBased,
            "Detects an elevated burst of NXDOMAIN (non-existent domain) responses in local plaintext DNS monitoring.",
            "Stale bookmarks, local search domains, telemetry retries, or ad-blockers can cause NXDOMAIN bursts.",
            vec!["dns"],
            SecurityRuleConfig {
                id: "dns_nxdomain_spike".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(12.0),
                threshold_unit: Some("nxdomain/min".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 180,
                notify_enabled: true,
            },
        ),
        (
            "dns_query_frequency_spike",
            "DNS Query Frequency Spike",
            SecurityCategory::Dns,
            DetectionKind::RuleBased,
            "Detects sudden increases in plaintext DNS lookup volume within a short window.",
            "Loading media-heavy websites or starting containers can produce brief DNS spikes.",
            vec!["dns"],
            SecurityRuleConfig {
                id: "dns_query_frequency_spike".to_string(),
                enabled: true,
                severity: SecuritySeverity::Low,
                threshold_value: Some(60.0),
                threshold_unit: Some("queries/min".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 180,
                notify_enabled: false,
            },
        ),
        (
            "dns_rapid_domain_churn",
            "Rapidly Changing Distinct Queried Domains",
            SecurityCategory::Dns,
            DetectionKind::RuleBased,
            "Detects high counts of unique domains queried consecutively over a short period.",
            "CDNs, crawlers, and browser prefetching can generate many unique subdomains.",
            vec!["dns"],
            SecurityRuleConfig {
                id: "dns_rapid_domain_churn".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(30.0),
                threshold_unit: Some("unique_domains/min".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 240,
                notify_enabled: true,
            },
        ),
        (
            "dns_unusual_server",
            "DNS Traffic To Non-Configured Resolver",
            SecurityCategory::Dns,
            DetectionKind::RuleBased,
            "Flags plaintext DNS queries directed to a DNS server IP that is neither an OS-configured interface resolver nor allowlisted.",
            "Docker, VM bridges, or custom developer tools may query dedicated local resolvers.",
            vec!["dns"],
            SecurityRuleConfig {
                id: "dns_unusual_server".to_string(),
                enabled: true,
                severity: SecuritySeverity::High,
                threshold_value: Some(1.0),
                threshold_unit: Some("servers".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 300,
                notify_enabled: true,
            },
        ),
        (
            "dns_txt_query_increase",
            "Elevated DNS TXT Query Volume",
            SecurityCategory::Dns,
            DetectionKind::RuleBased,
            "Detects bursts of DNS TXT record lookups inside plaintext DNS observations.",
            "Service discovery, SPF/DMARC diagnostics, and ACME validation legitimately use TXT records.",
            vec!["dns"],
            SecurityRuleConfig {
                id: "dns_txt_query_increase".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(8.0),
                threshold_unit: Some("txt_queries/min".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 240,
                notify_enabled: true,
            },
        ),
        (
            "traffic_outbound_spike",
            "Outbound Traffic Rate Spike",
            SecurityCategory::TrafficAnomaly,
            DetectionKind::RuleBased,
            "Detects sustained outbound upload bandwidth exceeding the configured threshold.",
            "Cloud backups, video calls, and uploads legitimately raise outbound bandwidth.",
            vec!["network_overview"],
            SecurityRuleConfig {
                id: "traffic_outbound_spike".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(20_971_520.0), // 20 MB/s
                threshold_unit: Some("bytes/sec".to_string()),
                window_seconds: Some(15),
                cooldown_seconds: 180,
                notify_enabled: true,
            },
        ),
        (
            "traffic_inbound_spike",
            "Inbound Traffic Rate Spike",
            SecurityCategory::TrafficAnomaly,
            DetectionKind::RuleBased,
            "Detects sustained inbound download bandwidth exceeding the configured threshold.",
            "Software updates, streaming, and game downloads naturally cause inbound spikes.",
            vec!["network_overview"],
            SecurityRuleConfig {
                id: "traffic_inbound_spike".to_string(),
                enabled: true,
                severity: SecuritySeverity::Low,
                threshold_value: Some(52_428_800.0), // 50 MB/s
                threshold_unit: Some("bytes/sec".to_string()),
                window_seconds: Some(15),
                cooldown_seconds: 180,
                notify_enabled: false,
            },
        ),
        (
            "traffic_baseline_deviation",
            "Statistical Baseline Traffic / Connection Deviation",
            SecurityCategory::TrafficAnomaly,
            DetectionKind::StatisticalBaseline,
            "Compares live upload/download speeds and active connections against your local multi-sample historical baseline after the minimum observation period.",
            "Statistical deviation means behavior differs from recent local history; it does not prove malicious intent.",
            vec!["network_overview", "connections"],
            SecurityRuleConfig {
                id: "traffic_baseline_deviation".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(4.0),
                threshold_unit: Some("x_baseline".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 300,
                notify_enabled: true,
            },
        ),
        (
            "traffic_app_bandwidth_anomaly",
            "Unexpected Application Bandwidth Spike",
            SecurityCategory::TrafficAnomaly,
            DetectionKind::RuleBased,
            "Detects measured per-application bandwidth exceeding threshold when OS per-process attribution is active.",
            "Only evaluated on measured processes when per-process bandwidth attribution is supported by the OS.",
            vec!["applications"],
            SecurityRuleConfig {
                id: "traffic_app_bandwidth_anomaly".to_string(),
                enabled: true,
                severity: SecuritySeverity::Medium,
                threshold_value: Some(15_728_640.0), // 15 MB/s
                threshold_unit: Some("bytes/sec".to_string()),
                window_seconds: Some(30),
                cooldown_seconds: 240,
                notify_enabled: true,
            },
        ),
        (
            "device_new_discovered",
            "New Local Network Device Discovered",
            SecurityCategory::Endpoint,
            DetectionKind::RuleBased,
            "Records an informational notice when a previously unseen device is observed on your local subnet.",
            "Informational visibility only; household devices or guests joining LAN naturally trigger this check.",
            vec!["device_discovery"],
            SecurityRuleConfig {
                id: "device_new_discovered".to_string(),
                enabled: true,
                severity: SecuritySeverity::Informational,
                threshold_value: Some(1.0),
                threshold_unit: Some("devices".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 300,
                notify_enabled: false,
            },
        ),
        (
            "device_unknown_discovered",
            "Unknown / Unidentified Local Device Detected",
            SecurityCategory::Endpoint,
            DetectionKind::RuleBased,
            "Notices a newly discovered local device whose vendor OUI and hostname remain unresolved.",
            "Modern smartphones and laptops using Wi-Fi MAC randomization routinely appear with unknown vendor prefixes.",
            vec!["device_discovery"],
            SecurityRuleConfig {
                id: "device_unknown_discovered".to_string(),
                enabled: true,
                severity: SecuritySeverity::Low,
                threshold_value: Some(1.0),
                threshold_unit: Some("devices".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 600,
                notify_enabled: true,
            },
        ),
        (
            "device_ip_changed",
            "Local Device IP Address Changed",
            SecurityCategory::Endpoint,
            DetectionKind::RuleBased,
            "Records when a tracked MAC address resolves at a different IPv4 address on the local subnet.",
            "Dynamic DHCP lease renewals normally cause IP reassignments after sleep or router restarts.",
            vec!["device_discovery"],
            SecurityRuleConfig {
                id: "device_ip_changed".to_string(),
                enabled: true,
                severity: SecuritySeverity::Informational,
                threshold_value: Some(1.0),
                threshold_unit: Some("changes".to_string()),
                window_seconds: Some(60),
                cooldown_seconds: 300,
                notify_enabled: false,
            },
        ),
        (
            "device_flapping_presence",
            "Local Device Repeatedly Appearing / Disappearing",
            SecurityCategory::Endpoint,
            DetectionKind::RuleBased,
            "Flags devices recording repeated online/offline transitions across local discovery passes.",
            "Power-saving Wi-Fi sleep states or marginal signal frequently cause intermittent responses.",
            vec!["device_discovery"],
            SecurityRuleConfig {
                id: "device_flapping_presence".to_string(),
                enabled: true,
                severity: SecuritySeverity::Low,
                threshold_value: Some(4.0),
                threshold_unit: Some("transitions".to_string()),
                window_seconds: Some(300),
                cooldown_seconds: 600,
                notify_enabled: false,
            },
        ),
    ]
}

pub fn default_security_settings() -> SecuritySettings {
    let rule_configs = default_rule_definitions()
        .into_iter()
        .map(|(_, _, _, _, _, _, _, cfg)| cfg)
        .collect();

    SecuritySettings {
        monitoring_enabled: true,
        persist_history: true,
        retention_days: 14,
        max_stored_alerts: 2000,
        max_stored_events: 5000,
        alert_deduplication_secs: 180,
        baseline_min_observation_secs: 120,
        baseline_min_samples: 20,
        enable_statistical_baseline: true,
        notifications: SecurityNotificationConfig::default(),
        rule_configs,
    }
}

pub fn merge_settings_with_defaults(mut loaded: SecuritySettings) -> SecuritySettings {
    loaded.retention_days = loaded.retention_days.clamp(1, 90);
    loaded.max_stored_alerts = loaded.max_stored_alerts.clamp(100, 10_000);
    loaded.max_stored_events = loaded.max_stored_events.clamp(200, 20_000);
    loaded.alert_deduplication_secs = loaded.alert_deduplication_secs.clamp(10, 3600);
    loaded.baseline_min_observation_secs = loaded.baseline_min_observation_secs.clamp(30, 86400);
    loaded.baseline_min_samples = loaded.baseline_min_samples.clamp(5, 10_000);
    loaded.notifications.cooldown_seconds = loaded.notifications.cooldown_seconds.clamp(10, 3600);

    let defaults = default_security_settings();
    for def_rule in defaults.rule_configs {
        if !loaded.rule_configs.iter().any(|r| r.id == def_rule.id) {
            loaded.rule_configs.push(def_rule);
        }
    }
    loaded
}

pub fn build_detection_rules(
    settings: &SecuritySettings,
    connections_available: bool,
    applications_measured: bool,
    dns_available: bool,
    dns_reason: Option<&str>,
) -> Vec<SecurityDetectionRule> {
    default_rule_definitions()
        .into_iter()
        .map(
            |(id, name, category, detection_kind, description, caveat, req, def_cfg)| {
                let config = settings
                    .rule_configs
                    .iter()
                    .find(|c| c.id == id)
                    .cloned()
                    .unwrap_or(def_cfg);

                let mut available = true;
                let mut unavailable_reason: Option<String> = None;

                if req.contains(&"dns") && !dns_available {
                    available = false;
                    unavailable_reason = Some(
                        dns_reason
                            .unwrap_or("DNS packet monitoring is currently disabled or unavailable.")
                            .to_string(),
                    );
                } else if req.contains(&"connections") && !connections_available {
                    available = false;
                    unavailable_reason =
                        Some("OS socket connection inspection is currently unavailable.".to_string());
                } else if id == "traffic_app_bandwidth_anomaly" && !applications_measured {
                    available = false;
                    unavailable_reason = Some(
                        "Per-application bandwidth measurement is unavailable without kernel attribution or elevation."
                            .to_string(),
                    );
                } else if id == "traffic_baseline_deviation" && !settings.enable_statistical_baseline {
                    available = false;
                    unavailable_reason = Some(
                        "Statistical baseline comparison is disabled in Security Settings.".to_string(),
                    );
                }

                SecurityDetectionRule {
                    id: id.to_string(),
                    name: name.to_string(),
                    category,
                    detection_kind,
                    description: description.to_string(),
                    caveat: caveat.to_string(),
                    required_sources: req.into_iter().map(|s| s.to_string()).collect(),
                    available,
                    unavailable_reason,
                    config,
                }
            },
        )
        .collect()
}
