# Ubuntu & Debian

This guide covers installing, running, and building native **`.deb`** and **`.AppImage`** packages on **Ubuntu 22.04 / 24.04+** and **Debian 12+**, as well as runtime libraries for Packet Monitor and System Tray features.

## Installing Prebuilt Packages

### `.deb` Installer

```bash
sudo apt update
sudo apt install ./SysMon\ Pro_1.4.0_amd64.deb
```

Once installed:
- Launch **SysMon Pro** from your application launcher (`Utility` category) or run `sysmon-desktop` from a terminal.
- Uninstall cleanly with `sudo apt remove sysmon-desktop`.

### Portable `.AppImage`

```bash
chmod +x "SysMon Pro_1.4.0_amd64.AppImage"
./"SysMon Pro_1.4.0_amd64.AppImage"
```

::: tip Ubuntu 24.04+ AppImage `libfuse2` Note
Ubuntu 22.04+ does not preinstall FUSE 2 required by Type 2 AppImages. Install `libfuse2t64` (Ubuntu 24.04+) or `libfuse2` (Ubuntu 22.04):
```bash
sudo apt install -y libfuse2t64 || sudo apt install -y libfuse2
```
Alternatively, run the `.AppImage` with `--appimage-extract-and-run`.
:::

## Optional Runtime Libraries for Full Diagnostics

| Feature | Ubuntu / Debian Package | Notes |
|---|---|---|
| **Kernel BPF Packet Filtering** | `sudo apt install -y libpcap0.8` | Enables BPF expressions (`tcp port 443`) & drop statistics (otherwise falls back to `AF_PACKET`) |
| **System Tray Indicator** | `sudo apt install -y libayatana-appindicator3-1` | Automatically pulled as a dependency of the `.deb` package |
| **Wi-Fi Scanning (`nmcli`/`iw`)** | `sudo apt install -y network-manager iw` | Standard on Ubuntu Desktop |

Grant non-root raw packet capture permissions if using Packet Monitor or live DNS capture:

```bash
sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-desktop
```

## Building `.deb` & `.AppImage` from Source on Ubuntu

### 1. Install Build Toolchain

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"

sudo apt-get update
sudo apt-get install -y \
  libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  patchelf \
  libfuse2
```

### 2. Install Node Dependencies & Build

```bash
git clone https://github.com/AdityaKarippadathUdai/System-Monitor.git
cd System-Monitor
npm ci --include=optional

# Typecheck & verify Rust
npm run lint
(cd src-tauri && cargo check --all-targets)

# Build .deb only
npm run tauri build -- --bundles deb

# Build both .deb and .AppImage
npm run tauri build -- --bundles deb,appimage
```

Generated installers:
- `src-tauri/target/release/bundle/deb/SysMon Pro_1.4.0_amd64.deb`
- `src-tauri/target/release/bundle/appimage/SysMon Pro_1.4.0_amd64.AppImage`

## Cross-Compiling Windows `.exe` from Ubuntu

SysMon Pro also ships `scripts/setup-windows-cross-compile.sh` and `npm run build:windows` using `cargo-xwin` + `makensis` so you can produce genuine **Windows x64 NSIS `.exe`** installers directly from Ubuntu. See [Building Native Packages](/development/build#cross-compiling-windows-from-ubuntu-cargo-xwin).
