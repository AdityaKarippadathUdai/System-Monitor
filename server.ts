import express from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import net from 'net';
import { execFile } from 'child_process';
import si from 'systeminformation';
import { createServer as createViteServer } from 'vite';
import { hostNetworkMonitor } from './server-network';
import { HostPacketMonitor } from './server-packet';
import { buildSecurityGuide, hostWifiMonitor } from './server-wifi';
import { hostDnsMonitor } from './server-dns';
import { hostSecurityMonitor, type HostSecurityEvaluationInput } from './server-security';
import { hostSpeedTestMonitor } from './server-speed-test';
import { hostDeviceDiscoveryMonitor } from './server-devices';
import { hostAnalyticsMonitor } from './server-analytics';
import { hostPcapAnalyzer } from './server-pcap';

const app = express();
const PORT = 3000;
const hostPacketMonitor = new HostPacketMonitor();
hostDnsMonitor.attachPacketMonitor(hostPacketMonitor);
hostAnalyticsMonitor.attachPacketMonitor(hostPacketMonitor);

async function collectHostQualityContext() {
  const overview = await hostNetworkMonitor.getNetworkOverview();
  const ifaces = overview.interfaces as any[];
  const dnsServersCfg = await hostDnsMonitor.getServerConfiguration(ifaces).catch(() => ({ servers: [] }));
  const dnsServers = Array.isArray(dnsServersCfg?.servers)
    ? dnsServersCfg.servers.map((s: any) => String(s.address || s.ipAddress || '')).filter(Boolean)
    : [];
  return {
    interfaces: ifaces,
    dnsServers,
    connectionStatus: String(overview.connectionStatus || 'Unknown'),
    activeInterface: String(overview.activeInterface || 'auto'),
  };
}

hostSpeedTestMonitor.syncScheduler(collectHostQualityContext);

async function collectHostSecurityInput(): Promise<HostSecurityEvaluationInput> {
  const [overview, sockData] = await Promise.all([
    hostNetworkMonitor.getNetworkOverview(),
    hostNetworkMonitor.collectSocketsAndProcesses(),
  ]);
  const ifaces = overview.interfaces as any[];
  const [dnsStatus, dnsServers] = await Promise.all([
    hostDnsMonitor.getStatus(ifaces),
    hostDnsMonitor.getServerConfiguration(ifaces),
  ]);
  const dnsTransactions = hostDnsMonitor.getQueries({ limit: 500 });
  const connPayload = await hostNetworkMonitor.getConnectionsStreamPayload().catch(() => null);
  return {
    overview: overview as any,
    processes: sockData.processes as any,
    connections: sockData.connections as any,
    newConnectionEvents: (connPayload?.newEvents || []) as any,
    dnsStatus,
    dnsServers,
    dnsTransactions,
    packetStatus: hostPacketMonitor.getStatus(),
    packetPermissions: hostPacketMonitor.getPermissions(),
    nowMs: Date.now(),
  };
}

app.use(express.json());

// Cache static hardware metadata once so 250ms-1000ms polling stays lightweight
interface CachedStaticSpecs {
  manufacturer: string | null;
  model: string | null;
  memType: string | null;
  memSpeedMhz: number | null;
  cpuInfo: si.Systeminformation.CpuData | null;
  osInfo: si.Systeminformation.OsData | null;
}

let cachedStatic: CachedStaticSpecs | null = null;
let staticInitPromise: Promise<CachedStaticSpecs> | null = null;

async function getStaticSpecs(): Promise<CachedStaticSpecs> {
  if (cachedStatic) return cachedStatic;
  if (staticInitPromise) return staticInitPromise;

  staticInitPromise = (async () => {
    const [sysData, memLayout, cpuInfo, osInfo] = await Promise.all([
      si.system().catch(() => null),
      si.memLayout().catch(() => []),
      si.cpu().catch(() => null),
      si.osInfo().catch(() => null),
    ]);

    const cleanPlaceholder = (val?: string | null): string | null => {
      if (!val) return null;
      const t = val.trim();
      if (
        !t ||
        t === 'To Be Filled By O.E.M.' ||
        t === 'Default string' ||
        t === 'System Product Name' ||
        t === 'System Manufacturer' ||
        t === 'None'
      ) {
        return null;
      }
      return t;
    };

    const validModule = Array.isArray(memLayout)
      ? memLayout.find((m) => m && (m.type || m.clockSpeed))
      : undefined;

    cachedStatic = {
      manufacturer: cleanPlaceholder(sysData?.manufacturer),
      model: cleanPlaceholder(sysData?.model),
      memType: validModule?.type && validModule.type !== 'Unknown' ? validModule.type : null,
      memSpeedMhz: validModule?.clockSpeed && validModule.clockSpeed > 0 ? validModule.clockSpeed : null,
      cpuInfo,
      osInfo,
    };
    return cachedStatic;
  })();

  return staticInitPromise;
}

function normalizeManufacturer(raw?: string | null, model?: string | null): string {
  const v = (raw || '').trim();
  if (v === 'GenuineIntel') return 'Intel';
  if (v === 'AuthenticAMD') return 'AMD';
  if (v && v !== 'Unknown') return v;
  const m = (model || '').toLowerCase();
  if (m.includes('intel')) return 'Intel';
  if (m.includes('amd') || m.includes('ryzen') || m.includes('epyc')) return 'AMD';
  if (m.includes('apple')) return 'Apple';
  return 'Unknown';
}

function formatCacheSize(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0 || !Number.isFinite(bytes)) return null;
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes % (1024 * 1024) === 0 ? 0 : 1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function classifyGpuVendor(rawVendor?: string | null, name?: string | null): string {
  const combined = `${rawVendor || ''} ${name || ''}`.toLowerCase();
  if (combined.includes('nvidia') || combined.includes('geforce') || combined.includes('quadro') || combined.includes('rtx')) {
    return 'NVIDIA';
  }
  if (combined.includes('amd') || combined.includes('radeon') || combined.includes('advanced micro')) {
    return 'AMD';
  }
  if (combined.includes('intel') || combined.includes('uhd') || combined.includes('iris') || combined.includes('arc')) {
    return 'Intel';
  }
  return rawVendor?.trim() || 'Unknown';
}

