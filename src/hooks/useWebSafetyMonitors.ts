import { useEffect, useRef, useState } from 'react';
import { SoundTheme, TimerState } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime, postCppHostRpc } from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';
import { collectStartupTodayTasks } from '../utils/webPowerHelpers';
import { SystemTelemetrySnapshot } from './useSystemTelemetry';

export interface UseWebSafetyMonitorsParams {
  lang: AppLang;
  soundEnabled: boolean;
  soundTheme: SoundTheme;
  hourlyChime: boolean;
  startupTasksAlert: boolean;
  lowBatteryAlert: boolean;
  idleLockEnabled: boolean;
  idleLockMinutes: number;
  timerState: TimerState;
  desktopTimerActive: boolean;
  isDesktopShellActive?: boolean;
  systemStatus: SystemTelemetrySnapshot | null;
  addLog: (msg: string) => void;
  triggerNotification: (message: string, type?: 'info' | 'error' | 'success') => void;
}

export function useWebSafetyMonitors({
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
  isDesktopShellActive = false,
  systemStatus,
  addLog,
  triggerNotification,
}: UseWebSafetyMonitorsParams) {
  const [currentTimeText, setCurrentTimeText] = useState<string>('');
  const [isDesktopLocked, setIsDesktopLocked] = useState<boolean>(false);
  const lastUserActivityRef = useRef<number>(Date.now());
  const lastChimedHourKeyRef = useRef<string>('');

  const [lowBatteryToast, setLowBatteryToast] = useState<{ level: number; charging: boolean } | null>(null);
  const [lowBatteryDismissed, setLowBatteryDismissed] = useState<boolean>(false);
  const lastWarnedLowBatteryLevelRef = useRef<number>(-1);

  const [todayTasksModalOpen, setTodayTasksModalOpen] = useState<boolean>(false);
  const [todayTasks, setTodayTasks] = useState<any[]>([]);

  // Real-time footer/overlay clock
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const optionsStr = now.toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      const timeStr = now.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', {
        hour12: true,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setCurrentTimeText(`${optionsStr} ${timeStr}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [lang]);

  // Hourly Chime Feature (deferred to useDesktopSoundPrefs when desktop shell is active)
  useEffect(() => {
    if (isDesktopShellActive || !hourlyChime) return;
    const checkChime = () => {
      const now = new Date();
      const mins = now.getMinutes();
      const secs = now.getSeconds();
      const curHour = now.getHours();
      const hourKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${curHour}`;

      if (mins === 0 && secs <= 5 && lastChimedHourKeyRef.current !== hourKey) {
        lastChimedHourKeyRef.current = hourKey;
        if (soundEnabled) {
          soundEngine.play(soundTheme, 'hourlyChime');
        }
        const hourStr = curHour.toString().padStart(2, '0') + ':00';
        const msg =
          lang === 'en'
            ? `[Hourly Chime] It is now ${hourStr}`
            : `[정각 알림] 현재 시각: ${hourStr} 입니다.`;
        addLog(msg);
        triggerNotification(msg, 'info');
      }
    };
    const interval = setInterval(checkChime, 1000);
    return () => clearInterval(interval);
  }, [isDesktopShellActive, hourlyChime, soundEnabled, soundTheme, lang]);

  const langRef = useRef(lang);
  langRef.current = lang;

  // Startup Today's Scheduled Tasks Alert Feature
  useEffect(() => {
    if (!startupTasksAlert) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const todays = await collectStartupTodayTasks();
        if (!cancelled && todays.length > 0) {
          setTodayTasks(todays);
          setTodayTasksModalOpen(true);
          addLog(
            langRef.current === 'en'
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
  }, [startupTasksAlert]);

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
        const warnMsg =
          lang === 'en'
            ? `[Battery Warning] Battery is critically low (${battery.level}%) during active timer! Connect AC power.`
            : `[배터리 경고] 타이머 실행 중 배터리가 15% 이하(${battery.level}%)입니다! 충전기를 연결해 주세요.`;
        addLog(warnMsg);
      }
    } else {
      if (lowBatteryToast) {
        if (battery?.charging) {
          const resolvedMsg =
            lang === 'en'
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
    let lockedForCurrentIdle = false;
    const handleUserActivity = () => {
      lastUserActivityRef.current = Date.now();
      lockedForCurrentIdle = false;
    };

    window.addEventListener('mousemove', handleUserActivity);
    window.addEventListener('mousedown', handleUserActivity);
    window.addEventListener('keydown', handleUserActivity);
    window.addEventListener('touchstart', handleUserActivity);
    window.addEventListener('scroll', handleUserActivity);

    let cancelled = false;
    let idlePollInFlight = false;
    const triggerWebAutoLock = () => {
      if (lockedForCurrentIdle) return;
      lockedForCurrentIdle = true;
      if (isCppWebView2Runtime()) {
        postCppHostRpc('lock_workstation');
        if (soundEnabled) {
          soundEngine.play(soundTheme, 'warningTick');
        }
        addLog(
          lang === 'en'
            ? `[Auto-Lock] Requested Windows OS session lock after ${idleLockMinutes}m idle.`
            : `[자동 화면 잠금] 유휴 상태(${idleLockMinutes}분)가 감지되어 Windows OS 세션 잠금을 요청했습니다.`
        );
      } else {
        lastUserActivityRef.current = Date.now();
        lockedForCurrentIdle = false;
        addLog(
          lang === 'en'
            ? `[Auto-Lock] Idle (${idleLockMinutes}m) detected — real OS lock requires the Windows desktop app.`
            : `[자동 화면 잠금] 유휴 상태(${idleLockMinutes}분) 감지 — 실제 OS 화면 잠금은 Windows 설치형 앱에서 동작합니다.`
        );
      }
    };

    const idleInterval = setInterval(() => {
      if (cancelled || isDesktopShellActive || !idleLockEnabled || timerState !== 'running' || isDesktopLocked) {
        lockedForCurrentIdle = false;
        return;
      }
      const threshold = idleLockMinutes * 60 * 1000;
      if (isCppWebView2Runtime()) {
        if (idlePollInFlight) return;
        idlePollInFlight = true;
        invokeCppHostRpc<{ id: string; ok: boolean; idle_ms?: number }>('get_system_idle_ms', {}, 800)
          .then(resp => {
            if (cancelled) return;
            const nativeIdleMs = typeof resp?.idle_ms === 'number' ? resp.idle_ms : null;
            const elapsed = nativeIdleMs !== null ? nativeIdleMs : Date.now() - lastUserActivityRef.current;
            if (elapsed < threshold) {
              lockedForCurrentIdle = false;
            } else {
              triggerWebAutoLock();
            }
          })
          .catch(() => {
            if (cancelled) return;
            const elapsed = Date.now() - lastUserActivityRef.current;
            if (elapsed < threshold) {
              lockedForCurrentIdle = false;
            } else {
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
      cancelled = true;
      window.removeEventListener('mousemove', handleUserActivity);
      window.removeEventListener('mousedown', handleUserActivity);
      window.removeEventListener('keydown', handleUserActivity);
      window.removeEventListener('touchstart', handleUserActivity);
      window.removeEventListener('scroll', handleUserActivity);
      clearInterval(idleInterval);
    };
  }, [isDesktopShellActive, idleLockEnabled, idleLockMinutes, timerState, isDesktopLocked, soundEnabled, soundTheme, lang]);

  // Clear stale lock flag since in-app lock overlay was removed in v3.5.0
  useEffect(() => {
    if (!isDesktopLocked) return;
    setIsDesktopLocked(false);
  }, [isDesktopLocked]);

  const unlockDesktopManually = () => {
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
  };

  return {
    currentTimeText,
    isDesktopLocked,
    setIsDesktopLocked,
    unlockDesktopManually,
    lowBatteryToast,
    dismissLowBatteryToast: () => setLowBatteryDismissed(true),
    todayTasksModalOpen,
    setTodayTasksModalOpen,
    todayTasks,
  };
}
