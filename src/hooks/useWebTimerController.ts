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
import type { AppLang } from '../utils/i18n';
import type { WebNotificationType } from './useWebLogsAndNotifications';

interface UseWebTimerControllerOptions {
  lang: AppLang;
  soundEnabled: boolean;
  soundTheme: SoundTheme;
  warningTimes: number[];
  graceSeconds: number;
  forceCloseEnabled: boolean;
  alwaysOnTop: boolean;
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
  const prevCountdownSecRef = useRef<number>(secondsRemaining);

  useEffect(() => {
    if (timerState !== 'running' || secondsRemaining > 10) {
      setFinalWarningDismissed(false);
    }
  }, [timerState, secondsRemaining]);

  // Sync inputs with state when timer is idle
  useEffect(() => {
    if (timerState === 'idle') {
      const calculatedSec = inputH * 3600 + inputM * 60 + inputS;
      setTotalSeconds(calculatedSec);
      setSecondsRemaining(calculatedSec);
    }
  }, [inputH, inputM, inputS, timerState]);

  // Handle countdown tick (pure state decrement; completion/audio handled cleanly outside updater)
  useEffect(() => {
    if (timerState === 'running') {
      prevCountdownSecRef.current = secondsRemaining;
      timerRef.current = setInterval(() => {
        setSecondsRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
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

  const formatTimeStr = formatWebTimeStr;
  const formatKoreanTime = (totalSecs: number) => formatWebDurationLabel(totalSecs, lang);
  const getPowerModeKorean = (m: PowerMode) => resolvePowerModeLabel(m, lang);

  const handleTriggerRule = (
    mode: PowerMode,
    label: string,
    forceCloseApps: boolean,
    warningNotification: boolean
  ) => {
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
    setPowerMode(selectedMode);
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
    setTimerState('paused');
    addLog(lang === 'en' ? 'Timer has been paused.' : '타이머가 일시 정지되었습니다.');
  };

  const handleResumeTimer = () => {
    setTimerState('running');
    addLog(lang === 'en' ? 'Timer has been resumed.' : '타이머가 다시 시작되었습니다.');
  };

  const handleResetTimer = () => {
    setTimerState('idle');
    setSecondsRemaining(totalSeconds);
    addLog(lang === 'en' ? 'Timer session restored and initialized.' : '타이머 세션 복구 및 초기화 완료.');
  };

  const handleExtendTimer = (deltaSeconds: number) => {
    const nextRem = computeExtendedRemainingSeconds(secondsRemaining, deltaSeconds);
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
    setInputH(Math.floor(nextSec / 3600));
    setInputM(Math.floor((nextSec % 3600) / 60));
    setInputS(nextSec % 60);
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
  };

  const handleApplyDirectPreset = (totalSec: number) => {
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
  };
}
