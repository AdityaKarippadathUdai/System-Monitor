use super::latency::window_secs;
use super::models::{JitterMeasurement, JitterPoint, LatencyMeasurement};
use std::collections::HashMap;

/// Calculates RFC-style IPDV / consecutive sample difference jitter:
/// `Jitter = Average(|RTT[n] - RTT[n-1]|)` grouped per target+method so heterogeneous probes are never mixed.
pub fn compute_jitter_metrics(
    samples: &[LatencyMeasurement],
    window: &str,
    target_id: Option<&str>,
    now_ms: u64,
) -> JitterMeasurement {
    let cutoff = now_ms.saturating_sub(window_secs(window) * 1000);
    let mut prev_by_stream: HashMap<String, f64> = HashMap::new();
    let mut points: Vec<JitterPoint> = Vec::new();

    for sample in samples {
        if sample.timestamp_ms < cutoff {
            continue;
        }
        if let Some(tid) = target_id {
            if sample.target_id != tid {
                continue;
            }
        }
        let Some(rtt) = sample.rtt_ms else {
            continue;
        };
        let key = format!("{}:{:?}", sample.target_id, sample.method);
        if let Some(prev) = prev_by_stream.get(&key) {
            let delta = ((rtt - prev).abs() * 100.0).round() / 100.0;
            points.push(JitterPoint {
                timestamp_ms: sample.timestamp_ms,
                jitter_ms: delta,
                rtt_ms: rtt,
                target_label: sample.target_label.clone(),
            });
        }
        prev_by_stream.insert(key, rtt);
    }

    let sample_count = points.len();
    let (current_jitter_ms, avg_jitter_ms, max_jitter_ms) = if sample_count > 0 {
        let current = points.last().map(|p| p.jitter_ms);
        let sum: f64 = points.iter().map(|p| p.jitter_ms).sum();
        let avg = ((sum / sample_count as f64) * 100.0).round() / 100.0;
        let max = points
            .iter()
            .map(|p| p.jitter_ms)
            .fold(0.0_f64, |m, v| if v > m { v } else { m });
        (current, Some(avg), Some(max))
    } else {
        (None, None, None)
    };

    JitterMeasurement {
        window: window.to_string(),
        current_jitter_ms,
        avg_jitter_ms,
        max_jitter_ms,
        sample_count,
        method_note: "Calculated as Average(|RTT[n] - RTT[n-1]|) over consecutive valid RTT samples from the same probe target & method.".to_string(),
        points: points.into_iter().rev().take(300).collect::<Vec<_>>().into_iter().rev().collect(),
    }
}
