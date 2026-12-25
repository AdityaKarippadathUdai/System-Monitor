# Platform-Specific Issues

## Linux (Ubuntu, Debian, Arch, Fedora)

### System Tray Icon Missing on GNOME
GNOME Shell removed legacy system tray support upstream. Install and enable the **AppIndicator and KStatusNotifierItem Support** GNOME extension (`gnome-shell-extension-appindicator`), and verify `libayatana-appindicator3-1` (Ubuntu/Debian) or `libayatana-appindicator` (Arch) is installed.

### `libayatana-appindicator is deprecated` Warning on Startup
When launching SysMon Pro from a terminal on Linux, GLib prints:

```text
libayatana-appindicator-WARNING **: libayatana-appindicator is deprecated.
Please use libayatana-appindicator-glib in newly written code.
```

This warning comes from upstream Tauri v2's transitive tray dependency chain (`tauri 2.12.5` → `tray-icon 0.25.1` → `libappindicator 0.9.0` → `libappindicator-sys 0.9.0`), which dynamically loads `libayatana-appindicator3.so.1` via `libloading` at runtime. `libayatana-appindicator-glib` is **not** ABI/API compatible (it removes GTK/dbusmenu in favor of `GMenuModel`/GIO actions), so it cannot be substituted as a drop-in replacement until upstream `tray-icon` migrates. It is harmless and does not affect tray functionality. (Ensure you are on a build without duplicate `app.trayIcon` initialization in `tauri.conf.json` so the tray initializes once rather than twice.)

### Blank Screen or Rendering Artifacts on NVIDIA + Wayland
WebKitGTK DMA-BUF rendering can conflict with certain NVIDIA proprietary driver + Wayland compositor combinations. Launch SysMon Pro with:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 sysmon-pro
```

### VMware `No 3D enabled` and `MESA-EGL: failed to create dri2 screen` Warnings
Inside a VMware virtual machine with 3D acceleration disabled, launching SysMon Pro may print:

```text
VMware: No 3D enabled (0, Success).
MESA-EGL: warning: egl: failed to create dri2 screen
MESA-EGL: warning: DRI2: failed to create screen
```

These warnings originate from Mesa's `vmwgfx`/SVGA virtual GPU driver and WebKitGTK (`webkit2gtk-4.1`) probing EGL/DRI2 hardware acceleration when no virtual 3D screen is exposed. SysMon Pro does **not** force a custom graphics backend or disable hardware acceleration globally.

- **Recommended VMware fix**: Power off the VM, enable **Accelerate 3D graphics** in VMware Settings → **Display** (sets `mks.enable3d = "TRUE"` in the `.vmx` file), allocate sufficient graphics memory, and confirm Mesa/VMware guest drivers (`mesa`, `open-vm-tools`) are installed.
- **Optional software-rendering fallback (per launch)**: If you must run without 3D acceleration and experience blank rendering or artifacts, set:
  ```bash
  WEBKIT_DISABLE_DMABUF_RENDERER=1 sysmon-pro
  ```
  and, if WebKitGTK still fails to composite cleanly:
  ```bash
  WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 sysmon-pro
  ```


### AppImage Fails to Start on Ubuntu 24.04+
Type 2 `.AppImage` bundles require FUSE 2 (`libfuse2t64` on Ubuntu 24.04+, `libfuse2` on Ubuntu 22.04):

```bash
sudo apt install -y libfuse2t64 || sudo apt install -y libfuse2
```

Or bypass FUSE mounting:

```bash
./"SysMon Pro_1.4.0_amd64.AppImage" --appimage-extract-and-run
```

### Wi-Fi Analyzer Returns `Scan Permission Required`
- Ensure `NetworkManager` is running and your desktop user is authorized for `org.freedesktop.NetworkManager.wifi.scan`.
- On `iw`-only setups without NetworkManager, `iw dev <iface> scan` requires `CAP_NET_ADMIN`.

### Packet Monitor Reports `BPF filter requires libpcap`
Install `libpcap0.8` (Ubuntu/Debian) or `libpcap` (Arch). Without `libpcap`, SysMon Pro falls back to Linux `AF_PACKET` raw sockets, which still supports live capture and in-memory **Display Filters** but cannot compile kernel BPF capture filters.

---

## Windows 10 / 11

### Wi-Fi Analyzer Returns `Access Denied (5)`
Windows enforces Location Privacy on BSSID scans (`WlanScan` / `WlanGetNetworkBssList`):
1. Open **Settings → Privacy & security → Location**.
2. Enable **Location services**.
3. Enable **Let desktop apps access your location**.
4. Confirm the **WLAN AutoConfig (`Wlansvc`)** Windows service is running.

### Per-Process Network Throughput Missing (`EStats`)
Standard user accounts can inspect active TCP/UDP connections, while Windows restricts **TCP Extended Statistics (`EStats`)** byte counters to elevated tokens. Run SysMon Pro **As Administrator** when per-process socket byte attribution is required.

### SmartScreen Warning When Installing Community Builds
Unsigned installers trigger Windows SmartScreen prompts. Click **More info → Run anyway** for self-compiled or CI-generated packages.

### Cross-Compilation OOM or Missing `makensis` on Ubuntu
- Verify `nsis` is installed (`sudo apt-get install -y nsis`).
- Limit parallel Cargo build jobs on memory-constrained systems:
  ```bash
  CARGO_BUILD_JOBS=2 npm run build:windows
  ```
