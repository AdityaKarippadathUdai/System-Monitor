use super::models::{
    ApplicationMetadataInfo, ArpHeaderInfo, EthernetHeaderInfo, IcmpHeaderInfo, Ipv4HeaderInfo,
    Ipv6HeaderInfo, PacketByteRange, PacketDetails, PacketDirection, PacketMetadata,
    PacketProtocol, TcpHeaderInfo, UdpHeaderInfo,
};
use std::net::{Ipv4Addr, Ipv6Addr};

pub const DLT_NULL: u32 = 0;
pub const DLT_EN10MB: u32 = 1;
pub const DLT_RAW: u32 = 12;
pub const DLT_RAW_ALT: u32 = 101;
pub const DLT_LOOP: u32 = 108;
pub const DLT_LINUX_SLL: u32 = 113;
pub const DLT_LINUX_SLL2: u32 = 276;

pub struct ParsedPacket {
    pub metadata: PacketMetadata,
    pub ethernet: Option<EthernetHeaderInfo>,
    pub arp: Option<ArpHeaderInfo>,
    pub ipv4: Option<Ipv4HeaderInfo>,
    pub ipv6: Option<Ipv6HeaderInfo>,
    pub tcp: Option<TcpHeaderInfo>,
    pub udp: Option<UdpHeaderInfo>,
    pub icmp: Option<IcmpHeaderInfo>,
    pub application: Option<ApplicationMetadataInfo>,
    pub byte_ranges: Vec<PacketByteRange>,
}

pub fn parse_packet(
    id: u64,
    timestamp_us: u64,
    interface_name: &str,
    dlt: u32,
    direction_hint: PacketDirection,
    original_length: u32,
    data: &[u8],
) -> ParsedPacket {
    let timestamp_ms = timestamp_us / 1000;
    let captured_length = data.len() as u32;
    let truncated = captured_length < original_length;

    let mut parsed = ParsedPacket {
        metadata: PacketMetadata {
            id,
            timestamp_ms,
            timestamp_us,
            interface_name: interface_name.to_string(),
            link_layer: link_layer_name(dlt).to_string(),
            network_layer: None,
            transport_layer: None,
            protocol: PacketProtocol::Other,
            protocol_label: "OTHER".to_string(),
            protocol_hint: None,
            identification_basis: "link_layer".to_string(),
            address_family: None,
            source_address: "Unknown".to_string(),
            destination_address: "Unknown".to_string(),
            source_port: None,
            destination_port: None,
            length: original_length,
            captured_length,
            direction: direction_hint,
            info: format!("Frame {} bytes", original_length),
            truncated,
            malformed: false,
        },
        ethernet: None,
        arp: None,
        ipv4: None,
        ipv6: None,
        tcp: None,
        udp: None,
        icmp: None,
        application: None,
        byte_ranges: Vec::new(),
    };

    if data.is_empty() {
        parsed.metadata.malformed = true;
        parsed.metadata.info = "Empty packet payload".to_string();
        return parsed;
    }

    let (ether_type, l3_offset, dir_from_sll) = match dlt {
        DLT_EN10MB => parse_ethernet(data, &mut parsed),
        DLT_LINUX_SLL => parse_linux_sll(data, &mut parsed),
        DLT_LINUX_SLL2 => parse_linux_sll2(data, &mut parsed),
        DLT_NULL | DLT_LOOP => parse_loopback(data, &mut parsed),
        DLT_RAW | DLT_RAW_ALT => {
            let ver = data[0] >> 4;
            let et = match ver {
                4 => Some(0x0800),
                6 => Some(0x86DD),
                _ => None,
            };
            (et, 0usize, None)
        }
        _ => {
            // Heuristic fallback only for Ethernet/Raw IP
            if data.len() >= 14 && (data[12] == 0x08 && (data[13] == 0x00 || data[13] == 0x06))
                || (data.len() >= 14 && data[12] == 0x86 && data[13] == 0xDD)
            {
                parse_ethernet(data, &mut parsed)
            } else {
                let ver = data[0] >> 4;
                let et = match ver {
                    4 => Some(0x0800),
                    6 => Some(0x86DD),
                    _ => None,
                };
                (et, 0usize, None)
            }
        }
    };

    if parsed.metadata.direction == PacketDirection::Unknown {
        if let Some(d) = dir_from_sll {
            parsed.metadata.direction = d;
        }
    }

    let Some(et) = ether_type else {
        if parsed.metadata.malformed {
            parsed.metadata.info = format!("Malformed or truncated {} frame", parsed.metadata.link_layer);
        }
        return parsed;
    };

    if l3_offset >= data.len() {
        parsed.metadata.malformed = true;
        parsed.metadata.info = "Truncated after link header".to_string();
        return parsed;
    }

    match et {
        0x0806 => {
            parse_arp(data, l3_offset, &mut parsed);
        }
        0x0800 => {
            if let Some((proto, l4_offset, total_end)) = parse_ipv4(data, l3_offset, &mut parsed) {
                parse_transport_and_app(data, l4_offset, total_end, proto, false, &mut parsed);
            }
        }
        0x86DD => {
            if let Some((next_hdr, l4_offset, total_end)) = parse_ipv6(data, l3_offset, &mut parsed)
            {
                parse_transport_and_app(data, l4_offset, total_end, next_hdr, true, &mut parsed);
            }
        }
        other_et => {
            parsed.metadata.network_layer = Some(format!("EtherType 0x{:04X}", other_et));
            parsed.metadata.protocol = PacketProtocol::Other;
            parsed.metadata.protocol_label = ether_type_name(other_et);
            parsed.metadata.info = format!("{} frame ({} bytes)", ether_type_name(other_et), original_length);
        }
    }

    parsed
}

