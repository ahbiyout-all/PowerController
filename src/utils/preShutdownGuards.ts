import type { SystemTelemetrySnapshot } from '../hooks/useSystemTelemetry';
import type { PowerMode } from '../types';

export const PRE_SHUTDOWN_GUARDS_STORAGE_KEY = 'power_pre_shutdown_guards_v1' as const;
export const PRE_SHUTDOWN_GUARDS_CHANGED_EVENT = 'power:pre-shutdown-guards-changed' as const;
export const MAX_PROTECTED_APPS = 24;

export interface PreShutdownGuardConfig {
  enabled: boolean;
  cpuGuardEnabled: boolean;
  cpuThresholdPct: number; // 10..95
  networkGuardEnabled?: boolean;
  networkThresholdKBps?: number; // 50..100000 KB/s
  diskGuardEnabled?: boolean;
  diskThresholdKBps?: number; // 100..500000 KB/s
  processGuardEnabled: boolean;
  protectedApps: string[];
  autoDeferMinutes: number; // 1..60
  maxAutoDefers: number; // 0..10 (0 = defer disabled / execute immediately without blocking)
}

export const DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG: Required<PreShutdownGuardConfig> = {
  enabled: true,
  cpuGuardEnabled: false,
  cpuThresholdPct: 70,
  networkGuardEnabled: false,
  networkThresholdKBps: 500,
  diskGuardEnabled: false,
  diskThresholdKBps: 1024,
  processGuardEnabled: true,
  protectedApps: [],
  autoDeferMinutes: 5,
  maxAutoDefers: 3,
};

export interface PreShutdownGuardEvaluation {
  applicable: boolean;
  blocked: boolean;
  shouldDefer: boolean;
  deferLimitReached: boolean;
  cpuBusy: boolean;
  cpuPct: number;
  networkBusy: boolean;
  networkKBps: number | null;
  diskBusy: boolean;
  diskKBps: number | null;
  matchedProcesses: string[];
  reasonSummaryEn: string;
  reasonSummaryKo: string;
}

export interface AutoDeferNoticeState {
  id: string;
  mode: PowerMode;
  deferCount: number;
  maxAutoDefers: number;
  deferMinutes: number;
  matchedProcesses: string[];
  cpuBusy: boolean;
  cpuPct: number;
  networkBusy?: boolean;
  networkKBps?: number | null;
  diskBusy?: boolean;
  diskKBps?: number | null;
  reasonSummaryEn: string;
  reasonSummaryKo: string;
  source: 'timer' | 'rule';
  triggeredAtMs: number;
}

export function formatIoRate(kbps: number): string {
  const safe = Number.isFinite(kbps) && kbps >= 0 ? kbps : 0;
  if (safe >= 1024) {
    const mbps = safe / 1024;
    return `${mbps >= 10 ? Math.round(mbps) : Math.round(mbps * 10) / 10} MB/s`;
  }
  return `${Math.round(safe)} KB/s`;
}

type ReadStorageLike = Pick<Storage, 'getItem'>;
type ReadWriteStorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += input[i];
    }
  }
  return out;
}

export function normalizeProcessToken(raw: string): string {
  return stripControlChars(String(raw ?? '')).trim().slice(0, 64);
}

export function normalizeProtectedAppsList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const token = normalizeProcessToken(entry);
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
    if (out.length >= MAX_PROTECTED_APPS) break;
  }
  return out;
}

export function parseProtectedAppsInput(raw: string): string[] {
  return normalizeProtectedAppsList(raw.split(/[,;\n|]+/));
}

export function formatProtectedAppsCsv(apps: string[]): string {
  return normalizeProtectedAppsList(apps).join(', ');
}

