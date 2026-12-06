use super::models::{PacketDirection, PacketMetadata, PacketProtocol, PacketRatePoint, PacketStatistics};
use chrono::{Local, TimeZone};
use std::collections::{HashMap, VecDeque};

const MAX_RATE_BUCKETS: usize = 900; // 15 minutes @ 1s

#[derive(Default, Clone)]
struct SecondBucket {
    sec: u64,
    total_packets: u64,
    incoming_packets: u64,
    outgoing_packets: u64,
    bytes: u64,
}

pub struct PacketStatisticsTracker {
    total_packets: u64,
    incoming_packets: u64,
    outgoing_packets: u64,
    unknown_direction_packets: u64,
    total_bytes: u64,
    tcp_packets: u64,
    udp_packets: u64,
    icmp_packets: u64,
    other_packets: u64,
    protocol_breakdown: HashMap<String, u64>,
    buckets: VecDeque<SecondBucket>,
}

impl PacketStatisticsTracker {
    pub fn new() -> Self {
        Self {
            total_packets: 0,
            incoming_packets: 0,
            outgoing_packets: 0,
            unknown_direction_packets: 0,
            total_bytes: 0,
            tcp_packets: 0,
            udp_packets: 0,
            icmp_packets: 0,
            other_packets: 0,
            protocol_breakdown: HashMap::new(),
            buckets: VecDeque::with_capacity(MAX_RATE_BUCKETS),
        }
    }

    pub fn reset(&mut self) {
        self.total_packets = 0;
        self.incoming_packets = 0;
        self.outgoing_packets = 0;
        self.unknown_direction_packets = 0;
        self.total_bytes = 0;
        self.tcp_packets = 0;
        self.udp_packets = 0;
        self.icmp_packets = 0;
        self.other_packets = 0;
        self.protocol_breakdown.clear();
        self.buckets.clear();
    }

    pub fn record(&mut self, meta: &PacketMetadata) {
        self.total_packets += 1;
        self.total_bytes = self.total_bytes.saturating_add(meta.length as u64);

        match meta.direction {
            PacketDirection::Incoming => self.incoming_packets += 1,
            PacketDirection::Outgoing => self.outgoing_packets += 1,
            PacketDirection::Unknown => self.unknown_direction_packets += 1,
        }

        if meta.transport_layer.as_deref() == Some("TCP") || meta.protocol == PacketProtocol::Tcp {
            self.tcp_packets += 1;
        } else if meta.transport_layer.as_deref() == Some("UDP")
            || meta.protocol == PacketProtocol::Udp
        {
            self.udp_packets += 1;
        } else if matches!(meta.protocol, PacketProtocol::Icmp | PacketProtocol::Icmpv6) {
            self.icmp_packets += 1;
        } else {
            self.other_packets += 1;
        }

        *self
            .protocol_breakdown
            .entry(meta.protocol_label.clone())
            .or_insert(0) += 1;

        let sec = meta.timestamp_ms / 1000;
        if let Some(last) = self.buckets.back_mut() {
            if last.sec == sec {
                last.total_packets += 1;
                if meta.direction == PacketDirection::Incoming {
                    last.incoming_packets += 1;
                } else if meta.direction == PacketDirection::Outgoing {
                    last.outgoing_packets += 1;
                }
                last.bytes = last.bytes.saturating_add(meta.length as u64);
                return;
            }
        }

        self.buckets.push_back(SecondBucket {
            sec,
            total_packets: 1,
            incoming_packets: if meta.direction == PacketDirection::Incoming {
                1
            } else {
                0
            },
            outgoing_packets: if meta.direction == PacketDirection::Outgoing {
                1
            } else {
                0
            },
            bytes: meta.length as u64,
        });
        while self.buckets.len() > MAX_RATE_BUCKETS {
            self.buckets.pop_front();
        }
    }

    pub fn snapshot(
        &self,
        now_ms: u64,
        retained_packets: usize,
        displayed_packets: usize,
        backend_dropped: Option<u64>,
        app_dropped: u64,
        memory_used_bytes: usize,
        range_secs: u64,
    ) -> PacketStatistics {
        let now_sec = now_ms / 1000;
        let current_bucket = self.buckets.iter().rev().find(|b| b.sec == now_sec || b.sec + 1 == now_sec);

        let packets_per_sec = current_bucket.map(|b| b.total_packets).unwrap_or(0);
        let bytes_per_sec = current_bucket.map(|b| b.bytes).unwrap_or(0);
        let average_packet_size = if self.total_packets > 0 {
            self.total_bytes / self.total_packets
        } else {
            0
        };

        let clamped_range = range_secs.clamp(30, 900);
        let cutoff_sec = now_sec.saturating_sub(clamped_range);

        let mut by_sec: HashMap<u64, &SecondBucket> = HashMap::new();
        for b in &self.buckets {
            if b.sec >= cutoff_sec {
                by_sec.insert(b.sec, b);
            }
        }

        let mut timeline = Vec::with_capacity(clamped_range as usize + 1);
        for sec in cutoff_sec..=now_sec {
            let ts_ms = sec * 1000;
            let time_label = Local
                .timestamp_opt(sec as i64, 0)
                .single()
                .map(|dt| dt.format("%H:%M:%S").to_string())
                .unwrap_or_else(|| sec.to_string());
            if let Some(b) = by_sec.get(&sec) {
                timeline.push(PacketRatePoint {
                    timestamp_ms: ts_ms,
                    time_label,
                    packets_per_sec: b.total_packets,
                    incoming_per_sec: b.incoming_packets,
                    outgoing_per_sec: b.outgoing_packets,
                    bytes_per_sec: b.bytes,
                });
            } else {
                timeline.push(PacketRatePoint {
                    timestamp_ms: ts_ms,
                    time_label,
                    packets_per_sec: 0,
                    incoming_per_sec: 0,
                    outgoing_per_sec: 0,
                    bytes_per_sec: 0,
                });
            }
        }

        PacketStatistics {
            total_packets: self.total_packets,
            packets_per_sec,
            incoming_packets: self.incoming_packets,
            outgoing_packets: self.outgoing_packets,
            unknown_direction_packets: self.unknown_direction_packets,
            total_bytes: self.total_bytes,
            bytes_per_sec,
            average_packet_size,
            tcp_packets: self.tcp_packets,
            udp_packets: self.udp_packets,
            icmp_packets: self.icmp_packets,
            other_packets: self.other_packets,
            retained_packets,
            displayed_packets,
            backend_dropped,
            app_dropped,
            memory_used_bytes,
            protocol_breakdown: self.protocol_breakdown.clone(),
            timeline,
            timestamp_ms: now_ms,
        }
    }
}
