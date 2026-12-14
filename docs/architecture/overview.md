# System Architecture Overview

SysMon Pro implements a **dual-backend, single-UI architecture**: a unified **React 19 + TypeScript + Tailwind CSS v4** frontend (`src/`) communicates seamlessly through an adaptive transport bridge with either the native **Tauri v2 + Rust** desktop engine (`src-tauri/`) or the **Node.js + Express** server (`server.ts`, port `3000`).

![SysMon Pro Dual-Engine Cross-Platform Architecture](/images/sysmon-architecture.svg)

---

## Detailed High-Level Component Diagram

```mermaid
flowchart TB
    subgraph Client["Frontend Layer (React 19 + Vite 6 + Tailwind CSS v4)"]
        direction TB
        MultiWin["Multi-Window Entry (src/main.tsx)<br/>?window=widget | overlay | gaming | main"]
        Shell["App Shell (src/App.tsx)<br/>Sidebar (9 Views) + Header + Viewport Overlays (Web Mode)"]
        Pages["Workspace Pages<br/>Overview (Grid Editor) · Processes · CPU · Memory<br/>GPU · Disk · Network (10 Tabs) · Desktop · Settings"]
        Hooks["Lifecycle Hooks<br/>useSystemStats · useProcesses · useDesktopExperienceSync<br/>useGamingMode · useGlobalShortcuts"]
        Stores["14 Zustand Stores<br/>systemStore · layout-store · desktop-store · gaming-store<br/>+ 10 Network Phase Stores"]
        Bridge["Transport & Metrics Bridge<br/>systemMonitor.ts + tauriBridge.ts (IPC Latency & Benchmark)"]

        MultiWin --> Shell --> Pages
        Pages --> Hooks --> Stores --> Bridge
    end

    Bridge -->|"Desktop Mode<br/>window.__TAURI__"| TauriIPC
    Bridge -->|"Web / Browser Mode<br/>HTTP /api/*"| ExpressServer

    subgraph DesktopBackend["Native Desktop Engine (Tauri v2 + Rust 2021)"]
        direction TB
        TauriIPC["Tauri v2 Builder & IPC Router (src-tauri/src/main.rs)<br/>170+ Async Commands · Exit Lifecycle Cleanup"]
        StreamLoop["Single Background Emitter<br/>tokio::task::spawn_blocking (250ms - 10000ms)"]
        MonitorEngine["MonitorEngine (sys_monitor.rs)<br/>Mutex-Guarded Stateful Collectors"]

        subgraph HardwareMods["Hardware & OS Collectors"]
            CPUMod["cpu/ (Linux sysfs/hwmon · Win Registry/PDH)"]
            MemMod["memory/ (/proc/meminfo · GlobalMemoryStatusEx/PDH)"]
            GPUMod["gpu/ (NVML/nvidia-smi · amdgpu/i915 · DXGI/PDH)"]
            DiskMod["disk/ (/proc/diskstats · PDH LogicalDisk)"]
            ProcMod["processes/ (PID Guardrails · SIGTERM/WM_CLOSE)"]
            PlatMod["platform/ & desktop/ (Battery · Opacity/Blur · Click-Through)"]
        end

        subgraph DesktopSub["Desktop Integration Subsystems"]
            TraySub["tray/ (Native Menu · Close-to-Tray)"]
            KeySub["shortcuts/ (Win32 RegisterHotKey · X11 · Wayland Detect)"]
            BootSub["startup/ (XDG Autostart · HKCU Run Registry)"]
            GameSub["gaming/ (Game Process Watch · MangoHud CSV · RTSS SHM)"]
        end

        subgraph NetSuite["10-Phase Network Engine (src-tauri/src/network/)"]
            NetCore["Phases 1-3: interfaces · traffic · attribution · connections"]
            NetPkt["Phase 4: packet_monitor (libpcap/AF_PACKET/Npcap)"]
            NetDns["Phase 6: dns (Shared set_dns_tap · RFC 1035)"]
            NetRf["Phases 5 & 9: wifi (nmcli/iw/wlanapi) · device_discovery (Netlink/ARP)"]
            NetSec["Phases 7 & 8: security (Heuristics) · speed_test (HTTP/TLS/Ping)"]
            NetAna["Phase 10: analytics (Cross-Module) · pcap_analysis (.pcap/.pcapng)"]

            NetPkt -->|set_dns_tap| NetDns
            NetCore & NetPkt & NetDns & NetRf & NetSec --> NetAna
        end

        TauriIPC --> StreamLoop --> MonitorEngine
        MonitorEngine --> HardwareMods
        TauriIPC --> DesktopSub
        TauriIPC --> NetSuite
    end

    subgraph WebBackend["Full-Stack Web Engine (Node.js 22+ + Express 4)"]
        direction TB
        ExpressServer["Express HTTP Server (:3000, server.ts)<br/>Vite Middleware (Dev) / Static dist/ (Prod)"]
        NodeSys["Core Telemetry Worker<br/>systeminformation + Ping + Guarded Kill"]
        NodeWorkers["Modular Network Host Workers<br/>server-wifi.ts · server-dns.ts · server-security.ts<br/>server-speedtest.ts · server-devices.ts<br/>server-analytics.ts · server-pcap.ts"]

        ExpressServer --> NodeSys
        ExpressServer --> NodeWorkers
    end

    HardwareMods -.-> Kernel["Host OS Kernel & Drivers<br/>Linux (/proc, /sys, hwmon, Netlink, libpcap) · Windows (Win32, PDH, DXGI, Npcap, WlanAPI)"]
    NetSuite -.-> Kernel
    DesktopSub -.-> Kernel
    NodeSys -.-> Kernel
    NodeWorkers -.-> Kernel
```

