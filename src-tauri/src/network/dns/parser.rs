use super::models::{
    DnsMessageSummary, DnsQuestionRecord, DnsResourceRecord, DnsTransport,
};
use std::net::{Ipv4Addr, Ipv6Addr};

const DLT_NULL: u32 = 0;
const DLT_EN10MB: u32 = 1;
const DLT_RAW: u32 = 12;
const DLT_RAW_ALT: u32 = 101;
const DLT_LOOP: u32 = 108;
const DLT_LINUX_SLL: u32 = 113;
const DLT_LINUX_SLL2: u32 = 276;

const MAX_DNS_COMPRESSION_JUMPS: usize = 16;
const MAX_DNS_NAME_LEN: usize = 255;
const MAX_SECTION_RECORDS: u16 = 256;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DnsParseError {
    TooShort,
    InvalidHeader,
    InvalidNameOffset,
    CompressionLoop,
    NameTooLong,
    TruncatedSection,
    NotDnsTraffic,
}

#[derive(Debug, Clone)]
pub struct ExtractedDnsWireMessage {
    pub src_ip: String,
    pub dst_ip: String,
    pub src_port: u16,
    pub dst_port: u16,
    pub transport: DnsTransport,
    pub message: DnsMessageSummary,
}

#[inline]
fn read_u16_be(data: &[u8], offset: usize) -> Option<u16> {
    if offset + 2 > data.len() {
        return None;
    }
    Some(u16::from_be_bytes([data[offset], data[offset + 1]]))
}

#[inline]
fn read_u32_be(data: &[u8], offset: usize) -> Option<u32> {
    if offset + 4 > data.len() {
        return None;
    }
    Some(u32::from_be_bytes([
        data[offset],
        data[offset + 1],
        data[offset + 2],
        data[offset + 3],
    ]))
}

pub fn opcode_name(code: u16) -> String {
    match code {
        0 => "QUERY".to_string(),
        1 => "IQUERY".to_string(),
        2 => "STATUS".to_string(),
        4 => "NOTIFY".to_string(),
        5 => "UPDATE".to_string(),
        6 => "DSO".to_string(),
        other => format!("OPCODE{}", other),
    }
}

pub fn rcode_name(code: u16) -> String {
    match code {
        0 => "NOERROR".to_string(),
        1 => "FORMERR".to_string(),
        2 => "SERVFAIL".to_string(),
        3 => "NXDOMAIN".to_string(),
        4 => "NOTIMP".to_string(),
        5 => "REFUSED".to_string(),
        6 => "YXDOMAIN".to_string(),
        7 => "YXRRSET".to_string(),
        8 => "NXRRSET".to_string(),
        9 => "NOTAUTH".to_string(),
        10 => "NOTZONE".to_string(),
        16 => "BADVERS".to_string(),
        17 => "BADKEY".to_string(),
        18 => "BADTIME".to_string(),
        19 => "BADMODE".to_string(),
        20 => "BADNAME".to_string(),
        21 => "BADALG".to_string(),
        22 => "BADTRUNC".to_string(),
        23 => "BADCOOKIE".to_string(),
        other => format!("RCODE{}", other),
    }
}

pub fn dns_type_name(qtype: u16) -> String {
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
        41 => "OPT".to_string(),
        43 => "DS".to_string(),
        46 => "RRSIG".to_string(),
        47 => "NSEC".to_string(),
        48 => "DNSKEY".to_string(),
        52 => "TLSA".to_string(),
        64 => "SVCB".to_string(),
        65 => "HTTPS".to_string(),
        255 => "ANY".to_string(),
        257 => "CAA".to_string(),
        other => format!("TYPE{}", other),
    }
}

pub fn dns_class_name(qclass: u16) -> String {
    match qclass {
        1 => "IN".to_string(),
        3 => "CH".to_string(),
        4 => "HS".to_string(),
        254 => "NONE".to_string(),
        255 => "ANY".to_string(),
        other => format!("CLASS{}", other),
    }
}

