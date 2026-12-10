use super::applications::build_application_analytics;
use super::collector::AnalyticsInputBundle;
use super::conversations::build_analytics_conversations;
use super::devices::build_device_analytics;
use super::dns::build_dns_analytics;
use super::endpoints::build_endpoint_analytics;
use super::history::{csv_escape, validate_analytics_export_path};
use super::models::{
    NetworkAnalyticsExportResult, NetworkAnalyticsReport, NetworkAnalyticsReportRequest,
};
use super::protocols::build_protocol_analytics;
use super::quality::build_quality_analytics;
use super::traffic::{build_overview_analytics, build_traffic_analytics};
use super::wifi::build_wifi_analytics;
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FullReportJson<'a, T1, T2, T3, T4, T5, T6, T7, T8, T9> {
    title: &'a str,
    generated_at_ms: u64,
    overview: &'a T1,
    traffic: &'a T2,
    protocols: &'a T3,
    applications: &'a T4,
    endpoints: &'a T5,
    dns: &'a T6,
    devices: &'a T7,
    wifi: &'a T8,
    quality: &'a T9,
}

pub fn generate_analytics_report(
    bundle: &AnalyticsInputBundle,
    req: &NetworkAnalyticsReportRequest,
) -> Result<NetworkAnalyticsReport, String> {
    let format = if req.format.trim().is_empty() {
        "markdown".to_string()
    } else {
        req.format.trim().to_ascii_lowercase()
    };
    let compare = bundle
        .window
        .label
        .as_str()
        != "";
    let overview = build_overview_analytics(bundle, compare);
    let traffic = build_traffic_analytics(bundle, compare);
    let protocols = build_protocol_analytics(bundle);
    let applications = build_application_analytics(bundle);
    let endpoints = build_endpoint_analytics(bundle);
    let dns = build_dns_analytics(bundle);
    let devices = build_device_analytics(bundle);
    let wifi = build_wifi_analytics(bundle);
    let quality = build_quality_analytics(bundle);

    let title = req
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("SysMon Pro Network Analytics Report")
        .to_string();

    let ext = match format.as_str() {
        "json" => "json",
        "csv" => "csv",
        _ => "md",
    };

    let content = match format.as_str() {
        "json" => {
            let doc = FullReportJson {
                title: &title,
                generated_at_ms: bundle.now_ms,
                overview: &overview,
                traffic: &traffic,
                protocols: &protocols,
                applications: &applications,
                endpoints: &endpoints,
                dns: &dns,
                devices: &devices,
                wifi: &wifi,
                quality: &quality,
            };
            serde_json::to_string_pretty(&doc)
                .map_err(|e| format!("Failed serializing report JSON: {}", e))?
        }
        "csv" => {
            let mut lines = vec![
                "Section,Metric,Value,Detail".to_string(),
                format!(
                    "Overview,Window,{},{}..{}",
                    csv_escape(&overview.window_label),
                    overview.window_start_ms,
                    overview.window_end_ms
                ),
                format!(
                    "Overview,TotalDownloadedBytes,{},{}",
                    overview.total_downloaded_bytes,
                    csv_escape(&overview.selected_interface)
                ),
                format!(
                    "Overview,TotalUploadedBytes,{},{}",
                    overview.total_uploaded_bytes,
                    csv_escape(&overview.selected_interface)
                ),
                format!(
                    "Overview,PeakDownloadBytesSec,{},",
                    overview.peak_download_bytes_sec
                ),
                format!(
                    "Overview,PeakUploadBytesSec,{},",
                    overview.peak_upload_bytes_sec
                ),
                format!(
                    "Overview,CoveragePercent,{},{}",
                    overview.coverage.overall_coverage_percent,
                    csv_escape(&format!("{:?}", overview.coverage.overall_status))
                ),
                format!("DNS,TotalQueries,{},", dns.total_queries),
                format!(
                    "DNS,MedianLatencyMs,{},",
                    dns.latency_median_ms
                        .map(|v| format!("{:.2}", v))
                        .unwrap_or_else(|| "N/A".to_string())
                ),
                format!(
                    "Security,ActiveAlerts,{},Critical={}",
                    overview.active_security_alerts, overview.critical_security_alerts
                ),
                format!(
                    "Devices,TotalDiscovered,{},Online={}",
                    devices.total_discovered, devices.online_count
                ),
            ];
            for app in applications.applications.iter().take(25) {
                lines.push(format!(
                    "Application,{},{},source={};measured={}",
                    csv_escape(&app.name),
                    app.combined_bytes.unwrap_or(0),
                    csv_escape(&app.measurement_source),
                    app.is_measured
                ));
            }
            lines.join("\n")
        }
        _ => {
            let mut md = String::new();
            md.push_str(&format!("# {}\n\n", title));
            md.push_str(&format!(
                "- **Window**: `{}` ({} -> {})\n",
                overview.window_label, overview.window_start_ms, overview.window_end_ms
            ));
            md.push_str(&format!(
                "- **Interface Filter**: `{}` (Include Virtual: `{}`)\n",
                overview.selected_interface, overview.include_virtual
            ));
            md.push_str(&format!(
                "- **Monitoring Coverage**: `{:.1}%` ({:?}, {} gap(s) detected)\n\n",
                overview.coverage.overall_coverage_percent,
                overview.coverage.overall_status,
                overview.coverage.gaps_detected
            ));
            md.push_str("## Traffic Summary\n");
            md.push_str(&format!(
                "- Total Downloaded: **{} bytes**\n- Total Uploaded: **{} bytes**\n- Peak Download: **{} B/s**\n- Peak Upload: **{} B/s**\n- Active Connections: **{}** (Total: {}, Listening Ports: {})\n\n",
                overview.total_downloaded_bytes,
                overview.total_uploaded_bytes,
                overview.peak_download_bytes_sec,
                overview.peak_upload_bytes_sec,
                overview.active_connections_count,
                overview.total_connections_count,
                overview.listening_ports_count
            ));
            md.push_str("## DNS, Security, Quality & Devices\n");
            md.push_str(&format!(
                "- DNS Queries Observed: **{}** (NXDOMAIN: {}, SERVFAIL: {}, Timeouts: {})\n",
                dns.total_queries, dns.nxdomain_count, dns.servfail_count, dns.timeout_count
            ));
            md.push_str(&format!(
                "- Security Alerts: **{} active** ({} critical)\n",
                overview.active_security_alerts, overview.critical_security_alerts
            ));
            md.push_str(&format!(
                "- Quality Score: **{}** | Stability: **{}**\n",
                quality
                    .latest_quality_score
                    .map(|s| format!("{:.1}/100", s))
                    .unwrap_or_else(|| "N/A".to_string()),
                quality.stability_state
            ));
            md.push_str(&format!(
                "- Discovered LAN Devices: **{}** ({} online, {} unknown)\n\n",
                devices.total_discovered, devices.online_count, devices.unknown_count
            ));
            md.push_str("## Module Coverage & Methodology Notes\n");
            for m in &overview.coverage.modules {
                md.push_str(&format!(
                    "- **{}** ({:?}, {:.0}%): {}\n",
                    m.label, m.status, m.coverage_percent, m.reason
                ));
            }
            md
        }
    };

    let mut saved_path: Option<String> = None;
    if let Some(raw_path) = req.save_to_file_path.as_deref() {
        let trimmed = raw_path.trim();
        if !trimmed.is_empty() {
            let safe = validate_analytics_export_path(trimmed, ext)?;
            if let Some(parent) = safe.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating report directory: {}", e))?;
            }
            std::fs::write(&safe, content.as_bytes())
                .map_err(|e| format!("Failed writing analytics report: {}", e))?;
            saved_path = Some(safe.display().to_string());
        }
    }

    let preview = if content.len() > 24_000 {
        content.chars().take(24_000).collect()
    } else {
        content.clone()
    };

    Ok(NetworkAnalyticsReport {
        id: format!("rep-{}", bundle.now_ms),
        title,
        generated_at_ms: bundle.now_ms,
        format,
        window_label: overview.window_label.clone(),
        window_start_ms: overview.window_start_ms,
        window_end_ms: overview.window_end_ms,
        file_path: saved_path,
        bytes_size: content.len(),
        preview_content: preview,
        overview,
    })
}