---

## Core Architectural Layers

### 1. Unified Presentation & State Layer (`src/`)
- **Multi-Window Capable Entry**: `src/main.tsx` inspects `?window=widget|overlay|gaming` so native desktop sub-windows reuse the exact React component library with transparent window backgrounds (`transparent-window`), while the primary window mounts the full 9-page `App.tsx` shell.
- **Modular Store Isolation**: Rather than keeping all high-frequency telemetry in one monolithic store, `src/store/systemStore.ts` handles core hardware/process metrics while 13 specialized Zustand stores under `src/stores/` isolate dashboard layouts, desktop experience, gaming mode, and each of the 10 network phases.
- **Zero-Config Transport Detection**: `src/services/tauriBridge.ts` checks `window.__TAURI__` / `window.__TAURI_INTERNALS__` at runtime and switches transparently between `@tauri-apps/api` IPC and Express REST endpoints (`/api/system/*`, `/api/network/*`).

### 2. Native Rust Engine (`src-tauri/`)
- **Single-Loop Event Emitter (`main.rs` + `sys_monitor.rs`)**: `MonitorEngine` wraps stateful OS delta trackers (CPU ticks, `/proc/diskstats` counters, network byte deltas, DXGI/PDH queries) inside a mutex and runs collection on `tokio::task::spawn_blocking`. Polling intervals clamp cleanly to `250..=10000ms`.
- **170+ Typed IPC Commands & Streaming Events**: Supports on-demand snapshot queries (`get_system_overview`, `get_processes`, `ping_target`), desktop/overlay controls (`set_widget_visible`, `set_window_click_through`, `apply_startup_config`), and asynchronous event streams (`system_metrics_stream`, `desktop_telemetry_stream`, `packet_stream`, `dns_query_stream`, `device_discovery_progress`, `pcap_analysis_progress`).
- **Graceful Shutdown**: On `RunEvent::ExitRequested` / `RunEvent::Exit`, Rust cancels active packet capture loops, DNS taps, speed test transfers, and discovery sweeps cleanly before exiting (or minimizes to the system tray when `prevent_exit` is enabled).

### 3. Node.js + Express Fallback (`server.ts` + `server-*.ts`)
- Enables remote browser inspection or frontend development on **port `3000`** without needing native WebKitGTK/WebView2 windows.
- Separates heavy Phase 5–10 host workers (`server-wifi.ts`, `server-dns.ts`, `server-security.ts`, `server-speedtest.ts`, `server-devices.ts`, `server-analytics.ts`, `server-pcap.ts`) to maintain API contract parity with Rust `models.rs`.

## Architectural Guarantees

1. **Unified Telemetry Schemas**: Both Rust (`#[serde(rename_all = "camelCase")]`) and Express serialize identical payloads matching `src/types/`.
2. **Zero Silent Elevation**: Privileged actions (Linux `setcap`, Windows Admin Npcap/EStats, OS process termination) never spawn hidden `sudo` or UAC prompts; missing capabilities return structured error/status objects.
3. **Honest Telemetry & Null Safety**: Unsupported hardware sensors return `Option::None` / `null` and format consistently as `N/A` via `src/utils/formatters.ts`.

## Architecture Sub-Guides

- [Frontend Architecture (React 19 + Zustand)](/architecture/frontend)
- [Backend Architecture (Rust Engine & Express Fallback)](/architecture/backend)
- [Telemetry & IPC Data Flow](/architecture/data-flow)
- [Project Directory Structure](/architecture/project-structure)