pub fn extract_tld(domain: &str) -> String {
    let trimmed = domain.trim().trim_end_matches('.');
    if trimmed.is_empty() || trimmed == "." {
        return "root".to_string();
    }
    if let Some(pos) = trimmed.rfind('.') {
        let tld = &trimmed[pos + 1..];
        if tld.is_empty() {
            "root".to_string()
        } else {
            tld.to_ascii_lowercase()
        }
    } else {
        trimmed.to_ascii_lowercase()
    }
}

fn sanitize_label(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len());
    for &b in bytes {
        if (0x21..=0x7e).contains(&b) {
            out.push(b as char);
        } else if b == b' ' {
            out.push('_');
        } else {
            out.push_str(&format!("\\{:03}", b));
        }
    }
    out
}

fn sanitize_txt_bytes(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len());
    for &b in bytes {
        if (0x20..=0x7e).contains(&b) {
            out.push(b as char);
        } else {
            out.push('.');
        }
    }
    out
}

/// Bounds-checked RFC 1035 domain name reader supporting compression pointers (`0xC0`)
/// and detecting pointer loops / forward / out-of-bounds references.
pub fn read_dns_name(msg: &[u8], start: usize) -> Result<(String, usize), DnsParseError> {
    if start >= msg.len() {
        return Err(DnsParseError::InvalidNameOffset);
    }

    let mut labels: Vec<String> = Vec::new();
    let mut pos = start;
    let mut next_offset_after_name: Option<usize> = None;
    let mut jumps = 0usize;
    let mut total_len = 0usize;
    let mut visited_offsets: Vec<usize> = Vec::new();

    loop {
        if pos >= msg.len() {
            return Err(DnsParseError::TruncatedSection);
        }

        let len_byte = msg[pos];

        // Compression pointer (top two bits = 11)
        if (len_byte & 0xC0) == 0xC0 {
            if pos + 1 >= msg.len() {
                return Err(DnsParseError::TruncatedSection);
            }
            let ptr = (((len_byte & 0x3F) as usize) << 8) | (msg[pos + 1] as usize);
            if ptr >= msg.len() {
                return Err(DnsParseError::InvalidNameOffset);
            }
            // RFC 1035 recommends pointing backwards; prevent cycles explicitly regardless
            if visited_offsets.contains(&ptr) || ptr == pos {
                return Err(DnsParseError::CompressionLoop);
            }
            visited_offsets.push(pos);
            jumps += 1;
            if jumps > MAX_DNS_COMPRESSION_JUMPS {
                return Err(DnsParseError::CompressionLoop);
            }
            if next_offset_after_name.is_none() {
                next_offset_after_name = Some(pos + 2);
            }
            pos = ptr;
            continue;
        }

        // Reserved label types (01 or 10)
        if (len_byte & 0xC0) != 0 {
            return Err(DnsParseError::InvalidNameOffset);
        }

        // Root label terminator
        if len_byte == 0 {
            if next_offset_after_name.is_none() {
                next_offset_after_name = Some(pos + 1);
            }
            break;
        }

        let label_len = len_byte as usize;
        if label_len > 63 || pos + 1 + label_len > msg.len() {
            return Err(DnsParseError::TruncatedSection);
        }
        total_len += label_len + 1;
        if total_len > MAX_DNS_NAME_LEN {
            return Err(DnsParseError::NameTooLong);
        }

        let label_bytes = &msg[pos + 1..pos + 1 + label_len];
        labels.push(sanitize_label(label_bytes));
        pos += 1 + label_len;
    }

    let name = if labels.is_empty() {
        ".".to_string()
    } else {
        labels.join(".").to_ascii_lowercase()
    };

    Ok((name, next_offset_after_name.unwrap_or(pos + 1)))
}

fn format_hex_preview(bytes: &[u8], limit: usize) -> String {
    let take = bytes.len().min(limit);
    let mut s = bytes[..take]
        .iter()
        .map(|b| format!("{:02x}", b))
        .collect::<Vec<_>>()
        .join(" ");
    if bytes.len() > limit {
        s.push_str(" ...");
    }
    s
}

