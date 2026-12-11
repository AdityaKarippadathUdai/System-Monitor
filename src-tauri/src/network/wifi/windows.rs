#[cfg(target_os = "windows")]
use super::channels::{frequency_to_band, frequency_to_channel};
#[cfg(target_os = "windows")]
use super::models::{WifiInterface, WifiNetwork};
#[cfg(any(target_os = "windows", test))]
use super::models::{WifiSecurity, WifiStandard};
#[cfg(target_os = "windows")]
use super::oui::resolve_vendor_from_bssid;
#[cfg(target_os = "windows")]
use super::permissions::PlatformCapabilityProbe;
#[cfg(any(target_os = "windows", test))]
use super::security::classify_security_label;
#[cfg(target_os = "windows")]
use super::signal::classify_signal;
#[cfg(target_os = "windows")]
use std::collections::HashMap;

#[cfg(target_os = "windows")]
use super::linux::{OsScanFailure, OsScanOutcome, OsWifiConnection};

// =========================================================================
// Shared Windows Wi-Fi enum / IE helpers (available across OSes for tests)
// =========================================================================

#[cfg(any(target_os = "windows", test))]
pub fn map_dot11_phy_type(phy: u32) -> WifiStandard {
    match phy {
        4 => WifiStandard::Dot11a,  // dot11_phy_type_ofdm
        5 => WifiStandard::Dot11b,  // dot11_phy_type_hrdsss
        6 => WifiStandard::Dot11g,  // dot11_phy_type_erp
        7 => WifiStandard::Dot11n,  // dot11_phy_type_ht
        8 => WifiStandard::Dot11ac, // dot11_phy_type_vht
        10 => WifiStandard::Dot11ax, // dot11_phy_type_he
        11 => WifiStandard::Dot11be, // dot11_phy_type_eht
        _ => WifiStandard::Unknown,
    }
}

#[cfg(any(target_os = "windows", test))]
pub fn map_windows_auth_cipher(auth: u32, cipher: u32, security_enabled: bool, one_x: bool) -> (WifiSecurity, Option<String>, String) {
    if !security_enabled || (auth == 1 && cipher == 0) {
        return (WifiSecurity::Open, Some("Open".to_string()), "Open".to_string());
    }
    if cipher == 1 || cipher == 5 {
        return (WifiSecurity::Wep, Some("WEP".to_string()), "WEP".to_string());
    }
    if one_x || auth == 3 || auth == 6 {
        return (
            WifiSecurity::Enterprise,
            Some("802.1X / EAP".to_string()),
            "Enterprise (802.1X)".to_string(),
        );
    }
    let raw = match auth {
        2 => "Open / Shared",
        4 => "WPA-PSK",
        5 => "WPA-None",
        7 => "WPA2-PSK",
        8 => "WPA3-Enterprise 192-bit",
        9 => "WPA3-SAE",
        10 => "OWE",
        11 => "WPA3-Enterprise",
        _ => "Unknown",
    };
    let sec = classify_security_label(raw);
    let auth_method = match auth {
        4 | 7 => Some("PSK".to_string()),
        9 => Some("SAE".to_string()),
        8 | 11 => Some("802.1X / EAP".to_string()),
        10 => Some("OWE".to_string()),
        _ => None,
    };
    (sec, auth_method, raw.to_string())
}

