import type { PowerSchedule } from '../types';
import { countOverlappingRuleTimes, summarizeScheduleRules } from './uxHelpers';
import type { AppLang } from './i18n';

export type AlarmClockPosition =
  | 'top-center'
  | 'top-left'
  | 'top-right'
  | 'bottom-right'
  | 'bottom-left';
export type AlarmClockSize = 'sm' | 'md' | 'lg';
export type AlarmClockDisplayMode = 'desktop-top' | 'floating' | 'docked';
export type AlarmClockUrgency = 'idle' | 'running' | 'paused' | 'warning' | 'critical';

export interface AlarmClockSettings {
  enabled: boolean;
  position: AlarmClockPosition;
  displayMode: AlarmClockDisplayMode;
  use24Hour: boolean;
  showSeconds: boolean;
  showDate: boolean;
  showCountdown: boolean;
  showNextAlarm: boolean;
  size: AlarmClockSize;
  opacity: number;
  alarmFlash: boolean;
}

export const ALARM_CLOCK_STORAGE_KEY = 'power_alarm_clock_settings_v1';

export const DEFAULT_ALARM_CLOCK_SETTINGS: AlarmClockSettings = {
  enabled: true,
  position: 'top-center',
  displayMode: 'desktop-top',
  use24Hour: true,
  showSeconds: true,
  showDate: true,
  showCountdown: true,
  showNextAlarm: true,
  size: 'md',
  opacity: 95,
  alarmFlash: true,
};

const VALID_POSITIONS: ReadonlyArray<AlarmClockPosition> = [
  'top-center',
  'top-left',
  'top-right',
  'bottom-right',
  'bottom-left',
];

const VALID_SIZES: ReadonlyArray<AlarmClockSize> = ['sm', 'md', 'lg'];
const VALID_DISPLAY_MODES: ReadonlyArray<AlarmClockDisplayMode> = [
  'desktop-top',
  'floating',
  'docked',
];

export function clampAlarmClockOpacity(raw: unknown, fallback = 95): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(45, Math.min(100, Math.round(raw)));
}

export function normalizeAlarmClockSettings(raw: unknown): AlarmClockSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ALARM_CLOCK_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const position =
    typeof obj.position === 'string' && VALID_POSITIONS.includes(obj.position as AlarmClockPosition)
      ? (obj.position as AlarmClockPosition)
      : DEFAULT_ALARM_CLOCK_SETTINGS.position;
  const size =
    typeof obj.size === 'string' && VALID_SIZES.includes(obj.size as AlarmClockSize)
      ? (obj.size as AlarmClockSize)
      : DEFAULT_ALARM_CLOCK_SETTINGS.size;
  const displayMode =
    typeof obj.displayMode === 'string' &&
    VALID_DISPLAY_MODES.includes(obj.displayMode as AlarmClockDisplayMode)
      ? (obj.displayMode as AlarmClockDisplayMode)
      : DEFAULT_ALARM_CLOCK_SETTINGS.displayMode;

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_ALARM_CLOCK_SETTINGS.enabled,
    position,
    displayMode,
    use24Hour: typeof obj.use24Hour === 'boolean' ? obj.use24Hour : DEFAULT_ALARM_CLOCK_SETTINGS.use24Hour,
    showSeconds:
      typeof obj.showSeconds === 'boolean' ? obj.showSeconds : DEFAULT_ALARM_CLOCK_SETTINGS.showSeconds,
    showDate: typeof obj.showDate === 'boolean' ? obj.showDate : DEFAULT_ALARM_CLOCK_SETTINGS.showDate,
    showCountdown:
      typeof obj.showCountdown === 'boolean'
        ? obj.showCountdown
        : DEFAULT_ALARM_CLOCK_SETTINGS.showCountdown,
    showNextAlarm:
      typeof obj.showNextAlarm === 'boolean'
        ? obj.showNextAlarm
        : DEFAULT_ALARM_CLOCK_SETTINGS.showNextAlarm,
    size,
    opacity: clampAlarmClockOpacity(obj.opacity, DEFAULT_ALARM_CLOCK_SETTINGS.opacity),
    alarmFlash:
      typeof obj.alarmFlash === 'boolean' ? obj.alarmFlash : DEFAULT_ALARM_CLOCK_SETTINGS.alarmFlash,
  };
}

