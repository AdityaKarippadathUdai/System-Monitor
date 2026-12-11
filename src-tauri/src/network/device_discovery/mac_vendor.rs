use super::models::OuiImportResult;
use std::collections::HashMap;
use std::fs;
use std::path::Path;

pub fn normalize_mac(raw: &str) -> Option<String> {
    let hex_only: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect::<String>()
        .to_ascii_uppercase();
    if hex_only.len() != 12 {
        return None;
    }
    if hex_only == "000000000000" || hex_only == "FFFFFFFFFFFF" {
        return None;
    }
    let bytes = hex_only.as_bytes();
    Some(format!(
        "{}{}:{}{}:{}{}:{}{}:{}{}:{}{}",
        bytes[0] as char,
        bytes[1] as char,
        bytes[2] as char,
        bytes[3] as char,
        bytes[4] as char,
        bytes[5] as char,
        bytes[6] as char,
        bytes[7] as char,
        bytes[8] as char,
        bytes[9] as char,
        bytes[10] as char,
        bytes[11] as char,
    ))
}

pub fn extract_oui_prefix(mac: &str) -> Option<String> {
    let normalized = normalize_mac(mac)?;
    Some(normalized[0..8].to_string())
}

/// Checks RFC/IEEE 802 locally-administered bit (U/L bit = bit 1 of first octet, i.e. 0x02)
/// Modern Android, iOS, macOS, and Windows Wi-Fi clients use randomized locally-administered MACs.
pub fn is_locally_administered_mac(mac: &str) -> bool {
    let Some(norm) = normalize_mac(mac) else {
        return false;
    };
    let Ok(first_byte) = u8::from_str_radix(&norm[0..2], 16) else {
        return false;
    };
    (first_byte & 0x02) != 0
}

#[derive(Debug, Clone)]
pub struct OuiVendorDatabase {
    entries: HashMap<String, String>,
    pub source_label: String,
    pub updated_ms: Option<u64>,
}

