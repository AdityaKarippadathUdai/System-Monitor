# Network Diagnostics (10-Phase Suite)

The **Network** workspace (`src/pages/Network.tsx`, `src-tauri/src/network/`) delivers a unified **10-phase** network monitoring, packet dissection, spectrum analysis, security auditing, speed benchmarking, LAN discovery, and analytics suite. Rather than spawning redundant kernel capture handles or polling loops, phases share a coordinated OS socket and packet-tap pipeline across both **Tauri Desktop Mode** (Rust IPC events) and **Web Mode** (`server.ts` + `server-*.ts` HTTP workers).

![SysMon Pro Live 10-Phase Network Diagnostics](/images/sysmon-live-network.svg)

---

## Global Workspace Controls & Streaming Behavior

The top toolbar in `NetworkPage` applies consistent scoping and sampling across all tabs:

- **10 Sub-Tabs (`activeTab` in `useApplicationNetworkStore`)**:
  `Overview` · `Applications` · `Connections` · `Packet Monitor` · `Wi-Fi Analyzer` · `DNS Monitor` · `Security` · `Speed & Quality` · `Devices` · `Analytics & PCAP` (with live badge counters for active alerts, open connections, retained packets, nearby APs, DNS queries, and discovered LAN devices).
- **Interface Scope Selector**: Filter telemetry to `All Interfaces` or focus on a specific adapter (`eth0`, `wlan0`, `Ethernet`, etc.).
- **Virtual Interface Toggle (`Virtual: On / Off`)**: Controls whether VPN, Docker/bridge, loopback, or virtual adapters contribute to aggregate RX/TX throughput totals (`is_included_in_aggregate` in `src-tauri/src/network/statistics.rs`).
- **Sampling Interval (`Rate`)**: `500ms`, `1s`, `2s`, `5s`, or `10s` (`setNetworkMonitoringActive` in `AdvancedNetworkMonitor`, clamped safely to `500..=10000ms`).
- **Pause / Resume & Manual Refresh**: Freezes automatic UI polling/streaming cleanly or forces an immediate active-tab refresh.
- **On-Demand Listener Lifecycle**: Heavy subsystems (`packets`, `wifi`, `dns`, `security`, `speed-test`, `devices`, `analytics`) only attach Tauri event listeners or Express polling timers when their tab is active or when the user explicitly turns on background monitoring/capture—tearing everything down cleanly on unmount or tab switch.

---

## Cross-Module Data & Shared Tap Architecture

```mermaid
flowchart TB
    subgraph OS["OS Networking & Kernel Primitives"]
        NIC["Interfaces & Counters<br/>Linux: /sys/class/net, libc::getifaddrs<br/>Windows: GetAdaptersAddresses"]
        SOCK["Socket & PID Attribution<br/>Linux: /proc/net/{tcp,udp}* + /proc/pid/fd<br/>Windows: IpHelper + TCP EStats"]
        CAP["Raw Packet Capture<br/>Linux: libpcap.so / AF_PACKET<br/>Windows: Npcap wpcap.dll"]
        WIFIOS["Wireless Drivers<br/>Linux: nmcli, iw, wireless, rfkill<br/>Windows: wlanapi.dll"]
        LAN["Neighbor & LAN Discovery<br/>Linux: Netlink RTM_GETNEIGH, /proc/net/arp, ping<br/>Windows: GetIpNetTable2, SendARP, ping"]
    end

    subgraph Engine["Rust Network Modules (src-tauri/src/network/)"]
        P1["Phase 1: Overview & TrafficAggregator"]
        P2["Phase 2: attribution/ & processes/"]
        P3["Phase 3: connections/ & ConnectionMonitor"]
        P4["Phase 4: packet_monitor/"]
        P5["Phase 5: wifi/"]
        P6["Phase 6: dns/ (RFC 1035 Correlator)"]
        P7["Phase 7: security/ (Heuristics & Rules)"]
        P8["Phase 8: speed_test/ (HTTP/TLS, Ping, Jitter, Loss)"]
        P9["Phase 9: device_discovery/ (Subnets, OUI, NBSTAT)"]
        P10["Phase 10: analytics/ & pcap_analysis/"]
    end

    NIC --> P1
    SOCK --> P2
    SOCK --> P3
    CAP --> P4
    P4 -->|"Shared Tap: set_dns_tap (zero duplicate socket)"| P6
    WIFIOS --> P5
    LAN --> P9

    P2 --> P7
    P3 --> P7
    P5 --> P7
    P6 --> P7
    P9 --> P7

    P1 & P2 & P3 & P4 & P5 & P6 & P7 & P8 & P9 --> P10
    FILES["Offline .pcap / .pcapng Files"] --> P10
```

