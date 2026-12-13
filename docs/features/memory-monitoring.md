# Memory Monitoring

The **Memory** page (`src/pages/Memory.tsx`) and Rust `memory` collector (`src-tauri/src/memory/mod.rs`) distinguish cleanly between physical RAM, OS file/page caches, Swap / Windows Page File, and virtual commit memory.

## Tracked Telemetry Fields (`MemoryStats`)

| Field | Type | Description |
|---|---|---|
| `totalBytes` | `number` | Total physical RAM installed |
| `usedBytes` | `number` | Actively used physical memory |
| `availableBytes` | `number` | Memory immediately available to workloads without swapping |
| `cachedBytes` | `number \| null` | OS page cache / standby cache (`null` if OS does not expose) |
| `buffersBytes` | `number \| null` | Linux kernel block buffers (`null` on Windows) |
| `freeBytes` | `number` | Completely unallocated physical pages |
| `usagePercent` | `number` | Physical RAM usage percentage (`usedBytes / totalBytes * 100`) |
| `swapTotalBytes` | `number` | Linux Swap total or Windows Page File size |
| `swapUsedBytes` | `number` | Used Swap / Page File bytes |
| `swapFreeBytes` | `number` | Free Swap / Page File bytes |
| `swapPercent` | `number` | Swap / Page File utilization percentage |
| `virtualTotalBytes` | `number` | Total committed virtual memory limit (RAM + Swap/Page File) |
| `virtualUsedBytes` | `number` | Currently committed virtual memory bytes |
| `virtualPercent` | `number` | Commit charge percentage |
| `type` | `string \| null` | Memory generation (`DDR4`, `DDR5`, etc.) when exposed |
| `speedMhz` | `number \| null` | Memory clock speed in MHz when readable without root |

## Linux vs. Windows Semantics

| Concept | Linux (`/proc/meminfo`) | Windows (`GlobalMemoryStatusEx` + PDH) |
|---|---|---|
| **Available vs. Free** | Uses `MemAvailable` accurately rather than treating page cache as wasted RAM | Uses `ullAvailPhys` from `MEMORYSTATUSEX` |
| **Page Cache** | Parsed directly from `Cached:` + `SReclaimable` / `Buffers:` in `/proc/meminfo` | Read from PDH `\Memory\Cache Bytes` |
| **Backing Store UI Label** | Displayed as **`Swap Space (Virtual Memory)`** | Displayed as **`Page File (Virtual Memory)`** |
| **Virtual / Commit** | `CommitLimit` / `Committed_AS` + Swap calculation | `ullTotalPageFile` / `ullAvailPageFile` commit counters |

## UI Features

- **Dual Circular Gauges**: Physical RAM radial indicator (with secondary cached memory ring) paired side-by-side with the OS-adapted **Swap** / **Page File** radial gauge.
- **Memory Composition Bars**: Visual breakdown of Active Used, Page Cache / Buffers, Free, and Commit Charge.
- **Historical Usage Chart**: Real-time area plot tracking RAM and Swap/Page File trends over `30s` / `60s` / `120s`.
- **Top Memory Consumers**: Top 6 processes sorted by resident `memoryBytes` with instant drill-down into `ProcessDetails`.