pub fn build_packet_details(
    raw_bytes: &[u8],
    parsed: ParsedPacket,
) -> PacketDetails {
    let raw_hex = raw_bytes
        .iter()
        .map(|b| format!("{:02x}", b))
        .collect::<Vec<_>>()
        .join(" ");

    PacketDetails {
        metadata: parsed.metadata,
        ethernet: parsed.ethernet,
        arp: parsed.arp,
        ipv4: parsed.ipv4,
        ipv6: parsed.ipv6,
        tcp: parsed.tcp,
        udp: parsed.udp,
        icmp: parsed.icmp,
        application: parsed.application,
        byte_ranges: parsed.byte_ranges,
        raw_hex,
        raw_bytes: raw_bytes.to_vec(),
        privacy_note: "Encrypted TLS payloads are never decrypted. HTTP cookies, authorization headers, and credentials are never extracted or retained.".to_string(),
    }
}

fn link_layer_name(dlt: u32) -> &'static str {
    match dlt {
        DLT_EN10MB => "Ethernet",
        DLT_LINUX_SLL => "Linux SLL",
        DLT_LINUX_SLL2 => "Linux SLL2",
        DLT_NULL | DLT_LOOP => "Loopback",
        DLT_RAW | DLT_RAW_ALT => "Raw IP",
        _ => "Unknown Link",
    }
}

fn parse_ethernet(
    data: &[u8],
    parsed: &mut ParsedPacket,
) -> (Option<u16>, usize, Option<PacketDirection>) {
    if data.len() < 14 {
        parsed.metadata.malformed = true;
        return (None, 0, None);
    }

    let dst_mac = format_mac(&data[0..6]);
    let src_mac = format_mac(&data[6..12]);
    let mut ether_type = u16::from_be_bytes([data[12], data[13]]);
    let mut offset = 14usize;
    let mut vlan_id = None;

    // 802.1Q or 802.1ad VLAN tag(s)
    let mut vlan_hops = 0;
    while (ether_type == 0x8100 || ether_type == 0x88A8) && vlan_hops < 2 {
        if data.len() < offset + 4 {
            parsed.metadata.malformed = true;
            break;
        }
        let tci = u16::from_be_bytes([data[offset], data[offset + 1]]);
        vlan_id = Some(tci & 0x0FFF);
        ether_type = u16::from_be_bytes([data[offset + 2], data[offset + 3]]);
        offset += 4;
        vlan_hops += 1;
    }

    parsed.metadata.protocol = PacketProtocol::Ethernet;
    parsed.metadata.protocol_label = "ETHERNET".to_string();
    parsed.metadata.source_address = src_mac.clone();
    parsed.metadata.destination_address = dst_mac.clone();

    parsed.ethernet = Some(EthernetHeaderInfo {
        source_mac: src_mac,
        destination_mac: dst_mac,
        ether_type,
        ether_type_name: ether_type_name(ether_type),
        vlan_id,
        header_offset: 0,
        header_length: offset,
    });
    parsed.byte_ranges.push(PacketByteRange {
        label: "Ethernet II".to_string(),
        start: 0,
        end: offset,
        color: "#06b6d4".to_string(),
    });

    (Some(ether_type), offset, None)
}

fn parse_linux_sll(
    data: &[u8],
    parsed: &mut ParsedPacket,
) -> (Option<u16>, usize, Option<PacketDirection>) {
    if data.len() < 16 {
        parsed.metadata.malformed = true;
        return (None, 0, None);
    }
    let pkt_type = u16::from_be_bytes([data[0], data[1]]);
    let dir = match pkt_type {
        4 => Some(PacketDirection::Outgoing),
        0..=3 => Some(PacketDirection::Incoming),
        _ => None,
    };
    let proto = u16::from_be_bytes([data[14], data[15]]);
    parsed.byte_ranges.push(PacketByteRange {
        label: "Linux SLL".to_string(),
        start: 0,
        end: 16,
        color: "#06b6d4".to_string(),
    });
    (Some(proto), 16, dir)
}

fn parse_linux_sll2(
    data: &[u8],
    parsed: &mut ParsedPacket,
) -> (Option<u16>, usize, Option<PacketDirection>) {
    if data.len() < 20 {
        parsed.metadata.malformed = true;
        return (None, 0, None);
    }
    let proto = u16::from_be_bytes([data[0], data[1]]);
    let pkt_type = data[10];
    let dir = match pkt_type {
        4 => Some(PacketDirection::Outgoing),
        0..=3 => Some(PacketDirection::Incoming),
        _ => None,
    };
    parsed.byte_ranges.push(PacketByteRange {
        label: "Linux SLL2".to_string(),
        start: 0,
        end: 20,
        color: "#06b6d4".to_string(),
    });
    (Some(proto), 20, dir)
}

fn parse_loopback(
    data: &[u8],
    parsed: &mut ParsedPacket,
) -> (Option<u16>, usize, Option<PacketDirection>) {
    if data.len() < 4 {
        parsed.metadata.malformed = true;
        return (None, 0, None);
    }
    let le = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
    let be = u32::from_be_bytes([data[0], data[1], data[2], data[3]]);
    let family = if le <= 64 { le } else { be };
    let et = match family {
        2 => Some(0x0800),
        10 | 24 | 28 | 30 => Some(0x86DD),
        _ => None,
    };
    parsed.byte_ranges.push(PacketByteRange {
        label: "Loopback".to_string(),
        start: 0,
        end: 4,
        color: "#06b6d4".to_string(),
    });
    (et, 4, None)
}