export function loadAlarmClockSettings(): AlarmClockSettings {
  try {
    const raw = localStorage.getItem(ALARM_CLOCK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ALARM_CLOCK_SETTINGS };
    const parsed = JSON.parse(raw);
    const norm = normalizeAlarmClockSettings(parsed);
    // Migrate untouched legacy v3.0-v3.3 docked top-right default cleanly to desktop-top top-center
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).displayMode === 'docked'
    ) {
      return {
        ...norm,
        displayMode: 'desktop-top',
        position:
          (parsed as Record<string, unknown>).position === 'top-right'
            ? 'top-center'
            : norm.position,
      };
    }
    return norm;
  } catch {
    return { ...DEFAULT_ALARM_CLOCK_SETTINGS };
  }
}

export function saveAlarmClockSettings(settings: AlarmClockSettings): void {
  try {
    localStorage.setItem(ALARM_CLOCK_STORAGE_KEY, JSON.stringify(normalizeAlarmClockSettings(settings)));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function formatAlarmClockTime(
  date: Date,
  use24Hour: boolean,
  showSeconds: boolean,
  lang: AppLang = 'ko'
): { main: string; meridiem: string } {
  const hours24 = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  if (use24Hour) {
    const hh = String(hours24).padStart(2, '0');
    return {
      main: showSeconds ? `${hh}:${minutes}:${seconds}` : `${hh}:${minutes}`,
      meridiem: '',
    };
  }

  const isPm = hours24 >= 12;
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const hh = String(hours12).padStart(2, '0');
  const meridiem = lang === 'en' ? (isPm ? 'PM' : 'AM') : isPm ? '오후' : '오전';
  return {
    main: showSeconds ? `${hh}:${minutes}:${seconds}` : `${hh}:${minutes}`,
    meridiem,
  };
}

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatAlarmClockDate(date: Date, lang: AppLang = 'ko'): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const dayIdx = date.getDay();
  if (lang === 'en') {
    return `${WEEKDAYS_EN[dayIdx]} ${mm}/${dd}`;
  }
  return `${mm}/${dd} (${WEEKDAYS_KO[dayIdx]})`;
}

export function getAlarmClockUrgency(
  isTimerRunning: boolean,
  isTimerPaused: boolean,
  remainingSeconds: number
): AlarmClockUrgency {
  if (!isTimerRunning) return 'idle';
  if (isTimerPaused) return 'paused';
  if (remainingSeconds > 0 && remainingSeconds <= 10) return 'critical';
  if (remainingSeconds > 0 && remainingSeconds <= 60) return 'warning';
  return 'running';
}

export function getAlarmClockPositionClass(
  position: AlarmClockPosition,
  topOffsetClass = 'top-3'
): string {
  switch (position) {
    case 'top-center':
      return `${topOffsetClass} left-1/2 -translate-x-1/2`;
    case 'top-left':
      return `${topOffsetClass} left-3`;
    case 'bottom-right':
      return 'bottom-3 right-3';
    case 'bottom-left':
      return 'bottom-3 left-3';
    case 'top-right':
    default:
      return `${topOffsetClass} right-3`;
  }
}

export function formatShortCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export interface ClockDesktopRuleLike {
  name?: string;
  label?: string;
  time?: string;
  days?: Array<string | number>;
  enabled?: boolean;
  isActive?: boolean;
}

const DAY_STR_TO_NUM: Record<string, number> = {
  '일': 0, Sun: 0, '0': 0,
  '월': 1, Mon: 1, '1': 1,
  '화': 2, Tue: 2, '2': 2,
  '수': 3, Wed: 3, '3': 3,
  '목': 4, Thu: 4, '4': 4,
  '금': 5, Fri: 5, '5': 5,
  '토': 6, Sat: 6, '6': 6,
};

function resolveAllowedDaysForRule(days: Array<string | number> | undefined): Set<number> {
  if (!Array.isArray(days) || days.length === 0) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }
  const tokens = days.map((d) => String(d).trim());
  if (tokens.includes('매일') || tokens.includes('Daily')) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }
  if (tokens.includes('평일') || tokens.includes('Weekdays')) {
    return new Set([1, 2, 3, 4, 5]);
  }
  if (tokens.includes('주말') || tokens.includes('Weekends')) {
    return new Set([0, 6]);
  }
  const parsed = new Set<number>();
  for (const tok of tokens) {
    if (tok in DAY_STR_TO_NUM) {
      parsed.add(DAY_STR_TO_NUM[tok]);
    }
  }
  return parsed.size > 0 ? parsed : new Set([0, 1, 2, 3, 4, 5, 6]);
}

