import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  ShieldAlert,
  Info,
  X,
} from 'lucide-react';
import {
  PowerMode,
  TimerState,
  ThemeType,
  SoundTheme,
  ExplorerFolder,
  LabDevice,
  APP_VERSION,
  DEVELOPER_NAME,
  COPYRIGHT_OWNER,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  COMPANY_URL,
  COMPANY_NAME_KO,
  COMPANY_NAME_EN,
} from './types';
import { soundEngine } from './utils/soundEngine';
import PowerSimulator from './components/PowerSimulator';
import AdvancedScheduler from './components/AdvancedScheduler';
import CompactWidget, { CompactWidgetDesign } from './components/CompactWidget';
import StartupTodayTasksModal from './components/StartupTodayTasksModal';
import DesktopAppView, { DesktopWindowType } from './components/DesktopAppView';
import { LabNetworkFleetPanel } from './components/LabNetworkFleetPanel';
import { CommercialLicenseModal } from './components/CommercialLicenseModal';
import { LicenseTermsModal } from './components/LicenseTermsModal';
import { WebSettingsModal, DraftSettingsState } from './components/WebSettingsModal';
import { WebTimerControlTab } from './components/WebTimerControlTab';
import { LowBatteryWarningToast } from './components/LowBatteryWarningToast';
import { WebDashboardTopBanner, WebExplorerHeader } from './components/WebExplorerHeader';
import { WebLogsTab } from './components/WebLogsTab';
import { WebExplorerFooter } from './components/WebExplorerFooter';
import { TopRightAlarmClock } from './components/TopRightAlarmClock';
import {
  loadAlarmClockSettings,
  saveAlarmClockSettings,
  type AlarmClockSettings,
} from './utils/alarmClockHelpers';
import { WEB_THEME_CONFIGS, applyWebThemeStyles } from './utils/themeConfigs';
import {
  formatWebTimeStr,
  formatWebDurationLabel,
  getPowerModeLabel as resolvePowerModeLabel,
  getExplorerFolderLabel,
  getFontDisplayLabel,
} from './utils/webPowerHelpers';
import { useSystemTelemetry } from './hooks/useSystemTelemetry';
import { useCommercialSecurity } from './hooks/useCommercialSecurity';
import { useWebSafetyMonitors } from './hooks/useWebSafetyMonitors';
import {
  shouldShowFinalWarningOverlay,
  computeExtendedRemainingSeconds,
} from './utils/timerHelpers';
import { isWebSettingsDirty } from './utils/uxHelpers';
import { FinalWarningOverlay } from './components/FinalWarningOverlay';
import { DesktopSessionLockOverlay } from './components/DesktopSessionLockOverlay';
import {
  detectNativeAppRole,
  invokeCppHostRpc,
  isCppWebView2Runtime,
  NativeAppRole,
  postCppHostRpc,
} from './utils/cppWebViewBridge';
import {
  AppLang,
  getInitialLanguage,
  saveLanguagePreference,
  clearLanguagePreference,
  syncDocumentLanguage,
} from './utils/i18n';

