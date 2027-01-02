import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole, postCppHostRpc } from '../utils/cppWebViewBridge';
import { computeExtendedRemainingSeconds } from '../utils/timerHelpers';
import { formatDigitalTime } from '../utils/desktopHelpers';
import { evaluatePreShutdownGuards } from '../utils/preShutdownGuards';
import type { SoundTheme } from '../types';
import type { DesktopSoundTrigger } from '../components/DesktopSettingsModal';
import type { SystemTelemetrySnapshot } from './useSystemTelemetry';
import { usePreShutdownGuards } from './usePreShutdownGuards';

export interface UseDesktopTimerStateParams {
  lockedRole?: NativeAppRole | null;
  forceClose: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  currentSoundTheme: SoundTheme;
  soundFeedbackEnabled: boolean;
  systemStatus?: SystemTelemetrySnapshot | null;
  playSoundEffect: (trigger: DesktopSoundTrigger) => void;
  setLogs: React.Dispatch<React.SetStateAction<string[]>>;
  showInAppToast: (msg: string) => void;
  onTimerActiveChange?: (active: boolean) => void;
}

export function useDesktopTimerState({
  lockedRole = null,
  forceClose,
  isEn,
  L,
  currentSoundTheme,
  soundFeedbackEnabled,
  systemStatus = null,
  playSoundEffect,
  setLogs,
  showInAppToast,
  onTimerActiveChange,
}: UseDesktopTimerStateParams) {
  const [powerMode, setPowerMode] = useState<'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm'>(
    'shutdown'
  );
  const [runType, setRunType] = useState<'timer' | 'schedule'>('timer');

  const [inputH, setInputH] = useState(0);
  const [inputM, setInputM] = useState(30);
  const [inputS, setInputS] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(30 * 60);
  const [totalSeconds, setTotalSeconds] = useState(30 * 60);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [isTimerPaused, setIsTimerPaused] = useState(false);
  const wasTimerRunningRef = useRef(false);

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
    syncDeferState,
    applyHostDeferralNotice,
    resetDeferralSession,
    dismissDeferralBanner,
  } = usePreShutdownGuards(systemStatus, powerMode);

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

  useEffect(() => {
    const justStopped = wasTimerRunningRef.current && !isTimerRunning;
    wasTimerRunningRef.current = isTimerRunning;
    if (!isTimerRunning && !justStopped) {
      if (runType === 'timer') {
        const configured = Math.max(0, inputH * 3600 + inputM * 60 + inputS);
        setRemainingSeconds(configured);
        setTotalSeconds(configured);
      } else {
        const scheduled = computeScheduleCountdownSeconds(inputH, inputM);
        setRemainingSeconds(scheduled);
        setTotalSeconds(scheduled);
      }
    }
  }, [inputH, inputM, inputS, runType, isTimerRunning]);

  useEffect(() => {
    if (isTimerRunning || runType !== 'schedule') return;
    const id = window.setInterval(() => {
      const scheduled = computeScheduleCountdownSeconds(inputH, inputM);
      setRemainingSeconds(scheduled);
      setTotalSeconds(scheduled);
    }, 15000);
    return () => window.clearInterval(id);
  }, [inputH, inputM, runType, isTimerRunning]);

  useEffect(() => {
    onTimerActiveChange?.(isTimerRunning && !isTimerPaused);
  }, [isTimerRunning, isTimerPaused, onTimerActiveChange]);

  const remainingSecondsRef = useRef(remainingSeconds);
  useEffect(() => {
    remainingSecondsRef.current = remainingSeconds;
  }, [remainingSeconds]);
  const targetEndMsRef = useRef<number>(0);

  const [finalWarningDismissed, setFinalWarningDismissed] = useState<boolean>(false);
  useEffect(() => {
    if (!isTimerRunning || remainingSeconds > 10) {
      setFinalWarningDismissed(false);
    }
  }, [isTimerRunning, remainingSeconds]);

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

  const triggerActionDone = async (overrideMode?: typeof powerMode) => {
    const activeMode = overrideMode ?? powerMode;
    const timestamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    if (activeMode === 'alarm') {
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
      const nativeAction = activeMode === 'restart' ? 'reboot' : activeMode;
      const resp = await invokeCppHostRpc<{ id: string; ok: boolean; message?: string }>('native_power_action', {
        action: nativeAction,
        grace_sec: 0,
        force_close: forceClose,
      });
      if (resp?.ok) {
        soundEngine.play(currentSoundTheme, 'actionSuccess');
        setLogs(prev => [
          isEn
            ? `[${timestamp}] [Native Power Executed] Win32 API '${activeMode}' invoked (Force: ${forceClose ? '/f' : 'off'}).`
            : `[${timestamp}] [실제 전원 실행] Win32 API '${activeMode}' 명령을 실행했습니다. (강제 닫기: ${forceClose ? '/f' : '없음'})`,
          ...prev.slice(0, 49),
        ]);
        showInAppToast(L(`[실행 완료] 시스템 ${activeMode} 동작이 시작되었습니다.`, `[Executed] System ${activeMode} started.`));
      } else {
        soundEngine.play(currentSoundTheme, 'warningTick');
        setLogs(prev => [
          isEn
            ? `[${timestamp}] [Native Power Error] Failed to execute '${activeMode}': ${resp?.message || 'Privilege or OS error'}`
            : `[${timestamp}] [전원 실행 실패] '${activeMode}' 실행 오류: ${resp?.message || '권한 또는 OS 오류'}`,
          ...prev.slice(0, 49),
        ]);
        showInAppToast(L(`전원 동작(${activeMode}) 실행에 실패했습니다.`, `Failed to execute ${activeMode}.`));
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
        `[타이머 만료] ${activeMode} (실제 OS 전원 제어는 설치형 앱에서 실행됩니다)`,
        `[Timer Ended] ${activeMode} (Native OS power action runs in installed app)`
      )
    );
  };

  const prevDesktopSecRef = useRef<number>(remainingSeconds);

  const deferCountdown = (
    targetMode: typeof powerMode,
    source: 'timer' | 'rule',
    matchedProcesses: string[],
    cpuBusy: boolean,
    cpuPct: number,
    reasonEn: string,
    reasonKo: string,
    ruleLabel?: string,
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
    prevDesktopSecRef.current = deferSec;
    setTotalSeconds(prev => Math.max(prev, deferSec));
    setRemainingSeconds(deferSec);
    setIsTimerPaused(false);
    setIsTimerRunning(true);
    playSoundEffect('warningTick');

    if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
      postCppHostRpc('sync_timer_state', {
        timer_running: true,
        timer_paused: false,
        remaining_seconds: deferSec,
        active_mode: targetMode === 'restart' ? 'reboot' : targetMode,
        guard_defers_used: count,
      });
    }

    const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    const reasonText = isEn ? reasonEn : reasonKo;
    const logLine = isEn
      ? `[${ts}] [Smart Guard ${count}/${guardConfigRef.current.maxAutoDefers}] ${
          ruleLabel ? `Rule '${ruleLabel}' ` : 'Action '
        }auto-deferred +${deferMinutes}m (${reasonText})`
      : `[${ts}] [안전 가드 ${count}/${guardConfigRef.current.maxAutoDefers}] ${
          ruleLabel ? `규칙 '${ruleLabel}' ` : '전원 동작 '
        }+${deferMinutes}분 자동 연기 (${reasonText})`;
    setLogs(prev => [logLine, ...prev.slice(0, 49)]);
    showInAppToast(
      L(
        `[안전 가드] +${deferMinutes}분 자동 연기 (${reasonKo})`,
        `[Smart Guard] Auto-deferred +${deferMinutes}m (${reasonEn})`
      )
    );
  };

  useEffect(() => {
    if (!isTimerRunning || isTimerPaused) {
      prevDesktopSecRef.current = remainingSeconds;
      return;
    }
    const prevSec = prevDesktopSecRef.current;
    if (remainingSeconds === prevSec) return;
    prevDesktopSecRef.current = remainingSeconds;

    if (remainingSeconds <= 0) {
      const evalRes = evaluatePreShutdownGuards(
        guardConfigRef.current,
        systemStatusRef.current,
        powerMode,
        defersUsedRef.current
      );
      if (evalRes.shouldDefer) {
        deferCountdown(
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

      targetEndMsRef.current = 0;
      setIsTimerRunning(false);
      setIsTimerPaused(false);
      resetDeferralSession();
      void triggerActionDone();
      return;
    }
    if ((remainingSeconds <= 10 && remainingSeconds > 0) || remainingSeconds === 30 || remainingSeconds === 60) {
      playSoundEffect('warningTick');
    }
  }, [
    isTimerRunning,
    isTimerPaused,
    remainingSeconds,
    currentSoundTheme,
    soundFeedbackEnabled,
    powerMode,
    forceClose,
    isEn,
  ]);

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

    resetDeferralSession();
    targetEndMsRef.current = Date.now() + targetTotal * 1000;
    setTotalSeconds(targetTotal);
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
      ...prev.slice(0, 49),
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
      ...prev.slice(0, 49),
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
      ...prev.slice(0, 49),
    ]);
    showInAppToast(L('타이머가 재개되었습니다.', 'Timer resumed.'));
  };

  const stopTimer = () => {
    resetDeferralSession();
    targetEndMsRef.current = 0;
    setIsTimerRunning(false);
    setIsTimerPaused(false);
    playSoundEffect('buttonClick');
    const timestamp = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    setLogs(prev => [
      isEn ? `[${timestamp}] [Timer Stopped] Timer stopped` : `[${timestamp}] [타이머 중지] 타이머가 중지되었습니다.`,
      ...prev.slice(0, 49),
    ]);
    showInAppToast(L('타이머가 중지되었습니다.', 'Timer stopped.'));
  };

  const resetTimer = () => {
    resetDeferralSession();
    targetEndMsRef.current = 0;
    setIsTimerRunning(false);
    setIsTimerPaused(false);
    playSoundEffect('buttonClick');
    const nextTotal =
      runType === 'schedule'
        ? computeScheduleCountdownSeconds(inputH, inputM)
        : (() => {
            const total = inputH * 3600 + inputM * 60 + inputS;
            if (total > 0) return total;
            setInputH(0);
            setInputM(30);
            setInputS(0);
            return 30 * 60;
          })();
    setRemainingSeconds(nextTotal);
    setTotalSeconds(nextTotal);
    showInAppToast(L('타이머가 초기화되었습니다.', 'Timer reset.'));
  };

  const addPresetTime = (sec: number) => {
    dismissDeferralBanner();
    playSoundEffect('buttonClick');
    const baseSec = !isTimerRunning && runType === 'timer' ? inputH * 3600 + inputM * 60 + inputS : remainingSeconds;
    const nextRem = computeExtendedRemainingSeconds(baseSec, sec);
    if (!isTimerRunning) {
      setRunType('timer');
      setInputH(Math.floor(nextRem / 3600));
      setInputM(Math.floor((nextRem % 3600) / 60));
      setInputS(nextRem % 60);
    }
    setRemainingSeconds(nextRem);
    setTotalSeconds(prev => (isTimerRunning ? Math.max(prev, nextRem) : nextRem));
    if (isTimerRunning) {
      targetEndMsRef.current = isTimerPaused ? 0 : Date.now() + nextRem * 1000;
      if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
        postCppHostRpc('sync_timer_state', {
          timer_running: true,
          timer_paused: isTimerPaused,
          remaining_seconds: nextRem,
          active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
          guard_defers_used: defersUsedRef.current,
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
    const safeSec = Math.max(1, Math.floor(sec));
    const h = Math.floor(safeSec / 3600);
    const m = Math.floor((safeSec % 3600) / 60);
    const s = safeSec % 60;
    setRunType('timer');
    setInputH(h);
    setInputM(m);
    setInputS(s);
    setRemainingSeconds(safeSec);
    setTotalSeconds(safeSec);
    if (isTimerRunning) {
      targetEndMsRef.current = isTimerPaused ? 0 : Date.now() + safeSec * 1000;
      if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
        postCppHostRpc('sync_timer_state', {
          timer_running: true,
          timer_paused: isTimerPaused,
          remaining_seconds: safeSec,
          active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
          guard_defers_used: defersUsedRef.current,
        });
      }
    } else {
      targetEndMsRef.current = 0;
    }
    playSoundEffect('buttonClick');
    const parts: string[] = [];
    if (h > 0) parts.push(isEn ? `${h}h` : `${h}시간`);
    if (m > 0) parts.push(isEn ? `${m}m` : `${m}분`);
    if (s > 0 || parts.length === 0) parts.push(isEn ? `${s}s` : `${s}초`);
    const durLabel = parts.join(' ');
    showInAppToast(
      L(`${durLabel} 프리셋이 설정되었습니다.`, `Preset (${durLabel}) applied.`)
    );
  };

  const overrideExecuteNow = () => {
    resetDeferralSession();
    targetEndMsRef.current = 0;
    setIsTimerRunning(false);
    setIsTimerPaused(false);
    if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
      postCppHostRpc('sync_timer_state', {
        timer_running: false,
        timer_paused: false,
        remaining_seconds: 0,
        active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
        guard_defers_used: 0,
      });
    }
    void triggerActionDone();
  };

  const checkAndDeferRule = (mode: typeof powerMode, ruleName: string): boolean => {
    const evalRes = evaluatePreShutdownGuards(
      guardConfigRef.current,
      systemStatusRef.current,
      mode,
      defersUsedRef.current
    );
    if (!evalRes.shouldDefer) return false;
    setPowerMode(mode);
    deferCountdown(
      mode,
      'rule',
      evalRes.matchedProcesses,
      evalRes.cpuBusy,
      evalRes.cpuPct,
      evalRes.reasonSummaryEn,
      evalRes.reasonSummaryKo,
      ruleName,
      {
        networkBusy: evalRes.networkBusy,
        networkKBps: evalRes.networkKBps,
        diskBusy: evalRes.diskBusy,
        diskKBps: evalRes.diskKBps,
      }
    );
    return true;
  };

  const triggerRulePreview = (mode: typeof powerMode, ruleName: string) => {
    const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
    if (mode === 'alarm') {
      soundEngine.play(currentSoundTheme, 'timerAlarm');
      setLogs(prev => [
        isEn
          ? `[${ts}] [Schedule Alarm] '${ruleName}' alarm triggered.`
          : `[${ts}] [예약 알람 실행] '${ruleName}' 알람 규칙이 울렸습니다.`,
        ...prev.slice(0, 49),
      ]);
      showInAppToast(L(`예약 알람 [${ruleName}] 이 울렸습니다.`, `Scheduled alarm [${ruleName}] triggered.`));
      return;
    }
    if (isTimerRunning && remainingSecondsRef.current > 0) {
      setLogs(prev => [
        isEn
          ? `[${ts}] [Schedule Preview] Skipped '${ruleName}' (${mode}) because another timer is already active.`
          : `[${ts}] [예약 미리보기 건너뜀] 실행 중인 타이머가 있어 '${ruleName}' (${mode}) 실행을 보류했습니다.`,
        ...prev.slice(0, 49),
      ]);
      showInAppToast(
        L(
          `실행 중인 타이머가 있어 예약 규칙 [${ruleName}] 미리보기를 건너뛰었습니다.`,
          `Skipped rule preview [${ruleName}] because another timer is active.`
        )
      );
      return;
    }
    resetDeferralSession();
    setPowerMode(mode);
    const previewGraceSec = 10;
    targetEndMsRef.current = Date.now() + previewGraceSec * 1000;
    prevDesktopSecRef.current = previewGraceSec;
    setTotalSeconds(previewGraceSec);
    setRemainingSeconds(previewGraceSec);
    setIsTimerPaused(false);
    setIsTimerRunning(true);
    playSoundEffect('warningTick');
    setLogs(prev => [
      isEn
        ? `[${ts}] [Schedule Preview] '${ruleName}' started 10s countdown (${mode}).`
        : `[${ts}] [예약 미리보기 실행] '${ruleName}' 10초 사전 경고 카운트다운 시작 (${mode}).`,
      ...prev.slice(0, 49),
    ]);
    showInAppToast(
      L(
        `예약 규칙 [${ruleName}] 실행 — 10초 후 ${mode} (취소 가능)`,
        `Rule [${ruleName}] triggered — ${mode} in 10s (cancellable)`
      )
    );
  };

  return {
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
    setRemainingSeconds,
    totalSeconds,
    setTotalSeconds,
    isTimerRunning,
    setIsTimerRunning,
    isTimerPaused,
    setIsTimerPaused,
    remainingSecondsRef,
    targetEndMsRef,
    finalWarningDismissed,
    setFinalWarningDismissed,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    resetTimer,
    addPresetTime,
    applyPresetSeconds,
    guardConfig,
    updateGuardConfig,
    guardEvaluation,
    deferNotice,
    defersUsedRef,
    syncDeferState,
    applyHostDeferralNotice,
    resetDeferralSession,
    dismissDeferralBanner,
    overrideExecuteNow,
    checkAndDeferRule,
    triggerRulePreview,
  };
}