fn parse_arp(data: &[u8], offset: usize, parsed: &mut ParsedPacket) {
    if data.len() < offset + 28 {
        parsed.metadata.network_layer = Some("ARP".to_string());
        parsed.metadata.protocol = PacketProtocol::Arp;
        parsed.metadata.protocol_label = "ARP".to_string();
        parsed.metadata.malformed = true;
        parsed.metadata.info = "Truncated ARP packet".to_string();
        return;
    }

    let hw_type = u16::from_be_bytes([data[offset], data[offset + 1]]);
    let proto_type = u16::from_be_bytes([data[offset + 2], data[offset + 3]]);
    let hlen = data[offset + 4] as usize;
    let plen = data[offset + 5] as usize;
    let opcode = u16::from_be_bytes([data[offset + 6], data[offset + 7]]);

    if hlen != 6 || plen != 4 || data.len() < offset + 8 + hlen * 2 + plen * 2 {
        parsed.metadata.network_layer = Some("ARP".to_string());
        parsed.metadata.protocol = PacketProtocol::Arp;
        parsed.metadata.protocol_label = "ARP".to_string();
        parsed.metadata.info = format!("ARP opcode {} (hlen={}, plen={})", opcode, hlen, plen);
        return;
    }

    let s_mac = format_mac(&data[offset + 8..offset + 14]);
    let s_ip = Ipv4Addr::new(
        data[offset + 14],
        data[offset + 15],
        data[offset + 16],
        data[offset + 17],
    )
    .to_string();
    let t_mac = format_mac(&data[offset + 18..offset + 24]);
    let t_ip = Ipv4Addr::new(
        data[offset + 24],
        data[offset + 25],
        data[offset + 26],
        data[offset + 27],
    )
    .to_string();

    let op_name = match opcode {
        1 => "Request",
        2 => "Reply",
        3 => "RARP Request",
        4 => "RARP Reply",
        _ => "Other",
    };

    parsed.metadata.network_layer = Some("ARP".to_string());
    parsed.metadata.protocol = PacketProtocol::Arp;
    parsed.metadata.protocol_label = "ARP".to_string();
    parsed.metadata.identification_basis = "header_parsed".to_string();
    parsed.metadata.source_address = s_ip.clone();
    parsed.metadata.destination_address = t_ip.clone();
    parsed.metadata.info = if opcode == 1 {
        format!("Who has {}? Tell {}", t_ip, s_ip)
    } else if opcode == 2 {
        format!("{} is at {}", s_ip, s_mac)
    } else {
        format!("ARP {} ({} -> {})", op_name, s_ip, t_ip)
    };

    parsed.arp = Some(ArpHeaderInfo {
        hardware_type: hw_type,
        protocol_type: proto_type,
        opcode,
        operation: op_name.to_string(),
        sender_mac: s_mac,
        sender_ip: s_ip,
        target_mac: t_mac,
        target_ip: t_ip,
        header_offset: offset,
        header_length: 28,
    });
    parsed.byte_ranges.push(PacketByteRange {
        label: "ARP".to_string(),
        start: offset,
        end: offset + 28,
        color: "#f59e0b".to_string(),
    });
}

fn parse_ipv4(
    data: &[u8],
    offset: usize,
    parsed: &mut ParsedPacket,
) -> Option<(u8, usize, usize)> {
    parsed.metadata.network_layer = Some("IPv4".to_string());
    parsed.metadata.address_family = Some("IPv4".to_string());

    if data.len() < offset + 20 {
        parsed.metadata.malformed = true;
        parsed.metadata.protocol = PacketProtocol::Ipv4;
        parsed.metadata.protocol_label = "IPv4".to_string();
        parsed.metadata.info = "Truncated IPv4 header".to_string();
        return None;
    }

    let version = data[offset] >> 4;
    let ihl = ((data[offset] & 0x0F) as usize) * 4;
    if version != 4 || ihl < 20 || data.len() < offset + ihl {
        parsed.metadata.malformed = true;
        parsed.metadata.protocol = PacketProtocol::Ipv4;
        parsed.metadata.protocol_label = "IPv4".to_string();
        parsed.metadata.info = "Malformed IPv4 header length".to_string();
        return None;
    }

    let total_length = u16::from_be_bytes([data[offset + 2], data[offset + 3]]);
    let identification = u16::from_be_bytes([data[offset + 4], data[offset + 5]]);
    let flags_frag = u16::from_be_bytes([data[offset + 6], data[offset + 7]]);
    let dont_fragment = (flags_frag & 0x4000) != 0;
    let more_fragments = (flags_frag & 0x2000) != 0;
    let fragment_offset = (flags_frag & 0x1FFF) * 8;
    let ttl = data[offset + 8];
    let proto = data[offset + 9];

    let src_ip = Ipv4Addr::new(
        data[offset + 12],
        data[offset + 13],
        data[offset + 14],
        data[offset + 15],
    )
    .to_string();
    let dst_ip = Ipv4Addr::new(
        data[offset + 16],
        data[offset + 17],
        data[offset + 18],
        data[offset + 19],
    )
    .to_string();

    parsed.metadata.source_address = src_ip.clone();
    parsed.metadata.destination_address = dst_ip.clone();
    parsed.metadata.protocol = PacketProtocol::Ipv4;
    parsed.metadata.protocol_label = ip_proto_name(proto);
    parsed.metadata.identification_basis = "header_parsed".to_string();

    let end_limit = if total_length as usize >= ihl {
        (offset + total_length as usize).min(data.len())
    } else {
        data.len()
    };

    parsed.ipv4 = Some(Ipv4HeaderInfo {
        source_ip: src_ip,
        destination_ip: dst_ip,
        header_length: ihl as u8,
        ttl,
        protocol: proto,
        protocol_name: ip_proto_name(proto),
        total_length,
        identification,
        dont_fragment,
        more_fragments,
        fragment_offset,
        header_offset: offset,
    });
    parsed.byte_ranges.push(PacketByteRange {
        label: "IPv4".to_string(),
        start: offset,
        end: offset + ihl,
        color: "#3b82f6".to_string(),
    });

    if fragment_offset > 0 {
        parsed.metadata.info = format!(
            "IPv4 fragment offset={} proto={}",
            fragment_offset,
            ip_proto_name(proto)
        );
        return None;
    }

    Some((proto, offset + ihl, end_limit))
}

