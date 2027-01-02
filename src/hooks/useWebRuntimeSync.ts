import React, { useEffect, useRef } from 'react';
import type { LabDevice, PowerMode, TimerState } from '../types';
import type { BackupPreferences } from '../utils/backupHelpers';
import type { CompactWidgetDesign } from '../components/compact/CompactWidgetShared';
import type { AppLang } from '../utils/i18n';
import {
  normalizeAlarmClockSettings,
  saveAlarmClockSettings,
  type AlarmClockSettings,
} from '../utils/alarmClockHelpers';
import {
  isCppWebView2Runtime,
  type NativeAppRole,
  postCppHostRpc,
  subscribeCppHostEvents,
} from '../utils/cppWebViewBridge';
import {
  serializeRulesForCpp,
  type ScheduleRuleItem,
} from '../utils/desktopHelpers';
import { loadScheduleExceptions } from '../utils/schedulerHolidays';
import { loadPreShutdownGuards } from '../utils/preShutdownGuards';
import { useBackupRestoreSync } from './useBackupRestoreSync';

interface UseWebRuntimeSyncParams {
  viewMode: 'desktop' | 'web';
  lockedNativeRole?: NativeAppRole | null;
  timerState: TimerState;
  secondsRemaining: number;
  powerMode: PowerMode;
  setLabDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  lang: AppLang;
  isLight: boolean;
  alarmClockSettings: AlarmClockSettings;
  onAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
  applyRestoredPreferences: (p: BackupPreferences) => void;
  setWidgetDesign: (v: CompactWidgetDesign) => void;
  setWidgetWidth: (v: number) => void;
  setClockFontSize: (v: number) => void;
  setTimerFontSize: (v: number) => void;
  setWidgetOpacity: (v: number) => void;
  setMainOpacity: (v: number) => void;
  setShowCurrentTimeCompact: (v: boolean) => void;
  setSelectedFont: (v: string) => void;
  syncDraftWithBackup: (p: BackupPreferences) => void;
  addLog: (msg: string) => void;
}

