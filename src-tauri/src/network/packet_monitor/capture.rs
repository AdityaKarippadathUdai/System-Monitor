use super::filters::validate_bpf_expression;
use super::models::PacketDirection;
use super::parser::{DLT_EN10MB, DLT_RAW};
use crate::models::NetworkInterface;
use std::ffi::{c_char, c_int, c_uchar, c_uint, c_void, CStr, CString};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::SyncSender;
use std::sync::Arc;
#[cfg(target_os = "linux")]
use std::time::{SystemTime, UNIX_EPOCH};

pub struct RawCapturedFrame {
    pub timestamp_us: u64,
    pub original_length: u32,
    pub dlt: u32,
    pub direction: PacketDirection,
    pub data: Vec<u8>,
}

pub enum CaptureWorkerMessage {
    Started {
        backend: String,
        link_layer: String,
        bpf_active: Option<String>,
        warning: Option<String>,
    },
    Frame(RawCapturedFrame),
    BackendStats {
        dropped: Option<u64>,
    },
    Error {
        code: String,
        message: String,
        remediation: Option<String>,
    },
    Stopped,
}

#[derive(Clone, Debug)]
pub struct DiscoveredCaptureDevice {
    pub device_name: String,
    pub description: Option<String>,
    pub addresses: Vec<String>,
    pub is_loopback: bool,
    pub is_up: bool,
}

pub struct CaptureSessionParams {
    pub interface: NetworkInterface,
    pub snaplen: u32,
    pub buffer_size_kb: u32,
    pub promiscuous: bool,
    pub bpf_filter: Option<String>,
    pub duration_limit_secs: Option<u64>,
}

// =========================================================================
// Shared libpcap / Npcap (wpcap.dll) ABI definitions
// =========================================================================

#[repr(C)]
struct PcapIf {
    next: *mut PcapIf,
    name: *mut c_char,
    description: *mut c_char,
    addresses: *mut PcapAddr,
    flags: c_uint,
}

#[repr(C)]
struct PcapAddr {
    next: *mut PcapAddr,
    addr: *mut PcapSockAddr,
    netmask: *mut PcapSockAddr,
    broadaddr: *mut PcapSockAddr,
    dstaddr: *mut PcapSockAddr,
}

#[repr(C)]
struct PcapSockAddr {
    sa_family: u16,
    sa_data: [u8; 26],
}

#[cfg(target_os = "linux")]
#[repr(C)]
struct PcapTimeVal {
    tv_sec: libc::time_t,
    tv_usec: libc::suseconds_t,
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct PcapTimeVal {
    tv_sec: i32,
    tv_usec: i32,
}

#[repr(C)]
struct PcapPktHdr {
    ts: PcapTimeVal,
    caplen: u32,
    len: u32,
}

#[repr(C)]
struct PcapStat {
    ps_recv: c_uint,
    ps_drop: c_uint,
    ps_ifdrop: c_uint,
}

#[repr(C)]
struct BpfProgram {
    bf_len: c_uint,
    bf_insns: *mut c_void,
}

type FnFindAllDevs = unsafe extern "C" fn(*mut *mut PcapIf, *mut c_char) -> c_int;
type FnFreeAllDevs = unsafe extern "C" fn(*mut PcapIf);
type FnCreate = unsafe extern "C" fn(*const c_char, *mut c_char) -> *mut c_void;
type FnSetSnaplen = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
type FnSetPromisc = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
type FnSetTimeout = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
type FnSetBufferSize = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
type FnSetImmediateMode = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
type FnActivate = unsafe extern "C" fn(*mut c_void) -> c_int;
type FnCompile =
    unsafe extern "C" fn(*mut c_void, *mut BpfProgram, *const c_char, c_int, u32) -> c_int;
type FnSetFilter = unsafe extern "C" fn(*mut c_void, *mut BpfProgram) -> c_int;
type FnFreeCode = unsafe extern "C" fn(*mut BpfProgram);
type FnDatalink = unsafe extern "C" fn(*mut c_void) -> c_int;
type FnNextEx =
    unsafe extern "C" fn(*mut c_void, *mut *mut PcapPktHdr, *mut *const c_uchar) -> c_int;
type FnStats = unsafe extern "C" fn(*mut c_void, *mut PcapStat) -> c_int;
type FnGetErr = unsafe extern "C" fn(*mut c_void) -> *const c_char;
type FnClose = unsafe extern "C" fn(*mut c_void);

struct PcapApi {
    _lib_handle: *mut c_void,
    findalldevs: FnFindAllDevs,
    freealldevs: FnFreeAllDevs,
    create: FnCreate,
    set_snaplen: FnSetSnaplen,
    set_promisc: FnSetPromisc,
    set_timeout: FnSetTimeout,
    set_buffer_size: FnSetBufferSize,
    set_immediate_mode: Option<FnSetImmediateMode>,
    activate: FnActivate,
    compile: FnCompile,
    setfilter: FnSetFilter,
    freecode: FnFreeCode,
    datalink: FnDatalink,
    next_ex: FnNextEx,
    stats: FnStats,
    geterr: FnGetErr,
    close: FnClose,
}

unsafe impl Send for PcapApi {}

impl Drop for PcapApi {
    fn drop(&mut self) {
        if !self._lib_handle.is_null() {
            #[cfg(target_os = "linux")]
            unsafe {
                libc::dlclose(self._lib_handle);
            }
            #[cfg(target_os = "windows")]
            unsafe {
                #[link(name = "kernel32")]
                extern "system" {
                    fn FreeLibrary(h: *mut c_void) -> i32;
                }
                FreeLibrary(self._lib_handle);
            }
        }
    }
}

#[cfg(target_os = "linux")]
unsafe fn load_symbol<T>(lib: *mut c_void, name: &str) -> Option<T> {
    let cname = CString::new(name).ok()?;
    let ptr = libc::dlsym(lib, cname.as_ptr());
    if ptr.is_null() {
        None
    } else {
        Some(std::mem::transmute_copy(&ptr))
    }
}

#[cfg(target_os = "windows")]
unsafe fn load_symbol<T>(lib: *mut c_void, name: &str) -> Option<T> {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetProcAddress(h: *mut c_void, lpProcName: *const c_char) -> *mut c_void;
    }
    let cname = CString::new(name).ok()?;
    let ptr = GetProcAddress(lib, cname.as_ptr());
    if ptr.is_null() {
        None
    } else {
        Some(std::mem::transmute_copy(&ptr))
    }
}

