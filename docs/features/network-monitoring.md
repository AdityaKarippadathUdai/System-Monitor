# Network Diagnostics (10-Phase Suite)

The **Network** view (`src/pages/Network.tsx`, `src-tauri/src/network/`) delivers a complete **10-phase** network monitoring and packet diagnostics suite sharing underlying OS sockets and packet taps to avoid duplicate overhead.

![SysMon Pro Live 10-Phase Network Diagnostics](/images/sysmon-live-network.svg)

```mermaid
flowchart LR
    OS["OS Interfaces & Raw Sockets<br/>(libpcap / AF_PACKET / Npcap / Netlink / Win32)"] --> PM["Phase 4: Packet Monitor"]
    PM -->|Shared Tap: set_dns_tap| DNS["Phase 6: DNS Monitor"]
    OS --> WIFI["Phase 5: Wi-Fi Analyzer"]
    OS --> CONN["Phase 2–3: Apps & Connections"]
    OS --> DEV["Phase 9: LAN Device Discovery"]
    OS --> SPD["Phase 8: Speed & Quality"]
    CONN --> SEC["Phase 7: Security Monitor"]
    DNS --> SEC
    WIFI --> SEC
    DEV --> SEC
    PM --> ANA["Phase 10: Network Analytics"]
    WIFI --> ANA
    DNS --> ANA
    SEC --> ANA
    SPD --> ANA
    DEV --> ANA
    PCAP[".pcap / .pcapng Files"] --> ANA
```

## Phase Breakdown

### 1. Network Overview
- Enumerates active Ethernet, Wi-Fi, VPN, Virtual, and Loopback interfaces via `/sys/class/net/*` + `libc::getifaddrs` on Linux and `GetAdaptersAddresses` on Windows.
- Tracks live download/upload speeds (`B/s`), cumulative RX/TX totals, IPv4/IPv6/MAC metadata, and provides an interactive **Ping Target Monitor** (ICMP with automatic async TCP `2000ms` connect fallback).

### 2. Application Network Monitor (`attribution/`)
- Maps active sockets to owning processes (`pid`, `processName`, upload/download bandwidth rates, connection counts, and application network alerts).
- **Linux**: Correlates `/proc/net/{tcp,tcp6,udp,udp6}` socket inodes with `/proc/<pid>/fd`.
- **Windows**: Uses IpHelper socket tables; TCP Extended Statistics (`EStats`) byte counters require Administrator elevation (`ERROR_ACCESS_DENIED` reports `N/A` honestly).

### 3. Connection Inspector (`connections/`)
- Real-time table of live TCP/UDP sockets, local/remote endpoints, socket state (`ESTABLISHED`, `LISTEN`, `TIME_WAIT`, etc.), listening port inventory, and socket lifecycle history events.

### 4. Packet Monitor (`packet_monitor/`)
- **Capture Backends**:
  - **Linux**: Dynamically loads `libpcap.so` when available (supporting kernel BPF filters and `pcap_stats` drop counts) and falls back seamlessly to Linux `AF_PACKET` (`SOCK_RAW`) for raw packet capture (`DLT_EN10MB` + 802.1Q VLAN, `DLT_LINUX_SLL` / `SLL2`, `DLT_NULL` / `DLT_LOOP`, `DLT_RAW`).
  - **Windows**: Dynamically loads `%SystemRoot%\System32\Npcap\wpcap.dll` and detects Admin-only Npcap restriction policies without triggering hidden UAC prompts.
- **BPF Capture Filter vs. Display Filter**: Supports kernel-compiled BPF filters (`tcp port 443`, `udp port 53`, `host 1.1.1.1`) alongside non-destructive memory Display Filters (`ALL/TCP/UDP/ICMP/ICMPv6/ARP/DNS/HTTP/HTTPS/OTHER`, direction, IP family, and IP/port search).
- **Privacy & Integrity**: Never auto-starts at launch, never silently switches interfaces, never decrypts TLS payloads, and never extracts HTTP cookies, `Authorization` headers, or URL query strings.
- **Export**: Saves retained buffers in standard **`.pcap`** (`0xA1B2C3D4`) or **`.pcapng`** (SHB + IDB + EPB) formats compatible with Wireshark and `tshark`.

### 5. Wi-Fi Analyzer (`wifi/`)
- **Linux**: Executes `Command::new` arrays for `nmcli` and `iw` alongside `/sys/class/net/<iface>/wireless`, `/proc/net/wireless`, and `/sys/class/rfkill` (never reads saved Wi-Fi passwords via `nmcli -s`).
- **Windows**: Dynamically loads `wlanapi.dll` (`WlanOpenHandle`, `WlanEnumInterfaces`, `WlanQueryInterface`, `WlanScan`, `WlanGetNetworkBssList`, `WlanGetAvailableNetworkList`) and parses 802.11 HT/VHT/HE elements for channel widths (`20/40/80/160 MHz`) and PHY generation (`802.11n/ac/ax/be`). Requires Windows Location Services enabled for desktop apps.
- **Safeguards**: Opens passively without launching active scans; BSSIDs are never collapsed by SSID; frequency-derived `2.4 / 5 / 6 GHz` bands; offline IEEE OUI lookup; local `wifi_history.json` (`1–30` days retention).