impl OuiVendorDatabase {
    pub fn with_builtin(custom_path: Option<&str>) -> Self {
        let mut entries = builtin_oui_map();
        let mut source_label = "Built-in Offline IEEE OUI Subset".to_string();
        let mut updated_ms = None;

        if let Some(p) = custom_path.map(str::trim).filter(|s| !s.is_empty()) {
            if let Ok((loaded, src)) = load_oui_file(Path::new(p)) {
                for (k, v) in loaded {
                    entries.insert(k, v);
                }
                source_label = src;
                updated_ms = Some(now_ms());
            }
        }

        Self {
            entries,
            source_label,
            updated_ms,
        }
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn import_from_file(&mut self, file_path: &str, now_ms_val: u64) -> OuiImportResult {
        let trimmed = file_path.trim();
        if trimmed.is_empty() || trimmed.contains('\0') || trimmed.contains("..") {
            return OuiImportResult {
                success: false,
                entries_loaded: 0,
                source_label: self.source_label.clone(),
                error: Some("Invalid local OUI database file path.".to_string()),
            };
        }
        let path = Path::new(trimmed);
        match load_oui_file(path) {
            Ok((loaded, label)) => {
                let count = loaded.len();
                for (k, v) in loaded {
                    self.entries.insert(k, v);
                }
                self.source_label = label.clone();
                self.updated_ms = Some(now_ms_val);
                OuiImportResult {
                    success: true,
                    entries_loaded: count,
                    source_label: label,
                    error: None,
                }
            }
            Err(e) => OuiImportResult {
                success: false,
                entries_loaded: 0,
                source_label: self.source_label.clone(),
                error: Some(e),
            },
        }
    }

    pub fn lookup(&self, mac: Option<&str>) -> (String, Option<String>, bool) {
        let Some(raw) = mac else {
            return ("Unknown vendor".to_string(), None, false);
        };
        let Some(norm) = normalize_mac(raw) else {
            return ("Unknown vendor".to_string(), None, false);
        };
        let randomized = is_locally_administered_mac(&norm);
        let prefix = extract_oui_prefix(&norm).unwrap_or_else(|| norm[0..8].to_string());
        if let Some(vendor) = self.entries.get(&prefix) {
            return (vendor.clone(), Some(prefix), randomized);
        }
        if randomized {
            return (
                "Unknown vendor (Locally Administered / Randomized MAC)".to_string(),
                Some(prefix),
                true,
            );
        }
        ("Unknown vendor".to_string(), Some(prefix), false)
    }
}

fn load_oui_file(path: &Path) -> Result<(HashMap<String, String>, String), String> {
    if !path.exists() {
        return Err("OUI database file does not exist.".to_string());
    }
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > 32 * 1024 * 1024 {
        return Err("OUI file exceeds maximum supported size (32 MB).".to_string());
    }
    let content = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let mut map = HashMap::new();

    if path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("json"))
        .unwrap_or(false)
    {
        let parsed: serde_json::Value =
            serde_json::from_str(&content).map_err(|e| format!("Invalid JSON OUI file: {}", e))?;
        if let Some(obj) = parsed.as_object() {
            for (k, v) in obj {
                if let (Some(prefix), Some(name)) = (normalize_oui_prefix(k), v.as_str()) {
                    let clean_name = name.trim();
                    if !clean_name.is_empty() {
                        map.insert(prefix, clean_name.to_string());
                    }
                }
            }
        }
    } else {
        // Parse CSV (Assignment,Organization Name or Prefix,Vendor) or IEEE oui.txt ("XX-XX-XX   (hex)   Vendor Name")
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            if let Some(hex_idx) = trimmed.find("(hex)") {
                let left = &trimmed[..hex_idx];
                let right = trimmed[hex_idx + 5..].trim();
                if let Some(prefix) = normalize_oui_prefix(left) {
                    if !right.is_empty() {
                        map.insert(prefix, right.to_string());
                    }
                }
            } else if trimmed.contains(',') {
                let parts: Vec<&str> = trimmed.splitn(4, ',').collect();
                if parts.len() >= 2 {
                    // Handle standard IEEE csv: Registry,Assignment,Organization Name
                    let (cand_prefix, cand_vendor) = if parts[0].trim().eq_ignore_ascii_case("MA-L")
                        && parts.len() >= 3
                    {
                        (parts[1], parts[2])
                    } else {
                        (parts[0], parts[1])
                    };
                    if let Some(prefix) = normalize_oui_prefix(cand_prefix) {
                        let clean_v = cand_vendor.trim().trim_matches('"').trim();
                        if !clean_v.is_empty() {
                            map.insert(prefix, clean_v.to_string());
                        }
                    }
                }
            }
        }
    }

    if map.is_empty() {
        return Err("No valid OUI prefix entries found in the selected file.".to_string());
    }

    let label = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| format!("Local OUI DB ({})", n))
        .unwrap_or_else(|| "Custom Local OUI DB".to_string());
    Ok((map, label))
}

