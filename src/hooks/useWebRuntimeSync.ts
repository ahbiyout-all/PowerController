import React, { useEffect } from 'react';
import type { LabDevice, PowerMode, TimerState } from '../types';
import type { BackupPreferences } from '../utils/backupHelpers';
import type { CompactWidgetDesign } from '../components/compact/CompactWidgetShared';
import type { AppLang } from '../utils/i18n';
import { useBackupRestoreSync } from './useBackupRestoreSync';

interface UseWebRuntimeSyncParams {
  viewMode: 'desktop' | 'web';
  timerState: TimerState;
  secondsRemaining: number;
  powerMode: PowerMode;
  setLabDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  lang: AppLang;
  applyRestoredPreferences: (p: BackupPreferences) => void;
  setWidgetDesign: (v: CompactWidgetDesign) => void;
  setWidgetWidth: (v: number) => void;
  setClockFontSize: (v: number) => void;
  setTimerFontSize: (v: number) => void;
  setWidgetOpacity: (v: number) => void;
  setMainOpacity: (v: number) => void;
  setShowCurrentTimeCompact: (v: boolean) => void;
  setSelectedFont: (v: string) => void;
  syncDraftWithBackup: (p: BackupPreferences) => void;
  addLog: (msg: string) => void;
}

export function useWebRuntimeSync(params: UseWebRuntimeSyncParams): void {
  const {
    viewMode,
    timerState,
    secondsRemaining,
    powerMode,
    setLabDevices,
    lang,
    applyRestoredPreferences,
    setWidgetDesign,
    setWidgetWidth,
    setClockFontSize,
    setTimerFontSize,
    setWidgetOpacity,
    setMainOpacity,
    setShowCurrentTimeCompact,
    setSelectedFont,
    syncDraftWithBackup,
    addLog,
  } = params;

  // Live Seat #01 (Host PC) Telemetry Sync from Web Main Controller
  useEffect(() => {
    if (viewMode !== 'web') return;
    const isRunningOrPaused = timerState === 'running' || timerState === 'paused';
    setLabDevices((prev) =>
      prev.map((d) =>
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
  }, [viewMode, timerState, secondsRemaining, powerMode, setLabDevices]);

  useBackupRestoreSync((snapshot) => {
    const p = snapshot.preferences;
    applyRestoredPreferences(p);
    if (p.widgetDesign) setWidgetDesign(p.widgetDesign);
    if (typeof p.widgetWidth === 'number') setWidgetWidth(p.widgetWidth);
    if (typeof p.clockFontSize === 'number') setClockFontSize(p.clockFontSize);
    if (typeof p.timerFontSize === 'number') setTimerFontSize(p.timerFontSize);
    if (typeof p.widgetOpacity === 'number') setWidgetOpacity(p.widgetOpacity);
    if (typeof p.mainOpacity === 'number') setMainOpacity(p.mainOpacity);
    if (typeof p.showCurrentTimeCompact === 'boolean') {
      setShowCurrentTimeCompact(p.showCurrentTimeCompact);
    }
    if (p.selectedFont) setSelectedFont(p.selectedFont);
    syncDraftWithBackup(p);

    const activeLang = p.lang ?? lang;
    addLog(
      activeLang === 'en'
        ? `Backup restored live (web rules: ${snapshot.schedules.length}, favorites: ${snapshot.favorites.length}).`
        : `백업이 새로고침 없이 즉시 복원되었습니다 (웹 규칙 ${snapshot.schedules.length}건 · 즐겨찾기 ${snapshot.favorites.length}건).`
    );
  });
}
