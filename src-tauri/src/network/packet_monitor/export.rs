use super::models::{CapturedPacket, PacketExportProgress, PacketExportResult};
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

pub fn encode_pcap_bytes(packets: &[CapturedPacket], snaplen: u32) -> Vec<u8> {
    let first_dlt = packets.first().map(|p| p.dlt).unwrap_or(1);
    let mut out = Vec::with_capacity(24 + packets.len() * 128);

    // Classic little-endian PCAP global header (24 bytes)
    out.extend_from_slice(&0xA1B2C3D4u32.to_le_bytes()); // magic_number
    out.extend_from_slice(&2u16.to_le_bytes()); // version_major
    out.extend_from_slice(&4u16.to_le_bytes()); // version_minor
    out.extend_from_slice(&0i32.to_le_bytes()); // thiszone
    out.extend_from_slice(&0u32.to_le_bytes()); // sigfigs
    out.extend_from_slice(&snaplen.max(64).to_le_bytes()); // snaplen
    out.extend_from_slice(&first_dlt.to_le_bytes()); // network (DLT)

    for pkt in packets {
        let ts_sec = (pkt.metadata.timestamp_us / 1_000_000) as u32;
        let ts_usec = (pkt.metadata.timestamp_us % 1_000_000) as u32;
        let incl_len = pkt.raw_bytes.len() as u32;
        let orig_len = pkt.metadata.length.max(incl_len);

        out.extend_from_slice(&ts_sec.to_le_bytes());
        out.extend_from_slice(&ts_usec.to_le_bytes());
        out.extend_from_slice(&incl_len.to_le_bytes());
        out.extend_from_slice(&orig_len.to_le_bytes());
        out.extend_from_slice(&pkt.raw_bytes);
    }
    out
}

