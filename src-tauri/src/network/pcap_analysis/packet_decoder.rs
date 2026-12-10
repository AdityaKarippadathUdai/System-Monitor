use super::metadata::make_canonical_conversation_id;
use super::models::{
    DnsFrameMeta, PcapByteRange, PcapChecksumStatus, PcapPacket, PcapPacketDetails,
    PcapProtocolField, PcapProtocolLayer, RawFrameRecord, StoredPcapPacket, TcpFrameMeta,
};
use crate::network::packet_monitor::models::PacketDirection;
use crate::network::packet_monitor::parser::{parse_packet, ParsedPacket};

pub fn decode_raw_frame(
    id: u64,
    frame: RawFrameRecord,
    capture_start_us: u64,
    prev_ts_us: Option<u64>,
) -> StoredPcapPacket {
    let parsed = parse_packet(
        id,
        frame.timestamp_us,
        &frame.interface_name,
        frame.dlt,
        PacketDirection::Unknown,
        frame.orig_len,
        &frame.data,
    );

    let tcp_meta = parsed.tcp.as_ref().map(|t| TcpFrameMeta {
        seq: t.sequence_number,
        ack: t.acknowledgment_number,
        window: t.window_size,
        payload_len: t.payload_length,
        syn: t.flags_syn,
        ack_flag: t.flags_ack,
        fin: t.flags_fin,
        rst: t.flags_rst,
    });

    let tcp_flags = parsed.tcp.as_ref().map(|t| {
        let mut flags = Vec::new();
        if t.flags_syn {
            flags.push("SYN");
        }
        if t.flags_ack {
            flags.push("ACK");
        }
        if t.flags_fin {
            flags.push("FIN");
        }
        if t.flags_rst {
            flags.push("RST");
        }
        if t.flags_psh {
            flags.push("PSH");
        }
        if t.flags_urg {
            flags.push("URG");
        }
        if flags.is_empty() {
            "NONE".to_string()
        } else {
            flags.join(",")
        }
    });

    let dns_extra = extract_dns_extra(&parsed, &frame.data);
    let dns_meta = parsed.application.as_ref().and_then(|app| {
        if app.protocol.eq_ignore_ascii_case("DNS") {
            let domain = app.dns_query_names.first().cloned().unwrap_or_default();
            let qtype = app
                .dns_record_types
                .first()
                .cloned()
                .unwrap_or_else(|| "A".to_string());
            Some(DnsFrameMeta {
                tx_id: app.dns_transaction_id.unwrap_or(0),
                is_response: app.dns_is_response.unwrap_or(false),
                domain,
                qtype,
                rcode: dns_extra.clone(),
            })
        } else {
            None
        }
    });

    let mut protocol_label = parsed.metadata.protocol_label.clone();
    let mut protocol_hint = parsed.metadata.protocol_hint.clone();
    let mut identification_basis = parsed.metadata.identification_basis.clone();
    let mut info = parsed.metadata.info.clone();
    let mut is_encrypted = parsed.application.as_ref().map(|a| a.encrypted);

    // Additional safe application protocol metadata detection (DHCP / QUIC header without decryption)
    if let Some(udp) = &parsed.udp {
        let payload_start = udp.header_offset + 8;
        if payload_start < frame.data.len() {
            let payload = &frame.data[payload_start..];
            if (udp.source_port == 67 || udp.source_port == 68)
                && (udp.destination_port == 67 || udp.destination_port == 68)
                && payload.len() >= 240
                && payload[236..240] == [99, 130, 83, 99]
            {
                protocol_label = "DHCP".to_string();
                protocol_hint = Some("DHCPv4 magic cookie".to_string());
                identification_basis = "dhcp_magic_cookie".to_string();
                let op = if payload[0] == 1 { "Discover/Request" } else { "Offer/Ack" };
                info = format!("DHCP {} ({} -> {})", op, parsed.metadata.source_address, parsed.metadata.destination_address);
                is_encrypted = Some(false);
            } else if (udp.source_port == 443 || udp.destination_port == 443)
                && !payload.is_empty()
                && (payload[0] & 0xC0) == 0xC0
                && payload.len() >= 5
            {
                let ver = u32::from_be_bytes([payload[1], payload[2], payload[3], payload[4]]);
                if ver == 0x0000_0001 || (ver & 0xFF00_0000) == 0xFF00_0000 {
                    protocol_label = "QUIC".to_string();
                    protocol_hint = Some("QUIC Initial/Handshake long header (encrypted)".to_string());
                    identification_basis = "quic_long_header".to_string();
                    info = format!("QUIC v0x{:08X} Protected Payload", ver);
                    is_encrypted = Some(true);
                }
            }
        }
    }

    let proto_for_flow = parsed
        .metadata
        .transport_layer
        .as_deref()
        .unwrap_or(&protocol_label);

    let conv_id = if !parsed.metadata.source_address.is_empty()
        && parsed.metadata.source_address != "Unknown"
        && !parsed.metadata.destination_address.is_empty()
        && parsed.metadata.destination_address != "Unknown"
    {
        Some(make_canonical_conversation_id(
            proto_for_flow,
            &parsed.metadata.source_address,
            parsed.metadata.source_port,
            &parsed.metadata.destination_address,
            parsed.metadata.destination_port,
        ))
    } else {
        None
    };

    let dir_str = match parsed.metadata.direction {
        PacketDirection::Incoming => "incoming",
        PacketDirection::Outgoing => "outgoing",
        PacketDirection::Unknown => "unknown",
    }
    .to_string();

    let relative_time_ms = ((frame.timestamp_us.saturating_sub(capture_start_us)) as f64) / 1000.0;
    let delta_time_us = prev_ts_us.map(|p| frame.timestamp_us.saturating_sub(p));

    let truncated = frame.truncated || parsed.metadata.truncated;

    let pkt = PcapPacket {
        id,
        timestamp_ms: parsed.metadata.timestamp_ms,
        timestamp_us: parsed.metadata.timestamp_us,
        relative_time_ms: (relative_time_ms * 1000.0).round() / 1000.0,
        delta_time_us,
        interface_id: frame.interface_id,
        interface_name: if frame.interface_name.is_empty() {
            None
        } else {
            Some(frame.interface_name)
        },
        link_layer: parsed.metadata.link_layer.clone(),
        network_layer: parsed.metadata.network_layer.clone(),
        transport_layer: parsed.metadata.transport_layer.clone(),
        protocol: parsed.metadata.protocol.as_str().to_string(),
        protocol_label,
        protocol_hint,
        identification_basis,
        address_family: parsed.metadata.address_family.clone(),
        source_address: parsed.metadata.source_address.clone(),
        destination_address: parsed.metadata.destination_address.clone(),
        source_port: parsed.metadata.source_port,
        destination_port: parsed.metadata.destination_port,
        length: parsed.metadata.length,
        captured_length: parsed.metadata.captured_length,
        tcp_flags,
        direction: dir_str,
        info,
        truncated,
        malformed: parsed.metadata.malformed,
        conversation_id: conv_id,
        dns_query_name: dns_meta.as_ref().map(|d| d.domain.clone()),
        tls_sni: parsed.application.as_ref().and_then(|a| a.tls_sni.clone()),
    };

    StoredPcapPacket {
        packet: pkt,
        dlt: frame.dlt,
        raw_bytes: frame.data,
        base_metadata: parsed.metadata,
        direction_enum: PacketDirection::Unknown,
        tcp_meta,
        dns_meta,
        is_encrypted,
    }
}

