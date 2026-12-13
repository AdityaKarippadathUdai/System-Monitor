# Backend Architecture (Rust Engine & Express Fallback)

SysMon Pro implements two complementary backends sharing identical data contracts so native desktop users get direct OS telemetry while browser/remote users get zero-config web access.

## 1. Native Rust / Tauri v2 Backend (`src-tauri/`)

### Entry Point & Single-Loop Emitter (`src-tauri/src/main.rs`)
- Initializes `MonitorEngine`, Desktop/Overlay manager (`DesktopManager`), Tray controller (`tray/`), Global Shortcut manager (`shortcuts/`), Gaming Mode detector (`gaming/`), and all 10 Network subsystem managers in Tauri managed state.
- Registers `170+` typed async IPC commands in `tauri::generate_handler![]`.
- Runs a single background Tokio emitter task polling `MonitorEngine::collect_overview()` inside `tokio::task::spawn_blocking` at clamped intervals (`250ms..=10000ms`), broadcasting `system_metrics_stream` events to active frontend windows.
- Handles `RunEvent::ExitRequested` / `RunEvent::Exit` to shut down packet capture loops, active speed tests, DNS taps, and discovery workers cleanly.

### Modular Hardware Collectors (`#[cfg(target_os = ...)]`)
- **`cpu/`**: Linux `sysfs` `cpufreq` + `hwmon` + `/proc/loadavg`; Windows Registry + PDH `% Processor Performance` + `Thermal Zone Information`.
- **`memory/`**: Linux `/proc/meminfo`; Windows `GlobalMemoryStatusEx` + PDH cache/pagefile counters.
- **`gpu/`**: Linux `nvml-wrapper` / `nvidia-smi` / `amdgpu` / `i915` `drm`; Windows DXGI + PDH GPU Engine/Adapter Memory + NVML.
- **`disk/`**: Linux `/proc/diskstats` + `sysinfo::Disks` + rotational flags + NVMe `hwmon`; Windows PDH `\LogicalDisk(*)`.
- **`processes/`**: `sysinfo::Processes` + thread counts + guarded termination refusing protected PIDs (`0`, `1`, `4`, self) and critical OS system binaries (`SIGTERM` on Linux; graceful `WM_CLOSE` → `TerminateProcess` on Windows).
- **`network/`**: Shared interface/traffic engine feeding 10 cohesive submodules (`attribution`, `connections`, `packet_monitor`, `wifi`, `dns`, `security`, `speed_test`, `device_discovery`, `analytics`, `pcap_analysis`).

## 2. Node.js + Express Web Backend (`server.ts`)

When run outside Tauri via `npm run dev` (development) or `NODE_ENV=production npm run start` (built `dist/server.cjs`):
- Serves the Vite React UI on **port `3000`** (`0.0.0.0:3000`).
- Exposes `/api/system/*` REST endpoints powered by `systeminformation` (`ping`, `overview`, `processes`, `network-ping`, guarded `kill`).
- Mounts dedicated TypeScript host worker modules for phases 4–10 (`server-wifi.ts`, `server-dns.ts`, `server-security.ts`, `server-speedtest.ts`, `server-devices.ts`, `server-analytics.ts`, `server-pcap.ts`).
- Honors browser/iframe safety rules (HMR disabled, cleanly decoupled from Vite config).
