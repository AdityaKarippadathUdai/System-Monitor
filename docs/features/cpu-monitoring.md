# CPU Monitoring

The **CPU** page (`src/pages/Cpu.tsx`) and Rust `cpu` module (`src-tauri/src/cpu/`) provide granular per-core load, clock frequency, thermal sensor, cache hierarchy, and load-average telemetry across Intel and AMD processors on Linux and Windows.

## Tracked Telemetry Fields (`CpuStats`)

| Field | Type | Description |
|---|---|---|
| `usagePercent` | `number` | Aggregate CPU utilization percentage (`0–100%`) |
| `frequencyGhz` | `number \| null` | Current operating clock frequency in GHz |
| `maxFrequencyGhz` | `number \| null` | Maximum rated / boost clock ceiling in GHz |
| `temperatureC` | `number \| null` | CPU package / die temperature in Celsius (`null` → `N/A` if unavailable) |
| `coresCount` | `number` | Physical CPU core count |
| `threadsCount` | `number` | Logical processor / hardware thread count |
| `manufacturer` | `string \| null` | Normalized vendor (`Intel`, `AMD`, or hardware string) |
| `modelName` | `string` | Full CPU model brand string |
| `loadAverage` | `[number, number, number] \| null` | Linux `1m`, `5m`, `15m` kernel load averages (`null` on Windows) |
| `perCoreUsage` | `number[]` | Real-time utilization percentage per logical thread (`CpuCoreGrid`) |
| `cache` | `{ l1, l2, l3 }` | L1, L2, and L3 cache sizes in bytes (`number \| null`) |
| `governor` | `string \| null` | Linux CPU frequency scaling governor or active Windows Power Plan |
| `uptimeSeconds` | `number` | Host uptime since last boot in seconds |

## Cross-Platform Collection Architecture

### Linux (`src-tauri/src/cpu/linux.rs`)
- **Utilization**: Sampled via `sysinfo` across all logical cores (`perCoreUsage`) and normalized aggregate load.
- **Frequencies**: Iterates `/sys/devices/system/cpu/cpu*/cpufreq/{scaling_cur_freq,cpuinfo_max_freq,scaling_max_freq}` to compute live average GHz vs. max rated GHz.
- **Thermals**: Prioritizes real CPU package sensors in `/sys/class/hwmon` matching `coretemp`, `k10temp`, `zenpower`, `fam15h_power`, or `cpu_thermal`, falling back to `acpi`/`thinkpad` thermal zones or `sysinfo::Components` heuristics while filtering bogus readings.
- **Cache & Policy**: Inspects sysfs cache topology (`/sys/devices/system/cpu/cpu0/cache/index*`), `scaling_governor`, and `/proc/loadavg`.

### Windows (`src-tauri/src/cpu/windows.rs`)
- **Frequencies**: Combines Registry base frequency (`HKEY_LOCAL_MACHINE\HARDWARE\DESCRIPTION\System\CentralProcessor\0\~MHz`) with Windows PDH `\Processor Information(_Total)\% Processor Performance` (supporting modern turbo/boost scaling above base clock).
- **Thermals**: Queries PDH `\Thermal Zone Information(*)\Temperature` (converting Kelvin tenths to Celsius) with safe null handling when motherboard firmware restricts ACPI thermal access.
- **Power Plan & Vendor**: Reads active Windows Power Scheme and normalizes `VendorIdentifier` (`GenuineIntel` → `Intel`, `AuthenticAMD` → `AMD`).

## UI Visualization & Controls

- **Top Hardware Banner**: Displays normalized vendor, model string, physical core / logical thread counts, active scaling governor / power plan, and live `StatusIndicator`.
- **Per-Logical-Core Grid (`CpuCoreGrid`)**: Visualizes every thread concurrently so single-threaded bottlenecks stand out immediately even when total CPU load looks moderate.
- **CPU Utilization & Temperature Charts**: Recharts area/line charts over your configured `chartTimeframe` (`30s`, `60s`, or `120s`) with `°C` / `°F` switching from **Settings**.
- **Top CPU Consumers**: Live list of the top 6 CPU-consuming processes with quick click-to-inspect `ProcessDetails` modal and safe kill action.
