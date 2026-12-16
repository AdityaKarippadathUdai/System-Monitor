# Building Native Packages

SysMon Pro produces native desktop installers for **Ubuntu/Debian**, **Arch Linux**, and **Windows 10/11**.

## Quick Build Matrix

| Target | Host OS | Command | Output Path |
|---|---|---|---|
| **Linux `.deb`** | Ubuntu / Debian | `npm run tauri build -- --bundles deb` | `src-tauri/target/release/bundle/deb/*.deb` |
| **Linux `.deb` + `.AppImage`** | Linux | `npm run tauri build -- --bundles deb,appimage` | `src-tauri/target/release/bundle/{deb,appimage}/` |
| **Arch Linux `.pkg.tar.zst`** | Arch Linux | `cd packaging/arch && makepkg -si` | `packaging/arch/sysmon-pro-*.pkg.tar.zst` |
| **Windows `.exe` (Cross-Compile)** | Ubuntu / Debian | `npm run build:windows` | `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*.exe` |
| **Windows `.exe` + `.msi`** | Windows 10 / 11 | `npm run tauri build -- --bundles nsis,msi` | `src-tauri\target\release\bundle\{nsis,msi}\` |

## Cross-Compiling Windows `.exe` from Ubuntu (`cargo-xwin`) {#cross-compiling-windows-from-ubuntu-cargo-xwin}

You can build a Windows x64 NSIS `.exe` setup installer directly from Ubuntu/Debian without a Windows machine:

```bash
chmod +x scripts/setup-windows-cross-compile.sh
./scripts/setup-windows-cross-compile.sh
source "$HOME/.cargo/env"

npm ci --include=optional
npm run lint
(cd src-tauri && cargo xwin check --target x86_64-pc-windows-msvc)

npm run build:windows
```

`npm run build:windows` invokes:

```bash
npm run tauri build -- --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
```

Verify the generated PE32+ executable:

```bash
ls -lh "src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/"*.exe
file "src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/"*.exe
```

::: tip Low-Memory Environments
Limit parallel Rust compiler jobs if cross-compilation encounters memory pressure:
```bash
CARGO_BUILD_JOBS=2 npm run build:windows
```
:::

## Native Windows Build (`.exe` & `.msi`)

```powershell
npm ci --include=optional
npm ls rollup @rollup/rollup-win32-x64-msvc
npm run lint
npm run build

Push-Location src-tauri
cargo check --all-targets
Pop-Location

npm run tauri build -- --bundles nsis,msi
```

## Automated GitHub Actions Workflows

| Workflow File | Runner | Artifacts Produced |
|---|---|---|
| `.github/workflows/build.yml` | `ubuntu-22.04` | `SysMon-Pro-Linux-x64` (`.deb`, `.AppImage`) |
| `.github/workflows/build-arch.yml` | `archlinux:base-devel` | `SysMon-Pro-Arch-Linux` (`.pkg.tar.zst`) |
| `.github/workflows/build-windows.yml` | `windows-latest` | `SysMon-Pro-Windows-x64-Setup` (`.exe`, `.msi`) |
| `.github/workflows/docs.yml` | `ubuntu-latest` | VitePress GitHub Pages deployment |

Pushing a version tag matching `v*` (e.g., `git tag v1.4.0 && git push origin v1.4.0`) triggers release asset attachment across Linux, Arch, and Windows workflows.
