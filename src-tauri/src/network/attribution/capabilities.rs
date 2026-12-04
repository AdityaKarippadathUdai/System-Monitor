use super::super::models::{NetworkAttributionCapabilities, NetworkAttributionStatus};

pub fn status_from_capabilities(
    caps: &NetworkAttributionCapabilities,
    socket_ownership_supported: bool,
    kernel_support: String,
    remediation_hint: Option<String>,
) -> NetworkAttributionStatus {
    let (state, label) = match caps.level.as_str() {
        "full" => ("fully_supported", "Fully Supported"),
        "partial" => ("partially_supported", "Partially Supported"),
        "connections_only" => {
            if !caps.is_elevated
                && caps
                    .limitation_reason
                    .as_deref()
                    .map(|r| {
                        let lower = r.to_lowercase();
                        lower.contains("administrator")
                            || lower.contains("privilege")
                            || lower.contains("permission")
                            || lower.contains("cap_")
                    })
                    .unwrap_or(false)
            {
                ("permission_required", "Permission Required")
            } else {
                ("partially_supported", "Socket Attribution Only")
            }
        }
        "unavailable" => {
            if socket_ownership_supported {
                ("unsupported", "Unsupported Platform")
            } else {
                ("monitoring_unavailable", "Monitoring Unavailable")
            }
        }
        _ => ("monitoring_unavailable", "Monitoring Unavailable"),
    };

    NetworkAttributionStatus {
        state: state.to_string(),
        label: label.to_string(),
        level: caps.level.clone(),
        per_process_bytes_supported: caps.per_process_bytes_supported,
        socket_ownership_supported,
        is_elevated: caps.is_elevated,
        platform_method: caps.platform_method.clone(),
        kernel_support,
        limitation_reason: caps.limitation_reason.clone(),
        remediation_hint,
        unreadable_process_count: caps.unreadable_process_count,
    }
}

pub fn default_unsupported_status() -> (NetworkAttributionCapabilities, NetworkAttributionStatus) {
    let caps = NetworkAttributionCapabilities {
        level: "unavailable".to_string(),
        per_process_bytes_supported: false,
        is_elevated: false,
        platform_method: "Unsupported Platform".to_string(),
        limitation_reason: Some(
            "Per-process network attribution is currently implemented for Linux and Windows."
                .to_string(),
        ),
        unreadable_process_count: 0,
    };
    let status = NetworkAttributionStatus {
        state: "unsupported".to_string(),
        label: "Unsupported Platform".to_string(),
        level: "unavailable".to_string(),
        per_process_bytes_supported: false,
        socket_ownership_supported: false,
        is_elevated: false,
        platform_method: caps.platform_method.clone(),
        kernel_support: "Unsupported OS target".to_string(),
        limitation_reason: caps.limitation_reason.clone(),
        remediation_hint: None,
        unreadable_process_count: 0,
    };
    (caps, status)
}
