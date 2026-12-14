# Frontend Architecture (React 19 + Zustand)

The SysMon Pro UI is a modular **React 19 + TypeScript 5.8** single-page application bundled with **Vite 6** and styled with **Tailwind CSS v4** (`@tailwindcss/vite`). It supports both multi-window **Tauri v2** native desktop rendering and **Web / Browser Mode** preview over Express.

---

## Frontend Architecture Diagram

```mermaid
flowchart LR
    subgraph Entry["Entry & Window Routing (src/main.tsx)"]
        Q{"?window= query param"}
        MainApp["App.tsx (Full 9-Page Dashboard)"]
        WidgetWin["FloatingWidgetWindow (?window=widget)"]
        OverlayWin["DesktopOverlayWindow (?window=overlay)"]
        GamingWin["GamingOverlayWindow (?window=gaming)"]
        Q -->|default| MainApp
        Q -->|widget| WidgetWin
        Q -->|overlay| OverlayWin
        Q -->|gaming| GamingWin
    end

    subgraph Hooks["Synchronization Hooks (src/hooks/)"]
        H1["useSystemStats"]
        H2["useProcesses"]
        H3["useDesktopExperienceSync"]
        H4["useGamingMode"]
        H5["useGlobalShortcuts"]
    end

    subgraph State["Zustand Stores (src/store/ & src/stores/)"]
        CoreStore["systemStore.ts<br/>(overview, processes, metricHistory, settings)"]
        DesktopStores["desktop-store.ts · layout-store.ts · gaming-store.ts"]
        NetStores["10 Network Phase Stores<br/>network · application-network · connection<br/>packet · wifi · dns · security · speed-test<br/>device-discovery · analytics"]
    end

    subgraph Transport["Service & Transport Layer (src/services/)"]
        SysSvc["systemMonitor.ts<br/>(Unified Typed API Facade)"]
        TauriBridge["tauriBridge.ts<br/>(window.__TAURI__ Check + Latency Tracker)"]
        IPC["Tauri invoke() / listen()"]
        REST["Express fetch('/api/...')"]
    end

    MainApp & WidgetWin & OverlayWin & GamingWin --> Hooks
    Hooks --> State
    MainApp --> State
    State --> SysSvc --> TauriBridge
    TauriBridge -->|Desktop| IPC
    TauriBridge -->|Web| REST
```

---

## 1. Entry Point & Multi-Window Architecture (`src/main.tsx` + `src/App.tsx`)

### Query-Driven Window Multiplexing (`src/main.tsx`)
Instead of shipping separate HTML/Vite builds for desktop widgets, Tauri opens additional native WebView windows pointing to the same app bundle with `?window=` query parameters:
- **Default (`App.tsx`)**: Renders the fixed left `Sidebar`, top `Header`, and scrollable main view switching cleanly across all 9 workspace pages (`overview`, `processes`, `cpu`, `memory`, `gpu`, `disk`, `network`, `desktop`, `settings`).
- **`?window=widget`**: Mounts `FloatingWidgetWindow` with `.transparent-window` applied to `<html>`/`<body>`.
- **`?window=overlay`**: Mounts `DesktopOverlayWindow` with transparent compositor background support.
- **`?window=gaming`**: Mounts `GamingOverlayWindow` optimized for live FPS + frame telemetry.

### Web Mode Viewport Overlay Fallback (`src/App.tsx`)
When `isTauriEnvironment()` returns `false` (browser/Express mode on port `3000`), `App.tsx` renders `FloatingWidgetWindow`, `DesktopOverlayWindow`, and `GamingOverlayWindow` cleanly as positioned `fixed z-50` viewport layers inside the browser tab so desktop customizations can still be previewed and configured without native multi-window APIs.

---

## 2. Workspace Pages & Modular Components

