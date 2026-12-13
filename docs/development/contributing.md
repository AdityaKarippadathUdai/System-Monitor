# Contributing Guidelines

Contributions to SysMon Pro are welcome across Rust hardware collectors, React UI components, Arch/Debian packaging, and documentation.

## Core Engineering Standards

1. **Honest Telemetry Only**: Never fabricate sensor readings, mock hardware devices, inject synthetic processes, or interpolate missing collection intervals. Return `None` / `null` when an OS API or sensor is absent so the UI renders `N/A` cleanly.
2. **Cross-Platform Parity**: Keep Linux (`#[cfg(target_os = "linux")]`) and Windows (`#[cfg(target_os = "windows")]`) builds green together. Never leak OS-specific structs directly into shared `models.rs` contracts without clean abstraction.
3. **Privacy & Non-Elevation**:
   - Never run `sudo`, `pkexec`, or UAC elevation behind the user's back.
   - Never capture packets, scan Wi-Fi RF bands, sniff DNS wire frames, or scan local subnets without explicit user action or opt-in settings.
   - Never decrypt TLS payloads or log HTTP `Authorization` headers, cookies, or Wi-Fi pre-shared keys.
4. **Reuse Existing Infrastructure**: Avoid spawning duplicate network sockets or polling loops—reuse `MonitorEngine` and the shared `set_dns_tap` packet capture pipeline.

## Pull Request Checklist

- [ ] `npm run lint` passes with zero TypeScript errors.
- [ ] `npm run build` completes cleanly.
- [ ] `cd src-tauri && cargo check --locked --all-targets` and `cargo test --locked` pass.
- [ ] Any documentation updates in `docs/` pass `cd docs && npm run docs:build` with zero dead links.
- [ ] Changes respect protected PID/binary guardrails (`processes/mod.rs`) and RFC 1918 local-only discovery boundaries (`device_discovery/`).

## Reporting Issues

Open an issue on [GitHub](https://github.com/AdityaKarippadathUdai/System-Monitor/issues) with:
- OS distribution/version and display server (`X11`, `Wayland`, or `Windows 10/11` build)
- Execution mode (`Tauri Desktop` vs. `Web Mode`)
- Exact error message or screenshot/telemetry JSON snapshot (**Settings → Export Telemetry Snapshot**) with any sensitive host details redacted.