fn decode_rdata(msg: &[u8], rtype: u16, rdata_start: usize, rdlength: usize) -> (String, Option<String>) {
    let rdata_end = rdata_start.saturating_add(rdlength);
    if rdata_end > msg.len() {
        return ("<truncated RDATA>".to_string(), None);
    }
    let rdata = &msg[rdata_start..rdata_end];

    match rtype {
        // A
        1 if rdlength == 4 => {
            let ip = Ipv4Addr::new(rdata[0], rdata[1], rdata[2], rdata[3]);
            (ip.to_string(), None)
        }
        // AAAA
        28 if rdlength == 16 => {
            let mut arr = [0u8; 16];
            arr.copy_from_slice(rdata);
            let ip = Ipv6Addr::from(arr);
            (ip.to_string(), None)
        }
        // NS, CNAME, PTR
        2 | 5 | 12 => match read_dns_name(msg, rdata_start) {
            Ok((name, _)) => (name, None),
            Err(_) => (
                format!("<malformed name ({} B)>", rdlength),
                Some(format_hex_preview(rdata, 24)),
            ),
        },
        // MX
        15 if rdlength >= 3 => {
            let pref = u16::from_be_bytes([rdata[0], rdata[1]]);
            match read_dns_name(msg, rdata_start + 2) {
                Ok((exch, _)) => (format!("{} {}", pref, exch), None),
                Err(_) => (
                    format!("pref {} <malformed exchange>", pref),
                    Some(format_hex_preview(rdata, 24)),
                ),
            }
        }
        // TXT
        16 => {
            let mut idx = 0usize;
            let mut chunks: Vec<String> = Vec::new();
            while idx < rdata.len() {
                let slen = rdata[idx] as usize;
                idx += 1;
                if idx + slen > rdata.len() {
                    break;
                }
                chunks.push(sanitize_txt_bytes(&rdata[idx..idx + slen]));
                idx += slen;
            }
            if chunks.is_empty() {
                (format!("TXT ({} B)", rdlength), Some(format_hex_preview(rdata, 24)))
            } else {
                let joined = chunks.join(" ");
                let clipped = if joined.len() > 160 {
                    format!("{}...", &joined[..160])
                } else {
                    joined
                };
                (format!("\"{}\"", clipped), None)
            }
        }
        // SOA
        6 => {
            if let Ok((mname, after_mname)) = read_dns_name(msg, rdata_start) {
                if let Ok((rname, after_rname)) = read_dns_name(msg, after_mname) {
                    if after_rname + 20 <= rdata_end {
                        let serial = read_u32_be(msg, after_rname).unwrap_or(0);
                        let refresh = read_u32_be(msg, after_rname + 4).unwrap_or(0);
                        let retry = read_u32_be(msg, after_rname + 8).unwrap_or(0);
                        let expire = read_u32_be(msg, after_rname + 12).unwrap_or(0);
                        let min_ttl = read_u32_be(msg, after_rname + 16).unwrap_or(0);
                        return (
                            format!(
                                "{} {} (serial {}, refresh {}, retry {}, expire {}, min {})",
                                mname, rname, serial, refresh, retry, expire, min_ttl
                            ),
                            None,
                        );
                    }
                }
            }
            (
                format!("SOA ({} B)", rdlength),
                Some(format_hex_preview(rdata, 24)),
            )
        }
        // SRV
        33 if rdlength >= 7 => {
            let priority = u16::from_be_bytes([rdata[0], rdata[1]]);
            let weight = u16::from_be_bytes([rdata[2], rdata[3]]);
            let port = u16::from_be_bytes([rdata[4], rdata[5]]);
            match read_dns_name(msg, rdata_start + 6) {
                Ok((target, _)) => (format!("{} {} {} {}", priority, weight, port, target), None),
                Err(_) => (
                    format!("{} {} {} <malformed target>", priority, weight, port),
                    Some(format_hex_preview(rdata, 24)),
                ),
            }
        }
        // CAA
        257 if rdlength >= 2 => {
            let flags = rdata[0];
            let tag_len = rdata[1] as usize;
            if 2 + tag_len <= rdata.len() {
                let tag = sanitize_txt_bytes(&rdata[2..2 + tag_len]);
                let val = sanitize_txt_bytes(&rdata[2 + tag_len..]);
                (format!("{} {} \"{}\"", flags, tag, val), None)
            } else {
                (
                    format!("CAA ({} B)", rdlength),
                    Some(format_hex_preview(rdata, 24)),
                )
            }
        }
        // SVCB (64) / HTTPS (65)
        64 | 65 if rdlength >= 3 => {
            let svc_priority = u16::from_be_bytes([rdata[0], rdata[1]]);
            match read_dns_name(msg, rdata_start + 2) {
                Ok((target, after_target)) => {
                    let params_len = rdata_end.saturating_sub(after_target);
                    (
                        format!("priority={} target={} ({} B params)", svc_priority, target, params_len),
                        if params_len > 0 {
                            Some(format_hex_preview(&msg[after_target..rdata_end], 24))
                        } else {
                            None
                        },
                    )
                }
                Err(_) => (
                    format!("priority={} ({} B)", svc_priority, rdlength),
                    Some(format_hex_preview(rdata, 24)),
                ),
            }
        }
        // OPT EDNS0
        41 => (format!("EDNS0 OPT ({} B options)", rdlength), None),
        _ => (
            format!("{} ({} B)", dns_type_name(rtype), rdlength),
            Some(format_hex_preview(rdata, 32)),
        ),
    }
}

