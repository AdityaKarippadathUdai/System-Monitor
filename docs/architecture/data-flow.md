# Telemetry & IPC Data Flow

Understanding how samples flow from the OS kernel to Recharts graphs explains why SysMon Pro remains responsive even at `250ms` (4 Hz) Turbo polling.

## Continuous Telemetry Stream Sequence

```mermaid
sequenceDiagram
    participant Kernel as OS Kernel (/proc, sysfs, Win32, PDH, DXGI)
    participant Worker as Tokio spawn_blocking (MonitorEngine)
    participant Loop as Tauri Event Loop (main.rs)
    participant Store as Zustand systemStore
    participant UI as React 19 Pages & Overlays

    loop Every poll_interval_ms (250ms - 10000ms)
        Loop->>Worker: Acquire MonitorEngine lock & sample delta counters
        Worker->>Kernel: Read CPU/Mem/GPU/Disk/Net + Battery/Gaming state
        Kernel-->>Worker: Raw metrics (None if sensor unsupported)
        Worker-->>Loop: Unified SystemOverview (camelCase JSON)
        Loop-->>Store: Emit "system_metrics_stream" IPC event
        Store->>Store: Push circular history point (30s/60s/120s max)
        Store-->>UI: Selective re-render of subscribed widgets
    end
```

## Packet & DNS Shared Tap Flow

To eliminate redundant kernel raw-socket captures when both **Packet Monitor** and **DNS Monitor** are enabled simultaneously:

```mermaid
sequenceDiagram
    participant NIC as Network Interface (libpcap / AF_PACKET / Npcap)
    participant PM as Phase 4 Packet Monitor
    participant DNS as Phase 6 DNS Correlator (set_dns_tap)
    participant SEC as Phase 7 Security Engine

    NIC->>PM: Raw link frame (L2 - L7)
    PM-->>PM: Decode Ethernet/VLAN/SLL + IPv4/v6 + TCP/UDP
    PM->>DNS: Forward UDP/TCP DNS frame clone via internal channel
    DNS-->>DNS: Parse RFC 1035 / EDNS0 & compute monotonic RTT
    DNS->>SEC: Emit DNS anomaly/event stream candidates
```

## Key Data Contracts

### `SystemOverview` (`src/types/system.ts` ↔ `src-tauri/src/models.rs`)
- `cpu`: `usagePercent`, `frequencyGhz`, `maxFrequencyGhz`, `temperatureC`, `coresCount`, `threadsCount`, `manufacturer`, `modelName`, `loadAverage`, `perCoreUsage[]`, `cache`, `governor`, `uptimeSeconds`
- `memory`: `totalBytes`, `usedBytes`, `availableBytes`, `cachedBytes`, `buffersBytes`, `freeBytes`, `usagePercent`, `swap*`, `virtual*`, `type`, `speedMhz`
- `gpus[]`: `id`, `name`, `vendor`, `gpuType`, `driverVersion`, `utilizationPercent`, `vramTotalBytes`, `vramUsedBytes`, `vramUsagePercent`, `temperatureC`, `powerWatts`, `powerLimitWatts`, `coreClockMhz`, `memoryClockMhz`, `fanSpeedPercent`, `pciBusId`, `computeCapability`
- `disks[]`: `id`, `name`, `mountPoint`, `filesystem`, `totalBytes`, `usedBytes`, `availableBytes`, `usagePercent`, `readSpeedBytesSec`, `writeSpeedBytesSec`, `readOpsSec`, `writeOpsSec`, `temperatureC`, `isSystem`, `diskType`
- `network`: `downloadSpeedBytesSec`, `uploadSpeedBytesSec`, `totalDownloadedBytes`, `totalUploadedBytes`, `activeInterface`, `interfaces[]`
- `systemInfo`: `osName`, `osVersion`, `kernelVersion`, `hostname`, `architecture`, `manufacturer`, `model`, `uptimeSeconds`, `bootTime`, `platform`, `cpuModel`, `totalMemoryGB`, `processCount`, `threadCount`, `displayServer`, `desktopEnvironment`
- `overallStatus`: `"healthy" | "moderate" | "warning" | "critical"`
