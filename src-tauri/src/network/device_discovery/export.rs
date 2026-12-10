use super::models::{DeviceExportResult, DeviceExportScope, DeviceStatus, NetworkDevice};
use std::fs;
use std::path::{Component, Path, PathBuf};

pub fn export_devices(
    devices: &[NetworkDevice],
    file_path: &str,
    format: &str,
    scope: DeviceExportScope,
    selected_ids: &[String],
) -> DeviceExportResult {
    let norm_format = match format.trim().to_ascii_lowercase().as_str() {
        "csv" => "csv",
        "json" => "json",
        _ => {
            return DeviceExportResult {
                success: false,
                format: format.to_string(),
                scope: scope_label(scope).to_string(),
                path: file_path.to_string(),
                records_exported: 0,
                bytes_written: 0,
                error: Some("Unsupported export format. Expected 'csv' or 'json'.".to_string()),
            };
        }
    };

    let clean_path = match validate_export_path(file_path, norm_format) {
        Ok(p) => p,
        Err(err) => {
            return DeviceExportResult {
                success: false,
                format: norm_format.to_string(),
                scope: scope_label(scope).to_string(),
                path: file_path.to_string(),
                records_exported: 0,
                bytes_written: 0,
                error: Some(err),
            };
        }
    };

    let filtered: Vec<&NetworkDevice> = devices
        .iter()
        .filter(|d| match scope {
            DeviceExportScope::All => true,
            DeviceExportScope::Online => d.availability.status == DeviceStatus::Online,
            DeviceExportScope::Unknown => d.is_unknown,
            DeviceExportScope::Selected => selected_ids.iter().any(|id| id == &d.id),
        })
        .collect();

    let payload = if norm_format == "json" {
        match serde_json::to_string_pretty(&filtered) {
            Ok(s) => s,
            Err(e) => {
                return DeviceExportResult {
                    success: false,
                    format: norm_format.to_string(),
                    scope: scope_label(scope).to_string(),
                    path: clean_path.display().to_string(),
                    records_exported: 0,
                    bytes_written: 0,
                    error: Some(e.to_string()),
                };
            }
        }
    } else {
        build_devices_csv(&filtered)
    };

    if let Some(parent) = clean_path.parent() {
        let _ = fs::create_dir_all(parent);
    }

    match fs::write(&clean_path, payload.as_bytes()) {
        Ok(_) => DeviceExportResult {
            success: true,
            format: norm_format.to_string(),
            scope: scope_label(scope).to_string(),
            path: clean_path.display().to_string(),
            records_exported: filtered.len(),
            bytes_written: payload.len() as u64,
            error: None,
        },
        Err(e) => DeviceExportResult {
            success: false,
            format: norm_format.to_string(),
            scope: scope_label(scope).to_string(),
            path: clean_path.display().to_string(),
            records_exported: 0,
            bytes_written: 0,
            error: Some(e.to_string()),
        },
    }
}

pub fn build_devices_csv(devices: &[&NetworkDevice]) -> String {
    let mut out = String::from(
        "id,displayName,status,ipv4Address,ipv6Address,macAddress,macRandomized,vendor,resolvedHostname,hostnameSource,category,confidence,interfaceName,isGateway,lastResponseMs,uptimePercentage,isTrusted,isUnknown,firstSeenMs,lastSeenMs\n",
    );
    for d in devices {
        let row = [
            csv_escape(&d.id),
            csv_escape(&d.display_name),
            csv_escape(d.availability.status.as_str()),
            csv_escape(d.network.ipv4_address.as_deref().unwrap_or("")),
            csv_escape(d.network.ipv6_address.as_deref().unwrap_or("")),
            csv_escape(d.network.mac_address.as_deref().unwrap_or("")),
            d.identity.mac_randomized.to_string(),
            csv_escape(&d.identity.vendor),
            csv_escape(d.identity.resolved_hostname.as_deref().unwrap_or("")),
            csv_escape(&format!("{:?}", d.identity.hostname_source).to_ascii_lowercase()),
            csv_escape(d.identity.effective_category.as_str()),
            csv_escape(&format!("{:?}", d.identity.identification_confidence).to_ascii_lowercase()),
            csv_escape(&d.network.interface_name),
            d.network.is_gateway.to_string(),
            d.availability
                .last_response_ms
                .map(|v| format!("{:.2}", v))
                .unwrap_or_default(),
            d.availability
                .uptime_percentage
                .map(|v| format!("{:.1}", v))
                .unwrap_or_default(),
            d.is_trusted.to_string(),
            d.is_unknown.to_string(),
            d.first_seen_ms.to_string(),
            d.last_seen_ms.to_string(),
        ]
        .join(",");
        out.push_str(&row);
        out.push('\n');
    }
    out
}

