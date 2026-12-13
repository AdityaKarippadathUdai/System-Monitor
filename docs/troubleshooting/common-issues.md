# Common Issues

## Telemetry Shows `N/A` for Sensors

**Symptom**: CPU temperature, GPU fan speed, GPU power wattage, battery percent, or FPS displays `N/A`.

**Why**: SysMon Pro follows a strict **Zero-Fabrication Policy**. Any sensor your OS kernel, hypervisor, or hardware driver does not expose returns `null` rather than an estimate:
- Virtual machines (VirtualBox, VMware, WSL2, cloud VMs) typically omit CPU/NVMe thermal sensors.
- Integrated GPUs (`iGPU`) do not expose dedicated VRAM or chassis fan RPM.
- In-game **FPS** displays `N/A` unless **MangoHud** (Linux) or **RTSS** (Windows) is actively outputting frame data.

---

## Packet Monitor Shows `Permission Required` or Fails to Capture

- **Linux**: Grant raw capture capabilities to the desktop binary and verify `libpcap0.8` / `libpcap` is installed if using kernel BPF filters:
  ```bash
  sudo setcap cap_net_raw,cap_net_admin=eip /usr/bin/sysmon-desktop
  # (or /usr/bin/sysmon-pro on Arch Linux)
  ```
- **Windows**: Install **Npcap** from `https://npcap.com/` in WinPcap API-compatible mode. If `"Restrict Npcap driver's access to Administrators only"` was enabled during Npcap installation, run SysMon Pro as Administrator or reinstall Npcap without that restriction.

---

## Promiscuous Mode Only Shows Host Traffic

Switched Ethernet networks and encrypted Wi-Fi networks naturally isolate unicast frames destined for other hosts. Even when `PACKET_MR_PROMISC` (Linux) or Npcap promiscuous mode is enabled, your network adapter will normally receive broadcast/multicast traffic plus frames sent to or from your own host.

---

## DNS Monitor Shows Zero Queries for Browsers

Modern browsers (Chrome, Firefox, Edge, Brave) often enable **DNS-over-HTTPS (`DoH`)** or connect through VPN tunnels by default. Cleartext wire capture can only observe standard UDP/TCP port `53` DNS traffic. Disable browser DoH temporarily or check **OS Resolvers & Cache** in DNS Monitor to inspect active `DoH` / `DoT` settings.

---

## Device Discovery Shows `Randomized / Locally Administered MAC`

Modern Android, iOS, macOS, and Windows devices rotate randomized MAC addresses (where the `0x02` local bit is set—second hex character `2`, `6`, `A`, or `E`). Randomized MACs have no IEEE OUI manufacturer assignment, so SysMon Pro flags them transparently rather than guessing a vendor.

---

## Global Keyboard Shortcuts Do Not Trigger

- Ensure you are running the **Native Desktop App** (shortcuts do not run inside Web Mode).
- Check whether your Linux desktop is running **Wayland**—Wayland compositors restrict global X11 shortcuts (`global_shortcuts_supported: false` in **Desktop Experience**).

---

## Build Errors (`@rollup/rollup-win32-x64-msvc` or Tauri Mismatch)

- Clean `node_modules` and reinstall optional platform packages:
  ```bash
  rm -rf node_modules
  npm ci --include=optional
  ```
- If `tauri build` warns about mismatched Tauri package versions, ensure `@tauri-apps/api`, `@tauri-apps/plugin-shell`, and `@tauri-apps/cli` align with the minor versions of `tauri` in `src-tauri/Cargo.lock`.
