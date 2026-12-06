/// Local compact IEEE OUI prefix registry for Wi-Fi access points & NIC vendors.
/// Never performs external network lookups or sends BSSIDs outside the local machine.

#[derive(Debug, Clone)]
pub struct VendorResolution {
    pub vendor: String,
    pub is_known: bool,
    pub is_locally_administered: bool,
}

pub fn normalize_bssid(raw: &str) -> Option<String> {
    let hex_only: String = raw
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect::<String>()
        .to_ascii_uppercase();
    if hex_only.len() != 12 {
        return None;
    }
    let bytes = hex_only.as_bytes();
    let formatted = format!(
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
        bytes[11] as char
    );
    Some(formatted)
}

pub fn resolve_vendor_from_bssid(bssid: Option<&str>) -> VendorResolution {
    let Some(raw) = bssid else {
        return VendorResolution {
            vendor: "Unknown vendor".to_string(),
            is_known: false,
            is_locally_administered: false,
        };
    };

    let Some(norm) = normalize_bssid(raw) else {
        return VendorResolution {
            vendor: "Unknown vendor".to_string(),
            is_known: false,
            is_locally_administered: false,
        };
    };

    let first_octet = u8::from_str_radix(&norm[0..2], 16).unwrap_or(0);
    let is_local = (first_octet & 0x02) != 0;
    let prefix = &norm[0..8];

    if let Some(name) = lookup_oui(prefix) {
        return VendorResolution {
            vendor: name.to_string(),
            is_known: true,
            is_locally_administered: is_local,
        };
    }

    VendorResolution {
        vendor: if is_local {
            "Unknown vendor (Locally administered MAC)".to_string()
        } else {
            "Unknown vendor".to_string()
        },
        is_known: false,
        is_locally_administered: is_local,
    }
}