pub fn build_pcap_packet_details(
    capture_id: &str,
    stored: &StoredPcapPacket,
) -> PcapPacketDetails {
    let data = &stored.raw_bytes;
    let parsed = parse_packet(
        stored.packet.id,
        stored.packet.timestamp_us,
        stored.packet.interface_name.as_deref().unwrap_or(""),
        stored.dlt,
        stored.direction_enum,
        stored.packet.length,
        data,
    );

    let mut layers: Vec<PcapProtocolLayer> = Vec::new();
    let mut byte_ranges: Vec<PcapByteRange> = parsed
        .byte_ranges
        .iter()
        .map(|r| PcapByteRange {
            label: r.label.clone(),
            start: r.start,
            end: r.end,
            color: r.color.clone(),
        })
        .collect();

    if let Some(eth) = &parsed.ethernet {
        let start = eth.header_offset;
        let end = (start + eth.header_length).min(data.len());
        let mut fields = vec![
            PcapProtocolField {
                name: "Destination MAC".to_string(),
                value: eth.destination_mac.clone(),
                start,
                end: (start + 6).min(end),
                note: None,
            },
            PcapProtocolField {
                name: "Source MAC".to_string(),
                value: eth.source_mac.clone(),
                start: (start + 6).min(end),
                end: (start + 12).min(end),
                note: None,
            },
            PcapProtocolField {
                name: "EtherType".to_string(),
                value: format!("0x{:04X} ({})", eth.ether_type, eth.ether_type_name),
                start: (end.saturating_sub(2)).min(end),
                end,
                note: None,
            },
        ];
        if let Some(vlan) = eth.vlan_id {
            fields.push(PcapProtocolField {
                name: "802.1Q VLAN ID".to_string(),
                value: vlan.to_string(),
                start: (start + 12).min(end),
                end: (start + 16).min(end),
                note: None,
            });
        }
        layers.push(PcapProtocolLayer {
            id: "l2".to_string(),
            name: format!("Link Layer ({})", stored.packet.link_layer),
            summary: format!("{} -> {} ({})", eth.source_mac, eth.destination_mac, eth.ether_type_name),
            start,
            end,
            color: "#38bdf8".to_string(),
            fields,
        });
    } else if !data.is_empty() {
        let end = data.len().min(16);
        layers.push(PcapProtocolLayer {
            id: "l2".to_string(),
            name: format!("Link Layer ({})", stored.packet.link_layer),
            summary: format!("{} bytes link framing", end),
            start: 0,
            end,
            color: "#38bdf8".to_string(),
            fields: vec![],
        });
    }

    if let Some(arp) = &parsed.arp {
        let start = arp.header_offset;
        let end = (start + arp.header_length).min(data.len());
        layers.push(PcapProtocolLayer {
            id: "arp".to_string(),
            name: "ARP (Address Resolution Protocol)".to_string(),
            summary: format!("{}: {} ({}) -> {} ({})", arp.operation, arp.sender_ip, arp.sender_mac, arp.target_ip, arp.target_mac),
            start,
            end,
            color: "#f59e0b".to_string(),
            fields: vec![
                PcapProtocolField {
                    name: "Operation".to_string(),
                    value: format!("{} (opcode {})", arp.operation, arp.opcode),
                    start: (start + 6).min(end),
                    end: (start + 8).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Sender".to_string(),
                    value: format!("{} / {}", arp.sender_ip, arp.sender_mac),
                    start: (start + 8).min(end),
                    end: (start + 18).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Target".to_string(),
                    value: format!("{} / {}", arp.target_ip, arp.target_mac),
                    start: (start + 18).min(end),
                    end,
                    note: None,
                },
            ],
        });
    }

    let mut ipv4_valid: Option<bool> = None;
    let mut tcp_valid: Option<bool> = None;
    let mut udp_valid: Option<bool> = None;

    if let Some(ip4) = &parsed.ipv4 {
        let start = ip4.header_offset;
        let end = (start + usize::from(ip4.header_length)).min(data.len());
        if data.len() >= start + usize::from(ip4.header_length) && ip4.header_length >= 20 {
            ipv4_valid = Some(verify_ipv4_checksum(&data[start..start + usize::from(ip4.header_length)]));
        }
        layers.push(PcapProtocolLayer {
            id: "ipv4".to_string(),
            name: "Internet Protocol Version 4".to_string(),
            summary: format!("{} -> {} (TTL {}, {}, Total {}B)", ip4.source_ip, ip4.destination_ip, ip4.ttl, ip4.protocol_name, ip4.total_length),
            start,
            end,
            color: "#34d399".to_string(),
            fields: vec![
                PcapProtocolField {
                    name: "Header Length / Total Length".to_string(),
                    value: format!("{} bytes / {} bytes", ip4.header_length, ip4.total_length),
                    start,
                    end: (start + 4).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Identification & Flags".to_string(),
                    value: format!("0x{:04X} (DF={}, MF={}, Offset={})", ip4.identification, ip4.dont_fragment, ip4.more_fragments, ip4.fragment_offset),
                    start: (start + 4).min(end),
                    end: (start + 8).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "TTL & Next Protocol".to_string(),
                    value: format!("TTL {} | {} ({})", ip4.ttl, ip4.protocol_name, ip4.protocol),
                    start: (start + 8).min(end),
                    end: (start + 10).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Source IP".to_string(),
                    value: ip4.source_ip.clone(),
                    start: (start + 12).min(end),
                    end: (start + 16).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Destination IP".to_string(),
                    value: ip4.destination_ip.clone(),
                    start: (start + 16).min(end),
                    end: (start + 20).min(end),
                    note: None,
                },
            ],
        });
    }

    if let Some(ip6) = &parsed.ipv6 {
        let start = ip6.header_offset;
        let end = (start + ip6.header_length).min(data.len());
        layers.push(PcapProtocolLayer {
            id: "ipv6".to_string(),
            name: "Internet Protocol Version 6".to_string(),
            summary: format!("{} -> {} (Hop {}, {})", ip6.source_ip, ip6.destination_ip, ip6.hop_limit, ip6.next_header_name),
            start,
            end,
            color: "#34d399".to_string(),
            fields: vec![
                PcapProtocolField {
                    name: "Flow Label / Payload Length".to_string(),
                    value: format!("0x{:05X} / {} bytes", ip6.flow_label, ip6.payload_length),
                    start,
                    end: (start + 6).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Next Header & Hop Limit".to_string(),
                    value: format!("{} ({}) | Hop {}", ip6.next_header_name, ip6.next_header, ip6.hop_limit),
                    start: (start + 6).min(end),
                    end: (start + 8).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Source IP".to_string(),
                    value: ip6.source_ip.clone(),
                    start: (start + 8).min(end),
                    end: (start + 24).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Destination IP".to_string(),
                    value: ip6.destination_ip.clone(),
                    start: (start + 24).min(end),
                    end: (start + 40).min(end),
                    note: None,
                },
            ],
        });
    }

    if let Some(tcp) = &parsed.tcp {
        let start = tcp.header_offset;
        let end = (start + usize::from(tcp.header_length)).min(data.len());
        if !stored.packet.truncated {
            tcp_valid = verify_tcp_checksum(data, &parsed);
        }
        layers.push(PcapProtocolLayer {
            id: "tcp".to_string(),
            name: "Transmission Control Protocol (TCP)".to_string(),
            summary: format!(
                "{} -> {} [{}] Seq={} Ack={} Win={} Len={}",
                tcp.source_port,
                tcp.destination_port,
                stored.packet.tcp_flags.as_deref().unwrap_or(""),
                tcp.sequence_number,
                tcp.acknowledgment_number,
                tcp.window_size,
                tcp.payload_length
            ),
            start,
            end,
            color: "#a78bfa".to_string(),
            fields: vec![
                PcapProtocolField {
                    name: "Ports".to_string(),
                    value: format!("{} -> {}", tcp.source_port, tcp.destination_port),
                    start,
                    end: (start + 4).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Sequence Number".to_string(),
                    value: tcp.sequence_number.to_string(),
                    start: (start + 4).min(end),
                    end: (start + 8).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Acknowledgment Number".to_string(),
                    value: tcp.acknowledgment_number.to_string(),
                    start: (start + 8).min(end),
                    end: (start + 12).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Flags & Window".to_string(),
                    value: format!(
                        "{} | Window {} | Header {}B | Payload {}B",
                        stored.packet.tcp_flags.as_deref().unwrap_or("NONE"),
                        tcp.window_size,
                        tcp.header_length,
                        tcp.payload_length
                    ),
                    start: (start + 12).min(end),
                    end: (start + 16).min(end),
                    note: None,
                },
            ],
        });
    }

    if let Some(udp) = &parsed.udp {
        let start = udp.header_offset;
        let end = (start + 8).min(data.len());
        if !stored.packet.truncated {
            udp_valid = verify_udp_checksum(data, &parsed);
        }
        layers.push(PcapProtocolLayer {
            id: "udp".to_string(),
            name: "User Datagram Protocol (UDP)".to_string(),
            summary: format!("{} -> {} (Length {}B, Payload {}B)", udp.source_port, udp.destination_port, udp.length, udp.payload_length),
            start,
            end,
            color: "#60a5fa".to_string(),
            fields: vec![
                PcapProtocolField {
                    name: "Source Port".to_string(),
                    value: udp.source_port.to_string(),
                    start,
                    end: (start + 2).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Destination Port".to_string(),
                    value: udp.destination_port.to_string(),
                    start: (start + 2).min(end),
                    end: (start + 4).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Length & Checksum".to_string(),
                    value: format!("{} bytes | 0x{:04X}", udp.length, udp.checksum),
                    start: (start + 4).min(end),
                    end,
                    note: None,
                },
            ],
        });
    }

    if let Some(icmp) = &parsed.icmp {
        let start = icmp.header_offset;
        let end = (start + icmp.header_length).min(data.len());
        layers.push(PcapProtocolLayer {
            id: "icmp".to_string(),
            name: if icmp.is_v6 { "ICMPv6".to_string() } else { "ICMP".to_string() },
            summary: format!("{} (Type {}, Code {})", icmp.type_name, icmp.icmp_type, icmp.code),
            start,
            end,
            color: "#fbbf24".to_string(),
            fields: vec![
                PcapProtocolField {
                    name: "Type & Code".to_string(),
                    value: format!("{} ({} / code {})", icmp.type_name, icmp.icmp_type, icmp.code),
                    start,
                    end: (start + 2).min(end),
                    note: None,
                },
                PcapProtocolField {
                    name: "Checksum".to_string(),
                    value: format!("0x{:04X}", icmp.checksum),
                    start: (start + 2).min(end),
                    end: (start + 4).min(end),
                    note: None,
                },
            ],
        });
    }

    if let Some(app) = &parsed.application {
        let payload_start = byte_ranges
            .last()
            .map(|r| r.end)
            .unwrap_or(0)
            .min(data.len());
        let mut fields = vec![
            PcapProtocolField {
                name: "Protocol / Basis".to_string(),
                value: format!("{} ({})", stored.packet.protocol_label, app.identification_basis),
                start: payload_start,
                end: data.len(),
                note: if app.encrypted {
                    Some("Encrypted payload is never decrypted".to_string())
                } else {
                    None
                },
            },
        ];
        if !app.dns_query_names.is_empty() {
            fields.push(PcapProtocolField {
                name: "DNS Queries".to_string(),
                value: format!(
                    "{} ({}) TX=0x{:04X}",
                    app.dns_query_names.join(", "),
                    app.dns_record_types.join(", "),
                    app.dns_transaction_id.unwrap_or(0)
                ),
                start: payload_start,
                end: data.len(),
                note: stored.dns_meta.as_ref().and_then(|d| d.rcode.clone()),
            });
        }
        if let Some(sni) = &app.tls_sni {
            fields.push(PcapProtocolField {
                name: "TLS SNI".to_string(),
                value: sni.clone(),
                start: payload_start,
                end: data.len(),
                note: None,
            });
        }
        if let Some(host) = &app.http_host {
            fields.push(PcapProtocolField {
                name: "HTTP Host / Request".to_string(),
                value: format!(
                    "{} {} (Host: {})",
                    app.http_method.as_deref().unwrap_or(""),
                    app.http_path.as_deref().unwrap_or(""),
                    host
                ),
                start: payload_start,
                end: data.len(),
                note: Some("Credentials, cookies, and authorization headers are omitted".to_string()),
            });
        }
        if data.len() > payload_start {
            byte_ranges.push(PcapByteRange {
                label: format!("Application ({})", stored.packet.protocol_label),
                start: payload_start,
                end: data.len(),
                color: "#f472b6".to_string(),
            });
        }
        layers.push(PcapProtocolLayer {
            id: "app".to_string(),
            name: format!("Application Metadata ({})", stored.packet.protocol_label),
            summary: stored.packet.info.clone(),
            start: payload_start,
            end: data.len(),
            color: "#f472b6".to_string(),
            fields,
        });
    }

    let raw_hex = data
        .iter()
        .map(|b| format!("{:02x}", b))
        .collect::<Vec<_>>()
        .join(" ");
    let ascii_preview: String = data
        .iter()
        .map(|&b| if (0x20..=0x7E).contains(&b) { b as char } else { '.' })
        .collect();

    PcapPacketDetails {
        capture_id: capture_id.to_string(),
        packet: stored.packet.clone(),
        layers,
        byte_ranges,
        raw_hex,
        raw_bytes: data.clone(),
        ascii_preview,
        checksum_status: PcapChecksumStatus {
            ipv4_valid,
            tcp_valid,
            udp_valid,
            note: if stored.packet.truncated {
                "Packet was truncated at capture snaplen; transport checksums were not evaluated.".to_string()
            } else {
                "Checksum verification uses actual frame bytes; NIC checksum offloading on locally transmitted frames can appear invalid.".to_string()
            },
        },
        privacy_note: "Offline PCAP inspection is strictly local. TLS, QUIC, DoH, DoT, and DoQ payloads are never decrypted, and HTTP sensitive headers are excluded from parsed summaries.".to_string(),
    }
}

