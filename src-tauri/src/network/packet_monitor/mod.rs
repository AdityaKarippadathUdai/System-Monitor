pub mod capture;
pub mod export;
pub mod filters;
pub mod models;
pub mod parser;
pub mod permissions;
pub mod statistics;

use crate::models::NetworkInterface;
use capture::{
    discover_capture_devices, resolve_backend_device_name, run_capture_session, CaptureSessionParams,
    CaptureWorkerMessage, RawCapturedFrame,
};
use export::export_packets_to_file;
use filters::{matches_display_filter, validate_bpf_expression, BpfValidationResult};
use models::{
    CapturedPacket, PacketCaptureConfig, PacketCaptureError, PacketCaptureInterface,
    PacketCapturePermissions, PacketCaptureState, PacketCaptureStatus, PacketDetails,
    PacketExportProgress, PacketExportResult, PacketFilter, PacketMetadata, PacketStatistics,
    PacketStreamBatch,
};
use parser::{build_packet_details, parse_packet};
use permissions::inspect_packet_capture_permissions;
use statistics::PacketStatisticsTracker;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, SyncSender};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_CHANNEL_QUEUE: usize = 2048;

pub struct PacketCaptureManager {
    config: PacketCaptureConfig,
    display_filter: PacketFilter,
    state: PacketCaptureState,
    display_paused: bool,
    started_at_ms: Option<u64>,
    backend: String,
    link_layer: Option<String>,
    active_bpf_filter: Option<String>,
    pending_bpf_restart_required: bool,
    next_packet_id: u64,
    packets: VecDeque<CapturedPacket>,
    memory_used_bytes: usize,
    backend_dropped: Option<u64>,
    app_dropped: u64,
    bpf_filter_supported: bool,
    last_error: Option<PacketCaptureError>,
    warning: Option<String>,
    stats: PacketStatisticsTracker,
    stop_flag: Option<Arc<AtomicBool>>,
    worker_handle: Option<JoinHandle<()>>,
    rx: Option<Receiver<CaptureWorkerMessage>>,
    cumulative_backend_drop_offset: u64,
    last_raw_backend_drop: Option<u64>,
    tap_tx: Option<SyncSender<RawCapturedFrame>>,
    tap_ports: Vec<u16>,
}

impl PacketCaptureManager {
    pub fn new() -> Self {
        let perms = inspect_packet_capture_permissions();
        Self {
            config: PacketCaptureConfig::default(),
            display_filter: PacketFilter::default(),
            state: PacketCaptureState::Stopped,
            display_paused: false,
            started_at_ms: None,
            backend: perms.backend,
            link_layer: None,
            active_bpf_filter: None,
            pending_bpf_restart_required: false,
            next_packet_id: 1,
            packets: VecDeque::new(),
            memory_used_bytes: 0,
            backend_dropped: None,
            app_dropped: 0,
            bpf_filter_supported: perms.bpf_filter_supported,
            last_error: None,
            warning: None,
            stats: PacketStatisticsTracker::new(),
            stop_flag: None,
            worker_handle: None,
            rx: None,
            cumulative_backend_drop_offset: 0,
            last_raw_backend_drop: None,
            tap_tx: None,
            tap_ports: vec![53],
        }
    }

    pub fn set_dns_tap(&mut self, tap_tx: Option<SyncSender<RawCapturedFrame>>, ports: Vec<u16>) {
        self.tap_tx = tap_tx;
        self.tap_ports = if ports.is_empty() { vec![53] } else { ports };
    }

    pub fn get_permissions(&mut self) -> PacketCapturePermissions {
        let perms = inspect_packet_capture_permissions();
        self.bpf_filter_supported = perms.bpf_filter_supported;
        if self.state == PacketCaptureState::Stopped {
            self.backend = perms.backend.clone();
        }
        perms
    }