pub fn normalize_oui_prefix(raw: &str) -> Option<String> {
    let hex: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect::<String>()
        .to_ascii_uppercase();
    if hex.len() < 6 {
        return None;
    }
    let b = hex.as_bytes();
    Some(format!(
        "{}{}:{}{}:{}{}",
        b[0] as char, b[1] as char, b[2] as char, b[3] as char, b[4] as char, b[5] as char
    ))
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn builtin_oui_map() -> HashMap<String, String> {
    // Representative real IEEE Registration Authority OUI blocks across major consumer,
    // networking, enterprise, hypervisor, and IoT manufacturers.
    let pairs: &[(&str, &str)] = &[
        // Virtualization / Hypervisors
        ("00:50:56", "VMware, Inc."),
        ("00:0C:29", "VMware, Inc."),
        ("00:05:69", "VMware, Inc."),
        ("00:1C:14", "VMware, Inc."),
        ("08:00:27", "Oracle VirtualBox"),
        ("52:54:00", "QEMU / KVM Virtual NIC"),
        ("00:15:5D", "Microsoft Hyper-V"),
        ("00:16:3E", "Xen Virtual NIC"),
        // Apple
        ("00:03:93", "Apple, Inc."),
        ("00:1C:B3", "Apple, Inc."),
        ("04:0C:CE", "Apple, Inc."),
        ("14:10:9F", "Apple, Inc."),
        ("28:CF:DA", "Apple, Inc."),
        ("3C:15:C2", "Apple, Inc."),
        ("5C:F9:38", "Apple, Inc."),
        ("68:A8:6D", "Apple, Inc."),
        ("78:7B:8A", "Apple, Inc."),
        ("88:66:5A", "Apple, Inc."),
        ("A4:83:E7", "Apple, Inc."),
        ("AC:BC:32", "Apple, Inc."),
        ("BC:92:6B", "Apple, Inc."),
        ("D0:25:98", "Apple, Inc."),
        ("DC:A9:04", "Apple, Inc."),
        ("F0:18:98", "Apple, Inc."),
        // Intel / Dell / HP / Lenovo / Microsoft / Realtek / Killer / Qualcomm
        ("00:1B:21", "Intel Corporate"),
        ("3C:97:0E", "Wistron / Intel"),
        ("48:51:B7", "Intel Corporate"),
        ("5C:E0:C5", "Intel Corporate"),
        ("70:85:C2", "ASRock Incorporation"),
        ("8C:EC:4B", "Dell Inc."),
        ("D4:BE:D9", "Dell Inc."),
        ("F8:B1:56", "Dell Inc."),
        ("00:21:5A", "Hewlett Packard"),
        ("3C:D9:2B", "Hewlett Packard"),
        ("B4:B5:2F", "Hewlett Packard"),
        ("20:47:47", "Dell Inc."),
        ("28:D2:44", "LCFC / Lenovo"),
        ("50:7B:9D", "LCFC / Lenovo"),
        ("98:FA:9B", "LCFC / Lenovo"),
        ("00:0D:3A", "Microsoft Corporation"),
        ("28:18:78", "Microsoft Corporation"),
        ("7C:1E:52", "Microsoft Corporation"),
        ("00:E0:4C", "Realtek Semiconductor Corp."),
        ("50:EB:F6", "ASUSTek Computer Inc."),
        ("2C:FD:A1", "ASUSTek Computer Inc."),
        ("04:D4:C4", "ASUSTek Computer Inc."),
        ("B0:6E:BF", "ASUSTek Computer Inc."),
        ("D8:BB:C1", "Micro-Star Intl Co., Ltd."),
        ("E0:D5:5E", "Giga-Byte Technology Co., Ltd."),
        // Routers / APs / Switches
        ("00:09:5B", "Netgear"),
        ("20:E5:2A", "Netgear"),
        ("A0:04:60", "Netgear"),
        ("C4:04:15", "Netgear"),
        ("14:CC:20", "TP-Link Corporation"),
        ("50:C7:BF", "TP-Link Corporation"),
        ("60:E3:27", "TP-Link Corporation"),
        ("84:16:F9", "TP-Link Corporation"),
        ("B0:BE:76", "TP-Link Corporation"),
        ("D8:0D:17", "TP-Link Corporation"),
        ("E8:94:F6", "TP-Link Corporation"),
        ("04:18:D6", "Ubiquiti Inc."),
        ("18:E8:29", "Ubiquiti Inc."),
        ("24:A4:3C", "Ubiquiti Inc."),
        ("44:D9:E7", "Ubiquiti Inc."),
        ("68:72:51", "Ubiquiti Inc."),
        ("74:83:C2", "Ubiquiti Inc."),
        ("80:2A:A8", "Ubiquiti Inc."),
        ("F0:9F:C2", "Ubiquiti Inc."),
        ("FC:EC:DA", "Ubiquiti Inc."),
        ("00:1A:2B", "Ayecom / Cisco Linksys"),
        ("00:1E:58", "D-Link International"),
        ("C0:56:27", "Belkin International / Linksys"),
        ("24:5E:BE", "QNAP Systems, Inc."),
        ("00:11:32", "Synology Incorporated"),
        ("90:09:D0", "Synology Incorporated"),
        ("48:8F:5A", "MikroTikls SIA"),
        ("CC:2D:E0", "MikroTikls SIA"),
        ("D4:CA:6D", "MikroTikls SIA"),
        // Mobile / Smart TV / Printers / IoT / SBC
        ("00:12:FB", "Samsung Electronics"),
        ("18:3A:2D", "Samsung Electronics"),
        ("34:23:BA", "Samsung Electronics"),
        ("50:F5:DA", "Amazon Technologies Inc."),
        ("74:C2:46", "Amazon Technologies Inc."),
        ("F0:27:2D", "Amazon Technologies Inc."),
        ("3C:5A:B4", "Google, Inc."),
        ("54:60:09", "Google, Inc."),
        ("F4:F5:D8", "Google, Inc."),
        ("B8:27:EB", "Raspberry Pi Foundation"),
        ("DC:A6:32", "Raspberry Pi Trading Ltd"),
        ("E4:5F:01", "Raspberry Pi Trading Ltd"),
        ("2C:CF:67", "Raspberry Pi (Trading) Ltd"),
        ("24:0A:C4", "Espressif Inc."),
        ("30:AE:A4", "Espressif Inc."),
        ("7C:DF:A1", "Espressif Inc."),
        ("A4:CF:12", "Espressif Inc."),
        ("00:0E:58", "Sonos, Inc."),
        ("5C:AA:FD", "Sonos, Inc."),
        ("B8:E9:37", "Sonos, Inc."),
        ("B0:A7:37", "Roku, Inc."),
        ("D8:31:34", "Roku, Inc."),
        ("00:1E:8F", "Canon Inc."),
        ("00:80:77", "Brother Industries, Ltd."),
        ("30:05:5C", "Brother Industries, Ltd."),
        ("00:26:AB", "Seiko Epson Corporation"),
        ("00:1B:A9", "Brother Industries, Ltd."),
        ("A8:13:74", "LG Electronics"),
        ("64:BC:0C", "LG Electronics"),
        ("00:19:C5", "Sony Interactive Entertainment"),
        ("00:D9:D1", "Sony Interactive Entertainment"),
        ("98:B6:E9", "Nintendo Co.,Ltd"),
    ];

    let mut map = HashMap::with_capacity(pairs.len());
    for (k, v) in pairs {
        map.insert((*k).to_string(), (*v).to_string());
    }
    map
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_mac_formats_cleanly() {
        assert_eq!(
            normalize_mac("aa-bb-cc-11-22-33").as_deref(),
            Some("AA:BB:CC:11:22:33")
        );
        assert_eq!(
            normalize_mac("aabb.cc11.2233").as_deref(),
            Some("AA:BB:CC:11:22:33")
        );
        assert_eq!(normalize_mac("00:00:00:00:00:00"), None);
        assert_eq!(normalize_mac("ff:ff:ff:ff:ff:ff"), None);
        assert_eq!(normalize_mac("not-a-mac"), None);
    }

    #[test]
    fn detects_locally_administered_randomized_macs() {
        // 02:xx:xx -> bit 1 is set -> randomized / locally administered
        assert!(is_locally_administered_mac("02:11:22:33:44:55"));
        assert!(is_locally_administered_mac("DA:A1:19:01:02:03"));
        // 00:xx:xx or B8:27:EB -> universal IEEE OUI
        assert!(!is_locally_administered_mac("B8:27:EB:12:34:56"));
    }

    #[test]
    fn lookup_returns_known_vendor_and_unknown_fallback() {
        let db = OuiVendorDatabase::with_builtin(None);
        let (vendor, prefix, rand) = db.lookup(Some("b8:27:eb:aa:bb:cc"));
        assert_eq!(vendor, "Raspberry Pi Foundation");
        assert_eq!(prefix.as_deref(), Some("B8:27:EB"));
        assert!(!rand);

        let (unk, prefix_u, rand_u) = db.lookup(Some("00:FE:ED:01:02:03"));
        assert_eq!(unk, "Unknown vendor");
        assert_eq!(prefix_u.as_deref(), Some("00:FE:ED"));
        assert!(!rand_u);
        assert_eq!(
            extract_oui_prefix("b8-27-eb-aa-bb-cc").as_deref(),
            Some("B8:27:EB")
        );
    }
}
