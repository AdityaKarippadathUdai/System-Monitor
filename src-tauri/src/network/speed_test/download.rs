use super::latency::probe_http_or_tcp_rtt;
use super::models::LatencyMethod;
use super::servers::validate_http_url;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

#[derive(Debug, Clone)]
pub struct TransferSample {
    pub bytes: u64,
    pub elapsed_secs: f64,
    pub mbps: f64,
    pub loaded_latency_ms: Option<f64>,
}

#[derive(Debug, Clone)]
pub struct DownloadTransferOutcome {
    pub bytes_received: u64,
    pub duration_secs: f64,
    pub mbps: Option<f64>,
    pub loaded_latency_ms: Option<f64>,
    pub cancelled: bool,
    pub partial: bool,
    pub note: String,
}

pub fn compute_mbps(bytes: u64, elapsed_secs: f64) -> Option<f64> {
    if bytes == 0 || elapsed_secs <= 0.000_001 || !elapsed_secs.is_finite() {
        return None;
    }
    let mbps = (bytes as f64 * 8.0) / elapsed_secs / 1_000_000.0;
    Some((mbps * 100.0).round() / 100.0)
}

pub async fn run_streaming_download<F>(
    url: &str,
    duration_secs: u64,
    max_bytes: u64,
    timeout_secs: u64,
    probe_method: LatencyMethod,
    latency_url: &str,
    cancel: Arc<AtomicBool>,
    mut on_sample: F,
) -> Result<DownloadTransferOutcome, String>
where
    F: FnMut(TransferSample),
{
    let parsed = validate_http_url(url)?;
    let max_duration = Duration::from_secs(duration_secs.clamp(2, 30));
    let hard_timeout = Duration::from_secs(timeout_secs.clamp(5, 60));
    let max_bytes = max_bytes.clamp(65_536, 1024 * 1024 * 1024);

    if parsed.scheme == "https" {
        return run_https_download_via_curl(
            &parsed.full_url,
            max_duration,
            hard_timeout,
            latency_url,
            probe_method,
            cancel,
            &mut on_sample,
        )
        .await;
    }

    let addr = if parsed.host.contains(':') {
        format!("[{}]:{}", parsed.host, parsed.port)
    } else {
        format!("{}:{}", parsed.host, parsed.port)
    };

    let mut stream = tokio::time::timeout(hard_timeout, TcpStream::connect(&addr))
        .await
        .map_err(|_| format!("Timed out connecting to download endpoint {}:{}", parsed.host, parsed.port))?
        .map_err(|e| format!("Failed connecting to download endpoint: {}", e))?;

    let req = format!(
        "GET {} HTTP/1.1\r\nHost: {}\r\nConnection: close\r\nAccept: application/octet-stream\r\nUser-Agent: SysMon-Pro/1.3\r\n\r\n",
        parsed.path_and_query, parsed.host
    );
    stream
        .write_all(req.as_bytes())
        .await
        .map_err(|e| format!("Failed sending HTTP GET: {}", e))?;

    // Read response header cleanly before timing throughput
    let mut header_buf = Vec::with_capacity(2048);
    let mut tmp = [0u8; 4096];
    let mut body_initial: Vec<u8> = Vec::new();
    let header_deadline = Instant::now() + hard_timeout;

    loop {
        if cancel.load(Ordering::SeqCst) {
            return Ok(DownloadTransferOutcome {
                bytes_received: 0,
                duration_secs: 0.0,
                mbps: None,
                loaded_latency_ms: None,
                cancelled: true,
                partial: true,
                note: "Download cancelled before payload transfer started.".to_string(),
            });
        }
        if Instant::now() >= header_deadline {
            return Err("Timed out waiting for HTTP response headers.".to_string());
        }
        let n = tokio::time::timeout(Duration::from_millis(1000), stream.read(&mut tmp))
            .await
            .map_err(|_| "Timed out reading download response headers.".to_string())?
            .map_err(|e| format!("Download read error: {}", e))?;
        if n == 0 {
            return Err("Download server closed connection before sending headers.".to_string());
        }
        header_buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = find_header_end(&header_buf) {
            let status_line = String::from_utf8_lossy(&header_buf[..pos])
                .lines()
                .next()
                .unwrap_or("")
                .to_string();
            if !status_line.contains(" 200 ") && !status_line.contains(" 206 ") {
                return Err(format!("Download endpoint returned status: {}", status_line));
            }
            if header_buf.len() > pos + 4 {
                body_initial.extend_from_slice(&header_buf[pos + 4..]);
            }
            break;
        }
        if header_buf.len() > 16 * 1024 {
            return Err("Response header exceeded 16KB safety cap.".to_string());
        }
    }

    let transfer_start = Instant::now();
    let mut bytes_received: u64 = body_initial.len() as u64;
    let mut buf = [0u8; 65_536];
    let mut last_report = Instant::now();
    let mut last_loaded_ping = Instant::now();
    let mut loaded_samples: Vec<f64> = Vec::new();
    let mut cancelled = false;
    let mut partial = false;

    let lat_parsed = validate_http_url(latency_url).ok();

    while transfer_start.elapsed() < max_duration && bytes_received < max_bytes {
        if cancel.load(Ordering::SeqCst) {
            cancelled = true;
            partial = true;
            break;
        }

        let read_res = tokio::time::timeout(Duration::from_millis(250), stream.read(&mut buf)).await;
        match read_res {
            Ok(Ok(0)) => break,
            Ok(Ok(n)) => {
                bytes_received += n as u64;
            }
            Ok(Err(e)) => {
                if bytes_received > 0 {
                    partial = true;
                    break;
                }
                return Err(format!("Streaming download interrupted: {}", e));
            }
            Err(_) => {
                if transfer_start.elapsed() >= hard_timeout {
                    partial = true;
                    break;
                }
            }
        }

        if last_loaded_ping.elapsed() >= Duration::from_millis(900) {
            if let Some(ref lp) = lat_parsed {
                if let Ok(rtt) = probe_http_or_tcp_rtt(
                    &lp.host,
                    lp.port,
                    Some(&lp.full_url),
                    if lp.scheme == "http" && probe_method == LatencyMethod::Http {
                        LatencyMethod::Http
                    } else {
                        LatencyMethod::Tcp
                    },
                    1200,
                )
                .await
                {
                    loaded_samples.push(rtt);
                }
            }
            last_loaded_ping = Instant::now();
        }

        if last_report.elapsed() >= Duration::from_millis(200) {
            let elapsed = transfer_start.elapsed().as_secs_f64();
            if let Some(mbps) = compute_mbps(bytes_received, elapsed) {
                let loaded_avg = average_opt(&loaded_samples);
                on_sample(TransferSample {
                    bytes: bytes_received,
                    elapsed_secs: elapsed,
                    mbps,
                    loaded_latency_ms: loaded_avg,
                });
            }
            last_report = Instant::now();
        }
    }

    let elapsed = transfer_start.elapsed().as_secs_f64();
    let mbps = compute_mbps(bytes_received, elapsed);
    let loaded_latency_ms = average_opt(&loaded_samples);
    if bytes_received == 0 && !cancelled {
        return Err("Download completed with zero payload bytes received.".to_string());
    }

    Ok(DownloadTransferOutcome {
        bytes_received,
        duration_secs: (elapsed * 100.0).round() / 100.0,
        mbps,
        loaded_latency_ms,
        cancelled,
        partial,
        note: if cancelled {
            "Download stopped upon cancellation.".to_string()
        } else if partial {
            "Download ended early with partial bytes recorded.".to_string()
        } else {
            "Streaming HTTP download completed.".to_string()
        },
    })
}