---

## Phase 1 — Network Overview & Interface Manager

**Frontend**: `NetworkOverviewCards`, `NetworkTrafficChart`, `NetworkStatistics`, `NetworkInterfacesPanel`, `NetworkInterfaceDetails`, `NetworkHistoryAnalytics` (`useNetworkStore`)
**Backend**: `src-tauri/src/network/mod.rs`, `interfaces.rs`, `traffic.rs`, `statistics.rs`, `history.rs`

### Capabilities
- **6 Live Summary Cards**: Download rate, Upload rate, Active Interface health, Total Session RX/TX volume, Active Connection count, and Tracking Window summary (`bps` / `KB/s` / `MB/s` unit toggle).
- **Real-Time Traffic Chart & Historical Analytics**: Tracks aggregate or single-interface throughput across selectable time windows with per-interface history snapshots (`record_all_interface_histories`).
- **Interface Inspector & Ping Monitor**: Drill into any detected physical or virtual adapter (`NetworkInterfaceDetails`) for MAC, IPv4/IPv6 addresses, link speed, MTU, RX/TX errors/drops, and run on-demand **Ping Target** checks (native OS ICMP `ping` with async `2000ms` TCP connect fallback when ICMP is blocked).

---

## Phase 2 — Application Network Monitor

**Frontend**: `ApplicationNetworkMonitor`, `ApplicationDetails`, `ApplicationUsageCards`, `ApplicationUsageTable`, `ApplicationTrafficChart`, `AttributionStatus` (`useApplicationNetworkStore`)
**Backend**: `src-tauri/src/network/attribution/`, `processes/`

### How Process Attribution Works

| Platform | Socket-to-PID Mapping | Bandwidth Accounting | Permission Behavior |
|---|---|---|---|
| **Linux** | Reads `/proc/net/{tcp,tcp6,udp,udp6}` socket inodes and matches them against `/proc/<pid>/fd` links | Tracks socket churn and process network activity across refresh cycles | Sees current user PIDs natively; reading other users' `/proc/<pid>/fd` requires `CAP_DAC_READ_SEARCH` or root |
| **Windows 10/11** | Queries Win32 IpHelper extended TCP/UDP owner tables (`PID` -> socket) | Uses **Windows TCP Extended Statistics (`EStats`)** for per-connection byte deltas | Socket ownership works for standard users; `EStats` byte counters require Administrator elevation (`ERROR_ACCESS_DENIED` surfaces via `AttributionStatus` instead of estimating) |

- **Drill-Down View**: Clicking any process opens `ApplicationDetails` showing per-app RX/TX rates, cumulative totals, active remote endpoints, and socket state breakdown.
- **Process Network Alerts**: Evaluates configurable application bandwidth/connection thresholds (`evaluateAlerts`) with live tab badge counts.

---

## Phase 3 — Connection Inspector

**Frontend**: `NetworkConnections`, `ConnectionSummaryCards`, `ConnectionFilters`, `ConnectionTable`, `ConnectionDetails`, `ConnectionTimeline`, `ConnectionHistory`, `ConnectionStateBadge` (`useConnectionStore`)
**Backend**: `src-tauri/src/network/connections/`, `connection_monitor.rs`

### Capabilities
- **Live Socket Table**: Inspects active IPv4/IPv6 `TCP` and `UDP` endpoints, local/remote IP & port, socket state (`ESTABLISHED`, `LISTEN`, `SYN_SENT`, `TIME_WAIT`, `CLOSE_WAIT`), owning process name/PID, and bidirectional stats.
- **Dedicated Polling Speed**: Defaults to tunable polling (`connPollingMs`, `500..=10000ms`) and emits `connections_stream` + `connection_events` lifecycle notifications whenever connections open, transition state, or close.
- **Cross-Link to App Monitor**: Clicking any connection's owning process jumps straight to **Applications** with that PID selected in `ApplicationDetails`.

---

## Phase 4 — Live Packet Monitor

