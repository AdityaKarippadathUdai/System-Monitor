# GPU Monitoring

SysMon Pro's **GPU** view (`src/pages/Gpu.tsx`) and `src-tauri/src/gpu/` collectors support **multi-GPU systems**—including hybrid laptops with both an integrated GPU (`iGPU`) and a discrete GPU (`dGPU`). Discrete GPUs are prioritized as primary while keeping every detected adapter selectable in `GpuCard`.

## Tracked Telemetry Fields (`GpuStats`)

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Stable adapter identifier (e.g., `nvidia-0`, `amd-card0`, `dxgi-0`) |
| `name` | `string` | Hardware adapter marketing name |
| `vendor` | `string` | `NVIDIA`, `AMD`, `Intel`, or adapter vendor |
| `gpuType` | `"discrete" \| "integrated" \| "virtual" \| "unknown"` | Adapter class used for dGPU-first ordering |
| `driverVersion` | `string \| null` | Active driver string |
| `utilizationPercent` | `number \| null` | 3D/compute core utilization (`%`) |
| `vramTotalBytes` | `number \| null` | Dedicated VRAM capacity (or shared budget when reported) |
| `vramUsedBytes` | `number \| null` | Currently allocated VRAM |
| `vramUsagePercent` | `number \| null` | VRAM utilization (`%`) |
| `temperatureC` | `number \| null` | Core/edge temperature in Celsius |
| `powerWatts` | `number \| null` | Real-time board power draw (`W`) |
| `powerLimitWatts` | `number \| null` | Configured power limit / TDP cap (`W`) |
| `coreClockMhz` | `number \| null` | Graphics core clock (`MHz`) |
| `memoryClockMhz` | `number \| null` | VRAM memory clock (`MHz`) |
| `fanSpeedPercent` | `number \| null` | Fan speed (`%`, `null` → `N/A` on passive/iGPU hardware) |
| `pciBusId` | `string \| null` | PCI slot / Bus-Device-Function or Windows LUID |
| `computeCapability` | `string \| null` | e.g., `CUDA 8.9`, `DirectX 12 / DXGI`, `OpenGL / Vulkan` |

## Cross-Platform Vendor & API Coverage

### Linux (`src-tauri/src/gpu/detection.rs`, `nvidia.rs`, `amd.rs`, `intel.rs`)
1. **NVIDIA (`0x10de`)**: Queries **NVML** dynamically via `nvml-wrapper` (`utilization_rates`, `memory_info`, `temperature`, `power_usage`, `enforced_power_limit`, `clock_info`, `fan_speed`, `cuda_compute_capability`). Falls back to `nvidia-smi` CLI query if `libnvidia-ml.so` cannot load, and finally basic DRM metadata if proprietary drivers aren't loaded.
2. **AMD (`0x1002`)**: Enumerates `/sys/class/drm/card*/device` (`amdgpu` sysfs `gpu_busy_percent`, `mem_info_vram_total`, `mem_info_vram_used`, `pp_dpm_sclk`/`mclk`, plus `/sys/class/drm/card*/device/hwmon/hwmon*` temperature, fan PWM, and `power1_average`).
3. **Intel (`0x8086`)**: Enumerates `/sys/class/drm/card*/device` (`i915`/`xe` sysfs and `hwmon` sensors) and classifies integrated/discrete Intel adapters cleanly without inventing unsupported fan or VRAM counters.

### Windows (`src-tauri/src/gpu/detection.rs` + `nvidia.rs`)
1. **DXGI (`dxgi.dll`)**: Uses `CreateDXGIFactory1`, `IDXGIAdapter1::GetDesc1`, and `IDXGIAdapter3::QueryVideoMemoryInfo` (`Local` vs. `NonLocal`) to enumerate every physical GPU and retrieve accurate dedicated VRAM usage & budgets (skipping Microsoft Basic Render Driver / software adapters unless no hardware GPU exists).
2. **Windows PDH**: Samples `\GPU Engine(*)\Utilization Percentage` and `\GPU Adapter Memory(*)\Dedicated Usage` keyed by adapter LUID so **AMD Radeon**, **Intel Arc / UHD / Iris**, and **NVIDIA** utilization counters update in real time without vendor SDK lock-in.
3. **NVML Enrichment**: Merges live temperature, board wattage, power cap, core/memory clocks, fan speed, and CUDA capability directly onto matching NVIDIA DXGI adapters.

## UI Features

- **Multi-GPU Switcher**: Switch between detected adapters (`activeGpuId` in `systemStore`) with instant badge indicators for Discrete vs. Integrated GPUs.
- **Dual Real-Time Charts**: Tracks GPU core utilization + thermals alongside VRAM usage history.
- **Top GPU Consumers**: Lists active processes with non-zero GPU or VRAM footprint (`gpuPercent` / `vramBytes`).
