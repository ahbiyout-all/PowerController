import fs from 'fs';
import os from 'os';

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
  let cachedWanOnline = false;
  let cachedWanLatency = 0;
  let lastWanCheckAt = 0;

  function getCpuUsage(): number {
    const current = getCpuTimes();
    const idleDiff = current.idle - lastCpuTimes.idle;
    const totalDiff = current.total - lastCpuTimes.total;
    lastCpuTimes = current;
    if (totalDiff === 0) return 0;
    return Math.min(100, Math.max(0, Math.round((1 - idleDiff / totalDiff) * 100)));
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

    const battery = readLinuxBattery();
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
    };
  };
}
