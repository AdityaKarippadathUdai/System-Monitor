use super::models::{DeviceAvailability, DeviceRttSample, DeviceStatus};

const MAX_RTT_SAMPLES: usize = 60;

pub fn record_probe_sample(
    avail: &mut DeviceAvailability,
    reachable: bool,
    rtt_ms: Option<f32>,
    method: &str,
    now_ms: u64,
) -> Option<DeviceStatus> {
    let prev_status = avail.status;
    let next_status = if reachable {
        DeviceStatus::Online
    } else if avail.sample_count == 0 && prev_status == DeviceStatus::Unknown {
        DeviceStatus::Unknown
    } else {
        DeviceStatus::Offline
    };

    avail.sample_count = avail.sample_count.saturating_add(1);
    if reachable {
        avail.successful_probes = avail.successful_probes.saturating_add(1);
        avail.last_online_ms = Some(now_ms);
        if let Some(rtt) = rtt_ms {
            avail.last_response_ms = Some(rtt);
        }
    } else {
        avail.last_offline_ms = Some(now_ms);
    }

    avail.recent_rtt_samples.push(DeviceRttSample {
        timestamp_ms: now_ms,
        rtt_ms: if reachable { rtt_ms } else { None },
        reachable,
        method: method.to_string(),
    });
    if avail.recent_rtt_samples.len() > MAX_RTT_SAMPLES {
        let excess = avail.recent_rtt_samples.len() - MAX_RTT_SAMPLES;
        avail.recent_rtt_samples.drain(0..excess);
    }

    let valid_rtts: Vec<f32> = avail
        .recent_rtt_samples
        .iter()
        .filter_map(|s| s.rtt_ms)
        .collect();
    if !valid_rtts.is_empty() {
        let min_v = valid_rtts.iter().copied().fold(f32::INFINITY, f32::min);
        let max_v = valid_rtts.iter().copied().fold(0.0f32, f32::max);
        let sum_v: f32 = valid_rtts.iter().sum();
        let avg_v = sum_v / (valid_rtts.len() as f32);
        avail.min_response_ms = Some((min_v * 100.0).round() / 100.0);
        avail.max_response_ms = Some((max_v * 100.0).round() / 100.0);
        avail.avg_response_ms = Some((avg_v * 100.0).round() / 100.0);
    }

    if avail.sample_count >= 3 {
        let pct = (avail.successful_probes as f64 / avail.sample_count as f64) * 100.0;
        avail.uptime_percentage = Some(((pct * 10.0).round() / 10.0) as f32);
        avail.uptime_caveat = Some(
            "Observed probe reachability across local monitoring samples; ICMP timeouts may reflect host firewall rules rather than actual power-off."
                .to_string(),
        );
    } else {
        avail.uptime_percentage = None;
        avail.uptime_caveat = Some(format!(
            "Availability percentage requires at least 3 observation cycles ({}/3 collected).",
            avail.sample_count
        ));
    }

    avail.status = next_status;
    if prev_status != DeviceStatus::Unknown && prev_status != next_status {
        avail.status_transitions = avail.status_transitions.saturating_add(1);
        return Some(next_status);
    }
    None
}
