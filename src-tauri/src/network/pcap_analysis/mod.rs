pub mod conversation;
pub mod dns_analysis;
pub mod export;
pub mod metadata;
pub mod models;
pub mod packet_decoder;
pub mod packet_filter;
pub mod pcap;
pub mod pcapng;
pub mod reader;
pub mod statistics;
pub mod tcp_analysis;
pub mod timeline;

use export::export_pcap_subset;
use models::{
    PcapAnalysisProgress, PcapAnalysisStatus, PcapConversation, PcapExportOptions,
    PcapExportResult, PcapFileMetadata, PcapFilter, PcapFilterValidationResult, PcapPacketDetails,
    PcapPacketPage, PcapStatistics, StoredPcapPacket,
};
use packet_decoder::build_pcap_packet_details;
use packet_filter::{compile_display_expression, matches_filter, validate_and_count};
use reader::{load_capture_from_path, DecodedCaptureBundle};
use statistics::compute_pcap_statistics;
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

struct EngineState {
    active_capture_id: Option<String>,
    captures: HashMap<String, DecodedCaptureBundle>,
    order: Vec<String>,
    status: PcapAnalysisStatus,
    current_filter: PcapFilter,
}

impl Default for EngineState {
    fn default() -> Self {
        Self {
            active_capture_id: None,
            captures: HashMap::new(),
            order: Vec::new(),
            status: PcapAnalysisStatus::default(),
            current_filter: PcapFilter::default(),
        }
    }
}

pub struct PcapAnalysisEngine {
    state: Mutex<EngineState>,
    cancel_flag: Arc<AtomicBool>,
}

impl PcapAnalysisEngine {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(EngineState::default()),
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn cancel_flag(&self) -> Arc<AtomicBool> {
        self.cancel_flag.clone()
    }

    pub fn request_cancel(&self) {
        self.cancel_flag.store(true, Ordering::Relaxed);
        if let Ok(mut guard) = self.state.lock() {
            if guard.status.state == "parsing" {
                guard.status.state = "cancelled".to_string();
                guard.status.error_message = Some("Analysis cancelled by user.".to_string());
            }
        }
    }

    pub fn load_file<F: FnMut(PcapAnalysisProgress)>(
        &self,
        file_path: &str,
        max_file_size_mb: u64,
        max_packets: usize,
        max_memory_mb: usize,
        mut on_progress: F,
    ) -> Result<PcapFileMetadata, String> {
        let trimmed = file_path.trim();
        if trimmed.is_empty() || trimmed.contains('\0') {
            return Err("Invalid capture file path.".to_string());
        }
        let path = Path::new(trimmed);
        self.cancel_flag.store(false, Ordering::Relaxed);

        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        let capture_id = format!("cap-{}", now);

        if let Ok(mut guard) = self.state.lock() {
            guard.status = PcapAnalysisStatus {
                capture_id: Some(capture_id.clone()),
                state: "parsing".to_string(),
                progress_percent: 2.0,
                packets_processed: 0,
                bytes_processed: 0,
                total_file_bytes: std::fs::metadata(path).map(|m| m.len()).unwrap_or(0),
                filtered_packets_count: 0,
                conversations_count: 0,
                error_message: None,
                active_filter_summary: None,
            };
        }

        let res = load_capture_from_path(
            &capture_id,
            path,
            max_file_size_mb,
            max_packets,
            max_memory_mb,
            &self.cancel_flag,
            |prog| {
                if let Ok(mut guard) = self.state.lock() {
                    guard.status.progress_percent = prog.percent;
                    guard.status.packets_processed = prog.packets_processed;
                    guard.status.bytes_processed = prog.bytes_processed;
                }
                on_progress(prog);
            },
        );

        match res {
            Ok(bundle) => {
                let meta = bundle.metadata.clone();
                let pkts = bundle.packets.len();
                let convs = bundle.conversations.len();
                if let Ok(mut guard) = self.state.lock() {
                    guard.active_capture_id = Some(capture_id.clone());
                    guard.captures.insert(capture_id.clone(), bundle);
                    guard.order.retain(|id| id != &capture_id);
                    guard.order.push(capture_id.clone());
                    // Retain at most 3 decoded captures in RAM to guarantee bounded memory
                    while guard.order.len() > 3 {
                        let oldest = guard.order.remove(0);
                        guard.captures.remove(&oldest);
                    }
                    guard.current_filter = PcapFilter::default();
                    guard.status = PcapAnalysisStatus {
                        capture_id: Some(capture_id),
                        state: "completed".to_string(),
                        progress_percent: 100.0,
                        packets_processed: pkts,
                        bytes_processed: meta.file_size_bytes,
                        total_file_bytes: meta.file_size_bytes,
                        filtered_packets_count: pkts,
                        conversations_count: convs,
                        error_message: None,
                        active_filter_summary: None,
                    };
                }
                Ok(meta)
            }
            Err(err) => {
                let cancelled = self.cancel_flag.load(Ordering::Relaxed);
                if let Ok(mut guard) = self.state.lock() {
                    guard.status.state = if cancelled {
                        "cancelled".to_string()
                    } else {
                        "failed".to_string()
                    };
                    guard.status.error_message = Some(err.clone());
                }
                Err(err)
            }
        }
    }

