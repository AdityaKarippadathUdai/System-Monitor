use super::channels::{channel_to_frequency_mhz, frequency_to_band, frequency_to_channel};
#[cfg(target_os = "linux")]
use super::models::WifiInterface;
use super::models::{WifiBand, WifiNetwork, WifiSecurity, WifiStandard};
use super::oui::{normalize_bssid, resolve_vendor_from_bssid};
#[cfg(target_os = "linux")]
use super::permissions::PlatformCapabilityProbe;
use super::security::classify_security_label;
use super::signal::classify_signal;
use std::collections::HashMap;
#[cfg(target_os = "linux")]
use std::collections::HashSet;
#[cfg(target_os = "linux")]
use std::process::Command;

#[derive(Debug, Clone)]
pub struct OsWifiConnection {
    pub interface_name: String,
    pub connected: bool,
    pub status_label: String,
    pub ssid: Option<String>,
    pub hidden_ssid: bool,
    pub bssid: Option<String>,
    pub signal_percent: Option<u8>,
    pub rssi_dbm: Option<i32>,
    pub frequency_mhz: Option<u32>,
    pub channel: Option<u16>,
    pub channel_width_mhz: Option<u16>,
    pub standard: WifiStandard,
    pub security: WifiSecurity,
    pub security_raw: Option<String>,
    pub auth_method: Option<String>,
    pub link_speed_mbps: Option<u32>,
    pub rx_rate_mbps: Option<u32>,
    pub tx_rate_mbps: Option<u32>,
}

#[derive(Debug, Clone)]
pub struct OsScanOutcome {
    pub networks: Vec<WifiNetwork>,
    pub warning: Option<String>,
}

#[derive(Debug, Clone)]
pub enum OsScanFailure {
    PermissionDenied(String),
    WifiDisabled(String),
    NoAdapter(String),
    Unavailable(String),
}

// =========================================================================
// Pure cross-platform text parsers (also exercised by cross-OS unit tests)
// =========================================================================

/// Splits a single `nmcli --terse --escape yes` line into fields.
/// NetworkManager escapes literal colons as `\:` and backslashes as `\\`.
pub fn split_nmcli_terse_line(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut chars = line.chars().peekable();

    while let Some(c) = chars.next() {
        if c == '\\' {
            if let Some(next_c) = chars.next() {
                current.push(next_c);
            } else {
                current.push('\\');
            }
        } else if c == ':' {
            fields.push(current);
            current = String::new();
        } else {
            current.push(c);
        }
    }
    fields.push(current);
    fields
}

/// Parses `nmcli -t -e yes -f IN-USE,BSSID,SSID,CHAN,FREQ,RATE,SIGNAL,SECURITY device wifi list` lines.
pub fn parse_nmcli_wifi_list(output: &str, interface_name: &str, now_ms: u64) -> Vec<WifiNetwork> {
    let mut list = Vec::new();

    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        if line.trim().is_empty() {
            continue;
        }
        let cols = split_nmcli_terse_line(line);
        if cols.len() < 8 {
            continue;
        }

        let in_use = cols[0].trim() == "*";
        let bssid = normalize_bssid(cols[1].trim());
        let ssid_raw = cols[2].trim();
        let hidden_ssid = ssid_raw.is_empty() || ssid_raw == "--";
        let ssid = if hidden_ssid {
            "Hidden Network".to_string()
        } else {
            ssid_raw.to_string()
        };

        let parsed_chan = cols[3].trim().parse::<u16>().ok().filter(|&c| c > 0);
        let parsed_freq = parse_mhz_token(cols[4].trim());
        let rate_mbps = parse_mbps_token(cols[5].trim());
        let signal_percent = cols[6]
            .trim()
            .parse::<u16>()
            .ok()
            .map(|v| v.min(100) as u8);
        let sec_raw_str = cols[7].trim();
        let security = classify_security_label(sec_raw_str);
        let auth_method = infer_auth_method(sec_raw_str, security);

        let band = if parsed_freq.is_some() {
            frequency_to_band(parsed_freq)
        } else if let Some(ch) = parsed_chan {
            if (1..=14).contains(&ch) {
                WifiBand::Band24Ghz
            } else if ch >= 32 {
                WifiBand::Band5Ghz
            } else {
                WifiBand::Unknown
            }
        } else {
            WifiBand::Unknown
        };

        let frequency_mhz = parsed_freq.or_else(|| parsed_chan.and_then(|c| channel_to_frequency_mhz(c, band)));
        let channel = parsed_chan.or_else(|| frequency_to_channel(frequency_mhz));
        let final_band = if frequency_mhz.is_some() {
            frequency_to_band(frequency_mhz)
        } else {
            band
        };

        let vendor_res = resolve_vendor_from_bssid(bssid.as_deref());
        let quality = classify_signal(None, signal_percent);

        let id = build_network_id(bssid.as_deref(), &ssid, interface_name, frequency_mhz, channel);

        list.push(WifiNetwork {
            id,
            ssid,
            hidden_ssid,
            bssid,
            signal_percent,
            signal_quality: quality,
            signal_quality_label: quality.label().to_string(),
            rssi_dbm: None,
            frequency_mhz,
            channel,
            channel_width_mhz: None,
            band: final_band,
            band_label: final_band.label().to_string(),
            security,
            security_label: security.label().to_string(),
            security_raw: if sec_raw_str.is_empty() {
                None
            } else {
                Some(sec_raw_str.to_string())
            },
            auth_method,
            standard: WifiStandard::Unknown,
            standard_label: WifiStandard::Unknown.label().to_string(),
            max_rate_mbps: rate_mbps,
            interface_name: interface_name.to_string(),
            connected: in_use,
            currently_observed: true,
            first_seen_ms: now_ms,
            last_seen_ms: now_ms,
            vendor: vendor_res.vendor,
            vendor_is_known: vendor_res.is_known,
            mac_randomized_or_local: vendor_res.is_locally_administered,
        });
    }

    list
}