### 6. DNS Monitor (`dns/`)
- **Zero Duplicate Socket**: Reuses Phase 4 Packet Monitor frames via `set_dns_tap` when capture is already running.
- **RFC 1035 & EDNS0**: Decodes `A`, `AAAA`, `CNAME`, `MX`, `TXT`, `NS`, `PTR`, `SOA`, `SRV`, `CAA`, `HTTPS`, `SVCB`, `OPT`, and compression-loop bounds checks across UDP & length-prefixed TCP DNS. Matches queries/responses with monotonic clocks and sweeps pending entries after `5000ms`.
- **OS Resolver Discovery**: Inspects `resolvectl status`/`statistics` and `/etc/resolv.conf` on Linux; `GetAdaptersAddresses`, Windows Registry, and `dnsapi.dll` `DnsGetCacheDataTable` on Windows.
- **Opt-In Privacy**: Monitoring (`monitoringEnabled`) and persistence (`persistHistory`) both default to `false`. Transparently flags `DoH`/`DoT`/`DoQ` encryption limits.

### 7. Security Monitor (`security/`)
- Passive, explainable heuristic engine evaluating outbound socket anomalies, unexpected listening ports, DNS anomalies, weak/open Wi-Fi security, and LAN device events (`device_new_discovered`, `device_unknown_discovered`, `device_ip_changed`, `device_flapping_presence`).
- Includes per-rule enable/disable, severity configuration, process/IP/port/domain allowlists, alert lifecycle triage (`active`, `acknowledged`, `resolved`, `dismissed`), investigator notes, baseline learning/reset, and CSV/JSON export.

### 8. Speed & Quality (`speed_test/`)
- User-initiated multi-stream HTTP/TLS download & upload throughput tests paired with ICMP/TCP/HTTP latency, jitter, and packet-loss probes against built-in or custom servers.
- Streams real-time `speed_test_progress` / `speed_test_sample` events, cancels cleanly on exit/abort, and stores local historical runs with trend charts.

### 9. Network Device Discovery (`device_discovery/`)
- **Strict Local Subnet Guard**: Scans only active `RFC 1918`, `RFC 6598`, `169.254.0.0/16`, `fe80::/10`, and `fc00::/7` interfaces—blocking public internet scans.
- **OS Primitives**: Netlink `RTM_GETNEIGH`, `/proc/net/arp`, and `ip neigh` on Linux; `GetIpNetTable2` + `SendARP` on Windows, supplemented by bounded OS `ping`, optional local TCP port probes (`22, 80, 443, 445, 554, 631, 3389, 5353, 8008, 8080, 9100`), `getnameinfo`, mDNS, and RFC 1002 UDP `137` NetBIOS (`NBSTAT`).
- **Offline OUI & Privacy**: Embedded IEEE OUI table + custom OUI file import, randomized MAC (`0x02` bit) flagging, CPU-load auto-pause threshold (default `85%`), unknown-device triage, Trust/Ignore/Favorite tags, and `device_discovery_history.json`.

### 10. Network Analytics & Offline PCAP Analyzer (`analytics/`, `pcap_analysis/`)
- **Cross-Module Analytics**: Aggregates historical snapshots across all modules with `5m`–`30d` & custom windows, previous-period deltas (`comparePrevious`), explicit per-module coverage (`available`, `partial`, `unavailable`), uninterpolated `hasDataGap` tracking, and Markdown/JSON/CSV report export.
- **Offline `.pcap` / `.pcapng` Analyzer**: Streaming parser supporting little/big-endian microsecond & nanosecond `.pcap` and multi-section `.pcapng` (`if_tsresol`). Dissects Link (`Ethernet II`, `802.1Q`, `SLL/SLL2`, `NULL`, `Raw`), Network (`ARP`, `IPv4`, `IPv6`), Transport (`TCP`, `UDP`, `ICMP`, `ICMPv6`), and plaintext Application headers (`DNS`, `TLS ClientHello SNI`, `HTTP`, `QUIC`, `mDNS`, `SSDP`, `DHCP`, `NTP`) with interactive hex byte highlighting, display filter validation, bidirectional conversations, TCP heuristic diagnostics, and `.pcap`/`.pcapng`/`.csv`/`.json` subset export.