// Real system overview telemetry endpoint
app.get('/api/system/overview', async (_req, res) => {
  try {
    const [
      staticSpecs,
      cpuLoad,
      cpuSpeed,
      cpuTemp,
      mem,
      graphics,
      fsList,
      disksIO,
      netSummary,
      procSummary,
      timeInfo,
    ] = await Promise.all([
      getStaticSpecs(),
      si.currentLoad().catch(() => null),
      si.cpuCurrentSpeed().catch(() => null),
      si.cpuTemperature().catch(() => null),
      si.mem().catch(() => null),
      si.graphics().catch(() => null),
      si.fsSize().catch(() => []),
      si.disksIO().catch(() => null),
      hostNetworkMonitor.collectInterfaces(),
      si.processes().catch(() => null),
      si.time(),
    ]);

    const hostPlatform = os.platform();
    const isWindows = hostPlatform === 'win32';
    const cpuInfo = staticSpecs.cpuInfo;
    const osInfo = staticSpecs.osInfo;

    // CPU Metrics (no fabricated fallback values)
    const osCpus = os.cpus() || [];
    const threadsCount = cpuInfo?.cores || osCpus.length || 1;
    const coresCount = cpuInfo?.physicalCores || threadsCount;
    const rawBrand =
      cpuInfo?.brand && cpuInfo.brand !== 'unknown'
        ? cpuInfo.brand
        : osCpus.length > 0 && osCpus[0].model && osCpus[0].model !== 'unknown'
        ? osCpus[0].model
        : `Host Processor (${coresCount} Cores)`;
    const modelName = rawBrand.replace(/\(R\)|\(TM\)/g, '').trim();
    const manufacturer = normalizeManufacturer(cpuInfo?.manufacturer || cpuInfo?.vendor, modelName);

    const rawFreqGhz =
      cpuSpeed?.avg && cpuSpeed.avg > 0
        ? cpuSpeed.avg
        : cpuInfo?.speed && cpuInfo.speed > 0
        ? cpuInfo.speed
        : osCpus.length > 0 && osCpus[0].speed > 0
        ? osCpus[0].speed / 1000
        : null;

    const maxFreqGhz =
      cpuInfo?.speedMax && cpuInfo.speedMax > 0
        ? parseFloat(cpuInfo.speedMax.toFixed(2))
        : cpuSpeed?.max && cpuSpeed.max > 0
        ? parseFloat(cpuSpeed.max.toFixed(2))
        : null;

    const currentCpuPercent =
      cpuLoad?.currentLoad != null ? parseFloat(cpuLoad.currentLoad.toFixed(1)) : 0;

    const perCoreUsage: number[] = cpuLoad?.cpus?.length
      ? cpuLoad.cpus.map((c) => parseFloat(c.load.toFixed(1)))
      : osCpus.map(() => currentCpuPercent);

    const tempC =
      cpuTemp?.main != null && cpuTemp.main > 1 && cpuTemp.main < 130
        ? parseFloat(cpuTemp.main.toFixed(1))
        : null;

    const rawLoadAvg = os.loadavg() as [number, number, number];
    const loadAverage: [number, number, number] | null = isWindows
      ? null
      : [
          parseFloat(rawLoadAvg[0].toFixed(2)),
          parseFloat(rawLoadAvg[1].toFixed(2)),
          parseFloat(rawLoadAvg[2].toFixed(2)),
        ];

    const cpu = {
      usagePercent: currentCpuPercent,
      frequencyGhz: rawFreqGhz != null ? parseFloat(rawFreqGhz.toFixed(2)) : null,
      maxFrequencyGhz: maxFreqGhz,
      temperatureC: tempC,
      coresCount,
      threadsCount,
      manufacturer,
      modelName,
      loadAverage,
      perCoreUsage,
      cache: {
        l1: formatCacheSize(cpuInfo?.cache?.l1d ? cpuInfo.cache.l1d + (cpuInfo.cache.l1i || 0) : null),
        l2: formatCacheSize(cpuInfo?.cache?.l2),
        l3: formatCacheSize(cpuInfo?.cache?.l3),
      },
      governor: cpuInfo?.governor || (isWindows ? 'Windows Power Plan' : null),
      uptimeSeconds: Math.floor(os.uptime() || timeInfo.uptime || 0),
    };

    // Memory Metrics (normalized in bytes)
    const totalMem = mem?.total || os.totalmem() || 1;
    const freeMem = mem?.free ?? os.freemem() ?? 0;
    const availableMem = mem?.available ?? freeMem;
    const usedMem = mem?.active ?? totalMem - availableMem;
    const cachedMem = mem?.cached != null ? mem.cached : mem?.buffcache != null ? mem.buffcache : null;
    const buffersMem = mem?.buffers != null ? mem.buffers : null;

    const swapTotal = mem?.swaptotal || 0;
    const swapUsed = mem?.swapused || 0;
    const swapFree = mem?.swapfree != null ? mem.swapfree : Math.max(0, swapTotal - swapUsed);
    const virtualTotal = totalMem + swapTotal;
    const virtualUsed = usedMem + swapUsed;

    const memory = {
      totalBytes: totalMem,
      usedBytes: usedMem,
      availableBytes: availableMem,
      cachedBytes: cachedMem,
      buffersBytes: buffersMem,
      freeBytes: freeMem,
      usagePercent: parseFloat(((usedMem / totalMem) * 100).toFixed(1)),
      swapTotalBytes: swapTotal,
      swapUsedBytes: swapUsed,
      swapFreeBytes: swapFree,
      swapPercent: swapTotal > 0 ? parseFloat(((swapUsed / swapTotal) * 100).toFixed(1)) : 0,
      virtualTotalBytes: virtualTotal,
      virtualUsedBytes: virtualUsed,
      virtualPercent: virtualTotal > 0 ? parseFloat(((virtualUsed / virtualTotal) * 100).toFixed(1)) : 0,
      type: staticSpecs.memType,
      speedMhz: staticSpecs.memSpeedMhz,
    };

    // GPU Metrics (no fabricated values)
    const controllers = graphics?.controllers || [];
    const gpus = controllers
      .filter((g) => g && (g.model || g.name) && !(g.model || '').includes('Basic Render'))
      .map((g, idx) => {
        const name = g.model || g.name || `Graphics Adapter ${idx}`;
        const vendor = classifyGpuVendor(g.vendor, name);
        const vramTotal =
          g.memoryTotal && g.memoryTotal > 0
            ? g.memoryTotal * 1024 * 1024
            : g.vram && g.vram > 0
            ? g.vram * 1024 * 1024
            : null;
        const vramUsed =
          g.memoryUsed != null && g.memoryUsed >= 0 ? g.memoryUsed * 1024 * 1024 : null;
        const vramPct =
          vramTotal && vramTotal > 0 && vramUsed != null
            ? parseFloat(((vramUsed / vramTotal) * 100).toFixed(1))
            : null;
        const isDiscrete =
          (vramTotal != null && vramTotal >= 512 * 1024 * 1024) ||
          vendor === 'NVIDIA' ||
          name.toLowerCase().includes('rx ') ||
          name.toLowerCase().includes('arc');

        return {
          id: `gpu-${idx}`,
          name,
          vendor,
          gpuType: isDiscrete ? 'discrete' : 'integrated',
          driverVersion: g.driverVersion || null,
          utilizationPercent:
            g.utilizationGpu != null && Number.isFinite(g.utilizationGpu)
              ? parseFloat(g.utilizationGpu.toFixed(1))
              : null,
          vramTotalBytes: vramTotal,
          vramUsedBytes: vramUsed,
          vramUsagePercent: vramPct,
          temperatureC:
            g.temperatureGpu != null && g.temperatureGpu > 0
              ? parseFloat(g.temperatureGpu.toFixed(1))
              : null,
          powerWatts:
            g.powerDraw != null && Number.isFinite(g.powerDraw)
              ? parseFloat(g.powerDraw.toFixed(1))
              : null,
          powerLimitWatts:
            g.powerLimit != null && Number.isFinite(g.powerLimit)
              ? parseFloat(g.powerLimit.toFixed(1))
              : null,
          coreClockMhz: g.clockCore && g.clockCore > 0 ? Math.round(g.clockCore) : null,
          memoryClockMhz: g.clockMemory && g.clockMemory > 0 ? Math.round(g.clockMemory) : null,
          fanSpeedPercent: g.fanSpeed != null && g.fanSpeed >= 0 ? Math.round(g.fanSpeed) : null,
          pciBusId: g.bus || null,
          computeCapability: g.metalVersion || (vendor === 'NVIDIA' ? 'CUDA' : 'OpenGL / Vulkan'),
        };
      });

    // Prioritize discrete GPUs first
    gpus.sort((a, b) => (a.gpuType === 'discrete' ? 0 : 1) - (b.gpuType === 'discrete' ? 0 : 1));

    // Disk Metrics
    const sysDrive = (process.env.SystemDrive || 'C:').toUpperCase();
    const disks = (Array.isArray(fsList) ? fsList : [])
      .filter((fs) => fs.size > 0 && fs.type !== 'squashfs' && !String(fs.mount || '').startsWith('/snap/'))
      .map((fs, idx) => {
        const total = fs.size || 0;
        const used = fs.used || 0;
        const available = fs.available ?? Math.max(0, total - used);
        const pct = fs.use != null ? fs.use : total > 0 ? (used / total) * 100 : 0;
        const mount = fs.mount || '/';
        const isSys = isWindows ? mount.toUpperCase().startsWith(sysDrive) : mount === '/';

        return {
          id: `disk-${idx}`,
          name: fs.fs || mount || `Storage Volume ${idx + 1}`,
          mountPoint: mount,
          filesystem: fs.type || 'Unknown',
          totalBytes: total,
          usedBytes: used,
          availableBytes: available,
          usagePercent: parseFloat(pct.toFixed(1)),
          readSpeedBytesSec: disksIO?.rIO_sec != null ? Math.round(disksIO.rIO_sec * 4096) : null,
          writeSpeedBytesSec: disksIO?.wIO_sec != null ? Math.round(disksIO.wIO_sec * 4096) : null,
          readOpsSec: disksIO?.rIO_sec != null ? Math.round(disksIO.rIO_sec) : null,
          writeOpsSec: disksIO?.wIO_sec != null ? Math.round(disksIO.wIO_sec) : null,
          temperatureC: null,
          isSystem: isSys,
          diskType: isSys ? 'System SSD' : 'Storage Volume',
        };
      });

    // Network Metrics (real /proc/net/dev + interface metadata, zero unspec drop-offs)
    const network = {
      downloadSpeedBytesSec: netSummary.totalDownloadSpeed,
      uploadSpeedBytesSec: netSummary.totalUploadSpeed,
      totalDownloadedBytes: netSummary.totalDownloaded,
      totalUploadedBytes: netSummary.totalUploaded,
      activeInterface: netSummary.activeInterface,
      interfaces: netSummary.interfaces,
    };

    const platform = hostPlatform === 'win32' ? 'windows' : hostPlatform === 'darwin' ? 'macos' : 'linux';
    const systemInfo = {
      osName: osInfo?.distro || os.type() || (isWindows ? 'Windows' : 'Linux'),
      osVersion: osInfo?.release || os.release() || 'Unknown',
      kernelVersion: osInfo?.kernel || os.version() || os.release() || 'Unknown',
      hostname: os.hostname() || 'localhost',
      architecture: os.arch() || 'x64',
      manufacturer: staticSpecs.manufacturer,
      model: staticSpecs.model,
      uptimeSeconds: Math.floor(os.uptime()),
      bootTime: new Date(Date.now() - os.uptime() * 1000).toLocaleString(),
      platform: platform as 'linux' | 'windows' | 'macos',
      cpuModel: cpu.modelName,
      totalMemoryGB: Math.round(totalMem / (1024 * 1024 * 1024)),
      processCount: procSummary?.all || procSummary?.list?.length || 0,
      threadCount: null,
      displayServer: isWindows
        ? 'Desktop Window Manager (DWM)'
        : process.env.WAYLAND_DISPLAY
        ? 'Wayland'
        : process.env.DISPLAY
        ? 'X11'
        : 'Headless Server',
      desktopEnvironment: isWindows
        ? 'Windows Shell'
        : process.env.XDG_CURRENT_DESKTOP || process.env.DESKTOP_SESSION || 'Console / Server',
    };

    const maxLoad = Math.max(cpu.usagePercent, memory.usagePercent);
    const overallStatus: 'healthy' | 'moderate' | 'warning' | 'critical' =
      maxLoad > 90 ? 'critical' : maxLoad > 75 ? 'warning' : maxLoad > 55 ? 'moderate' : 'healthy';

    res.json({
      cpu,
      memory,
      gpus,
      disks,
      network,
      systemInfo,
      timestamp: Date.now(),
      overallStatus,
    });
  } catch (err: any) {
    console.error('Error gathering system telemetry:', err);
    res.status(500).json({ error: err.message || 'Failed to gather system metrics' });
  }
});

// Real running processes endpoint
app.get('/api/system/processes', async (_req, res) => {
  try {
    const procData = await si.processes();
    const totalMem = os.totalmem() || 1;
    const isWindows = os.platform() === 'win32';

    const list = (procData.list || []).map((p) => {
      const memBytes = (p.memRss || p.memVsz || 0) * 1024;
      const rawMem = Number(p.mem);
      const memPct =
        !isNaN(rawMem) && isFinite(rawMem)
          ? parseFloat(rawMem.toFixed(1))
          : parseFloat(((memBytes / totalMem) * 100).toFixed(1)) || 0;
      const rawCpu = Number(p.cpu);
      const cpuPct = !isNaN(rawCpu) && isFinite(rawCpu) ? parseFloat(rawCpu.toFixed(1)) : 0;

      const name = p.name || 'process';
      const lower = name.toLowerCase();

      const isSystem = isWindows
        ? p.pid <= 4 ||
          ['system', 'registry', 'smss.exe', 'csrss.exe', 'wininit.exe', 'services.exe', 'lsass.exe', 'winlogon.exe', 'dwm.exe'].includes(lower)
        : p.pid <= 2 ||
          p.user === 'root' ||
          lower.includes('systemd') ||
          lower.includes('init') ||
          lower.includes('kworker') ||
          lower.includes('kernel');

      const isBackground = isWindows
        ? lower.includes('svchost') || lower.includes('service') || lower.includes('host') || lower.includes('agent')
        : lower.endsWith('d') ||
          lower.includes('node') ||
          lower.includes('server') ||
          lower.includes('postgres') ||
          lower.includes('redis') ||
          lower.includes('docker') ||
          lower.includes('container');

      const category: 'app' | 'background' | 'system' = isSystem
        ? 'system'
        : isBackground
        ? 'background'
        : 'app';

      const statusMap: Record<string, 'running' | 'sleeping' | 'stopped' | 'zombie' | 'unknown'> = {
        running: 'running',
        R: 'running',
        sleeping: 'sleeping',
        S: 'sleeping',
        D: 'sleeping',
        I: 'sleeping',
        stopped: 'stopped',
        T: 'stopped',
        t: 'stopped',
        zombie: 'zombie',
        Z: 'zombie',
        unknown: 'unknown',
      };

      return {
        pid: p.pid,
        ppid: p.parentPid || 0,
        name: p.name,
        command: p.command || p.params || p.name,
        executablePath: p.path || p.name,
        user: p.user || null,
        cpuPercent: cpuPct,
        memoryBytes: memBytes,
        memoryPercent: parseFloat(memPct.toFixed(1)),
        gpuPercent: null,
        vramBytes: null,
        diskReadBytesSec: 0,
        diskWriteBytesSec: 0,
        netRxBytesSec: null,
        netTxBytesSec: null,
        status: statusMap[p.state] || 'unknown',
        category,
        startTime: p.started || 'Active',
        threads: null,
        priority: p.priority ?? null,
        history: [],
      };
    });

    list.sort((a, b) => b.cpuPercent - a.cpuPercent || b.memoryBytes - a.memoryBytes);
    res.json(list);
  } catch (err: any) {
    console.error('Error fetching processes:', err);
    res.status(500).json({ error: err.message || 'Failed to list processes' });
  }
});