fn parse_ipv6(
    data: &[u8],
    offset: usize,
    parsed: &mut ParsedPacket,
) -> Option<(u8, usize, usize)> {
    parsed.metadata.network_layer = Some("IPv6".to_string());
    parsed.metadata.address_family = Some("IPv6".to_string());

    if data.len() < offset + 40 {
        parsed.metadata.malformed = true;
        parsed.metadata.protocol = PacketProtocol::Ipv6;
        parsed.metadata.protocol_label = "IPv6".to_string();
        parsed.metadata.info = "Truncated IPv6 header".to_string();
        return None;
    }

    let version = data[offset] >> 4;
    if version != 6 {
        parsed.metadata.malformed = true;
        parsed.metadata.protocol = PacketProtocol::Ipv6;
        parsed.metadata.protocol_label = "IPv6".to_string();
        parsed.metadata.info = "Invalid IPv6 version".to_string();
        return None;
    }

    let traffic_class = ((data[offset] & 0x0F) << 4) | (data[offset + 1] >> 4);
    let flow_label = ((data[offset + 1] as u32 & 0x0F) << 16)
        | ((data[offset + 2] as u32) << 8)
        | (data[offset + 3] as u32);
    let payload_length = u16::from_be_bytes([data[offset + 4], data[offset + 5]]);
    let mut next_hdr = data[offset + 6];
    let hop_limit = data[offset + 7];

    let mut src_octets = [0u8; 16];
    let mut dst_octets = [0u8; 16];
    src_octets.copy_from_slice(&data[offset + 8..offset + 24]);
    dst_octets.copy_from_slice(&data[offset + 24..offset + 40]);

    let src_ip = Ipv6Addr::from(src_octets).to_string();
    let dst_ip = Ipv6Addr::from(dst_octets).to_string();

    let mut cursor = offset + 40;
    let mut ext_headers = Vec::new();
    let total_end = (offset + 40 + payload_length as usize).min(data.len());

    // Safely walk known IPv6 extension headers with hop limit
    let mut ext_count = 0;
    while matches!(next_hdr, 0 | 43 | 44 | 60) && ext_count < 8 {
        if next_hdr == 44 {
            // Fragment header is fixed 8 bytes
            if cursor + 8 > total_end {
                parsed.metadata.malformed = true;
                break;
            }
            ext_headers.push("Fragment".to_string());
            next_hdr = data[cursor];
            let frag_off = u16::from_be_bytes([data[cursor + 2], data[cursor + 3]]) & 0xFFF8;
            cursor += 8;
            ext_count += 1;
            if frag_off > 0 {
                break;
            }
        } else {
            if cursor + 2 > total_end {
                parsed.metadata.malformed = true;
                break;
            }
            let hdr_name = match next_hdr {
                0 => "Hop-by-Hop",
                43 => "Routing",
                60 => "Destination Options",
                _ => "Extension",
            };
            let next_next = data[cursor];
            let ext_len = ((data[cursor + 1] as usize) + 1) * 8;
            if cursor + ext_len > total_end {
                parsed.metadata.malformed = true;
                break;
            }
            ext_headers.push(hdr_name.to_string());
            next_hdr = next_next;
            cursor += ext_len;
            ext_count += 1;
        }
    }

    parsed.metadata.source_address = src_ip.clone();
    parsed.metadata.destination_address = dst_ip.clone();
    parsed.metadata.protocol = PacketProtocol::Ipv6;
    parsed.metadata.protocol_label = ip_proto_name(next_hdr);
    parsed.metadata.identification_basis = "header_parsed".to_string();

    parsed.ipv6 = Some(Ipv6HeaderInfo {
        source_ip: src_ip,
        destination_ip: dst_ip,
        hop_limit,
        traffic_class,
        flow_label,
        next_header: next_hdr,
        next_header_name: ip_proto_name(next_hdr),
        payload_length,
        extension_headers: ext_headers,
        header_offset: offset,
        header_length: cursor - offset,
    });
    parsed.byte_ranges.push(PacketByteRange {
        label: "IPv6".to_string(),
        start: offset,
        end: cursor,
        color: "#6366f1".to_string(),
    });

    Some((next_hdr, cursor, total_end))
}

fn parse_transport_and_app(
    data: &[u8],
    offset: usize,
    total_end: usize,
    proto: u8,
    is_v6: bool,
    parsed: &mut ParsedPacket,
) {
    match proto {
        6 => parse_tcp(data, offset, total_end, parsed),
        17 => parse_udp(data, offset, total_end, parsed),
        1 => parse_icmp(data, offset, total_end, false, parsed),
        58 => parse_icmp(data, offset, total_end, true, parsed),
        other => {
            parsed.metadata.transport_layer = Some(ip_proto_name(other));
            parsed.metadata.protocol = PacketProtocol::Other;
            parsed.metadata.protocol_label = ip_proto_name(other);
            parsed.metadata.info = format!(
                "{} protocol {} ({} bytes)",
                if is_v6 { "IPv6" } else { "IPv4" },
                ip_proto_name(other),
                parsed.metadata.length
            );
        }
    }
}

