import React, { useEffect, useRef, useState } from 'react';
import {
  HostControlBridge,
  LabDevice,
  PairingState,
  SoundTheme,
  ThemeType,
} from '../types';
import { soundEngine, SOUND_THEMES } from '../utils/soundEngine';
import { useGitHubReleaseCheck } from '../components/GitHubUpdateBanner';
import { invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole, postCppHostRpc, subscribeCppHostEvents } from '../utils/cppWebViewBridge';
import {
  AppLang,
  getInitialLanguage,
  saveLanguagePreference,
  clearLanguagePreference,
} from '../utils/i18n';
import { computeExtendedRemainingSeconds } from '../utils/timerHelpers';
import {
  ScheduleRuleItem,
  encodeDaysCsv,
  decodeDaysCsv,
  mapCmdToRuleMode,
  serializeRulesForCpp,
  normalizePairingPayload,
  buildDefaultDesktopLogs,
  formatDigitalTime,
  getDesktopThemeClasses,
} from '../utils/desktopHelpers';

export type DesktopWindowType = 'main' | 'network' | 'injector' | 'devices';

export interface UseDesktopControllerParams {
  lockedRole?: NativeAppRole | null;
  propLang?: AppLang;
  onLangChange?: (lang: AppLang) => void;
  propLangSource?: 'auto' | 'manual';
  onResetLangAuto?: () => void;
  battery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
  isPowerSavingActive?: boolean;
  propSoundTheme?: SoundTheme;
  onSoundThemeChange?: (theme: SoundTheme) => void;
  propSoundVolume?: number;
  onSoundVolumeChange?: (volume: number) => void;
  propHourlyChime?: boolean;
  onHourlyChimeChange?: (enabled: boolean) => void;
  propSoundFeedbackEnabled?: boolean;
  onSoundFeedbackChange?: (enabled: boolean) => void;
  propTheme?: ThemeType;
  propActiveApp?: DesktopWindowType;
  onActiveAppChange?: (app: DesktopWindowType) => void;
  propLabDevices?: LabDevice[];
  onLabDevicesChange?: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  propSelectedIps?: string[];
  onSelectedIpsChange?: React.Dispatch<React.SetStateAction<string[]>>;
  propRemoteControlLogs?: string[];
  onAppendRemoteLog?: (line: string) => void;
  onClearRemoteLogs?: () => void;
  propNetworkReceive?: boolean;
  onNetworkReceiveChange?: (enabled: boolean) => void;
  propHostAuthToken?: string;
  onHostAuthTokenChange?: (token: string) => void;
  propSchedulerAuthToken?: string;
  onSchedulerAuthTokenChange?: (token: string) => void;
  propMasterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (key: string) => void;
  hostControl?: HostControlBridge;
  requestedTab?: { tab: 'control' | 'scheduler' | 'history' | 'settings'; nonce: number } | null;
  onTimerActiveChange?: (active: boolean) => void;
}

