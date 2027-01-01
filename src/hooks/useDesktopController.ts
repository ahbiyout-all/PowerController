import React, { useEffect, useRef, useState } from 'react';
import {
  HostControlBridge,
  LabDevice,
  SoundTheme,
  ThemeType,
} from '../types';
import { soundEngine } from '../utils/soundEngine';
import { useGitHubReleaseCheck } from '../components/GitHubUpdateBanner';
import { isCppWebView2Runtime, NativeAppRole, postCppHostRpc } from '../utils/cppWebViewBridge';
import {
  AppLang,
  getInitialLanguage,
  saveLanguagePreference,
  clearLanguagePreference,
} from '../utils/i18n';
import { useBackupRestoreSync } from './useBackupRestoreSync';
import { useDesktopHostPrefs } from './useDesktopHostPrefs';
import { useDesktopSoundPrefs } from './useDesktopSoundPrefs';
import { useDesktopIdleLock } from './useDesktopIdleLock';
import { useDesktopHostSync } from './useDesktopHostSync';
import { useDesktopTimerState } from './useDesktopTimerState';
import { useDesktopRulesAndEco } from './useDesktopRulesAndEco';
import { loadAutoUpdatePrefs } from '../utils/updateHelpers';
import { loadScheduleExceptions } from '../utils/schedulerHolidays';
import { loadPreShutdownGuards } from '../utils/preShutdownGuards';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import type { SystemTelemetrySnapshot } from './useSystemTelemetry';
import {
  ScheduleRuleItem,
  serializeRulesForCpp,
  buildDefaultDesktopLogs,
  formatDigitalTime,
  getDesktopThemeClasses,
} from '../utils/desktopHelpers';

export type DesktopWindowType = 'main' | 'network';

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
  systemStatus?: SystemTelemetrySnapshot | null;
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
  onNetworkReceiveChange?: (enabled: boolean) => boolean | void | Promise<boolean | void>;
  onForceCloseChange?: (enabled: boolean) => void;
  onPowerSavingChange?: (enabled: boolean) => void;
  onIdleLockEnabledChange?: (enabled: boolean) => void;
  onIdleLockMinutesChange?: (minutes: number) => void;
  onAlarmClockSettingsChange?: (next: AlarmClockSettings) => void;
  propHostAuthToken?: string;
  onHostAuthTokenChange?: (token: string) => void;
  propSchedulerAuthToken?: string;
  onSchedulerAuthTokenChange?: (token: string) => void;
  propMasterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (key: string) => void;
  hostControl?: HostControlBridge;
  requestedTab?: { tab: 'control' | 'scheduler' | 'history' | 'settings'; nonce: number } | null;
  onTimerActiveChange?: (active: boolean) => void;
  remoteHandlersRef?: React.MutableRefObject<{
    lockDesktop: () => void;
    setPowerMode: (mode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm') => void;
    setTimerIdle: () => void;
  } | null>;
}

