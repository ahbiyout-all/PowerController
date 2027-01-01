import type { PowerMode, PowerSchedule } from '../types';
import type { DraftSettingsState } from '../components/WebSettingsModal';
import { computeSecondsUntilClockTarget } from './timerHelpers';

export interface ScheduleTargetHint {
  isTomorrow: boolean;
  formattedTime: string;
  secondsUntil: number;
  relativeLabel: string;
  label: string;
}

/**
 * Formats a duration in seconds as a compact relative string (e.g. "2h 15m", "45m", "< 1m").
 */
export function formatRelativeDuration(totalSeconds: number, lang: 'ko' | 'en' = 'en'): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);

  if (hours === 0 && mins === 0) {
    return lang === 'en' ? '< 1m' : '1분 미만';
  }
  const parts: string[] = [];
  if (hours > 0) parts.push(lang === 'en' ? `${hours}h` : `${hours}시간`);
  if (mins > 0) parts.push(lang === 'en' ? `${mins}m` : `${mins}분`);
  return parts.join(' ');
}

/**
 * Computes whether an HH:MM clock target falls today or tomorrow, plus a readable hint label.
 */
export function getScheduleTargetHint(
  targetHour: number,
  targetMinute: number,
  now: Date = new Date(),
  lang: 'ko' | 'en' = 'en'
): ScheduleTargetHint {
  const h = Math.max(0, Math.min(23, Math.floor(Number.isFinite(targetHour) ? targetHour : 0)));
  const m = Math.max(0, Math.min(59, Math.floor(Number.isFinite(targetMinute) ? targetMinute : 0)));
  const formattedTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

  const candidate = new Date(now.getTime());
  candidate.setHours(h, m, 0, 0);
  const isTomorrow = candidate.getTime() <= now.getTime();
  const secondsUntil = computeSecondsUntilClockTarget(h, m, now);
  const relativeLabel = formatRelativeDuration(secondsUntil, lang);
  const dayWord = lang === 'en' ? (isTomorrow ? 'Tomorrow' : 'Today') : (isTomorrow ? '내일' : '오늘');
  const label =
    lang === 'en'
      ? `${dayWord} ${formattedTime} (in ${relativeLabel})`
      : `${dayWord} ${formattedTime} (${relativeLabel} 후)`;

  return { isTomorrow, formattedTime, secondsUntil, relativeLabel, label };
}

/**
 * Returns true for power actions that can interrupt user work or drop sessions.
 */
export function isDestructivePowerAction(mode: PowerMode | 'reboot' | string): boolean {
  return mode === 'shutdown' || mode === 'restart' || mode === 'reboot' || mode === 'logout' || mode === 'sleep';
}

/**
 * Returns local calendar date formatted as YYYY-MM-DD (safe for `<input type="date">`).
 */
