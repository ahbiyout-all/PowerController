import { APP_VERSION, SoundTheme, ThemeType } from '../types';
import {
  ALARM_CLOCK_STORAGE_KEY,
  normalizeAlarmClockSettings,
} from './alarmClockHelpers';
import { type AppLang, LANG_STORAGE_KEY } from './i18n';
import { AUTO_CHECK_UPDATES_KEY } from './updateHelpers';
import {
  PRE_SHUTDOWN_GUARDS_STORAGE_KEY,
  sanitizePreShutdownGuardConfig,
} from './preShutdownGuards';
import {
  CUSTOM_QUICK_PRESETS_EVENT,
  CUSTOM_QUICK_PRESETS_STORAGE_KEY,
  MAX_CUSTOM_QUICK_PRESETS,
  loadCustomQuickPresets,
  sanitizeCustomQuickPresets,
} from './quickPresets';
import {
  SCHEDULE_EXCEPTIONS_EVENT,
  SCHEDULE_EXCEPTIONS_STORAGE_KEY,
  loadScheduleExceptions,
  normalizeScheduleExceptions,
} from './schedulerHolidays';
import {
  BACKUP_APP_ID,
  BACKUP_RESTORED_EVENT,
  BACKUP_SCHEMA_VERSION,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_ITEMS,
  STORAGE_KEYS,
  VALID_FONTS,
  VALID_LANGS,
  VALID_THEMES,
  normalizeBackupSoundTheme,
  WIDGET_DESIGN_MAP,
  clampInt,
  countBackupPreferences,
  resolveStorage,
  resolveWriteStorage,
  safeReadJsonArray,
  sanitizeObjectList,
  summarizeBackupSnapshot,
  type BackupApplySummary,
  type BackupPreferences,
  type BackupPreviewSummary,
  type BackupRestoreMode,
  type MergeListResult,
  type PowerControllerBackupV1,
  type ReadStorage,
  type ReadWriteStorage,
} from './backup/backupSchema';
import {
  buildBackupFilename,
  downloadBackupFile,
  mergeBackupObjectLists,
  resolveBackupMergeStats,
  serializeBackupSnapshot,
} from './backup/backupMerge';

export {
  BACKUP_APP_ID,
  BACKUP_RESTORED_EVENT,
  BACKUP_SCHEMA_VERSION,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_ITEMS,
  STORAGE_KEYS,
  countBackupPreferences,
  summarizeBackupSnapshot,
  buildBackupFilename,
  downloadBackupFile,
  mergeBackupObjectLists,
  resolveBackupMergeStats,
  serializeBackupSnapshot,
};

export type {
  BackupApplySummary,
  BackupPreferences,
  BackupPreviewSummary,
  BackupRestoreMode,
  MergeListResult,
  PowerControllerBackupV1,
};

