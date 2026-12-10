use crate::network::packet_monitor::parser::{
    DLT_EN10MB, DLT_LINUX_SLL, DLT_LINUX_SLL2, DLT_LOOP, DLT_NULL, DLT_RAW, DLT_RAW_ALT,
};

pub fn link_type_name(dlt: u32) -> &'static str {
    match dlt {
        DLT_NULL => "BSD Loopback (NULL)",
        DLT_EN10MB => "Ethernet (EN10MB)",
        9 => "PPP",
        10 => "FDDI",
        DLT_RAW | DLT_RAW_ALT => "Raw IP",
        105 => "IEEE 802.11 Wireless",
        DLT_LOOP => "OpenBSD Loopback",
        DLT_LINUX_SLL => "Linux Cooked v1 (SLL)",
        127 => "IEEE 802.11 Radiotap",
        DLT_LINUX_SLL2 => "Linux Cooked v2 (SLL2)",
        other => {
            let _ = other;
            "Link Layer"
        }
    }
}

pub fn scale_pcapng_timestamp_to_us(raw_ts: u64, ts_resol_power: u8, is_binary: bool) -> u64 {
    if is_binary {
        let denom = 1u128 << ts_resol_power.min(40);
        ((u128::from(raw_ts) * 1_000_000u128) / denom.max(1)) as u64
    } else if ts_resol_power == 6 {
        raw_ts
    } else if ts_resol_power < 6 {
        let factor = 10u64.pow(u32::from(6 - ts_resol_power));
        raw_ts.saturating_mul(factor)
    } else {
        let div = 10u64.pow(u32::from((ts_resol_power - 6).min(12)));
        raw_ts / div.max(1)
    }
}

pub fn make_canonical_conversation_id(
    proto: &str,
    src_ip: &str,
    src_port: Option<u16>,
    dst_ip: &str,
    dst_port: Option<u16>,
) -> String {
    let left = (src_ip, src_port.unwrap_or(0));
    let right = (dst_ip, dst_port.unwrap_or(0));
    if left <= right {
        format!(
            "{}|{}:{}|{}:{}",
            proto,
            src_ip,
            src_port.unwrap_or(0),
            dst_ip,
            dst_port.unwrap_or(0)
        )
    } else {
        format!(
            "{}|{}:{}|{}:{}",
            proto,
            dst_ip,
            dst_port.unwrap_or(0),
            src_ip,
            src_port.unwrap_or(0)
        )
    }
}