// Safe cross-platform process termination endpoint
app.post('/api/system/kill', async (req, res) => {
  const { pid } = req.body;
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid < 0) {
    return res.status(400).json({ success: false, message: 'Invalid or missing process PID.' });
  }

  const isWindows = os.platform() === 'win32';
  if (pid === 0 || pid === 1 || (isWindows && pid === 4) || pid === process.pid) {
    return res.status(403).json({
      success: false,
      message: `Refused to terminate protected system/monitoring PID ${pid}.`,
    });
  }

  try {
    const procData = await si.processes().catch(() => null);
    const targetProc = procData?.list?.find((p) => p.pid === pid);
    const targetName = (targetProc?.name || '').toLowerCase();
    const protectedNames = new Set([
      'init',
      'systemd',
      'kthreadd',
      'system',
      'system idle process',
      'registry',
      'smss.exe',
      'csrss.exe',
      'wininit.exe',
      'services.exe',
      'lsass.exe',
      'winlogon.exe',
    ]);

    if (protectedNames.has(targetName)) {
      return res.status(403).json({
        success: false,
        message: `Refused to terminate critical OS process "${targetProc?.name}" (PID ${pid}).`,
      });
    }

    process.kill(pid, 'SIGTERM');
    return res.json({
      success: true,
      message: `Process PID ${pid} was terminated via SIGTERM.`,
    });
  } catch (err: any) {
    const code = err?.code;
    const msg =
      code === 'EPERM' || code === 'EACCES'
        ? `Permission denied: insufficient privileges to terminate PID ${pid}.`
        : code === 'ESRCH'
        ? `Process PID ${pid} was not found.`
        : err.message;
    return res.status(code === 'EPERM' ? 403 : 500).json({
      success: false,
      message: msg,
    });
  }
});

// Ping endpoint for IPC/server latency benchmark
app.get('/api/system/ping', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

// Configurable network target latency probe (ICMP with TCP connect fallback)
app.get('/api/system/network-ping', async (req, res) => {
  const rawTarget = String(req.query.target || '1.1.1.1').trim();
  const port = Number(req.query.port || 443);

  if (!rawTarget || rawTarget.length > 253 || !/^[a-zA-Z0-9.\-:]+$/.test(rawTarget)) {
    return res.status(400).json({
      target: rawTarget,
      latencyMs: null,
      reachable: false,
      method: 'validation',
      error: 'Invalid hostname or IP target.',
      timestamp: Date.now(),
    });
  }

  const tryIcmp = (): Promise<number | null> =>
    new Promise((resolve) => {
      const isWin = os.platform() === 'win32';
      const args = isWin ? ['-n', '1', '-w', '2000', rawTarget] : ['-c', '1', '-W', '2', rawTarget];
      execFile('ping', args, { timeout: 2500 }, (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const match = stdout.match(/time[=<]\s*([\d.]+)\s*ms/i);
        if (match && match[1]) {
          return resolve(parseFloat(parseFloat(match[1]).toFixed(2)));
        }
        if (/time<1ms/i.test(stdout)) return resolve(0.5);
        resolve(null);
      });
    });

  const icmpMs = await tryIcmp();
  if (icmpMs !== null) {
    return res.json({
      target: rawTarget,
      latencyMs: icmpMs,
      reachable: true,
      method: 'ICMP',
      error: null,
      timestamp: Date.now(),
    });
  }

  // TCP connect fallback
  const probePort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 443;
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const socket = net.createConnection({ host: rawTarget, port: probePort, timeout: 2000 });
    socket.on('connect', () => {
      const rtt = parseFloat((performance.now() - start).toFixed(2));
      socket.destroy();
      res.json({
        target: rawTarget,
        latencyMs: rtt,
        reachable: true,
        method: `TCP:${probePort}`,
        error: null,
        timestamp: Date.now(),
      });
      resolve();
    });
    socket.on('timeout', () => {
      socket.destroy();
      res.json({
        target: rawTarget,
        latencyMs: null,
        reachable: false,
        method: `TCP:${probePort}`,
        error: 'Connection timed out (2000ms)',
        timestamp: Date.now(),
      });
      resolve();
    });
    socket.on('error', (err) => {
      socket.destroy();
      res.json({
        target: rawTarget,
        latencyMs: null,
        reachable: false,
        method: `TCP:${probePort}`,
        error: err.message,
        timestamp: Date.now(),
      });
      resolve();
    });
  });
});

// Network Monitor API endpoints
app.get('/api/network/interfaces', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    res.json(data.interfaces);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to collect network interfaces' });
  }
});

app.get('/api/network/overview', async (_req, res) => {
  try {
    const overview = await hostNetworkMonitor.getNetworkOverview();
    res.json(overview);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to gather network overview' });
  }
});

app.get('/api/network/processes', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectSocketsAndProcesses();
    res.json(data.processes);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to collect per-process network usage' });
  }
});

app.get('/api/network/connections', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectSocketsAndProcesses();
    res.json(data.connections);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to collect active connections' });
  }
});

app.get('/api/network/connections/stream', async (_req, res) => {
  try {
    const payload = await hostNetworkMonitor.getConnectionsStreamPayload();
    res.json(payload);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to collect connection stream' });
  }
});

app.get('/api/network/connections/listening', async (_req, res) => {
  try {
    const sockets = await hostNetworkMonitor.getListeningSockets();
    res.json(sockets);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to collect listening sockets' });
  }
});

app.get('/api/network/connections/statistics', async (_req, res) => {
  try {
    const stats = await hostNetworkMonitor.getConnectionStatistics();
    res.json(stats);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to compute connection statistics' });
  }
});

app.get('/api/network/connections/status', async (_req, res) => {
  try {
    const st = await hostNetworkMonitor.getConnectionMonitoringStatus();
    res.json(st);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect connection monitoring status' });
  }
});

app.get('/api/network/connections/history', (req, res) => {
  try {
    const period = req.query.period ? String(req.query.period) : '5m';
    const protocol = req.query.protocol ? String(req.query.protocol) : undefined;
    const eventType = req.query.eventType ? String(req.query.eventType) : undefined;
    const application = req.query.application ? String(req.query.application) : undefined;
    const remoteIp = req.query.remoteIp ? String(req.query.remoteIp) : undefined;
    const rawPort = req.query.port ? Number(req.query.port) : undefined;
    const port = rawPort && Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : undefined;

    res.json(
      hostNetworkMonitor.getConnectionHistory({
        period,
        protocol,
        eventType,
        application,
        remoteIp,
        port,
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read connection history' });
  }
});

app.get('/api/network/connections/:id', async (req, res) => {
  try {
    const connId = decodeURIComponent(req.params.id || '');
    const details = await hostNetworkMonitor.getConnectionDetails(connId);
    if (!details) {
      return res.status(404).json({ error: `Connection "${connId}" not found or expired` });
    }
    res.json(details);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read connection details' });
  }
});

app.get('/api/network/process/:pid/usage', async (req, res) => {
  const pid = Number(req.params.pid);
  if (!Number.isInteger(pid) || pid <= 0) {
    return res.status(400).json({ error: 'Invalid PID' });
  }
  try {
    const usage = await hostNetworkMonitor.getProcessUsage(pid);
    res.json(usage);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read process network usage' });
  }
});

app.get('/api/network/process/:pid', async (req, res) => {
  const pid = Number(req.params.pid);
  if (!Number.isInteger(pid) || pid <= 0) {
    return res.status(400).json({ error: 'Invalid PID' });
  }
  try {
    const details = await hostNetworkMonitor.getProcessDetails(pid);
    res.json(details);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect process network details' });
  }
});

app.get('/api/network/attribution-status', async (_req, res) => {
  try {
    await hostNetworkMonitor.collectSocketsAndProcesses();
    res.json(hostNetworkMonitor.getAttributionStatus());
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect attribution status' });
  }
});

app.get('/api/network/applications/history', async (req, res) => {
  try {
    const period = String(req.query.period || '24h');
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 15) || 15));
    await hostNetworkMonitor.collectSocketsAndProcesses();
    res.json(hostNetworkMonitor.getTopApplications(period, limit));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to query application network history' });
  }
});

app.get('/api/network/applications/process-history', async (req, res) => {
  try {
    const period = String(req.query.period || '1h');
    const pid = req.query.pid ? Number(req.query.pid) : undefined;
    const applicationKey = req.query.applicationKey ? String(req.query.applicationKey) : undefined;
    res.json(
      hostNetworkMonitor.getProcessHistory(
        period,
        pid && Number.isInteger(pid) ? pid : undefined,
        applicationKey
      )
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to query process network history' });
  }
});

app.post('/api/network/interface', (req, res) => {
  const interfaceName = String(req.body?.interfaceName || 'all');
  const active = hostNetworkMonitor.setSelectedInterface(interfaceName);
  res.json({ selectedInterface: active });
});

app.post('/api/network/virtual', (req, res) => {
  const include = Boolean(req.body?.includeVirtual ?? true);
  const enabled = hostNetworkMonitor.setIncludeVirtual(include);
  res.json({ includeVirtual: enabled });
});

app.get('/api/network/statistics', async (req, res) => {
  try {
    const iface = req.query.iface ? String(req.query.iface) : undefined;
    const stats = await hostNetworkMonitor.getNetworkStatistics(iface);
    res.json(stats);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to compute network statistics' });
  }
});

app.get('/api/network/interface/:name', async (req, res) => {
  try {
    const ifaceName = decodeURIComponent(req.params.name || '');
    const period = String(req.query.period || '5m');
    const details = await hostNetworkMonitor.getInterfaceDetails(ifaceName, period);
    if (!details) {
      return res.status(404).json({ error: `Network interface "${ifaceName}" not found` });
    }
    res.json(details);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect interface details' });
  }
});

app.get('/api/network/history', (req, res) => {
  const period = String(req.query.period || '5m');
  const iface = req.query.iface ? String(req.query.iface) : undefined;
  res.json(hostNetworkMonitor.getHistory(period, iface));
});

// Phase 4: Live Packet Monitor API endpoints (static paths MUST precede /:id)
app.get('/api/network/packets/interfaces', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    res.json(hostPacketMonitor.listInterfaces(data.interfaces));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to list packet capture interfaces' });
  }
});