fn lookup_oui(prefix: &str) -> Option<&'static str> {
    match prefix {
        // Ubiquiti Networks
        "00:15:6D" | "00:27:22" | "04:18:D6" | "18:E8:29" | "24:5A:4C" | "24:A4:3C"
        | "44:D9:E7" | "68:72:51" | "68:D7:9A" | "70:A7:41" | "74:83:C2" | "74:AC:B9"
        | "78:45:58" | "78:8A:20" | "80:2A:A8" | "B4:FB:E4" | "DC:9F:DB" | "E0:63:DA"
        | "F0:9F:C2" | "FC:EC:DA" => Some("Ubiquiti Inc."),

        // Cisco Systems / Cisco Meraki / Linksys
        "00:00:0C" | "00:01:42" | "00:0A:B7" | "00:14:BF" | "00:18:0A" | "00:1D:71"
        | "00:23:69" | "00:24:97" | "00:26:CB" | "00:3A:9A" | "00:40:96" | "00:62:EC"
        | "0C:8D:DB" | "2C:3F:0B" | "34:56:FE" | "40:B7:F3" | "58:AC:78" | "68:CA:E4"
        | "70:DF:2F" | "88:15:44" | "AC:17:C8" | "C8:D7:19" | "E0:55:3D" => Some("Cisco Systems / Meraki"),

        // Aruba / HPE
        "00:0B:86" | "00:1A:1E" | "00:24:6C" | "04:BD:88" | "18:64:72" | "20:4C:03"
        | "24:DE:C6" | "40:E3:D6" | "6C:F3:7F" | "70:3A:0E" | "80:8D:B7" | "94:B4:0F"
        | "9C:1C:12" | "AC:A3:1E" | "D8:C7:C8" => Some("Aruba (HPE)"),

        // TP-Link Technologies
        "00:31:92" | "0C:80:63" | "10:FE:ED" | "14:CC:20" | "14:EB:B6" | "18:D6:C7"
        | "1C:3B:F3" | "28:87:BA" | "30:B5:C2" | "34:60:F9" | "3C:52:A1" | "40:ED:00"
        | "50:C7:BF" | "54:AF:97" | "60:32:B1" | "64:66:B3" | "70:4F:57" | "74:DA:88"
        | "84:16:F9" | "90:F6:52" | "98:DA:C4" | "A8:42:A1" | "B0:4E:26" | "B0:95:75"
        | "C0:06:C3" | "C0:25:E9" | "D8:07:B6" | "E4:FA:C4" | "EC:08:6B" | "F4:F2:6D" => Some("TP-Link"),

        // ASUS
        "00:0C:6E" | "00:1E:8C" | "04:42:1A" | "04:92:26" | "04:D4:C4" | "08:60:6E"
        | "10:7B:44" | "10:BF:48" | "14:DD:A9" | "18:31:BF" | "1C:87:2C" | "24:4B:FE"
        | "2C:4D:54" | "2C:FD:A1" | "30:5A:3A" | "38:D5:47" | "3C:7C:3F" | "40:B0:76"
        | "50:46:5D" | "54:A0:50" | "60:45:CB" | "70:8B:CD" | "74:D0:2B" | "88:D7:F6"
        | "9C:5C:8E" | "AC:22:0B" | "AC:9E:17" | "B0:6E:BF" | "BC:EE:7B" | "D4:5D:64"
        | "E0:3F:49" | "F0:2F:74" => Some("ASUSTek Computer"),

        // Netgear
        "00:09:5B" | "00:0F:B5" | "00:14:6C" | "00:1E:2A" | "00:24:B2" | "00:26:F2"
        | "08:BD:43" | "10:0C:6B" | "10:DA:43" | "20:0C:C8" | "28:C6:8E" | "2C:30:33"
        | "30:46:9A" | "38:94:ED" | "44:94:FC" | "6C:B0:CE" | "84:1B:5E" | "9C:3D:CF"
        | "A0:04:60" | "A4:2B:8C" | "B0:39:56" | "C0:3F:0E" | "C4:04:15" | "DC:EF:09"
        | "E0:46:9A" | "E4:F4:C6" => Some("Netgear"),

        // D-Link
        "00:0D:88" | "00:15:E9" | "00:1B:11" | "00:22:B0" | "00:26:5A" | "1C:7E:E5"
        | "28:10:7B" | "34:08:04" | "5C:D9:98" | "78:54:2E" | "84:C9:B2" | "90:94:E4"
        | "B8:A3:86" | "C8:BE:19" | "EC:22:80" | "F0:7D:68" => Some("D-Link"),

        // Apple
        "00:03:93" | "00:17:F2" | "00:1E:C2" | "00:23:12" | "04:0C:CE" | "0C:4D:E9"
        | "18:EE:69" | "28:CF:DA" | "3C:07:54" | "40:6C:8F" | "54:26:96" | "60:F8:1D"
        | "70:56:81" | "88:66:5A" | "A4:83:E7" | "AC:BC:32" | "D0:03:4B" | "F0:18:98" => Some("Apple Inc."),

        // Google / Nest
        "1C:F2:9A" | "30:FD:38" | "3C:5A:B4" | "48:D6:D5" | "54:60:09" | "6C:AD:F8"
        | "7C:D9:5C" | "94:EB:2C" | "A4:77:33" | "D4:F5:47" | "E4:F0:42" | "F4:F5:D8" => Some("Google LLC"),

        // Amazon / eero
        "0C:47:C9" | "18:74:2E" | "34:D2:70" | "44:65:0D" | "68:54:FD" | "74:C2:46"
        | "78:D2:94" | "84:D6:D0" | "A0:02:DC" | "CC:F7:35" | "DC:EF:CA" => Some("Amazon / eero"),

        // Intel / Broadcom / Qualcomm / Realtek / MediaTek
        "00:1B:77" | "00:21:6A" | "3C:A9:F4" | "48:51:B7" | "60:6C:66" | "80:86:F2"
        | "8C:8D:28" | "A4:4C:C8" | "DC:53:60" | "F8:63:3F" => Some("Intel Corporate"),
        "00:10:18" | "00:90:4C" | "20:10:7A" => Some("Broadcom"),
        "00:03:7F" | "00:13:74" | "8C:FD:F0" => Some("Qualcomm Atheros"),
        "00:E0:4C" | "52:54:00" => Some("Realtek / Virtual NIC"),

        // MikroTik / Ruckus / Juniper Mist / AVM FRITZ!Box / Huawei / Xiaomi
        "00:0C:42" | "18:FD:74" | "2C:C8:1B" | "48:8F:5A" | "4C:5E:0C" | "64:D1:54"
        | "74:4D:28" | "B8:69:F4" | "CC:2D:E0" | "D4:CA:6D" | "E4:8D:8C" => Some("MikroTik"),
        "00:1F:41" | "24:C9:A1" | "50:A7:33" | "58:93:96" | "74:91:1A" | "C4:10:8A" => Some("Ruckus Wireless"),
        "5C:5B:35" | "D4:20:B0" => Some("Juniper Mist"),
        "00:04:0E" | "08:96:D7" | "24:65:11" | "34:31:C4" | "38:10:D5" | "7C:FF:4D"
        | "9C:C7:A6" | "BC:05:43" | "C8:0E:14" | "E0:28:6D" => Some("AVM (FRITZ!Box)"),
        "00:E0:FC" | "04:F9:38" | "10:47:80" | "24:09:95" | "48:46:FB" | "70:72:3C"
        | "88:28:B3" | "C8:D1:5E" | "E0:24:7F" => Some("Huawei"),
        "04:CF:8C" | "18:59:36" | "28:6C:07" | "34:CE:00" | "50:64:2B" | "64:09:80"
        | "78:11:DC" | "8C:BE:BE" | "F0:B4:29" => Some("Xiaomi Communications"),

        // Espressif / Raspberry Pi
        "18:FE:34" | "24:0A:C4" | "30:AE:A4" | "7C:9E:BD" | "A4:CF:12" | "BC:DD:C2" => Some("Espressif"),
        "2C:CF:67" | "B8:27:EB" | "D8:3A:DD" | "DC:A6:32" | "E4:5F:01" => Some("Raspberry Pi"),

        _ => None,
    }
}