fn extract_dns_extra(parsed: &ParsedPacket, data: &[u8]) -> Option<String> {
    let app = parsed.application.as_ref()?;
    if !app.protocol.eq_ignore_ascii_case("DNS") {
        return None;
    }
    let payload_offset = if let Some(u) = &parsed.udp {
        u.header_offset + 8
    } else if let Some(t) = &parsed.tcp {
        t.header_offset + usize::from(t.header_length) + 2
    } else {
        return None;
    };
    if payload_offset + 4 > data.len() {
        return None;
    }
    let flags = u16::from_be_bytes([data[payload_offset + 2], data[payload_offset + 3]]);
    let is_resp = (flags & 0x8000) != 0;
    if !is_resp {
        return None;
    }
    let rcode = flags & 0x000F;
    Some(
        match rcode {
            0 => "NOERROR",
            1 => "FORMERR",
            2 => "SERVFAIL",
            3 => "NXDOMAIN",
            4 => "NOTIMP",
            5 => "REFUSED",
            other => {
                let _ = other;
                return Some(format!("RCODE{}", rcode));
            }
        }
        .to_string(),
    )
}

fn verify_ipv4_checksum(hdr: &[u8]) -> bool {
    let mut sum: u32 = 0;
    for chunk in hdr.chunks_exact(2) {
        sum += u32::from(u16::from_be_bytes([chunk[0], chunk[1]]));
    }
    while (sum >> 16) != 0 {
        sum = (sum & 0xFFFF) + (sum >> 16);
    }
    (sum as u16) == 0xFFFF
}