#[derive(Default)]
struct IwBssAcc {
    bssid: Option<String>,
    associated: bool,
    freq_mhz: Option<u32>,
    rssi_dbm: Option<i32>,
    ssid: Option<String>,
    channel_ds: Option<u16>,
    width_mhz: Option<u16>,
    has_ht: bool,
    has_vht: bool,
    has_he: bool,
    has_eht: bool,
    has_ofdm_rates: bool,
    has_privacy: bool,
    sec_tokens: Vec<String>,
    auth_tokens: Vec<String>,
}

/// Parses `iw dev <iface> scan` or `iw dev <iface> scan dump` blocks.
pub fn parse_iw_scan_output(output: &str, interface_name: &str, now_ms: u64) -> Vec<WifiNetwork> {
    let mut blocks: Vec<IwBssAcc> = Vec::new();
    let mut current: Option<IwBssAcc> = None;
    let mut in_rsn = false;
    let mut in_wpa = false;

    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        let trimmed = line.trim();

        if line.starts_with("BSS ") {
            if let Some(prev) = current.take() {
                blocks.push(prev);
            }
            in_rsn = false;
            in_wpa = false;
            let after_bss = &line[4..];
            let mac_part = after_bss.split('(').next().unwrap_or(after_bss).trim();
            let associated = after_bss.contains("associated");
            current = Some(IwBssAcc {
                bssid: normalize_bssid(mac_part),
                associated,
                ..Default::default()
            });
            continue;
        }

        let Some(acc) = current.as_mut() else {
            continue;
        };

        // Top-level BSS section resets IE subsections
        if line.starts_with('\t') && !line.starts_with("\t\t") && !line.starts_with("\t ") {
            in_rsn = false;
            in_wpa = false;
        }

        if let Some(rest) = trimmed.strip_prefix("freq:") {
            acc.freq_mhz = rest.trim().split('.').next().and_then(|s| s.parse::<u32>().ok());
        } else if let Some(rest) = trimmed.strip_prefix("signal:") {
            acc.rssi_dbm = rest
                .trim()
                .split_whitespace()
                .next()
                .and_then(|s| s.parse::<f32>().ok())
                .map(|v| v.round() as i32);
        } else if let Some(rest) = trimmed.strip_prefix("SSID:") {
            let val = rest.trim();
            acc.ssid = Some(val.to_string());
        } else if let Some(rest) = trimmed.strip_prefix("capability:") {
            if rest.contains("Privacy") {
                acc.has_privacy = true;
            }
        } else if trimmed.starts_with("DS Parameter set: channel ") {
            acc.channel_ds = trimmed
                .strip_prefix("DS Parameter set: channel ")
                .and_then(|s| s.trim().parse::<u16>().ok());
        } else if trimmed.starts_with("RSN:") {
            in_rsn = true;
            in_wpa = false;
            acc.sec_tokens.push("WPA2".to_string());
        } else if trimmed.starts_with("WPA:") {
            in_wpa = true;
            in_rsn = false;
            acc.sec_tokens.push("WPA".to_string());
        } else if (in_rsn || in_wpa) && trimmed.contains("Authentication suites:") {
            let auth = trimmed
                .split("Authentication suites:")
                .nth(1)
                .unwrap_or("")
                .trim();
            if !auth.is_empty() {
                acc.auth_tokens.push(auth.to_string());
                if auth.contains("SAE") {
                    acc.sec_tokens.push("WPA3".to_string());
                }
                if auth.contains("PSK") && in_rsn {
                    acc.sec_tokens.push("WPA2".to_string());
                }
                if auth.contains("802.1X") || auth.contains("EAP") || auth.contains("FT/EAP") {
                    acc.sec_tokens.push("802.1X".to_string());
                }
            }
        } else if trimmed.starts_with("HT operation:") || trimmed.starts_with("HT capabilities:") {
            acc.has_ht = true;
            if acc.width_mhz.is_none() {
                acc.width_mhz = Some(20);
            }
        } else if trimmed.contains("STA channel width: any") || trimmed.contains("40 MHz") {
            if acc.width_mhz.unwrap_or(0) < 40 {
                acc.width_mhz = Some(40);
            }
        } else if trimmed.starts_with("VHT capabilities:") || trimmed.starts_with("VHT operation:") {
            acc.has_vht = true;
        } else if trimmed.contains("* channel width:") {
            if trimmed.contains("80 MHz") {
                acc.width_mhz = Some(80);
            } else if trimmed.contains("160") {
                acc.width_mhz = Some(160);
            } else if trimmed.contains("320") {
                acc.width_mhz = Some(320);
            } else if acc.width_mhz.is_none() {
                acc.width_mhz = Some(40);
            }
        } else if trimmed.starts_with("HE capabilities:") || trimmed.starts_with("HE Operation:") {
            acc.has_he = true;
        } else if trimmed.starts_with("EHT capabilities:") || trimmed.starts_with("EHT Operation:") {
            acc.has_eht = true;
        } else if trimmed.starts_with("Supported rates:") || trimmed.starts_with("Extended supported rates:") {
            if trimmed.contains("54.0") || trimmed.contains("48.0") || trimmed.contains("36.0") {
                acc.has_ofdm_rates = true;
            }
        }
    }

    if let Some(last) = current.take() {
        blocks.push(last);
    }

    blocks
        .into_iter()
        .map(|acc| {
            let ssid_str = acc.ssid.as_deref().unwrap_or("").trim();
            let hidden_ssid = ssid_str.is_empty() || ssid_str.starts_with("\\x00");
            let ssid = if hidden_ssid {
                "Hidden Network".to_string()
            } else {
                ssid_str.to_string()
            };

            let band = frequency_to_band(acc.freq_mhz);
            let channel = acc.channel_ds.or_else(|| frequency_to_channel(acc.freq_mhz));
            let rssi_dbm = acc.rssi_dbm;
            let signal_percent = rssi_dbm.map(rssi_to_approx_percent);
            let quality = classify_signal(rssi_dbm, signal_percent);

            let sec_raw_joined = if acc.sec_tokens.is_empty() {
                if acc.has_privacy {
                    "WEP".to_string()
                } else {
                    "OPEN".to_string()
                }
            } else {
                acc.sec_tokens.join(" ")
            };
            let security = classify_security_label(&sec_raw_joined);
            let auth_method = if !acc.auth_tokens.is_empty() {
                Some(acc.auth_tokens.join(", "))
            } else {
                infer_auth_method(&sec_raw_joined, security)
            };

            let standard = if acc.has_eht {
                WifiStandard::Dot11be
            } else if acc.has_he {
                WifiStandard::Dot11ax
            } else if acc.has_vht {
                WifiStandard::Dot11ac
            } else if acc.has_ht {
                WifiStandard::Dot11n
            } else if band == WifiBand::Band5Ghz && acc.has_ofdm_rates {
                WifiStandard::Dot11a
            } else if acc.has_ofdm_rates {
                WifiStandard::Dot11g
            } else {
                WifiStandard::Unknown
            };

            let vendor_res = resolve_vendor_from_bssid(acc.bssid.as_deref());
            let id = build_network_id(
                acc.bssid.as_deref(),
                &ssid,
                interface_name,
                acc.freq_mhz,
                channel,
            );

            WifiNetwork {
                id,
                ssid,
                hidden_ssid,
                bssid: acc.bssid,
                signal_percent,
                signal_quality: quality,
                signal_quality_label: quality.label().to_string(),
                rssi_dbm,
                frequency_mhz: acc.freq_mhz,
                channel,
                channel_width_mhz: acc.width_mhz,
                band,
                band_label: band.label().to_string(),
                security,
                security_label: security.label().to_string(),
                security_raw: Some(sec_raw_joined),
                auth_method,
                standard,
                standard_label: standard.label().to_string(),
                max_rate_mbps: None,
                interface_name: interface_name.to_string(),
                connected: acc.associated,
                currently_observed: true,
                first_seen_ms: now_ms,
                last_seen_ms: now_ms,
                vendor: vendor_res.vendor,
                vendor_is_known: vendor_res.is_known,
                mac_randomized_or_local: vendor_res.is_locally_administered,
            }
        })
        .collect()
}