impl PcapApi {
    fn load() -> Result<Self, String> {
        #[cfg(target_os = "linux")]
        let lib_handle: *mut c_void = {
            let mut found = std::ptr::null_mut();
            for name in ["libpcap.so.0.8", "libpcap.so.1", "libpcap.so"] {
                if let Ok(cname) = CString::new(name) {
                    let h = unsafe { libc::dlopen(cname.as_ptr(), libc::RTLD_LAZY | libc::RTLD_LOCAL) };
                    if !h.is_null() {
                        found = h;
                        break;
                    }
                }
            }
            if found.is_null() {
                return Err("libpcap shared library was not found on this system.".to_string());
            }
            found
        };

        #[cfg(target_os = "windows")]
        let lib_handle: *mut c_void = {
            use std::ffi::OsStr;
            use std::os::windows::ffi::OsStrExt;
            #[link(name = "kernel32")]
            extern "system" {
                fn GetSystemDirectoryW(lpBuffer: *mut u16, uSize: u32) -> u32;
                fn SetDllDirectoryW(lpPathName: *const u16) -> i32;
                fn LoadLibraryW(lpLibFileName: *const u16) -> *mut c_void;
            }
            let mut sys_buf = [0u16; 260];
            let slen = unsafe { GetSystemDirectoryW(sys_buf.as_mut_ptr(), 260) } as usize;
            let sys_dir = if slen > 0 && slen < 260 {
                String::from_utf16_lossy(&sys_buf[..slen])
            } else {
                "C:\\Windows\\System32".to_string()
            };
            let npcap_dir = format!("{}\\Npcap", sys_dir);
            let npcap_dir_w: Vec<u16> = OsStr::new(&npcap_dir)
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            unsafe {
                SetDllDirectoryW(npcap_dir_w.as_ptr());
            }

            let wpcap_path = format!("{}\\wpcap.dll", npcap_dir);
            let mut found = std::ptr::null_mut();
            for cand in [&wpcap_path, "wpcap.dll"] {
                let wide: Vec<u16> = OsStr::new(cand)
                    .encode_wide()
                    .chain(std::iter::once(0))
                    .collect();
                let h = unsafe { LoadLibraryW(wide.as_ptr()) };
                if !h.is_null() {
                    found = h;
                    break;
                }
            }
            unsafe {
                SetDllDirectoryW(std::ptr::null());
            }
            if found.is_null() {
                return Err("Npcap (wpcap.dll) was not found. Install Npcap from https://npcap.com/.".to_string());
            }
            found
        };

        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        let lib_handle: *mut c_void = {
            return Err("Packet capture library is supported only on Linux and Windows.".to_string());
        };

        unsafe {
            let api = Self {
                _lib_handle: lib_handle,
                findalldevs: load_symbol(lib_handle, "pcap_findalldevs")
                    .ok_or_else(|| "Missing pcap_findalldevs symbol".to_string())?,
                freealldevs: load_symbol(lib_handle, "pcap_freealldevs")
                    .ok_or_else(|| "Missing pcap_freealldevs symbol".to_string())?,
                create: load_symbol(lib_handle, "pcap_create")
                    .ok_or_else(|| "Missing pcap_create symbol".to_string())?,
                set_snaplen: load_symbol(lib_handle, "pcap_set_snaplen")
                    .ok_or_else(|| "Missing pcap_set_snaplen symbol".to_string())?,
                set_promisc: load_symbol(lib_handle, "pcap_set_promisc")
                    .ok_or_else(|| "Missing pcap_set_promisc symbol".to_string())?,
                set_timeout: load_symbol(lib_handle, "pcap_set_timeout")
                    .ok_or_else(|| "Missing pcap_set_timeout symbol".to_string())?,
                set_buffer_size: load_symbol(lib_handle, "pcap_set_buffer_size")
                    .ok_or_else(|| "Missing pcap_set_buffer_size symbol".to_string())?,
                set_immediate_mode: load_symbol(lib_handle, "pcap_set_immediate_mode"),
                activate: load_symbol(lib_handle, "pcap_activate")
                    .ok_or_else(|| "Missing pcap_activate symbol".to_string())?,
                compile: load_symbol(lib_handle, "pcap_compile")
                    .ok_or_else(|| "Missing pcap_compile symbol".to_string())?,
                setfilter: load_symbol(lib_handle, "pcap_setfilter")
                    .ok_or_else(|| "Missing pcap_setfilter symbol".to_string())?,
                freecode: load_symbol(lib_handle, "pcap_freecode")
                    .ok_or_else(|| "Missing pcap_freecode symbol".to_string())?,
                datalink: load_symbol(lib_handle, "pcap_datalink")
                    .ok_or_else(|| "Missing pcap_datalink symbol".to_string())?,
                next_ex: load_symbol(lib_handle, "pcap_next_ex")
                    .ok_or_else(|| "Missing pcap_next_ex symbol".to_string())?,
                stats: load_symbol(lib_handle, "pcap_stats")
                    .ok_or_else(|| "Missing pcap_stats symbol".to_string())?,
                geterr: load_symbol(lib_handle, "pcap_geterr")
                    .ok_or_else(|| "Missing pcap_geterr symbol".to_string())?,
                close: load_symbol(lib_handle, "pcap_close")
                    .ok_or_else(|| "Missing pcap_close symbol".to_string())?,
            };
            Ok(api)
        }
    }