| Workspace View (`AppPage`) | Root Component | Key Subcomponents & Features |
|---|---|---|
| **`overview`** | `src/pages/Overview.tsx` → `CustomizableDashboardGrid` | Drag/drop card reordering, `1–4` column span resizing, `OPTIONAL_CARD_CATALOG`, named layout presets, Recharts sparklines, `CpuCoreGrid`, `SystemDetails`, and inline process summary |
| **`processes`** | `src/pages/Processes.tsx` | `ProcessTable` (search, `all`/`app`/`background`/`system` filters, column sort, compact rows) + `ProcessDetails` drawer + two-step guarded kill |
| **`cpu`** | `src/pages/Cpu.tsx` | Vendor/model banner, `CpuCoreGrid`, dual Recharts load/temp plots, L1/L2/L3 cache breakdown, governor/power plan, top 6 CPU consumers |
| **`memory`** | `src/pages/Memory.tsx` | Dual `CircularProgress` gauges (Physical RAM with cached ring + OS-adapted Swap / Page File), `UsageBar` commit charge, top 6 RAM consumers |
| **`gpu`** | `src/pages/Gpu.tsx` | Multi-GPU switcher (`GpuCard`) prioritizing `dGPU` while keeping `iGPU` selectable, core/thermal + VRAM trend charts, top GPU consumers |
| **`disk`** | `src/pages/Disk.tsx` | `DiskCard` drive grid (`NVMe`/`SSD`/`HDD`/`OS` badges), aggregate Read/Write MB/s area chart, top Disk I/O consumers |
| **`network`** | `src/pages/Network.tsx` | 10-phase suite (`applications/`, `connections/`, `packets/`, `wifi/`, `dns/`, `security/`, `speed-test/`, `devices/`, `analytics/`) + global interface/virtual/rate toolbar |
| **`desktop`** | `DesktopExperiencePage.tsx` | Floating Widget, Desktop Overlay, Tray behavior, Background polling, Pinned Metrics & thresholds, Theme/Appearance, Shortcuts, Startup & Gaming Mode controls |
| **`settings`** | `src/pages/Settings.tsx` | Polling presets (`250ms` Turbo `4 Hz` – `5000ms`), `30s`/`60s`/`120s` chart window, `°C`/`°F`, IPC live stats + 25-sample benchmark, static hardware specs & JSON snapshot export |

---

## 3. State Management (`Zustand 5` Stores)

SysMon Pro partitions state across **14 focused Zustand stores** (`src/store/systemStore.ts` + 13 files in `src/stores/`) so high-rate streams (like `250ms` packet batches or `system_metrics_stream`) only re-render subscribed views:

| Store File | Primary State & Responsibility | Persistence |
|---|---|---|
| `src/store/systemStore.ts` | `currentPage`, `overview`, `processes`, `metricHistory` (bounded to `chartTimeframe` `30s`/`60s`/`120s`), `settings`, `activeGpuId`, `tauriStats`, `benchmarkResult`, `killProcess`, `runBenchmark` | `localStorage` (`sysmon_settings`) |
| `src/stores/layout-store.ts` | Dashboard grid `presets`, `activeLayoutId`, `editMode`, `reorderCard`, `resizeCard`, `addCard`, `removeCard`, `saveLayoutAs`, `restoreDefaultLayout` | `localStorage` |
| `src/stores/desktop-store.ts` | `config` (widget, overlay, tray, background, shortcuts, startup, pinnedMetrics, appearance), `capabilities`, `battery`, `monitoringActive` | `localStorage` (`sysmon_desktop_config_v1`) + Rust backend sync |
| `src/stores/gaming-store.ts` | Gaming Mode `status`, `fps` telemetry (`available`, `fps`, `source`), custom games/exclusions, `toggleGamingMode` | Synced via Desktop config |
| `src/stores/network-store.ts` | Phase 1 interface counters, selected interface scope, `includeVirtual`, `bandwidthUnit`, `monitorIntervalMs`, bandwidth history | Session / Backend |
| `src/stores/application-network-store.ts` | Active `Network` sub-tab (`activeTab`), Phase 2 process socket summaries, and per-app alert rules | Session / Backend |
| `src/stores/connection-store.ts` | Phase 3 live TCP/UDP socket table, `connPollingMs`, socket lifecycle `connection_events`, selected connection | Session / Backend |
| `src/stores/packet-store.ts` | Phase 4 live capture `status`, packet ring buffer, BPF vs. display filters, hex details, `.pcap`/`.pcapng` export progress | Session / Backend |
| `src/stores/wifi-store.ts` | Phase 5 adapter `capabilities`, passive RSSI stream, scanned AP list, channel/band breakdowns, OUI history | Backend `wifi_history.json` |
| `src/stores/dns-store.ts` | Phase 6 opt-in DNS stream, `DnsQueryFilter`, OS resolvers/cache, domain analytics, single-shot diagnostics | Backend `dns_history.json` |
| `src/stores/security-store.ts` | Phase 7 security `overview`, active alerts, rule configs, allowlists, baseline status, toast notification queue | Backend security store |
| `src/stores/speed-test-store.ts` | Phase 8 active speed test progress/samples, latency/jitter/loss monitors, server selector, historical runs | Backend speed history |
| `src/stores/device-discovery-store.ts` | Phase 9 LAN discovery status, progress, discovered/unknown devices, per-device RTT probes, timeline history | Backend `device_discovery_history.json` |
| `src/stores/analytics-store.ts` | Phase 10 cross-module analytics filters/sections, coverage gaps, report generator, and offline PCAP analyzer packet/conversation explorer | Backend `network_analytics.json` |