#[derive(Debug, Clone, Default)]
pub struct IwLinkInfo {
    pub connected: bool,
    pub bssid: Option<String>,
    pub ssid: Option<String>,
    pub freq_mhz: Option<u32>,
    pub rssi_dbm: Option<i32>,
    pub rx_bitrate_mbps: Option<u32>,
    pub tx_bitrate_mbps: Option<u32>,
    pub width_mhz: Option<u16>,
    pub standard: Option<WifiStandard>,
}

/// Parses `iw dev <iface> link` output.
pub fn parse_iw_link_output(output: &str) -> IwLinkInfo {
    let mut info = IwLinkInfo::default();
    if output.contains("Not connected") || output.trim().is_empty() {
        return info;
    }

    for line in output.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("Connected to ") {
            info.connected = true;
            let mac = rest.split_whitespace().next().unwrap_or("");
            info.bssid = normalize_bssid(mac);
        } else if let Some(rest) = t.strip_prefix("SSID:") {
            let s = rest.trim();
            if !s.is_empty() {
                info.ssid = Some(s.to_string());
            }
        } else if let Some(rest) = t.strip_prefix("freq:") {
            info.freq_mhz = rest.trim().split('.').next().and_then(|s| s.parse::<u32>().ok());
        } else if let Some(rest) = t.strip_prefix("signal:") {
            info.rssi_dbm = rest
                .trim()
                .split_whitespace()
                .next()
                .and_then(|s| s.parse::<f32>().ok())
                .map(|v| v.round() as i32);
        } else if let Some(rest) = t.strip_prefix("rx bitrate:") {
            info.rx_bitrate_mbps = parse_mbps_token(rest);
            detect_bitrate_phy_and_width(rest, &mut info.standard, &mut info.width_mhz);
        } else if let Some(rest) = t.strip_prefix("tx bitrate:") {
            info.tx_bitrate_mbps = parse_mbps_token(rest);
            detect_bitrate_phy_and_width(rest, &mut info.standard, &mut info.width_mhz);
        }
    }

    info
}

