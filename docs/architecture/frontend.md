# Frontend Architecture (React 19 + Zustand)

The frontend is a **React 19 + TypeScript 5.8** single-page application bundled with **Vite 6** and styled with **Tailwind CSS v4** (`@tailwindcss/vite`).

## State Management (`Zustand 5`)

Instead of prop-drilling 170+ Tauri telemetry streams through `App.tsx`, SysMon Pro isolates each subsystem in dedicated Zustand stores:

| Store Path | Responsibility |
|---|---|
| `src/store/systemStore.ts` | Active page, `SystemOverview` snapshot, sliding `metricHistory` buffer (`30s`/`60s`/`120s`), settings (`sysmon_settings` in `localStorage`), pause/resume state, Turbo `250ms` toggle, and IPC benchmark results |
| `src/stores/layout-store.ts` | Dashboard presets, grid card ordering/spans, optional widget catalog, and layout persistence |
| `src/stores/desktop-store.ts` | Floating Widget, Desktop Overlay, Tray behavior, Pinned Metrics, Theme customization, Global Shortcuts, Startup config, Battery telemetry, and Gaming Mode / FPS state |
| `src/stores/network-store.ts` | Active network interface stats & bandwidth history |
| `src/stores/application-network-store.ts` | Phase 2 per-process socket attribution & alerts |
| `src/stores/connection-store.ts` | Phase 3 live TCP/UDP socket table, events & listening ports |
| `src/stores/packet-store.ts` | Phase 4 live packet capture stream, BPF/display filters & hex inspector |
| `src/stores/wifi-store.ts` | Phase 5 Wi-Fi link diagnostics, scan controls & channel/band views |
| `src/stores/dns-store.ts` | Phase 6 DNS wire queries, OS resolvers & latency diagnostics |
| `src/stores/security-store.ts` | Phase 7 security alerts, rules, allowlists & baseline tracking |
| `src/stores/speed-test-store.ts` | Phase 8 throughput/jitter/loss runs & server list |
| `src/stores/device-discovery-store.ts` | Phase 9 LAN device inventory, RTT probes & timeline history |
| `src/stores/network-analytics-store.ts` | Phase 10 cross-module analytics & offline PCAP analyzer state |

## Runtime Bridge & Custom Hooks

- **`src/services/tauriBridge.ts`**: Automatically inspects `window.__TAURI__` / `window.__TAURI_INTERNALS__` to route calls to `@tauri-apps/api/core` (`invoke`) and `@tauri-apps/api/event` (`listen`), falling back to `fetch('/api/...')` in Web Mode.
- **`src/hooks/useSystemStats.ts`**: Subscribes to `system_metrics_stream` in Tauri Mode or manages an HTTP polling timer in Web Mode, honoring the header **Pause/Resume** toggle cleanly.
- **`src/hooks/useProcesses.ts`**: Provides real-time search, category filtering (`all`, `app`, `background`, `system`), column sorting, selection drawer state, and guarded `kill_process` invocation.

## Styling, Themes & Null-Safe Formatting

- **`src/index.css`**: Defines CSS custom properties supporting runtime dark/light surface switching, accent color overrides, UI density scaling, and monospace numeric utility classes (`font-mono-num`).
- **`src/utils/formatters.ts`**: Centralized helper library ensuring `null` / `undefined` hardware metrics always display cleanly as `N/A` and bytes/frequencies/temperatures format consistently across Overview cards, charts, overlays, and tables.
