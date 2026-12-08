use super::models::{NetworkQualityScore, QualityScoreLabel, QualityScoreWeights};

pub fn compute_quality_score(
    enabled: bool,
    latency_ms: Option<f64>,
    jitter_ms: Option<f64>,
    packet_loss_percent: Option<f64>,
    uptime_percent: Option<f64>,
    weights: &QualityScoreWeights,
    now_ms: u64,
) -> NetworkQualityScore {
    let mut missing = Vec::new();
    if latency_ms.is_none() {
        missing.push("latency".to_string());
    }
    if jitter_ms.is_none() {
        missing.push("jitter".to_string());
    }
    if packet_loss_percent.is_none() {
        missing.push("packet_loss".to_string());
    }
    if uptime_percent.is_none() {
        missing.push("stability".to_string());
    }

    let formula_note = "Weighted normalized score: latency (<=20ms=100, >=250ms=0), jitter (<=5ms=100, >=80ms=0), packet loss (0%=100, >=10%=0), stability (uptime%). Never assumes unmeasured packet loss is 0%.";
    let disclaimer = "Local comparative quality heuristic based strictly on active probes; not an industry certification.";

    if !enabled || !missing.is_empty() {
        return NetworkQualityScore {
            score: None,
            label: QualityScoreLabel::InsufficientData,
            available: false,
            missing_metrics: missing,
            latency_component: latency_ms.map(score_latency),
            jitter_component: jitter_ms.map(score_jitter),
            packet_loss_component: packet_loss_percent.map(score_packet_loss),
            stability_component: uptime_percent.map(|u| u.clamp(0.0, 100.0)),
            weights: weights.clone(),
            formula_note: formula_note.to_string(),
            disclaimer: disclaimer.to_string(),
            calculated_at_ms: now_ms,
        };
    }

    let lat_c = score_latency(latency_ms.unwrap());
    let jit_c = score_jitter(jitter_ms.unwrap());
    let loss_c = score_packet_loss(packet_loss_percent.unwrap());
    let stab_c = uptime_percent.unwrap().clamp(0.0, 100.0);

    let total_weight = (weights.latency_weight.max(0.0)
        + weights.jitter_weight.max(0.0)
        + weights.packet_loss_weight.max(0.0)
        + weights.stability_weight.max(0.0))
    .max(0.0001);

    let combined = ((lat_c * weights.latency_weight.max(0.0)
        + jit_c * weights.jitter_weight.max(0.0)
        + loss_c * weights.packet_loss_weight.max(0.0)
        + stab_c * weights.stability_weight.max(0.0))
        / total_weight
        * 10.0)
        .round()
        / 10.0;

    let label = if combined >= 90.0 {
        QualityScoreLabel::Excellent
    } else if combined >= 75.0 {
        QualityScoreLabel::Good
    } else if combined >= 55.0 {
        QualityScoreLabel::Fair
    } else if combined >= 35.0 {
        QualityScoreLabel::Poor
    } else {
        QualityScoreLabel::SeverelyDegraded
    };

    NetworkQualityScore {
        score: Some(combined),
        label,
        available: true,
        missing_metrics: Vec::new(),
        latency_component: Some(lat_c),
        jitter_component: Some(jit_c),
        packet_loss_component: Some(loss_c),
        stability_component: Some(stab_c),
        weights: weights.clone(),
        formula_note: formula_note.to_string(),
        disclaimer: disclaimer.to_string(),
        calculated_at_ms: now_ms,
    }
}

fn score_latency(ms: f64) -> f64 {
    if ms <= 20.0 {
        100.0
    } else if ms >= 250.0 {
        0.0
    } else {
        ((100.0 - ((ms - 20.0) / 230.0) * 100.0) * 10.0).round() / 10.0
    }
}

fn score_jitter(ms: f64) -> f64 {
    if ms <= 5.0 {
        100.0
    } else if ms >= 80.0 {
        0.0
    } else {
        ((100.0 - ((ms - 5.0) / 75.0) * 100.0) * 10.0).round() / 10.0
    }
}

fn score_packet_loss(loss_pct: f64) -> f64 {
    if loss_pct <= 0.0 {
        100.0
    } else if loss_pct >= 10.0 {
        0.0
    } else {
        ((100.0 - (loss_pct / 10.0) * 100.0) * 10.0).round() / 10.0
    }
}
