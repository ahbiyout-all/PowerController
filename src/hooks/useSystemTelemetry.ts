import { useEffect, useState } from 'react';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';

export interface SystemTelemetrySnapshot {
  cpu: number;
  memory: { total: number; free: number; used: number; pct: number };
  disk: { total: number; free: number; used: number; pct: number };
  network: { online: boolean; latency: number };
  battery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
  uptime: number;
  platform: string;
  activeProcesses?: string[];
  netIoKBps?: number;
  diskIoKBps?: number;
}

export function useSystemTelemetry(pollIntervalMs: number = 3000): SystemTelemetrySnapshot | null {
  const [systemStatus, setSystemStatus] = useState<SystemTelemetrySnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    let batteryManager: any = null;
    let serverConfirmsNoBattery = false;

    const syncBatteryState = (bm: any) => {
      if (cancelled || serverConfirmsNoBattery) return;
      const lvl = Math.round((bm.level ?? 1) * 100);
      const chg = Boolean(bm.charging);
      setSystemStatus(prev => {
        if (!prev) return null;
        return {
          ...prev,
          battery: {
            level: lvl,
            charging: chg,
            statusText: chg ? 'Charging' : 'Discharging',
          },
        };
      });
    };

    const onBatteryEvent = () => {
      if (batteryManager) syncBatteryState(batteryManager);
    };

    // Only use Chromium Battery API in non-native web previews (Win32 native uses GetSystemPowerStatus)
    if (!isCppWebView2Runtime() && typeof navigator !== 'undefined' && 'getBattery' in navigator) {
      (navigator as any)
        .getBattery()
        .then((bm: any) => {
          if (cancelled) return;
          batteryManager = bm;
          syncBatteryState(bm);
          bm.addEventListener('levelchange', onBatteryEvent);
          bm.addEventListener('chargingchange', onBatteryEvent);
        })
        .catch(() => {});
    }

    const fetchStatus = async () => {
      if (isCppWebView2Runtime()) {
        const res = await invokeCppHostRpc<{
          id: string;
          ok: boolean;
          cpu_pct?: number;
          mem_total?: number;
          mem_free?: number;
          mem_used?: number;
          mem_pct?: number;
          disk_total?: number;
          disk_free?: number;
          disk_used?: number;
          disk_pct?: number;
          network_online?: boolean;
          uptime_sec?: number;
          platform?: string;
          has_battery?: boolean;
          battery_level?: number;
          battery_charging?: boolean;
          battery_status?: string;
          active_processes?: string[];
          net_io_kbps?: number;
          disk_io_kbps?: number;
        }>('get_system_telemetry', {}, 2000);
        if (cancelled) return;
        if (res?.ok) {
          const hasBattery =
            Boolean(res.has_battery) &&
            typeof res.battery_level === 'number' &&
            res.battery_level >= 0;
          setSystemStatus({
            cpu: typeof res.cpu_pct === 'number' ? res.cpu_pct : 0,
            memory: {
              total: res.mem_total ?? 0,
              free: res.mem_free ?? 0,
              used: res.mem_used ?? 0,
              pct: res.mem_pct ?? 0,
            },
            disk: {
              total: res.disk_total ?? 0,
              free: res.disk_free ?? 0,
              used: res.disk_used ?? 0,
              pct: res.disk_pct ?? 0,
            },
            network: {
              online: Boolean(res.network_online),
              latency: 0,
            },
            battery: hasBattery
              ? {
                  level: res.battery_level!,
                  charging: Boolean(res.battery_charging),
                  statusText: res.battery_status || (res.battery_charging ? 'Charging' : 'Battery'),
                }
              : undefined,
            uptime: res.uptime_sec ?? 0,
            platform: res.platform || 'win32',
            activeProcesses: Array.isArray(res.active_processes)
              ? res.active_processes.filter((p): p is string => typeof p === 'string')
              : [],
            ...(typeof res.net_io_kbps === 'number' && Number.isFinite(res.net_io_kbps) && res.net_io_kbps >= 0
              ? { netIoKBps: Math.round(res.net_io_kbps * 10) / 10 }
              : {}),
            ...(typeof res.disk_io_kbps === 'number' && Number.isFinite(res.disk_io_kbps) && res.disk_io_kbps >= 0
              ? { diskIoKBps: Math.round(res.disk_io_kbps * 10) / 10 }
              : {}),
          });
        }
        return;
      }

      try {
        const res = await fetch('/api/system-status');
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          const activeProcesses = Array.isArray(data.activeProcesses)
            ? data.activeProcesses.filter((p: unknown): p is string => typeof p === 'string')
            : [];
          const netIoKBps =
            typeof data.netIoKBps === 'number' && Number.isFinite(data.netIoKBps) && data.netIoKBps >= 0
              ? Math.round(data.netIoKBps * 10) / 10
              : undefined;
          const diskIoKBps =
            typeof data.diskIoKBps === 'number' && Number.isFinite(data.diskIoKBps) && data.diskIoKBps >= 0
              ? Math.round(data.diskIoKBps * 10) / 10
              : undefined;
          const ioExtras = {
            ...(netIoKBps !== undefined ? { netIoKBps } : {}),
            ...(diskIoKBps !== undefined ? { diskIoKBps } : {}),
          };
          if (data.battery === null || data.powerSource === 'AC Power (No Battery)') {
            serverConfirmsNoBattery = true;
            setSystemStatus({ ...data, battery: undefined, activeProcesses, ...ioExtras });
          } else if (data.battery) {
            serverConfirmsNoBattery = false;
            setSystemStatus({ ...data, activeProcesses, ...ioExtras });
          } else if (batteryManager) {
            setSystemStatus({
              ...data,
              activeProcesses,
              ...ioExtras,
              battery: {
                level: Math.round((batteryManager.level ?? 1) * 100),
                charging: Boolean(batteryManager.charging),
                statusText: batteryManager.charging ? 'Charging' : 'Discharging',
              },
            });
          } else {
            setSystemStatus({ ...data, battery: undefined, activeProcesses, ...ioExtras });
          }
        } else {
          setSystemStatus(null);
        }
      } catch {
        if (!cancelled) {
          setSystemStatus(null);
        }
      }
    };

    void fetchStatus();
    const intervalId = setInterval(() => {
      void fetchStatus();
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      if (batteryManager) {
        try {
          batteryManager.removeEventListener('levelchange', onBatteryEvent);
          batteryManager.removeEventListener('chargingchange', onBatteryEvent);
        } catch {}
      }
    };
  }, [pollIntervalMs]);

  return systemStatus;
}