app.get('/api/network/packets/permissions', (_req, res) => {
  res.json(hostPacketMonitor.getPermissions());
});

app.get('/api/network/packets/status', (_req, res) => {
  res.json(hostPacketMonitor.getStatus());
});

app.post('/api/network/packets/start', async (req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    const result = hostPacketMonitor.startCapture(req.body || {}, data.interfaces);
    if ('error' in result) {
      return res.status(400).json({ error: result.error, status: hostPacketMonitor.getStatus() });
    }
    return res.json(result.status);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to start packet capture' });
  }
});

app.post('/api/network/packets/stop', (_req, res) => {
  res.json(hostPacketMonitor.stopCapture());
});

app.post('/api/network/packets/pause', (_req, res) => {
  res.json(hostPacketMonitor.pauseDisplay());
});

app.post('/api/network/packets/resume', (_req, res) => {
  res.json(hostPacketMonitor.resumeDisplay());
});

app.post('/api/network/packets/clear', (_req, res) => {
  res.json(hostPacketMonitor.clearCapture());
});

app.get('/api/network/packets/statistics', (req, res) => {
  const range = Number(req.query.range || 60);
  res.json(hostPacketMonitor.getStatistics(Number.isFinite(range) ? range : 60));
});

app.post('/api/network/packets/filter/display', (req, res) => {
  res.json(hostPacketMonitor.applyDisplayFilter(req.body || {}));
});

app.post('/api/network/packets/filter/capture', (req, res) => {
  const expr = String(req.body?.filterExpr || '');
  res.json(hostPacketMonitor.applyCaptureFilter(expr));
});

app.get('/api/network/packets/export', (req, res) => {
  const format = String(req.query.format || 'pcap').toLowerCase() === 'pcapng' ? 'pcapng' : 'pcap';
  const exported = hostPacketMonitor.exportBuffer(format);
  if (!exported) {
    return res.status(400).json({ error: 'No captured packets are available to export.' });
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  res.setHeader('Content-Type', exported.mime);
  res.setHeader('Content-Disposition', `attachment; filename="sysmon-capture-${timestamp}.${format}"`);
  res.setHeader('X-Export-Count', String(exported.count));
  res.send(exported.buffer);
});

app.post('/api/network/packets/export', (req, res) => {
  const format = String(req.body?.format || 'pcap').toLowerCase() === 'pcapng' ? 'pcapng' : 'pcap';
  const rawPath = String(req.body?.filePath || '').trim();
  if (!rawPath) {
    return res.status(400).json({ error: 'Export filePath is required.' });
  }
  if (rawPath.includes('\0') || rawPath.split(/[\\/]/).includes('..')) {
    return res.status(400).json({ error: 'Export path must not contain null bytes or parent traversal (..).' });
  }
  const exported = hostPacketMonitor.exportBuffer(format);
  if (!exported) {
    return res.status(400).json({ error: 'No captured packets are available to export.' });
  }
  try {
    const resolved = path.resolve(rawPath);
    const parent = path.dirname(resolved);
    fs.mkdirSync(parent, { recursive: true });
    fs.writeFileSync(resolved, exported.buffer);
    res.json({
      success: true,
      format,
      filePath: resolved,
      exportedPackets: exported.count,
      fileSizeBytes: exported.buffer.length,
      message: `Exported ${exported.count} packet(s) to ${resolved}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to write capture export file.' });
  }
});

app.get('/api/network/packets', (req, res) => {
  const limit = req.query.limit ? Number(req.query.limit) : undefined;
  res.json(hostPacketMonitor.getPackets(limit && Number.isFinite(limit) ? limit : undefined));
});

app.get('/api/network/packets/:id', (req, res) => {
  const packetId = Number(req.params.id);
  if (!Number.isInteger(packetId) || packetId <= 0) {
    return res.status(400).json({ error: 'Invalid packet ID' });
  }
  const details = hostPacketMonitor.getPacketDetails(packetId);
  if (!details) {
    return res.status(404).json({ error: `Packet #${packetId} not found or evicted` });
  }
  res.json(details);
});

// Phase 5: Wi-Fi Analyzer API endpoints
app.get('/api/network/wifi/capabilities', async (_req, res) => {
  try {
    res.json(await hostWifiMonitor.getCapabilities());
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect Wi-Fi capabilities' });
  }
});

app.get('/api/network/wifi/interfaces', async (_req, res) => {
  try {
    const caps = await hostWifiMonitor.getCapabilities();
    res.json(caps.interfaces || []);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to list Wi-Fi interfaces' });
  }
});

app.post('/api/network/wifi/interface', (req, res) => {
  const iface = req.body?.interfaceName ? String(req.body.interfaceName) : null;
  hostWifiMonitor.setInterface(iface);
  res.json({ activeInterface: iface });
});

app.get('/api/network/wifi/connection', async (req, res) => {
  try {
    const iface = req.query.iface ? String(req.query.iface) : undefined;
    res.json(await hostWifiMonitor.getConnection(iface));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read current Wi-Fi connection' });
  }
});

app.get('/api/network/wifi/scan/status', (_req, res) => {
  res.json(hostWifiMonitor.getScanStatus());
});

app.post('/api/network/wifi/scan', async (req, res) => {
  try {
    const iface = req.body?.interfaceName ? String(req.body.interfaceName) : undefined;
    const forceRescan = req.body?.forceRescan !== undefined ? Boolean(req.body.forceRescan) : true;
    res.json(await hostWifiMonitor.scanNetworks(iface, forceRescan));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to scan Wi-Fi networks' });
  }
});

app.post('/api/network/wifi/scan/stop', (_req, res) => {
  res.json(hostWifiMonitor.stopScan());
});

app.post('/api/network/wifi/scan/config', (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const intervalSecs = req.body?.intervalSecs != null ? Number(req.body.intervalSecs) : undefined;
  res.json(hostWifiMonitor.setAutoScanConfig(enabled, intervalSecs));
});

app.get('/api/network/wifi/networks', (_req, res) => {
  res.json(hostWifiMonitor.getNetworks());
});

app.get('/api/network/wifi/networks/:id', (req, res) => {
  const id = decodeURIComponent(req.params.id || '');
  const details = hostWifiMonitor.getNetworkDetails(id);
  if (!details) {
    return res.status(404).json({ error: `Access point "${id}" not found in current scan results` });
  }
  res.json(details);
});

app.get('/api/network/wifi/signal', async (_req, res) => {
  try {
    const hist = await hostWifiMonitor.getSignalHistory(60);
    res.json(hist.current);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read current Wi-Fi signal' });
  }
});

app.get('/api/network/wifi/signal/history', async (req, res) => {
  try {
    const range = req.query.range ? Number(req.query.range) : 300;
    res.json(await hostWifiMonitor.getSignalHistory(Number.isFinite(range) ? range : 300));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read Wi-Fi signal history' });
  }
});

app.get('/api/network/wifi/channels', (_req, res) => {
  res.json(hostWifiMonitor.getChannelAnalysis());
});

app.get('/api/network/wifi/bands', (_req, res) => {
  res.json(hostWifiMonitor.getBandStatistics());
});

app.get('/api/network/wifi/history', (req, res) => {
  const period = req.query.period ? String(req.query.period) : '7d';
  res.json(hostWifiMonitor.getHistory(period));
});

app.post('/api/network/wifi/history/retention', (req, res) => {
  const days = Number(req.body?.days || 7);
  res.json({ retentionDays: hostWifiMonitor.setRetentionDays(Number.isFinite(days) ? days : 7) });
});

app.delete('/api/network/wifi/history', (_req, res) => {
  res.json(hostWifiMonitor.clearHistory());
});

app.get('/api/network/wifi/security/guide', (_req, res) => {
  res.json(buildSecurityGuide());
});

// Phase 6: DNS Monitor API endpoints (static routes precede parameterized /:id)
app.get('/api/network/dns/status', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    res.json(await hostDnsMonitor.getStatus(data.interfaces));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read DNS monitor status' });
  }
});

app.post('/api/network/dns/start', async (req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    const ifaceName = req.body?.interfaceName ? String(req.body.interfaceName) : null;
    const status = await hostDnsMonitor.startMonitoring(ifaceName, data.interfaces);
    res.json(status);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to start DNS monitoring' });
  }
});

app.post('/api/network/dns/stop', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    res.json(await hostDnsMonitor.stopMonitoring(data.interfaces));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to stop DNS monitoring' });
  }
});

app.get('/api/network/dns/queries', (req, res) => {
  const filter: any = {
    search: req.query.search ? String(req.query.search) : undefined,
    queryType: req.query.queryType ? String(req.query.queryType) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
    transport: req.query.transport ? String(req.query.transport) : undefined,
    dnsServer: req.query.dnsServer ? String(req.query.dnsServer) : undefined,
    clientIp: req.query.clientIp ? String(req.query.clientIp) : undefined,
    timeRange: req.query.timeRange ? String(req.query.timeRange) : undefined,
    minResponseMs: req.query.minResponseMs != null ? Number(req.query.minResponseMs) : undefined,
    maxResponseMs: req.query.maxResponseMs != null ? Number(req.query.maxResponseMs) : undefined,
    limit: req.query.limit != null ? Number(req.query.limit) : undefined,
  };
  res.json(hostDnsMonitor.getQueries(filter));
});

app.get('/api/network/dns/queries/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid DNS query ID' });
  }
  const details = hostDnsMonitor.getQueryDetails(id);
  if (!details) {
    return res.status(404).json({ error: `DNS transaction #${id} not found or evicted` });
  }
  res.json(details);
});

app.get('/api/network/dns/servers', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    res.json(await hostDnsMonitor.getServerConfiguration(data.interfaces));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect DNS servers' });
  }
});

app.get('/api/network/dns/statistics', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    res.json(await hostDnsMonitor.getStatistics(data.interfaces));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to compute DNS statistics' });
  }
});

app.get('/api/network/dns/analytics/domains', (req, res) => {
  const win = req.query.window ? String(req.query.window) : '1h';
  res.json(hostDnsMonitor.getDomainAnalytics(win));
});

app.get('/api/network/dns/analytics/domain', (req, res) => {
  const domain = String(req.query.domain || '').trim();
  if (!domain) {
    return res.status(400).json({ error: 'Missing domain query parameter.' });
  }
  res.json(hostDnsMonitor.getDomainDetails(domain));
});

app.get('/api/network/dns/performance', (req, res) => {
  const win = req.query.window ? String(req.query.window) : '15m';
  const dnsServer = req.query.dnsServer ? String(req.query.dnsServer) : undefined;
  const queryType = req.query.queryType ? String(req.query.queryType) : undefined;
  res.json(hostDnsMonitor.getPerformance(win, dnsServer, queryType));
});

