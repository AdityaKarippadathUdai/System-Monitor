use super::models::{
    DetectionKind, NetworkAnomaly, SecurityBaseline, SecurityCategory, SecurityEvidence,
    SecurityRuleConfig, SecuritySeverity,
};
use super::port_monitor::SecurityFindingCandidate;
use crate::network::models::{NetworkTrafficOverview, ProcessNetworkUsage};
use std::collections::HashMap;

#[derive(Debug, Default)]
pub struct TrafficAnomalyAnalyzer {
    seq: u64,
}

impl TrafficAnomalyAnalyzer {
    pub fn evaluate(
        &mut self,
        overview: &NetworkTrafficOverview,
        processes: &[ProcessNetworkUsage],
        baseline: &SecurityBaseline,
        enable_statistical_baseline: bool,
        rules: &HashMap<String, SecurityRuleConfig>,
        now_ms: u64,
    ) -> (Vec<SecurityFindingCandidate>, Vec<NetworkAnomaly>) {
        let mut findings = Vec::new();
        let mut anomalies = Vec::new();

        // 1. Outbound traffic rate spike (rule-based threshold)
        if let Some(rule) = rules.get("traffic_outbound_spike") {
            if rule.enabled {
                let thresh = rule.threshold_value.unwrap_or(20_971_520.0).max(65_536.0);
                if (overview.upload_speed_bytes_sec as f64) >= thresh {
                    let top_ul = processes
                        .iter()
                        .filter(|p| p.is_measured)
                        .max_by_key(|p| p.upload_speed_bytes_sec.unwrap_or(0));
                    let cand = SecurityFindingCandidate {
                        dedup_key: "traffic_outbound_spike".to_string(),
                        rule_id: rule.id.clone(),
                        rule_name: "Outbound Traffic Rate Spike".to_string(),
                        category: SecurityCategory::TrafficAnomaly,
                        severity: rule.severity,
                        detection_kind: DetectionKind::RuleBased,
                        title: format!(
                            "Outbound upload rate reached {}/s",
                            human_bytes(overview.upload_speed_bytes_sec)
                        ),
                        description: format!(
                            "Aggregate upload bandwidth reached {}/s on '{}' (rule threshold: {}/s).",
                            human_bytes(overview.upload_speed_bytes_sec),
                            overview.selected_interface,
                            human_bytes(thresh as u64)
                        ),
                        caveat: Some(
                            "Cloud backups, file uploads, and video conferencing naturally elevate upload rates."
                                .to_string(),
                        ),
                        recommendation: "Check the Application Network Monitor to confirm which app is uploading.".to_string(),
                        source_module: "Traffic Anomaly Analyzer".to_string(),
                        evidence: SecurityEvidence {
                            interface_name: Some(overview.selected_interface.clone()),
                            process_name: top_ul.map(|p| p.name.clone()),
                            application_key: top_ul.map(|p| p.identity.application_key.clone()),
                            executable_path: top_ul.and_then(|p| p.executable_path.clone()),
                            pid: top_ul.map(|p| p.pid),
                            observed_metric: Some("upload_bytes_sec".to_string()),
                            observed_value: Some(overview.upload_speed_bytes_sec as f64),
                            threshold_value: Some(thresh),
                            timestamp_ms: Some(now_ms),
                            ..SecurityEvidence::default()
                        },
                    };
                    anomalies.push(self.anomaly_from_candidate(&cand, None, now_ms));
                    findings.push(cand);
                }
            }
        }

        // 2. Inbound traffic rate spike (rule-based threshold)
        if let Some(rule) = rules.get("traffic_inbound_spike") {
            if rule.enabled {
                let thresh = rule.threshold_value.unwrap_or(52_428_800.0).max(65_536.0);
                if (overview.download_speed_bytes_sec as f64) >= thresh {
                    let top_dl = processes
                        .iter()
                        .filter(|p| p.is_measured)
                        .max_by_key(|p| p.download_speed_bytes_sec.unwrap_or(0));
                    let cand = SecurityFindingCandidate {
                        dedup_key: "traffic_inbound_spike".to_string(),
                        rule_id: rule.id.clone(),
                        rule_name: "Inbound Traffic Rate Spike".to_string(),
                        category: SecurityCategory::TrafficAnomaly,
                        severity: rule.severity,
                        detection_kind: DetectionKind::RuleBased,
                        title: format!(
                            "Inbound download rate reached {}/s",
                            human_bytes(overview.download_speed_bytes_sec)
                        ),
                        description: format!(
                            "Aggregate download bandwidth reached {}/s on '{}' (rule threshold: {}/s).",
                            human_bytes(overview.download_speed_bytes_sec),
                            overview.selected_interface,
                            human_bytes(thresh as u64)
                        ),
                        caveat: Some(
                            "OS updates, streaming, and large downloads legitimately generate high inbound rates."
                                .to_string(),
                        ),
                        recommendation: "Confirm expected downloads in Overview or Application Network Monitor.".to_string(),
                        source_module: "Traffic Anomaly Analyzer".to_string(),
                        evidence: SecurityEvidence {
                            interface_name: Some(overview.selected_interface.clone()),
                            process_name: top_dl.map(|p| p.name.clone()),
                            application_key: top_dl.map(|p| p.identity.application_key.clone()),
                            pid: top_dl.map(|p| p.pid),
                            observed_metric: Some("download_bytes_sec".to_string()),
                            observed_value: Some(overview.download_speed_bytes_sec as f64),
                            threshold_value: Some(thresh),
                            timestamp_ms: Some(now_ms),
                            ..SecurityEvidence::default()
                        },
                    };
                    anomalies.push(self.anomaly_from_candidate(&cand, None, now_ms));
                    findings.push(cand);
                }
            }
        }

        // 3. Per-application bandwidth spike (strictly ONLY when process attribution is measured)
        if let Some(rule) = rules.get("traffic_app_bandwidth_anomaly") {
            if rule.enabled {
                let thresh = rule.threshold_value.unwrap_or(15_728_640.0).max(65_536.0);
                for proc in processes {
                    if !proc.is_measured {
                        continue;
                    }
                    let combined = proc.combined_speed_bytes_sec.unwrap_or_else(|| {
                        proc.download_speed_bytes_sec
                            .unwrap_or(0)
                            .saturating_add(proc.upload_speed_bytes_sec.unwrap_or(0))
                    });
                    if (combined as f64) >= thresh {
                        let app_key = if proc.identity.application_key.is_empty() {
                            proc.name.to_lowercase()
                        } else {
                            proc.identity.application_key.clone()
                        };
                        let cand = SecurityFindingCandidate {
                            dedup_key: format!("traffic_app_spike:{}", app_key),
                            rule_id: rule.id.clone(),
                            rule_name: "Unexpected Application Bandwidth Spike".to_string(),
                            category: SecurityCategory::TrafficAnomaly,
                            severity: rule.severity,
                            detection_kind: DetectionKind::RuleBased,
                            title: format!(
                                "{} bandwidth spike ({}/s)",
                                proc.name,
                                human_bytes(combined)
                            ),
                            description: format!(
                                "{} measured {} combined network rate (DL: {}/s, UL: {}/s), exceeding {}/s.",
                                proc.name,
                                human_bytes(combined),
                                human_bytes(proc.download_speed_bytes_sec.unwrap_or(0)),
                                human_bytes(proc.upload_speed_bytes_sec.unwrap_or(0)),
                                human_bytes(thresh as u64)
                            ),
                            caveat: Some(
                                "Measured via kernel per-process attribution; transfers by browsers, cloud drives, or updaters may exceed thresholds."
                                    .to_string(),
                            ),
                            recommendation: "Inspect the process connections and active remote endpoints.".to_string(),
                            source_module: "Traffic Anomaly Analyzer".to_string(),
                            evidence: SecurityEvidence {
                                process_name: Some(proc.name.clone()),
                                application_key: Some(app_key),
                                executable_path: proc.executable_path.clone(),
                                pid: Some(proc.pid),
                                observed_metric: Some("process_combined_bytes_sec".to_string()),
                                observed_value: Some(combined as f64),
                                threshold_value: Some(thresh),
                                timestamp_ms: Some(now_ms),
                                ..SecurityEvidence::default()
                            },
                        };
                        anomalies.push(self.anomaly_from_candidate(&cand, None, now_ms));
                        findings.push(cand);
                    }
                }
            }
        }

        // 4. Statistical baseline deviation (ONLY after baseline.ready is true)
        if enable_statistical_baseline && baseline.ready {
            if let Some(rule) = rules.get("traffic_baseline_deviation") {
                if rule.enabled {
                    let mult = rule.threshold_value.unwrap_or(4.0).max(2.0);
                    // Require meaningful floor (at least 1 MB/s upload) so quiet networks don't false-alert on small noise
                    let baseline_ul_floor = baseline.avg_upload_bytes_sec.max(262_144.0);
                    let ul_limit = (baseline_ul_floor * mult).max(2_097_152.0);
                    if (overview.upload_speed_bytes_sec as f64) >= ul_limit {
                        let cand = SecurityFindingCandidate {
                            dedup_key: "traffic_baseline_ul_dev".to_string(),
                            rule_id: rule.id.clone(),
                            rule_name: "Statistical Baseline Traffic / Connection Deviation".to_string(),
                            category: SecurityCategory::TrafficAnomaly,
                            severity: rule.severity,
                            detection_kind: DetectionKind::StatisticalBaseline,
                            title: format!(
                                "Upload traffic {:.1}x above local historical baseline",
                                (overview.upload_speed_bytes_sec as f64) / baseline_ul_floor
                            ),
                            description: format!(
                                "Current upload rate ({}/s) exceeds {:.1}x the recorded local baseline average ({}/s over {} samples).",
                                human_bytes(overview.upload_speed_bytes_sec),
                                mult,
                                human_bytes(baseline.avg_upload_bytes_sec as u64),
                                baseline.sample_count
                            ),
                            caveat: Some(
                                "Statistical baseline comparison reflects deviation from recent host behavior, not proof of malicious activity."
                                    .to_string(),
                            ),
                            recommendation: "Verify whether an upload, sync, or backup task is intentionally running.".to_string(),
                            source_module: "Statistical Baseline Analyzer".to_string(),
                            evidence: SecurityEvidence {
                                interface_name: Some(overview.selected_interface.clone()),
                                observed_metric: Some("upload_vs_baseline_bytes_sec".to_string()),
                                observed_value: Some(overview.upload_speed_bytes_sec as f64),
                                threshold_value: Some(ul_limit),
                                timestamp_ms: Some(now_ms),
                                ..SecurityEvidence::default()
                            },
                        };
                        anomalies.push(self.anomaly_from_candidate(
                            &cand,
                            Some(baseline.avg_upload_bytes_sec),
                            now_ms,
                        ));
                        findings.push(cand);
                    }

                    // Active connection count baseline deviation (floor >= 25 connections)
                    let base_conns = baseline.avg_active_connections.max(10.0);
                    let conn_limit = (base_conns * mult).max(40.0);
                    if (overview.active_connections_count as f64) >= conn_limit {
                        let cand = SecurityFindingCandidate {
                            dedup_key: "traffic_baseline_conn_dev".to_string(),
                            rule_id: rule.id.clone(),
                            rule_name: "Statistical Baseline Traffic / Connection Deviation".to_string(),
                            category: SecurityCategory::TrafficAnomaly,
                            severity: SecuritySeverity::Low,
                            detection_kind: DetectionKind::StatisticalBaseline,
                            title: format!(
                                "Active connection count ({}) exceeds local baseline",
                                overview.active_connections_count
                            ),
                            description: format!(
                                "Observed {} active connections vs local baseline mean of {:.1} (multiplier {:.1}x).",
                                overview.active_connections_count, baseline.avg_active_connections, mult
                            ),
                            caveat: Some(
                                "Opening new workspaces, tabs, or containers can legitimately multiply active sockets."
                                    .to_string(),
                            ),
                            recommendation: "Inspect active sockets in Connection Inspector.".to_string(),
                            source_module: "Statistical Baseline Analyzer".to_string(),
                            evidence: SecurityEvidence {
                                observed_metric: Some("active_connections".to_string()),
                                observed_value: Some(overview.active_connections_count as f64),
                                threshold_value: Some(conn_limit),
                                timestamp_ms: Some(now_ms),
                                ..SecurityEvidence::default()
                            },
                        };
                        anomalies.push(self.anomaly_from_candidate(
                            &cand,
                            Some(baseline.avg_active_connections),
                            now_ms,
                        ));
                        findings.push(cand);
                    }
                }
            }
        }

        (findings, anomalies)
    }

