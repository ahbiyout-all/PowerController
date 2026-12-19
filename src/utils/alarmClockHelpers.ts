import type { AppLang } from './i18n';

export type AlarmClockPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
export type AlarmClockSize = 'sm' | 'md' | 'lg';
export type AlarmClockDisplayMode = 'docked' | 'floating';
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
  position: 'top-right',
  displayMode: 'docked',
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
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
];

const VALID_SIZES: ReadonlyArray<AlarmClockSize> = ['sm', 'md', 'lg'];
const VALID_DISPLAY_MODES: ReadonlyArray<AlarmClockDisplayMode> = ['docked', 'floating'];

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
    return normalizeAlarmClockSettings(JSON.parse(raw));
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