---

## 4. Transport Bridge & Custom Lifecycle Hooks

### Adaptive Bridge (`src/services/tauriBridge.ts` & `src/services/systemMonitor.ts`)
- **`isTauriEnvironment()`**: Checks `Boolean(window.__TAURI__ || window.__TAURI_INTERNALS__)`.
- **`invokeTauriCommand<T>()`**: Wraps `@tauri-apps/api/core`'s `invoke` with `performance.now()` timing so live IPC latency and calls/sec throughput surface directly in `Sidebar` and `Settings`.
- **`listenToTauriStream<T>()`**: Wraps `@tauri-apps/api/event`'s `listen` and returns clean `UnlistenFn` handles for `useEffect` teardown.
- **`runIpcBenchmark(samples)`**: Executes sequential `ping` invocations (Tauri) or `GET /api/system/ping` fetches (Web) to report real `min`, `avg`, `max` ms latency and `opsPerSec`.
- **`systemMonitorService`**: Typed facade consolidating all 170+ Tauri commands and Express `/api/*` HTTP calls behind single method signatures so UI components never branch on runtime mode directly.

### Custom React Hooks (`src/hooks/`)
1. **`useSystemStats`**: Pushes `settings.refreshInterval` to Rust (`set_polling_interval`), attaches `system_metrics_stream` in Tauri Mode while keeping process list polling at `>= 1000ms` (preventing high CPU overhead even during `250ms` Turbo mode), or runs combined HTTP polling in Web Mode.
2. **`useProcesses`**: Wires `process_list` search, category pills, column sorting, modal `selectedProcess` sync, and guarded `kill_process`.
3. **`useDesktopExperienceSync(isSecondaryWindow)`**: Syncs `desktop_telemetry_stream`, `desktop_config_updated`, `monitoring_state_changed`, and `navigate_to_page` events across native windows (or via `window.storage` + 2s polling in Web Mode) and tracks OS `prefers-color-scheme` changes when `theme === 'system'`.
4. **`useGamingMode`**: Subscribes to Gaming Mode detection & FPS telemetry streams (`MangoHud` / `RTSS`).
5. **`useGlobalShortcuts`**: Provides a focused-window keyboard listener fallback when running on **Linux Wayland** (`!capabilities.globalShortcutsSupported`) or **Web Mode**, while yielding to OS-level Win32/X11 hotkeys in native Desktop Mode.

---

## 5. Runtime Theming, Styling & Null-Safe Formatting

### Dynamic CSS Variables & Light/Dark Adaptation (`src/index.css` & `src/utils/theme.ts`)
`applyThemeAndAppearance()` mutates `document.documentElement` directly at runtime:
- Toggles `.dark` class (`theme: 'dark' | 'light' | 'system'`) so Tailwind CSS v4 `@custom-variant dark` and legacy `#05070A` / `#0B1118` hex utility selectors remap cleanly to CSS custom properties (`--bg-main`, `--bg-surface`, `--bg-card`, `--border-color`, `--text-primary`).
- Updates `data-font-size` (`sm: 14px`, `md: 16px`, `lg: 17.5px`), `data-density` (`comfortable` / `compact`), `--accent-color`, `--ui-radius`, and per-metric CSS accent tokens (`--color-cpu`, `--color-gpu`, `--color-memory`, `--color-network`, `--color-battery`, `--color-fps`).
- Uses `.font-mono-num` (`JetBrains Mono` / `Fira Code` / `tabular-nums`) for every numerical readout so rapidly changing metrics never cause horizontal layout jitter.

### Honest Formatting (`src/utils/formatters.ts`)
Every metric formatter (`formatBytes`, `formatFrequency`, `formatTemperature`, `formatWatts`, `formatPercent`, `formatSpeed`) accepts nullable values (`number | null | undefined`) and returns explicit `'N/A'` strings rather than coercing missing hardware sensors to `0`.
