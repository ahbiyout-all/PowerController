import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Power,
  RotateCw,
  Play,
  Pause,
  RotateCcw,
  Pin,
  PinOff,
  Moon,
  Sun,
  Clock,
  Terminal,
  Volume2,
  VolumeX,
  Music,
  Plus,
  ShieldAlert,
  Info,
  Laptop,
  LogOut,
  Palette,
  Folder,
  FileText,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  ArrowUp,
  RotateCcw as RefreshIcon,
  Search,
  HardDrive,
  Cpu,
  Monitor,
  Menu,
  Maximize2,
  Minimize2,
  X,
  Star,
  Network,
  Eye,
  Type,
  Battery,
  BatteryCharging,
  BatteryFull,
  BatteryMedium,
  BatteryLow,
  Zap,
  KeyRound,
} from 'lucide-react';
import {
  PowerMode,
  TimerState,
  ThemeType,
  SoundTheme,
  ExplorerFolder,
  LabDevice,
  HostControlBridge,
  HostControlCommand,
  LicenseInfo,
  ReplayGuardStats,
  SecurityAuditEvent,
  APP_VERSION,
  DEVELOPER_NAME,
  COPYRIGHT_OWNER,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  COMPANY_URL,
  COMPANY_NAME_KO,
  COMPANY_NAME_EN,
} from './types';
import { soundEngine, SOUND_THEMES } from './utils/soundEngine';
import CommandCopier from './components/CommandCopier';
import FavoritesManager from './components/FavoritesManager';
import PowerSimulator from './components/PowerSimulator';
import PackagerGuide from './components/PackagerGuide';
import AdvancedScheduler from './components/AdvancedScheduler';
import CompactWidget, { CompactWidgetDesign } from './components/CompactWidget';
import StartupTodayTasksModal from './components/StartupTodayTasksModal';
import DesktopAppView, { DesktopWindowType } from './components/DesktopAppView';
import { LabNetworkFleetPanel } from './components/LabNetworkFleetPanel';
import { GitHubUpdateBanner } from './components/GitHubUpdateBanner';
import BatteryHistoryChart from './components/BatteryHistoryChart';
import { CommercialLicenseModal } from './components/CommercialLicenseModal';
import { PowerControllerLogo } from './components/PowerControllerLogo';
import {
  createTrialLicense,
  getOrCreateDeviceHwid,
  getSavedLicenseKey,
  issueDemoLicenseKeyRemote,
  loadSavedLicense,
  saveLicenseKey,
  verifyLicenseKeyRemote,
} from './utils/licenseV3';
import { buildEnvelopeV3, ReplayGuardV3 } from './utils/protocolV3';
import { isFinalTenSecondsActive } from './utils/timerHelpers';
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