/// Parses an RFC 1035 / EDNS0 DNS message payload safely with bounds checking.
pub fn parse_dns_payload(payload: &[u8]) -> Result<DnsMessageSummary, DnsParseError> {
    if payload.len() < 12 {
        return Err(DnsParseError::TooShort);
    }

    let transaction_id = read_u16_be(payload, 0).ok_or(DnsParseError::TooShort)?;
    let flags = read_u16_be(payload, 2).ok_or(DnsParseError::TooShort)?;
    let qd_count = read_u16_be(payload, 4).ok_or(DnsParseError::TooShort)?;
    let an_count = read_u16_be(payload, 6).ok_or(DnsParseError::TooShort)?;
    let ns_count = read_u16_be(payload, 8).ok_or(DnsParseError::TooShort)?;
    let ar_count = read_u16_be(payload, 10).ok_or(DnsParseError::TooShort)?;

    let is_response = (flags & 0x8000) != 0;
    let opcode_val = (flags >> 11) & 0x0F;
    let authoritative_answer = (flags & 0x0400) != 0;
    let truncated = (flags & 0x0200) != 0;
    let recursion_desired = (flags & 0x0100) != 0;
    let recursion_available = (flags & 0x0080) != 0;
    let base_rcode = flags & 0x000F;

    if qd_count > MAX_SECTION_RECORDS
        || an_count > MAX_SECTION_RECORDS
        || ns_count > MAX_SECTION_RECORDS
        || ar_count > MAX_SECTION_RECORDS
    {
        return Err(DnsParseError::InvalidHeader);
    }

    let mut offset = 12usize;
    let mut questions = Vec::with_capacity((qd_count as usize).min(16));

    for _ in 0..qd_count {
        if offset >= payload.len() {
            if truncated {
                break;
            }
            return Err(DnsParseError::TruncatedSection);
        }
        let (qname, next_off) = read_dns_name(payload, offset)?;
        if next_off + 4 > payload.len() {
            if truncated {
                break;
            }
            return Err(DnsParseError::TruncatedSection);
        }
        let qtype_code = read_u16_be(payload, next_off).ok_or(DnsParseError::TruncatedSection)?;
        let qclass_code =
            read_u16_be(payload, next_off + 2).ok_or(DnsParseError::TruncatedSection)?;
        questions.push(DnsQuestionRecord {
            name: qname,
            qtype: dns_type_name(qtype_code),
            qtype_code,
            qclass: dns_class_name(qclass_code),
            qclass_code,
        });
        offset = next_off + 4;
    }

    let parse_rr_section = |count: u16, off: &mut usize| -> Result<Vec<DnsResourceRecord>, DnsParseError> {
        let mut records = Vec::with_capacity((count as usize).min(32));
        for _ in 0..count {
            if *off >= payload.len() {
                if truncated {
                    break;
                }
                return Err(DnsParseError::TruncatedSection);
            }
            let (name, after_name) = match read_dns_name(payload, *off) {
                Ok(v) => v,
                Err(_) if truncated => break,
                Err(e) => return Err(e),
            };
            if after_name + 10 > payload.len() {
                if truncated {
                    break;
                }
                return Err(DnsParseError::TruncatedSection);
            }
            let rtype_code = read_u16_be(payload, after_name).ok_or(DnsParseError::TruncatedSection)?;
            let rclass_code =
                read_u16_be(payload, after_name + 2).ok_or(DnsParseError::TruncatedSection)?;
            let ttl = read_u32_be(payload, after_name + 4).ok_or(DnsParseError::TruncatedSection)?;
            let rdlength =
                read_u16_be(payload, after_name + 8).ok_or(DnsParseError::TruncatedSection)?;
            let rdata_start = after_name + 10;
            let rdata_end = rdata_start + (rdlength as usize);

            if rdata_end > payload.len() {
                if truncated {
                    break;
                }
                return Err(DnsParseError::TruncatedSection);
            }

            let (summary, raw_hex) = if rtype_code == 41 {
                (
                    format!("EDNS0 UDP payload={}, flags/ext-rcode=0x{:08x}", rclass_code, ttl),
                    None,
                )
            } else {
                decode_rdata(payload, rtype_code, rdata_start, rdlength as usize)
            };

            records.push(DnsResourceRecord {
                name,
                rtype: dns_type_name(rtype_code),
                rtype_code,
                rclass: if rtype_code == 41 {
                    "EDNS".to_string()
                } else {
                    dns_class_name(rclass_code)
                },
                rclass_code,
                ttl,
                rdlength,
                summary,
                raw_hex,
            });

            *off = rdata_end;
        }
        Ok(records)
    };

    let answers = parse_rr_section(an_count, &mut offset)?;
    let authority = parse_rr_section(ns_count, &mut offset)?;
    let additional = parse_rr_section(ar_count, &mut offset)?;

    // Check EDNS0 extended RCODE upper 8 bits from OPT record TTL
    let mut full_rcode = base_rcode;
    if let Some(opt) = additional.iter().find(|rr| rr.rtype_code == 41) {
        let upper = ((opt.ttl >> 24) & 0xFF) as u16;
        full_rcode |= upper << 4;
    }

    Ok(DnsMessageSummary {
        transaction_id,
        is_response,
        opcode: opcode_name(opcode_val),
        authoritative_answer,
        truncated,
        recursion_desired,
        recursion_available,
        rcode: rcode_name(full_rcode),
        rcode_value: full_rcode,
        qd_count,
        an_count,
        ns_count,
        ar_count,
        packet_size_bytes: payload.len() as u32,
        questions,
        answers,
        authority,
        additional,
    })
}

