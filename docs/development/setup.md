# Local Development Setup

Follow this guide to run SysMon Pro locally in Web Mode or Native Tauri Desktop Mode.

## 1. Prerequisites

- **Node.js**: `v18+` (**Node.js v22 LTS** recommended) and **npm v10+**.
- **Rust (`rustup`)**: Required only for compiling or running the native Tauri desktop binary (`npm run tauri dev`).
- **OS Desktop Toolchains**: See [Ubuntu & Debian](/platforms/ubuntu), [Arch Linux](/platforms/arch-linux), or [Windows 10/11](/platforms/windows) for native WebKitGTK / C++ Build Tools prerequisites.

## 2. Clone & Install Dependencies

Always install root dependencies with `--include=optional` so `package-lock.json` resolves platform-specific native modules (`@rollup/rollup-*`, `@tailwindcss/oxide-*`, `lightningcss-*`, `@esbuild/*`) cleanly:

```bash
git clone https://github.com/AdityaKarippadathUdai/System-Monitor.git
cd System-Monitor
npm ci --include=optional
```

## 3. Running Locally

### Web Development Mode (Express + Vite Middleware)

```bash
npm run dev
```

Starts Express (`server.ts`) with Vite middleware on **`http://localhost:3000`** (`HMR` disabled). Ideal for rapid React/Tailwind UI iteration without recompiling Rust.

### Web Production Mode

```bash
npm run build
NODE_ENV=production npm run start
```

Compiles the React bundle into `dist/` and bundles `server.ts` into `dist/server.cjs`.

### Native Tauri Desktop Mode

```bash
npm run tauri dev
```

Compiles `src-tauri/` (`cargo`) and launches the native `1320×860` Tauri desktop window connected to live Rust hardware collectors and the `system_metrics_stream` loop.

## 4. Documentation Site Development

The VitePress documentation website has its own isolated `docs/package.json` so doc dependencies never bloat the desktop app:

```bash
cd docs
npm install
npm run docs:dev
```
