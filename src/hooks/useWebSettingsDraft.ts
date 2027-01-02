import { useState, useCallback } from 'react';
import type { DraftSettingsState } from '../components/WebSettingsModal';
import type { ThemeType, SoundTheme } from '../types';
import type { CompactWidgetDesign } from '../components/compact/CompactWidgetShared';
import type { AppLang } from '../utils/i18n';
import type { BackupPreferences } from '../utils/backupHelpers';
import { soundEngine } from '../utils/soundEngine';
import { applyWebThemeStyles } from '../utils/themeConfigs';
import { isWebSettingsDirty } from '../utils/uxHelpers';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import type { WebNotificationType } from './useWebLogsAndNotifications';

interface UseWebSettingsDraftOptions {
  lang: AppLang;
  langSource?: 'auto' | 'manual';
  onLangChange?: (nextLang: AppLang) => void;
  onResetLangAuto?: () => void;
  addLog: (msg: string) => void;
  triggerNotification: (message: string, type?: WebNotificationType) => void;
  theme: ThemeType;
  setTheme: (v: ThemeType) => void;
  soundTheme: SoundTheme;
  setSoundTheme: (v: SoundTheme) => void;
  soundVolume: number;
  setSoundVolume: (v: number) => void;
  soundFeedbackEnabled: boolean;
  setSoundFeedbackEnabled: (v: boolean) => void;
  showCurrentTimeCompact: boolean;
  setShowCurrentTimeCompact: (v: boolean) => void;
  widgetOpacity: number;
  setWidgetOpacity: (v: number) => void;
  mainOpacity: number;
  setMainOpacity: (v: number) => void;
  selectedFont: string;
  setSelectedFont: (v: string) => void;
  graceSeconds: number;
  setGraceSeconds: (v: number) => void;
  hourlyChime: boolean;
  setHourlyChime: (v: boolean) => void;
  startupTasksAlert: boolean;
  setStartupTasksAlert: (v: boolean) => void;
  lowBatteryAlert: boolean;
  setLowBatteryAlert: (v: boolean) => void;
  powerSavingMode: boolean;
  setPowerSavingMode: (v: boolean) => void;
  widgetDesign: CompactWidgetDesign;
  setWidgetDesign: (v: CompactWidgetDesign) => void;
  widgetWidth: number;
  setWidgetWidth: (v: number) => void;
  clockFontSize: number;
  setClockFontSize: (v: number) => void;
  timerFontSize: number;
  setTimerFontSize: (v: number) => void;
  forceCloseEnabled: boolean;
  setForceCloseEnabled: (v: boolean) => void;
  idleLockEnabled: boolean;
  setIdleLockEnabled: (v: boolean) => void;
  idleLockMinutes: number;
  setIdleLockMinutes: (v: number) => void;
  networkReceiveEnabled: boolean;
  handleNetworkReceiveChange: (enabled: boolean) => boolean | void | Promise<boolean | void>;
  hostAuthToken: string;
  handleApplySiteSecret: (secret: string) => Promise<{ ok: boolean; message: string }>;
  alarmClockSettings: AlarmClockSettings;
  onAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
}