    fn anomaly_from_candidate(
        &mut self,
        cand: &SecurityFindingCandidate,
        baseline_value: Option<f64>,
        now_ms: u64,
    ) -> NetworkAnomaly {
        self.seq = self.seq.saturating_add(1);
        NetworkAnomaly {
            id: format!("anom-{}-{}", now_ms, self.seq),
            timestamp_ms: now_ms,
            detection_kind: cand.detection_kind,
            rule_id: cand.rule_id.clone(),
            category: cand.category,
            severity: cand.severity,
            title: cand.title.clone(),
            description: cand.description.clone(),
            caveat: cand.caveat.clone().unwrap_or_default(),
            metric_name: cand
                .evidence
                .observed_metric
                .clone()
                .unwrap_or_else(|| "traffic_metric".to_string()),
            observed_value: cand.evidence.observed_value.unwrap_or(0.0),
            baseline_value,
            threshold_value: cand.evidence.threshold_value,
            process_name: cand.evidence.process_name.clone(),
            application_key: cand.evidence.application_key.clone(),
            related_alert_id: None,
        }
    }
}

pub fn human_bytes(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.2} GB", b / GB)
    } else if b >= MB {
        format!("{:.2} MB", b / MB)
    } else if b >= KB {
        format!("{:.1} KB", b / KB)
    } else {
        format!("{} B", bytes)
    }
}
