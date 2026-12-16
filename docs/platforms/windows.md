# Windows 10 / 11

SysMon Pro natively supports **Windows 10 (64-bit)** and **Windows 11 (64-bit)** using Win32, Windows Performance Data Helper (`PDH`), DXGI, IpHelper (`GetAdaptersAddresses`, `GetIpNetTable2`, `SendARP`), Registry APIs, and WebView2 inside Tauri v2.

## Installer Options

| Installer | Recommended Use | Key Features |
|---|---|---|
| **NSIS `.exe` (`SysMon Pro_1.4.0_x64-setup.exe`)** | Standard desktop install | Per-user or system-wide (`installMode: "both"`), embedded WebView2 bootstrapper, Start Menu shortcut, LZMA compression |
| **WiX `.msi` (`SysMon Pro_1.4.0_x64_en-US.msi`)** | Enterprise / scripted deployment | Silent MSI installation (`msiexec /i ... /passive`), Windows Apps & Features registration |

## Native Windows Collectors (`#[cfg(target_os = "windows")]`)

| Feature | Windows API / Driver Used | Notes |
|---|---|---|
| **CPU & Thermals** | Registry `~MHz`, PDH `% Processor Performance`, PDH `Thermal Zone Information` | Normalizes `GenuineIntel` / `AuthenticAMD`; reports `loadAverage: null` |
| **Memory & Page File** | `GlobalMemoryStatusEx`, PDH `\Memory\Cache Bytes`, `\Paging File(_Total)` | Labels Swap as **Page File (Virtual Memory)** |
| **Multi-GPU (dGPU + iGPU)** | **DXGI** (`CreateDXGIFactory1`, `IDXGIAdapter3`), **PDH** GPU Engine/Memory, **NVML** | Works across NVIDIA, AMD Radeon, and Intel Arc/UHD/Iris simultaneously |
| **Storage I/O** | Drive letter enumeration, `%SystemDrive%` detection, PDH `\LogicalDisk(*)` | Tracks Read/Write bytes/sec and IOPS |
| **Live Packet & Wire DNS** | Dynamically loads **`wpcap.dll`** ([Npcap](https://npcap.com/)) | Detects Administrator-only Npcap restriction policies explicitly |
| **Wi-Fi Analyzer** | Dynamically loads **`wlanapi.dll`** (`WlanScan`, `WlanGetNetworkBssList`) | Parses HT/VHT/HE elements (`20/40/80/160 MHz`, Wi-Fi 4/5/6/7) |
| **OS DNS Cache** | `GetAdaptersAddresses`, Windows Registry, `dnsapi.dll` (`DnsGetCacheDataTable`) | Reports `DoH`/`WellKnownServers` configuration |
| **Device Discovery** | `GetIpNetTable2`, `SendARP`, `Ping` (`CREATE_NO_WINDOW`), RFC 1002 NBSTAT | Scans active local `RFC 1918` / link-local subnets only |
| **Global Shortcuts** | Win32 `RegisterHotKey` | Supports all 5 desktop/overlay shortcuts |
| **Launch at Login** | `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\SysMonPro` | Supports `--minimized`, `--widget`, `--no-background` flags |
| **Genuine FPS Telemetry** | **RivaTuner Statistics Server (`RTSS`)** Shared Memory | Reads live RTSS frame rate when active; otherwise `available: false` (`N/A`) |

## Important Windows Permission & Driver Notes

### 1. Wi-Fi Scanning & Windows Location Privacy
Windows 10/11 blocks `WlanScan` and `WlanGetNetworkBssList` (`ERROR_ACCESS_DENIED (5)`) unless Location access is permitted:
1. Open **Windows Settings → Privacy & security → Location**.
2. Turn **Location services** **On**.
3. Turn **Let desktop apps access your location** **On**.
4. Ensure the **WLAN AutoConfig (`Wlansvc`)** Windows service is running.

### 2. Npcap for Packet Monitor & Wire DNS
1. Download and install **Npcap** from `https://npcap.com/` with **Install Npcap in WinPcap API-compatible Mode** checked.
2. If you checked **"Restrict Npcap driver's access to Administrators only"**, either launch SysMon Pro **As Administrator** or reinstall Npcap without that restriction.

### 3. Per-Process Network Byte Counters (TCP EStats)
Listing active sockets works as a standard user, while Windows restricts **TCP Extended Statistics (`EStats`)** per-process byte throughput counters to elevated processes. Running SysMon Pro as Administrator unlocks full per-app byte tracking; standard user mode leaves inaccessible byte totals explicitly unreported rather than fabricated.

### 4. SmartScreen Notice on Unsigned Community Builds
Community-built `.exe` and `.msi` installers from CI are unsigned unless you apply an Authenticode certificate. Click **More info → Run anyway** when launching self-built binaries locally.
