use super::models::{PacketCapturePermissions, PacketCaptureState};

pub fn inspect_packet_capture_permissions() -> PacketCapturePermissions {
    #[cfg(target_os = "linux")]
    {
        inspect_linux_permissions()
    }
    #[cfg(target_os = "windows")]
    {
        inspect_windows_permissions()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        PacketCapturePermissions {
            available: false,
            status: PacketCaptureState::Unavailable,
            backend: "Unsupported OS".to_string(),
            library_loaded: false,
            is_elevated: false,
            has_capture_capability: false,
            bpf_filter_supported: false,
            pcapng_export_supported: true,
            npcap_installed: None,
            dumpcap_available: None,
            explanation: "Live packet capture is implemented only for Linux and Windows targets."
                .to_string(),
            setup_instructions: Vec::new(),
            guidance_url: None,
        }
    }
}

#[cfg(target_os = "linux")]
fn inspect_linux_permissions() -> PacketCapturePermissions {
    use std::ffi::CString;
    use std::path::Path;

    let is_elevated = unsafe { libc::geteuid() == 0 };
    let cap_eff = read_linux_cap_eff();
    let has_cap_net_raw = is_elevated || (cap_eff & (1u64 << 13)) != 0;
    let has_cap_net_admin = is_elevated || (cap_eff & (1u64 << 12)) != 0;

    let libpcap_candidates = ["libpcap.so.0.8", "libpcap.so.1", "libpcap.so"];
    let mut library_loaded = false;
    for cand in libpcap_candidates {
        if let Ok(cstr) = CString::new(cand) {
            let handle = unsafe { libc::dlopen(cstr.as_ptr(), libc::RTLD_LAZY | libc::RTLD_LOCAL) };
            if !handle.is_null() {
                library_loaded = true;
                unsafe { libc::dlclose(handle) };
                break;
            }
        }
    }

    let dumpcap_available = Some(
        Path::new("/usr/bin/dumpcap").exists()
            || Path::new("/usr/sbin/dumpcap").exists()
            || Path::new("/usr/local/bin/dumpcap").exists(),
    );

    let has_capability = is_elevated || has_cap_net_raw;
    let setup_instructions = vec![
        "Install libpcap runtime if missing (Ubuntu/Debian: sudo apt install libpcap0.8 | Arch Linux: sudo pacman -S libpcap)."
            .to_string(),
        "Grant restricted packet capture capabilities without running the full GUI as root: sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-pro"
            .to_string(),
        "Alternatively on Wireshark-enabled systems, install wireshark-cli/dumpcap and add your user to the 'wireshark' group."
            .to_string(),
    ];

    if has_capability && library_loaded {
        PacketCapturePermissions {
            available: true,
            status: PacketCaptureState::Stopped,
            backend: "libpcap (Linux)".to_string(),
            library_loaded: true,
            is_elevated,
            has_capture_capability: true,
            bpf_filter_supported: true,
            pcapng_export_supported: true,
            npcap_installed: None,
            dumpcap_available,
            explanation: if is_elevated {
                "libpcap loaded with full packet capture privileges (running elevated)."
                    .to_string()
            } else if has_cap_net_admin {
                "libpcap loaded with CAP_NET_RAW + CAP_NET_ADMIN capability (non-root restricted capture)."
                    .to_string()
            } else {
                "libpcap loaded with CAP_NET_RAW capability (promiscuous mode may require CAP_NET_ADMIN)."
                    .to_string()
            },
            setup_instructions,
            guidance_url: None,
        }
    } else if has_capability && !library_loaded {
        PacketCapturePermissions {
            available: true,
            status: PacketCaptureState::Stopped,
            backend: "Linux AF_PACKET (raw socket fallback)".to_string(),
            library_loaded: false,
            is_elevated,
            has_capture_capability: true,
            bpf_filter_supported: false,
            pcapng_export_supported: true,
            npcap_installed: None,
            dumpcap_available,
            explanation: "libpcap.so was not found; falling back to native Linux AF_PACKET raw socket capture. Kernel BPF capture filters require libpcap, while live display filters remain active."
                .to_string(),
            setup_instructions,
            guidance_url: None,
        }
    } else if !library_loaded {
        PacketCapturePermissions {
            available: false,
            status: PacketCaptureState::BackendMissing,
            backend: "libpcap / AF_PACKET unavailable".to_string(),
            library_loaded: false,
            is_elevated,
            has_capture_capability: false,
            bpf_filter_supported: false,
            pcapng_export_supported: true,
            npcap_installed: None,
            dumpcap_available,
            explanation: "Neither libpcap.so nor CAP_NET_RAW packet socket privileges are available. SysMon Pro does not elevate privileges automatically."
                .to_string(),
            setup_instructions,
            guidance_url: None,
        }
    } else {
        PacketCapturePermissions {
            available: false,
            status: PacketCaptureState::PermissionRequired,
            backend: "libpcap (Linux)".to_string(),
            library_loaded: true,
            is_elevated: false,
            has_capture_capability: false,
            bpf_filter_supported: true,
            pcapng_export_supported: true,
            npcap_installed: None,
            dumpcap_available,
            explanation: "libpcap is installed, but this process lacks CAP_NET_RAW permissions to open Linux packet sockets."
                .to_string(),
            setup_instructions,
            guidance_url: None,
        }
    }
}

#[cfg(target_os = "linux")]
fn read_linux_cap_eff() -> u64 {
    let Ok(content) = std::fs::read_to_string("/proc/self/status") else {
        return 0;
    };
    for line in content.lines() {
        if let Some(rest) = line.strip_prefix("CapEff:") {
            if let Ok(mask) = u64::from_str_radix(rest.trim(), 16) {
                return mask;
            }
        }
    }
    0
}