export function createBackupSnapshot(
  appVersion: string = APP_VERSION,
  storage?: ReadStorage | null,
  now: Date = new Date()
): PowerControllerBackupV1 {
  const target = resolveStorage(storage);
  const preferences: BackupPreferences = {};

  if (target) {
    const readBool = (key: string): boolean | undefined => {
      const raw = target.getItem(key);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      return undefined;
    };
    const readClampedInt = (key: string, min: number, max: number): number | undefined => {
      const raw = target.getItem(key);
      if (raw === null) return undefined;
      const num = parseInt(raw, 10);
      return Number.isFinite(num) ? clampInt(num, min, max) : undefined;
    };

    try {
      const theme = target.getItem(STORAGE_KEYS.theme);
      if (theme && VALID_THEMES.includes(theme as ThemeType)) preferences.theme = theme as ThemeType;

      const lang = target.getItem(LANG_STORAGE_KEY);
      if (lang && VALID_LANGS.includes(lang as AppLang)) preferences.lang = lang as AppLang;

      const soundTheme = normalizeBackupSoundTheme(target.getItem(STORAGE_KEYS.soundTheme));
      if (soundTheme) {
        preferences.soundTheme = soundTheme;
      }

      const rawVol = target.getItem(STORAGE_KEYS.soundVolume);
      if (rawVol !== null) {
        const trimmedVol = rawVol.trim();
        if (trimmedVol.includes('.')) {
          const parsedFloat = Number(trimmedVol);
          if (Number.isFinite(parsedFloat)) {
            const pct = parsedFloat >= 0 && parsedFloat <= 1 ? parsedFloat * 100 : parsedFloat;
            preferences.soundVolume = clampInt(pct, 0, 100);
          }
        } else {
          const vol = readClampedInt(STORAGE_KEYS.soundVolume, 0, 100);
          if (vol !== undefined) preferences.soundVolume = vol;
        }
      }

      const hourly = readBool(STORAGE_KEYS.hourlyChime);
      if (hourly !== undefined) preferences.hourlyChime = hourly;

      const feedback = readBool(STORAGE_KEYS.soundFeedback);
      if (feedback !== undefined) preferences.soundFeedbackEnabled = feedback;

      const eco = readBool(STORAGE_KEYS.powerSavingMode);
      if (eco !== undefined) preferences.powerSavingMode = eco;

      const idleEnabled = readBool(STORAGE_KEYS.idleLockEnabled);
      if (idleEnabled !== undefined) preferences.idleLockEnabled = idleEnabled;

      const idleMin = readClampedInt(STORAGE_KEYS.idleLockMinutes, 1, 1440);
      if (idleMin !== undefined) preferences.idleLockMinutes = idleMin;

      const autoCheck = readBool(AUTO_CHECK_UPDATES_KEY);
      if (autoCheck !== undefined) preferences.autoCheckOnStartup = autoCheck;

      const alarmRaw = target.getItem(ALARM_CLOCK_STORAGE_KEY);
      if (alarmRaw) {
        try {
          preferences.alarmClock = normalizeAlarmClockSettings(JSON.parse(alarmRaw));
        } catch {
          // Ignore malformed alarmClock JSON without dropping subsequent preferences
        }
      }

      const designRaw = target.getItem(STORAGE_KEYS.widgetDesign);
      if (designRaw && WIDGET_DESIGN_MAP[designRaw]) {
        preferences.widgetDesign = WIDGET_DESIGN_MAP[designRaw];
      }

      const widgetW = readClampedInt(STORAGE_KEYS.widgetWidth, 260, 440);
      if (widgetW !== undefined) preferences.widgetWidth = widgetW;

      const clockSz = readClampedInt(STORAGE_KEYS.clockFontSize, 8, 28);
      if (clockSz !== undefined) preferences.clockFontSize = clockSz;

      const timerSz = readClampedInt(STORAGE_KEYS.timerFontSize, 16, 38);
      if (timerSz !== undefined) preferences.timerFontSize = timerSz;

      const widgetOp = readClampedInt(STORAGE_KEYS.widgetOpacity, 20, 100);
      if (widgetOp !== undefined) preferences.widgetOpacity = widgetOp;

      const mainOp = readClampedInt(STORAGE_KEYS.mainOpacity, 20, 100);
      if (mainOp !== undefined) preferences.mainOpacity = mainOp;

      const showCompactClock = readBool(STORAGE_KEYS.showCurrentTimeCompact);
      if (showCompactClock !== undefined) preferences.showCurrentTimeCompact = showCompactClock;

      const fontRaw = target.getItem(STORAGE_KEYS.selectedFont);
      if (fontRaw && VALID_FONTS.includes(fontRaw)) preferences.selectedFont = fontRaw;

      const grace = readClampedInt(STORAGE_KEYS.graceSeconds, 0, 300);
      if (grace !== undefined) preferences.graceSeconds = grace;

      const forceClose = readBool(STORAGE_KEYS.forceCloseEnabled);
      if (forceClose !== undefined) preferences.forceCloseEnabled = forceClose;

      const guardRaw = target.getItem(PRE_SHUTDOWN_GUARDS_STORAGE_KEY);
      if (guardRaw) {
        try {
          preferences.preShutdownGuards = sanitizePreShutdownGuardConfig(JSON.parse(guardRaw));
        } catch {
          // Ignore malformed preShutdownGuards JSON without dropping subsequent sections
        }
      }

      const customPresets = loadCustomQuickPresets(target);
      if (customPresets.length > 0) {
        preferences.customPresets = customPresets;
      }

      const scheduleExceptions = loadScheduleExceptions(target);
      if (scheduleExceptions.length > 0) {
        preferences.scheduleExceptions = scheduleExceptions;
      }
    } catch {
      // Skip malformed individual keys while preserving valid backup sections
    }
  }

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appId: BACKUP_APP_ID,
    appVersion,
    exportedAt: now.toISOString(),
    preferences,
    schedules: safeReadJsonArray(target, STORAGE_KEYS.webRules),
    desktopSchedules: safeReadJsonArray(target, STORAGE_KEYS.desktopRules),
    favorites: safeReadJsonArray(target, STORAGE_KEYS.favorites),
  };
}