**Frontend**: `PacketMonitorPage`, `PacketCaptureToolbar`, `PacketCaptureSettings`, `PacketPermissionStatus`, `PacketStatisticsCards`, `PacketTrafficChart`, `PacketFilters`, `PacketTable`, `PacketDetailsPanel`, `PacketHexViewer`, `PacketExportDialog` (`usePacketStore`)
**Backend**: `src-tauri/src/network/packet_monitor/` | **Express Fallback**: `server.ts` Linux `AF_PACKET` worker

### Capture Backends & Link-Layer Support
- **Linux (`libpcap.so` + `AF_PACKET` fallback)**:
  - Dynamically loads `libpcap.so` at runtime (`dlopen`) when installed—enabling kernel-compiled **BPF capture filters**, `pcap_stats` kernel drop counters, and link-layer detection.
  - Automatically falls back to Linux `AF_PACKET` (`SOCK_RAW`) if `libpcap` is missing, supporting live capture and in-memory Display Filters.
  - Decodes `DLT_EN10MB` (Ethernet + `802.1Q` VLAN tags), `DLT_LINUX_SLL` / `DLT_LINUX_SLL2`, `DLT_NULL` / `DLT_LOOP`, and `DLT_RAW` (`ARPHRD_NONE` VPN/tun interfaces).
- **Windows (`Npcap` / `wpcap.dll`)**:
  - Dynamically loads `%SystemRoot%\System32\Npcap\wpcap.dll` when Npcap is installed in WinPcap-compatible mode.
  - Detects Npcap's **"Restrict driver access to Administrators only"** policy cleanly and guides the user via `PacketPermissionStatus` without spawning hidden UAC prompts.

### Capture Filter (BPF) vs. Display Filter

| Filter Type | Execution Layer | Examples & Behavior |
|---|---|---|
| **Capture Filter (BPF)** | OS Kernel (`libpcap` / `Npcap`) before packets reach user space | `tcp port 443`, `udp port 53`, `host 1.1.1.1`, `icmp or icmp6`, `not port 22`. Changing BPF requires stopping and restarting the capture session. |
| **Display Filter** | Retained in-memory ring buffer (`PacketFilters`) | Search query, quick protocol buttons (`ALL`, `TCP`, `UDP`, `ICMP`, `ICMPv6`, `ARP`, `DNS`, `HTTP`, `HTTPS`, `OTHER`), direction (`Incoming`, `Outgoing`, `Unknown`), IPv4/IPv6 family, and source/dest IP or port. |

### Privacy, Integrity & Binary Export
- **User-Initiated Only**: Never auto-starts on boot/app open and never silently hops interfaces if the chosen interface goes down.
- **Payload Hygiene**: TLS traffic is never decrypted (only record header / ClientHello SNI metadata is inspected). HTTP `Authorization` headers, cookies, credentials, and URL query parameters are stripped/never displayed.
- **Confirmed vs. Port Hints**: Protocol tags distinguish confirmed header decodes (`dns_header`, `http_plaintext_header`, `tls_record_header`) from port heuristics (`portHint`), and unknown OS drop counts show `N/A` rather than `0`.
- **`.pcap` & `.pcapng` Export**: Writes standard Wireshark/tshark-compatible classic `.pcap` (`0xA1B2C3D4`) or `.pcapng` (SHB + IDB + padded EPB) files with streaming `packet_export_progress` events.

---

## Phase 5 — Wi-Fi Analyzer

**Frontend**: `WifiAnalyzerPage`, `WifiConnectionCard`, `WifiSummaryCards`, `WifiScanToolbar`, `WifiPermissionStatus`, `WifiSignalChart`, `WifiChannelChart`, `WifiBandDistribution`, `WifiNetworkTable`, `WifiNetworkDetails`, `WifiSecurityBadge`, `WifiHistory` (`useWifiStore`)
**Backend**: `src-tauri/src/network/wifi/` | **Express Fallback**: `server-wifi.ts`