export function getTodayIsoLocal(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface ScheduleSummary {
  total: number;
  active: number;
  nextRule: PowerSchedule | null;
  nextDate: Date | null;
}

/**
 * Computes the next trigger Date for a single schedule rule, or null if inactive/invalid.
 */
export function computeRuleNextDate(rule: PowerSchedule, now: Date = new Date()): Date | null {
  if (!rule.isActive) return null;
  const targetTimeStr = rule.time || '00:00';
  const [rawH, rawM] = targetTimeStr.split(':').map(Number);
  const tgtH = Number.isFinite(rawH) ? Math.max(0, Math.min(23, rawH)) : 0;
  const tgtM = Number.isFinite(rawM) ? Math.max(0, Math.min(59, rawM)) : 0;

  if (rule.type === 'once') {
    const checkDate = new Date(now.getTime());
    if (rule.date) {
      const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rule.date);
      if (parsed) {
        checkDate.setFullYear(Number(parsed[1]), Number(parsed[2]) - 1, Number(parsed[3]));
        checkDate.setHours(tgtH, tgtM, 0, 0);
        return checkDate.getTime() > now.getTime() ? checkDate : null;
      }
    }
    checkDate.setHours(tgtH, tgtM, 0, 0);
    if (checkDate.getTime() <= now.getTime()) {
      checkDate.setDate(checkDate.getDate() + 1);
    }
    return checkDate;
  }

  if (rule.type === 'daily') {
    const checkDate = new Date(now.getTime());
    checkDate.setHours(tgtH, tgtM, 0, 0);
    if (checkDate.getTime() <= now.getTime()) {
      checkDate.setDate(checkDate.getDate() + 1);
    }
    return checkDate;
  }

  if (rule.type === 'weekly') {
    const allowedDays = rule.days || [];
    if (allowedDays.length === 0) return null;
    for (let i = 0; i <= 8; i++) {
      const candidate = new Date(now.getTime());
      candidate.setDate(candidate.getDate() + i);
      candidate.setHours(tgtH, tgtM, 0, 0);
      if (allowedDays.includes(candidate.getDay()) && candidate.getTime() > now.getTime()) {
        return candidate;
      }
    }
    return null;
  }

  if (rule.type === 'interval') {
    const interval = Math.max(1, rule.intervalMinutes || 30);
    const createdDate = new Date(rule.createdAt);
    if (Number.isNaN(createdDate.getTime())) return null;
    const elapsedMs = Math.max(0, now.getTime() - createdDate.getTime());
    const elapsedMins = Math.floor(elapsedMs / 60000);
    const nextIntervalCount = Math.floor(elapsedMins / interval) + 1;
    return new Date(createdDate.getTime() + nextIntervalCount * interval * 60000);
  }

  return null;
}

/**
 * Summarizes schedule rule counts and identifies the earliest upcoming active rule.
 */
export function summarizeScheduleRules(rules: PowerSchedule[], now: Date = new Date()): ScheduleSummary {
  let active = 0;
  let nextRule: PowerSchedule | null = null;
  let nextDate: Date | null = null;

  for (const rule of rules) {
    if (!rule.isActive) continue;
    active += 1;
    const candidate = computeRuleNextDate(rule, now);
    if (candidate && (!nextDate || candidate.getTime() < nextDate.getTime())) {
      nextDate = candidate;
      nextRule = rule;
    }
  }

  return { total: rules.length, active, nextRule, nextDate };
}

function areDraftValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keysA = Object.keys(objA);
    const keysB = Object.keys(objB);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((key) => objA[key] === objB[key]);
  }
  return false;
}

/**
 * Compares draft Web settings against the currently saved baseline settings.
 */
export function isWebSettingsDirty(
  draft: DraftSettingsState | null,
  baseline: DraftSettingsState
): boolean {
  if (!draft) return false;
  const keys = new Set([
    ...Object.keys(baseline),
    ...Object.keys(draft),
  ]) as Set<keyof DraftSettingsState>;
  for (const k of keys) {
    if (!areDraftValuesEqual(draft[k], baseline[k])) return true;
  }
  return false;
}

let uniqueRuleSeq = 0;

/**
 * Generates a collision-free schedule rule ID even when multiple rules are added or duplicated in the same millisecond.
 */