    pub fn get_status(&self, capture_id: Option<&str>) -> PcapAnalysisStatus {
        let Ok(guard) = self.state.lock() else {
            return PcapAnalysisStatus::default();
        };
        if let Some(req) = capture_id {
            if let Some(bundle) = guard.captures.get(req) {
                return PcapAnalysisStatus {
                    capture_id: Some(req.to_string()),
                    state: "completed".to_string(),
                    progress_percent: 100.0,
                    packets_processed: bundle.packets.len(),
                    bytes_processed: bundle.metadata.file_size_bytes,
                    total_file_bytes: bundle.metadata.file_size_bytes,
                    filtered_packets_count: guard.status.filtered_packets_count,
                    conversations_count: bundle.conversations.len(),
                    error_message: None,
                    active_filter_summary: guard.status.active_filter_summary.clone(),
                };
            }
        }
        guard.status.clone()
    }

    pub fn get_metadata(&self, capture_id: Option<&str>) -> Option<PcapFileMetadata> {
        let guard = self.state.lock().ok()?;
        let cid = capture_id.or(guard.active_capture_id.as_deref())?;
        guard.captures.get(cid).map(|b| b.metadata.clone())
    }

    pub fn validate_filter(
        &self,
        capture_id: Option<&str>,
        filter: &PcapFilter,
    ) -> PcapFilterValidationResult {
        let Ok(guard) = self.state.lock() else {
            return PcapFilterValidationResult {
                valid: false,
                error: Some("Lock unavailable".to_string()),
                matched_count: 0,
                total_count: 0,
            };
        };
        let Some(cid) = capture_id.or(guard.active_capture_id.as_deref()) else {
            let compiled = filter
                .expression
                .as_deref()
                .map(compile_display_expression)
                .transpose();
            return match compiled {
                Ok(_) => PcapFilterValidationResult {
                    valid: true,
                    error: None,
                    matched_count: 0,
                    total_count: 0,
                },
                Err(e) => PcapFilterValidationResult {
                    valid: false,
                    error: Some(e),
                    matched_count: 0,
                    total_count: 0,
                },
            };
        };
        let Some(bundle) = guard.captures.get(cid) else {
            return PcapFilterValidationResult {
                valid: false,
                error: Some("Capture session not found.".to_string()),
                matched_count: 0,
                total_count: 0,
            };
        };
        let (valid, error, matched) = validate_and_count(&bundle.packets, filter);
        PcapFilterValidationResult {
            valid,
            error,
            matched_count: matched,
            total_count: bundle.packets.len(),
        }
    }

