# Disk Monitoring

The **Disk** view (`src/pages/Disk.tsx`) and `src-tauri/src/disk/mod.rs` monitor physical storage drives, mounted filesystems, OS boot partitions, real-time read/write throughput, IOPS, and Linux NVMe temperatures.

## Tracked Telemetry Fields (`DiskStats`)

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique mount/volume identifier |
| `name` | `string` | Device path / volume label (e.g., `/dev/nvme0n1p2`, `Local Disk (C:)`) |
| `mountPoint` | `string` | Mount path (`/`, `/home`) or Windows drive letter (`C:\`, `D:\`) |
| `filesystem` | `string` | Filesystem type (`ext4`, `btrfs`, `xfs`, `NTFS`, `exFAT`, etc.) |
| `totalBytes` | `number` | Total filesystem capacity |
| `usedBytes` | `number` | Allocated filesystem space |
| `availableBytes` | `number` | Free space available to users |
| `usagePercent` | `number` | Space utilization percentage |
| `readSpeedBytesSec` | `number` | Live sequential/random read throughput (`B/s`) |
| `writeSpeedBytesSec` | `number` | Live write throughput (`B/s`) |
| `readOpsSec` | `number` | Live read operations per second (`IOPS`) |
| `writeOpsSec` | `number` | Live write operations per second (`IOPS`) |
| `temperatureC` | `number \| null` | Drive thermal sensor (`°C`), e.g., Linux NVMe `hwmon` (`null` → `N/A` if unavailable) |
| `isSystem` | `boolean` | `true` for the active OS partition (`/` on Linux, `SystemDrive` on Windows) |
| `diskType` | `"SSD" \| "NVMe" \| "HDD" \| "Removable" \| "Unknown"` | Media classification derived from OS storage flags |

## Platform Collection Details

### Linux (`src-tauri/src/disk/mod.rs`)
- **Mounts & Space**: Filtered via `sysinfo::Disks` (skipping pseudo-filesystems such as `tmpfs`, `squashfs`, `overlay`, or snap loop mounts).
- **Throughput & IOPS**: Parses `/proc/diskstats` and computes per-interval sector deltas (`512`-byte sectors) and read/write I/O completion counts against monotonic timestamps.
- **Media Detection**: Checks device path (`nvme*` → `NVMe`) and `/sys/block/<dev>/queue/rotational` (`0` → `SSD`, `1` → `HDD`, plus removable sysfs attribute).
- **NVMe Thermals**: Reads `/sys/class/hwmon` / NVMe device `temp1_input` when exposed by the kernel driver.

### Windows (`src-tauri/src/disk/mod.rs`)
- **Drives & System Flag**: Enumerates mounted drive letters (`C:\`, `D:\`, etc.) and matches `%SystemDrive%` to highlight the Windows OS volume (`isSystem: true`).
- **Throughput & IOPS**: Queries Windows PDH `\LogicalDisk(*)\Disk Read Bytes/sec`, `Disk Write Bytes/sec`, `Disk Reads/sec`, and `Disk Writes/sec`.
- **Media Type**: Maps `sysinfo` drive kind (`SSD`, `HDD`, `Removable`) cleanly.

## UI Features

- **Physical Drives Grid (`DiskCard`)**: Displays mount point, filesystem badge, `OS` badge on the boot partition, media type pill (`NVMe`, `SSD`, `HDD`), used/available bar, live Read/Write MB/s, IOPS, and drive temperature.
- **Aggregate Storage Activity Chart**: Dual-series Recharts area chart comparing live Read MB/s vs. Write MB/s across the active timeframe.
- **Top Disk I/O Consumers**: Top 6 processes ranked by `diskReadBytesSec + diskWriteBytesSec` with direct process inspection.