fn parse_tcp(data: &[u8], offset: usize, total_end: usize, parsed: &mut ParsedPacket) {
    parsed.metadata.transport_layer = Some("TCP".to_string());
    parsed.metadata.protocol = PacketProtocol::Tcp;
    parsed.metadata.protocol_label = "TCP".to_string();

    if offset + 20 > data.len() {
        parsed.metadata.malformed = true;
        parsed.metadata.info = "Truncated TCP header".to_string();
        return;
    }

    let sport = u16::from_be_bytes([data[offset], data[offset + 1]]);
    let dport = u16::from_be_bytes([data[offset + 2], data[offset + 3]]);
    let seq = u32::from_be_bytes([
        data[offset + 4],
        data[offset + 5],
        data[offset + 6],
        data[offset + 7],
    ]);
    let ack = u32::from_be_bytes([
        data[offset + 8],
        data[offset + 9],
        data[offset + 10],
        data[offset + 11],
    ]);
    let hdr_len = ((data[offset + 12] >> 4) as usize) * 4;
    if hdr_len < 20 || offset + hdr_len > data.len() {
        parsed.metadata.malformed = true;
        parsed.metadata.source_port = Some(sport);
        parsed.metadata.destination_port = Some(dport);
        parsed.metadata.info = format!("{} -> {} [Malformed TCP hdr={}]", sport, dport, hdr_len);
        return;
    }

    let flags = data[offset + 13];
    let fin = (flags & 0x01) != 0;
    let syn = (flags & 0x02) != 0;
    let rst = (flags & 0x04) != 0;
    let psh = (flags & 0x08) != 0;
    let ack_f = (flags & 0x10) != 0;
    let urg = (flags & 0x20) != 0;
    let window = u16::from_be_bytes([data[offset + 14], data[offset + 15]]);

    let payload_start = offset + hdr_len;
    let payload_end = total_end.max(payload_start).min(data.len());
    let payload = &data[payload_start..payload_end];

    let mut flag_names = Vec::new();
    if syn {
        flag_names.push("SYN");
    }
    if ack_f {
        flag_names.push("ACK");
    }
    if psh {
        flag_names.push("PSH");
    }
    if fin {
        flag_names.push("FIN");
    }
    if rst {
        flag_names.push("RST");
    }
    if urg {
        flag_names.push("URG");
    }

    parsed.metadata.source_port = Some(sport);
    parsed.metadata.destination_port = Some(dport);
    parsed.tcp = Some(TcpHeaderInfo {
        source_port: sport,
        destination_port: dport,
        sequence_number: seq,
        acknowledgment_number: ack,
        header_length: hdr_len as u8,
        window_size: window,
        flags_syn: syn,
        flags_ack: ack_f,
        flags_fin: fin,
        flags_rst: rst,
        flags_psh: psh,
        flags_urg: urg,
        payload_length: payload.len(),
        header_offset: offset,
    });
    parsed.byte_ranges.push(PacketByteRange {
        label: "TCP".to_string(),
        start: offset,
        end: payload_start,
        color: "#10b981".to_string(),
    });

    if !payload.is_empty() {
        parsed.byte_ranges.push(PacketByteRange {
            label: "Payload".to_string(),
            start: payload_start,
            end: payload_end,
            color: "#64748b".to_string(),
        });
    }

    // Application inspection strictly from observable payload evidence
    if !payload.is_empty() {
        if let Some(app) = inspect_tcp_application(sport, dport, payload) {
            if app.protocol == "TLS" {
                parsed.metadata.protocol = PacketProtocol::Tls;
                parsed.metadata.protocol_label = "TLS".to_string();
                parsed.metadata.identification_basis = app.identification_basis.clone();
                let sni_part = app
                    .tls_sni
                    .as_ref()
                    .map(|s| format!(" SNI={}", s))
                    .unwrap_or_default();
                let hs_part = app.tls_handshake_type.as_deref().unwrap_or(
                    app.tls_record_type.as_deref().unwrap_or("Record"),
                );
                parsed.metadata.info = format!(
                    "{} -> {} {} {} ({} B){}",
                    sport,
                    dport,
                    app.tls_version.as_deref().unwrap_or("TLS"),
                    hs_part,
                    payload.len(),
                    sni_part
                );
            } else if app.protocol == "HTTP" {
                parsed.metadata.protocol = PacketProtocol::Http;
                parsed.metadata.protocol_label = "HTTP".to_string();
                parsed.metadata.identification_basis = app.identification_basis.clone();
                if let (Some(method), Some(path)) = (&app.http_method, &app.http_path) {
                    parsed.metadata.info = format!("HTTP {} {} ({} -> {})", method, path, sport, dport);
                } else if let Some(code) = app.http_status_code {
                    parsed.metadata.info = format!("HTTP Response {} ({} -> {})", code, sport, dport);
                }
            } else if app.protocol == "DNS" {
                parsed.metadata.protocol = PacketProtocol::Dns;
                parsed.metadata.protocol_label = "DNS".to_string();
                parsed.metadata.identification_basis = app.identification_basis.clone();
                let q = app
                    .dns_query_names
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "query".to_string());
                parsed.metadata.info = format!("DNS/TCP {} ({} -> {})", q, sport, dport);
            }
            parsed.application = Some(app);
            return;
        }
    }

    if let Some(hint) = well_known_port_hint(sport, dport, false) {
        parsed.metadata.protocol_hint = Some(hint.to_string());
    }

    let flag_str = if flag_names.is_empty() {
        "NONE".to_string()
    } else {
        flag_names.join(",")
    };
    parsed.metadata.info = format!(
        "{} -> {} [{}] Seq={} Len={}",
        sport,
        dport,
        flag_str,
        seq,
        payload.len()
    );
}