async fn run_https_download_via_curl<F>(
    url: &str,
    max_duration: Duration,
    hard_timeout: Duration,
    latency_url: &str,
    probe_method: LatencyMethod,
    cancel: Arc<AtomicBool>,
    on_sample: &mut F,
) -> Result<DownloadTransferOutcome, String>
where
    F: FnMut(TransferSample),
{
    let secs = max_duration.as_secs().min(hard_timeout.as_secs()).max(2).to_string();
    let clean_url = url.to_string();
    let cancel_clone = cancel.clone();
    let lat_parsed = validate_http_url(latency_url).ok();

    let start = Instant::now();
    let mut loaded_samples = Vec::new();
    let mut child = tokio::process::Command::new("curl")
        .args([
            "--silent",
            "--show-error",
            "--fail",
            "--max-time",
            &secs,
            "--output",
            if cfg!(windows) { "NUL" } else { "/dev/null" },
            "--write-out",
            "%{size_download}",
            &clean_url,
        ])
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|_| {
            "HTTPS speed-test endpoints require system `curl` when no TLS crate is bundled; configure an HTTP or self-hosted endpoint for native Rust streaming.".to_string()
        })?;

    loop {
        if cancel_clone.load(Ordering::SeqCst) {
            let _ = child.kill().await;
            return Ok(DownloadTransferOutcome {
                bytes_received: 0,
                duration_secs: (start.elapsed().as_secs_f64() * 100.0).round() / 100.0,
                mbps: None,
                loaded_latency_ms: average_opt(&loaded_samples),
                cancelled: true,
                partial: true,
                note: "HTTPS download cancelled.".to_string(),
            });
        }
        if let Some(status) = child.try_wait().map_err(|e| format!("Wait error: {}", e))? {
            let output = child.wait_with_output().await.map_err(|e| format!("Output error: {}", e))?;
            if !status.success() && output.stdout.is_empty() {
                let err_msg = String::from_utf8_lossy(&output.stderr).trim().to_string();
                return Err(if err_msg.is_empty() {
                    "HTTPS download failed.".to_string()
                } else {
                    err_msg
                });
            }
            let bytes: u64 = String::from_utf8_lossy(&output.stdout).trim().parse().unwrap_or(0);
            let elapsed = start.elapsed().as_secs_f64();
            let mbps = compute_mbps(bytes, elapsed);
            return Ok(DownloadTransferOutcome {
                bytes_received: bytes,
                duration_secs: (elapsed * 100.0).round() / 100.0,
                mbps,
                loaded_latency_ms: average_opt(&loaded_samples),
                cancelled: false,
                partial: false,
                note: "HTTPS streaming download completed via system TLS transfer.".to_string(),
            });
        }
        if let Some(ref lp) = lat_parsed {
            if let Ok(rtt) = probe_http_or_tcp_rtt(
                &lp.host,
                lp.port,
                Some(&lp.full_url),
                if probe_method == LatencyMethod::Http {
                    LatencyMethod::Tcp
                } else {
                    probe_method
                },
                1000,
            )
            .await
            {
                loaded_samples.push(rtt);
            }
        }
        on_sample(TransferSample {
            bytes: 0,
            elapsed_secs: start.elapsed().as_secs_f64(),
            mbps: 0.0,
            loaded_latency_ms: average_opt(&loaded_samples),
        });
        tokio::time::sleep(Duration::from_millis(350)).await;
    }
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

fn average_opt(vals: &[f64]) -> Option<f64> {
    if vals.is_empty() {
        return None;
    }
    let avg = vals.iter().sum::<f64>() / vals.len() as f64;
    Some((avg * 100.0).round() / 100.0)
}
