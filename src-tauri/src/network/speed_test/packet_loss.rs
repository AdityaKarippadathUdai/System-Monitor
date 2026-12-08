use super::latency::{is_valid_probe_target, now_ms, probe_http_or_tcp_rtt};
use super::models::{
    LatencyMethod, PacketLossHistoryPoint, PacketLossMeasurement, PacketLossSessionConfig,
};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};

pub fn compute_packet_loss_percent(sent: u32, received: u32) -> Option<f64> {
    if sent == 0 {
        return None;
    }
    let lost = sent.saturating_sub(received);
    Some(((lost as f64 / sent as f64) * 100.0 * 100.0).round() / 100.0)
}

pub fn default_packet_loss_measurement() -> PacketLossMeasurement {
    PacketLossMeasurement {
        session_id: "idle".to_string(),
        running: false,
        target: "1.1.1.1".to_string(),
        method: LatencyMethod::Icmp,
        probes_sent: 0,
        probes_received: 0,
        probes_timed_out: 0,
        packet_loss_percent: None,
        started_at_ms: None,
        last_updated_ms: None,
        last_rtt_ms: None,
        caveat: "Packet loss is measured only against the selected endpoint; ICMP rate-limiting or host firewall drops do not necessarily represent application-level TCP loss.".to_string(),
        history: Vec::new(),
    }
}

pub fn spawn_packet_loss_session(
    config: PacketLossSessionConfig,
    state: Arc<Mutex<PacketLossMeasurement>>,
    cancel_flag: Arc<AtomicBool>,
) -> Result<(), String> {
    let target = config.target.trim().to_string();
    if !is_valid_probe_target(&target) {
        return Err("Invalid packet loss target IP or hostname.".to_string());
    }
    let count = config.count.clamp(5, 200);
    let interval_ms = config.interval_ms.clamp(250, 10_000);
    let timeout_ms = config.timeout_ms.clamp(250, 10_000);
    let port = config.port.unwrap_or(443);
    let session_id = format!("loss-{}", now_ms());

    {
        let mut st = state.lock().unwrap();
        if st.running {
            return Err("A packet loss monitor session is already running.".to_string());
        }
        st.session_id = session_id.clone();
        st.running = true;
        st.target = target.clone();
        st.method = config.method;
        st.probes_sent = 0;
        st.probes_received = 0;
        st.probes_timed_out = 0;
        st.packet_loss_percent = None;
        st.started_at_ms = Some(now_ms());
        st.last_updated_ms = Some(now_ms());
        st.last_rtt_ms = None;
    }

    cancel_flag.store(false, Ordering::SeqCst);

    tokio::spawn(async move {
        for idx in 0..count {
            if cancel_flag.load(Ordering::SeqCst) {
                break;
            }
            let rtt = probe_http_or_tcp_rtt(&target, port, None, config.method, timeout_ms).await;
            let ts = now_ms();
            {
                let mut st = state.lock().unwrap();
                st.probes_sent += 1;
                if let Ok(ms) = rtt {
                    st.probes_received += 1;
                    st.last_rtt_ms = Some(ms);
                } else {
                    st.probes_timed_out += 1;
                }
                st.last_updated_ms = Some(ts);
                st.packet_loss_percent =
                    compute_packet_loss_percent(st.probes_sent, st.probes_received);
            }
            if idx + 1 < count && !cancel_flag.load(Ordering::SeqCst) {
                tokio::time::sleep(std::time::Duration::from_millis(interval_ms)).await;
            }
        }

        let mut st = state.lock().unwrap();
        st.running = false;
        let ts = now_ms();
        st.last_updated_ms = Some(ts);
        if let Some(loss_pct) = st.packet_loss_percent {
            let point = PacketLossHistoryPoint {
                timestamp_ms: ts,
                target: st.target.clone(),
                method: st.method,
                probes_sent: st.probes_sent,
                probes_received: st.probes_received,
                packet_loss_percent: loss_pct,
            };
            st.history.push(point);
            if st.history.len() > 200 {
                let drop_count = st.history.len() - 200;
                st.history.drain(0..drop_count);
            }
        }
    });

    Ok(())
}
