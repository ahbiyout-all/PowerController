export interface ScheduleExceptionEntry {
  id: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD (same as startDate for single day)
  mode: 'skip' | 'only';
}

export const SCHEDULE_EXCEPTIONS_STORAGE_KEY = 'system_power_schedule_exceptions_v1';
export const SCHEDULE_EXCEPTIONS_EVENT = 'power:schedule-exceptions-changed' as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function normalizeScheduleExceptions(raw: unknown): ScheduleExceptionEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ScheduleExceptionEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 64)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const startDate = typeof obj.startDate === 'string' ? obj.startDate.trim() : '';
    const endDateRaw = typeof obj.endDate === 'string' ? obj.endDate.trim() : startDate;
    if (!isValidIsoDate(startDate)) continue;
    const endDate = isValidIsoDate(endDateRaw) && endDateRaw >= startDate ? endDateRaw : startDate;
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 48) : '';
    const mode: 'skip' | 'only' = obj.mode === 'only' ? 'only' : 'skip';
    const id =
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim().slice(0, 40)
        : `exc-${startDate}-${endDate}-${mode}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: label || startDate, startDate, endDate, mode });
  }
  return out.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function loadScheduleExceptions(
  storage?: Pick<Storage, 'getItem'> | null
): ScheduleExceptionEntry[] {
  try {
    const target = storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
    if (!target) return [];
    const raw = target.getItem(SCHEDULE_EXCEPTIONS_STORAGE_KEY);
    if (!raw) return [];
    return normalizeScheduleExceptions(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveScheduleExceptions(
  entries: ScheduleExceptionEntry[],
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const target = storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
    if (!target) return;
    const normalized = normalizeScheduleExceptions(entries);
    target.setItem(SCHEDULE_EXCEPTIONS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Evaluates whether recurring schedules should run on todayIso ("YYYY-MM-DD").
 * - If any 'skip' exception covers todayIso, returns { allowed: false, reason }.
 * - If any 'only' exceptions exist and none cover todayIso, returns { allowed: false, reason }.
 */
export function evaluateDateException(
  todayIso: string,
  entries: ScheduleExceptionEntry[]
): { allowed: boolean; matched?: ScheduleExceptionEntry; reason?: 'skip_holiday' | 'outside_only_window' } {
  if (!entries.length || !isValidIsoDate(todayIso)) {
    return { allowed: true };
  }
  const skipHit = entries.find(e => e.mode === 'skip' && todayIso >= e.startDate && todayIso <= e.endDate);
  if (skipHit) {
    return { allowed: false, matched: skipHit, reason: 'skip_holiday' };
  }
  const onlyRules = entries.filter(e => e.mode === 'only');
  if (onlyRules.length > 0) {
    const onlyHit = onlyRules.find(e => todayIso >= e.startDate && todayIso <= e.endDate);
    if (!onlyHit) {
      return { allowed: false, reason: 'outside_only_window' };
    }
    return { allowed: true, matched: onlyHit };
  }
  return { allowed: true };
}