#[cfg(target_os = "windows")]
fn inspect_windows_permissions() -> PacketCapturePermissions {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
    };

    #[link(name = "kernel32")]
    extern "system" {
        fn GetSystemDirectoryW(lpBuffer: *mut u16, uSize: u32) -> u32;
        fn LoadLibraryW(lpLibFileName: *const u16) -> *mut std::ffi::c_void;
        fn FreeLibrary(hLibModule: *mut std::ffi::c_void) -> i32;
    }

    #[link(name = "shell32")]
    extern "system" {
        fn IsUserAnAdmin() -> i32;
    }

    let is_elevated = unsafe { IsUserAnAdmin() != 0 };

    // Check System32\Npcap\wpcap.dll and fallback wpcap.dll
    let mut sys_dir_buf = [0u16; 260];
    let sys_len = unsafe { GetSystemDirectoryW(sys_dir_buf.as_mut_ptr(), 260) } as usize;
    let sys_dir = if sys_len > 0 && sys_len < 260 {
        String::from_utf16_lossy(&sys_dir_buf[..sys_len])
    } else {
        "C:\\Windows\\System32".to_string()
    };

    let npcap_wpcap = format!("{}\\Npcap\\wpcap.dll", sys_dir);
    let mut library_loaded = false;
    for candidate in [&npcap_wpcap, "wpcap.dll"] {
        let wide: Vec<u16> = OsStr::new(candidate)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let h = unsafe { LoadLibraryW(wide.as_ptr()) };
        if !h.is_null() {
            library_loaded = true;
            unsafe { FreeLibrary(h) };
            break;
        }
    }

    let mut npcap_service_present = false;
    let mut npcap_admin_only = false;
    unsafe {
        let subkey: Vec<u16> = OsStr::new("SYSTEM\\CurrentControlSet\\Services\\npcap")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(subkey.as_ptr()),
            0,
            KEY_READ,
            &mut hkey,
        )
        .is_ok()
        {
            npcap_service_present = true;
            let _ = RegCloseKey(hkey);
        }

        let params_key: Vec<u16> =
            OsStr::new("SYSTEM\\CurrentControlSet\\Services\\npcap\\Parameters")
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
        let mut pkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            PCWSTR(params_key.as_ptr()),
            0,
            KEY_READ,
            &mut pkey,
        )
        .is_ok()
        {
            let val_name: Vec<u16> = OsStr::new("AdminOnly")
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            let mut val: u32 = 0;
            let mut size = std::mem::size_of::<u32>() as u32;
            if RegQueryValueExW(
                pkey,
                PCWSTR(val_name.as_ptr()),
                None,
                None,
                Some(&mut val as *mut u32 as *mut u8),
                Some(&mut size),
            )
            .is_ok()
            {
                npcap_admin_only = val != 0;
            }
            let _ = RegCloseKey(pkey);
        }
    }

    let npcap_installed = library_loaded || npcap_service_present;
    let setup_instructions = vec![
        "Download and install Npcap from https://npcap.com/ (SysMon Pro never silently installs kernel drivers)."
            .to_string(),
        "During Npcap installation, leave 'Restrict Npcap driver access to Administrators only' unchecked if you want standard non-admin capture, or run SysMon Pro as Administrator."
            .to_string(),
        "Ensure the 'npcap' kernel service is running (sc query npcap) and click Retry Check."
            .to_string(),
    ];

    if !library_loaded {
        return PacketCapturePermissions {
            available: false,
            status: PacketCaptureState::BackendMissing,
            backend: "Npcap (not installed)".to_string(),
            library_loaded: false,
            is_elevated,
            has_capture_capability: false,
            bpf_filter_supported: false,
            pcapng_export_supported: true,
            npcap_installed: Some(npcap_installed),
            dumpcap_available: None,
            explanation: "Live packet capture on Windows requires Npcap (wpcap.dll was not found). All other SysMon Pro tabs remain fully functional."
                .to_string(),
            setup_instructions,
            guidance_url: Some("https://npcap.com/".to_string()),
        };
    }

    if npcap_admin_only && !is_elevated {
        return PacketCapturePermissions {
            available: false,
            status: PacketCaptureState::PermissionRequired,
            backend: "Npcap (Admin-only mode)".to_string(),
            library_loaded: true,
            is_elevated: false,
            has_capture_capability: false,
            bpf_filter_supported: true,
            pcapng_export_supported: true,
            npcap_installed: Some(true),
            dumpcap_available: None,
            explanation: "Npcap is configured in AdminOnly mode and SysMon Pro is running without Administrator elevation."
                .to_string(),
            setup_instructions,
            guidance_url: Some("https://npcap.com/".to_string()),
        };
    }

    PacketCapturePermissions {
        available: true,
        status: PacketCaptureState::Stopped,
        backend: "Npcap (wpcap.dll)".to_string(),
        library_loaded: true,
        is_elevated,
        has_capture_capability: true,
        bpf_filter_supported: true,
        pcapng_export_supported: true,
        npcap_installed: Some(true),
        dumpcap_available: None,
        explanation: if is_elevated {
            "Npcap wpcap.dll loaded with Administrator privileges.".to_string()
        } else {
            "Npcap wpcap.dll loaded and ready for standard user packet capture.".to_string()
        },
        setup_instructions,
        guidance_url: Some("https://npcap.com/".to_string()),
    }
}
