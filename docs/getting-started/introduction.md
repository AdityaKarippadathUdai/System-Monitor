# Introduction

<div class="badge-row">
  <span class="sys-pill linux">Ubuntu / Debian / Arch Linux</span>
  <span class="sys-pill windows">Windows 10 / 11 (x64)</span>
  <span class="sys-pill web">Tauri v2 + Rust + React 19</span>
</div>

**SysMon Pro** (`v1.3.0`) is an open-source, cross-platform hardware telemetry, process monitor, desktop overlay, and network diagnostics suite. It pairs a unified **React 19 + TypeScript + Tailwind CSS v4** frontend with a native **Rust / Tauri v2** desktop engine—plus a full-stack **Node.js + Express** server on port `3000` for browser-based inspection.

## Why SysMon Pro?

1. **Consistent Cross-Platform Experience**: Whether you run Ubuntu, Debian, Arch Linux, or Windows 10/11, the exact same 9 workspace views, customizable dashboard grid, themes, and network diagnostics tools are available with OS-native collectors underneath.
2. **Honest Telemetry Policy**: Unsupported sensors (for example, CPU package temperature inside a VM, fan RPM on an integrated GPU, or battery state on a desktop workstation) are emitted explicitly as `null` and rendered as `N/A`—never interpolated or mocked.
3. **Opt-In Diagnostics & Privacy**: Active packet sniffing, DNS wire inspection, Wi-Fi RF scans, LAN device discovery, and speed benchmarks never run silently at startup unless you trigger them or explicitly opt in. Encrypted TLS and DoH/DoT payloads are never decrypted or forged.
4. **Desktop Integration**: Includes a native system tray, persistent Floating Widget and click-through Desktop Overlay windows, pinned metric alert thresholds, global keyboard shortcuts (Windows & X11), XDG/Registry launch-at-login controls, and Gaming Mode with genuine MangoHud / RTSS FPS reads.

## Workspace Views Overview

| View | Purpose | Key Files |
|---|---|---|
| **Overview** | Customizable multi-card dashboard grid, layout presets, live sparklines, and quick system health KPIs | `src/components/dashboard-editor/CustomizableDashboardGrid.tsx` |
| **Processes** | Real-time searchable/sortable process table, category filters, detail drawer, and guarded kill control | `src/pages/Processes.tsx`, `src-tauri/src/processes/mod.rs` |
| **CPU** | Aggregate load, per-logical-core utilization grid, clocks, hwmon/PDH thermals, L1/L2/L3 cache, governor | `src/pages/Cpu.tsx`, `src-tauri/src/cpu/` |
| **Memory** | Physical RAM breakdown, swap / Windows Page File, commit charge, and DIMM metadata | `src/pages/Memory.tsx`, `src-tauri/src/memory/` |
| **GPU** | Multi-GPU selector (dGPU + iGPU), VRAM budget, board power, clocks, temperature, fan RPM | `src/pages/Gpu.tsx`, `src-tauri/src/gpu/` |
| **Disk** | Mounted drives/partitions, OS root badge, SSD/NVMe vs. HDD classification, read/write MB/s & IOPS | `src/pages/Disk.tsx`, `src-tauri/src/disk/` |
| **Network** | Unified **10-phase** diagnostics suite from interface traffic up to offline PCAP dissection | `src/pages/Network.tsx`, `src-tauri/src/network/` |
| **Desktop** | Floating Widget, Desktop Overlay, Tray, Background Polling, Pinned Metrics, Themes, Shortcuts, Startup & Gaming Mode | `src/components/settings/DesktopExperiencePage.tsx` |
| **Settings** | Polling rate (`250ms`–`5000ms`), Turbo mode, chart window (`30s`–`120s`), temperature unit, IPC benchmark & JSON export | `src/pages/Settings.tsx` |

## Next Steps

- Continue to [Installation](/getting-started/installation) to pick a native package (`.deb`, `.AppImage`, `.pkg.tar.zst`, `.exe`, `.msi`) or build from source.
- Review [System Requirements](/getting-started/system-requirements) for Linux library, Npcap, Location Service, and FPS integration notes.
- Jump straight to [First Launch & Modes](/getting-started/first-launch) to understand Desktop Mode vs. Web Mode and safe telemetry defaults.
