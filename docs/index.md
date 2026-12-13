---
layout: home

hero:
  name: "SysMon Pro"
  text: "Cross-Platform Hardware Telemetry & Network Diagnostics"
  tagline: "Real-time CPU, Memory, Multi-GPU, Storage, Process, Desktop Overlay, and 10-Phase Network Diagnostics powered by Tauri v2, Rust, and React 19 for Linux and Windows."
  image:
    src: /images/logo.png
    alt: SysMon Pro Emblem
  actions:
    - theme: brand
      text: Get Started
      link: /getting-started/introduction
    - theme: alt
      text: Install SysMon Pro
      link: /getting-started/installation
    - theme: alt
      text: View Architecture
      link: /architecture/overview

features:
  - icon: ⚙️
    title: Dual-Engine Cross-Platform Core
    details: Native Rust + Tauri v2 desktop collectors on Linux and Windows, paired with an Express + Vite Node.js fallback server on port 3000.
    link: /architecture/overview
    linkText: Explore Architecture
  - icon: 📊
    title: Honest Hardware Telemetry
    details: Per-core CPU clocks, hwmon/Thermal Zone temps, RAM & Swap/Page File, hybrid dGPU/iGPU metrics, and NVMe/Disk IOPS — emitting null and N/A rather than fabricated numbers.
    link: /features/overview
    linkText: Hardware Metrics
  - icon: 🌐
    title: 10-Phase Network Diagnostics
    details: Interfaces, per-app attribution, socket inspector, libpcap/Npcap packet capture, Wi-Fi analyzer, DNS monitor, security heuristics, speed test, LAN device discovery, and offline PCAP analyzer.
    link: /features/network-monitoring
    linkText: Network Suite
  - icon: 🖥️
    title: Desktop Experience & Gaming Mode
    details: Floating desktop widget, click-through overlay, system tray, XDG/Registry autostart, pinned KPI thresholds, global hotkeys, and genuine MangoHud/RTSS FPS overlays.
    link: /features/other-features
    linkText: Desktop & Gaming
  - icon: 🐧
    title: Native Ubuntu, Debian, Arch & Windows Packages
    details: Ready-to-build .deb, .AppImage, Arch Linux PKGBUILD (.pkg.tar.zst), and Windows NSIS (.exe) / WiX (.msi) installers automated via GitHub Actions.
    link: /platforms/linux
    linkText: Platform Guides
  - icon: 🛡️
    title: Guarded Process Control
    details: Real-time searchable/filterable process inspector with protected OS PID/binary guardrails, inline two-step termination confirmation, and zero silent elevation.
    link: /features/other-features#process-management
    linkText: Process Safety
---

## Live Telemetry & Network Visual Previews

::: info Honest Telemetry & Real OS Primitives
SysMon Pro never fabricates missing sensor values. Hardware probes unavailable on a host (such as virtualized CPU thermal sensors or integrated GPU fan speeds) resolve to `null` and display cleanly as `N/A`. Packet sniffing, Wi-Fi active scans, DNS wire capture, and LAN device discovery are strictly user-initiated or opt-in.
:::

### Real-Time Hardware Telemetry Workspace

![SysMon Pro Live Hardware Telemetry](/images/sysmon-live-telemetry.svg)

### Unified 10-Phase Network Diagnostics Suite

![SysMon Pro Live 10-Phase Network Diagnostics](/images/sysmon-live-network.svg)

## Platform Support Matrix

| Capability | Ubuntu / Debian | Arch Linux | Windows 10 / 11 (x64) | Web Mode (Port 3000) |
|---|---|---|---|---|
| **Native Package** | `.deb`, `.AppImage` | `.pkg.tar.zst` (`PKGBUILD`) | NSIS `.exe`, WiX `.msi` | `npm run dev` / `start` |
| **CPU, Memory, Disk, Processes** | Native (`sysfs`, `/proc`, `sysinfo`) | Native (`sysfs`, `/proc`, `sysinfo`) | Native (Win32, Registry, PDH) | Express + `systeminformation` |
| **Multi-GPU Telemetry** | NVML / `nvidia-smi`, AMD/Intel `drm` | NVML / `nvidia-smi`, AMD/Intel `drm` | DXGI + PDH + NVML (dGPU + iGPU) | Node `systeminformation` |
| **Desktop Overlay & System Tray** | GTK/WebKit + AppIndicator | GTK/WebKit + AppIndicator | Native Win32/WebView2 + Tray | In-page web overlays |
| **Global Shortcuts** | X11 (unsupported on Wayland) | X11 (unsupported on Wayland) | Win32 `RegisterHotKey` | N/A |
| **Live Packet & DNS Capture** | `libpcap` / `AF_PACKET` (`CAP_NET_RAW`) | `libpcap` / `AF_PACKET` (`CAP_NET_RAW`) | Npcap (`wpcap.dll`) | Host `AF_PACKET` worker (Linux) |
| **Genuine FPS Telemetry** | MangoHud CSV logs | MangoHud CSV logs | RivaTuner Statistics Server (`RTSS`) | N/A (`available: false`) |