/// Parses 802.11 Information Elements (HT Operation ID=61, VHT Operation ID=192) for channel width in MHz.
#[cfg(any(target_os = "windows", test))]
pub fn parse_ie_channel_width(ies: &[u8]) -> Option<u16> {
    let mut idx = 0usize;
    let mut width: Option<u16> = None;

    while idx + 2 <= ies.len() {
        let id = ies[idx];
        let len = ies[idx + 1] as usize;
        idx += 2;
        if idx + len > ies.len() {
            break;
        }
        let body = &ies[idx..idx + len];

        // HT Operation (61): byte 1 bits 0..1 = secondary channel offset (0 -> 20 MHz, 1/3 -> 40 MHz)
        if id == 61 && body.len() >= 2 {
            let sec_offset = body[1] & 0x03;
            let ht_w = if sec_offset == 1 || sec_offset == 3 { 40 } else { 20 };
            if width.unwrap_or(0) < ht_w {
                width = Some(ht_w);
            }
        }
        // VHT Operation (192): byte 0 channel width (0 -> 20/40, 1 -> 80, 2 -> 160, 3 -> 80+80)
        if id == 192 && !body.is_empty() {
            let vht_w = match body[0] {
                1 => 80,
                2 | 3 => 160,
                _ => 40,
            };
            if width.unwrap_or(0) < vht_w {
                width = Some(vht_w);
            }
        }
        // Extension IE (255) EHT Operation (ext 106) or HE Operation (ext 36)
        if id == 255 && body.len() >= 2 {
            if body[0] == 36 && width.is_none() {
                width = Some(80);
            } else if body[0] == 106 {
                width = Some(160);
            }
        }

        idx += len;
    }

    width
}