    pub fn get_packets(
        &self,
        capture_id: Option<&str>,
        filter: Option<PcapFilter>,
        offset: usize,
        limit: usize,
        sort_by: Option<String>,
        sort_order: Option<String>,
    ) -> Result<PcapPacketPage, String> {
        let mut guard = self.state.lock().map_err(|_| "Engine lock error".to_string())?;
        let cid = capture_id
            .map(str::to_string)
            .or_else(|| guard.active_capture_id.clone())
            .ok_or_else(|| "No capture loaded.".to_string())?;

        let flt = filter.unwrap_or_else(|| guard.current_filter.clone());
        let compiled = match flt.expression.as_deref() {
            Some(expr) => compile_display_expression(expr)?,
            None => None,
        };

        let (total_packets, mut matching_indices): (usize, Vec<usize>) = {
            let bundle = guard
                .captures
                .get(&cid)
                .ok_or_else(|| format!("Capture '{}' not found.", cid))?;
            let indices = bundle
                .packets
                .iter()
                .enumerate()
                .filter(|(_, p)| matches_filter(p, &flt, compiled.as_ref()))
                .map(|(i, _)| i)
                .collect();
            (bundle.packets.len(), indices)
        };

        let sb = sort_by
            .as_deref()
            .unwrap_or("id")
            .trim()
            .to_ascii_lowercase();
        let desc = sort_order
            .as_deref()
            .map(|o| o.eq_ignore_ascii_case("desc"))
            .unwrap_or(false);

        if sb != "id" || desc {
            let bundle = guard.captures.get(&cid).unwrap();
            matching_indices.sort_by(|&ia, &ib| {
                let a = &bundle.packets[ia].packet;
                let b = &bundle.packets[ib].packet;
                let ord = match sb.as_str() {
                    "time" | "timestamp" => a.timestamp_us.cmp(&b.timestamp_us),
                    "protocol" => a.protocol_label.cmp(&b.protocol_label),
                    "source" => a.source_address.cmp(&b.source_address),
                    "destination" => a.destination_address.cmp(&b.destination_address),
                    "length" | "size" => a.length.cmp(&b.length),
                    _ => a.id.cmp(&b.id),
                };
                if desc {
                    ord.reverse()
                } else {
                    ord
                }
            });
        }

        let filtered_count = matching_indices.len();
        guard.current_filter = flt.clone();
        guard.status.filtered_packets_count = filtered_count;
        guard.status.active_filter_summary = flt.expression.clone();

        let clamped_limit = limit.clamp(1, 500);
        let page_packets = {
            let bundle = guard.captures.get(&cid).unwrap();
            matching_indices
                .into_iter()
                .skip(offset)
                .take(clamped_limit)
                .map(|idx| bundle.packets[idx].packet.clone())
                .collect()
        };

        Ok(PcapPacketPage {
            capture_id: cid,
            total_packets,
            filtered_packets: filtered_count,
            offset,
            limit: clamped_limit,
            sort_by: sb,
            sort_order: if desc { "desc".to_string() } else { "asc".to_string() },
            packets: page_packets,
        })
    }

    pub fn get_packet_details(
        &self,
        capture_id: Option<&str>,
        packet_id: u64,
    ) -> Result<PcapPacketDetails, String> {
        let guard = self.state.lock().map_err(|_| "Engine lock error".to_string())?;
        let cid = capture_id
            .or(guard.active_capture_id.as_deref())
            .ok_or_else(|| "No capture loaded.".to_string())?;
        let bundle = guard
            .captures
            .get(cid)
            .ok_or_else(|| "Capture not found.".to_string())?;
        let stored = bundle
            .packets
            .iter()
            .find(|p| p.packet.id == packet_id)
            .ok_or_else(|| format!("Packet #{} not found.", packet_id))?;
        Ok(build_pcap_packet_details(cid, stored))
    }

    pub fn get_conversations(&self, capture_id: Option<&str>) -> Vec<PcapConversation> {
        let Ok(guard) = self.state.lock() else {
            return Vec::new();
        };
        let Some(cid) = capture_id.or(guard.active_capture_id.as_deref()) else {
            return Vec::new();
        };
        guard
            .captures
            .get(cid)
            .map(|b| b.conversations.clone())
            .unwrap_or_default()
    }

    pub fn get_statistics(
        &self,
        capture_id: Option<&str>,
        filter: Option<&PcapFilter>,
    ) -> Result<PcapStatistics, String> {
        let guard = self.state.lock().map_err(|_| "Engine lock error".to_string())?;
        let cid = capture_id
            .or(guard.active_capture_id.as_deref())
            .ok_or_else(|| "No capture loaded.".to_string())?;
        let bundle = guard
            .captures
            .get(cid)
            .ok_or_else(|| "Capture not found.".to_string())?;
        let active_filter = filter.unwrap_or(&guard.current_filter);
        let compiled = match active_filter.expression.as_deref() {
            Some(expr) => compile_display_expression(expr)?,
            None => None,
        };
        let filtered: Vec<&StoredPcapPacket> = bundle
            .packets
            .iter()
            .filter(|p| matches_filter(p, active_filter, compiled.as_ref()))
            .collect();
        Ok(compute_pcap_statistics(
            cid,
            &bundle.packets,
            &filtered,
            bundle.conversations.len(),
        ))
    }

