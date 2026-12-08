use super::models::{LatencyMeasurement, LatencyMethod, LatencyStatistics, NetworkProbeTarget, ProbeTargetKind};
use super::servers::validate_http_url;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

pub fn is_valid_probe_target(target: &str) -> bool {
    let t = target.trim();
    !t.is_empty()
        && t.len() <= 253
        && t.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':'))
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub async fn run_icmp_ping_ms(target: &str, timeout_ms: u64) -> Result<f64, String> {
    let clean = target.trim().to_string();
    if !is_valid_probe_target(&clean) {
        return Err("Invalid ICMP probe target.".to_string());
    }
    let timeout_ms = timeout_ms.clamp(250, 10_000);

    tokio::task::spawn_blocking(move || {
        let mut cmd = std::process::Command::new("ping");
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.args(["-n", "1", "-w", &timeout_ms.to_string(), &clean]);
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        #[cfg(not(target_os = "windows"))]
        {
            let secs = ((timeout_ms + 999) / 1000).max(1);
            cmd.args(["-c", "1", "-W", &secs.to_string(), &clean]);
        }

        let output = cmd
            .output()
            .map_err(|e| format!("ICMP ping utility unavailable: {}", e))?;
        if !output.status.success() {
            return Err("ICMP request timed out or filtered by host/network.".to_string());
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        for token in stdout.split_whitespace() {
            let lower = token.to_lowercase();
            if let Some(val) = lower.strip_prefix("time=") {
                let num_str = val.trim_end_matches("ms");
                if let Ok(ms) = num_str.parse::<f64>() {
                    return Ok((ms * 100.0).round() / 100.0);
                }
            } else if lower.starts_with("time<1ms") {
                return Ok(0.5);
            }
        }
        Err("Unable to parse RTT from ICMP ping output.".to_string())
    })
    .await
    .map_err(|e| format!("ICMP task error: {}", e))?
}

pub async fn run_tcp_connect_ms(host: &str, port: u16, timeout_ms: u64) -> Result<f64, String> {
    let clean = host.trim();
    if !is_valid_probe_target(clean) {
        return Err("Invalid TCP target host.".to_string());
    }
    let addr = if clean.contains(':') && !clean.starts_with('[') {
        format!("[{}]:{}", clean, port)
    } else {
        format!("{}:{}", clean, port)
    };
    let start = Instant::now();
    match tokio::time::timeout(
        Duration::from_millis(timeout_ms.clamp(250, 15_000)),
        TcpStream::connect(&addr),
    )
    .await
    {
        Ok(Ok(_stream)) => Ok(((start.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0),
        Ok(Err(e)) => Err(format!("TCP connect error: {}", e)),
        Err(_) => Err(format!("TCP connect timed out after {}ms", timeout_ms)),
    }
}

pub async fn run_http_probe_ms(url: &str, timeout_ms: u64) -> Result<f64, String> {
    let parsed = validate_http_url(url)?;
    if parsed.scheme == "http" {
        let addr = if parsed.host.contains(':') {
            format!("[{}]:{}", parsed.host, parsed.port)
        } else {
            format!("{}:{}", parsed.host, parsed.port)
        };
        let timeout = Duration::from_millis(timeout_ms.clamp(250, 15_000));
        let start = Instant::now();
        let fut = async {
            let mut stream = TcpStream::connect(&addr)
                .await
                .map_err(|e| format!("HTTP connect failed: {}", e))?;
            let req = format!(
                "GET {} HTTP/1.1\r\nHost: {}\r\nConnection: close\r\nUser-Agent: SysMon-Pro/1.3\r\n\r\n",
                parsed.path_and_query, parsed.host
            );
            stream
                .write_all(req.as_bytes())
                .await
                .map_err(|e| format!("HTTP write failed: {}", e))?;
            let mut buf = [0u8; 512];
            let n = stream
                .read(&mut buf)
                .await
                .map_err(|e| format!("HTTP read failed: {}", e))?;
            if n == 0 {
                return Err("Empty HTTP response".to_string());
            }
            let head = String::from_utf8_lossy(&buf[..n]);
            if !head.starts_with("HTTP/") {
                return Err("Non-HTTP response received".to_string());
            }
            Ok(((start.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0)
        };
        return tokio::time::timeout(timeout, fut)
            .await
            .map_err(|_| format!("HTTP probe timed out after {}ms", timeout_ms))?;
    }

    // HTTPS fallback using curl without invoking any shell
    let clean_url = parsed.full_url;
    let secs = ((timeout_ms + 999) / 1000).max(1).to_string();
    tokio::task::spawn_blocking(move || {
        let start = Instant::now();
        let out = std::process::Command::new("curl")
            .args([
                "--silent",
                "--show-error",
                "--fail",
                "--max-time",
                &secs,
                "--output",
                if cfg!(windows) { "NUL" } else { "/dev/null" },
                &clean_url,
            ])
            .output()
            .map_err(|_| "HTTPS HTTP timing requires curl when TLS crate is absent.".to_string())?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        Ok(((start.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0)
    })
    .await
    .map_err(|e| format!("HTTPS probe task failed: {}", e))?
}

pub async fn run_dns_lookup_ms(host: &str, timeout_ms: u64) -> Result<f64, String> {
    let clean = host.trim();
    if !is_valid_probe_target(clean) {
        return Err("Invalid DNS hostname.".to_string());
    }
    let addr = format!("{}:443", clean);
    let start = Instant::now();
    match tokio::time::timeout(
        Duration::from_millis(timeout_ms.clamp(250, 10_000)),
        tokio::net::lookup_host(addr),
    )
    .await
    {
        Ok(Ok(mut addrs)) => {
            if addrs.next().is_some() {
                Ok(((start.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0)
            } else {
                Err("DNS lookup returned no addresses.".to_string())
            }
        }
        Ok(Err(e)) => Err(format!("DNS resolution failed: {}", e)),
        Err(_) => Err("DNS lookup timed out.".to_string()),
    }
}

pub async fn probe_http_or_tcp_rtt(
    host: &str,
    port: u16,
    http_url: Option<&str>,
    method: LatencyMethod,
    timeout_ms: u64,
) -> Result<f64, String> {
    match method {
        LatencyMethod::Icmp => run_icmp_ping_ms(host, timeout_ms).await,
        LatencyMethod::Tcp => run_tcp_connect_ms(host, port, timeout_ms).await,
        LatencyMethod::Http => {
            let url = http_url
                .map(str::to_string)
                .unwrap_or_else(|| format!("http://{}:{}/", host, port));
            run_http_probe_ms(&url, timeout_ms).await
        }
        LatencyMethod::Dns => run_dns_lookup_ms(host, timeout_ms).await,
    }
}

pub async fn measure_target(target: &NetworkProbeTarget, timeout_ms: u64) -> LatencyMeasurement {
    let ts = now_ms();
    let dns_lookup_ms = if target.host.parse::<std::net::IpAddr>().is_err() {
        run_dns_lookup_ms(&target.host, timeout_ms).await.ok()
    } else {
        None
    };

    let port = target.port.unwrap_or(if target.kind == ProbeTargetKind::DnsServer {
        53
    } else {
        443
    });

    let res = probe_http_or_tcp_rtt(
        &target.host,
        port,
        target.http_url.as_deref(),
        target.method,
        timeout_ms,
    )
    .await;

    LatencyMeasurement {
        id: format!("lat-{}-{}", target.id, ts),
        timestamp_ms: ts,
        target_id: target.id.clone(),
        target_label: target.label.clone(),
        target_host: target.host.clone(),
        kind: target.kind,
        method: target.method,
        rtt_ms: res.as_ref().ok().copied(),
        dns_lookup_ms,
        success: res.is_ok(),
        error: res.err(),
    }
}

pub fn window_secs(window: &str) -> u64 {
    match window.trim() {
        "1m" => 60,
        "5m" => 300,
        "15m" => 900,
        "30m" => 1800,
        "1h" => 3600,
        "24h" => 86_400,
        "7d" => 7 * 86_400,
        "30d" => 30 * 86_400,
        "90d" => 90 * 86_400,
        _ => 900,
    }
}

pub fn compute_latency_statistics(
    samples: &[LatencyMeasurement],
    window: &str,
    target_id: Option<&str>,
    now: u64,
) -> LatencyStatistics {
    let cutoff = now.saturating_sub(window_secs(window) * 1000);
    let filtered: Vec<LatencyMeasurement> = samples
        .iter()
        .filter(|s| s.timestamp_ms >= cutoff && target_id.map_or(true, |tid| s.target_id == tid))
        .cloned()
        .collect();

    let mut valid_rtts: Vec<f64> = filtered.iter().filter_map(|s| s.rtt_ms).collect();
    valid_rtts.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

    let valid_count = valid_rtts.len();
    let failed_count = filtered.len().saturating_sub(valid_count);
    let current_ms = filtered.iter().rev().find_map(|s| s.rtt_ms);

    let (avg_ms, min_ms, max_ms, median_ms, p95_ms) = if valid_count > 0 {
        let sum: f64 = valid_rtts.iter().sum();
        let avg = ((sum / valid_count as f64) * 100.0).round() / 100.0;
        let min = valid_rtts[0];
        let max = valid_rtts[valid_count - 1];
        let median = if valid_count % 2 == 1 {
            valid_rtts[valid_count / 2]
        } else {
            ((valid_rtts[valid_count / 2 - 1] + valid_rtts[valid_count / 2]) / 2.0 * 100.0).round()
                / 100.0
        };
        let p95_idx = ((valid_count as f64 * 0.95).ceil() as usize)
            .saturating_sub(1)
            .min(valid_count - 1);
        (Some(avg), Some(min), Some(max), Some(median), Some(valid_rtts[p95_idx]))
    } else {
        (None, None, None, None, None)
    };

    LatencyStatistics {
        window: window.to_string(),
        target_id: target_id.map(str::to_string),
        method: filtered.last().map(|s| s.method),
        current_ms,
        avg_ms,
        min_ms,
        max_ms,
        median_ms,
        p95_ms,
        sample_count: filtered.len(),
        valid_count,
        failed_count,
        points: filtered.into_iter().rev().take(300).collect::<Vec<_>>().into_iter().rev().collect(),
    }
}