fn parse_udp(data: &[u8], offset: usize, total_end: usize, parsed: &mut ParsedPacket) {
    parsed.metadata.transport_layer = Some("UDP".to_string());
    parsed.metadata.protocol = PacketProtocol::Udp;
    parsed.metadata.protocol_label = "UDP".to_string();

    if offset + 8 > data.len() {
        parsed.metadata.malformed = true;
        parsed.metadata.info = "Truncated UDP header".to_string();
        return;
    }

    let sport = u16::from_be_bytes([data[offset], data[offset + 1]]);
    let dport = u16::from_be_bytes([data[offset + 2], data[offset + 3]]);
    let udp_len = u16::from_be_bytes([data[offset + 4], data[offset + 5]]);
    let checksum = u16::from_be_bytes([data[offset + 6], data[offset + 7]]);

    let payload_start = offset + 8;
    let payload_end = if udp_len >= 8 {
        (offset + udp_len as usize).min(total_end).min(data.len())
    } else {
        total_end.min(data.len())
    };
    let payload = if payload_end >= payload_start {
        &data[payload_start..payload_end]
    } else {
        &[][..]
    };

    parsed.metadata.source_port = Some(sport);
    parsed.metadata.destination_port = Some(dport);
    parsed.udp = Some(UdpHeaderInfo {
        source_port: sport,
        destination_port: dport,
        length: udp_len,
        checksum,
        payload_length: payload.len(),
        header_offset: offset,
    });
    parsed.byte_ranges.push(PacketByteRange {
        label: "UDP".to_string(),
        start: offset,
        end: payload_start,
        color: "#0ea5e9".to_string(),
    });
    if !payload.is_empty() {
        parsed.byte_ranges.push(PacketByteRange {
            label: "Payload".to_string(),
            start: payload_start,
            end: payload_end,
            color: "#64748b".to_string(),
        });
    }

    if (sport == 53 || dport == 53 || sport == 5353 || dport == 5353) && payload.len() >= 12 {
        if let Some(dns_app) = parse_dns_metadata(payload) {
            parsed.metadata.protocol = PacketProtocol::Dns;
            parsed.metadata.protocol_label = if sport == 5353 || dport == 5353 {
                "mDNS".to_string()
            } else {
                "DNS".to_string()
            };
            parsed.metadata.identification_basis = dns_app.identification_basis.clone();
            let q = dns_app
                .dns_query_names
                .first()
                .cloned()
                .unwrap_or_else(|| "message".to_string());
            let qtype = dns_app
                .dns_record_types
                .first()
                .cloned()
                .unwrap_or_default();
            let kind = if dns_app.dns_is_response == Some(true) {
                "Response"
            } else {
                "Query"
            };
            parsed.metadata.info = format!("{} {} {} {}", parsed.metadata.protocol_label, kind, qtype, q).trim().to_string();
            parsed.application = Some(dns_app);
            return;
        }
    }

    if let Some(hint) = well_known_port_hint(sport, dport, true) {
        parsed.metadata.protocol_hint = Some(hint.to_string());
    }

    parsed.metadata.info = format!("{} -> {} Len={}", sport, dport, payload.len());
}

fn parse_icmp(
    data: &[u8],
    offset: usize,
    total_end: usize,
    is_v6: bool,
    parsed: &mut ParsedPacket,
) {
    parsed.metadata.transport_layer = Some(if is_v6 { "ICMPv6" } else { "ICMP" }.to_string());
    parsed.metadata.protocol = if is_v6 {
        PacketProtocol::Icmpv6
    } else {
        PacketProtocol::Icmp
    };
    parsed.metadata.protocol_label = if is_v6 {
        "ICMPv6".to_string()
    } else {
        "ICMP".to_string()
    };

    if offset + 4 > data.len() {
        parsed.metadata.malformed = true;
        parsed.metadata.info = "Truncated ICMP header".to_string();
        return;
    }

    let icmp_type = data[offset];
    let code = data[offset + 1];
    let checksum = u16::from_be_bytes([data[offset + 2], data[offset + 3]]);
    let hdr_len = if offset + 8 <= total_end.min(data.len()) {
        8
    } else {
        4
    };
    let (identifier, sequence) = if hdr_len == 8
        && ((!is_v6 && (icmp_type == 0 || icmp_type == 8))
            || (is_v6 && (icmp_type == 128 || icmp_type == 129)))
    {
        (
            Some(u16::from_be_bytes([data[offset + 4], data[offset + 5]])),
            Some(u16::from_be_bytes([data[offset + 6], data[offset + 7]])),
        )
    } else {
        (None, None)
    };

    let type_name = icmp_type_name(is_v6, icmp_type);
    parsed.metadata.info = if let (Some(id), Some(seq)) = (identifier, sequence) {
        format!("{} id={} seq={}", type_name, id, seq)
    } else {
        format!("{} (type={}, code={})", type_name, icmp_type, code)
    };

    parsed.icmp = Some(IcmpHeaderInfo {
        is_v6,
        icmp_type,
        code,
        type_name: type_name.to_string(),
        checksum,
        identifier,
        sequence,
        header_offset: offset,
        header_length: hdr_len,
    });
    parsed.byte_ranges.push(PacketByteRange {
        label: if is_v6 { "ICMPv6" } else { "ICMP" }.to_string(),
        start: offset,
        end: offset + hdr_len,
        color: "#ec4899".to_string(),
    });
}

fn inspect_tcp_application(sport: u16, dport: u16, payload: &[u8]) -> Option<ApplicationMetadataInfo> {
    if let Some(tls) = parse_tls_record_metadata(payload) {
        return Some(tls);
    }
    if let Some(http) = parse_http_plaintext_metadata(payload) {
        return Some(http);
    }
    if (sport == 53 || dport == 53) && payload.len() >= 14 {
        let tcp_dns_len = u16::from_be_bytes([payload[0], payload[1]]) as usize;
        if tcp_dns_len >= 12 && tcp_dns_len + 2 <= payload.len() {
            return parse_dns_metadata(&payload[2..2 + tcp_dns_len]);
        }
    }
    None
}