export function generateUniqueRuleId(prefix = 'rule'): string {
  uniqueRuleSeq = (uniqueRuleSeq + 1) % 1000000;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now()}-${uniqueRuleSeq}-${rand}`;
}

export interface TimeOverlapCandidate {
  time?: string;
  enabled?: boolean;
  isActive?: boolean;
}

/**
 * Counts how many active/enabled rules share each HH:MM scheduled time so overlapping schedules can be displayed clearly.
 */
export function countOverlappingRuleTimes(rules: TimeOverlapCandidate[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of rules) {
    const active = typeof r.enabled === 'boolean' ? r.enabled : Boolean(r.isActive);
    if (!active) continue;
    const t = (r.time || '').trim();
    if (!t) continue;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  return counts;
}

/**
 * Orders simultaneously triggered rules so non-destructive alerts (e.g. alarm/notify) execute before power actions.
 */
export function sortTriggeredRulesNonDestructiveFirst<T extends { mode: PowerMode | string }>(
  triggered: T[]
): T[] {
  return [...triggered].sort((a, b) => {
    const aNonDest = a.mode === 'alarm' || a.mode === 'notify';
    const bNonDest = b.mode === 'alarm' || b.mode === 'notify';
    if (aNonDest === bNonDest) return 0;
    return aNonDest ? -1 : 1;
  });
}

export interface EstimatedCompletionInfo {
  timeText: string;
  isTomorrow: boolean;
  label: string;
}

/**
 * Formats expected wall-clock execution time given remaining seconds from `now`.
 */
export function formatEstimatedCompletionTime(
  remainingSeconds: number,
  now: Date = new Date(),
  lang: 'ko' | 'en' = 'en'
): EstimatedCompletionInfo | null {
  if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 0) {
    return null;
  }
  const safeSecs = Math.floor(remainingSeconds);
  const eta = new Date(now.getTime() + safeSecs * 1000);
  const hh = String(eta.getHours()).padStart(2, '0');
  const mm = String(eta.getMinutes()).padStart(2, '0');
  const ss = String(eta.getSeconds()).padStart(2, '0');
  const timeText = `${hh}:${mm}:${ss}`;

  const isTomorrow =
    eta.getFullYear() !== now.getFullYear() ||
    eta.getMonth() !== now.getMonth() ||
    eta.getDate() !== now.getDate();

  const dayWord = lang === 'en' ? (isTomorrow ? 'Tomorrow ' : '') : (isTomorrow ? '내일 ' : '');
  const label =
    lang === 'en'
      ? `ETA ${dayWord}${timeText}`
      : `완료 예정 ${dayWord}${timeText}`;

  return { timeText, isTomorrow, label };
}

export type ScheduleQuickTargetPreset = '+30m' | '+1h' | '18:00' | '23:00';

/**
 * Resolves quick-pick 24h hour/minute targets for Target Time (schedule) mode.
 */
export function resolveScheduleQuickTarget(
  preset: ScheduleQuickTargetPreset,
  now: Date = new Date()
): { hour: number; minute: number } {
  if (preset === '+30m') {
    const target = new Date(now.getTime() + 30 * 60 * 1000);
    return { hour: target.getHours(), minute: target.getMinutes() };
  }
  if (preset === '+1h') {
    const target = new Date(now.getTime() + 60 * 60 * 1000);
    return { hour: target.getHours(), minute: target.getMinutes() };
  }
  if (preset === '18:00') {
    return { hour: 18, minute: 0 };
  }
  return { hour: 23, minute: 0 };
}

export type ScheduleRuleFilterMode = 'all' | 'active' | 'paused';

/**
 * Filters schedule rules by search query (label/time/mode) and active status.
 */
export function filterScheduleRules<
  T extends { label?: string; name?: string; time?: string; mode?: string; isActive?: boolean; enabled?: boolean }
>(
  rules: T[],
  query: string,
  filterMode: ScheduleRuleFilterMode = 'all'
): T[] {
  const q = query.trim().toLowerCase();
  return rules.filter((rule) => {
    const active = typeof rule.enabled === 'boolean' ? rule.enabled : Boolean(rule.isActive);
    if (filterMode === 'active' && !active) return false;
    if (filterMode === 'paused' && active) return false;
    if (!q) return true;
    const text = `${rule.label || ''} ${rule.name || ''} ${rule.time || ''} ${rule.mode || ''}`.toLowerCase();
    return text.includes(q);
  });
}

/**
 * Filters timestamped activity logs by keyword query (case-insensitive).
 */
export function filterActivityLogs(logs: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return logs;
  return logs.filter((entry) => entry.toLowerCase().includes(q));
}

export type CompactPrimaryAction = 'start' | 'pause' | 'resume';

/**
 * Resolves the primary action for compact timer buttons across all widget designs.
 */
export function resolveCompactPrimaryAction(
  timerState: 'idle' | 'running' | 'paused' | 'complete'
): CompactPrimaryAction {
  if (timerState === 'running') return 'pause';
  if (timerState === 'paused') return 'resume';
  return 'start';
}

