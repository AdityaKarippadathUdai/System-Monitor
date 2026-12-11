use super::models::LatencyMethod;
use super::models::{NetworkMonitoringSettings, NetworkProbeTarget, ProbeTargetKind};
use crate::models::NetworkInterface;

pub fn select_gateway_for_probing(interfaces: &[NetworkInterface]) -> Option<String> {
    let candidates = interfaces.iter().filter_map(|iface| {
        if !iface.is_up || iface.r#type == "loopback" {
            return None;
        }
        let gw = iface
            .gateway
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())?;
        let tier: u8 = if iface.r#type != "vpn" && iface.r#type != "virtual" && iface.ip4.is_some()
        {
            0
        } else if iface.ip4.is_some() {
            1
        } else {
            2
        };
        let total_bytes = iface.rx_bytes_total.saturating_add(iface.tx_bytes_total);
        Some((tier, std::cmp::Reverse(total_bytes), iface.name.as_str(), gw))
    });

    candidates.min().map(|(_, _, _, gw)| gw.to_string())
}

pub fn build_probe_targets(
    interfaces: &[NetworkInterface],
    dns_servers: &[String],
    selected_server_host: Option<&str>,
    settings: &NetworkMonitoringSettings,
) -> Vec<NetworkProbeTarget> {
    let mut targets = Vec::new();
    let mut seen_hosts = std::collections::HashSet::new();

    if let Some(gw) = select_gateway_for_probing(interfaces) {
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