    fn list_devices(&self) -> Vec<DiscoveredCaptureDevice> {
        let mut alldevs: *mut PcapIf = std::ptr::null_mut();
        let mut errbuf = [0i8; 256];
        let rc = unsafe { (self.findalldevs)(&mut alldevs, errbuf.as_mut_ptr()) };
        if rc != 0 || alldevs.is_null() {
            return Vec::new();
        }

        let mut devices = Vec::new();
        let mut cur = alldevs;
        while !cur.is_null() {
            let dev = unsafe { &*cur };
            let device_name = if !dev.name.is_null() {
                unsafe { CStr::from_ptr(dev.name) }.to_string_lossy().to_string()
            } else {
                String::new()
            };
            let description = if !dev.description.is_null() {
                let d = unsafe { CStr::from_ptr(dev.description) }
                    .to_string_lossy()
                    .trim()
                    .to_string();
                if d.is_empty() {
                    None
                } else {
                    Some(d)
                }
            } else {
                None
            };

            let mut addresses = Vec::new();
            let mut acur = dev.addresses;
            while !acur.is_null() {
                let a = unsafe { &*acur };
                if !a.addr.is_null() {
                    if let Some(ip) = extract_sockaddr_ip(unsafe { &*a.addr }) {
                        addresses.push(ip);
                    }
                }
                acur = a.next;
            }

            if !device_name.is_empty() {
                devices.push(DiscoveredCaptureDevice {
                    device_name,
                    description,
                    addresses,
                    is_loopback: (dev.flags & 0x1) != 0,
                    is_up: (dev.flags & 0x2) != 0 || (dev.flags & 0x4) != 0,
                });
            }

            cur = dev.next;
        }

        unsafe { (self.freealldevs)(alldevs) };
        devices
    }
}

fn extract_sockaddr_ip(sa: &PcapSockAddr) -> Option<String> {
    match sa.sa_family {
        2 => {
            // AF_INET
            Some(Ipv4Addr::new(sa.sa_data[2], sa.sa_data[3], sa.sa_data[4], sa.sa_data[5]).to_string())
        }
        10 | 23 => {
            // AF_INET6 (Linux=10, Windows=23)
            let mut octets = [0u8; 16];
            octets.copy_from_slice(&sa.sa_data[6..22]);
            Some(Ipv6Addr::from(octets).to_string())
        }
        _ => None,
    }
}

