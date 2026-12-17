import React, { useState, useEffect, useRef } from 'react';
import {
  Power,
  RotateCw,
  Moon,
  Monitor,
  LogOut,
  Bell,
  Play,
  Pause,
  RotateCcw,
  Square,
  Settings,
  Calendar,
  Clock,
  FileText,
  Trash2,
  Plus,
  ShieldCheck,
  Cpu,
  Wifi,
  HardDrive,
  AlertTriangle,
  Lock,
  Link2,
  Unlink,
  BatteryCharging,
  BatteryFull,
  BatteryMedium,
  BatteryLow,
  Zap,
  Maximize2,
  Minimize2,
  X,
  ChevronUp,
  ChevronDown,
  Download,
  Volume2,
  VolumeX,
  Volume1,
  Check,
  KeyRound,
  Timer,
  ExternalLink,
} from 'lucide-react';
import {
  APP_VERSION,
  DEVELOPER_NAME,
  COPYRIGHT_OWNER,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  COMPANY_URL,
  COMPANY_NAME_KO,
  COMPANY_NAME_EN,
  HostControlBridge,
  LabDevice,
  LabDeviceStatus,
  LicenseInfo,
  PairingState,
  SoundTheme,
  ThemeType,
} from '../types';
import { soundEngine, SOUND_THEMES } from '../utils/soundEngine';
import { UpdateModal, useGitHubReleaseCheck } from './GitHubUpdateBanner';
import { LabNetworkFleetPanel } from './LabNetworkFleetPanel';
import { invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole, postCppHostRpc, subscribeCppHostEvents } from '../utils/cppWebViewBridge';
import { PowerControllerLogo } from './PowerControllerLogo';
import {
  AppLang,
  getInitialLanguage,
  saveLanguagePreference,
  clearLanguagePreference
} from '../utils/i18n';
import { isFinalTenSecondsActive } from '../utils/timerHelpers';

export type DesktopWindowType = 'main' | 'network' | 'injector' | 'devices';

interface DesktopAppViewProps {
  onSwitchToWeb?: () => void;
  onOpenLicense?: () => void;
  isWebAvailable?: boolean;
  lockedRole?: NativeAppRole | null;
  isNativeRuntime?: boolean;
  lang?: AppLang;
  onLangChange?: (lang: AppLang) => void;
  langSource?: 'auto' | 'manual';
  onResetLangAuto?: () => void;
  battery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
  isPowerSavingActive?: boolean;
  soundTheme?: SoundTheme;
  onSoundThemeChange?: (theme: SoundTheme) => void;
  soundVolume?: number;
  onSoundVolumeChange?: (volume: number) => void;
  hourlyChime?: boolean;
  onHourlyChimeChange?: (enabled: boolean) => void;
  soundFeedbackEnabled?: boolean;
  onSoundFeedbackChange?: (enabled: boolean) => void;
  theme?: ThemeType;
  onThemeChange?: (theme: ThemeType) => void;
  activeApp?: DesktopWindowType;
  onActiveAppChange?: (app: DesktopWindowType) => void;
  labDevices?: LabDevice[];
  onLabDevicesChange?: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  selectedIps?: string[];
  onSelectedIpsChange?: React.Dispatch<React.SetStateAction<string[]>>;
  remoteControlLogs?: string[];
  onAppendRemoteLog?: (line: string) => void;
  onClearRemoteLogs?: () => void;
  networkReceive?: boolean;
  onNetworkReceiveChange?: (enabled: boolean) => void;
  hostAuthToken?: string;
  onHostAuthTokenChange?: (token: string) => void;
  schedulerAuthToken?: string;
  onSchedulerAuthTokenChange?: (token: string) => void;
  masterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (key: string) => void;
  hostControl?: HostControlBridge;
  licenseInfo?: LicenseInfo;
  deviceHwid?: string;
  onOpenCommercialLicense?: () => void;
  requestedTab?: { tab: 'control' | 'scheduler' | 'history' | 'settings'; nonce: number } | null;
  onTimerActiveChange?: (active: boolean) => void;
}

interface ScheduleRuleItem {
  id: string;
  name: string;
  mode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';
  time: string;
  days: string[];
  enabled: boolean;
  forceClose: boolean;
}

