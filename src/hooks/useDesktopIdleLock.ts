import { useEffect, useRef, useState } from 'react';
import { SoundTheme } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime, postCppHostRpc } from '../utils/cppWebViewBridge';

export interface UseDesktopIdleLockParams {
  isTimerRunning: boolean;
  currentSoundTheme: SoundTheme;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  showInAppToast: (msg: string) => void;
}

export function useDesktopIdleLock({
  isTimerRunning,
  currentSoundTheme,
  isEn,
  L,
  showInAppToast,
}: UseDesktopIdleLockParams) {
  const [powerSavingToggle, setPowerSavingToggle] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_saving_mode');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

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
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? Math.min(1440, parsed) : 5;
    } catch {
      return 5;
    }
  });

  const [isDesktopLocked, setIsDesktopLocked] = useState<boolean>(false);
  const lastUserActivityRef = useRef<number>(Date.now());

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
    const handleUserActivity = () => {
      lastUserActivityRef.current = Date.now();
    };

    window.addEventListener('mousemove', handleUserActivity);
    window.addEventListener('mousedown', handleUserActivity);
    window.addEventListener('keydown', handleUserActivity);
    window.addEventListener('touchstart', handleUserActivity);
    window.addEventListener('scroll', handleUserActivity);

    let cancelled = false;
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
      if (cancelled || !idleLockEnabled || !isTimerRunning || isDesktopLocked) return;
      const threshold = idleLockMinutes * 60 * 1000;
      if (isCppWebView2Runtime()) {
        if (idlePollInFlight) return;
        idlePollInFlight = true;
        invokeCppHostRpc<{ id: string; ok: boolean; idle_ms?: number }>('get_system_idle_ms', {}, 800)
          .then(resp => {
            if (cancelled) return;
            const nativeIdleMs = typeof resp?.idle_ms === 'number' ? resp.idle_ms : null;
            const elapsed = nativeIdleMs !== null ? nativeIdleMs : Date.now() - lastUserActivityRef.current;
            if (elapsed >= threshold) {
              triggerIdleAutoLock();
            }
          })
          .catch(() => {
            if (cancelled) return;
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
      cancelled = true;
      window.removeEventListener('mousemove', handleUserActivity);
      window.removeEventListener('mousedown', handleUserActivity);
      window.removeEventListener('keydown', handleUserActivity);
      window.removeEventListener('touchstart', handleUserActivity);
      window.removeEventListener('scroll', handleUserActivity);
      clearInterval(idleInterval);
    };
  }, [idleLockEnabled, idleLockMinutes, isTimerRunning, isDesktopLocked, currentSoundTheme, isEn]);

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

  return {
    powerSavingToggle,
    setPowerSavingToggle,
    idleLockEnabled,
    setIdleLockEnabled,
    idleLockMinutes,
    setIdleLockMinutes,
    isDesktopLocked,
    setIsDesktopLocked,
    lastUserActivityRef,
    lockClockText,
  };
}
