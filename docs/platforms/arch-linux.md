# Arch Linux

SysMon Pro provides first-class Arch Linux packaging via **`packaging/arch/PKGBUILD`**, **`packaging/arch/.SRCINFO`**, and automated CI verification in `.github/workflows/build-arch.yml` using `makepkg` and `namcap`.

## Installing from `PKGBUILD` (`makepkg`)

```bash
git clone https://github.com/AdityaKarippadathUdai/System-Monitor.git
cd System-Monitor/packaging/arch
makepkg -si
```

Or install a prebuilt `.pkg.tar.zst` archive downloaded from GitHub Releases:

```bash
sudo pacman -U sysmon-pro-1.4.0-1-x86_64.pkg.tar.zst
```

### Installed Package Layout

Following Arch Linux packaging conventions, the package installs:
- `/usr/bin/sysmon-pro` (primary binary)
- `/usr/bin/sysmon-desktop` (compatibility symlink)
- `/usr/share/applications/sysmon-pro.desktop`
- `/usr/share/icons/hicolor/{32x32,64x64,128x128,256x256,512x512}/apps/sysmon-pro.png`
- `/usr/share/licenses/sysmon-pro/LICENSE`

Uninstall cleanly with:

```bash
sudo pacman -R sysmon-pro
```

## Arch Linux Dependencies

Runtime & build packages required by `PKGBUILD`:

```bash
sudo pacman -Syu --needed \
  base-devel \
  rust \
  nodejs \
  npm \
  webkit2gtk-4.1 \
  gtk3 \
  gdk-pixbuf2 \
  cairo \
  glib2 \
  hicolor-icon-theme \
  libayatana-appindicator \
  namcap \
  desktop-file-utils
```

Optional runtime packages for enhanced diagnostics:

```bash
# Kernel BPF capture filtering for Packet Monitor & live DNS Monitor
sudo pacman -S --needed libpcap

# Wi-Fi active scan CLI support
sudo pacman -S --needed networkmanager iw

# In-game FPS telemetry on Linux
sudo pacman -S --needed mangohud
```

## Enabling Packet Capture on Arch Linux

```bash
sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-pro
```

::: warning Sudo / Binary Update Note
Remember to re-apply `setcap` after upgrading `sysmon-pro` via `pacman -U`, because `pacman` replaces the `/usr/bin/sysmon-pro` inode cleanly on package upgrade.
:::

## Validating `PKGBUILD` Metadata

Before publishing or updating the package version:

```bash
cd packaging/arch
desktop-file-validate sysmon-pro.desktop
namcap PKGBUILD
makepkg -s
namcap sysmon-pro-*.pkg.tar.zst
```

## Runtime Notes: System Tray & VMware Graphics

- **`libayatana-appindicator` remains required**: `tauri 2.12.5` → `tray-icon 0.25.1` → `libappindicator-sys 0.9.0` loads `libayatana-appindicator3.so.1` dynamically at runtime via `dlopen` (`libloading`), so it may not appear as a direct `DT_NEEDED` entry in `ldd /usr/bin/sysmon-pro`. Do not replace it with the AUR-only `libayatana-appindicator-glib`, which has an incompatible API/ABI.
- **Deprecation & VMware/Mesa EGL warnings**: See [Platform-Specific Issues](/troubleshooting/platform-issues#libayatana-appindicator-is-deprecated-warning-on-startup) for details on the harmless upstream deprecation warning, enabling **Accelerate 3D graphics** in VMware, and optional per-launch WebKitGTK fallback variables (`WEBKIT_DISABLE_DMABUF_RENDERER=1` / `WEBKIT_DISABLE_COMPOSITING_MODE=1`).