fn verify_tcp_checksum(data: &[u8], parsed: &ParsedPacket) -> Option<bool> {
    let tcp = parsed.tcp.as_ref()?;
    if let Some(ip4) = &parsed.ipv4 {
        let start = tcp.header_offset;
        let ip_end = (ip4.header_offset + usize::from(ip4.total_length)).min(data.len());
        if ip_end <= start {
            return None;
        }
        let seg = &data[start..ip_end];
        let src: std::net::Ipv4Addr = ip4.source_ip.parse().ok()?;
        let dst: std::net::Ipv4Addr = ip4.destination_ip.parse().ok()?;
        return Some(verify_l4_v4_checksum(&src.octets(), &dst.octets(), 6, seg));
    }
    None
}

fn verify_udp_checksum(data: &[u8], parsed: &ParsedPacket) -> Option<bool> {
    let udp = parsed.udp.as_ref()?;
    if udp.checksum == 0 {
        return Some(true);
    }
    if let Some(ip4) = &parsed.ipv4 {
        let start = udp.header_offset;
        let end = (start + usize::from(udp.length)).min(data.len());
        if end < start + 8 {
            return None;
        }
        let src: std::net::Ipv4Addr = ip4.source_ip.parse().ok()?;
        let dst: std::net::Ipv4Addr = ip4.destination_ip.parse().ok()?;
        return Some(verify_l4_v4_checksum(&src.octets(), &dst.octets(), 17, &data[start..end]));
    }
    None
}

fn verify_l4_v4_checksum(src: &[u8; 4], dst: &[u8; 4], proto: u8, payload: &[u8]) -> bool {
    let mut sum: u32 = 0;
    sum += u32::from(u16::from_be_bytes([src[0], src[1]]));
    sum += u32::from(u16::from_be_bytes([src[2], src[3]]));
    sum += u32::from(u16::from_be_bytes([dst[0], dst[1]]));
    sum += u32::from(u16::from_be_bytes([dst[2], dst[3]]));
    sum += u32::from(proto);
    sum += payload.len() as u32;
    let mut i = 0;
    while i + 1 < payload.len() {
        sum += u32::from(u16::from_be_bytes([payload[i], payload[i + 1]]));
        i += 2;
    }
    if i < payload.len() {
        sum += u32::from(payload[i]) << 8;
    }
    while (sum >> 16) != 0 {
        sum = (sum & 0xFFFF) + (sum >> 16);
    }
    (sum as u16) == 0xFFFF
}
