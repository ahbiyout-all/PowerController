import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SystemTelemetrySnapshot } from './useSystemTelemetry';
import { BACKUP_RESTORED_EVENT } from '../utils/backup/backupSchema';
import {
  AutoDeferNoticeState,
  evaluatePreShutdownGuards,
  loadPreShutdownGuards,
  PRE_SHUTDOWN_GUARDS_CHANGED_EVENT,
  PreShutdownGuardConfig,
  savePreShutdownGuards,
} from '../utils/preShutdownGuards';
import type { PowerMode } from '../types';

export function usePreShutdownGuards(
  systemStatus: SystemTelemetrySnapshot | null | undefined,
  powerMode: PowerMode
) {
  const [guardConfig, setGuardConfig] = useState<PreShutdownGuardConfig>(() =>
    loadPreShutdownGuards()
  );
  const guardConfigRef = useRef<PreShutdownGuardConfig>(guardConfig);
  guardConfigRef.current = guardConfig;

  const [defersUsed, setDefersUsed] = useState<number>(0);
  const defersUsedRef = useRef<number>(0);
  defersUsedRef.current = defersUsed;

  const [deferNotice, setDeferNotice] = useState<AutoDeferNoticeState | null>(null);

  useEffect(() => {
    const syncFromStorage = () => {
      setGuardConfig(loadPreShutdownGuards());
    };
    const onConfigChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<PreShutdownGuardConfig>).detail;
      if (detail) {
        setGuardConfig(detail);
      } else {
        syncFromStorage();
      }
    };
    window.addEventListener(PRE_SHUTDOWN_GUARDS_CHANGED_EVENT, onConfigChanged);
    window.addEventListener(BACKUP_RESTORED_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener(PRE_SHUTDOWN_GUARDS_CHANGED_EVENT, onConfigChanged);
      window.removeEventListener(BACKUP_RESTORED_EVENT, syncFromStorage);
    };
  }, []);

  const updateGuardConfig = useCallback(
    (
      updater:
        | PreShutdownGuardConfig
        | ((prev: PreShutdownGuardConfig) => PreShutdownGuardConfig)
    ) => {
      setGuardConfig(prev => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const saved = savePreShutdownGuards(next);
        guardConfigRef.current = saved;
        return saved;
      });
    },
    []
  );

  const liveEvaluation = useMemo(
    () => evaluatePreShutdownGuards(guardConfig, systemStatus, powerMode, defersUsed),
    [guardConfig, systemStatus, powerMode, defersUsed]
  );

  const recordAutoDefer = useCallback(
    (
      mode: PowerMode,
      source: 'timer' | 'rule',
      matchedProcesses: string[],
      cpuBusy: boolean,
      cpuPct: number,
      reasonSummaryEn: string,
      reasonSummaryKo: string,
      extra?: {
        networkBusy?: boolean;
        networkKBps?: number | null;
        diskBusy?: boolean;
        diskKBps?: number | null;
      }
    ) => {
      const nextCount = defersUsedRef.current + 1;
      defersUsedRef.current = nextCount;
      setDefersUsed(nextCount);
      setDeferNotice({
        id: `defer-${Date.now()}`,
        mode,
        deferCount: nextCount,
        maxAutoDefers: guardConfigRef.current.maxAutoDefers,
        deferMinutes: guardConfigRef.current.autoDeferMinutes,
        matchedProcesses,
        cpuBusy,
        cpuPct,
        ...(extra?.networkBusy !== undefined ? { networkBusy: extra.networkBusy } : {}),
        ...(extra?.networkKBps !== undefined ? { networkKBps: extra.networkKBps } : {}),
        ...(extra?.diskBusy !== undefined ? { diskBusy: extra.diskBusy } : {}),
        ...(extra?.diskKBps !== undefined ? { diskKBps: extra.diskKBps } : {}),
        reasonSummaryEn,
        reasonSummaryKo,
        source,
        triggeredAtMs: Date.now(),
      });
      return nextCount;
    },
    []
  );

  const resetDeferralSession = useCallback(() => {
    defersUsedRef.current = 0;
    setDefersUsed(0);
    setDeferNotice(null);
  }, []);

  const dismissDeferralBanner = useCallback(() => {
    setDeferNotice(null);
  }, []);

  return {
    guardConfig,
    guardConfigRef,
    updateGuardConfig,
    defersUsed,
    defersUsedRef,
    deferNotice,
    liveEvaluation,
    recordAutoDefer,
    resetDeferralSession,
    dismissDeferralBanner,
  };
}