/// Parses `/proc/net/wireless` returning `(interface, link_percent, rssi_dbm)` tuples.
pub fn parse_proc_net_wireless(content: &str) -> HashMap<String, (Option<u8>, Option<i32>)> {
    let mut out = HashMap::new();
    for line in content.lines().skip(2) {
        let Some((iface_raw, rest)) = line.split_once(':') else {
            continue;
        };
        let iface = iface_raw.trim().to_string();
        let cols: Vec<&str> = rest.split_whitespace().collect();
        if cols.len() < 3 {
            continue;
        }
        // cols[1] is link quality (often /70), cols[2] is signal level (either dBm negative or 0..100)
        let link_raw = cols[1].trim_end_matches('.').parse::<f32>().ok();
        let level_raw = cols[2].trim_end_matches('.').parse::<f32>().ok();

        let rssi_dbm = level_raw.and_then(|v| {
            if v < 0.0 && v >= -120.0 {
                Some(v.round() as i32)
            } else {
                None
            }
        });
        let signal_pct = link_raw.map(|q| {
            if q <= 70.0 {
                ((q / 70.0) * 100.0).round().clamp(0.0, 100.0) as u8
            } else {
                q.round().clamp(0.0, 100.0) as u8
            }
        });
        out.insert(iface, (signal_pct, rssi_dbm));
    }
    out
}

pub fn rssi_to_approx_percent(rssi_dbm: i32) -> u8 {
    if rssi_dbm <= -100 {
        0
    } else if rssi_dbm >= -50 {
        100
    } else {
        (2 * (rssi_dbm + 100)).clamp(0, 100) as u8
    }
}

pub fn build_network_id(
    bssid: Option<&str>,
    ssid: &str,
    iface: &str,
    freq_mhz: Option<u32>,
    channel: Option<u16>,
) -> String {
    if let Some(mac) = bssid {
        mac.to_ascii_uppercase()
    } else {
        format!(
            "{}:{}:{}",
            iface,
            ssid,
            freq_mhz
                .or_else(|| channel.map(|c| c as u32))
                .unwrap_or(0)
        )
    }
}

fn parse_mhz_token(s: &str) -> Option<u32> {
    s.split_whitespace()
        .next()
        .and_then(|tok| tok.parse::<u32>().ok())
        .filter(|&f| (2400..=7200).contains(&f))
}

fn parse_mbps_token(s: &str) -> Option<u32> {
    s.split_whitespace()
        .next()
        .and_then(|tok| tok.parse::<f32>().ok())
        .map(|v| v.round() as u32)
        .filter(|&v| v > 0)
}

fn detect_bitrate_phy_and_width(
    text: &str,
    standard: &mut Option<WifiStandard>,
    width_mhz: &mut Option<u16>,
) {
    let up = text.to_ascii_uppercase();
    let cand_std = if up.contains("EHT-MCS") {
        Some(WifiStandard::Dot11be)
    } else if up.contains("HE-MCS") {
        Some(WifiStandard::Dot11ax)
    } else if up.contains("VHT-MCS") {
        Some(WifiStandard::Dot11ac)
    } else if up.contains("MCS ") || up.contains("HT") {
        Some(WifiStandard::Dot11n)
    } else {
        None
    };
    if cand_std.is_some() {
        *standard = cand_std;
    }

    let cand_w = if up.contains("320MHZ") {
        Some(320)
    } else if up.contains("160MHZ") {
        Some(160)
    } else if up.contains("80MHZ") {
        Some(80)
    } else if up.contains("40MHZ") {
        Some(40)
    } else if up.contains("20MHZ") {
        Some(20)
    } else {
        None
    };
    if let Some(w) = cand_w {
        if width_mhz.unwrap_or(0) < w {
            *width_mhz = Some(w);
        }
    }
}

