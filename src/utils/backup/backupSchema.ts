import { SoundTheme, ThemeType } from '../../types';
import type { AlarmClockSettings } from '../alarmClockHelpers';
import type { AppLang } from '../i18n';
import type { CompactWidgetDesign } from '../../components/compact/CompactWidgetShared';
import type { PreShutdownGuardConfig } from '../preShutdownGuards';
import type { CustomQuickPreset } from '../quickPresets';
import type { ScheduleExceptionEntry } from '../schedulerHolidays';

export const BACKUP_SCHEMA_VERSION = 1 as const;
export const BACKUP_APP_ID = 'PowerController' as const;
export const BACKUP_RESTORED_EVENT = 'power:backup-restored' as const;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
export const MAX_BACKUP_ITEMS = 500;

export type BackupRestoreMode = 'replace' | 'merge';

export const STORAGE_KEYS = {
  theme: 'power_theme',
  soundTheme: 'power_sound_theme',
  soundVolume: 'power_sound_volume',
  hourlyChime: 'power_hourly_chime',
  soundFeedback: 'power_sound_feedback',
  powerSavingMode: 'power_saving_mode',
  idleLockEnabled: 'power_idle_lock_enabled',
  idleLockMinutes: 'power_idle_lock_minutes',
  widgetDesign: 'power_widget_design',
  widgetWidth: 'power_widget_width',
  clockFontSize: 'power_clock_font_size',
  timerFontSize: 'power_timer_font_size',
  widgetOpacity: 'power_widget_opacity',
  mainOpacity: 'power_main_opacity',
  showCurrentTimeCompact: 'power_show_current_time_compact',
  selectedFont: 'power_selected_font',
  graceSeconds: 'power_grace_seconds',
  forceCloseEnabled: 'power_force_close_enabled',
  webRules: 'system_power_scheduler_rules_v2',
  desktopRules: 'power_desktop_schedule_rules',
  favorites: 'system_power_favorites',
  preShutdownGuards: 'power_pre_shutdown_guards_v1',
} as const;

export const VALID_THEMES: ReadonlyArray<ThemeType> = ['dark', 'gray', 'white', 'beige'];
export const VALID_LANGS: ReadonlyArray<AppLang> = ['ko', 'en'];
export const VALID_SOUND_THEMES: ReadonlyArray<SoundTheme> = ['classic', 'urgent'];

const LEGACY_SOUND_THEME_MAP: Record<string, SoundTheme> = {
  classic: 'classic',
  urgent: 'urgent',
  marimba: 'classic',
  crystal: 'classic',
  scifi: 'classic',
  westminster: 'classic',
  bubble: 'classic',
};

export function normalizeBackupSoundTheme(raw: unknown): SoundTheme | undefined {
  if (typeof raw !== 'string') return undefined;
  return LEGACY_SOUND_THEME_MAP[raw];
}
export const WIDGET_DESIGN_MAP: Record<string, CompactWidgetDesign> = {
  standard: 'standard',
  cyber: 'standard',
  cyber_hud: 'standard',
  slim: 'minimal_bar',
  minimal_bar: 'minimal_bar',
  retro: 'standard',
  retro_led: 'standard',
  minimal: 'standard',
  clean_card: 'standard',
};
export const VALID_FONTS: ReadonlyArray<string> = [
  'font-sans',
  'font-display',
  'font-mono',
  'font-serif',
  'font-segoe',
  'font-malgun',
  'font-dotum',
  'font-gulim',
  'font-batang',
  'font-gungsuh',
  'font-consolas',
  'font-arial',
  'font-tahoma',
  'font-calibri',
];

export interface BackupPreferences {
  theme?: ThemeType;
  lang?: AppLang;
  soundTheme?: SoundTheme;
  soundVolume?: number;
  hourlyChime?: boolean;
  soundFeedbackEnabled?: boolean;
  powerSavingMode?: boolean;
  idleLockEnabled?: boolean;
  idleLockMinutes?: number;
  autoCheckOnStartup?: boolean;
  alarmClock?: AlarmClockSettings;
  widgetDesign?: CompactWidgetDesign;
  widgetWidth?: number;
  clockFontSize?: number;
  timerFontSize?: number;
  widgetOpacity?: number;
  mainOpacity?: number;
  showCurrentTimeCompact?: boolean;
  selectedFont?: string;
  graceSeconds?: number;
  forceCloseEnabled?: boolean;
  preShutdownGuards?: PreShutdownGuardConfig;
  customPresets?: CustomQuickPreset[];
  scheduleExceptions?: ScheduleExceptionEntry[];
}

export interface PowerControllerBackupV1 {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  appId: typeof BACKUP_APP_ID;
  appVersion: string;
  exportedAt: string;
  preferences: BackupPreferences;
  schedules: Record<string, unknown>[];
  desktopSchedules: Record<string, unknown>[];
  favorites: Record<string, unknown>[];
}

export interface BackupApplySummary {
  mode: BackupRestoreMode;
  appliedPreferences: number;
  webRulesCount: number;
  desktopRulesCount: number;
  favoritesCount: number;
  addedWebRules: number;
  addedDesktopRules: number;
  addedFavorites: number;
  updatedWebRules: number;
  updatedDesktopRules: number;
  updatedFavorites: number;
}

