use super::metadata::link_type_name;
use super::models::{ParsedCaptureRaw, PcapInterfaceInfo, RawFrameRecord};
use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering};

pub fn parse_classic_pcap<R: Read, F: FnMut(usize, u64)>(
    reader: &mut R,
    first_4_bytes: [u8; 4],
    total_size_bytes: u64,
    max_packets: usize,
    max_memory_bytes: usize,
    cancel_flag: &AtomicBool,
    mut on_progress: F,
) -> Result<ParsedCaptureRaw, String> {
    let magic = u32::from_le_bytes(first_4_bytes);
    let (little_endian, nanosecond_prec) = match magic {
        0xA1B2C3D4 => (true, false),
        0xD4C3B2A1 => (false, false),
        0xA1B23C4D => (true, true),
        0x4D3CB2A1 => (false, true),
        _ => {
            return Err("Invalid classic PCAP magic header.".to_string());
        }
    };

    let mut rest_hdr = [0u8; 20];
    reader
        .read_exact(&mut rest_hdr)
        .map_err(|e| format!("Truncated PCAP global header: {}", e))?;

    let read_u16 = |b: &[u8]| -> u16 {
        if little_endian {
            u16::from_le_bytes([b[0], b[1]])
        } else {
            u16::from_be_bytes([b[0], b[1]])
        }
    };
    let read_u32 = |b: &[u8]| -> u32 {
        if little_endian {
            u32::from_le_bytes([b[0], b[1], b[2], b[3]])
        } else {
            u32::from_be_bytes([b[0], b[1], b[2], b[3]])
        }
    };

    let version_major = read_u16(&rest_hdr[0..2]);
    let version_minor = read_u16(&rest_hdr[2..4]);
    let snaplen = read_u32(&rest_hdr[12..16]);
    let link_type = read_u32(&rest_hdr[16..20]);
    let link_name = link_type_name(link_type).to_string();

    let mut frames = Vec::new();
    let mut warnings = Vec::new();
    let mut bytes_processed = 24u64;
    let mut memory_used = 0usize;
    let mut truncated_count = 0usize;
    let mut packet_limit_reached = false;
    let mut memory_limit_reached = false;

    loop {
        if cancel_flag.load(Ordering::Relaxed) {
            return Err("PCAP analysis cancelled by user.".to_string());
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

        let mut rec_hdr = [0u8; 16];
        match read_exact_or_eof(reader, &mut rec_hdr) {
            Ok(ReadChunk::EofClean) => break,
            Ok(ReadChunk::Partial(n)) => {
                truncated_count += 1;
                warnings.push(format!(
                    "Trailing truncated PCAP record header ({} of 16 bytes) at offset {}.",
                    n, bytes_processed
                ));
                break;
            }
            Ok(ReadChunk::Full) => {}
            Err(e) => {
                warnings.push(format!("I/O error reading PCAP record header: {}", e));
                break;
            }
        }
        bytes_processed = bytes_processed.saturating_add(16);

        let ts_sec = u64::from(read_u32(&rec_hdr[0..4]));
        let ts_sub = u64::from(read_u32(&rec_hdr[4..8]));
        let incl_len = read_u32(&rec_hdr[8..12]);
        let orig_len = read_u32(&rec_hdr[12..16]);

        let timestamp_us = if nanosecond_prec {
            ts_sec
                .saturating_mul(1_000_000)
                .saturating_add(ts_sub / 1_000)
        } else {
            ts_sec.saturating_mul(1_000_000).saturating_add(ts_sub)
        };

        if incl_len > 16 * 1024 * 1024 {
            warnings.push(format!(
                "Encountered implausible packet length ({} bytes) at offset {}; stopped parsing cleanly.",
                incl_len, bytes_processed
            ));
            break;
        }

        let cap_usize = incl_len as usize;
        let mut payload = vec![0u8; cap_usize];
        let mut rec_truncated = cap_usize < (orig_len as usize);
        match read_up_to(reader, &mut payload) {
            Ok(n) if n == cap_usize => {}
            Ok(n) => {
                payload.truncate(n);
                rec_truncated = true;
                truncated_count += 1;
                warnings.push(format!(
                    "Final PCAP packet payload truncated ({} of {} bytes) at offset {}.",
                    n, cap_usize, bytes_processed
                ));
                bytes_processed = bytes_processed.saturating_add(n as u64);
                frames.push(RawFrameRecord {
                    interface_id: 0,
                    interface_name: link_name.clone(),
                    dlt: link_type,
                    timestamp_us,
                    orig_len: orig_len.max(n as u32),
                    data: payload,
                    truncated: true,
                });
                break;
            }
            Err(e) => {
                warnings.push(format!("I/O error reading packet payload: {}", e));
                break;
            }
        }

        if rec_truncated {
            truncated_count += 1;
        }
        bytes_processed = bytes_processed.saturating_add(cap_usize as u64);
        memory_used = memory_used.saturating_add(cap_usize + 256);

        frames.push(RawFrameRecord {
            interface_id: 0,
            interface_name: link_name.clone(),
            dlt: link_type,
            timestamp_us,
            orig_len: orig_len.max(incl_len),
            data: payload,
            truncated: rec_truncated,
        });

        if frames.len() % 500 == 0 {
            on_progress(frames.len(), bytes_processed.min(total_size_bytes));
        }
    }

    on_progress(frames.len(), bytes_processed.min(total_size_bytes));

    Ok(ParsedCaptureRaw {
        format: "pcap".to_string(),
        endianness: if little_endian {
            "little".to_string()
        } else {
            "big".to_string()
        },
        timestamp_precision: if nanosecond_prec {
            "nanoseconds".to_string()
        } else {
            "microseconds".to_string()
        },
        version_major: Some(version_major),
        version_minor: Some(version_minor),
        snaplen,
        primary_dlt: link_type,
        interfaces: vec![PcapInterfaceInfo {
            interface_id: 0,
            name: None,
            description: Some(link_name),
            link_type,
            link_type_name: link_type_name(link_type).to_string(),
            snaplen,
            ts_resol_power: if nanosecond_prec { 9 } else { 6 },
            ts_resol_is_binary: false,
        }],
        frames,
        truncated_count,
        packet_limit_reached,
        memory_limit_reached,
        warnings,
        bytes_processed,
    })
}

pub enum ReadChunk {
    Full,
    Partial(usize),
    EofClean,
}

pub fn read_exact_or_eof<R: Read>(reader: &mut R, buf: &mut [u8]) -> std::io::Result<ReadChunk> {
    let mut read_total = 0usize;
    while read_total < buf.len() {
        let n = reader.read(&mut buf[read_total..])?;
        if n == 0 {
            if read_total == 0 {
                return Ok(ReadChunk::EofClean);
            } else {
                return Ok(ReadChunk::Partial(read_total));
            }
        }
        read_total += n;
    }
    Ok(ReadChunk::Full)
}

pub fn read_up_to<R: Read>(reader: &mut R, buf: &mut [u8]) -> std::io::Result<usize> {
    let mut read_total = 0usize;
    while read_total < buf.len() {
        let n = reader.read(&mut buf[read_total..])?;
        if n == 0 {
            break;
        }
        read_total += n;
    }
    Ok(read_total)
}