export function sanitizePreShutdownGuardConfig(raw: unknown): PreShutdownGuardConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG, protectedApps: [] };
  }
  const obj = raw as Record<string, unknown>;
  const cpuThresholdPct =
    typeof obj.cpuThresholdPct === 'number' && Number.isFinite(obj.cpuThresholdPct)
      ? clampInt(obj.cpuThresholdPct, 10, 95)
      : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.cpuThresholdPct;
  const autoDeferMinutes =
    typeof obj.autoDeferMinutes === 'number' && Number.isFinite(obj.autoDeferMinutes)
      ? clampInt(obj.autoDeferMinutes, 1, 60)
      : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.autoDeferMinutes;
  const maxAutoDefers =
    typeof obj.maxAutoDefers === 'number' && Number.isFinite(obj.maxAutoDefers)
      ? clampInt(obj.maxAutoDefers, 0, 10)
      : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.maxAutoDefers;

  const networkThresholdKBps =
    typeof obj.networkThresholdKBps === 'number' && Number.isFinite(obj.networkThresholdKBps)
      ? clampInt(obj.networkThresholdKBps, 50, 100000)
      : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.networkThresholdKBps;
  const diskThresholdKBps =
    typeof obj.diskThresholdKBps === 'number' && Number.isFinite(obj.diskThresholdKBps)
      ? clampInt(obj.diskThresholdKBps, 100, 500000)
      : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.diskThresholdKBps;

  return {
    enabled:
      typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.enabled,
    cpuGuardEnabled:
      typeof obj.cpuGuardEnabled === 'boolean'
        ? obj.cpuGuardEnabled
        : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.cpuGuardEnabled,
    cpuThresholdPct,
    networkGuardEnabled:
      typeof obj.networkGuardEnabled === 'boolean'
        ? obj.networkGuardEnabled
        : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.networkGuardEnabled,
    networkThresholdKBps,
    diskGuardEnabled:
      typeof obj.diskGuardEnabled === 'boolean'
        ? obj.diskGuardEnabled
        : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.diskGuardEnabled,
    diskThresholdKBps,
    processGuardEnabled:
      typeof obj.processGuardEnabled === 'boolean'
        ? obj.processGuardEnabled
        : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.processGuardEnabled,
    protectedApps: normalizeProtectedAppsList(obj.protectedApps),
    autoDeferMinutes,
    maxAutoDefers,
  };
}

export function loadPreShutdownGuards(storage?: ReadStorageLike | null): PreShutdownGuardConfig {
  const target =
    storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
  if (!target) {
    return { ...DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG, protectedApps: [] };
  }
  try {
    const raw = target.getItem(PRE_SHUTDOWN_GUARDS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG, protectedApps: [] };
    return sanitizePreShutdownGuardConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG, protectedApps: [] };
  }
}

