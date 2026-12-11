#[cfg(target_os = "windows")]
use super::mac_vendor::normalize_mac;
use super::models::NeighborEntry;
use super::neighbor_table::is_authorized_local_ipv4;
use std::net::Ipv4Addr;
#[cfg(not(target_os = "windows"))]
use std::net::{SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
#[cfg(not(target_os = "windows"))]
use std::time::Duration;
#[cfg(target_os = "windows")]
use std::time::Instant;

#[derive(Debug, Clone)]
pub struct ArpProbeResult {
    pub ip_address: String,
    pub mac_address: String,
    pub rtt_ms: Option<f32>,
    pub source: String,
}

pub fn probe_local_arp(
    target: Ipv4Addr,
    local_ip: Ipv4Addr,
    cancel: &Arc<AtomicBool>,
) -> Option<ArpProbeResult> {
    if cancel.load(Ordering::Relaxed) || !is_authorized_local_ipv4(target) {
        return None;
    }

    #[cfg(target_os = "windows")]
    {
        return windows_send_arp(target, local_ip);
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = local_ip;
        // On unprivileged Linux systems, sending a lightweight non-blocking UDP packet
        // to an ephemeral local port triggers kernel ARP neighbor resolution without CAP_NET_RAW.
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
            let _ = sock.set_nonblocking(true);
            let _ = sock.set_write_timeout(Some(Duration::from_millis(20)));
            let addr = SocketAddr::from((target, 9)); // discard port trigger
            let _ = sock.send_to(&[0u8; 1], addr);
        }
        None
    }
}

#[cfg(target_os = "windows")]
fn windows_send_arp(target: Ipv4Addr, local_ip: Ipv4Addr) -> Option<ArpProbeResult> {
    use windows::Win32::NetworkManagement::IpHelper::SendARP;

    let dest_ip = u32::from_ne_bytes(target.octets());
    let src_ip = u32::from_ne_bytes(local_ip.octets());
    let mut mac_buf = [0u8; 8];
    let mut mac_len: u32 = 6;

    let start = Instant::now();
    let res = unsafe {
        SendARP(
            dest_ip,
            src_ip,
            mac_buf.as_mut_ptr() as *mut core::ffi::c_void,
            &mut mac_len,
        )
    };
    let rtt = ((start.elapsed().as_secs_f64() * 1000.0) * 100.0).round() / 100.0;

    if res == 0 && mac_len >= 6 {
        let raw_mac = format!(
            "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
            mac_buf[0], mac_buf[1], mac_buf[2], mac_buf[3], mac_buf[4], mac_buf[5]
        );
        let mac = normalize_mac(&raw_mac)?;
        return Some(ArpProbeResult {
            ip_address: target.to_string(),
            mac_address: mac,
            rtt_ms: Some(rtt as f32),
            source: "Windows SendARP".to_string(),
        });
    }
    None
}

pub fn merge_arp_into_neighbor_entries(
    arp_results: Vec<ArpProbeResult>,
    neighbors: &mut Vec<NeighborEntry>,
    interface_name: &str,
) {
    for res in arp_results {
        if let Some(existing) = neighbors
            .iter_mut()
            .find(|n| n.ip_address == res.ip_address)
        {
            if existing.mac_address.is_none() {
                existing.mac_address = Some(res.mac_address.clone());
            }
            if existing.rtt_ms.is_none() {
                existing.rtt_ms = res.rtt_ms;
            }
            existing.is_reachable_state = true;
            existing.state = "ARP_REACHABLE".to_string();
        } else {
            neighbors.push(NeighborEntry {
                ip_address: res.ip_address,
                is_ipv6: false,
                mac_address: Some(res.mac_address),
                interface_name: Some(interface_name.to_string()),
                state: "ARP_REACHABLE".to_string(),
                is_reachable_state: true,
                rtt_ms: res.rtt_ms,
                source: res.source,
            });
        }
    }
}