export function useWebSettingsDraft(opts: UseWebSettingsDraftOptions) {
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [draftSettings, setDraftSettings] = useState<DraftSettingsState | null>(null);

  const currentSnapshot: DraftSettingsState = {
    theme: opts.theme,
    soundTheme: opts.soundTheme,
    soundVolume: opts.soundVolume,
    soundFeedbackEnabled: opts.soundFeedbackEnabled,
    showCurrentTimeCompact: opts.showCurrentTimeCompact,
    widgetOpacity: opts.widgetOpacity,
    mainOpacity: opts.mainOpacity,
    selectedFont: opts.selectedFont,
    graceSeconds: opts.graceSeconds,
    hourlyChime: opts.hourlyChime,
    startupTasksAlert: opts.startupTasksAlert,
    lowBatteryAlert: opts.lowBatteryAlert,
    powerSavingMode: opts.powerSavingMode,
    widgetDesign: opts.widgetDesign,
    widgetWidth: opts.widgetWidth,
    clockFontSize: opts.clockFontSize,
    timerFontSize: opts.timerFontSize,
    forceCloseEnabled: opts.forceCloseEnabled,
    idleLockEnabled: opts.idleLockEnabled,
    idleLockMinutes: opts.idleLockMinutes,
    networkReceiveEnabled: opts.networkReceiveEnabled,
    hostAuthToken: '',
    alarmClockSettings: opts.alarmClockSettings,
    lang: opts.lang,
    langSource: opts.langSource ?? 'auto',
  };

  const handleOpenSettings = () => {
    setDraftSettings(currentSnapshot);
    setIsSettingsOpen(true);
  };

  const handleCancelSettings = useCallback(() => {
    setIsSettingsOpen(false);
  }, []);

  const handleConfirmSettings = async () => {
    if (!draftSettings) {
      setIsSettingsOpen(false);
      return;
    }
    if (draftSettings.hostAuthToken.trim().length > 0 && draftSettings.hostAuthToken !== opts.hostAuthToken) {
      const secretRes = await opts.handleApplySiteSecret(draftSettings.hostAuthToken);
      if (!secretRes.ok) {
        opts.triggerNotification(secretRes.message, 'error');
        return;
      }
    }
    if (draftSettings.networkReceiveEnabled !== opts.networkReceiveEnabled) {
      const receiveOk = await opts.handleNetworkReceiveChange(draftSettings.networkReceiveEnabled);
      if (receiveOk === false) {
        return;
      }
    }
    const baseLangSource = opts.langSource ?? 'auto';
    if (draftSettings.langSource === 'auto' && baseLangSource !== 'auto') {
      opts.onResetLangAuto?.();
    } else if (
      draftSettings.lang &&
      (draftSettings.lang !== opts.lang || (draftSettings.langSource && draftSettings.langSource !== baseLangSource))
    ) {
      opts.onLangChange?.(draftSettings.lang);
    }
    const safeSetStorage = (key: string, value: string) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        // Ignore storage quota or security restriction errors
      }
    };

    if (draftSettings.theme !== opts.theme) {
      opts.setTheme(draftSettings.theme);
      safeSetStorage('power_theme', draftSettings.theme);
      applyWebThemeStyles(draftSettings.theme);
    }
    if (draftSettings.soundTheme !== opts.soundTheme) {
      opts.setSoundTheme(draftSettings.soundTheme);
      safeSetStorage('power_sound_theme', draftSettings.soundTheme);
    }
    if (draftSettings.soundVolume !== opts.soundVolume) {
      opts.setSoundVolume(draftSettings.soundVolume);
      soundEngine.setVolume(draftSettings.soundVolume);
    }
    if (draftSettings.soundFeedbackEnabled !== opts.soundFeedbackEnabled) {
      opts.setSoundFeedbackEnabled(draftSettings.soundFeedbackEnabled);
      safeSetStorage('power_sound_feedback', draftSettings.soundFeedbackEnabled ? 'true' : 'false');
    }
    if (draftSettings.showCurrentTimeCompact !== opts.showCurrentTimeCompact) {
      opts.setShowCurrentTimeCompact(draftSettings.showCurrentTimeCompact);
      safeSetStorage(
        'power_show_current_time_compact',
        draftSettings.showCurrentTimeCompact ? 'true' : 'false'
      );
    }
    if (draftSettings.widgetOpacity !== opts.widgetOpacity) {
      opts.setWidgetOpacity(draftSettings.widgetOpacity);
      safeSetStorage('power_widget_opacity', draftSettings.widgetOpacity.toString());
    }
    if (draftSettings.mainOpacity !== opts.mainOpacity) {
      opts.setMainOpacity(draftSettings.mainOpacity);
      safeSetStorage('power_main_opacity', draftSettings.mainOpacity.toString());
    }
    if (draftSettings.selectedFont !== opts.selectedFont) {
      opts.setSelectedFont(draftSettings.selectedFont);
      safeSetStorage('power_selected_font', draftSettings.selectedFont);
    }
    if (draftSettings.graceSeconds !== opts.graceSeconds) {
      opts.setGraceSeconds(draftSettings.graceSeconds);
      safeSetStorage('power_grace_seconds', draftSettings.graceSeconds.toString());
    }
    if (draftSettings.hourlyChime !== opts.hourlyChime) {
      opts.setHourlyChime(draftSettings.hourlyChime);
      safeSetStorage('power_hourly_chime', draftSettings.hourlyChime ? 'true' : 'false');
    }
    if (draftSettings.startupTasksAlert !== opts.startupTasksAlert) {
      opts.setStartupTasksAlert(draftSettings.startupTasksAlert);
      safeSetStorage('power_startup_tasks_alert', draftSettings.startupTasksAlert ? 'true' : 'false');
    }
    if (draftSettings.lowBatteryAlert !== opts.lowBatteryAlert) {
      opts.setLowBatteryAlert(draftSettings.lowBatteryAlert);
      safeSetStorage('power_low_battery_alert', draftSettings.lowBatteryAlert ? 'true' : 'false');
    }
    if (draftSettings.powerSavingMode !== opts.powerSavingMode) {
      opts.setPowerSavingMode(draftSettings.powerSavingMode);
      safeSetStorage('power_saving_mode', draftSettings.powerSavingMode ? 'true' : 'false');
    }
    if (draftSettings.widgetDesign !== opts.widgetDesign) {
      opts.setWidgetDesign(draftSettings.widgetDesign);
      safeSetStorage('power_widget_design', draftSettings.widgetDesign);
    }
    if (draftSettings.widgetWidth !== opts.widgetWidth) {
      opts.setWidgetWidth(draftSettings.widgetWidth);
      safeSetStorage('power_widget_width', draftSettings.widgetWidth.toString());
    }
    if (draftSettings.clockFontSize !== opts.clockFontSize) {
      opts.setClockFontSize(draftSettings.clockFontSize);
      safeSetStorage('power_clock_font_size', draftSettings.clockFontSize.toString());
    }
    if (draftSettings.timerFontSize !== opts.timerFontSize) {
      opts.setTimerFontSize(draftSettings.timerFontSize);
      safeSetStorage('power_timer_font_size', draftSettings.timerFontSize.toString());
    }
    if (draftSettings.forceCloseEnabled !== opts.forceCloseEnabled) {
      opts.setForceCloseEnabled(draftSettings.forceCloseEnabled);
      safeSetStorage('power_force_close_enabled', draftSettings.forceCloseEnabled ? 'true' : 'false');
    }
    if (draftSettings.idleLockEnabled !== opts.idleLockEnabled) {
      opts.setIdleLockEnabled(draftSettings.idleLockEnabled);
      safeSetStorage('power_idle_lock_enabled', draftSettings.idleLockEnabled ? 'true' : 'false');
    }
    if (draftSettings.idleLockMinutes !== opts.idleLockMinutes) {
      opts.setIdleLockMinutes(draftSettings.idleLockMinutes);
      safeSetStorage('power_idle_lock_minutes', draftSettings.idleLockMinutes.toString());
    }
    if (
      draftSettings.alarmClockSettings &&
      JSON.stringify(draftSettings.alarmClockSettings) !== JSON.stringify(opts.alarmClockSettings)
    ) {
      opts.onAlarmClockSettingsChange(draftSettings.alarmClockSettings);
    }

    opts.addLog(
      opts.lang === 'en'
        ? 'Settings preferences applied and saved successfully.'
        : '환경 설정이 성공적으로 저장 및 적용되었습니다.'
    );
    opts.triggerNotification(opts.lang === 'en' ? 'Settings applied!' : '설정이 저장되었습니다!', 'success');
    setIsSettingsOpen(false);
  };

  const syncDraftWithBackup = useCallback((p: BackupPreferences) => {
    setDraftSettings((prev) =>
      prev
        ? {
            ...prev,
            theme: p.theme ?? prev.theme,
            soundTheme: p.soundTheme ?? prev.soundTheme,
            soundVolume: typeof p.soundVolume === 'number' ? p.soundVolume : prev.soundVolume,
            soundFeedbackEnabled:
              typeof p.soundFeedbackEnabled === 'boolean' ? p.soundFeedbackEnabled : prev.soundFeedbackEnabled,
            hourlyChime: typeof p.hourlyChime === 'boolean' ? p.hourlyChime : prev.hourlyChime,
            powerSavingMode: typeof p.powerSavingMode === 'boolean' ? p.powerSavingMode : prev.powerSavingMode,
            idleLockEnabled: typeof p.idleLockEnabled === 'boolean' ? p.idleLockEnabled : prev.idleLockEnabled,
            idleLockMinutes: typeof p.idleLockMinutes === 'number' ? p.idleLockMinutes : prev.idleLockMinutes,
            widgetDesign: p.widgetDesign ?? prev.widgetDesign,
            widgetWidth: typeof p.widgetWidth === 'number' ? p.widgetWidth : prev.widgetWidth,
            clockFontSize: typeof p.clockFontSize === 'number' ? p.clockFontSize : prev.clockFontSize,
            timerFontSize: typeof p.timerFontSize === 'number' ? p.timerFontSize : prev.timerFontSize,
            widgetOpacity: typeof p.widgetOpacity === 'number' ? p.widgetOpacity : prev.widgetOpacity,
            mainOpacity: typeof p.mainOpacity === 'number' ? p.mainOpacity : prev.mainOpacity,
            showCurrentTimeCompact:
              typeof p.showCurrentTimeCompact === 'boolean'
                ? p.showCurrentTimeCompact
                : prev.showCurrentTimeCompact,
            selectedFont: p.selectedFont ?? prev.selectedFont,
            graceSeconds: typeof p.graceSeconds === 'number' ? p.graceSeconds : prev.graceSeconds,
            forceCloseEnabled:
              typeof p.forceCloseEnabled === 'boolean' ? p.forceCloseEnabled : prev.forceCloseEnabled,
            alarmClockSettings: p.alarmClock ?? prev.alarmClockSettings,
            lang: p.lang ?? prev.lang,
            langSource: p.lang ? 'manual' : prev.langSource,
          }
        : prev
    );
  }, []);

  const hasUnsavedChanges = isWebSettingsDirty(draftSettings, currentSnapshot);

  return {
    isSettingsOpen,
    draftSettings,
    setDraftSettings,
    handleOpenSettings,
    handleCancelSettings,
    handleConfirmSettings,
    syncDraftWithBackup,
    hasUnsavedChanges,
  };
}
