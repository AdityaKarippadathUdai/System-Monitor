use super::download::{compute_mbps, TransferSample};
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
pub struct UploadTransferOutcome {
    pub bytes_uploaded: u64,
    pub duration_secs: f64,
    pub mbps: Option<f64>,
    pub loaded_latency_ms: Option<f64>,
    pub cancelled: bool,
    pub partial: bool,
    pub note: String,
}

/// Generates a deterministic non-PII synthetic payload chunk (never reads local user files).
fn synthetic_chunk() -> Vec<u8> {
    let mut chunk = vec![0u8; 65_536];
    let mut state: u32 = 0x5A17_9C3D;
    for b in chunk.iter_mut() {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        *b = (state & 0xFF) as u8;
    }
    chunk
}

pub async fn run_streaming_upload<F>(
    url: &str,
    duration_secs: u64,
    max_bytes: u64,
    timeout_secs: u64,
    probe_method: LatencyMethod,
    latency_url: &str,
    cancel: Arc<AtomicBool>,
    mut on_sample: F,
) -> Result<UploadTransferOutcome, String>
where
    F: FnMut(TransferSample),
{
    let parsed = validate_http_url(url)?;
    let max_duration = Duration::from_secs(duration_secs.clamp(2, 30));
    let hard_timeout = Duration::from_secs(timeout_secs.clamp(5, 60));
    let planned_bytes = max_bytes.clamp(65_536, 512 * 1024 * 1024);

    if parsed.scheme == "https" {
        return run_https_upload_via_curl(
            &parsed.full_url,
            max_duration,
            hard_timeout,
            planned_bytes.min(32 * 1024 * 1024),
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
        .map_err(|_| format!("Timed out connecting to upload endpoint {}:{}", parsed.host, parsed.port))?
        .map_err(|e| format!("Failed connecting to upload endpoint: {}", e))?;

    let header = format!(
        "POST {} HTTP/1.1\r\nHost: {}\r\nContent-Type: application/octet-stream\r\nTransfer-Encoding: chunked\r\nConnection: close\r\nUser-Agent: SysMon-Pro/1.3\r\n\r\n",
        parsed.path_and_query, parsed.host
    );
    stream
        .write_all(header.as_bytes())
        .await
        .map_err(|e| format!("Failed sending HTTP POST header: {}", e))?;

    let chunk = synthetic_chunk();
    let chunk_head = format!("{:x}\r\n", chunk.len()).into_bytes();
    let lat_parsed = validate_http_url(latency_url).ok();

    let start = Instant::now();
    let mut bytes_uploaded: u64 = 0;
    let mut last_report = Instant::now();
    let mut last_loaded_ping = Instant::now();
    let mut loaded_samples: Vec<f64> = Vec::new();
    let mut cancelled = false;
    let mut partial = false;

    while start.elapsed() < max_duration && bytes_uploaded < planned_bytes {
        if cancel.load(Ordering::SeqCst) {
            cancelled = true;
            partial = true;
            break;
        }
        let write_fut = async {
            stream.write_all(&chunk_head).await?;
            stream.write_all(&chunk).await?;
            stream.write_all(b"\r\n").await
        };
        match tokio::time::timeout(Duration::from_millis(1500), write_fut).await {
            Ok(Ok(())) => {
                bytes_uploaded += chunk.len() as u64;
            }
            Ok(Err(e)) => {
                if bytes_uploaded > 0 {
                    partial = true;
                    break;
                }
                return Err(format!("Upload transfer failed: {}", e));
            }
            Err(_) => {
                partial = true;
                break;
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
            let elapsed = start.elapsed().as_secs_f64();
            if let Some(mbps) = compute_mbps(bytes_uploaded, elapsed) {
                on_sample(TransferSample {
                    bytes: bytes_uploaded,
                    elapsed_secs: elapsed,
                    mbps,
                    loaded_latency_ms: average_opt(&loaded_samples),
                });
            }
            last_report = Instant::now();
        }
    }

    let _ = tokio::time::timeout(Duration::from_millis(1000), stream.write_all(b"0\r\n\r\n")).await;
    let _ = tokio::time::timeout(Duration::from_millis(800), stream.flush()).await;
    let mut ack_buf = [0u8; 256];
    let _ = tokio::time::timeout(Duration::from_millis(500), stream.read(&mut ack_buf)).await;

    let elapsed = start.elapsed().as_secs_f64();
    let mbps = compute_mbps(bytes_uploaded, elapsed);
    if bytes_uploaded == 0 && !cancelled {
        return Err("Upload completed with zero bytes transmitted.".to_string());
    }

    Ok(UploadTransferOutcome {
        bytes_uploaded,
        duration_secs: (elapsed * 100.0).round() / 100.0,
        mbps,
        loaded_latency_ms: average_opt(&loaded_samples),
        cancelled,
        partial,
        note: if cancelled {
            "Upload stopped upon cancellation.".to_string()
        } else if partial {
            "Upload ended early with partial bytes recorded.".to_string()
        } else {
            "Streaming chunked HTTP upload completed using generated non-PII bytes.".to_string()
        },
    })
}

async fn run_https_upload_via_curl<F>(
    url: &str,
    max_duration: Duration,
    hard_timeout: Duration,
    byte_cap: u64,
    latency_url: &str,
    probe_method: LatencyMethod,
    cancel: Arc<AtomicBool>,
    on_sample: &mut F,
) -> Result<UploadTransferOutcome, String>
where
    F: FnMut(TransferSample),
{
    let secs = max_duration.as_secs().min(hard_timeout.as_secs()).max(2).to_string();
    let clean_url = url.to_string();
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
            "-X",
            "POST",
            "-H",
            "Content-Type: application/octet-stream",
            "--data-binary",
            "@-",
            "--output",
            if cfg!(windows) { "NUL" } else { "/dev/null" },
            "--write-out",
            "%{size_upload}",
            &clean_url,
        ])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|_| {
            "HTTPS upload testing requires system `curl`; configure an HTTP or self-hosted endpoint for native Rust streaming.".to_string()
        })?;

    if let Some(mut stdin) = child.stdin.take() {
        let cancel_writer = cancel.clone();
        tokio::spawn(async move {
            let chunk = synthetic_chunk();
            let mut sent = 0u64;
            while sent < byte_cap && !cancel_writer.load(Ordering::SeqCst) {
                if stdin.write_all(&chunk).await.is_err() {
                    break;
                }
                sent += chunk.len() as u64;
            }
            let _ = stdin.shutdown().await;
        });
    }

    loop {
        if cancel.load(Ordering::SeqCst) {
            let _ = child.kill().await;
            return Ok(UploadTransferOutcome {
                bytes_uploaded: 0,
                duration_secs: (start.elapsed().as_secs_f64() * 100.0).round() / 100.0,
                mbps: None,
                loaded_latency_ms: average_opt(&loaded_samples),
                cancelled: true,
                partial: true,
                note: "HTTPS upload cancelled.".to_string(),
            });
        }
        if let Some(status) = child.try_wait().map_err(|e| format!("Wait error: {}", e))? {
            let output = child.wait_with_output().await.map_err(|e| format!("Output error: {}", e))?;
            if !status.success() && output.stdout.is_empty() {
                let err_msg = String::from_utf8_lossy(&output.stderr).trim().to_string();
                return Err(if err_msg.is_empty() {
                    "HTTPS upload failed.".to_string()
                } else {
                    err_msg
                });
            }
            let bytes: u64 = String::from_utf8_lossy(&output.stdout).trim().parse().unwrap_or(0);
            let elapsed = start.elapsed().as_secs_f64();
            let mbps = compute_mbps(bytes, elapsed);
            return Ok(UploadTransferOutcome {
                bytes_uploaded: bytes,
                duration_secs: (elapsed * 100.0).round() / 100.0,
                mbps,
                loaded_latency_ms: average_opt(&loaded_samples),
                cancelled: false,
                partial: false,
                note: "HTTPS upload completed via system TLS transfer.".to_string(),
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

fn average_opt(vals: &[f64]) -> Option<f64> {
    if vals.is_empty() {
        return None;
    }
    let avg = vals.iter().sum::<f64>() / vals.len() as f64;
    Some((avg * 100.0).round() / 100.0)
}