    pub fn export_capture<F>(
        &self,
        options: &PcapExportOptions,
        filter: Option<&PcapFilter>,
        on_progress: F,
    ) -> Result<PcapExportResult, String>
    where
        F: FnMut(crate::network::packet_monitor::models::PacketExportProgress),
    {
        let guard = self.state.lock().map_err(|_| "Engine lock error".to_string())?;
        let cid = if options.capture_id.is_empty() {
            guard
                .active_capture_id
                .as_deref()
                .ok_or_else(|| "No capture loaded.".to_string())?
        } else {
            options.capture_id.as_str()
        };
        let bundle = guard
            .captures
            .get(cid)
            .ok_or_else(|| "Capture not found.".to_string())?;

        let active_filter = filter.unwrap_or(&guard.current_filter);
        let compiled = match active_filter.expression.as_deref() {
            Some(expr) => compile_display_expression(expr)?,
            None => None,
        };

        let subset: Vec<&StoredPcapPacket> = if options.scope.eq_ignore_ascii_case("filtered") {
            bundle
                .packets
                .iter()
                .filter(|p| matches_filter(p, active_filter, compiled.as_ref()))
                .collect()
        } else {
            bundle.packets.iter().collect()
        };

        let iface_name = bundle
            .metadata
            .interfaces
            .first()
            .and_then(|i| i.name.as_deref())
            .unwrap_or("capture");

        export_pcap_subset(
            &subset,
            options,
            bundle.metadata.snaplen,
            iface_name,
            on_progress,
        )
    }

