use super::latency::probe_http_or_tcp_rtt;
use super::models::{LatencyMethod, NewSpeedTestServerInput, SpeedTestServer};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn default_speed_test_servers() -> Vec<SpeedTestServer> {
    vec![
        SpeedTestServer {
            id: "local-self-hosted-http".to_string(),
            name: "Local / Self-Hosted Test Endpoint".to_string(),
            provider: "Self-Hosted HTTP Endpoint".to_string(),
            host: "127.0.0.1".to_string(),
            download_url: "http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/download?bytes=16777216".to_string(),
            upload_url: "http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/upload".to_string(),
            latency_url: "http://127.0.0.1:3000/api/network/speed-test/mock-endpoint/ping".to_string(),
            region: "Local Loopback / LAN".to_string(),
            location_verified: true,
            priority: 100,
            is_custom: false,
            is_self_hosted_template: true,
            enabled: false,
            last_rtt_ms: None,
            available: None,
            last_checked_ms: None,
            notes: "Reference loopback/self-hosted LibreSpeed-compatible HTTP endpoint template. Enable or add your own LAN/WAN LibreSpeed/OpenSpeedTest/nginx server URL.".to_string(),
        },
        SpeedTestServer {
            id: "cloudflare-speed-custom-template".to_string(),
            name: "Cloudflare Speed Endpoint (HTTPS)".to_string(),
            provider: "Cloudflare Speed".to_string(),
            host: "speed.cloudflare.com".to_string(),
            download_url: "https://speed.cloudflare.com/__down?bytes=25000000".to_string(),
            upload_url: "https://speed.cloudflare.com/__up".to_string(),
            latency_url: "https://speed.cloudflare.com/__down?bytes=0".to_string(),
            region: "Anycast Edge (Region depends on ISP routing)".to_string(),
            location_verified: false,
            priority: 80,
            is_custom: false,
            is_self_hosted_template: false,
            enabled: true,
            last_rtt_ms: None,
            available: None,
            last_checked_ms: None,
            notes: "Public speed-test endpoint subject to availability and HTTPS transfer tool availability; subject to ISP/CDN routing.".to_string(),
        },
    ]
}

pub fn validate_http_url(raw: &str) -> Result<ParsedHttpUrl, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 1024 {
        return Err("URL must be between 1 and 1024 characters.".to_string());
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("URL contains invalid whitespace or control characters.".to_string());
    }
    let (scheme, rest) = if let Some(r) = trimmed.strip_prefix("http://") {
        ("http", r)
    } else if let Some(r) = trimmed.strip_prefix("https://") {
        ("https", r)
    } else {
        return Err("Only http:// and https:// endpoints are permitted.".to_string());
    };

    let (authority, path_and_query) = match rest.find('/') {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, "/"),
    };

    if authority.is_empty() || authority.contains('@') {
        return Err("URL authority is empty or contains disallowed credentials.".to_string());
    }

    let (host, port) = if authority.starts_with('[') {
        let close = authority
            .find(']')
            .ok_or_else(|| "Malformed IPv6 host in URL.".to_string())?;
        let h = &authority[1..close];
        let tail = &authority[close + 1..];
        let p = if tail.is_empty() {
            if scheme == "https" {
                443
            } else {
                80
            }
        } else if let Some(pstr) = tail.strip_prefix(':') {
            pstr.parse::<u16>()
                .map_err(|_| "Invalid port in URL.".to_string())?
        } else {
            return Err("Malformed IPv6 port suffix.".to_string());
        };
        (h.to_string(), p)
    } else if let Some(colon) = authority.rfind(':') {
        let h = &authority[..colon];
        let pstr = &authority[colon + 1..];
        let p = pstr
            .parse::<u16>()
            .map_err(|_| "Invalid port number in URL.".to_string())?;
        (h.to_string(), p)
    } else {
        (
            authority.to_string(),
            if scheme == "https" { 443 } else { 80 },
        )
    };

    let lower = host.to_ascii_lowercase();
    if lower.is_empty()
        || lower == "169.254.169.254"
        || lower == "metadata.google.internal"
        || lower == "metadata"
    {
        return Err("Disallowed metadata or empty target host.".to_string());
    }
    if !host
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':'))
    {
        return Err("Host contains unsupported characters.".to_string());
    }

    Ok(ParsedHttpUrl {
        scheme: scheme.to_string(),
        host,
        port,
        path_and_query: path_and_query.to_string(),
        full_url: trimmed.to_string(),
    })
}

#[derive(Debug, Clone)]
pub struct ParsedHttpUrl {
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub path_and_query: String,
    pub full_url: String,
}

pub fn build_custom_server(input: NewSpeedTestServerInput) -> Result<SpeedTestServer, String> {
    let name = input.name.trim();
    if name.is_empty() || name.len() > 80 {
        return Err("Server name must be 1 to 80 characters.".to_string());
    }
    let dl = validate_http_url(&input.download_url)?;
    let _ul = validate_http_url(&input.upload_url)?;
    let _lat = validate_http_url(&input.latency_url)?;

    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    let provider = input.provider.trim();
    let region = input
        .region
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("User-Configured")
        .to_string();

    Ok(SpeedTestServer {
        id: format!("custom-{}", now_ms),
        name: name.to_string(),
        provider: if provider.is_empty() {
            "Custom Server".to_string()
        } else {
            provider.to_string()
        },
        host: dl.host,
        download_url: input.download_url.trim().to_string(),
        upload_url: input.upload_url.trim().to_string(),
        latency_url: input.latency_url.trim().to_string(),
        region,
        location_verified: false,
        priority: input.priority.unwrap_or(90).min(100),
        is_custom: true,
        is_self_hosted_template: false,
        enabled: true,
        last_rtt_ms: None,
        available: None,
        last_checked_ms: None,
        notes: "User-configured HTTP/HTTPS speed test endpoint.".to_string(),
    })
}

pub async fn probe_servers_and_select(
    servers: &mut [SpeedTestServer],
    timeout_ms: u64,
    preferred_id: Option<&str>,
    auto_select: bool,
) -> Option<SpeedTestServer> {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    for srv in servers.iter_mut() {
        if !srv.enabled {
            continue;
        }
        if let Ok(parsed) = validate_http_url(&srv.latency_url) {
            let method = if parsed.scheme == "http" {
                LatencyMethod::Http
            } else {
                LatencyMethod::Tcp
            };
            let res = probe_http_or_tcp_rtt(
                &parsed.host,
                parsed.port,
                Some(&srv.latency_url),
                method,
                timeout_ms,
            )
            .await;
            srv.available = Some(res.is_ok());
            srv.last_rtt_ms = res.ok();
            srv.last_checked_ms = Some(now_ms);
        } else {
            srv.available = Some(false);
            srv.last_rtt_ms = None;
            srv.last_checked_ms = Some(now_ms);
        }
    }

    if !auto_select {
        if let Some(pid) = preferred_id {
            if let Some(found) = servers.iter().find(|s| s.id == pid && s.enabled) {
                return Some(found.clone());
            }
        }
    }

    servers
        .iter()
        .filter(|s| s.enabled && s.available == Some(true))
        .min_by(|a, b| {
            let sa = a.last_rtt_ms.unwrap_or(9999.0) - (a.priority as f64 * 0.15);
            let sb = b.last_rtt_ms.unwrap_or(9999.0) - (b.priority as f64 * 0.15);
            sa.partial_cmp(&sb).unwrap_or(std::cmp::Ordering::Equal)
        })
        .cloned()
        .or_else(|| servers.iter().find(|s| s.enabled).cloned())
}