export function useDesktopController({
  lockedRole = null,
  propLang,
  onLangChange,
  propLangSource,
  onResetLangAuto,
  battery,
  systemStatus = null,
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
  onForceCloseChange,
  onPowerSavingChange,
  onIdleLockEnabledChange,
  onIdleLockMinutesChange,
  onAlarmClockSettingsChange,
  propHostAuthToken,
  onHostAuthTokenChange,
  propSchedulerAuthToken,
  onSchedulerAuthTokenChange,
  propMasterRecoveryKey,
  onMasterRecoveryKeyChange,
  requestedTab = null,
  onTimerActiveChange,
  remoteHandlersRef,
}: UseDesktopControllerParams) {
  const [currentLang, setCurrentLang] = useState<AppLang>(() => propLang || getInitialLanguage().lang);
  const [internalLangSource, setInternalLangSource] = useState<'auto' | 'manual'>(
    () => propLangSource || getInitialLanguage().source
  );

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
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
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

  const [activeTab, setActiveTab] = useState<'control' | 'scheduler' | 'history' | 'settings'>('control');
  useEffect(() => {
    if (requestedTab && (lockedRole !== 'scheduler' || activeApp === 'main')) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab?.nonce]);

  const hostPrefs = useDesktopHostPrefs({
    propNetworkReceive,
    onNetworkReceiveChange,
    onForceCloseChange,
    onAlarmClockSettingsChange,
    propHostAuthToken,
    onHostAuthTokenChange,
    propSchedulerAuthToken,
    onSchedulerAuthTokenChange,
    propMasterRecoveryKey,
    onMasterRecoveryKeyChange,
    L,
    showInAppToast,
  });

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
    checkError: updateCheckError,
    manifestWarning: updateManifestWarning,
    showModal: showUpdateModal,
    setShowModal: setShowUpdateModal,
    confirmOnOpen: updateConfirmOnOpen,
    setConfirmOnOpen: setUpdateConfirmOnOpen,
    dismissed: updateBannerDismissed,
    setDismissed: setUpdateBannerDismissed,
    checkUpdate,
    autoUpdatePrefs,
    setAutoCheckOnStartup,
    skipVersion: skipUpdateVersion,
    clearSkippedVersion: clearSkippedUpdateVersion,
    applyExternalRelease,
  } = useGitHubReleaseCheck(true, updateAppRole);

  const applyExternalReleaseRef = useRef(applyExternalRelease);
  useEffect(() => {
    applyExternalReleaseRef.current = applyExternalRelease;
  }, [applyExternalRelease]);

  const sound = useDesktopSoundPrefs({
    propSoundTheme,
    onSoundThemeChange,
    propSoundVolume,
    onSoundVolumeChange,
    propHourlyChime,
    onHourlyChimeChange,
    propSoundFeedbackEnabled,
    onSoundFeedbackChange,
    isEn,
    L,
    showInAppToast,
  });

  const rulesAndEcoRef = useRef<React.Dispatch<React.SetStateAction<string[]>> | null>(null);
  const timerState = useDesktopTimerState({
    lockedRole,
    forceClose: hostPrefs.forceClose,
    isEn,
    L,
    currentSoundTheme: sound.currentSoundTheme,
    soundFeedbackEnabled: sound.soundFeedbackEnabled,
    systemStatus,
    playSoundEffect: sound.playSoundEffect,
    setLogs: (action) => rulesAndEcoRef.current?.(action),
    showInAppToast,
    onTimerActiveChange,
  });

  const idleLock = useDesktopIdleLock({
    isTimerRunning: timerState.isTimerRunning,
    currentSoundTheme: sound.currentSoundTheme,
    isEn,
    L,
    showInAppToast,
    onPowerSavingChange,
    onIdleLockEnabledChange,
    onIdleLockMinutesChange,
  });

  useEffect(() => {
    if (!remoteHandlersRef) return;
    remoteHandlersRef.current = {
      lockDesktop: () => {
        if (isCppWebView2Runtime()) {
          postCppHostRpc('lock_workstation');
        } else {
          showInAppToast(
            L(
              '웹 미리보기에서는 실제 Windows 세션 잠금(Win+L)을 실행할 수 없습니다.',
              'Browser preview cannot lock the Windows OS session (Win+L).'
            )
          );
        }
      },
      setPowerMode: (mode) => timerState.setPowerMode(mode),
      setTimerIdle: () => {
        timerState.targetEndMsRef.current = 0;
        timerState.setIsTimerRunning(false);
        timerState.setIsTimerPaused(false);
      },
    };
    return () => {
      remoteHandlersRef.current = null;
    };
  });

  const rulesAndEco = useDesktopRulesAndEco({
    lockedRole,
    currentLang,
    currentLangRef,
    isEn,
    L,
    currentSoundTheme: sound.currentSoundTheme,
    powerSavingToggle: idleLock.powerSavingToggle,
    isPowerSavingActive,
    battery,
    showInAppToast,
    onRuleBeforeTrigger: (rule) => timerState.checkAndDeferRule(rule.mode, rule.name),
    onRuleTriggerPreview: (rule) => timerState.triggerRulePreview(rule.mode, rule.name),
  });
  rulesAndEcoRef.current = rulesAndEco.setLogs;

  useBackupRestoreSync((snapshot) => {
    const p = snapshot.preferences;
    if (p.theme) setCurrentTheme(p.theme);
    if (p.lang) {
      setCurrentLang(p.lang);
      setInternalLangSource('manual');
    }
    if (p.soundTheme) sound.setCurrentSoundTheme(p.soundTheme);
    if (typeof p.soundVolume === 'number') {
      sound.setCurrentSoundVolume(p.soundVolume);
      soundEngine.setVolume(p.soundVolume);
    }
    if (typeof p.hourlyChime === 'boolean') sound.setCurrentHourlyChime(p.hourlyChime);
    if (typeof p.soundFeedbackEnabled === 'boolean') sound.setSoundFeedbackEnabled(p.soundFeedbackEnabled);
    if (typeof p.powerSavingMode === 'boolean') idleLock.setPowerSavingToggle(p.powerSavingMode);
    if (typeof p.idleLockEnabled === 'boolean') idleLock.setIdleLockEnabled(p.idleLockEnabled);
    if (typeof p.idleLockMinutes === 'number') idleLock.setIdleLockMinutes(p.idleLockMinutes);
    if (p.alarmClock) hostPrefs.setAlarmClockSettings(p.alarmClock);
    if (typeof p.forceCloseEnabled === 'boolean') {
      hostPrefs.setForceClose(p.forceCloseEnabled);
      if (isCppWebView2Runtime()) {
        postCppHostRpc('save_agent_prefs', { force_close: p.forceCloseEnabled });
      }
    }
    if (typeof p.autoCheckOnStartup === 'boolean') {
      setAutoCheckOnStartup(p.autoCheckOnStartup);
    } else {
      setAutoCheckOnStartup(loadAutoUpdatePrefs().autoCheckOnStartup);
    }

    const nextRules = snapshot.desktopSchedules as unknown as ScheduleRuleItem[];
    rulesAndEco.setRules(nextRules);
    const restoredExceptions = loadScheduleExceptions();
    rulesAndEco.setScheduleExceptions(restoredExceptions);
    if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
      postCppHostRpc('save_rules', { rules: serializeRulesForCpp(nextRules) });
      postCppHostRpc('save_schedule_exceptions', { exceptions: restoredExceptions });
      postCppHostRpc('save_pre_shutdown_guards', { guards: loadPreShutdownGuards() });
    }

    const ts = new Date().toLocaleTimeString(currentLangRef.current === 'en' ? 'en-US' : 'ko-KR');
    rulesAndEco.setLogs(prev => [
      currentLangRef.current === 'en'
        ? `[${ts}] [Backup Restore] Applied JSON backup live (${nextRules.length} desktop rule(s)).`
        : `[${ts}] [백업 복원] JSON 백업이 새로고침 없이 즉시 반영되었습니다 (데스크톱 규칙 ${nextRules.length}건).`,
      ...prev.slice(0, 49),
    ]);
  });

  const [internalLabDevices, setInternalLabDevices] = useState<LabDevice[]>([]);
  const [internalSelectedDeviceIPs, setInternalSelectedDeviceIPs] = useState<string[]>([]);
  const [internalRemoteControlLogs, setInternalRemoteControlLogs] = useState<string[]>(() => [
    currentLang === 'en'
      ? `[${new Date().toLocaleTimeString('en-US')}] [NetBeaconEngine] Remote control panel ready (awaiting command dispatch)`
      : `[${new Date().toLocaleTimeString('ko-KR')}] [NetBeaconEngine] 원격 제어판 초기화 완료 (선택된 디바이스 대상 명령 송출 대기 중)`,
  ]);

  const labDevices = propLabDevices ?? internalLabDevices;
  const setLabDevices = onLabDevicesChange ?? setInternalLabDevices;
  const selectedDeviceIPs = propSelectedIps ?? internalSelectedDeviceIPs;
  const setSelectedDeviceIPs = onSelectedIpsChange ?? setInternalSelectedDeviceIPs;
  const remoteControlLogs = propRemoteControlLogs ?? internalRemoteControlLogs;

  const appendRemoteLog = (line: string) => {
    if (onAppendRemoteLog) onAppendRemoteLog(line);
    else setInternalRemoteControlLogs(prev => [line, ...prev.slice(0, 59)]);
  };

  const clearRemoteLogs = () => {
    if (onClearRemoteLogs) onClearRemoteLogs();
    else {
      setInternalRemoteControlLogs([
        `[${new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR')}] ${L('콘솔 로그가 초기화되었습니다.', 'Console logs cleared.')}`,
      ]);
    }
  };

  useEffect(() => {
    setLabDevices(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const nextPaused = timerState.isTimerRunning && timerState.isTimerPaused;
      const nextRemaining = timerState.isTimerRunning ? timerState.remainingSeconds : 0;
      const nextMode = timerState.isTimerRunning ? timerState.powerMode : undefined;
      const next = prev.map(d => {
        if (!d.isSelf) return d;
        if (
          d.timerRunning === timerState.isTimerRunning &&
          d.timerPaused === nextPaused &&
          d.remainingSeconds === nextRemaining &&
          d.activeMode === nextMode
        ) {
          return d;
        }
        changed = true;
        return {
          ...d,
          timerRunning: timerState.isTimerRunning,
          timerPaused: nextPaused,
          remainingSeconds: nextRemaining,
          activeMode: nextMode,
        };
      });
      return changed ? next : prev;
    });
  }, [timerState.isTimerRunning, timerState.isTimerPaused, timerState.remainingSeconds, timerState.powerMode]);

  const hostSync = useDesktopHostSync({
    lockedRole,
    activeApp,
    showSettingsModal,
    isTimerRunning: timerState.isTimerRunning,
    isTimerPaused: timerState.isTimerPaused,
    powerMode: timerState.powerMode,
    remainingSecondsRef: timerState.remainingSecondsRef,
    targetEndMsRef: timerState.targetEndMsRef,
    currentLangRef,
    currentSoundThemeRef: sound.currentSoundThemeRef,
    applyExternalReleaseRef,
    setAutoStart: hostPrefs.setAutoStart,
    setBootToTray: hostPrefs.setBootToTray,
    setMinimizeToTray: hostPrefs.setMinimizeToTray,
    setForceClose: hostPrefs.setForceClose,
    setNetworkReceive: hostPrefs.setNetworkReceive,
    setRules: rulesAndEco.setRules,
    setScheduleExceptions: rulesAndEco.setScheduleExceptions,
    setLogs: rulesAndEco.setLogs,
    setIsTimerRunning: timerState.setIsTimerRunning,
    setIsTimerPaused: timerState.setIsTimerPaused,
    setRemainingSeconds: timerState.setRemainingSeconds,
    setTotalSeconds: timerState.setTotalSeconds,
    setPowerMode: timerState.setPowerMode,
    playSoundEffect: sound.playSoundEffect,
    L,
    showInAppToast,
    alarmClockSettings: hostPrefs.alarmClockSettings,
    setAlarmClockSettings: hostPrefs.setAlarmClockSettings,
    rules: rulesAndEco.rules,
    currentLang,
    isLight: themeClasses.isLight,
    defersUsedRef: timerState.defersUsedRef,
    onSyncGuardDefersUsed: timerState.syncDeferState,
    onApplyHostDeferralNotice: timerState.applyHostDeferralNotice,
    onClearDeferNotice: timerState.dismissDeferralBanner,
  });

  useEffect(() => {
    rulesAndEco.setLogs(prev => {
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
              : `[${new Date().toLocaleTimeString('ko-KR')}] [NetBeaconEngine] 원격 제어판 초기화 완료 (선택된 디바이스 대상 명령 송출 대기 중)`,
          ];
        }
        return prev;
      });
    }
  }, [currentLang]);

  useEffect(() => {
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { lang: currentLang });
    }
  }, [currentLang]);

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
    powerMode: timerState.powerMode,
    setPowerMode: timerState.setPowerMode,
    runType: timerState.runType,
    setRunType: timerState.setRunType,
    inputH: timerState.inputH,
    setInputH: timerState.setInputH,
    inputM: timerState.inputM,
    setInputM: timerState.setInputM,
    inputS: timerState.inputS,
    setInputS: timerState.setInputS,
    remainingSeconds: timerState.remainingSeconds,
    totalSeconds: timerState.totalSeconds,
    isTimerRunning: timerState.isTimerRunning,
    isTimerPaused: timerState.isTimerPaused,
    pairingState: hostSync.pairingState,
    autoStart: hostPrefs.autoStart,
    bootToTray: hostPrefs.bootToTray,
    minimizeToTray: hostPrefs.minimizeToTray,
    forceClose: hostPrefs.forceClose,
    alarmClockSettings: hostPrefs.alarmClockSettings,
    handleAlarmClockSettingsChange: hostPrefs.handleAlarmClockSettingsChange,
    networkReceive: hostPrefs.networkReceive,
    hostAuthToken: hostPrefs.hostAuthToken,
    setHostAuthToken: hostPrefs.setHostAuthToken,
    schedulerAuthToken: hostPrefs.schedulerAuthToken,
    setSchedulerAuthToken: hostPrefs.setSchedulerAuthToken,
    masterRecoveryKey: hostPrefs.masterRecoveryKey,
    setMasterRecoveryKey: hostPrefs.setMasterRecoveryKey,
    powerSavingToggle: idleLock.powerSavingToggle,
    setPowerSavingToggle: idleLock.setPowerSavingToggle,
    idleLockEnabled: idleLock.idleLockEnabled,
    setIdleLockEnabled: idleLock.setIdleLockEnabled,
    idleLockMinutes: idleLock.idleLockMinutes,
    setIdleLockMinutes: idleLock.setIdleLockMinutes,
    isDesktopLocked: idleLock.isDesktopLocked,
    setIsDesktopLocked: idleLock.setIsDesktopLocked,
    finalWarningDismissed: timerState.finalWarningDismissed,
    setFinalWarningDismissed: timerState.setFinalWarningDismissed,
    lastUserActivityRef: idleLock.lastUserActivityRef,
    showSettingsModal,
    setShowSettingsModal,
    settingsSecretDraft,
    setSettingsSecretDraft,
    secretStatus: hostSync.secretStatus,
    setSecretStatus: hostSync.setSecretStatus,
    refreshSecretStatus: hostSync.refreshSecretStatus,
    latestRelease,
    hasUpdate,
    isCheckingUpdates,
    updateCheckError,
    updateManifestWarning,
    showUpdateModal,
    setShowUpdateModal,
    updateConfirmOnOpen,
    setUpdateConfirmOnOpen,
    updateBannerDismissed,
    setUpdateBannerDismissed,
    checkUpdate,
    autoUpdatePrefs,
    setAutoCheckOnStartup,
    skipUpdateVersion,
    clearSkippedUpdateVersion,
    showToast,
    showInAppToast,
    lockClockText: idleLock.lockClockText,
    currentSoundTheme: sound.currentSoundTheme,
    currentSoundVolume: sound.currentSoundVolume,
    prevSoundVolume: sound.prevSoundVolume,
    currentHourlyChime: sound.currentHourlyChime,
    soundFeedbackEnabled: sound.soundFeedbackEnabled,
    setSoundFeedbackEnabled: sound.setSoundFeedbackEnabled,
    selectedSoundTestTrigger: sound.selectedSoundTestTrigger,
    setSelectedSoundTestTrigger: sound.setSelectedSoundTestTrigger,
    playSoundEffect: sound.playSoundEffect,
    handleSelectSoundTheme: sound.handleSelectSoundTheme,
    handleVolumeChange: sound.handleVolumeChange,
    handleToggleMuteAllDesktop: sound.handleToggleMuteAllDesktop,
    handleHourlyChimeToggle: sound.handleHourlyChimeToggle,
    rules: rulesAndEco.rules,
    setRules: rulesAndEco.setRules,
    persistScheduleRules: rulesAndEco.persistScheduleRules,
    scheduleExceptions: rulesAndEco.scheduleExceptions,
    updateScheduleExceptions: rulesAndEco.updateScheduleExceptions,
    logs: rulesAndEco.logs,
    setLogs: rulesAndEco.setLogs,
    effectiveEcoActive: rulesAndEco.effectiveEcoActive,
    labDevices,
    setLabDevices,
    selectedDeviceIPs,
    setSelectedDeviceIPs,
    remoteControlLogs,
    appendRemoteLog,
    clearRemoteLogs,
    handleDesktopLangSwitch,
    handleDesktopLangAutoReset,
    handleAutoStartChange: hostPrefs.handleAutoStartChange,
    handleBootToTrayChange: hostPrefs.handleBootToTrayChange,
    handleMinimizeToTrayChange: hostPrefs.handleMinimizeToTrayChange,
    handleForceCloseChange: hostPrefs.handleForceCloseChange,
    handleNetworkReceiveToggle: hostPrefs.handleNetworkReceiveToggle,
    formatDigitalTime,
    startTimer: timerState.startTimer,
    pauseTimer: timerState.pauseTimer,
    resumeTimer: timerState.resumeTimer,
    stopTimer: timerState.stopTimer,
    resetTimer: timerState.resetTimer,
    handleApprovePairing: hostSync.handleApprovePairing,
    handleDeclinePairing: hostSync.handleDeclinePairing,
    handleDisconnectPairing: hostSync.handleDisconnectPairing,
    addPresetTime: timerState.addPresetTime,
    applyPresetSeconds: timerState.applyPresetSeconds,
    guardConfig: timerState.guardConfig,
    updateGuardConfig: timerState.updateGuardConfig,
    guardEvaluation: timerState.guardEvaluation,
    deferNotice: timerState.deferNotice,
    dismissDeferralBanner: timerState.dismissDeferralBanner,
    overrideExecuteNow: timerState.overrideExecuteNow,
  };
}