export function computeNextAlarmForDesktopClock(
  rules: ReadonlyArray<PowerSchedule | ClockDesktopRuleLike>,
  now: Date = new Date()
): { text: string; label: string } {
  if (!rules || rules.length === 0) {
    return { text: '', label: '' };
  }

  // Prefer PowerSchedule calculation when rules match PowerSchedule shape
  const looksLikePowerSchedule = rules.some(
    (r) => typeof (r as PowerSchedule).isActive === 'boolean' && 'type' in r
  );
  if (looksLikePowerSchedule) {
    const psRules = rules as PowerSchedule[];
    const summary = summarizeScheduleRules(psRules, now);
    if (!summary.nextRule || !summary.nextDate) {
      return { text: '', label: '' };
    }
    const hh = String(summary.nextDate.getHours()).padStart(2, '0');
    const mm = String(summary.nextDate.getMinutes()).padStart(2, '0');
    const hhmm = `${hh}:${mm}`;
    const overlap = countOverlappingRuleTimes(psRules).get(hhmm) || 0;
    return {
      text: overlap > 1 ? `${hhmm} x${overlap}` : hhmm,
      label: summary.nextRule.label || '',
    };
  }

  let bestDate: Date | null = null;
  let bestLabel = '';
  const desktopRules = rules as ClockDesktopRuleLike[];
  for (const rule of desktopRules) {
    const enabled = typeof rule.enabled === 'boolean' ? rule.enabled : Boolean(rule.isActive);
    if (!enabled) continue;
    const [rawH, rawM] = String(rule.time || '00:00').split(':').map(Number);
    const tgtH = Number.isFinite(rawH) ? Math.max(0, Math.min(23, rawH)) : 0;
    const tgtM = Number.isFinite(rawM) ? Math.max(0, Math.min(59, rawM)) : 0;
    const allowed = resolveAllowedDaysForRule(rule.days);
    for (let i = 0; i <= 7; i++) {
      const cand = new Date(now.getTime());
      cand.setDate(cand.getDate() + i);
      cand.setHours(tgtH, tgtM, 0, 0);
      if (allowed.has(cand.getDay()) && cand.getTime() > now.getTime()) {
        if (!bestDate || cand.getTime() < bestDate.getTime()) {
          bestDate = cand;
          bestLabel = rule.name || rule.label || '';
        }
        break;
      }
    }
  }

  if (!bestDate) {
    return { text: '', label: '' };
  }
  const hh = String(bestDate.getHours()).padStart(2, '0');
  const mm = String(bestDate.getMinutes()).padStart(2, '0');
  const hhmm = `${hh}:${mm}`;
  const overlap = countOverlappingRuleTimes(desktopRules).get(hhmm) || 0;
  return {
    text: overlap > 1 ? `${hhmm} x${overlap}` : hhmm,
    label: bestLabel,
  };
}