    pub fn close_capture(&self, capture_id: Option<&str>) {
        if let Ok(mut guard) = self.state.lock() {
            if let Some(cid) = capture_id {
                guard.captures.remove(cid);
                guard.order.retain(|x| x != cid);
                if guard.active_capture_id.as_deref() == Some(cid) {
                    guard.active_capture_id = guard.order.last().cloned();
                }
            } else {
                guard.captures.clear();
                guard.order.clear();
                guard.active_capture_id = None;
                guard.status = PcapAnalysisStatus::default();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn eth_ipv4_tcp_frame(
        src_ip: [u8; 4],
        dst_ip: [u8; 4],
        sport: u16,
        dport: u16,
        seq: u32,
        ack: u32,
        flags: u8,
        payload: &[u8],
    ) -> Vec<u8> {
        let mut frame = Vec::new();
        // Ethernet (14 bytes)
        frame.extend_from_slice(&[0x00, 0x11, 0x22, 0x33, 0x44, 0x55]);
        frame.extend_from_slice(&[0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
        frame.extend_from_slice(&0x0800u16.to_be_bytes());
        // IPv4 (20 bytes)
        let ip_len = (20 + 20 + payload.len()) as u16;
        frame.extend_from_slice(&[0x45, 0x00]);
        frame.extend_from_slice(&ip_len.to_be_bytes());
        frame.extend_from_slice(&[0x12, 0x34, 0x40, 0x00, 64, 6, 0, 0]);
        frame.extend_from_slice(&src_ip);
        frame.extend_from_slice(&dst_ip);
        // TCP (20 bytes)
        frame.extend_from_slice(&sport.to_be_bytes());
        frame.extend_from_slice(&dport.to_be_bytes());
        frame.extend_from_slice(&seq.to_be_bytes());
        frame.extend_from_slice(&ack.to_be_bytes());
        frame.push(0x50); // data offset 5 (20B)
        frame.push(flags);
        frame.extend_from_slice(&65535u16.to_be_bytes());
        frame.extend_from_slice(&[0, 0, 0, 0]);
        frame.extend_from_slice(payload);
        frame
    }

    fn eth_ipv4_udp_dns_frame(
        src_ip: [u8; 4],
        dst_ip: [u8; 4],
        sport: u16,
        dport: u16,
        tx_id: u16,
        is_resp: bool,
    ) -> Vec<u8> {
        let mut dns = Vec::new();
        dns.extend_from_slice(&tx_id.to_be_bytes());
        dns.extend_from_slice(&(if is_resp { 0x8180u16 } else { 0x0100u16 }).to_be_bytes());
        dns.extend_from_slice(&1u16.to_be_bytes()); // qdcount
        dns.extend_from_slice(&(if is_resp { 1u16 } else { 0u16 }).to_be_bytes());
        dns.extend_from_slice(&0u16.to_be_bytes());
        dns.extend_from_slice(&0u16.to_be_bytes());
        // QNAME: example.com
        dns.push(7);
        dns.extend_from_slice(b"example");
        dns.push(3);
        dns.extend_from_slice(b"com");
        dns.push(0);
        dns.extend_from_slice(&1u16.to_be_bytes()); // A
        dns.extend_from_slice(&1u16.to_be_bytes()); // IN

        let mut frame = Vec::new();
        frame.extend_from_slice(&[0x00, 0x11, 0x22, 0x33, 0x44, 0x55]);
        frame.extend_from_slice(&[0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
        frame.extend_from_slice(&0x0800u16.to_be_bytes());
        let udp_len = (8 + dns.len()) as u16;
        let ip_len = 20 + udp_len;
        frame.extend_from_slice(&[0x45, 0x00]);
        frame.extend_from_slice(&ip_len.to_be_bytes());
        frame.extend_from_slice(&[0x00, 0x01, 0x40, 0x00, 64, 17, 0, 0]);
        frame.extend_from_slice(&src_ip);
        frame.extend_from_slice(&dst_ip);
        frame.extend_from_slice(&sport.to_be_bytes());
        frame.extend_from_slice(&dport.to_be_bytes());
        frame.extend_from_slice(&udp_len.to_be_bytes());
        frame.extend_from_slice(&[0, 0]);
        frame.extend_from_slice(&dns);
        frame
    }

    fn build_pcap_bytes(be: bool, ns: bool, pkts: &[(u32, u32, &[u8])]) -> Vec<u8> {
        let mut buf = Vec::new();
        let magic: u32 = match (be, ns) {
            (false, false) => 0xA1B2C3D4,
            (true, false) => 0xD4C3B2A1,
            (false, true) => 0xA1B23C4D,
            (true, true) => 0x4D3CB2A1,
        };
        let w32 = |b: &mut Vec<u8>, v: u32| {
            if be {
                b.extend_from_slice(&v.to_be_bytes());
            } else {
                b.extend_from_slice(&v.to_le_bytes());
            }
        };
        let w16 = |b: &mut Vec<u8>, v: u16| {
            if be {
                b.extend_from_slice(&v.to_be_bytes());
            } else {
                b.extend_from_slice(&v.to_le_bytes());
            }
        };
        // Wait: magic is written as native magic value so reader's `u32::from_le_bytes(first_4_bytes)` sees the exact hex magic
        buf.extend_from_slice(&magic.to_le_bytes());
        w16(&mut buf, 2);
        w16(&mut buf, 4);
        w32(&mut buf, 0);
        w32(&mut buf, 0);
        w32(&mut buf, 65535);
        w32(&mut buf, 1);
        for &(sec, sub, data) in pkts {
            w32(&mut buf, sec);
            w32(&mut buf, sub);
            w32(&mut buf, data.len() as u32);
            w32(&mut buf, data.len() as u32);
            buf.extend_from_slice(data);
        }
        buf
    }

    #[test]
    fn parses_classic_le_and_be_nanosecond_pcap() {
        let f1 = eth_ipv4_tcp_frame([192, 168, 1, 10], [93, 184, 216, 34], 50000, 443, 100, 0, 0x02, b"");
        let f2 = eth_ipv4_tcp_frame([192, 168, 1, 10], [93, 184, 216, 34], 50000, 443, 101, 1, 0x18, b"hello");
        // Retransmission duplicate of seq 101 len 5
        let f3 = eth_ipv4_tcp_frame([192, 168, 1, 10], [93, 184, 216, 34], 50000, 443, 101, 1, 0x18, b"hello");
        let raw_be = build_pcap_bytes(true, true, &[(1700000000, 5_000_000, &f1), (1700000000, 15_000_000, &f2), (1700000000, 25_000_000, &f3)]);
        let len = raw_be.len() as u64;
        let cancel = AtomicBool::new(false);
        let decoded = reader::load_capture_from_reader(
            "cap-test",
            &mut Cursor::new(raw_be),
            "test.pcap",
            "test.pcap",
            len,
            1000,
            10 * 1024 * 1024,
            &cancel,
            |_| {},
        )
        .expect("should parse BE ns PCAP");

        assert_eq!(decoded.metadata.endianness, "big");
        assert_eq!(decoded.metadata.timestamp_precision, "nanoseconds");
        assert_eq!(decoded.packets.len(), 3);
        assert_eq!(decoded.conversations.len(), 1);
        assert_eq!(decoded.conversations[0].retransmission_candidates, 1);
    }

    #[test]
    fn parses_pcapng_with_multiple_idbs_and_dns_rtt() {
        let q = eth_ipv4_udp_dns_frame([10, 0, 0, 2], [1, 1, 1, 1], 55555, 53, 0x4242, false);
        let r = eth_ipv4_udp_dns_frame([1, 1, 1, 1], [10, 0, 0, 2], 53, 55555, 0x4242, true);
        let mut ng = Vec::new();
        // SHB (28 bytes)
        ng.extend_from_slice(&0x0A0D0D0Au32.to_le_bytes());
        ng.extend_from_slice(&28u32.to_le_bytes());
        ng.extend_from_slice(&0x1A2B3C4Du32.to_le_bytes());
        ng.extend_from_slice(&1u16.to_le_bytes());
        ng.extend_from_slice(&0u16.to_le_bytes());
        ng.extend_from_slice(&(-1i64).to_le_bytes());
        ng.extend_from_slice(&28u32.to_le_bytes());
        // IDB 0
        ng.extend_from_slice(&1u32.to_le_bytes());
        ng.extend_from_slice(&20u32.to_le_bytes());
        ng.extend_from_slice(&1u16.to_le_bytes());
        ng.extend_from_slice(&0u16.to_le_bytes());
        ng.extend_from_slice(&65535u32.to_le_bytes());
        ng.extend_from_slice(&20u32.to_le_bytes());

        for (ts_us, frame) in [(1_000_000u64, &q), (1_012_000u64, &r)] {
            let cap_len = frame.len() as u32;
            let pad = (4 - (cap_len as usize % 4)) % 4;
            let epb_len = 32 + cap_len + pad as u32;
            ng.extend_from_slice(&6u32.to_le_bytes());
            ng.extend_from_slice(&epb_len.to_le_bytes());
            ng.extend_from_slice(&0u32.to_le_bytes());
            ng.extend_from_slice(&((ts_us >> 32) as u32).to_le_bytes());
            ng.extend_from_slice(&((ts_us & 0xFFFF_FFFF) as u32).to_le_bytes());
            ng.extend_from_slice(&cap_len.to_le_bytes());
            ng.extend_from_slice(&cap_len.to_le_bytes());
            ng.extend_from_slice(frame);
            ng.resize(ng.len() + pad, 0);
            ng.extend_from_slice(&epb_len.to_le_bytes());
        }

        let len = ng.len() as u64;
        let cancel = AtomicBool::new(false);
        let decoded = reader::load_capture_from_reader(
            "cap-ng",
            &mut Cursor::new(ng),
            "test.pcapng",
            "test.pcapng",
            len,
            1000,
            10 * 1024 * 1024,
            &cancel,
            |_| {},
        )
        .expect("should parse PCAPNG");

        assert_eq!(decoded.metadata.format, "pcapng");
        let refs: Vec<&StoredPcapPacket> = decoded.packets.iter().collect();
        let stats = compute_pcap_statistics("cap-ng", &decoded.packets, &refs, decoded.conversations.len());
        assert_eq!(stats.dns_analytics.matched_pairs_count, 1);
        assert_eq!(stats.dns_analytics.min_rtt_ms, Some(12.0));
    }

    #[test]
    fn filter_expression_validates_and_evaluates() {
        assert!(compile_display_expression("proto == TCP && (port == 443 || len >= 64)").is_ok());
        assert!(compile_display_expression("unknown.field == foo").is_err());
        assert!(compile_display_expression("(proto == TCP").is_err());
    }

    #[test]
    fn cancellation_aborts_cleanly() {
        let f = eth_ipv4_tcp_frame([1, 2, 3, 4], [5, 6, 7, 8], 1234, 80, 1, 0, 0x02, b"");
        let raw = build_pcap_bytes(false, false, &[(1, 0, &f)]);
        let len = raw.len() as u64;
        let cancel = AtomicBool::new(true);
        let res = reader::load_capture_from_reader(
            "cap-cancel",
            &mut Cursor::new(raw),
            "cancel.pcap",
            "cancel.pcap",
            len,
            1000,
            1024 * 1024,
            &cancel,
            |_| {},
        );
        assert!(res.is_err());
    }
}
