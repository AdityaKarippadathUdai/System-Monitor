# First Launch & Execution Modes

SysMon Pro adapts automatically to the environment in which it is launched and honors command-line flags when configured for autostart.

## 1. Desktop Mode vs. Web Mode

At startup, the frontend bridge (`src/services/tauriBridge.ts`) inspects `window.__TAURI__` / `window.__TAURI_INTERNALS__`:

- **Native Desktop Mode (Tauri v2)**:
  - Runs the multi-threaded Rust `MonitorEngine` in-process.
  - Streams live telemetry continuously over `system_metrics_stream` Tauri IPC events.
  - Unlocks native desktop windows (Floating Widget, Desktop Overlay with click-through & always-on-top), System Tray minimization, OS Startup autostart registration, native Linux Netlink/AF_PACKET/libpcap and Windows DXGI/PDH/Npcap/WlanAPI/GetIpNetTable2 collectors, and MangoHud/RTSS FPS telemetry.
- **Web / Browser Mode (`server.ts`, Port `3000`)**:
  - Serves the identical React 19 UI over HTTP (`http://localhost:3000`).
  - Fetches telemetry from Express `/api/system/*` and `/api/network/*` endpoints backed by `systeminformation` and host workers (`server-wifi.ts`, `server-dns.ts`, `server-security.ts`, `server-speedtest.ts`, `server-devices.ts`, `server-analytics.ts`, `server-pcap.ts`).
  - Desktop overlays render as interactive in-page viewport widgets rather than separate OS windows.

## 2. Startup CLI Flags (Desktop Mode)

Defined in `src-tauri/src/startup/mod.rs` and handled on boot in `src-tauri/src/main.rs`:

| Flag | Behavior on Launch |
|---|---|
| *(none)* | Opens the main `1320×860` dark dashboard window and starts background monitoring |
| `--minimized` | Keeps the main dashboard window hidden in the System Tray on boot |
| `--widget` | Automatically spawns the native **Floating Widget** window on launch |
| `--no-background` | Suppresses background polling until the dashboard window is focused/opened |

## 3. Safe Default Telemetry Policies

On your very first launch, SysMon Pro intentionally defaults to conservative privacy and resource settings:

- **Default Refresh Interval**: `1000ms` (`1 Hz`), adjustable from `250ms` (Turbo `4 Hz`) to `5000ms` (`0.2 Hz`) in **Settings**.
- **Chart Buffer**: `60s` sliding history (`30s` or `120s` selectable).
- **Packet Monitor**: Stopped by default.
- **DNS Monitor**: Wire capture and disk persistence (`persistHistory`) are both **Off** by default.
- **Wi-Fi Analyzer**: Displays only passive connection info on open; nearby RF scans wait for explicit **Scan Now** or opt-in Auto Scan.
- **Device Discovery**: `autoDiscoveryEnabled` is **Off** by default and pauses automatically if host CPU load exceeds `85%`.

## 4. Verifying Telemetry Health on Launch

1. Open **Overview** to confirm CPU, Memory, GPU, Disk, and Network cards populate within 1 second.
2. Check the top header connection pill (`LIVE` vs `PAUSED`) and platform badge (e.g., Linux Wayland/X11 or Windows 11).
3. Navigate to **Settings → IPC & Performance Diagnostics** and click **Run 25-Sample IPC Benchmark** to measure actual Rust-to-UI round-trip latency on your machine.
4. Visit **Desktop Experience** in the sidebar to enable the **Floating Widget**, pin preferred metrics, or configure **Launch at Login**.