pub fn export_analytics_section(
    bundle: &AnalyticsInputBundle,
    section: &str,
    format: &str,
    file_path: Option<&str>,
) -> Result<NetworkAnalyticsExportResult, String> {
    let sec = section.trim().to_ascii_lowercase();
    let fmt = if format.trim().eq_ignore_ascii_case("csv") {
        "csv"
    } else {
        "json"
    };

    let (records_exported, content) = match sec.as_str() {
        "applications" => {
            let data = build_application_analytics(bundle);
            let n = data.applications.len();
            if fmt == "csv" {
                let mut rows = vec!["Name,Category,Measured,Source,DownloadedBytes,UploadedBytes,CurrentDownBps,CurrentUpBps,ActiveConnections,SharePercent".to_string()];
                for a in &data.applications {
                    rows.push(format!(
                        "{},{},{},{},{},{},{},{},{},{}",
                        csv_escape(&a.name),
                        csv_escape(&a.category),
                        a.is_measured,
                        csv_escape(&a.measurement_source),
                        a.downloaded_bytes.map(|v| v.to_string()).unwrap_or_default(),
                        a.uploaded_bytes.map(|v| v.to_string()).unwrap_or_default(),
                        a.current_download_bytes_sec.map(|v| v.to_string()).unwrap_or_default(),
                        a.current_upload_bytes_sec.map(|v| v.to_string()).unwrap_or_default(),
                        a.active_connections,
                        a.share_percent.map(|v| format!("{:.1}", v)).unwrap_or_default()
                    ));
                }
                (n, rows.join("\n"))
            } else {
                (n, serde_json::to_string_pretty(&data).unwrap_or_default())
            }
        }
        "endpoints" => {
            let data = build_endpoint_analytics(bundle);
            let n = data.endpoints.len();
            if fmt == "csv" {
                let mut rows = vec!["RemoteIP,Domain,Classification,ActiveConnections,HistoricalEvents,PacketBytes,AlertCount,Apps".to_string()];
                for ep in &data.endpoints {
                    rows.push(format!(
                        "{},{},{},{},{},{},{},{}",
                        csv_escape(&ep.remote_ip),
                        csv_escape(ep.resolved_domain.as_deref().unwrap_or("")),
                        csv_escape(&ep.ip_classification),
                        ep.active_connections,
                        ep.historical_events,
                        ep.packet_bytes_observed.map(|v| v.to_string()).unwrap_or_default(),
                        ep.alert_count,
                        csv_escape(&ep.associated_apps.join("; "))
                    ));
                }
                (n, rows.join("\n"))
            } else {
                (n, serde_json::to_string_pretty(&data).unwrap_or_default())
            }
        }
        "conversations" => {
            let data = build_analytics_conversations(bundle);
            let n = data.len();
            if fmt == "csv" {
                let mut rows = vec!["Protocol,AddressA,PortA,AddressB,PortB,Source,State,App,TotalPackets,TotalBytes".to_string()];
                for c in &data {
                    rows.push(format!(
                        "{},{},{},{},{},{},{},{},{},{}",
                        csv_escape(&c.protocol),
                        csv_escape(&c.address_a),
                        c.port_a.map(|v| v.to_string()).unwrap_or_default(),
                        csv_escape(&c.address_b),
                        c.port_b.map(|v| v.to_string()).unwrap_or_default(),
                        csv_escape(&c.source),
                        csv_escape(&c.state),
                        csv_escape(c.application_name.as_deref().unwrap_or("")),
                        c.total_packets.map(|v| v.to_string()).unwrap_or_default(),
                        c.total_bytes.map(|v| v.to_string()).unwrap_or_default()
                    ));
                }
                (n, rows.join("\n"))
            } else {
                (n, serde_json::to_string_pretty(&data).unwrap_or_default())
            }
        }
        _ => {
            let data = build_traffic_analytics(bundle, false);
            let n = data.series.points.len();
            if fmt == "csv" {
                let mut rows = vec!["TimestampMs,Label,DownloadBytesSec,UploadBytesSec,DownloadedDeltaBytes,UploadedDeltaBytes,ActiveConnections,HasGap".to_string()];
                for p in &data.series.points {
                    rows.push(format!(
                        "{},{},{},{},{},{},{},{}",
                        p.timestamp_ms,
                        csv_escape(&p.label),
                        p.download_bytes_sec,
                        p.upload_bytes_sec,
                        p.downloaded_delta_bytes,
                        p.uploaded_delta_bytes,
                        p.active_connections,
                        p.has_data_gap
                    ));
                }
                (n, rows.join("\n"))
            } else {
                (n, serde_json::to_string_pretty(&data).unwrap_or_default())
            }
        }
    };

    let mut written_path: Option<String> = None;
    if let Some(raw) = file_path {
        if !raw.trim().is_empty() {
            let safe = validate_analytics_export_path(raw, fmt)?;
            if let Some(parent) = safe.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating export directory: {}", e))?;
            }
            std::fs::write(&safe, content.as_bytes())
                .map_err(|e| format!("Failed writing analytics export: {}", e))?;
            written_path = Some(safe.display().to_string());
        }
    }

    Ok(NetworkAnalyticsExportResult {
        success: true,
        format: fmt.to_string(),
        section: sec,
        file_path: written_path,
        records_exported,
        bytes_written: content.len(),
        content: Some(content),
        error: None,
    })
}