pub fn infer_auth_method(raw: &str, sec: WifiSecurity) -> Option<String> {
    let up = raw.to_ascii_uppercase();
    if up.contains("SAE") && up.contains("PSK") {
        return Some("PSK + SAE".to_string());
    }
    if up.contains("SAE") {
        return Some("SAE".to_string());
    }
    if up.contains("802.1X") || up.contains("EAP") || sec == WifiSecurity::Enterprise {
        return Some("802.1X / EAP".to_string());
    }
    if up.contains("PSK") || matches!(sec, WifiSecurity::Wpa2 | WifiSecurity::Wpa) {
        return Some("PSK".to_string());
    }
    match sec {
        WifiSecurity::Open => Some("None (Open)".to_string()),
        WifiSecurity::Wep => Some("WEP".to_string()),
        WifiSecurity::Wpa3 => Some("SAE".to_string()),
        WifiSecurity::Wpa2Wpa3 => Some("PSK / SAE".to_string()),
        _ => None,
    }
}

// =========================================================================
// Linux OS runtime probing (safe argument arrays; never invokes shell)
// =========================================================================

#[cfg(target_os = "linux")]
pub fn probe_capabilities_and_interfaces() -> PlatformCapabilityProbe {
    let nm_avail = command_exists("nmcli");
    let iw_avail = command_exists("iw");

    let mut radio_enabled = read_nmcli_radio_state();
    if radio_enabled.is_none() {
        radio_enabled = read_rfkill_wlan_enabled();
    }

    let mut iface_names = HashSet::new();
    let mut notes = Vec::new();

    // 1) sysfs /sys/class/net/*/wireless
    if let Ok(entries) = std::fs::read_dir("/sys/class/net") {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let p = entry.path();
            if p.join("wireless").exists() || p.join("phy80211").exists() {
                iface_names.insert(name);
            }
        }
    }

    // 2) /proc/net/wireless fallback
    if let Ok(proc_w) = std::fs::read_to_string("/proc/net/wireless") {
        for iface in parse_proc_net_wireless(&proc_w).keys() {
            iface_names.insert(iface.clone());
        }
    }

    // 3) nmcli device status
    let mut nm_states: HashMap<String, (String, String)> = HashMap::new();
    if nm_avail {
        if let Ok(out) = Command::new("nmcli")
            .args(["-t", "-e", "yes", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device", "status"])
            .output()
        {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout);
                for line in txt.lines() {
                    let cols = split_nmcli_terse_line(line.trim());
                    if cols.len() >= 4 && cols[1].eq_ignore_ascii_case("wifi") {
                        let dev = cols[0].trim().to_string();
                        if !dev.is_empty() {
                            iface_names.insert(dev.clone());
                            nm_states.insert(dev, (cols[2].trim().to_string(), cols[3].trim().to_string()));
                        }
                    }
                }
            }
        }
    }

    // 4) iw dev fallback
    let mut iw_iface_phy: HashMap<String, String> = HashMap::new();
    if iw_avail {
        if let Ok(out) = Command::new("iw").arg("dev").output() {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout);
                let mut cur_phy: Option<String> = None;
                for line in txt.lines() {
                    let t = line.trim();
                    if let Some(p) = t.strip_prefix("phy#") {
                        cur_phy = Some(format!("phy{}", p.trim()));
                    } else if let Some(dev) = t.strip_prefix("Interface ") {
                        let name = dev.trim().to_string();
                        if !name.is_empty() {
                            iface_names.insert(name.clone());
                            if let Some(ref phy) = cur_phy {
                                iw_iface_phy.insert(name, phy.clone());
                            }
                        }
                    }
                }
            }
        }
    }

    let mut interfaces: Vec<WifiInterface> = iface_names
        .into_iter()
        .map(|name| {
            let sys_base = std::path::PathBuf::from("/sys/class/net").join(&name);
            let operstate = std::fs::read_to_string(sys_base.join("operstate"))
                .unwrap_or_default()
                .trim()
                .to_lowercase();
            let is_up = operstate == "up" || nm_states.get(&name).map(|(s, _)| s.starts_with("connected")).unwrap_or(false);
            let mac = std::fs::read_to_string(sys_base.join("address"))
                .ok()
                .and_then(|s| normalize_bssid(s.trim()));
            let driver = std::fs::read_link(sys_base.join("device").join("driver"))
                .ok()
                .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_string()));

            let phy_name = iw_iface_phy.get(&name).cloned().or_else(|| {
                std::fs::read_link(sys_base.join("phy80211"))
                    .ok()
                    .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_string()))
            });
            let supports_6ghz = if iw_avail {
                phy_name.as_deref().and_then(check_phy_supports_6ghz)
            } else {
                None
            };

            let connected = if let Some((st, _)) = nm_states.get(&name) {
                st.eq_ignore_ascii_case("connected")
            } else if is_up && iw_avail {
                Command::new("iw")
                    .args(["dev", &name, "link"])
                    .output()
                    .map(|o| parse_iw_link_output(&String::from_utf8_lossy(&o.stdout)).connected)
                    .unwrap_or(false)
            } else {
                is_up
            };

            let state_label = nm_states
                .get(&name)
                .map(|(s, _)| s.clone())
                .unwrap_or_else(|| if connected { "connected".to_string() } else if is_up { "up".to_string() } else { "down".to_string() });

            let supports_scan = radio_enabled.unwrap_or(true) && (nm_avail || iw_avail);

            WifiInterface {
                name: name.clone(),
                display_name: name,
                mac,
                driver,
                is_up,
                radio_enabled,
                connected,
                supports_scan,
                supports_6ghz,
                backend: if nm_avail {
                    "NetworkManager (nmcli) + iw".to_string()
                } else if iw_avail {
                    "nl80211 (iw)".to_string()
                } else {
                    "Linux sysfs / procfs".to_string()
                },
                state_label,
            }
        })
        .collect();

    interfaces.sort_by(|a, b| b.connected.cmp(&a.connected).then_with(|| a.name.cmp(&b.name)));

    if nm_avail && interfaces.iter().any(|i| i.state_label.eq_ignore_ascii_case("unmanaged")) {
        notes.push("One or more wireless interfaces are marked 'unmanaged' in NetworkManager.".to_string());
    }

    PlatformCapabilityProbe {
        interfaces,
        radio_enabled,
        network_manager_available: Some(nm_avail),
        iw_available: Some(iw_avail),
        wlan_api_available: None,
        wlan_service_running: None,
        permission_denied: false,
        backend: if nm_avail {
            "NetworkManager (nmcli)".to_string()
        } else if iw_avail {
            "Linux nl80211 (iw)".to_string()
        } else {
            "Linux procfs/sysfs".to_string()
        },
        notes,
    }
}

