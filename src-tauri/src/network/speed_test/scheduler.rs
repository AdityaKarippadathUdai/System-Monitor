use super::models::LatencyMethod;
use super::models::{NetworkMonitoringSettings, NetworkProbeTarget, ProbeTargetKind};
use crate::models::NetworkInterface;

pub fn build_probe_targets(
    interfaces: &[NetworkInterface],
    dns_servers: &[String],
    selected_server_host: Option<&str>,
    settings: &NetworkMonitoringSettings,
) -> Vec<NetworkProbeTarget> {
    let mut targets = Vec::new();
    let mut seen_hosts = std::collections::HashSet::new();

    if let Some(gw) = interfaces
        .iter()
        .find(|i| i.is_up && i.interface_type != "loopback")
        .and_then(|i| i.gateway.as_ref())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
    {
        seen_hosts.insert(format!("gw:{}", gw));
        targets.push(NetworkProbeTarget {
            id: format!("target-gateway-{}", gw),
            label: format!("Default Gateway ({})", gw),
            host: gw,
            port: None,
            http_url: None,
            kind: ProbeTargetKind::Gateway,
            method: LatencyMethod::Icmp,
            enabled: true,
        });
    }

    for dns in dns_servers.iter().take(2) {
        let d = dns.trim();
        if d.is_empty() || d == "127.0.0.53" || d == "::1" {
            continue;
        }
        if seen_hosts.insert(format!("dns:{}", d)) {
            targets.push(NetworkProbeTarget {
                id: format!("target-dns-{}", d),
                label: format!("Configured DNS ({})", d),
                host: d.to_string(),
                port: Some(53),
                http_url: None,
                kind: ProbeTargetKind::DnsServer,
                method: LatencyMethod::Tcp,
                enabled: true,
            });
        }
    }

    if let Some(srv_host) = selected_server_host.filter(|s| !s.trim().is_empty()) {
        let clean = srv_host.trim().to_string();
        if seen_hosts.insert(format!("srv:{}", clean)) {
            targets.push(NetworkProbeTarget {
                id: format!("target-server-{}", clean),
                label: format!("Test Server ({})", clean),
                host: clean,
                port: Some(443),
                http_url: None,
                kind: ProbeTargetKind::TestServer,
                method: LatencyMethod::Tcp,
                enabled: true,
            });
        }
    }

    for custom in &settings.custom_targets {
        if custom.enabled {
            targets.push(custom.clone());
        }
    }

    targets
}