app.get('/api/network/dns/history', (req, res) => {
  const period = req.query.period ? String(req.query.period) : '24h';
  const limit = req.query.limit != null ? Number(req.query.limit) : 500;
  res.json(hostDnsMonitor.getHistory(period, Number.isFinite(limit) ? limit : 500));
});

app.post('/api/network/dns/history/retention', (req, res) => {
  const days = Number(req.body?.days || 7);
  res.json({ retentionDays: hostDnsMonitor.setRetentionDays(Number.isFinite(days) ? days : 7) });
});

app.post('/api/network/dns/privacy', (req, res) => {
  const persistHistory = Boolean(req.body?.persistHistory);
  const retentionDays = Number(req.body?.retentionDays || 7);
  const maxInMemoryQueries =
    req.body?.maxInMemoryQueries != null ? Number(req.body.maxInMemoryQueries) : undefined;
  res.json(hostDnsMonitor.setPrivacyConfig(persistHistory, retentionDays, maxInMemoryQueries));
});

app.delete('/api/network/dns/history', (_req, res) => {
  res.json(hostDnsMonitor.clearHistory());
});

app.get('/api/network/dns/export', (req, res) => {
  const fmt = String(req.query.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const exported = hostDnsMonitor.exportHistoryBuffer(fmt);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  res.setHeader('Content-Type', exported.mime);
  res.setHeader('Content-Disposition', `attachment; filename="sysmon-dns-history-${ts}.${fmt}"`);
  res.setHeader('X-Export-Count', String(exported.count));
  res.send(exported.content);
});

app.post('/api/network/dns/export', (req, res) => {
  const fmt = String(req.body?.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const filePath = String(req.body?.filePath || '');
  res.json(hostDnsMonitor.exportHistoryToFile(filePath, fmt));
});

app.get('/api/network/dns/diagnostics', async (_req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    res.json(await hostDnsMonitor.getDiagnostics(data.interfaces));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read DNS diagnostics' });
  }
});

app.post('/api/network/dns/diagnostics/run', async (req, res) => {
  try {
    const data = await hostNetworkMonitor.collectInterfaces();
    const targetServer = req.body?.targetServer ? String(req.body.targetServer) : undefined;
    const testDomain = req.body?.testDomain ? String(req.body.testDomain) : undefined;
    const report = await hostDnsMonitor.runDiagnostics(targetServer, testDomain, data.interfaces);
    res.json(report);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to execute DNS diagnostics' });
  }
});

app.get('/api/network/dns/cache', async (_req, res) => {
  try {
    res.json(await hostDnsMonitor.getCacheInformation());
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to inspect OS DNS cache' });
  }
});

// Phase 7: Network Security Monitor API endpoints (static routes precede parameterized /:id)
app.get('/api/network/security/overview', async (_req, res) => {
  try {
    const input = await collectHostSecurityInput();
    const payload = hostSecurityMonitor.evaluateTick(input);
    res.json(payload.overview);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read security overview' });
  }
});

app.get('/api/network/security/status', async (_req, res) => {
  try {
    const input = await collectHostSecurityInput();
    res.json(hostSecurityMonitor.getOverview(input).status);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read security status' });
  }
});

app.get('/api/network/security/statistics', async (_req, res) => {
  try {
    const input = await collectHostSecurityInput();
    res.json(hostSecurityMonitor.getOverview(input).statistics);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read security statistics' });
  }
});

app.get('/api/network/security/alerts', (req, res) => {
  res.json(
    hostSecurityMonitor.getAlerts({
      search: req.query.search ? String(req.query.search) : undefined,
      severity: req.query.severity ? String(req.query.severity) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
      status: req.query.status ? String(req.query.status) : undefined,
      sourceModule: req.query.sourceModule ? String(req.query.sourceModule) : undefined,
      limit: req.query.limit != null ? Number(req.query.limit) : undefined,
    })
  );
});

app.get('/api/network/security/alerts/:id', (req, res) => {
  const details = hostSecurityMonitor.getAlertDetails(String(req.params.id || ''));
  if (!details) return res.status(404).json({ error: 'Security alert not found' });
  res.json(details);
});

app.post('/api/network/security/alerts/:id/status', (req, res) => {
  try {
    const status = String(req.body?.status || '');
    const reason = req.body?.reason != null ? String(req.body.reason) : null;
    res.json(hostSecurityMonitor.updateAlertStatus(String(req.params.id || ''), status, reason));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update security alert status' });
  }
});

app.post('/api/network/security/alerts/:id/notes', (req, res) => {
  try {
    const note = String(req.body?.note || '');
    res.json(hostSecurityMonitor.addAlertNote(String(req.params.id || ''), note));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to add investigation note' });
  }
});

app.get('/api/network/security/events', (req, res) => {
  res.json(
    hostSecurityMonitor.getEvents({
      search: req.query.search ? String(req.query.search) : undefined,
      severity: req.query.severity ? String(req.query.severity) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
      timeRange: req.query.timeRange ? String(req.query.timeRange) : undefined,
      limit: req.query.limit != null ? Number(req.query.limit) : undefined,
    })
  );
});

app.get('/api/network/security/rules', (_req, res) => {
  res.json(hostSecurityMonitor.getRules());
});

app.post('/api/network/security/rules', (req, res) => {
  try {
    res.json(hostSecurityMonitor.updateRule(req.body));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update security rule' });
  }
});

app.get('/api/network/security/settings', (_req, res) => {
  res.json(hostSecurityMonitor.getSettings());
});

app.post('/api/network/security/settings', (req, res) => {
  try {
    res.json(hostSecurityMonitor.updateSettings(req.body));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to save security settings' });
  }
});

app.post('/api/network/security/toggle', async (req, res) => {
  try {
    const input = await collectHostSecurityInput();
    res.json(hostSecurityMonitor.setMonitoringEnabled(Boolean(req.body?.enabled), input));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to toggle security monitoring' });
  }
});

app.get('/api/network/security/allowlist', (_req, res) => {
  res.json(hostSecurityMonitor.getAllowlist());
});

app.post('/api/network/security/allowlist', (req, res) => {
  try {
    res.status(201).json(hostSecurityMonitor.addAllowlistRule(req.body));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to add allowlist rule' });
  }
});

app.delete('/api/network/security/allowlist/:id', (req, res) => {
  const removed = hostSecurityMonitor.removeAllowlistRule(String(req.params.id || ''));
  res.json({ removed });
});

app.post('/api/network/security/allowlist/:id/toggle', (req, res) => {
  const rule = hostSecurityMonitor.toggleAllowlistRule(
    String(req.params.id || ''),
    Boolean(req.body?.enabled)
  );
  if (!rule) return res.status(404).json({ error: 'Allowlist rule not found' });
  res.json(rule);
});

app.get('/api/network/security/ports', (_req, res) => {
  res.json(hostSecurityMonitor.getListeningPortsSnapshot());
});

app.post('/api/network/security/ports/classify', (req, res) => {
  try {
    const portKey = String(req.body?.portKey || '');
    const classification = req.body?.classification;
    res.json(hostSecurityMonitor.classifyListeningPort(portKey, classification));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to classify listening port' });
  }
});

app.get('/api/network/security/endpoints', (_req, res) => {
  res.json(hostSecurityMonitor.getEndpoints());
});

app.get('/api/network/security/endpoints/:id', (req, res) => {
  const details = hostSecurityMonitor.getEndpointDetails(String(req.params.id || ''));
  if (!details) return res.status(404).json({ error: 'Monitored endpoint not found' });
  res.json(details);
});

app.get('/api/network/security/baseline', (_req, res) => {
  res.json(hostSecurityMonitor.getBaseline());
});

app.post('/api/network/security/baseline/reset', (_req, res) => {
  res.json(hostSecurityMonitor.resetBaseline());
});

app.get('/api/network/security/anomalies', (_req, res) => {
  res.json(hostSecurityMonitor.getAnomalies());
});

app.delete('/api/network/security/history', async (_req, res) => {
  try {
    const input = await collectHostSecurityInput();
    res.json(hostSecurityMonitor.clearHistory(input));
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to clear security history' });
  }
});

app.get('/api/network/security/export', (req, res) => {
  const fmt = String(req.query.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const exported = hostSecurityMonitor.exportAlertsBuffer(fmt);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  res.setHeader('Content-Type', exported.mime);
  res.setHeader('Content-Disposition', `attachment; filename="sysmon-security-alerts-${ts}.${fmt}"`);
  res.setHeader('X-Export-Count', String(exported.count));
  res.send(exported.content);
});

app.post('/api/network/security/export', (req, res) => {
  const fmt = String(req.body?.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const filePath = String(req.body?.filePath || '');
  res.json(hostSecurityMonitor.exportAlertsToFile(filePath, fmt));
});

// Phase 8: Network Speed & Quality Monitor API endpoints
app.get('/api/network/speed-test/dashboard', async (req, res) => {
  try {
    const win = req.query.window ? String(req.query.window) : '15m';
    const ctx = await collectHostQualityContext();
    res.json(
      hostSpeedTestMonitor.getDashboard(
        ctx.interfaces,
        ctx.dnsServers,
        ctx.connectionStatus,
        ctx.activeInterface,
        win
      )
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to read network quality dashboard' });
  }
});

app.post('/api/network/speed-test/start', async (req, res) => {
  try {
    const ctx = await collectHostQualityContext();
    const result = await hostSpeedTestMonitor.runSpeedTest(req.body || {}, ctx.activeInterface);
    res.json(result);
  } catch (err: any) {
    const msg = String(err?.message || 'Speed test failed');
    const statusCode = msg.toLowerCase().includes('already in progress') ? 409 : 400;
    res.status(statusCode).json({ error: msg });
  }
});

app.post('/api/network/speed-test/cancel', (_req, res) => {
  res.json(hostSpeedTestMonitor.cancelSpeedTest());
});

app.get('/api/network/speed-test/progress', (_req, res) => {
  res.json(hostSpeedTestMonitor.getProgress());
});

app.get('/api/network/speed-test/servers', async (_req, res) => {
  try {
    const ctx = await collectHostQualityContext();
    res.json(
      hostSpeedTestMonitor.getDashboard(
        ctx.interfaces,
        ctx.dnsServers,
        ctx.connectionStatus,
        ctx.activeInterface,
        '15m'
      ).servers
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to list speed test servers' });
  }
});

app.post('/api/network/speed-test/servers/refresh', async (_req, res) => {
  try {
    res.json(await hostSpeedTestMonitor.refreshServers());
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to refresh speed test servers' });
  }
});

app.post('/api/network/speed-test/servers', (req, res) => {
  try {
    res.status(201).json(hostSpeedTestMonitor.addCustomServer(req.body || {}));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to add custom speed test server' });
  }
});

app.delete('/api/network/speed-test/servers/:id', (req, res) => {
  try {
    res.json(hostSpeedTestMonitor.removeCustomServer(String(req.params.id || '')));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to delete speed test server' });
  }
});

app.post('/api/network/speed-test/servers/:id/select', (req, res) => {
  try {
    res.json(hostSpeedTestMonitor.selectServer(String(req.params.id || '')));
  } catch (err: any) {
    res.status(404).json({ error: err.message || 'Speed test server not found' });
  }
});

app.post('/api/network/speed-test/latency/measure', async (req, res) => {
  try {
    const host = String(req.body?.host || '');
    const port = req.body?.port != null ? Number(req.body.port) : null;
    const method = (req.body?.method || 'tcp') as any;
    const httpUrl = req.body?.httpUrl ? String(req.body.httpUrl) : null;
    res.json(await hostSpeedTestMonitor.measureSingleNow(host, port, method, httpUrl));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Latency measurement failed' });
  }
});

app.get('/api/network/speed-test/latency/statistics', (req, res) => {
  const win = req.query.window ? String(req.query.window) : '15m';
  const targetId = req.query.targetId ? String(req.query.targetId) : null;
  res.json(hostSpeedTestMonitor.getLatencyStatistics(win, targetId));
});

app.get('/api/network/speed-test/jitter', (req, res) => {
  const win = req.query.window ? String(req.query.window) : '15m';
  const targetId = req.query.targetId ? String(req.query.targetId) : null;
  res.json(hostSpeedTestMonitor.getJitterMetrics(win, targetId));
});

app.post('/api/network/speed-test/packet-loss/start', (req, res) => {
  try {
    res.json(hostSpeedTestMonitor.startPacketLossMonitor(req.body || {}));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to start packet loss monitor' });
  }
});

app.post('/api/network/speed-test/packet-loss/stop', (_req, res) => {
  res.json(hostSpeedTestMonitor.stopPacketLossMonitor());
});

app.get('/api/network/speed-test/packet-loss/status', (_req, res) => {
  res.json(hostSpeedTestMonitor.getPacketLossStatus());
});

app.get('/api/network/speed-test/stability', (_req, res) => {
  res.json(hostSpeedTestMonitor.getStabilityStatus());
});

app.get('/api/network/speed-test/history', (req, res) => {
  const period = req.query.period ? String(req.query.period) : '24h';
  res.json(hostSpeedTestMonitor.getHistory(period));
});

app.delete('/api/network/speed-test/history', (_req, res) => {
  res.json(hostSpeedTestMonitor.clearHistory());
});

app.get('/api/network/speed-test/settings', (_req, res) => {
  res.json(hostSpeedTestMonitor.getSettings());
});

app.post('/api/network/speed-test/settings', (req, res) => {
  try {
    res.json(hostSpeedTestMonitor.updateSettings(req.body || {}, collectHostQualityContext));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update network quality settings' });
  }
});

app.get('/api/network/speed-test/export', (req, res) => {
  const fmt = String(req.query.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const exported = hostSpeedTestMonitor.exportHistoryBuffer(fmt);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  res.setHeader('Content-Type', exported.mime);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="sysmon-speed-quality-${ts}.${fmt}"`
  );
  res.setHeader('X-Export-Count', String(exported.count));
  res.send(exported.content);
});

app.post('/api/network/speed-test/export', (req, res) => {
  const fmt = String(req.body?.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const filePath = String(req.body?.filePath || '');
  res.json(hostSpeedTestMonitor.exportHistoryToFile(filePath, fmt));
});

// Built-in local / self-hosted HTTP streaming endpoint for speed test verification
const MOCK_SPEED_CHUNK = Buffer.alloc(64 * 1024, 0x55);

app.get('/api/network/speed-test/mock-endpoint/ping', (_req, res) => {
  res.status(200).type('text/plain').send('ok');
});

app.get('/api/network/speed-test/mock-endpoint/download', (req, res) => {
  const requested = Number(req.query.bytes ?? 16 * 1024 * 1024);
  const totalBytes = Number.isFinite(requested)
    ? Math.max(0, Math.min(64 * 1024 * 1024, Math.floor(requested)))
    : 16 * 1024 * 1024;
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(totalBytes));
  if (totalBytes === 0) {
    res.end();
    return;
  }
  let sent = 0;
  let closed = false;
  req.on('close', () => {
    closed = true;
  });
  const pump = () => {
    while (!closed && sent < totalBytes) {
      const remaining = totalBytes - sent;
      const slice =
        remaining >= MOCK_SPEED_CHUNK.length
          ? MOCK_SPEED_CHUNK
          : MOCK_SPEED_CHUNK.subarray(0, remaining);
      sent += slice.length;
      const ok = res.write(slice);
      if (!ok) {
        res.once('drain', pump);
        return;
      }
    }
    if (!closed && sent >= totalBytes) {
      res.end();
    }
  };
  pump();
});

app.post('/api/network/speed-test/mock-endpoint/upload', (req, res) => {
  let bytesReceived = 0;
  req.on('data', (chunk: Buffer) => {
    bytesReceived += chunk.length;
  });
  req.on('end', () => {
    res.json({ bytesReceived });
  });
  req.on('error', (err) => {
    if (!res.headersSent) {
      res.status(400).json({ error: err.message });
    }
  });
});

// Phase 9: Network Device Discovery Express API
app.get('/api/network/devices/dashboard', async (req, res) => {
  try {
    const iface = typeof req.query.interfaceName === 'string' ? req.query.interfaceName : undefined;
    res.json(await hostDeviceDiscoveryMonitor.getDashboard(iface));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load device discovery dashboard' });
  }
});

app.get('/api/network/devices/interfaces', async (_req, res) => {
  try {
    res.json(await hostDeviceDiscoveryMonitor.getInterfaces());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to list discovery interfaces' });
  }
});

app.post('/api/network/devices/interface', (req, res) => {
  const name = String(req.body?.interfaceName || 'auto');
  res.json({ interfaceName: hostDeviceDiscoveryMonitor.setSelectedInterface(name) });
});

app.get('/api/network/devices/status', (_req, res) => {
  res.json(hostDeviceDiscoveryMonitor.getStatus());
});

app.get('/api/network/devices/permissions', (_req, res) => {
  res.json(hostDeviceDiscoveryMonitor.getPermissions());
});

app.get('/api/network/devices/statistics', (_req, res) => {
  res.json(hostDeviceDiscoveryMonitor.getStatistics());
});

app.get('/api/network/devices/unknown', (_req, res) => {
  res.json(hostDeviceDiscoveryMonitor.getUnknownDevices());
});

app.get('/api/network/devices/history', (req, res) => {
  const period = typeof req.query.period === 'string' ? req.query.period : '24h';
  const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : undefined;
  res.json(hostDeviceDiscoveryMonitor.getHistory(period, deviceId));
});

app.delete('/api/network/devices/history', (_req, res) => {
  res.json(hostDeviceDiscoveryMonitor.clearHistory());
});

app.get('/api/network/devices/settings', (_req, res) => {
  res.json(hostDeviceDiscoveryMonitor.getSettings());
});

app.put('/api/network/devices/settings', (req, res) => {
  res.json(hostDeviceDiscoveryMonitor.updateSettings(req.body || {}));
});

app.post('/api/network/devices/auto-discovery', (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const intervalSecs = req.body?.intervalSecs != null ? Number(req.body.intervalSecs) : undefined;
  res.json(hostDeviceDiscoveryMonitor.setAutoDiscovery(enabled, intervalSecs));
});

app.post('/api/network/devices/oui-import', (req, res) => {
  const filePath = String(req.body?.filePath || '');
  const result = hostDeviceDiscoveryMonitor.importOuiDatabase(filePath);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

app.get('/api/network/devices/export', (req, res) => {
  const fmt = String(req.query.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const scope = (typeof req.query.scope === 'string' ? req.query.scope : 'all') as any;
  const selectedIds =
    typeof req.query.selectedIds === 'string'
      ? req.query.selectedIds.split(',').filter(Boolean)
      : [];
  const exported = hostDeviceDiscoveryMonitor.exportBuffer(fmt, scope, selectedIds);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  res.setHeader('Content-Type', exported.mime);
  res.setHeader('Content-Disposition', `attachment; filename="sysmon-devices-${ts}.${fmt}"`);
  res.setHeader('X-Export-Count', String(exported.count));
  res.send(exported.content);
});

app.post('/api/network/devices/export', (req, res) => {
  const filePath = String(req.body?.filePath || '');
  const fmt = String(req.body?.format || 'csv').toLowerCase() === 'json' ? 'json' : 'csv';
  const scope = (req.body?.scope || 'all') as any;
  const selectedIds = Array.isArray(req.body?.selectedIds) ? req.body.selectedIds.map(String) : [];
  res.json(hostDeviceDiscoveryMonitor.exportToFile(filePath, fmt, scope, selectedIds));
});

app.post('/api/network/devices/scan/start', async (req, res) => {
  try {
    const interfaceName = req.body?.interfaceName ? String(req.body.interfaceName) : undefined;
    const method = req.body?.method || undefined;
    const tcpPorts = Array.isArray(req.body?.tcpPorts) ? req.body.tcpPorts.map(Number) : undefined;
    const dash = await hostDeviceDiscoveryMonitor.startDiscovery(interfaceName, method, tcpPorts);
    res.json(dash);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Device discovery failed' });
  }
});

app.post('/api/network/devices/scan/stop', (_req, res) => {
  res.json(hostDeviceDiscoveryMonitor.stopDiscovery());
});

app.post('/api/network/devices/refresh', async (req, res) => {
  try {
    const interfaceName = req.body?.interfaceName ? String(req.body.interfaceName) : undefined;
    const dash = await hostDeviceDiscoveryMonitor.startDiscovery(interfaceName);
    res.json(dash);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Device refresh failed' });
  }
});

app.get('/api/network/devices/list', (req, res) => {
  const rawTrust = typeof req.query.trustFilter === 'string' ? req.query.trustFilter : undefined;
  const trustFilter =
    rawTrust && ['all', 'trusted', 'unknown', 'ignored', 'favorites', 'new', 'ip_changed'].includes(rawTrust)
      ? (rawTrust as 'all' | 'trusted' | 'unknown' | 'ignored' | 'favorites' | 'new' | 'ip_changed')
      : undefined;
  const sortOrder = req.query.sortOrder === 'asc' || req.query.sortOrder === 'desc' ? req.query.sortOrder : undefined;

  res.json(
    hostDeviceDiscoveryMonitor.getDevices({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      trustFilter,
      interfaceName: typeof req.query.interfaceName === 'string' ? req.query.interfaceName : undefined,
      sortBy: (typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined) as any,
      sortOrder,
    })
  );
});

app.post('/api/network/devices/:id/probe', async (req, res) => {
  try {
    const includeTcpPorts = Boolean(req.body?.includeTcpPorts);
    const tcpPorts = Array.isArray(req.body?.tcpPorts) ? req.body.tcpPorts.map(Number) : undefined;
    res.json(await hostDeviceDiscoveryMonitor.probeSingleDevice(req.params.id, includeTcpPorts, tcpPorts));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to probe device' });
  }
});

app.patch('/api/network/devices/:id', (req, res) => {
  try {
    res.json(
      hostDeviceDiscoveryMonitor.updateDevice({
        ...(req.body || {}),
        deviceId: req.params.id,
      })
    );
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'Device not found' });
  }
});

app.get('/api/network/devices/:id', (req, res) => {
  const details = hostDeviceDiscoveryMonitor.getDeviceDetails(req.params.id);
  if (!details) return res.status(404).json({ error: 'Device not found' });
  res.json(details);
});

// Phase 10: Network Analytics & PCAP Analysis API endpoints
function parseAnalyticsFilterFromQuery(q: any) {
  const validRanges = new Set(['5m', '15m', '1h', '6h', '24h', '7d', '30d', 'custom']);
  const rawRange = q.range ? String(q.range) : '24h';
  return {
    range: (validRanges.has(rawRange) ? rawRange : '24h') as
      | '5m'
      | '15m'
      | '1h'
      | '6h'
      | '24h'
      | '7d'
      | '30d'
      | 'custom',
    startMs: q.startMs != null && q.startMs !== '' ? Number(q.startMs) : undefined,
    endMs: q.endMs != null && q.endMs !== '' ? Number(q.endMs) : undefined,
    interfaceName: q.interfaceName ? String(q.interfaceName) : undefined,
    includeVirtual: q.includeVirtual != null ? String(q.includeVirtual) !== 'false' : undefined,
    protocol: q.protocol ? String(q.protocol) : undefined,
    applicationKey: q.applicationKey ? String(q.applicationKey) : undefined,
    direction: q.direction ? (String(q.direction) as any) : undefined,
    comparePrevious: q.comparePrevious != null ? String(q.comparePrevious) !== 'false' : true,
  };
}

app.get('/api/network/analytics/overview', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getOverview(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing analytics overview' });
  }
});

app.get('/api/network/analytics/traffic', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getTraffic(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing traffic analytics' });
  }
});

app.get('/api/network/analytics/traffic/series', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getTrafficSeries(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing traffic series' });
  }
});

app.get('/api/network/analytics/protocols', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getProtocols(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing protocol analytics' });
  }
});

app.get('/api/network/analytics/applications', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getApplications(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing application analytics' });
  }
});

app.get('/api/network/analytics/endpoints', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getEndpoints(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing endpoint analytics' });
  }
});

app.get('/api/network/analytics/dns', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getDns(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing DNS analytics' });
  }
});

app.get('/api/network/analytics/devices', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getDevices(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing device analytics' });
  }
});

app.get('/api/network/analytics/wifi', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getWifi(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing Wi-Fi analytics' });
  }
});

app.get('/api/network/analytics/quality', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getQuality(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing quality analytics' });
  }
});

app.get('/api/network/analytics/conversations', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getConversations(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing network conversations' });
  }
});

app.get('/api/network/analytics/timeline', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getTimeline(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing analytics timeline' });
  }
});

app.get('/api/network/analytics/coverage', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.getCoverage(parseAnalyticsFilterFromQuery(req.query)));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed computing analytics coverage' });
  }
});

app.get('/api/network/analytics/reports', (_req, res) => {
  res.json(hostAnalyticsMonitor.listReports());
});

app.post('/api/network/analytics/reports', async (req, res) => {
  try {
    res.json(await hostAnalyticsMonitor.generateReport(req.body || { format: 'markdown' }));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed generating analytics report' });
  }
});

app.post('/api/network/analytics/export', async (req, res) => {
  try {
    const section = String(req.body?.section || 'overview');
    const format = String(req.body?.format || 'json').toLowerCase() as 'json' | 'csv' | 'markdown';
    const filePath = req.body?.filePath ? String(req.body.filePath) : undefined;
    const filter = req.body?.filter;
    res.json(await hostAnalyticsMonitor.exportSection(section, format, filePath, filter));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed exporting analytics section' });
  }
});

app.get('/api/network/analytics/settings', (_req, res) => {
  res.json(hostAnalyticsMonitor.getSettings());
});

app.put('/api/network/analytics/settings', (req, res) => {
  res.json(hostAnalyticsMonitor.updateSettings(req.body || {}));
});

app.get('/api/network/analytics/filters', (req, res) => {
  res.json(hostAnalyticsMonitor.listSavedFilters(req.query.scope ? String(req.query.scope) : undefined));
});

app.post('/api/network/analytics/filters', (req, res) => {
  const name = String(req.body?.name || 'Saved Filter');
  const scope = String(req.body?.scope || 'pcap') as 'analytics' | 'pcap';
  const description = String(req.body?.description || '');
  const filter = req.body?.filter || {};
  res.status(201).json(hostAnalyticsMonitor.saveFilter(name, scope, description, filter));
});

app.delete('/api/network/analytics/filters/:id', (req, res) => {
  res.json({ removed: hostAnalyticsMonitor.deleteSavedFilter(String(req.params.id || '')) });
});

app.delete('/api/network/analytics/history', (_req, res) => {
  hostAnalyticsMonitor.clearHistory();
  res.json({ cleared: true });
});

// Phase 10: Offline PCAP/PCAPNG Analyzer API endpoints
app.post('/api/network/pcap/open', (req, res) => {
  try {
    const filePath = String(req.body?.filePath || '');
    const s = hostAnalyticsMonitor.getSettings();
    const meta = hostPcapAnalyzer.loadFile(
      filePath,
      s.pcapMaxFileSizeMb,
      s.pcapMaxPackets,
      s.pcapMaxMemoryMb
    );
    hostAnalyticsMonitor.recordPcapMetadata(meta);
    res.json(meta);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed opening PCAP file' });
  }
});

app.post(
  '/api/network/pcap/upload',
  express.raw({ type: 'application/octet-stream', limit: '260mb' }),
  (req, res) => {
    try {
      const s = hostAnalyticsMonitor.getSettings();
      let fileName = 'uploaded-capture.pcap';
      let buf: Buffer;
      if (Buffer.isBuffer(req.body)) {
        buf = req.body;
        const headerName = req.headers['x-file-name'];
        if (typeof headerName === 'string' && headerName.trim()) {
          fileName = path.basename(decodeURIComponent(headerName.trim()));
        }
      } else if (req.body && typeof req.body.dataBase64 === 'string') {
        fileName = path.basename(String(req.body.fileName || 'uploaded-capture.pcap'));
        buf = Buffer.from(req.body.dataBase64, 'base64');
      } else {
        return res.status(400).json({ error: 'Expected raw octet-stream body or { fileName, dataBase64 } payload.' });
      }
      const limitBytes = Math.max(1, s.pcapMaxFileSizeMb) * 1024 * 1024;
      if (buf.length > limitBytes) {
        return res.status(400).json({ error: `Uploaded buffer exceeds configured ${s.pcapMaxFileSizeMb} MB limit.` });
      }
      const meta = hostPcapAnalyzer.loadFromBuffer(
        fileName,
        `browser-upload://${fileName}`,
        buf,
        s.pcapMaxPackets,
        s.pcapMaxMemoryMb
      );
      hostAnalyticsMonitor.recordPcapMetadata(meta);
      res.json(meta);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed parsing uploaded PCAP capture' });
    }
  }
);

app.post('/api/network/pcap/cancel', (_req, res) => {
  hostPcapAnalyzer.requestCancel();
  res.json({ cancelled: true });
});

app.get('/api/network/pcap/status', (req, res) => {
  res.json(hostPcapAnalyzer.getStatus(req.query.captureId ? String(req.query.captureId) : undefined));
});

app.get('/api/network/pcap/metadata', (req, res) => {
  const meta = hostPcapAnalyzer.getMetadata(req.query.captureId ? String(req.query.captureId) : undefined);
  if (!meta) return res.status(404).json({ error: 'No active PCAP metadata found' });
  res.json(meta);
});

app.get('/api/network/pcap/recent', (_req, res) => {
  res.json(hostAnalyticsMonitor.getRecentPcaps());
});

app.post('/api/network/pcap/filter/validate', (req, res) => {
  const captureId = req.body?.captureId ? String(req.body.captureId) : undefined;
  const filter = req.body?.filter || {};
  res.json(hostPcapAnalyzer.validateFilter(captureId, filter));
});

app.post('/api/network/pcap/packets', (req, res) => {
  try {
    const captureId = req.body?.captureId ? String(req.body.captureId) : undefined;
    const filter = req.body?.filter || undefined;
    const offset = Number(req.body?.offset ?? 0) || 0;
    const limit = Number(req.body?.limit ?? 200) || 200;
    const sortBy = req.body?.sortBy ? String(req.body.sortBy) : 'id';
    const sortOrder = String(req.body?.sortOrder || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';
    res.json(hostPcapAnalyzer.getPackets(captureId, filter, offset, limit, sortBy, sortOrder));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed querying PCAP packets' });
  }
});

app.get('/api/network/pcap/packets/:id', (req, res) => {
  try {
    const packetId = Number(req.params.id);
    if (!Number.isInteger(packetId) || packetId <= 0) {
      return res.status(400).json({ error: 'Invalid packet ID' });
    }
    const captureId = req.query.captureId ? String(req.query.captureId) : undefined;
    res.json(hostPcapAnalyzer.getPacketDetails(captureId, packetId));
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'PCAP packet not found' });
  }
});

app.get('/api/network/pcap/conversations', (req, res) => {
  try {
    const captureId = req.query.captureId ? String(req.query.captureId) : undefined;
    res.json(hostPcapAnalyzer.getConversations(captureId));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed reading PCAP conversations' });
  }
});

app.post('/api/network/pcap/statistics', (req, res) => {
  try {
    const captureId = req.body?.captureId ? String(req.body.captureId) : undefined;
    const filter = req.body?.filter || undefined;
    res.json(hostPcapAnalyzer.getStatistics(captureId, filter));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed computing PCAP statistics' });
  }
});

app.post('/api/network/pcap/export', (req, res) => {
  try {
    const options = req.body?.options || req.body || {};
    const filter = req.body?.filter || undefined;
    if (options.filePath && String(options.filePath).trim() !== '') {
      const result = hostPcapAnalyzer.exportToFile(options, filter);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.json(result);
    }
    const exported = hostPcapAnalyzer.exportSubsetBuffer(options, filter);
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    res.setHeader('Content-Type', exported.mime);
    res.setHeader('Content-Disposition', `attachment; filename="sysmon-pcap-export-${ts}.${exported.ext}"`);
    res.setHeader('X-Export-Count', String(exported.count));
    res.send(exported.buffer);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed exporting PCAP subset' });
  }
});

app.delete('/api/network/pcap/capture', (req, res) => {
  hostPcapAnalyzer.closeCapture(req.query.captureId ? String(req.query.captureId) : undefined);
  res.json({ closed: true });
});

// Desktop Experience Host API endpoints (Web / Preview mode)
const DESKTOP_CONFIG_FILE = path.join(os.tmpdir(), 'sysmon-pro-desktop-config.json');

const DEFAULT_DESKTOP_CONFIG = {
  widget: {
    enabled: false,
    visible: false,
    x: 36,
    y: 48,
    width: 310,
    height: 360,
    opacity: 0.86,
    alwaysOnTop: true,
    clickThrough: false,
    showBorder: true,
    backgroundBlur: true,
    layoutMode: 'detailed',
    sizePreset: 'medium',
    showPinnedSection: true,
    metrics: [
      'cpu_usage',
      'cpu_temp',
      'gpu_usage',
      'gpu_temp',
      'ram_usage',
      'vram_usage',
      'net_down',
      'net_up',
      'battery',
      'fps',
    ],
  },
  overlay: {
    enabled: false,
    visible: false,
    x: 24,
    y: 24,
    width: 420,
    height: 76,
    opacity: 0.8,
    alwaysOnTop: true,
    clickThrough: true,
    showBorder: true,
    backgroundBlur: true,
    positionPreset: 'top-right',
    metrics: ['cpu_usage', 'cpu_temp', 'gpu_usage', 'gpu_temp', 'ram_usage', 'net_down', 'net_up'],
  },
  tray: {
    enabled: true,
    minimizeToTrayOnClose: true,
    showTooltipMetrics: true,
    startMinimized: false,
  },
  background: {
    enabled: true,
    intervalMs: 1000,
    pauseWhenAllHidden: false,
  },
  startup: {
    launchAtLogin: false,
    startMinimized: false,
    startFloatingWidget: false,
    startBackgroundMonitoring: true,
    restoreWidgetPosition: true,
    manualGamingModeOnly: false,
  },
  appearance: {
    theme: 'dark',
    accentColor: '#3B82F6',
    widgetOpacity: 0.86,
    widgetBorder: true,
    cornerRadius: 10,
    fontSize: 'md',
    density: 'comfortable',
    backgroundBlur: true,
    metricColors: {
      cpu: '#3B82F6',
      gpu: '#06B6D4',
      memory: '#10B981',
      network: '#EC4899',
      battery: '#F59E0B',
      fps: '#22C55E',
    },
  },
  shortcuts: {
    toggleDashboard: 'Ctrl+Shift+M',
    toggleWidget: 'Ctrl+Shift+W',
    toggleGamingMode: 'Ctrl+Shift+G',
    toggleOverlay: 'Ctrl+Shift+O',
    toggleClickThrough: 'Ctrl+Shift+L',
  },
  gaming: {
    enabled: false,
    autoDetect: true,
    positionPreset: 'top-left',
    x: 20,
    y: 20,
    width: 280,
    height: 220,
    opacity: 0.78,
    compactMode: false,
    textSize: 'md',
    refreshIntervalMs: 1000,
    alwaysOnTop: true,
    clickThrough: true,
    metrics: [
      'fps',
      'cpu_usage',
      'cpu_temp',
      'gpu_usage',
      'gpu_temp',
      'ram_usage',
      'vram_usage',
      'gpu_power',
      'net_latency',
    ],
    latencyTarget: '1.1.1.1',
    exclusions: [],
    customGames: [],
    perGameOverrides: {},
  },
  pinnedMetrics: [
    {
      id: 'pin-cpu-temp',
      metric: 'cpu_temp',
      label: 'CPU Temp',
      displayFormat: 'absolute',
      warningThreshold: 75,
      criticalThreshold: 90,
      compact: true,
    },
    {
      id: 'pin-gpu-temp',
      metric: 'gpu_temp',
      label: 'GPU Temp',
      displayFormat: 'absolute',
      warningThreshold: 78,
      criticalThreshold: 88,
      compact: true,
    },
    {
      id: 'pin-ram',
      metric: 'ram_usage',
      label: 'RAM',
      displayFormat: 'combined',
      warningThreshold: 80,
      criticalThreshold: 92,
      compact: true,
    },
    {
      id: 'pin-net-dl',
      metric: 'net_down',
      label: 'Net Down',
      displayFormat: 'absolute',
      warningThreshold: null,
      criticalThreshold: null,
      compact: true,
    },
  ],
};

function readHostDesktopConfig() {
  try {
    if (fs.existsSync(DESKTOP_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DESKTOP_CONFIG_FILE, 'utf-8'));
      return { ...DEFAULT_DESKTOP_CONFIG, ...parsed };
    }
  } catch {
    // fallback
  }
  return structuredClone(DEFAULT_DESKTOP_CONFIG);
}

function writeHostDesktopConfig(cfg: any) {
  try {
    fs.writeFileSync(DESKTOP_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
  } catch {
    // ignore
  }
}

function getHostDesktopCapabilities() {
  const isWin = os.platform() === 'win32';
  const isWayland = !isWin && Boolean(process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === 'wayland');
  const isX11 = !isWin && !isWayland && Boolean(process.env.DISPLAY);
  return {
    platform: isWin ? 'windows' : os.platform() === 'darwin' ? 'macos' : 'linux',
    displayServer: isWin ? 'Desktop Window Manager (DWM)' : isWayland ? 'Wayland' : isX11 ? 'X11' : 'Browser Preview',
    desktopEnvironment: isWin
      ? 'Windows Shell'
      : process.env.XDG_CURRENT_DESKTOP || process.env.DESKTOP_SESSION || 'Web Runtime',
    transparencySupported: true,
    blurSupported: isWin,
    clickThroughSupported: false,
    alwaysOnTopSupported: false,
    positioningSupported: false,
    globalShortcutsSupported: false,
    traySupported: false,
    limitations: [
      'Running in Browser / Express preview mode. Native desktop floating windows, system tray, always-on-top, and global OS hotkeys run inside the Tauri v2 desktop binary.',
    ],
  };
}

app.get('/api/desktop/config', (_req, res) => {
  res.json(readHostDesktopConfig());
});

app.post('/api/desktop/config', (req, res) => {
  const current = readHostDesktopConfig();
  const next = { ...current, ...(req.body || {}) };
  writeHostDesktopConfig(next);
  res.json(next);
});

app.get('/api/desktop/battery', async (_req, res) => {
  try {
    const bat = await si.battery();
    if (!bat || !bat.hasBattery) {
      return res.json(null);
    }
    res.json({
      percent: Number((bat.percent ?? 0).toFixed(1)),
      isCharging: Boolean(bat.isCharging),
      acOnline: Boolean(bat.acConnected || bat.isCharging),
      state: bat.isCharging ? 'Charging' : bat.acConnected ? 'AC Power' : 'Discharging',
      timeRemainingSecs: bat.timeRemaining && bat.timeRemaining > 0 ? Math.round(bat.timeRemaining * 60) : null,
      powerWatts: null,
    });
  } catch {
    res.json(null);
  }
});

app.get('/api/desktop/telemetry', async (_req, res) => {
  try {
    const cfg = readHostDesktopConfig();
    const [bat, procData] = await Promise.all([
      si.battery().catch(() => null),
      si.processes().catch(() => null),
    ]);

    const battery =
      bat && bat.hasBattery
        ? {
            percent: Number((bat.percent ?? 0).toFixed(1)),
            isCharging: Boolean(bat.isCharging),
            acOnline: Boolean(bat.acConnected || bat.isCharging),
            state: bat.isCharging ? 'Charging' : bat.acConnected ? 'AC Power' : 'Discharging',
            timeRemainingSecs:
              bat.timeRemaining && bat.timeRemaining > 0 ? Math.round(bat.timeRemaining * 60) : null,
            powerWatts: null,
          }
        : null;

    const exclusions = new Set((cfg.gaming?.exclusions || []).map((x: string) => x.toLowerCase()));
    const customGames = (cfg.gaming?.customGames || []).map((x: string) => x.toLowerCase());
    const detectedGames: any[] = [];

    for (const p of procData?.list || []) {
      const name = String(p.name || '');
      const cmd = String(p.command || p.path || '');
      const lower = `${name} ${cmd}`.toLowerCase();
      const matchedCustom = customGames.some((g: string) => g && lower.includes(g));
      const matchedStore =
        lower.includes('steamapps/common') ||
        lower.includes('proton') ||
        lower.includes('lutris') ||
        lower.includes('epic games') ||
        lower.includes('gog games');

      if (matchedCustom || matchedStore) {
        const isExcluded = exclusions.has(name.toLowerCase());
        detectedGames.push({
          pid: p.pid,
          name,
          executablePath: p.path || name,
          detectionSource: matchedCustom ? 'Custom Game List' : 'Game Launcher / Storefront',
          isExcluded,
          mangohudActive: false,
        });
      }
    }

    const activeGame = detectedGames.find((g) => !g.isExcluded) || null;
    const isWin = os.platform() === 'win32';

    res.json({
      battery,
      fps: {
        fps: null,
        frameTimeMs: null,
        source: 'Unavailable',
        activeGamePid: activeGame?.pid ?? null,
        activeGameName: activeGame?.name ?? null,
        available: false,
        requiredIntegration: isWin
          ? 'Requires RivaTuner Statistics Server (RTSS) in the native Tauri desktop app for live FPS.'
          : 'Requires MangoHud with logging enabled in the native Tauri desktop app for live FPS.',
      },
      gaming: {
        active: Boolean(cfg.gaming?.enabled || (cfg.gaming?.autoDetect && activeGame)),
        autoActivated: Boolean(!cfg.gaming?.enabled && cfg.gaming?.autoDetect && activeGame),
        detectedGames: detectedGames.slice(0, 12),
        activeGame,
      },
      config: cfg,
      capabilities: getHostDesktopCapabilities(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to gather desktop telemetry' });
  }
});

app.get('/api/desktop/startup', (_req, res) => {
  res.json({
    enabled: false,
    mechanism: 'Native Tauri Desktop Only',
    entryPath: '',
    note: 'System login autostart is configured via the native Tauri desktop application.',
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SysMon full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

const analyticsSnapshotTimer = setInterval(() => {
  void hostAnalyticsMonitor.maybeRecordSnapshot().catch(() => {});
}, 15_000);

const shutdownPacketCapture = () => {
  clearInterval(analyticsSnapshotTimer);
  hostPcapAnalyzer.requestCancel();
  hostAnalyticsMonitor.flush();
  hostDeviceDiscoveryMonitor.stopAll();
  hostSpeedTestMonitor.stopAll();
  hostSecurityMonitor.flushToDisk(true);
  void hostDnsMonitor.stopMonitoring([]);
  hostPacketMonitor.stopCapture();
};

process.on('exit', shutdownPacketCapture);
process.on('SIGINT', () => {
  shutdownPacketCapture();
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdownPacketCapture();
  process.exit(0);
});

startServer();
