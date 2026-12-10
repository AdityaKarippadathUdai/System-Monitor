use super::conversation::reconstruct_conversations;
use super::metadata::link_type_name;
use super::models::{
    ParsedCaptureRaw, PcapAnalysisProgress, PcapConversation, PcapFileMetadata, StoredPcapPacket,
};
use super::packet_decoder::decode_raw_frame;
use super::pcap::parse_classic_pcap;
use super::pcapng::parse_pcapng;
use super::tcp_analysis::analyze_tcp;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;
use std::sync::atomic::AtomicBool;

pub struct DecodedCaptureBundle {
    pub metadata: PcapFileMetadata,
    pub packets: Vec<StoredPcapPacket>,
    pub conversations: Vec<PcapConversation>,
}

pub fn load_capture_from_path<F: FnMut(PcapAnalysisProgress)>(
    capture_id: &str,
    path: &Path,
    max_file_size_mb: u64,
    max_packets: usize,
    max_memory_mb: usize,
    cancel_flag: &AtomicBool,
    mut on_progress: F,
) -> Result<DecodedCaptureBundle, String> {
    let file_meta = std::fs::metadata(path)
        .map_err(|e| format!("Cannot read capture file '{}': {}", path.display(), e))?;
    if !file_meta.is_file() {
        return Err(format!("Path '{}' is not a regular file.", path.display()));
    }
    let file_size = file_meta.len();
    let max_bytes = max_file_size_mb.saturating_mul(1024 * 1024);
    if file_size > max_bytes {
        return Err(format!(
            "Capture file is {:.1} MB, exceeding configured limit of {} MB.",
            (file_size as f64) / (1024.0 * 1024.0),
            max_file_size_mb
        ));
    }

    let file = File::open(path)
        .map_err(|e| format!("Failed opening capture file '{}': {}", path.display(), e))?;
    let mut reader = BufReader::new(file);

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("capture.pcap")
        .to_string();

    load_capture_from_reader(
        capture_id,
        &mut reader,
        &file_name,
        &path.display().to_string(),
        file_size,
        max_packets,
        max_memory_mb.saturating_mul(1024 * 1024),
        cancel_flag,
        |p| on_progress(p),
    )
}