pub fn discover_capture_devices() -> Vec<DiscoveredCaptureDevice> {
    PcapApi::load().map(|api| api.list_devices()).unwrap_or_default()
}

fn find_preferred_device<'a, F>(
    discovered: &'a [DiscoveredCaptureDevice],
    pred: F,
) -> Option<&'a DiscoveredCaptureDevice>
where
    F: Fn(&DiscoveredCaptureDevice) -> bool,
{
    discovered
        .iter()
        .find(|d| d.is_up && pred(d))
        .or_else(|| discovered.iter().find(|d| pred(d)))
}

pub fn resolve_backend_device_name(
    iface: &NetworkInterface,
    discovered: &[DiscoveredCaptureDevice],
) -> Option<String> {
    if discovered.is_empty() {
        return Some(iface.name.clone());
    }

    if let Some(exact) = find_preferred_device(discovered, |d| d.device_name == iface.name) {
        return Some(exact.device_name.clone());
    }

    // Match by IPv4 or IPv6 address (crucial on Windows Npcap \Device\NPF_{GUID})
    if let Some(ip4) = iface.ip4.as_deref() {
        if let Some(by_ip4) = find_preferred_device(discovered, |d| d.addresses.iter().any(|a| a == ip4)) {
            return Some(by_ip4.device_name.clone());
        }
    }
    if let Some(ip6) = iface.ip6.as_deref() {
        if let Some(by_ip6) = find_preferred_device(discovered, |d| d.addresses.iter().any(|a| a == ip6)) {
            return Some(by_ip6.device_name.clone());
        }
    }

    // Match loopback
    if iface.r#type == "loopback" {
        if let Some(lo) = find_preferred_device(discovered, |d| d.is_loopback) {
            return Some(lo.device_name.clone());
        }
    }

    // Match displayName / description substring
    let disp_lower = iface.display_name.to_ascii_lowercase();
    if !disp_lower.is_empty() {
        if let Some(by_desc) = find_preferred_device(discovered, |d| {
            d.description
                .as_deref()
                .map(|desc| {
                    let dl = desc.to_ascii_lowercase();
                    dl.contains(&disp_lower) || disp_lower.contains(&dl)
                })
                .unwrap_or(false)
        }) {
            return Some(by_desc.device_name.clone());
        }
    }

    None
}

pub fn run_capture_session(
    params: CaptureSessionParams,
    stop_flag: Arc<AtomicBool>,
    tx: SyncSender<CaptureWorkerMessage>,
) {
    if let Some(ref bpf) = params.bpf_filter {
        let check = validate_bpf_expression(bpf);
        if !check.valid {
            let _ = tx.send(CaptureWorkerMessage::Error {
                code: "invalid_bpf_filter".to_string(),
                message: check.error.unwrap_or_else(|| "Invalid BPF capture filter.".to_string()),
                remediation: Some("Correct the capture filter syntax or leave it blank to use display filters.".to_string()),
            });
            let _ = tx.send(CaptureWorkerMessage::Stopped);
            return;
        }
    }

    match PcapApi::load() {
        Ok(api) => {
            run_libpcap_capture(api, params, stop_flag, tx);
        }
        Err(load_err) => {
            #[cfg(target_os = "linux")]
            {
                run_linux_af_packet_capture(params, stop_flag, tx, load_err);
            }
            #[cfg(not(target_os = "linux"))]
            {
                let _ = tx.send(CaptureWorkerMessage::Error {
                    code: "backend_missing".to_string(),
                    message: load_err,
                    remediation: Some("Install Npcap from https://npcap.com/ and click Retry Check.".to_string()),
                });
                let _ = tx.send(CaptureWorkerMessage::Stopped);
            }
        }
    }
}

