use super::models::{WifiSecurity, WifiSecurityGuideItem};

pub fn classify_security_label(raw: &str) -> WifiSecurity {
    let up = raw.trim().to_ascii_uppercase();
    if up.is_empty() || up == "--" || up == "NONE" || up == "OPEN" {
        return WifiSecurity::Open;
    }

    let has_enterprise = up.contains("802.1X")
        || up.contains("EAP")
        || up.contains("MGT")
        || up.contains("ENTERPRISE")
        || up.contains("RADIUS");
    let has_wpa3 = up.contains("WPA3") || up.contains("SAE");
    let has_wpa2 = up.contains("WPA2") || up.contains("RSN");
    let has_wpa1 = up.contains("WPA1")
        || (up.contains("WPA") && !up.contains("WPA2") && !up.contains("WPA3"));
    let has_wep = up.contains("WEP");

    if has_enterprise {
        WifiSecurity::Enterprise
    } else if has_wpa3 && has_wpa2 {
        WifiSecurity::Wpa2Wpa3
    } else if has_wpa3 {
        WifiSecurity::Wpa3
    } else if has_wpa2 {
        WifiSecurity::Wpa2
    } else if has_wpa1 {
        WifiSecurity::Wpa
    } else if has_wep {
        WifiSecurity::Wep
    } else if up == "UNKNOWN" || up == "N/A" {
        WifiSecurity::Unknown
    } else {
        WifiSecurity::Unknown
    }
}

pub fn security_severity(sec: WifiSecurity) -> &'static str {
    match sec {
        WifiSecurity::Open | WifiSecurity::Wep => "warning",
        WifiSecurity::Wpa | WifiSecurity::Unknown => "caution",
        WifiSecurity::Wpa2 | WifiSecurity::Wpa3 | WifiSecurity::Wpa2Wpa3 | WifiSecurity::Enterprise => {
            "ok"
        }
    }
}

pub fn security_explanation(sec: WifiSecurity) -> &'static str {
    match sec {
        WifiSecurity::Open => {
            "No link-layer encryption is advertised by this SSID; application traffic should rely on TLS/HTTPS."
        }
        WifiSecurity::Wep => {
            "Legacy Wired Equivalent Privacy (WEP) uses deprecated RC4 framing and is superseded by WPA2/WPA3."
        }
        WifiSecurity::Wpa => {
            "Legacy WPA (TKIP/RC4) is an older Wi-Fi security generation largely replaced by WPA2-AES and WPA3."
        }
        WifiSecurity::Wpa2 => {
            "WPA2 typically uses AES-CCMP encryption for personal or enterprise networks."
        }
        WifiSecurity::Wpa3 => {
            "WPA3 uses Simultaneous Authentication of Equals (SAE) and protected management frames."
        }
        WifiSecurity::Wpa2Wpa3 => {
            "Transition mode advertising both WPA2 (PSK) and WPA3 (SAE) for backward compatibility."
        }
        WifiSecurity::Enterprise => {
            "IEEE 802.1X / EAP authentication using centralized identity credentials (RADIUS)."
        }
        WifiSecurity::Unknown => {
            "The operating system or driver did not expose complete authentication/cipher details for this network."
        }
    }
}

pub fn build_security_guide() -> Vec<WifiSecurityGuideItem> {
    [
        WifiSecurity::Wpa3,
        WifiSecurity::Wpa2Wpa3,
        WifiSecurity::Wpa2,
        WifiSecurity::Enterprise,
        WifiSecurity::Wpa,
        WifiSecurity::Wep,
        WifiSecurity::Open,
        WifiSecurity::Unknown,
    ]
    .iter()
    .map(|&sec| WifiSecurityGuideItem {
        security: sec,
        label: sec.label().to_string(),
        severity: security_severity(sec).to_string(),
        explanation: security_explanation(sec).to_string(),
    })
    .collect()
}