### OS Backends & Permissions
- **Linux**: Invokes `Command::new` argument arrays (`nmcli -t -f ... device wifi list`, `iw dev <iface> scan`, `iw dev <iface> link`) plus `/sys/class/net/<iface>/wireless`, `/proc/net/wireless`, and `/sys/class/rfkill`. Never calls `nmcli -s` or accesses saved Wi-Fi passphrases.
- **Windows**: Dynamically loads `wlanapi.dll` (`WlanOpenHandle`, `WlanEnumInterfaces`, `WlanQueryInterface`, `WlanScan`, `WlanGetNetworkBssList`, `WlanGetAvailableNetworkList`, `WlanFreeMemory`). Parses 802.11 HT/VHT/HE Information Elements for `20 / 40 / 80 / 160 MHz` channel widths, PHY generation (`802.11n/ac/ax/be`), RSSI (`dBm`), signal `%`, and auth/cipher suite. Requires **Windows Location Services** enabled for desktop apps (`ERROR_ACCESS_DENIED (5)` displays explicit fix steps).

### Integrity, Channel Analysis & History
- **Passive Open, Explicit Active Scan**: Entering the tab reads passive link status (`wifi_connection_stream`, `wifi_signal_stream`) only. Active RF rescans run strictly on **Scan Now** or opt-in **Auto Scan** (`Off` by default, `15s–300s` interval, hardware-throttled `>= 8s`).
- **BSSID Identity**: Deduplicates per normalized **BSSID** (`AA:BB:CC:DD:EE:FF`) so mesh APs sharing an SSID remain individually visible; hidden networks render as `Hidden Network`.
- **Frequency-Driven Bands**: Strictly classifies `2.4 GHz` (`2400–2500 MHz`), `5 GHz` (`4900–5925 MHz`), and `6 GHz` (`>5925–7125 MHz`) from center frequency.
- **Channel Density Caveat**: `WifiChannelChart` measures observed nearby beacon count and channel overlap—explicitly noting that passive scans cannot measure radio airtime %, frame retries, or non-Wi-Fi RF noise.
- **Local OUI & Storage**: Offline IEEE OUI vendor lookup with `0x02` randomized MAC awareness; stores observation history strictly locally in `wifi_history.json` (`1–30` days configurable retention, default `7`, with one-click wipe).

---

## Phase 6 — DNS Monitor

**Frontend**: `DnsMonitorPage`, `DnsSummaryCards`, `DnsQueryFilters`, `DnsQueryTable`, `DnsQueryDetails`, `DnsServerMonitor`, `DnsCachePanel`, `DnsPerformanceChart`, `DnsResponseDistribution`, `DnsDomainAnalytics`, `DnsDiagnostics`, `DnsHistory`, `DnsPrivacySettings` (`useDnsStore`)
**Backend**: `src-tauri/src/network/dns/` | **Express Fallback**: `server-dns.ts`

### Zero-Duplicate Tap & RFC 1035 Engine
- **Shared Capture Pipeline**: Calls `set_dns_tap` to receive clones of DNS frames directly from Phase 4 Packet Monitor whenever capture is already running. If Packet Monitor is stopped, starting DNS Monitor initializes capture via the Phase 4 backend without duplicating sockets.
- **Wire Decoding & Correlation**: Bounds-checked RFC 1035 + EDNS0 parser supporting `A`, `AAAA`, `CNAME`, `MX`, `TXT`, `NS`, `PTR`, `SOA`, `SRV`, `CAA`, `HTTPS`, `SVCB`, and `OPT` records across UDP and 2-byte length-prefixed TCP DNS with compression-loop guards. Correlates queries/responses on `(clientIp, clientPort, serverIp, serverPort, transport, transactionId, normalizedQname)` with monotonic clock RTTs and a `5000ms` pending sweep.
- **OS Resolver & Cache Discovery**:
  - **Linux**: Reads `resolvectl status`, `resolvectl statistics`, and `/etc/resolv.conf` (identifying local stubs `127.0.0.53`/`127.0.0.1`/`::1`, DoT mode, VPN DNS splits, and `systemd-resolved` cache metrics).
  - **Windows**: Reads `GetAdaptersAddresses` DNS lists, Registry (`SearchList`, `DohWellKnownServers`), and dynamically queries `dnsapi.dll` `DnsGetCacheDataTable`.