fn run_libpcap_capture(
    api: PcapApi,
    params: CaptureSessionParams,
    stop_flag: Arc<AtomicBool>,
    tx: SyncSender<CaptureWorkerMessage>,
) {
    let discovered = api.list_devices();
    let Some(dev_name) = resolve_backend_device_name(&params.interface, &discovered) else {
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: "interface_unavailable".to_string(),
            message: format!(
                "Interface '{}' is not exposed by the packet capture backend.",
                params.interface.name
            ),
            remediation: Some("Select another active network interface or verify capture driver bindings.".to_string()),
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    };

    let Ok(c_dev) = CString::new(dev_name.clone()) else {
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: "interface_unavailable".to_string(),
            message: "Interface name contains invalid null byte.".to_string(),
            remediation: None,
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    };

    let mut errbuf = [0i8; 256];
    let handle = unsafe { (api.create)(c_dev.as_ptr(), errbuf.as_mut_ptr()) };
    if handle.is_null() {
        let msg = unsafe { CStr::from_ptr(errbuf.as_ptr()) }
            .to_string_lossy()
            .to_string();
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: "capture_open_failed".to_string(),
            message: if msg.is_empty() {
                "Failed to allocate packet capture handle.".to_string()
            } else {
                msg
            },
            remediation: None,
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    }

    unsafe {
        (api.set_snaplen)(handle, params.snaplen.clamp(64, 65535) as c_int);
        (api.set_promisc)(handle, if params.promiscuous { 1 } else { 0 });
        (api.set_timeout)(handle, 150);
        (api.set_buffer_size)(handle, (params.buffer_size_kb.clamp(512, 65536) * 1024) as c_int);
        if let Some(imm) = api.set_immediate_mode {
            imm(handle, 1);
        }
    }

    let act_rc = unsafe { (api.activate)(handle) };
    if act_rc < 0 {
        let err_str = unsafe {
            let ptr = (api.geterr)(handle);
            if ptr.is_null() {
                String::new()
            } else {
                CStr::from_ptr(ptr).to_string_lossy().to_string()
            }
        };
        unsafe { (api.close)(handle) };

        let (code, remediation) = match act_rc {
            -8 => (
                "permission_required",
                Some("Grant CAP_NET_RAW/CAP_NET_ADMIN on Linux or run with Npcap non-admin/Admin access on Windows.".to_string()),
            ),
            -4 | -5 => (
                "interface_unavailable",
                Some("Ensure the selected network interface is connected and active.".to_string()),
            ),
            _ => ("capture_activate_failed", None),
        };
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: code.to_string(),
            message: if err_str.is_empty() {
                format!("Packet capture activation failed (code {}).", act_rc)
            } else {
                err_str
            },
            remediation,
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    }

    let mut warning = if act_rc > 0 {
        Some("Capture backend returned a warning (promiscuous mode may be restricted by driver or Wi-Fi adapter).".to_string())
    } else {
        None
    };

    if params.promiscuous && warning.is_none() {
        warning = Some("Promiscuous mode is enabled; switched Ethernet and Wi-Fi hardware may still restrict frames not addressed to this adapter.".to_string());
    }

    let mut active_bpf: Option<String> = None;
    if let Some(ref bpf) = params.bpf_filter {
        let trimmed = bpf.trim();
        if !trimmed.is_empty() {
            if let Ok(c_filter) = CString::new(trimmed) {
                let mut prog = BpfProgram {
                    bf_len: 0,
                    bf_insns: std::ptr::null_mut(),
                };
                if unsafe { (api.compile)(handle, &mut prog, c_filter.as_ptr(), 1, 0xFFFF_FFFF) } < 0 {
                    let msg = unsafe {
                        let ptr = (api.geterr)(handle);
                        if ptr.is_null() {
                            "Invalid BPF capture filter expression.".to_string()
                        } else {
                            CStr::from_ptr(ptr).to_string_lossy().to_string()
                        }
                    };
                    unsafe { (api.close)(handle) };
                    let _ = tx.send(CaptureWorkerMessage::Error {
                        code: "invalid_bpf_filter".to_string(),
                        message: msg,
                        remediation: Some("Check BPF syntax (examples: 'tcp', 'udp port 53', 'host 1.1.1.1').".to_string()),
                    });
                    let _ = tx.send(CaptureWorkerMessage::Stopped);
                    return;
                }
                let sf_rc = unsafe { (api.setfilter)(handle, &mut prog) };
                unsafe { (api.freecode)(&mut prog) };
                if sf_rc < 0 {
                    unsafe { (api.close)(handle) };
                    let _ = tx.send(CaptureWorkerMessage::Error {
                        code: "invalid_bpf_filter".to_string(),
                        message: "Kernel rejected compiled BPF capture filter.".to_string(),
                        remediation: None,
                    });
                    let _ = tx.send(CaptureWorkerMessage::Stopped);
                    return;
                }
                active_bpf = Some(trimmed.to_string());
            }
        }
    }

    let dlt = unsafe { (api.datalink)(handle) } as u32;
    let link_layer = match dlt {
        1 => "Ethernet (DLT_EN10MB)".to_string(),
        113 => "Linux Cooked (DLT_LINUX_SLL)".to_string(),
        276 => "Linux Cooked v2 (DLT_LINUX_SLL2)".to_string(),
        0 | 108 => "Loopback".to_string(),
        12 | 101 => "Raw IP".to_string(),
        other => format!("DLT {}", other),
    };

    #[cfg(target_os = "linux")]
    let backend_name = "libpcap (Linux)".to_string();
    #[cfg(target_os = "windows")]
    let backend_name = "Npcap (wpcap.dll)".to_string();
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    let backend_name = "libpcap".to_string();

    let _ = tx.send(CaptureWorkerMessage::Started {
        backend: backend_name,
        link_layer,
        bpf_active: active_bpf,
        warning,
    });

    let start_instant = std::time::Instant::now();
    let mut last_stats_at = std::time::Instant::now();
    let local_ip4: Option<IpAddr> = params.interface.ip4.as_deref().and_then(|s| s.parse().ok());
    let local_ip6: Option<IpAddr> = params.interface.ip6.as_deref().and_then(|s| s.parse().ok());
    let local_mac = params.interface.mac.as_deref().map(|s| s.to_ascii_lowercase());

    while !stop_flag.load(Ordering::Relaxed) {
        if let Some(limit_s) = params.duration_limit_secs {
            if limit_s > 0 && start_instant.elapsed().as_secs() >= limit_s {
                break;
            }
        }

        let mut hdr_ptr: *mut PcapPktHdr = std::ptr::null_mut();
        let mut data_ptr: *const c_uchar = std::ptr::null();
        let rc = unsafe { (api.next_ex)(handle, &mut hdr_ptr, &mut data_ptr) };

        if rc == 1 && !hdr_ptr.is_null() && !data_ptr.is_null() {
            let hdr = unsafe { &*hdr_ptr };
            let cap_len = (hdr.caplen as usize).min(params.snaplen as usize).min(65535);
            let bytes = unsafe { std::slice::from_raw_parts(data_ptr, cap_len) }.to_vec();
            let ts_us = (hdr.ts.tv_sec.max(0) as u64) * 1_000_000 + (hdr.ts.tv_usec.max(0) as u64);
            let dir = infer_direction_from_frame(dlt, &bytes, local_mac.as_deref(), local_ip4, local_ip6);
            let _ = tx.try_send(CaptureWorkerMessage::Frame(RawCapturedFrame {
                timestamp_us: ts_us,
                original_length: hdr.len,
                dlt,
                direction: dir,
                data: bytes,
            }));
        } else if rc == -1 {
            let msg = unsafe {
                let ptr = (api.geterr)(handle);
                if ptr.is_null() {
                    "Interface capture stream interrupted.".to_string()
                } else {
                    CStr::from_ptr(ptr).to_string_lossy().to_string()
                }
            };
            let _ = tx.send(CaptureWorkerMessage::Error {
                code: "interface_disconnected".to_string(),
                message: msg,
                remediation: Some("Verify network adapter connectivity and restart capture.".to_string()),
            });
            break;
        } else if rc == -2 {
            break;
        }

        if last_stats_at.elapsed().as_secs() >= 1 {
            last_stats_at = std::time::Instant::now();
            let mut st = PcapStat {
                ps_recv: 0,
                ps_drop: 0,
                ps_ifdrop: 0,
            };
            let dropped = if unsafe { (api.stats)(handle, &mut st) } == 0 {
                Some((st.ps_drop as u64).saturating_add(st.ps_ifdrop as u64))
            } else {
                None
            };
            let _ = tx.try_send(CaptureWorkerMessage::BackendStats { dropped });
        }
    }

    unsafe { (api.close)(handle) };
    let _ = tx.send(CaptureWorkerMessage::Stopped);
}

