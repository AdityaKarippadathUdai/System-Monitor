# SysMon Pro — Cross-Platform Desktop & Web Hardware Monitor

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/Version-1.4.0-indigo.svg)](src-tauri/tauri.conf.json)
[![React](https://img.shields.io/badge/React-19.0-61dafb?logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.0-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Tauri](https://img.shields.io/badge/Tauri-v2.12-ffc131?logo=tauri&logoColor=black)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-2021_Edition-dea584?logo=rust&logoColor=black)](https://www.rust-lang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-v22_LTS-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Documentation](https://img.shields.io/badge/Docs-GitHub_Pages-3b82f6?logo=vitepress&logoColor=white)](https://adityakarippadathudai.github.io/System-Monitor/)

![SysMon Pro — Cross-Platform Hardware Telemetry & Network Diagnostics Suite](docs/assets/sysmon-banner.svg)

**SysMon Pro** is a real-time, cross-platform hardware telemetry and process monitoring suite built for **Linux** (Ubuntu, Debian, Arch Linux, Fedora) and **Windows 10 / Windows 11**. It pairs a unified **React 19 + TypeScript + Tailwind CSS v4** interface with a dual backend architecture:

1. **Native Desktop Engine (Tauri v2 + Rust)**: Automatically detects the host OS at runtime and compiles native telemetry collectors (`#[cfg(target_os = "linux")]` and `#[cfg(target_os = "windows")]`) inside a thread-safe `MonitorEngine`. Telemetry streams to the UI over low-latency `system_metrics_stream` IPC events via `tokio::task::spawn_blocking`.
2. **Full-Stack Web Engine (Node.js + Express + Vite)**: Runs on port `3000` using `systeminformation` and OS-native probes, allowing remote or browser-based inspection with automatic fallback when the Tauri runtime is not active.

> **Honest Telemetry Policy**: Unsupported hardware sensors (such as CPU package temperature on virtual machines or fan speed on integrated GPUs) are emitted as `null` in telemetry payloads and rendered explicitly as `N/A` in the UI. SysMon Pro never fabricates or interpolates fake sensor readings.

---

## Documentation

Full guides for installation, hardware monitoring, Desktop Experience & Gaming Mode, 10-Phase Network Diagnostics, architecture diagrams, and native packaging live on the official documentation site:

- **Online Documentation**: [https://adityakarippadathudai.github.io/System-Monitor/](https://adityakarippadathudai.github.io/System-Monitor/)
- **Source (`docs/`)**: Built with VitePress (`cd docs && npm install && npm run docs:dev` to preview locally)

---

## Live Visual Previews

### Live System Telemetry Workspace (Animated SVG)
Real-time `system_metrics_stream` loop feeding CPU core load bars, Memory & Swap gauges, discrete GPU telemetry, Network throughput sparklines, rolling 60s multi-metric charts, and guarded process rows:

![SysMon Pro Live Hardware Telemetry](docs/assets/sysmon-live-telemetry.svg)

### Live 10-Phase Network Diagnostics Suite (Animated SVG)
User-initiated `libpcap`/`AF_PACKET`/`Npcap` packet stream, `wlanapi`/`iw` Wi-Fi spectrum analysis, RFC 1035 DNS query–response RTT correlation, HTTP/TLS speed benchmarking, and local `RFC 1918` LAN device discovery:

![SysMon Pro Live 10-Phase Network Diagnostics](docs/assets/sysmon-live-network.svg)

---

## Table of Contents

- [Live Visual Previews](#live-visual-previews)
- [Features & Application Views](#features--application-views)
- [Tech Stack](#tech-stack)
- [Cross-Platform Telemetry Architecture](#cross-platform-telemetry-architecture)
  - [Linux vs. Windows Subsystem Collectors](#linux-vs-windows-subsystem-collectors)
  - [Process Termination Safety](#process-termination-safety)
- [API & IPC Reference](#api--ipc-reference)
  - [Tauri v2 Desktop IPC Commands & Events](#tauri-v2-desktop-ipc-commands--events)
  - [Express HTTP REST Endpoints (Web Mode)](#express-http-rest-endpoints-web-mode)
  - [Unified Telemetry Data Contracts](#unified-telemetry-data-contracts)
- [Prerequisites](#prerequisites)
- [Running in Development & Web Production Mode](#running-in-development--web-production-mode)
- [Building Native Installers (`.deb`, `.AppImage`, `.pkg.tar.zst`, `.exe`, `.msi`)](#building-native-installers-deb-appimage-pkgtarzst-exe-msi)
  - [Option 1: Linux `.deb` & `.AppImage` (Ubuntu / Debian)](#option-1-creating-a-linux-deb-and-appimage-package-ubuntu--debian)
  - [Option 2: Arch Linux `.pkg.tar.zst` (`PKGBUILD` / `makepkg`)](#option-2-creating-an-arch-linux-pkgtarzst-package-pkgbuild--makepkg)
  - [Option 3: Windows `.exe` Cross-Compilation from Ubuntu Linux (`cargo-xwin`)](#option-3-creating-a-windows-exe-installer-from-ubuntu--debian-linux-cargo-xwin)
  - [Option 4: Native Windows `.exe` & `.msi` on Windows 10 / 11](#option-4-creating-a-windows-exe-and-msi-natively-on-windows-10--11)
  - [Option 5: Automated CI/CD Builds via GitHub Actions](#option-5-automated-ci-builds-via-github-actions)
- [NPM Scripts & Configuration Reference](#npm-scripts--configuration-reference)
- [Directory Layout](#directory-layout)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Features & Application Views

SysMon Pro organizes live system telemetry into eight dedicated views backed by a **Zustand** store (`src/store/systemStore.ts`) with a configurable circular history buffer (`30s`, `60s`, or `120s`):

| View | Key Capabilities |
|---|---|
| **Overview** | Health status badge (`healthy`, `moderate`, `warning`, `critical`), summary resource cards for CPU, RAM, active GPU, storage, and network, plus synchronized multi-metric live charts. |
| **Processes** | Real-time searchable, sortable, and filterable (`all`, `app`, `background`, `system`) process table with compact row mode, per-process detail drawer (PID, PPID, user, executable path, command line, threads, priority, CPU/RAM history), and guarded process termination. |
| **CPU** | Aggregate utilization, per-logical-core usage grid (`CpuCoreGrid`), live vs. max clock frequency (GHz), package temperature (`°C` / `°F`), vendor normalization (`Intel` / `AMD`), L1/L2/L3 cache breakdown, power governor / Windows Power Plan, and Linux 1m/5m/15m load averages. |
| **Memory** | Physical RAM breakdown (Total, Used, Available, Free, Cached, Buffers), Swap / Windows Page File usage, total Virtual / Commit memory utilization, and hardware DIMM type/speed when exposed by the OS. |
| **GPU** | Multi-GPU detection prioritizing discrete GPUs (`dGPU`) while keeping integrated graphics (`iGPU`) selectable. Tracks GPU utilization, dedicated VRAM usage/budget, temperature, board power draw vs. power limit, core/memory clocks, fan speed, PCI bus ID / LUID, driver version, and compute API (`CUDA` / `DirectX 12 / DXGI` / `OpenGL / Vulkan`). |
| **Disk** | Enumerates mounted filesystems/drive letters, flags the OS system partition (`/` on Linux, `SystemDrive` on Windows), classifies SSD/NVMe vs. HDD vs. Removable storage, and tracks live read/write throughput (bytes/sec), IOPS, and Linux NVMe `hwmon` temperatures. |
| **Network** | Unified multi-tab Network Diagnostics center: **Overview** (interfaces, bandwidth charts, ping target monitor), **Applications** (per-process network attribution & alerts), **Connections** (live OS sockets, lifecycle events, listening ports), **Packet Monitor** (live packet capture, L2–L7 decoding, display vs BPF capture filters, interactive hex viewer, `.pcap`/`.pcapng` export), **Wi-Fi Analyzer** (active link diagnostics, real OS nearby AP scanner, live signal RSSI/% charts, 2.4/5/6 GHz channel & band analysis, local OUI vendor lookup, and local AP history), **DNS Monitor** (opt-in live wire DNS inspection, RFC 1035/EDNS0 record decoding, query-response latency correlation, OS resolver & cache discovery, passive & single-shot diagnostics, and local-only history/CSV/JSON export), **Security** (passive anomaly & port inspection, rule/allowlist management, baseline tracking, and local-network device alerts), **Speed & Quality** (real HTTP/TLS throughput, multi-stream download/upload, latency/jitter/packet-loss benchmarking, and history), **Devices** (local LAN device discovery, OS neighbor/ARP inspection, offline IEEE OUI vendor lookup, availability RTT monitoring, unknown-device triage, and history/CSV/JSON export), and **Analytics & PCAP** (unified cross-module analytics dashboard, monitoring coverage & gap attribution, period comparisons, Markdown/JSON/CSV reports, and offline `.pcap`/`.pcapng` file analyzer). |
| **Settings** | Controls polling intervals (`250ms` Turbo 4 Hz, `500ms`, `1000ms`, `1500ms`, `2000ms`, `5000ms`), chart timeframe (`30s`, `60s`, `120s`), temperature unit (`°C` / `°F`), CPU/GPU temperature badge toggles, compact process table toggle, live IPC latency/throughput diagnostics + 25-sample IPC speed benchmark, static hardware inspection, and **JSON telemetry snapshot export**. |

Additional global controls include **Pause / Resume** telemetry freezing in the header, persistent settings in `localStorage` (`sysmon_settings`), and desktop system tray integration.

---

## Live Packet Monitor (Phase 4)

The **Packet Monitor** tab inside **Network** (`Network -> Packet Monitor`) provides real-time, user-initiated packet capture without synthetic traffic or automatic background sniffing.

### Capture Architecture & Backends
- **Linux Native (`libpcap` + `AF_PACKET` fallback)**: Loads `libpcap.so` dynamically at runtime when present (supporting full kernel BPF filters, `pcap_stats` drop reporting, and link-layer detection) and falls back cleanly to Linux `AF_PACKET` raw sockets (`SOCK_RAW`) when `libpcap` is not installed. Supports `DLT_EN10MB` (Ethernet + 802.1Q VLAN), `DLT_LINUX_SLL` / `DLT_LINUX_SLL2`, `DLT_NULL` / `DLT_LOOP`, and `DLT_RAW` (`ARPHRD_NONE` virtual/tun links).
- **Windows Native (`Npcap` / `wpcap.dll`)**: Dynamically loads `%SystemRoot%\System32\Npcap\wpcap.dll` when Npcap is installed and detects Admin-only Npcap restriction policies without forcing UAC prompts.
- **Privacy & Integrity Policy**:
  - Capture **never auto-starts** on application launch and **never silently switches** network interfaces if the selected interface is unavailable or down.
  - **Encrypted TLS traffic is never decrypted** (only record header / ClientHello SNI metadata is shown). HTTP cookies, `Authorization` headers, credentials, and URL query strings are never extracted or displayed.
  - Confirmed header decodes (`dns_header`, `http_plaintext_header`, `tls_record_header`, `header_parsed`) are distinguished from port-based hints (`portHint`), and unknown OS/backend drop counts are reported explicitly as `N/A` rather than `0`.

### Linux & Windows Capture Permissions Setup
SysMon Pro never runs `setcap`, `sudo`, or driver installers behind the scenes.

- **Linux (`libpcap` / `AF_PACKET`)**:
  1. Ensure `libpcap` runtime is installed (`sudo apt install libpcap0.8` on Ubuntu/Debian or `sudo pacman -S libpcap` on Arch) if you need kernel-level BPF capture filtering.
  2. Grant raw packet capture capabilities to the desktop binary if not running with elevated capabilities:
     ```bash
     sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-pro
     ```
- **Windows 10 / 11 (`Npcap`)**:
  1. Download and install **Npcap** from `https://npcap.com/` in WinPcap API-compatible mode.
  2. If **"Restrict Npcap driver's access to Administrators only"** was enabled during Npcap setup, either run SysMon Pro as Administrator or reinstall Npcap with non-admin user access allowed.

### Capture Filter (BPF) vs. Display Filter
- **Display Filter (UI / Retained Buffer)**: Searches and filters packets already retained in memory (`search`, protocol quick buttons `ALL/TCP/UDP/ICMP/ICMPv6/ARP/DNS/HTTP/HTTPS/OTHER`, direction `Incoming/Outgoing/Unknown`, IPv4/IPv6 family, and source/destination IP & port) without altering what the OS captures. Pausing display freezes UI updates while keeping background capture active.
- **Capture Filter (BPF)**: Compiled into kernel packet filtering via `libpcap`/`Npcap` before packets reach user space. Supported syntax examples:
  - `tcp port 443`
  - `udp port 53`
  - `host 1.1.1.1`
  - `icmp or icmp6`
  - `not port 22`
  Changing a BPF expression while a capture session is active requires stopping and restarting capture for the new kernel filter to take effect.

### PCAP & PCAPNG Export
Export retained packets at any time in standard binary **`.pcap`** (classic libpcap `0xA1B2C3D4` format) or **`.pcapng`** (Section Header Block + Interface Description Block with microsecond timestamp resolution + padded Enhanced Packet Blocks) compatible with Wireshark, `tcpdump`, and `tshark`.

### Packet Monitor Troubleshooting
- **`Permission Required`**: On Linux, inspect `/proc/self/status` `CapEff` or grant `cap_net_raw,cap_net_admin=eip` to the binary. On Windows, verify Npcap is installed and check Npcap's Administrator-only access setting.
- **`BPF filter requires libpcap`**: Install `libpcap` on Linux (the `AF_PACKET` fallback supports live capture and Display Filters, but kernel BPF compilation requires `libpcap`).
- **`Promiscuous mode sees host-only packets`**: Switched Ethernet ports and encrypted Wi-Fi links normally filter unicast frames for other hosts even when `PACKET_MR_PROMISC` / Npcap promiscuous mode is enabled.

---

## Wi-Fi Analyzer (Phase 5)

The **Wi-Fi Analyzer** tab inside **Network** (`Network -> Wi-Fi Analyzer`) delivers real-time wireless connection diagnostics, nearby AP scanning, signal tracking, channel/band analysis, and local AP history while strictly adhering to OS security boundaries and honest telemetry reporting.

### Platform Backends & Permissions
- **Linux (`nmcli`, `iw`, `/sys/class/net`, `/proc/net/wireless`, `rfkill`)**:
  - Uses safe `Command::new` argument arrays (`nmcli -t -f ... device wifi list`, `iw dev <iface> scan` / `iw dev <iface> link`) plus Linux wireless sysfs/procfs inspection (`/sys/class/net/<iface>/wireless`, `/proc/net/wireless`, `/sys/class/rfkill`).
  - **Linux Permissions**: `nmcli device wifi list --rescan yes` uses NetworkManager PolicyKit (`org.freedesktop.NetworkManager.wifi.scan`); headless or `iw`-only setups may require `CAP_NET_ADMIN` for triggering active `iw scan` probes. SysMon Pro never invokes `nmcli -s` or reads saved Wi-Fi passwords/secrets.
- **Windows 10 / 11 Native (`wlanapi.dll`)**:
  - Dynamically loads `wlanapi.dll` via `GetSystemDirectoryW` + `LoadLibraryW` + `GetProcAddress` (`WlanOpenHandle`, `WlanEnumInterfaces`, `WlanQueryInterface`, `WlanScan`, `WlanGetNetworkBssList`, `WlanGetAvailableNetworkList`, `WlanFreeMemory`).
  - Parses 802.11 HT/VHT/HE Information Elements for channel width (`20 / 40 / 80 / 160 MHz`), PHY generation (`802.11n/ac/ax/be`), RSSI (`dBm`), signal quality (`%`), and auth/cipher states.
  - **Windows Location Requirement**: On Windows 10/11, `WlanScan` and BSSID retrieval require Location Services to be enabled for desktop apps under **Settings → Privacy & security → Location**. When `WlanScan` returns `ERROR_ACCESS_DENIED (5)` or Wlansvc is stopped, the UI displays explicit remediation guidance.

### Scanning & Integrity Safeguards
- **No Auto-Scan on Launch**: Opening the app or entering the **Wi-Fi Analyzer** tab only queries passive adapter/link state. Active RF rescans run strictly on explicit **`Scan Now`** clicks or opt-in **`Auto Scan`** (`Off` by default, `15s–300s` interval, hardware rescans throttled to `>= 8s`).
- **Identity & Deduplication**: Access points are identified by normalized **BSSID** (`AA:BB:CC:DD:EE:FF`) so mesh/multi-AP deployments sharing one SSID are preserved distinctly while duplicate scan records per BSSID are merged cleanly. Hidden networks appear as `Hidden Network`.
- **Band Classification**: Strictly derived from observed center frequency (`2400–2500 MHz` -> `2.4 GHz`, `4900–5925 MHz` -> `5 GHz`, `>5925–7125 MHz` -> `6 GHz`) — never inferred from SSID names.
- **Channel Density vs. Airtime Disclaimer**: Channel charts report **Nearby AP count**, **Observed AP density**, and **Potential channel overlap** computed from scan beacon records. Scan beacons do not measure real-time radio airtime utilization, frame retries, or non-Wi-Fi RF interference; 5 GHz channel availability also depends on host regulatory domain and DFS radar rules.
- **Local IEEE OUI Vendor Lookup**: BSSID vendor resolution runs entirely offline against an embedded OUI prefix table and inspects the MAC locally-administered/randomized bit (`0x02`). No external MAC vendor APIs are queried, and vendor matches carry an explicit hardware-identity disclaimer.
- **Passive Diagnostic Security Policy**: Classifies `Open`, `WEP`, `WPA`, `WPA2`, `WPA3`, `WPA2 / WPA3 Mixed`, and `Enterprise (802.1X)` using OS metadata alongside an educational reference guide. SysMon Pro never attempts password recovery, handshake capture, deauthentication, or automated joining.
- **Local Observation History (`wifi_history.json`)**: Stored strictly on the local machine (`~/.local/share/sysmon-pro/wifi_history.json` on Linux, `%APPDATA%\sysmon-pro\wifi_history.json` on Windows) with configurable retention (`1–30` days, default `7`), distinguishing `Currently Observed` vs `Not Currently Observed`, plus one-click history wipe.

### Wi-Fi Analyzer Troubleshooting
- **`Scan Permission Required` (Linux)**: Ensure `NetworkManager` is running and the current user is permitted for `org.freedesktop.NetworkManager.wifi.scan`, or grant `CAP_NET_ADMIN` if relying on `iw`.
- **`Scan Permission Required` (Windows)**: Enable **Location services** and **Let desktop apps access your location** in Windows Privacy Settings.
- **`No Wireless Adapter` / `Wi-Fi Disabled`**: Verify the wireless interface exists, hardware/rfkill switches are unblocked, and Wi-Fi radio is turned on.

---

## DNS Monitor (Phase 6)

The **DNS Monitor** tab inside **Network** (`Network -> DNS Monitor`) provides opt-in wire DNS query inspection, OS resolver configuration & cache discovery, latency percentiles, domain analytics, and user-triggered diagnostics while enforcing strict privacy and telemetry honesty.

### Packet Capture Reuse & RFC 1035 Correlation
- **Zero Duplicate Capture Socket**: When Phase 4 Packet Monitor capture is already running, DNS Monitor taps the live captured frames (`set_dns_tap` / `setDnsTap`) instead of opening a second raw socket. When Packet Monitor is stopped, starting DNS Monitoring opens capture via the existing Phase 4 capture backends (`libpcap` / `AF_PACKET` on Linux; `Npcap` on Windows).
- **Wire Parsing & Correlation**: Decodes Ethernet/VLAN/Linux SLL/Loopback/Raw IPv4/IPv6 + UDP/TCP 2-byte length-prefixed DNS frames using bounds-checked RFC 1035 + EDNS0 parsing (`A`, `AAAA`, `CNAME`, `MX`, `TXT`, `NS`, `PTR`, `SOA`, `SRV`, `CAA`, `HTTPS`, `SVCB`, `OPT`, and compression pointer loop limits). Matches queries and responses across any port using `(clientIp, clientPort, serverIp, serverPort, transport, transactionId, normalizedQname)`, tracks retransmissions, sweeps pending transactions after `5000ms`, and computes RTT exclusively from monotonic `Instant` clocks (`hrtime.bigint()` in Express host mode).
- **Linux & Windows OS Resolver / Cache Discovery**:
  - **Linux**: Inspects `resolvectl status`, `resolvectl statistics` (via safe argument arrays — no shell interpolation), and `/etc/resolv.conf`, classifying local stubs (`127.0.0.53`, `127.0.0.1`, `::1`), upstream resolvers, VPN interfaces, DoT modes, and `systemd-resolved` cache hits/misses/size when exposed.
  - **Windows**: Reuses `GetAdaptersAddresses` (`DnsServerAddress` list) + Windows Registry (`SearchList`, `DohWellKnownServers`) and dynamically queries `dnsapi.dll` `DnsGetCacheDataTable` when available (`LoadLibraryW`, without altering `Cargo.toml` dependencies).

### Privacy, Encrypted DNS & Limitations
- **Opt-In Disabled by Default**: Both live DNS monitoring (`monitoringEnabled: false`) and persistent disk history (`persistHistory: false`) are disabled on launch. No external endpoints are ever contacted automatically.
- **Local-Only Storage & Safe Export**: When persistence is opted into, bounded history is saved strictly locally (`~/.local/share/sysmon-pro/dns_history.json` on Linux, `%APPDATA%\sysmon-pro\dns_history.json` on Windows, `1–30` days retention). CSV exports escape formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`), and export file paths reject `..` traversal or null bytes.
- **Encrypted DNS (`DoH` / `DoT` / `DoQ`) & Tunnel Notice**: Wire capture sees cleartext UDP/TCP DNS only. Queries sent over DNS-over-HTTPS (`DoH`), DNS-over-TLS (`DoT`), DNS-over-QUIC (`DoQ`), or encrypted VPN tunnels bypass cleartext inspection; when browsers use built-in DoH or systemd uses local stub/DoT, the UI highlights this transparently.
- **No Unsolicited Probes / No Misleading Diagnostics**: Active UDP/TCP/AAAA/NXDOMAIN diagnostic tests run strictly on explicit user clicks. Missing OS cache APIs are reported explicitly as unsupported rather than returning fabricated hit rates, timeouts are never labeled authoritative DNS server failures, and high query frequency or `NXDOMAIN` is never labeled malicious automatically.

---

## Network Security Monitor (Phase 7)

The **Security** tab inside **Network** (`Network -> Security`) correlates live sockets, listening ports, DNS transactions, Wi-Fi security status, and local device discovery anomalies into explainable alerts without fabricating threats.

- **Local-Only Heuristics & Explainability**: Evaluates outbound socket anomalies, unexpected listening ports, DNS anomalies, weak/open Wi-Fi security, and local LAN device events (`device_new_discovered`, `device_unknown_discovered`, `device_ip_changed`, `device_flapping_presence`).
- **Rule & Allowlist Controls**: Supports per-rule enable/disable, severity tuning, allowlist exemptions (process/IP/port/domain), alert status triage (`active`, `acknowledged`, `resolved`, `dismissed`), investigator notes, baseline learning/reset, and CSV/JSON alert export.

---

## Network Speed & Quality (Phase 8)

The **Speed & Quality** tab inside **Network** (`Network -> Speed & Quality`) measures real internet throughput, latency, jitter, and packet loss using explicit user-initiated tests.

- **Real Throughput & Latency Benchmarks**: Runs configurable single/multi-stream HTTP/TLS download and upload probes alongside ICMP/TCP latency, jitter, and loss measurements against built-in or user-added servers, reporting live progress events (`speed_test_progress`, `speed_test_sample`, `speed_test_completed`).
- **Local Test History**: Persists historical speed & quality runs locally with trend charts, server diagnostics, and clean cancellation on app exit or user abort.

---

## Network Device Discovery (Phase 9)

The **Devices** tab inside **Network** (`Network -> Devices`) discovers devices on active local subnets across **Ubuntu/Linux**, **Arch Linux**, and **Windows** using real OS networking primitives without synthetic devices or public-IP scanning.

### Discovery Architecture & OS Mechanisms
- **Strict Local Subnet Scoping**: Enumerates active private/link-local interfaces (`RFC 1918`, `RFC 6598`, `169.254.0.0/16`, `fe80::/10`, `fc00::/7`) and enforces a hard guard blocking discovery scans on public internet ranges. Large prefixes (`< /22`) are bounded safely unless expanded in settings.
- **Linux Native (`#[cfg(target_os = "linux")]`)**: Queries kernel neighbor/ARP state via **Netlink `RTM_GETNEIGH`**, `/proc/net/arp`, and `ip neigh show`, paired with bounded OS `ping` (ICMP) sweeps, optional bounded local TCP port probes (`22, 80, 443, 445, 554, 631, 3389, 5353, 8008, 8080, 9100`), reverse DNS (`getnameinfo`), mDNS `.local` queries, pure-Rust RFC 1002 UDP `137` NetBIOS (`NBSTAT`), and `/etc/hosts` hints.
- **Windows Native (`#[cfg(target_os = "windows")]`)**: Queries `GetIpNetTable2` (IPv4/IPv6 neighbor cache) and `SendARP` (subnet ARP sweep), OS `ping` (`CREATE_NO_WINDOW`), optional bounded TCP connect probes, reverse DNS / mDNS / NetBIOS (`NBSTAT`), and `%SystemRoot%\System32\drivers\etc\hosts` hints.
- **Offline IEEE OUI & Randomized MAC Detection**: Resolves MAC OUI prefixes offline against an embedded IEEE OUI registry plus user-imported local OUI files (`oui.txt`, CSV, JSON). Detects locally-administered / randomized MAC addresses (`0x02` bit) and labels inferred device categories honestly as *inferred/likely* rather than authoritative hardware models.

### Privacy, Controls, History & Security Integration
- **No Unprompted Background Scanning**: Automatic discovery (`autoDiscoveryEnabled`) is **off by default** and pauses automatically when host CPU load exceeds the configured threshold (default `85%`).
- **Device Inventory & Lifecycle History**: Tracks stable device identity (normalized MAC when available, fallback to interface-scoped IP), IP change history, availability probes (`Probe Now`), Recharts RTT latency history, custom labels/notes/categories, **Trust / Ignore / Favorite** flags, unknown-device triage, and local-only `device_discovery_history.json` persistence with `1h`–`all` timeline filtering and scoped CSV/JSON export (`all`, `online`, `unknown`, `selected`).
- **Security Monitor Integration**: Emits device lifecycle security candidates (`device_new_discovered`, `device_unknown_discovered`, `device_ip_changed`, `device_flapping_presence`) directly into the Phase 7 Security Engine when enabled.

### Device Discovery Troubleshooting
- **Host Preview (Express) vs. Native Tauri**: Browser mode uses `/api/network/devices/*` (`server-devices.ts`) with OS `ip neigh`/`arp`/`ping` and pure-JS NetBIOS/TCP probes; native Tauri uses direct Linux Netlink or Windows `GetIpNetTable2`/`SendARP` without spawning ARP helper tools.
- **Zero Results on Virtual/VPN Adapters**: Ensure the selected interface is a physical/local LAN or Wi-Fi subnet (`RFC 1918`). Loopback and unrouted tunnel interfaces are excluded or read-only.
- **Unknown Vendor / Randomized MAC**: Modern iOS, Android, Windows, and macOS clients often rotate locally-administered MAC addresses (`02`/`06`/`0A`/`0E` second hex nibble), which have no IEEE OUI vendor assignment and are flagged transparently as `Randomized / Locally Administered MAC`.

---

## Network Analytics & Offline PCAP Analyzer (Phase 10)

The **Analytics & PCAP** tab inside **Network** (`Network -> Analytics & PCAP`) consolidates long-horizon telemetry across all Network Diagnostics modules alongside an offline **PCAP / PCAPNG Packet Capture Analyzer**.

### Unified Network Analytics & Zero-Fabrication Policy
- **Integrated Cross-Module Aggregation**: Queries historical and live state across Network Overview, Application Monitor, Connection Inspector, Packet Monitor, Wi-Fi Analyzer, DNS Monitor, Security Monitor, Speed & Quality, and Device Discovery with unified `5m`, `15m`, `1h`, `6h`, `24h`, `7d`, `30d`, and `custom` window filtering plus optional previous-period delta comparison (`comparePrevious`).
- **Monitoring Coverage & Gap Attribution**: Computes explicit per-module coverage (`available`, `partial`, `unavailable`), expected-vs-observed snapshot ratios, and uninterpolated collection gaps (`hasDataGap`).
- **Telemetry Integrity & Privacy**: Never divides unattributed traffic proportionally across applications or devices, never fabricates remote endpoint bytes when packet capture is stopped, distinguishes DNS query timeouts from authoritative `NXDOMAIN`/`SERVFAIL`, reports unsupported metrics as `null` / `Unavailable`, and persists local analytics history cleanly in schema-versioned storage (`sysmon-pro/network_analytics.json` with CSV formula neutralization and path traversal validation).

### Offline PCAP & PCAPNG File Analyzer
- **Native Streaming Parser**: Supports classic `.pcap` (microsecond/nanosecond resolution, little- and big-endian `0xA1B2C3D4` / `0xD4C3B2A1` / `0xA1B23C4D` / `0x4D3CB2A1`) and `.pcapng` (`0x0A0D0D0A` Section Header Block per-section endianness BOM, Interface Description Blocks with `if_tsresol`/`link_type`/`snaplen`, Enhanced/Simple/Obsolete Packet Blocks).
- **Packet Dissection & Interactive Inspector**: Bounds-checked decoding across Link (`Ethernet II`, `802.1Q VLAN`, `Linux SLL/SLL2`, `Loopback/NULL`, `Raw IP`), Network (`ARP`, `IPv4`, `IPv6`), Transport (`TCP`, `UDP`, `ICMP`, `ICMPv6`), and unencrypted Application metadata (`DNS`, `TLS ClientHello SNI`, `HTTP` request/status lines, `QUIC` Initial/Short header recognition, `mDNS`, `SSDP`, `DHCP`, `NTP`). Encrypted payloads are never decrypted or forged. Includes interactive hex/ASCII byte range highlighting and IPv4/TCP/UDP checksum validation flags.
- **Display Filters, Diagnostics & Scoped Export**: Compiles validated filter expressions (`proto == tcp && port == 443`, `ip == ...`, `tcp.flags contains SYN`, `dns.domain contains ...`, `tls.sni == ...`, `len > 100`) with saved presets, reconstructs bidirectional conversations, computes DNS query–response RTT matching, reports bounded TCP heuristic diagnostics (retransmission candidates, duplicate ACK candidates, out-of-order candidates, zero-window events with explicit heuristic caveats), and exports `all`, `filtered`, `selected`, or `conversation` subsets to `.pcap`, `.pcapng`, `.csv`, or `.json`.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend UI** | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), Zustand 5, Recharts 3, Lucide React, Motion |
| **Native Desktop** | Tauri v2 (`tauri` 2.12, `tauri-plugin-shell` 2.6), Rust (2021 edition), `tokio`, `serde` / `serde_json`, `chrono` |
| **Native Hardware Crates** | `sysinfo` 0.30, `nvml-wrapper` 0.10, `libc` 0.2 (Linux), `windows` 0.52 (Windows Win32, PDH, DXGI, IpHelper, Registry) |
| **Web / Full-Stack Fallback** | Node.js 22+, Express 4, `systeminformation` 5, `tsx`, `esbuild` |

---

## Cross-Platform Telemetry Architecture

![SysMon Pro Dual-Engine Cross-Platform Architecture](docs/assets/sysmon-architecture.svg)

### Platform Detection & Dual-Engine Bridge
- **Runtime Bridge (`src/services/systemMonitor.ts`, `src/services/tauriBridge.ts`)**: Checks `window.__TAURI__` / `window.__TAURI_INTERNALS__`. When running inside the desktop app, all commands invoke Rust IPC directly and subscribe to the `system_metrics_stream` event loop (`src-tauri/src/main.rs`). When opened in a browser via `npm run dev` or `npm run start`, the UI switches transparently to the Express REST API on port `3000`.
- **Single-Loop Rust Emitter**: `MonitorEngine` (`src-tauri/src/sys_monitor.rs`) wraps stateful collectors inside a `Mutex`, runs sampling on Tokio's blocking thread pool (`tokio::task::spawn_blocking`), and enforces a single background stream loop with dynamic interval clamping (`250ms`–`10000ms`).
- **Unified Schema**: Both Rust (`src-tauri/src/models.rs`) and Express (`server.ts`) serialize identical `camelCase` payloads matching `src/types/system.ts` and `src/types/process.ts`.

### Linux vs. Windows Subsystem Collectors

| Subsystem | Linux Native Implementation (`#[cfg(target_os = "linux")]`) | Windows 10/11 Native Implementation (`#[cfg(target_os = "windows")]`) |
|---|---|---|
| **CPU** | `sysinfo` + `/sys/devices/system/cpu/cpufreq`, `/sys/class/hwmon` / `/sys/class/thermal`, sysfs L1/L2/L3 cache sizes, `/proc/loadavg` | `sysinfo` + Win32 Registry (`~MHz`, `VendorIdentifier`), PDH `\Processor Information(_Total)\% Processor Performance`, `\Thermal Zone Information(*)\Temperature`, `loadAverage: null` |
| **Memory** | `/proc/meminfo` (Total, Used, Available, Free, Cached, Buffers, Swap, Virtual Memory normalized to bytes) | Win32 `GlobalMemoryStatusEx` + PDH `\Memory\Cache Bytes` & `\Paging File(_Total)\% Usage` (Physical RAM + Windows Page File / Commit Charge) |
| **GPU & VRAM** | Multi-GPU detection: NVIDIA (`nvml-wrapper` + `nvidia-smi` fallback), AMD (`sysfs`/`amdgpu` + `hwmon`), Intel (`sysfs`/`drm` + `hwmon`) | Multi-GPU detection via **DXGI** (`CreateDXGIFactory1` + `IDXGIAdapter1::GetDesc1` + `IDXGIAdapter3::QueryVideoMemoryInfo`) + **PDH** (`\GPU Engine(*)` & `\GPU Adapter Memory(*)`) + **NVML / `nvidia-smi`** (supports hybrid dGPU + iGPU laptops) |
| **Disk & I/O** | `sysinfo::Disks`, `/proc/diskstats` delta throughput & IOPS, `/sys/block/*/queue/rotational`, NVMe `hwmon` thermals | Drive letters (`C:`, `D:`, etc.), `SystemDrive` detection, PDH `\LogicalDisk(*)` read/write bytes/sec & IOPS |
| **Network** | `/sys/class/net/*` + `libc::getifaddrs` (Wi-Fi, Ethernet, VPN, Virtual, Loopback; IPv4/IPv6/MAC; delta RX/TX rates) + async ICMP/TCP ping | Win32 `GetAdaptersAddresses` (`IfType` classification, `OperStatus`, IPv4/IPv6/MAC) + async ICMP/TCP ping (`CREATE_NO_WINDOW`) |
| **Processes** | `sysinfo` + `Users` + `/proc/<pid>/status` threads + safe `SIGTERM` (`libc::kill`) | `sysinfo` + `Users` + safe `EnumWindows`/`WM_CLOSE` graceful close followed by `TerminateProcess` |
| **System Info** | `/etc/os-release`, DMI sysfs (`sys_vendor`, `product_name`), display server (`Wayland`/`X11`) & DE, `/proc` thread count | Win32 Registry (`Windows 11` build `>= 22000` detection, BIOS vendor/model), DWM, PDH `\System\Threads` |

### Process Termination Safety
SysMon Pro enforces strict guardrails on both Linux and Windows before terminating any process:
- **Protected PIDs**: Refuses PID `0`, PID `1` (`init` / `systemd`), Windows System PID `4`, and the SysMon Pro process itself (`std::process::id()` / `process.pid`).
- **Protected OS Binaries**: Blocks `init`, `systemd`, `kthreadd`, `system`, `system idle process`, `registry`, `smss.exe`, `csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, and `winlogon.exe`.
- **Two-Step UI Confirmation**: Requires explicit inline confirmation in the UI before sending a kill request.
- **No Silent Elevation**: Never spawns UAC prompts or `sudo`. Insufficient permissions return clear `EPERM` / `ERROR_ACCESS_DENIED` messages.

---

## API & IPC Reference

### Tauri v2 Desktop IPC Commands & Events
Registered in `src-tauri/src/main.rs`:

| Channel | Type | Arguments / Payload | Description |
|---|---|---|---|
| `system_metrics_stream` | Event (Rust → UI) | `SystemOverview` | Emitted continuously by the single background Tokio loop at `poll_interval_ms`. |
| `ping` | Command | — | Returns `"pong"` for round-trip IPC latency benchmarking. |
| `get_system_overview` | Command | — | Returns an immediate `SystemOverview` snapshot (`cpu`, `memory`, `gpus`, `disks`, `network`, `systemInfo`, `timestamp`, `overallStatus`). |
| `get_processes` | Command | — | Returns `Vec<ProcessInfo>` sorted by CPU and memory usage. |
| `kill_process` | Command | `{ pid: number }` | Runs safety checks and terminates the target PID; returns `KillResult` (`{ success, message }`). |
| `set_polling_interval` | Command | `{ intervalMs: number }` | Clamps polling interval to `250..=10000` ms and updates the background stream loop. |
| `ping_target` | Command | `{ target: string, port?: number }` | Validates hostname/IP, runs native OS `ping` (ICMP), and falls back to async `TcpStream::connect` (2000ms timeout) if ICMP is blocked. |
| `start_packet_capture` / `stop_packet_capture` / `get_packet_capture_*` / `export_packet_capture` | Commands | `PacketCaptureConfig`, `PacketFilter`, `format`, `filePath` | Phase 4 live packet capture lifecycle, display/BPF filtering, statistics, per-packet byte details, and `.pcap`/`.pcapng` binary export. |
| `packet_stream` / `packet_capture_status` / `packet_statistics_stream` / `packet_capture_error` / `packet_export_progress` | Events | `PacketStreamBatch`, `PacketCaptureStatus`, `PacketStatistics`, `PacketExportProgress` | Real-time batched packet streaming (`250ms`), capture state notifications, throughput metrics, and export progress. |
| `get_wifi_*` / `scan_wifi_networks` / `stop_wifi_scan` / `set_wifi_*` / `clear_wifi_history` | Commands | `interfaceName`, `forceRescan`, `enabled`, `intervalSecs`, `period`, `retentionDays` | Phase 5 Wi-Fi Analyzer capabilities, passive connection state, manual/opt-in scans, channel/band analysis, OUI details, and local observation history. |
| `wifi_connection_stream` / `wifi_signal_stream` / `wifi_scan_started` / `wifi_scan_completed` / `wifi_scan_error` / `wifi_networks_updated` | Events | `WifiConnection`, `WifiSignalMeasurement`, `WifiScanStatus`, `WifiScanResult`, `WifiScanError` | Passive Wi-Fi link & signal streaming (active only while viewing Wi-Fi Analyzer) and scan lifecycle notifications. |
| `start_dns_monitoring` / `stop_dns_monitoring` / `get_dns_*` / `run_dns_diagnostic` / `set_dns_*` / `export_dns_history` / `clear_dns_history` | Commands | `interfaceName`, `DnsQueryFilter`, `queryId`, `window`, `targetServer`, `testDomain`, `persistHistory`, `retentionDays`, `format`, `filePath` | Phase 6 DNS Monitor opt-in capture control, live/filtered transactions, RFC 1035 details, OS resolver & cache inspection, performance metrics, domain analytics, single-shot diagnostics, and local CSV/JSON export. |
| `dns_query_stream` / `dns_statistics_stream` / `dns_performance_stream` / `dns_monitor_status` / `dns_monitor_error` / `dns_diagnostic_*` | Events | `DnsStreamBatch`, `DnsStatistics`, `DnsPerformanceMetrics`, `DnsMonitoringStatus`, `DnsDiagnosticsReport` | Batched live DNS query telemetry (`300ms`), resolver statistics, latency updates, and diagnostic completion events. |
| `get_security_*` / `update_security_*` / `set_security_monitoring_enabled` / `*_security_allowlist*` / `classify_security_listening_port` / `reset_security_baseline` / `clear_security_history` / `export_security_alerts` | Commands | `SecurityAlertFilter`, `SecuritySettings`, `SecurityAllowlistInput`, `format`, `filePath` | Phase 7 Security Monitor overview, alert triage, rules, allowlist exemptions, listening port & endpoint classification, baseline control, and alert export. |
| `security_overview_stream` / `security_alert_created` / `security_alert_updated` / `security_event_stream` / `security_statistics_stream` / `security_monitor_status` / `security_notification_dispatch` | Events | `SecurityOverviewPayload`, `SecurityAlert`, `SecurityEvent`, `SecurityNotification` | Real-time security evaluation stream, alert creation/update notifications, and rule trigger events. |
| `start_network_speed_test` / `cancel_network_speed_test` / `get_speed_test_*` / `refresh_speed_test_servers` / `add_speed_test_server` / `remove_speed_test_server` / `select_speed_test_server` / `export_speed_test_history` / `clear_speed_test_history` | Commands | `SpeedTestStartRequest`, `SpeedTestServer`, `HistoryPeriod`, `format`, `filePath` | Phase 8 Network Speed & Quality test lifecycle, server selection, live progress polling, and historical exports. |
| `speed_test_progress` / `speed_test_sample` / `speed_test_completed` / `speed_test_error` | Events | `SpeedTestProgress`, `SpeedTestSample`, `SpeedTestResult` | Real-time throughput/latency samples and completion/error events during active speed tests. |
| `get_device_discovery_*` / `start_device_discovery` / `stop_device_discovery` / `refresh_discovered_devices` / `get_discovered_devices` / `get_unknown_devices` / `get_device_details` / `update_discovered_device` / `probe_single_device` / `update_device_discovery_settings` / `import_device_oui_database` / `clear_device_discovery_history` / `export_discovered_devices` / `set_device_discovery_interface` | Commands | `interfaceName`, `DeviceDiscoveryMethod`, `DeviceFilter`, `DeviceUpdateInput`, `DeviceDiscoverySettings`, `DeviceExportFormat`, `DeviceExportScope` | Phase 9 Network Device Discovery scans, interface/permission inspection, single-device RTT & port probing, identity/trust editing, offline OUI import, history, and scoped CSV/JSON export. |
| `device_discovery_started` / `device_discovery_progress` / `device_discovered` / `device_updated` / `device_status_changed` / `device_discovery_completed` / `device_discovery_error` / `device_discovery_history_updated` | Events | `DeviceDiscoveryStatus`, `DeviceDiscoveryProgress`, `NetworkDevice`, `DeviceStatusChangeEvent`, `DeviceDiscoveryDashboardPayload`, `DeviceDiscoveryHistoryPayload` | Live discovery progress, newly observed/updated devices, online/offline/IP-change transitions, and timeline history updates. |
| `get_network_analytics_*` / `generate_network_analytics_report` / `list_network_analytics_reports` / `export_network_analytics_section` / `*_network_analytics_settings` / `*_saved_network_filter*` / `clear_network_analytics_history` | Commands | `AnalyticsFilterQuery`, `NetworkAnalyticsReportRequest`, `NetworkAnalyticsSettings`, `PcapFilter` | Phase 10 unified cross-module analytics (`overview`, `traffic`, `traffic_series`, `protocols`, `applications`, `endpoints`, `dns`, `devices`, `wifi`, `quality`, `conversations`, `timeline`, `coverage`), reports, settings, saved filter presets, and scoped CSV/JSON/Markdown exports. |
| `load_pcap_file` / `cancel_pcap_analysis` / `get_pcap_*` / `validate_pcap_filter` / `export_pcap_subset` / `close_pcap_capture` | Commands | `filePath`, `captureId`, `PcapFilter`, `offset`, `limit`, `sortBy`, `sortOrder`, `packetId`, `PcapExportOptions` | Phase 10 offline `.pcap`/`.pcapng` parsing, cancellation, status, metadata, validated display filters, paginated packets, byte/layer dissection, conversations, statistics, and `.pcap`/`.pcapng`/`.csv`/`.json` subset export. |
| `network_analytics_updated` / `network_analytics_report_ready` / `pcap_analysis_started` / `pcap_analysis_progress` / `pcap_analysis_completed` / `pcap_analysis_error` / `pcap_export_progress` | Events | `NetworkAnalyticsOverview`, `NetworkAnalyticsReport`, `PcapAnalysisProgress`, `PcapFileMetadata`, `PacketExportProgress` | Real-time Phase 10 snapshot updates, report readiness, streaming PCAP parsing progress, completion/error notices, and export progress. |

### Express HTTP REST Endpoints (Web Mode)
Served on `http://0.0.0.0:3000` by `server.ts`:

| Method & Path | Parameters / Body | Response |
|---|---|---|
| `GET /api/system/ping` | — | `{ status: "ok", timestamp }` |
| `GET /api/system/overview` | — | Full `SystemOverview` JSON payload |
| `GET /api/system/processes` | — | `ProcessInfo[]` sorted by CPU% then memory |
| `GET /api/system/network-ping` | `?target=1.1.1.1&port=443` | `PingResult` (`{ target, latencyMs, reachable, method, error, timestamp }`) |
| `POST /api/system/kill` | `{ "pid": 1234 }` | `{ success: boolean, message: string }` (`400`/`403`/`500` on invalid, protected, or unauthorized PIDs) |
| `GET/POST /api/network/packets/*` | `start`, `stop`, `pause`, `resume`, `clear`, `interfaces`, `permissions`, `status`, `statistics`, `filter/display`, `filter/capture`, `export`, `:id` | Phase 4 Live Packet Monitor API backed by Linux `AF_PACKET` host worker and `.pcap`/`.pcapng` binary export. |
| `GET/POST/DELETE /api/network/wifi/*` | `capabilities`, `interfaces`, `connection`, `scan`, `scan/stop`, `scan/status`, `scan/auto`, `networks`, `networks/:id`, `signal-history`, `channels`, `bands`, `history`, `history/retention`, `security/guide` | Phase 5 Wi-Fi Analyzer API powered by host `HostWifiMonitor` (`server-wifi.ts`). |
| `GET/POST/DELETE /api/network/dns/*` | `status`, `start`, `stop`, `queries`, `queries/:id`, `servers`, `statistics`, `analytics/domains`, `analytics/domain`, `performance`, `history`, `privacy`, `export`, `diagnostics`, `diagnostics/run`, `cache` | Phase 6 DNS Monitor API powered by host `HostDnsMonitor` (`server-dns.ts`). |
| `GET/POST/PUT/DELETE /api/network/security/*` | `overview`, `status`, `statistics`, `alerts`, `alerts/:id`, `alerts/:id/status`, `alerts/:id/notes`, `events`, `rules`, `rules/:id`, `settings`, `monitoring`, `allowlist`, `ports`, `ports/:id/classify`, `endpoints`, `baseline`, `anomalies`, `history`, `export` | Phase 7 Security Monitor API powered by host `HostSecurityMonitor` (`server-security.ts`). |
| `GET/POST/DELETE /api/network/speed-test/*` | `dashboard`, `start`, `cancel`, `progress`, `servers`, `servers/:id/select`, `history`, `history/clear`, `export`, `download-probe`, `upload-probe`, `ping-probe` | Phase 8 Speed & Quality API powered by host `HostSpeedTestMonitor` (`server-speedtest.ts`). |
| `GET/POST/PATCH/PUT/DELETE /api/network/devices/*` | `dashboard`, `interfaces`, `interface`, `permissions`, `status`, `scan/start`, `scan/stop`, `refresh`, `list`, `unknown`, `history`, `statistics`, `settings`, `auto-discovery`, `oui-import`, `export`, `:id`, `:id/probe` | Phase 9 Network Device Discovery API powered by host `HostDeviceDiscoveryMonitor` (`server-devices.ts`). |
| `GET/POST/PUT/DELETE /api/network/analytics/*` | `overview`, `traffic`, `traffic/series`, `protocols`, `applications`, `endpoints`, `dns`, `devices`, `wifi`, `quality`, `conversations`, `timeline`, `coverage`, `reports`, `export`, `settings`, `filters`, `filters/:id`, `history` | Phase 10 unified cross-module analytics, report generation, saved presets, retention settings, and CSV/JSON/Markdown exports (`server-analytics.ts`). |
| `GET/POST/DELETE /api/network/pcap/*` | `open`, `upload`, `cancel`, `status`, `metadata`, `recent`, `filter/validate`, `packets`, `packets/:packetId`, `conversations`, `statistics`, `export`, `capture` | Phase 10 offline `.pcap`/`.pcapng` import/upload, parsing, display filter validation, packet inspection, conversation/TCP/DNS analytics, and scoped binary/CSV/JSON export (`server-pcap.ts`). |

### Unified Telemetry Data Contracts
- **`SystemOverview`** (`src/types/system.ts` ↔ `src-tauri/src/models.rs`):
  - `cpu`: `usagePercent`, `frequencyGhz`, `maxFrequencyGhz`, `temperatureC`, `coresCount`, `threadsCount`, `manufacturer`, `modelName`, `loadAverage`, `perCoreUsage[]`, `cache { l1, l2, l3 }`, `governor`, `uptimeSeconds`
  - `memory`: `totalBytes`, `usedBytes`, `availableBytes`, `cachedBytes`, `buffersBytes`, `freeBytes`, `usagePercent`, `swapTotalBytes`, `swapUsedBytes`, `swapFreeBytes`, `swapPercent`, `virtualTotalBytes`, `virtualUsedBytes`, `virtualPercent`, `type`, `speedMhz`
  - `gpus[]`: `id`, `name`, `vendor`, `gpuType`, `driverVersion`, `utilizationPercent`, `vramTotalBytes`, `vramUsedBytes`, `vramUsagePercent`, `temperatureC`, `powerWatts`, `powerLimitWatts`, `coreClockMhz`, `memoryClockMhz`, `fanSpeedPercent`, `pciBusId`, `computeCapability`
  - `disks[]`: `id`, `name`, `mountPoint`, `filesystem`, `totalBytes`, `usedBytes`, `availableBytes`, `usagePercent`, `readSpeedBytesSec`, `writeSpeedBytesSec`, `readOpsSec`, `writeOpsSec`, `temperatureC`, `isSystem`, `diskType`
  - `network`: `downloadSpeedBytesSec`, `uploadSpeedBytesSec`, `totalDownloadedBytes`, `totalUploadedBytes`, `activeInterface`, `interfaces[]`
  - `systemInfo`: `osName`, `osVersion`, `kernelVersion`, `hostname`, `architecture`, `manufacturer`, `model`, `uptimeSeconds`, `bootTime`, `platform`, `cpuModel`, `totalMemoryGB`, `processCount`, `threadCount`, `displayServer`, `desktopEnvironment`

---

## Prerequisites

### Node.js (Required for All Modes)
- **Node.js**: `v18+` (**Node.js v22 LTS** recommended, matching CI) and **npm** (`v10+`).
- Note on `package-lock.json`: The repository lockfile includes cross-platform optional native dependencies (such as `@rollup/rollup-win32-x64-msvc`, `@rollup/rollup-linux-x64-gnu`, `@tailwindcss/oxide-*`, `lightningcss-*`, and `@esbuild/*`). Always install dependencies cleanly with:
  ```bash
  npm ci --include=optional
  ```

### Native Desktop Toolchains (Tauri v2 + Rust)

#### Linux — Ubuntu / Debian
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"

sudo apt-get update
sudo apt-get install -y \
  libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  patchelf \
  libfuse2
```

#### Linux — Arch Linux & Fedora
- **Arch Linux** (see [Option 2](#option-2-creating-an-arch-linux-pkgtarzst-package-pkgbuild--makepkg) for full `.pkg.tar.zst` packaging):
  ```bash
  sudo pacman -Syu --needed base-devel rust nodejs npm webkit2gtk-4.1 gtk3 gdk-pixbuf2 cairo glib2 hicolor-icon-theme libayatana-appindicator
  ```
- **Fedora**:
  ```bash
  sudo dnf groupinstall "C Development Tools and Libraries"
  sudo dnf install webkit2gtk4.1-devel openssl-devel libappindicator-gtk3-devel librsvg2-devel patchelf
  ```

#### Windows 10 / Windows 11 (x64)
1. Install [Node.js v22 LTS](https://nodejs.org/).
2. Install [Rustup (`x86_64-pc-windows-msvc`)](https://rustup.rs/).
3. Install [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the **Desktop development with C++** workload and **Windows 10/11 SDK**.
4. Ensure **Microsoft Edge WebView2 Runtime** is installed (preinstalled on Windows 10/11; the NSIS installer also embeds the WebView2 bootstrapper automatically).
5. Install [NSIS](https://nsis.sourceforge.io/) if building `.exe` installers locally (`choco install nsis -y`).

---

## Running in Development & Web Production Mode

1. **Install npm dependencies** (preserving platform-specific native optional packages):
   ```bash
   npm ci --include=optional
   ```

2. **Web Development Mode (Express + Vite HMR-disabled middleware on port `3000`)**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

3. **Web Production Build & Server**:
   ```bash
   npm run build
   NODE_ENV=production npm run start
   ```
   `npm run build` compiles the Vite React frontend into `dist/` and bundles `server.ts` into `dist/server.cjs`.

4. **TypeScript Typecheck**:
   ```bash
   npm run lint
   ```

5. **Native Desktop Development Mode (Linux or Windows)**:
   ```bash
   npm run tauri dev
   ```
   Launches the Vite/Express dev server (`beforeDevCommand`) and opens the native Tauri v2 desktop window (`1320x860`, dark theme) with system tray support.

---

## Building Native Installers (`.deb`, `.AppImage`, `.pkg.tar.zst`, `.exe`, `.msi`)

### Quick Reference

| Target Package | Host OS | Command | Output Path |
|---|---|---|---|
| **Linux `.deb`** | Ubuntu / Debian | `npm run tauri build -- --bundles deb` | `src-tauri/target/release/bundle/deb/SysMon Pro_1.4.0_amd64.deb` |
| **Linux `.deb` + `.AppImage`** | Linux | `npm run tauri build -- --bundles deb,appimage` | `src-tauri/target/release/bundle/deb/*.deb` & `appimage/*.AppImage` |
| **Arch Linux `.pkg.tar.zst`** | Arch Linux | `cd packaging/arch && makepkg -si` | `packaging/arch/sysmon-pro-1.4.0-1-x86_64.pkg.tar.zst` |
| **Windows `.exe` (Cross-Compile)** | Ubuntu / Debian | `npm run build:windows` | `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/SysMon Pro_1.4.0_x64-setup.exe` |
| **Windows `.exe` (Native)** | Windows 10 / 11 | `npm run tauri build -- --bundles nsis` | `src-tauri\target\release\bundle\nsis\SysMon Pro_1.4.0_x64-setup.exe` |
| **Windows `.exe` + `.msi`** | Windows 10 / 11 | `npm run tauri build -- --bundles nsis,msi` | `nsis\*-setup.exe` & `msi\*_x64_en-US.msi` |

---

### Option 1: Creating a Linux `.deb` and `.AppImage` Package (Ubuntu / Debian)

> **Requirement**: Native Linux packages must be built on Linux with `libwebkit2gtk-4.1-dev` and the Tauri system libraries installed.

1. **Install system dependencies and Rust** (see [Linux — Ubuntu / Debian](#linux--ubuntu--debian)).
2. **Install Node dependencies and verify compilation**:
   ```bash
   npm ci --include=optional
   npm run lint
   (cd src-tauri && cargo check --all-targets)
   ```
3. **Build `.deb` and/or `.AppImage`**:
   ```bash
   # Build .deb only:
   npm run tauri build -- --bundles deb

   # Build both .deb and .AppImage:
   npm run tauri build -- --bundles deb,appimage

   # Or use the Linux config override explicitly:
   npm run tauri build -- --config src-tauri/tauri.linux.conf.json
   ```
4. **Inspect, install, or run**:
   ```bash
   # Inspect generated .deb metadata
   ls -lh src-tauri/target/release/bundle/deb/*.deb
   dpkg-deb --info src-tauri/target/release/bundle/deb/*.deb

   # Install .deb locally on Ubuntu / Debian
   sudo apt install ./src-tauri/target/release/bundle/deb/*.deb

   # Or run the portable AppImage directly
   chmod +x src-tauri/target/release/bundle/appimage/*.AppImage
   ./src-tauri/target/release/bundle/appimage/*.AppImage
   ```
   After installing the `.deb`, launch **SysMon Pro** from your desktop menu (category: `Utility`) or run `sysmon-desktop`. Uninstall with `sudo apt remove sysmon-desktop`.

---

### Option 2: Creating an Arch Linux `.pkg.tar.zst` Package (`PKGBUILD` / `makepkg`)

Because Tauri v2's built-in Linux bundler targets `.deb`, `.rpm`, and `.AppImage`, SysMon Pro provides a production-ready Arch Linux package definition at `packaging/arch/PKGBUILD` following Arch packaging standards (`/usr/bin`, `/usr/share/applications`, `/usr/share/icons/hicolor`, `/usr/share/licenses`).

1. **Install Arch Linux packaging & runtime prerequisites**:
   ```bash
   sudo pacman -Syu --needed base-devel namcap desktop-file-utils
   ```
2. **Validate the `PKGBUILD` and `.SRCINFO` metadata**:
   ```bash
   cd packaging/arch
   desktop-file-validate sysmon-pro.desktop
   namcap PKGBUILD
   makepkg --printsrcinfo
   ```
3. **Build and install the native `.pkg.tar.zst` package** (`pkgver` automatically syncs with `src-tauri/tauri.conf.json`):
   ```bash
   makepkg -si
   ```
   Or build only without installing (`makepkg -s`), then inspect and install with `pacman`:
   ```bash
   pacman -Qip sysmon-pro-*.pkg.tar.zst
   namcap sysmon-pro-*.pkg.tar.zst
   sudo pacman -U sysmon-pro-1.4.0-1-x86_64.pkg.tar.zst
   ```
   Installed files:
   - `/usr/bin/sysmon-pro` (and `/usr/bin/sysmon-desktop` compatibility symlink)
   - `/usr/share/applications/sysmon-pro.desktop`
   - `/usr/share/icons/hicolor/{32x32,64x64,128x128,256x256,512x512}/apps/sysmon-pro.png`
   - `/usr/share/licenses/sysmon-pro/LICENSE`

   Uninstall cleanly at any time via `sudo pacman -R sysmon-pro`.

---

### Option 3: Creating a Windows `.exe` Installer from Ubuntu / Debian Linux (`cargo-xwin`)

You can cross-compile a genuine **Windows 10/11 x64 NSIS `.exe` setup installer** directly from Ubuntu/Debian Linux without a Windows VM.

1. **Run the automated setup script** (`scripts/setup-windows-cross-compile.sh`):
   ```bash
   chmod +x scripts/setup-windows-cross-compile.sh
   ./scripts/setup-windows-cross-compile.sh
   ```
   The script inspects existing tools without overwriting configs and installs only what is missing:
   - `curl`, `ca-certificates`, `build-essential`, `pkg-config`
   - `llvm`, `clang`, `lld`, and `nsis` (`makensis`)
   - Node.js & npm (if not installed)
   - Rust stable toolchain + `x86_64-pc-windows-msvc` target
   - `cargo-xwin` (prebuilt binary or `cargo install --locked cargo-xwin`)

   Reload `PATH` if Rust was newly installed:
   ```bash
   source "$HOME/.cargo/env"
   ```

2. **Install npm dependencies**:
   ```bash
   npm ci --include=optional
   ```

3. **(Optional) Verify TypeScript & Windows Rust typechecking first**:
   ```bash
   npm run lint
   (cd src-tauri && cargo xwin check --target x86_64-pc-windows-msvc)
   ```

4. **Build the Windows x64 `.exe` installer**:
   ```bash
   npm run build:windows
   ```
   This executes:
   ```bash
   npm run tauri build -- --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
   ```
   - Compiles the React 19 + Vite frontend into `dist/`.
   - Cross-compiles the Rust native monitoring engine for `x86_64-pc-windows-msvc`.
   - Downloads and caches the Windows CRT & Windows SDK libraries into `~/.cache/cargo-xwin/xwin` on first run.
   - Packages the NSIS `.exe` installer with `src-tauri/icons/icon.ico` and the embedded WebView2 bootstrapper.

5. **Verify the generated `.exe` artifact**:
   ```bash
   ls -lh "src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/"*.exe
   file "src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/"*.exe
   # Expected output:
   #   src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/SysMon Pro_1.4.0_x64-setup.exe
   #   PE32+ executable (GUI) x86-64, for MS Windows
   ```

---

### Option 4: Creating a Windows `.exe` (and `.msi`) Natively on Windows 10 / 11

1. **Install prerequisites** (Node.js 22, Rust MSVC, C++ Build Tools + Windows SDK, NSIS).
2. **Clean-install dependencies & verify Rollup native module**:
   ```powershell
   npm ci --include=optional
   npm ls rollup @rollup/rollup-win32-x64-msvc
   npm run lint
   npm run build
   ```
3. **Build Windows installers**:
   ```powershell
   # Verify Windows Rust compilation
   Push-Location src-tauri
   cargo check --all-targets
   Pop-Location

   # Build NSIS (.exe) only:
   npm run tauri build -- --bundles nsis

   # OR build BOTH NSIS (.exe) and WiX (.msi):
   npm run tauri build -- --bundles nsis,msi
   ```
4. **Generated installers**:
   ```text
   src-tauri\target\release\bundle\nsis\SysMon Pro_1.4.0_x64-setup.exe
   src-tauri\target\release\bundle\msi\SysMon Pro_1.4.0_x64_en-US.msi
   ```
   The NSIS installer creates the `SysMon Pro` Start Menu folder, supports per-user or per-machine installation (`installMode: "both"`), embeds the WebView2 bootstrapper, uses LZMA compression, and registers uninstallation in Windows Settings.

---

### Option 5: Automated CI Builds via GitHub Actions

Three independent workflows build artifacts on pushes to `main`/`master`, pull requests, manual triggers (`workflow_dispatch`), and `v*` version tags:

- **`.github/workflows/build.yml`** (`ubuntu-22.04`, Node 22):
  - Installs WebKitGTK & Tauri Linux dependencies, runs `npm ci --include=optional`, `npm run lint`, `npm run build`, `cargo check --all-targets`, and `npm run tauri build -- --bundles deb,appimage`.
  - Uploads the **`SysMon-Pro-Linux-x64`** artifact (`.deb` and `.AppImage`) and attaches them to GitHub Releases on `v*` tags.
- **`.github/workflows/build-arch.yml`** (`archlinux:base-devel` container):
  - Installs Arch Linux `nodejs`, `npm`, `rust`, `webkit2gtk-4.1`, `gtk3`, `libayatana-appindicator`, `namcap`, and `desktop-file-utils`, runs `makepkg -s`, validates with `namcap` and `pacman -U`, and uploads the **`SysMon-Pro-Arch-Linux`** artifact (`sysmon-pro-*.pkg.tar.zst`) plus attaches it to GitHub Releases on `v*` tags.
- **`.github/workflows/build-windows.yml`** (`windows-latest`, Node 22, `x86_64-pc-windows-msvc`):
  - Ensures `makensis` is installed, performs a clean `npm ci --include=optional`, verifies `@rollup/rollup-win32-x64-msvc`, runs `npm run lint`, `npm run build`, `cargo check --all-targets`, and `npm run tauri build -- --bundles nsis,msi`.
  - Verifies non-empty `.exe` and `.msi` outputs, uploads the **`SysMon-Pro-Windows-x64-Setup`** artifact, and attaches both installers to a **GitHub Release** whenever pushing a `v*` tag (e.g., `git tag v1.4.0 && git push origin v1.4.0`).

---

## NPM Scripts & Configuration Reference

### `package.json` Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `tsx server.ts` | Start full-stack Express + Vite server on port `3000`. |
| `npm run build` | `vite build && esbuild server.ts ...` | Build production React bundle (`dist/`) and Node server (`dist/server.cjs`). |
| `npm run start` | `node dist/server.cjs` | Run compiled production web server (`NODE_ENV=production`). |
| `npm run preview` | `vite preview` | Preview built static frontend assets via Vite. |
| `npm run lint` | `tsc --noEmit` | Run strict TypeScript typechecking across the frontend and server. |
| `npm run tauri` | `tauri` | Invoke Tauri v2 CLI (`dev`, `build`, `info`). |
| `npm run build:windows` | `npm run tauri build -- --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis` | Cross-compile Windows x64 NSIS `.exe` installer from Linux. |
| `npm run clean` | `rm -rf dist server.js` | Remove built frontend and server output artifacts. |

### Tauri Configuration Files
- **`src-tauri/tauri.conf.json`**: Product name (`SysMon Pro`), version (`1.4.0`), bundle identifier (`com.sysmon.desktop`), window dimensions (`1320x860`, dark theme), valid Tauri v2 `bundle.category` (`"Utility"`), and Windows NSIS/WiX/WebView2 configuration. The system tray icon is initialized exclusively in `src-tauri/src/tray/mod.rs` to avoid duplicate Tauri v2 tray instances.
- **`src-tauri/tauri.linux.conf.json`**: Overrides `bundle.targets` to `["deb", "appimage"]` for Linux builds.
- **`src-tauri/capabilities/default.json`**: Grants `core:default`, `core:event:default`, and `shell:default` permissions to the desktop window.

---

## Directory Layout

```text
.
├── .github/workflows/
│   ├── build.yml                       # Ubuntu CI workflow (.deb & .AppImage)
│   ├── build-arch.yml                  # Arch Linux CI workflow (.pkg.tar.zst)
│   └── build-windows.yml               # Windows CI workflow (NSIS .exe, .msi & GitHub Releases)
├── docs/assets/
│   ├── sysmon-banner.svg               # Vector hero banner
│   ├── sysmon-architecture.svg         # Dual-engine cross-platform architecture diagram
│   ├── sysmon-live-telemetry.svg       # Animated live hardware telemetry preview
│   └── sysmon-live-network.svg         # Animated live 10-phase network diagnostics preview
├── packaging/arch/
│   ├── PKGBUILD                        # Arch Linux package build script (makepkg)
│   ├── .SRCINFO                        # Arch package metadata
│   └── sysmon-pro.desktop              # Freedesktop desktop launcher entry
├── scripts/
│   ├── generate_app_icon.py            # Generates desktop/mobile app icon assets
│   └── setup-windows-cross-compile.sh  # Installs LLVM/Clang/LLD/NSIS/cargo-xwin on Ubuntu
├── src/
│   ├── components/                     # Core UI + network/{applications,connections,packets,wifi,dns,security,speed-test,devices}/
│   ├── hooks/                          # useSystemStats (Tauri event stream + HTTP polling), useProcesses
│   ├── pages/                          # Overview, Processes, Cpu, Memory, Gpu, Disk, Network, Settings
│   ├── services/                       # systemMonitor.ts, tauriBridge.ts (IPC + REST fallback + benchmark)
│   ├── store/                          # systemStore.ts (Zustand state, settings, history buffer)
│   ├── stores/                         # network, application-network, connection, packet, wifi, dns, security, speed-test, device-discovery stores
│   ├── types/                          # system.ts, process.ts, network.ts, devices.ts, security.ts, speed-test.ts
│   ├── utils/                          # Null-safe formatters returning 'N/A' for missing sensors
│   ├── App.tsx                         # Main shell, sidebar navigation, responsive header
│   ├── index.css                       # Tailwind CSS v4 entry and custom utility styles
│   └── main.tsx                        # React 19 mount entry
├── src-tauri/
│   ├── capabilities/default.json       # Tauri v2 window & IPC capability permissions
│   ├── icons/                          # .ico, .icns, PNG desktop/mobile icon sets
│   ├── src/
│   │   ├── cpu/                        # mod.rs, linux.rs (sysfs/hwmon/loadavg), windows.rs (Registry/PDH)
│   │   ├── disk/                       # mod.rs (/proc/diskstats & Windows PDH \LogicalDisk(*))
│   │   ├── gpu/                        # mod.rs, detection.rs, nvidia.rs (NVML/nvidia-smi), amd.rs, intel.rs
│   │   ├── memory/                     # mod.rs (/proc/meminfo & GlobalMemoryStatusEx + PDH)
│   │   ├── network/                    # Overview, applications, connections, packet_monitor/, wifi/, dns/, security/, speed_test/, device_discovery/
│   │   ├── platform/                   # mod.rs, linux.rs, windows.rs (OS detection, DMI/Registry, thread counts)
│   │   ├── processes/                  # mod.rs (process inspection & guarded SIGTERM / WM_CLOSE + TerminateProcess)
│   │   ├── models.rs                   # Unified Serde camelCase telemetry structs
│   │   ├── sys_monitor.rs              # Thread-safe MonitorEngine orchestrator
│   │   └── main.rs                     # Tauri v2 builder, async IPC commands, single-loop emitter
│   ├── Cargo.toml                      # Rust dependencies & Windows 0.52 Win32/PDH/DXGI features
│   ├── tauri.conf.json                 # Primary Tauri v2 + Windows NSIS/WiX bundle config
│   └── tauri.linux.conf.json           # Linux .deb / .AppImage bundle override
├── server-devices.ts                   # Express Phase 9 HostDeviceDiscoveryMonitor (neighbor/ARP, OUI, ping/TCP, history, export)
├── server-dns.ts                       # Express Phase 6 DNS Monitor parser, correlator, OS discovery & diagnostics
├── server-security.ts                  # Express Phase 7 Security Monitor engine, rules, allowlists & alert store
├── server-speedtest.ts                 # Express Phase 8 Speed & Quality throughput/latency/jitter worker & history
├── server-wifi.ts                      # Express Phase 5 Wi-Fi Analyzer host collector & parsers
├── server.ts                           # Express + Vite/static production server (port 3000)
├── package.json                        # Scripts & frontend/Node dependencies
├── package-lock.json                   # Cross-platform npm lockfile (Linux, Windows, macOS native packages)
└── LICENSE                             # MIT License
```

---

## Troubleshooting

- **`Cannot find module @rollup/rollup-win32-x64-msvc` on Windows**:
  Delete `node_modules` and reinstall cleanly with optional dependencies enabled:
  ```powershell
  Remove-Item -Recurse -Force node_modules -ErrorAction SilentlyContinue
  npm ci --include=optional
  npm ls rollup @rollup/rollup-win32-x64-msvc
  ```
- **`Found version mismatched Tauri packages` during `tauri build`**:
  Ensure `@tauri-apps/api`, `@tauri-apps/plugin-shell`, and `@tauri-apps/cli` in `package.json` / `package-lock.json` match the minor versions of `tauri` and `tauri-plugin-shell` in `src-tauri/Cargo.lock`, then run `npm ci --include=optional`.
- **Low-memory Linux-to-Windows cross-compilation**:
  Limit parallel Rust compiler jobs to prevent OOM kills:
  ```bash
  CARGO_BUILD_JOBS=2 npm run build:windows
  ```
- **`cargo: command not found` or `makensis` missing on Ubuntu**:
  Reload your Rust environment with `source "$HOME/.cargo/env"` and verify `nsis` is installed (`sudo apt-get install -y nsis`).

---

## License

MIT License — see [LICENSE](LICENSE) for full details.