fn find_l3_offset(dlt: u32, frame: &[u8]) -> Option<(usize, u16)> {
    match dlt {
        DLT_EN10MB => {
            if frame.len() < 14 {
                return None;
            }
            let mut ethertype = u16::from_be_bytes([frame[12], frame[13]]);
            let mut offset = 14usize;
            for _ in 0..2 {
                if ethertype == 0x8100 || ethertype == 0x88A8 {
                    if frame.len() < offset + 4 {
                        return None;
                    }
                    ethertype = u16::from_be_bytes([frame[offset + 2], frame[offset + 3]]);
                    offset += 4;
                } else {
                    break;
                }
            }
            Some((offset, ethertype))
        }
        DLT_LINUX_SLL => {
            if frame.len() < 16 {
                return None;
            }
            Some((16, u16::from_be_bytes([frame[14], frame[15]])))
        }
        DLT_LINUX_SLL2 => {
            if frame.len() < 20 {
                return None;
            }
            Some((20, u16::from_be_bytes([frame[0], frame[1]])))
        }
        DLT_NULL | DLT_LOOP => {
            if frame.len() < 4 {
                return None;
            }
            let fam = u32::from_ne_bytes([frame[0], frame[1], frame[2], frame[3]]);
            let fam_be = u32::from_be_bytes([frame[0], frame[1], frame[2], frame[3]]);
            let f = if fam <= 32 { fam } else { fam_be };
            match f {
                2 => Some((4, 0x0800)),
                10 | 24 | 28 | 30 => Some((4, 0x86DD)),
                _ => None,
            }
        }
        DLT_RAW | DLT_RAW_ALT => {
            if frame.is_empty() {
                return None;
            }
            let ver = frame[0] >> 4;
            match ver {
                4 => Some((0, 0x0800)),
                6 => Some((0, 0x86DD)),
                _ => None,
            }
        }
        _ => None,
    }
}

