# Changelog

This changelog reflects the verified implementation milestones in the SysMon Pro repository (`v1.4.0`).

## v1.4.0 — Documentation Portal, Architecture SVGs & Release Bump

- **Version Bump (`v1.4.0`)**: Synchronized across Tauri (`tauri.conf.json`), Rust crate (`Cargo.toml` / `Cargo.lock`), Arch packaging (`PKGBUILD` / `.SRCINFO`), PCAPNG exporter tags, README, and documentation.
- **Official VitePress Documentation Site (`docs/`)**: Added isolated VitePress portal deployed to GitHub Pages (`.github/workflows/docs.yml`) covering hardware telemetry, Desktop Experience & Gaming Mode, 10-Phase Network Diagnostics, platform guides, and troubleshooting.
- **Custom Architecture & Telemetry SVGs**: Added `sysmon-network-tap-architecture.svg` (Cross-Module Network Data & Shared Tap) and `sysmon-telemetry-stream-sequence.svg` (Continuous Telemetry Stream Sequence) plus high-level component and frontend Mermaid diagrams.

## v1.3.0 — Unified Hardware, Desktop Experience & 10-Phase Network Diagnostics Suite

### Core Telemetry & Application Workspace
- Dual-engine cross-platform architecture: native **Tauri v2 + Rust** collectors alongside **Node.js + Express** (`port 3000`) host fallback.
- **CPU, Memory, GPU, Disk, & Process Modules**: Per-core frequencies & load grids, Linux `hwmon` & Windows PDH thermals, multi-GPU dGPU/iGPU switching (NVML, `amdgpu`, `i915`, DXGI, PDH), `/proc/diskstats` & LogicalDisk IOPS, and guarded process termination.
- **Customizable Overview Grid**: Interactive drag/drop reordering, 1–4 column span resizing, optional widget catalog, and saved layout presets (`layout-store`).
- **Settings & Diagnostics**: `250ms` (Turbo 4 Hz) to `5000ms` polling, `30s`/`60s`/`120s` buffers, live 25-sample IPC latency benchmark, and JSON telemetry snapshot export.

### Desktop Experience & Gaming Integration
- **Floating Widget & Desktop Overlay**: Independent always-on-top native windows with opacity, backdrop blur, position presets, size toggles, and mouse click-through (`set_window_click_through`).
- **System Tray & Autostart**: Minimize-to-tray lifecycle, tray quick actions, XDG `.desktop` autostart on Linux, and `HKCU\...\Run` Registry integration on Windows (`--minimized`, `--widget`, `--no-background`).
- **Pinned Metrics, Themes & Shortcuts**: Configurable KPI alert thresholds, light/dark themes, UI density/font scale, and Win32/X11 global shortcuts (`global_shortcuts_supported` aware on Wayland).
- **Gaming Mode & Genuine FPS**: Process auto-detection, custom game lists/exclusions, and genuine **MangoHud** (Linux) / **RTSS** (Windows) FPS telemetry.

### 10-Phase Network Diagnostics Suite
- **Phases 1–3**: Interface overview & ping monitor, per-process socket attribution, live TCP/UDP connections & listening port inspector.
- **Phase 4 (Packet Monitor)**: Dynamic `libpcap` / `AF_PACKET` fallback (Linux) and `Npcap` (Windows), BPF capture filters vs. display filters, hex byte inspector, `.pcap`/`.pcapng` export.
- **Phase 5 (Wi-Fi Analyzer)**: `nmcli`/`iw` (Linux) and `wlanapi.dll` (Windows) scanning, BSSID identity deduplication, `2.4/5/6 GHz` channel/band analysis, offline OUI lookup, and local `wifi_history.json`.
- **Phase 6 (DNS Monitor)**: Shared `set_dns_tap` reuse, bounds-checked RFC 1035/EDNS0 parser, monotonic RTT matching, Linux `systemd-resolved` & Windows Registry/`DnsGetCacheDataTable` discovery, opt-in privacy defaults.
- **Phase 7 (Security Monitor)**: Passive heuristic engine, rule/allowlist controls, baseline tracking, alert triage, and CSV/JSON export.
- **Phase 8 (Speed & Quality)**: Multi-stream HTTP/TLS throughput, ICMP/TCP latency, jitter, packet loss, and local benchmark history.
- **Phase 9 (Network Device Discovery)**: Strict RFC 1918/link-local subnet guard, Netlink `RTM_GETNEIGH` / Windows `GetIpNetTable2` + `SendARP`, offline OUI & `0x02` randomized MAC detection, Trust/Ignore flags, and security event integration.
- **Phase 10 (Network Analytics & Offline PCAP Analyzer)**: Cross-module timeline aggregation with explicit coverage & `hasDataGap`, Markdown/JSON/CSV reports, and streaming `.pcap`/`.pcapng` dissector with bidirectional conversations and TCP heuristic diagnostics.

### Packaging & CI/CD
- Automated GitHub Actions pipelines for Ubuntu/Debian (`.deb`, `.AppImage`), Arch Linux (`PKGBUILD` → `.pkg.tar.zst`), Windows x64 (`.exe`, `.msi`), Linux-to-Windows `cargo-xwin` cross-compilation, and GitHub Pages VitePress documentation.