export function parseAndValidateBackup(
  rawJson: string
): { ok: true; data: PowerControllerBackupV1 } | { ok: false; error: string } {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { ok: false, error: 'empty_payload' };
  }
  if (rawJson.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'file_too_large' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'invalid_format' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.appId !== BACKUP_APP_ID) return { ok: false, error: 'unsupported_app' };
  if (obj.schemaVersion !== BACKUP_SCHEMA_VERSION) return { ok: false, error: 'unsupported_schema' };

  const rawPrefs =
    obj.preferences && typeof obj.preferences === 'object' && !Array.isArray(obj.preferences)
      ? (obj.preferences as Record<string, unknown>)
      : {};

  const preferences: BackupPreferences = {};
  if (typeof rawPrefs.theme === 'string' && VALID_THEMES.includes(rawPrefs.theme as ThemeType)) {
    preferences.theme = rawPrefs.theme as ThemeType;
  }
  if (typeof rawPrefs.lang === 'string' && VALID_LANGS.includes(rawPrefs.lang as AppLang)) {
    preferences.lang = rawPrefs.lang as AppLang;
  }
  const parsedSoundTheme = normalizeBackupSoundTheme(rawPrefs.soundTheme);
  if (parsedSoundTheme) {
    preferences.soundTheme = parsedSoundTheme;
  }
  if (typeof rawPrefs.soundVolume === 'number' && Number.isFinite(rawPrefs.soundVolume)) {
    preferences.soundVolume = clampInt(rawPrefs.soundVolume, 0, 100);
  }
  if (typeof rawPrefs.hourlyChime === 'boolean') preferences.hourlyChime = rawPrefs.hourlyChime;
  if (typeof rawPrefs.soundFeedbackEnabled === 'boolean') {
    preferences.soundFeedbackEnabled = rawPrefs.soundFeedbackEnabled;
  }
  if (typeof rawPrefs.powerSavingMode === 'boolean') preferences.powerSavingMode = rawPrefs.powerSavingMode;
  if (typeof rawPrefs.idleLockEnabled === 'boolean') preferences.idleLockEnabled = rawPrefs.idleLockEnabled;
  if (typeof rawPrefs.idleLockMinutes === 'number' && Number.isFinite(rawPrefs.idleLockMinutes)) {
    preferences.idleLockMinutes = clampInt(rawPrefs.idleLockMinutes, 1, 1440);
  }
  if (typeof rawPrefs.autoCheckOnStartup === 'boolean') {
    preferences.autoCheckOnStartup = rawPrefs.autoCheckOnStartup;
  }
  if (rawPrefs.alarmClock && typeof rawPrefs.alarmClock === 'object' && !Array.isArray(rawPrefs.alarmClock)) {
    preferences.alarmClock = normalizeAlarmClockSettings(rawPrefs.alarmClock);
  }
  if (typeof rawPrefs.widgetDesign === 'string' && WIDGET_DESIGN_MAP[rawPrefs.widgetDesign]) {
    preferences.widgetDesign = WIDGET_DESIGN_MAP[rawPrefs.widgetDesign];
  }
  if (typeof rawPrefs.widgetWidth === 'number' && Number.isFinite(rawPrefs.widgetWidth)) {
    preferences.widgetWidth = clampInt(rawPrefs.widgetWidth, 260, 440);
  }
  if (typeof rawPrefs.clockFontSize === 'number' && Number.isFinite(rawPrefs.clockFontSize)) {
    preferences.clockFontSize = clampInt(rawPrefs.clockFontSize, 8, 28);
  }
  if (typeof rawPrefs.timerFontSize === 'number' && Number.isFinite(rawPrefs.timerFontSize)) {
    preferences.timerFontSize = clampInt(rawPrefs.timerFontSize, 16, 38);
  }
  if (typeof rawPrefs.widgetOpacity === 'number' && Number.isFinite(rawPrefs.widgetOpacity)) {
    preferences.widgetOpacity = clampInt(rawPrefs.widgetOpacity, 20, 100);
  }
  if (typeof rawPrefs.mainOpacity === 'number' && Number.isFinite(rawPrefs.mainOpacity)) {
    preferences.mainOpacity = clampInt(rawPrefs.mainOpacity, 20, 100);
  }
  if (typeof rawPrefs.showCurrentTimeCompact === 'boolean') {
    preferences.showCurrentTimeCompact = rawPrefs.showCurrentTimeCompact;
  }
  if (typeof rawPrefs.selectedFont === 'string' && VALID_FONTS.includes(rawPrefs.selectedFont)) {
    preferences.selectedFont = rawPrefs.selectedFont;
  }
  if (typeof rawPrefs.graceSeconds === 'number' && Number.isFinite(rawPrefs.graceSeconds)) {
    preferences.graceSeconds = clampInt(rawPrefs.graceSeconds, 0, 300);
  }
  if (typeof rawPrefs.forceCloseEnabled === 'boolean') {
    preferences.forceCloseEnabled = rawPrefs.forceCloseEnabled;
  }
  if (
    rawPrefs.preShutdownGuards &&
    typeof rawPrefs.preShutdownGuards === 'object' &&
    !Array.isArray(rawPrefs.preShutdownGuards)
  ) {
    preferences.preShutdownGuards = sanitizePreShutdownGuardConfig(rawPrefs.preShutdownGuards);
  }
  if (Array.isArray(rawPrefs.customPresets)) {
    preferences.customPresets = sanitizeCustomQuickPresets(rawPrefs.customPresets);
  }
  if (Array.isArray(rawPrefs.scheduleExceptions)) {
    preferences.scheduleExceptions = normalizeScheduleExceptions(rawPrefs.scheduleExceptions);
  }

  return {
    ok: true,
    data: {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      appId: BACKUP_APP_ID,
      appVersion: typeof obj.appVersion === 'string' ? obj.appVersion.slice(0, 32) : APP_VERSION,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt.slice(0, 64) : new Date().toISOString(),
      preferences,
      schedules: sanitizeObjectList(obj.schedules),
      desktopSchedules: sanitizeObjectList(obj.desktopSchedules),
      favorites: sanitizeObjectList(obj.favorites),
    },
  };
}

