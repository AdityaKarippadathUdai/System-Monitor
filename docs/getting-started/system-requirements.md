# System Requirements

## Supported Operating Systems

| Platform | Minimum / Tested Versions | Architecture | Notes |
|---|---|---|---|
| **Ubuntu / Debian** | Ubuntu 22.04+ / Debian 12+ | `x86_64` (`amd64`) | Requires WebKitGTK `4.1` and `libayatana-appindicator3` for native desktop mode |
| **Arch Linux** | Rolling (`base-devel`) | `x86_64` | Native `PKGBUILD` installs binary, `.desktop`, hicolor icons, and license |
| **Fedora / Other Linux** | Fedora 39+ / compatible glibc distros | `x86_64` | Supported via source build or portable `.AppImage` |
| **Windows** | Windows 10 (build 19041+) / Windows 11 | `x86_64` (`x64`) | Requires Microsoft Edge WebView2 Runtime (auto-bootstrapped by NSIS installer) |

## Hardware & Runtime Baseline

- **CPU**: Any 64-bit x86 (`x86_64`) processor (Intel or AMD). Multi-core telemetry scales dynamically to all logical threads.
- **Memory**: `256 MB` RAM overhead baseline (Rust + WebView2/WebKitGTK); larger retained buffers apply only when capturing long high-rate packet traces.
- **Disk Space**: ~`40–80 MB` installed desktop footprint; additional local JSON history files (`wifi_history.json`, `dns_history.json`, `device_discovery_history.json`, `network_analytics.json`) are bounded by user-configurable retention (`1–30` days).

## Feature-Specific OS Dependencies

Some advanced telemetry features rely on OS drivers or user privacy permissions:

| Feature | Linux Requirement | Windows Requirement | Fallback if Missing |
|---|---|---|---|
| **Desktop Tray Icon** | `libayatana-appindicator3` (X11/GNOME AppIndicator extension) | Built-in Win32 Notification Area | Dashboard continues normally without tray |
| **Global Shortcuts** | X11 session (`DISPLAY` without pure Wayland isolation) | Built-in Win32 `RegisterHotKey` | Disabled cleanly on Wayland (`global_shortcuts_supported: false`) |
| **NVIDIA GPU Metrics** | NVIDIA driver (`libnvidia-ml.so` / `nvidia-smi`) | NVIDIA driver (`nvml.dll` / `nvidia-smi`) + DXGI/PDH | Falls back to DRM/DXGI/PDH basic adapter metadata |
| **Live Packet Capture & Kernel BPF** | `libpcap0.8` / `libpcap` + `CAP_NET_RAW` & `CAP_NET_ADMIN` | [Npcap](https://npcap.com/) (`wpcap.dll`) in WinPcap-compatible mode | Linux falls back to `AF_PACKET` (Display Filters work; BPF requires `libpcap`) |
| **Wi-Fi Nearby AP Scan** | `NetworkManager` (`nmcli`) or `iw` (`CAP_NET_ADMIN`) | `wlanapi.dll` + Windows Location Privacy permission enabled | Displays explicit permission/adapter remediation banner |
| **Per-Process Network Bytes** | `/proc/<pid>/fd` + socket inode mapping (`procfs`) | IpHelper + TCP EStats (extended stats need Administrator) | Connection count stays available; unprivileged byte totals remain `null`/`N/A` |
| **Genuine In-Game FPS** | [MangoHud](https://github.com/flightlessmango/MangoHud) CSV telemetry enabled | [RTSS](https://www.guru3d.com/files-details/rtss-rivatuner-statistics-server-download.html) shared memory active | Displays `FPS N/A` (`available: false`) with setup guide |

## Source Build Tooling Requirements

- **Node.js**: `v18+` (**Node.js v22 LTS** strongly recommended, matching CI) with `npm v10+`
- **Rust**: Stable toolchain (`rustup`, 2021 edition, `rustc 1.77+`)
- **Windows Native Builds**: Visual Studio C++ Build Tools (Desktop development with C++ + Windows 10/11 SDK) + NSIS (`makensis`)
- **Linux Native Builds**: `webkit2gtk-4.1` dev headers, `libssl-dev`, `libxdo-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`, `libfuse2`