export interface BackupPreviewSummary {
  appVersion: string;
  exportedAt: string;
  preferenceCount: number;
  webRulesCount: number;
  desktopRulesCount: number;
  favoritesCount: number;
  theme?: ThemeType;
  lang?: AppLang;
  soundTheme?: SoundTheme;
  soundVolume?: number;
  alarmClockEnabled?: boolean;
  widgetDesign?: CompactWidgetDesign;
  graceSeconds?: number;
  forceCloseEnabled?: boolean;
  preShutdownGuardEnabled?: boolean;
  preShutdownGuardAppsCount?: number;
  customPresetsCount?: number;
  scheduleExceptionsCount?: number;
}

export interface MergeListResult {
  merged: Record<string, unknown>[];
  added: number;
  updated: number;
  total: number;
}

export type ReadStorage = Pick<Storage, 'getItem'>;
export type ReadWriteStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function resolveStorage(storage?: ReadStorage | null): ReadStorage | null {
  if (storage !== undefined) return storage;
  return typeof window !== 'undefined' ? window.localStorage : null;
}

export function resolveWriteStorage(storage?: ReadWriteStorage | null): ReadWriteStorage | null {
  if (storage !== undefined) return storage;
  return typeof window !== 'undefined' ? window.localStorage : null;
}

export function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function countBackupPreferences(p: BackupPreferences = {}): number {
  let count = 0;
  if (p.theme) count++;
  if (p.lang) count++;
  if (p.soundTheme) count++;
  if (typeof p.soundVolume === 'number') count++;
  if (typeof p.hourlyChime === 'boolean') count++;
  if (typeof p.soundFeedbackEnabled === 'boolean') count++;
  if (typeof p.powerSavingMode === 'boolean') count++;
  if (typeof p.idleLockEnabled === 'boolean') count++;
  if (typeof p.idleLockMinutes === 'number') count++;
  if (typeof p.autoCheckOnStartup === 'boolean') count++;
  if (p.alarmClock) count++;
  if (p.widgetDesign) count++;
  if (typeof p.widgetWidth === 'number') count++;
  if (typeof p.clockFontSize === 'number') count++;
  if (typeof p.timerFontSize === 'number') count++;
  if (typeof p.widgetOpacity === 'number') count++;
  if (typeof p.mainOpacity === 'number') count++;
  if (typeof p.showCurrentTimeCompact === 'boolean') count++;
  if (p.selectedFont) count++;
  if (typeof p.graceSeconds === 'number') count++;
  if (typeof p.forceCloseEnabled === 'boolean') count++;
  if (p.preShutdownGuards) count++;
  if (Array.isArray(p.customPresets)) count++;
  if (Array.isArray(p.scheduleExceptions)) count++;
  return count;
}

export function summarizeBackupSnapshot(snapshot: PowerControllerBackupV1): BackupPreviewSummary {
  const p = snapshot.preferences || {};
  return {
    appVersion: snapshot.appVersion,
    exportedAt: snapshot.exportedAt,
    preferenceCount: countBackupPreferences(p),
    webRulesCount: snapshot.schedules.length,
    desktopRulesCount: snapshot.desktopSchedules.length,
    favoritesCount: snapshot.favorites.length,
    theme: p.theme,
    lang: p.lang,
    soundTheme: p.soundTheme,
    soundVolume: p.soundVolume,
    alarmClockEnabled: p.alarmClock ? p.alarmClock.enabled : undefined,
    widgetDesign: p.widgetDesign,
    graceSeconds: p.graceSeconds,
    forceCloseEnabled: p.forceCloseEnabled,
    preShutdownGuardEnabled: p.preShutdownGuards ? p.preShutdownGuards.enabled : undefined,
    preShutdownGuardAppsCount: p.preShutdownGuards ? p.preShutdownGuards.protectedApps.length : undefined,
    customPresetsCount: Array.isArray(p.customPresets) ? p.customPresets.length : undefined,
    scheduleExceptionsCount: Array.isArray(p.scheduleExceptions) ? p.scheduleExceptions.length : undefined,
  };
}

export function sanitizePlainValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return null;
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizePlainValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (v !== undefined) {
        out[k] = sanitizePlainValue(v, depth + 1);
      }
    }
    return out;
  }
  return null;
}

export function sanitizeObjectList(raw: unknown): Record<string, unknown>[] {
  if (!Array.isArray(raw)) return [];
  const list: Record<string, unknown>[] = [];
  for (const item of raw) {
    if (list.length >= MAX_BACKUP_ITEMS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const cleaned = sanitizePlainValue(item, 0);
    if (cleaned && typeof cleaned === 'object' && !Array.isArray(cleaned)) {
      list.push(cleaned as Record<string, unknown>);
    }
  }
  return list;
}

export function safeReadJsonArray(storage: ReadStorage | null, key: string): Record<string, unknown>[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    return sanitizeObjectList(JSON.parse(raw));
  } catch {
    return [];
  }
}
