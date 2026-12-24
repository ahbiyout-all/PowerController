import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole, postCppHostRpc } from '../utils/cppWebViewBridge';
import { computeExtendedRemainingSeconds } from '../utils/timerHelpers';
import { formatDigitalTime } from '../utils/desktopHelpers';
import type { SoundTheme } from '../types';
import type { DesktopSoundTrigger } from '../components/DesktopSettingsModal';

export interface UseDesktopTimerStateParams {
  lockedRole?: NativeAppRole | null;
  forceClose: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  currentSoundTheme: SoundTheme;
  soundFeedbackEnabled: boolean;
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

  useEffect(() => {
    const justStopped = wasTimerRunningRef.current && !isTimerRunning;
    wasTimerRunningRef.current = isTimerRunning;
    if (!isTimerRunning && !justStopped && runType === 'timer') {
      const configured = Math.max(0, inputH * 3600 + inputM * 60 + inputS);
      setRemainingSeconds(configured);
      setTotalSeconds(configured);
    }
  }, [inputH, inputM, inputS, runType, isTimerRunning]);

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
      if (resp?.ok) {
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
      ...prev,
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
      ...prev,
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
      ...prev,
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
      ...prev,
    ]);
    showInAppToast(L('타이머가 중지되었습니다.', 'Timer stopped.'));
  };

  const resetTimer = () => {
    targetEndMsRef.current = 0;
    setIsTimerRunning(false);
    setIsTimerPaused(false);
    playSoundEffect('buttonClick');
    const total = inputH * 3600 + inputM * 60 + inputS;
    const nextTotal = total > 0 ? total : 30 * 60;
    setRemainingSeconds(nextTotal);
    setTotalSeconds(nextTotal);
    showInAppToast(L('타이머가 초기화되었습니다.', 'Timer reset.'));
  };

  const addPresetTime = (sec: number) => {
    playSoundEffect('buttonClick');
    const nextRem = computeExtendedRemainingSeconds(remainingSeconds, sec);
    setRemainingSeconds(nextRem);
    setTotalSeconds(prev => (isTimerRunning ? Math.max(prev, nextRem) : nextRem));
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
    setTotalSeconds(sec);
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
  };
}
