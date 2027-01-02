import { useState, useEffect, useRef } from 'react';
import { PowerMode, TimerState, SoundTheme, ExplorerFolder } from '../types';
import { soundEngine } from '../utils/soundEngine';
import {
  formatWebTimeStr,
  formatWebDurationLabel,
  getPowerModeLabel as resolvePowerModeLabel,
} from '../utils/webPowerHelpers';
import { computeExtendedRemainingSeconds } from '../utils/timerHelpers';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import { evaluatePreShutdownGuards } from '../utils/preShutdownGuards';
import type { AppLang } from '../utils/i18n';
import type { WebNotificationType } from './useWebLogsAndNotifications';
import type { SystemTelemetrySnapshot } from './useSystemTelemetry';
import { usePreShutdownGuards } from './usePreShutdownGuards';

interface UseWebTimerControllerOptions {
  lang: AppLang;
  soundEnabled: boolean;
  soundTheme: SoundTheme;
  warningTimes: number[];
  graceSeconds: number;
  forceCloseEnabled: boolean;
  alwaysOnTop: boolean;
  systemStatus?: SystemTelemetrySnapshot | null;
  addLog: (msg: string) => void;
  triggerNotification: (message: string, type?: WebNotificationType) => void;
  navigateToFolder: (folder: ExplorerFolder) => void;
  playWarningTick: () => void;
  playAlertChime: () => void;
  playChime: () => void;
  playTimerAlarmSound: () => void;
}