fn parse_tls_record_metadata(payload: &[u8]) -> Option<ApplicationMetadataInfo> {
    if payload.len() < 5 {
        return None;
    }
    let content_type = payload[0];
    let major = payload[1];
    let minor = payload[2];
    if !matches!(content_type, 20..=23) || major != 0x03 || minor > 0x04 {
        return None;
    }
    let rec_len = u16::from_be_bytes([payload[3], payload[4]]) as usize;
    if rec_len == 0 || rec_len > 18_432 {
        return None;
    }

    let record_type = match content_type {
        20 => "ChangeCipherSpec",
        21 => "Alert",
        22 => "Handshake",
        23 => "Application Data (Encrypted)",
        _ => "Record",
    };
    let version_str = match (major, minor) {
        (3, 0) => "SSL 3.0",
        (3, 1) => "TLS 1.0",
        (3, 2) => "TLS 1.1",
        (3, 3) => "TLS 1.2 / 1.3",
        (3, 4) => "TLS 1.3",
        _ => "TLS",
    };

    let mut handshake_type = None;
    let mut sni = None;
    if content_type == 22 && payload.len() >= 9 {
        let hs = payload[5];
        handshake_type = Some(
            match hs {
                1 => "ClientHello",
                2 => "ServerHello",
                4 => "NewSessionTicket",
                11 => "Certificate",
                12 => "ServerKeyExchange",
                14 => "ServerHelloDone",
                16 => "ClientKeyExchange",
                20 => "Finished",
                _ => "Handshake",
            }
            .to_string(),
        );
        if hs == 1 {
            sni = extract_tls_client_hello_sni(&payload[5..]);
        }
    }

    Some(ApplicationMetadataInfo {
        protocol: "TLS".to_string(),
        identification_basis: "tls_record_header".to_string(),
        encrypted: true,
        dns_transaction_id: None,
        dns_is_response: None,
        dns_query_names: Vec::new(),
        dns_record_types: Vec::new(),
        http_method: None,
        http_path: None,
        http_host: None,
        http_status_code: None,
        tls_record_type: Some(record_type.to_string()),
        tls_version: Some(version_str.to_string()),
        tls_handshake_type: handshake_type,
        tls_sni: sni,
        port_hint: None,
    })
}

fn extract_tls_client_hello_sni(hs: &[u8]) -> Option<String> {
    // Handshake: type(1) + len(3) + version(2) + random(32) = 38 bytes min
    if hs.len() < 39 {
        return None;
    }
    let mut idx = 38;
    let sess_len = *hs.get(idx)? as usize;
    idx += 1 + sess_len;
    if idx + 2 > hs.len() {
        return None;
    }
    let cs_len = u16::from_be_bytes([hs[idx], hs[idx + 1]]) as usize;
    idx += 2 + cs_len;
    if idx + 1 > hs.len() {
        return None;
    }
    let comp_len = hs[idx] as usize;
    idx += 1 + comp_len;
    if idx + 2 > hs.len() {
        return None;
    }
    let ext_total = u16::from_be_bytes([hs[idx], hs[idx + 1]]) as usize;
    idx += 2;
    let ext_end = (idx + ext_total).min(hs.len());
    while idx + 4 <= ext_end {
        let ext_type = u16::from_be_bytes([hs[idx], hs[idx + 1]]);
        let ext_len = u16::from_be_bytes([hs[idx + 2], hs[idx + 3]]) as usize;
        idx += 4;
        if idx + ext_len > ext_end {
            break;
        }
        if ext_type == 0x0000 && ext_len >= 5 {
            let list_len = u16::from_be_bytes([hs[idx], hs[idx + 1]]) as usize;
            if 2 + list_len <= ext_len && hs[idx + 2] == 0 {
                let name_len = u16::from_be_bytes([hs[idx + 3], hs[idx + 4]]) as usize;
                if 5 + name_len <= ext_len {
                    let raw_name = &hs[idx + 5..idx + 5 + name_len];
                    if let Ok(s) = std::str::from_utf8(raw_name) {
                        if s.is_ascii() && !s.is_empty() {
                            return Some(s.to_string());
                        }
                    }
                }
            }
        }
        idx += ext_len;
    }
    None
}

fn parse_http_plaintext_metadata(payload: &[u8]) -> Option<ApplicationMetadataInfo> {
    let head = std::str::from_utf8(&payload[..payload.len().min(512)]).ok()?;
    let first_line = head.lines().next()?.trim_end_matches('\r');

    let mut method = None;
    let mut path = None;
    let mut status_code = None;

    const METHODS: [&str; 7] = ["GET ", "POST ", "HEAD ", "PUT ", "DELETE ", "OPTIONS ", "PATCH "];
    if METHODS.iter().any(|m| first_line.starts_with(m)) && first_line.contains(" HTTP/1.") {
        let mut parts = first_line.split_whitespace();
        method = parts.next().map(|s| s.to_string());
        // Strip query params so sensitive tokens in URL queries are never exposed
        path = parts.next().map(|p| p.split('?').next().unwrap_or(p).to_string());
    } else if first_line.starts_with("HTTP/1.") {
        let mut parts = first_line.split_whitespace();
        let _ver = parts.next();
        status_code = parts.next().and_then(|c| c.parse::<u16>().ok());
    } else {
        return None;
    }

    // Extract strictly non-sensitive Host header only
    let mut host = None;
    for line in head.lines().skip(1) {
        let trimmed = line.trim_end_matches('\r');
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            if k.eq_ignore_ascii_case("host") {
                host = Some(v.trim().to_string());
                break;
            }
        }
    }

    Some(ApplicationMetadataInfo {
        protocol: "HTTP".to_string(),
        identification_basis: "http_plaintext_header".to_string(),
        encrypted: false,
        dns_transaction_id: None,
        dns_is_response: None,
        dns_query_names: Vec::new(),
        dns_record_types: Vec::new(),
        http_method: method,
        http_path: path,
        http_host: host,
        http_status_code: status_code,
        tls_record_type: None,
        tls_version: None,
        tls_handshake_type: None,
        tls_sni: None,
        port_hint: None,
    })
}

