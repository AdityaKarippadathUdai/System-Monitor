# Features Overview

SysMon Pro organizes real-time hardware monitoring, desktop ergonomics, and network engineering tools into **9 top-level workspace pages** driven by two unified backends (Rust + Express).

## Workspace Map

```
SysMon Pro
├── Overview ────────── Customizable drag/resize grid, presets, sparklines & quick KPIs
├── Processes ───────── Live process table, category pills, detail drawer & safe termination
├── CPU ─────────────── Aggregate load, logical core grid, clocks, thermals, cache & load avg
├── Memory ──────────── Physical RAM, cached/buffers, Swap / Page File & commit charge
├── GPU ─────────────── Multi-GPU switcher (dGPU + iGPU), VRAM, power, clocks & fan RPM
├── Disk ────────────── Mounted partitions, NVMe/SSD/HDD badges, throughput MB/s & IOPS
├── Network ─────────── 10-phase diagnostics suite (Interfaces → Offline PCAP Analyzer)
├── Desktop ─────────── Floating Widget, Overlay, Tray, Pinned Metrics, Themes, Hotkeys, Gaming Mode
└── Settings ────────── Polling rate, Turbo 4 Hz mode, IPC benchmark, Hardware specs & JSON export
```

## Core Design Principles

### 1. Zero Synthetic Fallback Metrics
In `src/utils/formatters.ts` and `src-tauri/src/models.rs`, optional hardware sensors use explicit `Option<T>` / `T | null` contracts:
- If `/sys/class/hwmon` or Windows Thermal Zones expose no readable CPU sensor (common inside WSL2 or headless VMs), `temperatureC` returns `null` and renders as `N/A`.
- If an integrated GPU shares system memory without dedicated VRAM or lacks fan sensors, `fanSpeedPercent` or `powerWatts` renders as `N/A` rather than `0` or an estimate.
- Unknown packet drop counts and unsupported DNS OS cache hit rates likewise display `N/A` or `Unavailable`.

### 2. Responsive Circular History
`src/store/systemStore.ts` maintains a configurable rolling history buffer (`30s`, `60s`, or `120s` points via `chartTimeframe`) synced across:
- Overview card sparklines
- CPU load & temperature history charts
- RAM & Swap timeline charts
- GPU core & VRAM trend charts
- Disk Read/Write MB/s area chart
- Network Overview RX/TX throughput chart

### 3. Unified Process Cross-Linking
The **CPU**, **Memory**, **GPU**, and **Disk** pages each embed a live **Top Consumers** breakdown and interactive `ProcessDetails` drawer, letting you trace a resource spike directly to its owning PID, executable path, command line, and thread count without switching tabs.

## Deep-Dive Guides

- [CPU Monitoring](/features/cpu-monitoring)
- [Memory Monitoring](/features/memory-monitoring)
- [GPU Monitoring](/features/gpu-monitoring)
- [Disk Monitoring](/features/disk-monitoring)
- [Network Diagnostics (10 Phases)](/features/network-monitoring)
- [Processes, Desktop Experience, Gaming Mode & Settings](/features/other-features)