export function useWebTimerController({
  lang,
  soundEnabled,
  soundTheme,
  warningTimes,
  graceSeconds,
  forceCloseEnabled,
  alwaysOnTop,
  systemStatus = null,
  addLog,
  triggerNotification,
  navigateToFolder,
  playWarningTick,
  playAlertChime,
  playChime,
  playTimerAlarmSound,
}: UseWebTimerControllerOptions) {
  const [powerMode, setPowerMode] = useState<PowerMode>('shutdown');
  const [runType, setRunType] = useState<'timer' | 'schedule'>('timer');
  const [timerState, setTimerState] = useState<TimerState>('idle');
  const [totalSeconds, setTotalSeconds] = useState<number>(1800); // Default 30 mins (1800s)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(1800);
  const [finalWarningDismissed, setFinalWarningDismissed] = useState<boolean>(false);

  // Manual inputs
  const [inputH, setInputH] = useState<number>(0);
  const [inputM, setInputM] = useState<number>(30);
  const [inputS, setInputS] = useState<number>(0);

  // Simulation View
  const [showSimulator, setShowSimulator] = useState<boolean>(false);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const targetEndMsRef = useRef<number>(0);
  const prevCountdownSecRef = useRef<number>(secondsRemaining);
  const pendingRuleForceCloseRef = useRef<boolean | null>(null);
  const totalSecondsRef = useRef<number>(totalSeconds);
  totalSecondsRef.current = totalSeconds;
  const timerStateRef = useRef<TimerState>(timerState);
  timerStateRef.current = timerState;
  const secondsRemainingRef = useRef<number>(secondsRemaining);
  secondsRemainingRef.current = secondsRemaining;
  const systemStatusRef = useRef<SystemTelemetrySnapshot | null>(systemStatus);
  systemStatusRef.current = systemStatus;

  const {
    guardConfig,
    guardConfigRef,
    updateGuardConfig,
    deferNotice,
    defersUsedRef,
    liveEvaluation: guardEvaluation,
    recordAutoDefer,
    resetDeferralSession,
    dismissDeferralBanner,
  } = usePreShutdownGuards(systemStatus, powerMode);

  useEffect(() => {
    if (timerState !== 'running' || secondsRemaining > 10) {
      setFinalWarningDismissed(false);
    }
  }, [timerState, secondsRemaining]);

  const computeScheduleCountdownSeconds = (hour: number, minute: number): number => {
    const now = new Date();
    const clampedH = Math.max(0, Math.min(23, Number.isFinite(hour) ? hour : 0));
    const clampedM = Math.max(0, Math.min(59, Number.isFinite(minute) ? minute : 0));
    const target = new Date(now);
    target.setHours(clampedH, clampedM, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    return Math.max(1, Math.floor((target.getTime() - now.getTime()) / 1000));
  };

  // Sync inputs with state when timer is idle (duration timer or scheduled target clock)
  useEffect(() => {
    if (timerState !== 'idle') return;
    if (runType === 'timer') {
      const calculatedSec = inputH * 3600 + inputM * 60 + inputS;
      setTotalSeconds(calculatedSec);
      setSecondsRemaining(calculatedSec);
    } else {
      const scheduledSec = computeScheduleCountdownSeconds(inputH, inputM);
      setTotalSeconds(scheduledSec);
      setSecondsRemaining(scheduledSec);
    }
  }, [inputH, inputM, inputS, timerState, runType]);

  // Periodically refresh idle schedule countdown so display stays current across minute ticks
  useEffect(() => {
    if (timerState !== 'idle' || runType !== 'schedule') return;
    const refreshId = window.setInterval(() => {
      const scheduledSec = computeScheduleCountdownSeconds(inputH, inputM);
      setTotalSeconds(scheduledSec);
      setSecondsRemaining(scheduledSec);
    }, 15000);
    return () => window.clearInterval(refreshId);
  }, [inputH, inputM, timerState, runType]);

  // Handle wall-clock countdown tick so background throttling or sleep never drifts
  useEffect(() => {
    const syncRemaining = () => {
      const deadline = targetEndMsRef.current;
      if (deadline <= 0) return;
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsRemaining(rem);
      if (rem <= 0) {
        targetEndMsRef.current = 0;
      }
    };

    if (timerState === 'running') {
      prevCountdownSecRef.current = secondsRemaining;
      if (targetEndMsRef.current <= 0 && secondsRemaining > 0) {
        targetEndMsRef.current = Date.now() + secondsRemaining * 1000;
      }
      timerRef.current = setInterval(syncRemaining, 500);
      document.addEventListener('visibilitychange', syncRemaining);
    } else {
      targetEndMsRef.current = 0;
      prevCountdownSecRef.current = secondsRemaining;
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      document.removeEventListener('visibilitychange', syncRemaining);
    };
  }, [timerState]);

  const formatTimeStr = formatWebTimeStr;
  const formatKoreanTime = (totalSecs: number) => formatWebDurationLabel(totalSecs, lang);
  const getPowerModeKorean = (m: PowerMode) => resolvePowerModeLabel(m, lang);

  const executePowerCompletion = () => {
    const effectiveForceClose = pendingRuleForceCloseRef.current ?? forceCloseEnabled;
    pendingRuleForceCloseRef.current = null;
    resetDeferralSession();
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
        setTimerState('idle');
      } else {
        const nativeAction = powerMode === 'restart' ? 'reboot' : powerMode;
        void invokeCppHostRpc<{ id?: string; ok: boolean; message?: string }>('native_power_action', {
          action: nativeAction,
          grace_sec: graceSeconds,
          force_close: effectiveForceClose,
        }).then((resp) => {
          if (resp?.ok) {
            addLog(
              lang === 'en'
                ? `Timer completed! Executing native OS command [${nativeAction}].`
                : `시간 마감! 네이티브 OS 전원 명령 [${getPowerModeKorean(powerMode)}] 을 실행합니다.`
            );
          } else {
            const errMsg =
              lang === 'en'
                ? `Native power action [${nativeAction}] failed: ${resp?.message || 'Privilege or OS error'}`
                : `네이티브 전원 명령 [${getPowerModeKorean(powerMode)}] 실행 실패: ${resp?.message || '권한 또는 OS 오류'}`;
            addLog(errMsg);
            triggerNotification(errMsg, 'error');
            if (soundEnabled) {
              playWarningTick();
            }
          }
        }).finally(() => {
          setTimerState('idle');
        });
      }
      return;
    }
    if (lang === 'en') {
      addLog(`Time completed! Launching [${getPowerModeKorean(powerMode)}] browser preview.`);
    } else {
      addLog(`시간 마감! [${getPowerModeKorean(powerMode)}] 브라우저 미리보기를 가동합니다.`);
    }
    setShowSimulator(true);
  };

  const applyAutoDeferToCountdown = (
    targetMode: PowerMode,
    source: 'timer' | 'rule',
    matchedProcesses: string[],
    cpuBusy: boolean,
    cpuPct: number,
    reasonEn: string,
    reasonKo: string,
    contextLabel?: string,
    extra?: {
      networkBusy?: boolean;
      networkKBps?: number | null;
      diskBusy?: boolean;
      diskKBps?: number | null;
    }
  ) => {
    const deferMinutes = guardConfigRef.current.autoDeferMinutes;
    const deferSec = deferMinutes * 60;
    const count = recordAutoDefer(
      targetMode,
      source,
      matchedProcesses,
      cpuBusy,
      cpuPct,
      reasonEn,
      reasonKo,
      extra
    );
    targetEndMsRef.current = Date.now() + deferSec * 1000;
    prevCountdownSecRef.current = deferSec;
    setTotalSeconds((prev) => Math.max(prev, deferSec));
    setSecondsRemaining(deferSec);
    if (soundEnabled) {
      playAlertChime();
    }
    const reasonText = lang === 'en' ? reasonEn : reasonKo;
    const msg =
      lang === 'en'
        ? `[Smart Guard ${count}/${guardConfigRef.current.maxAutoDefers}] ${
            contextLabel ? `Rule "${contextLabel}" ` : 'Action '
          }deferred +${deferMinutes}m (${reasonText}).`
        : `[안전 가드 ${count}/${guardConfigRef.current.maxAutoDefers}] ${
            contextLabel ? `예약 "${contextLabel}" ` : '전원 동작 '
          }+${deferMinutes}분 자동 연기 (${reasonText}).`;
    addLog(msg);
    triggerNotification(msg, 'info');
  };

  const handleTriggerRule = (
    mode: PowerMode,
    label: string,
    forceCloseApps: boolean,
    warningNotification: boolean
  ) => {
    const hasActiveTimer =
      (timerStateRef.current === 'running' || timerStateRef.current === 'paused') &&
      secondsRemainingRef.current > 0;

    if (mode === 'alarm') {
      if (soundEnabled) {
        if (warningNotification) {
          playWarningTick();
        }
        playChime();
        playTimerAlarmSound();
      } else if (isCppWebView2Runtime()) {
        playTimerAlarmSound();
      }
      if (isCppWebView2Runtime() || hasActiveTimer) {
        const alarmMsg =
          lang === 'en' ? `Alarm rule "${label}" triggered.` : `알람 예약 "${label}" 이 울렸습니다.`;
        addLog(`[Scheduler] ${alarmMsg}`);
        triggerNotification(alarmMsg, 'info');
        return;
      }
      setPowerMode('alarm');
      if (lang === 'en') {
        addLog(`[Scheduler Browser Preview] "${label}" automation rule invoked. (Mode: ${getPowerModeKorean(mode)})`);
      } else {
        addLog(`[스케줄 브라우저 미리보기] "${label}" 자동화 예약이 격발되었습니다. (모드: ${getPowerModeKorean(mode)})`);
      }
      setShowSimulator(true);
      return;
    }

    if (hasActiveTimer) {
      const skipMsg =
        lang === 'en'
          ? `[Scheduler Skipped] Held "${label}" (${getPowerModeKorean(mode)}) because another timer is already running.`
          : `[예약 실행 보류] 진행 중인 타이머가 있어 "${label}" (${getPowerModeKorean(mode)}) 실행을 건너뛰었습니다.`;
      addLog(skipMsg);
      triggerNotification(skipMsg, 'info');
      return;
    }

    const evalRes = evaluatePreShutdownGuards(
      guardConfigRef.current,
      systemStatusRef.current,
      mode,
      defersUsedRef.current
    );
    if (evalRes.shouldDefer) {
      setPowerMode(mode);
      pendingRuleForceCloseRef.current = forceCloseApps;
      applyAutoDeferToCountdown(
        mode,
        'rule',
        evalRes.matchedProcesses,
        evalRes.cpuBusy,
        evalRes.cpuPct,
        evalRes.reasonSummaryEn,
        evalRes.reasonSummaryKo,
        label,
        {
          networkBusy: evalRes.networkBusy,
          networkKBps: evalRes.networkKBps,
          diskBusy: evalRes.diskBusy,
          diskKBps: evalRes.diskKBps,
        }
      );
      setTimerState('running');
      navigateToFolder('timer');
      return;
    }

    if (soundEnabled) {
      if (warningNotification) {
        playWarningTick();
      }
      playChime();
    }
    if (isCppWebView2Runtime()) {
      const nativeAction = mode === 'restart' ? 'reboot' : mode;
      void invokeCppHostRpc<{ id?: string; ok: boolean; message?: string }>('native_power_action', {
        action: nativeAction,
        grace_sec: graceSeconds,
        force_close: forceCloseApps,
      }).then((resp) => {
        if (resp?.ok) {
          addLog(
            lang === 'en'
              ? `[Native Execution] "${label}" invoked OS power action (${nativeAction}).`
              : `[네이티브 실행] "${label}" 예약으로 OS 전원 동작(${getPowerModeKorean(mode)})을 실행했습니다.`
          );
        } else {
          const errMsg =
            lang === 'en'
              ? `[Native Power Error] "${label}" failed to execute (${nativeAction}): ${resp?.message || 'Privilege or OS error'}`
              : `[네이티브 실행 실패] "${label}" 예약 전원 동작(${getPowerModeKorean(mode)}) 실패: ${resp?.message || '권한 또는 OS 오류'}`;
          addLog(errMsg);
          triggerNotification(errMsg, 'error');
          if (soundEnabled) {
            playWarningTick();
          }
        }
      });
      return;
    }
    setPowerMode(mode);
    if (lang === 'en') {
      addLog(`[Scheduler Browser Preview] "${label}" automation rule invoked. (Mode: ${getPowerModeKorean(mode)})`);
    } else {
      addLog(`[스케줄 브라우저 미리보기] "${label}" 자동화 예약이 격발되었습니다. (모드: ${getPowerModeKorean(mode)})`);
    }
    setShowSimulator(true);
  };

  const handleTimerComplete = () => {
    targetEndMsRef.current = 0;
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    executePowerCompletion();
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
      const evalRes = evaluatePreShutdownGuards(
        guardConfigRef.current,
        systemStatusRef.current,
        powerMode,
        defersUsedRef.current
      );
      if (evalRes.shouldDefer) {
        applyAutoDeferToCountdown(
          powerMode,
          'timer',
          evalRes.matchedProcesses,
          evalRes.cpuBusy,
          evalRes.cpuPct,
          evalRes.reasonSummaryEn,
          evalRes.reasonSummaryKo,
          undefined,
          {
            networkBusy: evalRes.networkBusy,
            networkKBps: evalRes.networkKBps,
            diskBusy: evalRes.diskBusy,
            diskKBps: evalRes.diskKBps,
          }
        );
        return;
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      executePowerCompletion();
      return;
    }

    if (soundEnabled) {
      const crossedWarning = warningTimes.find(
        (w) => w > graceSeconds && prevSec > w && secondsRemaining <= w
      );
      if (secondsRemaining <= Math.min(graceSeconds, 10) && warningTimes.includes(10)) {
        playWarningTick();
      } else if (secondsRemaining <= graceSeconds && prevSec > graceSeconds && warningTimes.includes(10)) {
        playWarningTick();
      } else if (warningTimes.includes(secondsRemaining) || crossedWarning !== undefined) {
        const warnSec = warningTimes.includes(secondsRemaining) ? secondsRemaining : crossedWarning!;
        playAlertChime();
        if (lang === 'en') {
          addLog(`[Warning] Scheduled action executes in ${formatKoreanTime(warnSec)}!`);
        } else {
          addLog(`[사전 경고 알림] 예정 동작 실행 ${formatKoreanTime(warnSec)} 전입니다!`);
        }
      }
    }

    if (secondsRemaining % 60 === 0 && secondsRemaining > 0 && secondsRemaining < totalSecondsRef.current) {
      if (lang === 'en') {
        addLog(`Time remaining: ${Math.floor(secondsRemaining / 60)} mins left...`);
      } else {
        addLog(`남은 대기 시간: ${Math.floor(secondsRemaining / 60)}분 전...`);
      }
    }
  }, [timerState, secondsRemaining, soundEnabled, warningTimes, soundTheme, graceSeconds, lang, powerMode]);

  const handleQuickPreset = (minutes: number) => {
    pendingRuleForceCloseRef.current = null;
    resetDeferralSession();
    const sec = minutes * 60;
    setRunType('timer');
    targetEndMsRef.current = Date.now() + sec * 1000;
    setTotalSeconds(sec);
    setSecondsRemaining(sec);
    setInputH(Math.floor(minutes / 60));
    setInputM(minutes % 60);
    setInputS(0);
    setTimerState('running');
    if (lang === 'en') {
      addLog(`Instant Timer running: ${minutes}m quick preset scheduled (${getPowerModeKorean(powerMode)}).`);
    } else {
      addLog(`즉시 타이머 구동: ${minutes}분 퀵 슬롯 예약 설정됨 (${getPowerModeKorean(powerMode)}).`);
    }
    navigateToFolder('timer');
  };

  const handleFavoriteSelect = (selectedMode: PowerMode, durationSec: number) => {
    pendingRuleForceCloseRef.current = null;
    resetDeferralSession();
    setRunType('timer');
    setPowerMode(selectedMode);
    targetEndMsRef.current = Date.now() + durationSec * 1000;
    setTotalSeconds(durationSec);
    setSecondsRemaining(durationSec);
    setInputH(Math.floor(durationSec / 3600));
    setInputM(Math.floor((durationSec % 3600) / 60));
    setInputS(durationSec % 60);
    setTimerState('running');
    if (lang === 'en') {
      addLog(
        `Favorite preset triggered: [${getPowerModeKorean(selectedMode)}] for ${Math.floor(durationSec / 60)} mins.`
      );
    } else {
      addLog(`즐겨찾기 원클릭 즉시 가동: [${getPowerModeKorean(selectedMode)}] ${Math.floor(durationSec / 60)}분.`);
    }
    navigateToFolder('timer');
  };

  const handleStartTimer = () => {
    if (runType === 'timer') {
      const total = inputH * 3600 + inputM * 60 + inputS;
      if (total <= 0) {
        if (lang === 'en') {
          addLog('Warning: Remaining duration must be at least 1 second to start.');
        } else {
          addLog('경고: 대기 시간은 최소 1초 이상이어야 시작 가능합니다.');
        }
        return;
      }
      pendingRuleForceCloseRef.current = null;
      resetDeferralSession();
      targetEndMsRef.current = Date.now() + total * 1000;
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
      pendingRuleForceCloseRef.current = null;
      resetDeferralSession();
      const now = new Date();
      const targetTime = new Date(now);
      targetTime.setHours(inputH, inputM, 0, 0);
      if (targetTime.getTime() <= now.getTime()) {
        targetTime.setDate(targetTime.getDate() + 1);
      }
      const total = Math.max(1, Math.ceil((targetTime.getTime() - now.getTime()) / 1000));
      targetEndMsRef.current = targetTime.getTime();
      setTotalSeconds(total);
      setSecondsRemaining(total);
      setTimerState('running');
      const timeLabel = targetTime.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      if (lang === 'en') {
        addLog(`Schedule started: Action [${powerMode}] will run at ${timeLabel} (in ${formatTimeStr(total)}).`);
      } else {
        addLog(
          `특정 시각 예약 가동 시작: 설정 시각 ${timeLabel} 에 컴퓨터 [${getPowerModeKorean(powerMode)}] 예약 진행됨.`
        );
      }
    }
  };

  const handlePauseTimer = () => {
    targetEndMsRef.current = 0;
    setTimerState('paused');
    addLog(lang === 'en' ? 'Timer has been paused.' : '타이머가 일시 정지되었습니다.');
  };

  const handleResumeTimer = () => {
    targetEndMsRef.current = secondsRemaining > 0 ? Date.now() + secondsRemaining * 1000 : 0;
    setTimerState('running');
    addLog(lang === 'en' ? 'Timer has been resumed.' : '타이머가 다시 시작되었습니다.');
  };

  const handleResetTimer = () => {
    pendingRuleForceCloseRef.current = null;
    resetDeferralSession();
    targetEndMsRef.current = 0;
    setTimerState('idle');
    if (runType === 'timer') {
      const configured = inputH * 3600 + inputM * 60 + inputS;
      setTotalSeconds(configured);
      setSecondsRemaining(configured);
    } else {
      const scheduledSec = computeScheduleCountdownSeconds(inputH, inputM);
      setTotalSeconds(scheduledSec);
      setSecondsRemaining(scheduledSec);
    }
    addLog(lang === 'en' ? 'Timer session restored and initialized.' : '타이머 세션 복구 및 초기화 완료.');
  };

  const handleExtendTimer = (deltaSeconds: number) => {
    dismissDeferralBanner();
    const nextRem = computeExtendedRemainingSeconds(secondsRemaining, deltaSeconds);
    if (timerState === 'running') {
      targetEndMsRef.current = Date.now() + nextRem * 1000;
    }
    setSecondsRemaining(nextRem);
    setTotalSeconds((prev) => Math.max(prev, nextRem));
    const label = deltaSeconds >= 3600 ? `${deltaSeconds / 3600}h` : `${Math.round(deltaSeconds / 60)}m`;
    if (lang === 'en') {
      addLog(`Timer extended by +${label}.`);
      triggerNotification(`Timer extended by +${label}.`, 'info');
    } else {
      addLog(`타이머가 +${label} 연장되었습니다.`);
      triggerNotification(`타이머가 +${label} 연장되었습니다.`, 'info');
    }
  };

  const handleAddPresetTime = (deltaSec: number) => {
    const baseSec = timerState === 'idle' ? inputH * 3600 + inputM * 60 + inputS : secondsRemaining;
    const nextSec = computeExtendedRemainingSeconds(baseSec, deltaSec);
    setRunType('timer');
    setInputH(Math.floor(nextSec / 3600));
    setInputM(Math.floor((nextSec % 3600) / 60));
    setInputS(nextSec % 60);
    setTotalSeconds((prev) => Math.max(prev, nextSec));
    setSecondsRemaining(nextSec);
    if (timerState === 'running') {
      targetEndMsRef.current = Date.now() + nextSec * 1000;
    }
    soundEngine.play(soundTheme, 'buttonClick');
    const minsAdded = Math.round(deltaSec / 60);
    triggerNotification(
      lang === 'en'
        ? `Added +${minsAdded >= 60 ? `${minsAdded / 60}h` : `${minsAdded}m`} (${formatTimeStr(nextSec)})`
        : `+${minsAdded >= 60 ? `${minsAdded / 60}시간` : `${minsAdded}분`} 추가됨 (${formatTimeStr(nextSec)})`,
      'success'
    );
  };

  const handleApplyDirectPreset = (totalSec: number) => {
    const safeSec = Math.max(1, Math.floor(totalSec));
    const h = Math.floor(safeSec / 3600);
    const m = Math.floor((safeSec % 3600) / 60);
    const s = safeSec % 60;
    setRunType('timer');
    setInputH(h);
    setInputM(m);
    setInputS(s);
    setTotalSeconds(safeSec);
    setSecondsRemaining(safeSec);
    targetEndMsRef.current = timerState === 'running' ? Date.now() + safeSec * 1000 : 0;
    soundEngine.play(soundTheme, 'buttonClick');
    const parts: string[] = [];
    if (h > 0) parts.push(lang === 'en' ? `${h}h` : `${h}시간`);
    if (m > 0) parts.push(lang === 'en' ? `${m}m` : `${m}분`);
    if (s > 0 || parts.length === 0) parts.push(lang === 'en' ? `${s}s` : `${s}초`);
    const durLabel = parts.join(' ');
    triggerNotification(
      lang === 'en'
        ? `Preset set to ${durLabel}`
        : `${durLabel} 프리셋이 즉시 설정되었습니다.`,
      'success'
    );
  };

  const handleModeChange = (mode: PowerMode) => {
    setPowerMode(mode);
    if (lang === 'en') {
      addLog(`Target action changed to [${getPowerModeKorean(mode)}].`);
    } else {
      addLog(`대상 동작을 [${getPowerModeKorean(mode)}] 로 변경하였습니다.`);
    }
  };

  const timerStateStatusLabels = {
    running: lang === 'ko' ? '카운트다운 중' : 'Running',
    paused: lang === 'ko' ? '중지됨' : 'Paused',
    idle: lang === 'ko' ? '대기중' : 'Idle',
  };
  const scheduledTimePrefix = lang === 'ko' ? '예정 시간:' : 'Scheduled Time:';
  const isWarningActive = alwaysOnTop && timerState === 'running' && secondsRemaining <= 60 && secondsRemaining > 0;

  return {
    powerMode,
    setPowerMode,
    runType,
    setRunType,
    timerState,
    setTimerState,
    totalSeconds,
    secondsRemaining,
    setSecondsRemaining,
    finalWarningDismissed,
    setFinalWarningDismissed,
    inputH,
    setInputH,
    inputM,
    setInputM,
    inputS,
    setInputS,
    showSimulator,
    setShowSimulator,
    timerStateStatusLabels,
    scheduledTimePrefix,
    isWarningActive,
    formatTimeStr,
    getPowerModeKorean,
    handleTriggerRule,
    handleTimerComplete,
    handleQuickPreset,
    handleFavoriteSelect,
    handleStartTimer,
    handlePauseTimer,
    handleResumeTimer,
    handleResetTimer,
    handleExtendTimer,
    handleAddPresetTime,
    handleApplyDirectPreset,
    handleModeChange,
    guardConfig,
    updateGuardConfig,
    guardEvaluation,
    deferNotice,
    dismissDeferralBanner,
    overrideExecuteNow: handleTimerComplete,
  };
}
