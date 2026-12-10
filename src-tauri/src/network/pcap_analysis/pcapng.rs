use super::metadata::{link_type_name, scale_pcapng_timestamp_to_us};
use super::models::{ParsedCaptureRaw, PcapInterfaceInfo, RawFrameRecord};
use super::pcap::{read_exact_or_eof, read_up_to, ReadChunk};
use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering};

const BLOCK_SHB: u32 = 0x0A0D0D0A;
const BLOCK_IDB: u32 = 0x00000001;
const BLOCK_OPB: u32 = 0x00000002;
const BLOCK_SPB: u32 = 0x00000003;
const BLOCK_EPB: u32 = 0x00000006;

pub fn parse_pcapng<R: Read, F: FnMut(usize, u64)>(
    reader: &mut R,
    first_4_bytes: [u8; 4],
    total_size_bytes: u64,
    max_packets: usize,
    max_memory_bytes: usize,
    cancel_flag: &AtomicBool,
    mut on_progress: F,
) -> Result<ParsedCaptureRaw, String> {
    if first_4_bytes != [0x0A, 0x0D, 0x0D, 0x0A] {
        return Err("Invalid PCAPNG Section Header Block magic.".to_string());
    }

    let mut frames = Vec::new();
    let mut warnings = Vec::new();
    let mut interfaces: Vec<PcapInterfaceInfo> = Vec::new();
    let mut section_endian_le = true;
    let mut seen_le = false;
    let mut seen_be = false;
    let mut version_major: Option<u16> = None;
    let mut version_minor: Option<u16> = None;
    let mut bytes_processed = 0u64;
    let mut memory_used = 0usize;
    let mut truncated_count = 0usize;
    let mut packet_limit_reached = false;
    let mut memory_limit_reached = false;
    let mut pending_first_4 = Some(first_4_bytes);

    loop {
        if cancel_flag.load(Ordering::Relaxed) {
            return Err("PCAPNG analysis cancelled by user.".to_string());
        }
        if frames.len() >= max_packets {
            packet_limit_reached = true;
            warnings.push(format!(
                "Stopped at configured safety limit of {} packets.",
                max_packets
            ));
            break;
        }
        if memory_used >= max_memory_bytes {
            memory_limit_reached = true;
            warnings.push(format!(
                "Stopped at configured memory cap ({} MB).",
                max_memory_bytes / (1024 * 1024)
            ));
            break;
        }

        let btype_bytes = if let Some(b) = pending_first_4.take() {
            b
        } else {
            let mut b = [0u8; 4];
            match read_exact_or_eof(reader, &mut b) {
                Ok(ReadChunk::EofClean) => break,
                Ok(ReadChunk::Partial(n)) => {
                    warnings.push(format!("Trailing incomplete PCAPNG block type ({} bytes).", n));
                    break;
                }
                Ok(ReadChunk::Full) => b,
                Err(e) => {
                    warnings.push(format!("I/O error reading PCAPNG block: {}", e));
                    break;
                }
            }
        };

        let mut blen_bytes = [0u8; 4];
        match read_exact_or_eof(reader, &mut blen_bytes) {
            Ok(ReadChunk::Full) => {}
            _ => {
                warnings.push("Truncated PCAPNG block total length header.".to_string());
                break;
            }
        }
        bytes_processed = bytes_processed.saturating_add(8);

        let is_shb = btype_bytes == [0x0A, 0x0D, 0x0D, 0x0A];

        // If SHB, read 4-byte byte-order magic first to detect endianness of this section
        let (blen, body) = if is_shb {
            let mut bom = [0u8; 4];
            match read_exact_or_eof(reader, &mut bom) {
                Ok(ReadChunk::Full) => {}
                _ => return Err("Truncated PCAPNG Section Header byte-order magic.".to_string()),
            }
            let bom_le = u32::from_le_bytes(bom);
            if bom_le == 0x1A2B3C4D {
                section_endian_le = true;
                seen_le = true;
            } else if u32::from_be_bytes(bom) == 0x1A2B3C4D {
                section_endian_le = false;
                seen_be = true;
            } else {
                return Err("Invalid PCAPNG Section Header byte-order magic.".to_string());
            }

            let total_len = read_u32(&blen_bytes, section_endian_le);
            if total_len < 28 || total_len > 32 * 1024 * 1024 {
                return Err(format!("Invalid PCAPNG SHB block length: {}", total_len));
            }
            let rem_len = (total_len as usize) - 12;
            let mut buf = vec![0u8; rem_len];
            let got = read_up_to(reader, &mut buf).unwrap_or(0);
            bytes_processed = bytes_processed.saturating_add(4 + got as u64);
            if got < rem_len {
                warnings.push("Truncated PCAPNG Section Header Block.".to_string());
                break;
            }
            // Reconstruct body starting with bom
            let mut full_body = Vec::with_capacity(4 + rem_len);
            full_body.extend_from_slice(&bom);
            full_body.extend_from_slice(&buf);
            (total_len, full_body)
        } else {
            let total_len = read_u32(&blen_bytes, section_endian_le);
            if total_len < 12 || total_len > 32 * 1024 * 1024 {
                warnings.push(format!(
                    "Invalid PCAPNG block length ({}) at offset {}; stopped parsing.",
                    total_len, bytes_processed
                ));
                break;
            }
            let rem_len = (total_len as usize) - 8;
            let mut buf = vec![0u8; rem_len];
            let got = read_up_to(reader, &mut buf).unwrap_or(0);
            bytes_processed = bytes_processed.saturating_add(got as u64);
            if got < rem_len {
                warnings.push(format!(
                    "Truncated PCAPNG block at offset {} ({} of {} bytes).",
                    bytes_processed, got, rem_len
                ));
                truncated_count += 1;
                break;
            }
            (total_len, buf)
        };

        if body.len() < 4 {
            break;
        }
        let payload = &body[..body.len() - 4];
        let block_type = read_u32(&btype_bytes, section_endian_le);

        if is_shb || block_type == BLOCK_SHB {
            if payload.len() >= 16 {
                version_major = Some(read_u16(&payload[4..6], section_endian_le));
                version_minor = Some(read_u16(&payload[6..8], section_endian_le));
            }
        } else if block_type == BLOCK_IDB {
            if payload.len() >= 8 {
                let link_type = u32::from(read_u16(&payload[0..2], section_endian_le));
                let snaplen = read_u32(&payload[4..8], section_endian_le);
                let iface_id = interfaces.len() as u32;
                let (name, description, ts_pow, ts_bin) =
                    parse_idb_options(&payload[8..], section_endian_le);
                interfaces.push(PcapInterfaceInfo {
                    interface_id: iface_id,
                    name,
                    description,
                    link_type,
                    link_type_name: link_type_name(link_type).to_string(),
                    snaplen,
                    ts_resol_power: ts_pow,
                    ts_resol_is_binary: ts_bin,
                });
            }
        } else if block_type == BLOCK_EPB {
            if payload.len() >= 20 {
                let iface_id = read_u32(&payload[0..4], section_endian_le);
                let ts_high = u64::from(read_u32(&payload[4..8], section_endian_le));
                let ts_low = u64::from(read_u32(&payload[8..12], section_endian_le));
                let cap_len = read_u32(&payload[12..16], section_endian_le);
                let orig_len = read_u32(&payload[16..20], section_endian_le);
                let raw_ts = (ts_high << 32) | ts_low;

                let (dlt, iface_name, ts_pow, ts_bin) = interfaces
                    .get(iface_id as usize)
                    .map(|i| {
                        (
                            i.link_type,
                            i.name.clone().unwrap_or_else(|| i.link_type_name.clone()),
                            i.ts_resol_power,
                            i.ts_resol_is_binary,
                        )
                    })
                    .unwrap_or((1, "Ethernet".to_string(), 6, false));

                let timestamp_us = scale_pcapng_timestamp_to_us(raw_ts, ts_pow, ts_bin);
                let avail = payload.len().saturating_sub(20);
                let take = (cap_len as usize).min(avail);
                let truncated = take < (orig_len as usize) || take < (cap_len as usize);
                if truncated {
                    truncated_count += 1;
                }
                memory_used = memory_used.saturating_add(take + 256);
                frames.push(RawFrameRecord {
                    interface_id: iface_id,
                    interface_name: iface_name,
                    dlt,
                    timestamp_us,
                    orig_len: orig_len.max(take as u32),
                    data: payload[20..20 + take].to_vec(),
                    truncated,
                });
            }
        } else if block_type == BLOCK_SPB {
            if payload.len() >= 4 {
                let orig_len = read_u32(&payload[0..4], section_endian_le);
                let (dlt, iface_name, snap) = interfaces
                    .first()
                    .map(|i| {
                        (
                            i.link_type,
                            i.name.clone().unwrap_or_else(|| i.link_type_name.clone()),
                            i.snaplen,
                        )
                    })
                    .unwrap_or((1, "Ethernet".to_string(), 65535));
                let max_cap = if snap > 0 {
                    (orig_len as usize).min(snap as usize)
                } else {
                    orig_len as usize
                };
                let take = max_cap.min(payload.len() - 4);
                let truncated = take < (orig_len as usize);
                if truncated {
                    truncated_count += 1;
                }
                memory_used = memory_used.saturating_add(take + 256);
                frames.push(RawFrameRecord {
                    interface_id: 0,
                    interface_name: iface_name,
                    dlt,
                    timestamp_us: 0,
                    orig_len,
                    data: payload[4..4 + take].to_vec(),
                    truncated,
                });
            }
        } else if block_type == BLOCK_OPB {
            if payload.len() >= 20 {
                let iface_id = u32::from(read_u16(&payload[0..2], section_endian_le));
                let ts_high = u64::from(read_u32(&payload[4..8], section_endian_le));
                let ts_low = u64::from(read_u32(&payload[8..12], section_endian_le));
                let cap_len = read_u32(&payload[12..16], section_endian_le);
                let orig_len = read_u32(&payload[16..20], section_endian_le);
                let raw_ts = (ts_high << 32) | ts_low;

                let (dlt, iface_name, ts_pow, ts_bin) = interfaces
                    .get(iface_id as usize)
                    .map(|i| {
                        (
                            i.link_type,
                            i.name.clone().unwrap_or_else(|| i.link_type_name.clone()),
                            i.ts_resol_power,
                            i.ts_resol_is_binary,
                        )
                    })
                    .unwrap_or((1, "Ethernet".to_string(), 6, false));

                let timestamp_us = scale_pcapng_timestamp_to_us(raw_ts, ts_pow, ts_bin);
                let avail = payload.len().saturating_sub(20);
                let take = (cap_len as usize).min(avail);
                let truncated = take < (orig_len as usize);
                if truncated {
                    truncated_count += 1;
                }
                memory_used = memory_used.saturating_add(take + 256);
                frames.push(RawFrameRecord {
                    interface_id: iface_id,
                    interface_name: iface_name,
                    dlt,
                    timestamp_us,
                    orig_len: orig_len.max(take as u32),
                    data: payload[20..20 + take].to_vec(),
                    truncated,
                });
            }
        }
        let _ = blen;

        if frames.len() % 500 == 0 && !frames.is_empty() {
            on_progress(frames.len(), bytes_processed.min(total_size_bytes));
        }
    }

    on_progress(frames.len(), bytes_processed.min(total_size_bytes));

    let first_iface = interfaces.first();
    let snaplen = first_iface.map(|i| i.snaplen).unwrap_or(65535);
    let primary_dlt = first_iface.map(|i| i.link_type).unwrap_or(1);
    let precision = if let Some(i) = first_iface {
        if i.ts_resol_is_binary {
            "custom".to_string()
        } else if i.ts_resol_power >= 9 {
            "nanoseconds".to_string()
        } else if i.ts_resol_power == 6 {
            "microseconds".to_string()
        } else {
            "custom".to_string()
        }
    } else {
        "microseconds".to_string()
    };

    let endianness = match (seen_le, seen_be) {
        (true, true) => "mixed",
        (false, true) => "big",
        _ => "little",
    }
    .to_string();

    Ok(ParsedCaptureRaw {
        format: "pcapng".to_string(),
        endianness,
        timestamp_precision: precision,
        version_major,
        version_minor,
        snaplen,
        primary_dlt,
        interfaces,
        frames,
        truncated_count,
        packet_limit_reached,
        memory_limit_reached,
        warnings,
        bytes_processed,
    })
}