#[cfg(target_os = "linux")]
fn run_linux_af_packet_capture(
    params: CaptureSessionParams,
    stop_flag: Arc<AtomicBool>,
    tx: SyncSender<CaptureWorkerMessage>,
    libpcap_err: String,
) {
    if let Some(ref bpf) = params.bpf_filter {
        if !bpf.trim().is_empty() {
            let _ = tx.send(CaptureWorkerMessage::Error {
                code: "bpf_requires_libpcap".to_string(),
                message: format!("Kernel BPF capture filters require libpcap ({}).", libpcap_err),
                remediation: Some("Clear the capture filter to use AF_PACKET with live display filters, or install libpcap.".to_string()),
            });
            let _ = tx.send(CaptureWorkerMessage::Stopped);
            return;
        }
    }

    let Ok(c_ifname) = CString::new(params.interface.name.clone()) else {
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: "interface_unavailable".to_string(),
            message: "Invalid interface name.".to_string(),
            remediation: None,
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    };

    let ifindex = unsafe { libc::if_nametoindex(c_ifname.as_ptr()) };
    if ifindex == 0 {
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: "interface_unavailable".to_string(),
            message: format!("Network interface '{}' does not exist or is unreachable.", params.interface.name),
            remediation: None,
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    }

    let fd = unsafe { libc::socket(libc::AF_PACKET, libc::SOCK_RAW, (0x0003u16).to_be() as c_int) };
    if fd < 0 {
        let err = std::io::Error::last_os_error();
        let is_perm = err.raw_os_error() == Some(libc::EPERM) || err.raw_os_error() == Some(libc::EACCES);
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: if is_perm { "permission_required" } else { "capture_open_failed" }.to_string(),
            message: format!("Failed to open Linux AF_PACKET socket: {}", err),
            remediation: if is_perm {
                Some("Run: sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-pro".to_string())
            } else {
                None
            },
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    }

    let mut sll: libc::sockaddr_ll = unsafe { std::mem::zeroed() };
    sll.sll_family = libc::AF_PACKET as u16;
    sll.sll_protocol = (0x0003u16).to_be();
    sll.sll_ifindex = ifindex as c_int;

    let bind_rc = unsafe {
        libc::bind(
            fd,
            (&sll as *const libc::sockaddr_ll) as *const libc::sockaddr,
            std::mem::size_of::<libc::sockaddr_ll>() as libc::socklen_t,
        )
    };
    if bind_rc < 0 {
        let err = std::io::Error::last_os_error();
        unsafe { libc::close(fd) };
        let _ = tx.send(CaptureWorkerMessage::Error {
            code: "interface_unavailable".to_string(),
            message: format!("Failed to bind AF_PACKET to '{}': {}", params.interface.name, err),
            remediation: None,
        });
        let _ = tx.send(CaptureWorkerMessage::Stopped);
        return;
    }

    // 150ms socket timeout so stop signal responds cleanly without polling spin
    let tv = libc::timeval {
        tv_sec: 0,
        tv_usec: 150_000,
    };
    unsafe {
        libc::setsockopt(
            fd,
            libc::SOL_SOCKET,
            libc::SO_RCVTIMEO,
            (&tv as *const libc::timeval) as *const c_void,
            std::mem::size_of::<libc::timeval>() as libc::socklen_t,
        );
    }

    let mut warning = Some(
        "Running Linux AF_PACKET raw socket fallback because libpcap.so was not found. Kernel BPF capture filters require libpcap; display filters are active."
            .to_string(),
    );

    if params.promiscuous {
        let mut mr: libc::packet_mreq = unsafe { std::mem::zeroed() };
        mr.mr_ifindex = ifindex as c_int;
        mr.mr_type = libc::PACKET_MR_PROMISC as u16;
        let rc = unsafe {
            libc::setsockopt(
                fd,
                libc::SOL_PACKET,
                libc::PACKET_ADD_MEMBERSHIP,
                (&mr as *const libc::packet_mreq) as *const c_void,
                std::mem::size_of::<libc::packet_mreq>() as libc::socklen_t,
            )
        };
        if rc < 0 {
            warning = Some("AF_PACKET active; promiscuous mode request was denied by kernel/driver (CAP_NET_ADMIN required).".to_string());
        }
    }

    let _ = tx.send(CaptureWorkerMessage::Started {
        backend: "Linux AF_PACKET (raw socket)".to_string(),
        link_layer: "Ethernet / Raw IP".to_string(),
        bpf_active: None,
        warning,
    });

    let snaplen = params.snaplen.clamp(64, 65535) as usize;
    let mut buf = vec![0u8; 65535];
    let start_instant = std::time::Instant::now();
    let mut last_stats_at = std::time::Instant::now();

    while !stop_flag.load(Ordering::Relaxed) {
        if let Some(limit_s) = params.duration_limit_secs {
            if limit_s > 0 && start_instant.elapsed().as_secs() >= limit_s {
                break;
            }
        }

        let mut from: libc::sockaddr_ll = unsafe { std::mem::zeroed() };
        let mut from_len = std::mem::size_of::<libc::sockaddr_ll>() as libc::socklen_t;
        let n = unsafe {
            libc::recvfrom(
                fd,
                buf.as_mut_ptr() as *mut c_void,
                buf.len(),
                0,
                (&mut from as *mut libc::sockaddr_ll) as *mut libc::sockaddr,
                &mut from_len,
            )
        };

        if n > 0 {
            let orig_len = n as u32;
            let cap_len = (n as usize).min(snaplen);
            let ts_us = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_micros() as u64;

            let dir = match from.sll_pkttype {
                4 => PacketDirection::Outgoing,
                0 | 1 | 2 | 3 => PacketDirection::Incoming,
                _ => PacketDirection::Unknown,
            };
            // ARPHRD_NONE (65534) has raw IP packets without an Ethernet header
            let dlt = if from.sll_hatype == 65534 { DLT_RAW } else { DLT_EN10MB };

            let _ = tx.try_send(CaptureWorkerMessage::Frame(RawCapturedFrame {
                timestamp_us: ts_us,
                original_length: orig_len,
                dlt,
                direction: dir,
                data: buf[..cap_len].to_vec(),
            }));
        } else if n < 0 {
            let err = std::io::Error::last_os_error();
            let raw = err.raw_os_error().unwrap_or(0);
            if raw != libc::EAGAIN && raw != libc::EWOULDBLOCK && raw != libc::EINTR {
                let _ = tx.send(CaptureWorkerMessage::Error {
                    code: "interface_disconnected".to_string(),
                    message: format!("Capture read error on '{}': {}", params.interface.name, err),
                    remediation: Some("Verify interface link status and retry capture.".to_string()),
                });
                break;
            }
        }

        if last_stats_at.elapsed().as_secs() >= 1 {
            last_stats_at = std::time::Instant::now();
            let mut kstats: libc::tpacket_stats = unsafe { std::mem::zeroed() };
            let mut slen = std::mem::size_of::<libc::tpacket_stats>() as libc::socklen_t;
            let dropped = if unsafe {
                libc::getsockopt(
                    fd,
                    libc::SOL_PACKET,
                    libc::PACKET_STATISTICS,
                    (&mut kstats as *mut libc::tpacket_stats) as *mut c_void,
                    &mut slen,
                )
            } == 0
            {
                Some(kstats.tp_drops as u64)
            } else {
                None
            };
            let _ = tx.try_send(CaptureWorkerMessage::BackendStats { dropped });
        }
    }

    unsafe { libc::close(fd) };
    let _ = tx.send(CaptureWorkerMessage::Stopped);
}