export default function App() {
  const [lockedNativeRole, setLockedNativeRole] = useState<NativeAppRole | null>(() => detectNativeAppRole());
  const [viewMode, setViewMode] = useState<'desktop' | 'web'>('desktop');

  const [{ lang: initialLang, source: initialLangSource }] = useState(() => getInitialLanguage());
  const [lang, setLang] = useState<AppLang>(initialLang);
  const [langSource, setLangSource] = useState<'auto' | 'manual'>(initialLangSource);

  useEffect(() => {
    syncDocumentLanguage(lang, APP_VERSION, lockedNativeRole);
  }, [lang, lockedNativeRole]);

  const handleLangChange = (newLang: AppLang) => {
    setLang(newLang);
    setLangSource('manual');
    saveLanguagePreference(newLang);
    setLicenseModalLang(newLang);
    addLog(newLang === 'en' ? 'Language switched to English (Manual).' : '언어가 한국어(수동)로 변경되었습니다.');
  };

  const handleResetLangAuto = () => {
    const detected = clearLanguagePreference();
    setLang(detected);
    setLangSource('auto');
    setLicenseModalLang(detected);
    addLog(
      detected === 'en'
        ? 'Language reset to browser auto-detection (English).'
        : '브라우저 기본 언어 자동 감지(한국어)로 복원되었습니다.'
    );
  };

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
      return saved ? parseInt(saved, 10) : 5;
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
      return (saved && ['dark', 'gray', 'white', 'beige'].includes(saved)) ? saved : 'beige';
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
  const handleAlarmClockSettingsChange = (next: AlarmClockSettings) => {
    setAlarmClockSettings(next);
    saveAlarmClockSettings(next);
  };
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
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
      return saved !== null ? Math.max(10, parseInt(saved, 10)) : (soundEngine.getVolume() > 0 ? soundEngine.getVolume() : 80);
    } catch {
      return 80;
    }
  });

  const handleToggleMuteAll = () => {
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
  };
  const [soundFeedbackEnabled, setSoundFeedbackEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_sound_feedback');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  // Hourly Chime & Startup alert states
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

  const [desktopTimerActive, setDesktopTimerActive] = useState<boolean>(false);
  const [desktopTabRequest, setDesktopTabRequest] = useState<{ tab: 'control' | 'scheduler' | 'history' | 'settings'; nonce: number } | null>(null);

  // Compact Widget Customizer States
  const [widgetDesign, setWidgetDesign] = useState<CompactWidgetDesign>(() => {
    const legacyMap: Record<string, CompactWidgetDesign> = {
      standard: 'standard',
      cyber: 'cyber_hud',
      cyber_hud: 'cyber_hud',
      slim: 'minimal_bar',
      minimal_bar: 'minimal_bar',
      retro: 'retro_led',
      retro_led: 'retro_led',
      minimal: 'clean_card',
      clean_card: 'clean_card',
    };
    try {
      const saved = localStorage.getItem('power_widget_design');
      return (saved && legacyMap[saved]) || 'standard';
    } catch {
      return 'standard';
    }
  });

  const [widgetWidth, setWidgetWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_widget_width');
      return saved ? parseInt(saved, 10) : 340;
    } catch {
      return 340;
    }
  });

  const [clockFontSize, setClockFontSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_clock_font_size');
      return saved ? parseInt(saved, 10) : 11;
    } catch {
      return 11;
    }
  });

  const [timerFontSize, setTimerFontSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_timer_font_size');
      return saved ? parseInt(saved, 10) : 24;
    } catch {
      return 24;
    }
  });

  // Settings Modal State and Buffered Draft State
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [draftSettings, setDraftSettings] = useState<DraftSettingsState | null>(null);
  const [isLicenseOpen, setIsLicenseOpen] = useState<boolean>(false);
  const [licenseModalLang, setLicenseModalLang] = useState<AppLang>(initialLang);

  // Custom Warning Timing settings
  const [warningTimes] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('power_warning_times');
      return saved ? JSON.parse(saved) : [10, 60]; // default: 10 seconds, 1 min (60s)
    } catch {
      return [10, 60];
    }
  });

  // Custom Grace Warning Duration settings
  const [graceSeconds, setGraceSeconds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_grace_seconds');
      return saved ? parseInt(saved) : 10;
    } catch {
      return 10;
    }
  });

  // Force close apps flag (Windows /f param) - Enabled by default
  const [forceCloseEnabled, setForceCloseEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_force_close_enabled');
      return saved !== null ? saved === 'true' : true; // Default: Enabled (true)
    } catch {
      return true;
    }
  });

  const handleToggleForceClose = () => {
    setForceCloseEnabled(prev => {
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
  };
  
  // Navigation & Explorer layout properties
  const [activeFolder, setActiveFolder] = useState<ExplorerFolder>('timer');
  const [desktopActiveWindow, setDesktopActiveWindow] = useState<DesktopWindowType>(() =>
    detectNativeAppRole() === 'scheduler' ? 'network' : 'main'
  );
  const [labDevices, setLabDevices] = useState<LabDevice[]>([]);
  const [selectedLabIps, setSelectedLabIps] = useState<string[]>([]);

  const {
    networkReceiveEnabled,
    hostAuthToken,
    schedulerAuthToken,
    masterRecoveryKey,
    setMasterRecoveryKey,
    deviceHwid,
    licenseInfo,
    isCommercialLicenseOpen,
    setIsCommercialLicenseOpen,
    replayStats,
    securityAuditEvents,
    remoteControlLogs,
    appendRemoteControlLog,
    clearRemoteControlLogs,
    handleNetworkReceiveChange,
    handleHostAuthTokenChange,
    handleSchedulerAuthTokenChange,
    handleApplySiteSecret,
    recordSecurityAuditEvent,
    handleActivateCommercialLicense,
    handleIssueDemoLicenseKey,
    handleResetToTrialLicense,
    handleReplayGuardTest,
    hostControlBridge,
  } = useCommercialSecurity({
    lang,
    initialLang,
    soundEnabled,
    soundTheme,
    addLog: (msg) => addLog(msg),
    triggerNotification: (message, type) => triggerNotification(message, type),
    getPowerModeLabel: (mode) => getPowerModeKorean(mode),
    onRemoteLockDesktop: () => setIsDesktopLocked(true),
    onRemotePowerMode: (mode) => setPowerMode(mode),
    onRemoteTimerIdle: () => setTimerState('idle'),
    onHostRoleDetected: (role) => {
      setLockedNativeRole(role);
      setDesktopActiveWindow(role === 'scheduler' ? 'network' : 'main');
    },
  });

  // Core Timer logic
  const [powerMode, setPowerMode] = useState<PowerMode>('shutdown');
  const [runType, setRunType] = useState<'timer' | 'schedule'>('timer');
  const [timerState, setTimerState] = useState<TimerState>('idle');
  const [totalSeconds, setTotalSeconds] = useState<number>(1800); // Default 30 mins (1800s)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(1800);
  const [finalWarningDismissed, setFinalWarningDismissed] = useState<boolean>(false);

  useEffect(() => {
    if (timerState !== 'running' || secondsRemaining > 10) {
      setFinalWarningDismissed(false);
    }
  }, [timerState, secondsRemaining]);

  // Manual inputs
  const [inputH, setInputH] = useState<number>(0);
  const [inputM, setInputM] = useState<number>(30);
  const [inputS, setInputS] = useState<number>(0);

  // Terminal Logs
  const [logs, setLogs] = useState<string[]>([]);

  // Simulation View
  const [showSimulator, setShowSimulator] = useState<boolean>(false);

  // Custom Notification state
  const [notification, setNotification] = useState<{ message: string; type: 'info' | 'error' | 'success' } | null>(null);

  const triggerNotification = (message: string, type: 'info' | 'error' | 'success' = 'info') => {
    setNotification({ message, type });
  };

  // Live Seat #01 (Host PC) Telemetry Sync from Web Main Controller
  useEffect(() => {
    if (viewMode !== 'web') return;
    const isRunningOrPaused = timerState === 'running' || timerState === 'paused';
    setLabDevices(prev =>
      prev.map(d =>
        d.isSelf
          ? {
              ...d,
              timerRunning: isRunningOrPaused,
              timerPaused: timerState === 'paused',
              remainingSeconds: isRunningOrPaused ? secondsRemaining : 0,
              activeMode: isRunningOrPaused ? powerMode : undefined,
            }
          : d
      )
    );
  }, [viewMode, timerState, secondsRemaining, powerMode]);

  // Real-time System Telemetry from C++20 Win32 host or Backend API
  const systemStatus = useSystemTelemetry(3000);

  const {
    currentTimeText,
    isDesktopLocked,
    setIsDesktopLocked,
    unlockDesktopManually,
    lowBatteryToast,
    dismissLowBatteryToast,
    todayTasksModalOpen,
    setTodayTasksModalOpen,
    todayTasks,
  } = useWebSafetyMonitors({
    lang,
    soundEnabled,
    soundTheme,
    hourlyChime,
    startupTasksAlert,
    lowBatteryAlert,
    idleLockEnabled,
    idleLockMinutes,
    timerState,
    desktopTimerActive,
    systemStatus,
    addLog: (msg) => addLog(msg),
    triggerNotification: (message, type) => triggerNotification(message, type),
  });

  // Compact floating widget background opacity state (30 to 100)
  const [widgetOpacity, setWidgetOpacity] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_widget_opacity');
      return saved ? parseInt(saved, 10) : 100;
    } catch {
      return 100;
    }
  });

  // Option to show current time in compact always-on-top window
  const [showCurrentTimeCompact, setShowCurrentTimeCompact] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_show_current_time_compact');
      return saved ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  // Main window background opacity state (20 to 100)
  const [mainOpacity, setMainOpacity] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_main_opacity');
      return saved ? parseInt(saved, 10) : 100;
    } catch {
      return 100;
    }
  });

  // Active App Font style ('font-sans', 'font-display', 'font-mono', 'font-serif')
  const [selectedFont, setSelectedFont] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('power_selected_font');
      return saved || 'font-malgun';
    } catch {
      return 'font-malgun';
    }
  });

  // Timer Ref for precision interval
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const currentThemeConfig = WEB_THEME_CONFIGS[theme];
  const isLight = ['white', 'beige'].includes(theme);

  const timerStateStatusLabels = {
    running: lang === 'ko' ? '카운트다운 중' : 'Running',
    paused: lang === 'ko' ? '중지됨' : 'Paused',
    idle: lang === 'ko' ? '대기중' : 'Idle',
  };
  const scheduledTimePrefix = lang === 'ko' ? '예정 시간:' : 'Scheduled Time:';

  const applyThemeStyles = applyWebThemeStyles;

  const handleThemeChange = (newTheme: ThemeType) => {
    setTheme(newTheme);
    localStorage.setItem('power_theme', newTheme);
    applyThemeStyles(newTheme);
    const themeName = lang === 'en' 
      ? (newTheme === 'dark' ? 'Windows 11 Fluent Dark' : newTheme === 'gray' ? 'Simple Gray' : newTheme === 'white' ? 'Clean White' : 'Cozy Beige')
      : WEB_THEME_CONFIGS[newTheme].name;
    addLog(lang === 'en' ? `Theme modified: [${themeName}]` : `테마 변경 완료: [${themeName}]`);
  };

  // Initialize Theme and Log
  useEffect(() => {
    addLog(lang === 'en' ? 'System Sleep & Power Control Explorer fully loaded.' : '시스템 수면 전원 제어 탐색기 로드 완료.');
    addLog((lang === 'en' ? 'Current Time: ' : '현재 시간: ') + new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR'));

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
    applyThemeStyles(initialTheme);
  }, []);

  // Settings Open, Cancel, Confirm handlers
  const handleOpenSettings = () => {
    setDraftSettings({
      theme,
      soundTheme,
      soundVolume,
      soundFeedbackEnabled,
      showCurrentTimeCompact,
      widgetOpacity,
      mainOpacity,
      selectedFont,
      graceSeconds,
      hourlyChime,
      startupTasksAlert,
      lowBatteryAlert,
      powerSavingMode,
      widgetDesign,
      widgetWidth,
      clockFontSize,
      timerFontSize,
      forceCloseEnabled,
      idleLockEnabled,
      idleLockMinutes,
      networkReceiveEnabled,
      hostAuthToken
    });
    setIsSettingsOpen(true);
  };

  const handleCancelSettings = () => {
    // Revert without applying
    setIsSettingsOpen(false);
  };

  const handleConfirmSettings = () => {
    if (!draftSettings) {
      setIsSettingsOpen(false);
      return;
    }
    if (draftSettings.theme !== theme) {
      setTheme(draftSettings.theme);
      localStorage.setItem('power_theme', draftSettings.theme);
      applyThemeStyles(draftSettings.theme);
    }
    if (draftSettings.soundTheme !== soundTheme) {
      setSoundTheme(draftSettings.soundTheme);
      localStorage.setItem('power_sound_theme', draftSettings.soundTheme);
    }
    if (draftSettings.soundVolume !== soundVolume) {
      setSoundVolume(draftSettings.soundVolume);
      soundEngine.setVolume(draftSettings.soundVolume);
    }
    if (draftSettings.soundFeedbackEnabled !== soundFeedbackEnabled) {
      setSoundFeedbackEnabled(draftSettings.soundFeedbackEnabled);
      localStorage.setItem('power_sound_feedback', draftSettings.soundFeedbackEnabled ? 'true' : 'false');
    }
    if (draftSettings.showCurrentTimeCompact !== showCurrentTimeCompact) {
      setShowCurrentTimeCompact(draftSettings.showCurrentTimeCompact);
      localStorage.setItem('power_show_current_time_compact', draftSettings.showCurrentTimeCompact ? 'true' : 'false');
    }
    if (draftSettings.widgetOpacity !== widgetOpacity) {
      setWidgetOpacity(draftSettings.widgetOpacity);
      localStorage.setItem('power_widget_opacity', draftSettings.widgetOpacity.toString());
    }
    if (draftSettings.mainOpacity !== mainOpacity) {
      setMainOpacity(draftSettings.mainOpacity);
      localStorage.setItem('power_main_opacity', draftSettings.mainOpacity.toString());
    }
    if (draftSettings.selectedFont !== selectedFont) {
      setSelectedFont(draftSettings.selectedFont);
      localStorage.setItem('power_selected_font', draftSettings.selectedFont);
    }
    if (draftSettings.graceSeconds !== graceSeconds) {
      setGraceSeconds(draftSettings.graceSeconds);
      localStorage.setItem('power_grace_seconds', draftSettings.graceSeconds.toString());
    }
    if (draftSettings.hourlyChime !== hourlyChime) {
      setHourlyChime(draftSettings.hourlyChime);
      localStorage.setItem('power_hourly_chime', draftSettings.hourlyChime ? 'true' : 'false');
    }
    if (draftSettings.startupTasksAlert !== startupTasksAlert) {
      setStartupTasksAlert(draftSettings.startupTasksAlert);
      localStorage.setItem('power_startup_tasks_alert', draftSettings.startupTasksAlert ? 'true' : 'false');
    }
    if (draftSettings.lowBatteryAlert !== lowBatteryAlert) {
      setLowBatteryAlert(draftSettings.lowBatteryAlert);
      localStorage.setItem('power_low_battery_alert', draftSettings.lowBatteryAlert ? 'true' : 'false');
    }
    if (draftSettings.powerSavingMode !== powerSavingMode) {
      setPowerSavingMode(draftSettings.powerSavingMode);
      localStorage.setItem('power_saving_mode', draftSettings.powerSavingMode ? 'true' : 'false');
    }
    if (draftSettings.widgetDesign !== widgetDesign) {
      setWidgetDesign(draftSettings.widgetDesign);
      localStorage.setItem('power_widget_design', draftSettings.widgetDesign);
    }
    if (draftSettings.widgetWidth !== widgetWidth) {
      setWidgetWidth(draftSettings.widgetWidth);
      localStorage.setItem('power_widget_width', draftSettings.widgetWidth.toString());
    }
    if (draftSettings.clockFontSize !== clockFontSize) {
      setClockFontSize(draftSettings.clockFontSize);
      localStorage.setItem('power_clock_font_size', draftSettings.clockFontSize.toString());
    }
    if (draftSettings.timerFontSize !== timerFontSize) {
      setTimerFontSize(draftSettings.timerFontSize);
      localStorage.setItem('power_timer_font_size', draftSettings.timerFontSize.toString());
    }
    if (draftSettings.forceCloseEnabled !== forceCloseEnabled) {
      setForceCloseEnabled(draftSettings.forceCloseEnabled);
      localStorage.setItem('power_force_close_enabled', draftSettings.forceCloseEnabled ? 'true' : 'false');
    }
    if (draftSettings.idleLockEnabled !== idleLockEnabled) {
      setIdleLockEnabled(draftSettings.idleLockEnabled);
      localStorage.setItem('power_idle_lock_enabled', draftSettings.idleLockEnabled ? 'true' : 'false');
    }
    if (draftSettings.idleLockMinutes !== idleLockMinutes) {
      setIdleLockMinutes(draftSettings.idleLockMinutes);
      localStorage.setItem('power_idle_lock_minutes', draftSettings.idleLockMinutes.toString());
    }
    if (draftSettings.networkReceiveEnabled !== networkReceiveEnabled) {
      handleNetworkReceiveChange(draftSettings.networkReceiveEnabled);
    }
    if (draftSettings.hostAuthToken.trim().length > 0 && draftSettings.hostAuthToken !== hostAuthToken) {
      void handleApplySiteSecret(draftSettings.hostAuthToken).then(res => {
        if (!res.ok) triggerNotification(res.message, 'error');
      });
    }

    addLog(lang === 'en' ? 'Settings preferences applied and saved successfully.' : '환경 설정이 성공적으로 저장 및 적용되었습니다.');
    triggerNotification(lang === 'en' ? 'Settings applied!' : '설정이 저장되었습니다!', 'success');
    setIsSettingsOpen(false);
  };

  // Notification Auto-dismiss after 3.5 seconds
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => {
        setNotification(null);
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // Sync inputs with state when timer is idle
  useEffect(() => {
    if (timerState === 'idle') {
      const calculatedSec = (inputH * 3600) + (inputM * 60) + inputS;
      setTotalSeconds(calculatedSec);
      setSecondsRemaining(calculatedSec);
    }
  }, [inputH, inputM, inputS, timerState]);

  // Handle countdown tick (pure state decrement; completion/audio handled cleanly outside updater)
  const prevCountdownSecRef = useRef<number>(secondsRemaining);
  useEffect(() => {
    if (timerState === 'running') {
      prevCountdownSecRef.current = secondsRemaining;
      timerRef.current = setInterval(() => {
        setSecondsRemaining(prev => (prev <= 1 ? 0 : prev - 1));
      }, 1000);
    } else {
      prevCountdownSecRef.current = secondsRemaining;
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [timerState]);

  const addLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: false });
    setLogs(prev => [`[${timestamp}] ${msg}`, ...prev.slice(0, 49)]);
  };

  const playWarningTick = () => {
    soundEngine.play(soundTheme, 'warningTick');
  };

  const playAlertChime = () => {
    soundEngine.play(soundTheme, 'preview');
  };

  const playChime = () => {
    soundEngine.play(soundTheme, 'hourlyChime');
  };

  const playTimerAlarmSound = () => {
    soundEngine.play(soundTheme, 'timerAlarm');
  };

  const getPowerModeKorean = (m: PowerMode) => resolvePowerModeLabel(m, lang);

  const handleTriggerRule = (mode: PowerMode, label: string, forceCloseApps: boolean, warningNotification: boolean) => {
    setPowerMode(mode);
    if (soundEnabled) {
      if (warningNotification) {
        playWarningTick();
      }
      playChime();
    }
    if (isCppWebView2Runtime()) {
      if (mode === 'alarm') {
        playTimerAlarmSound();
        const alarmMsg = lang === 'en' ? `Alarm rule "${label}" triggered.` : `알람 예약 "${label}" 이 울렸습니다.`;
        addLog(`[Scheduler] ${alarmMsg}`);
        triggerNotification(alarmMsg, 'info');
      } else {
        const nativeAction = mode === 'restart' ? 'reboot' : mode;
        void invokeCppHostRpc('native_power_action', {
          action: nativeAction,
          grace_sec: graceSeconds,
          force_close: forceCloseApps,
        });
        addLog(
          lang === 'en'
            ? `[Native Execution] "${label}" invoked OS power action (${nativeAction}).`
            : `[네이티브 실행] "${label}" 예약으로 OS 전원 동작(${getPowerModeKorean(mode)})을 실행했습니다.`
        );
      }
      return;
    }
    if (lang === 'en') {
      addLog(`[Scheduler Browser Preview] "${label}" automation rule invoked. (Mode: ${getPowerModeKorean(mode)})`);
    } else {
      addLog(`[스케줄 브라우저 미리보기] "${label}" 자동화 예약이 격발되었습니다. (모드: ${getPowerModeKorean(mode)})`);
    }
    setShowSimulator(true);
  };

  const handleTimerComplete = () => {
    setTimerState('complete');
    if (soundEnabled) {
      playChime();
    }
    if (isCppWebView2Runtime()) {
      if (powerMode === 'alarm') {
        playTimerAlarmSound();
        const msg = lang === 'en' ? 'Timer completed: Alarm triggered.' : '타이머 만료: 예약 사운드 알람이 울렸습니다.';
        addLog(msg);
        triggerNotification(msg, 'success');
      } else {
        const nativeAction = powerMode === 'restart' ? 'reboot' : powerMode;
        void invokeCppHostRpc('native_power_action', {
          action: nativeAction,
          grace_sec: graceSeconds,
          force_close: forceCloseEnabled,
        });
        addLog(
          lang === 'en'
            ? `Timer completed! Executing native OS command [${nativeAction}].`
            : `시간 마감! 네이티브 OS 전원 명령 [${getPowerModeKorean(powerMode)}] 을 실행합니다.`
        );
      }
      setTimerState('idle');
      return;
    }
    if (lang === 'en') {
      addLog(`Time completed! Launching [${getPowerModeKorean(powerMode)}] browser preview.`);
    } else {
      addLog(`시간 마감! [${getPowerModeKorean(powerMode)}] 브라우저 미리보기를 가동합니다.`);
    }
    setShowSimulator(true);
  };

  useEffect(() => {
    if (timerState !== 'running') {
      prevCountdownSecRef.current = secondsRemaining;
      return;
    }

    const prevSec = prevCountdownSecRef.current;
    if (secondsRemaining === prevSec) return;
    prevCountdownSecRef.current = secondsRemaining;

    if (secondsRemaining <= 0) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      handleTimerComplete();
      return;
    }

    if (soundEnabled) {
      if (secondsRemaining <= graceSeconds && warningTimes.includes(10)) {
        playWarningTick();
      } else if (warningTimes.includes(secondsRemaining)) {
        playAlertChime();
        if (lang === 'en') {
          addLog(`[Warning] Scheduled action executes in ${formatKoreanTime(secondsRemaining)}!`);
        } else {
          addLog(`[사전 경고 알림] 예정 동작 실행 ${formatKoreanTime(secondsRemaining)} 전입니다!`);
        }
      }
    }

    if (prevSec % 60 === 0 && prevSec > 0) {
      if (lang === 'en') {
        addLog(`Time remaining: ${Math.floor(prevSec / 60)} mins left...`);
      } else {
        addLog(`남은 대기 시간: ${Math.floor(prevSec / 60)}분 전...`);
      }
    }
  }, [timerState, secondsRemaining, soundEnabled, warningTimes, soundTheme, graceSeconds, lang, powerMode]);

  const handleQuickPreset = (minutes: number) => {
    const sec = minutes * 60;
    setTotalSeconds(sec);
    setSecondsRemaining(sec);
    
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    setInputH(h);
    setInputM(m);
    setInputS(0);

    setTimerState('running');
    if (lang === 'en') {
      addLog(`Instant Timer running: ${minutes}m quick preset scheduled (${getPowerModeKorean(powerMode)}).`);
    } else {
      addLog(`즉시 타이머 구동: ${minutes}분 퀵 슬롯 예약 설정됨 (${getPowerModeKorean(powerMode)}).`);
    }
    
    // Switch view to Timer Controller to allow them to see countdown!
    navigateToFolder('timer');
  };

  const handleFavoriteSelect = (selectedMode: PowerMode, durationSec: number) => {
    setPowerMode(selectedMode);
    setTotalSeconds(durationSec);
    setSecondsRemaining(durationSec);

    const h = Math.floor(durationSec / 3600);
    const m = Math.floor((durationSec % 3600) / 60);
    const s = durationSec % 60;
    setInputH(h);
    setInputM(m);
    setInputS(s);

    setTimerState('running');
    if (lang === 'en') {
      addLog(`Favorite preset triggered: [${getPowerModeKorean(selectedMode)}] for ${Math.floor(durationSec / 60)} mins.`);
    } else {
      addLog(`즐겨찾기 원클릭 즉시 가동: [${getPowerModeKorean(selectedMode)}] ${Math.floor(durationSec / 60)}분.`);
    }
    navigateToFolder('timer');
  };

  const cycleTheme = () => {
    const list: ThemeType[] = ['dark', 'gray', 'white', 'beige'];
    const nextIdx = (list.indexOf(theme) + 1) % list.length;
    handleThemeChange(list[nextIdx]);
  };

  const toggleAlwaysOnTop = () => {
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
  };

  const handleWidgetOpacityChange = (val: number) => {
    setWidgetOpacity(val);
    try {
      localStorage.setItem('power_widget_opacity', String(val));
    } catch {}
  };

  const handleShowCurrentTimeCompactChange = (val: boolean) => {
    setShowCurrentTimeCompact(val);
    try {
      localStorage.setItem('power_show_current_time_compact', String(val));
    } catch {}
    if (lang === 'en') {
      addLog(val ? 'Show Current Time option enabled.' : 'Show Current Time option disabled.');
    } else {
      addLog(val ? '현재 시간 표시 옵션이 활성화되었습니다.' : '현재 시간 표시 옵션이 비활성화되었습니다.');
    }
  };

  const handleFontChange = (val: string) => {
    setSelectedFont(val);
    try {
      localStorage.setItem('power_selected_font', val);
    } catch {}
    const fontLabel = getFontDisplayLabel(val, lang);
    addLog(lang === 'en' ? `Font changed to ${fontLabel}.` : `폰트가 ${fontLabel}로 변경되었습니다.`);
  };

  const formatTimeStr = formatWebTimeStr;
  const formatKoreanTime = (totalSecs: number) => formatWebDurationLabel(totalSecs, lang);

  const handleStartTimer = () => {
    if (runType === 'timer') {
      const total = (inputH * 3600) + (inputM * 60) + inputS;
      if (total <= 0) {
        if (lang === 'en') {
          addLog('Warning: Remaining duration must be at least 1 second to start.');
        } else {
          addLog('경고: 대기 시간은 최소 1초 이상이어야 시작 가능합니다.');
        }
        return;
      }
      setTotalSeconds(total);
      setSecondsRemaining(total);
      setTimerState('running');
      if (lang === 'en') {
        addLog(`Timer started: ${formatTimeStr(total)} remains until [${powerMode}].`);
      } else {
        addLog(`타이머 가동 시작: ${formatKoreanTime(total)} 후 [${getPowerModeKorean(powerMode)}].`);
      }
    } else {
      if (inputH < 0 || inputH > 23 || inputM < 0 || inputM > 59) {
        if (lang === 'en') {
          addLog('Error: Please enter hours between 0-23 and minutes between 0-59.');
        } else {
          addLog('오류: 시는 0~23 사이, 분은 0~59 사이로 입력하여 주십시오.');
        }
        return;
      }
      const now = new Date();
      const targetTime = new Date(now);
      targetTime.setHours(inputH, inputM, 0, 0);
      if (targetTime.getTime() <= now.getTime()) {
        targetTime.setDate(targetTime.getDate() + 1);
      }
      const total = Math.floor((targetTime.getTime() - now.getTime()) / 1000);
      setTotalSeconds(total);
      setSecondsRemaining(total);
      setTimerState('running');
      const timeLabel = targetTime.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour: '2-digit', minute: '2-digit' });
      if (lang === 'en') {
        addLog(`Schedule started: Action [${powerMode}] will run at ${timeLabel} (in ${formatTimeStr(total)}).`);
      } else {
        addLog(`특정 시각 예약 가동 시작: 설정 시각 ${timeLabel} 에 컴퓨터 [${getPowerModeKorean(powerMode)}] 예약 진행됨.`);
      }
    }
  };

  const handlePauseTimer = () => {
    setTimerState('paused');
    if (lang === 'en') {
      addLog('Timer has been paused.');
    } else {
      addLog('타이머가 일시 정지되었습니다.');
    }
  };

  const handleResumeTimer = () => {
    setTimerState('running');
    if (lang === 'en') {
      addLog('Timer has been resumed.');
    } else {
      addLog('타이머가 다시 시작되었습니다.');
    }
  };

  const handleResetTimer = () => {
    setTimerState('idle');
    setSecondsRemaining(totalSeconds);
    if (lang === 'en') {
      addLog('Timer session restored and initialized.');
    } else {
      addLog('타이머 세션 복구 및 초기화 완료.');
    }
  };

  const handleExtendTimer = (deltaSeconds: number) => {
    const nextRem = computeExtendedRemainingSeconds(secondsRemaining, deltaSeconds);
    setSecondsRemaining(nextRem);
    setTotalSeconds(prev => Math.max(prev, nextRem));
    const label = deltaSeconds >= 3600 ? `${deltaSeconds / 3600}h` : `${Math.round(deltaSeconds / 60)}m`;
    if (lang === 'en') {
      addLog(`Timer extended by +${label}.`);
      triggerNotification(`Timer extended by +${label}.`, 'info');
    } else {
      addLog(`타이머가 +${label} 연장되었습니다.`);
      triggerNotification(`타이머가 +${label} 연장되었습니다.`, 'info');
    }
  };

  const handleModeChange = (mode: PowerMode) => {
    setPowerMode(mode);
    if (lang === 'en') {
      addLog(`Target action changed to [${getPowerModeKorean(mode)}].`);
    } else {
      addLog(`대상 동작을 [${getPowerModeKorean(mode)}] 로 변경하였습니다.`);
    }
  };

  const handleCleanLogs = () => {
    setLogs([]);
    if (lang === 'en') {
      addLog('Memory logs permanently cleared.');
    } else {
      addLog('메모리 보존 로그 파일을 영구 소각 완료했습니다.');
    }
  };

  const handleDownloadLogs = () => {
    if (logs.length === 0) {
      if (lang === 'en') {
        addLog('No logs available for download.');
      } else {
        addLog('다운로드할 로그가 없습니다.');
      }
      return;
    }
    const logText = logs.slice().reverse().join('\r\n'); // chronological order since logs is prepended
    const blob = new Blob([logText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `system_power_logs_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (lang === 'en') {
      addLog('System logs successfully downloaded as a text file (.txt).');
    } else {
      addLog('시스템 로그를 텍스트 파일(.txt)로 다운로드 완료했습니다.');
    }
  };

  const navigateToFolder = (folder: ExplorerFolder) => {
    if (folder === activeFolder) return;
    setActiveFolder(folder);
    if (lang === 'en') {
      addLog(`Path changed: [My PC > Power Controller > ${getFolderLabel(folder)}]`);
    } else {
      addLog(`경로 이동: [내 PC > 전원제어기 > ${getFolderLabel(folder)}]`);
    }
  };

  const getFolderLabel = (f: ExplorerFolder) => getExplorerFolderLabel(f, lang);

  const explorerItemsCount = 7;

  // "타이머 동작 시 1분 남았을때 상단고정옵션이 체크되어 있으면 상단창 배경색을 변동시켜 사용자에게 주의를 줍니다."
  const isWarningActive = alwaysOnTop && timerState === 'running' && secondsRemaining <= 60 && secondsRemaining > 0;

  // Power saving active state (when battery <= 20% and power saving toggle is enabled)
  const isPowerSavingActive = powerSavingMode && (systemStatus?.battery ? systemStatus.battery.level <= 20 : false);

  // Option A: Windows Desktop Native App View (Dedicated PowerController.exe or PowerNetworkScheduler.exe)
  if (viewMode === 'desktop' || lockedNativeRole !== null) {
    const nativeRuntime = isCppWebView2Runtime();
    const resolvedActiveApp: DesktopWindowType =
      lockedNativeRole === 'scheduler'
        ? 'network'
        : lockedNativeRole === 'client'
        ? 'main'
        : desktopActiveWindow;

    return (
      <div className={selectedFont}>
        <DesktopAppView
          onSwitchToWeb={() => {
            if (!nativeRuntime) setViewMode('web');
          }}
          onOpenLicense={() => {
            setLicenseModalLang(lang);
            setIsLicenseOpen(true);
          }}
          isWebAvailable={!nativeRuntime}
          lockedRole={lockedNativeRole}
          isNativeRuntime={nativeRuntime}
          battery={systemStatus?.battery}
          isPowerSavingActive={isPowerSavingActive}
          soundTheme={soundTheme}
          onSoundThemeChange={setSoundTheme}
          soundVolume={soundVolume}
          onSoundVolumeChange={setSoundVolume}
          hourlyChime={hourlyChime}
          onHourlyChimeChange={setHourlyChime}
          soundFeedbackEnabled={soundFeedbackEnabled}
          onSoundFeedbackChange={setSoundFeedbackEnabled}
          theme={theme}
          onThemeChange={handleThemeChange}
          lang={lang}
          onLangChange={handleLangChange}
          langSource={langSource}
          onResetLangAuto={handleResetLangAuto}
          activeApp={resolvedActiveApp}
          onActiveAppChange={(nextApp) => {
            if (lockedNativeRole) return;
            setDesktopActiveWindow(nextApp);
          }}
          labDevices={labDevices}
          onLabDevicesChange={setLabDevices}
          selectedIps={selectedLabIps}
          onSelectedIpsChange={setSelectedLabIps}
          remoteControlLogs={remoteControlLogs}
          onAppendRemoteLog={appendRemoteControlLog}
          onClearRemoteLogs={clearRemoteControlLogs}
          networkReceive={networkReceiveEnabled}
          onNetworkReceiveChange={handleNetworkReceiveChange}
          hostAuthToken={hostAuthToken}
          onHostAuthTokenChange={handleHostAuthTokenChange}
          schedulerAuthToken={schedulerAuthToken}
          onSchedulerAuthTokenChange={handleSchedulerAuthTokenChange}
          masterRecoveryKey={masterRecoveryKey}
          onMasterRecoveryKeyChange={setMasterRecoveryKey}
          hostControl={hostControlBridge}
          licenseInfo={licenseInfo}
          deviceHwid={deviceHwid}
          onOpenCommercialLicense={() => setIsCommercialLicenseOpen(true)}
          requestedTab={desktopTabRequest}
          onTimerActiveChange={setDesktopTimerActive}
        />

        <CommercialLicenseModal
          isOpen={isCommercialLicenseOpen}
          onClose={() => setIsCommercialLicenseOpen(false)}
          lang={lang}
          theme={theme}
          deviceHwid={deviceHwid}
          licenseInfo={licenseInfo}
          siteSecret={hostAuthToken}
          replayStats={replayStats}
          securityEvents={securityAuditEvents}
          onActivateLicense={handleActivateCommercialLicense}
          onIssueDemoKey={handleIssueDemoLicenseKey}
          onResetToTrial={handleResetToTrialLicense}
          onSiteSecretChange={handleApplySiteSecret}
          onRecordAuditEvent={recordSecurityAuditEvent}
          onReplayGuardTest={handleReplayGuardTest}
          runtimeModeLabel={
            isCppWebView2Runtime()
              ? 'C++20 Win32 + Microsoft Edge WebView2 Native Bridge'
              : 'Web Browser / C++20 Hybrid Protocol Engine'
          }
        />

        {/* License Modal Portal */}
        <LicenseTermsModal
          isOpen={isLicenseOpen}
          onClose={() => setIsLicenseOpen(false)}
          lang={licenseModalLang}
          onChangeLang={setLicenseModalLang}
          variant="desktop"
        />

        {/* Startup Today Tasks Modal (Desktop Agent Client Only) */}
        {resolvedActiveApp === 'main' && lockedNativeRole !== 'scheduler' && (
          <StartupTodayTasksModal
            isOpen={todayTasksModalOpen}
            tasks={todayTasks}
            lang={lang}
            theme={theme}
            onClose={() => setTodayTasksModalOpen(false)}
            onNavigateToScheduler={() => {
              setDesktopTabRequest({ tab: 'scheduler', nonce: Date.now() });
              setTodayTasksModalOpen(false);
            }}
          />
        )}

        {/* Persistent Low Battery Warning Toast on Active Desktop Timer (<=15%) */}
        <LowBatteryWarningToast
          toast={lowBatteryToast}
          lang={lang}
          onDismiss={dismissLowBatteryToast}
        />
      </div>
    );
  }

  return (
    <div id="explorer-main-container" className={`min-h-screen p-3 md:p-6 flex flex-col items-center justify-center gap-5 transition-colors duration-300 ${currentThemeConfig.bg} ${selectedFont}`}>
      
      {/* Top Banner to switch to Desktop Native View */}
      <WebDashboardTopBanner
        lang={lang}
        langSource={langSource}
        licenseInfo={licenseInfo}
        onLangChange={handleLangChange}
        onResetLangAuto={handleResetLangAuto}
        onOpenCommercialLicense={() => setIsCommercialLicenseOpen(true)}
        onSwitchToDesktop={() => setViewMode('desktop')}
      />

      {/* Simulation Engine Overlay Portal */}
      {showSimulator && (
        <PowerSimulator
          mode={powerMode}
          lang={lang}
          forceClose={forceCloseEnabled}
          onClose={() => {
            setShowSimulator(false);
            setTimerState('idle');
            setSecondsRemaining(totalSeconds);
            addLog(lang === 'en' ? 'Simulator safely aborted and restored to the main queue.' : '시뮬레이터를 안전하게 중단하고 메인 대기열로 복구했습니다.');
          }}
          onRestartSimulation={() => {
            setShowSimulator(false);
            setTimerState('idle');
            addLog(lang === 'en' ? 'System power control reset. Configure a new action.' : '시스템 전원 제어를 리셋했습니다. 새 작동을 구성하세요.');
          }}
        />
      )}

      {/* Dynamic Display Layout: Always on top (Compact widget style) vs Full View */}
      <AnimatePresence mode="wait" initial={false}>
        {alwaysOnTop ? (
          <motion.div
            key="compact-widget-container"
            initial={{ opacity: 0, scale: 0.88, filter: 'blur(6px)', y: -8 }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', y: 0 }}
            exit={{ opacity: 0, scale: 0.88, filter: 'blur(6px)', y: -8 }}
            transition={{ 
              type: "spring",
              stiffness: 280,
              damping: 24,
              mass: 0.85
            }}
            className="flex items-center justify-center w-full"
          >
            <CompactWidget
              lang={lang}
              widgetDesign={widgetDesign}
              setWidgetDesign={setWidgetDesign}
              widgetWidth={widgetWidth}
              setWidgetWidth={setWidgetWidth}
              clockFontSize={clockFontSize}
              setClockFontSize={setClockFontSize}
              timerFontSize={timerFontSize}
              setTimerFontSize={setTimerFontSize}
              widgetOpacity={widgetOpacity}
              handleWidgetOpacityChange={handleWidgetOpacityChange}
              showCurrentTimeCompact={showCurrentTimeCompact}
              handleShowCurrentTimeCompactChange={handleShowCurrentTimeCompactChange}
              selectedFont={selectedFont}
              handleFontChange={handleFontChange}
              powerMode={powerMode}
              handleModeChange={handleModeChange}
              timerState={timerState}
              secondsRemaining={secondsRemaining}
              totalSeconds={totalSeconds}
              inputH={inputH}
              inputM={inputM}
              inputS={inputS}
              setInputH={setInputH}
              setInputM={setInputM}
              setInputS={setInputS}
              handleStartTimer={handleStartTimer}
              handlePauseTimer={handlePauseTimer}
              handleResumeTimer={handleResumeTimer}
              handleResetTimer={handleResetTimer}
              handleTimerComplete={handleTimerComplete}
              handleQuickPreset={handleQuickPreset}
              toggleAlwaysOnTop={toggleAlwaysOnTop}
              isWarningActive={isWarningActive}
              currentThemeConfig={currentThemeConfig}
              formatTimeStr={formatTimeStr}
              getPowerModeKorean={getPowerModeKorean}
              isPowerSavingActive={isPowerSavingActive}
              batteryLevel={systemStatus?.battery?.level}
            />
          </motion.div>
        ) : (
          /* ==================== TKINTER-STYLE DESKTOP APP LAYOUT ==================== */
          <motion.div
            key="desktop-explorer-window"
            id="explorer-app-window"
            initial={{ opacity: 0, scale: 0.93, filter: 'blur(6px)', y: 8 }}
            animate={{ opacity: mainOpacity / 100, scale: 1, filter: 'blur(0px)', y: 0 }}
            exit={{ opacity: 0, scale: 0.93, filter: 'blur(6px)', y: 8 }}
            transition={{ 
              type: "spring",
              stiffness: 280,
              damping: 24,
              mass: 0.85
            }}
            className={`w-full ${
              activeFolder === 'network' ? 'max-w-[960px]' : 'max-w-[485px]'
            } rounded-xl overflow-hidden shadow-2xl flex flex-col border transition-all duration-300 ${currentThemeConfig.windowBg}`}
            style={{ minHeight: '740px' }}
          >
          <WebExplorerHeader
            lang={lang}
            theme={theme}
            isLight={isLight}
            themeConfig={currentThemeConfig}
            lockedNativeRole={lockedNativeRole}
            activeFolder={activeFolder}
            setActiveFolder={setActiveFolder}
            soundVolume={soundVolume}
            prevVolume={prevVolume}
            onToggleMuteAll={handleToggleMuteAll}
            onToggleAlwaysOnTop={() => toggleAlwaysOnTop()}
            onMaximizeWindow={() => {
              if (isCppWebView2Runtime()) {
                postCppHostRpc('window_action', { action: 'toggle_maximize' });
              }
              addLog(lang === 'en' ? 'Window maximize toggled.' : '창 크기 전환을 요청했습니다.');
            }}
            onMinimizeToTray={() => {
              if (isCppWebView2Runtime()) {
                postCppHostRpc('window_action', { action: 'hide_to_tray' });
                return;
              }
              triggerNotification(
                lang === 'en'
                  ? 'Minimized to tray view (desktop tray residency active in native Windows app).'
                  : '트레이 최소화 동작이 요청되었습니다 (네이티브 Windows 앱에서 시스템 트레이로 상주).',
                'info'
              );
              addLog(lang === 'en' ? 'Window minimized.' : '창을 최소화했습니다.');
            }}
            onMenuFile={() => {
              addLog(lang === 'en' ? 'Menu [File] triggered.' : '메뉴 [파일] 실행.');
              triggerNotification(lang === 'en' ? 'File Menu Options: Settings are auto-saved.' : '파일 메뉴 옵션: 설정이 자동으로 저장됩니다.', 'success');
            }}
            onMenuEdit={() => {
              addLog(lang === 'en' ? 'Menu [Edit] triggered.' : '메뉴 [편집] 실행.');
              triggerNotification(lang === 'en' ? 'Edit Menu: You can click favorites presets below to instantly select them.' : '편집 메뉴: 하단 즐겨찾기 보관함을 통해 빠르고 정확한 지연 타이머를 설정할 수 있습니다.', 'info');
            }}
            onMenuView={() => {
              addLog(lang === 'en' ? 'Menu [View] triggered.' : '메뉴 [보기] 실행.');
              cycleTheme();
            }}
            onMenuLanguage={() => {
              handleLangChange(lang === 'ko' ? 'en' : 'ko');
            }}
            onMenuHelp={() => triggerNotification(lang === 'en' ? `PowerController v${APP_VERSION}\nDeveloper: ${DEVELOPER_NAME}\nCopyright: ${COPYRIGHT_OWNER}\nGitHub: ${GITHUB_PROFILE_URL}\nGoogle Blog: ${OFFICIAL_BLOG_URL}\nAffiliation: ${COMPANY_URL}\nCompany: ${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : `PowerController v${APP_VERSION}\n[제작자 및 공식 채널 안내]\n개발자: ${DEVELOPER_NAME}\n저작권: ${COPYRIGHT_OWNER}\nGitHub 저장소: ${GITHUB_PROFILE_URL}\n공식 구글 블로그: ${OFFICIAL_BLOG_URL}\n소속: ${COMPANY_URL}\n소속회사: ${COMPANY_NAME_KO}`, 'info')}
          />

          {/* 4. Main Body Content View Area */}
          <div className={`flex-1 p-4 overflow-y-auto [scrollbar-width:thin] flex flex-col no-scrollbar transition-colors duration-300 ${currentThemeConfig.mainAreaBg} ${currentThemeConfig.text}`}>
            {(activeFolder === 'timer' || activeFolder === 'favorites' || activeFolder === 'packager' || activeFolder === 'command') && (
              <WebTimerControlTab
                lang={lang}
                theme={theme}
                isLight={isLight}
                themeConfig={currentThemeConfig}
                activeFolder={activeFolder}
                setActiveFolder={setActiveFolder}
                powerMode={powerMode}
                onModeChange={handleModeChange}
                getPowerModeLabel={getPowerModeKorean}
                soundTheme={soundTheme}
                runType={runType}
                setRunType={setRunType}
                timerState={timerState}
                timerStateStatusLabels={timerStateStatusLabels}
                scheduledTimePrefix={scheduledTimePrefix}
                secondsRemaining={secondsRemaining}
                inputH={inputH}
                setInputH={setInputH}
                inputM={inputM}
                setInputM={setInputM}
                inputS={inputS}
                setInputS={setInputS}
                formatTimeStr={formatTimeStr}
                systemStatus={systemStatus}
                forceCloseEnabled={forceCloseEnabled}
                onToggleForceClose={handleToggleForceClose}
                onStartTimer={handleStartTimer}
                onPauseTimer={handlePauseTimer}
                onResumeTimer={handleResumeTimer}
                onResetTimer={handleResetTimer}
                onTimerComplete={handleTimerComplete}
                onQuickPreset={handleQuickPreset}
                onAddPresetTime={(deltaSec) => {
                  const baseSec =
                    timerState === 'idle'
                      ? inputH * 3600 + inputM * 60 + inputS
                      : secondsRemaining;
                  const nextSec = computeExtendedRemainingSeconds(baseSec, deltaSec);
                  const h = Math.floor(nextSec / 3600);
                  const m = Math.floor((nextSec % 3600) / 60);
                  const s = nextSec % 60;
                  setInputH(h);
                  setInputM(m);
                  setInputS(s);
                  setTotalSeconds(Math.max(totalSeconds, nextSec));
                  setSecondsRemaining(nextSec);
                  soundEngine.play(soundTheme, 'buttonClick');
                  const minsAdded = Math.round(deltaSec / 60);
                  triggerNotification(
                    lang === 'en'
                      ? `Added +${minsAdded >= 60 ? `${minsAdded / 60}h` : `${minsAdded}m`} (${formatTimeStr(nextSec)})`
                      : `+${minsAdded >= 60 ? `${minsAdded / 60}시간` : `${minsAdded}분`} 추가됨 (${formatTimeStr(nextSec)})`,
                    'success'
                  );
                }}
                onApplyDirectPreset={(totalSec) => {
                  const h = Math.floor(totalSec / 3600);
                  const m = Math.floor((totalSec % 3600) / 60);
                  setInputH(h);
                  setInputM(m);
                  setInputS(0);
                  setTotalSeconds(totalSec);
                  setSecondsRemaining(totalSec);
                  soundEngine.play(soundTheme, 'buttonClick');
                  triggerNotification(
                    lang === 'en'
                      ? `Preset set to ${h > 0 ? `${h}h ` : ''}${m}m`
                      : `${h > 0 ? `${h}시간 ` : ''}${m}분 프리셋이 즉시 설정되었습니다.`,
                    'success'
                  );
                }}
                onFavoriteSelect={handleFavoriteSelect}
                onNotify={triggerNotification}
                onOpenLicense={() => {
                  setLicenseModalLang(lang);
                  setIsLicenseOpen(true);
                }}
              />
            )}

            {activeFolder === 'scheduler' && (
              <div className="flex-1 flex flex-col min-h-[500px]">
                <AdvancedScheduler
                  onTriggerRule={handleTriggerRule}
                  addLog={addLog}
                  soundEnabled={soundEnabled}
                  playWarningTick={playWarningTick}
                  lang={lang}
                  theme={theme}
                />
              </div>
            )}

            {activeFolder === 'network' && (
              <div className="flex-1 flex flex-col min-h-[540px]">
                <LabNetworkFleetPanel
                  lang={lang}
                  theme={theme}
                  devices={labDevices}
                  onDevicesChange={setLabDevices}
                  selectedIps={selectedLabIps}
                  onSelectedIpsChange={setSelectedLabIps}
                  consoleLogs={remoteControlLogs}
                  onAppendConsoleLog={appendRemoteControlLog}
                  onClearConsoleLogs={clearRemoteControlLogs}
                  authToken={schedulerAuthToken}
                  masterKey={masterRecoveryKey}
                  licenseInfo={licenseInfo}
                  senderHwid={deviceHwid}
                  onOpenCommercialLicense={() => setIsCommercialLicenseOpen(true)}
                  onOpenDeviceController={() => {
                    setDesktopActiveWindow('devices');
                    setViewMode('desktop');
                  }}
                  onOpenMainController={() => setActiveFolder('timer')}
                  onToast={(msg, type) => triggerNotification(msg, type || 'info')}
                  onPlaySound={(kind) => {
                    if (soundFeedbackEnabled || kind !== 'buttonClick') {
                      soundEngine.play(soundTheme, kind);
                    }
                  }}
                />
              </div>
            )}

            {activeFolder === 'logs' && (
              <WebLogsTab
                lang={lang}
                themeConfig={currentThemeConfig}
                logs={logs}
                onDownloadLogs={handleDownloadLogs}
                onClearLogs={handleCleanLogs}
              />
            )}
          </div>

          <WebExplorerFooter
            lang={lang}
            theme={theme}
            isLight={isLight}
            themeConfig={currentThemeConfig}
            battery={systemStatus?.battery}
            powerModeLabel={getPowerModeKorean(powerMode)}
            timerState={timerState}
            currentTimeText={currentTimeText}
            itemsReadyCount={explorerItemsCount}
            onOpenSettings={handleOpenSettings}
          />

          </motion.div>
        )}
      </AnimatePresence>

      {/* Startup Today Tasks Modal */}
      <StartupTodayTasksModal
        isOpen={todayTasksModalOpen}
        tasks={todayTasks}
        lang={lang}
        theme={theme}
        onClose={() => setTodayTasksModalOpen(false)}
        onNavigateToScheduler={() => {
          setActiveFolder('scheduler');
          setTodayTasksModalOpen(false);
        }}
      />

      {/* Gorgeous Floating Toast Notification */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className={`fixed bottom-6 right-6 z-[9999] max-w-sm w-full backdrop-blur border rounded-xl p-4 shadow-2xl flex items-start gap-3 transition-colors duration-300 ${currentThemeConfig.windowBg} ${currentThemeConfig.text}`}
          >
            <div className={`p-1.5 rounded-lg ${
              notification.type === 'success' ? 'bg-emerald-500/20 text-emerald-400' :
              notification.type === 'error' ? 'bg-rose-500/20 text-rose-400' :
              'bg-blue-500/20 text-blue-400'
            }`}>
              {notification.type === 'success' && <Play className="w-5 h-5 fill-emerald-400/20" />}
              {notification.type === 'error' && <ShieldAlert className="w-5 h-5" />}
              {notification.type === 'info' && <Info className="w-5 h-5" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className={`text-[13.5px] font-semibold whitespace-pre-line leading-relaxed ${currentThemeConfig.text}`}>
                {notification.message}
              </p>
            </div>
            <button
              onClick={() => setNotification(null)}
              className={`transition-colors cursor-pointer ${currentThemeConfig.subtext} hover:opacity-85`}
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistent Low Battery Warning Toast on Active Timer (<15%) */}
      <LowBatteryWarningToast
        toast={lowBatteryToast}
        lang={lang}
        onDismiss={dismissLowBatteryToast}
      />

      <CommercialLicenseModal
        isOpen={isCommercialLicenseOpen}
        onClose={() => setIsCommercialLicenseOpen(false)}
        lang={lang}
        theme={theme}
        deviceHwid={deviceHwid}
        licenseInfo={licenseInfo}
        siteSecret={hostAuthToken}
        replayStats={replayStats}
        securityEvents={securityAuditEvents}
        onActivateLicense={handleActivateCommercialLicense}
        onIssueDemoKey={handleIssueDemoLicenseKey}
        onResetToTrial={handleResetToTrialLicense}
        onSiteSecretChange={handleApplySiteSecret}
        onRecordAuditEvent={recordSecurityAuditEvent}
        onReplayGuardTest={handleReplayGuardTest}
        runtimeModeLabel={
          isCppWebView2Runtime()
            ? 'C++20 Win32 + Microsoft Edge WebView2 Native Bridge'
            : 'Web Browser / C++20 Hybrid Protocol Engine'
        }
      />

      {/* License and Terms Modal */}
      <LicenseTermsModal
        isOpen={isLicenseOpen}
        onClose={() => setIsLicenseOpen(false)}
        lang={licenseModalLang}
        onChangeLang={setLicenseModalLang}
        variant="web"
        themeClasses={currentThemeConfig}
      />

      {/* Settings Modal Dialog (Buffered Changes with Cancel / Confirm) */}
      <WebSettingsModal
        open={isSettingsOpen}
        draftSettings={draftSettings}
        setDraftSettings={setDraftSettings}
        onCancel={handleCancelSettings}
        onConfirm={handleConfirmSettings}
        lang={lang}
        langSource={langSource}
        onLangChange={handleLangChange}
        onResetLangAuto={handleResetLangAuto}
        windowBgClass={currentThemeConfig.windowBg}
        textClass={currentThemeConfig.text}
        hasUnsavedChanges={isWebSettingsDirty(draftSettings, {
          theme,
          soundTheme,
          soundVolume,
          soundFeedbackEnabled,
          showCurrentTimeCompact,
          widgetOpacity,
          mainOpacity,
          selectedFont,
          graceSeconds,
          hourlyChime,
          startupTasksAlert,
          lowBatteryAlert,
          powerSavingMode,
          widgetDesign,
          widgetWidth,
          clockFontSize,
          timerFontSize,
          forceCloseEnabled,
          idleLockEnabled,
          idleLockMinutes,
          networkReceiveEnabled,
          hostAuthToken,
        })}
      />

      {/* Full-screen Desktop Session Lock Overlay */}
      <DesktopSessionLockOverlay
        open={isDesktopLocked}
        clockText={currentTimeText}
        idleLockMinutes={idleLockMinutes}
        lang={lang}
        variant="web"
        onUnlock={unlockDesktopManually}
      />

      {/* Full-screen Final 10-Second Countdown Safety Warning Overlay */}
      <FinalWarningOverlay
        open={shouldShowFinalWarningOverlay(timerState, secondsRemaining, {
          dismissed: finalWarningDismissed,
          isLocked: isDesktopLocked,
        })}
        secondsRemaining={secondsRemaining}
        powerMode={powerMode}
        lang={lang}
        forceClose={forceCloseEnabled}
        onCancel={() => {
          handleResetTimer();
          if (isCppWebView2Runtime()) {
            void invokeCppHostRpc('native_power_action', { action: 'cancel', force_close: false });
          }
          triggerNotification(
            lang === 'en' ? 'Countdown cancelled safely.' : '카운트다운이 안전하게 취소되었습니다.',
            'info'
          );
        }}
        onPause={handlePauseTimer}
        onExtend={handleExtendTimer}
        onDismiss={() => setFinalWarningDismissed(true)}
      />

      {/* Default Top-Right Alarm Clock (Web View) */}
      <TopRightAlarmClock
        settings={alarmClockSettings}
        onChangeSettings={handleAlarmClockSettingsChange}
        lang={lang}
        isLight={isLight}
        isTimerRunning={timerState === 'running' || timerState === 'paused'}
        isTimerPaused={timerState === 'paused'}
        remainingSeconds={secondsRemaining}
        powerMode={powerMode}
        placement="floating"
        topOffsetClass="top-3"
      />

    </div>
  );
}
