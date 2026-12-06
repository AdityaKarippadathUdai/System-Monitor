use super::models::{WifiCapabilities, WifiCapabilityStatus, WifiInterface};

#[derive(Debug, Clone)]
pub struct PlatformCapabilityProbe {
    pub interfaces: Vec<WifiInterface>,
    pub radio_enabled: Option<bool>,
    pub network_manager_available: Option<bool>,
    pub iw_available: Option<bool>,
    pub wlan_api_available: Option<bool>,
    pub wlan_service_running: Option<bool>,
    pub permission_denied: bool,
    pub backend: String,
    pub notes: Vec<String>,
}

pub fn evaluate_capabilities(probe: PlatformCapabilityProbe) -> WifiCapabilities {
    let is_linux = cfg!(target_os = "linux");
    let is_windows = cfg!(target_os = "windows");

    if !is_linux && !is_windows {
        return WifiCapabilities {
            status: WifiCapabilityStatus::UnsupportedApi,
            status_label: "Unsupported Platform".to_string(),
            supported: false,
            can_scan: false,
            radio_enabled: None,
            network_manager_available: None,
            iw_available: None,
            wlan_api_available: Some(false),
            backend: probe.backend,
            limitation_reason: Some(
                "Native Wi-Fi analysis is currently supported on Linux and Windows hosts."
                    .to_string(),
            ),
            setup_instructions: vec![],
            interfaces: probe.interfaces,
        };
    }

    if is_windows && probe.wlan_api_available == Some(false) {
        return WifiCapabilities {
            status: WifiCapabilityStatus::WlanAutoconfigUnavailable,
            status_label: "WLAN AutoConfig Unavailable".to_string(),
            supported: false,
            can_scan: false,
            radio_enabled: probe.radio_enabled,
            network_manager_available: None,
            iw_available: None,
            wlan_api_available: Some(false),
            backend: probe.backend,
            limitation_reason: Some(
                "Windows Native Wi-Fi API (wlanapi.dll / WlanSvc) is unavailable or disabled."
                    .to_string(),
            ),
            setup_instructions: vec![
                "Ensure the 'WLAN AutoConfig' (Wlansvc) Windows service is running.".to_string(),
                "Verify a Wi-Fi adapter is installed and enabled in Device Manager.".to_string(),
            ],
            interfaces: probe.interfaces,
        };
    }

    if is_windows && probe.wlan_service_running == Some(false) {
        return WifiCapabilities {
            status: WifiCapabilityStatus::WlanAutoconfigUnavailable,
            status_label: "WLAN AutoConfig Service Stopped".to_string(),
            supported: false,
            can_scan: false,
            radio_enabled: probe.radio_enabled,
            network_manager_available: None,
            iw_available: None,
            wlan_api_available: probe.wlan_api_available,
            backend: probe.backend,
            limitation_reason: Some(
                "Windows WLAN AutoConfig service (Wlansvc) is not currently running.".to_string(),
            ),
            setup_instructions: vec![
                "Open Services (services.msc), locate 'WLAN AutoConfig', and start the service."
                    .to_string(),
            ],
            interfaces: probe.interfaces,
        };
    }

    if probe.interfaces.is_empty() {
        let mut instructions = Vec::new();
        if is_linux {
            instructions.push(
                "Confirm a wireless adapter is attached and recognized (`ls /sys/class/net` or `iw dev`)."
                    .to_string(),
            );
            if probe.network_manager_available == Some(false) && probe.iw_available == Some(false) {
                instructions.push(
                    "Install NetworkManager (`nmcli`) or `iw` for full wireless scanning."
                        .to_string(),
                );
            }
        } else if is_windows {
            instructions.push(
                "Confirm your Wi-Fi adapter is enabled in Windows Network Connections and Location access for desktop apps is permitted if scans return empty."
                    .to_string(),
            );
        }

        return WifiCapabilities {
            status: WifiCapabilityStatus::NoWirelessAdapter,
            status_label: "No Wireless Adapter Detected".to_string(),
            supported: false,
            can_scan: false,
            radio_enabled: probe.radio_enabled,
            network_manager_available: probe.network_manager_available,
            iw_available: probe.iw_available,
            wlan_api_available: probe.wlan_api_available,
            backend: probe.backend,
            limitation_reason: Some(
                probe
                    .notes
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "No IEEE 802.11 wireless interface was detected on this host.".to_string()),
            ),
            setup_instructions: instructions,
            interfaces: probe.interfaces,
        };
    }

    if probe.radio_enabled == Some(false) {
        return WifiCapabilities {
            status: WifiCapabilityStatus::WifiDisabled,
            status_label: "Wi-Fi Radio Disabled".to_string(),
            supported: true,
            can_scan: false,
            radio_enabled: Some(false),
            network_manager_available: probe.network_manager_available,
            iw_available: probe.iw_available,
            wlan_api_available: probe.wlan_api_available,
            backend: probe.backend,
            limitation_reason: Some(
                "The wireless radio is turned off (software toggle or hardware kill switch)."
                    .to_string(),
            ),
            setup_instructions: if is_linux {
                vec![
                    "Enable Wi-Fi via desktop network settings or `nmcli radio wifi on`."
                        .to_string(),
                    "Check `rfkill list` if a hardware switch is blocking the radio.".to_string(),
                ]
            } else {
                vec!["Turn on Wi-Fi in Windows Quick Settings or Settings > Network & internet."
                    .to_string()]
            },
            interfaces: probe.interfaces,
        };
    }

    if probe.permission_denied {
        return WifiCapabilities {
            status: WifiCapabilityStatus::ScanPermissionRequired,
            status_label: "Scan Permission Required".to_string(),
            supported: true,
            can_scan: false,
            radio_enabled: probe.radio_enabled,
            network_manager_available: probe.network_manager_available,
            iw_available: probe.iw_available,
            wlan_api_available: probe.wlan_api_available,
            backend: probe.backend,
            limitation_reason: Some(
                "Active Wi-Fi scanning requires additional OS permissions on this host."
                    .to_string(),
            ),
            setup_instructions: if is_linux {
                vec![
                    "Ensure your user is authorized with NetworkManager (`org.freedesktop.NetworkManager.wifi.scan`) or grant CAP_NET_ADMIN for direct `iw` active scans."
                        .to_string(),
                ]
            } else {
                vec![
                    "Enable Settings > Privacy & security > Location > 'Let desktop apps access your location' in Windows 10/11."
                        .to_string(),
                ]
            },
            interfaces: probe.interfaces,
        };
    }

    if is_linux
        && probe.network_manager_available == Some(false)
        && probe.iw_available == Some(false)
    {
        return WifiCapabilities {
            status: WifiCapabilityStatus::NetworkManagerUnavailable,
            status_label: "Limited Linux Telemetry (No nmcli/iw)".to_string(),
            supported: true,
            can_scan: false,
            radio_enabled: probe.radio_enabled,
            network_manager_available: Some(false),
            iw_available: Some(false),
            wlan_api_available: None,
            backend: probe.backend,
            limitation_reason: Some(
                "Wireless interface detected, but neither `nmcli` (NetworkManager) nor `iw` is installed for nearby network scanning."
                    .to_string(),
            ),
            setup_instructions: vec![
                "Install `networkmanager` or `iw` to enable active nearby Wi-Fi network scanning."
                    .to_string(),
            ],
            interfaces: probe.interfaces,
        };
    }

    let any_connected = probe.interfaces.iter().any(|i| i.connected);
    let can_scan = probe.interfaces.iter().any(|i| i.supports_scan);

    if !any_connected && !can_scan {
        return WifiCapabilities {
            status: WifiCapabilityStatus::ScanUnavailable,
            status_label: "Wi-Fi Scan Unavailable".to_string(),
            supported: true,
            can_scan: false,
            radio_enabled: probe.radio_enabled,
            network_manager_available: probe.network_manager_available,
            iw_available: probe.iw_available,
            wlan_api_available: probe.wlan_api_available,
            backend: probe.backend,
            limitation_reason: Some(
                probe
                    .notes
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "Scanning is currently unavailable for the detected wireless adapter.".to_string()),
            ),
            setup_instructions: vec![],
            interfaces: probe.interfaces,
        };
    }

    WifiCapabilities {
        status: WifiCapabilityStatus::WifiSupported,
        status_label: if any_connected {
            "Wi-Fi Ready (Connected)".to_string()
        } else {
            "Wi-Fi Ready (Disconnected)".to_string()
        },
        supported: true,
        can_scan,
        radio_enabled: probe.radio_enabled,
        network_manager_available: probe.network_manager_available,
        iw_available: probe.iw_available,
        wlan_api_available: probe.wlan_api_available,
        backend: probe.backend,
        limitation_reason: if probe.notes.is_empty() {
            None
        } else {
            Some(probe.notes.join(" "))
        },
        setup_instructions: vec![],
        interfaces: probe.interfaces,
    }
}
