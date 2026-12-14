# Project Directory Structure

```text
.
├── .github/workflows/
│   ├── build.yml                       # Ubuntu CI workflow (.deb & .AppImage)
│   ├── build-arch.yml                  # Arch Linux CI workflow (.pkg.tar.zst)
│   ├── build-windows.yml               # Windows CI workflow (NSIS .exe, WiX .msi & Releases)
│   └── docs.yml                        # VitePress documentation build & GitHub Pages deploy
├── docs/                               # Dedicated VitePress documentation website
│   ├── .vitepress/
│   │   ├── config.ts                   # Navigation, sidebar, search, Mermaid, GH Pages base
│   │   └── theme/                      # Custom CSS palette, Layout & Breadcrumb component
│   ├── assets/                         # README & diagram SVGs (sysmon-*.svg)
│   ├── public/images/                  # Documentation static images & logos
│   ├── getting-started/                # Introduction, install, requirements, first launch
│   ├── features/                       # CPU, Memory, GPU, Disk, Network (10 phases), Desktop/Gaming
│   ├── platforms/                      # Linux, Ubuntu, Arch Linux, Windows guides
│   ├── architecture/                   # Overview, frontend, backend, data flow, tree
│   ├── development/                    # Setup, native build, testing, contributing
│   ├── troubleshooting/                # Common issues & OS-specific troubleshooting
│   └── package.json                    # Isolated VitePress + Mermaid devDependencies
├── packaging/arch/
│   ├── PKGBUILD                        # Arch Linux makepkg build script
│   ├── .SRCINFO                        # Arch AUR/makepkg metadata
│   └── sysmon-pro.desktop              # Desktop application launcher
├── scripts/
│   ├── ensure-nsis.ps1                 # Windows CI NSIS verification script
│   ├── generate_app_icon.py            # Generates PNG/ICO/ICNS icon assets
│   └── setup-windows-cross-compile.sh  # Installs cargo-xwin + LLVM + NSIS on Ubuntu
├── src/                                # React 19 + TypeScript frontend
│   ├── components/
│   │   ├── dashboard-editor/           # Customizable Overview grid & layout presets
│   │   ├── network/                    # Phases 1–10 UI modules (apps, conn, packets, wifi, dns, security, speed-test, devices, analytics, pcap)
│   │   └── settings/                   # DesktopExperiencePage & configuration panels
│   ├── hooks/                          # useSystemStats, useProcesses
│   ├── pages/                          # Overview, Processes, Cpu, Memory, Gpu, Disk, Network, Settings
│   ├── services/                       # systemMonitor.ts, tauriBridge.ts
│   ├── store/                          # systemStore.ts
│   ├── stores/                         # Subsystem Zustand stores (desktop, layout, gaming, 10 network phase stores incl. analytics-store.ts)
│   ├── types/                          # Unified TypeScript telemetry contracts
│   └── utils/                          # Null-safe formatters (formatBytes, formatTemperature, etc.)
├── src-tauri/                          # Tauri v2 + Rust native desktop backend
│   ├── capabilities/default.json       # Window & IPC capability grants
│   ├── icons/                          # Desktop icons (.png, .ico, .icns)
│   ├── src/
│   │   ├── cpu/                        # Linux sysfs/hwmon & Windows Registry/PDH
│   │   ├── desktop/                    # Floating widget, overlay, click-through, battery, platform capabilities
│   │   ├── disk/                       # /proc/diskstats & Windows PDH LogicalDisk
│   │   ├── gaming/                     # Game detection + MangoHud / RTSS FPS reader
│   │   ├── gpu/                        # NVML/nvidia-smi, amdgpu, i915, Windows DXGI + PDH
│   │   ├── memory/                     # /proc/meminfo & GlobalMemoryStatusEx + PDH
│   │   ├── network/                    # 10-phase network engine submodules
│   │   ├── platform/                   # Host OS/DMI/display server detection
│   │   ├── processes/                  # Process inspection & guarded termination
│   │   ├── shortcuts/                  # Global shortcuts (Win32 & X11)
│   │   ├── startup/                    # XDG autostart & Windows HKCU Run registry
│   │   ├── tray/                       # Native system tray menu & close-to-tray lifecycle
│   │   ├── models.rs                   # Unified Serde camelCase structs
│   │   ├── sys_monitor.rs              # Thread-safe MonitorEngine orchestrator
│   │   └── main.rs                     # Tauri builder, 170+ IPC commands & event loops
│   ├── Cargo.toml                      # Rust dependencies & platform features
│   ├── tauri.conf.json                 # Main Tauri v2 + Windows installer config
│   └── tauri.linux.conf.json           # Linux .deb / .AppImage overrides
├── server-*.ts                         # Express host workers for Wi-Fi, DNS, Security, Speed, Devices, Analytics, PCAP
├── server.ts                           # Express + Vite server (port 3000)
├── package.json                        # Root app/frontend/Tauri dependencies & scripts
└── LICENSE                             # MIT License
```