- **Privacy & Encryption Transparency**: Both `monitoringEnabled` and `persistHistory` default to `false`. History saves locally (`dns_history.json`, `1–30` days), CSV exports escape formula-injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`), and encrypted `DoH` / `DoT` / `DoQ` traffic is flagged transparently as invisible to cleartext wire sniffing.

---

## Phase 7 — Network Security Monitor

**Frontend**: `SecurityPage`, `SecurityOverview`, `SecurityStatusCard`, `SecurityAlertFilters`, `SecurityAlertList`, `SecurityAlertDetails`, `PortSecurityMonitor`, `TrafficAnomalies`, `EndpointHistory`, `ConnectionDnsSections`, `SecurityManagementViews` (`useSecurityStore`)
**Backend**: `src-tauri/src/network/security/` | **Express Fallback**: `server-security.ts`

### Capabilities
- **Multi-Signal Heuristic Engine**: Correlates live sockets, listening ports, DNS queries, Wi-Fi auth posture, and Phase 9 LAN device events (`device_new_discovered`, `device_unknown_discovered`, `device_ip_changed`, `device_flapping_presence`) into explainable security alerts without crying wolf.
- **Triage & Lifecycle**: Filter alerts by severity/category/status (`active`, `acknowledged`, `resolved`, `dismissed`), attach investigator notes, inspect rule triggers (`SecurityAlertDetails`), and classify expected vs. unexpected local listening ports (`PortSecurityMonitor`).
- **Rules, Allowlists & Baselines**: Enable/disable rules individually, adjust sensitivity, add allowlist exemptions (by process, IP, port, or domain), learn/reset normal host baselines, and export filtered alerts to CSV/JSON.

---

## Phase 8 — Speed & Quality Monitor

**Frontend**: `SpeedTestPage`, `SpeedTestDashboard`, `SpeedTestControl`, `SpeedTestProgress`, `SpeedTestResults`, `SpeedTestServerSelector`, `LatencyMonitor`, `LatencyChart`, `JitterMonitor`, `PacketLossMonitor`, `StabilityMonitor`, `NetworkQualityScore`, `NetworkQualityHistory`, `NetworkQualitySettings` (`useSpeedTestStore`)
**Backend**: `src-tauri/src/network/speed_test/` | **Express Fallback**: `server-speedtest.ts`

### Capabilities
- **Multi-Stream Throughput Benchmarks**: User-initiated single/multi-stream HTTP/TLS download and upload probes streaming real-time `speed_test_progress`, `speed_test_sample`, and `speed_test_completed` telemetry.
- **Latency, Jitter & Packet Loss Monitors**: Configurable ICMP/TCP/HTTP target probing (`LatencyMonitor`, `JitterMonitor`), dedicated packet-loss probe sessions (`PacketLossMonitor`), and composite stability scoring (`NetworkQualityScore`).
- **Custom Servers & Clean Cancellation**: Manage built-in or user-supplied test endpoints (`add_speed_test_server` / `remove_speed_test_server`), persist local test history, and abort in-flight transfers immediately on cancel or app exit.

---

## Phase 9 — Network Device Discovery

**Frontend**: `DevicesPage`, `DiscoveryControls`, `DeviceSummaryCards`, `LocalNetworkPanel`, `DeviceTable`, `UnknownDevicesPanel`, `DeviceDetailsPanel`, `DeviceHistoryPanel`, `DiscoverySettingsExport` (`useDeviceDiscoveryStore`)
**Backend**: `src-tauri/src/network/device_discovery/` | **Express Fallback**: `server-devices.ts`

### Discovery Architecture & Safety Guards
- **Strict Private Subnet Guard**: Enumerates active local interfaces (`RFC 1918`, `RFC 6598`, `169.254.0.0/16`, `fe80::/10`, `fc00::/7`) and **hard-blocks scanning public IP ranges**. Prefixes larger than `/22` are bounded safely unless explicitly expanded in settings.
- **OS Native Discovery Primitives**:
  - **Linux**: Kernel **Netlink `RTM_GETNEIGH`**, `/proc/net/arp`, and `ip neigh show`, plus bounded OS `ping` sweeps, optional bounded TCP connect probes (`22, 80, 443, 445, 554, 631, 3389, 5353, 8008, 8080, 9100`), reverse DNS (`getnameinfo`), mDNS `.local`, pure-Rust **RFC 1002 UDP `137` NetBIOS (`NBSTAT`)**, and `/etc/hosts` hints.
  - **Windows**: `GetIpNetTable2` neighbor cache + `SendARP` local ARP sweeps, OS `ping` (`CREATE_NO_WINDOW`), optional TCP probes, reverse DNS / mDNS / NetBIOS `NBSTAT`, and Windows `hosts` hints.
- **Offline OUI & Randomized MAC Flagging**: Resolves MAC prefixes via an embedded IEEE OUI registry (plus custom local `oui.txt`/CSV/JSON file import), flags locally-administered / randomized MACs (`0x02` bit), and labels guessed categories honestly as *inferred/likely*.
- **Inventory, Probing & Auto-Pause**: `autoDiscoveryEnabled` is **off by default** and auto-pauses whenever host CPU exceeds the configured threshold (`85%`). Supports single-device **`Probe Now`** RTT charts, Trust/Ignore/Favorite tags, unknown-device triage, `device_discovery_history.json` (`1h`–`all` timelines), scoped CSV/JSON export (`all`, `online`, `unknown`, `selected`), and Phase 7 Security anomaly emission.

---

## Phase 10 — Network Analytics & Offline PCAP Analyzer

**Frontend**: `AnalyticsPage`, `AnalyticsOverviewSection`, `TrafficAnalyticsSection`, `ProtocolApplicationEndpointSection`, `DiagnosticsAnalyticsSection`, `AnalyticsReportsSection`, `PcapAnalyzerSection`, `PcapPacketInspector` (`useNetworkAnalyticsStore`)
**Backend**: `src-tauri/src/network/analytics/`, `src-tauri/src/network/pcap_analysis/` | **Express Fallback**: `server-analytics.ts`, `server-pcap.ts`

### Unified Cross-Module Analytics
- **Multi-Source Aggregation**: Correlates snapshots across Phases 1–9 over selectable `5m`, `15m`, `1h`, `6h`, `24h`, `7d`, `30d`, or `custom` time ranges with optional **`comparePrevious`** period deltas.
- **Coverage & Zero-Fabrication Guarantees**:
  - Explicitly computes per-module coverage (`available`, `partial`, `unavailable`) and expected-vs-observed snapshot ratios (`hasDataGap` marks collection gaps honestly without interpolation).
  - Never splits unattributed interface traffic proportionally across apps or devices, never invents remote endpoint byte totals when packet capture is stopped, and distinguishes DNS timeouts from `NXDOMAIN`/`SERVFAIL`.
- **Saved Filters & Reports**: Save/reuse custom analytics filters, store schema-versioned local history (`network_analytics.json`), and generate/export comprehensive **Markdown**, **JSON**, and formula-safe **CSV** reports.

### Offline PCAP / PCAPNG File Analyzer
- **Streaming Binary Parser**: Reads classic `.pcap` (microsecond and nanosecond precision, both little-endian and big-endian magic `0xA1B2C3D4`, `0xD4C3B2A1`, `0xA1B23C4D`, `0x4D3CB2A1`) and multi-section `.pcapng` (`0x0A0D0D0A` SHB per-section endianness BOM, IDB `if_tsresol`/`link_type`/`snaplen`, Enhanced/Simple/Obsolete Packet Blocks) with live `pcap_analysis_progress` updates and cancellation support.
- **Bounds-Checked L2–L7 Dissector (`PcapPacketInspector`)**:
  - Link: `Ethernet II`, `802.1Q VLAN`, `Linux SLL / SLL2`, `Loopback / NULL`, `Raw IP`.
  - Network & Transport: `ARP`, `IPv4`, `IPv6`, `TCP`, `UDP`, `ICMP`, `ICMPv6` with IPv4/TCP/UDP checksum validation flags and interactive hex/ASCII byte highlighting.
  - Application Metadata (plaintext only): `DNS`, `TLS ClientHello SNI`, `HTTP` request/status lines, `QUIC` Initial/Short header recognition, `mDNS`, `SSDP`, `DHCP`, and `NTP`.
- **Display Filter Engine, Conversations & Heuristics**:
  - Compiles validated expressions (`proto == tcp && port == 443`, `ip == ...`, `tcp.flags contains SYN`, `dns.domain contains ...`, `tls.sni == ...`, `len > 100`).
  - Reconstructs bidirectional conversations, correlates DNS query–response RTTs, flags bounded TCP heuristic candidates (retransmissions, duplicate ACKs, out-of-order, zero-window with explicit heuristic caveats), and exports `all`, `filtered`, `selected`, or `conversation` subsets to `.pcap`, `.pcapng`, `.csv`, or `.json`.
