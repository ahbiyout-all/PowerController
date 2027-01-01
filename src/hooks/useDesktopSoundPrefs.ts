import { useEffect, useRef, useState } from 'react';
import { SoundTheme } from '../types';
import { soundEngine, SOUND_THEMES } from '../utils/soundEngine';

export type DesktopSoundTrigger =
  | 'buttonClick'
  | 'actionSuccess'
  | 'warningTick'
  | 'timerAlarm'
  | 'hourlyChime'
  | 'preview';

export type DesktopSoundTestTrigger =
  | 'preview'
  | 'warningTick'
  | 'hourlyChime'
  | 'timerAlarm'
  | 'actionSuccess';

export interface UseDesktopSoundPrefsParams {
  propSoundTheme?: SoundTheme;
  onSoundThemeChange?: (theme: SoundTheme) => void;
  propSoundVolume?: number;
  onSoundVolumeChange?: (volume: number) => void;
  propHourlyChime?: boolean;
  onHourlyChimeChange?: (enabled: boolean) => void;
  propSoundFeedbackEnabled?: boolean;
  onSoundFeedbackChange?: (enabled: boolean) => void;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  showInAppToast: (msg: string) => void;
}

export function useDesktopSoundPrefs({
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
}: UseDesktopSoundPrefsParams) {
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
    if (propSoundFeedbackEnabled !== undefined) return propSoundFeedbackEnabled;
    try {
      const saved = localStorage.getItem('power_sound_feedback');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const [selectedSoundTestTrigger, setSelectedSoundTestTrigger] =
    useState<DesktopSoundTestTrigger>('preview');

  const [prevSoundVolume, setPrevSoundVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('power_sound_prev_volume');
      const parsed = saved !== null ? parseInt(saved, 10) : NaN;
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.min(100, Math.max(10, parsed));
      }
      return currentSoundVolume > 0 ? currentSoundVolume : 80;
    } catch {
      return 80;
    }
  });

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

  const lastChimedHourRef = useRef<string>('');
  useEffect(() => {
    if (!currentHourlyChime) return;
    const interval = setInterval(() => {
      const now = new Date();
      const hourKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}`;
      if (now.getMinutes() === 0 && now.getSeconds() <= 2 && lastChimedHourRef.current !== hourKey) {
        lastChimedHourRef.current = hourKey;
        soundEngine.play(currentSoundTheme, 'hourlyChime');
        showInAppToast(L(`정각 알림 (${now.getHours()}시 정각)`, `Hourly Chime (${now.getHours()}:00)`));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [currentHourlyChime, currentSoundTheme, isEn]);

  const playSoundEffect = (trigger: DesktopSoundTrigger, overrideTheme?: SoundTheme) => {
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

  const handleSoundFeedbackToggle = (enabled: boolean) => {
    setSoundFeedbackEnabled(enabled);
    onSoundFeedbackChange?.(enabled);
    try {
      localStorage.setItem('power_sound_feedback', enabled ? 'true' : 'false');
    } catch {}
  };

  return {
    currentSoundTheme,
    setCurrentSoundTheme,
    currentSoundThemeRef,
    currentSoundVolume,
    setCurrentSoundVolume,
    prevSoundVolume,
    currentHourlyChime,
    setCurrentHourlyChime,
    soundFeedbackEnabled,
    setSoundFeedbackEnabled,
    handleSoundFeedbackToggle,
    selectedSoundTestTrigger,
    setSelectedSoundTestTrigger,
    playSoundEffect,
    handleSelectSoundTheme,
    handleVolumeChange,
    handleToggleMuteAllDesktop,
    handleHourlyChimeToggle,
  };
}