#[cfg(target_os = "windows")]
mod native {
    use super::*;
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    #[link(name = "kernel32")]
    extern "system" {
        fn GetSystemDirectoryW(lpBuffer: *mut u16, uSize: u32) -> u32;
        fn LoadLibraryW(lpLibFileName: *const u16) -> *mut c_void;
        fn GetProcAddress(hModule: *mut c_void, lpProcName: *const i8) -> *mut c_void;
        fn FreeLibrary(hLibModule: *mut c_void) -> i32;
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Dot11Ssid {
        u_ssid_length: u32,
        uc_ssid: [u8; 32],
    }

    #[repr(C)]
    struct WlanInterfaceInfo {
        interface_guid: [u8; 16],
        str_interface_description: [u16; 256],
        is_state: u32,
    }

    #[repr(C)]
    struct WlanInterfaceInfoList {
        dw_number_of_items: u32,
        dw_index: u32,
        interface_info: [WlanInterfaceInfo; 1],
    }

    #[repr(C)]
    struct WlanAssociationAttributes {
        dot11_ssid: Dot11Ssid,
        dot11_bss_type: u32,
        dot11_bssid: [u8; 6],
        dot11_phy_type: u32,
        u_dot11_phy_index: u32,
        wlan_signal_quality: u32,
        ul_rx_rate: u32,
        ul_tx_rate: u32,
    }

    #[repr(C)]
    struct WlanSecurityAttributes {
        b_security_enabled: i32,
        b_one_x_enabled: i32,
        dot11_auth_algorithm: u32,
        dot11_cipher_algorithm: u32,
    }

    #[repr(C)]
    struct WlanConnectionAttributes {
        is_state: u32,
        wlan_connection_mode: u32,
        str_profile_name: [u16; 256],
        wlan_association_attributes: WlanAssociationAttributes,
        wlan_security_attributes: WlanSecurityAttributes,
    }

    #[repr(C)]
    struct WlanPhyRadioState {
        dw_phy_index: u32,
        dot11_software_radio_state: u32,
        dot11_hardware_radio_state: u32,
    }

    #[repr(C)]
    struct WlanRadioState {
        dw_number_of_phys: u32,
        phy_radio_state: [WlanPhyRadioState; 64],
    }

    #[repr(C)]
    struct WlanRateSet {
        u_rate_set_length: u32,
        us_rate_set: [u16; 126],
    }

    #[repr(C)]
    struct WlanBssEntry {
        dot11_ssid: Dot11Ssid,
        u_phy_id: u32,
        dot11_bssid: [u8; 6],
        dot11_bss_type: u32,
        dot11_bss_phy_type: u32,
        l_rssi: i32,
        u_link_quality: u32,
        b_in_reg_domain: u8,
        us_beacon_period: u16,
        ull_timestamp: u64,
        ull_host_timestamp: u64,
        us_capability_information: u16,
        ul_ch_center_frequency: u32,
        wlan_rate_set: WlanRateSet,
        ul_ie_offset: u32,
        ul_ie_size: u32,
    }

    #[repr(C)]
    struct WlanBssList {
        dw_total_size: u32,
        dw_number_of_items: u32,
        wlan_bss_entries: [WlanBssEntry; 1],
    }

    #[repr(C)]
    struct WlanAvailableNetwork {
        str_profile_name: [u16; 256],
        dot11_ssid: Dot11Ssid,
        dot11_bss_type: u32,
        u_number_of_bssids: u32,
        b_network_connectable: i32,
        wlan_not_connectable_reason: u32,
        u_number_of_phy_types: u32,
        dot11_phy_types: [u32; 8],
        b_more_phy_types: i32,
        wlan_signal_quality: u32,
        b_security_enabled: i32,
        dot11_default_auth_algorithm: u32,
        dot11_default_cipher_algorithm: u32,
        dw_flags: u32,
        dw_reserved: u32,
    }

    #[repr(C)]
    struct WlanAvailableNetworkList {
        dw_number_of_items: u32,
        dw_index: u32,
        network: [WlanAvailableNetwork; 1],
    }

    type FnWlanOpenHandle = unsafe extern "system" fn(u32, *mut c_void, *mut u32, *mut *mut c_void) -> u32;
    type FnWlanCloseHandle = unsafe extern "system" fn(*mut c_void, *mut c_void) -> u32;
    type FnWlanEnumInterfaces = unsafe extern "system" fn(*mut c_void, *mut c_void, *mut *mut WlanInterfaceInfoList) -> u32;
    type FnWlanQueryInterface = unsafe extern "system" fn(*mut c_void, *const [u8; 16], u32, *mut c_void, *mut u32, *mut *mut c_void, *mut u32) -> u32;
    type FnWlanScan = unsafe extern "system" fn(*mut c_void, *const [u8; 16], *const Dot11Ssid, *const c_void, *mut c_void) -> u32;
    type FnWlanGetNetworkBssList = unsafe extern "system" fn(*mut c_void, *const [u8; 16], *const Dot11Ssid, u32, i32, *mut c_void, *mut *mut WlanBssList) -> u32;
    type FnWlanGetAvailableNetworkList = unsafe extern "system" fn(*mut c_void, *const [u8; 16], u32, *mut c_void, *mut *mut WlanAvailableNetworkList) -> u32;
    type FnWlanFreeMemory = unsafe extern "system" fn(*mut c_void);

    struct WlanApi {
        module: *mut c_void,
        open_handle: FnWlanOpenHandle,
        close_handle: FnWlanCloseHandle,
        enum_interfaces: FnWlanEnumInterfaces,
        query_interface: FnWlanQueryInterface,
        scan: FnWlanScan,
        get_bss_list: FnWlanGetNetworkBssList,
        get_avail_list: FnWlanGetAvailableNetworkList,
        free_memory: FnWlanFreeMemory,
    }

    impl Drop for WlanApi {
        fn drop(&mut self) {
            if !self.module.is_null() {
                unsafe { FreeLibrary(self.module); }
            }
        }
    }

    unsafe fn load_sym<T>(module: *mut c_void, name: &[u8]) -> Option<T> {
        let p = GetProcAddress(module, name.as_ptr() as *const i8);
        if p.is_null() {
            None
        } else {
            Some(std::mem::transmute_copy(&p))
        }
    }

    impl WlanApi {
        fn load() -> Result<Self, String> {
            unsafe {
                let mut sys_buf = [0u16; 260];
                let slen = GetSystemDirectoryW(sys_buf.as_mut_ptr(), 260) as usize;
                let sys_dir = if slen > 0 && slen < 260 {
                    String::from_utf16_lossy(&sys_buf[..slen])
                } else {
                    "C:\\Windows\\System32".to_string()
                };
                let dll_path = format!("{}\\wlanapi.dll", sys_dir);
                let wide: Vec<u16> = OsStr::new(&dll_path)
                    .encode_wide()
                    .chain(std::iter::once(0))
                    .collect();
                let module = LoadLibraryW(wide.as_ptr());
                if module.is_null() {
                    return Err("wlanapi.dll could not be loaded".to_string());
                }

                let open_handle = load_sym(module, b"WlanOpenHandle\0").ok_or("Missing WlanOpenHandle")?;
                let close_handle = load_sym(module, b"WlanCloseHandle\0").ok_or("Missing WlanCloseHandle")?;
                let enum_interfaces = load_sym(module, b"WlanEnumInterfaces\0").ok_or("Missing WlanEnumInterfaces")?;
                let query_interface = load_sym(module, b"WlanQueryInterface\0").ok_or("Missing WlanQueryInterface")?;
                let scan = load_sym(module, b"WlanScan\0").ok_or("Missing WlanScan")?;
                let get_bss_list = load_sym(module, b"WlanGetNetworkBssList\0").ok_or("Missing WlanGetNetworkBssList")?;
                let get_avail_list = load_sym(module, b"WlanGetAvailableNetworkList\0").ok_or("Missing WlanGetAvailableNetworkList")?;
                let free_memory = load_sym(module, b"WlanFreeMemory\0").ok_or("Missing WlanFreeMemory")?;

                Ok(Self {
                    module,
                    open_handle,
                    close_handle,
                    enum_interfaces,
                    query_interface,
                    scan,
                    get_bss_list,
                    get_avail_list,
                    free_memory,
                })
            }
        }
    }

    struct ClientHandle<'a> {
        api: &'a WlanApi,
        handle: *mut c_void,
    }