export function useDesktopController({
  lockedRole = null,
  propLang,
  onLangChange,
  propLangSource,
  onResetLangAuto,
  battery,
  isPowerSavingActive = false,
  propSoundTheme,
  onSoundThemeChange,
  propSoundVolume,
  onSoundVolumeChange,
  propHourlyChime,
  onHourlyChimeChange,
  propSoundFeedbackEnabled,
  onSoundFeedbackChange,
  propTheme,
  propActiveApp,
  onActiveAppChange,
  propLabDevices,
  onLabDevicesChange,
  propSelectedIps,
  onSelectedIpsChange,
  propRemoteControlLogs,
  onAppendRemoteLog,
  onClearRemoteLogs,
  propNetworkReceive,
  onNetworkReceiveChange,
  propHostAuthToken,
  onHostAuthTokenChange,
  propSchedulerAuthToken,
  onSchedulerAuthTokenChange,
  propMasterRecoveryKey,
  onMasterRecoveryKeyChange,
  requestedTab = null,
  onTimerActiveChange,
}: UseDesktopControllerParams) {
  const [currentLang, setCurrentLang] = useState<AppLang>(() => propLang || getInitialLanguage().lang);
  const [internalLangSource, setInternalLangSource] = useState<'auto' | 'manual'>(() => propLangSource || getInitialLanguage().source);

  useEffect(() => {
    if (propLang && propLang !== currentLang) {
      setCurrentLang(propLang);
    }
  }, [propLang]);

  useEffect(() => {
    if (propLangSource && propLangSource !== internalLangSource) {
      setInternalLangSource(propLangSource);
    }
  }, [propLangSource]);

  const isEn = currentLang === 'en';
  const L = (ko: string, en: string) => (isEn ? en : ko);
  const currentLangRef = useRef<AppLang>(currentLang);
  useEffect(() => {
    currentLangRef.current = currentLang;
  }, [currentLang]);

  const [showToast, setShowToast] = useState<string | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  const showInAppToast = (msg: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setShowToast(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setShowToast(null);
      toastTimeoutRef.current = null;
    }, 3000);
  };

  const handleDesktopLangSwitch = (nextLang: AppLang) => {
    setCurrentLang(nextLang);
    setInternalLangSource('manual');
    saveLanguagePreference(nextLang);
    onLangChange?.(nextLang);
    showInAppToast(nextLang === 'en' ? 'Language switched to English (EN).' : '언어가 한국어(KO)로 변경되었습니다.');
  };

  const handleDesktopLangAutoReset = () => {
    if (onResetLangAuto) {
      onResetLangAuto();
      setInternalLangSource('auto');
      return;
    }
    const detected = clearLanguagePreference();
    setCurrentLang(detected);
    setInternalLangSource('auto');
    onLangChange?.(detected);
    showInAppToast(
      detected === 'en'
        ? 'Browser language auto-detected: English (EN)'
        : '브라우저 기본 언어로 자동 감지됨: 한국어 (KO)'
    );
  };

  const [secretStatus, setSecretStatus] = useState<{ configured: boolean; secretLength: number; fingerprint: string } | null>(null);
  const [currentTheme, setCurrentTheme] = useState<ThemeType>(() => {
    if (propTheme) return propTheme;
    try {
      const v3DefaultApplied = localStorage.getItem('power_theme_v3_default_applied');
      if (!v3DefaultApplied) {
        localStorage.setItem('power_theme', 'beige');
        localStorage.setItem('power_theme_v3_default_applied', '1');
        return 'beige';
      }
      const saved = localStorage.getItem('power_theme');
      return (saved as ThemeType) || 'beige';
    } catch {
      return 'beige';
    }
  });

  useEffect(() => {
    if (propTheme && propTheme !== currentTheme) {
      setCurrentTheme(propTheme);
    }
  }, [propTheme]);

  const themeClasses = getDesktopThemeClasses(currentTheme);

  // Active desktop program (locked when dedicated PowerController.exe / PowerNetworkScheduler.exe runs natively)
  const [internalActiveApp, setInternalActiveApp] = useState<DesktopWindowType>(() =>
    lockedRole === 'scheduler' ? 'network' : 'main'
  );
  const rawActiveApp = propActiveApp ?? internalActiveApp;
  const activeApp: DesktopWindowType =
    lockedRole === 'scheduler' ? 'network' : lockedRole === 'client' ? 'main' : rawActiveApp;
  const setActiveApp = (nextApp: DesktopWindowType) => {
    if (lockedRole) return;
    setInternalActiveApp(nextApp);
    onActiveAppChange?.(nextApp);
  };
  const updateAppRole: NativeAppRole = lockedRole || (activeApp === 'network' ? 'scheduler' : 'client');

  const [isWindowMaximized, setIsWindowMaximized] = useState(false);

  // Main PowerController.exe states
  const [activeTab, setActiveTab] = useState<'control' | 'scheduler' | 'history' | 'settings'>('control');
  useEffect(() => {
    if (requestedTab && (lockedRole !== 'scheduler' || activeApp === 'main')) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab?.nonce]);

  const [powerMode, setPowerMode] = useState<'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm'>('shutdown');
  const [runType, setRunType] = useState<'timer' | 'schedule'>('timer');

  // Timer spinbox inputs & countdown
  const [inputH, setInputH] = useState(0);
  const [inputM, setInputM] = useState(30);
  const [inputS, setInputS] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(30 * 60);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [isTimerPaused, setIsTimerPaused] = useState(false);
  const [pairingState, setPairingState] = useState<PairingState | null>(null);

  useEffect(() => {
    onTimerActiveChange?.(isTimerRunning && !isTimerPaused);
  }, [isTimerRunning, isTimerPaused, onTimerActiveChange]);

  // 2-column checkboxes (hydrated from C++ agent_prefs + Windows Run registry)
  const [isPinned, setIsPinned] = useState(false);
  const [autoStart, setAutoStart] = useState(false);
  const [bootToTray, setBootToTray] = useState(false);
  const [minimizeToTray, setMinimizeToTray] = useState(true);
  const [forceClose, setForceClose] = useState(true);

  const [internalNetworkReceive, setInternalNetworkReceive] = useState(true);
  const networkReceive = propNetworkReceive ?? internalNetworkReceive;
  const setNetworkReceive = (enabled: boolean) => {
    setInternalNetworkReceive(enabled);
    onNetworkReceiveChange?.(enabled);
  };

  const [internalHostAuthToken, setInternalHostAuthToken] = useState<string>('');
  const hostAuthToken = propHostAuthToken ?? internalHostAuthToken;
  const setHostAuthToken = (token: string) => {
    setInternalHostAuthToken(token);
    onHostAuthTokenChange?.(token);
  };

  const [internalSchedulerAuthToken, setInternalSchedulerAuthToken] = useState<string>('');
  const schedulerAuthToken = propSchedulerAuthToken ?? internalSchedulerAuthToken;
  const setSchedulerAuthToken = (token: string) => {
    setInternalSchedulerAuthToken(token);
    onSchedulerAuthTokenChange?.(token);
  };

  const [internalMasterRecoveryKey, setInternalMasterRecoveryKey] = useState<string>('');
  const masterRecoveryKey = propMasterRecoveryKey ?? internalMasterRecoveryKey;
  const setMasterRecoveryKey = (key: string) => {
    setInternalMasterRecoveryKey(key);
    onMasterRecoveryKeyChange?.(key);
  };

  const [powerSavingToggle, setPowerSavingToggle] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_saving_mode');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  // Idle Auto-Lock Desktop state & refs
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

  const [isDesktopLocked, setIsDesktopLocked] = useState<boolean>(false);
  const [finalWarningDismissed, setFinalWarningDismissed] = useState<boolean>(false);
  const lastUserActivityRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!isTimerRunning || remainingSeconds > 10) {
      setFinalWarningDismissed(false);
    }
  }, [isTimerRunning, remainingSeconds]);

  // Settings modal + GitHub release check
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsSecretDraft, setSettingsSecretDraft] = useState('');
  useEffect(() => {
    if (showSettingsModal) {
      setSettingsSecretDraft('');
    }
  }, [showSettingsModal]);

  const {
    latestRelease,
    hasUpdate,
    isChecking: isCheckingUpdates,
    showModal: showUpdateModal,
    setShowModal: setShowUpdateModal,
    dismissed: updateBannerDismissed,
    setDismissed: setUpdateBannerDismissed,
    checkUpdate,
  } = useGitHubReleaseCheck(true, updateAppRole);

  const [lockClockText, setLockClockText] = useState<string>(() => new Date().toLocaleTimeString());
  useEffect(() => {
    if (!isDesktopLocked) return;
    setLockClockText(new Date().toLocaleTimeString());
    const timer = setInterval(() => {
      setLockClockText(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(timer);
  }, [isDesktopLocked]);

  // Sound Engine States & Integration
  const [currentSoundTheme, setCurrentSoundTheme] = useState<SoundTheme>(() => {
    if (propSoundTheme) return propSoundTheme;
    try {
      const saved = localStorage.getItem('power_sound_theme');
      return (saved as SoundTheme) || 'classic';
    } catch {
      return 'classic';
    }
  });
  const currentSoundThemeRef = useRef<SoundTheme>(currentSoundTheme);
  useEffect(() => {
    currentSoundThemeRef.current = currentSoundTheme;
  }, [currentSoundTheme]);

  const [currentSoundVolume, setCurrentSoundVolume] = useState<number>(() => {
    if (propSoundVolume !== undefined) return propSoundVolume;
    return soundEngine.getVolume();
  });

  const [currentHourlyChime, setCurrentHourlyChime] = useState<boolean>(() => {
    if (propHourlyChime !== undefined) return propHourlyChime;
    try {
      const saved = localStorage.getItem('power_hourly_chime');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [soundFeedbackEnabled, setSoundFeedbackEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_sound_feedback');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [selectedSoundTestTrigger, setSelectedSoundTestTrigger] = useState<
    'preview' | 'warningTick' | 'hourlyChime' | 'timerAlarm' | 'actionSuccess'
  >('preview');

  useEffect(() => {
    if (propSoundTheme && propSoundTheme !== currentSoundTheme) {
      setCurrentSoundTheme(propSoundTheme);
    }
  }, [propSoundTheme]);

  useEffect(() => {
    if (propSoundVolume !== undefined && propSoundVolume !== currentSoundVolume) {
      setCurrentSoundVolume(propSoundVolume);
      soundEngine.setVolume(propSoundVolume);
    }
  }, [propSoundVolume]);

  useEffect(() => {
    if (propHourlyChime !== undefined && propHourlyChime !== currentHourlyChime) {
      setCurrentHourlyChime(propHourlyChime);
    }
  }, [propHourlyChime]);

  useEffect(() => {
    if (propSoundFeedbackEnabled !== undefined && propSoundFeedbackEnabled !== soundFeedbackEnabled) {
      setSoundFeedbackEnabled(propSoundFeedbackEnabled);
    }
  }, [propSoundFeedbackEnabled]);

  useEffect(() => {
    const handleGesture = () => {
      soundEngine.unlock();
    };
    window.addEventListener('click', handleGesture, { once: true });
    window.addEventListener('keydown', handleGesture, { once: true });
    return () => {
      window.removeEventListener('click', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, []);

  // Hourly Chime Effect in Desktop App
  useEffect(() => {
    if (!currentHourlyChime) return;
    const interval = setInterval(() => {
      const now = new Date();
      if (now.getMinutes() === 0 && now.getSeconds() === 0) {
        soundEngine.play(currentSoundTheme, 'hourlyChime');
        showInAppToast(L(`정각 알림 (${now.getHours()}시 정각)`, `Hourly Chime (${now.getHours()}:00)`));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [currentHourlyChime, currentSoundTheme, isEn]);

  // System Idle Auto-Lock in Desktop App View
  useEffect(() => {
    const handleUserActivity = () => {
      lastUserActivityRef.current = Date.now();
    };

    window.addEventListener('mousemove', handleUserActivity);
    window.addEventListener('mousedown', handleUserActivity);
    window.addEventListener('keydown', handleUserActivity);
    window.addEventListener('touchstart', handleUserActivity);
    window.addEventListener('scroll', handleUserActivity);

    let idlePollInFlight = false;
    const triggerIdleAutoLock = () => {
      setIsDesktopLocked(true);
      if (isCppWebView2Runtime()) {
        postCppHostRpc('lock_workstation');
      }
      soundEngine.play(currentSoundTheme, 'warningTick');
      showInAppToast(
        L(
          `유휴 상태 감지(${idleLockMinutes}분): 데스크톱 세션을 안전하게 잠갔습니다.`,
          `Idle timeout (${idleLockMinutes}m): Desktop session locked safely.`
        )
      );
    };

    const idleInterval = setInterval(() => {
      if (!idleLockEnabled || !isTimerRunning || isDesktopLocked) return;
      const threshold = idleLockMinutes * 60 * 1000;
      if (isCppWebView2Runtime()) {
        if (idlePollInFlight) return;
        idlePollInFlight = true;
        invokeCppHostRpc<{ id: string; ok: boolean; idle_ms?: number }>('get_system_idle_ms', {}, 800)
          .then(resp => {
            const nativeIdleMs = typeof resp?.idle_ms === 'number' ? resp.idle_ms : null;
            const elapsed = nativeIdleMs !== null ? nativeIdleMs : Date.now() - lastUserActivityRef.current;
            if (elapsed >= threshold) {
              triggerIdleAutoLock();
            }
          })
          .catch(() => {
            if (Date.now() - lastUserActivityRef.current >= threshold) {
              triggerIdleAutoLock();
            }
          })
          .finally(() => {
            idlePollInFlight = false;
          });
        return;
      }
      const elapsed = Date.now() - lastUserActivityRef.current;
      if (elapsed >= threshold) {
        triggerIdleAutoLock();
      }
    }, 1000);

    return () => {
      window.removeEventListener('mousemove', handleUserActivity);
      window.removeEventListener('mousedown', handleUserActivity);
      window.removeEventListener('keydown', handleUserActivity);
      window.removeEventListener('touchstart', handleUserActivity);
      window.removeEventListener('scroll', handleUserActivity);
      clearInterval(idleInterval);
    };
  }, [idleLockEnabled, idleLockMinutes, isTimerRunning, isDesktopLocked, currentSoundTheme, isEn]);

  // Keydown unlock listener in Desktop App View
  useEffect(() => {
    if (!isDesktopLocked) return;
    const handleUnlockKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        setIsDesktopLocked(false);
        lastUserActivityRef.current = Date.now();
        soundEngine.play(currentSoundTheme, 'actionSuccess');
        showInAppToast(L('데스크톱 세션 잠금이 정상 해제되었습니다.', 'Desktop session unlocked successfully.'));
      }
    };
    window.addEventListener('keydown', handleUnlockKey);
    return () => window.removeEventListener('keydown', handleUnlockKey);
  }, [isDesktopLocked, currentSoundTheme, isEn]);

  const playSoundEffect = (
    trigger: 'buttonClick' | 'actionSuccess' | 'warningTick' | 'timerAlarm' | 'hourlyChime' | 'preview',
    overrideTheme?: SoundTheme
  ) => {
    if (!soundFeedbackEnabled && trigger === 'buttonClick') return;
    soundEngine.play(overrideTheme || currentSoundTheme, trigger);
  };

  const handleSelectSoundTheme = (themeId: SoundTheme) => {
    setCurrentSoundTheme(themeId);
    onSoundThemeChange?.(themeId);
    try {
      localStorage.setItem('power_sound_theme', themeId);
    } catch {}
    soundEngine.play(themeId, 'preview');
    const matched = SOUND_THEMES.find(t => t.id === themeId);
    const matchedName = isEn ? matched?.nameEn : matched?.nameKo;
    showInAppToast(
      L(`[${matchedName || themeId}] 알림음 테마가 적용되었습니다.`, `Alert sound theme applied: [${matchedName || themeId}]`)
    );
  };

  const handleVolumeChange = (vol: number) => {
    const clamped = Math.min(100, Math.max(0, vol));
    setCurrentSoundVolume(clamped);
    soundEngine.setVolume(clamped);
    onSoundVolumeChange?.(clamped);
  };

  const [prevSoundVolume, setPrevSoundVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_sound_prev_volume');
      return saved !== null ? Math.max(10, parseInt(saved, 10)) : (currentSoundVolume > 0 ? currentSoundVolume : 80);
    } catch {
      return 80;
    }
  });

  const handleToggleMuteAllDesktop = () => {
    if (currentSoundVolume > 0) {
      const volToSave = currentSoundVolume;
      setPrevSoundVolume(volToSave);
      try {
        localStorage.setItem('power_sound_prev_volume', String(volToSave));
      } catch {}
      handleVolumeChange(0);
      showInAppToast(L('모든 효과음 및 알림이 음소거되었습니다 (0%).', 'All sounds and alerts muted (0%).'));
    } else {
      const restoreVol = prevSoundVolume > 0 ? prevSoundVolume : 80;
      handleVolumeChange(restoreVol);
      showInAppToast(L(`사운드 볼륨이 ${restoreVol}%로 복원되었습니다.`, `Sound volume restored to ${restoreVol}%.`));
    }
  };

  const handleHourlyChimeToggle = (enabled: boolean) => {
    setCurrentHourlyChime(enabled);
    onHourlyChimeChange?.(enabled);
    try {
      localStorage.setItem('power_hourly_chime', enabled ? 'true' : 'false');
    } catch {}
    if (enabled) {
      soundEngine.play(currentSoundTheme, 'hourlyChime');
      showInAppToast(L('매시 정각 시계탑 차임벨이 활성화되었습니다.', 'Hourly clock tower chime enabled.'));
    } else {
      showInAppToast(L('정각 차임벨이 비활성화되었습니다.', 'Hourly chime disabled.'));
    }
  };

  const [rules, setRules] = useState<ScheduleRuleItem[]>(() => {
    try {
      if (isCppWebView2Runtime()) return [];
      const saved = localStorage.getItem('power_desktop_schedule_rules');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed as ScheduleRuleItem[];
      }
    } catch {
      // Ignore malformed storage
    }
    return [];
  });

  const persistScheduleRules = (nextRules: ScheduleRuleItem[]) => {
    try {
      localStorage.setItem('power_desktop_schedule_rules', JSON.stringify(nextRules));
    } catch {
      // Ignore storage quota errors
    }
    if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
      postCppHostRpc('save_rules', { rules: serializeRulesForCpp(nextRules) });
    }
  };

  const [logs, setLogs] = useState<string[]>(() => buildDefaultDesktopLogs(currentLang));

  // Smart Eco Mode (<20% battery)
  const effectiveEcoActive =
    powerSavingToggle &&
    (isPowerSavingActive || Boolean(battery && !battery.charging && battery.level <= 20));
  const prevEcoActiveRef = useRef<boolean>(false);
  useEffect(() => {
    if (effectiveEcoActive === prevEcoActiveRef.current) return;
    prevEcoActiveRef.current = effectiveEcoActive;
    const isEnNow = currentLangRef.current === 'en';
    const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
    if (effectiveEcoActive) {
      if (isCppWebView2Runtime()) {
        postCppHostRpc('set_display_brightness', { percent: 45 });
      }
      setLogs(prev => [
        isEnNow
          ? `[${ts}] [Smart Eco Mode] Battery <= 20% detected: Eco dim activated.`
          : `[${ts}] [스마트 절전] 배터리 20% 이하 감지: 화면 절전 및 백라이트 절감 모드가 가동되었습니다.`,
        ...prev.slice(0, 49),
      ]);
      showInAppToast(
        isEnNow
          ? 'Smart Eco Mode active (Battery <= 20%).'
          : '배터리 20% 이하 감지: 스마트 절전 모드가 활성화되었습니다.'
      );
    } else {
      if (isCppWebView2Runtime()) {
        postCppHostRpc('set_display_brightness', { percent: 80 });
      }
      setLogs(prev => [
        isEnNow
          ? `[${ts}] [Smart Eco Mode] Power restored or battery > 20%: normal brightness resumed.`
          : `[${ts}] [스마트 절전] 전원 연결 또는 배터리 회복으로 일반 모드로 복귀했습니다.`,
        ...prev.slice(0, 49),
      ]);
    }
  }, [effectiveEcoActive]);

  // Network Scheduler Fleet states
  const [internalLabDevices, setInternalLabDevices] = useState<LabDevice[]>([]);
  const [internalSelectedDeviceIPs, setInternalSelectedDeviceIPs] = useState<string[]>([]);
  const [internalRemoteControlLogs, setInternalRemoteControlLogs] = useState<string[]>(() => [
    currentLang === 'en'
      ? `[${new Date().toLocaleTimeString('en-US')}] [NetBeaconEngine] Remote control panel ready (awaiting command dispatch)`
      : `[${new Date().toLocaleTimeString('ko-KR')}] [NetBeaconEngine] 원격 제어판 초기화 완료 (선택된 디바이스 대상 명령 송출 대기 중)`
  ]);

  const labDevices = propLabDevices ?? internalLabDevices;
  const setLabDevices = onLabDevicesChange ?? setInternalLabDevices;
  const selectedDeviceIPs = propSelectedIps ?? internalSelectedDeviceIPs;
  const setSelectedDeviceIPs = onSelectedIpsChange ?? setInternalSelectedDeviceIPs;
  const remoteControlLogs = propRemoteControlLogs ?? internalRemoteControlLogs;

  const appendRemoteLog = (line: string) => {
    if (onAppendRemoteLog) {
      onAppendRemoteLog(line);
    } else {
      setInternalRemoteControlLogs(prev => [line, ...prev.slice(0, 59)]);
    }
  };

  const clearRemoteLogs = () => {
    if (onClearRemoteLogs) {
      onClearRemoteLogs();
    } else {
      setInternalRemoteControlLogs([
        `[${new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR')}] ${L('콘솔 로그가 초기화되었습니다.', 'Console logs cleared.')}`
      ]);
    }
  };

  useEffect(() => {
    setLabDevices(prev =>
      prev.map(d =>
        d.isSelf
          ? {
              ...d,
              timerRunning: isTimerRunning,
              timerPaused: isTimerRunning && isTimerPaused,
              remainingSeconds: isTimerRunning ? remainingSeconds : 0,
              activeMode: isTimerRunning ? powerMode : undefined,
            }
          : d
      )
    );
  }, [isTimerRunning, isTimerPaused, remainingSeconds, powerMode]);

  const refreshClientPairingState = async () => {
    if (lockedRole === 'scheduler') return;
    if (isCppWebView2Runtime()) {
      const pResp = await invokeCppHostRpc('get_pairing_state');
      if (pResp?.ok) {
        setPairingState(normalizePairingPayload(pResp));
      }
      return;
    }
    try {
      const res = await fetch('/api/fleet/security');
      if (res.ok) {
        const data = await res.json();
        const linked = Boolean(data.samePcLinked ?? data.samePcAnchorActive);
        setPairingState({
          paired: linked,
          samePcLinked: linked,
          sessionConnected: false,
          schedulerIp: linked ? '127.0.0.1' : '',
          schedulerHostname: linked ? 'Local Control Tower' : '',
          schedulerHwid: '',
          pendingRequest: null,
        });
      }
    } catch {
      // Ignore transient network errors
    }
  };

  const remainingSecondsRef = useRef(remainingSeconds);
  useEffect(() => {
    remainingSecondsRef.current = remainingSeconds;
  }, [remainingSeconds]);

  const targetEndMsRef = useRef<number>(0);

  // Hydrate real C++ agent preferences, pairing state & persisted rules on mount
  useEffect(() => {
    let active = true;

    if (!isCppWebView2Runtime()) {
      if (lockedRole !== 'scheduler') {
        refreshClientPairingState();
      }
      return;
    }

    (async () => {
      const prefsResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        boot_to_tray?: boolean;
        minimize_to_tray?: boolean;
        always_on_top?: boolean;
        force_close?: boolean;
        receiver_enabled?: boolean;
        auto_start?: boolean;
      }>('get_agent_prefs');
      if (active && prefsResp?.ok) {
        if (typeof prefsResp.always_on_top === 'boolean') setIsPinned(prefsResp.always_on_top);
        if (typeof prefsResp.auto_start === 'boolean') setAutoStart(prefsResp.auto_start);
        if (typeof prefsResp.boot_to_tray === 'boolean') setBootToTray(prefsResp.boot_to_tray);
        if (typeof prefsResp.minimize_to_tray === 'boolean') setMinimizeToTray(prefsResp.minimize_to_tray);
        if (typeof prefsResp.force_close === 'boolean') setForceClose(prefsResp.force_close);
        if (typeof prefsResp.receiver_enabled === 'boolean') setNetworkReceive(prefsResp.receiver_enabled);
      }

      if (lockedRole === 'scheduler') return;

      const rulesResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        rules?: Array<{
          id?: string;
          name?: string;
          rule_name?: string;
          cmd?: string;
          time?: string;
          days_csv?: string;
          enabled?: boolean;
          force_close?: boolean;
        }>;
      }>('get_rules');
      if (active && rulesResp?.ok && Array.isArray(rulesResp.rules)) {
        const langNow = currentLangRef.current;
        const isEnNow = langNow === 'en';
        const mapped: ScheduleRuleItem[] = rulesResp.rules.map((r, idx) => ({
          id: r.id || `rule-${idx + 1}`,
          name: r.name || r.rule_name || 'Scheduled Rule',
          mode: mapCmdToRuleMode(r.cmd || 'shutdown'),
          time: r.time || '18:00',
          days: decodeDaysCsv(r.days_csv || '0,1,2,3,4,5,6', langNow),
          enabled: r.enabled !== false,
          forceClose: r.force_close !== false,
        }));
        setRules(mapped);
        try {
          localStorage.setItem('power_desktop_schedule_rules', JSON.stringify(mapped));
        } catch {}
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Native Config] Loaded ${mapped.length} persistent rule(s) from %LOCALAPPDATA%\\PowerController.`
            : `[${ts}] [로컬 설정] %LOCALAPPDATA%\\PowerController에서 예약 규칙 ${mapped.length}건을 불러왔습니다.`,
          ...prev.slice(0, 49),
        ]);
      }

      const pResp = await invokeCppHostRpc('get_pairing_state');
      if (active && pResp?.ok) {
        setPairingState(normalizePairingPayload(pResp));
      }
    })();

    if (lockedRole === 'scheduler') {
      return () => {
        active = false;
      };
    }

    const unsub = subscribeCppHostEvents(payload => {
      if (!active) return;
      const ev = payload.event;
      const langNow = currentLangRef.current;
      const isEnNow = langNow === 'en';
      if (ev === 'pairing_state') {
        setPairingState(normalizePairingPayload(payload));
      } else if (ev === 'pairing_request') {
        setPairingState(prev => ({
          paired: prev?.paired ?? false,
          samePcLinked: prev?.samePcLinked ?? false,
          sessionConnected: prev?.sessionConnected ?? false,
          schedulerIp: prev?.schedulerIp ?? '',
          schedulerHostname: prev?.schedulerHostname ?? '',
          schedulerHwid: prev?.schedulerHwid ?? '',
          pendingRequest: {
            active: true,
            reqId: String(payload.req_id || ''),
            schedulerIp: String(payload.scheduler_ip || ''),
            schedulerHostname: String(payload.scheduler_hostname || 'PowerNetworkScheduler'),
            schedulerHwid: String(payload.scheduler_hwid || ''),
            sasCode: String(payload.sas_code || ''),
            expiresUtc: Number(payload.expires_utc || 0),
          },
        }));
        soundEngine.play(currentSoundThemeRef.current, 'warningTick');
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Settings] Received Control Tower pairing request (${String(payload.scheduler_ip || '')}, SAS ${String(payload.sas_code || '')}).`
            : `[${ts}] [환경설정] 원격 관제 연결 승인 요청 도착 (${String(payload.scheduler_ip || '')}, 코드 ${String(payload.sas_code || '')}).`,
          ...prev.slice(0, 49),
        ]);
      } else if (ev === 'timer_control') {
        const action = String(payload.action || '').toLowerCase();
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        if (action === 'pause') {
          targetEndMsRef.current = 0;
          setIsTimerPaused(true);
          if (typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0) {
            setRemainingSeconds(payload.remaining_seconds);
          }
          soundEngine.play(currentSoundThemeRef.current, 'buttonClick');
          setLogs(prev => [
            isEnNow ? `[${ts}] [Sync] Timer paused.` : `[${ts}] [동기화] 타이머가 일시 정지되었습니다.`,
            ...prev.slice(0, 49),
          ]);
        } else if (action === 'resume') {
          const nextRem =
            typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0
              ? payload.remaining_seconds
              : remainingSecondsRef.current;
          targetEndMsRef.current = nextRem > 0 ? Date.now() + nextRem * 1000 : 0;
          setIsTimerRunning(true);
          setIsTimerPaused(false);
          if (typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0) {
            setRemainingSeconds(payload.remaining_seconds);
          }
          soundEngine.play(currentSoundThemeRef.current, 'actionSuccess');
          setLogs(prev => [
            isEnNow ? `[${ts}] [Sync] Timer resumed.` : `[${ts}] [동기화] 타이머가 재개되었습니다.`,
            ...prev.slice(0, 49),
          ]);
        } else if (action === 'cancel') {
          targetEndMsRef.current = 0;
          setIsTimerRunning(false);
          setIsTimerPaused(false);
          soundEngine.play(currentSoundThemeRef.current, 'warningTick');
          setLogs(prev => [
            isEnNow ? `[${ts}] [Sync] Timer cancelled.` : `[${ts}] [동기화] 타이머가 취소되었습니다.`,
            ...prev.slice(0, 49),
          ]);
        } else if (action === 'start') {
          const nextRem =
            typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0
              ? payload.remaining_seconds
              : 600;
          targetEndMsRef.current = Date.now() + nextRem * 1000;
          setRemainingSeconds(nextRem);
          if (typeof payload.active_mode === 'string' && payload.active_mode) {
            setPowerMode(mapCmdToRuleMode(payload.active_mode));
          }
          setIsTimerRunning(true);
          setIsTimerPaused(false);
          soundEngine.play(currentSoundThemeRef.current, 'actionSuccess');
          setLogs(prev => [
            isEnNow ? `[${ts}] [Sync] Timer started.` : `[${ts}] [동기화] 타이머가 시작되었습니다.`,
            ...prev.slice(0, 49),
          ]);
        }
      } else if (ev === 'rules_synced' && Array.isArray(payload.rules)) {
        const mapped: ScheduleRuleItem[] = (payload.rules as Array<Record<string, unknown>>).map((r, idx) => ({
          id: String(r.id || `rule-${idx + 1}`),
          name: String(r.name || r.rule_name || 'Scheduled Rule'),
          mode: mapCmdToRuleMode(String(r.cmd || 'shutdown')),
          time: String(r.time || r.schedule_time || '18:00'),
          days: decodeDaysCsv(String(r.days_csv || '0,1,2,3,4,5,6'), langNow),
          enabled: r.enabled !== false,
          forceClose: r.force_close !== false,
        }));
        setRules(mapped);
        try {
          localStorage.setItem('power_desktop_schedule_rules', JSON.stringify(mapped));
        } catch {}
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Schedule Sync] Synced ${mapped.length} rule(s) from Control Tower.`
            : `[${ts}] [스케줄 동기화] 관제 타워에서 예약 규칙 ${mapped.length}건이 동기화되었습니다.`,
          ...prev.slice(0, 49),
        ]);
      } else if (ev === 'remote_command') {
        const action = String(payload.action || 'alarm');
        const cmdType = String(payload.cmd_type || 'command');
        const ruleName = String(payload.rule_name || '');
        const peerIp = String(payload.peer_ip || '');
        const isAlarm = cmdType === 'rule_alert' || action === 'alarm';
        soundEngine.play(currentSoundThemeRef.current, isAlarm ? 'timerAlarm' : 'actionSuccess');
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        const desc = ruleName ? `${ruleName} (${action})` : action;
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Remote Command] Executed "${desc}" from ${peerIp || 'Control Tower'}.`
            : `[${ts}] [원격 제어 수신] ${peerIp || '관제 타워'}에서 "${desc}" 명령을 수신·실행했습니다.`,
          ...prev.slice(0, 49),
        ]);
        showInAppToast(
          isEnNow ? `[Remote] Executed ${desc}` : `[원격 수신] "${desc}" 실행됨`
        );
      } else if (ev === 'rule_triggered') {
        const ruleName = String(payload.rule_name || 'Scheduled Rule');
        const ruleCmd = String(payload.cmd || 'alarm');
        const ruleTime = String(payload.time || '');
        soundEngine.play(currentSoundThemeRef.current, ruleCmd === 'alarm' ? 'timerAlarm' : 'actionSuccess');
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Auto Schedule] "${ruleName}" (${ruleCmd}${ruleTime ? ` @ ${ruleTime}` : ''}) triggered.`
            : `[${ts}] [예약 자동 실행] "${ruleName}" (${ruleCmd}${ruleTime ? ` @ ${ruleTime}` : ''}) 규칙이 실행되었습니다.`,
          ...prev.slice(0, 49),
        ]);
        showInAppToast(
          isEnNow ? `[Schedule] ${ruleName} (${ruleCmd})` : `[예약 실행] ${ruleName} (${ruleCmd})`
        );
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [lockedRole]);

  // Hydrate real HMAC site secret status
  const refreshSecretStatus = async () => {
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          id: string;
          ok: boolean;
          configured?: boolean;
          secret_length?: number;
          fingerprint?: string;
        }>('get_site_secret_status');
        if (resp?.ok) {
          setSecretStatus({
            configured: Boolean(resp.configured),
            secretLength: Number(resp.secret_length || 0),
            fingerprint: String(resp.fingerprint || ''),
          });
        }
        return;
      }
      const res = await fetch('/api/fleet/security');
      if (res.ok) {
        const data = await res.json();
        setSecretStatus({
          configured: Boolean(data.configured),
          secretLength: Number(data.secretLength || 0),
          fingerprint: String(data.fingerprint || ''),
        });
        if (typeof data.receiverEnabled === 'boolean') {
          setNetworkReceive(data.receiverEnabled);
        }
      }
    } catch {
      // Leave null when server unavailable
    }
  };

  useEffect(() => {
    if (activeApp === 'network' || activeApp === 'devices' || showSettingsModal || lockedRole === 'scheduler') {
      refreshSecretStatus();
    }
  }, [activeApp, showSettingsModal, lockedRole]);

  // Sync live countdown to C++ host
  useEffect(() => {
    if (!isCppWebView2Runtime() || lockedRole === 'scheduler') return;
    postCppHostRpc('sync_timer_state', {
      timer_running: isTimerRunning,
      timer_paused: isTimerPaused,
      remaining_seconds: remainingSecondsRef.current,
      active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
    });
  }, [isTimerRunning, isTimerPaused, powerMode, lockedRole]);

  useEffect(() => {
    if (!isCppWebView2Runtime() || lockedRole === 'scheduler' || !isTimerRunning) return;
    const syncId = setInterval(() => {
      postCppHostRpc('sync_timer_state', {
        timer_running: true,
        timer_paused: isTimerPaused,
        remaining_seconds: remainingSecondsRef.current,
        active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
      });
    }, 5000);
    return () => clearInterval(syncId);
  }, [isTimerRunning, isTimerPaused, powerMode, lockedRole]);

  // Synchronize initial boot log when language changes
  useEffect(() => {
    setLogs(prev => {
      if (prev.length === 1 && (prev[0].includes('PowerController v') || prev[0].includes('PowerController 초기화'))) {
        return buildDefaultDesktopLogs(currentLang);
      }
      return prev;
    });
    if (!propRemoteControlLogs) {
      setInternalRemoteControlLogs(prev => {
        if (prev.length === 1 && prev[0].includes('[NetBeaconEngine]')) {
          return [
            currentLang === 'en'
              ? `[${new Date().toLocaleTimeString('en-US')}] [NetBeaconEngine] Remote control panel ready (awaiting command dispatch)`
              : `[${new Date().toLocaleTimeString('ko-KR')}] [NetBeaconEngine] 원격 제어판 초기화 완료 (선택된 디바이스 대상 명령 송출 대기 중)`
          ];
        }
        return prev;
      });
    }
  }, [currentLang]);

  // Browser recurring schedule rule checker
  const lastFiredRuleMinuteRef = useRef<Record<string, string>>({});
  useEffect(() => {
    if (isCppWebView2Runtime() || lockedRole === 'scheduler') return;
    const checker = setInterval(() => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const hhmm = `${hh}:${mm}`;
      const dow = String(now.getDay());
      const dateStamp = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()} ${hhmm}`;

      rules.forEach(rule => {
        if (!rule.enabled || rule.time !== hhmm) return;
        const allowedDays = encodeDaysCsv(rule.days).split(',');
        if (!allowedDays.includes(dow)) return;
        if (lastFiredRuleMinuteRef.current[rule.id] === dateStamp) return;
        lastFiredRuleMinuteRef.current[rule.id] = dateStamp;

        soundEngine.play(currentSoundTheme, rule.mode === 'alarm' ? 'timerAlarm' : 'actionSuccess');
        const ts = now.toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEn
            ? `[${ts}] [Schedule Matched] '${rule.name}' triggered (${rule.mode})`
            : `[${ts}] [예약 실행] '${rule.name}' 규칙 시각(${hhmm}) 도달 — 동작: ${rule.mode}`,
          ...prev.slice(0, 49),
        ]);
        showInAppToast(
          L(`예약 규칙 [${rule.name}] 시각(${hhmm}) 도달`, `Scheduled rule [${rule.name}] triggered at ${hhmm}`)
        );
      });
    }, 1000);
    return () => clearInterval(checker);
  }, [rules, currentSoundTheme, lockedRole, isEn]);

  // Countdown effect with wall-clock deadline
  useEffect(() => {
    if (isTimerRunning && !isTimerPaused && remainingSeconds > 0) {
      if (targetEndMsRef.current === 0) {
        targetEndMsRef.current = Date.now() + remainingSeconds * 1000;
      }
    } else {
      targetEndMsRef.current = 0;
    }
  }, [isTimerRunning, isTimerPaused]);

  useEffect(() => {
    if (!isTimerRunning || isTimerPaused) return;
    const interval = setInterval(() => {
      const deadline = targetEndMsRef.current;
      if (deadline <= 0) return;
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(rem);
      if (rem <= 0) {
        targetEndMsRef.current = 0;
      }
    }, 500);
    return () => clearInterval(interval);
  }, [isTimerRunning, isTimerPaused]);

  useEffect(() => {
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { lang: currentLang });
    }
  }, [currentLang]);

  useEffect(() => {
    if (lockedRole === 'scheduler') return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isCppWebView2Runtime()) {
        invokeCppHostRpc<{
          id: string;
          ok: boolean;
          timer_running?: boolean;
          timer_paused?: boolean;
          remaining_seconds?: number;
          active_mode?: string;
        }>('query_host_status', {})
          .then(resp => {
            if (resp && resp.ok) {
              const running = Boolean(resp.timer_running);
              const paused = Boolean(resp.timer_paused);
              setIsTimerRunning(running);
              setIsTimerPaused(paused);
              if (typeof resp.remaining_seconds === 'number') {
                setRemainingSeconds(resp.remaining_seconds);
                targetEndMsRef.current =
                  running && !paused && resp.remaining_seconds > 0
                    ? Date.now() + resp.remaining_seconds * 1000
                    : 0;
              } else if (!running || paused) {
                targetEndMsRef.current = 0;
              }
              if (typeof resp.active_mode === 'string' && resp.active_mode) {
                setPowerMode(mapCmdToRuleMode(resp.active_mode));
              }
            }
          })
          .catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [lockedRole]);

  const triggerActionDone = async () => {
    const timestamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    if (powerMode === 'alarm') {
      soundEngine.play(currentSoundTheme, 'timerAlarm');
      setLogs(prev => [
        isEn
          ? `[${timestamp}] [Timer Executed] Alarm notification played.`
          : `[${timestamp}] [알람 실행] 타이머 만료 알람음이 울렸습니다.`,
        ...prev.slice(0, 49),
      ]);
      showInAppToast(L('[완료] 알람 알림이 울렸습니다.', '[Completed] Alarm notification triggered.'));
      return;
    }

    if (isCppWebView2Runtime()) {
      const nativeAction = powerMode === 'restart' ? 'reboot' : powerMode;
      const resp = await invokeCppHostRpc<{ id: string; ok: boolean; message?: string }>('native_power_action', {
        action: nativeAction,
        grace_sec: 0,
        force_close: forceClose,
      });
      const ok = Boolean(resp?.ok);
      if (ok) {
        soundEngine.play(currentSoundTheme, 'actionSuccess');
        setLogs(prev => [
          isEn
            ? `[${timestamp}] [Native Power Executed] Win32 API '${powerMode}' invoked (Force: ${forceClose ? '/f' : 'off'}).`
            : `[${timestamp}] [실제 전원 실행] Win32 API '${powerMode}' 명령을 실행했습니다. (강제 닫기: ${forceClose ? '/f' : '없음'})`,
          ...prev.slice(0, 49),
        ]);
        showInAppToast(L(`[실행 완료] 시스템 ${powerMode} 동작이 시작되었습니다.`, `[Executed] System ${powerMode} started.`));
      } else {
        soundEngine.play(currentSoundTheme, 'warningTick');
        setLogs(prev => [
          isEn
            ? `[${timestamp}] [Native Power Error] Failed to execute '${powerMode}': ${resp?.message || 'Privilege or OS error'}`
            : `[${timestamp}] [전원 실행 실패] '${powerMode}' 실행 오류: ${resp?.message || '권한 또는 OS 오류'}`,
          ...prev.slice(0, 49),
        ]);
        showInAppToast(L(`전원 동작(${powerMode}) 실행에 실패했습니다.`, `Failed to execute ${powerMode}.`));
      }
      return;
    }

    soundEngine.play(currentSoundTheme, 'actionSuccess');
    setLogs(prev => [
      isEn
        ? `[${timestamp}] [Timer Completed] Countdown reached 00:00:00 (Web preview cannot power off host OS).`
        : `[${timestamp}] [타이머 만료] 00:00:00 도달 (웹 미리보기 환경에서는 OS 전원을 직접 차단하지 않습니다).`,
      ...prev.slice(0, 49),
    ]);
    showInAppToast(
      L(
        `[타이머 만료] ${powerMode} (실제 OS 전원 제어는 설치형 앱에서 실행됩니다)`,
        `[Timer Ended] ${powerMode} (Native OS power action runs in installed app)`
      )
    );
  };

  const prevDesktopSecRef = useRef<number>(remainingSeconds);
  useEffect(() => {
    if (!isTimerRunning || isTimerPaused) {
      prevDesktopSecRef.current = remainingSeconds;
      return;
    }
    const prevSec = prevDesktopSecRef.current;
    if (remainingSeconds === prevSec) return;
    prevDesktopSecRef.current = remainingSeconds;

    if (remainingSeconds <= 0) {
      targetEndMsRef.current = 0;
      setIsTimerRunning(false);
      setIsTimerPaused(false);
      triggerActionDone();
      return;
    }
    if ((remainingSeconds <= 10 && remainingSeconds > 0) || remainingSeconds === 30 || remainingSeconds === 60) {
      playSoundEffect('warningTick');
    }
  }, [isTimerRunning, isTimerPaused, remainingSeconds, currentSoundTheme, soundFeedbackEnabled, powerMode, forceClose, isEn]);

  // Preference & Win32 host handlers
  const handleAlwaysOnTopChange = (enabled: boolean) => {
    setIsPinned(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_always_on_top', { enabled });
      postCppHostRpc('save_agent_prefs', { always_on_top: enabled });
    }
    showInAppToast(enabled ? L('창 상단 고정 활성화', 'Always on Top enabled') : L('창 상단 고정 해제', 'Always on Top disabled'));
  };

  const handleAutoStartChange = async (enabled: boolean) => {
    if (isCppWebView2Runtime()) {
      const resp = await invokeCppHostRpc<{ id: string; ok: boolean; enabled?: boolean }>('set_auto_start', {
        enabled,
        start_in_tray: bootToTray,
      });
      const actual = typeof resp?.enabled === 'boolean' ? resp.enabled : enabled;
      setAutoStart(actual);
      if (resp?.ok) {
        showInAppToast(
          actual
            ? L('Windows 시작 프로그램에 등록되었습니다.', 'Added to Windows startup registry.')
            : L('Windows 시작 프로그램에서 해제되었습니다.', 'Removed from Windows startup registry.')
        );
      } else {
        showInAppToast(L('시작 프로그램 레지스트리 설정에 실패했습니다.', 'Failed to update startup registry.'));
      }
    } else {
      setAutoStart(enabled);
    }
  };

  const handleBootToTrayChange = (enabled: boolean) => {
    setBootToTray(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { boot_to_tray: enabled });
      if (autoStart) {
        postCppHostRpc('set_auto_start', { enabled: true, start_in_tray: enabled });
      }
    }
  };

  const handleMinimizeToTrayChange = (enabled: boolean) => {
    setMinimizeToTray(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { minimize_to_tray: enabled });
    }
  };

  const handleForceCloseChange = (enabled: boolean) => {
    setForceClose(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { force_close: enabled });
    }
  };

  const handleNetworkReceiveToggle = (enabled: boolean) => {
    setNetworkReceive(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_receiver_enabled', { enabled });
      postCppHostRpc('save_agent_prefs', { receiver_enabled: enabled });
    } else {
      void fetch('/api/fleet/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiverEnabled: enabled }),
      }).catch(() => undefined);
    }
  };

  const startTimer = () => {
    let targetTotal = remainingSeconds;
    let scheduleLabel = '';

    if (runType === 'timer') {
      const total = inputH * 3600 + inputM * 60 + inputS;
      if (total <= 0) {
        showInAppToast(L('타이머 시간을 1초 이상 입력해 주세요.', 'Please enter at least 1 second.'));
        playSoundEffect('buttonClick');
        return;
      }
      targetTotal = total;
      setRemainingSeconds(total);
    } else {
      if (inputH < 0 || inputH > 23 || inputM < 0 || inputM > 59) {
        showInAppToast(L('시는 0~23, 분은 0~59 사이로 입력해 주세요.', 'Enter hours 0-23 and minutes 0-59.'));
        playSoundEffect('buttonClick');
        return;
      }
      const now = new Date();
      const targetTime = new Date(now);
      targetTime.setHours(inputH, inputM, 0, 0);
      if (targetTime.getTime() <= now.getTime()) {
        targetTime.setDate(targetTime.getDate() + 1);
      }
      targetTotal = Math.max(1, Math.floor((targetTime.getTime() - now.getTime()) / 1000));
      scheduleLabel = targetTime.toLocaleTimeString(isEn ? 'en-US' : 'ko-KR', { hour: '2-digit', minute: '2-digit' });
      setRemainingSeconds(targetTotal);
    }

    targetEndMsRef.current = Date.now() + targetTotal * 1000;
    setIsTimerPaused(false);
    setIsTimerRunning(true);
    playSoundEffect('actionSuccess');
    const timestamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    setLogs(prev => [
      runType === 'schedule'
        ? isEn
          ? `[${timestamp}] [Schedule Started] Target: ${scheduleLabel}, Mode: ${powerMode}, Countdown: ${formatDigitalTime(targetTotal)}, Force: ${forceClose ? '/f' : 'off'}`
          : `[${timestamp}] [정시 예약 시작] 목표: ${scheduleLabel}, 모드: ${powerMode}, 남은시간: ${formatDigitalTime(targetTotal)}, 강제종료: ${forceClose ? '/f' : '미적용'}`
        : isEn
        ? `[${timestamp}] [Timer Started] Mode: ${powerMode}, Remaining: ${formatDigitalTime(targetTotal)}, Force: ${forceClose ? '/f' : 'off'}`
        : `[${timestamp}] [타이머 시작] 모드: ${powerMode}, 남은시간: ${formatDigitalTime(targetTotal)}, 강제종료: ${forceClose ? '/f' : '미적용'}`,
      ...prev
    ]);
    showInAppToast(
      runType === 'schedule'
        ? L(`${scheduleLabel} 예약 타이머가 시작되었습니다.`, `Scheduled for ${scheduleLabel}.`)
        : L('타이머가 시작되었습니다.', 'Timer started.')
    );
  };

  const pauseTimer = () => {
    if (!isTimerRunning || isTimerPaused) return;
    targetEndMsRef.current = 0;
    setIsTimerPaused(true);
    playSoundEffect('buttonClick');
    const timestamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    setLogs(prev => [
      isEn ? `[${timestamp}] [Timer Paused] Timer paused` : `[${timestamp}] [일시 정지] 타이머가 일시 정지되었습니다.`,
      ...prev
    ]);
    showInAppToast(L('타이머가 일시 정지되었습니다.', 'Timer paused.'));
  };

  const resumeTimer = () => {
    if (!isTimerRunning || !isTimerPaused) return;
    targetEndMsRef.current = Date.now() + Math.max(0, remainingSeconds) * 1000;
    setIsTimerPaused(false);
    playSoundEffect('actionSuccess');
    const timestamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    setLogs(prev => [
      isEn ? `[${timestamp}] [Timer Resumed] Timer resumed` : `[${timestamp}] [타이머 재개] 타이머 카운트다운이 재개되었습니다.`,
      ...prev
    ]);
    showInAppToast(L('타이머가 재개되었습니다.', 'Timer resumed.'));
  };

  const stopTimer = () => {
    targetEndMsRef.current = 0;
    setIsTimerRunning(false);
    setIsTimerPaused(false);
    playSoundEffect('buttonClick');
    const timestamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    setLogs(prev => [
      isEn ? `[${timestamp}] [Timer Stopped] Timer stopped` : `[${timestamp}] [타이머 중지] 타이머가 중지되었습니다.`,
      ...prev
    ]);
    showInAppToast(L('타이머가 중지되었습니다.', 'Timer stopped.'));
  };

  const resetTimer = () => {
    targetEndMsRef.current = 0;
    setIsTimerRunning(false);
    setIsTimerPaused(false);
    playSoundEffect('buttonClick');
    const total = inputH * 3600 + inputM * 60 + inputS;
    setRemainingSeconds(total > 0 ? total : 30 * 60);
    showInAppToast(L('타이머가 초기화되었습니다.', 'Timer reset.'));
  };

  const handleApprovePairing = async (reqId: string) => {
    if (!isCppWebView2Runtime()) return;
    const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('approve_pairing', { req_id: reqId });
    if (resp?.ok) {
      playSoundEffect('actionSuccess');
      showInAppToast(L('원격 관제 연결이 승인되었습니다.', 'Remote Control Tower pairing approved.'));
      await refreshClientPairingState();
    } else {
      playSoundEffect('warningTick');
      showInAppToast(resp?.message || L('연결 승인 처리에 실패했습니다.', 'Failed to approve pairing.'));
    }
  };

  const handleDeclinePairing = async (reqId: string) => {
    if (!isCppWebView2Runtime()) return;
    await invokeCppHostRpc('decline_pairing', { req_id: reqId });
    playSoundEffect('buttonClick');
    showInAppToast(L('연결 요청을 거절했습니다.', 'Pairing request declined.'));
    await refreshClientPairingState();
  };

  const handleDisconnectPairing = async () => {
    if (!isCppWebView2Runtime()) return;
    const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('disconnect_pairing', {});
    if (resp?.ok) {
      playSoundEffect('buttonClick');
      showInAppToast(L('원격 관제 연결이 해제되었습니다.', 'Remote Control Tower connection disconnected.'));
      await refreshClientPairingState();
    } else {
      showInAppToast(resp?.message || L('연결 해제에 실패했습니다.', 'Failed to disconnect pairing.'));
    }
  };

  const addPresetTime = (sec: number) => {
    playSoundEffect('buttonClick');
    const nextRem = computeExtendedRemainingSeconds(remainingSeconds, sec);
    setRemainingSeconds(nextRem);
    if (isTimerRunning && !isTimerPaused) {
      targetEndMsRef.current = Date.now() + nextRem * 1000;
      if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
        postCppHostRpc('sync_timer_state', {
          timer_running: true,
          timer_paused: false,
          remaining_seconds: nextRem,
          active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
        });
      }
    }
    showInAppToast(
      isEn
        ? `Added +${sec >= 3600 ? `${sec / 3600}h` : `${sec / 60}m`}.`
        : `+${sec >= 3600 ? `${sec / 3600}시간` : `${sec / 60}분`} 추가되었습니다.`
    );
  };

  const applyPresetSeconds = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    setInputH(h);
    setInputM(m);
    setInputS(0);
    setRemainingSeconds(sec);
    if (isTimerRunning && !isTimerPaused) {
      targetEndMsRef.current = Date.now() + sec * 1000;
      if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
        postCppHostRpc('sync_timer_state', {
          timer_running: true,
          timer_paused: false,
          remaining_seconds: sec,
          active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
        });
      }
    } else {
      targetEndMsRef.current = 0;
    }
    playSoundEffect('buttonClick');
    showInAppToast(
      L(
        `${sec >= 3600 ? `${sec / 3600}시간` : `${sec / 60}분`} 프리셋이 설정되었습니다.`,
        `Preset (${sec >= 3600 ? `${sec / 3600}h` : `${sec / 60}m`}) applied.`
      )
    );
  };

  return {
    currentLang,
    internalLangSource,
    isEn,
    L,
    currentTheme,
    setCurrentTheme,
    themeClasses,
    activeApp,
    setActiveApp,
    updateAppRole,
    isWindowMaximized,
    setIsWindowMaximized,
    activeTab,
    setActiveTab,
    powerMode,
    setPowerMode,
    runType,
    setRunType,
    inputH,
    setInputH,
    inputM,
    setInputM,
    inputS,
    setInputS,
    remainingSeconds,
    isTimerRunning,
    isTimerPaused,
    pairingState,
    isPinned,
    autoStart,
    bootToTray,
    minimizeToTray,
    forceClose,
    networkReceive,
    hostAuthToken,
    setHostAuthToken,
    schedulerAuthToken,
    setSchedulerAuthToken,
    masterRecoveryKey,
    setMasterRecoveryKey,
    powerSavingToggle,
    setPowerSavingToggle,
    idleLockEnabled,
    setIdleLockEnabled,
    idleLockMinutes,
    setIdleLockMinutes,
    isDesktopLocked,
    setIsDesktopLocked,
    finalWarningDismissed,
    setFinalWarningDismissed,
    lastUserActivityRef,
    showSettingsModal,
    setShowSettingsModal,
    settingsSecretDraft,
    setSettingsSecretDraft,
    secretStatus,
    setSecretStatus,
    refreshSecretStatus,
    latestRelease,
    hasUpdate,
    isCheckingUpdates,
    showUpdateModal,
    setShowUpdateModal,
    updateBannerDismissed,
    setUpdateBannerDismissed,
    checkUpdate,
    showToast,
    showInAppToast,
    lockClockText,
    currentSoundTheme,
    currentSoundVolume,
    prevSoundVolume,
    currentHourlyChime,
    soundFeedbackEnabled,
    setSoundFeedbackEnabled,
    selectedSoundTestTrigger,
    setSelectedSoundTestTrigger,
    playSoundEffect,
    handleSelectSoundTheme,
    handleVolumeChange,
    handleToggleMuteAllDesktop,
    handleHourlyChimeToggle,
    rules,
    setRules,
    persistScheduleRules,
    logs,
    setLogs,
    effectiveEcoActive,
    labDevices,
    setLabDevices,
    selectedDeviceIPs,
    setSelectedDeviceIPs,
    remoteControlLogs,
    appendRemoteLog,
    clearRemoteLogs,
    handleDesktopLangSwitch,
    handleDesktopLangAutoReset,
    handleAlwaysOnTopChange,
    handleAutoStartChange,
    handleBootToTrayChange,
    handleMinimizeToTrayChange,
    handleForceCloseChange,
    handleNetworkReceiveToggle,
    formatDigitalTime,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    resetTimer,
    handleApprovePairing,
    handleDeclinePairing,
    handleDisconnectPairing,
    addPresetTime,
    applyPresetSeconds,
  };
}