export function useWebRuntimeSync(params: UseWebRuntimeSyncParams): void {
  const {
    viewMode,
    lockedNativeRole = null,
    timerState,
    secondsRemaining,
    powerMode,
    setLabDevices,
    lang,
    isLight,
    alarmClockSettings,
    onAlarmClockSettingsChange,
    applyRestoredPreferences,
    setWidgetDesign,
    setWidgetWidth,
    setClockFontSize,
    setTimerFontSize,
    setWidgetOpacity,
    setMainOpacity,
    setShowCurrentTimeCompact,
    setSelectedFont,
    syncDraftWithBackup,
    addLog,
  } = params;

  const alarmClockSettingsRef = useRef(alarmClockSettings);
  alarmClockSettingsRef.current = alarmClockSettings;
  const onAlarmClockSettingsChangeRef = useRef(onAlarmClockSettingsChange);
  onAlarmClockSettingsChangeRef.current = onAlarmClockSettingsChange;

  // Live Seat #01 (Host PC) Telemetry Sync from Web Main Controller
  useEffect(() => {
    if (viewMode !== 'web') return;
    const isRunningOrPaused = timerState === 'running' || timerState === 'paused';
    const nextPaused = timerState === 'paused';
    const nextRemaining = isRunningOrPaused ? secondsRemaining : 0;
    const nextMode = isRunningOrPaused ? powerMode : undefined;
    setLabDevices((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((d) => {
        if (!d.isSelf) return d;
        if (
          d.timerRunning === isRunningOrPaused &&
          d.timerPaused === nextPaused &&
          d.remainingSeconds === nextRemaining &&
          d.activeMode === nextMode
        ) {
          return d;
        }
        changed = true;
        return {
          ...d,
          timerRunning: isRunningOrPaused,
          timerPaused: nextPaused,
          remainingSeconds: nextRemaining,
          activeMode: nextMode,
        };
      });
      return changed ? next : prev;
    });
  }, [viewMode, timerState, secondsRemaining, powerMode, setLabDevices]);

  // Keep native desktop-top overlay synchronized if Web view is active inside WebView2
  useEffect(() => {
    if (viewMode !== 'web' || !isCppWebView2Runtime()) return;
    const isRunningOrPaused = timerState === 'running' || timerState === 'paused';
    postCppHostRpc('sync_desktop_clock', {
      enabled: alarmClockSettings.enabled,
      position: alarmClockSettings.position,
      display_mode: alarmClockSettings.displayMode,
      use_24_hour: alarmClockSettings.use24Hour,
      show_seconds: alarmClockSettings.showSeconds,
      show_date: alarmClockSettings.showDate,
      show_countdown: alarmClockSettings.showCountdown,
      show_next_alarm: alarmClockSettings.showNextAlarm,
      size: alarmClockSettings.size,
      opacity: alarmClockSettings.opacity,
      alarm_flash: alarmClockSettings.alarmFlash,
      is_light: isLight,
      lang,
      timer_running: isRunningOrPaused,
      timer_paused: timerState === 'paused',
      remaining_seconds: isRunningOrPaused ? secondsRemaining : 0,
      active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
    });
  }, [viewMode, alarmClockSettings, isLight, lang, timerState, secondsRemaining, powerMode]);

  useEffect(() => {
    if (viewMode !== 'web' || !isCppWebView2Runtime()) return;
    return subscribeCppHostEvents((payload) => {
      if (payload.event === 'desktop_clock_action') {
        const updated = normalizeAlarmClockSettings({
          ...alarmClockSettingsRef.current,
          ...(typeof payload.enabled === 'boolean' ? { enabled: payload.enabled } : {}),
          ...(typeof payload.position === 'string' ? { position: payload.position } : {}),
          ...(typeof payload.display_mode === 'string' ? { displayMode: payload.display_mode } : {}),
          ...(typeof payload.use_24_hour === 'boolean' ? { use24Hour: payload.use_24_hour } : {}),
          ...(typeof payload.show_seconds === 'boolean' ? { showSeconds: payload.show_seconds } : {}),
        });
        saveAlarmClockSettings(updated);
        onAlarmClockSettingsChangeRef.current(updated);
      }
    });
  }, [viewMode]);

  useBackupRestoreSync((snapshot) => {
    const p = snapshot.preferences;
    applyRestoredPreferences(p);
    if (p.widgetDesign) setWidgetDesign(p.widgetDesign);
    if (typeof p.widgetWidth === 'number') setWidgetWidth(p.widgetWidth);
    if (typeof p.clockFontSize === 'number') setClockFontSize(p.clockFontSize);
    if (typeof p.timerFontSize === 'number') setTimerFontSize(p.timerFontSize);
    if (typeof p.widgetOpacity === 'number') setWidgetOpacity(p.widgetOpacity);
    if (typeof p.mainOpacity === 'number') setMainOpacity(p.mainOpacity);
    if (typeof p.showCurrentTimeCompact === 'boolean') {
      setShowCurrentTimeCompact(p.showCurrentTimeCompact);
    }
    if (p.selectedFont) setSelectedFont(p.selectedFont);
    syncDraftWithBackup(p);

    if (viewMode === 'web' && isCppWebView2Runtime() && lockedNativeRole !== 'scheduler') {
      const nextDesktopRules = snapshot.desktopSchedules as unknown as ScheduleRuleItem[];
      postCppHostRpc('save_rules', { rules: serializeRulesForCpp(nextDesktopRules) });
      if (typeof p.forceCloseEnabled === 'boolean') {
        postCppHostRpc('save_agent_prefs', { force_close: p.forceCloseEnabled });
      }
      postCppHostRpc('save_schedule_exceptions', { exceptions: loadScheduleExceptions() });
      postCppHostRpc('save_pre_shutdown_guards', { guards: loadPreShutdownGuards() });
    }

    const activeLang = p.lang ?? lang;
    addLog(
      activeLang === 'en'
        ? `Backup restored live (web rules: ${snapshot.schedules.length}, favorites: ${snapshot.favorites.length}).`
        : `백업이 새로고침 없이 즉시 복원되었습니다 (웹 규칙 ${snapshot.schedules.length}건 · 즐겨찾기 ${snapshot.favorites.length}건).`
    );
  });
}
