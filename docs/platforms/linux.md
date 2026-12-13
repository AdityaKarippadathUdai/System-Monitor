# Linux Overview

SysMon Pro natively supports **Ubuntu**, **Debian**, **Arch Linux**, and **Fedora** using pure-Rust `#[cfg(target_os = "linux")]` collectors paired with standard `/proc`, `/sys`, Netlink, and GTK/WebKitGTK runtime primitives.

## Native Linux Telemetry Sources

| Subsystem | Linux Kernel / Userspace Source | Root Required? |
|---|---|---|
| **CPU** | `sysinfo`, `/sys/devices/system/cpu/cpu*/cpufreq`, `/sys/devices/system/cpu/cpu0/cache`, `/sys/class/hwmon`, `/proc/loadavg` | No |
| **Memory** | `/proc/meminfo` (`MemTotal`, `MemAvailable`, `Cached`, `Buffers`, `SwapTotal`, `Committed_AS`) | No |
| **GPU** | NVIDIA (`nvml-wrapper` / `nvidia-smi`), AMD (`amdgpu` `/sys/class/drm` + `hwmon`), Intel (`i915`/`xe` `drm`) | No |
| **Disk** | `sysinfo::Disks`, `/proc/diskstats`, `/sys/block/*/queue/rotational`, NVMe `hwmon` sensors | No |
| **Battery** | `/sys/class/power_supply/BAT*` (`capacity`, `status`, `energy_now`/`power_now`) | No |
| **Network Interfaces** | `/sys/class/net/*` + `libc::getifaddrs` | No |
| **Application Attribution** | `/proc/net/{tcp,tcp6,udp,udp6}` + `/proc/<pid>/fd` | Own user PIDs; root/`CAP_DAC_READ_SEARCH` for all users' FDs |
| **Packet & DNS Capture** | `libpcap.so` (BPF) or `AF_PACKET` (`SOCK_RAW`) fallback | `cap_net_raw,cap_net_admin=eip` |
| **Wi-Fi Analyzer** | `nmcli`, `iw`, `/proc/net/wireless`, `/sys/class/rfkill` | Standard PolicyKit (`NetworkManager`) or `CAP_NET_ADMIN` for `iw` |
| **Device Discovery** | Netlink `RTM_GETNEIGH`, `/proc/net/arp`, `ip neigh`, OS `ping`, mDNS/NetBIOS | No |
| **Autostart** | `~/.config/autostart/sysmon-pro.desktop` (XDG Autostart) | No |
| **FPS Telemetry** | MangoHud CSV logs (`MANGOHUD_LOG`, `~/.local/share/MangoHud`) | No |

## Packet Capture Permissions (`setcap`)

SysMon Pro **never executes `sudo` or modifies binary capabilities silently**. To enable **Packet Monitor** and live **DNS Monitor** capture for your normal desktop user:

```bash
# Check installed binary path (Ubuntu/Debian uses sysmon-desktop; Arch uses sysmon-pro)
which sysmon-desktop || which sysmon-pro

# Grant raw socket & net admin capabilities (Ubuntu / Debian)
sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-desktop

# Or on Arch Linux:
sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-pro
```

Verify active capabilities in `/proc/self/status` or via:

```bash
getcap /usr/bin/sysmon-desktop
```

## X11 vs. Wayland Considerations

SysMon Pro detects `$XDG_SESSION_TYPE` and `$WAYLAND_DISPLAY` and reports `displayServer` + `desktopEnvironment` on Overview and System Details:

- **X11 Sessions**: Full support for global keyboard shortcuts (`ToggleDashboard`, `ToggleWidget`, `ToggleGamingMode`, `ToggleOverlay`, `ToggleClickThrough`), always-on-top Floating Widget, Desktop Overlay, and `libayatana-appindicator3` tray icon.
- **Wayland Sessions**: Dashboard, system tray, and telemetry operate normally, while OS compositor security disables X11 global hotkeys (`global_shortcuts_supported: false`) and window positioning behaves per Wayland compositor policy.
- **GNOME Shell Tray Icons**: Recent GNOME versions hide AppIndicator tray icons unless an extension such as **AppIndicator and KStatusNotifierItem Support** is enabled.

## Wayland WebKitGTK Rendering Tip

If WebKitGTK shows blank frames or DMA-BUF issues on specific NVIDIA + Wayland driver combinations, run SysMon Pro with:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 sysmon-desktop
```

## Distribution Guides

- [Ubuntu & Debian Guide](/platforms/ubuntu) (`.deb`, `.AppImage`, cross-compiling Windows `.exe`)
- [Arch Linux Guide](/platforms/arch-linux) (`PKGBUILD`, `makepkg`, `namcap`)