fn csv_escape(val: &str) -> String {
    if val.contains(',') || val.contains('"') || val.contains('\n') || val.contains('\r') {
        format!("\"{}\"", val.replace('"', "\"\""))
    } else {
        val.to_string()
    }
}

fn scope_label(scope: DeviceExportScope) -> &'static str {
    match scope {
        DeviceExportScope::All => "all",
        DeviceExportScope::Online => "online",
        DeviceExportScope::Unknown => "unknown",
        DeviceExportScope::Selected => "selected",
    }
}

fn validate_export_path(raw: &str, ext: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err("Export file path cannot be empty.".to_string());
    }
    let path = Path::new(trimmed);
    for comp in path.components() {
        if matches!(comp, Component::ParentDir) {
            return Err("Path traversal ('..') is not allowed in export paths.".to_string());
        }
    }
    let mut final_path = if path.is_absolute() {
        path.to_path_buf()
    } else {
        let base = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        base.join("Downloads").join(path)
    };
    let expected_suffix = format!(".{}", ext);
    if !final_path
        .to_string_lossy()
        .to_ascii_lowercase()
        .ends_with(&expected_suffix)
    {
        final_path.set_extension(ext);
    }
    Ok(final_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::models::*;

    #[test]
    fn rejects_parent_traversal_and_formats_csv() {
        let d = NetworkDevice {
            id: "dev-1".to_string(),
            display_name: "Router, Main".to_string(),
            identity: DeviceIdentity {
                mac_address: Some("14:CC:20:01:02:03".to_string()),
                mac_randomized: false,
                vendor: "TP-Link Corporation".to_string(),
                vendor_prefix: Some("14:CC:20".to_string()),
                resolved_hostname: Some("router.lan".to_string()),
                hostname_source: HostnameSource::ReverseDns,
                custom_name: None,
                device_category: DeviceCategory::Router,
                user_category: None,
                effective_category: DeviceCategory::Router,
                operating_system_hint: None,
                identification_confidence: ConfidenceLevel::High,
                evidence_notes: vec![],
            },
            network: DeviceNetworkInformation {
                ipv4_address: Some("192.168.1.1".to_string()),
                ipv6_address: None,
                previous_ipv4_addresses: vec![],
                mac_address: Some("14:CC:20:01:02:03".to_string()),
                previous_mac_addresses: vec![],
                interface_name: "eth0".to_string(),
                subnet: Some("192.168.1.0/24".to_string()),
                is_gateway: true,
                is_local_host: false,
                discovery_source: "neighbor".to_string(),
                discovery_sources: vec!["neighbor".to_string()],
                reverse_dns: Some("router.lan".to_string()),
                mdns_name: None,
                netbios_name: None,
            },
            availability: DeviceAvailability {
                status: DeviceStatus::Online,
                last_response_ms: Some(1.2),
                uptime_percentage: Some(100.0),
                sample_count: 5,
                successful_probes: 5,
                ..Default::default()
            },
            observed_services: vec![],
            first_seen_ms: 100,
            last_seen_ms: 200,
            is_new: false,
            is_unknown: false,
            ip_changed_recently: false,
            mac_changed_recently: false,
            is_trusted: true,
            is_ignored: false,
            is_favorite: true,
            notes: String::new(),
        };

        let res = export_devices(&[d.clone()], "../evil.csv", "csv", DeviceExportScope::All, &[]);
        assert!(!res.success);

        let csv = build_devices_csv(&[&d]);
        assert!(csv.contains("\"Router, Main\""));
        assert!(csv.contains("192.168.1.1"));
        assert!(csv.contains("TP-Link Corporation"));
    }
}
