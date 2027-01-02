import { useState, useEffect, useCallback } from 'react';
import { ThemeType, SoundTheme, APP_VERSION } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { WEB_THEME_CONFIGS, applyWebThemeStyles } from '../utils/themeConfigs';
import {
  loadAlarmClockSettings,
  saveAlarmClockSettings,
  type AlarmClockSettings,
} from '../utils/alarmClockHelpers';
import {
  AutoUpdatePrefs,
  AutoUpdateStatusSnapshot,
  UPDATE_STATUS_SYNC_EVENT,
  loadAutoUpdatePrefs,
  saveAutoUpdatePrefs,
} from '../utils/updateHelpers';
import {
  AppLang,
  getInitialLanguage,
  saveLanguagePreference,
  clearLanguagePreference,
  syncDocumentLanguage,
} from '../utils/i18n';
import { isCppWebView2Runtime, NativeAppRole, postCppHostRpc } from '../utils/cppWebViewBridge';
import type { BackupPreferences } from '../utils/backupHelpers';
import type { WebNotificationType } from './useWebLogsAndNotifications';

interface UseWebAppPreferencesOptions {
  lockedNativeRole: NativeAppRole | null;
  addLog: (msg: string) => void;
  triggerNotification: (message: string, type?: WebNotificationType) => void;
}