    impl<'a> Drop for ClientHandle<'a> {
        fn drop(&mut self) {
            if !self.handle.is_null() {
                unsafe { (self.api.close_handle)(self.handle, ptr::null_mut()); }
            }
        }
    }

    fn utf16_to_string(slice: &[u16]) -> String {
        let len = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
        String::from_utf16_lossy(&slice[..len]).trim().to_string()
    }

    fn ssid_to_option(ssid: &Dot11Ssid) -> Option<String> {
        let len = (ssid.u_ssid_length as usize).min(32);
        if len == 0 {
            return None;
        }
        let slice = &ssid.uc_ssid[..len];
        if slice.iter().all(|&b| b == 0) {
            return None;
        }
        Some(String::from_utf8_lossy(slice).to_string())
    }

    fn fmt_bssid(bytes: &[u8; 6]) -> Option<String> {
        if bytes.iter().all(|&b| b == 0) {
            return None;
        }
        Some(format!(
            "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
            bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]
        ))
    }

    fn query_radio_enabled(api: &WlanApi, handle: *mut c_void, guid: &[u8; 16]) -> Option<bool> {
        unsafe {
            let mut size = 0u32;
            let mut ptr_data: *mut c_void = ptr::null_mut();
            let err = (api.query_interface)(handle, guid, 5, ptr::null_mut(), &mut size, &mut ptr_data, ptr::null_mut());
            if err != 0 || ptr_data.is_null() {
                return None;
            }
            let radio = &*(ptr_data as *const WlanRadioState);
            let count = (radio.dw_number_of_phys as usize).min(64);
            let mut any_on = false;
            for i in 0..count {
                let st = &radio.phy_radio_state[i];
                if st.dot11_software_radio_state == 1 && st.dot11_hardware_radio_state == 1 {
                    any_on = true;
                }
            }
            (api.free_memory)(ptr_data);
            Some(any_on)
        }
    }

    pub fn probe_capabilities_and_interfaces() -> PlatformCapabilityProbe {
        let Ok(api) = WlanApi::load() else {
            return PlatformCapabilityProbe {
                interfaces: Vec::new(),
                radio_enabled: None,
                network_manager_available: None,
                iw_available: None,
                wlan_api_available: Some(false),
                wlan_service_running: Some(false),
                permission_denied: false,
                backend: "Windows Native Wi-Fi (wlanapi.dll)".to_string(),
                notes: vec!["wlanapi.dll unavailable.".to_string()],
            };
        };

        let mut neg = 0u32;
        let mut handle: *mut c_void = ptr::null_mut();
        let rc = unsafe { (api.open_handle)(2, ptr::null_mut(), &mut neg, &mut handle) };
        if rc != 0 || handle.is_null() {
            return PlatformCapabilityProbe {
                interfaces: Vec::new(),
                radio_enabled: None,
                network_manager_available: None,
                iw_available: None,
                wlan_api_available: Some(true),
                wlan_service_running: Some(false),
                permission_denied: rc == 5,
                backend: "Windows Native Wi-Fi (wlanapi.dll)".to_string(),
                notes: vec![format!("WlanOpenHandle returned error code {}", rc)],
            };
        }
        let client = ClientHandle { api: &api, handle };

        let mut list_ptr: *mut WlanInterfaceInfoList = ptr::null_mut();
        let enum_rc = unsafe { (api.enum_interfaces)(client.handle, ptr::null_mut(), &mut list_ptr) };
        if enum_rc != 0 || list_ptr.is_null() {
            return PlatformCapabilityProbe {
                interfaces: Vec::new(),
                radio_enabled: None,
                network_manager_available: None,
                iw_available: None,
                wlan_api_available: Some(true),
                wlan_service_running: Some(true),
                permission_denied: enum_rc == 5,
                backend: "Windows Native Wi-Fi (wlanapi.dll)".to_string(),
                notes: vec![],
            };
        }

        let mut interfaces = Vec::new();
        let mut overall_radio: Option<bool> = None;

        unsafe {
            let count = (*list_ptr).dw_number_of_items as usize;
            let items = std::slice::from_raw_parts((*list_ptr).interface_info.as_ptr(), count);
            for info in items {
                let desc = utf16_to_string(&info.str_interface_description);
                let name = if desc.is_empty() { "Wi-Fi".to_string() } else { desc.clone() };
                let radio = query_radio_enabled(&api, client.handle, &info.interface_guid);
                if radio == Some(true) {
                    overall_radio = Some(true);
                } else if overall_radio.is_none() {
                    overall_radio = radio;
                }
                let connected = info.is_state == 1;
                let state_label = match info.is_state {
                    1 => "connected",
                    4 => "disconnected",
                    5 => "associating",
                    6 => "scanning",
                    7 => "authenticating",
                    _ => "ready",
                }
                .to_string();

                interfaces.push(WifiInterface {
                    name: name.clone(),
                    display_name: desc,
                    mac: None,
                    driver: None,
                    is_up: connected || radio.unwrap_or(true),
                    radio_enabled: radio,
                    connected,
                    supports_scan: radio.unwrap_or(true),
                    supports_6ghz: None,
                    backend: "Windows Native Wi-Fi (wlanapi.dll)".to_string(),
                    state_label,
                });
            }
            (api.free_memory)(list_ptr as *mut c_void);
        }

        PlatformCapabilityProbe {
            interfaces,
            radio_enabled: overall_radio,
            network_manager_available: None,
            iw_available: None,
            wlan_api_available: Some(true),
            wlan_service_running: Some(true),
            permission_denied: false,
            backend: "Windows Native Wi-Fi (wlanapi.dll)".to_string(),
            notes: Vec::new(),
        }
    }

    pub fn read_current_connection(iface_name: &str, now_ms: u64) -> Option<OsWifiConnection> {
        let api = WlanApi::load().ok()?;
        let mut neg = 0u32;
        let mut handle: *mut c_void = ptr::null_mut();
        if unsafe { (api.open_handle)(2, ptr::null_mut(), &mut neg, &mut handle) } != 0 || handle.is_null() {
            return None;
        }
        let client = ClientHandle { api: &api, handle };

        let mut list_ptr: *mut WlanInterfaceInfoList = ptr::null_mut();
        if unsafe { (api.enum_interfaces)(client.handle, ptr::null_mut(), &mut list_ptr) } != 0 || list_ptr.is_null() {
            return None;
        }

        let mut selected_guid: Option<[u8; 16]> = None;
        let mut selected_desc = iface_name.to_string();
        let mut is_connected_state = false;

        unsafe {
            let count = (*list_ptr).dw_number_of_items as usize;
            let items = std::slice::from_raw_parts((*list_ptr).interface_info.as_ptr(), count);
            for info in items {
                let desc = utf16_to_string(&info.str_interface_description);
                if desc.eq_ignore_ascii_case(iface_name) || iface_name.is_empty() || selected_guid.is_none() {
                    selected_guid = Some(info.interface_guid);
                    if !desc.is_empty() {
                        selected_desc = desc;
                    }
                    is_connected_state = info.is_state == 1;
                    if selected_desc.eq_ignore_ascii_case(iface_name) {
                        break;
                    }
                }
            }
            (api.free_memory)(list_ptr as *mut c_void);
        }

        let guid = selected_guid?;
        if !is_connected_state {
            return Some(OsWifiConnection {
                interface_name: selected_desc,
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

        let mut size = 0u32;
        let mut conn_ptr: *mut c_void = ptr::null_mut();
        if unsafe { (api.query_interface)(client.handle, &guid, 7, ptr::null_mut(), &mut size, &mut conn_ptr, ptr::null_mut()) } != 0 || conn_ptr.is_null() {
            return None;
        }

        let conn_attr = unsafe { &*(conn_ptr as *const WlanConnectionAttributes) };
        let assoc = &conn_attr.wlan_association_attributes;
        let sec_attr = &conn_attr.wlan_security_attributes;

        let ssid = ssid_to_option(&assoc.dot11_ssid);
        let bssid = fmt_bssid(&assoc.dot11_bssid);
        let signal_percent = Some((assoc.wlan_signal_quality as u8).min(100));
        let rx_rate = if assoc.ul_rx_rate > 0 { Some(assoc.ul_rx_rate / 1000) } else { None };
        let tx_rate = if assoc.ul_tx_rate > 0 { Some(assoc.ul_tx_rate / 1000) } else { None };
        let standard = map_dot11_phy_type(assoc.dot11_phy_type);
        let (security, auth_method, sec_raw) = map_windows_auth_cipher(
            sec_attr.dot11_auth_algorithm,
            sec_attr.dot11_cipher_algorithm,
            sec_attr.b_security_enabled != 0,
            sec_attr.b_one_x_enabled != 0,
        );
        unsafe { (api.free_memory)(conn_ptr); }

        // Query channel & BSS list for exact RSSI and center frequency
        let mut chan_size = 0u32;
        let mut chan_ptr: *mut c_void = ptr::null_mut();
        let mut channel: Option<u16> = None;
        if unsafe { (api.query_interface)(client.handle, &guid, 8, ptr::null_mut(), &mut chan_size, &mut chan_ptr, ptr::null_mut()) } == 0 && !chan_ptr.is_null() {
            let ch = unsafe { *(chan_ptr as *const u32) };
            if ch > 0 {
                channel = Some(ch as u16);
            }
            unsafe { (api.free_memory)(chan_ptr); }
        }

        let mut rssi_dbm: Option<i32> = None;
        let mut frequency_mhz: Option<u32> = None;
        let mut channel_width_mhz: Option<u16> = None;

        if let Ok(bss_nets) = read_bss_entries(&api, client.handle, &guid, &selected_desc, now_ms) {
            if let Some(matched) = bss_nets.iter().find(|n| bssid.is_some() && n.bssid == bssid) {
                rssi_dbm = matched.rssi_dbm;
                frequency_mhz = matched.frequency_mhz;
                channel_width_mhz = matched.channel_width_mhz;
                if channel.is_none() {
                    channel = matched.channel;
                }
            }
        }

        Some(OsWifiConnection {
            interface_name: selected_desc,
            connected: true,
            status_label: "Connected".to_string(),
            hidden_ssid: ssid.is_none(),
            ssid,
            bssid,
            signal_percent,
            rssi_dbm,
            frequency_mhz,
            channel,
            channel_width_mhz,
            standard,
            security,
            security_raw: Some(sec_raw),
            auth_method,
            link_speed_mbps: tx_rate.or(rx_rate),
            rx_rate_mbps: rx_rate,
            tx_rate_mbps: tx_rate,
        })
    }

    pub fn scan_networks(
        iface_name: &str,
        trigger_rescan: bool,
        now_ms: u64,
    ) -> Result<OsScanOutcome, OsScanFailure> {
        let api = WlanApi::load().map_err(OsScanFailure::Unavailable)?;
        let mut neg = 0u32;
        let mut handle: *mut c_void = ptr::null_mut();
        let rc = unsafe { (api.open_handle)(2, ptr::null_mut(), &mut neg, &mut handle) };
        if rc != 0 || handle.is_null() {
            return Err(OsScanFailure::Unavailable(format!(
                "Unable to open Windows WLAN AutoConfig handle (code {})",
                rc
            )));
        }
        let client = ClientHandle { api: &api, handle };

        let mut list_ptr: *mut WlanInterfaceInfoList = ptr::null_mut();
        let enum_rc = unsafe { (api.enum_interfaces)(client.handle, ptr::null_mut(), &mut list_ptr) };
        if enum_rc != 0 || list_ptr.is_null() {
            return Err(OsScanFailure::NoAdapter(
                "Failed to enumerate Windows WLAN interfaces.".to_string(),
            ));
        }

        let mut selected_guid: Option<[u8; 16]> = None;
        let mut selected_desc = iface_name.to_string();
        unsafe {
            let count = (*list_ptr).dw_number_of_items as usize;
            let items = std::slice::from_raw_parts((*list_ptr).interface_info.as_ptr(), count);
            for info in items {
                let desc = utf16_to_string(&info.str_interface_description);
                if desc.eq_ignore_ascii_case(iface_name) || iface_name.is_empty() || selected_guid.is_none() {
                    selected_guid = Some(info.interface_guid);
                    if !desc.is_empty() {
                        selected_desc = desc;
                    }
                    if selected_desc.eq_ignore_ascii_case(iface_name) {
                        break;
                    }
                }
            }
            (api.free_memory)(list_ptr as *mut c_void);
        }

        let Some(guid) = selected_guid else {
            return Err(OsScanFailure::NoAdapter(
                "No wireless interface found on Windows host.".to_string(),
            ));
        };

        if query_radio_enabled(&api, client.handle, &guid) == Some(false) {
            return Err(OsScanFailure::WifiDisabled(
                "Wi-Fi radio is turned off on this adapter.".to_string(),
            ));
        }

        let mut warning: Option<String> = None;
        if trigger_rescan {
            let scan_rc = unsafe {
                (api.scan)(client.handle, &guid, ptr::null(), ptr::null(), ptr::null_mut())
            };
            if scan_rc == 5 {
                return Err(OsScanFailure::PermissionDenied(
                    "Windows denied Wi-Fi scan (ERROR_ACCESS_DENIED). Enable Location access for desktop apps in Windows Privacy Settings.".to_string(),
                ));
            } else if scan_rc != 0 {
                warning = Some(format!("WlanScan returned code {}; showing cached BSS results.", scan_rc));
            } else {
                // Brief non-long wait for driver BSS cache refresh
                std::thread::sleep(std::time::Duration::from_millis(650));
            }
        }

        let nets = read_bss_entries(&api, client.handle, &guid, &selected_desc, now_ms)
            .map_err(OsScanFailure::Unavailable)?;

        Ok(OsScanOutcome {
            networks: nets,
            warning,
        })
    }

    fn read_bss_entries(
        api: &WlanApi,
        handle: *mut c_void,
        guid: &[u8; 16],
        iface_name: &str,
        now_ms: u64,
    ) -> Result<Vec<WifiNetwork>, String> {
        let mut avail_map: HashMap<String, (WifiSecurity, Option<String>, String, bool)> = HashMap::new();
        let mut avail_ptr: *mut WlanAvailableNetworkList = ptr::null_mut();
        if unsafe { (api.get_avail_list)(handle, guid, 0x0000_0003, ptr::null_mut(), &mut avail_ptr) } == 0 && !avail_ptr.is_null() {
            unsafe {
                let count = (*avail_ptr).dw_number_of_items as usize;
                let items = std::slice::from_raw_parts((*avail_ptr).network.as_ptr(), count);
                for item in items {
                    let ssid_key = ssid_to_option(&item.dot11_ssid).unwrap_or_default();
                    let is_connected = (item.dw_flags & 1) != 0;
                    let (sec, auth_m, raw) = map_windows_auth_cipher(
                        item.dot11_default_auth_algorithm,
                        item.dot11_default_cipher_algorithm,
                        item.b_security_enabled != 0,
                        false,
                    );
                    avail_map.insert(ssid_key, (sec, auth_m, raw, is_connected));
                }
                (api.free_memory)(avail_ptr as *mut c_void);
            }
        }

        let mut bss_ptr: *mut WlanBssList = ptr::null_mut();
        let rc = unsafe { (api.get_bss_list)(handle, guid, ptr::null(), 3, 1, ptr::null_mut(), &mut bss_ptr) };
        if rc != 0 || bss_ptr.is_null() {
            return Err(format!("WlanGetNetworkBssList failed (code {})", rc));
        }

        let mut nets = Vec::new();
        unsafe {
            let count = (*bss_ptr).dw_number_of_items as usize;
            let entries = std::slice::from_raw_parts((*bss_ptr).wlan_bss_entries.as_ptr(), count);
            for entry in entries {
                let ssid_opt = ssid_to_option(&entry.dot11_ssid);
                let hidden_ssid = ssid_opt.is_none();
                let ssid = ssid_opt.clone().unwrap_or_else(|| "Hidden Network".to_string());
                let bssid = fmt_bssid(&entry.dot11_bssid);

                let frequency_mhz = if entry.ul_ch_center_frequency > 0 {
                    Some(entry.ul_ch_center_frequency / 1000)
                } else {
                    None
                };
                let band = frequency_to_band(frequency_mhz);
                let channel = frequency_to_channel(frequency_mhz);
                let rssi_dbm = Some(entry.l_rssi);
                let signal_percent = Some((entry.u_link_quality as u8).min(100));
                let quality = classify_signal(rssi_dbm, signal_percent);
                let standard = map_dot11_phy_type(entry.dot11_bss_phy_type);

                let width_mhz = if entry.ul_ie_size > 0
                    && entry.ul_ie_size < 65536
                    && entry.ul_ie_offset as usize >= std::mem::size_of::<WlanBssEntry>()
                {
                    let base = (entry as *const WlanBssEntry) as *const u8;
                    let ie_slice = std::slice::from_raw_parts(
                        base.add(entry.ul_ie_offset as usize),
                        entry.ul_ie_size as usize,
                    );
                    parse_ie_channel_width(ie_slice)
                } else {
                    None
                };

                let (security, auth_method, security_raw, connected) = avail_map
                    .get(&ssid_opt.unwrap_or_default())
                    .cloned()
                    .map(|(s, a, r, c)| (s, a, Some(r), c))
                    .unwrap_or_else(|| {
                        let privacy = (entry.us_capability_information & 0x0010) != 0;
                        if privacy {
                            (WifiSecurity::Unknown, None, Some("Encrypted (Privacy bit)".to_string()), false)
                        } else {
                            (WifiSecurity::Open, Some("None (Open)".to_string()), Some("Open".to_string()), false)
                        }
                    });

                let vendor_res = resolve_vendor_from_bssid(bssid.as_deref());
                let id = bssid
                    .clone()
                    .unwrap_or_else(|| format!("{}:{}:{}", iface_name, ssid, frequency_mhz.unwrap_or(0)));

                nets.push(WifiNetwork {
                    id,
                    ssid,
                    hidden_ssid,
                    bssid,
                    signal_percent,
                    signal_quality: quality,
                    signal_quality_label: quality.label().to_string(),
                    rssi_dbm,
                    frequency_mhz,
                    channel,
                    channel_width_mhz: width_mhz,
                    band,
                    band_label: band.label().to_string(),
                    security,
                    security_label: security.label().to_string(),
                    security_raw,
                    auth_method,
                    standard,
                    standard_label: standard.label().to_string(),
                    max_rate_mbps: None,
                    interface_name: iface_name.to_string(),
                    connected,
                    currently_observed: true,
                    first_seen_ms: now_ms,
                    last_seen_ms: now_ms,
                    vendor: vendor_res.vendor,
                    vendor_is_known: vendor_res.is_known,
                    mac_randomized_or_local: vendor_res.is_locally_administered,
                });
            }
            (api.free_memory)(bss_ptr as *mut c_void);
        }

        Ok(nets)
    }
}

#[cfg(target_os = "windows")]
pub use native::{probe_capabilities_and_interfaces, read_current_connection, scan_networks};
