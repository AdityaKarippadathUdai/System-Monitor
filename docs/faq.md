# Frequently Asked Questions (FAQ)

### Does SysMon Pro send any telemetry or network scan data to external servers?
**No.** All hardware metrics, process data, Wi-Fi observations, DNS histories, security baselines, device discovery caches, and IEEE OUI manufacturer lookups stay **100% local** on your machine. The only time SysMon Pro contacts external internet hosts is when **you explicitly trigger** a Ping target check or a Network Speed & Quality test.

### Why are some metrics (like CPU temp, GPU fan speed, or FPS) showing `N/A`?
SysMon Pro follows a strict **Honest Telemetry Policy**. If an OS kernel interface, driver, or VM hypervisor does not expose a sensor—or if neither MangoHud (Linux) nor RTSS (Windows) is running for FPS—the value is emitted as `null` and rendered cleanly as `N/A` instead of guessing or fabricating data.

### What is the difference between Desktop Mode and Web Mode?
- **Desktop Mode** (`Tauri v2 + Rust`) compiles native Rust collectors directly for Linux and Windows and provides native Floating Widget/Overlay windows, System Tray minimization, Startup autostart registration, and high-frequency `system_metrics_stream` IPC events.
- **Web Mode** (`npm run dev` / `npm run start`) runs a Node.js + Express backend on port `3000` so you can monitor a machine from any browser with automatic API fallback.

### Does Packet Monitor or DNS Monitor run automatically in the background?
**No.** Both raw packet capture (`Packet Monitor`) and wire DNS inspection (`DNS Monitor`) are disabled by default at startup and never run until explicitly started by the user.

### When both Packet Monitor and DNS Monitor run, does SysMon Pro open two raw sockets?
**No.** When Phase 4 Packet Monitor capture is running, Phase 6 DNS Monitor reuses the live packet pipeline via `set_dns_tap` without opening a second capture socket.

### Why can't I terminate `systemd`, `PID 1`, `PID 4`, or `csrss.exe`?
SysMon Pro enforces protected PID (`0`, `1`, `4`, own PID) and critical OS binary guardrails across both Linux and Windows backends so accidental clicks cannot crash the operating system or monitor itself.

### Can I customize which cards appear on the Overview dashboard?
**Yes.** Click **Edit Layout** on the Overview page to drag/reorder cards, change column spans (`1–4`), toggle optional cards from the catalog, save named layout presets, or restore defaults anytime.
