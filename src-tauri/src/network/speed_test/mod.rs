pub mod download;
pub mod engine;
pub mod history;
pub mod jitter;
pub mod latency;
pub mod models;
pub mod notifications;
pub mod packet_loss;
pub mod quality_score;
pub mod scheduler;
pub mod servers;
pub mod stability;
pub mod upload;

pub use engine::SpeedTestEngine;

#[cfg(test)]
mod tests {
    use super::download::{compute_mbps, run_streaming_download};
    use super::history::SpeedTestHistoryStore;
    use super::jitter::compute_jitter_metrics;
    use super::latency::compute_latency_statistics;
    use super::models::{
        LatencyMeasurement, LatencyMethod, NewSpeedTestServerInput, ProbeTargetKind,
        QualityScoreLabel, QualityScoreWeights, SpeedTestConfig, SpeedTestStatus,
    };
    use super::packet_loss::compute_packet_loss_percent;
    use super::quality_score::compute_quality_score;
    use super::stability::StabilityTracker;
    use super::upload::run_streaming_upload;
    use super::SpeedTestEngine;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    };

    fn spawn_mock_http_server() -> (u16, Arc<AtomicBool>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind mock listener");
        let port = listener.local_addr().unwrap().port();
        listener.set_nonblocking(false).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let stop_clone = stop.clone();

        std::thread::spawn(move || {
            let payload = vec![0x42u8; 512 * 1024];
            while !stop_clone.load(Ordering::SeqCst) {
                if let Ok((mut sock, _)) = listener.accept() {
                    let _ = sock.set_read_timeout(Some(std::time::Duration::from_millis(500)));
                    let mut req_buf = [0u8; 2048];
                    let n = sock.read(&mut req_buf).unwrap_or(0);
                    let req_head = String::from_utf8_lossy(&req_buf[..n]).to_string();
                    if req_head.starts_with("GET /ping") {
                        let _ = sock.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
                    } else if req_head.starts_with("GET /download") {
                        let header = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            payload.len() * 4
                        );
                        let _ = sock.write_all(header.as_bytes());
                        for _ in 0..4 {
                            if sock.write_all(&payload).is_err() {
                                break;
                            }
                        }
                    } else if req_head.starts_with("POST /upload") {
                        let mut sink = [0u8; 8192];
                        let mut total = 0usize;
                        while total < 4 * 1024 * 1024 {
                            match sock.read(&mut sink) {
                                Ok(0) | Err(_) => break,
                                Ok(r) => {
                                    total += r;
                                    if sink[..r].windows(5).any(|w| w == b"0\r\n\r\n") {
                                        break;
                                    }
                                }
                            }
                        }
                        let _ = sock.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
                    } else {
                        let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    }
                }
            }
        });

        (port, stop)
    }

    #[test]
    fn test_speed_and_packet_loss_and_quality_score_math() {
        assert_eq!(compute_mbps(12_500_000, 1.0), Some(100.0));
        assert_eq!(compute_mbps(0, 1.0), None);
        assert_eq!(compute_packet_loss_percent(20, 18), Some(10.0));
        assert_eq!(compute_packet_loss_percent(0, 0), None);

        // Missing packet loss must return InsufficientData instead of assuming 0%
        let missing = compute_quality_score(
            true,
            Some(20.0),
            Some(4.0),
            None,
            Some(100.0),
            &QualityScoreWeights::default(),
            1000,
        );
        assert!(!missing.available);
        assert_eq!(missing.score, None);
        assert_eq!(missing.label, QualityScoreLabel::InsufficientData);
        assert!(missing.missing_metrics.contains(&"packet_loss".to_string()));

        let valid = compute_quality_score(
            true,
            Some(20.0),
            Some(5.0),
            Some(0.0),
            Some(100.0),
            &QualityScoreWeights::default(),
            1000,
        );
        assert!(valid.available);
        assert_eq!(valid.score, Some(100.0));
        assert_eq!(valid.label, QualityScoreLabel::Excellent);
    }

    #[test]
    fn test_latency_percentile_and_jitter_and_multi_target_stability() {
        let base = 1_700_000_000_000u64;
        let samples: Vec<LatencyMeasurement> = [10.0, 20.0, 14.0, 26.0, 16.0]
            .iter()
            .enumerate()
            .map(|(i, rtt)| LatencyMeasurement {
                id: format!("m{}", i),
                timestamp_ms: base + i as u64 * 1000,
                target_id: "gw".to_string(),
                target_label: "Gateway".to_string(),
                target_host: "192.168.1.1".to_string(),
                kind: ProbeTargetKind::Gateway,
                method: LatencyMethod::Tcp,
                rtt_ms: Some(*rtt),
                dns_lookup_ms: None,
                success: true,
                error: None,
            })
            .collect();

        let stats = compute_latency_statistics(&samples, "5m", None, base + 5000);
        assert_eq!(stats.min_ms, Some(10.0));
        assert_eq!(stats.max_ms, Some(26.0));
        assert_eq!(stats.median_ms, Some(16.0));

        // Diffs: |20-10|=10, |14-20|=6, |26-14|=12, |16-26|=10 -> avg = 38/4 = 9.5
        let jit = compute_jitter_metrics(&samples, "5m", None, base + 5000);
        assert_eq!(jit.avg_jitter_ms, Some(9.5));

        // Stability should not falsely claim Offline if only 1 of 2 internet endpoints fails
        let mut tracker = StabilityTracker::new();
        let batch = vec![
            LatencyMeasurement {
                id: "1".into(),
                timestamp_ms: base,
                target_id: "i1".into(),
                target_label: "Internet A".into(),
                target_host: "1.1.1.1".into(),
                kind: ProbeTargetKind::InternetEndpoint,
                method: LatencyMethod::Tcp,
                rtt_ms: None,
                dns_lookup_ms: None,
                success: false,
                error: Some("blocked".into()),
            },
            LatencyMeasurement {
                id: "2".into(),
                timestamp_ms: base,
                target_id: "i2".into(),
                target_label: "Internet B".into(),
                target_host: "9.9.9.9".into(),
                kind: ProbeTargetKind::InternetEndpoint,
                method: LatencyMethod::Tcp,
                rtt_ms: Some(12.0),
                dns_lookup_ms: None,
                success: true,
                error: None,
            },
        ];
        tracker.record_probe_batch(&batch, base);
        let st = tracker.snapshot();
        assert_ne!(st.state, super::models::NetworkStabilityState::Offline);
    }

    #[test]
    fn test_scheduler_gateway_selection_and_probe_targets() {
        use super::models::NetworkMonitoringSettings;
        use super::scheduler::{build_probe_targets, select_gateway_for_probing};
        use crate::models::NetworkInterface;

        let make_iface = |name: &str, r#type: &str, is_up: bool, ip4: Option<&str>, gw: Option<&str>, bytes: u64| {
            NetworkInterface {
                name: name.to_string(),
                display_name: name.to_string(),
                r#type: r#type.to_string(),
                ip4: ip4.map(ToString::to_string),
                ip6: None,
                mac: None,
                is_up,
                speed_mbps: Some(1000),
                mtu: Some(1500),
                rx_bytes_total: bytes,
                tx_bytes_total: 0,
                rx_speed_bytes_sec: 0,
                tx_speed_bytes_sec: 0,
                rx_packets: None,
                tx_packets: None,
                rx_errors: None,
                tx_errors: None,
                rx_dropped: None,
                tx_dropped: None,
                packet_loss_percent: None,
                subnet_mask: None,
                ip6_prefix: None,
                gateway: gw.map(ToString::to_string),
                dns_servers: Vec::new(),
            }
        };

        // Empty interface slice must not fail or produce a gateway target
        assert_eq!(select_gateway_for_probing(&[]), None);
        let empty_targets = build_probe_targets(
            &[],
            &["1.1.1.1".to_string()],
            Some("speed.cloudflare.com"),
            &NetworkMonitoringSettings::default(),
        );
        assert!(empty_targets.iter().all(|t| t.kind != ProbeTargetKind::Gateway));
        assert!(empty_targets.iter().any(|t| t.kind == ProbeTargetKind::TestServer && t.host == "speed.cloudflare.com"));

        // Loopback & disconnected interfaces must be excluded even if a gateway field is present;
        // physical uplink with gateway must be preferred over VPN/virtual adapters.
        let ifaces = vec![
            make_iface("lo", "loopback", true, Some("127.0.0.1"), Some("127.0.0.1"), 9_999_999),
            make_iface("eth1", "ethernet", false, Some("10.0.0.5"), Some("10.0.0.1"), 5_000_000),
            make_iface("wg0", "vpn", true, Some("10.64.0.2"), Some("10.64.0.1"), 2_000_000),
            make_iface("virbr0", "virtual", true, Some("192.168.122.1"), None, 1_500_000),
            make_iface("wlan0", "wifi", true, Some("192.168.1.25"), Some("192.168.1.1"), 100_000),
        ];
        assert_eq!(select_gateway_for_probing(&ifaces).as_deref(), Some("192.168.1.1"));

        let targets = build_probe_targets(
            &ifaces,
            &["127.0.0.53".to_string(), "8.8.8.8".to_string()],
            Some("speed.cloudflare.com"),
            &NetworkMonitoringSettings::default(),
        );
        assert!(targets.iter().any(|t| t.kind == ProbeTargetKind::Gateway && t.host == "192.168.1.1"));
        assert!(targets.iter().any(|t| t.kind == ProbeTargetKind::DnsServer && t.host == "8.8.8.8"));
        assert!(!targets.iter().any(|t| t.host == "127.0.0.53"));
        assert!(targets.iter().any(|t| t.kind == ProbeTargetKind::TestServer && t.host == "speed.cloudflare.com"));
    }

    #[tokio::test]
    async fn test_mock_http_speed_test_and_cancellation() {
        let (port, stop) = spawn_mock_http_server();
        let store = SpeedTestHistoryStore::with_paths(None, None);
        let engine = SpeedTestEngine::with_store(store);

        engine
            .add_custom_server(NewSpeedTestServerInput {
                name: "Mock Test Server".to_string(),
                provider: "Local Mock".to_string(),
                download_url: format!("http://127.0.0.1:{}/download", port),
                upload_url: format!("http://127.0.0.1:{}/upload", port),
                latency_url: format!("http://127.0.0.1:{}/ping", port),
                region: Some("Loopback".to_string()),
                priority: Some(100),
            })
            .expect("custom server created");

        let custom_id = engine
            .get_history("24h")
            .speed_tests
            .len();
        assert_eq!(custom_id, 0);

        let result = engine
            .run_speed_test(
                SpeedTestConfig {
                    auto_select_server: false,
                    download_duration_secs: 2,
                    upload_duration_secs: 2,
                    max_transfer_bytes: 4 * 1024 * 1024,
                    timeout_secs: 8,
                    idle_latency_samples: 3,
                    probe_method: LatencyMethod::Http,
                    ..Default::default()
                },
                Some("lo".to_string()),
            )
            .await
            .expect("speed test finished");

        assert_eq!(result.status, SpeedTestStatus::Completed);
        assert!(result.download_mbps.unwrap_or(0.0) > 0.0);
        assert!(result.upload_mbps.unwrap_or(0.0) > 0.0);
        assert!(result.idle_latency_ms.is_some());

        // Test streaming cancellation immediately
        let cancel = Arc::new(AtomicBool::new(true));
        let dl_cancelled = run_streaming_download(
            &format!("http://127.0.0.1:{}/download", port),
            3,
            1024 * 1024,
            5,
            LatencyMethod::Http,
            &format!("http://127.0.0.1:{}/ping", port),
            cancel.clone(),
            |_| {},
        )
        .await
        .expect("cancelled cleanly");
        assert!(dl_cancelled.cancelled);

        let ul_cancelled = run_streaming_upload(
            &format!("http://127.0.0.1:{}/upload", port),
            3,
            1024 * 1024,
            5,
            LatencyMethod::Http,
            &format!("http://127.0.0.1:{}/ping", port),
            cancel,
            |_| {},
        )
        .await
        .expect("upload cancelled cleanly");
        assert!(ul_cancelled.cancelled);

        stop.store(true, Ordering::SeqCst);
    }
}