export const DesktopAppView: React.FC<DesktopAppViewProps> = ({
  onSwitchToWeb,
  onOpenLicense,
  isWebAvailable = true,
  lockedRole = null,
  isNativeRuntime = false,
  lang: propLang,
  onLangChange,
  langSource: propLangSource,
  onResetLangAuto,
  battery,
  isPowerSavingActive = false,
  soundTheme: propSoundTheme,
  onSoundThemeChange,
  soundVolume: propSoundVolume,
  onSoundVolumeChange,
  hourlyChime: propHourlyChime,
  onHourlyChimeChange,
  soundFeedbackEnabled: propSoundFeedbackEnabled,
  onSoundFeedbackChange,
  theme: propTheme,
  onThemeChange,
  activeApp: propActiveApp,
  onActiveAppChange,
  labDevices: propLabDevices,
  onLabDevicesChange,
  selectedIps: propSelectedIps,
  onSelectedIpsChange,
  remoteControlLogs: propRemoteControlLogs,
  onAppendRemoteLog,
  onClearRemoteLogs,
  networkReceive: propNetworkReceive,
  onNetworkReceiveChange,
  hostAuthToken: propHostAuthToken,
  onHostAuthTokenChange,
  schedulerAuthToken: propSchedulerAuthToken,
  onSchedulerAuthTokenChange,
  masterRecoveryKey: propMasterRecoveryKey,
  onMasterRecoveryKeyChange,
  licenseInfo,
  deviceHwid,
  onOpenCommercialLicense,
  requestedTab = null,
  onTimerActiveChange,
}) => {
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

  const isLight = currentTheme === 'white' || currentTheme === 'beige';
  const isDark = currentTheme === 'dark';
  const isGray = currentTheme === 'gray';
  const isWhite = currentTheme === 'white';
  const isBeige = currentTheme === 'beige';

  const windowBg = isDark ? 'bg-[#11151f] text-slate-100 border-[#23293a]' 
    : isGray ? 'bg-[#263244] text-slate-100 border-[#3c4b62]'
    : isWhite ? 'bg-[#ffffff] text-slate-900 border-slate-200'
    : 'bg-[#fbf7f0] text-[#2c2217] border-[#d3c5b0]';

  const titleBarBg = isDark ? 'bg-[#0e121b] border-[#23293a] text-slate-100'
    : isGray ? 'bg-[#1e293b] border-[#3c4b62] text-slate-100'
    : isWhite ? 'bg-[#ffffff] border-slate-200 text-slate-900'
    : 'bg-[#f3eadc] border-[#d3c5b0] text-[#2c2217]';

  const panelBg = isDark ? 'bg-[#161b27] border-[#252c3e] text-slate-200'
    : isGray ? 'bg-[#1e293b] border-[#3b4a62] text-slate-100'
    : isWhite ? 'bg-slate-50 border-slate-200 text-slate-900'
    : 'bg-[#f3ebde] border-[#d3c5b0] text-[#2c2217]';

  const cardBg = isDark ? 'bg-[#1b2130] border-[#2a3247] text-slate-100'
    : isGray ? 'bg-[#2b374b] border-[#42536e] text-slate-100'
    : isWhite ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-[#fdfaf4] border-[#d8cbb8] text-[#2c2217]';

  const primaryText = isDark ? 'text-slate-100'
    : isGray ? 'text-slate-100'
    : isWhite ? 'text-slate-900'
    : 'text-[#2c2217]';

  const secondaryText = isDark ? 'text-slate-400'
    : isGray ? 'text-slate-300'
    : isWhite ? 'text-slate-600'
    : 'text-[#6c5942]';

  const inputFieldBg = isDark ? 'bg-[#0e121b] border-[#2f384e] text-slate-100'
    : isGray ? 'bg-[#172030] border-[#475569] text-slate-100'
    : isWhite ? 'bg-white border-slate-300 text-slate-900'
    : 'bg-[#faf5ec] border-[#c8bcaa] text-[#2c2217]';

  const subtleBtnBg = isDark ? 'bg-[#1f2637] hover:bg-[#293247] text-slate-200 border-[#2f384e]'
    : isGray ? 'bg-[#293548] hover:bg-[#334259] text-slate-100 border-[#475569]'
    : isWhite ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
    : 'bg-[#ebe1d1] hover:bg-[#e1d4bf] text-[#2c2217] border-[#c8bcaa]';

  const headerChipBg = isDark ? 'bg-[#161b27] border-[#252c3e] text-slate-200'
    : isGray ? 'bg-[#293548] border-[#475569] text-slate-100'
    : isWhite ? 'bg-slate-100 border-slate-200 text-slate-800'
    : 'bg-[#ebe1d1] border-[#d3c5b0] text-[#2c2217]';

  const subtleDivider = isDark ? 'border-[#252c3e]'
    : isGray ? 'border-[#3c4b62]'
    : isWhite ? 'border-slate-200'
    : 'border-[#d3c5b0]';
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

  // Window frame states
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);

  // Main PowerController.exe states
  const [activeTab, setActiveTab] = useState<'control' | 'scheduler' | 'history' | 'settings'>('control');
  useEffect(() => {
    if (requestedTab && (lockedRole !== 'scheduler' || activeApp === 'main')) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab?.nonce]);
  const [showAdminSecurityDrawer, setShowAdminSecurityDrawer] = useState(false);
  const [powerMode, setPowerMode] = useState<'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm'>('shutdown');
  const [runType, setRunType] = useState<'timer' | 'schedule'>('timer');
  
  // Timer spinbox inputs
  const [inputH, setInputH] = useState(0);
  const [inputM, setInputM] = useState(30);
  const [inputS, setInputS] = useState(0);

  // Timer run countdown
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
  const [deviceFilterQuery, setDeviceFilterQuery] = useState('');
  const [deviceStatusFilter, setDeviceStatusFilter] = useState<'all' | 'online' | 'offline' | 'failed'>('all');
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
  const lastUserActivityRef = useRef<number>(Date.now());

  // Settings popup inside desktop
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsSecretDraft, setSettingsSecretDraft] = useState('');
  const [showSchedulerPopup, setShowSchedulerPopup] = useState(false);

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
  const [showToast, setShowToast] = useState<string | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lockClockText, setLockClockText] = useState<string>(() => new Date().toLocaleTimeString());

  useEffect(() => {
    if (!isDesktopLocked) return;
    setLockClockText(new Date().toLocaleTimeString());
    const timer = setInterval(() => {
      setLockClockText(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(timer);
  }, [isDesktopLocked]);

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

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

  // Pull-down selection state for sound audition test
  const [selectedSoundTestTrigger, setSelectedSoundTestTrigger] = useState<
    'preview' | 'warningTick' | 'hourlyChime' | 'timerAlarm' | 'actionSuccess'
  >('preview');

  // Power Mode UI Display format: 'dropdown' (clean, compact) vs 'grid' (expanded buttons)
  const [powerModeDisplayMode, setPowerModeDisplayMode] = useState<'dropdown' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('desktop_power_mode_display');
      return (saved as 'dropdown' | 'grid') || 'dropdown';
    } catch {
      return 'dropdown';
    }
  });


  // Sync with prop changes if passed from App.tsx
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

  // AudioContext unlock on first user gesture (mouse click or key down)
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

  // System Idle Auto-Lock in Desktop App View (native GetLastInputInfo / LowLevelInputIdleNative.dll + DOM fallback)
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

  const DAY_TOKEN_TO_INDEX: Record<string, string> = {
    '일': '0', Sun: '0', '0': '0',
    '월': '1', Mon: '1', '1': '1',
    '화': '2', Tue: '2', '2': '2',
    '수': '3', Wed: '3', '3': '3',
    '목': '4', Thu: '4', '4': '4',
    '금': '5', Fri: '5', '5': '5',
    '토': '6', Sat: '6', '6': '6',
  };
  const INDEX_TO_DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
  const INDEX_TO_DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const encodeDaysCsv = (days: string[]): string => {
    if (days.includes('매일') || days.includes('Daily')) return '0,1,2,3,4,5,6';
    if (days.includes('평일') || days.includes('Weekdays')) return '1,2,3,4,5';
    if (days.includes('주말') || days.includes('Weekends')) return '0,6';
    const indices = days
      .map(d => DAY_TOKEN_TO_INDEX[d.trim()])
      .filter((v): v is string => Boolean(v));
    return indices.length > 0 ? Array.from(new Set(indices)).join(',') : '0,1,2,3,4,5,6';
  };

  const decodeDaysCsv = (daysCsv: string, targetLang: AppLang): string[] => {
    const parts = daysCsv.split(',').map(s => s.trim()).filter(Boolean);
    const unique = Array.from(new Set(parts)).sort();
    if (unique.join(',') === '0,1,2,3,4,5,6' || parts.length === 0) {
      return [targetLang === 'en' ? 'Daily' : '매일'];
    }
    const table = targetLang === 'en' ? INDEX_TO_DAY_EN : INDEX_TO_DAY_KO;
    return unique.map(idx => table[Number(idx)]).filter(Boolean);
  };

  const mapCmdToRuleMode = (cmd: string): ScheduleRuleItem['mode'] => {
    const c = (cmd || '').toLowerCase();
    if (c === 'reboot' || c === 'restart') return 'restart';
    if (c === 'sleep' || c === 'hibernate') return 'sleep';
    if (c === 'screenoff') return 'screenoff';
    if (c === 'logout') return 'logout';
    if (c === 'alarm') return 'alarm';
    return 'shutdown';
  };

  const serializeRulesForCpp = (items: ScheduleRuleItem[]) =>
    items.map(r => ({
      id: r.id,
      name: r.name,
      rule_name: r.name,
      cmd: r.mode === 'restart' ? 'reboot' : r.mode,
      time: r.time,
      days_csv: encodeDaysCsv(r.days),
      enabled: r.enabled,
      force_close: r.forceClose,
    }));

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

  // New rule form
  const [newRuleName, setNewRuleName] = useState(() => (currentLang === 'en' ? 'Night Auto Shutdown' : '야간 자동 종료'));
  const [newRuleTime, setNewRuleTime] = useState('23:00');
  const [newRuleMode, setNewRuleMode] = useState<'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm'>('shutdown');

  const buildDefaultLogs = (targetLang: AppLang): string[] =>
    targetLang === 'en'
      ? [`[${new Date().toLocaleTimeString('en-US')}] [System] PowerController v${APP_VERSION} ready.`]
      : [`[${new Date().toLocaleTimeString('ko-KR')}] [시스템] PowerController v${APP_VERSION} 준비 완료.`];

  // Logs
  const [logs, setLogs] = useState<string[]>(() => buildDefaultLogs(currentLang));

  // Smart Eco Mode (<20% battery): displays Eco indicator, dims UI, and lowers monitor DDC brightness in native mode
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

  // Network Scheduler Fleet states (hydrated from real C++/Express backend)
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

  // Keep Seat #01 (Host PC) synced with PowerController.exe live countdown/mode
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

  const normalizePairingPayload = (raw: Record<string, unknown> | null | undefined): PairingState | null => {
    if (!raw) return null;
    const pendingRaw = (raw.pending_request || raw.pendingRequest) as Record<string, unknown> | undefined;
    const reqId = String(pendingRaw?.req_id || pendingRaw?.reqId || '');
    const sasCode = String(pendingRaw?.sas_code || pendingRaw?.sasCode || '');
    return {
      paired: Boolean(raw.paired),
      samePcLinked: Boolean(raw.same_pc_linked ?? raw.samePcLinked),
      sessionConnected: Boolean(raw.session_connected ?? raw.sessionConnected),
      schedulerIp: String(raw.scheduler_ip || raw.schedulerIp || ''),
      schedulerHostname: String(raw.scheduler_hostname || raw.schedulerHostname || ''),
      schedulerHwid: String(raw.scheduler_hwid || raw.schedulerHwid || ''),
      pendingRequest:
        pendingRaw && (pendingRaw.active || reqId)
          ? {
              active: Boolean(pendingRaw.active ?? Boolean(reqId)),
              reqId,
              schedulerIp: String(pendingRaw.scheduler_ip || pendingRaw.schedulerIp || ''),
              schedulerHostname: String(pendingRaw.scheduler_hostname || pendingRaw.schedulerHostname || ''),
              schedulerHwid: String(pendingRaw.scheduler_hwid || pendingRaw.schedulerHwid || ''),
              sasCode,
              expiresUtc: Number(pendingRaw.expires_utc ?? pendingRaw.expiresUtc ?? 0),
            }
          : null,
    };
  };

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

  // Hydrate real HMAC site secret status (fingerprint only, zero plaintext leak)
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

  // Keep remainingSeconds ref so 5s timer sync interval is not reset every 1 second
  const remainingSecondsRef = useRef(remainingSeconds);
  useEffect(() => {
    remainingSecondsRef.current = remainingSeconds;
  }, [remainingSeconds]);

  // Sync live countdown, pause state & power mode to C++ host so beacons & TCP 9989 sessions report accurate state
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

  // Synchronize default input label / initial boot log when language changes (without touching user rules)
  useEffect(() => {
    setNewRuleName(prev =>
      prev === '야간 자동 종료' || prev === 'Night Auto Shutdown'
        ? currentLang === 'en'
          ? 'Night Auto Shutdown'
          : '야간 자동 종료'
        : prev
    );
    setLogs(prev => {
      if (prev.length === 1 && (prev[0].includes('PowerController v') || prev[0].includes('PowerController 초기화'))) {
        return buildDefaultLogs(currentLang);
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

  // Real recurring schedule rule checker in browser mode (C++ mode runs background scheduler_thread natively)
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

  // Countdown effect with wall-clock target deadline (prevents background throttling drift when minimized to tray)
  const targetEndMsRef = useRef<number>(0);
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

  // Sync language to C++ host on change
  useEffect(() => {
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { lang: currentLang });
    }
  }, [currentLang]);

  // Re-query host status when window becomes visible again after being hidden in tray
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
                setPowerMode(mapCmdToRuleMode(resp.active_mode) as any);
              }
            }
          })
          .catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [lockedRole]);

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

  // Real agent preference & Win32 host RPC handlers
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

  const formatDigitalTime = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
    const nextRem = Math.max(0, remainingSeconds + sec);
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

  const addScheduleRule = () => {
    if (!newRuleName.trim()) return;
    playSoundEffect('actionSuccess');
    const newRule: ScheduleRuleItem = {
      id: Date.now().toString(),
      name: newRuleName.trim(),
      mode: newRuleMode,
      time: newRuleTime,
      days: [L('매일', 'Daily')],
      enabled: true,
      forceClose
    };
    const nextRules = [...rules, newRule];
    setRules(nextRules);
    persistScheduleRules(nextRules);
    setNewRuleName('');
    showInAppToast(L(`'${newRule.name}' 스케줄이 등록되었습니다.`, `Rule '${newRule.name}' registered.`));
    setLogs(prev => [
      isEn
        ? `[${new Date().toLocaleTimeString('en-US')}] [Schedule Added] ${newRule.name} (${newRule.time})`
        : `[${new Date().toLocaleTimeString('ko-KR')}] [신규 스케줄 등록] ${newRule.name} (${newRule.time})`,
      ...prev.slice(0, 49)
    ]);
  };

  const deleteScheduleRule = (id: string) => {
    playSoundEffect('buttonClick');
    const nextRules = rules.filter(r => r.id !== id);
    setRules(nextRules);
    persistScheduleRules(nextRules);
    showInAppToast(L('스케줄 규칙이 삭제되었습니다.', 'Schedule rule deleted.'));
  };

  const toggleRuleEnabled = (id: string) => {
    const nextRules = rules.map(r => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    setRules(nextRules);
    persistScheduleRules(nextRules);
  };

  const desktopBg = isDark ? 'bg-[#0b0e14] text-slate-100'
    : isGray ? 'bg-[#1a2232] text-slate-100'
    : isWhite ? 'bg-[#f1f5f9] text-slate-900'
    : 'bg-[#efe7da] text-[#2c2217]';

  return (
    <div className={`min-h-screen ${desktopBg} flex flex-col font-sans select-none antialiased`}>
      {hasUpdate && !updateBannerDismissed && latestRelease && (
        <div className="bg-emerald-700 text-white px-4 py-1.5 text-xs flex items-center justify-between border-b border-emerald-600 z-40">
          <div className="flex items-center gap-2 font-semibold tabular-nums">
            <Bell className="w-3.5 h-3.5 shrink-0" />
            <span>
              {L(
                `새 업데이트 감지됨: ${latestRelease.tagName} (현재 v${APP_VERSION}) — 확인 후 셀프 업데이트를 진행할 수 있습니다.`,
                `New release available: ${latestRelease.tagName} (Current v${APP_VERSION}) — confirm to run self-update.`
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowUpdateModal(true)}
              className="px-2.5 py-0.5 rounded bg-white text-emerald-800 font-bold hover:bg-slate-100 cursor-pointer text-[11px] whitespace-nowrap"
            >
              {L('업데이트 확인 / 설치', 'Review & Update')}
            </button>
            <button
              onClick={() => setUpdateBannerDismissed(true)}
              className="p-1 rounded hover:bg-white/20 text-white/90 cursor-pointer"
              title={L('닫기', 'Dismiss')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Unified 4-Theme Top Application Toolbar */}
      <header className={`border-b px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs ${titleBarBg}`}>
        <div className="flex items-center gap-2.5 shrink-0">
          <PowerControllerLogo
            role={lockedRole === 'scheduler' || activeApp === 'network' || activeApp === 'devices' ? 'scheduler' : 'client'}
            className="w-6 h-6 shrink-0"
          />
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className={`font-bold text-[13px] ${primaryText}`}>
              {lockedRole === 'scheduler' || activeApp === 'network'
                ? 'PowerNetworkScheduler'
                : activeApp === 'devices'
                ? 'DeviceController'
                : activeApp === 'injector'
                ? 'ScheduleInjector'
                : 'PowerController'}
            </span>
            <span className={`font-mono tabular-nums text-[11px] ${secondaryText}`}>
              v{APP_VERSION}
            </span>
          </div>
        </div>

        {/* Center Zone: Role-Locked Telemetry (Scheduler only) OR 2-App Preview Switcher */}
        {lockedRole === 'scheduler' ? (
          <div className="flex items-center gap-4 text-xs tabular-nums whitespace-nowrap">
            <span className={secondaryText}>
              {L('등록 단말', 'Fleet')}{' '}
              <strong className={primaryText}>{labDevices.length}</strong>
            </span>
            <span className={`font-semibold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
              {L('온라인', 'Online')} {labDevices.filter(d => d.status === 'online').length}
            </span>
            <span className={secondaryText}>
              {L('오프라인', 'Offline')} {labDevices.filter(d => d.status === 'offline').length}
            </span>
            <span className={`hidden lg:inline font-mono text-[11px] ${secondaryText}`}>
              TCP 9988/9989 · UDP 9986
            </span>
          </div>
        ) : lockedRole === 'client' ? null : (
          <div className={`flex items-center gap-1 p-0.5 rounded border flex-wrap ${panelBg}`}>
            <button
              type="button"
              onClick={() => {
                setActiveApp('main');
                playSoundEffect('buttonClick');
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeApp === 'main'
                  ? 'bg-blue-600 text-white font-bold'
                  : `${secondaryText} hover:opacity-80`
              }`}
            >
              <Power className="w-3 h-3" />
              <span>{L('메인 앱 (일반용)', 'PowerController')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveApp('network');
                playSoundEffect('buttonClick');
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeApp === 'network' || activeApp === 'devices'
                  ? 'bg-blue-600 text-white font-bold'
                  : `${secondaryText} hover:opacity-80`
              }`}
            >
              <Wifi className="w-3 h-3" />
              <span>{L('네트워크 관제 앱 (관리용)', 'PowerNetworkScheduler')}</span>
            </button>
          </div>
        )}

        {/* Right Utility Actions */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {battery && lockedRole !== 'scheduler' && activeApp !== 'network' && (
            <div
              className={`flex items-center gap-1.5 px-2 py-1 border rounded whitespace-nowrap text-[11px] font-mono tabular-nums ${headerChipBg}`}
              title={
                isEn
                  ? `Battery: ${battery.level}% (${battery.charging ? 'Charging' : 'On Battery'})`
                  : `배터리 상태: ${battery.level}% (${battery.charging ? '충전 중' : '배터리 사용 중'})`
              }
            >
              {battery.charging ? (
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
              ) : battery.level <= 20 ? (
                <BatteryLow className="w-3.5 h-3.5 text-rose-500" />
              ) : battery.level <= 60 ? (
                <BatteryMedium className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <BatteryFull className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span className="font-bold">{battery.level}%</span>
              <span className={secondaryText}>
                {battery.charging ? L('충전', 'AC') : L('배터리', 'Bat')}
              </span>
              {effectiveEcoActive && (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-sans font-bold">
                  {L('절전', 'ECO')}
                </span>
              )}
            </div>
          )}

          {/* Language Switcher */}
          <div
            className={`flex items-center border rounded p-0.5 ${headerChipBg}`}
            title={
              internalLangSource === 'auto'
                ? L('브라우저 기본 언어 자동 감지됨', 'Auto-detected from browser locale')
                : L('수동 선택된 언어', 'Manually selected language')
            }
          >
            <button
              type="button"
              onClick={() => handleDesktopLangSwitch('ko')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                currentLang === 'ko' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              KO
            </button>
            <button
              type="button"
              onClick={() => handleDesktopLangSwitch('en')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                currentLang === 'en' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              EN
            </button>
          </div>

          {/* Sound Volume & Explicit Settings Button (visible in non-main apps like PowerNetworkScheduler) */}
          {activeApp !== 'main' && (
            <button
              type="button"
              onClick={() => {
                playSoundEffect('buttonClick');
                setShowSettingsModal(true);
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 border rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              title={L('환경설정, 테마 및 알림음 설정 열기', 'Open Settings, Theme & Alert Audio')}
            >
              <Settings className="w-3.5 h-3.5 text-blue-500" />
              <span>{L('설정', 'Settings')}</span>
              <span className={`font-mono font-bold tabular-nums text-[10.5px] ${secondaryText}`}>
                {currentSoundVolume}%
              </span>
            </button>
          )}

          {/* Mute Toggle */}
          <button
            type="button"
            onClick={handleToggleMuteAllDesktop}
            className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 border whitespace-nowrap ${
              currentSoundVolume === 0
                ? isLight
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                : subtleBtnBg
            }`}
            title={
              currentSoundVolume === 0
                ? L(`음소거 해제 (${prevSoundVolume}% 복원)`, `Unmute (${prevSoundVolume}%)`)
                : L('모든 효과음 즉시 음소거 (0%)', 'Mute all sounds (0%)')
            }
          >
            {currentSoundVolume === 0 ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-500" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
            )}
            <span>{currentSoundVolume === 0 ? L('음소거 해제', 'Unmute') : L('음소거', 'Mute')}</span>
          </button>

          {/* Update Check */}
          <button
            type="button"
            onClick={() => {
              if (!latestRelease && !isCheckingUpdates) checkUpdate();
              setShowUpdateModal(true);
            }}
            className={`px-2.5 py-1 text-white font-bold rounded flex items-center gap-1 transition-colors text-[11px] cursor-pointer whitespace-nowrap ${
              hasUpdate ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-blue-600 hover:bg-blue-500'
            }`}
            title={L('최신 버전 및 업데이트 확인', 'Check for updates')}
          >
            <Download className="w-3 h-3" />
            <span>{hasUpdate ? L('새 업데이트', 'Update Ready') : L('업데이트', 'Updates')}</span>
          </button>

          {/* Admin/Commercial License & EULA & Web Switcher — Hidden from regular PowerController users */}
          {activeApp !== 'main' && lockedRole !== 'client' && onOpenCommercialLicense && (
            <button
              type="button"
              onClick={onOpenCommercialLicense}
              className={`px-2 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] font-bold cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                isLight
                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                  : 'bg-amber-600/15 hover:bg-amber-600/25 text-amber-300 border-amber-500/35'
              }`}
              title={L('상용 라이선스(HWID) 및 v3.0 보안 센터', 'Commercial HWID License & v3.0 Security')}
            >
              <KeyRound className="w-3 h-3 text-amber-500" />
              <span>
                {licenseInfo
                  ? `${licenseInfo.tier} (${licenseInfo.maxSeats === 0 ? '∞' : licenseInfo.maxSeats})`
                  : 'v3.0 License'}
              </span>
            </button>
          )}

          {activeApp !== 'main' && lockedRole !== 'client' && onOpenLicense && (
            <button
              type="button"
              onClick={onOpenLicense}
              className={`px-2 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
            >
              <FileText className="w-3 h-3 text-emerald-500" />
              <span>{L('약관', 'EULA')}</span>
            </button>
          )}

          {activeApp !== 'main' && lockedRole !== 'client' && !isNativeRuntime && isWebAvailable && onSwitchToWeb && (
            <button
              type="button"
              onClick={onSwitchToWeb}
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded transition-colors flex items-center gap-1 text-[11px] cursor-pointer whitespace-nowrap"
            >
              <span>{L('웹 대시보드', 'Web View')}</span>
            </button>
          )}

          {(isNativeRuntime || isCppWebView2Runtime()) && (
            <button
              type="button"
              onClick={() => {
                playSoundEffect('buttonClick');
                postCppHostRpc('window_action', { action: 'hide_to_tray' });
              }}
              className={`px-2 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] font-semibold cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              title={L('시스템 트레이로 최소화 (백그라운드 유지)', 'Hide Window to System Tray')}
            >
              <Minimize2 className="w-3 h-3" />
              <span>{L('트레이', 'Tray')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Desktop Workspace Area */}
      <main className={`flex-1 ${activeApp === 'main' ? 'p-3 sm:p-4' : 'p-3 sm:p-5'} flex flex-col items-center justify-start overflow-y-auto transition-opacity duration-300 ${desktopBg} ${effectiveEcoActive ? 'opacity-90' : 'opacity-100'}`}>
        {/* ========================================================================= */}
        {/* WINDOW 1: PowerController.exe (Clean End-User Desktop Utility Window)     */}
        {/* ========================================================================= */}
        {activeApp === 'main' && (
          <div
            className={`w-full max-w-[780px] rounded-lg overflow-hidden flex flex-col border ${windowBg} ${
              isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
            }`}
            style={{ fontFamily: "'Plus Jakarta Sans', 'Noto Sans KR', 'Malgun Gothic', 'Segoe UI', sans-serif" }}
          >
            {/* Top Utility Tab Navigation Strip */}
            <div className={`flex items-center justify-between gap-2 border-b px-4 pt-2 ${titleBarBg}`}>
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {[
                  { id: 'control' as const, label: L('간편 제어', 'Quick Control'), icon: Clock },
                  { id: 'scheduler' as const, label: L(`반복 스케줄 (${rules.length})`, `Scheduler (${rules.length})`), icon: Calendar },
                  { id: 'history' as const, label: L('동작 기록', 'Activity Logs'), icon: FileText },
                  { id: 'settings' as const, label: L('환경 설정', 'Settings'), icon: Settings },
                ].map(tab => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id);
                        playSoundEffect('buttonClick');
                      }}
                      className={`px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap -mb-[1px] ${
                        isActive
                          ? isLight
                            ? 'border-blue-600 text-blue-700'
                            : 'border-blue-400 text-blue-400'
                          : `border-transparent ${secondaryText} hover:opacity-85`
                      }`}
                    >
                      <tab.icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* In-app Toast Notification */}
            {showToast && (
              <div className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
                {showToast}
              </div>
            )}

            {/* Utility Window Body */}
            <div className="p-4 space-y-3.5 text-xs">
              {/* ============================================================= */}
              {/* TAB 1: Control Tab (Balanced 2-Column Ergonomic Grid)         */}
              {/* ============================================================= */}
              {activeTab === 'control' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch">
                    {/* Left Column: Run Mode + Digital Countdown + Primary CTA */}
                    <div className={`md:col-span-5 border rounded-lg p-3.5 flex flex-col justify-between gap-3 ${panelBg}`}>
                      {/* Run Type Switch */}
                      <div className={`grid grid-cols-2 gap-1 p-1 rounded border ${cardBg}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setRunType('timer');
                            playSoundEffect('buttonClick');
                          }}
                          className={`py-1.5 px-2 rounded font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            runType === 'timer' ? 'bg-blue-600 text-white' : secondaryText
                          }`}
                        >
                          <Timer className="w-3.5 h-3.5 shrink-0" />
                          <span>{L('시간 타이머', 'Countdown')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRunType('schedule');
                            if (inputH > 23) setInputH(23);
                            playSoundEffect('buttonClick');
                          }}
                          className={`py-1.5 px-2 rounded font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            runType === 'schedule' ? 'bg-blue-600 text-white' : secondaryText
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{L('특정 시각 예약', 'Target Time')}</span>
                        </button>
                      </div>

                      {/* Digital Counter Display */}
                      {(() => {
                        const isFinalTenSeconds = isFinalTenSecondsActive(isTimerRunning, remainingSeconds, isTimerPaused);
                        return (
                          <div className={`border rounded-md py-6 px-3 text-center flex-1 flex flex-col items-center justify-center transition-all duration-300 ${cardBg} ${
                            isFinalTenSeconds
                              ? isLight
                                ? 'border-rose-500/80 ring-2 ring-rose-500/20 bg-rose-50/40'
                                : 'border-rose-500/80 ring-2 ring-rose-500/25 shadow-lg shadow-rose-500/10'
                              : ''
                          }`}>
                            <div className={`text-[11px] font-semibold mb-2 tabular-nums ${
                              isFinalTenSeconds
                                ? isLight ? 'text-rose-600 animate-pulse' : 'text-rose-400 animate-pulse'
                                : secondaryText
                            }`}>
                              {isTimerRunning
                                ? isTimerPaused
                                  ? L('일시 정지 상태', 'Timer Paused')
                                  : isFinalTenSeconds
                                  ? L('잠시 후 동작 실행', 'Executing Imminently')
                                  : L('카운트다운 실행 중', 'Countdown Running')
                                : runType === 'schedule'
                                ? L(
                                    `목표 시각: ${String(Math.min(23, inputH)).padStart(2, '0')}:${String(Math.min(59, inputM)).padStart(2, '0')} (24h)`,
                                    `Target: ${String(Math.min(23, inputH)).padStart(2, '0')}:${String(Math.min(59, inputM)).padStart(2, '0')} (24h)`
                                  )
                                : L('대기 상태 (실행 준비)', 'Standby (Ready)')}
                            </div>
                            <div className={`text-4xl sm:text-[44px] leading-none font-mono font-bold tracking-wider tabular-nums transition-colors duration-200 ${
                              isTimerRunning
                                ? isTimerPaused
                                  ? isLight ? 'text-amber-700' : 'text-amber-400'
                                  : isFinalTenSeconds
                                  ? `${isLight ? 'text-rose-600' : 'text-rose-400'} animate-countdown-pulse drop-shadow-[0_0_12px_rgba(244,63,94,0.45)]`
                                  : isLight ? 'text-emerald-700' : 'text-emerald-400'
                                : isLight ? 'text-blue-700' : 'text-blue-400'
                            }`}>
                              {formatDigitalTime(remainingSeconds)}
                            </div>
                        <div className={`text-[11px] mt-2.5 font-semibold ${secondaryText}`}>
                          {L('예정 동작:', 'Action:')}{' '}
                          <span className={primaryText}>
                            {powerMode === 'shutdown'
                              ? L('시스템 종료', 'Shutdown')
                              : powerMode === 'restart'
                              ? L('다시 시작', 'Restart')
                              : powerMode === 'sleep'
                              ? L('절전 모드', 'Sleep')
                              : powerMode === 'screenoff'
                              ? L('화면 끄기', 'Screen Off')
                              : powerMode === 'logout'
                              ? L('로그아웃', 'Sign Out')
                              : L('알람 알림', 'Alarm Only')}
                          </span>
                        </div>
                      </div>
                        );
                      })()}

                      {/* Primary Execution Buttons */}
                      <div className="flex items-center gap-1.5">
                        {!isTimerRunning ? (
                          <button
                            type="button"
                            onClick={startTimer}
                            className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Play className="w-4 h-4 fill-white" />
                            <span>{L('타이머 시작', 'Start Timer')}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={isTimerPaused ? resumeTimer : pauseTimer}
                              className={`flex-1 py-2.5 text-white font-bold rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                                isTimerPaused ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-amber-600 hover:bg-amber-500'
                              }`}
                            >
                              {isTimerPaused ? <Play className="w-4 h-4 fill-white" /> : <Pause className="w-4 h-4" />}
                              <span>{isTimerPaused ? L('재개', 'Resume') : L('일시정지', 'Pause')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={stopTimer}
                              className="px-3 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Square className="w-3.5 h-3.5 fill-white" />
                              <span>{L('중지', 'Stop')}</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={resetTimer}
                          className={`px-3 py-2.5 font-bold rounded flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap border ${subtleBtnBg}`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{L('리셋', 'Reset')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Right Column: Power Action + Time Spinboxes + Quick Presets + Options */}
                    <div className={`md:col-span-7 border rounded-lg p-3.5 flex flex-col justify-between gap-3 ${panelBg}`}>
                      {/* Power Action Selector */}
                      <div className="space-y-1.5">
                        <div className={`flex items-center justify-between text-[11px] font-semibold ${secondaryText}`}>
                          <span>{L('전원 동작 선택', 'Power Action')}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = powerModeDisplayMode === 'dropdown' ? 'grid' : 'dropdown';
                              setPowerModeDisplayMode(next);
                              try { localStorage.setItem('desktop_power_mode_display', next); } catch {}
                              playSoundEffect('buttonClick');
                            }}
                            className="underline cursor-pointer hover:opacity-80 whitespace-nowrap"
                          >
                            {powerModeDisplayMode === 'dropdown'
                              ? L('버튼 그리드 보기', 'Expand Grid')
                              : L('드롭다운 접기', 'Compact Select')}
                          </button>
                        </div>

                        {powerModeDisplayMode === 'dropdown' ? (
                          <div className="relative">
                            <select
                              value={powerMode}
                              onChange={(e) => {
                                setPowerMode(e.target.value as any);
                                playSoundEffect('buttonClick');
                                const labels: Record<string, string> = {
                                  shutdown: L('시스템 종료', 'Shutdown'),
                                  restart: L('다시 시작', 'Restart'),
                                  sleep: L('절전 모드', 'Sleep'),
                                  screenoff: L('화면 끄기', 'Screen Off'),
                                  logout: L('로그아웃', 'Sign Out'),
                                  alarm: L('알람 알림', 'Alarm Only'),
                                };
                                showInAppToast(
                                  L(
                                    `전원 동작: [${labels[e.target.value] || e.target.value}] 설정됨`,
                                    `Power Action set to [${labels[e.target.value] || e.target.value}]`
                                  )
                                );
                              }}
                              className={`w-full border hover:border-blue-500/70 rounded px-3 py-2 text-xs font-bold appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-8 ${inputFieldBg}`}
                            >
                              <option value="shutdown">{L('1. 시스템 종료 (Shutdown) - 모든 앱 닫고 PC 전원 끄기', '1. Shutdown - Close all apps and power off PC')}</option>
                              <option value="restart">{L('2. 다시 시작 (Restart) - 운영체제 안전 재부팅', '2. Restart - Reboot operating system safely')}</option>
                              <option value="sleep">{L('3. 절전 모드 (Sleep) - RAM 상태 유지 저전력 대기', '3. Sleep - Keep session in RAM in low-power state')}</option>
                              <option value="screenoff">{L('4. 화면 끄기 (Screen Off) - 작업 유지 및 모니터 소등', '4. Screen Off - Turn off monitor while running tasks')}</option>
                              <option value="logout">{L('5. 로그아웃 (Sign Out) - 현재 사용자 세션 종료', '5. Sign Out - Safely log off current user session')}</option>
                              <option value="alarm">{L('6. 알람 알림 (Alarm Only) - 전원 동작 없이 알림음만 실행', '6. Alarm Only - Ring alert chime without power action')}</option>
                            </select>
                            <ChevronDown className={`w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${secondaryText}`} />
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-1.5">
                            {[
                              { id: 'shutdown', label: L('종료', 'Shutdown'), icon: Power, color: 'bg-red-600 text-white' },
                              { id: 'restart', label: L('재시작', 'Restart'), icon: RotateCw, color: 'bg-orange-600 text-white' },
                              { id: 'sleep', label: L('절전', 'Sleep'), icon: Moon, color: 'bg-indigo-600 text-white' },
                              { id: 'screenoff', label: L('화면끔', 'Screen Off'), icon: Monitor, color: 'bg-purple-600 text-white' },
                              { id: 'logout', label: L('로그아웃', 'Sign Out'), icon: LogOut, color: 'bg-slate-700 text-white' },
                              { id: 'alarm', label: L('알람', 'Alarm'), icon: Bell, color: 'bg-amber-600 text-white' }
                            ].map(mode => {
                              const isSelected = powerMode === mode.id;
                              return (
                                <button
                                  key={mode.id}
                                  type="button"
                                  onClick={() => {
                                    setPowerMode(mode.id as any);
                                    playSoundEffect('buttonClick');
                                  }}
                                  className={`py-1.5 px-2 rounded font-bold text-[11px] flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                                    isSelected ? `${mode.color} border-transparent` : subtleBtnBg
                                  }`}
                                >
                                  <mode.icon className="w-3.5 h-3.5 shrink-0" />
                                  <span>{mode.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Time Spinbox Inputs + Quick Presets */}
                      <div className={`border rounded-md p-2.5 space-y-2.5 ${cardBg}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`text-[11px] font-semibold ${secondaryText}`}>
                            {runType === 'schedule'
                              ? L('실행 시각 지정 (24시간제 시:분)', 'Target 24h Time (H : M)')
                              : L('타이머 시간 지정 (시 / 분 / 초)', 'Timer Duration (H / M / S)')}
                          </span>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            {/* Hour */}
                            <div className="flex items-center gap-1">
                              <div className={`flex items-center border rounded ${inputFieldBg}`}>
                                <input
                                  type="number"
                                  min="0"
                                  max={runType === 'schedule' ? 23 : 99}
                                  value={inputH}
                                  onChange={e => {
                                    const maxH = runType === 'schedule' ? 23 : 99;
                                    setInputH(Math.min(maxH, Math.max(0, parseInt(e.target.value) || 0)));
                                  }}
                                  className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
                                />
                                <div className={`flex flex-col border-l ${subtleDivider}`}>
                                  <button
                                    type="button"
                                    onClick={() => setInputH(prev => Math.min(runType === 'schedule' ? 23 : 99, prev + 1))}
                                    className={`px-1 ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                                  >
                                    <ChevronUp className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInputH(prev => Math.max(0, prev - 1))}
                                    className={`px-1 ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                                  >
                                    <ChevronDown className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              </div>
                              <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('시', 'H')}</span>
                            </div>

                            {/* Minute */}
                            <div className="flex items-center gap-1">
                              <div className={`flex items-center border rounded ${inputFieldBg}`}>
                                <input
                                  type="number"
                                  min="0"
                                  max="59"
                                  value={inputM}
                                  onChange={e => setInputM(Math.min(59, Math.max(0, parseInt(e.target.value) || 0)))}
                                  className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
                                />
                                <div className={`flex flex-col border-l ${subtleDivider}`}>
                                  <button
                                    type="button"
                                    onClick={() => setInputM(prev => Math.min(59, prev + 1))}
                                    className={`px-1 ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                                  >
                                    <ChevronUp className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInputM(prev => Math.max(0, prev - 1))}
                                    className={`px-1 ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                                  >
                                    <ChevronDown className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              </div>
                              <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('분', 'M')}</span>
                            </div>

                            {/* Second */}
                            {runType === 'timer' && (
                              <div className="flex items-center gap-1">
                                <div className={`flex items-center border rounded ${inputFieldBg}`}>
                                  <input
                                    type="number"
                                    min="0"
                                    max="59"
                                    value={inputS}
                                    onChange={e => setInputS(Math.min(59, Math.max(0, parseInt(e.target.value) || 0)))}
                                    className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
                                  />
                                  <div className={`flex flex-col border-l ${subtleDivider}`}>
                                    <button
                                      type="button"
                                      onClick={() => setInputS(prev => Math.min(59, prev + 1))}
                                      className={`px-1 ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                                    >
                                      <ChevronUp className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setInputS(prev => Math.max(0, prev - 1))}
                                      className={`px-1 ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                                    >
                                      <ChevronDown className="w-2.5 h-2.5" />
                                    </button>
                                  </div>
                                </div>
                                <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('초', 'S')}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Quick Presets */}
                        <div className={`flex items-center gap-1.5 pt-2 border-t ${subtleDivider}`}>
                          <div className="relative flex-1">
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val) return;
                                if (val.startsWith('add:')) {
                                  const sec = parseInt(val.split(':')[1], 10);
                                  addPresetTime(sec);
                                } else if (val.startsWith('set:')) {
                                  const sec = parseInt(val.split(':')[1], 10);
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
                                }
                                e.target.value = '';
                              }}
                              className={`w-full border rounded px-2.5 py-1 text-[11px] appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-7 font-medium ${inputFieldBg}`}
                            >
                              <option value="">{L('빠른 시간 프리셋 선택...', 'Quick time preset...')}</option>
                              <optgroup label={L('시간 추가 (누적)', 'Add Time')}>
                                <option value="add:300">{L('+5분 추가', '+5m Add')}</option>
                                <option value="add:600">{L('+10분 추가', '+10m Add')}</option>
                                <option value="add:900">{L('+15분 추가', '+15m Add')}</option>
                                <option value="add:1800">{L('+30분 추가', '+30m Add')}</option>
                                <option value="add:2700">{L('+45분 추가', '+45m Add')}</option>
                                <option value="add:3600">{L('+1시간 추가', '+1h Add')}</option>
                                <option value="add:7200">{L('+2시간 추가', '+2h Add')}</option>
                              </optgroup>
                              <optgroup label={L('즉시 타이머 설정 (리셋)', 'Quick Set Timer')}>
                                <option value="set:1800">{L('30분 타이머 설정', 'Set 30m Timer')}</option>
                                <option value="set:3600">{L('1시간 타이머 설정', 'Set 1h Timer')}</option>
                                <option value="set:7200">{L('2시간 타이머 설정', 'Set 2h Timer')}</option>
                                <option value="set:10800">{L('3시간 타이머 설정', 'Set 3h Timer')}</option>
                              </optgroup>
                            </select>
                            <ChevronDown className={`w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${secondaryText}`} />
                          </div>
                          <button
                            type="button"
                            onClick={() => addPresetTime(10 * 60)}
                            className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer shrink-0 whitespace-nowrap ${subtleBtnBg}`}
                          >
                            {L('+10분', '+10m')}
                          </button>
                          <button
                            type="button"
                            onClick={() => addPresetTime(30 * 60)}
                            className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer shrink-0 whitespace-nowrap ${subtleBtnBg}`}
                          >
                            {L('+30분', '+30m')}
                          </button>
                          <button
                            type="button"
                            onClick={() => addPresetTime(60 * 60)}
                            className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer shrink-0 whitespace-nowrap ${subtleBtnBg}`}
                          >
                            {L('+1시간', '+1h')}
                          </button>
                        </div>
                      </div>

                      {/* Core Execution Options (Clean General-User Options) */}
                      <div className={`border rounded-md p-2.5 ${cardBg}`}>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 text-[11px]">
                          <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                            <input
                              type="checkbox"
                              checked={isPinned}
                              onChange={e => handleAlwaysOnTopChange(e.target.checked)}
                              className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                            />
                            <span>{L('상단 고정', 'Always on Top')}</span>
                          </label>
                          <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                            <input
                              type="checkbox"
                              checked={autoStart}
                              onChange={e => handleAutoStartChange(e.target.checked)}
                              className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                            />
                            <span>{L('시작 시 자동 실행', 'Run on Startup')}</span>
                          </label>
                          <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                            <input
                              type="checkbox"
                              checked={bootToTray}
                              onChange={e => handleBootToTrayChange(e.target.checked)}
                              className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                            />
                            <span>{L('부팅 시 트레이', 'Boot to Tray')}</span>
                          </label>
                          <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                            <input
                              type="checkbox"
                              checked={minimizeToTray}
                              onChange={e => handleMinimizeToTrayChange(e.target.checked)}
                              className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                            />
                            <span>{L('최소화 시 트레이', 'Min to Tray')}</span>
                          </label>
                          <label
                            className={`flex items-center gap-1.5 cursor-pointer font-semibold col-span-2 sm:col-span-2 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}
                            title={L('저장되지 않은 작업 강제 닫기', 'Force close unsaved apps')}
                          >
                            <input
                              type="checkbox"
                              checked={forceClose}
                              onChange={e => handleForceCloseChange(e.target.checked)}
                              className="rounded text-emerald-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                            />
                            <span>{L('저장 안 된 앱 강제 종료 (/f)', 'Force Close Unsaved Apps (/f)')}</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================= */}
              {/* TAB 2: Scheduler Tab (반복 스케줄)                           */}
              {/* ============================================================= */}
              {activeTab === 'scheduler' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className={`font-bold text-[13px] ${primaryText}`}>{L('예약된 전원 제어 규칙 목록', 'Scheduled Power Rules')}</span>
                    <span className={`text-[11px] font-mono tabular-nums font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                      {L(`${rules.length}개 등록됨`, `${rules.length} Rules`)}
                    </span>
                  </div>

                  <div className={`border rounded-lg p-2.5 max-h-[280px] overflow-y-auto space-y-1.5 ${panelBg}`}>
                    {rules.length === 0 ? (
                      <div className={`py-8 text-center text-xs ${secondaryText}`}>
                        {L(
                          '등록된 반복 스케줄이 없습니다. 아래 양식에서 새 규칙을 추가하세요.',
                          'No recurring schedules registered yet. Add a new rule below.'
                        )}
                      </div>
                    ) : (
                      rules.map(rule => (
                        <div
                          key={rule.id}
                          className={`border px-3 py-2 rounded flex items-center justify-between gap-2 text-xs ${cardBg}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              onChange={() => toggleRuleEnabled(rule.id)}
                              className="rounded border-slate-400 text-blue-600 w-4 h-4 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <div className={`font-bold flex items-center gap-2 ${primaryText}`}>
                                <span className="truncate">{rule.name}</span>
                                <span className={`px-1.5 py-0.5 text-[10px] rounded font-mono font-bold uppercase ${
                                  isLight ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                                }`}>
                                  {rule.mode}
                                </span>
                              </div>
                              <div className={`text-[11px] font-mono tabular-nums mt-0.5 ${secondaryText}`}>
                                {rule.time} · {rule.days.join(', ')}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteScheduleRule(rule.id)}
                            className={`hover:text-red-500 p-1.5 rounded cursor-pointer shrink-0 ${secondaryText}`}
                            title={L('삭제', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Quick Add Rule Form */}
                  <div className={`border p-3 rounded-lg space-y-2 ${panelBg}`}>
                    <div className={`text-xs font-bold ${primaryText}`}>{L('새 스케줄 규칙 등록', 'Add New Schedule Rule')}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        placeholder={L('규칙 제목', 'Rule Title')}
                        value={newRuleName}
                        onChange={e => setNewRuleName(e.target.value)}
                        className={`sm:col-span-2 border rounded px-2.5 py-1.5 text-xs ${inputFieldBg}`}
                      />
                      <input
                        type="time"
                        value={newRuleTime}
                        onChange={e => setNewRuleTime(e.target.value)}
                        className={`border rounded px-2.5 py-1.5 text-xs font-mono tabular-nums ${inputFieldBg}`}
                      />
                      <select
                        value={newRuleMode}
                        onChange={e => setNewRuleMode(e.target.value as any)}
                        className={`border rounded px-2 py-1.5 text-xs ${inputFieldBg}`}
                      >
                        <option value="shutdown">{L('종료 (Shutdown)', 'Shutdown')}</option>
                        <option value="restart">{L('재시작 (Restart)', 'Restart')}</option>
                        <option value="sleep">{L('절전 (Sleep)', 'Sleep')}</option>
                        <option value="screenoff">{L('화면끔 (Screen Off)', 'Screen Off')}</option>
                        <option value="logout">{L('로그아웃 (Sign Out)', 'Sign Out')}</option>
                        <option value="alarm">{L('알람 (Alarm)', 'Alarm')}</option>
                      </select>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={addScheduleRule}
                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{L('규칙 등록', 'Add Rule')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================= */}
              {/* TAB 3: History Tab (동작 기록)                                */}
              {/* ============================================================= */}
              {activeTab === 'history' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className={`font-bold text-[13px] ${primaryText}`}>
                      {L('타이머 및 전원 제어 동작 기록', 'Timer & Power Activity Logs')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLogs([
                          `[${new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR')}] ${L('기록이 초기화되었습니다.', 'Logs cleared.')}`
                        ]);
                        showInAppToast(L('기록이 초기화되었습니다.', 'Logs have been cleared.'));
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer border ${
                        isLight ? 'bg-red-50 border-red-300 hover:bg-red-100 text-red-700' : 'bg-red-600/20 border-red-500/40 hover:bg-red-600/30 text-red-300'
                      }`}
                    >
                      {L('기록 지우기', 'Clear Logs')}
                    </button>
                  </div>
                  <div
                    className={`border rounded-lg p-3 text-[11px] font-mono tabular-nums h-[300px] overflow-y-auto space-y-1.5 ${panelBg} ${primaryText}`}
                  >
                    {logs.map((log, i) => (
                      <div key={i} className={`leading-relaxed border-b pb-1 ${subtleDivider}`}>
                        {log}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ============================================================= */}
              {/* TAB 4: Settings Tab (일반 사용자 환경 설정)                    */}
              {/* ============================================================= */}
              {activeTab === 'settings' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* Left Settings Column: Language, Theme, Eco & Auto-Lock */}
                  <div className="space-y-2.5">
                    <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
                      <div className="flex items-center justify-between">
                        <span className={`font-bold ${primaryText}`}>{L('인터페이스 언어', 'Interface Language')}</span>
                        <span className={`text-[10.5px] font-mono ${secondaryText}`}>
                          {internalLangSource === 'auto' ? L('자동 감지', 'Auto') : L('수동 선택', 'Manual')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDesktopLangSwitch('ko')}
                          className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                            currentLang === 'ko' ? 'bg-blue-600 text-white border-blue-500' : subtleBtnBg
                          }`}
                        >
                          한국어 (KO)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDesktopLangSwitch('en')}
                          className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                            currentLang === 'en' ? 'bg-blue-600 text-white border-blue-500' : subtleBtnBg
                          }`}
                        >
                          English (EN)
                        </button>
                        <button
                          type="button"
                          onClick={handleDesktopLangAutoReset}
                          className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${subtleBtnBg}`}
                        >
                          {L('자동 복원', 'Auto Reset')}
                        </button>
                      </div>
                    </div>

                    <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
                      <span className={`font-bold block ${primaryText}`}>{L('화면 테마', 'Theme Style')}</span>
                      <select
                        value={currentTheme}
                        onChange={(e) => {
                          const newTh = e.target.value as ThemeType;
                          setCurrentTheme(newTh);
                          localStorage.setItem('power_theme', newTh);
                          onThemeChange?.(newTh);
                          showInAppToast(L(`테마가 [${newTh}]로 변경되었습니다.`, `Theme changed to [${newTh}].`));
                        }}
                        className={`w-full p-2 rounded text-xs font-bold cursor-pointer border ${inputFieldBg}`}
                      >
                        <option value="dark">{L('다크 (Fluent Dark)', 'Fluent Dark')}</option>
                        <option value="gray">{L('그레이 (Simple Gray)', 'Simple Gray')}</option>
                        <option value="white">{L('화이트 (Clean White)', 'Clean White')}</option>
                        <option value="beige">{L('베이지 (Cozy Beige)', 'Cozy Beige')}</option>
                      </select>
                    </div>

                    <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
                      <span className={`font-bold block ${primaryText}`}>{L('절전 및 자리 비움 잠금', 'Power Saving & Auto-Lock')}</span>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span className={secondaryText}>{L('배터리 20% 이하 스마트 절전', 'Smart Eco Mode (<20% Battery)')}</span>
                        <input
                          type="checkbox"
                          checked={powerSavingToggle}
                          onChange={(e) => {
                            setPowerSavingToggle(e.target.checked);
                            try { localStorage.setItem('power_saving_mode', e.target.checked ? 'true' : 'false'); } catch {}
                          }}
                          className="rounded cursor-pointer"
                        />
                      </label>
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={idleLockEnabled}
                            onChange={(e) => {
                              setIdleLockEnabled(e.target.checked);
                              try { localStorage.setItem('power_idle_lock_enabled', e.target.checked ? 'true' : 'false'); } catch {}
                            }}
                            className="rounded cursor-pointer"
                          />
                          <span className={secondaryText}>{L('자리 비움 시 화면 자동 잠금 (Win+L)', 'Auto-Lock on Idle')}</span>
                        </label>
                        <select
                          value={idleLockMinutes}
                          onChange={(e) => {
                            const m = parseInt(e.target.value, 10);
                            setIdleLockMinutes(m);
                            try { localStorage.setItem('power_idle_lock_minutes', m.toString()); } catch {}
                          }}
                          disabled={!idleLockEnabled}
                          className={`text-[11px] font-mono rounded px-2 py-1 border ${inputFieldBg} ${!idleLockEnabled ? 'opacity-50' : ''}`}
                        >
                          <option value="1">1m</option>
                          <option value="2">2m</option>
                          <option value="5">5m</option>
                          <option value="10">10m</option>
                          <option value="15">15m</option>
                          <option value="30">30m</option>
                        </select>
                      </div>
                    </div>

                    <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
                      <div className="flex items-center justify-between">
                        <span className={`font-bold ${primaryText}`}>{L('프로그램 업데이트', 'Software Update')}</span>
                        <span className={`font-mono font-bold tabular-nums ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>v{APP_VERSION}</span>
                      </div>
                      <p className={`text-[11px] leading-relaxed ${secondaryText}`}>
                        {L(
                          '최신 버전이 출시되었는지 확인하고 간편하게 업데이트를 진행합니다.',
                          'Check for the latest release and update safely.'
                        )}
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowUpdateModal(true)}
                        className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{L('최신 업데이트 확인', 'Check for Updates')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Right Settings Column: Sound & Alerts */}
                  <div className="space-y-2.5">
                    <div className={`p-3 rounded-lg space-y-2.5 border h-full flex flex-col justify-between ${panelBg}`}>
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className={`font-bold flex items-center gap-1.5 ${primaryText}`}>
                            <Volume2 className="w-4 h-4 text-emerald-500" />
                            <span>{L('알림음 및 사운드 볼륨', 'Alert Sound & Volume')}</span>
                          </span>
                          <span className={`font-mono tabular-nums font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                            {currentSoundVolume}%
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const newVol = currentSoundVolume === 0 ? 80 : 0;
                              handleVolumeChange(newVol);
                              if (newVol > 0) playSoundEffect('buttonClick');
                            }}
                            className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                          >
                            {currentSoundVolume === 0 ? L('해제', 'Unmute') : L('음소거', 'Mute')}
                          </button>
                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={currentSoundVolume}
                            onChange={(e) => handleVolumeChange(parseInt(e.target.value))}
                            className="flex-1 accent-emerald-500 cursor-pointer h-1.5"
                          />
                          {isCppWebView2Runtime() && (
                            <button
                              type="button"
                              onClick={() => {
                                void invokeCppHostRpc<{ ok: boolean; muted?: boolean }>('set_system_mute', {
                                  muted: currentSoundVolume > 0,
                                }).then(res => {
                                  if (res?.ok) {
                                    showInAppToast(
                                      res.muted
                                        ? L('Windows OS 마스터 오디오가 음소거되었습니다.', 'Windows OS master audio muted.')
                                        : L('Windows OS 마스터 오디오 음소거가 해제되었습니다.', 'Windows OS master audio unmuted.')
                                    );
                                  }
                                });
                              }}
                              className={`px-2 py-1 rounded text-[10.5px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                              title={L('AudioDimmerNative Core Audio 마스터 음소거 전환', 'Toggle Windows OS master mute via AudioDimmerNative')}
                            >
                              {L('OS 음소거', 'OS Mute')}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          {[0, 30, 50, 80, 100].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => {
                                handleVolumeChange(v);
                                if (v > 0) playSoundEffect('buttonClick');
                              }}
                              className={`flex-1 py-0.5 rounded text-[10.5px] font-mono tabular-nums font-bold cursor-pointer border ${
                                currentSoundVolume === v
                                  ? 'bg-emerald-600 text-white border-emerald-500'
                                  : subtleBtnBg
                              }`}
                            >
                              {v}%
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1.5 pt-1">
                          <select
                            value={currentSoundTheme}
                            onChange={(e) => handleSelectSoundTheme(e.target.value as SoundTheme)}
                            className={`flex-1 border rounded px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${inputFieldBg}`}
                          >
                            {SOUND_THEMES.map((th) => (
                              <option key={th.id} value={th.id}>
                                {isEn ? `${th.nameEn} - ${th.descEn}` : `${th.nameKo} (${th.nameEn})`}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => playSoundEffect('timerAlarm')}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>{L('테스트', 'Test')}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={selectedSoundTestTrigger}
                            onChange={(e) => setSelectedSoundTestTrigger(e.target.value as any)}
                            className={`flex-1 border rounded px-2.5 py-1.5 text-xs cursor-pointer ${inputFieldBg}`}
                          >
                            <option value="preview">{L('1. 테마 대표 시그니처 톤', '1. Signature Theme Tone')}</option>
                            <option value="warningTick">{L('2. 10초 카운트다운 틱 경고음', '2. 10-Second Warning Tick')}</option>
                            <option value="hourlyChime">{L('3. 매시 정각 시계탑 차임벨', '3. Hourly Chime')}</option>
                            <option value="timerAlarm">{L('4. 타이머 만료 알람 경보음', '4. Expiration Alarm')}</option>
                            <option value="actionSuccess">{L('5. 명령 완료 성공음', '5. Action Success Chime')}</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => playSoundEffect(selectedSoundTestTrigger)}
                            className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>{L('재생', 'Play')}</span>
                          </button>
                        </div>
                      </div>

                      <div className={`space-y-1.5 pt-2.5 border-t text-[11px] ${subtleDivider}`}>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>{L('매시 정각 시계탑 차임벨 알림', 'Hourly Top-of-Hour Chime')}</span>
                          <input
                            type="checkbox"
                            checked={currentHourlyChime}
                            onChange={(e) => handleHourlyChimeToggle(e.target.checked)}
                            className="rounded cursor-pointer"
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>{L('버튼 클릭 인터랙션 효과음', 'Button Click Sound Feedback')}</span>
                          <input
                            type="checkbox"
                            checked={soundFeedbackEnabled}
                            onChange={(e) => {
                              setSoundFeedbackEnabled(e.target.checked);
                              onSoundFeedbackChange?.(e.target.checked);
                              try { localStorage.setItem('power_sound_feedback', e.target.checked ? 'true' : 'false'); } catch {}
                              if (e.target.checked) playSoundEffect('buttonClick');
                            }}
                            className="rounded cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Remote Control Tower Connection (Settings Only) */}
                  <div className={`sm:col-span-2 p-3 rounded-lg border space-y-2.5 ${panelBg}`}>
                    <div className={`flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b ${subtleDivider}`}>
                      <span className={`font-bold flex items-center gap-1.5 ${primaryText}`}>
                        <Link2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        <span>{L('원격 관제 연결', 'Remote Control Connection')}</span>
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          pairingState?.paired || pairingState?.samePcLinked
                            ? isLight ? 'text-emerald-700 font-semibold' : 'text-emerald-400 font-semibold'
                            : secondaryText
                        }`}
                      >
                        {pairingState?.samePcLinked
                          ? L('동일 PC 관제 타워와 자동 연동됨', 'Auto-linked to local Control Tower')
                          : pairingState?.paired
                          ? `${pairingState.schedulerHostname || 'PowerNetworkScheduler'} (${pairingState.schedulerIp || '-'}) · ${
                              pairingState.sessionConnected
                                ? L('상시 연결됨', 'Session Active')
                                : L('연결 대기', 'Standby')
                            }`
                          : L('미연결 (대기 중)', 'Not Connected (Standby)')}
                      </span>
                    </div>

                    {pairingState?.pendingRequest?.active && (
                      <div className={`border rounded p-2.5 flex flex-wrap items-center justify-between gap-2.5 ${cardBg}`}>
                        <div className="space-y-0.5 min-w-0">
                          <div className={`font-bold text-[11.5px] ${primaryText}`}>
                            {L('관제 타워 연결 승인 요청이 도착했습니다', 'Control Tower Pairing Request')}
                          </div>
                          <div className={`text-[11px] font-mono tabular-nums ${secondaryText}`}>
                            {pairingState.pendingRequest.schedulerHostname} ({pairingState.pendingRequest.schedulerIp}) ·{' '}
                            {L('확인 코드', 'SAS Code')}:{' '}
                            <strong className={`text-sm tracking-widest ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                              {pairingState.pendingRequest.sasCode}
                            </strong>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleApprovePairing(pairingState.pendingRequest!.reqId)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{L('연결 승인', 'Approve')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeclinePairing(pairingState.pendingRequest!.reqId)}
                            className={`px-3 py-1.5 font-bold rounded border text-[11px] cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                          >
                            {L('거절', 'Decline')}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                        <input
                          type="checkbox"
                          checked={networkReceive}
                          onChange={(e) => handleNetworkReceiveToggle(e.target.checked)}
                          className="rounded cursor-pointer"
                        />
                        <span className={secondaryText}>
                          {L('원격 전원 및 스케줄 제어 수신 허용', 'Allow remote power & schedule control')}
                        </span>
                      </label>

                      {(pairingState?.paired || pairingState?.samePcLinked) && isCppWebView2Runtime() && (
                        <button
                          type="button"
                          onClick={handleDisconnectPairing}
                          className={`px-2.5 py-1 rounded border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                            isLight ? 'bg-red-50 border-red-300 hover:bg-red-100 text-red-700' : 'bg-red-600/20 border-red-500/40 hover:bg-red-600/30 text-red-300'
                          }`}
                        >
                          <Unlink className="w-3 h-3" />
                          <span>{L('연결 해제', 'Disconnect')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Official Creator & Channel Info */}
                  <div className={`sm:col-span-2 p-3 rounded-lg border space-y-2 ${panelBg}`}>
                    <div className={`flex items-center justify-between pb-1.5 border-b ${subtleDivider}`}>
                      <span className={`font-bold ${primaryText}`}>
                        {L('[제작자 및 공식 채널 안내]', '[Developer & Official Channels]')}
                      </span>
                      <span className={`text-[11px] font-mono ${secondaryText}`}>v{APP_VERSION}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className={secondaryText}>{L('개발자', 'Developer')}</span>
                        <span className={`font-semibold ${primaryText}`}>{DEVELOPER_NAME}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={secondaryText}>{L('저작권', 'Copyright')}</span>
                        <span className={`font-semibold ${primaryText}`}>{COPYRIGHT_OWNER}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={secondaryText}>{L('소속회사', 'Company')}</span>
                        <span className={`font-semibold ${primaryText}`}>
                          {isEn ? `${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : COMPANY_NAME_KO}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={secondaryText}>{L('소속', 'Website')}</span>
                        <a
                          href={COMPANY_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
                        >
                          <span>{COMPANY_URL}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={secondaryText}>{L('GitHub 저장소', 'GitHub Repo')}</span>
                        <a
                          href={GITHUB_PROFILE_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
                        >
                          <span>{GITHUB_PROFILE_URL}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={secondaryText}>{L('공식 구글 블로그', 'Official Blog')}</span>
                        <a
                          href={OFFICIAL_BLOG_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
                        >
                          <span>{OFFICIAL_BLOG_URL}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Minimal Utility Footer */}
              <div className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${subtleDivider} ${secondaryText}`}>
                <span className="font-mono tabular-nums">
                  PowerController v{APP_VERSION} · Copyright © {COPYRIGHT_OWNER} · {isEn ? COMPANY_NAME_EN : COMPANY_NAME_KO}
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    GitHub
                  </a>
                  <a href={OFFICIAL_BLOG_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {L('공식 블로그', 'Blog')}
                  </a>
                  <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    cisnet.co.kr
                  </a>
                  {onOpenLicense && (
                    <button
                      type="button"
                      onClick={onOpenLicense}
                      className="hover:underline cursor-pointer"
                    >
                      {L('사용권 약관 (EULA)', 'License & Terms (EULA)')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* WINDOW 2: PowerNetworkScheduler.exe (50-PC Lab Fleet Control Tower)       */}
        {/* ========================================================================= */}
        {activeApp === 'network' && (
          <div
            className={`w-full ${
              lockedRole === 'scheduler' ? 'max-w-[1440px]' : 'max-w-[1280px]'
            } rounded-lg overflow-hidden flex flex-col border ${windowBg} ${
              isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
            }`}
            style={{ fontFamily: "'Plus Jakarta Sans', 'Noto Sans KR', 'Malgun Gothic', 'Segoe UI', sans-serif" }}
          >
            {!lockedRole && (
              <div className={`border-b px-4 py-2 flex items-center justify-between text-xs select-none ${titleBarBg}`}>
                <div className={`flex items-center gap-2 font-bold ${primaryText}`}>
                  <Wifi className="w-4 h-4 text-blue-500" />
                  <span>PowerNetworkScheduler v{APP_VERSION} · {L('네트워크 원격 통합 관제 타워', 'Network Fleet Control Tower')}</span>
                </div>
                <div className={`flex items-center gap-2 ${secondaryText}`}>
                  <span className={`text-[11px] font-mono tabular-nums ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                    TCP 9988/9989 · UDP 9986
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsWindowMaximized(prev => !prev);
                      if (isCppWebView2Runtime()) postCppHostRpc('window_action', { action: 'maximize' });
                    }}
                    className={`p-1 rounded cursor-pointer ${subtleBtnBg}`}
                    title={L('창 크기 전환', 'Toggle Maximize')}
                  >
                    {isWindowMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveApp('main')}
                    className="p-1 rounded hover:bg-red-600 hover:text-white cursor-pointer"
                    title={L('닫기', 'Close')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {showToast && (
              <div className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
                {showToast}
              </div>
            )}

            <div className="p-3 sm:p-4 text-xs">
              <LabNetworkFleetPanel
                lang={currentLang}
                theme={currentTheme}
                devices={labDevices}
                onDevicesChange={setLabDevices}
                selectedIps={selectedDeviceIPs}
                onSelectedIpsChange={setSelectedDeviceIPs}
                consoleLogs={remoteControlLogs}
                onAppendConsoleLog={appendRemoteLog}
                onClearConsoleLogs={clearRemoteLogs}
                authToken={schedulerAuthToken}
                masterKey={masterRecoveryKey}
                licenseInfo={licenseInfo}
                senderHwid={deviceHwid}
                onOpenCommercialLicense={onOpenCommercialLicense}
                onOpenDeviceController={lockedRole ? undefined : () => setActiveApp('devices')}
                onOpenMainController={lockedRole ? undefined : () => setActiveApp('main')}
                onToast={(msg) => showInAppToast(msg)}
                onPlaySound={(kind) => playSoundEffect(kind)}
                authToolbarAction={
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminSecurityDrawer(prev => !prev);
                      playSoundEffect('buttonClick');
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      !networkReceive
                        ? isLight ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : secretStatus?.configured
                        ? isLight ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : isLight ? 'bg-amber-50 text-amber-700 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    }`}
                    title={L('관리자 HMAC 보안 키 설정 및 실시간 검증 서랍 열기/닫기', 'Toggle Admin HMAC Secret & Live Verification Drawer')}
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {!networkReceive
                        ? L('Host 9988 차단', 'Host 9988 Locked')
                        : secretStatus?.configured
                        ? L(`HMAC 키 활성 (#${secretStatus.fingerprint.slice(0, 6)})`, `HMAC Active (#${secretStatus.fingerprint.slice(0, 6)})`)
                        : L('HMAC 키 확인 중', 'Checking HMAC Key')}
                    </span>
                    {showAdminSecurityDrawer ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                }
                authDrawerContent={
                  showAdminSecurityDrawer ? (
                    <div className={`border rounded-md p-2.5 space-y-2 ${cardBg}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className={`flex items-center gap-1.5 font-bold text-xs ${primaryText}`}>
                          <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0" />
                          <span>{L('v3.0 HMAC-SHA256 보안 키 관리 (site_secret)', 'v3.0 HMAC-SHA256 Site Secret Management')}</span>
                        </div>
                        <span className={`text-[11px] font-mono ${secondaryText}`}>
                          {!networkReceive
                            ? L('로컬 TCP 9988 수신 꺼짐', 'Local TCP 9988 listener disabled')
                            : secretStatus?.configured
                            ? L(
                                `OS CSPRNG 키 저장됨 · ${secretStatus.secretLength}B · 지문 ${secretStatus.fingerprint}`,
                                `CSPRNG Secret Active · ${secretStatus.secretLength}B · FP ${secretStatus.fingerprint}`
                              )
                            : L('서버/네이티브 보안 상태를 불러오지 못했습니다.', 'Security status unavailable')}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                        <input
                          type="password"
                          value={masterRecoveryKey}
                          onChange={(e) => setMasterRecoveryKey(e.target.value)}
                          placeholder={L('관리자 확인 키 (선택)', 'Operator Confirm Key (Optional)')}
                          className={`md:col-span-3 border px-2.5 py-1.5 rounded font-mono text-xs ${inputFieldBg}`}
                        />
                        <input
                          type="password"
                          value={schedulerAuthToken}
                          onChange={(e) => setSchedulerAuthToken(e.target.value)}
                          placeholder={L('새 공용 사이트 시크릿 (8자 이상)', 'New Shared Site Secret (8+ chars)')}
                          className={`md:col-span-4 border px-2.5 py-1.5 rounded font-mono text-xs ${inputFieldBg}`}
                        />
                        <div className="md:col-span-5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                              try {
                                if (isCppWebView2Runtime()) {
                                  const resp = await invokeCppHostRpc<{ id: string; ok: boolean; elapsed_ms?: number; message?: string }>('send_v3_command', {
                                    target_ip: '127.0.0.1',
                                    port: 9988,
                                    action: 'poll',
                                  });
                                  if (resp?.ok) {
                                    playSoundEffect('actionSuccess');
                                    appendRemoteLog(`[${ts}] [AUTH] 127.0.0.1:9988 v3.0 HMAC Poll ACK (${resp.elapsed_ms ?? 0}ms) [OK]`);
                                    showInAppToast(L('로컬 에이전트(127.0.0.1:9988) HMAC 서명 핸드셰이크 성공', 'Local TCP 9988 HMAC handshake succeeded.'));
                                  } else {
                                    playSoundEffect('warningTick');
                                    appendRemoteLog(`[${ts}] [AUTH] 127.0.0.1:9988 handshake failed: ${resp?.message || 'No listener'} [WARN]`);
                                    showInAppToast(resp?.message || L('로컬 TCP 9988 응답이 없습니다.', 'No response from 127.0.0.1:9988.'));
                                  }
                                } else {
                                  const res = await fetch('/api/fleet/poll', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ targets: ['127.0.0.1'] }),
                                  });
                                  const data = await res.json();
                                  const item = data?.results?.[0];
                                  if (res.ok && item?.ok) {
                                    playSoundEffect('actionSuccess');
                                    appendRemoteLog(`[${ts}] [AUTH] 127.0.0.1:9988 v3.0 HMAC Poll ACK [OK]`);
                                    showInAppToast(L('로컬 에이전트(127.0.0.1:9988) HMAC 서명 핸드셰이크 성공', 'Local TCP 9988 HMAC handshake succeeded.'));
                                  } else {
                                    playSoundEffect('warningTick');
                                    appendRemoteLog(`[${ts}] [AUTH] 127.0.0.1:9988 probe: ${item?.message || data?.message || 'Offline'} [INFO]`);
                                    showInAppToast(item?.message || L('로컬 TCP 9988 에이전트 미실행 또는 시크릿 불일치', 'Local 9988 agent offline or secret mismatch.'));
                                  }
                                }
                              } catch (err) {
                                playSoundEffect('warningTick');
                                showInAppToast(err instanceof Error ? err.message : String(err));
                              }
                            }}
                            className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-[11px] font-bold cursor-pointer whitespace-nowrap"
                          >
                            {L('실시간 핸드셰이크 검증', 'Live HMAC Probe')}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await refreshSecretStatus();
                              const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                              appendRemoteLog(`[${ts}] [SECURITY] Refreshed backend site_secret status & SHA-256 fingerprint`);
                              playSoundEffect('actionSuccess');
                              showInAppToast(L('백엔드 보안 키 지문을 새로고침했습니다.', 'Refreshed backend security fingerprint.'));
                            }}
                            className={`px-2.5 py-1.5 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                          >
                            {L('상태 새로고침', 'Refresh Status')}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                              const nextToken = schedulerAuthToken.trim();
                              if (nextToken.length < 8) {
                                playSoundEffect('warningTick');
                                showInAppToast(L('새 보안 키는 최소 8자 이상이어야 합니다.', 'Site secret must be at least 8 characters.'));
                                return;
                              }
                              try {
                                if (isCppWebView2Runtime()) {
                                  const resp = await invokeCppHostRpc<{ id: string; ok: boolean; fingerprint?: string; message?: string }>('set_site_secret', {
                                    site_secret: nextToken,
                                  });
                                  if (!resp?.ok) throw new Error(resp?.message || 'Failed to update site secret');
                                  await refreshSecretStatus();
                                } else {
                                  const res = await fetch('/api/fleet/security', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      siteSecret: nextToken,
                                      masterKey: masterRecoveryKey.trim() || undefined,
                                    }),
                                  });
                                  const data = await res.json();
                                  if (!res.ok || !data.ok) throw new Error(data.message || 'Security update failed');
                                  setSecretStatus({
                                    configured: Boolean(data.configured),
                                    secretLength: Number(data.secretLength || nextToken.length),
                                    fingerprint: String(data.fingerprint || ''),
                                  });
                                }
                                setHostAuthToken(nextToken);
                                appendRemoteLog(`[${ts}] [SECURITY] v3.0 site_secret updated and persisted [OK]`);
                                playSoundEffect('actionSuccess');
                                showInAppToast(L('새 HMAC-SHA256 보안 키가 저장되었습니다.', 'New HMAC-SHA256 site secret saved.'));
                              } catch (err) {
                                playSoundEffect('warningTick');
                                showInAppToast(err instanceof Error ? err.message : String(err));
                              }
                            }}
                            className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded text-[11px] font-bold cursor-pointer whitespace-nowrap"
                          >
                            {L('보안 키 저장/적용', 'Apply Secret')}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null
                }
              />
            </div>

            {/* Minimal Scheduler Footer */}
            <div className={`px-4 py-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${subtleDivider} ${secondaryText}`}>
              <span className="font-mono tabular-nums">
                PowerNetworkScheduler v{APP_VERSION} · {L('개발자/저작권', 'Developer/Copyright')}: {DEVELOPER_NAME} · {isEn ? COMPANY_NAME_EN : COMPANY_NAME_KO}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  GitHub
                </a>
                <a href={OFFICIAL_BLOG_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {L('공식 블로그', 'Blog')}
                </a>
                <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  cisnet.co.kr
                </a>
                {onOpenLicense && (
                  <button
                    type="button"
                    onClick={onOpenLicense}
                    className="hover:underline cursor-pointer"
                  >
                    {L('사용권 약관 (EULA)', 'License & Terms (EULA)')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* WINDOW 3: ApplySharedSchedules.exe (One-Click Offline Schedule Injector)   */}
        {/* ========================================================================= */}
        {activeApp === 'injector' && (
          <div
            className={`w-full max-w-[540px] rounded-lg overflow-hidden flex flex-col border ${windowBg} ${
              isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
            }`}
            style={{ fontFamily: "'Plus Jakarta Sans', 'Noto Sans KR', 'Malgun Gothic', 'Segoe UI', sans-serif" }}
          >
            <div className={`border-b px-4 py-2 flex items-center justify-between text-xs select-none ${titleBarBg}`}>
              <div className={`flex items-center gap-2 font-bold ${primaryText}`}>
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>ApplySharedSchedules v{APP_VERSION} · {L('스케줄 원클릭 주입기', 'One-Click Schedule Injector')}</span>
              </div>
              <div className={`flex items-center gap-1 ${secondaryText}`}>
                <button
                  type="button"
                  onClick={() => {
                    setIsWindowMaximized(prev => !prev);
                    if (isCppWebView2Runtime()) postCppHostRpc('window_action', { action: 'maximize' });
                  }}
                  className={`p-1 rounded cursor-pointer ${subtleBtnBg}`}
                  title={L('최대화', 'Maximize')}
                >
                  {isWindowMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveApp('main');
                    playSoundEffect('buttonClick');
                  }}
                  className="p-1 hover:bg-red-600 hover:text-white rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {showToast && (
              <div className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
                {showToast}
              </div>
            )}

            <div className="p-4 space-y-3.5 text-xs">
              <div className={`border p-3 rounded space-y-1 ${isLight ? 'bg-blue-50 border-blue-200' : 'bg-blue-950/30 border-blue-500/30'}`}>
                <div className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                  <HardDrive className="w-4 h-4" />
                  <span>{L('표준 전원 스케줄 일괄 등록기', 'Standard Power Schedule Preset Injector')}</span>
                </div>
                <div className={`text-[11px] ${secondaryText}`}>
                  {L(
                    '아래 표준 3종 스케줄을 중복 없이 로컬 스케줄 저장소 및 실행 중인 제어 엔진에 등록·동기화합니다.',
                    'Registers and syncs the 3 standard power schedules below without duplicates into your local rule store and active scheduler.'
                  )}
                </div>
              </div>

              {/* Preset Schedule Preview */}
              <div className={`border p-3 rounded space-y-2 ${panelBg}`}>
                <div className={`font-bold ${primaryText}`}>{L('주입 대상 스케줄 규칙 (미리보기)', 'Standard Schedule Rules Preview')}</div>
                <div className={`border p-2.5 rounded text-[11px] font-mono tabular-nums space-y-1 ${cardBg} ${primaryText}`}>
                  <div>{L('1. 정시 퇴근 자동 종료 (18:30 월~금)', '1. Office EOD Shutdown (18:30 Mon-Fri)')}</div>
                  <div>{L('2. 야간 심야 자동 종료 (23:30 매일)', '2. Midnight Auto Shutdown (23:30 Daily)')}</div>
                  <div>{L('3. 월요일 아침 정기 리부팅 (08:30 월)', '3. Weekly Monday Reboot (08:30 Mon)')}</div>
                </div>
              </div>

              {/* Target Location */}
              <div className={`border p-3 rounded space-y-1 text-[11px] ${panelBg}`}>
                <div className={`font-bold ${primaryText}`}>{L('저장 위치', 'Target Rule Storage')}</div>
                <div className={`font-mono break-all ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                  {isCppWebView2Runtime()
                    ? '%LOCALAPPDATA%\\PowerController\\power_scheduler_rules.json'
                    : L('브라우저 로컬 스토리지 (power_desktop_schedule_rules)', 'Browser localStorage (power_desktop_schedule_rules)')}
                </div>
              </div>

              {/* Action Button */}
              <button
                type="button"
                onClick={() => {
                  const injectedRules: ScheduleRuleItem[] = [
                    { id: 'shared-1', name: L('정시 퇴근 자동 종료 (공유)', 'Office EOD Shutdown (Shared)'), mode: 'shutdown', time: '18:30', days: isEn ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] : ['월', '화', '수', '목', '금'], enabled: true, forceClose: true },
                    { id: 'shared-2', name: L('야간 심야 자동 종료 (공유)', 'Midnight Auto Shutdown (Shared)'), mode: 'shutdown', time: '23:30', days: [L('매일', 'Daily')], enabled: true, forceClose: true },
                    { id: 'shared-3', name: L('월요일 아침 정기 리부팅 (공유)', 'Monday Reboot (Shared)'), mode: 'restart', time: '08:30', days: [L('월', 'Mon')], enabled: true, forceClose: true },
                  ];
                  const existingIds = new Set(rules.map(r => r.id));
                  const fresh = injectedRules.filter(r => !existingIds.has(r.id));
                  if (fresh.length === 0) {
                    playSoundEffect('buttonClick');
                    showInAppToast(L('표준 스케줄 3건이 이미 등록되어 있습니다.', 'All 3 standard schedule rules are already registered.'));
                    return;
                  }
                  const merged = [...rules, ...fresh];
                  setRules(merged);
                  persistScheduleRules(merged);
                  const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                  setLogs(prev => [
                    `[${ts}] [ApplySharedSchedules] ${L(`표준 공유 스케줄 ${fresh.length}건 등록 및 동기화 완료`, `Added & synced ${fresh.length} shared schedule rule(s)`)}`,
                    ...prev.slice(0, 49),
                  ]);
                  setLabDevices(prev => prev.map(d => (d.isSelf ? { ...d, rulesCount: merged.length, lastAck: `Rules: ${merged.length}` } : d)));
                  playSoundEffect('actionSuccess');
                  showInAppToast(
                    L(
                      `표준 스케줄 ${fresh.length}건이 등록 및 동기화되었습니다.`,
                      `${fresh.length} standard schedule rule(s) registered & synced.`
                    )
                  );
                }}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded flex items-center justify-center gap-2 transition-colors text-xs cursor-pointer"
              >
                <HardDrive className="w-4 h-4" />
                <span>{L('스케줄 원클릭 즉시 주입 및 적용', 'One-Click Inject & Apply Schedules')}</span>
              </button>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* WINDOW 4: DeviceController.exe (Dedicated Individual Device Control Panel) */}
        {/* ========================================================================= */}
        {activeApp === 'devices' && (
          <div
            className={`w-full max-w-[880px] rounded-lg overflow-hidden flex flex-col border ${windowBg} ${
              isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
            }`}
            style={{ fontFamily: "'Plus Jakarta Sans', 'Noto Sans KR', 'Malgun Gothic', 'Segoe UI', sans-serif" }}
          >
            <div className={`border-b px-4 py-2 flex items-center justify-between text-xs select-none ${titleBarBg}`}>
              <div className={`flex items-center gap-2 font-bold ${primaryText}`}>
                <Cpu className="w-4 h-4 text-emerald-500" />
                <span>DeviceController v{APP_VERSION} · {L('개별 디바이스 원격 제어판', 'Individual Device Remote Control')} ({labDevices.length}{L('대', ' PCs')})</span>
              </div>
              <div className={`flex items-center gap-1.5 ${secondaryText}`}>
                <button
                  type="button"
                  onClick={() => setActiveApp('main')}
                  className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                >
                  {L('메인 컨트롤러', 'Main Controller')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveApp('network')}
                  className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${
                    isLight ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100' : 'bg-blue-500/20 text-blue-300 border-blue-500/40 hover:bg-blue-500/30'
                  }`}
                >
                  {L('50대 관제 그리드', '50-PC Grid')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsWindowMaximized(prev => !prev);
                    if (isCppWebView2Runtime()) postCppHostRpc('window_action', { action: 'maximize' });
                  }}
                  className={`p-1 rounded cursor-pointer ${subtleBtnBg}`}
                  title={L('최대화', 'Maximize')}
                >
                  {isWindowMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveApp('main')}
                  className="p-1 hover:bg-red-600 hover:text-white rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {showToast && (
              <div className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
                {showToast}
              </div>
            )}

            <div className="p-4 space-y-3 text-xs">
              <div className={`border p-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${panelBg}`}>
                <div>
                  <div className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                    <Wifi className="w-4 h-4" />
                    <span>{L('개별 디바이스 직접 제어 타워 (TCP 9988)', 'Direct Per-Device Control Tower (TCP 9988)')}</span>
                  </div>
                  <div className={`text-[11px] mt-0.5 ${secondaryText}`}>
                    {L(
                      '오프라인 PC는 WOL 매직 패킷으로 먼저 기상해야 하며, 호스트 PC(#01)는 포트 9988 수신 및 보안 토큰 검증을 통과해야 제어됩니다.',
                      'Offline PCs must be woken via WOL first; Host PC (#01) enforces TCP 9988 listener & security token verification.'
                    )}
                  </div>
                </div>
                <div className="text-right space-y-0.5 whitespace-nowrap font-mono tabular-nums">
                  <div className={`text-[11px] font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                    {L('온라인', 'Online')}: {labDevices.filter(d => d.status === 'online').length} / {labDevices.length}
                  </div>
                  <div className={`text-[10.5px] ${!networkReceive ? 'text-rose-500' : secretStatus?.configured ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {!networkReceive
                      ? L('Host 9988 차단', 'Host 9988 Locked')
                      : secretStatus?.configured
                      ? `HMAC: #${secretStatus.fingerprint.slice(0, 6)}`
                      : L('HMAC 키 확인 중', 'Checking Key')}
                  </div>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={deviceFilterQuery}
                  onChange={(e) => setDeviceFilterQuery(e.target.value)}
                  placeholder={L('좌석 번호, IP, 호스트명 검색...', 'Search seat, IP, or hostname...')}
                  className={`flex-1 min-w-[160px] border rounded px-2.5 py-1.5 text-xs ${inputFieldBg}`}
                />
                {(['all', 'online', 'offline', 'failed'] as const).map(st => {
                  const count = st === 'all' ? labDevices.length : labDevices.filter(d => d.status === st).length;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setDeviceStatusFilter(st)}
                      className={`px-2.5 py-1.5 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                        deviceStatusFilter === st
                          ? 'bg-blue-600 text-white border-blue-500'
                          : subtleBtnBg
                      }`}
                    >
                      {st === 'all' ? L('전체', 'All') : st === 'online' ? L('온라인', 'Online') : st === 'offline' ? L('오프라인', 'Offline') : L('실패', 'Failed')} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Individual Device Cards List */}
              <div className="space-y-2 max-h-[54vh] overflow-y-auto pr-1">
                {labDevices
                  .filter(pc => {
                    if (deviceStatusFilter !== 'all' && pc.status !== deviceStatusFilter) return false;
                    const q = deviceFilterQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      pc.ip.toLowerCase().includes(q) ||
                      pc.hostname.toLowerCase().includes(q) ||
                      pc.seatNo.toLowerCase().includes(q) ||
                      pc.group.toLowerCase().includes(q)
                    );
                  })
                  .map((pc) => {
                  const statusLabel =
                    pc.status === 'online'
                      ? L('온라인', 'Online')
                      : pc.status === 'offline'
                      ? L('오프라인', 'Offline')
                      : L('오류', 'Failed');
                  const statusBadgeCls =
                    pc.status === 'online'
                      ? isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/20 text-emerald-300'
                      : pc.status === 'failed'
                      ? isLight ? 'bg-red-100 text-red-800' : 'bg-red-500/20 text-red-400'
                      : isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-700/60 text-slate-300';

                  const wakeOfflineDevice = async () => {
                    const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                    if (!pc.mac) {
                      appendRemoteLog(`[${ts}] [WOL] #${pc.seatNo} ${pc.hostname} (${pc.ip}) MAC missing [ERR]`);
                      showInAppToast(L('MAC 주소가 등록되어 있지 않아 WOL을 전송할 수 없습니다.', 'Missing MAC address for WOL.'));
                      return;
                    }
                    try {
                      if (isCppWebView2Runtime()) {
                        const resp = await invokeCppHostRpc<{ id: string; ok: boolean; sent?: number; message?: string }>('dispatch_wol_batch', {
                          macs_csv: pc.mac,
                          step_ms: 200,
                        });
                        if (!resp?.ok || (resp.sent ?? 0) < 1) {
                          throw new Error(resp?.message || 'C++ WOL transmission failed');
                        }
                      } else {
                        const res = await fetch('/api/fleet/wol', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ targets: [{ ip: pc.ip, mac: pc.mac }], stepMs: 200 }),
                        });
                        const data = await res.json();
                        if (!res.ok || !data.ok || (data.sent ?? 0) < 1) {
                          throw new Error(data.message || 'WOL UDP transmission failed');
                        }
                      }
                      playSoundEffect('actionSuccess');
                      appendRemoteLog(`[${ts}] [WOL] #${pc.seatNo} ${pc.hostname} (${pc.ip}) Magic Packet (${pc.mac}) [SENT]`);
                      setLabDevices(prev =>
                        prev.map(d =>
                          d.ip === pc.ip
                            ? { ...d, lastAck: 'WOL 패킷 송출됨 (부팅 확인 필요)', lastError: undefined }
                            : d
                        )
                      );
                      showInAppToast(L(`[#${pc.seatNo} ${pc.hostname}] WOL 매직 패킷 송출 완료`, `[#${pc.seatNo} ${pc.hostname}] WOL magic packet sent`));
                    } catch (err) {
                      const errText = err instanceof Error ? err.message : String(err);
                      playSoundEffect('warningTick');
                      appendRemoteLog(`[${ts}] [WOL] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [ERR: ${errText}]`);
                      showInAppToast(errText);
                    }
                  };

                  const triggerDeviceCmd = async (
                    actionKey: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm',
                    koTag: string,
                    enTag: string,
                    toastMsg: string,
                    sound: 'actionSuccess' | 'timerAlarm' = 'actionSuccess'
                  ) => {
                    const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');

                    if (pc.status === 'offline') {
                      playSoundEffect('warningTick');
                      const errText = L('TCP 9988 무응답 (오프라인)', 'TCP 9988 timeout (offline)');
                      appendRemoteLog(`[${ts}] [${L(koTag, enTag)}] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [ERR: ${errText}]`);
                      setLabDevices(prev =>
                        prev.map(d =>
                          d.ip === pc.ip ? { ...d, status: 'failed' as LabDeviceStatus, lastError: errText } : d
                        )
                      );
                      showInAppToast(L(`[#${pc.seatNo} ${pc.hostname}] 오프라인 상태입니다. 먼저 WOL 기상을 실행하세요.`, `[#${pc.seatNo}] is offline. Wake via WOL first.`));
                      return;
                    }

                    try {
                      let ok = false;
                      let message = '';
                      if (isCppWebView2Runtime()) {
                        const resp = await invokeCppHostRpc<{
                          id: string;
                          ok: boolean;
                          succeeded?: number;
                          results?: { ip: string; ok: boolean; message?: string }[];
                        }>('dispatch_fleet_batch', {
                          targets_csv: `${pc.ip}:${pc.port || 9988}`,
                          cmd: actionKey === 'restart' ? 'reboot' : actionKey,
                          kind: 'power',
                          rule_name: enTag,
                        });
                        const item = resp?.results?.[0];
                        ok = Boolean(resp?.ok && (item ? item.ok : (resp?.succeeded ?? 0) > 0));
                        message = item?.message || (ok ? 'v3.0 ACK' : 'TCP 9988 Timeout/NACK');
                      } else {
                        const res = await fetch('/api/fleet/dispatch', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            targets: [pc.ip],
                            kind: 'power',
                            cmd: actionKey === 'restart' ? 'reboot' : actionKey,
                            ruleName: enTag,
                            authToken: schedulerAuthToken || undefined,
                          }),
                        });
                        const data = await res.json();
                        const item = data?.results?.[0];
                        ok = Boolean(res.ok && data.ok && item?.ok);
                        message = item?.message || data?.message || 'TCP 9988 dispatch error';
                      }

                      if (!ok) {
                        throw new Error(message);
                      }

                      playSoundEffect(sound);
                      appendRemoteLog(`[${ts}] [${L(koTag, enTag)}] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [OK: ${message}]`);
                      setLabDevices(prev =>
                        prev.map(d =>
                          d.ip === pc.ip
                            ? {
                                ...d,
                                status: actionKey === 'shutdown' || actionKey === 'sleep' ? 'offline' : 'online',
                                lastAck: message || `${enTag} ACK`,
                                lastError: undefined,
                              }
                            : d
                        )
                      );
                      showInAppToast(toastMsg);
                    } catch (err) {
                      const errText = err instanceof Error ? err.message : String(err);
                      playSoundEffect('warningTick');
                      appendRemoteLog(`[${ts}] [${L(koTag, enTag)}] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [ERR: ${errText}]`);
                      setLabDevices(prev =>
                        prev.map(d =>
                          d.ip === pc.ip ? { ...d, status: 'failed' as LabDeviceStatus, lastError: errText } : d
                        )
                      );
                      showInAppToast(errText);
                    }
                  };

                  return (
                    <div
                      key={pc.ip}
                      className={`border hover:border-blue-500/50 p-2.5 rounded-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 transition-colors ${panelBg}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-md border flex flex-col items-center justify-center font-bold shrink-0 ${cardBg}`}>
                          <Cpu className={`w-3.5 h-3.5 ${pc.status === 'online' ? (isLight ? 'text-blue-600' : 'text-blue-400') : secondaryText}`} />
                          <span className="text-[9px] font-mono tabular-nums">{pc.seatNo}</span>
                        </div>
                        <div className="min-w-0">
                          <div className={`font-bold flex items-center gap-1.5 flex-wrap ${primaryText}`}>
                            <span>{pc.hostname}</span>
                            {pc.isSelf && (
                              <span className={`px-1.5 py-0.5 border rounded text-[9px] font-bold ${isLight ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-500/40'}`}>
                                {L('교사용 PC', 'Host PC')}
                              </span>
                            )}
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${statusBadgeCls}`}>
                              {statusLabel}
                            </span>
                            {pc.timerRunning && (pc.remainingSeconds || 0) > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono tabular-nums font-bold bg-blue-500/20 text-blue-400">
                                {Math.floor((pc.remainingSeconds || 0) / 60)}m
                              </span>
                            )}
                            {pc.rulesCount > 0 && (
                              <span className={`text-[10px] font-mono tabular-nums ${secondaryText}`}>
                                ({pc.rulesCount} {L('규칙', 'rules')})
                              </span>
                            )}
                          </div>
                          <div className={`text-[10.5px] font-mono tabular-nums mt-0.5 truncate ${secondaryText}`}>
                            {pc.ip} · MAC {pc.mac} · {pc.group}
                          </div>
                          {pc.lastError && (
                            <div className="text-[10px] text-rose-500 font-semibold truncate flex items-center gap-1 mt-0.5">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>{pc.lastError}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 w-full sm:w-auto justify-end flex-wrap shrink-0">
                        {pc.status !== 'online' && (
                          <button
                            type="button"
                            onClick={wakeOfflineDevice}
                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            <Zap className="w-3 h-3" />
                            <span>{L('WOL 기상', 'WOL Wake')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            triggerDeviceCmd(
                              'shutdown',
                              '개별 종료',
                              'Shutdown',
                              L(`[#${pc.seatNo} ${pc.hostname}] 즉시 전원 종료 명령을 전송했습니다.`, `Shutdown command sent to [#${pc.seatNo} ${pc.hostname}].`)
                            )
                          }
                          className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Power className="w-3 h-3" />
                          <span>{L('종료', 'Shutdown')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDeviceCmd(
                              'restart',
                              '개별 재시작',
                              'Restart',
                              L(`[#${pc.seatNo} ${pc.hostname}] 즉시 재시작 명령을 전송했습니다.`, `Restart command sent to [#${pc.seatNo} ${pc.hostname}].`)
                            )
                          }
                          className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <RotateCw className="w-3 h-3" />
                          <span>{L('재시작', 'Restart')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDeviceCmd(
                              'sleep',
                              '개별 절전',
                              'Sleep',
                              L(`[#${pc.seatNo} ${pc.hostname}] 절전 모드 전환 명령을 전송했습니다.`, `Sleep command sent to [#${pc.seatNo} ${pc.hostname}].`)
                            )
                          }
                          className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Moon className="w-3 h-3" />
                          <span>{L('절전', 'Sleep')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDeviceCmd(
                              'screenoff',
                              '화면 끄기',
                              'Screen Off',
                              L(`[#${pc.seatNo} ${pc.hostname}] 화면 끄기 명령을 전송했습니다.`, `Screen Off sent to [#${pc.seatNo} ${pc.hostname}].`)
                            )
                          }
                          className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Monitor className="w-3 h-3" />
                          <span>{L('화면끔', 'Screen Off')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDeviceCmd(
                              'logout',
                              '로그아웃',
                              'Logout',
                              L(`[#${pc.seatNo} ${pc.hostname}] 세션 로그아웃 명령을 전송했습니다.`, `Sign-out sent to [#${pc.seatNo} ${pc.hostname}].`)
                            )
                          }
                          className="px-2 py-1 bg-cyan-700 hover:bg-cyan-600 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <LogOut className="w-3 h-3" />
                          <span>{L('로그아웃', 'Logout')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDeviceCmd(
                              'alarm',
                              '비상 알람',
                              'Alarm',
                              L(`[#${pc.seatNo} ${pc.hostname}] 긴급 알람을 송출했습니다.`, `Emergency alarm sent to [#${pc.seatNo} ${pc.hostname}].`),
                              'timerAlarm'
                            )
                          }
                          className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Bell className="w-3 h-3" />
                          <span>{L('알람', 'Alarm')}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Realtime Execution Log for Individual Device Control */}
              <div className={`border rounded p-2.5 text-[10.5px] font-mono tabular-nums space-y-1 max-h-28 overflow-y-auto ${panelBg}`}>
                <div className={`font-bold flex items-center justify-between pb-1 border-b ${subtleDivider} ${secondaryText}`}>
                  <span>{L('개별 디바이스 원격 제어 실시간 실행 콘솔', 'Per-Device Remote Execution Console')}</span>
                  <button
                    type="button"
                    onClick={clearRemoteLogs}
                    className="cursor-pointer hover:underline"
                  >
                    {L('지우기', 'Clear')}
                  </button>
                </div>
                {remoteControlLogs.map((log, lIdx) => (
                  <div key={lIdx} className={`whitespace-nowrap overflow-hidden text-ellipsis ${isLight ? 'text-emerald-700' : 'text-emerald-400/90'}`}>
                    {log}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Settings Modal (Used when invoked outside PowerController Main Window) */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-[480px] rounded-lg shadow-2xl overflow-hidden text-xs border ${windowBg}`}>
            <div className={`border-b px-3.5 py-2.5 flex items-center justify-between font-bold ${titleBarBg}`}>
              <span className={`flex items-center gap-1.5 ${primaryText}`}>
                <Settings className="w-4 h-4 text-blue-500" />
                <span>{L('PowerController 환경설정 (Settings)', 'PowerController Settings')}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="hover:bg-red-600 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
              {/* 0. Display Language */}
              <div className={`p-3 rounded space-y-2 border ${panelBg}`}>
                <div className="flex items-center justify-between">
                  <span className={`font-bold ${primaryText}`}>
                    {L('인터페이스 언어 (Language)', 'Interface Language')}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-mono ${isLight ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'}`}>
                    {internalLangSource === 'auto'
                      ? L('브라우저 자동 감지', 'Auto-Detected')
                      : L('사용자 수동 설정', 'Manual Override')}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDesktopLangSwitch('ko')}
                    className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      currentLang === 'ko'
                        ? 'bg-blue-600 text-white border-blue-500'
                        : subtleBtnBg
                    }`}
                  >
                    한국어 (KO)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDesktopLangSwitch('en')}
                    className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      currentLang === 'en'
                        ? 'bg-blue-600 text-white border-blue-500'
                        : subtleBtnBg
                    }`}
                  >
                    English (EN)
                  </button>
                  <button
                    type="button"
                    onClick={handleDesktopLangAutoReset}
                    className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${subtleBtnBg}`}
                  >
                    {L('자동 복원', 'Auto Reset')}
                  </button>
                </div>
              </div>

              <div className={`p-3 rounded space-y-2 border ${panelBg}`}>
                <span className={`font-bold block ${primaryText}`}>{L('테마 스타일 변경 (4종 테마)', 'Theme Selection')}</span>
                <select
                  value={currentTheme}
                  onChange={(e) => {
                    const newTh = e.target.value as ThemeType;
                    setCurrentTheme(newTh);
                    localStorage.setItem('power_theme', newTh);
                    onThemeChange?.(newTh);
                    showInAppToast(L(`테마가 [${newTh}]로 변경되었습니다.`, `Theme changed to [${newTh}].`));
                  }}
                  className={`w-full p-2 rounded text-xs font-bold cursor-pointer border ${inputFieldBg}`}
                >
                  <option value="dark">{L('다크 (Fluent Dark)', 'Fluent Dark')}</option>
                  <option value="gray">{L('그레이 (Simple Gray)', 'Simple Gray')}</option>
                  <option value="white">{L('화이트 (Clean White)', 'Clean White')}</option>
                  <option value="beige">{L('베이지 (Cozy Beige)', 'Cozy Beige')}</option>
                </select>
              </div>

              <div className={`${panelBg} p-3 rounded space-y-2 border`}>
                <span className={`font-bold block ${primaryText}`}>{L('1. 부팅 및 트레이 동작', '1. Boot & System Tray Behavior')}</span>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={autoStart} onChange={e => handleAutoStartChange(e.target.checked)} />
                  <span>{L('Windows 시작 시 자동 실행 (레지스트리 Run 키)', 'Run automatically at Windows startup (Registry)')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={bootToTray} onChange={e => handleBootToTrayChange(e.target.checked)} />
                  <span>{L('부팅 시 화면 표시 없이 트레이로 바로 숨기기', 'Start silently minimized to system tray on boot')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={minimizeToTray} onChange={e => handleMinimizeToTrayChange(e.target.checked)} />
                  <span>{L('최소화 버튼 클릭 시 작업표시줄 대신 트레이로 숨김', 'Hide to system tray instead of taskbar when minimized')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={isPinned} onChange={e => handleAlwaysOnTopChange(e.target.checked)} />
                  <span>{L('창 항상 위에 고정 (Always on Top)', 'Keep window always on top')}</span>
                </label>
              </div>

              <div className={`${panelBg} p-3 rounded space-y-2 border`}>
                <span className={`font-bold block ${primaryText}`}>{L('2. 강제 닫기 플래그 (/f)', '2. Force Close Flag (/f)')}</span>
                <label className={`flex items-center gap-2 cursor-pointer font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                  <input type="checkbox" checked={forceClose} onChange={e => handleForceCloseChange(e.target.checked)} />
                  <span>{L('전원 명령 시 저장되지 않은 프로그램 강제 종료 (/f) 기본 활성화', 'Force terminate unsaved applications (/f) by default')}</span>
                </label>
                <div className={`text-[11px] ${secondaryText}`}>
                  {L(
                    '컴퓨터 종료 시 메모장 등 저장 대화상자로 인한 전원 차단 중단 방지.',
                    'Prevents Windows shutdown from stalling on unsaved document prompts.'
                  )}
                </div>
              </div>

              <div className={`${panelBg} p-3 rounded space-y-2 border`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-bold ${primaryText}`}>{L('3. 네트워크 원격 보안', '3. Network Remote Security')}</span>
                  {secretStatus?.configured && (
                    <span className={`text-[10.5px] font-mono ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                      FP #{secretStatus.fingerprint.slice(0, 6)} ({secretStatus.secretLength}B)
                    </span>
                  )}
                </div>
                <label className={`flex items-center gap-2 cursor-pointer font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                  <input type="checkbox" checked={networkReceive} onChange={e => handleNetworkReceiveToggle(e.target.checked)} />
                  <span>{L('TCP 9988 포트 원격 스케줄 수신 활성화', 'Enable TCP 9988 remote command listener')}</span>
                </label>
                <div className="flex items-center gap-2 pt-1">
                  <span className={secondaryText}>{L('사이트 시크릿 변경:', 'Update Site Secret:')}</span>
                  <input
                    type="password"
                    value={settingsSecretDraft}
                    onChange={(e) => setSettingsSecretDraft(e.target.value)}
                    placeholder={
                      secretStatus?.configured
                        ? L('변경 시 새 8자+ 키 입력 (비워두면 유지)', 'Enter 8+ chars to rotate (leave blank to keep)')
                        : L('공용 HMAC 사이트 시크릿 (8자+)', 'Shared HMAC Site Secret (8+ chars)')
                    }
                    className={`border px-2 py-1 rounded font-mono flex-1 text-xs ${inputFieldBg}`}
                  />
                </div>
              </div>

              {/* 4. Sound & Alert Themes */}
              <div className={`${panelBg} p-3 rounded space-y-3 border`}>
                <div className="flex items-center justify-between">
                  <div className={`flex items-center gap-1.5 font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                    <Volume2 className={`w-4 h-4 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} />
                    <span>{L('4. 알림 효과음 사운드 뱅크', '4. Sound Alert Bank')}</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded border font-mono ${isLight ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'}`}>
                    {isEn
                      ? SOUND_THEMES.find(t => t.id === currentSoundTheme)?.nameEn || 'Classic Bell'
                      : SOUND_THEMES.find(t => t.id === currentSoundTheme)?.nameKo || '클래식 벨'}
                  </span>
                </div>

                {/* Master Volume Controller */}
                <div className={`${cardBg} p-2.5 rounded border space-y-2`}>
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold flex items-center gap-1.5 ${primaryText}`}>
                      {currentSoundVolume === 0 ? (
                        <VolumeX className="w-4 h-4 text-rose-500" />
                      ) : currentSoundVolume < 50 ? (
                        <Volume1 className="w-4 h-4 text-amber-500" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-emerald-500" />
                      )}
                      <span>{L('마스터 볼륨 (Master Volume)', 'Master Volume')}</span>
                    </span>
                    <span className={`font-mono tabular-nums font-bold text-sm ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                      {currentSoundVolume}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const newVol = currentSoundVolume === 0 ? 80 : 0;
                        handleVolumeChange(newVol);
                        if (newVol > 0) playSoundEffect('buttonClick');
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                    >
                      {currentSoundVolume === 0 ? L('음소거 해제', 'Unmute') : L('음소거', 'Mute')}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={currentSoundVolume}
                      onChange={(e) => handleVolumeChange(parseInt(e.target.value))}
                      className="flex-1 accent-emerald-500 cursor-pointer h-1.5 bg-slate-500/30 rounded-lg"
                    />
                  </div>

                  <div className={`flex items-center justify-between gap-1 pt-1 border-t ${subtleDivider}`}>
                    <span className={`text-[10px] font-medium ${secondaryText}`}>{L('빠른 볼륨:', 'Quick Presets:')}</span>
                    <div className="flex items-center gap-1">
                      {[0, 30, 50, 80, 100].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            handleVolumeChange(v);
                            if (v > 0) playSoundEffect('buttonClick');
                          }}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums font-bold transition-colors cursor-pointer border ${
                            currentSoundVolume === v
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : subtleBtnBg
                          }`}
                        >
                          {v}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Sound Theme Selection */}
                <div className="space-y-1.5">
                  <div className={`flex items-center justify-between text-[11px] font-semibold ${primaryText}`}>
                    <span>{L('알림음 테마 선택:', 'Select Alert Sound Theme:')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={currentSoundTheme}
                      onChange={(e) => handleSelectSoundTheme(e.target.value as SoundTheme)}
                      className={`flex-1 border rounded px-2.5 py-2 text-xs font-bold cursor-pointer ${inputFieldBg}`}
                    >
                      {SOUND_THEMES.map((th) => (
                        <option key={th.id} value={th.id}>
                          {isEn ? `${th.nameEn} - ${th.descEn}` : `${th.nameKo} (${th.nameEn}) - ${th.descKo}`}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        playSoundEffect('timerAlarm');
                        const selected = SOUND_THEMES.find(t => t.id === currentSoundTheme);
                        showInAppToast(
                          L(
                            `[${selected?.nameKo}] 알림음 사운드 테스트 재생`,
                            `Playing [${selected?.nameEn}] sound preview`
                          )
                        );
                      }}
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3 h-3 fill-white" />
                      <span>{L('테스트 재생', 'Play Test')}</span>
                    </button>
                  </div>
                </div>

                {/* Situational Sound Audition */}
                <div className={`${cardBg} p-2.5 rounded border space-y-2`}>
                  <div className={`flex items-center justify-between text-xs font-semibold ${primaryText}`}>
                    <span>{L('상황별 효과음 테스트:', 'Situational Sound Audition:')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedSoundTestTrigger}
                      onChange={(e) => setSelectedSoundTestTrigger(e.target.value as any)}
                      className={`flex-1 border rounded px-2.5 py-2 text-xs cursor-pointer font-medium ${inputFieldBg}`}
                    >
                      <option value="preview">{L('1. 테마 대표 시그니처 톤', '1. Signature Theme Tone')}</option>
                      <option value="warningTick">{L('2. 10초 카운트다운 틱 경고음', '2. 10-Second Countdown Tick')}</option>
                      <option value="hourlyChime">{L('3. 매시 정각 시계탑 차임벨', '3. Hourly Bell Tower Chime')}</option>
                      <option value="timerAlarm">{L('4. 타이머 만료 알람 경보음', '4. Timer Expiration Alarm')}</option>
                      <option value="actionSuccess">{L('5. 명령 완료 성공음', '5. Command Success Chime')}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        playSoundEffect(selectedSoundTestTrigger);
                        const labels: Record<string, string> = {
                          preview: L('테마 대표 시그니처 톤', 'Signature Tone'),
                          warningTick: L('10초 카운트다운 틱 경고음', '10s Warning Tick'),
                          hourlyChime: L('정각 시계탑 차임벨', 'Hourly Chime'),
                          timerAlarm: L('타이머 만료 알람 경보음', 'Timer Alarm'),
                          actionSuccess: L('명령 실행 및 성공음', 'Action Success')
                        };
                        showInAppToast(`[${labels[selectedSoundTestTrigger] || selectedSoundTestTrigger}] ${L('재생', 'Played')}`);
                      }}
                      className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3 h-3 fill-white" />
                      <span>{L('테스트 재생', 'Audition')}</span>
                    </button>
                  </div>
                </div>

                <div className={`space-y-1.5 pt-1 border-t ${subtleDivider}`}>
                  <label className={`flex items-center justify-between cursor-pointer py-1 ${primaryText}`}>
                    <span className="text-xs">{L('매시 정각 시계탑 차임벨 (00분 00초) 알림', 'Hourly Top-of-Hour Chime (00m 00s)')}</span>
                    <input
                      type="checkbox"
                      checked={currentHourlyChime}
                      onChange={(e) => handleHourlyChimeToggle(e.target.checked)}
                      className="rounded border-slate-400 text-emerald-600 focus:ring-0 w-4 h-4 cursor-pointer"
                    />
                  </label>
                  <label className={`flex items-center justify-between cursor-pointer py-1 ${primaryText}`}>
                    <span className="text-xs">{L('버튼 클릭 및 조작 인터랙션 효과음', 'Interactive Button Click Sound Feedback')}</span>
                    <input
                      type="checkbox"
                      checked={soundFeedbackEnabled}
                      onChange={(e) => {
                        setSoundFeedbackEnabled(e.target.checked);
                        onSoundFeedbackChange?.(e.target.checked);
                        try {
                          localStorage.setItem('power_sound_feedback', e.target.checked ? 'true' : 'false');
                        } catch {}
                        if (e.target.checked) playSoundEffect('buttonClick');
                      }}
                      className="rounded border-slate-400 text-emerald-600 focus:ring-0 w-4 h-4 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* 5. Smart Power Saving Mode */}
              <div className={`${panelBg} p-3 rounded space-y-2 border`}>
                <div className="flex items-center justify-between">
                  <span className={`font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                    {L('5. 스마트 절전 모드 (배터리 20% 이하 감지)', '5. Smart Eco Mode (<20% Battery Auto Dim)')}
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={powerSavingToggle}
                      onChange={(e) => {
                        setPowerSavingToggle(e.target.checked);
                        try {
                          localStorage.setItem('power_saving_mode', e.target.checked ? 'true' : 'false');
                        } catch {}
                        showInAppToast(
                          e.target.checked
                            ? L('스마트 절전 모드가 활성화되었습니다.', 'Smart Eco Mode enabled.')
                            : L('스마트 절전 모드가 비활성화되었습니다.', 'Smart Eco Mode disabled.')
                        );
                      }}
                      className="sr-only peer"
                    />
                    <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>
                <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
                  {L(
                    '배터리 잔량이 20% 이하로 떨어지면 플로팅 위젯의 투명도를 자동으로 낮추고 배터리 방전을 지연시킵니다.',
                    'Automatically dims floating widgets when battery drops below 20%.'
                  )}
                </div>
              </div>

              {/* 6. Auto-Lock Desktop Session on Idle */}
              <div className={`${panelBg} p-3 rounded space-y-2 border`}>
                <div className="flex items-center justify-between">
                  <span className={`font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                    {L('6. 타이머 가동 중 자동 화면 잠금 (Auto-Lock)', '6. Auto-Lock Desktop Session on Idle')}
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={idleLockEnabled}
                      onChange={(e) => {
                        setIdleLockEnabled(e.target.checked);
                        try {
                          localStorage.setItem('power_idle_lock_enabled', e.target.checked ? 'true' : 'false');
                        } catch {}
                        showInAppToast(
                          e.target.checked
                            ? L('유휴 상태 자동 화면 잠금이 활성화되었습니다.', 'Idle Auto-Lock enabled.')
                            : L('유휴 상태 자동 화면 잠금이 비활성화되었습니다.', 'Idle Auto-Lock disabled.')
                        );
                      }}
                      className="sr-only peer"
                    />
                    <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>
                <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
                  {L(
                    '타이머 가동 중 지정된 시간 동안 입력이 없으면 Windows 세션을 자동으로 잠급니다(Win + L).',
                    'Automatically locks Windows session (Win + L) after idle timeout while a timer is active.'
                  )}
                </div>
                <div className={`flex items-center justify-between gap-2 pt-1 border-t ${subtleDivider}`}>
                  <span className={`text-xs ${secondaryText}`}>{L('유휴 감지 시간:', 'Idle Timeout:')}</span>
                  <select
                    value={idleLockMinutes}
                    onChange={(e) => {
                      const m = parseInt(e.target.value, 10);
                      setIdleLockMinutes(m);
                      try {
                        localStorage.setItem('power_idle_lock_minutes', m.toString());
                      } catch {}
                    }}
                    disabled={!idleLockEnabled}
                    className={`text-xs font-semibold rounded px-2.5 py-1 border cursor-pointer ${inputFieldBg} ${!idleLockEnabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <option value="1">{L('1분 (1 min)', '1 min')}</option>
                    <option value="2">{L('2분 (2 mins)', '2 mins')}</option>
                    <option value="3">{L('3분 (3 mins)', '3 mins')}</option>
                    <option value="5">{L('5분 (5 mins - 기본)', '5 mins (Default)')}</option>
                    <option value="10">{L('10분 (10 mins)', '10 mins')}</option>
                    <option value="15">{L('15분 (15 mins)', '15 mins')}</option>
                    <option value="30">{L('30분 (30 mins)', '30 mins')}</option>
                  </select>
                </div>
              </div>

              {/* 7. Real-time Update Section */}
              <div className={`p-3 rounded space-y-2 border ${panelBg}`}>
                <div className="flex items-center justify-between">
                  <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-300'}`}>
                    <Download className="w-3.5 h-3.5" />
                    <span>{L('7. GitHub 실시간 업데이트 & 버전 정보', '7. GitHub Live Updates & Version Info')}</span>
                  </span>
                  <span className={`font-mono tabular-nums font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>v{APP_VERSION}</span>
                </div>
                <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
                  {L(
                    'GitHub 공식 저장소의 최신 버전 태그와 배포 인스톨러(.exe)를 비교하고 안전하게 업데이트합니다.',
                    'Compare installed version with official GitHub releases and download verified installers.'
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(false);
                    setShowUpdateModal(true);
                  }}
                  className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{L('업데이트 확인 및 릴리스 노트 열기', 'Check for Updates & Open Release Notes')}</span>
                </button>
              </div>

              {/* 8. Developer & Official Channels */}
              <div className={`p-3 rounded space-y-1.5 border ${panelBg}`}>
                <div className={`flex items-center justify-between pb-1 border-b ${subtleDivider}`}>
                  <span className={`font-bold ${primaryText}`}>
                    {L('8. 제작자 및 공식 채널 안내', '8. Developer & Official Channels')}
                  </span>
                  <span className={`font-semibold ${primaryText}`}>{DEVELOPER_NAME}</span>
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className={secondaryText}>{L('개발자 / 저작권:', 'Developer / Copyright:')}</span>
                    <span className={`font-semibold ${primaryText}`}>{DEVELOPER_NAME} / {COPYRIGHT_OWNER}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={secondaryText}>{L('소속회사:', 'Company:')}</span>
                    <span className={`font-semibold ${primaryText}`}>{isEn ? `${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : COMPANY_NAME_KO}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={secondaryText}>{L('GitHub 저장소:', 'GitHub Repository:')}</span>
                    <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                      <span>{GITHUB_PROFILE_URL}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={secondaryText}>{L('공식 구글 블로그:', 'Official Google Blog:')}</span>
                    <a href={OFFICIAL_BLOG_URL} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                      <span>{OFFICIAL_BLOG_URL}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={secondaryText}>{L('소속:', 'Affiliation:')}</span>
                    <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                      <span>{COMPANY_URL}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
            <div className={`border-t px-3.5 py-2.5 flex items-center justify-end gap-2 ${panelBg}`}>
              <button
                type="button"
                onClick={async () => {
                  const candidate = settingsSecretDraft.trim();
                  if (candidate.length > 0) {
                    if (candidate.length < 8) {
                      playSoundEffect('warningTick');
                      showInAppToast(L('Site Secret은 최소 8자 이상이어야 합니다.', 'Site secret must be at least 8 characters.'));
                      return;
                    }
                    try {
                      if (isCppWebView2Runtime()) {
                        const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('set_site_secret', {
                          site_secret: candidate,
                        });
                        if (!resp?.ok) throw new Error(resp?.message || 'Failed to save site secret');
                      } else {
                        const res = await fetch('/api/fleet/security', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ siteSecret: candidate }),
                        });
                        const data = await res.json();
                        if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to save site secret');
                      }
                      setHostAuthToken(candidate);
                      setSettingsSecretDraft('');
                      await refreshSecretStatus();
                    } catch (err) {
                      playSoundEffect('warningTick');
                      showInAppToast(err instanceof Error ? err.message : String(err));
                      return;
                    }
                  }
                  setShowSettingsModal(false);
                  showInAppToast(L('환경설정이 안전하게 저장되었습니다.', 'Preferences saved safely.'));
                }}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded text-xs cursor-pointer whitespace-nowrap"
              >
                {L('확인 (적용)', 'Apply & Save')}
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className={`px-3 py-1.5 rounded text-xs border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              >
                {L('취소', 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen Desktop Session Lock Screen Overlay in Desktop View */}
      {isDesktopLocked && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-white select-none">
          <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full p-8 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl space-y-4">
            <div className="w-14 h-14 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <Lock className="w-7 h-7" />
            </div>
            <div className="text-3xl font-mono tabular-nums font-bold text-slate-100">
              {lockClockText}
            </div>
            <div className="px-3 py-1 bg-amber-500/20 border border-amber-500/40 rounded text-amber-300 text-xs font-bold">
              {L('데스크톱 세션 잠김 (Idle Auto-Lock)', 'Desktop Session Locked (Idle Auto-Lock)')}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {L(
                `타이머 가동 중 ${idleLockMinutes}분 동안 활동이 없어 화면이 자동으로 잠겼습니다.`,
                `Screen locked automatically after ${idleLockMinutes} minute(s) of inactivity while countdown timer was active.`
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setIsDesktopLocked(false);
                lastUserActivityRef.current = Date.now();
                soundEngine.play(currentSoundTheme, 'actionSuccess');
                showInAppToast(L('데스크톱 세션 잠금이 정상 해제되었습니다.', 'Desktop session unlocked successfully.'));
              }}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg cursor-pointer transition-colors text-xs flex items-center justify-center gap-2"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{L('잠금 해제 (클릭 또는 Enter)', 'Unlock Session (Click or Enter)')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Global Real-time Update Modal */}
      <UpdateModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        lang={currentLang}
        appRole={updateAppRole}
        latestRelease={latestRelease}
        onRefresh={checkUpdate}
        isChecking={isCheckingUpdates}
      />
    </div>
  );
};

export default DesktopAppView;