export function applyBackupSnapshot(
  snapshot: PowerControllerBackupV1,
  storage?: ReadWriteStorage | null,
  options?: { mode?: BackupRestoreMode }
): BackupApplySummary {
  const mode: BackupRestoreMode = options?.mode === 'merge' ? 'merge' : 'replace';
  const target = resolveWriteStorage(storage);
  let appliedPreferences = 0;

  let nextSchedules = snapshot.schedules;
  let nextDesktopSchedules = snapshot.desktopSchedules;
  let nextFavorites = snapshot.favorites;
  let addedWebRules = snapshot.schedules.length;
  let addedDesktopRules = snapshot.desktopSchedules.length;
  let addedFavorites = snapshot.favorites.length;
  let updatedWebRules = 0;
  let updatedDesktopRules = 0;
  let updatedFavorites = 0;

  if (target) {
    const p = snapshot.preferences;
    try {
      const write = (key: string, value: string) => {
        target.setItem(key, value);
        appliedPreferences++;
      };
      if (p.theme) write(STORAGE_KEYS.theme, p.theme);
      if (p.lang) write(LANG_STORAGE_KEY, p.lang);
      if (p.soundTheme) write(STORAGE_KEYS.soundTheme, p.soundTheme);
      if (typeof p.soundVolume === 'number') write(STORAGE_KEYS.soundVolume, String(clampInt(p.soundVolume, 0, 100)));
      if (typeof p.hourlyChime === 'boolean') write(STORAGE_KEYS.hourlyChime, p.hourlyChime ? 'true' : 'false');
      if (typeof p.soundFeedbackEnabled === 'boolean') {
        write(STORAGE_KEYS.soundFeedback, p.soundFeedbackEnabled ? 'true' : 'false');
      }
      if (typeof p.powerSavingMode === 'boolean') {
        write(STORAGE_KEYS.powerSavingMode, p.powerSavingMode ? 'true' : 'false');
      }
      if (typeof p.idleLockEnabled === 'boolean') {
        write(STORAGE_KEYS.idleLockEnabled, p.idleLockEnabled ? 'true' : 'false');
      }
      if (typeof p.idleLockMinutes === 'number') {
        write(STORAGE_KEYS.idleLockMinutes, String(clampInt(p.idleLockMinutes, 1, 1440)));
      }
      if (typeof p.autoCheckOnStartup === 'boolean') {
        write(AUTO_CHECK_UPDATES_KEY, p.autoCheckOnStartup ? 'true' : 'false');
      }
      if (p.alarmClock) {
        write(ALARM_CLOCK_STORAGE_KEY, JSON.stringify(normalizeAlarmClockSettings(p.alarmClock)));
      }
      if (p.widgetDesign && WIDGET_DESIGN_MAP[p.widgetDesign]) {
        write(STORAGE_KEYS.widgetDesign, WIDGET_DESIGN_MAP[p.widgetDesign]);
      }
      if (typeof p.widgetWidth === 'number') {
        write(STORAGE_KEYS.widgetWidth, String(clampInt(p.widgetWidth, 260, 440)));
      }
      if (typeof p.clockFontSize === 'number') {
        write(STORAGE_KEYS.clockFontSize, String(clampInt(p.clockFontSize, 8, 28)));
      }
      if (typeof p.timerFontSize === 'number') {
        write(STORAGE_KEYS.timerFontSize, String(clampInt(p.timerFontSize, 16, 38)));
      }
      if (typeof p.widgetOpacity === 'number') {
        write(STORAGE_KEYS.widgetOpacity, String(clampInt(p.widgetOpacity, 20, 100)));
      }
      if (typeof p.mainOpacity === 'number') {
        write(STORAGE_KEYS.mainOpacity, String(clampInt(p.mainOpacity, 20, 100)));
      }
      if (typeof p.showCurrentTimeCompact === 'boolean') {
        write(STORAGE_KEYS.showCurrentTimeCompact, p.showCurrentTimeCompact ? 'true' : 'false');
      }
      if (p.selectedFont && VALID_FONTS.includes(p.selectedFont)) {
        write(STORAGE_KEYS.selectedFont, p.selectedFont);
      }
      if (typeof p.graceSeconds === 'number') {
        write(STORAGE_KEYS.graceSeconds, String(clampInt(p.graceSeconds, 0, 300)));
      }
      if (typeof p.forceCloseEnabled === 'boolean') {
        write(STORAGE_KEYS.forceCloseEnabled, p.forceCloseEnabled ? 'true' : 'false');
      }
      if (p.preShutdownGuards) {
        write(
          PRE_SHUTDOWN_GUARDS_STORAGE_KEY,
          JSON.stringify(sanitizePreShutdownGuardConfig(p.preShutdownGuards))
        );
      }
      let nextCustomPresetsForEvent = Array.isArray(p.customPresets) ? sanitizeCustomQuickPresets(p.customPresets) : null;
      if (nextCustomPresetsForEvent) {
        if (mode === 'merge') {
          const existingPresets = loadCustomQuickPresets(target);
          const mergedRes = mergeBackupObjectLists(
            existingPresets as unknown as Record<string, unknown>[],
            nextCustomPresetsForEvent as unknown as Record<string, unknown>[]
          );
          nextCustomPresetsForEvent = sanitizeCustomQuickPresets(mergedRes.merged).slice(0, MAX_CUSTOM_QUICK_PRESETS);
        }
        write(CUSTOM_QUICK_PRESETS_STORAGE_KEY, JSON.stringify(nextCustomPresetsForEvent));
      }

      let nextScheduleExceptions = Array.isArray(p.scheduleExceptions)
        ? normalizeScheduleExceptions(p.scheduleExceptions)
        : null;
      if (nextScheduleExceptions) {
        if (mode === 'merge') {
          const existingExceptions = loadScheduleExceptions(target);
          const mergedExc = mergeBackupObjectLists(
            existingExceptions as unknown as Record<string, unknown>[],
            nextScheduleExceptions as unknown as Record<string, unknown>[]
          );
          nextScheduleExceptions = normalizeScheduleExceptions(mergedExc.merged);
        }
        write(SCHEDULE_EXCEPTIONS_STORAGE_KEY, JSON.stringify(nextScheduleExceptions));
      }

      if (mode === 'merge') {
        const webRes = mergeBackupObjectLists(safeReadJsonArray(target, STORAGE_KEYS.webRules), snapshot.schedules);
        const deskRes = mergeBackupObjectLists(
          safeReadJsonArray(target, STORAGE_KEYS.desktopRules),
          snapshot.desktopSchedules
        );
        const favRes = mergeBackupObjectLists(safeReadJsonArray(target, STORAGE_KEYS.favorites), snapshot.favorites);
        nextSchedules = webRes.merged;
        nextDesktopSchedules = deskRes.merged;
        nextFavorites = favRes.merged;
        addedWebRules = webRes.added;
        addedDesktopRules = deskRes.added;
        addedFavorites = favRes.added;
        updatedWebRules = webRes.updated;
        updatedDesktopRules = deskRes.updated;
        updatedFavorites = favRes.updated;
      }

      target.setItem(STORAGE_KEYS.webRules, JSON.stringify(nextSchedules));
      target.setItem(STORAGE_KEYS.desktopRules, JSON.stringify(nextDesktopSchedules));
      target.setItem(STORAGE_KEYS.favorites, JSON.stringify(nextFavorites));
    } catch {
      // Ignore storage quota failures cleanly
    }
  }

  const effectiveSnapshot: PowerControllerBackupV1 = {
    ...snapshot,
    schedules: nextSchedules,
    desktopSchedules: nextDesktopSchedules,
    favorites: nextFavorites,
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BACKUP_RESTORED_EVENT, { detail: effectiveSnapshot }));
    window.dispatchEvent(new CustomEvent('power:auto-update-prefs-changed'));
    if (Array.isArray(snapshot.preferences?.customPresets)) {
      const eventPresets = target ? loadCustomQuickPresets(target) : sanitizeCustomQuickPresets(snapshot.preferences.customPresets);
      window.dispatchEvent(new CustomEvent(CUSTOM_QUICK_PRESETS_EVENT, { detail: eventPresets }));
    }
    if (Array.isArray(snapshot.preferences?.scheduleExceptions)) {
      const eventExceptions = target
        ? loadScheduleExceptions(target)
        : normalizeScheduleExceptions(snapshot.preferences.scheduleExceptions);
      window.dispatchEvent(new CustomEvent(SCHEDULE_EXCEPTIONS_EVENT, { detail: eventExceptions }));
    }
  }

  return {
    mode,
    appliedPreferences,
    webRulesCount: nextSchedules.length,
    desktopRulesCount: nextDesktopSchedules.length,
    favoritesCount: nextFavorites.length,
    addedWebRules,
    addedDesktopRules,
    addedFavorites,
    updatedWebRules,
    updatedDesktopRules,
    updatedFavorites,
  };
}