pub fn parse_dns_metadata(payload: &[u8]) -> Option<ApplicationMetadataInfo> {
    if payload.len() < 12 {
        return None;
    }
    let tx_id = u16::from_be_bytes([payload[0], payload[1]]);
    let flags = u16::from_be_bytes([payload[2], payload[3]]);
    let is_response = (flags & 0x8000) != 0;
    let qdcount = u16::from_be_bytes([payload[4], payload[5]]) as usize;
    if qdcount == 0 || qdcount > 8 {
        return None;
    }

    let mut offset = 12usize;
    let mut query_names = Vec::new();
    let mut record_types = Vec::new();

    for _ in 0..qdcount {
        let (name, next_off) = read_dns_qname(payload, offset)?;
        if next_off + 4 > payload.len() {
            break;
        }
        let qtype = u16::from_be_bytes([payload[next_off], payload[next_off + 1]]);
        offset = next_off + 4;
        if !name.is_empty() {
            query_names.push(name);
            record_types.push(dns_qtype_name(qtype));
        }
    }

    if query_names.is_empty() {
        return None;
    }

    Some(ApplicationMetadataInfo {
        protocol: "DNS".to_string(),
        identification_basis: "dns_header".to_string(),
        encrypted: false,
        dns_transaction_id: Some(tx_id),
        dns_is_response: Some(is_response),
        dns_query_names: query_names,
        dns_record_types: record_types,
        http_method: None,
        http_path: None,
        http_host: None,
        http_status_code: None,
        tls_record_type: None,
        tls_version: None,
        tls_handshake_type: None,
        tls_sni: None,
        port_hint: None,
    })
}

fn read_dns_qname(data: &[u8], start: usize) -> Option<(String, usize)> {
    let mut labels = Vec::new();
    let mut idx = start;
    let mut next_after = None;
    let mut jumps = 0usize;

    while idx < data.len() && jumps < 10 {
        let len = data[idx];
        if len == 0 {
            if next_after.is_none() {
                next_after = Some(idx + 1);
            }
            return Some((labels.join("."), next_after?));
        }
        if (len & 0xC0) == 0xC0 {
            if idx + 1 >= data.len() {
                return None;
            }
            if next_after.is_none() {
                next_after = Some(idx + 2);
            }
            let ptr = (((len & 0x3F) as usize) << 8) | (data[idx + 1] as usize);
            if ptr >= data.len() {
                return None;
            }
            idx = ptr;
            jumps += 1;
            continue;
        }
        if len > 63 || idx + 1 + (len as usize) > data.len() {
            return None;
        }
        let label_bytes = &data[idx + 1..idx + 1 + (len as usize)];
        let label = std::str::from_utf8(label_bytes).ok()?;
        labels.push(label.to_string());
        idx += 1 + (len as usize);
        if labels.len() > 32 {
            return None;
        }
    }

    None
}

fn dns_qtype_name(qtype: u16) -> String {
    match qtype {
        1 => "A".to_string(),
        2 => "NS".to_string(),
        5 => "CNAME".to_string(),
        6 => "SOA".to_string(),
        12 => "PTR".to_string(),
        15 => "MX".to_string(),
        16 => "TXT".to_string(),
        28 => "AAAA".to_string(),
        33 => "SRV".to_string(),
        64 => "SVCB".to_string(),
        65 => "HTTPS".to_string(),
        255 => "ANY".to_string(),
        other => format!("TYPE{}", other),
    }
}

fn well_known_port_hint(sport: u16, dport: u16, is_udp: bool) -> Option<&'static str> {
    let p = match (sport, dport) {
        (443, _) | (_, 443) => Some(if is_udp { "QUIC/HTTP3 (port 443 hint)" } else { "HTTPS/TLS (port 443 hint)" }),
        (80, _) | (_, 80) => Some("HTTP (port 80 hint)"),
        (53, _) | (_, 53) => Some("DNS (port 53 hint)"),
        (22, _) | (_, 22) => Some("SSH (port 22 hint)"),
        (123, _) | (_, 123) => Some("NTP (port 123 hint)"),
        (67 | 68, _) | (_, 67 | 68) => Some("DHCP (port 67/68 hint)"),
        (5353, _) | (_, 5353) => Some("mDNS (port 5353 hint)"),
        _ => None,
    };
    p
}

fn format_mac(bytes: &[u8]) -> String {
    format!(
        "{:02x}:{:02x}:{:02x}:{:02x}:{:02x}:{:02x}",
        bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]
    )
}

fn ether_type_name(et: u16) -> String {
    match et {
        0x0800 => "IPv4".to_string(),
        0x0806 => "ARP".to_string(),
        0x86DD => "IPv6".to_string(),
        0x8100 => "802.1Q VLAN".to_string(),
        0x88CC => "LLDP".to_string(),
        other => format!("0x{:04X}", other),
    }
}

fn ip_proto_name(proto: u8) -> String {
    match proto {
        1 => "ICMP".to_string(),
        2 => "IGMP".to_string(),
        6 => "TCP".to_string(),
        17 => "UDP".to_string(),
        41 => "IPv6-in-IPv4".to_string(),
        47 => "GRE".to_string(),
        50 => "ESP".to_string(),
        51 => "AH".to_string(),
        58 => "ICMPv6".to_string(),
        89 => "OSPF".to_string(),
        132 => "SCTP".to_string(),
        other => format!("IP-{}", other),
    }
}

fn icmp_type_name(is_v6: bool, icmp_type: u8) -> &'static str {
    if is_v6 {
        match icmp_type {
            1 => "Destination Unreachable",
            2 => "Packet Too Big",
            3 => "Time Exceeded",
            4 => "Parameter Problem",
            128 => "Echo Request",
            129 => "Echo Reply",
            133 => "Router Solicitation",
            134 => "Router Advertisement",
            135 => "Neighbor Solicitation",
            136 => "Neighbor Advertisement",
            _ => "ICMPv6 Message",
        }
    } else {
        match icmp_type {
            0 => "Echo Reply",
            3 => "Destination Unreachable",
            5 => "Redirect",
            8 => "Echo Request",
            11 => "Time Exceeded",
            _ => "ICMP Message",
        }
    }
}