#[cfg(target_os = "linux")]
pub fn read_current_connection(iface_name: &str, now_ms: u64) -> Option<OsWifiConnection> {
    let iw_info = if command_exists("iw") {
        Command::new("iw")
            .args(["dev", iface_name, "link"])
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| parse_iw_link_output(&String::from_utf8_lossy(&o.stdout)))
    } else {
        None
    };

    // Query passive cached NetworkManager list (without rescanning)
    let nm_networks = if command_exists("nmcli") {
        let out = Command::new("nmcli")
            .args([
                "-t",
                "-e",
                "yes",
                "-f",
                "IN-USE,BSSID,SSID,CHAN,FREQ,RATE,SIGNAL,SECURITY",
                "device",
                "wifi",
                "list",
                "--rescan",
                "no",
                "ifname",
                iface_name,
            ])
            .output()
            .ok()
            .filter(|o| o.status.success());
        out.map(|o| parse_nmcli_wifi_list(&String::from_utf8_lossy(&o.stdout), iface_name, now_ms))
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    let active_nm = nm_networks.into_iter().find(|n| n.connected);
    let proc_stats = std::fs::read_to_string("/proc/net/wireless")
        .ok()
        .and_then(|txt| parse_proc_net_wireless(&txt).get(iface_name).cloned());

    let connected = iw_info.as_ref().map(|i| i.connected).unwrap_or(false) || active_nm.is_some();

    if !connected {
        return Some(OsWifiConnection {
            interface_name: iface_name.to_string(),
            connected: false,
            status_label: "Disconnected".to_string(),
            ssid: None,
            hidden_ssid: false,
            bssid: None,
            signal_percent: None,
            rssi_dbm: None,
            frequency_mhz: None,
            channel: None,
            channel_width_mhz: None,
            standard: WifiStandard::Unknown,
            security: WifiSecurity::Unknown,
            security_raw: None,
            auth_method: None,
            link_speed_mbps: None,
            rx_rate_mbps: None,
            tx_rate_mbps: None,
        });
    }

    let bssid = iw_info
        .as_ref()
        .and_then(|i| i.bssid.clone())
        .or_else(|| active_nm.as_ref().and_then(|n| n.bssid.clone()));
    let ssid_opt = iw_info
        .as_ref()
        .and_then(|i| i.ssid.clone())
        .or_else(|| active_nm.as_ref().and_then(|n| if n.hidden_ssid { None } else { Some(n.ssid.clone()) }));
    let hidden_ssid = active_nm.as_ref().map(|n| n.hidden_ssid).unwrap_or(false) && ssid_opt.is_none();

    let frequency_mhz = iw_info
        .as_ref()
        .and_then(|i| i.freq_mhz)
        .or_else(|| active_nm.as_ref().and_then(|n| n.frequency_mhz));
    let channel = active_nm
        .as_ref()
        .and_then(|n| n.channel)
        .or_else(|| frequency_to_channel(frequency_mhz));

    let rssi_dbm = iw_info
        .as_ref()
        .and_then(|i| i.rssi_dbm)
        .or_else(|| proc_stats.as_ref().and_then(|p| p.1));
    let signal_percent = active_nm
        .as_ref()
        .and_then(|n| n.signal_percent)
        .or_else(|| proc_stats.as_ref().and_then(|p| p.0))
        .or_else(|| rssi_dbm.map(rssi_to_approx_percent));

    let rx_rate = iw_info.as_ref().and_then(|i| i.rx_bitrate_mbps);
    let tx_rate = iw_info.as_ref().and_then(|i| i.tx_bitrate_mbps);
    let link_speed = tx_rate
        .or(rx_rate)
        .or_else(|| active_nm.as_ref().and_then(|n| n.max_rate_mbps));

    let standard = iw_info
        .as_ref()
        .and_then(|i| i.standard)
        .unwrap_or_else(|| active_nm.as_ref().map(|n| n.standard).unwrap_or(WifiStandard::Unknown));

    let security = active_nm
        .as_ref()
        .map(|n| n.security)
        .unwrap_or(WifiSecurity::Unknown);
    let security_raw = active_nm.as_ref().and_then(|n| n.security_raw.clone());
    let auth_method = active_nm.as_ref().and_then(|n| n.auth_method.clone());

    Some(OsWifiConnection {
        interface_name: iface_name.to_string(),
        connected: true,
        status_label: "Connected".to_string(),
        ssid: ssid_opt,
        hidden_ssid,
        bssid,
        signal_percent,
        rssi_dbm,
        frequency_mhz,
        channel,
        channel_width_mhz: iw_info.as_ref().and_then(|i| i.width_mhz),
        standard,
        security,
        security_raw,
        auth_method,
        link_speed_mbps: link_speed,
        rx_rate_mbps: rx_rate,
        tx_rate_mbps: tx_rate,
    })
}

