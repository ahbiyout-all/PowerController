import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface BatterySnapshot {
  level: number;
  charging: boolean;
  statusText: string;
}

export interface SystemStatusSnapshot {
  cpu: number;
  memory: { total: number; free: number; used: number; pct: number };
  disk: { total: number; free: number; used: number; pct: number };
  network: { online: boolean; latency: number };
  battery: BatterySnapshot | null;
  powerSource: string;
  uptime: number;
  platform: NodeJS.Platform;
  activeProcesses: string[];
  netIoKBps?: number;
  diskIoKBps?: number;
}

function getCpuTimes() {
  const cpus = os.cpus();
  let user = 0;
  let nice = 0;
  let sys = 0;
  let idle = 0;
  let irq = 0;
  for (const cpu of cpus) {
    user += cpu.times.user;
    nice += cpu.times.nice;
    sys += cpu.times.sys;
    idle += cpu.times.idle;
    irq += cpu.times.irq;
  }
  return { idle, total: user + nice + sys + idle + irq };
}

export function createSystemStatusCollector() {
  let lastCpuTimes = getCpuTimes();
  let lastCpuSampleAt = 0;
  let cachedCpuPct = 0;
  let cachedWanOnline = false;
  let cachedWanLatency = 0;
  let lastWanCheckAt = 0;
  let cachedProcesses: string[] = [];
  let lastProcessCheckAt = 0;
  let lastNetBytes: number | null = null;
  let lastNetSampleAt = 0;
  let cachedNetKBps: number | undefined;
  let lastDiskBytes: number | null = null;
  let lastDiskSampleAt = 0;
  let cachedDiskKBps: number | undefined;

  function readLinuxNetBytes(): number | null {
    try {
      if (process.platform !== 'linux' || !fs.existsSync('/proc/net/dev')) return null;
      const lines = fs.readFileSync('/proc/net/dev', 'utf8').split(/\r?\n/);
      let total = 0;
      let parsedAny = false;
      for (let i = 2; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const colon = line.indexOf(':');
        if (colon <= 0) continue;
        const iface = line.slice(0, colon).trim();
        if (iface === 'lo') continue;
        const cols = line.slice(colon + 1).trim().split(/\s+/);
        if (cols.length < 10) continue;
        const rx = Number(cols[0]);
        const tx = Number(cols[8]);
        if (Number.isFinite(rx) && rx >= 0 && Number.isFinite(tx) && tx >= 0) {
          total += rx + tx;
          parsedAny = true;
        }
      }
      return parsedAny ? total : null;
    } catch {
      return null;
    }
  }

  function readLinuxDiskBytes(): number | null {
    try {
      if (process.platform !== 'linux' || !fs.existsSync('/proc/diskstats')) return null;
      const lines = fs.readFileSync('/proc/diskstats', 'utf8').split(/\r?\n/);
      let totalSectors = 0;
      let parsedAny = false;
      const isWholeDisk = (name: string) =>
        /^sd[a-z]+$/.test(name) ||
        /^hd[a-z]+$/.test(name) ||
        /^vd[a-z]+$/.test(name) ||
        /^xvd[a-z]+$/.test(name) ||
        /^nvme\d+n\d+$/.test(name) ||
        /^mmcblk\d+$/.test(name);
      for (const raw of lines) {
        const cols = raw.trim().split(/\s+/);
        if (cols.length < 14) continue;
        const dev = cols[2];
        if (!isWholeDisk(dev)) continue;
        const readSectors = Number(cols[5]);
        const writeSectors = Number(cols[9]);
        if (Number.isFinite(readSectors) && readSectors >= 0 && Number.isFinite(writeSectors) && writeSectors >= 0) {
          totalSectors += readSectors + writeSectors;
          parsedAny = true;
        }
      }
      return parsedAny ? totalSectors * 512 : null;
    } catch {
      return null;
    }
  }

  function sampleNetIoKBps(): number | undefined {
    const curBytes = readLinuxNetBytes();
    if (curBytes === null) return undefined;
    const now = Date.now();
    if (lastNetBytes !== null && now - lastNetSampleAt >= 200) {
      const dtSec = (now - lastNetSampleAt) / 1000;
      const delta = curBytes >= lastNetBytes ? curBytes - lastNetBytes : 0;
      cachedNetKBps = Math.max(0, Math.round((delta / 1024 / dtSec) * 10) / 10);
      lastNetBytes = curBytes;
      lastNetSampleAt = now;
    } else if (lastNetBytes === null) {
      lastNetBytes = curBytes;
      lastNetSampleAt = now;
      cachedNetKBps = 0;
    }
    return cachedNetKBps;
  }

  function sampleDiskIoKBps(): number | undefined {
    const curBytes = readLinuxDiskBytes();
    if (curBytes === null) return undefined;
    const now = Date.now();
    if (lastDiskBytes !== null && now - lastDiskSampleAt >= 200) {
      const dtSec = (now - lastDiskSampleAt) / 1000;
      const delta = curBytes >= lastDiskBytes ? curBytes - lastDiskBytes : 0;
      cachedDiskKBps = Math.max(0, Math.round((delta / 1024 / dtSec) * 10) / 10);
      lastDiskBytes = curBytes;
      lastDiskSampleAt = now;
    } else if (lastDiskBytes === null) {
      lastDiskBytes = curBytes;
      lastDiskSampleAt = now;
      cachedDiskKBps = 0;
    }
    return cachedDiskKBps;
  }

  async function collectActiveProcesses(): Promise<string[]> {
    const now = Date.now();
    if (now - lastProcessCheckAt < 5000 && cachedProcesses.length > 0) {
      return cachedProcesses;
    }
    lastProcessCheckAt = now;
    try {
      const seen = new Map<string, string>();
      const pushName = (raw: string) => {
        const clean = raw.replace(/[\r\n\t]/g, '').trim();
        if (!clean || clean.length > 64) return;
        const key = clean.toLowerCase();
        if (!seen.has(key)) seen.set(key, clean);
      };

      if (process.platform === 'win32') {
        const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], {
          timeout: 1200,
          windowsHide: true,
        });
        for (const line of stdout.split(/\r?\n/)) {
          const match = /^"([^"]+)"/.exec(line.trim());
          if (match?.[1]) pushName(match[1]);
        }
      } else {
        const { stdout } = await execFileAsync('ps', ['-eo', 'comm='], {
          timeout: 1200,
        });
        for (const line of stdout.split(/\r?\n/)) {
          const base = line.trim().split('/').pop() ?? '';
          if (base) pushName(base);
        }
      }
      cachedProcesses = Array.from(seen.values())
        .sort((a, b) => a.localeCompare(b))
        .slice(0, 512);
    } catch {
      // Retain last valid process list if OS probe temporarily fails
    }
    return cachedProcesses;
  }

  function getCpuUsage(): number {
    const now = Date.now();
    if (lastCpuSampleAt > 0 && now - lastCpuSampleAt < 1000) {
      return cachedCpuPct;
    }
    const current = getCpuTimes();
    const idleDiff = current.idle - lastCpuTimes.idle;
    const totalDiff = current.total - lastCpuTimes.total;
    lastCpuTimes = current;
    lastCpuSampleAt = now;
    if (totalDiff === 0) return cachedCpuPct;
    cachedCpuPct = Math.min(100, Math.max(0, Math.round((1 - idleDiff / totalDiff) * 100)));
    return cachedCpuPct;
  }

  function readLinuxBattery(): BatterySnapshot | null {
    try {
      if (process.platform !== 'linux') return null;
      for (const batName of ['BAT0', 'BAT1', 'BATT', 'BATC']) {
        const capFile = `/sys/class/power_supply/${batName}/capacity`;
        if (fs.existsSync(capFile)) {
          const cap = Number.parseInt(fs.readFileSync(capFile, 'utf8').trim(), 10);
          const statusFile = `/sys/class/power_supply/${batName}/status`;
          const statusText = fs.existsSync(statusFile)
            ? fs.readFileSync(statusFile, 'utf8').trim() || 'Present'
            : 'Present';
          if (Number.isFinite(cap) && cap >= 0 && cap <= 100) {
            const low = statusText.toLowerCase();
            return {
              level: cap,
              charging: low === 'charging' || low === 'full',
              statusText,
            };
          }
          break;
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  return async function collectSystemStatus(hasLanNic: boolean): Promise<SystemStatusSnapshot> {
    const cpu = getCpuUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const memoryPct = Math.round((usedMem / totalMem) * 100);

    let diskPct = 0;
    let diskTotal = 0;
    let diskFree = 0;
    let diskUsed = 0;
    try {
      if (fs.statfsSync) {
        const stats = fs.statfsSync('.');
        diskTotal = stats.bsize * stats.blocks;
        diskFree = stats.bsize * stats.bfree;
        diskUsed = diskTotal - diskFree;
        diskPct = diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 100) : 0;
      }
    } catch {
      // Graceful fallback if statfs unsupported
    }

    const nowMs = Date.now();
    if (nowMs - lastWanCheckAt > 15000) {
      lastWanCheckAt = nowMs;
      try {
        const start = Date.now();
        await fetch('https://www.google.com', { method: 'HEAD', signal: AbortSignal.timeout(600) });
        cachedWanOnline = true;
        cachedWanLatency = Math.max(1, Date.now() - start);
      } catch {
        cachedWanOnline = false;
        cachedWanLatency = 0;
      }
    }

    const netIoKBps = sampleNetIoKBps();
    const diskIoKBps = sampleDiskIoKBps();
    const [battery, activeProcesses] = await Promise.all([
      Promise.resolve(readLinuxBattery()),
      collectActiveProcesses(),
    ]);
    return {
      cpu,
      memory: { total: totalMem, free: freeMem, used: usedMem, pct: memoryPct },
      disk: { total: diskTotal, free: diskFree, used: diskUsed, pct: diskPct },
      network: {
        online: cachedWanOnline || hasLanNic,
        latency: cachedWanOnline ? cachedWanLatency : 0,
      },
      battery,
      powerSource: battery ? battery.statusText : 'AC Power (No Battery)',
      uptime: os.uptime(),
      platform: os.platform(),
      activeProcesses,
      ...(netIoKBps !== undefined ? { netIoKBps } : {}),
      ...(diskIoKBps !== undefined ? { diskIoKBps } : {}),
    };
  };
}
