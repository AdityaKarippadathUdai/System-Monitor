# System Architecture Overview

SysMon Pro implements a **dual-backend, single-UI architecture**: a unified **React 19 + TypeScript + Tailwind CSS v4** frontend communicates seamlessly with either the native **Tauri v2 + Rust** engine or the **Node.js + Express** HTTP server on port `3000`.

![SysMon Pro Dual-Engine Cross-Platform Architecture](/images/sysmon-architecture.svg)

## High-Level Component Diagram

```mermaid
flowchart TB
    UI["React 19 UI (Vite + Tailwind CSS v4 + Recharts + Zustand)"]
    Bridge["Runtime Bridge (src/services/tauriBridge.ts)"]
    UI <--> Bridge

    Bridge -->|"Desktop Mode (window.__TAURI__)"| TauriIPC["Tauri v2 IPC Commands & Events"]
    Bridge -->|"Web Mode (HTTP Fallback)"| ExpressAPI["Express REST API (:3000)"]

    TauriIPC --> RustEngine["MonitorEngine (src-tauri/src/sys_monitor.rs)"]
    RustEngine --> OSCollectors["Native OS Collectors<br/>Linux: /proc, /sys, hwmon, Netlink, libpcap/AF_PACKET, nmcli/iw<br/>Windows: Win32, PDH, DXGI, NVML, Npcap, WlanAPI, IpHelper"]

    ExpressAPI --> NodeWorkers["Host Workers (server.ts + server-*.ts)"]
    NodeWorkers --> SysInfoLib["systeminformation + Host Networking CLI/Probes"]
```

## Architectural Guarantees

1. **Unified Telemetry Schemas**: Both Rust (`src-tauri/src/models.rs` with `#[serde(rename_all = "camelCase")]`) and Express (`server.ts`) emit identical JSON shapes defined in `src/types/`.
2. **Thread-Safe Non-Blocking Sampling**: Rust telemetry runs inside `tokio::task::spawn_blocking` behind a synchronized `MonitorEngine` `Mutex`, keeping the UI thread and IPC command handlers responsive even under Turbo `250ms` polling.
3. **Zero Silent Elevation**: Privileged actions (raw socket `setcap`, Windows Administrator Npcap/EStats elevation, process signals) never spawn hidden `sudo` or UAC dialogs. Missing permissions surface cleanly as structured status payloads.
4. **Honest Telemetry & Null Safety**: Absent sensors return `Option::None` / `null`, rendered deterministically as `N/A` via `src/utils/formatters.ts`.

## Architecture Sub-Guides

- [Frontend Architecture (React 19 + Zustand)](/architecture/frontend)
- [Backend Architecture (Rust Engine & Express Fallback)](/architecture/backend)
- [Telemetry & IPC Data Flow](/architecture/data-flow)
- [Project Directory Structure](/architecture/project-structure)