#[cfg(target_os = "linux")]
pub fn scan_networks(
    iface_name: &str,
    trigger_rescan: bool,
    now_ms: u64,
) -> Result<OsScanOutcome, OsScanFailure> {
    if read_nmcli_radio_state() == Some(false) || read_rfkill_wlan_enabled() == Some(false) {
        return Err(OsScanFailure::WifiDisabled(
            "Wi-Fi radio is disabled on this system.".to_string(),
        ));
    }

    let nm_avail = command_exists("nmcli");
    let iw_avail = command_exists("iw");

    if !nm_avail && !iw_avail {
        return Err(OsScanFailure::Unavailable(
            "Neither `nmcli` nor `iw` is installed on this Linux system.".to_string(),
        ));
    }

    let mut warning: Option<String> = None;

    if nm_avail {
        if trigger_rescan {
            let rescan = Command::new("nmcli")
                .args(["device", "wifi", "rescan", "ifname", iface_name])
                .output();
            if let Ok(out) = rescan {
                if !out.status.success() {
                    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    let lower = err.to_lowercase();
                    if lower.contains("not authorized") || lower.contains("permission") || lower.contains("denied") {
                        return Err(OsScanFailure::PermissionDenied(err));
                    }
                    if lower.contains("disabled") || lower.contains("sw disabled") {
                        return Err(OsScanFailure::WifiDisabled(err));
                    }
                    if !err.is_empty() && !lower.contains("scanning not allowed immediately") {
                        warning = Some(err);
                    }
                }
            }
        }

        let mut list_out = Command::new("nmcli")
            .args([
                "-t",
                "-e",
                "yes",
                "-f",
                "IN-USE,BSSID,SSID,CHAN,FREQ,RATE,SIGNAL,SECURITY",
                "device",
                "wifi",
                "list",
                "--rescan",
                "no",
                "ifname",
                iface_name,
            ])
            .output();

        // Fallback if older NetworkManager doesn't support `--rescan no`
        if list_out.as_ref().map(|o| !o.status.success()).unwrap_or(true) {
            list_out = Command::new("nmcli")
                .args([
                    "-t",
                    "-e",
                    "yes",
                    "-f",
                    "IN-USE,BSSID,SSID,CHAN,FREQ,RATE,SIGNAL,SECURITY",
                    "device",
                    "wifi",
                    "list",
                    "ifname",
                    iface_name,
                ])
                .output();
        }

        if let Ok(out) = list_out {
            if out.status.success() {
                let mut nets = parse_nmcli_wifi_list(
                    &String::from_utf8_lossy(&out.stdout),
                    iface_name,
                    now_ms,
                );

                // Best-effort enrichment from `iw dev <iface> scan dump` for RSSI dBm, channel width & PHY
                if iw_avail {
                    if let Ok(iw_out) = Command::new("iw")
                        .args(["dev", iface_name, "scan", "dump"])
                        .output()
                    {
                        if iw_out.status.success() {
                            let iw_nets = parse_iw_scan_output(
                                &String::from_utf8_lossy(&iw_out.stdout),
                                iface_name,
                                now_ms,
                            );
                            enrich_with_iw(&mut nets, &iw_nets);
                        }
                    }
                }
                return Ok(OsScanOutcome {
                    networks: nets,
                    warning,
                });
            }
        }
    }

    if iw_avail {
        let args = if trigger_rescan {
            vec!["dev", iface_name, "scan"]
        } else {
            vec!["dev", iface_name, "scan", "dump"]
        };
        let out = Command::new("iw").args(&args).output().map_err(|e| {
            OsScanFailure::Unavailable(format!("Failed to execute `iw`: {}", e))
        })?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            let lower = err.to_lowercase();
            if lower.contains("operation not permitted") || lower.contains("permission denied") {
                if trigger_rescan {
                    // Try cached dump without root
                    if let Ok(dump) = Command::new("iw").args(["dev", iface_name, "scan", "dump"]).output() {
                        if dump.status.success() {
                            let nets = parse_iw_scan_output(
                                &String::from_utf8_lossy(&dump.stdout),
                                iface_name,
                                now_ms,
                            );
                            return Ok(OsScanOutcome {
                                networks: nets,
                                warning: Some("Active `iw scan` requires CAP_NET_ADMIN; showing kernel scan cache.".to_string()),
                            });
                        }
                    }
                }
                return Err(OsScanFailure::PermissionDenied(err));
            }
            if lower.contains("network is down") {
                return Err(OsScanFailure::WifiDisabled(err));
            }
            return Err(OsScanFailure::Unavailable(if err.is_empty() {
                "iw scan failed".to_string()
            } else {
                err
            }));
        }

        let nets = parse_iw_scan_output(&String::from_utf8_lossy(&out.stdout), iface_name, now_ms);
        return Ok(OsScanOutcome {
            networks: nets,
            warning,
        });
    }

    Err(OsScanFailure::NoAdapter(
        "No Linux Wi-Fi scan backend succeeded.".to_string(),
    ))
}