fn infer_direction_from_frame(
    dlt: u32,
    bytes: &[u8],
    local_mac: Option<&str>,
    local_ip4: Option<IpAddr>,
    local_ip6: Option<IpAddr>,
) -> PacketDirection {
    if dlt == DLT_EN10MB && bytes.len() >= 14 {
        if let Some(lmac) = local_mac {
            let smac = format!(
                "{:02x}:{:02x}:{:02x}:{:02x}:{:02x}:{:02x}",
                bytes[6], bytes[7], bytes[8], bytes[9], bytes[10], bytes[11]
            );
            let dmac = format!(
                "{:02x}:{:02x}:{:02x}:{:02x}:{:02x}:{:02x}",
                bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]
            );
            if smac == lmac {
                return PacketDirection::Outgoing;
            }
            if dmac == lmac {
                return PacketDirection::Incoming;
            }
        }
        let et = u16::from_be_bytes([bytes[12], bytes[13]]);
        if et == 0x0800 && bytes.len() >= 34 {
            return infer_ip4_dir(&bytes[14..], local_ip4);
        }
        if et == 0x86DD && bytes.len() >= 54 {
            return infer_ip6_dir(&bytes[14..], local_ip6);
        }
    } else if (dlt == DLT_RAW || dlt == 101) && !bytes.is_empty() {
        let ver = bytes[0] >> 4;
        if ver == 4 && bytes.len() >= 20 {
            return infer_ip4_dir(bytes, local_ip4);
        } else if ver == 6 && bytes.len() >= 40 {
            return infer_ip6_dir(bytes, local_ip6);
        }
    }
    PacketDirection::Unknown
}

fn infer_ip4_dir(ip: &[u8], local_ip4: Option<IpAddr>) -> PacketDirection {
    let Some(IpAddr::V4(local)) = local_ip4 else {
        return PacketDirection::Unknown;
    };
    let src = Ipv4Addr::new(ip[12], ip[13], ip[14], ip[15]);
    let dst = Ipv4Addr::new(ip[16], ip[17], ip[18], ip[19]);
    if src == local {
        PacketDirection::Outgoing
    } else if dst == local {
        PacketDirection::Incoming
    } else {
        PacketDirection::Unknown
    }
}

fn infer_ip6_dir(ip: &[u8], local_ip6: Option<IpAddr>) -> PacketDirection {
    let Some(IpAddr::V6(local)) = local_ip6 else {
        return PacketDirection::Unknown;
    };
    let mut s = [0u8; 16];
    let mut d = [0u8; 16];
    s.copy_from_slice(&ip[8..24]);
    d.copy_from_slice(&ip[24..40]);
    if Ipv6Addr::from(s) == local {
        PacketDirection::Outgoing
    } else if Ipv6Addr::from(d) == local {
        PacketDirection::Incoming
    } else {
        PacketDirection::Unknown
    }
}