export function useWebAppPreferences({
  lockedNativeRole,
  addLog,
  triggerNotification,
}: UseWebAppPreferencesOptions) {
  const [{ lang: initialLang, source: initialLangSource }] = useState(() => getInitialLanguage());
  const [lang, setLang] = useState<AppLang>(initialLang);
  const [langSource, setLangSource] = useState<'auto' | 'manual'>(initialLangSource);
  const [licenseModalLang, setLicenseModalLang] = useState<AppLang>(initialLang);
  const [webAutoUpdatePrefs, setWebAutoUpdatePrefs] = useState<AutoUpdatePrefs>(() => loadAutoUpdatePrefs());
  const [webUpdateStatus, setWebUpdateStatus] = useState<AutoUpdateStatusSnapshot>({
    isChecking: false,
    hasUpdate: false,
    latestTag: '',
    checkError: null,
    manifestWarning: null,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPrefsChanged = () => setWebAutoUpdatePrefs(loadAutoUpdatePrefs());
    const onStatusSync = (ev: Event) => {
      const detail = (ev as CustomEvent<AutoUpdateStatusSnapshot>).detail;
      if (detail && typeof detail === 'object') {
        setWebUpdateStatus({
          isChecking: Boolean(detail.isChecking),
          hasUpdate: Boolean(detail.hasUpdate),
          latestTag: typeof detail.latestTag === 'string' ? detail.latestTag : '',
          checkError: typeof detail.checkError === 'string' ? detail.checkError : null,
          manifestWarning: typeof detail.manifestWarning === 'string' ? detail.manifestWarning : null,
        });
      }
    };
    window.addEventListener('power:auto-update-prefs-changed', onPrefsChanged);
    window.addEventListener(UPDATE_STATUS_SYNC_EVENT, onStatusSync);
    return () => {
      window.removeEventListener('power:auto-update-prefs-changed', onPrefsChanged);
      window.removeEventListener(UPDATE_STATUS_SYNC_EVENT, onStatusSync);
    };
  }, []);

  useEffect(() => {
    syncDocumentLanguage(lang, APP_VERSION, lockedNativeRole);
  }, [lang, lockedNativeRole]);

  const handleLangChange = useCallback(
    (newLang: AppLang) => {
      setLang(newLang);
      setLangSource('manual');
      saveLanguagePreference(newLang);
      setLicenseModalLang(newLang);
      addLog(newLang === 'en' ? 'Language switched to English (Manual).' : '언어가 한국어(수동)로 변경되었습니다.');
    },
    [addLog]
  );

  const handleResetLangAuto = useCallback(() => {
    const detected = clearLanguagePreference();
    setLang(detected);
    setLangSource('auto');
    setLicenseModalLang(detected);
    addLog(
      detected === 'en'
        ? 'Language reset to browser auto-detection (English).'
        : '브라우저 기본 언어 자동 감지(한국어)로 복원되었습니다.'
    );
  }, [addLog]);

  // Idle Auto-Lock Desktop Settings & State
  const [idleLockEnabled, setIdleLockEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_idle_lock_enabled');
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const [idleLockMinutes, setIdleLockMinutes] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_idle_lock_minutes');
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? Math.min(1440, parsed) : 5;
    } catch {
      return 5;
    }
  });

  // Theme & Window properties (Initial startup defaults cleanly to Cozy Beige)
  const [theme, setTheme] = useState<ThemeType>(() => {
    try {
      const v3DefaultApplied = localStorage.getItem('power_theme_v3_default_applied');
      if (!v3DefaultApplied) {
        localStorage.setItem('power_theme', 'beige');
        localStorage.setItem('power_theme_v3_default_applied', '1');
        return 'beige';
      }
      const saved = localStorage.getItem('power_theme') as ThemeType;
      return saved && ['dark', 'gray', 'white', 'beige'].includes(saved) ? saved : 'beige';
    } catch {
      return 'beige';
    }
  });

  const [alwaysOnTop, setAlwaysOnTop] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_always_on_top');
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const [alarmClockSettings, setAlarmClockSettings] = useState<AlarmClockSettings>(() =>
    loadAlarmClockSettings()
  );

  const handleAlarmClockSettingsChange = useCallback((next: AlarmClockSettings) => {
    setAlarmClockSettings(next);
    saveAlarmClockSettings(next);
  }, []);

  const [soundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_sound_enabled');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [soundTheme, setSoundTheme] = useState<SoundTheme>(() => {
    try {
      const saved = localStorage.getItem('power_sound_theme');
      return (saved as SoundTheme) || 'classic';
    } catch {
      return 'classic';
    }
  });

  const [soundVolume, setSoundVolume] = useState<number>(() => soundEngine.getVolume());
  const [prevVolume, setPrevVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_sound_prev_volume');
      const parsed = saved !== null ? parseInt(saved, 10) : NaN;
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.min(100, Math.max(10, parsed));
      }
      return soundEngine.getVolume() > 0 ? soundEngine.getVolume() : 80;
    } catch {
      return 80;
    }
  });

  const handleToggleMuteAll = useCallback(() => {
    if (soundVolume > 0) {
      const currentVol = soundVolume;
      setPrevVolume(currentVol);
      try {
        localStorage.setItem('power_sound_prev_volume', String(currentVol));
      } catch {}
      soundEngine.setVolume(0);
      setSoundVolume(0);
      triggerNotification(
        lang === 'en'
          ? 'All sounds muted (Volume set to 0%)'
          : '모든 효과음 및 알림이 음소거되었습니다 (볼륨 0%).',
        'info'
      );
    } else {
      const restoreVol = prevVolume > 0 ? prevVolume : 80;
      soundEngine.setVolume(restoreVol);
      setSoundVolume(restoreVol);
      triggerNotification(
        lang === 'en'
          ? `Sound restored to ${restoreVol}%`
          : `사운드 볼륨이 ${restoreVol}%로 원복되었습니다.`,
        'success'
      );
    }
  }, [lang, prevVolume, soundVolume, triggerNotification]);

  const [soundFeedbackEnabled, setSoundFeedbackEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_sound_feedback');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [hourlyChime, setHourlyChime] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_hourly_chime');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [startupTasksAlert, setStartupTasksAlert] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_startup_tasks_alert');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [lowBatteryAlert, setLowBatteryAlert] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_low_battery_alert');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [powerSavingMode, setPowerSavingMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_saving_mode');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  // Custom Warning Timing settings
  const [warningTimes] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('power_warning_times');
      return saved ? JSON.parse(saved) : [10, 60];
    } catch {
      return [10, 60];
    }
  });

  // Custom Grace Warning Duration settings
  const [graceSeconds, setGraceSeconds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_grace_seconds');
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) && parsed >= 0 ? Math.min(300, parsed) : 10;
    } catch {
      return 10;
    }
  });

  // Force close apps flag (Windows /f param) - Enabled by default
  const [forceCloseEnabled, setForceCloseEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_force_close_enabled');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const handleToggleForceClose = useCallback(() => {
    setForceCloseEnabled((prev) => {
      const updated = !prev;
      try {
        localStorage.setItem('power_force_close_enabled', updated ? 'true' : 'false');
      } catch {}
      if (lang === 'en') {
        addLog(`Force Close apps flag (/f): ${updated ? 'Enabled' : 'Disabled'}`);
      } else {
        addLog(`실행 중인 앱 강제 종료 플래그 (/f): ${updated ? '활성화됨 (기본)' : '비활성화됨'}`);
      }
      return updated;
    });
  }, [addLog, lang]);

  const currentThemeConfig = WEB_THEME_CONFIGS[theme];
  const isLight = ['white', 'beige'].includes(theme);

  const handleThemeChange = useCallback(
    (newTheme: ThemeType) => {
      setTheme(newTheme);
      try {
        localStorage.setItem('power_theme', newTheme);
      } catch {}
      applyWebThemeStyles(newTheme);
      const themeName =
        lang === 'en'
          ? newTheme === 'dark'
            ? 'Windows 11 Fluent Dark'
            : newTheme === 'gray'
            ? 'Simple Gray'
            : newTheme === 'white'
            ? 'Clean White'
            : 'Cozy Beige'
          : WEB_THEME_CONFIGS[newTheme].name;
      addLog(lang === 'en' ? `Theme modified: [${themeName}]` : `테마 변경 완료: [${themeName}]`);
    },
    [addLog, lang]
  );

  const cycleTheme = useCallback(() => {
    const list: ThemeType[] = ['dark', 'gray', 'white', 'beige'];
    const nextIdx = (list.indexOf(theme) + 1) % list.length;
    handleThemeChange(list[nextIdx]);
  }, [handleThemeChange, theme]);

  const toggleAlwaysOnTop = useCallback(() => {
    const updated = !alwaysOnTop;
    setAlwaysOnTop(updated);
    try {
      localStorage.setItem('power_always_on_top', String(updated));
    } catch {}
    if (lang === 'en') {
      addLog(updated ? 'Compact floating widget mode activated.' : 'Explorer desktop view restored.');
    } else {
      addLog(updated ? '컴팩트 플로팅 위젯 모드 활성화.' : '탐색기 데스크톱 뷰 복구.');
    }
  }, [addLog, alwaysOnTop, lang]);

  // Initialize Theme and Startup Log
  useEffect(() => {
    addLog(
      lang === 'en'
        ? 'System Sleep & Power Control Explorer fully loaded.'
        : '시스템 수면 전원 제어 탐색기 로드 완료.'
    );
    addLog(
      (lang === 'en' ? 'Current Time: ' : '현재 시간: ') +
        new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR')
    );

    let initialTheme: ThemeType = 'beige';
    try {
      const v3DefaultApplied = localStorage.getItem('power_theme_v3_default_applied');
      if (!v3DefaultApplied) {
        localStorage.setItem('power_theme', 'beige');
        localStorage.setItem('power_theme_v3_default_applied', '1');
      } else {
        const saved = localStorage.getItem('power_theme') as ThemeType;
        if (saved && ['dark', 'gray', 'white', 'beige'].includes(saved)) {
          initialTheme = saved;
        }
      }
    } catch {}
    setTheme(initialTheme);
    applyWebThemeStyles(initialTheme);
  }, []);

  const applyRestoredPreferences = useCallback((p: BackupPreferences) => {
    if (p.theme) {
      setTheme(p.theme);
      applyWebThemeStyles(p.theme);
    }
    if (p.lang) {
      setLang(p.lang);
      setLangSource('manual');
      setLicenseModalLang(p.lang);
    }
    if (p.soundTheme) {
      setSoundTheme(p.soundTheme);
    }
    if (typeof p.soundVolume === 'number') {
      setSoundVolume(p.soundVolume);
      soundEngine.setVolume(p.soundVolume);
    }
    if (typeof p.soundFeedbackEnabled === 'boolean') {
      setSoundFeedbackEnabled(p.soundFeedbackEnabled);
    }
    if (typeof p.hourlyChime === 'boolean') {
      setHourlyChime(p.hourlyChime);
    }
    if (typeof p.powerSavingMode === 'boolean') {
      setPowerSavingMode(p.powerSavingMode);
    }
    if (typeof p.idleLockEnabled === 'boolean') {
      setIdleLockEnabled(p.idleLockEnabled);
    }
    if (typeof p.idleLockMinutes === 'number') {
      setIdleLockMinutes(p.idleLockMinutes);
    }
    if (p.alarmClock) {
      setAlarmClockSettings(p.alarmClock);
    }
    if (typeof p.graceSeconds === 'number') {
      setGraceSeconds(p.graceSeconds);
    }
    if (typeof p.forceCloseEnabled === 'boolean') {
      setForceCloseEnabled(p.forceCloseEnabled);
    }
    setWebAutoUpdatePrefs(loadAutoUpdatePrefs());
  }, []);

  const handleAutoCheckUpdatesChange = useCallback(
    (enabled: boolean) => {
      const next = saveAutoUpdatePrefs({ autoCheckOnStartup: enabled });
      setWebAutoUpdatePrefs(next);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('power:auto-update-prefs-changed'));
      }
      if (isCppWebView2Runtime()) {
        const sent = postCppHostRpc('set_auto_update_check', { enabled });
        if (!sent) {
          addLog(
            lang === 'en'
              ? 'Warning: Could not sync auto-update preference to desktop host.'
              : '경고: 데스크톱 호스트에 자동 업데이트 설정을 전달하지 못했습니다.'
          );
        }
      }
      addLog(
        lang === 'en'
          ? `Auto-check updates on startup: ${enabled ? 'Enabled' : 'Disabled'}.`
          : `시작 시 자동 업데이트 확인: ${enabled ? '활성화됨' : '비활성화됨'}.`
      );
    },
    [addLog, lang]
  );

  const handleClearSkippedUpdate = useCallback(() => {
    const next = saveAutoUpdatePrefs({ skippedVersion: '' });
    setWebAutoUpdatePrefs(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('power:auto-update-prefs-changed'));
    }
    addLog(
      lang === 'en'
        ? 'Cleared skipped update version.'
        : '건너뛴 업데이트 버전 설정이 초기화되었습니다.'
    );
  }, [addLog, lang]);

  const handleOpenUpdateModal = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('power:open-update-modal'));
    }
  }, []);

  const playWarningTick = useCallback(() => {
    soundEngine.play(soundTheme, 'warningTick');
  }, [soundTheme]);

  const playAlertChime = useCallback(() => {
    soundEngine.play(soundTheme, 'preview');
  }, [soundTheme]);

  const playChime = useCallback(() => {
    soundEngine.play(soundTheme, 'hourlyChime');
  }, [soundTheme]);

  const playTimerAlarmSound = useCallback(() => {
    soundEngine.play(soundTheme, 'timerAlarm');
  }, [soundTheme]);

  return {
    initialLang,
    lang,
    langSource,
    licenseModalLang,
    setLicenseModalLang,
    handleLangChange,
    handleResetLangAuto,
    webAutoUpdatePrefs,
    webUpdateStatus,
    handleAutoCheckUpdatesChange,
    handleClearSkippedUpdate,
    handleOpenUpdateModal,
    idleLockEnabled,
    setIdleLockEnabled,
    idleLockMinutes,
    setIdleLockMinutes,
    theme,
    setTheme,
    currentThemeConfig,
    isLight,
    handleThemeChange,
    cycleTheme,
    alwaysOnTop,
    toggleAlwaysOnTop,
    alarmClockSettings,
    handleAlarmClockSettingsChange,
    soundEnabled,
    soundTheme,
    setSoundTheme,
    soundVolume,
    setSoundVolume,
    prevVolume,
    handleToggleMuteAll,
    soundFeedbackEnabled,
    setSoundFeedbackEnabled,
    hourlyChime,
    setHourlyChime,
    startupTasksAlert,
    setStartupTasksAlert,
    lowBatteryAlert,
    setLowBatteryAlert,
    powerSavingMode,
    setPowerSavingMode,
    warningTimes,
    graceSeconds,
    setGraceSeconds,
    forceCloseEnabled,
    setForceCloseEnabled,
    handleToggleForceClose,
    applyRestoredPreferences,
    playWarningTick,
    playAlertChime,
    playChime,
    playTimerAlarmSound,
  };
}