fn parse_idb_options(opts: &[u8], le: bool) -> (Option<String>, Option<String>, u8, bool) {
    let mut idx = 0usize;
    let mut name = None;
    let mut desc = None;
    let mut ts_pow = 6u8;
    let mut ts_bin = false;

    while idx + 4 <= opts.len() {
        let code = read_u16(&opts[idx..idx + 2], le);
        let len = read_u16(&opts[idx + 2..idx + 4], le) as usize;
        idx += 4;
        if code == 0 {
            break;
        }
        if idx + len > opts.len() {
            break;
        }
        let val = &opts[idx..idx + len];
        match code {
            2 => {
                if let Ok(s) = std::str::from_utf8(val) {
                    let t = s.trim_end_matches('\0').trim();
                    if !t.is_empty() {
                        name = Some(t.to_string());
                    }
                }
            }
            3 => {
                if let Ok(s) = std::str::from_utf8(val) {
                    let t = s.trim_end_matches('\0').trim();
                    if !t.is_empty() {
                        desc = Some(t.to_string());
                    }
                }
            }
            9 if !val.is_empty() => {
                let raw = val[0];
                ts_bin = (raw & 0x80) != 0;
                ts_pow = raw & 0x7F;
            }
            _ => {}
        }
        let padded = (len + 3) & !3;
        idx += padded;
    }

    (name, desc, ts_pow, ts_bin)
}

fn read_u16(b: &[u8], le: bool) -> u16 {
    if le {
        u16::from_le_bytes([b[0], b[1]])
    } else {
        u16::from_be_bytes([b[0], b[1]])
    }
}

fn read_u32(b: &[u8], le: bool) -> u32 {
    if le {
        u32::from_le_bytes([b[0], b[1], b[2], b[3]])
    } else {
        u32::from_be_bytes([b[0], b[1], b[2], b[3]])
    }
}
