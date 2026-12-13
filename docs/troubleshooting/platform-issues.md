# Platform-Specific Issues

## Linux (Ubuntu, Debian, Arch, Fedora)

### System Tray Icon Missing on GNOME
GNOME Shell removed legacy system tray support upstream. Install and enable the **AppIndicator and KStatusNotifierItem Support** GNOME extension (`gnome-shell-extension-appindicator`), and verify `libayatana-appindicator3-1` (Ubuntu/Debian) or `libayatana-appindicator` (Arch) is installed.

### Blank Screen or Rendering Artifacts on NVIDIA + Wayland
WebKitGTK DMA-BUF rendering can conflict with certain NVIDIA proprietary driver + Wayland compositor combinations. Launch SysMon Pro with:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 sysmon-desktop
```

### AppImage Fails to Start on Ubuntu 24.04+
Type 2 `.AppImage` bundles require FUSE 2 (`libfuse2t64` on Ubuntu 24.04+, `libfuse2` on Ubuntu 22.04):

```bash
sudo apt install -y libfuse2t64 || sudo apt install -y libfuse2
```

Or bypass FUSE mounting:

```bash
./"SysMon Pro_1.3.0_amd64.AppImage" --appimage-extract-and-run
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