interface DraftSettingsState {
  theme: ThemeType;
  soundTheme: SoundTheme;
  soundVolume: number;
  soundFeedbackEnabled: boolean;
  showCurrentTimeCompact: boolean;
  widgetOpacity: number;
  mainOpacity: number;
  selectedFont: string;
  graceSeconds: number;
  hourlyChime: boolean;
  startupTasksAlert: boolean;
  lowBatteryAlert: boolean;
  powerSavingMode: boolean;
  widgetDesign: CompactWidgetDesign;
  widgetWidth: number;
  clockFontSize: number;
  timerFontSize: number;
  forceCloseEnabled: boolean;
  idleLockEnabled: boolean;
  idleLockMinutes: number;
  networkReceiveEnabled: boolean;
  hostAuthToken: string;
}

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

  const [isDesktopLocked, setIsDesktopLocked] = useState<boolean>(false);
  const lastUserActivityRef = useRef<number>(Date.now());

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
  const [webSoundTestTrigger, setWebSoundTestTrigger] = useState<
    'preview' | 'warningTick' | 'hourlyChime' | 'timerAlarm' | 'actionSuccess'
  >('preview');

  const playSoundEffect = (
    trigger: 'buttonClick' | 'actionSuccess' | 'warningTick' | 'timerAlarm' | 'hourlyChime' | 'preview',
    overrideTheme?: SoundTheme
  ) => {
    if (!soundFeedbackEnabled && trigger === 'buttonClick') return;
    soundEngine.play(overrideTheme || soundTheme, trigger);
  };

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

  const [lowBatteryToast, setLowBatteryToast] = useState<{ level: number; charging: boolean } | null>(null);
  const [lowBatteryDismissed, setLowBatteryDismissed] = useState<boolean>(false);
  const lastWarnedLowBatteryLevelRef = useRef<number>(-1);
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

  // Startup Today Tasks modal states
  const [todayTasksModalOpen, setTodayTasksModalOpen] = useState<boolean>(false);
  const [todayTasks, setTodayTasks] = useState<any[]>([]);

  // Settings Modal State and Buffered Draft State
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [draftSettings, setDraftSettings] = useState<DraftSettingsState | null>(null);
  const [activeAccordion, setActiveAccordion] = useState<string>('theme'); // 'theme' | 'sound' | 'alwaysOnTop' | 'mainWindow'
  const [isLicenseOpen, setIsLicenseOpen] = useState<boolean>(false);
  const [licenseModalLang, setLicenseModalLang] = useState<AppLang>(initialLang);

  const handleSoundThemeChange = (newTheme: SoundTheme) => {
    setSoundTheme(newTheme);
    try {
      localStorage.setItem('power_sound_theme', newTheme);
    } catch {}
    const themeObj = SOUND_THEMES.find(t => t.id === newTheme);
    const themeName = lang === 'en' ? (themeObj?.nameEn || newTheme) : (themeObj?.nameKo || newTheme);
    if (lang === 'en') {
      addLog(`Sound alert theme updated to: ${themeName}`);
    } else {
      addLog(`경고음 알림 사운드 테마가 변경되었습니다: ${themeName}`);
    }
  };
  
  // Custom Warning Timing settings
  const [warningTimes, setWarningTimes] = useState<number[]>(() => {
    try {
      const saved = localStorage.getItem('power_warning_times');
      return saved ? JSON.parse(saved) : [10, 60]; // default: 10 seconds, 1 min (60s)
    } catch (e) {
      return [10, 60];
    }
  });

  const handleToggleWarningTime = (seconds: number) => {
    setWarningTimes(prev => {
      let updated;
      if (prev.includes(seconds)) {
        updated = prev.filter(t => t !== seconds);
      } else {
        updated = [...prev, seconds].sort((a,b) => a - b);
      }
      localStorage.setItem('power_warning_times', JSON.stringify(updated));
      const getLabel = (s: number) => s === 10 
        ? (lang === 'en' ? 'Beep every second 10s before' : '10초 전 매초 비프') 
        : formatKoreanTime(s) + (lang === 'en' ? ' before' : ' 전 단발 알림음');
      if (lang === 'en') {
        addLog(`Warning config updated: [${getLabel(seconds)}] ${prev.includes(seconds) ? 'disabled' : 'enabled'}`);
      } else {
        addLog(`경고 설정 변동: [${getLabel(seconds)}] ${prev.includes(seconds) ? '해제됨' : '지정됨'}`);
      }
      return updated;
    });
  };

  // Custom Grace Warning Duration settings
  const [graceSeconds, setGraceSeconds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_grace_seconds');
      return saved ? parseInt(saved) : 10;
    } catch {
      return 10;
    }
  });

  const handleGraceSecondsChange = (seconds: number) => {
    setGraceSeconds(seconds);
    try {
      localStorage.setItem('power_grace_seconds', seconds.toString());
    } catch {}
    if (lang === 'en') {
      addLog(`Reservation warning duration set to: ${seconds} seconds`);
    } else {
      addLog(`예약작업 실행 전 안내 대기 시간이 ${seconds}초로 변경되었습니다.`);
    }
  };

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
  const [historyStack, setHistoryStack] = useState<ExplorerFolder[]>(['timer']);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentTimeText, setCurrentTimeText] = useState<string>('');
  const [desktopActiveWindow, setDesktopActiveWindow] = useState<DesktopWindowType>(() =>
    detectNativeAppRole() === 'scheduler' ? 'network' : 'main'
  );
  const [labDevices, setLabDevices] = useState<LabDevice[]>([]);
  const [selectedLabIps, setSelectedLabIps] = useState<string[]>([]);

  // Unified Remote Network Security & Console State (shared across Main Controller, Network Scheduler, DeviceController)
  const [networkReceiveEnabled, setNetworkReceiveEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_network_receive_enabled');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const [hostAuthToken, setHostAuthToken] = useState<string>('');
  const [schedulerAuthToken, setSchedulerAuthToken] = useState<string>('');
  const [masterRecoveryKey, setMasterRecoveryKey] = useState<string>('');
  const [deviceHwid, setDeviceHwid] = useState<string>(() => getOrCreateDeviceHwid());
  const [licenseInfo, setLicenseInfo] = useState<LicenseInfo>(() => loadSavedLicense(getOrCreateDeviceHwid()));
  const [isCommercialLicenseOpen, setIsCommercialLicenseOpen] = useState<boolean>(false);
  const replayGuardRef = useRef<ReplayGuardV3>(new ReplayGuardV3(60, 120, 8192));
  const [replayStats, setReplayStats] = useState<ReplayGuardStats>(() => replayGuardRef.current.getStats());
  const [securityAuditEvents, setSecurityAuditEvents] = useState<SecurityAuditEvent[]>([]);

  useEffect(() => {
    try {
      localStorage.removeItem('power_host_auth_token');
      localStorage.removeItem('power_scheduler_auth_token');
    } catch {}
  }, []);

  useEffect(() => {
    if (isCppWebView2Runtime()) return;
    let cancelled = false;
    (async () => {
      const savedKey = getSavedLicenseKey();
      if (savedKey) {
        const verified = await verifyLicenseKeyRemote(savedKey, deviceHwid);
        if (!cancelled && verified.valid) {
          setLicenseInfo(verified);
        }
      }
      try {
        const secRes = await fetch('/api/fleet/security');
        if (secRes.ok) {
          const secData = (await secRes.json()) as {
            ok?: boolean;
            configured?: boolean;
            receiverEnabled?: boolean;
            replayStats?: ReplayGuardStats;
          };
          if (!cancelled && secData.ok) {
            if (typeof secData.receiverEnabled === 'boolean') {
              setNetworkReceiveEnabled(secData.receiverEnabled);
            }
            if (secData.replayStats) {
              setReplayStats(secData.replayStats);
            }
          }
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [deviceHwid]);

  useEffect(() => {
    if (!isCppWebView2Runtime()) return;
    let cancelled = false;
    (async () => {
      const licResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        hwid?: string;
        tier?: string;
        max_seats?: number;
        expires_at?: string;
        license_key?: string;
        valid?: boolean;
        message?: string;
      }>('get_license_state');
      if (!cancelled && licResp?.ok && licResp.hwid) {
        setDeviceHwid(licResp.hwid);
        const tier =
          licResp.tier === 'ENTERPRISE' || licResp.tier === 'PRO' || licResp.tier === 'TRIAL'
            ? licResp.tier
            : 'TRIAL';
        setLicenseInfo({
          valid: Boolean(licResp.valid),
          tier,
          maxSeats: typeof licResp.max_seats === 'number' ? licResp.max_seats : tier === 'ENTERPRISE' ? 0 : tier === 'PRO' ? 50 : 5,
          expiresAt: licResp.expires_at || 'TRIAL',
          boundHwid: licResp.hwid,
          licenseKey: licResp.license_key || '',
          statusMessage: licResp.message || 'C++20 Native License Hydrated',
        });
      }

      const hostResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        role?: string;
      }>('get_host_info');
      if (!cancelled && hostResp?.ok && (hostResp.role === 'scheduler' || hostResp.role === 'client')) {
        setLockedNativeRole(hostResp.role);
        setDesktopActiveWindow(hostResp.role === 'scheduler' ? 'network' : 'main');
      }

      const rgResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        cached_nonces?: number;
        blocked_replays?: number;
        blocked_invalid_hmac?: number;
      }>('get_replay_metrics');
      if (!cancelled && rgResp?.ok) {
        setReplayStats(prev => ({
          ...prev,
          cachedNonces: rgResp.cached_nonces ?? prev.cachedNonces,
          blockedReplays: rgResp.blocked_replays ?? prev.blockedReplays,
          blockedInvalidHmac: rgResp.blocked_invalid_hmac ?? prev.blockedInvalidHmac,
        }));
      }

      const prefsResp = await invokeCppHostRpc<{
        ok: boolean;
        receiver_enabled?: boolean;
      }>('get_agent_prefs');
      if (!cancelled && prefsResp?.ok && typeof prefsResp.receiver_enabled === 'boolean') {
        setNetworkReceiveEnabled(prefsResp.receiver_enabled);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [remoteControlLogs, setRemoteControlLogs] = useState<string[]>(() => [
    initialLang === 'en'
      ? `[${new Date().toLocaleTimeString('en-US')}] [NetBeaconEngine v3.0] Commercial C++20 encrypted fleet bridge ready`
      : `[${new Date().toLocaleTimeString('ko-KR')}] [NetBeaconEngine v3.0] 상용 암호화 C++20 관제 브릿지 준비 완료 (HMAC + Anti-Replay)`
  ]);

  const appendRemoteControlLog = (line: string) => {
    setRemoteControlLogs(prev => [line, ...prev.slice(0, 59)]);
  };

  const clearRemoteControlLogs = () => {
    setRemoteControlLogs([
      `[${new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR')}] ${lang === 'en' ? 'Console logs cleared.' : '콘솔 로그가 초기화되었습니다.'}`
    ]);
  };

  // Core Timer logic
  const [powerMode, setPowerMode] = useState<PowerMode>('shutdown');
  const [powerModeDisplayMode, setPowerModeDisplayMode] = useState<'dropdown' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('web_power_mode_display');
      return (saved as 'dropdown' | 'grid') || 'dropdown';
    } catch {
      return 'dropdown';
    }
  });
  const [runType, setRunType] = useState<'timer' | 'schedule'>('timer');
  const [timerState, setTimerState] = useState<TimerState>('idle');
  const [totalSeconds, setTotalSeconds] = useState<number>(1800); // Default 30 mins (1800s)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(1800);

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

  const handleNetworkReceiveChange = (enabled: boolean) => {
    setNetworkReceiveEnabled(enabled);
    try {
      localStorage.setItem('power_network_receive_enabled', String(enabled));
    } catch {}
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
    addLog(
      lang === 'en'
        ? `Remote command receiver (TCP 9988) ${enabled ? 'enabled' : 'disabled'}.`
        : `원격 명령 수신 서버 (TCP 9988) ${enabled ? '활성화됨' : '비활성화됨'}.`
    );
  };

  const handleHostAuthTokenChange = (token: string) => {
    setHostAuthToken(token);
  };

  const handleSchedulerAuthTokenChange = (token: string) => {
    setSchedulerAuthToken(token);
  };

  const handleApplySiteSecret = async (nextSecret: string): Promise<{ ok: boolean; message: string }> => {
    const trimmed = nextSecret.trim();
    if (trimmed.length < 8) {
      return {
        ok: false,
        message: lang === 'en' ? 'Site secret must be at least 8 characters.' : 'Site Secret은 최소 8자 이상이어야 합니다.',
      };
    }
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('set_site_secret', {
          site_secret: trimmed,
        });
        if (!resp?.ok) {
          throw new Error(resp?.message || 'Native site_secret update failed');
        }
      } else {
        const res = await fetch('/api/fleet/security', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            siteSecret: trimmed,
            masterKey: masterRecoveryKey.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.message || 'Backend siteSecret update failed');
        }
      }
      setHostAuthToken(trimmed);
      setSchedulerAuthToken(trimmed);
      return {
        ok: true,
        message: lang === 'en' ? 'Commercial v3.0 Site Secret updated and persisted.' : '상용 v3.0 Site Secret이 저장·동기화되었습니다.',
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  };

  const recordSecurityAuditEvent = (evt: SecurityAuditEvent) => {
    setSecurityAuditEvents(prev => [evt, ...prev.slice(0, 39)]);
    setReplayStats(replayGuardRef.current.getStats());
  };

  const handleActivateCommercialLicense = async (
    rawKey: string
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await verifyLicenseKeyRemote(rawKey, deviceHwid);
    if (!res.valid) {
      addLog(`[License v3.0] ${res.statusMessage}`);
      return { ok: false, message: res.statusMessage };
    }
    setLicenseInfo(res);
    saveLicenseKey(res.licenseKey);
    addLog(`[License v3.0] ${res.statusMessage}`);
    triggerNotification(
      lang === 'en'
        ? `Activated ${res.tier} License (${res.maxSeats === 0 ? 'Unlimited' : res.maxSeats} seats)`
        : `${res.tier} 상용 라이선스 인증 완료 (${res.maxSeats === 0 ? '무제한' : `${res.maxSeats}대`})`,
      'success'
    );
    return { ok: true, message: res.statusMessage };
  };

  const handleIssueDemoLicenseKey = async (
    tier: LicenseInfo['tier']
  ): Promise<{ ok: boolean; key?: string; message: string }> => {
    const res = await issueDemoLicenseKeyRemote(tier, deviceHwid);
    return { ok: res.ok, key: res.licenseKey, message: res.message };
  };

  const handleResetToTrialLicense = () => {
    const trial = createTrialLicense(deviceHwid);
    setLicenseInfo(trial);
    saveLicenseKey('');
    if (isCppWebView2Runtime()) {
      postCppHostRpc('reset_to_trial');
    }
    addLog('[License v3.0] Reset to Commercial Trial Edition (5 seats).');
  };

  const handleReplayGuardTest = async (scenario: 'replay' | 'downgrade_v2' | 'bad_hmac') => {
    const ts = new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: false });

    if (isCppWebView2Runtime()) {
      const nativeRes = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        blocked_reason?: string;
        cached_nonces?: number;
        blocked_replays?: number;
        blocked_invalid_hmac?: number;
      }>('simulate_replay_test', { scenario });
      if (nativeRes) {
        const status: SecurityAuditEvent['status'] =
          scenario === 'replay' ? 'REPLAY_DETECTED' : scenario === 'downgrade_v2' ? 'UNSUPPORTED_PROTOCOL_VERSION' : 'INVALID_HMAC';
        setSecurityAuditEvents(prev => [
          {
            id: `${Date.now()}-cpp`,
            timestamp: ts,
            status,
            sourceIp: '127.0.0.1',
            detail: nativeRes.blocked_reason || scenario,
          },
          ...prev.slice(0, 39),
        ]);
        setReplayStats(prev => ({
          cachedNonces: nativeRes.cached_nonces ?? prev.cachedNonces,
          blockedReplays: nativeRes.blocked_replays ?? prev.blockedReplays,
          blockedInvalidHmac: nativeRes.blocked_invalid_hmac ?? prev.blockedInvalidHmac,
          verifiedCount: scenario === 'replay' ? prev.verifiedCount + 1 : prev.verifiedCount,
        }));
        appendRemoteControlLog(`[${ts}] [C++ Native ReplayGuard] ${nativeRes.blocked_reason || scenario}`);
        triggerNotification(
          nativeRes.blocked_reason || (lang === 'en' ? 'ReplayGuard check completed.' : 'ReplayGuard 보안 검증이 완료되었습니다.'),
          nativeRes.ok ? 'success' : 'error'
        );
      }
      return;
    }

    const secret = hostAuthToken.trim() || `local-vector-${deviceHwid}`;

    if (scenario === 'replay') {
      const env = buildEnvelopeV3(JSON.stringify({ kind: 'power', cmd: 'alarm' }), secret, deviceHwid, '127.0.0.1');
      const first = replayGuardRef.current.verifyAndUnseal(env, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-1`,
        timestamp: ts,
        status: first.status,
        sourceIp: '127.0.0.1',
        detail: first.ok ? 'Packet #1 accepted (nonce stored in ReplayGuard cache)' : first.errorMessage,
      });
      const second = replayGuardRef.current.verifyAndUnseal(env, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-2`,
        timestamp: ts,
        status: second.status,
        sourceIp: '127.0.0.1',
        detail: second.errorMessage,
      });
      appendRemoteControlLog(`[${ts}] [ReplayGuard v3.0] ${second.errorMessage}`);
      triggerNotification(
        lang === 'en' ? 'Replay attack packet blocked as expected.' : '중복 Nonce 리플레이 공격 패킷이 정상 차단되었습니다.',
        'success'
      );
      return;
    }

    if (scenario === 'downgrade_v2') {
      const env = buildEnvelopeV3(JSON.stringify({ kind: 'power', cmd: 'alarm' }), secret, deviceHwid, '127.0.0.1');
      env.proto_ver = '2.9.2';
      const res = replayGuardRef.current.verifyAndUnseal(env, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-v2`,
        timestamp: ts,
        status: res.status,
        sourceIp: '127.0.0.1',
        detail: res.errorMessage,
      });
      appendRemoteControlLog(`[${ts}] [Protocol v3.0] ${res.errorMessage}`);
      triggerNotification(
        lang === 'en' ? 'Legacy v2.9.2 packet rejected strictly.' : '구버전 v2.9.2 다운그레이드 패킷이 엄격 거부되었습니다.',
        'success'
      );
      return;
    }

    const tampered = buildEnvelopeV3(JSON.stringify({ kind: 'power', cmd: 'shutdown' }), secret, deviceHwid, '127.0.0.1');
    tampered.hmac = `${tampered.hmac.slice(0, -1)}${tampered.hmac.endsWith('0') ? '1' : '0'}`;
    const resTamper = replayGuardRef.current.verifyAndUnseal(tampered, secret);
    recordSecurityAuditEvent({
      id: `${Date.now()}-hmac`,
      timestamp: ts,
      status: resTamper.status,
      sourceIp: '127.0.0.1',
      detail: resTamper.errorMessage,
    });
    appendRemoteControlLog(`[${ts}] [HMAC-SHA256] ${resTamper.errorMessage}`);
    triggerNotification(
      lang === 'en' ? 'Tampered HMAC packet rejected.' : '위변조된 HMAC 서명 패킷이 즉시 차단되었습니다.',
      'success'
    );
  };

  const handleExecuteHostCommand = (command: HostControlCommand): { ok: boolean; message: string } => {
    const ts = new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: false });

    if (command.kind !== 'poll' && !networkReceiveEnabled) {
      const msg = lang === 'en'
        ? 'Host TCP 9988 receiver is disabled (locked)'
        : '호스트 TCP 9988 원격 수신이 비활성화되어 거부됨';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: false, message: msg };
    }

    // Strict Commercial v3.0 HMAC + Anti-Replay Verification when envelope is provided
    if (command.envelope) {
      const secret = hostAuthToken.trim();
      if (!secret) {
        const msg = lang === 'en' ? 'Host site secret is not configured' : '호스트 보안 키가 설정되지 않았습니다';
        addLog(`[v3.0 ReplayGuard] ${msg}`);
        return { ok: false, message: msg };
      }
      const vr = replayGuardRef.current.verifyAndUnseal(command.envelope, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: ts,
        status: vr.status,
        sourceIp: command.envelope.target_ip || '127.0.0.1',
        detail: vr.ok ? `proto_ver=3.0 HMAC verified (${command.cmd || command.kind})` : vr.errorMessage,
      });
      if (!vr.ok) {
        addLog(`[v3.0 ReplayGuard] ${vr.errorMessage}`);
        return { ok: false, message: vr.errorMessage };
      }
    } else if (command.kind !== 'poll') {
      const tokenMatches =
        !hostAuthToken ||
        command.authToken === hostAuthToken ||
        (Boolean(masterRecoveryKey) && command.masterKey === masterRecoveryKey);
      if (!tokenMatches) {
        const msg = lang === 'en'
          ? 'HMAC / Auth token mismatch rejected by Host PC'
          : '보안 인증 토큰 불일치로 호스트 PC에서 거부됨';
        addLog(`[TCP 9988] ${msg}`);
        return { ok: false, message: msg };
      }
    }

    if (command.kind === 'poll') {
      return {
        ok: true,
        message: networkReceiveEnabled
          ? (lang === 'en' ? 'Host telemetry synced (9988 v3.0 ON)' : '호스트 텔레메트리 동기화 (9988 v3.0 ON)')
          : (lang === 'en' ? 'Host telemetry synced (9988 v3.0 OFF)' : '호스트 텔레메트리 동기화 (9988 v3.0 OFF)'),
      };
    }

    if (command.kind === 'profile') {
      const added = command.rulesAdded ?? 1;
      if (soundEnabled) soundEngine.play(soundTheme, 'actionSuccess');
      const msg = lang === 'en'
        ? `Remote profile synced (+${added} rules merged on Host PC)`
        : `원격 스케줄 프로필 수신 (+${added}개 규칙 호스트 PC 반영)`;
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    if (command.kind === 'clear') {
      if (soundEnabled) soundEngine.play(soundTheme, 'buttonClick');
      const msg = lang === 'en'
        ? 'Remote rules cleared on Host PC'
        : '호스트 PC 원격 스케줄 규칙 초기화 완료';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    // Immediate power command on Host PC
    const rawCmd = (command.cmd || 'alarm').toLowerCase();
    const mappedMode: PowerMode =
      rawCmd === 'reboot' || rawCmd === 'restart'
        ? 'restart'
        : rawCmd === 'sleep'
        ? 'sleep'
        : rawCmd === 'screenoff'
        ? 'screenoff'
        : rawCmd === 'logout'
        ? 'logout'
        : rawCmd === 'shutdown'
        ? 'shutdown'
        : 'alarm';

    if (rawCmd === 'lock') {
      setIsDesktopLocked(true);
      if (soundEnabled) soundEngine.play(soundTheme, 'warningTick');
      const msg = lang === 'en' ? 'Remote session lock executed on Host PC' : '호스트 PC 원격 화면 잠금 실행됨';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    setPowerMode(mappedMode);
    if (mappedMode === 'alarm') {
      if (soundEnabled) soundEngine.play(soundTheme, 'timerAlarm');
      const msg = lang === 'en' ? 'Remote emergency alarm sounded on Host PC' : '호스트 PC 원격 비상 알람 경보 울림';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    setTimerState('idle');
    if (soundEnabled) soundEngine.play(soundTheme, 'actionSuccess');
    const msg = lang === 'en'
      ? `Remote command [${mappedMode}] ACK received by Host PC`
      : `호스트 PC 원격 명령 [${getPowerModeKorean(mappedMode)}] 수신 및 실행 ACK`;
    addLog(`[TCP 9988] ${msg}`);
    return { ok: true, message: msg };
  };

  const hostControlBridge: HostControlBridge = {
    networkReceiveEnabled,
    hostAuthToken,
    masterRecoveryKey,
    licenseInfo,
    onExecuteHostCommand: handleExecuteHostCommand,
  };

  // Real-time System Telemetry from Backend API
  const [systemStatus, setSystemStatus] = useState<{
    cpu: number;
    memory: { total: number; free: number; used: number; pct: number };
    disk: { total: number; free: number; used: number; pct: number };
    network: { online: boolean; latency: number };
    battery?: {
      level: number;
      charging: boolean;
      statusText?: string;
    };
    uptime: number;
    platform: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let batteryManager: any = null;
    let serverConfirmsNoBattery = false;

    const syncBatteryState = (bm: any) => {
      if (cancelled || serverConfirmsNoBattery) return;
      const lvl = Math.round((bm.level ?? 1) * 100);
      const chg = Boolean(bm.charging);
      setSystemStatus(prev => {
        if (!prev) return null;
        return {
          ...prev,
          battery: {
            level: lvl,
            charging: chg,
            statusText: chg ? 'Charging' : 'Discharging'
          }
        };
      });
    };

    const onBatteryEvent = () => {
      if (batteryManager) syncBatteryState(batteryManager);
    };

    // Only use Chromium Battery API in non-native web previews (Win32 native uses GetSystemPowerStatus)
    if (!isCppWebView2Runtime() && typeof navigator !== 'undefined' && 'getBattery' in navigator) {
      (navigator as any).getBattery().then((bm: any) => {
        if (cancelled) return;
        batteryManager = bm;
        syncBatteryState(bm);
        bm.addEventListener('levelchange', onBatteryEvent);
        bm.addEventListener('chargingchange', onBatteryEvent);
      }).catch(() => {});
    }

    const fetchStatus = async () => {
      if (isCppWebView2Runtime()) {
        const res = await invokeCppHostRpc<{
          id: string;
          ok: boolean;
          cpu_pct?: number;
          mem_total?: number;
          mem_free?: number;
          mem_used?: number;
          mem_pct?: number;
          disk_total?: number;
          disk_free?: number;
          disk_used?: number;
          disk_pct?: number;
          network_online?: boolean;
          uptime_sec?: number;
          platform?: string;
          has_battery?: boolean;
          battery_level?: number;
          battery_charging?: boolean;
          battery_status?: string;
        }>('get_system_telemetry', {}, 2000);
        if (cancelled) return;
        if (res?.ok) {
          const hasBattery = Boolean(res.has_battery) && typeof res.battery_level === 'number' && res.battery_level >= 0;
          setSystemStatus({
            cpu: typeof res.cpu_pct === 'number' ? res.cpu_pct : 0,
            memory: {
              total: res.mem_total ?? 0,
              free: res.mem_free ?? 0,
              used: res.mem_used ?? 0,
              pct: res.mem_pct ?? 0,
            },
            disk: {
              total: res.disk_total ?? 0,
              free: res.disk_free ?? 0,
              used: res.disk_used ?? 0,
              pct: res.disk_pct ?? 0,
            },
            network: {
              online: Boolean(res.network_online),
              latency: 0,
            },
            battery: hasBattery
              ? {
                  level: res.battery_level!,
                  charging: Boolean(res.battery_charging),
                  statusText: res.battery_status || (res.battery_charging ? 'Charging' : 'Battery'),
                }
              : undefined,
            uptime: res.uptime_sec ?? 0,
            platform: res.platform || 'win32',
          });
        }
        return;
      }

      try {
        const res = await fetch('/api/system-status');
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          if (data.battery === null || data.powerSource === 'AC Power (No Battery)') {
            serverConfirmsNoBattery = true;
            setSystemStatus({ ...data, battery: undefined });
          } else if (data.battery) {
            serverConfirmsNoBattery = false;
            setSystemStatus(data);
          } else if (batteryManager) {
            setSystemStatus({
              ...data,
              battery: {
                level: Math.round((batteryManager.level ?? 1) * 100),
                charging: Boolean(batteryManager.charging),
                statusText: batteryManager.charging ? 'Charging' : 'Discharging'
              }
            });
          } else {
            setSystemStatus({ ...data, battery: undefined });
          }
        } else {
          setSystemStatus(null);
        }
      } catch {
        if (!cancelled) {
          setSystemStatus(null);
        }
      }
    };

    fetchStatus();
    const intervalId = setInterval(fetchStatus, 3000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
      if (batteryManager) {
        try {
          batteryManager.removeEventListener('levelchange', onBatteryEvent);
          batteryManager.removeEventListener('chargingchange', onBatteryEvent);
        } catch {}
      }
    };
  }, []);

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

  // Sidebar drag-scroll (grab to scroll) state & refs
  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSidebar = useRef<boolean>(false);
  const startDragY = useRef<number>(0);
  const startScrollTop = useRef<number>(0);
  const [isSidebarGrabbing, setIsSidebarGrabbing] = useState<boolean>(false);

  const handleSidebarMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!sidebarRef.current) return;
    isDraggingSidebar.current = true;
    setIsSidebarGrabbing(true);
    startDragY.current = e.pageY - sidebarRef.current.offsetTop;
    startScrollTop.current = sidebarRef.current.scrollTop;
  };

  const handleSidebarMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingSidebar.current || !sidebarRef.current) return;
    e.preventDefault();
    const y = e.pageY - sidebarRef.current.offsetTop;
    const walkY = (y - startDragY.current) * 1.5; // Scroll speed sensitivity multiplier
    sidebarRef.current.scrollTop = startScrollTop.current - walkY;
  };

  const handleSidebarMouseUpOrLeave = () => {
    isDraggingSidebar.current = false;
    setIsSidebarGrabbing(false);
  };

  // Theme configuration definitions
  const themeConfigs: Record<ThemeType, {
    bg: string;
    windowBg: string;
    titleBar: string;
    sidebarBg: string;
    mainAreaBg: string;
    border: string;
    text: string;
    subtext: string;
    accentBg: string;
    statusBarBg: string;
    itemHover: string;
    name: string;
    panelBg: string;
    panelBorder: string;
    inputContainerBg: string;
    inputBox: string;
    btnInactive: string;
    subPanelBg: string;
    presetBtn: string;
    favoritesBoxBg: string;
    logsPanelBg: string;
    logsInnerBg: string;
    logsLineHover: string;
  }> = {
    dark: {
      bg: 'bg-[#0a0d16] text-[#e1e4ed]',
      windowBg: 'bg-[#181a24] border-[#2d3142]',
      titleBar: 'bg-gradient-to-r from-[#11131a] to-[#1c202d] text-gray-100 border-[#2b2f3d]',
      sidebarBg: 'bg-[#0f111a] border-r border-[#262938]',
      mainAreaBg: 'bg-[#141620]',
      border: 'border-[#2a2d3d]',
      text: 'text-[#e1e4ed]',
      subtext: 'text-gray-400',
      accentBg: 'bg-blue-600 hover:bg-blue-500 text-white',
      statusBarBg: 'bg-[#0d0e15] border-t border-[#1e212f] text-gray-400',
      itemHover: 'hover:bg-[#202436]',
      name: '윈도우 11 Fluent 다크',
      panelBg: 'bg-[#1f2330]',
      panelBorder: 'border-[#2d3142]/80',
      inputContainerBg: 'bg-[#11131a] border-[#2d3142]',
      inputBox: 'bg-black/40 text-white border-gray-700',
      btnInactive: 'bg-[#1a1d29] hover:bg-[#252a3b] text-gray-300 border border-[#2d3142]/65',
      subPanelBg: 'bg-[#181a24] border-[#2d3142]',
      presetBtn: 'border-gray-800 hover:border-blue-500 bg-black/20 hover:text-blue-400 text-gray-300',
      favoritesBoxBg: 'border-gray-800/50 bg-black/15',
      logsPanelBg: 'border-gray-800 bg-[#1a1d29]',
      logsInnerBg: 'bg-black/30',
      logsLineHover: 'hover:bg-zinc-800'
    },
    gray: {
      bg: 'bg-[#1e293b] text-[#f8fafc]',
      windowBg: 'bg-[#334155] border-[#475569] shadow-2xl',
      titleBar: 'bg-gradient-to-r from-[#1e293b] to-[#334155] text-white border-b border-[#475569]',
      sidebarBg: 'bg-[#1e293b] border-r border-[#475569]',
      mainAreaBg: 'bg-[#334155]',
      border: 'border-[#475569]',
      text: 'text-[#f8fafc]',
      subtext: 'text-[#e2e8f0]',
      accentBg: 'bg-[#475569] hover:bg-[#64748b] text-white border border-[#475569]',
      statusBarBg: 'bg-[#1e293b] border-t border-[#475569] text-[#f1f5f9]',
      itemHover: 'hover:bg-[#475569]',
      name: '심플 그레이',
      panelBg: 'bg-[#1e293b]/80',
      panelBorder: 'border-[#475569]',
      inputContainerBg: 'bg-[#0f172a]/40 border-[#475569]',
      inputBox: 'bg-[#1e293b] text-[#f8fafc] border-[#475569]',
      btnInactive: 'bg-[#273142] hover:bg-[#344156] text-slate-100 border border-[#475569]',
      subPanelBg: 'bg-[#242f41] border-[#475569]',
      presetBtn: 'border-[#64748b] hover:border-blue-400 bg-black/30 hover:text-blue-300 text-slate-100 font-medium',
      favoritesBoxBg: 'border-[#475569] bg-black/20',
      logsPanelBg: 'border-[#475569] bg-[#242f41]',
      logsInnerBg: 'bg-[#1e293b]',
      logsLineHover: 'hover:bg-[#334155]'
    },
    white: {
      bg: 'bg-[#f8fafc] text-[#0f172a]',
      windowBg: 'bg-[#ffffff] border-[#cbd5e1] shadow-xl',
      titleBar: 'bg-gradient-to-r from-[#f1f5f9] to-[#e2e8f0] text-[#0f172a] border-b border-[#cbd5e1]',
      sidebarBg: 'bg-[#f1f5f9] border-r border-[#cbd5e1]',
      mainAreaBg: 'bg-[#ffffff]',
      border: 'border-[#cbd5e1]',
      text: 'text-[#0f172a]',
      subtext: 'text-[#475569]',
      accentBg: 'bg-blue-600 hover:bg-blue-700 text-white border border-blue-700',
      statusBarBg: 'bg-[#f1f5f9] border-t border-[#cbd5e1] text-[#334155]',
      itemHover: 'hover:bg-[#f1f5f9]',
      name: '클린 화이트',
      panelBg: 'bg-[#f8fafc]',
      panelBorder: 'border-[#cbd5e1]',
      inputContainerBg: 'bg-white border-[#cbd5e1]',
      inputBox: 'bg-[#ffffff] text-[#0f172a] border-[#cbd5e1] font-semibold',
      btnInactive: 'bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1e293b] border border-[#cbd5e1] font-medium',
      subPanelBg: 'bg-[#f8fafc] border-[#cbd5e1]',
      presetBtn: 'border-[#cbd5e1] hover:border-blue-600 bg-white hover:text-blue-600 text-[#334155] font-medium',
      favoritesBoxBg: 'border-[#cbd5e1] bg-white',
      logsPanelBg: 'border-[#cbd5e1] bg-white',
      logsInnerBg: 'bg-[#f8fafc]',
      logsLineHover: 'hover:bg-[#f1f5f9]'
    },
    beige: {
      bg: 'bg-[#f5f0e6] text-[#2c2217]',
      windowBg: 'bg-[#faf6ee] border-[#c8bcaa] shadow-xl',
      titleBar: 'bg-gradient-to-r from-[#ebe2d4] to-[#ded4c3] text-[#2c2217] border-b border-[#c8bcaa]',
      sidebarBg: 'bg-[#ebe2d4] border-r border-[#c8bcaa]',
      mainAreaBg: 'bg-[#faf6ee]',
      border: 'border-[#c8bcaa]',
      text: 'text-[#2c2217]',
      subtext: 'text-[#5c4d38]',
      accentBg: 'bg-[#6e5d47] hover:bg-[#584835] text-white border border-[#584835]',
      statusBarBg: 'bg-[#ebe2d4] border-t border-[#c8bcaa] text-[#3d3222]',
      itemHover: 'hover:bg-[#f5f0e6]',
      name: '아늑한 베이지',
      panelBg: 'bg-[#eee7da]',
      panelBorder: 'border-[#c8bcaa]',
      inputContainerBg: 'bg-white border-[#c8bcaa]',
      inputBox: 'bg-[#faf6ee] text-[#2c2217] border-[#c8bcaa] font-bold',
      btnInactive: 'bg-[#e8ded0] hover:bg-[#ded1c0] text-[#3d3222] border border-[#c8bcaa] font-semibold',
      subPanelBg: 'bg-[#f0e8dc] border-[#c8bcaa]',
      presetBtn: 'border-[#c8bcaa] hover:border-[#584835] bg-white hover:text-[#2c2217] text-[#3d3222] font-semibold',
      favoritesBoxBg: 'border-[#c8bcaa] bg-white',
      logsPanelBg: 'border-[#c8bcaa] bg-white',
      logsInnerBg: 'bg-[#faf6ee]',
      logsLineHover: 'hover:bg-[#eee7da]'
    }
  };

  const currentThemeConfig = themeConfigs[theme];
  const isLight = ['white', 'beige'].includes(theme);

  const t = {
    title: lang === 'ko' ? '시스템 탐색기' : 'System Explorer',
    allFolders: lang === 'ko' ? '모든 폴더' : 'All Folders',
    quickAccess: lang === 'ko' ? '빠른 바로 가기 (Quick Access)' : 'Quick Access',
    thisPc: lang === 'ko' ? '내 PC (This PC)' : 'This PC',
    folderTimerDesc: lang === 'ko' ? '프로그램 파일 지연 배치 및 로컬 권한 펄스 매니저' : 'Program File Delay Batch and Local Permission Pulse Manager',
    powerActionMode: lang === 'ko' ? '전원 액션 모드 지정' : 'Power Action Mode Selection',
    alwaysOnTop: lang === 'ko' ? '항상 위에 핀' : 'Always on Top Pin',
    themeRotary: lang === 'ko' ? '테마 순환' : 'Cycle Theme',
    alarmSound: lang === 'ko' ? 'alarm 켬' : 'Alarm sound',
    alarmOn: lang === 'ko' ? 'alarm 켬' : 'Alarm On',
    alarmOff: lang === 'ko' ? 'alarm 끔' : 'Alarm Off',
    logBurn: lang === 'ko' ? '로그 소각' : 'Clear Logs',
    searchPlaceholder: lang === 'ko' ? '전원 검색...' : 'Search power...',
    parentDirectory: lang === 'ko' ? '상위 디렉터리 (시간 제어기)' : 'Up directly (Time Controller)',
    networkStatusOnline: lang === 'ko' ? '네트워크 상태 : 온라인' : 'Network Status: Online',
    networkDesc: lang === 'ko' ? '전원 제어 감시 데몬이 가동 중입니다. 타이머가 만기되면 지정한 전원 제어 동작이 안전하게 실행됩니다.' : 'The power monitor daemon is running. When the scheduled countdown expires, the selected power action executes safely.',
    timerStateStatus: {
      running: lang === 'ko' ? '카운트다운 중' : 'Running',
      paused: lang === 'ko' ? '중지됨' : 'Paused',
      idle: lang === 'ko' ? '대기중' : 'Idle'
    },
    hours: lang === 'ko' ? '시' : 'Hr',
    mins: lang === 'ko' ? '분' : 'Min',
    secs: lang === 'ko' ? '초' : 'Sec',
    scheduledTimePrefix: lang === 'ko' ? '예정 시간:' : 'Scheduled Time:',
    warningTimesConfig: lang === 'ko' ? '사전 알림 주기 및 사운드 구성' : 'Notification & Sound Settings',
    warningTimesDesc: lang === 'ko' ? '예상 만기 직전 지정된 대기 시점에 경고 비프음이 연주되어 원격/수면 중 사전 피드백을 전달합니다.' : 'A warning beep plays at specified countdown markings before completion providing helpful feedback.',
    warningTimerUnit: lang === 'ko' ? '10초 전 매초 비프' : 'Beep every second 10s before',
    quickPresetsTitle: lang === 'ko' ? '원클릭 신속 배치 사전설정 (퀵 슬롯)' : 'One-Click Fast Presets (Quick Slots)',
    quickPresetsDesc: lang === 'ko' ? '미리 지정된 타이머 값을 클릭하여 즉각적으로 전원 제어 예약을 가동합니다.' : 'Click any preset below to instantly trigger the power control timer.',
    widgetOpacityTitle: lang === 'ko' ? '위젯 투명도 조절' : 'Widget Opacity Control',
    widgetExitTitle: lang === 'ko' ? '위젯 종료 (상세 탐색기 복원)' : 'Exit Widget (Restore Standard Explorer)',
    startTimerBtn: lang === 'ko' ? '지연 전원 제어 감시 타이머 예약 가동' : 'Start Delay Power Monitor Countdown',
    pauseTimerBtn: lang === 'ko' ? '일시 정지' : 'Pause',
    resumeTimerBtn: lang === 'ko' ? '다시 시작' : 'Resume',
    resetTimerBtn: lang === 'ko' ? '로그 세션 리셋 익스펜드' : 'Reset Timer Session',
    systemErrorPrefix: lang === 'ko' ? '경고: 대기 시간은 최소 1초 이상이어야 시작 가능합니다.' : 'Warning: Remaining duration must be at least 1 second to start.',
    logsNoticeSaved: lang === 'ko' ? '시스템 로그를 텍스트 파일(.txt)로 다운로드 완료했습니다.' : 'Successfully downloaded system logs to text file (.txt).',
    logsNoticeNoLogs: lang === 'ko' ? '다운로드할 로그가 없습니다.' : 'No logs to download.',
    logsTabTitleFile: lang === 'ko' ? '파일(F)' : 'File(F)',
    logsTabTitleEdit: lang === 'ko' ? '편집(E)' : 'Edit(E)',
    logsTabTitleFormat: lang === 'ko' ? '서식(O)' : 'Format(O)',
    logsTabTitleDownloadBtn: lang === 'ko' ? '텍스트 파일로 저장' : 'Save as .txt File',
    logsTabTitleClearBtn: lang === 'ko' ? '로그 완전 비우기' : 'Clear All Logs',
    logsEmpty: lang === 'ko' ? '기록된 시스템 트랙이 존재하지 않습니다.' : 'No system logs recorded.',
    localDiskC: lang === 'ko' ? '로컬 디스크 (C:)' : 'Local Disk (C:)',
    diskUsagePct: systemStatus
      ? (lang === 'ko' ? `${systemStatus.disk.pct}% 사용 중` : `${systemStatus.disk.pct}% in use`)
      : (lang === 'ko' ? '측정 중' : 'Measuring'),
  };

  const applyThemeStyles = (newTheme: ThemeType) => {
    document.body.className = ''; // Reset classes
    if (newTheme === 'dark') {
      document.body.style.backgroundColor = '#0a0d16';
      document.body.classList.add('dark-mode');
    } else if (newTheme === 'gray') {
      document.body.style.backgroundColor = '#1e293b';
    } else if (newTheme === 'white') {
      document.body.style.backgroundColor = '#f8fafc';
    } else if (newTheme === 'beige') {
      document.body.style.backgroundColor = '#eee6d8';
    }
  };

  const handleThemeChange = (newTheme: ThemeType) => {
    setTheme(newTheme);
    localStorage.setItem('power_theme', newTheme);
    applyThemeStyles(newTheme);
    const themeName = lang === 'en' 
      ? (newTheme === 'dark' ? 'Windows 11 Fluent Dark' : newTheme === 'gray' ? 'Simple Gray' : newTheme === 'white' ? 'Clean White' : 'Cozy Beige')
      : themeConfigs[newTheme].name;
    addLog(lang === 'en' ? `Theme modified: [${themeName}]` : `테마 변경 완료: [${themeName}]`);
  };

  // Sync real-time clock
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const optionsStr = now.toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' });
      const timeStr = now.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setCurrentTimeText(`${optionsStr} ${timeStr}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [lang]);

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

  // Hourly Chime Feature (정각 알림 기능)
  const lastChimedHourRef = useRef<number>(-1);
  useEffect(() => {
    const checkChime = () => {
      const now = new Date();
      const mins = now.getMinutes();
      const secs = now.getSeconds();
      const curHour = now.getHours();

      if (hourlyChime && mins === 0 && secs === 0 && lastChimedHourRef.current !== curHour) {
        lastChimedHourRef.current = curHour;
        if (soundEnabled) {
          playTestSound(soundTheme);
        }
        const hourStr = curHour.toString().padStart(2, '0') + ':00';
        const msg = lang === 'en'
          ? `[Hourly Chime] It is now ${hourStr}`
          : `[정각 알림] 현재 시각: ${hourStr} 입니다.`;
        addLog(msg);
        triggerNotification(msg, 'info');
      }
    };
    const interval = setInterval(checkChime, 1000);
    return () => clearInterval(interval);
  }, [hourlyChime, soundEnabled, soundTheme, lang]);

  // Startup Today's Scheduled Tasks Alert Feature (부팅/시작 시 오늘 예약 작업 알림)
  useEffect(() => {
    if (!startupTasksAlert) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const today = new Date();
        const todayDayOfWeek = today.getDay(); // 0: Sun, 1: Mon, ...
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const dd = String(today.getDate()).padStart(2, '0');
        const todayDateStr = `${yyyy}-${mm}-${dd}`;
        const dayNamesKo = ['일', '월', '화', '수', '목', '금', '토'];
        const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const todays: any[] = [];

        const stored = localStorage.getItem('system_power_scheduler_rules_v2');
        if (stored) {
          const parsedRules = JSON.parse(stored);
          if (Array.isArray(parsedRules)) {
            parsedRules.forEach((r: any) => {
              if (!r.isActive) return;
              if (
                r.type === 'daily' ||
                (r.type === 'weekly' && Array.isArray(r.days) && r.days.includes(todayDayOfWeek)) ||
                (r.type === 'once' && r.date === todayDateStr) ||
                r.type === 'interval'
              ) {
                todays.push(r);
              }
            });
          }
        }

        if (isCppWebView2Runtime()) {
          const resp = await invokeCppHostRpc<{ ok: boolean; rules?: Array<Record<string, unknown>> }>('get_rules');
          if (resp?.ok && Array.isArray(resp.rules)) {
            resp.rules.forEach(r => {
              if (r.enabled === false) return;
              const daysCsv = String(r.days_csv || '0,1,2,3,4,5,6').split(',').map(s => s.trim());
              if (daysCsv.includes(String(todayDayOfWeek))) {
                todays.push({
                  id: String(r.id || ''),
                  label: String(r.name || r.rule_name || 'Scheduled Rule'),
                  type: 'daily',
                  mode: r.cmd === 'reboot' ? 'restart' : String(r.cmd || 'shutdown'),
                  time: String(r.time || '18:00'),
                  isActive: true,
                });
              }
            });
          }
        } else if (todays.length === 0) {
          const desktopStored = localStorage.getItem('power_desktop_schedule_rules');
          if (desktopStored) {
            const parsed = JSON.parse(desktopStored);
            if (Array.isArray(parsed)) {
              parsed.forEach((r: any) => {
                if (!r.enabled) return;
                const days: string[] = Array.isArray(r.days) ? r.days : [];
                if (
                  days.includes('매일') ||
                  days.includes('Daily') ||
                  days.includes(dayNamesKo[todayDayOfWeek]) ||
                  days.includes(dayNamesEn[todayDayOfWeek])
                ) {
                  todays.push({
                    id: r.id,
                    label: r.name,
                    type: 'daily',
                    mode: r.mode,
                    time: r.time,
                    isActive: true,
                  });
                }
              });
            }
          }
        }

        if (!cancelled && todays.length > 0) {
          setTodayTasks(todays);
          setTodayTasksModalOpen(true);
          addLog(
            lang === 'en'
              ? `Startup check: Found ${todays.length} active scheduled power task(s) for today.`
              : `시작 작업 점검: 오늘 실행 예정인 전원 제어 예약 작업이 ${todays.length}건 발견되었습니다.`
          );
        }
      } catch (e) {
        console.error(e);
      }
    }, 2000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [startupTasksAlert, lang]);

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

  // Low battery monitor on active timer (persistent toast when battery <= 15%)
  useEffect(() => {
    if (!lowBatteryAlert) {
      setLowBatteryToast(null);
      return;
    }

    const isTimerActive = timerState === 'running' || desktopTimerActive;
    const battery = systemStatus?.battery;

    if (isTimerActive && battery && battery.level <= 15 && !battery.charging) {
      if (!lowBatteryDismissed) {
        setLowBatteryToast({ level: battery.level, charging: battery.charging });
      }
      if (lastWarnedLowBatteryLevelRef.current !== battery.level) {
        lastWarnedLowBatteryLevelRef.current = battery.level;
        if (soundEnabled) {
          soundEngine.play(soundTheme, 'warningTick');
        }
        const warnMsg = lang === 'en'
          ? `[Battery Warning] Battery is critically low (${battery.level}%) during active timer! Connect AC power.`
          : `[배터리 경고] 타이머 실행 중 배터리가 15% 이하(${battery.level}%)입니다! 충전기를 연결해 주세요.`;
        addLog(warnMsg);
      }
    } else {
      // If charging or level > 15 or timer not running, clear toast and reset dismissed state
      if (lowBatteryToast) {
        if (battery?.charging) {
          const resolvedMsg = lang === 'en'
            ? `[AC Power Connected] Battery is now charging (${battery.level}%). Scheduled timer is safe.`
            : `[전원 어댑터 연결됨] 배터리 충전이 시작되었습니다 (${battery.level}%). 전원 타이머가 안전하게 유지됩니다.`;
          addLog(resolvedMsg);
          triggerNotification(resolvedMsg, 'success');
        }
        setLowBatteryToast(null);
      }
      setLowBatteryDismissed(false);
      lastWarnedLowBatteryLevelRef.current = -1;
    }
  }, [lowBatteryAlert, timerState, desktopTimerActive, systemStatus?.battery, lowBatteryDismissed, soundEnabled, soundTheme, lang]);

  // System Idle Detection & Auto-Lock Session while Timer is Running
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
    const triggerWebAutoLock = () => {
      setIsDesktopLocked(true);
      if (isCppWebView2Runtime()) {
        postCppHostRpc('lock_workstation');
      }
      if (soundEnabled) {
        soundEngine.play(soundTheme, 'warningTick');
      }
      if (lang === 'en') {
        addLog(`[Auto-Lock] Desktop session automatically locked due to system idle (${idleLockMinutes}m) while timer is running.`);
      } else {
        addLog(`[자동 화면 잠금] 타이머 가동 중 유휴 상태(${idleLockMinutes}분)가 감지되어 데스크톱 세션을 안전하게 잠갔습니다.`);
      }
    };

    const idleInterval = setInterval(() => {
      if (!idleLockEnabled || timerState !== 'running' || isDesktopLocked) return;
      const threshold = idleLockMinutes * 60 * 1000;
      if (isCppWebView2Runtime()) {
        if (idlePollInFlight) return;
        idlePollInFlight = true;
        invokeCppHostRpc<{ id: string; ok: boolean; idle_ms?: number }>('get_system_idle_ms', {}, 800)
          .then(resp => {
            const nativeIdleMs = typeof resp?.idle_ms === 'number' ? resp.idle_ms : null;
            const elapsed = nativeIdleMs !== null ? nativeIdleMs : Date.now() - lastUserActivityRef.current;
            if (elapsed >= threshold) {
              triggerWebAutoLock();
            }
          })
          .catch(() => {
            if (Date.now() - lastUserActivityRef.current >= threshold) {
              triggerWebAutoLock();
            }
          })
          .finally(() => {
            idlePollInFlight = false;
          });
        return;
      }
      const elapsed = Date.now() - lastUserActivityRef.current;
      if (elapsed >= threshold) {
        triggerWebAutoLock();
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
  }, [idleLockEnabled, idleLockMinutes, timerState, isDesktopLocked, soundEnabled, soundTheme, lang]);

  // Keydown listener for unlocking desktop screen
  useEffect(() => {
    if (!isDesktopLocked) return;
    const handleUnlockKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        setIsDesktopLocked(false);
        lastUserActivityRef.current = Date.now();
        if (soundEnabled) {
          soundEngine.play(soundTheme, 'actionSuccess');
        }
        if (lang === 'en') {
          addLog('[Session Unlocked] Desktop session unlocked via keyboard.');
        } else {
          addLog('[세션 잠금 해제] 키보드 입력으로 화면 잠금이 정상 해제되었습니다.');
        }
      }
    };
    window.addEventListener('keydown', handleUnlockKey);
    return () => window.removeEventListener('keydown', handleUnlockKey);
  }, [isDesktopLocked, soundEnabled, soundTheme, lang]);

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

  const playTestSound = (theme: SoundTheme) => {
    soundEngine.play(theme, 'preview');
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

  const playActionSuccess = () => {
    soundEngine.play(soundTheme, 'actionSuccess');
  };

  const playTimerAlarmSound = () => {
    soundEngine.play(soundTheme, 'timerAlarm');
  };

  const getPowerModeKorean = (m: PowerMode) => {
    if (lang === 'en') {
      switch (m) {
        case 'shutdown': return 'System Shutdown';
        case 'restart': return 'System Restart';
        case 'sleep': return 'Enter Sleep Mode';
        case 'screenoff': return 'Turn Off Monitor';
        case 'logout': return 'Account Log Out';
        case 'alarm': return 'Trigger Sound Alarm';
      }
    }
    switch (m) {
      case 'shutdown': return '시스템 종료';
      case 'restart': return '시스템 재시작';
      case 'sleep': return '절전 대기 진입';
      case 'screenoff': return '모니터 화면 끄기';
      case 'logout': return '계정 로그아웃';
      case 'alarm': return '예약 사운드 알람';
    }
  };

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
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_always_on_top', { enabled: updated });
    }
    if (lang === 'en') {
      addLog(updated ? 'Compact floating widget mode activated.' : 'Explorer desktop view restored.');
    } else {
      addLog(updated ? '컴팩트 플로팅 위젯 모드 활성화.' : '탐색기 데스크톱 뷰 복구.');
    }
  };

  const toggleSoundEnabled = () => {
    const updated = !soundEnabled;
    setSoundEnabled(updated);
    try {
      localStorage.setItem('power_sound_enabled', String(updated));
    } catch {}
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

  const handleMainOpacityChange = (val: number) => {
    setMainOpacity(val);
    try {
      localStorage.setItem('power_main_opacity', String(val));
    } catch {}
  };

  const handleFontChange = (val: string) => {
    setSelectedFont(val);
    try {
      localStorage.setItem('power_selected_font', val);
    } catch {}
    
    let fontNameEn = '';
    let fontNameKo = '';
    switch(val) {
      case 'font-sans': fontNameEn = 'Inter (Sans)'; fontNameKo = 'Inter (산세리프)'; break;
      case 'font-display': fontNameEn = 'Space Grotesk'; fontNameKo = 'Space Grotesk (디스플레이)'; break;
      case 'font-mono': fontNameEn = 'JetBrains Mono'; fontNameKo = 'JetBrains Mono (고정폭)'; break;
      case 'font-serif': fontNameEn = 'Myeongjo (Serif)'; fontNameKo = '나눔명조 (세리프)'; break;
      case 'font-segoe': fontNameEn = 'Segoe UI (Windows)'; fontNameKo = 'Segoe UI (윈도우 기본)'; break;
      case 'font-malgun': fontNameEn = 'Malgun Gothic (Windows)'; fontNameKo = '맑은 고딕 (윈도우 기본)'; break;
      case 'font-dotum': fontNameEn = 'Dotum (Windows)'; fontNameKo = '돋움 (윈도우 기본)'; break;
      case 'font-gulim': fontNameEn = 'Gulim (Windows)'; fontNameKo = '굴림 (윈도우 기본)'; break;
      case 'font-batang': fontNameEn = 'Batang (Windows)'; fontNameKo = '바탕 (윈도우 기본)'; break;
      case 'font-gungsuh': fontNameEn = 'Gungsuh (Windows)'; fontNameKo = '궁서 (윈도우 기본)'; break;
      case 'font-consolas': fontNameEn = 'Consolas (Windows Mono)'; fontNameKo = 'Consolas (윈도우 코딩용)'; break;
      case 'font-arial': fontNameEn = 'Arial'; fontNameKo = 'Arial (영문 표준)'; break;
      case 'font-tahoma': fontNameEn = 'Tahoma'; fontNameKo = 'Tahoma (윈도우)'; break;
      case 'font-calibri': fontNameEn = 'Calibri'; fontNameKo = 'Calibri (윈도우)'; break;
    }
    
    if (lang === 'en') {
      addLog(`Font changed to ${fontNameEn}.`);
    } else {
      addLog(`폰트가 ${fontNameKo}로 변경되었습니다.`);
    }
  };

  const formatTimeStr = (totalSecs: number) => {
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const s = totalSecs % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const formatKoreanTime = (totalSecs: number) => {
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const s = totalSecs % 60;
    
    const elements = [];
    if (lang === 'en') {
      if (h > 0) elements.push(`${h}h`);
      if (m > 0) elements.push(`${m}m`);
      if (s > 0 || elements.length === 0) elements.push(`${s}s`);
    } else {
      if (h > 0) elements.push(`${h}시간`);
      if (m > 0) elements.push(`${m}분`);
      if (s > 0 || elements.length === 0) elements.push(`${s}초`);
    }
    return elements.join(' ');
  };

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

  // SVG progressive dash
  const getStrokeDashOffset = () => {
    const strokeWidth = 8;
    const radius = 80;
    const circumference = 2 * Math.PI * radius;
    const percentage = secondsRemaining / (totalSeconds || 1);
    return circumference - (percentage * circumference);
  };

  // Browser-styled Back/Forward Nav Stack
  const navigateToFolder = (folder: ExplorerFolder) => {
    if (folder === activeFolder) return;
    
    const newHistory = historyStack.slice(0, historyIndex + 1);
    const updatedHistory = [...newHistory, folder];
    setHistoryStack(updatedHistory);
    setHistoryIndex(updatedHistory.length - 1);
    setActiveFolder(folder);
    if (lang === 'en') {
      addLog(`Path changed: [My PC > Power Controller > ${getFolderLabel(folder)}]`);
    } else {
      addLog(`경로 이동: [내 PC > 전원제어기 > ${getFolderLabel(folder)}]`);
    }
  };

  const handleGoBack = () => {
    if (historyIndex > 0) {
      const idx = historyIndex - 1;
      setHistoryIndex(idx);
      setActiveFolder(historyStack[idx]);
    }
  };

  const handleGoForward = () => {
    if (historyIndex < historyStack.length - 1) {
      const idx = historyIndex + 1;
      setHistoryIndex(idx);
      setActiveFolder(historyStack[idx]);
    }
  };

  const handleGoUp = () => {
    // Navigates to the first tab (Timer) as parent directory
    navigateToFolder('timer');
  };

  const getFolderLabel = (f: ExplorerFolder) => {
    if (lang === 'en') {
      switch (f) {
        case 'timer': return 'Time_Controller.exe';
        case 'scheduler': return 'Task_Scheduler.msc';
        case 'network': return 'Network_Lab_50.exe';
        case 'packager': return 'Single_File_Packager.lnk';
        case 'command': return 'Terminal_CLI_Command.cmd';
        case 'favorites': return 'Favorites_Folder';
        case 'logs': return 'notepad_logs.txt';
      }
    }
    switch (f) {
      case 'timer': return '시간_제어기.exe';
      case 'scheduler': return '작업_스케줄러.msc';
      case 'network': return '원격_50대_관제.exe';
      case 'packager': return '단일_파일_패키저.lnk';
      case 'command': return '터미널_CLI_명령.cmd';
      case 'favorites': return '즐겨찾기_폴더';
      case 'logs': return 'notepad_logs.txt';
    }
  };

  const getSidebarItemLabel = (f: ExplorerFolder) => {
    if (lang === 'en') {
      switch (f) {
        case 'timer': return 'Time Controller.exe';
        case 'scheduler': return 'Task Scheduler.msc';
        case 'network': return 'Lab Fleet 50.exe';
        case 'packager': return 'EXE Portable Builder';
        case 'command': return 'Terminal CLI Console';
        case 'favorites': return 'Favorites Vault';
        case 'logs': return 'notepad_logs.txt';
      }
    } else {
      switch (f) {
        case 'timer': return '시간 제어기.exe';
        case 'scheduler': return '작업 스케줄러.msc';
        case 'network': return '50대 원격 관제.exe';
        case 'packager': return 'EXE 단일 파일 빌더';
        case 'command': return '터미널 CLI 명령창';
        case 'favorites': return '즐겨찾기 보관함';
        case 'logs': return 'notepad_logs.txt';
      }
    }
  };

  // Sidebar tree folder lists
  const sidebarItems: { id: ExplorerFolder; label: string; icon: any; isLink?: boolean }[] = [
    { id: 'timer', label: getSidebarItemLabel('timer'), icon: Cpu },
    { id: 'scheduler', label: getSidebarItemLabel('scheduler'), icon: Clock },
    { id: 'network', label: getSidebarItemLabel('network'), icon: Network },
    { id: 'packager', label: getSidebarItemLabel('packager'), icon: Monitor },
    { id: 'command', label: getSidebarItemLabel('command'), icon: Terminal },
    { id: 'favorites', label: getSidebarItemLabel('favorites'), icon: Star },
    { id: 'logs', label: getSidebarItemLabel('logs'), icon: FileText }
  ];

  // Helper filter for file search
  const filteredSidebarItems = sidebarItems.filter(item => 
    item.label.toLowerCase().includes(searchQuery.toLowerCase())
  );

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
        <AnimatePresence>
          {isLicenseOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="w-full max-w-[540px] rounded-lg border border-gray-700 bg-gray-900 shadow-2xl p-5 flex flex-col max-h-[90vh] text-slate-100"
              >
                <div className="flex items-center justify-between pb-3 border-b border-gray-800">
                  <span className="text-sm font-bold flex items-center gap-1.5 text-white">
                    {licenseModalLang === 'en' ? 'License & Terms Agreement Notice' : '사용권 계약 및 오픈소스 라이선스 약관 고지'}
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center bg-gray-800 rounded p-0.5 border border-gray-700 text-xs">
                      <button
                        onClick={() => setLicenseModalLang('ko')}
                        className={`px-2 py-0.5 rounded cursor-pointer ${licenseModalLang === 'ko' ? 'bg-blue-600 text-white font-bold' : 'text-gray-400 hover:text-white'}`}
                      >
                        한국어 (KO)
                      </button>
                      <button
                        onClick={() => setLicenseModalLang('en')}
                        className={`px-2 py-0.5 rounded cursor-pointer ${licenseModalLang === 'en' ? 'bg-blue-600 text-white font-bold' : 'text-gray-400 hover:text-white'}`}
                      >
                        English (EN)
                      </button>
                    </div>
                    <button
                      onClick={() => setIsLicenseOpen(false)}
                      className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto my-4 p-3 rounded font-mono text-[12.5px] select-text leading-relaxed whitespace-pre-wrap bg-gray-950 text-gray-300 border border-gray-800 max-h-[60vh]">
                  {licenseModalLang === 'en' ? (
                    `[End User License Agreement & Open Source Notice]

Before installing and using this software (PowerController), please review and agree to the license terms and open-source software component disclosures below.

--------------------------------------------------
1. Software Standard License (MIT License)
--------------------------------------------------
Copyright (c) 2026 AhBiYout

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

--------------------------------------------------
2. Open Source Libraries & Native Engine Disclosures
--------------------------------------------------
PowerController v3.0 incorporates C++20 native modules and runtime components:
■ C++20 Win32 Host & WebView2 Runtime (Microsoft Edge WebView2)
■ NetV3Transport (Winsock2 TCP 9988, UDP 9985/9986 signed beacon & WOL)
■ CryptoV3 (SHA-256, HMAC-SHA256 digital signature, ReplayGuard nonce cache)
■ Hardware Telemetry Suite (Win32 GetSystemPowerStatus, PDH/GetSystemTimes, Win32 Run registry)
■ Win32 System Tray Notification & Self-Updater`
                  ) : (
                    `[사용권 계약 및 오픈소스 라이선스 약관 고지]

본 프로그램(PowerController)을 설치하여 사용하기 전, 아래의 사용권 및 사용된 오픈소스 소프트웨어 구성 정보를 확인하고 동의해주시기 바랍니다.

--------------------------------------------------
1. 프로그램 표준 라이선스 (MIT License)
--------------------------------------------------
Copyright (c) 2026 AhBiYout

이 소프트웨어의 복제본과 관련된 문서 파일(이하 "소프트웨어")을 획득하는 모든 사람에게 소프트웨어를 제한 없이 사용할 수 있는 권한을 부여합니다. 여기에는 소프트웨어의 사본을 사용, 복제, 수정, 병합, 게시, 배포, 서브라이선스 부여 및/또는 판매할 수 있는 권한이 포함되며, 이를 위해 다음 조건을 충족해야 합니다:

상기 저작권 고시와 본 허용 고시가 소프트웨어의 모든 복제본 또는 상당 부분에 포함되어야 합니다.

소프트웨어는 "있는 그대로" 제공되며, 상품성, 특정 목적에의 적합성 및 비침해에 대한 보증을 포함하되 이에 국한되지 않고 명시적이거나 묵시적인 어떠한 보증도 제공하지 않습니다.

--------------------------------------------------
2. 사용된 네이티브 엔진 및 런타임 구성
--------------------------------------------------
■ C++20 순수 네이티브 Win32 + Microsoft Edge WebView2 엔진:
  - Win32WebView2Host: 상용 데스크톱 창, 시스템 트레이 상주, 자동 실행 레지스트리 연동
  - NetV3Transport: Winsock2 기반 TCP 9988 원격 제어 및 UDP 9986 비콘·WOL 전송
  - CryptoV3 & ReplayGuard: HMAC-SHA256 무결성 검증 및 Nonce 재전송 방어
  - Hardware Telemetry: Windows API 기반 CPU·메모리·디스크·배터리 실시간 계측`
                  )}
                </div>
                <div className="pt-3 border-t border-gray-800 flex justify-end">
                  <button
                    onClick={() => setIsLicenseOpen(false)}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    {licenseModalLang === 'ko' ? '확인 (닫기)' : 'Close'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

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
        <AnimatePresence>
          {lowBatteryToast && (
            <motion.div
              initial={{ opacity: 0, y: 50, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              className="fixed bottom-6 right-6 z-[10000] max-w-md w-full backdrop-blur-md bg-gradient-to-br from-rose-950/95 via-[#18181b]/95 to-amber-950/95 border-2 border-rose-500/80 rounded-2xl p-4 shadow-[0_10px_40px_rgba(244,63,94,0.4)] flex flex-col gap-2.5 text-white"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 animate-pulse shrink-0">
                    <BatteryLow className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[13.5px] text-rose-200">
                        {lang === 'en' ? 'Critical Low Battery Alert' : '배터리 부족 긴급 지속 경고'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white font-mono font-bold text-xs animate-bounce shadow">
                        {lowBatteryToast.level}%
                      </span>
                    </div>
                    <span className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping inline-block"></span>
                      {lang === 'en' ? 'Power Timer is currently running' : '전원 제어 카운트다운 타이머 가동 중'}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setLowBatteryDismissed(true)}
                  className="p-1 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                  title={lang === 'en' ? 'Dismiss' : '닫기'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[12px] text-gray-200 leading-relaxed pl-1">
                {lang === 'en'
                  ? `Battery level dropped below 15% (${lowBatteryToast.level}%). Please plug in AC power to prevent unexpected shutdown before your scheduled power timer completes.`
                  : `타이머가 가동 중인 상태에서 배터리가 15% 이하(${lowBatteryToast.level}%)로 떨어졌습니다. 예약된 전원 제어 작업이 중단 없이 안전하게 완료될 수 있도록 전원 어댑터(충전기)를 즉시 연결해 주세요.`}
              </p>
              <div className="flex items-center justify-between pt-1 border-t border-rose-500/20">
                <span className="text-[10.5px] text-rose-300/80">
                  {lang === 'en' ? 'Persistent warning until plugged in' : '전원 연결 또는 닫기 시까지 유지됨'}
                </span>
                <button
                  onClick={() => setLowBatteryDismissed(true)}
                  className="px-3 py-1 bg-white/10 hover:bg-white/20 border border-white/20 text-gray-200 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  {lang === 'en' ? 'Dismiss' : '확인 (닫기)'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div id="explorer-main-container" className={`min-h-screen p-3 md:p-6 flex flex-col items-center justify-center gap-5 transition-colors duration-300 ${currentThemeConfig.bg} ${selectedFont}`}>
      
      {/* Top Banner to switch to Desktop Native View */}
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700/80 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 shadow-lg text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 font-bold rounded whitespace-nowrap shrink-0">
            {lang === 'en' ? 'Web Dashboard View' : '웹 대시보드 뷰'}
          </span>
          <span className="text-slate-400 hidden sm:inline truncate">
            {lang === 'en'
              ? 'Switch back to the Windows Desktop App (C++20 + WebView2) view.'
              : 'Windows 데스크톱 앱(C++20 + WebView2) 화면으로 전환할 수 있습니다.'}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center bg-slate-800 border border-slate-700 rounded-md p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => handleLangChange('ko')}
              className={`px-2 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
                lang === 'ko' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              KO
            </button>
            <button
              type="button"
              onClick={() => handleLangChange('en')}
              className={`px-2 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
                lang === 'en' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={handleResetLangAuto}
              title={
                lang === 'en'
                  ? 'Reset to browser auto-detected language'
                  : '브라우저 자동 감지 언어로 복원'
              }
              className="px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap border-l border-slate-700 ml-0.5 pl-1.5"
            >
              {langSource === 'auto'
                ? (lang === 'en' ? 'Auto' : '자동')
                : (lang === 'en' ? 'Manual' : '수동')}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setIsCommercialLicenseOpen(true)}
            className="px-2.5 py-1.5 bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 font-mono"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-400" />
            <span>
              v3.0 · {licenseInfo.tier} ({licenseInfo.maxSeats === 0 ? '∞' : licenseInfo.maxSeats})
            </span>
          </button>
          <button
            onClick={() => setViewMode('desktop')}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg shadow transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Desktop App View' : '데스크톱 앱 화면으로 전환'}</span>
          </button>
        </div>
      </div>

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
            {/* GitHub Releases Real-time Live Update Notification */}
            <GitHubUpdateBanner
              lang={lang}
              appRole={lockedNativeRole || (activeFolder === 'network' ? 'scheduler' : 'client')}
            />

          {/* 1. App Window Title Bar */}
          <div className={`p-2.5 px-4 flex items-center justify-between border-b select-none ${currentThemeConfig.titleBar}`}>
            <div className="flex items-center gap-2.5">
              <PowerControllerLogo
                role={lockedNativeRole || (activeFolder === 'network' ? 'scheduler' : 'client')}
                className="w-6 h-6 shrink-0"
              />
              <span className="text-[13.5px] font-bold tracking-tight">
                {lang === 'en' ? 'Power Control Center' : '전원 종료/재시작 타이머'}
              </span>
              <span className="text-[12px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 font-mono font-semibold border border-blue-500/30">
                v{APP_VERSION}
              </span>
            </div>
            {/* Header Action Controls & Window System Buttons */}
            <div className="flex items-center gap-2">
              {/* Dedicated Mute All Toggle Button */}
              <button
                onClick={handleToggleMuteAll}
                className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm border ${
                  soundVolume === 0
                    ? 'bg-rose-500/25 text-rose-300 border-rose-500/50 hover:bg-rose-500/35 animate-pulse'
                    : 'bg-black/20 hover:bg-black/30 dark:bg-white/10 dark:hover:bg-white/20 text-gray-200 border-gray-500/30'
                }`}
                title={
                  soundVolume === 0
                    ? (lang === 'en' ? `Unmute All (Restore to ${prevVolume}%)` : `음소거 해제 (${prevVolume}% 복원)`)
                    : (lang === 'en' ? 'Instantly Mute All Sounds (0%)' : '모든 사운드 즉시 음소거 (0%)')
                }
              >
                {soundVolume === 0 ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    <span className="text-[11.5px] font-extrabold text-rose-300">
                      {lang === 'en' ? 'Muted (0%)' : '음소거중 (0%)'}
                    </span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-[11.5px] font-semibold">
                      {lang === 'en' ? 'Mute All' : '음소거'}
                    </span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-1 border-l border-gray-500/20 pl-2">
                <button
                  onClick={() => toggleAlwaysOnTop()}
                  className="p-1 px-1.5 rounded hover:bg-blue-500 hover:text-white transition-colors text-gray-400"
                  title={lang === 'en' ? 'Switch to compact mini widget' : '컴팩트 미니 알람 위젯으로 전환'}
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
              <button
                onClick={() => {
                  if (isCppWebView2Runtime()) {
                    postCppHostRpc('window_action', { action: 'toggle_maximize' });
                  }
                  addLog(lang === 'en' ? 'Window maximize toggled.' : '창 크기 전환을 요청했습니다.');
                }}
                className="p-1 px-1.5 rounded hover:bg-gray-700 transition-colors text-gray-400"
                title={lang === 'en' ? 'Maximize' : '최대화'}
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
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
                className="p-1 px-1.5 rounded hover:bg-rose-600 hover:text-white transition-colors text-gray-400"
                title={lang === 'en' ? 'Close to Tray' : '트레이로 최소화'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

          {/* 2. Classic File Menu Bar (MenuBar) */}
          <div className={`flex items-center px-4 py-1 text-[13.5px] border-b border-gray-500/10 bg-black/10 dark:bg-white/5 gap-3 select-none ${isLight ? (theme === 'white' ? 'text-[#0f172a] font-semibold' : 'text-[#2c2217] font-semibold') : 'text-gray-200'}`}>
            <button onClick={() => {
              addLog(lang === 'en' ? 'Menu [File] triggered.' : '메뉴 [파일] 실행.');
              triggerNotification(lang === 'en' ? 'File Menu Options: Settings are auto-saved.' : '파일 메뉴 옵션: 설정이 자동으로 저장됩니다.', 'success');
            }} className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}>{lang === 'en' ? 'File(F)' : '파일(F)'}</button>
            <button onClick={() => {
              addLog(lang === 'en' ? 'Menu [Edit] triggered.' : '메뉴 [편집] 실행.');
              triggerNotification(lang === 'en' ? 'Edit Menu: You can click favorites presets below to instantly select them.' : '편집 메뉴: 하단 즐겨찾기 보관함을 통해 빠르고 정확한 지연 타이머를 설정할 수 있습니다.', 'info');
            }} className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}>{lang === 'en' ? 'Edit(E)' : '편집(E)'}</button>
            <button onClick={() => {
              addLog(lang === 'en' ? 'Menu [View] triggered.' : '메뉴 [보기] 실행.');
              cycleTheme();
            }} className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}>{lang === 'en' ? 'View(V)' : '보기(V)'}</button>
            
            <button onClick={() => {
              handleLangChange(lang === 'ko' ? 'en' : 'ko');
            }} className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}>{lang === 'en' ? 'Language(L)' : '한/영(L)'}</button>
            
            <button onClick={() => triggerNotification(lang === 'en' ? `PowerController v${APP_VERSION}\nDeveloper: ${DEVELOPER_NAME}\nCopyright: ${COPYRIGHT_OWNER}\nGitHub: ${GITHUB_PROFILE_URL}\nGoogle Blog: ${OFFICIAL_BLOG_URL}\nAffiliation: ${COMPANY_URL}\nCompany: ${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : `PowerController v${APP_VERSION}\n[제작자 및 공식 채널 안내]\n개발자: ${DEVELOPER_NAME}\n저작권: ${COPYRIGHT_OWNER}\nGitHub 저장소: ${GITHUB_PROFILE_URL}\n공식 구글 블로그: ${OFFICIAL_BLOG_URL}\n소속: ${COMPANY_URL}\n소속회사: ${COMPANY_NAME_KO}`, 'info')} className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}>{lang === 'en' ? 'Help(H)' : '도움말(H)'}</button>
          </div>

          {/* 3. Tab Navigation Header Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-2 bg-black/10 border-b border-gray-500/10">
            <button
              onClick={() => setActiveFolder('timer')}
              className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
                activeFolder === 'timer' || activeFolder === 'favorites' || activeFolder === 'packager' || activeFolder === 'command'
                  ? 'bg-[#3b82f6] text-white shadow font-extrabold'
                  : theme === 'white'
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                  : theme === 'beige'
                  ? 'bg-[#ebe2d4] hover:bg-[#ded1c0] text-[#3d3222]'
                  : 'bg-black/20 hover:bg-white/5 text-gray-200'
              }`}
            >
              {lang === 'en' ? 'Control' : '간편 제어'}
            </button>
            <button
              onClick={() => setActiveFolder('scheduler')}
              className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
                activeFolder === 'scheduler'
                  ? 'bg-[#3b82f6] text-white shadow font-extrabold'
                  : theme === 'white'
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                  : theme === 'beige'
                  ? 'bg-[#ebe2d4] hover:bg-[#ded1c0] text-[#3d3222]'
                  : 'bg-black/20 hover:bg-white/5 text-gray-200'
              }`}
            >
              {lang === 'en' ? 'Scheduler' : '스케줄러'}
            </button>
            <button
              onClick={() => setActiveFolder('network')}
              className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
                activeFolder === 'network'
                  ? 'bg-[#3b82f6] text-white shadow font-extrabold'
                  : theme === 'white'
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                  : theme === 'beige'
                  ? 'bg-[#ebe2d4] hover:bg-[#ded1c0] text-[#3d3222]'
                  : 'bg-black/20 hover:bg-white/5 text-gray-200'
              }`}
            >
              {lang === 'en' ? 'Lab Fleet 50' : '50대 관제'}
            </button>
            <button
              onClick={() => setActiveFolder('logs')}
              className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
                activeFolder === 'logs'
                  ? 'bg-[#3b82f6] text-white shadow font-extrabold'
                  : theme === 'white'
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                  : theme === 'beige'
                  ? 'bg-[#ebe2d4] hover:bg-[#ded1c0] text-[#3d3222]'
                  : 'bg-black/20 hover:bg-white/5 text-gray-200'
              }`}
            >
              {lang === 'en' ? 'Logs' : '동작 기록'}
            </button>
          </div>

          {/* 4. Main Body Content View Area */}
          <div className={`flex-1 p-4 overflow-y-auto [scrollbar-width:thin] flex flex-col no-scrollbar transition-colors duration-300 ${currentThemeConfig.mainAreaBg} ${currentThemeConfig.text}`}>
            {(activeFolder === 'timer' || activeFolder === 'favorites' || activeFolder === 'packager' || activeFolder === 'command') && (
              <div className="space-y-4 flex flex-col flex-1">
                {/* Mode Selector Row (Clean Pulldown vs Grid Toggle) */}
                <div className="space-y-1.5 select-none">
                  <div className="flex items-center justify-between text-xs font-bold px-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className={currentThemeConfig.subtext}>
                        {lang === 'en' ? 'Power Action:' : '전원 동작 모드:'}
                      </span>
                      <span className="font-extrabold text-blue-500 dark:text-blue-400">
                        {powerMode === 'shutdown' && (lang === 'en' ? 'Shutdown' : '시스템 종료')}
                        {powerMode === 'restart' && (lang === 'en' ? 'Restart' : '다시 시작')}
                        {powerMode === 'sleep' && (lang === 'en' ? 'Sleep' : '절전 모드')}
                        {powerMode === 'screenoff' && (lang === 'en' ? 'Screen Off' : '화면 끄기')}
                        {powerMode === 'logout' && (lang === 'en' ? 'Sign Out' : '로그아웃')}
                        {powerMode === 'alarm' && (lang === 'en' ? 'Alarm Only' : '알람 알림')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = powerModeDisplayMode === 'dropdown' ? 'grid' : 'dropdown';
                        setPowerModeDisplayMode(next);
                        try { localStorage.setItem('web_power_mode_display', next); } catch {}
                        soundEngine.play(soundTheme, 'buttonClick');
                      }}
                      className="text-[11px] text-gray-400 hover:text-blue-500 underline cursor-pointer transition-colors"
                      title={powerModeDisplayMode === 'dropdown' ? (lang === 'en' ? 'Expand all buttons' : '모든 버튼 그리드로 펼치기') : (lang === 'en' ? 'Collapse into clean dropdown' : '드롭다운으로 깔끔히 접기')}
                    >
                      {powerModeDisplayMode === 'dropdown'
                        ? (lang === 'en' ? 'Grid View' : '버튼 펼치기')
                        : (lang === 'en' ? 'Dropdown View' : '풀다운 깔끔 접기')}
                    </button>
                  </div>

                  {powerModeDisplayMode === 'dropdown' ? (
                    <div className="relative">
                      <select
                        value={powerMode}
                        onChange={(e) => handleModeChange(e.target.value as PowerMode)}
                        className={`w-full py-2.5 pl-9 pr-8 rounded-xl font-bold text-xs appearance-none cursor-pointer border shadow-inner transition-colors duration-200 ${
                          theme === 'white'
                            ? 'bg-white border-[#cbd5e1] text-[#0f172a]'
                            : theme === 'beige'
                            ? 'bg-[#ebdcc9] border-[#c2aa8b] text-[#2c2217]'
                            : 'bg-black/20 dark:bg-white/5 border-gray-500/20 text-gray-100 hover:border-blue-500/50'
                        }`}
                      >
                        <option value="shutdown" className="bg-gray-900 text-gray-100">1. {lang === 'en' ? 'Shutdown - Fully close apps & power off PC' : '시스템 종료 (Shutdown) - 모든 앱을 닫고 PC 전원을 완전히 끕니다'}</option>
                        <option value="restart" className="bg-gray-900 text-gray-100">2. {lang === 'en' ? 'Restart - Safely reboot system OS' : '다시 시작 (Restart) - 운영체제를 안전하게 재부팅합니다'}</option>
                        <option value="sleep" className="bg-gray-900 text-gray-100">3. {lang === 'en' ? 'Sleep - Preserve memory into low-power standby' : '절전 모드 (Sleep) - 작업 상태를 RAM에 유지하고 저전력 대기로 전환'}</option>
                        <option value="screenoff" className="bg-gray-900 text-gray-100">4. {lang === 'en' ? 'Screen Off - Turn display off while keeping tasks' : '화면 끄기 (Screen Off) - 백그라운드 유지 상태에서 모니터만 절전'}</option>
                        <option value="logout" className="bg-gray-900 text-gray-100">5. {lang === 'en' ? 'Sign Out - Close user session safely' : '로그아웃 (Sign Out) - 현재 계정 세션을 안전하게 종료합니다'}</option>
                        <option value="alarm" className="bg-gray-900 text-gray-100">6. {lang === 'en' ? 'Alarm Only - Trigger alarm sound & alert without power off' : '알람 알림 (Alarm Only) - 전원 차단 없이 알림음과 팝업만 발생'}</option>
                      </select>
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-blue-500">
                        {powerMode === 'shutdown' && <Power className="w-4 h-4" />}
                        {powerMode === 'restart' && <RotateCw className="w-4 h-4" />}
                        {powerMode === 'sleep' && <Moon className="w-4 h-4" />}
                        {powerMode === 'screenoff' && <Monitor className="w-4 h-4" />}
                        {powerMode === 'logout' && <LogOut className="w-4 h-4" />}
                        {powerMode === 'alarm' && <Volume2 className="w-4 h-4" />}
                      </span>
                      <ChevronDown className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 select-none">
                      {[
                        {
                          id: 'shutdown',
                          label: lang === 'en' ? 'Shutdown' : '시스템종료',
                          shortLabel: lang === 'en' ? 'Shut' : '종료',
                          icon: Power,
                          activeBg: 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-lg shadow-rose-900/40 ring-1 ring-rose-400/50',
                          iconColor: 'text-rose-400 group-hover:text-rose-300',
                        },
                        {
                          id: 'restart',
                          label: lang === 'en' ? 'Restart' : '다시시작',
                          shortLabel: lang === 'en' ? 'Re' : '재시작',
                          icon: RotateCw,
                          activeBg: 'bg-gradient-to-b from-blue-500 to-blue-700 text-white shadow-lg shadow-blue-900/40 ring-1 ring-blue-400/50',
                          iconColor: 'text-blue-400 group-hover:text-blue-300',
                        },
                        {
                          id: 'sleep',
                          label: lang === 'en' ? 'Sleep' : '절전모드',
                          shortLabel: lang === 'en' ? 'Sleep' : '절전',
                          icon: Moon,
                          activeBg: 'bg-gradient-to-b from-indigo-500 to-indigo-700 text-white shadow-lg shadow-indigo-900/40 ring-1 ring-indigo-400/50',
                          iconColor: 'text-indigo-400 group-hover:text-indigo-300',
                        },
                        {
                          id: 'screenoff',
                          label: lang === 'en' ? 'Screen Off' : '화면끄기',
                          shortLabel: lang === 'en' ? 'Scr' : '화면끔',
                          icon: Monitor,
                          activeBg: 'bg-gradient-to-b from-amber-500 to-amber-700 text-white shadow-lg shadow-amber-900/40 ring-1 ring-amber-400/50',
                          iconColor: 'text-amber-400 group-hover:text-amber-300',
                        },
                        {
                          id: 'logout',
                          label: lang === 'en' ? 'Sign Out' : '로그아웃',
                          shortLabel: lang === 'en' ? 'Log' : '로그아웃',
                          icon: LogOut,
                          activeBg: 'bg-gradient-to-b from-emerald-500 to-emerald-700 text-white shadow-lg shadow-emerald-900/40 ring-1 ring-emerald-400/50',
                          iconColor: 'text-emerald-400 group-hover:text-emerald-300',
                        },
                        {
                          id: 'alarm',
                          label: lang === 'en' ? 'Alarm Only' : '알람알림',
                          shortLabel: lang === 'en' ? 'Alarm' : '알람',
                          icon: Volume2,
                          activeBg: 'bg-gradient-to-b from-pink-500 to-pink-700 text-white shadow-lg shadow-pink-900/40 ring-1 ring-pink-400/50',
                          iconColor: 'text-pink-400 group-hover:text-pink-300',
                        },
                      ].map((modeItem) => {
                        const active = powerMode === modeItem.id;
                        const ModeIcon = modeItem.icon;
                        return (
                          <button
                            key={modeItem.id}
                            onClick={() => handleModeChange(modeItem.id as PowerMode)}
                            className={`group relative py-2.5 px-1 rounded-lg font-bold cursor-pointer transition-all duration-200 flex flex-col items-center justify-center gap-1.5 ${
                              active
                                ? `${modeItem.activeBg} scale-[1.02]`
                                : `${currentThemeConfig.btnInactive} hover:scale-[1.02]`
                            }`}
                            title={getPowerModeKorean(modeItem.id as PowerMode)}
                          >
                            <div className={`p-1 rounded-md transition-colors ${active ? 'bg-white/20 text-white' : modeItem.iconColor}`}>
                              <ModeIcon className="w-5 h-5 stroke-[2.2]" />
                            </div>
                            <span className="text-[11.5px] tracking-tight font-medium">
                              {modeItem.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Run Type Toggle */}
                <div className="grid grid-cols-2 gap-2 select-none">
                  <button
                    onClick={() => {
                      if (timerState !== 'idle') {
                        triggerNotification(lang === 'en' ? 'Cannot switch mode while a task is running. Please reset first.' : '예약이 이미 가동 중일 때는 변경할 수 없습니다. 리셋 후 변경하십시오.', 'error');
                        return;
                      }
                      setRunType('timer');
                    }}
                    className={`py-1.5 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
                      runType === 'timer'
                        ? 'bg-[#3b82f6] text-white shadow font-bold'
                        : currentThemeConfig.btnInactive
                    }`}
                  >
                    {lang === 'en' ? 'Timer (Delay)' : '시간 타이머 (후)'}
                  </button>
                  <button
                    onClick={() => {
                      if (timerState !== 'idle') {
                        triggerNotification(lang === 'en' ? 'Cannot switch mode while a task is running. Please reset first.' : '예약이 이미 가동 중일 때는 변경할 수 없습니다. 리셋 후 변경하십시오.', 'error');
                        return;
                      }
                      setRunType('schedule');
                      const now = new Date();
                      setInputH((now.getHours() + 1) % 24);
                      setInputM(0);
                      setInputS(0);
                    }}
                    className={`py-1.5 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
                      runType === 'schedule'
                        ? 'bg-[#3b82f6] text-white shadow font-bold'
                        : currentThemeConfig.btnInactive
                    }`}
                  >
                    {lang === 'en' ? 'Clock (Specific)' : '특정 시각 예약 (정시)'}
                  </button>
                </div>

                {/* Big Digital Clock Gauge Panel */}
                {(() => {
                  const isFinalTenSeconds = isFinalTenSecondsActive(timerState, secondsRemaining);
                  return (
                    <div className={`border rounded py-4 text-center select-all shadow-inner transition-all duration-300 ${currentThemeConfig.panelBg} ${
                      isFinalTenSeconds
                        ? 'border-rose-500/80 ring-2 ring-rose-500/25 shadow-rose-500/15'
                        : currentThemeConfig.panelBorder
                    }`}>
                      {timerState === 'idle' ? (
                        <span className="text-4xl font-mono font-bold tracking-wider text-[#3b82f6] block">
                          {runType === 'timer'
                            ? `${inputH.toString().padStart(2, '0')}:${inputM.toString().padStart(2, '0')}:${inputS.toString().padStart(2, '0')}`
                            : `${inputH.toString().padStart(2, '0')}:${inputM.toString().padStart(2, '0')}:00`
                          }
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className={`text-4xl font-mono font-bold tracking-wider block transition-colors duration-200 ${
                            isFinalTenSeconds
                              ? 'text-rose-500 animate-countdown-pulse drop-shadow-[0_0_12px_rgba(244,63,94,0.45)]'
                              : 'text-[#3b82f6]'
                          }`}>
                            {formatTimeStr(secondsRemaining)}
                          </span>
                          <span className={`text-[13.5px] font-semibold uppercase tracking-widest font-mono ${
                            isFinalTenSeconds ? 'text-rose-400 animate-pulse' : currentThemeConfig.subtext
                          }`}>
                            {t.timerStateStatus[timerState]} • {getPowerModeKorean(powerMode)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Real-time System Telemetry Panel (Live resource data) */}
                <div className={`grid grid-cols-2 gap-2.5 p-2.5 rounded-xl border transition-all duration-300 ${currentThemeConfig.panelBg} ${currentThemeConfig.panelBorder}`}>
                  {/* CPU / MEMORY column */}
                  <div className="space-y-2">
                    {/* CPU telemetry */}
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between text-[13.5px] font-bold">
                        <span className={`flex items-center gap-1 ${isLight ? 'text-blue-700 font-bold' : 'text-blue-400'}`}>
                          <Cpu className="w-3 h-3" />
                          CPU {lang === 'en' ? 'Usage' : '점유율'}
                        </span>
                        <span className={`font-mono text-[13.5px] font-bold ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'}`}>
                          {systemStatus ? `${systemStatus.cpu}%` : '--%'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/20 dark:bg-black/50 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-blue-500 rounded-full transition-all duration-500" 
                          style={{ width: `${systemStatus ? systemStatus.cpu : 0}%` }}
                        />
                      </div>
                    </div>

                    {/* Memory telemetry */}
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between text-[13.5px] font-bold">
                        <span className={`flex items-center gap-1 ${isLight ? 'text-indigo-700 font-bold' : 'text-indigo-400'}`}>
                          <HardDrive className="w-3 h-3" />
                          RAM {lang === 'en' ? 'Memory' : '메모리'}
                        </span>
                        <span className={`font-mono text-[13.5px] font-bold ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'}`}>
                          {systemStatus ? `${systemStatus.memory.pct}%` : '--%'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/20 dark:bg-black/50 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-indigo-500 rounded-full transition-all duration-500" 
                          style={{ width: `${systemStatus ? systemStatus.memory.pct : 0}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* DISK / NETWORK column */}
                  <div className="space-y-2">
                    {/* Disk space telemetry */}
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between text-[13.5px] font-bold">
                        <span className={`flex items-center gap-1 ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400'}`}>
                          <HardDrive className="w-3 h-3" />
                          Disk C: {lang === 'en' ? 'Usage' : '디스크'}
                        </span>
                        <span className={`font-mono text-[13.5px] font-bold ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'}`}>
                          {systemStatus ? `${systemStatus.disk.pct}%` : '--%'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/20 dark:bg-black/50 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-emerald-500 rounded-full transition-all duration-500" 
                          style={{ width: `${systemStatus ? systemStatus.disk.pct : 0}%` }}
                        />
                      </div>
                    </div>

                    {/* Network online latency */}
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between text-[13.5px] font-bold">
                        <span className={`flex items-center gap-1 ${isLight ? 'text-pink-700 font-bold' : 'text-pink-400'}`}>
                          <Network className="w-3 h-3" />
                          {lang === 'en' ? 'Network' : '네트워크'}
                        </span>
                        <span className={`font-mono text-[13.5px] px-1 rounded font-bold ${
                          systemStatus?.network.online 
                            ? (isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/15 text-emerald-400')
                            : (isLight ? 'bg-rose-100 text-rose-800' : 'bg-rose-500/15 text-rose-400')
                        }`}>
                          {systemStatus 
                            ? systemStatus.network.online 
                              ? (systemStatus.network.latency > 0 ? `ONLINE (${systemStatus.network.latency}ms)` : 'ONLINE (LAN)')
                              : 'OFFLINE'
                            : '...'
                          }
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/30 dark:bg-black/50 rounded-full overflow-hidden flex items-center">
                        <div 
                          className={`h-full rounded-full transition-all duration-500 ${systemStatus?.network.online ? 'bg-emerald-500 w-full' : 'bg-rose-500 w-1/4'}`} 
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 60-Minute Battery Consumption & Prediction Chart (Recharts) */}
                <BatteryHistoryChart
                  currentBattery={systemStatus?.battery}
                  timerState={timerState}
                  secondsRemaining={secondsRemaining}
                  lang={lang}
                  theme={theme}
                />

                {/* Input Fields */}
                <div className={`p-2.5 rounded border transition-colors duration-300 ${currentThemeConfig.inputContainerBg}`}>
                  <label className={`block text-[10.5px] font-bold mb-2 leading-tight ${currentThemeConfig.subtext}`}>
                    {runType === 'timer'
                      ? (lang === 'en' ? '[Timer Mode] Specify delay in hours/minutes/seconds.' : '[경과 시간 입력] 몇 시간/분/초 후에 전원을 제어할지 지정하십시오.')
                      : (lang === 'en' ? '[Clock Mode] Specify target hour and minute (24h format).' : '[특정 예약 시각 지정] 오늘/내일 몇 시 몇 분에 실행할지 24시 형식으로 입력하십시오.')
                    }
                  </label>

                  {timerState === 'idle' ? (
                    <div className="flex items-center justify-center gap-2">
                      <div className="flex flex-col items-center">
                        <span className={`text-[13.5px] font-bold mb-1 ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#3d3222]') : 'text-gray-300'}`}>{runType === 'timer' ? (lang === 'en' ? 'H' : '시') : (lang === 'en' ? 'Hour' : '실행 시')}</span>
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={inputH}
                          onChange={(e) => setInputH(Math.min(23, Math.max(0, parseInt(e.target.value) || 0)))}
                          className={`w-16 text-center py-1.5 text-sm font-bold rounded font-mono transition-colors duration-300 focus:outline-none ${currentThemeConfig.inputBox}`}
                        />
                      </div>
                      <span className={`font-bold mt-4 ${isLight ? (theme === 'white' ? 'text-slate-500' : 'text-[#3d3222]') : 'text-gray-400'}`}>:</span>
                      <div className="flex flex-col items-center">
                        <span className={`text-[13.5px] font-bold mb-1 ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#3d3222]') : 'text-gray-300'}`}>{runType === 'timer' ? (lang === 'en' ? 'M' : '분') : (lang === 'en' ? 'Minute' : '실행 분')}</span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={inputM}
                          onChange={(e) => setInputM(Math.min(59, Math.max(0, parseInt(e.target.value) || 0)))}
                          className={`w-16 text-center py-1.5 text-sm font-bold rounded font-mono transition-colors duration-300 focus:outline-none ${currentThemeConfig.inputBox}`}
                        />
                      </div>
                      {runType === 'timer' && (
                        <>
                          <span className={`font-bold mt-4 ${isLight ? (theme === 'white' ? 'text-slate-500' : 'text-[#3d3222]') : 'text-gray-400'}`}>:</span>
                          <div className="flex flex-col items-center">
                            <span className={`text-[13.5px] font-bold mb-1 ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#3d3222]') : 'text-gray-300'}`}>{lang === 'en' ? 'S' : '초'}</span>
                            <input
                              type="number"
                              min={0}
                              max={59}
                              value={inputS}
                              onChange={(e) => setInputS(Math.min(59, Math.max(0, parseInt(e.target.value) || 0)))}
                              className={`w-16 text-center py-1.5 text-sm font-bold rounded font-mono transition-colors duration-300 focus:outline-none ${currentThemeConfig.inputBox}`}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-1.5 text-[13.5px] text-blue-500 dark:text-blue-400 font-bold bg-blue-500/10 rounded-lg border border-blue-500/20 select-none">
                      {t.scheduledTimePrefix} <span className="font-mono">{new Date(Date.now() + (secondsRemaining * 1000)).toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR')}</span>
                    </div>
                  )}
                </div>

                {/* Execution Controls buttons */}
                <div className="grid grid-cols-3 gap-2">
                  {timerState === 'idle' ? (
                    <button
                      onClick={handleStartTimer}
                      className="col-span-3 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-2 shadow shadow-blue-600/30"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      {runType === 'timer' ? (lang === 'en' ? '▶ Start Timer' : '▶ 타이머 시작') : (lang === 'en' ? '▶ Start Clock Timer' : '▶ 특정 시각 예약 가동')}
                    </button>
                  ) : (
                    <>
                      {timerState === 'running' ? (
                        <button
                          onClick={handlePauseTimer}
                          className="py-2.5 bg-amber-500 hover:bg-amber-400 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          {lang === 'en' ? 'Pause' : '일시정지'}
                        </button>
                      ) : (
                        <button
                          onClick={handleResumeTimer}
                          className="py-2.5 bg-green-600 hover:bg-green-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          {lang === 'en' ? '▶ Resume' : '▶ 다시 시작'}
                        </button>
                      )}
                      <button
                        onClick={handleResetTimer}
                        className="py-2.5 bg-gray-600 hover:bg-gray-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'Reset' : '리셋'}
                      </button>
                      <button
                        onClick={handleTimerComplete}
                        className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow shadow-rose-600/30"
                      >
                        <Power className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'Trigger' : '즉시 격발'}
                      </button>
                    </>
                  )}
                </div>

                 {/* Sub Tools: Quick Slots & Favorites */}
                 <div className={`p-2.5 rounded border space-y-3 flex-1 flex flex-col min-h-[220px] transition-colors duration-300 ${currentThemeConfig.subPanelBg}`}>
                   {/* Sub Tool Tab Selector */}
                   <div className="flex border-b border-gray-500/10 pb-2 gap-1.5 select-none">
                     <button
                       onClick={() => setActiveFolder('timer')}
                       className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
                         activeFolder === 'timer' || activeFolder === 'favorites'
                           ? isLight
                             ? theme === 'white'
                               ? 'bg-blue-50 border border-blue-300 text-blue-700 font-extrabold'
                               : 'bg-[#8c785c]/15 border border-[#8c785c]/40 text-[#8c785c] font-extrabold'
                             : 'bg-blue-600/25 border border-blue-500/40 text-blue-400 font-extrabold'
                           : `${currentThemeConfig.btnInactive} text-[13.5px]`
                       }`}
                     >
                       {lang === 'en' ? 'Quick Slots' : '단축 퀵 슬롯'}
                     </button>
                     <button
                       onClick={() => setActiveFolder('packager')}
                       className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
                         activeFolder === 'packager'
                           ? isLight
                             ? theme === 'white'
                               ? 'bg-blue-50 border border-blue-300 text-blue-700 font-extrabold'
                               : 'bg-[#8c785c]/15 border border-[#8c785c]/40 text-[#8c785c] font-extrabold'
                             : 'bg-blue-600/25 border border-blue-500/40 text-blue-400 font-extrabold'
                           : `${currentThemeConfig.btnInactive} text-[13.5px]`
                       }`}
                     >
                       {lang === 'en' ? 'File Builder' : '단일 파일 빌더'}
                     </button>
                     <button
                       onClick={() => setActiveFolder('command')}
                       className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
                         activeFolder === 'command'
                           ? isLight
                             ? theme === 'white'
                               ? 'bg-blue-50 border border-blue-300 text-blue-700 font-extrabold'
                               : 'bg-[#8c785c]/15 border border-[#8c785c]/40 text-[#8c785c] font-extrabold'
                             : 'bg-blue-600/25 border border-blue-500/40 text-blue-400 font-extrabold'
                           : `${currentThemeConfig.btnInactive} text-[13.5px]`
                       }`}
                     >
                       {lang === 'en' ? 'CLI Script' : 'CLI 명령창'}
                     </button>
                   </div>

                   {activeFolder === 'timer' && (
                     <>
                       {/* Force Close Apps Toggle (/f Parameter) */}
                       <div className="flex items-center justify-between px-2 py-1.5 bg-black/10 dark:bg-white/5 rounded border border-gray-500/15 text-[13.5px]">
                         <label className="flex items-center gap-1.5 cursor-pointer select-none">
                           <input
                             type="checkbox"
                             checked={forceCloseEnabled}
                             onChange={handleToggleForceClose}
                             className="rounded border-gray-500 text-rose-600 focus:ring-0 cursor-pointer"
                           />
                           <span className="font-bold text-rose-500 flex items-center gap-1">
                             {lang === 'en' ? 'Force Close Running Apps (/f)' : '실행 중인 앱 강제 종료 (/f)'}
                           </span>
                         </label>
                         <span className="text-[13.5px] text-gray-400 font-medium">
                           {forceCloseEnabled ? (lang === 'en' ? 'Default: Enabled' : '기본: 활성화 상태') : (lang === 'en' ? 'Disabled' : '비활성화')}
                         </span>
                       </div>

                       <div className="space-y-1.5">
                         <div className="flex items-center justify-between text-[13.5px] font-bold pl-0.5">
                           <span className={currentThemeConfig.subtext}>
                             {lang === 'en' ? 'Quick Delay Presets (Pull-down & Fast Slots)' : '지연 시간 프리셋 (풀다운 / 빠른 슬롯)'}
                           </span>
                           <span className="text-[11px] text-blue-400 font-mono">
                             {lang === 'en' ? 'One-click' : '단축 설정'}
                           </span>
                         </div>

                         {/* Pull-down Presets Selector */}
                         <div className="relative">
                           <select
                             defaultValue=""
                             onChange={(e) => {
                               const val = e.target.value;
                               if (!val) return;
                               if (val.startsWith('add:')) {
                                 const mins = parseInt(val.split(':')[1], 10);
                                 handleQuickPreset(mins);
                               } else if (val.startsWith('set:')) {
                                 const totalSec = parseInt(val.split(':')[1], 10);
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
                               }
                               e.target.value = '';
                             }}
                             className={`w-full py-2 px-3 rounded-lg text-xs font-semibold appearance-none cursor-pointer pr-8 border shadow-inner ${
                               theme === 'beige'
                                 ? 'bg-[#ebdcc9] border-[#c2aa8b] text-[#2c2217]'
                                 : 'bg-black/20 dark:bg-white/5 border-gray-500/20 text-gray-200'
                             }`}
                           >
                             <option value="">{lang === 'en' ? 'Frequently used time presets (Pull-down)...' : '자주 쓰는 시간 프리셋 풀다운...'}</option>
                             <optgroup label={lang === 'en' ? '+ Add Delay Time' : '+ 시간 추가 (현재 시간에 누적)'}>
                               <option value="add:3">+3분 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:5">+5분 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:10">+10분 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:15">+15분 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:30">+30분 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:45">+45분 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:60">+1시간 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:120">+2시간 {lang === 'en' ? 'Delay' : '추가'}</option>
                               <option value="add:180">+3시간 {lang === 'en' ? 'Delay' : '추가'}</option>
                             </optgroup>
                             <optgroup label={lang === 'en' ? 'Reset & Set Directly' : '즉시 지정 (지정 시간으로 타이머 리셋)'}>
                               <option value="set:900">15분 {lang === 'en' ? 'Quick Preset' : '빠른 타이머 설정'}</option>
                               <option value="set:1800">30분 {lang === 'en' ? 'Quick Preset' : '빠른 타이머 설정'}</option>
                               <option value="set:3600">1시간 {lang === 'en' ? 'Quick Preset' : '빠른 타이머 설정'}</option>
                               <option value="set:7200">2시간 {lang === 'en' ? 'Quick Preset' : '빠른 타이머 설정'}</option>
                             </optgroup>
                           </select>
                           <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                         </div>
                         <div className="grid grid-cols-6 gap-1">
                           {[
                             { label: lang === 'en' ? '3m' : '3분', m: 3 },
                             { label: lang === 'en' ? '10m' : '10분', m: 10 },
                             { label: lang === 'en' ? '15m' : '15분', m: 15 },
                             { label: lang === 'en' ? '30m' : '30분', m: 30 },
                             { label: lang === 'en' ? '1h' : '1시간', m: 60 },
                             { label: lang === 'en' ? '2h' : '2시간', m: 120 },
                           ].map((preset, idx) => (
                             <button
                               key={idx}
                               onClick={() => handleQuickPreset(preset.m)}
                               className={`py-1 rounded cursor-pointer text-[13.5px] font-semibold transition-all duration-300 ${currentThemeConfig.presetBtn}`}
                             >
                               {preset.label}
                             </button>
                           ))}
                         </div>
                       </div>

                       <div className="flex-1 flex flex-col min-h-[110px]">
                         <span className={`block text-[13.5px] uppercase font-bold pl-0.5 mb-1 flex items-center gap-1 ${currentThemeConfig.subtext}`}>
                           <span>{lang === 'en' ? 'Click preset to load' : '클릭 시 즉시 단축 예약 로드'}</span>
                         </span>
                         <div className={`flex-1 rounded border p-1 overflow-hidden flex flex-col transition-colors duration-300 ${currentThemeConfig.favoritesBoxBg}`}>
                           <FavoritesManager onFavSelect={handleFavoriteSelect} lang={lang} theme={theme} />
                         </div>
                       </div>
                     </>
                   )}

                   {activeFolder === 'packager' && (
                     <PackagerGuide lang={lang} />
                   )}

                   {activeFolder === 'command' && (
                     <CommandCopier mode={powerMode} durationSeconds={secondsRemaining} lang={lang} theme={theme} />
                   )}
                 </div>

                {/* Author Info */}
                <div className={`text-center text-[13px] font-mono select-none ${isLight ? (theme === 'white' ? 'text-slate-800' : 'text-[#3d3222]') : 'text-gray-300'}`}>
                  <div className="flex flex-col items-center gap-1 mt-1">
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      <span>{lang === 'en' ? `Developer: ${DEVELOPER_NAME}` : `개발자: ${DEVELOPER_NAME}`}</span>
                      <span>|</span>
                      <span>{lang === 'en' ? `Copyright: ${COPYRIGHT_OWNER}` : `저작권: ${COPYRIGHT_OWNER}`}</span>
                      <span>|</span>
                      <span>{lang === 'en' ? `Company: ${COMPANY_NAME_EN}` : `소속회사: ${COMPANY_NAME_KO}`}</span>
                      <span>|</span>
                      <span className={`${isLight ? 'text-blue-800' : 'text-blue-400'} font-semibold`}>v{APP_VERSION}</span>
                    </div>
                    <div className="flex items-center justify-center gap-3 flex-wrap text-[12.5px]">
                      <span>
                        {lang === 'en' ? 'Affiliation: ' : '소속: '}
                        <a
                          href={COMPANY_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`${isLight ? 'text-blue-700 hover:underline font-bold' : 'text-blue-400 hover:underline'} cursor-pointer`}
                        >
                          {COMPANY_URL}
                        </a>
                      </span>
                      <span>|</span>
                      <a
                        href={GITHUB_PROFILE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${isLight ? 'text-blue-700 hover:underline font-bold' : 'text-blue-400 hover:underline'} cursor-pointer`}
                      >
                        {lang === 'en' ? `GitHub: ${GITHUB_PROFILE_URL}` : `GitHub 저장소: ${GITHUB_PROFILE_URL}`}
                      </a>
                      <span>|</span>
                      <a
                        href={OFFICIAL_BLOG_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${isLight ? 'text-blue-700 hover:underline font-bold' : 'text-blue-400 hover:underline'} cursor-pointer`}
                      >
                        {lang === 'en' ? `Official Blog: ${OFFICIAL_BLOG_URL}` : `공식 구글 블로그: ${OFFICIAL_BLOG_URL}`}
                      </a>
                    </div>
                    <button
                      onClick={() => {
                        handleResetTimer();
                        setLicenseModalLang(lang);
                        setIsLicenseOpen(true);
                      }}
                      className={`${isLight ? (theme === 'white' ? 'text-slate-700 hover:text-blue-700' : 'text-[#5c4d38] hover:text-blue-700') : 'text-gray-300 hover:text-blue-400'} underline cursor-pointer font-semibold`}
                    >
                      {lang === 'en' ? 'View License & Terms Agreement Notice (EULA)' : '라이선스 및 약관 동의 고지서 (EULA)'}
                    </button>
                  </div>
                </div>
              </div>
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
              <div className="flex-1 flex flex-col min-h-[480px]">
                <div className={`text-[13.5px] font-bold mb-2 pl-1 select-none ${currentThemeConfig.subtext}`}>
                  {lang === 'en' ? 'Power Control & Timer Logs' : '시스템 전원 제어 및 타이머 동작 기록'}
                </div>
                {/* Notepad Container */}
                <div className={`rounded border p-1 font-mono text-[13.5px] flex-1 flex flex-col mb-3 transition-colors duration-300 ${currentThemeConfig.logsPanelBg} ${currentThemeConfig.text}`}>
                  <div className={`flex items-center gap-2 border-b pb-1 px-1 mb-1 text-[13.5px] select-none ${currentThemeConfig.panelBorder} ${currentThemeConfig.subtext}`}>
                    <span>{t.logsTabTitleFile}</span>
                    <span>{t.logsTabTitleEdit}</span>
                    <span>{t.logsTabTitleFormat}</span>
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        onClick={handleDownloadLogs}
                        className="px-2 py-0.5 text-blue-500 dark:text-blue-400 font-semibold border border-blue-500/30 rounded hover:bg-blue-500/15 cursor-pointer text-[13.5px]"
                      >
                        <span>{t.logsTabTitleDownloadBtn}</span>
                      </button>
                    </div>
                  </div>
                  <div className={`flex-1 p-2 overflow-y-auto max-h-[380px] no-scrollbar flex flex-col space-y-1 transition-colors duration-300 ${currentThemeConfig.logsInnerBg}`}>
                    {logs.length === 0 ? (
                      <div className="text-gray-500 italic text-center py-10">--- {t.logsEmpty} ---</div>
                    ) : (
                      logs.map((log, idx) => (
                        <div key={idx} className={`flex gap-1.5 rounded px-1 py-0.5 transition-colors duration-200 ${currentThemeConfig.logsLineHover}`}>
                          <span className="text-blue-500 font-bold">&gt;</span>
                          <span className={`break-all font-mono text-[10.5px] ${currentThemeConfig.text}`}>{log}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <button
                  onClick={handleCleanLogs}
                  className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[13.5px] cursor-pointer transition-colors"
                >
                  {lang === 'en' ? 'Clear Logs' : '로그 기록 초기화'}
                </button>
              </div>
            )}
          </div>

          {/* 5. Window & Widget Display Settings (Settings Dialog Button) */}
          <div className="border-t border-gray-500/10 bg-black/10 dark:bg-white/5 select-none text-[13.5px]">
            {/* Settings trigger button */}
            <button
              onClick={handleOpenSettings}
              className={`w-full px-4 py-3 flex items-center justify-between hover:bg-black/10 text-[13.5px] font-bold transition-colors cursor-pointer ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'}`}
            >
              <span className={`flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                <Palette className="w-4 h-4" />
                {lang === 'en' ? 'Settings ...' : '설정 ...'}
              </span>
              <ChevronRight className={`w-4 h-4 ${isLight ? (theme === 'white' ? 'text-slate-500' : 'text-[#5c4d38]') : 'text-gray-400'}`} />
            </button>
          </div>

          {/* 6. Explorer Footer Status Bar */}
          <div className={`p-1.5 px-4 text-[13.5px] flex justify-between items-center font-medium ${currentThemeConfig.statusBarBg}`}>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1 pr-2">
                <span>{lang === 'en' ? `${sidebarItems.length} items ready` : `${sidebarItems.length}개 항목 대기`}</span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {/* Battery Status Indicator */}
              {systemStatus?.battery && (
                <div
                  className="flex items-center gap-1.5 border-r border-gray-500/20 pr-4 select-none cursor-default"
                  title={lang === 'en'
                    ? `Battery: ${systemStatus.battery.level}% (${systemStatus.battery.charging ? 'Charging / AC Power' : 'On Battery'}${systemStatus.battery.statusText ? ` - ${systemStatus.battery.statusText}` : ''})`
                    : `배터리 상태: ${systemStatus.battery.level}% (${systemStatus.battery.charging ? '충전 중 (전원 연결됨)' : '배터리 사용 중'}${systemStatus.battery.statusText ? ` - ${systemStatus.battery.statusText}` : ''})`
                  }
                >
                  <div className="relative flex items-center">
                    {systemStatus.battery.charging ? (
                      <BatteryCharging className={`w-4 h-4 ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400'} animate-pulse`} />
                    ) : systemStatus.battery.level <= 20 ? (
                      <BatteryLow className="w-4 h-4 text-rose-500 animate-bounce" />
                    ) : systemStatus.battery.level <= 60 ? (
                      <BatteryMedium className={`w-4 h-4 ${isLight ? 'text-amber-700 font-bold' : 'text-amber-400'}`} />
                    ) : (
                      <BatteryFull className={`w-4 h-4 ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400'}`} />
                    )}
                  </div>
                  <span className="font-mono font-bold text-xs flex items-center gap-1">
                    <span>{systemStatus.battery.level}%</span>
                    <span className={`text-[10px] px-1 py-0.2 rounded font-sans font-semibold ${
                      systemStatus.battery.charging
                        ? isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-emerald-500/20 text-emerald-300'
                        : systemStatus.battery.level <= 20
                        ? 'bg-rose-500/20 text-rose-400'
                        : isLight ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-black/30 text-gray-300'
                    }`}>
                      {systemStatus.battery.charging
                        ? (lang === 'en' ? 'Charging' : '충전중')
                        : (lang === 'en' ? 'Battery' : '배터리')}
                    </span>
                  </span>
                </div>
              )}
              <span className="border-r border-gray-500/20 pr-4">{lang === 'en' ? 'Selected Power: ' : '선택한 전원: '}<strong className={isLight ? 'text-blue-800 font-extrabold' : 'text-blue-400 font-bold'}>{getPowerModeKorean(powerMode)}</strong></span>
              <span className="border-r border-gray-500/20 pr-4 hidden md:inline">{lang === 'en' ? 'Status: ' : '상태: '}<strong>{timerState === 'running' ? (lang === 'en' ? 'Monitoring' : '감시 작동 중') : (lang === 'en' ? 'Idle' : '대기')}</strong></span>
              <span className="hidden lg:inline pr-2">{currentTimeText}</span>
            </div>
          </div>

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
      <AnimatePresence>
        {lowBatteryToast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-6 right-6 z-[10000] max-w-md w-full backdrop-blur-md bg-gradient-to-br from-rose-950/95 via-[#18181b]/95 to-amber-950/95 border-2 border-rose-500/80 rounded-2xl p-4 shadow-[0_10px_40px_rgba(244,63,94,0.4)] flex flex-col gap-2.5 text-white"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 animate-pulse shrink-0">
                  <BatteryLow className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[13.5px] text-rose-200">
                      {lang === 'en' ? 'Critical Low Battery Alert' : '배터리 부족 긴급 지속 경고'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white font-mono font-bold text-xs animate-bounce shadow">
                      {lowBatteryToast.level}%
                    </span>
                  </div>
                  <span className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping inline-block"></span>
                    {lang === 'en' ? 'Power Timer is currently running' : '전원 제어 카운트다운 타이머 가동 중'}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setLowBatteryDismissed(true)}
                className="p-1 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                title={lang === 'en' ? 'Dismiss' : '닫기'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[12px] text-gray-200 leading-relaxed pl-1">
              {lang === 'en'
                ? `Battery level dropped below 15% (${lowBatteryToast.level}%). Please plug in AC power to prevent unexpected shutdown before your scheduled power timer completes.`
                : `타이머가 가동 중인 상태에서 배터리가 15% 이하(${lowBatteryToast.level}%)로 떨어졌습니다. 예약된 전원 제어 작업이 중단 없이 안전하게 완료될 수 있도록 전원 어댑터(충전기)를 즉시 연결해 주세요.`}
            </p>
            <div className="flex items-center justify-between pt-1 border-t border-rose-500/20">
              <span className="text-[10.5px] text-rose-300/80">
                {lang === 'en' ? 'Persistent warning until plugged in' : '전원 연결 또는 닫기 시까지 유지됨'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setLowBatteryDismissed(true)}
                  className="px-3 py-1 bg-white/10 hover:bg-white/20 border border-white/20 text-gray-200 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  {lang === 'en' ? 'Dismiss' : '확인 (닫기)'}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
      <AnimatePresence>
        {isLicenseOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`w-full max-w-[506px] rounded-lg border shadow-2xl p-5 flex flex-col max-h-[90vh] transition-colors duration-300 ${currentThemeConfig.windowBg} ${currentThemeConfig.border}`}
            >
              <div className="flex items-center justify-between pb-3 border-b border-gray-500/10">
                <span className={`text-sm font-bold flex items-center gap-1.5 ${currentThemeConfig.text}`}>
                  {licenseModalLang === 'en' ? 'License & Terms Agreement Notice' : '사용권 계약 및 오픈소스 라이선스 약관 고지'}
                </span>
                <div className="flex items-center gap-2">
                  <div className="flex items-center bg-gray-800/80 rounded p-0.5 border border-gray-700/50 text-xs">
                    <button
                      onClick={() => setLicenseModalLang('ko')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${licenseModalLang === 'ko' ? 'bg-blue-600 text-white font-bold' : 'text-gray-400 hover:text-gray-200'}`}
                    >
                      한국어 (KO)
                    </button>
                    <button
                      onClick={() => setLicenseModalLang('en')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${licenseModalLang === 'en' ? 'bg-blue-600 text-white font-bold' : 'text-gray-400 hover:text-gray-200'}`}
                    >
                      English (EN)
                    </button>
                  </div>
                  <button
                    onClick={() => setIsLicenseOpen(false)}
                    className="p-1 rounded-full hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className={`flex-1 overflow-y-auto my-4 p-3 rounded font-mono text-[13.5px] select-text leading-relaxed whitespace-pre-wrap ${currentThemeConfig.logsInnerBg} ${currentThemeConfig.text}`}>
                {licenseModalLang === 'en' ? (
                  `[End User License Agreement & Open Source Notice]

Before installing and using this software (PowerController), please review and agree to the license terms and open-source software component disclosures below.

--------------------------------------------------
1. Software Standard License (MIT License)
--------------------------------------------------
Copyright (c) 2026 AhBiYout

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

--------------------------------------------------
2. Open Source Libraries & Native Engine Disclosures
--------------------------------------------------
PowerController v3.0 incorporates C++20 native modules and runtime components:

■ C++20 Win32 Host & WebView2 Runtime (Microsoft Edge WebView2)
  - Role: Hardware-accelerated native desktop frame, single-instance lock, and tray monitoring

■ NetV3Transport (Winsock2 TCP 9988, UDP 9985/9986)
  - Role: Encrypted LAN power command dispatch, Wake-on-LAN, and beacon discovery

■ CryptoV3 (SHA-256, HMAC-SHA256, ReplayGuard)
  - Role: Digital signature authentication, nonce anti-replay verification, and integrity checks

By proceeding with the installation, you acknowledge and agree to the license agreement and third-party notices above.`
                ) : (
                  `[사용권 계약 및 오픈소스 라이선스 약관 고지]

본 프로그램(PowerController)을 설치하여 사용하기 전, 아래의 사용권 및 사용된 오픈소스 소프트웨어 구성 정보를 확인하고 동의해주시기 바랍니다.

--------------------------------------------------
1. 프로그램 표준 라이선스 (MIT License)
--------------------------------------------------
Copyright (c) 2026 AhBiYout

이 소프트웨어의 복제본과 관련된 문서 파일(이하 "소프트웨어")을 획득하는 모든 사람에게 소프트웨어를 제한 없이 사용할 수 있는 권한을 부여합니다. 여기에는 소프트웨어의 사본을 사용, 복제, 수정, 병합, 게시, 배포, 서브라이선스 부여 및/또는 판매할 수 있는 권한이 포함되며, 이를 위해 다음 조건을 충족해야 합니다:

상기 저작권 고시와 본 허용 고시가 소프트웨어의 모든 복제본 또는 상당 부분에 포함되어야 합니다.

소프트웨어는 "있는 그대로" 제공되며, 상품성, 특정 목적에의 적합성 및 비침해에 대한 보증을 포함하되 이에 국한되지 않고 명시적이거나 묵시적인 어떠한 보증도 제공하지 않습니다. 저작권자는 소프트웨어 사용과 관련하여 발생하는 어떠한 청구, 손해 또는 기타 책임에 대해 책임을 지지 않습니다.

--------------------------------------------------
2. 사용된 네이티브 엔진 및 런타임 구성
--------------------------------------------------
본 소프트웨어는 C++20 Win32 네이티브 프레임과 Microsoft Edge WebView2 기반 상용 v3.0 아키텍처로 구동됩니다:

■ Win32WebView2Host & System Tray Engine
  - 사용 목적: 윈도우 작업 표시줄 시스템 트레이 백그라운드 상주 및 퀵 메뉴 제어

■ NetV3Transport & Winsock2 Engine
  - 사용 목적: TCP 9988 원격 제어 및 UDP 9986 비콘/WOL 패킷 송수신

■ CryptoV3 & Hardware Telemetry
  - 사용 목적: HMAC-SHA256 서명 검증, 리플레이 방지 및 OS 전원/하드웨어 상태 계측

설치를 계속 진행하시면, 상위 라이선스 계약서와 고지사항에 동의하시는 것으로 간주됩니다.`
                )}
              </div>

              <div className="text-center text-[13.5px] text-rose-400 font-bold mb-3">
                {licenseModalLang === 'en' ? 'Active timer has been stopped due to license viewing.' : '고지서 열람으로 인해 가동 중이던 타이머가 즉시 정지되었습니다.'}
              </div>

              <button
                onClick={() => setIsLicenseOpen(false)}
                className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[13.5px] cursor-pointer transition-colors"
              >
                {licenseModalLang === 'en' ? 'OK' : '확인'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Settings Modal Dialog (Buffered Changes with Cancel / Confirm) */}
      <AnimatePresence>
        {isSettingsOpen && draftSettings && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 select-none">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleCancelSettings}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            />

            {/* Modal Body */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: "spring", duration: 0.3 }}
              className={`relative w-full max-w-[506px] rounded-2xl border border-gray-500/20 p-5 shadow-2xl flex flex-col gap-3.5 overflow-hidden z-10 ${currentThemeConfig.windowBg} ${currentThemeConfig.text}`}
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-gray-500/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-blue-400" />
                  <span className="font-bold text-[13.5px]">{lang === 'en' ? 'Preferences & Customization' : '환경 설정 및 맞춤화'}</span>
                  <span className="text-[13.5px] px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-400 font-mono font-semibold border border-blue-500/30">
                    v{APP_VERSION}
                  </span>
                </div>
                <button
                  onClick={handleCancelSettings}
                  className="p-1 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white cursor-pointer"
                  title={lang === 'en' ? 'Cancel & Close' : '취소 후 닫기'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="flex flex-col gap-3 max-h-[460px] overflow-y-auto pr-1">
                {/* 0. Language Auto-Detection & Manual Override */}
                <div className="flex flex-col gap-1.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">
                      {lang === 'en' ? 'Display & Script Language' : '화면 및 생성 스크립트 언어'}
                    </span>
                    <span className="text-[10.5px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/30 font-mono">
                      {langSource === 'auto'
                        ? (lang === 'en' ? 'Auto-Detected' : '브라우저 자동 감지')
                        : (lang === 'en' ? 'Manual Selection' : '사용자 수동 설정')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <button
                      type="button"
                      onClick={() => handleLangChange('ko')}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                        lang === 'ko'
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:bg-gray-700'
                      }`}
                    >
                      한국어 (KO)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLangChange('en')}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                        lang === 'en'
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:bg-gray-700'
                      }`}
                    >
                      English (EN)
                    </button>
                    <button
                      type="button"
                      onClick={handleResetLangAuto}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {lang === 'en' ? 'Auto Reset' : '자동 감지'}
                    </button>
                  </div>
                </div>

                {/* 1. Theme Selection */}
                <div className="flex flex-col gap-1.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">{lang === 'en' ? 'Theme Style (Pull-down)' : '테마 스타일 (풀다운)'}</span>
                  <div className="relative mt-0.5">
                    <select
                      value={draftSettings.theme}
                      onChange={(e) => setDraftSettings({ ...draftSettings, theme: e.target.value as ThemeType })}
                      className="w-full bg-gray-800/90 border border-gray-700 hover:border-blue-500/70 rounded-lg px-3 py-2 text-xs font-bold text-gray-200 appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-8 shadow-inner"
                    >
                      <option value="dark" className="bg-gray-900">{lang === 'en' ? 'Fluent Dark (Modern Dark)' : '다크 (Fluent Dark - 현대적 어두운 테마)'}</option>
                      <option value="gray" className="bg-gray-900">{lang === 'en' ? 'Simple Gray (Balanced Neutral Slate)' : '그레이 (Simple Gray - 차분한 뉴트럴 슬레이트)'}</option>
                      <option value="white" className="bg-gray-900">{lang === 'en' ? 'Clean White (Bright Modern Minimalist)' : '화이트 (Clean White - 깔끔하고 밝은 미니멀 테마)'}</option>
                      <option value="beige" className="bg-gray-900">{lang === 'en' ? 'Cozy Beige (Default Warm & Soft Amber)' : '베이지 (Cozy Beige - 기본 따뜻한 웜톤 테마)'}</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* 2. Sound & Hourly Chime (Pixabay Curated Alarm & Notification Sound Effects) */}
                <div className="flex flex-col gap-2.5 p-3.5 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[13.5px] font-bold text-emerald-400 flex items-center gap-1.5">
                      {lang === 'en' ? 'Sound & Alerts (Soundbank)' : '효과음 & 알림 사운드 뱅크'}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-300/80 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      {draftSettings.soundVolume}% Vol
                    </span>
                  </div>

                  {/* Volume Slider & Mute Toggle */}
                  <div className="flex items-center gap-3 bg-black/20 p-2 rounded-lg border border-gray-500/10">
                    <button
                      onClick={() => {
                        const newVol = draftSettings.soundVolume === 0 ? 80 : 0;
                        setDraftSettings({ ...draftSettings, soundVolume: newVol });
                        soundEngine.setVolume(newVol);
                      }}
                      className="p-1 rounded hover:bg-white/10 text-gray-300 text-xs font-bold"
                      title={lang === 'en' ? 'Mute / Unmute' : '음소거 / 해제'}
                    >
                      {draftSettings.soundVolume === 0 ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={draftSettings.soundVolume}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setDraftSettings({ ...draftSettings, soundVolume: val });
                        soundEngine.setVolume(val);
                      }}
                      className="w-full accent-emerald-500 cursor-pointer h-1.5 bg-gray-700 rounded-lg"
                    />
                    <span className="text-[11px] font-mono text-gray-300 min-w-[32px] text-right">
                      {draftSettings.soundVolume}%
                    </span>
                  </div>

                  {/* Sound Theme Selection Pull-down */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-gray-300 font-semibold">
                      <span>{lang === 'en' ? 'Sound Theme Preset (Pull-down):' : '알림음 테마 선택 (드롭다운 / 풀다운):'}</span>
                      <span className="text-[10px] text-emerald-400 font-mono">
                        {lang === 'en' ? SOUND_THEMES.find(t => t.id === draftSettings.soundTheme)?.nameEn : SOUND_THEMES.find(t => t.id === draftSettings.soundTheme)?.nameKo}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <select
                          value={draftSettings.soundTheme}
                          onChange={(e) => {
                            const newTh = e.target.value as SoundTheme;
                            setDraftSettings({ ...draftSettings, soundTheme: newTh });
                            soundEngine.play(newTh, 'preview');
                          }}
                          className="w-full bg-gray-800/90 border border-gray-700 hover:border-emerald-500/70 rounded-lg px-3 py-2 text-xs font-bold text-gray-100 appearance-none focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer pl-8 pr-8 shadow-inner"
                        >
                          {SOUND_THEMES.map((th) => (
                            <option key={th.id} value={th.id} className="bg-gray-900 text-gray-100 py-1 font-medium">
                              {lang === 'en' ? th.nameEn : th.nameKo} ({th.id}) - {lang === 'en' ? th.descEn : th.descKo}
                            </option>
                          ))}
                        </select>
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <button
                        type="button"
                        onClick={() => soundEngine.play(draftSettings.soundTheme, 'timerAlarm')}
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow shrink-0"
                        title={lang === 'en' ? 'Play Test Selected Alarm Sound' : '선택된 알림음 즉시 테스트 재생'}
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>{lang === 'en' ? 'Play Test' : 'Play Test (테스트 재생)'}</span>
                      </button>
                    </div>
                    <div className="text-[10px] text-gray-400 pl-1">
                      {lang === 'en' ? SOUND_THEMES.find(t => t.id === draftSettings.soundTheme)?.descEn : SOUND_THEMES.find(t => t.id === draftSettings.soundTheme)?.descKo}
                    </div>
                  </div>

                  {/* Sound Trigger Audition Test Hub (Pull-down) */}
                  <div className="bg-black/20 p-2.5 rounded-lg border border-gray-500/10 space-y-1.5">
                    <span className="text-[11px] text-gray-300 font-bold flex items-center gap-1">
                      {lang === 'en' ? 'Sound Trigger Preview Test (Pull-down):' : '상황별 알림음 동작 테스트 (풀다운):'}
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <select
                          value={webSoundTestTrigger}
                          onChange={(e) => setWebSoundTestTrigger(e.target.value as any)}
                          className="w-full bg-gray-800/90 border border-gray-700 hover:border-blue-500/70 rounded-lg px-3 py-2 text-xs text-gray-200 appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-8 font-medium shadow-inner"
                        >
                          <option value="preview" className="bg-gray-900">1. {lang === 'en' ? 'Theme Signature Preview' : '테마 대표 시그니처 톤 (미리듣기)'}</option>
                          <option value="warningTick" className="bg-gray-900">2. {lang === 'en' ? '10s Countdown Warning Tick' : '10초 카운트다운 틱 경고음 (Tick)'}</option>
                          <option value="hourlyChime" className="bg-gray-900">3. {lang === 'en' ? 'Hourly Clock Chime (00 Min)' : '매시 정각 시계탑 차임벨 (00분 정각)'}</option>
                          <option value="timerAlarm" className="bg-gray-900">4. {lang === 'en' ? 'Timer Alarm / Finish Alert' : '타이머 만료 알람 경보음 (Alarm)'}</option>
                          <option value="actionSuccess" className="bg-gray-900">5. {lang === 'en' ? 'Operation Success Chime' : '전원 명령 실행 및 작업 완료음'}</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <button
                        type="button"
                        onClick={() => soundEngine.play(draftSettings.soundTheme, webSoundTestTrigger)}
                        className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow shrink-0"
                      >
                        <Play className="w-3 h-3 fill-white" />
                        <span>{lang === 'en' ? 'Test Play' : '테스트 재생'}</span>
                      </button>
                    </div>
                  </div>

                  {/* UI Interaction Sound Feedback Toggle */}
                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10 mt-1">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-300 flex items-center gap-1 font-medium">
                        {lang === 'en' ? 'UI Sound Effects & Button Feedback' : 'UI 조작 및 버튼 클릭 효과음 (피드백)'}
                      </span>
                      <span className="text-[9px] text-gray-400 pl-4">
                        {lang === 'en'
                          ? 'Plays pleasant acoustic click sounds on button presses and actions.'
                          : '버튼 클릭, 타이머 제어, 스케줄 작업 등록 시 상황별 효과음을 재생합니다.'}
                      </span>
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draftSettings.soundFeedbackEnabled}
                        onChange={(e) => {
                          setDraftSettings({ ...draftSettings, soundFeedbackEnabled: e.target.checked });
                          if (e.target.checked) soundEngine.play(draftSettings.soundTheme, 'buttonClick');
                        }}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                  </div>

                  {/* Hourly Chime Toggle */}
                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10 mt-1">
                    <span className="text-[10px] text-gray-300 flex items-center gap-1">
                      {lang === 'en' ? 'Hourly Chime Notification (Every 00 Min)' : '매 정각 알림 기능 (시계 종소리)'}
                    </span>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draftSettings.hourlyChime}
                        onChange={(e) => setDraftSettings({ ...draftSettings, hourlyChime: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                  </div>

                  {/* Startup Tasks Alert Toggle */}
                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10">
                    <span className="text-[10px] text-gray-300 flex items-center gap-1">
                      {lang === 'en' ? 'Tray Briefing for Today Tasks on Startup' : '컴퓨터 부팅/시작 시 오늘 예약 작업 트레이 브리핑'}
                    </span>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draftSettings.startupTasksAlert}
                        onChange={(e) => setDraftSettings({ ...draftSettings, startupTasksAlert: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  {/* Low Battery Warning (<15%) on Active Timer Toggle */}
                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-300 flex items-center gap-1 font-medium">
                        {lang === 'en' ? 'Low Battery Alert (<15%) on Active Timer' : '타이머 가동 중 배터리 15% 이하 시 지속적 알림(토스트)'}
                      </span>
                      <span className="text-[9px] text-gray-400 pl-4">
                        {lang === 'en'
                          ? 'Shows a persistent warning toast prompting AC power connection if battery drops below 15%.'
                          : '타이머 또는 전원 예약 가동 중 배터리가 15% 이하로 떨어지면 충전기 연결을 유도하는 지속형 토스트를 표시합니다.'}
                      </span>
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={draftSettings.lowBatteryAlert}
                        onChange={(e) => setDraftSettings({ ...draftSettings, lowBatteryAlert: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-amber-600"></div>
                    </label>
                  </div>

                  {/* Power Saving Mode Toggle (<20% battery auto dimming & opacity reduction) */}
                  <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-300 flex items-center gap-1 font-medium">
                        {lang === 'en' ? 'Smart Power Saving Mode (<20% Battery)' : '스마트 절전 모드 (배터리 20% 이하 시 자동 절전)'}
                      </span>
                      <span className="text-[9px] text-gray-400 pl-4">
                        {lang === 'en'
                          ? 'Automatically reduces widget opacity and dims background animations when battery drops below 20% to conserve power.'
                          : '배터리 잔량이 20% 이하로 떨어지면 위젯 투명도를 자동으로 낮추고 배경 애니메이션을 어둡게 감쇠하여 배터리 소모를 억제합니다.'}
                      </span>
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={draftSettings.powerSavingMode}
                        onChange={(e) => setDraftSettings({ ...draftSettings, powerSavingMode: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
                    </label>
                  </div>
                </div>

                {/* 3. Compact Floating Widget Designs & Size Controls */}
                <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <span className="text-[13.5px] font-bold text-indigo-400 flex items-center gap-1">{lang === 'en' ? 'Compact Widget Style & Size' : '상단고정창 디자인 및 크기 조절'}</span>
                  
                  {/* Design Preset Selector (Clean Pull-down) */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[13.5px] text-gray-400">
                      {lang === 'en' ? 'Window Style (Pull-down)' : '창 디자인 스타일 (드롭다운 / 풀다운)'}
                    </span>
                    <div className="relative">
                      <select
                        value={draftSettings.widgetDesign}
                        onChange={(e) => setDraftSettings({ ...draftSettings, widgetDesign: e.target.value as CompactWidgetDesign })}
                        className="w-full bg-gray-800/90 border border-gray-700 hover:border-indigo-500/70 rounded-lg px-3 py-2 text-xs font-bold text-gray-200 appearance-none focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer pr-8 shadow-inner"
                      >
                        <option value="standard" className="bg-gray-900">{lang === 'en' ? 'Neon Ring (Circular Indicator)' : '네온 링 (Neon Ring - 미려한 원형 인디케이터)'}</option>
                        <option value="cyber_hud" className="bg-gray-900">{lang === 'en' ? 'Cyber HUD (Futuristic Terminal)' : '사이버 HUD (Cyber HUD - 네온 사이버펑크 디스플레이)'}</option>
                        <option value="minimal_bar" className="bg-gray-900">{lang === 'en' ? 'Slim Bar (Ultra Compact)' : '슬림 바 (Slim Bar - 공간 절약형 미니멀 바)'}</option>
                        <option value="retro_led" className="bg-gray-900">{lang === 'en' ? 'Retro LED (Digital Clock)' : '레트로 LED (Retro LED - 클래식 디지털 세그먼트)'}</option>
                        <option value="clean_card" className="bg-gray-900">{lang === 'en' ? 'Clean Card (Flat Simple)' : '클린 카드 (Clean Card - 정돈된 미니멀 플랫 카드)'}</option>
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  {/* Widget Width Slider */}
                  <div className="flex items-center justify-between gap-4 pt-1">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Widget Width' : '상단창 너비'}</span>
                    <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                      <input
                        type="range"
                        min={260}
                        max={460}
                        step={10}
                        value={draftSettings.widgetWidth}
                        onChange={(e) => setDraftSettings({ ...draftSettings, widgetWidth: parseInt(e.target.value) })}
                        className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                      />
                      <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">{draftSettings.widgetWidth}px</span>
                    </div>
                  </div>

                  {/* Clock Font Size Slider */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Clock Font Size' : '시계 글자 크기'}</span>
                    <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                      <input
                        type="range"
                        min={8}
                        max={28}
                        step={1}
                        value={draftSettings.clockFontSize}
                        onChange={(e) => setDraftSettings({ ...draftSettings, clockFontSize: parseInt(e.target.value) })}
                        className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                      />
                      <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">{draftSettings.clockFontSize}px</span>
                    </div>
                  </div>

                  {/* Timer Font Size Slider */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Timer Font Size' : '타이머 글자 크기'}</span>
                    <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                      <input
                        type="range"
                        min={16}
                        max={36}
                        step={2}
                        value={draftSettings.timerFontSize}
                        onChange={(e) => setDraftSettings({ ...draftSettings, timerFontSize: parseInt(e.target.value) })}
                        className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                      />
                      <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">{draftSettings.timerFontSize}px</span>
                    </div>
                  </div>

                  {/* Show Current Time Checkbox */}
                  <div className="flex items-center justify-between gap-4 pt-1">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Show Clock in Widget' : '위젯 내 현재 시간표시'}</span>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draftSettings.showCurrentTimeCompact}
                        onChange={(e) => setDraftSettings({ ...draftSettings, showCurrentTimeCompact: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  {/* Widget Opacity */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Widget Opacity' : '위젯 투명도'}</span>
                    <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                      <input
                        type="range"
                        min={30}
                        max={100}
                        step={5}
                        value={draftSettings.widgetOpacity}
                        onChange={(e) => setDraftSettings({ ...draftSettings, widgetOpacity: parseInt(e.target.value) })}
                        className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                      />
                      <span className="font-mono text-blue-500 font-bold text-[13.5px] shrink-0 w-9 text-right">{draftSettings.widgetOpacity}%</span>
                    </div>
                  </div>
                </div>

                {/* 4. Window opacity & Font settings */}
                <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <span className="text-[13.5px] font-bold text-rose-400 flex items-center gap-1">{lang === 'en' ? 'Main Window settings' : '메인창 설정'}</span>
                  <div className="flex items-center justify-between gap-4 mt-1">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Window Opacity' : '창 투명도'}</span>
                    <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                      <input
                        type="range"
                        min={20}
                        max={100}
                        step={5}
                        value={draftSettings.mainOpacity}
                        onChange={(e) => setDraftSettings({ ...draftSettings, mainOpacity: parseInt(e.target.value) })}
                        className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                      />
                      <span className="font-mono text-indigo-500 font-bold text-[13.5px] shrink-0 w-9 text-right">{draftSettings.mainOpacity}%</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Font Family' : '폰트 선택'}</span>
                    <select
                      value={draftSettings.selectedFont}
                      onChange={(e) => setDraftSettings({ ...draftSettings, selectedFont: e.target.value })}
                      className="bg-gray-800 text-gray-300 text-[13.5px] rounded px-1.5 py-1 border border-gray-700 focus:outline-none focus:border-blue-500"
                    >
                      <option value="font-sans">Inter (Sans-Serif)</option>
                      <option value="font-segoe">{lang === 'en' ? 'Segoe UI (Windows System)' : 'Segoe UI (윈도우 기본)'}</option>
                      <option value="font-malgun">{lang === 'en' ? 'Malgun Gothic (Windows)' : '맑은 고딕 (윈도우 기본)'}</option>
                      <option value="font-dotum">{lang === 'en' ? 'Dotum (Windows)' : '돋움 (윈도우 기본)'}</option>
                      <option value="font-gulim">{lang === 'en' ? 'Gulim (Windows)' : '굴림 (윈도우 기본)'}</option>
                      <option value="font-batang">{lang === 'en' ? 'Batang (Windows)' : '바탕 (윈도우 기본)'}</option>
                      <option value="font-gungsuh">{lang === 'en' ? 'Gungsuh (Windows)' : '궁서 (윈도우 기본)'}</option>
                      <option value="font-consolas">{lang === 'en' ? 'Consolas (Windows Mono)' : 'Consolas (윈도우 코딩용)'}</option>
                      <option value="font-display">Space Grotesk (Tech)</option>
                      <option value="font-mono">JetBrains Mono (Coding)</option>
                      <option value="font-serif">{lang === 'en' ? 'Myeongjo (Serif)' : '나눔명조 (세리프)'}</option>
                      <option value="font-arial">Arial (Standard)</option>
                      <option value="font-tahoma">Tahoma (Windows)</option>
                      <option value="font-calibri">Calibri (Windows)</option>
                    </select>
                  </div>
                </div>

                {/* 5. Reservation Alert Settings */}
                <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <span className="text-[13.5px] font-bold text-amber-400 flex items-center gap-1">{lang === 'en' ? 'Reservation Warning Delay' : '예약작업 안내 대기 시간'}</span>
                  <div className="flex items-center justify-between gap-4 mt-1">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Warning Countdown' : '안내 대기시간'}</span>
                    <select
                      value={draftSettings.graceSeconds}
                      onChange={(e) => setDraftSettings({ ...draftSettings, graceSeconds: parseInt(e.target.value) })}
                      className="bg-gray-800 text-gray-300 text-[13.5px] rounded px-1.5 py-1 border border-gray-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                      <option value="5">5{lang === 'en' ? ' seconds' : '초'}</option>
                      <option value="10">10{lang === 'en' ? ' seconds' : '초'}</option>
                      <option value="20">20{lang === 'en' ? ' seconds' : '초'}</option>
                      <option value="30">30{lang === 'en' ? ' seconds' : '초'}</option>
                      <option value="60">1{lang === 'en' ? ' minute' : '분'}</option>
                      <option value="180">3{lang === 'en' ? ' minutes' : '분'}</option>
                      <option value="300">5{lang === 'en' ? ' minutes' : '분'}</option>
                    </select>
                  </div>
                </div>

                {/* 6. Force Close Running Apps Flag (/f Parameter) */}
                <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <span className="text-[13.5px] font-bold text-rose-400 flex items-center gap-1">{lang === 'en' ? 'Force Close Running Programs (/f Parameter)' : '실행 중인 프로그램 강제 종료 (/f 파라미터)'}</span>
                  <p className="text-[13.5px] text-gray-400 leading-relaxed">
                    {lang === 'en'
                      ? 'Appends Windows /f parameter to system shutdown/restart. Forces running apps or unsaved prompt dialogs to close without freezing or halting the power action. (Default: Enabled)'
                      : '컴퓨터 종료/재시작 시 저장 확인 창이나 응답 없는 프로그램이 있더라도 시스템 제어가 중단되지 않도록 Windows /f 파라미터를 강제 적용합니다. (기본: 옵션 활성화 상태)'}
                  </p>
                  <label className="flex items-center gap-2 cursor-pointer mt-0.5">
                    <input
                      type="checkbox"
                      checked={draftSettings.forceCloseEnabled}
                      onChange={(e) => setDraftSettings({ ...draftSettings, forceCloseEnabled: e.target.checked })}
                      className="rounded border-gray-600 text-rose-600 focus:ring-0 cursor-pointer"
                    />
                    <span className="text-[13.5px] text-gray-200 font-semibold">
                      {lang === 'en' ? 'Enable Force Close (/f) by default' : '실행 중인 프로그램 강제 종료 (/f) 활성화 (기본 권장)'}
                    </span>
                  </label>
                </div>

                {/* 7. Auto-Lock Desktop Session on Idle while Timer Active */}
                <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">{lang === 'en' ? 'Auto-Lock Desktop on Idle (Timer Running)' : '타이머 가동 중 유휴 시 자동 화면 잠금'}</span>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={draftSettings.idleLockEnabled}
                        onChange={(e) => setDraftSettings({ ...draftSettings, idleLockEnabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>
                  <p className="text-[12.5px] text-gray-400 leading-relaxed">
                    {lang === 'en'
                      ? 'Automatically locks the desktop session (Win + L) if no user input (mouse/keyboard) is detected for the specified timeout while a timer is active.'
                      : '타이머 또는 전원 예약이 가동 중일 때 지정된 시간 동안 마우스/키보드 입력이 없으면(자리 비움) 윈도우 데스크톱 세션을 자동으로 안전하게 잠급니다.'}
                  </p>
                  <div className="flex items-center justify-between gap-4 mt-1 pt-1 border-t border-gray-500/10">
                    <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Idle Timeout' : '유휴 감지 시간'}</span>
                    <select
                      value={draftSettings.idleLockMinutes}
                      onChange={(e) => setDraftSettings({ ...draftSettings, idleLockMinutes: parseInt(e.target.value, 10) })}
                      disabled={!draftSettings.idleLockEnabled}
                      className={`bg-gray-800 text-gray-300 text-[13.5px] rounded px-2 py-1 border border-gray-700 focus:outline-none focus:border-blue-500 cursor-pointer ${!draftSettings.idleLockEnabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <option value="1">1{lang === 'en' ? ' minute' : '분'}</option>
                      <option value="2">2{lang === 'en' ? ' minutes' : '분'}</option>
                      <option value="3">3{lang === 'en' ? ' minutes' : '분'}</option>
                      <option value="5">5{lang === 'en' ? ' minutes' : '분 (기본)'}</option>
                      <option value="10">10{lang === 'en' ? ' minutes' : '분'}</option>
                      <option value="15">15{lang === 'en' ? ' minutes' : '분'}</option>
                      <option value="30">30{lang === 'en' ? ' minutes' : '분'}</option>
                    </select>
                  </div>
                </div>

                {/* 8. Network Remote Security (TCP 9988 & Host Auth Token) */}
                <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[13.5px] font-bold text-cyan-400 flex items-center gap-1">{lang === 'en' ? 'Network Remote Security (TCP 9988)' : '네트워크 원격 제어 보안 (TCP 9988)'}</span>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={draftSettings.networkReceiveEnabled}
                        onChange={(e) => setDraftSettings({ ...draftSettings, networkReceiveEnabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-cyan-600"></div>
                    </label>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[12px] text-gray-400">
                      {lang === 'en' ? 'Update Site Secret (HMAC-SHA256, 8+ chars)' : '사이트 시크릿 변경 (HMAC-SHA256 검증용, 8자+)'}
                    </span>
                    <input
                      type="password"
                      value={draftSettings.hostAuthToken}
                      onChange={(e) => setDraftSettings({ ...draftSettings, hostAuthToken: e.target.value })}
                      placeholder={lang === 'en' ? 'Enter 8+ chars to rotate (leave blank to keep)' : '변경 시 8자+ 입력 (비워두면 기존 키 유지)'}
                      className="w-full bg-gray-800 text-gray-200 text-xs font-mono rounded px-2.5 py-1.5 border border-gray-700 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              </div>

              {/* Confirm / Cancel Buttons */}
              <div className="grid grid-cols-2 gap-2 mt-1">
                <button
                  onClick={handleCancelSettings}
                  className="py-2 rounded-xl bg-gray-700 hover:bg-gray-600 text-gray-200 font-semibold text-[13.5px] cursor-pointer transition-all"
                >
                  {lang === 'en' ? 'Cancel' : '취소'}
                </button>
                <button
                  onClick={handleConfirmSettings}
                  className="py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[13.5px] cursor-pointer transition-all shadow-md active:scale-[0.98]"
                >
                  {lang === 'en' ? 'Confirm & Apply' : '확인 (적용)'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Full-screen Desktop Session Lock Overlay */}
      <AnimatePresence>
        {isDesktopLocked && (
          <motion.div
            initial={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)' }}
            exit={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            transition={{ duration: 0.35 }}
            className="fixed inset-0 z-[99999] bg-slate-950/85 flex flex-col items-center justify-center p-6 text-white select-none overflow-hidden"
          >
            {/* Background subtle radial glow */}
            <div className="absolute w-[520px] h-[520px] bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              transition={{ type: "spring", stiffness: 300, damping: 25 }}
              className="relative z-10 flex flex-col items-center text-center max-w-md w-full p-8 rounded-3xl bg-slate-900/85 border border-slate-700/60 shadow-2xl backdrop-blur-md"
            >
              {/* Lock Icon */}
              <div className="w-16 h-16 rounded-2xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center mb-4 text-blue-400 shadow-inner">
                <ShieldAlert className="w-8 h-8 animate-pulse" />
              </div>

              {/* Time display */}
              <div className="text-4xl font-bold font-mono tracking-tight text-slate-100 mb-1">
                {currentTimeText || new Date().toLocaleTimeString()}
              </div>
              <div className="text-xs font-semibold text-slate-400 mb-5">
                {new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </div>

              {/* Status & message */}
              <div className="px-3 py-1 bg-amber-500/20 border border-amber-500/40 rounded-full text-amber-300 text-xs font-bold mb-3 flex items-center gap-1.5">
                <span>{lang === 'en' ? 'Desktop Session Locked' : '데스크톱 세션 잠김'}</span>
              </div>
              <p className="text-xs text-slate-300 mb-6 leading-relaxed">
                {lang === 'en'
                  ? `System was idle for ${idleLockMinutes} min while timer is running. Session protected.`
                  : `타이머 가동 중 ${idleLockMinutes}분 동안 활동이 없어 화면이 안전하게 보호되었습니다.`}
              </p>

              {/* Unlock Button */}
              <button
                onClick={() => {
                  setIsDesktopLocked(false);
                  lastUserActivityRef.current = Date.now();
                  if (soundEnabled) {
                    soundEngine.play(soundTheme, 'actionSuccess');
                  }
                  if (lang === 'en') {
                    addLog('[Session Unlocked] Desktop session unlocked.');
                  } else {
                    addLog('[세션 잠금 해제] 데스크톱 세션 잠금이 정상 해제되었습니다.');
                  }
                }}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded-xl shadow-lg transition-all transform active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <span>{lang === 'en' ? 'Unlock Session (Click or Press Enter)' : '데스크톱 잠금 해제 (클릭 또는 Enter)'}</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
