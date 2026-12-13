# Processes, Desktop Experience, Gaming Mode & Settings

Beyond hardware and network pages, SysMon Pro includes guarded process management, a customizable dashboard editor, a native desktop overlay & tray subsystem, genuine game FPS integration, and deep engine diagnostics.

---

## Process Management {#process-management}

Accessible on the dedicated **Processes** page (`src/pages/Processes.tsx`) and embedded as top-consumer panels across CPU, Memory, GPU, and Disk views:

- **Search, Category & Sort**: Filter in real time by name, user, or PID (`all`, `app`, `background`, `system`), sort on any resource column, and toggle compact row spacing (`compactProcessList`).
- **Process Details Drawer (`ProcessDetails`)**: Inspect PID, Parent PID (PPID), OS user, status, thread count, priority/nice value, full executable path, command line arguments, and per-process CPU/RAM trend.
- **Strict Process Termination Safety**:
  - **Protected PIDs**: Explicitly refuses PID `0`, PID `1` (`init`/`systemd`), Windows System PID `4`, and the SysMon Pro process itself.
  - **Protected OS Binaries**: Blocks `init`, `systemd`, `kthreadd`, `system`, `system idle process`, `registry`, `smss.exe`, `csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, and `winlogon.exe`.
  - **Two-Step Inline Confirmation**: Never terminates immediately on one click, and never elevates privileges silently (`EPERM` / `ERROR_ACCESS_DENIED` messages surface cleanly).

---

## Customizable Dashboard Editor {#customizable-dashboard}

The **Overview** workspace renders `CustomizableDashboardGrid` (`src/components/dashboard-editor/CustomizableDashboardGrid.tsx`, `src/stores/layout-store.ts`):

- **Drag & Drop Reordering + Column Span Sizing**: Resize cards across `1` to `4` grid columns (`col-span`) and rearrange panels interactively in Edit Mode.
- **Optional Card Catalog**: Add or hide optional widgets including Battery status, GPU Temperature, Network Latency, Core Load Grid, System Details, and Process Snapshot.
- **Layout Presets**: Switch between built-in or user-saved custom layout presets, save new named presets, delete custom presets, or **Restore Default Layout**.

---

## Desktop Experience & Overlays {#desktop-experience}

Configured via the **Desktop** workspace (`src/components/settings/DesktopExperiencePage.tsx`, `src-tauri/src/desktop/`):

### Floating Widget & Desktop Overlay
- **Native Windows (Tauri Desktop)** or **Viewport Overlays (Web Mode)**: Spawn independent always-on-top **Floating Widget** and **Desktop Overlay** windows (`set_widget_visible`, `set_overlay_visible`).
- **Visual Customization**: Configure opacity/transparency, platform backdrop blur (where supported by OS compositor), position presets, compact/expanded sizing, and **Click-Through** (`set_window_click_through`) so mouse clicks pass cleanly to apps or games underneath.

### System Tray & Background Polling
- **Tray Menu (`src-tauri/src/tray/`)**: Minimize main window to tray instead of exiting (`prevent_exit`), toggle Monitoring (`monitoring_state_changed`), toggle Gaming Mode, or show/hide Floating Widget & Overlay.
- **Background Polling Control**: Continues low-overhead collection when minimized unless disabled via `--no-background` or Desktop settings.

### Pinned Metrics & Thresholds
- Pin key telemetry sensors directly to your widget/overlay: `cpu_usage`, `cpu_temp`, `gpu_usage`, `gpu_temp`, `ram_usage`, `vram_usage`, `gpu_power`, `net_down`, `net_up`, `net_latency`, `battery`, `fps`.
- Reorder pinned metrics and define per-metric **Warning** and **Critical** alert thresholds.

### Themes, UI Density & Font Scaling
- Toggle between **Dark** (`#05070A` / `#0B1118`) and **Light** surface themes (`src/index.css`), customize accent color, corner radius, font scale (`sm`, `md`, `lg`), and UI density.

### Global Keyboard Shortcuts (`src-tauri/src/shortcuts/`)
Bind system-wide hotkeys for 5 actions:
1. `ToggleDashboard`
2. `ToggleWidget`
3. `ToggleGamingMode`
4. `ToggleOverlay`
5. `ToggleClickThrough`

::: warning Linux Wayland Global Shortcut Limitation
Windows (`RegisterHotKey`) and Linux **X11** sessions support global shortcuts natively (`global_shortcuts_supported: true`). On **Linux Wayland** sessions, compositor security isolation disables X11 global hotkeys (`global_shortcuts_supported: false`); use in-app controls, the system tray, or compositor-level bindings to launch/toggle windows.
:::

### Launch at Login (`src-tauri/src/startup/`)
- **Linux**: Writes or removes an XDG autostart file at `~/.config/autostart/sysmon-pro.desktop` without requiring root privileges.
- **Windows**: Writes or removes `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\SysMonPro`.
- Both support `--minimized`, `--widget`, and `--no-background` boot flags.

---

## Gaming Mode & Genuine FPS Telemetry {#gaming-mode}

Managed by `src-tauri/src/gaming/mod.rs` and `src-tauri/src/gaming/fps.rs`:

- **Game Detection**: Auto-detects active games from running processes, supports **Manual Gaming Mode Override**, custom executable watchlists, and an exclusion list for false positives.
- **Network Latency Probe**: Tracks live TCP latency (`net_latency`) cleanly while Gaming Mode is active.
- **Honest In-Game FPS**:
  - **Linux**: Reads **MangoHud** CSV frame-time telemetry logs (`MANGOHUD_LOG`, `~/.local/share/MangoHud`, or configured output directory).
  - **Windows**: Reads **RivaTuner Statistics Server (`RTSS`)** shared memory directly.
  - **Never Fabricates FPS**: When neither MangoHud nor RTSS is running, `available` is reported as `false` and the UI displays `N/A` alongside setup guidance.

---

## Settings & Engine Diagnostics {#settings}

The **Settings** page (`src/pages/Settings.tsx`) manages core telemetry timing and developer diagnostics:

- **Polling Interval**: `250ms` (Turbo `4 Hz`), `500ms`, `1000ms`, `1500ms`, `2000ms`, or `5000ms`.
- **Chart Timeframe**: `30s`, `60s`, or `120s` history buffer.
- **Units & Display**: Temperature (`°C` / `°F`), header CPU/GPU temperature badge toggles, and compact process rows.
- **IPC Performance & 25-Sample Benchmark**: Displays live `ping` latency (`tauriStats`), emits `25` consecutive IPC round-trips, and reports average, minimum, and maximum millisecond latency.
- **Export Telemetry Snapshot**: Downloads a full `sysmon-telemetry-snapshot-<timestamp>.json` containing `SystemOverview`, all `processes`, `tauriEngine` stats, and current settings.