#[cfg(target_os = "linux")]
fn enrich_with_iw(nm_nets: &mut [WifiNetwork], iw_nets: &[WifiNetwork]) {
    let by_bssid: HashMap<&str, &WifiNetwork> = iw_nets
        .iter()
        .filter_map(|n| n.bssid.as_deref().map(|b| (b, n)))
        .collect();

    for net in nm_nets.iter_mut() {
        let Some(ref bssid) = net.bssid else { continue };
        if let Some(iw) = by_bssid.get(bssid.as_str()) {
            if net.rssi_dbm.is_none() {
                net.rssi_dbm = iw.rssi_dbm;
            }
            if net.channel_width_mhz.is_none() {
                net.channel_width_mhz = iw.channel_width_mhz;
            }
            if net.standard == WifiStandard::Unknown && iw.standard != WifiStandard::Unknown {
                net.standard = iw.standard;
                net.standard_label = iw.standard.label().to_string();
            }
            let qual = classify_signal(net.rssi_dbm, net.signal_percent);
            net.signal_quality = qual;
            net.signal_quality_label = qual.label().to_string();
        }
    }
}

#[cfg(target_os = "linux")]
fn command_exists(bin: &str) -> bool {
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            if dir.join(bin).is_file() {
                return true;
            }
        }
    }
    false
}

#[cfg(target_os = "linux")]
fn read_nmcli_radio_state() -> Option<bool> {
    if !command_exists("nmcli") {
        return None;
    }
    let out = Command::new("nmcli").args(["radio", "wifi"]).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let val = String::from_utf8_lossy(&out.stdout).trim().to_lowercase();
    if val == "enabled" {
        Some(true)
    } else if val == "disabled" {
        Some(false)
    } else {
        None
    }
}

#[cfg(target_os = "linux")]
fn read_rfkill_wlan_enabled() -> Option<bool> {
    let Ok(entries) = std::fs::read_dir("/sys/class/rfkill") else {
        return None;
    };
    let mut found_wlan = false;
    let mut any_unblocked = false;

    for entry in entries.flatten() {
        let p = entry.path();
        let kind = std::fs::read_to_string(p.join("type")).unwrap_or_default();
        if kind.trim() != "wlan" {
            continue;
        }
        found_wlan = true;
        let soft = std::fs::read_to_string(p.join("soft")).unwrap_or_default().trim() == "1";
        let hard = std::fs::read_to_string(p.join("hard")).unwrap_or_default().trim() == "1";
        if !soft && !hard {
            any_unblocked = true;
        }
    }

    if found_wlan {
        Some(any_unblocked)
    } else {
        None
    }
}

#[cfg(target_os = "linux")]
fn check_phy_supports_6ghz(phy: &str) -> Option<bool> {
    let out = Command::new("iw").args(["phy", phy, "info"]).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let txt = String::from_utf8_lossy(&out.stdout);
    let has_6g = txt.contains("Band 4:")
        || txt.contains("5955")
        || txt.contains("6115")
        || txt.contains("HE capabilities") && txt.contains("5935");
    Some(has_6g)
}
