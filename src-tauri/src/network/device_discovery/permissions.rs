use super::models::DeviceDiscoveryPermissions;
use std::process::Command;

pub fn check_discovery_permissions() -> DeviceDiscoveryPermissions {
    #[cfg(target_os = "linux")]
    {
        check_linux_permissions()
    }
    #[cfg(target_os = "windows")]
    {
        check_windows_permissions()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        DeviceDiscoveryPermissions {
            neighbor_table_available: true,
            arp_scan_available: false,
            icmp_available: has_ping_binary(),
            tcp_probe_available: true,
            is_elevated: false,
            platform_label: std::env::consts::OS.to_string(),
            explanation: "Using standard OS socket and neighbor cache APIs.".to_string(),
            limitation_reasons: vec![],
        }
    }
}

fn has_ping_binary() -> bool {
    let mut cmd = Command::new("ping");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
        cmd.args(["-n", "1", "-w", "250", "127.0.0.1"]);
    }
    #[cfg(not(target_os = "windows"))]
    {
        cmd.args(["-c", "1", "-W", "1", "127.0.0.1"]);
    }
    cmd.output().map(|_| true).unwrap_or(false)
}

#[cfg(target_os = "linux")]
fn check_linux_permissions() -> DeviceDiscoveryPermissions {
    let is_root = unsafe { libc::geteuid() == 0 };
    let has_cap_net_raw = if is_root {
        true
    } else {
        std::fs::read_to_string("/proc/self/status")
            .ok()
            .and_then(|s| {
                s.lines()
                    .find(|l| l.starts_with("CapEff:"))
                    .and_then(|l| l.split_whitespace().nth(1))
                    .and_then(|hex| u64::from_str_radix(hex.trim(), 16).ok())
                    .map(|caps| (caps & (1 << 13)) != 0) // CAP_NET_RAW = bit 13
            })
            .unwrap_or(false)
    };

    let proc_arp_ok = std::path::Path::new("/proc/net/arp").exists();
    let netlink_ok = unsafe {
        let fd = libc::socket(libc::AF_NETLINK, libc::SOCK_RAW, libc::NETLINK_ROUTE);
        if fd >= 0 {
            libc::close(fd);
            true
        } else {
            false
        }
    };
    let icmp_ok = has_ping_binary();

    let mut limitations = Vec::new();
    if !has_cap_net_raw {
        limitations.push(
            "Raw L2 ARP broadcast framing requires CAP_NET_RAW or root; using Netlink neighbor cache, UDP trigger resolution, and OS neighbor entries instead."
                .to_string(),
        );
    }
    if !icmp_ok {
        limitations.push("OS 'ping' utility was not found or cannot execute ICMP echo probes.".to_string());
    }

    DeviceDiscoveryPermissions {
        neighbor_table_available: netlink_ok || proc_arp_ok,
        arp_scan_available: has_cap_net_raw,
        icmp_available: icmp_ok,
        tcp_probe_available: true,
        is_elevated: is_root || has_cap_net_raw,
        platform_label: "Linux (Netlink + ARP/ICMP)".to_string(),
        explanation: if is_root || has_cap_net_raw {
            "Netlink neighbor table, active ARP probing, ICMP reachability, and local TCP connect checks are available."
                .to_string()
        } else {
            "Unprivileged mode: OS Netlink/ARP neighbor table, UDP neighbor refresh, ICMP ping, and TCP connect checks are active."
                .to_string()
        },
        limitation_reasons: limitations,
    }
}

#[cfg(target_os = "windows")]
fn check_windows_permissions() -> DeviceDiscoveryPermissions {
    let icmp_ok = has_ping_binary();
    let is_elevated = check_windows_elevated();
    let mut limitations = Vec::new();
    if !icmp_ok {
        limitations.push("Windows ping utility is unavailable or blocked.".to_string());
    }
    DeviceDiscoveryPermissions {
        neighbor_table_available: true,
        arp_scan_available: true, // SendARP works without elevation for local IPv4 subnets
        icmp_available: icmp_ok,
        tcp_probe_available: true,
        is_elevated,
        platform_label: "Windows (IP Helper + SendARP)".to_string(),
        explanation: "Windows IP Helper (GetIpNetTable2), SendARP, OS ICMP ping, and local TCP connect probes are available."
            .to_string(),
        limitation_reasons: limitations,
    }
}

#[cfg(target_os = "windows")]
fn check_windows_elevated() -> bool {
    use std::os::windows::process::CommandExt;
    // Without extra Win32_Security feature dependencies in Cargo.toml, check admin share/service probe safely
    let mut cmd = std::process::Command::new("net");
    cmd.creation_flags(0x08000000);
    cmd.args(["session"])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}