export function savePreShutdownGuards(
  config: PreShutdownGuardConfig,
  storage?: ReadWriteStorageLike | null
): PreShutdownGuardConfig {
  const sanitized = sanitizePreShutdownGuardConfig(config);
  const target =
    storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
  if (target) {
    try {
      target.setItem(PRE_SHUTDOWN_GUARDS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  if (storage === undefined && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<PreShutdownGuardConfig>(PRE_SHUTDOWN_GUARDS_CHANGED_EVENT, {
        detail: sanitized,
      })
    );
  }
  return sanitized;
}

export function isGuardApplicableToMode(mode: PowerMode | string): boolean {
  const m = String(mode || '').toLowerCase();
  return m === 'shutdown' || m === 'restart' || m === 'reboot' || m === 'sleep' || m === 'logout';
}

function normalizeMatchStem(name: string): string {
  return name.toLowerCase().replace(/\.exe$/i, '').trim();
}

export function doesProcessMatchRule(activeProcess: string, protectedRule: string): boolean {
  const activeStem = normalizeMatchStem(activeProcess);
  const ruleStem = normalizeMatchStem(protectedRule);
  if (!activeStem || !ruleStem) return false;
  return activeStem === ruleStem || (ruleStem.length >= 3 && activeStem.includes(ruleStem));
}

export function findMatchingProtectedProcesses(
  activeProcesses: string[] | undefined,
  protectedApps: string[]
): string[] {
  if (!activeProcesses?.length || !protectedApps.length) return [];
  const matches: string[] = [];
  const seen = new Set<string>();

  for (const active of activeProcesses) {
    if (!normalizeMatchStem(active)) continue;
    for (const rule of protectedApps) {
      if (doesProcessMatchRule(active, rule)) {
        const key = active.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          matches.push(active);
        }
        break;
      }
    }
  }
  return matches;
}

export function evaluatePreShutdownGuards(
  config: PreShutdownGuardConfig,
  telemetry:
    | Pick<SystemTelemetrySnapshot, 'cpu' | 'activeProcesses' | 'netIoKBps' | 'diskIoKBps'>
    | null
    | undefined,
  mode: PowerMode | string,
  defersUsed: number = 0
): PreShutdownGuardEvaluation {
  const applicable = isGuardApplicableToMode(mode);
  const cpuPct = telemetry && Number.isFinite(telemetry.cpu) ? clampInt(telemetry.cpu, 0, 100) : 0;
  const networkKBps =
    telemetry && typeof telemetry.netIoKBps === 'number' && Number.isFinite(telemetry.netIoKBps) && telemetry.netIoKBps >= 0
      ? telemetry.netIoKBps
      : null;
  const diskKBps =
    telemetry && typeof telemetry.diskIoKBps === 'number' && Number.isFinite(telemetry.diskIoKBps) && telemetry.diskIoKBps >= 0
      ? telemetry.diskIoKBps
      : null;

  if (!config.enabled || !applicable || !telemetry) {
    return {
      applicable,
      blocked: false,
      shouldDefer: false,
      deferLimitReached: false,
      cpuBusy: false,
      cpuPct,
      networkBusy: false,
      networkKBps,
      diskBusy: false,
      diskKBps,
      matchedProcesses: [],
      reasonSummaryEn: '',
      reasonSummaryKo: '',
    };
  }

  const netThreshold =
    typeof config.networkThresholdKBps === 'number' && Number.isFinite(config.networkThresholdKBps)
      ? config.networkThresholdKBps
      : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.networkThresholdKBps;
  const diskThreshold =
    typeof config.diskThresholdKBps === 'number' && Number.isFinite(config.diskThresholdKBps)
      ? config.diskThresholdKBps
      : DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.diskThresholdKBps;

  const cpuBusy = config.cpuGuardEnabled && cpuPct >= config.cpuThresholdPct;
  const networkBusy = Boolean(config.networkGuardEnabled) && networkKBps !== null && networkKBps >= netThreshold;
  const diskBusy = Boolean(config.diskGuardEnabled) && diskKBps !== null && diskKBps >= diskThreshold;
  const matchedProcesses = config.processGuardEnabled
    ? findMatchingProtectedProcesses(telemetry.activeProcesses, config.protectedApps)
    : [];

  const blocked = cpuBusy || networkBusy || diskBusy || matchedProcesses.length > 0;
  const deferLimitReached = blocked && defersUsed >= config.maxAutoDefers;
  const shouldDefer = blocked && !deferLimitReached;

  const enParts: string[] = [];
  const koParts: string[] = [];
  if (cpuBusy) {
    enParts.push(`CPU ${cpuPct}% >= ${config.cpuThresholdPct}%`);
    koParts.push(`CPU ${cpuPct}% >= ${config.cpuThresholdPct}%`);
  }
  if (networkBusy && networkKBps !== null) {
    enParts.push(`NET ${formatIoRate(networkKBps)} >= ${formatIoRate(netThreshold)}`);
    koParts.push(`네트워크 ${formatIoRate(networkKBps)} >= ${formatIoRate(netThreshold)}`);
  }
  if (diskBusy && diskKBps !== null) {
    enParts.push(`Disk ${formatIoRate(diskKBps)} >= ${formatIoRate(diskThreshold)}`);
    koParts.push(`디스크 ${formatIoRate(diskKBps)} >= ${formatIoRate(diskThreshold)}`);
  }
  if (matchedProcesses.length > 0) {
    const shown = matchedProcesses.slice(0, 3).join(', ');
    const more = matchedProcesses.length > 3 ? ` +${matchedProcesses.length - 3}` : '';
    enParts.push(`Active apps: ${shown}${more}`);
    koParts.push(`실행 중 앱: ${shown}${more}`);
  }

  return {
    applicable,
    blocked,
    shouldDefer,
    deferLimitReached,
    cpuBusy,
    cpuPct,
    networkBusy,
    networkKBps,
    diskBusy,
    diskKBps,
    matchedProcesses,
    reasonSummaryEn: enParts.join(' · '),
    reasonSummaryKo: koParts.join(' · '),
  };
}
