# Testing & Verification

Before opening a pull request or cutting a release tag, verify TypeScript compilation, Vite bundling, Rust target checks, unit tests, and documentation integrity.

## 1. Frontend & Server Verification

```bash
# Strict TypeScript typechecking (src/ + server*.ts)
npm run lint

# Full Vite frontend + esbuild Express bundle verification
npm run build
```

## 2. Rust Backend Verification (`src-tauri/`)

Run locked check and unit tests (covers RFC 1035 DNS parser bounds/loops, OUI lookups, subnet RFC 1918 guards, PCAP/PCAPNG parser endianness/dissection, security rules, and platform-safe utilities):

```bash
cd src-tauri
cargo check --locked --all-targets
cargo test --locked
```

When developing on Linux with Windows targets installed (`cargo-xwin`):

```bash
cd src-tauri
cargo xwin check --target x86_64-pc-windows-msvc --all-targets
```

## 3. Arch Linux Packaging Check

```bash
cd packaging/arch
desktop-file-validate sysmon-pro.desktop
namcap PKGBUILD
makepkg --printsrcinfo
```

## 4. Documentation Build & Link Check

```bash
cd docs
npm ci
npm run docs:build
```

VitePress is configured with `ignoreDeadLinks: false`, failing the build automatically if any internal Markdown route or anchor is broken.

## 5. In-App IPC Latency Benchmark

Inside the running desktop app:
1. Open **Settings**.
2. Scroll to **IPC Performance Diagnostics**.
3. Click **Run 25-Sample Benchmark** to measure real `ping` command latency (`min` / `avg` / `max` ms) between the React WebView and the Tokio/Rust backend.
