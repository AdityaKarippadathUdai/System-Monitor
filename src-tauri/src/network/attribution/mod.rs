pub mod capabilities;
#[cfg(target_os = "linux")]
pub mod linux;
#[cfg(target_os = "windows")]
pub mod windows;

use super::models::PlatformSocketSnapshot;
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
use capabilities::default_unsupported_status;

pub fn collect_platform_sockets() -> PlatformSocketSnapshot {
    #[cfg(target_os = "linux")]
    {
        linux::collect_linux_sockets()
    }
    #[cfg(target_os = "windows")]
    {
        windows::collect_windows_sockets()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        let (capabilities, attribution_status) = default_unsupported_status();
        PlatformSocketSnapshot {
            sockets: Vec::new(),
            capabilities,
            attribution_status,
        }
    }
}