pub fn load_capture_from_reader<R: Read, F: FnMut(PcapAnalysisProgress)>(
    capture_id: &str,
    reader: &mut R,
    file_name: &str,
    file_path: &str,
    file_size_bytes: u64,
    max_packets: usize,
    max_memory_bytes: usize,
    cancel_flag: &AtomicBool,
    mut on_progress: F,
) -> Result<DecodedCaptureBundle, String> {
    if file_size_bytes < 16 {
        return Err("Capture file is too small to contain a valid PCAP or PCAPNG header.".to_string());
    }

    let mut magic = [0u8; 4];
    reader
        .read_exact(&mut magic)
        .map_err(|e| format!("Failed reading capture magic header: {}", e))?;

    let cid = capture_id.to_string();
    on_progress(PcapAnalysisProgress {
        capture_id: cid.clone(),
        state: "parsing".to_string(),
        percent: 5.0,
        packets_processed: 0,
        bytes_processed: 4,
        total_bytes: file_size_bytes,
        message: "Reading capture header and frames...".to_string(),
    });

    let raw: ParsedCaptureRaw = if magic == [0x0A, 0x0D, 0x0D, 0x0A] {
        parse_pcapng(
            reader,
            magic,
            file_size_bytes,
            max_packets,
            max_memory_bytes,
            cancel_flag,
            |pkts, bytes| {
                let pct = if file_size_bytes > 0 {
                    ((bytes as f32 / file_size_bytes as f32) * 75.0).clamp(5.0, 80.0)
                } else {
                    40.0
                };
                on_progress(PcapAnalysisProgress {
                    capture_id: cid.clone(),
                    state: "parsing".to_string(),
                    percent: pct,
                    packets_processed: pkts,
                    bytes_processed: bytes,
                    total_bytes: file_size_bytes,
                    message: format!("Parsed {} frames...", pkts),
                });
            },
        )?
    } else {
        let m_le = u32::from_le_bytes(magic);
        if matches!(m_le, 0xA1B2C3D4 | 0xD4C3B2A1 | 0xA1B23C4D | 0x4D3CB2A1) {
            parse_classic_pcap(
                reader,
                magic,
                file_size_bytes,
                max_packets,
                max_memory_bytes,
                cancel_flag,
                |pkts, bytes| {
                    let pct = if file_size_bytes > 0 {
                        ((bytes as f32 / file_size_bytes as f32) * 75.0).clamp(5.0, 80.0)
                    } else {
                        40.0
                    };
                    on_progress(PcapAnalysisProgress {
                        capture_id: cid.clone(),
                        state: "parsing".to_string(),
                        percent: pct,
                        packets_processed: pkts,
                        bytes_processed: bytes,
                        total_bytes: file_size_bytes,
                        message: format!("Parsed {} frames...", pkts),
                    });
                },
            )?
        } else {
            return Err(format!(
                "Unrecognized capture file header (0x{:02X}{:02X}{:02X}{:02X}). Expected classic .pcap or .pcapng.",
                magic[0], magic[1], magic[2], magic[3]
            ));
        }
    };

    on_progress(PcapAnalysisProgress {
        capture_id: cid.clone(),
        state: "parsing".to_string(),
        percent: 82.0,
        packets_processed: raw.frames.len(),
        bytes_processed: raw.bytes_processed,
        total_bytes: file_size_bytes,
        message: "Decoding protocol headers & reconstructing flows...".to_string(),
    });

    let capture_start_us = raw.frames.first().map(|f| f.timestamp_us).unwrap_or(0);
    let mut prev_ts_us: Option<u64> = None;
    let mut packets: Vec<StoredPcapPacket> = Vec::with_capacity(raw.frames.len());
    let mut malformed_count = 0usize;

    for (idx, frame) in raw.frames.into_iter().enumerate() {
        let ts = frame.timestamp_us;
        let decoded = decode_raw_frame((idx + 1) as u64, frame, capture_start_us, prev_ts_us);
        prev_ts_us = Some(ts);
        if decoded.packet.malformed {
            malformed_count += 1;
        }
        packets.push(decoded);
    }

    let pkt_refs: Vec<&StoredPcapPacket> = packets.iter().collect();
    let (_, retrans_by_conv) = analyze_tcp(&pkt_refs);
    let conversations = reconstruct_conversations(&packets, &retrans_by_conv);

    let capture_start_ms = packets.first().map(|p| p.packet.timestamp_ms);
    let capture_end_ms = packets.last().map(|p| p.packet.timestamp_ms);
    let duration_ms = match (capture_start_ms, capture_end_ms) {
        (Some(a), Some(b)) => Some(b.saturating_sub(a)),
        _ => None,
    };

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    let metadata = PcapFileMetadata {
        capture_id: cid.clone(),
        file_name: file_name.to_string(),
        file_path: file_path.to_string(),
        file_size_bytes,
        format: raw.format,
        endianness: raw.endianness,
        timestamp_precision: raw.timestamp_precision,
        version_major: raw.version_major,
        version_minor: raw.version_minor,
        snaplen: raw.snaplen,
        link_layer: link_type_name(raw.primary_dlt).to_string(),
        link_layer_type: raw.primary_dlt,
        interfaces: raw.interfaces,
        total_packets_parsed: packets.len(),
        truncated_packets_count: raw.truncated_count,
        malformed_packets_count: malformed_count,
        capture_start_ms,
        capture_end_ms,
        duration_ms,
        packet_limit_reached: raw.packet_limit_reached,
        memory_limit_reached: raw.memory_limit_reached,
        loaded_at_ms: now,
        warnings: raw.warnings,
        privacy_note: "Local offline analysis only: capture files remain on disk, are never uploaded, and encrypted payloads (TLS/QUIC/DoH/DoT) are never decrypted.".to_string(),
    };

    on_progress(PcapAnalysisProgress {
        capture_id: cid,
        state: "completed".to_string(),
        percent: 100.0,
        packets_processed: packets.len(),
        bytes_processed: file_size_bytes,
        total_bytes: file_size_bytes,
        message: format!("Completed analysis of {} packets.", packets.len()),
    });

    Ok(DecodedCaptureBundle {
        metadata,
        packets,
        conversations,
    })
}
