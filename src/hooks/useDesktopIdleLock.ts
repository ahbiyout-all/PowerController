import React, { useEffect, useRef, useState } from 'react';
import { SoundTheme } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime, postCppHostRpc } from '../utils/cppWebViewBridge';

export interface UseDesktopIdleLockParams {
  isTimerRunning: boolean;
  currentSoundTheme: SoundTheme;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  showInAppToast: (msg: string) => void;
  onPowerSavingChange?: (enabled: boolean) => void;
  onIdleLockEnabledChange?: (enabled: boolean) => void;
  onIdleLockMinutesChange?: (minutes: number) => void;
}

export function useDesktopIdleLock({
  isTimerRunning,
  currentSoundTheme,
  isEn,
  L,
  showInAppToast,
  onPowerSavingChange,
  onIdleLockEnabledChange,
  onIdleLockMinutesChange,
}: UseDesktopIdleLockParams) {
  const [powerSavingToggle, setPowerSavingToggleState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_saving_mode');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const powerSavingRef = useRef(powerSavingToggle);
  powerSavingRef.current = powerSavingToggle;

  const [idleLockEnabled, setIdleLockEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_idle_lock_enabled');
      return saved !== null ? saved === 'true' : false;
    } catch {
      return false;
    }
  });
  const idleLockEnabledRef = useRef(idleLockEnabled);
  idleLockEnabledRef.current = idleLockEnabled;

  const [idleLockMinutes, setIdleLockMinutesState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_idle_lock_minutes');
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? Math.min(1440, parsed) : 5;
    } catch {
      return 5;
    }
  });
  const idleLockMinutesRef = useRef(idleLockMinutes);
  idleLockMinutesRef.current = idleLockMinutes;

  const setPowerSavingToggle: React.Dispatch<React.SetStateAction<boolean>> = (value) => {
    const next = typeof value === 'function' ? (value as (p: boolean) => boolean)(powerSavingRef.current) : value;
    powerSavingRef.current = next;
    setPowerSavingToggleState(next);
    onPowerSavingChange?.(next);
  };

  const setIdleLockEnabled: React.Dispatch<React.SetStateAction<boolean>> = (value) => {
    const next = typeof value === 'function' ? (value as (p: boolean) => boolean)(idleLockEnabledRef.current) : value;
    idleLockEnabledRef.current = next;
    setIdleLockEnabledState(next);
    onIdleLockEnabledChange?.(next);
  };

  const setIdleLockMinutes: React.Dispatch<React.SetStateAction<number>> = (value) => {
    const next = typeof value === 'function' ? (value as (p: number) => number)(idleLockMinutesRef.current) : value;
    idleLockMinutesRef.current = next;
    setIdleLockMinutesState(next);
    onIdleLockMinutesChange?.(next);
  };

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
    const triggerIdleAutoLock = () => {
      if (lockedForCurrentIdle) return;
      lockedForCurrentIdle = true;
      if (isCppWebView2Runtime()) {
        postCppHostRpc('lock_workstation');
        soundEngine.play(currentSoundTheme, 'warningTick');
        showInAppToast(
          L(
            `유휴 상태 감지(${idleLockMinutes}분): Windows OS 세션을 잠급니다.`,
            `Idle timeout (${idleLockMinutes}m): Locking Windows OS session.`
          )
        );
      } else {
        lastUserActivityRef.current = Date.now();
        lockedForCurrentIdle = false;
        showInAppToast(
          L(
            `유휴 상태(${idleLockMinutes}분) 감지 — 실제 Windows 화면 잠금은 데스크톱 앱에서 동작합니다.`,
            `Idle (${idleLockMinutes}m) detected — real OS screen lock runs in the Windows desktop app.`
          )
        );
      }
    };

    const idleInterval = setInterval(() => {
      if (cancelled || !idleLockEnabled || !isTimerRunning || isDesktopLocked) {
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
              triggerIdleAutoLock();
            }
          })
          .catch(() => {
            if (cancelled) return;
            const elapsed = Date.now() - lastUserActivityRef.current;
            if (elapsed < threshold) {
              lockedForCurrentIdle = false;
            } else {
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
    setIsDesktopLocked(false);
  }, [isDesktopLocked]);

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
