use super::models::{PcapExportOptions, PcapExportResult, StoredPcapPacket};
use crate::network::analytics::history::{csv_escape, validate_analytics_export_path};
use crate::network::packet_monitor::export::export_packets_to_file;
use crate::network::packet_monitor::models::{CapturedPacket, PacketExportProgress};
use std::collections::HashSet;

pub fn export_pcap_subset<F>(
    subset: &[&StoredPcapPacket],
    options: &PcapExportOptions,
    snaplen: u32,
    interface_name: &str,
    mut on_progress: F,
) -> Result<PcapExportResult, String>
where
    F: FnMut(PacketExportProgress),
{
    let fmt = options.format.trim().to_ascii_lowercase();
    let scope = options.scope.trim().to_ascii_lowercase();

    let selected_ids: HashSet<u64> = options.selected_packet_ids.iter().copied().collect();
    let final_packets: Vec<&StoredPcapPacket> = match scope.as_str() {
        "selected" => subset
            .iter()
            .copied()
            .filter(|p| selected_ids.contains(&p.packet.id))
            .collect(),
        "conversation" => {
            let cid = options.conversation_id.as_deref().unwrap_or("");
            subset
                .iter()
                .copied()
                .filter(|p| p.packet.conversation_id.as_deref() == Some(cid))
                .collect()
        }
        _ => subset.to_vec(),
    };

    let count = final_packets.len();
    let default_name = format!("sysmon-pcap-export.{}", fmt);
    let requested_path = options
        .file_path
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&default_name);

    match fmt.as_str() {
        "pcap" | "pcapng" => {
            let captured: Vec<CapturedPacket> = final_packets
                .iter()
                .map(|s| CapturedPacket {
                    metadata: s.base_metadata.clone(),
                    dlt: s.dlt,
                    raw_bytes: s.raw_bytes.clone(),
                })
                .collect();
            let res = export_packets_to_file(
                &captured,
                &fmt,
                requested_path,
                snaplen.max(65535),
                interface_name,
                |p| on_progress(p),
            )?;
            Ok(PcapExportResult {
                success: res.success,
                format: fmt,
                scope,
                file_path: Some(res.file_path),
                exported_count: res.exported_packets,
                bytes_written: res.file_size_bytes as usize,
                error: None,
            })
        }
        "csv" => {
            let safe_path = validate_analytics_export_path(requested_path, "csv")?;
            if let Some(parent) = safe_path.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating export directory: {}", e))?;
            }
            let mut rows = vec![
                "Id,TimestampMs,RelativeMs,Protocol,SourceAddress,SourcePort,DestinationAddress,DestinationPort,Length,CapturedLength,TcpFlags,Direction,DnsQuery,TlsSni,Info".to_string(),
            ];
            for s in &final_packets {
                let p = &s.packet;
                rows.push(format!(
                    "{},{},{:.3},{},{},{},{},{},{},{},{},{},{},{},{}",
                    p.id,
                    p.timestamp_ms,
                    p.relative_time_ms,
                    csv_escape(&p.protocol_label),
                    csv_escape(&p.source_address),
                    p.source_port.map(|v| v.to_string()).unwrap_or_default(),
                    csv_escape(&p.destination_address),
                    p.destination_port.map(|v| v.to_string()).unwrap_or_default(),
                    p.length,
                    p.captured_length,
                    csv_escape(p.tcp_flags.as_deref().unwrap_or("")),
                    csv_escape(&p.direction),
                    csv_escape(p.dns_query_name.as_deref().unwrap_or("")),
                    csv_escape(p.tls_sni.as_deref().unwrap_or("")),
                    csv_escape(&p.info)
                ));
            }
            let body = rows.join("\n");
            let bytes = body.len();
            std::fs::write(&safe_path, body.as_bytes())
                .map_err(|e| format!("Failed writing CSV export: {}", e))?;
            Ok(PcapExportResult {
                success: true,
                format: fmt,
                scope,
                file_path: Some(safe_path.display().to_string()),
                exported_count: count,
                bytes_written: bytes,
                error: None,
            })
        }
        "json" => {
            let safe_path = validate_analytics_export_path(requested_path, "json")?;
            if let Some(parent) = safe_path.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating export directory: {}", e))?;
            }
            let dto: Vec<_> = final_packets.iter().map(|s| &s.packet).collect();
            let body = serde_json::to_string_pretty(&dto)
                .map_err(|e| format!("Failed serializing JSON export: {}", e))?;
            let bytes = body.len();
            std::fs::write(&safe_path, body.as_bytes())
                .map_err(|e| format!("Failed writing JSON export: {}", e))?;
            Ok(PcapExportResult {
                success: true,
                format: fmt,
                scope,
                file_path: Some(safe_path.display().to_string()),
                exported_count: count,
                bytes_written: bytes,
                error: None,
            })
        }
        _ => Err(format!("Unsupported export format '{}'.", options.format)),
    }
}