fn is_dns_port(port: u16, known_dns_ports: &[u16]) -> bool {
    port == 53 || known_dns_ports.contains(&port)
}

/// Extracts DNS messages directly from an L2/L3 raw network frame without assuming fixed port 53
/// when `known_dns_ports` includes custom local/upstream server ports.
pub fn extract_dns_messages_from_frame(
    dlt: u32,
    frame: &[u8],
    known_dns_ports: &[u16],
) -> Vec<ExtractedDnsWireMessage> {
    let Some((l3_off, ethertype)) = find_l3_offset(dlt, frame) else {
        return Vec::new();
    };

    let (src_ip, dst_ip, l4_proto, l4_off, l3_end) = match ethertype {
        0x0800 => {
            if frame.len() < l3_off + 20 {
                return Vec::new();
            }
            let ver = frame[l3_off] >> 4;
            let ihl = ((frame[l3_off] & 0x0F) as usize) * 4;
            if ver != 4 || ihl < 20 || frame.len() < l3_off + ihl {
                return Vec::new();
            }
            let total_len = u16::from_be_bytes([frame[l3_off + 2], frame[l3_off + 3]]) as usize;
            let frag = u16::from_be_bytes([frame[l3_off + 6], frame[l3_off + 7]]) & 0x1FFF;
            if frag != 0 {
                return Vec::new();
            }
            let proto = frame[l3_off + 9];
            let sip = Ipv4Addr::new(
                frame[l3_off + 12],
                frame[l3_off + 13],
                frame[l3_off + 14],
                frame[l3_off + 15],
            )
            .to_string();
            let dip = Ipv4Addr::new(
                frame[l3_off + 16],
                frame[l3_off + 17],
                frame[l3_off + 18],
                frame[l3_off + 19],
            )
            .to_string();
            let end = (l3_off + total_len).min(frame.len());
            (sip, dip, proto, l3_off + ihl, end)
        }
        0x86DD => {
            if frame.len() < l3_off + 40 {
                return Vec::new();
            }
            let ver = frame[l3_off] >> 4;
            if ver != 6 {
                return Vec::new();
            }
            let payload_len = u16::from_be_bytes([frame[l3_off + 4], frame[l3_off + 5]]) as usize;
            let mut next_hdr = frame[l3_off + 6];
            let mut s_arr = [0u8; 16];
            let mut d_arr = [0u8; 16];
            s_arr.copy_from_slice(&frame[l3_off + 8..l3_off + 24]);
            d_arr.copy_from_slice(&frame[l3_off + 24..l3_off + 40]);
            let sip = Ipv6Addr::from(s_arr).to_string();
            let dip = Ipv6Addr::from(d_arr).to_string();
            let mut off = l3_off + 40;
            let end = (l3_off + 40 + payload_len).min(frame.len());

            for _ in 0..8 {
                if !matches!(next_hdr, 0 | 43 | 44 | 51 | 60 | 135 | 139 | 140) {
                    break;
                }
                if next_hdr == 44 {
                    if off + 8 > end {
                        return Vec::new();
                    }
                    let frag_off = u16::from_be_bytes([frame[off + 2], frame[off + 3]]) >> 3;
                    if frag_off != 0 {
                        return Vec::new();
                    }
                    next_hdr = frame[off];
                    off += 8;
                } else {
                    if off + 2 > end {
                        return Vec::new();
                    }
                    let nh = frame[off];
                    let ext_len = ((frame[off + 1] as usize) + 1) * 8;
                    if off + ext_len > end {
                        return Vec::new();
                    }
                    next_hdr = nh;
                    off += ext_len;
                }
            }
            (sip, dip, next_hdr, off, end)
        }
        _ => return Vec::new(),
    };

    if l4_off >= l3_end {
        return Vec::new();
    }

    match l4_proto {
        // UDP
        17 => {
            if l4_off + 8 > l3_end {
                return Vec::new();
            }
            let src_port = u16::from_be_bytes([frame[l4_off], frame[l4_off + 1]]);
            let dst_port = u16::from_be_bytes([frame[l4_off + 2], frame[l4_off + 3]]);
            if !is_dns_port(src_port, known_dns_ports) && !is_dns_port(dst_port, known_dns_ports) {
                return Vec::new();
            }
            let udp_len = u16::from_be_bytes([frame[l4_off + 4], frame[l4_off + 5]]) as usize;
            let payload_start = l4_off + 8;
            let payload_end = if udp_len >= 8 {
                (l4_off + udp_len).min(l3_end)
            } else {
                l3_end
            };
            if payload_start >= payload_end {
                return Vec::new();
            }
            let payload = &frame[payload_start..payload_end];
            if let Ok(msg) = parse_dns_payload(payload) {
                if msg.qd_count > 0 || !msg.answers.is_empty() {
                    return vec![ExtractedDnsWireMessage {
                        src_ip,
                        dst_ip,
                        src_port,
                        dst_port,
                        transport: DnsTransport::Udp,
                        message: msg,
                    }];
                }
            }
            Vec::new()
        }
        // TCP (RFC 1035 Section 4.2.2 uses a 2-byte big-endian length prefix)
        6 => {
            if l4_off + 20 > l3_end {
                return Vec::new();
            }
            let src_port = u16::from_be_bytes([frame[l4_off], frame[l4_off + 1]]);
            let dst_port = u16::from_be_bytes([frame[l4_off + 2], frame[l4_off + 3]]);
            if !is_dns_port(src_port, known_dns_ports) && !is_dns_port(dst_port, known_dns_ports) {
                return Vec::new();
            }
            let data_offset = ((frame[l4_off + 12] >> 4) as usize) * 4;
            if data_offset < 20 || l4_off + data_offset >= l3_end {
                return Vec::new();
            }
            let tcp_payload = &frame[l4_off + data_offset..l3_end];
            if tcp_payload.len() < 14 {
                return Vec::new();
            }

            let mut results = Vec::new();
            let mut pos = 0usize;
            // Handle 1 or more length-prefixed DNS messages inside a TCP segment
            while pos + 2 < tcp_payload.len() {
                let msg_len = u16::from_be_bytes([tcp_payload[pos], tcp_payload[pos + 1]]) as usize;
                if msg_len < 12 || pos + 2 + msg_len > tcp_payload.len() {
                    break;
                }
                if let Ok(msg) = parse_dns_payload(&tcp_payload[pos + 2..pos + 2 + msg_len]) {
                    if msg.qd_count > 0 || !msg.answers.is_empty() {
                        results.push(ExtractedDnsWireMessage {
                            src_ip: src_ip.clone(),
                            dst_ip: dst_ip.clone(),
                            src_port,
                            dst_port,
                            transport: DnsTransport::Tcp,
                            message: msg,
                        });
                    }
                }
                pos += 2 + msg_len;
            }
            results
        }
        _ => Vec::new(),
    }
}