    pub fn list_interfaces(&self, host_ifaces: &[NetworkInterface]) -> Vec<PacketCaptureInterface> {
        let perms = inspect_packet_capture_permissions();
        let discovered = discover_capture_devices();

        host_ifaces
            .iter()
            .map(|iface| {
                let resolved = if perms.library_loaded {
                    resolve_backend_device_name(iface, &discovered)
                } else {
                    Some(iface.name.clone())
                };

                let (capture_supported, unavailable_reason) = if !perms.available {
                    (false, Some(perms.explanation.clone()))
                } else if !iface.is_up {
                    (
                        false,
                        Some(format!("Interface '{}' is currently DOWN.", iface.name)),
                    )
                } else if resolved.is_none() {
                    (
                        false,
                        Some("Interface is not exposed by the active packet capture driver.".to_string()),
                    )
                } else {
                    (true, None)
                };

                PacketCaptureInterface {
                    name: iface.name.clone(),
                    display_name: iface.display_name.clone(),
                    description: if iface.display_name != iface.name {
                        format!("{} ({})", iface.display_name, iface.r#type)
                    } else {
                        iface.r#type.clone()
                    },
                    r#type: iface.r#type.clone(),
                    ip4: iface.ip4.clone(),
                    ip6: iface.ip6.clone(),
                    mac: iface.mac.clone(),
                    is_up: iface.is_up,
                    capture_supported,
                    unavailable_reason,
                    link_type: None,
                }
            })
            .collect()
    }

    pub fn start_capture(
        &mut self,
        config: PacketCaptureConfig,
        host_ifaces: &[NetworkInterface],
    ) -> Result<PacketCaptureStatus, String> {
        if matches!(
            self.state,
            PacketCaptureState::Running | PacketCaptureState::PausedDisplay
        ) {
            return Err("A packet capture session is already active. Stop it before starting a new one.".to_string());
        }

        if config.interface_name.trim().is_empty() {
            return Err("Select a network interface before starting capture.".to_string());
        }

        let Some(target_iface) = host_ifaces
            .iter()
            .find(|i| i.name == config.interface_name)
            .cloned()
        else {
            self.state = PacketCaptureState::InterfaceUnavailable;
            return Err(format!(
                "Selected interface '{}' does not exist.",
                config.interface_name
            ));
        };

        if !target_iface.is_up {
            self.state = PacketCaptureState::InterfaceUnavailable;
            return Err(format!(
                "Interface '{}' is disconnected/down. SysMon Pro will not switch interfaces silently.",
                target_iface.name
            ));
        }

        if let Some(ref bpf) = config.bpf_filter {
            let check = validate_bpf_expression(bpf);
            if !check.valid {
                return Err(check.error.unwrap_or_else(|| "Invalid BPF filter.".to_string()));
            }
        }

        let perms = inspect_packet_capture_permissions();
        self.bpf_filter_supported = perms.bpf_filter_supported;
        if !perms.available {
            self.state = perms.status;
            self.last_error = Some(PacketCaptureError {
                code: "capture_unavailable".to_string(),
                message: perms.explanation.clone(),
                remediation: perms.setup_instructions.first().cloned(),
                timestamp_ms: now_ms(),
            });
            return Err(perms.explanation);
        }

        let clamped_config = PacketCaptureConfig {
            interface_name: target_iface.name.clone(),
            max_packets: config.max_packets.clamp(100, 50_000),
            snaplen: config.snaplen.clamp(64, 65535),
            buffer_size_kb: config.buffer_size_kb.clamp(512, 65536),
            promiscuous: config.promiscuous,
            bpf_filter: config
                .bpf_filter
                .as_ref()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            duration_limit_secs: config.duration_limit_secs.filter(|&d| d > 0),
            max_memory_mb: config.max_memory_mb.clamp(4, 256),
        };

        self.config = clamped_config.clone();
        self.display_paused = false;
        self.pending_bpf_restart_required = false;
        self.started_at_ms = Some(now_ms());
        self.last_error = None;
        self.warning = None;
        self.state = PacketCaptureState::Running;
        self.cumulative_backend_drop_offset = self.backend_dropped.unwrap_or(0);
        self.last_raw_backend_drop = None;

        let (tx, rx) = mpsc::sync_channel::<CaptureWorkerMessage>(MAX_CHANNEL_QUEUE);
        let stop_flag = Arc::new(AtomicBool::new(false));
        let worker_stop = stop_flag.clone();

        let session_params = CaptureSessionParams {
            interface: target_iface,
            snaplen: clamped_config.snaplen,
            buffer_size_kb: clamped_config.buffer_size_kb,
            promiscuous: clamped_config.promiscuous,
            bpf_filter: clamped_config.bpf_filter.clone(),
            duration_limit_secs: clamped_config.duration_limit_secs,
        };

        let handle = std::thread::Builder::new()
            .name("sysmon-pkt-capture".to_string())
            .spawn(move || {
                run_capture_session(session_params, worker_stop, tx);
            })
            .map_err(|e| {
                self.state = PacketCaptureState::Failed;
                format!("Failed to spawn capture worker thread: {}", e)
            })?;

        self.stop_flag = Some(stop_flag);
        self.worker_handle = Some(handle);
        self.rx = Some(rx);

        Ok(self.get_status())
    }

    pub fn stop_capture(&mut self) -> PacketCaptureStatus {
        if let Some(flag) = self.stop_flag.take() {
            flag.store(true, Ordering::SeqCst);
        }
        if let Some(handle) = self.worker_handle.take() {
            let _ = handle.join();
        }
        // Drain any remaining frames queued before join completed
        let _ = self.drain_events();
        self.rx = None;
        self.display_paused = false;
        self.pending_bpf_restart_required = false;
        if matches!(
            self.state,
            PacketCaptureState::Running | PacketCaptureState::PausedDisplay
        ) {
            self.state = PacketCaptureState::Stopped;
        }
        self.get_status()
    }

    pub fn pause_display(&mut self) -> PacketCaptureStatus {
        self.display_paused = true;
        if self.state == PacketCaptureState::Running {
            self.state = PacketCaptureState::PausedDisplay;
        }
        self.get_status()
    }

    pub fn resume_display(&mut self) -> PacketCaptureStatus {
        self.display_paused = false;
        if self.state == PacketCaptureState::PausedDisplay {
            self.state = PacketCaptureState::Running;
        }
        self.get_status()
    }

    pub fn clear_capture(&mut self) -> PacketCaptureStatus {
        self.packets.clear();
        self.memory_used_bytes = 0;
        self.stats.reset();
        self.app_dropped = 0;
        self.backend_dropped = None;
        self.last_raw_backend_drop = None;
        self.cumulative_backend_drop_offset = 0;
        self.last_error = None;
        self.get_status()
    }

    pub fn apply_display_filter(&mut self, filter: PacketFilter) -> Vec<PacketMetadata> {
        self.display_filter = filter;
        self.get_filtered_packets(None)
    }

    pub fn apply_capture_filter(&mut self, filter_expr: String) -> BpfValidationResult {
        let validation = validate_bpf_expression(&filter_expr);
        if !validation.valid {
            return validation;
        }
        let next = if validation.normalized.is_empty() {
            None
        } else {
            Some(validation.normalized.clone())
        };
        if matches!(
            self.state,
            PacketCaptureState::Running | PacketCaptureState::PausedDisplay
        ) && next != self.active_bpf_filter
        {
            self.pending_bpf_restart_required = true;
        }
        self.config.bpf_filter = next;
        validation
    }

    pub fn drain_events(&mut self) -> Option<PacketStreamBatch> {
        let Some(rx) = self.rx.take() else {
            return None;
        };

        let mut new_meta = Vec::new();
        let mut stopped = false;

        loop {
            match rx.try_recv() {
                Ok(msg) => match msg {
                    CaptureWorkerMessage::Started {
                        backend,
                        link_layer,
                        bpf_active,
                        warning,
                    } => {
                        self.backend = backend;
                        self.link_layer = Some(link_layer);
                        self.active_bpf_filter = bpf_active;
                        self.warning = warning;
                        self.state = if self.display_paused {
                            PacketCaptureState::PausedDisplay
                        } else {
                            PacketCaptureState::Running
                        };
                    }
                    CaptureWorkerMessage::Frame(frame) => {
                        let pkt_id = self.next_packet_id;
                        self.next_packet_id += 1;

                        let parsed = parse_packet(
                            pkt_id,
                            frame.timestamp_us,
                            &self.config.interface_name,
                            frame.dlt,
                            frame.direction,
                            frame.original_length,
                            &frame.data,
                        );
                        self.stats.record(&parsed.metadata);

                        if !self.display_paused
                            && matches_display_filter(&parsed.metadata, &self.display_filter)
                        {
                            new_meta.push(parsed.metadata.clone());
                        }

                        if let Some(ref tap) = self.tap_tx {
                            let is_dns_cand = parsed.metadata.protocol_label == "DNS"
                                || parsed
                                    .metadata
                                    .source_port
                                    .map(|p| self.tap_ports.contains(&p))
                                    .unwrap_or(false)
                                || parsed
                                    .metadata
                                    .destination_port
                                    .map(|p| self.tap_ports.contains(&p))
                                    .unwrap_or(false);
                            if is_dns_cand {
                                let cloned = RawCapturedFrame {
                                    timestamp_us: frame.timestamp_us,
                                    original_length: frame.original_length,
                                    dlt: frame.dlt,
                                    direction: frame.direction,
                                    data: frame.data.clone(),
                                };
                                if let Err(std::sync::mpsc::TrySendError::Disconnected(_)) =
                                    tap.try_send(cloned)
                                {
                                    self.tap_tx = None;
                                }
                            }
                        }

                        let approx_bytes =
                            frame.data.len() + std::mem::size_of::<CapturedPacket>() + 128;
                        self.packets.push_back(CapturedPacket {
                            metadata: parsed.metadata,
                            dlt: frame.dlt,
                            raw_bytes: frame.data,
                        });
                        self.memory_used_bytes += approx_bytes;
                        self.enforce_buffer_limits();
                    }
                    CaptureWorkerMessage::BackendStats { dropped } => {
                        if let Some(raw_d) = dropped {
                            let prev = self.last_raw_backend_drop.unwrap_or(0);
                            if raw_d >= prev {
                                self.cumulative_backend_drop_offset = self
                                    .cumulative_backend_drop_offset
                                    .saturating_add(raw_d - prev);
                            }
                            self.last_raw_backend_drop = Some(raw_d);
                            self.backend_dropped = Some(self.cumulative_backend_drop_offset);
                        }
                    }
                    CaptureWorkerMessage::Error {
                        code,
                        message,
                        remediation,
                    } => {
                        self.state = match code.as_str() {
                            "permission_required" => PacketCaptureState::PermissionRequired,
                            "backend_missing" | "bpf_requires_libpcap" => {
                                PacketCaptureState::BackendMissing
                            }
                            "interface_unavailable" | "interface_disconnected" => {
                                PacketCaptureState::InterfaceUnavailable
                            }
                            _ => PacketCaptureState::Failed,
                        };
                        self.last_error = Some(PacketCaptureError {
                            code,
                            message,
                            remediation,
                            timestamp_ms: now_ms(),
                        });
                    }
                    CaptureWorkerMessage::Stopped => {
                        stopped = true;
                    }
                },
                Err(mpsc::TryRecvError::Empty) => break,
                Err(mpsc::TryRecvError::Disconnected) => {
                    stopped = true;
                    break;
                }
            }
        }

        if stopped {
            if let Some(handle) = self.worker_handle.take() {
                let _ = handle.join();
            }
            self.stop_flag = None;
            self.display_paused = false;
            self.pending_bpf_restart_required = false;
            if matches!(
                self.state,
                PacketCaptureState::Running | PacketCaptureState::PausedDisplay
            ) {
                self.state = PacketCaptureState::Stopped;
            }
        } else {
            self.rx = Some(rx);
        }

        if new_meta.is_empty() && !stopped {
            return None;
        }

        // Batch UI packet emissions so high packet rates never overwhelm WebView IPC
        const MAX_BATCH_EMIT: usize = 250;
        let dropped_from_ui_stream = if new_meta.len() > MAX_BATCH_EMIT {
            let excess = (new_meta.len() - MAX_BATCH_EMIT) as u64;
            let start = new_meta.len() - MAX_BATCH_EMIT;
            new_meta = new_meta.split_off(start);
            self.app_dropped += excess;
            excess
        } else {
            0
        };

        Some(PacketStreamBatch {
            packets: new_meta,
            dropped_from_ui_stream,
            total_captured: self.stats.snapshot(
                now_ms(),
                self.packets.len(),
                0,
                self.backend_dropped,
                self.app_dropped,
                self.memory_used_bytes,
                60,
            )
            .total_packets,
            retained_packets: self.packets.len(),
            memory_used_bytes: self.memory_used_bytes,
            timestamp_ms: now_ms(),
        })
    }

    fn enforce_buffer_limits(&mut self) {
        let max_packets = self.config.max_packets.max(100);
        let max_bytes = self.config.max_memory_mb.max(4) * 1024 * 1024;
        while self.packets.len() > max_packets || self.memory_used_bytes > max_bytes {
            if let Some(evicted) = self.packets.pop_front() {
                let sz = evicted.raw_bytes.len() + std::mem::size_of::<CapturedPacket>() + 128;
                self.memory_used_bytes = self.memory_used_bytes.saturating_sub(sz);
            } else {
                self.memory_used_bytes = 0;
                break;
            }
        }
    }

    pub fn get_status(&self) -> PacketCaptureStatus {
        let stats_total = self
            .stats
            .snapshot(
                now_ms(),
                self.packets.len(),
                0,
                self.backend_dropped,
                self.app_dropped,
                self.memory_used_bytes,
                60,
            )
            .total_packets;

        PacketCaptureStatus {
            state: self.state,
            capturing: matches!(
                self.state,
                PacketCaptureState::Running | PacketCaptureState::PausedDisplay
            ),
            display_paused: self.display_paused,
            active_interface: if self.config.interface_name.is_empty() {
                None
            } else {
                Some(self.config.interface_name.clone())
            },
            active_bpf_filter: self.active_bpf_filter.clone(),
            pending_bpf_restart_required: self.pending_bpf_restart_required,
            started_at_ms: self.started_at_ms,
            duration_limit_secs: self.config.duration_limit_secs,
            backend: self.backend.clone(),
            link_layer: self.link_layer.clone(),
            promiscuous: self.config.promiscuous,
            snaplen: self.config.snaplen,
            max_packets: self.config.max_packets,
            max_memory_bytes: self.config.max_memory_mb * 1024 * 1024,
            memory_used_bytes: self.memory_used_bytes,
            retained_packets: self.packets.len(),
            total_captured: stats_total,
            backend_dropped: self.backend_dropped,
            app_dropped: self.app_dropped,
            bpf_filter_supported: self.bpf_filter_supported,
            last_error: self.last_error.clone(),
            warning: self.warning.clone(),
        }
    }

    pub fn get_filtered_packets(&self, limit: Option<usize>) -> Vec<PacketMetadata> {
        let max_out = limit.unwrap_or(self.config.max_packets).clamp(1, 50_000);
        let filtered: Vec<PacketMetadata> = self
            .packets
            .iter()
            .filter(|p| matches_display_filter(&p.metadata, &self.display_filter))
            .map(|p| p.metadata.clone())
            .collect();
        if filtered.len() > max_out {
            filtered[filtered.len() - max_out..].to_vec()
        } else {
            filtered
        }
    }

    pub fn get_packet_details(&self, packet_id: u64) -> Option<PacketDetails> {
        let pkt = self.packets.iter().find(|p| p.metadata.id == packet_id)?;
        let parsed = parse_packet(
            pkt.metadata.id,
            pkt.metadata.timestamp_us,
            &pkt.metadata.interface_name,
            pkt.dlt,
            pkt.metadata.direction,
            pkt.metadata.length,
            &pkt.raw_bytes,
        );
        Some(build_packet_details(&pkt.raw_bytes, parsed))
    }

    pub fn get_statistics(&self, range_secs: Option<u64>) -> PacketStatistics {
        let displayed = self
            .packets
            .iter()
            .filter(|p| matches_display_filter(&p.metadata, &self.display_filter))
            .count();
        self.stats.snapshot(
            now_ms(),
            self.packets.len(),
            displayed,
            self.backend_dropped,
            self.app_dropped,
            self.memory_used_bytes,
            range_secs.unwrap_or(60),
        )
    }

    pub fn export_capture<F>(
        &self,
        format: &str,
        file_path: &str,
        on_progress: F,
    ) -> Result<PacketExportResult, String>
    where
        F: FnMut(PacketExportProgress),
    {
        if self.packets.is_empty() {
            return Err("No captured packets to export.".to_string());
        }
        let slice: Vec<CapturedPacket> = self.packets.iter().cloned().collect();
        export_packets_to_file(
            &slice,
            format,
            file_path,
            self.config.snaplen,
            &self.config.interface_name,
            on_progress,
        )
    }
}

impl Drop for PacketCaptureManager {
    fn drop(&mut self) {
        let _ = self.stop_capture();
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::packet_monitor::export::{encode_pcap_bytes, encode_pcapng_bytes};
    use crate::network::packet_monitor::models::{PacketDirection, PacketProtocol};
    use crate::network::packet_monitor::parser::{parse_packet, DLT_EN10MB};

    fn sample_ipv4_tcp_syn_frame() -> Vec<u8> {
        let mut buf = Vec::new();
        // Ethernet header (14B)
        buf.extend_from_slice(&[0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]); // dst MAC
        buf.extend_from_slice(&[0x11, 0x22, 0x33, 0x44, 0x55, 0x66]); // src MAC
        buf.extend_from_slice(&0x0800u16.to_be_bytes()); // IPv4
        // IPv4 header (20B)
        buf.push(0x45); // v4, ihl=5
        buf.push(0x00);
        buf.extend_from_slice(&40u16.to_be_bytes()); // total len
        buf.extend_from_slice(&0x1234u16.to_be_bytes()); // id
        buf.extend_from_slice(&0x4000u16.to_be_bytes()); // DF
        buf.push(64); // TTL
        buf.push(6); // TCP
        buf.extend_from_slice(&0u16.to_be_bytes());
        buf.extend_from_slice(&[192, 168, 1, 10]); // src
        buf.extend_from_slice(&[93, 184, 216, 34]); // dst
        // TCP header (20B)
        buf.extend_from_slice(&52341u16.to_be_bytes()); // sport
        buf.extend_from_slice(&443u16.to_be_bytes()); // dport
        buf.extend_from_slice(&1000u32.to_be_bytes()); // seq
        buf.extend_from_slice(&0u32.to_be_bytes()); // ack
        buf.push(0x50); // data offset 5 (20B)
        buf.push(0x02); // SYN
        buf.extend_from_slice(&64240u16.to_be_bytes());
        buf.extend_from_slice(&0u16.to_be_bytes());
        buf.extend_from_slice(&0u16.to_be_bytes());
        buf
    }

    fn sample_ipv6_icmpv6_frame() -> Vec<u8> {
        let mut buf = Vec::new();
        buf.extend_from_slice(&[0x00; 12]);
        buf.extend_from_slice(&0x86DDu16.to_be_bytes());
        // IPv6 header (40B)
        buf.extend_from_slice(&[0x60, 0x00, 0x00, 0x00]);
        buf.extend_from_slice(&8u16.to_be_bytes()); // payload len
        buf.push(58); // ICMPv6
        buf.push(64); // hop limit
        buf.extend_from_slice(&[0xfe, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
        buf.extend_from_slice(&[0xfe, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
        // ICMPv6 Echo Request (8B)
        buf.push(128);
        buf.push(0);
        buf.extend_from_slice(&0u16.to_be_bytes());
        buf.extend_from_slice(&42u16.to_be_bytes());
        buf.extend_from_slice(&1u16.to_be_bytes());
        buf
    }

    fn sample_arp_request_frame() -> Vec<u8> {
        let mut buf = Vec::new();
        buf.extend_from_slice(&[0xff; 6]);
        buf.extend_from_slice(&[0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
        buf.extend_from_slice(&0x0806u16.to_be_bytes());
        // ARP 28B
        buf.extend_from_slice(&1u16.to_be_bytes()); // Ethernet
        buf.extend_from_slice(&0x0800u16.to_be_bytes()); // IPv4
        buf.push(6);
        buf.push(4);
        buf.extend_from_slice(&1u16.to_be_bytes()); // request
        buf.extend_from_slice(&[0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
        buf.extend_from_slice(&[192, 168, 1, 10]);
        buf.extend_from_slice(&[0; 6]);
        buf.extend_from_slice(&[192, 168, 1, 1]);
        buf
    }

    fn sample_udp_dns_query_frame() -> Vec<u8> {
        let mut dns = Vec::new();
        dns.extend_from_slice(&0xABCDu16.to_be_bytes()); // txid
        dns.extend_from_slice(&0x0100u16.to_be_bytes()); // standard query
        dns.extend_from_slice(&1u16.to_be_bytes()); // qdcount = 1
        dns.extend_from_slice(&[0; 6]);
        // example.com
        dns.push(7);
        dns.extend_from_slice(b"example");
        dns.push(3);
        dns.extend_from_slice(b"com");
        dns.push(0);
        dns.extend_from_slice(&1u16.to_be_bytes()); // A
        dns.extend_from_slice(&1u16.to_be_bytes()); // IN

        let mut buf = Vec::new();
        buf.extend_from_slice(&[0x00; 12]);
        buf.extend_from_slice(&0x0800u16.to_be_bytes());
        let ip_total = (20 + 8 + dns.len()) as u16;
        buf.push(0x45);
        buf.push(0x00);
        buf.extend_from_slice(&ip_total.to_be_bytes());
        buf.extend_from_slice(&[0; 4]);
        buf.push(64);
        buf.push(17); // UDP
        buf.extend_from_slice(&[0; 2]);
        buf.extend_from_slice(&[192, 168, 1, 10]);
        buf.extend_from_slice(&[1, 1, 1, 1]);
        // UDP
        buf.extend_from_slice(&55123u16.to_be_bytes());
        buf.extend_from_slice(&53u16.to_be_bytes());
        buf.extend_from_slice(&((8 + dns.len()) as u16).to_be_bytes());
        buf.extend_from_slice(&[0; 2]);
        buf.extend_from_slice(&dns);
        buf
    }

    #[test]
    fn test_ipv4_tcp_and_port_hint_honesty() {
        let frame = sample_ipv4_tcp_syn_frame();
        let parsed = parse_packet(
            1,
            1_700_000_000_123_456,
            "eth0",
            DLT_EN10MB,
            PacketDirection::Outgoing,
            frame.len() as u32,
            &frame,
        );
        // Port 443 SYN has no TLS record yet -> stays TCP with port_hint, never mislabeled TLS/HTTPS
        assert_eq!(parsed.metadata.protocol, PacketProtocol::Tcp);
        assert_eq!(parsed.metadata.source_address, "192.168.1.10");
        assert_eq!(parsed.metadata.destination_address, "93.184.216.34");
        assert_eq!(parsed.metadata.source_port, Some(52341));
        assert_eq!(parsed.metadata.destination_port, Some(443));
        assert!(parsed.metadata.protocol_hint.as_deref().unwrap_or("").contains("443"));
        assert!(parsed.tcp.unwrap().flags_syn);
    }

    #[test]
    fn test_ipv6_icmpv6_arp_and_dns_parsers() {
        let v6 = sample_ipv6_icmpv6_frame();
        let p_v6 = parse_packet(2, 1_000_000, "eth0", DLT_EN10MB, PacketDirection::Incoming, v6.len() as u32, &v6);
        assert_eq!(p_v6.metadata.protocol, PacketProtocol::Icmpv6);
        assert_eq!(p_v6.metadata.address_family.as_deref(), Some("IPv6"));
        assert_eq!(p_v6.icmp.unwrap().identifier, Some(42));

        let arp = sample_arp_request_frame();
        let p_arp = parse_packet(3, 2_000_000, "eth0", DLT_EN10MB, PacketDirection::Incoming, arp.len() as u32, &arp);
        assert_eq!(p_arp.metadata.protocol, PacketProtocol::Arp);
        assert_eq!(p_arp.arp.unwrap().target_ip, "192.168.1.1");

        let dns = sample_udp_dns_query_frame();
        let p_dns = parse_packet(4, 3_000_000, "eth0", DLT_EN10MB, PacketDirection::Outgoing, dns.len() as u32, &dns);
        assert_eq!(p_dns.metadata.protocol, PacketProtocol::Dns);
        assert_eq!(p_dns.application.unwrap().dns_query_names, vec!["example.com"]);
    }

    #[test]
    fn test_truncated_and_malformed_packets_never_panic() {
        let empty = parse_packet(10, 1000, "eth0", DLT_EN10MB, PacketDirection::Unknown, 60, &[]);
        assert!(empty.metadata.malformed);

        let short_eth = parse_packet(11, 1000, "eth0", DLT_EN10MB, PacketDirection::Unknown, 60, &[1, 2, 3]);
        assert!(short_eth.metadata.malformed);

        let mut bad_ihl = vec![0u8; 14];
        bad_ihl[12] = 0x08;
        bad_ihl[13] = 0x00;
        bad_ihl.extend([0x41u8; 20]);
        let p_bad = parse_packet(12, 1000, "eth0", DLT_EN10MB, PacketDirection::Unknown, 34, &bad_ihl);
        assert!(p_bad.metadata.malformed);
    }

    #[test]
    fn test_bpf_validation_and_display_filters() {
        assert!(validate_bpf_expression("tcp port 443 and host 192.168.1.1").valid);
        assert!(validate_bpf_expression("net 10.0.0.0/8").valid);
        assert!(!validate_bpf_expression("(tcp port 80").valid);
        assert!(!validate_bpf_expression("port 99999").valid);
        assert!(!validate_bpf_expression("tcp; rm -rf /").valid);

        let frame = sample_udp_dns_query_frame();
        let parsed = parse_packet(1, 1_000_000, "eth0", DLT_EN10MB, PacketDirection::Outgoing, frame.len() as u32, &frame);
        let mut f = PacketFilter::default();
        f.protocol = Some("DNS".to_string());
        f.direction = Some("outgoing".to_string());
        assert!(matches_display_filter(&parsed.metadata, &f));
        f.direction = Some("incoming".to_string());
        assert!(!matches_display_filter(&parsed.metadata, &f));
    }

    #[test]
    fn test_statistics_and_buffer_eviction_limits() {
        let mut mgr = PacketCaptureManager::new();
        mgr.config.max_packets = 100;
        mgr.config.max_memory_mb = 4;
        let frame = sample_ipv4_tcp_syn_frame();

        for i in 0..150u64 {
            let parsed = parse_packet(i + 1, 1_700_000_000_000_000 + i * 1000, "eth0", DLT_EN10MB, PacketDirection::Outgoing, frame.len() as u32, &frame);
            mgr.stats.record(&parsed.metadata);
            let sz = frame.len() + std::mem::size_of::<CapturedPacket>() + 128;
            mgr.packets.push_back(CapturedPacket {
                metadata: parsed.metadata,
                dlt: DLT_EN10MB,
                raw_bytes: frame.clone(),
            });
            mgr.memory_used_bytes += sz;
            mgr.enforce_buffer_limits();
        }

        let stats = mgr.get_statistics(Some(60));
        assert_eq!(stats.total_packets, 150);
        assert_eq!(stats.retained_packets, 100);
        assert_eq!(stats.tcp_packets, 150);
    }

    #[test]
    fn test_pcap_and_pcapng_export_preserves_timestamps_and_lengths() {
        let frame = sample_ipv4_tcp_syn_frame();
        let ts_us = 1_700_000_123_456_789u64;
        let parsed = parse_packet(1, ts_us, "eth0", DLT_EN10MB, PacketDirection::Outgoing, 128, &frame);
        let pkt = CapturedPacket {
            metadata: parsed.metadata,
            dlt: DLT_EN10MB,
            raw_bytes: frame.clone(),
        };

        let pcap = encode_pcap_bytes(&[pkt.clone()], 2048);
        assert_eq!(&pcap[0..4], &0xA1B2C3D4u32.to_le_bytes());
        let ts_sec = u32::from_le_bytes([pcap[24], pcap[25], pcap[26], pcap[27]]);
        let ts_usec = u32::from_le_bytes([pcap[28], pcap[29], pcap[30], pcap[31]]);
        let caplen = u32::from_le_bytes([pcap[32], pcap[33], pcap[34], pcap[35]]);
        let origlen = u32::from_le_bytes([pcap[36], pcap[37], pcap[38], pcap[39]]);
        assert_eq!(ts_sec, (ts_us / 1_000_000) as u32);
        assert_eq!(ts_usec, (ts_us % 1_000_000) as u32);
        assert_eq!(caplen as usize, frame.len());
        assert_eq!(origlen, 128);

        let pcapng = encode_pcapng_bytes(&[pkt], 2048, "eth0");
        assert_eq!(&pcapng[0..4], &0x0A0D0D0Au32.to_le_bytes());
        assert_eq!(&pcapng[8..12], &0x1A2B3C4Du32.to_le_bytes());
    }

    #[test]
    fn test_lifecycle_guards_and_idle_default() {
        let mut mgr = PacketCaptureManager::new();
        assert!(!mgr.get_status().capturing);
        assert_eq!(mgr.get_status().state, PacketCaptureState::Stopped);

        // Starting with missing interface returns clean error without crashing
        let err = mgr.start_capture(PacketCaptureConfig::default(), &[]);
        assert!(err.is_err());

        // Starting on down interface refuses silently switching
        let down_iface = NetworkInterface {
            name: "eth9".to_string(),
            display_name: "eth9".to_string(),
            r#type: "ethernet".to_string(),
            ip4: None,
            ip6: None,
            mac: None,
            is_up: false,
            speed_mbps: None,
            mtu: None,
            rx_bytes_total: 0,
            tx_bytes_total: 0,
            rx_speed_bytes_sec: 0,
            tx_speed_bytes_sec: 0,
            rx_packets: None,
            tx_packets: None,
            rx_errors: None,
            tx_errors: None,
            rx_dropped: None,
            tx_dropped: None,
            packet_loss_percent: None,
            subnet_mask: None,
            ip6_prefix: None,
            gateway: None,
            dns_servers: vec![],
        };
        let cfg = PacketCaptureConfig {
            interface_name: "eth9".to_string(),
            ..PacketCaptureConfig::default()
        };
        assert!(mgr.start_capture(cfg, &[down_iface]).is_err());
        assert_eq!(mgr.get_status().state, PacketCaptureState::InterfaceUnavailable);
    }
}
