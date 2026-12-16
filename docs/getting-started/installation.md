# Installation

SysMon Pro ships as native desktop installers for **Ubuntu/Debian**, **Arch Linux**, and **Windows 10/11**, and can also be run directly in **Web / Browser Mode** via Node.js.

## 1. Prebuilt Installers (GitHub Releases / CI Artifacts)

Release tags (`v*`) attach native installers automatically via GitHub Actions:

| Operating System | Format | Filename Pattern |
|---|---|---|
| **Ubuntu / Debian (x64)** | `.deb` | `SysMon Pro_1.4.0_amd64.deb` |
| **Linux Portable (x64)** | `.AppImage` | `SysMon Pro_1.4.0_amd64.AppImage` |
| **Arch Linux (x86_64)** | `.pkg.tar.zst` | `sysmon-pro-1.4.0-1-x86_64.pkg.tar.zst` |
| **Windows 10 / 11 (x64)** | NSIS `.exe` | `SysMon Pro_1.4.0_x64-setup.exe` |
| **Windows 10 / 11 (x64)** | WiX `.msi` | `SysMon Pro_1.4.0_x64_en-US.msi` |

---

## 2. Installing on Ubuntu / Debian

### From `.deb` Package

```bash
sudo apt update
sudo apt install ./SysMon\ Pro_1.4.0_amd64.deb
```

The package installs the desktop binary and launcher under your desktop application menu (`Utility` category) and creates the `sysmon-desktop` command.

To remove:

```bash
sudo apt remove sysmon-desktop
```

### From `.AppImage`

```bash
chmod +x "SysMon Pro_1.4.0_amd64.AppImage"
./"SysMon Pro_1.4.0_amd64.AppImage"
```

::: tip Packet Capture Permissions on Linux
If you plan to use the **Packet Monitor** or live **DNS Monitor** without running as root, grant raw capture capabilities after installation (see [Linux Platform Guide](/platforms/linux)):
```bash
sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-desktop
```
(Replace the binary path with `/usr/bin/sysmon-pro` on Arch Linux.)
:::

---

## 3. Installing on Arch Linux (`PKGBUILD`)

SysMon Pro provides a native Arch package definition in `packaging/arch/PKGBUILD`:

```bash
git clone https://github.com/AdityaKarippadathUdai/System-Monitor.git
cd System-Monitor/packaging/arch
makepkg -si
```

Or install a downloaded `.pkg.tar.zst` archive directly:

```bash
sudo pacman -U sysmon-pro-1.4.0-1-x86_64.pkg.tar.zst
```

Installed paths on Arch Linux:
- `/usr/bin/sysmon-pro` (with `/usr/bin/sysmon-desktop` compatibility symlink)
- `/usr/share/applications/sysmon-pro.desktop`
- `/usr/share/icons/hicolor/{32x32,64x64,128x128,256x256,512x512}/apps/sysmon-pro.png`
- `/usr/share/licenses/sysmon-pro/LICENSE`

Uninstall with:

```bash
sudo pacman -R sysmon-pro
```

---

## 4. Installing on Windows 10 / 11

### NSIS `.exe` Installer (Recommended)

1. Download `SysMon Pro_1.4.0_x64-setup.exe`.
2. Run the setup wizard. It supports both **per-user** and **per-machine** installs (`installMode: "both"`) and embeds the **Microsoft Edge WebView2** bootstrapper automatically if WebView2 is absent.
3. Launch **SysMon Pro** from the Start Menu (`SysMon Pro` folder).

### WiX `.msi` Installer

Run `SysMon Pro_1.4.0_x64_en-US.msi` interactively or deploy via `msiexec`:

```powershell
msiexec /i "SysMon Pro_1.4.0_x64_en-US.msi" /passive
```

::: info Optional Windows Enhancements
- **Packet Monitor / Wire DNS**: Install [Npcap](https://npcap.com/) in WinPcap API-compatible mode (`wpcap.dll`).
- **Wi-Fi Analyzer Scanning**: Enable **Settings → Privacy & security → Location** and **Let desktop apps access your location**.
- **In-Game FPS Overlay**: Run [RivaTuner Statistics Server (RTSS)](https://www.guru3d.com/files-details/rtss-rivatuner-statistics-server-download.html) alongside your game.
:::

---

## 5. Running from Source (Web Mode or Tauri Dev)

```bash
git clone https://github.com/AdityaKarippadathUdai/System-Monitor.git
cd System-Monitor
npm ci --include=optional

# Option A: Web Mode (Express + Vite on http://localhost:3000)
npm run dev

# Option B: Production Web Server
npm run build
NODE_ENV=production npm run start

# Option C: Native Desktop Window (requires Rust + Tauri prerequisites)
npm run tauri dev
```

For full source compilation instructions (including Linux-to-Windows cross-compilation with `cargo-xwin`), see [Building Native Packages](/development/build).