pub fn encode_pcapng_bytes(
    packets: &[CapturedPacket],
    snaplen: u32,
    interface_name: &str,
) -> Vec<u8> {
    let first_dlt = packets.first().map(|p| p.dlt).unwrap_or(1) as u16;
    let mut out = Vec::with_capacity(128 + packets.len() * 144);

    // 1. Section Header Block (SHB)
    let app_opt = b"SysMon Pro 1.3.0";
    let shb_opts = encode_pcapng_options(&[(4, app_opt)]);
    let shb_len = 28 + shb_opts.len() as u32;
    out.extend_from_slice(&0x0A0D0D0Au32.to_le_bytes());
    out.extend_from_slice(&shb_len.to_le_bytes());
    out.extend_from_slice(&0x1A2B3C4Du32.to_le_bytes()); // byte-order magic
    out.extend_from_slice(&1u16.to_le_bytes()); // major
    out.extend_from_slice(&0u16.to_le_bytes()); // minor
    out.extend_from_slice(&(-1i64).to_le_bytes()); // section length unspecified
    out.extend_from_slice(&shb_opts);
    out.extend_from_slice(&shb_len.to_le_bytes());

    // 2. Interface Description Block (IDB)
    let iface_bytes = if interface_name.is_empty() {
        b"unknown".as_slice()
    } else {
        interface_name.as_bytes()
    };
    let ts_resol: [u8; 1] = [6]; // 10^-6 seconds (microseconds)
    let idb_opts = encode_pcapng_options(&[(2, iface_bytes), (9, &ts_resol)]);
    let idb_len = 20 + idb_opts.len() as u32;
    out.extend_from_slice(&0x00000001u32.to_le_bytes());
    out.extend_from_slice(&idb_len.to_le_bytes());
    out.extend_from_slice(&first_dlt.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // reserved
    out.extend_from_slice(&snaplen.max(64).to_le_bytes());
    out.extend_from_slice(&idb_opts);
    out.extend_from_slice(&idb_len.to_le_bytes());

    // 3. Enhanced Packet Blocks (EPB)
    for pkt in packets {
        let cap_len = pkt.raw_bytes.len() as u32;
        let orig_len = pkt.metadata.length.max(cap_len);
        let pad_len = (4 - (cap_len as usize % 4)) % 4;
        let ts_high = (pkt.metadata.timestamp_us >> 32) as u32;
        let ts_low = (pkt.metadata.timestamp_us & 0xFFFF_FFFF) as u32;
        let epb_len = 32 + cap_len + pad_len as u32;

        out.extend_from_slice(&0x00000006u32.to_le_bytes());
        out.extend_from_slice(&epb_len.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes()); // interface_id 0
        out.extend_from_slice(&ts_high.to_le_bytes());
        out.extend_from_slice(&ts_low.to_le_bytes());
        out.extend_from_slice(&cap_len.to_le_bytes());
        out.extend_from_slice(&orig_len.to_le_bytes());
        out.extend_from_slice(&pkt.raw_bytes);
        if pad_len > 0 {
            out.resize(out.len() + pad_len, 0);
        }
        out.extend_from_slice(&epb_len.to_le_bytes());
    }

    out
}

fn encode_pcapng_options(opts: &[(u16, &[u8])]) -> Vec<u8> {
    let mut buf = Vec::new();
    for &(code, val) in opts {
        let len = val.len() as u16;
        let pad = (4 - (val.len() % 4)) % 4;
        buf.extend_from_slice(&code.to_le_bytes());
        buf.extend_from_slice(&len.to_le_bytes());
        buf.extend_from_slice(val);
        buf.resize(buf.len() + pad, 0);
    }
    // opt_endofopt (0, 0)
    buf.extend_from_slice(&0u16.to_le_bytes());
    buf.extend_from_slice(&0u16.to_le_bytes());
    buf
}

pub fn export_packets_to_file<F>(
    packets: &[CapturedPacket],
    format: &str,
    requested_path: &str,
    snaplen: u32,
    interface_name: &str,
    mut on_progress: F,
) -> Result<PacketExportResult, String>
where
    F: FnMut(PacketExportProgress),
{
    let fmt = format.trim().to_ascii_lowercase();
    if fmt != "pcap" && fmt != "pcapng" {
        return Err(format!("Unsupported export format '{}'. Expected 'pcap' or 'pcapng'.", format));
    }

    let safe_path = resolve_safe_export_path(requested_path, &fmt)?;
    if let Some(parent) = safe_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create export directory: {}", e))?;
    }

    let total = packets.len();
    let file = File::create(&safe_path)
        .map_err(|e| format!("Failed to create capture file '{}': {}", safe_path.display(), e))?;
    let mut writer = BufWriter::new(file);

    // Stream export in batches so large captures emit progress cleanly
    if fmt == "pcap" {
        let header = encode_pcap_bytes(&[], snaplen);
        let first_dlt = packets.first().map(|p| p.dlt).unwrap_or(1);
        writer
            .write_all(&header[..20])
            .and_then(|_| writer.write_all(&first_dlt.to_le_bytes()))
            .map_err(|e| format!("Failed writing PCAP header: {}", e))?;

        for (idx, pkt) in packets.iter().enumerate() {
            let ts_sec = (pkt.metadata.timestamp_us / 1_000_000) as u32;
            let ts_usec = (pkt.metadata.timestamp_us % 1_000_000) as u32;
            let incl_len = pkt.raw_bytes.len() as u32;
            let orig_len = pkt.metadata.length.max(incl_len);

            writer
                .write_all(&ts_sec.to_le_bytes())
                .and_then(|_| writer.write_all(&ts_usec.to_le_bytes()))
                .and_then(|_| writer.write_all(&incl_len.to_le_bytes()))
                .and_then(|_| writer.write_all(&orig_len.to_le_bytes()))
                .and_then(|_| writer.write_all(&pkt.raw_bytes))
                .map_err(|e| format!("Failed writing PCAP record {}: {}", idx, e))?;

            if (idx + 1) % 250 == 0 || idx + 1 == total {
                on_progress(PacketExportProgress {
                    format: fmt.clone(),
                    total_packets: total,
                    exported_packets: idx + 1,
                    percent: if total == 0 {
                        100.0
                    } else {
                        ((idx + 1) as f32 / total as f32) * 100.0
                    },
                    completed: idx + 1 == total,
                    file_path: safe_path.display().to_string(),
                });
            }
        }
    } else {
        // Write PCAPNG SHB + IDB + chunked EPB blocks
        let preamble = encode_pcapng_bytes(&[], snaplen, interface_name);
        writer
            .write_all(&preamble)
            .map_err(|e| format!("Failed writing PCAPNG headers: {}", e))?;

        for (idx, pkt) in packets.iter().enumerate() {
            let cap_len = pkt.raw_bytes.len() as u32;
            let orig_len = pkt.metadata.length.max(cap_len);
            let pad_len = (4 - (cap_len as usize % 4)) % 4;
            let ts_high = (pkt.metadata.timestamp_us >> 32) as u32;
            let ts_low = (pkt.metadata.timestamp_us & 0xFFFF_FFFF) as u32;
            let epb_len = 32 + cap_len + pad_len as u32;

            let pad_zeros = [0u8; 4];
            writer
                .write_all(&0x00000006u32.to_le_bytes())
                .and_then(|_| writer.write_all(&epb_len.to_le_bytes()))
                .and_then(|_| writer.write_all(&0u32.to_le_bytes()))
                .and_then(|_| writer.write_all(&ts_high.to_le_bytes()))
                .and_then(|_| writer.write_all(&ts_low.to_le_bytes()))
                .and_then(|_| writer.write_all(&cap_len.to_le_bytes()))
                .and_then(|_| writer.write_all(&orig_len.to_le_bytes()))
                .and_then(|_| writer.write_all(&pkt.raw_bytes))
                .and_then(|_| writer.write_all(&pad_zeros[..pad_len]))
                .and_then(|_| writer.write_all(&epb_len.to_le_bytes()))
                .map_err(|e| format!("Failed writing PCAPNG record {}: {}", idx, e))?;

            if (idx + 1) % 250 == 0 || idx + 1 == total {
                on_progress(PacketExportProgress {
                    format: fmt.clone(),
                    total_packets: total,
                    exported_packets: idx + 1,
                    percent: if total == 0 {
                        100.0
                    } else {
                        ((idx + 1) as f32 / total as f32) * 100.0
                    },
                    completed: idx + 1 == total,
                    file_path: safe_path.display().to_string(),
                });
            }
        }
    }

    writer
        .flush()
        .map_err(|e| format!("Failed flushing capture file: {}", e))?;

    if total == 0 {
        on_progress(PacketExportProgress {
            format: fmt.clone(),
            total_packets: 0,
            exported_packets: 0,
            percent: 100.0,
            completed: true,
            file_path: safe_path.display().to_string(),
        });
    }

    let size = std::fs::metadata(&safe_path).map(|m| m.len()).unwrap_or(0);
    Ok(PacketExportResult {
        success: true,
        format: fmt,
        file_path: safe_path.display().to_string(),
        exported_packets: total,
        file_size_bytes: size,
        message: format!("Exported {} captured packets ({} bytes).", total, size),
    })
}

fn resolve_safe_export_path(raw: &str, ext: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    let default_dir = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(|h| PathBuf::from(h).join("Downloads"))
        .unwrap_or_else(std::env::temp_dir);

    let candidate = if trimmed.is_empty() {
        default_dir.join(format!("sysmon-capture.{}", ext))
    } else {
        let p = Path::new(trimmed);
        if p.is_absolute() {
            p.to_path_buf()
        } else {
            let clean_name = p
                .file_name()
                .and_then(|n| n.to_str())
                .filter(|s| !s.is_empty() && !s.contains(".."))
                .unwrap_or("sysmon-capture");
            default_dir.join(clean_name)
        }
    };

    // Ensure proper extension without path traversal components
    let file_name = candidate
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid export filename.".to_string())?;
    if file_name.contains("..") || file_name.contains('\0') {
        return Err("Invalid characters in export file path.".to_string());
    }

    let final_path = if candidate
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case(ext))
        .unwrap_or(false)
    {
        candidate
    } else {
        candidate.with_extension(ext)
    };

    Ok(final_path)
}
