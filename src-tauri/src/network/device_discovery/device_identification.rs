use super::mac_vendor::OuiVendorDatabase;
use super::models::{
    ConfidenceLevel, DeviceCategory, DeviceIdentificationResult, DeviceService,
};

pub fn identify_device(
    mac: Option<&str>,
    oui_db: &OuiVendorDatabase,
    resolved_hostname: Option<&str>,
    mdns_name: Option<&str>,
    netbios_name: Option<&str>,
    is_gateway: bool,
    observed_services: &[DeviceService],
) -> DeviceIdentificationResult {
    let (vendor, vendor_prefix, mac_randomized) = oui_db.lookup(mac);
    let mut evidence_notes = Vec::new();

    if let Some(ref pfx) = vendor_prefix {
        if mac_randomized {
            evidence_notes.push(format!(
                "MAC {} has IEEE locally-administered bit set (likely OS privacy MAC randomization); OUI vendor is unavailable.",
                pfx
            ));
        } else if vendor != "Unknown vendor" {
            evidence_notes.push(format!(
                "MAC prefix {} matches IEEE OUI '{}' (hardware manufacturer of NIC only; does not determine exact device model).",
                pfx, vendor
            ));
        } else {
            evidence_notes.push(format!("MAC prefix {} is not present in the local OUI table.", pfx));
        }
    }

    let combined_names = format!(
        "{} {} {}",
        resolved_hostname.unwrap_or(""),
        mdns_name.unwrap_or(""),
        netbios_name.unwrap_or("")
    )
    .to_ascii_lowercase();
    let vendor_lower = vendor.to_ascii_lowercase();

    let mut category = DeviceCategory::Unknown;
    let mut os_hint: Option<String> = None;
    let mut confidence = ConfidenceLevel::Low;

    if is_gateway {
        category = DeviceCategory::Router;
        confidence = ConfidenceLevel::High;
        evidence_notes.push("IP matches active OS default gateway route for this interface.".to_string());
    } else if contains_any(
        &combined_names,
        &["printer", "laserjet", "officejet", "epson", "brother", "canon", "ipp"],
    ) || contains_any(&vendor_lower, &["brother", "canon", "seiko epson", "epson"])
        || observed_services.iter().any(|s| s.port == 631 || s.port == 9100)
    {
        category = DeviceCategory::Printer;
        confidence = if combined_names.trim().is_empty() && observed_services.is_empty() {
            ConfidenceLevel::Low
        } else {
            ConfidenceLevel::Medium
        };
        if observed_services.iter().any(|s| s.port == 631 || s.port == 9100) {
            evidence_notes.push("Observed standard printing port (631/9100) reachable locally.".to_string());
        }
    } else if contains_any(&combined_names, &["iphone", "pixel-", "galaxy", "android", "oneplus", "phone"]) {
        category = DeviceCategory::Smartphone;
        confidence = ConfidenceLevel::Medium;
        if combined_names.contains("iphone") {
            os_hint = Some("iOS".to_string());
        } else if combined_names.contains("android") || combined_names.contains("pixel") || combined_names.contains("galaxy") {
            os_hint = Some("Android".to_string());
        }
    } else if contains_any(&combined_names, &["ipad", "tablet", "tab-"]) {
        category = DeviceCategory::Tablet;
        confidence = ConfidenceLevel::Medium;
    } else if contains_any(&combined_names, &["macbook", "thinkpad", "laptop", "xps", "zenbook"]) {
        category = DeviceCategory::Laptop;
        confidence = ConfidenceLevel::Medium;
        if combined_names.contains("macbook") {
            os_hint = Some("macOS".to_string());
        }
    } else if contains_any(&combined_names, &["imac", "mac-mini", "macmini", "desktop", "workstation", "pc"])
        || netbios_name.is_some()
    {
        category = DeviceCategory::Computer;
        confidence = ConfidenceLevel::Medium;
        if netbios_name.is_some() {
            evidence_notes.push("Responded to NetBIOS Name Service query.".to_string());
        }
    } else if contains_any(&combined_names, &["router", "gateway", "openwrt", "pfsense", "opnsense", "fritz", "ubnt", "unifi"])
        || contains_any(&vendor_lower, &["ubiquiti", "mikrotik", "netgear", "tp-link", "d-link", "linksys"])
    {
        category = if combined_names.contains("ap") || combined_names.contains("unifi") {
            DeviceCategory::AccessPoint
        } else {
            DeviceCategory::NetworkEquipment
        };
        confidence = ConfidenceLevel::Medium;
    } else if contains_any(&combined_names, &["bravia", "roku", "chromecast", "appletv", "tv", "shield"])
        || contains_any(&vendor_lower, &["roku", "sonos"])
    {
        category = DeviceCategory::SmartTv;
        confidence = ConfidenceLevel::Medium;
    } else if contains_any(&vendor_lower, &["synology", "qnap", "raspberry pi"])
        || contains_any(&combined_names, &["nas", "server", "proxmox", "raspberrypi", "homelab"])
    {
        category = DeviceCategory::Server;
        confidence = ConfidenceLevel::Medium;
        if combined_names.contains("raspberrypi") || vendor_lower.contains("raspberry pi") {
            os_hint = Some("Linux / Embedded SBC".to_string());
        }
    } else if contains_any(&vendor_lower, &["espressif", "amazon technologies", "google, inc."])
        || contains_any(&combined_names, &["esp-", "shelly", "tasmota", "nest", "echo", "hue"])
    {
        category = DeviceCategory::IotDevice;
        confidence = ConfidenceLevel::Low;
    } else if contains_any(&vendor_lower, &["vmware", "virtualbox", "qemu", "hyper-v", "xen", "intel", "dell", "hewlett packard", "lenovo", "asus", "microsoft", "apple"]) {
        category = DeviceCategory::Computer;
        confidence = ConfidenceLevel::Low;
        if vendor_lower.contains("apple") && resolved_hostname.is_some() {
            os_hint = Some("macOS / Apple OS".to_string());
        }
    }

    if !mac_randomized && category != DeviceCategory::Unknown && resolved_hostname.is_some() && vendor != "Unknown vendor" && confidence == ConfidenceLevel::Low {
        confidence = ConfidenceLevel::Medium;
    }

    DeviceIdentificationResult {
        vendor,
        vendor_prefix,
        mac_randomized,
        category,
        operating_system_hint: os_hint,
        confidence,
        evidence_notes,
    }
}

fn contains_any(haystack: &str, needles: &[&str]) -> bool {
    needles.iter().any(|n| haystack.contains(n))
}
