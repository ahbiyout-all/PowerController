import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SystemTelemetrySnapshot } from './useSystemTelemetry';
import { BACKUP_RESTORED_EVENT } from '../utils/backup/backupSchema';
import {
  invokeCppHostRpc,
  isCppWebView2Runtime,
  postCppHostRpc,
} from '../utils/cppWebViewBridge';
import {
  AutoDeferNoticeState,
  evaluatePreShutdownGuards,
  loadPreShutdownGuards,
  PRE_SHUTDOWN_GUARDS_CHANGED_EVENT,
  PreShutdownGuardConfig,
  sanitizePreShutdownGuardConfig,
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
      const next = loadPreShutdownGuards();
      setGuardConfig(next);
      if (isCppWebView2Runtime()) {
        postCppHostRpc('save_pre_shutdown_guards', { guards: next });
      }
    };
    const onConfigChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<PreShutdownGuardConfig>).detail;
      if (detail) {
        setGuardConfig(detail);
      } else {
        setGuardConfig(loadPreShutdownGuards());
      }
    };
    window.addEventListener(PRE_SHUTDOWN_GUARDS_CHANGED_EVENT, onConfigChanged);
    window.addEventListener(BACKUP_RESTORED_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener(PRE_SHUTDOWN_GUARDS_CHANGED_EVENT, onConfigChanged);
      window.removeEventListener(BACKUP_RESTORED_EVENT, syncFromStorage);
    };
  }, []);

  useEffect(() => {
    if (!isCppWebView2Runtime()) return;
    let active = true;
    invokeCppHostRpc<{
      ok: boolean;
      has_file?: boolean;
      guards?: unknown;
    }>('get_pre_shutdown_guards')
      .then((resp) => {
        if (!active || !resp?.ok) return;
        if (resp.has_file && resp.guards) {
          const sanitized = sanitizePreShutdownGuardConfig(resp.guards);
          savePreShutdownGuards(sanitized);
          guardConfigRef.current = sanitized;
          setGuardConfig(sanitized);
        } else {
          postCppHostRpc('save_pre_shutdown_guards', { guards: guardConfigRef.current });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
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
        if (isCppWebView2Runtime()) {
          postCppHostRpc('save_pre_shutdown_guards', { guards: saved });
        }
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

  const syncDeferState = useCallback((count: number) => {
    const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    defersUsedRef.current = safeCount;
    setDefersUsed(safeCount);
    if (safeCount === 0) {
      setDeferNotice(null);
    }
  }, []);

  const applyHostDeferralNotice = useCallback(
    (params: {
      mode: PowerMode;
      source: 'timer' | 'rule';
      deferCount: number;
      maxAutoDefers: number;
      deferMinutes: number;
      reasonEn: string;
      reasonKo: string;
    }) => {
      const safeCount = Number.isFinite(params.deferCount) ? Math.max(1, Math.floor(params.deferCount)) : 1;
      defersUsedRef.current = safeCount;
      setDefersUsed(safeCount);
      setDeferNotice({
        id: `host-defer-${Date.now()}`,
        mode: params.mode,
        deferCount: safeCount,
        maxAutoDefers:
          Number.isFinite(params.maxAutoDefers) && params.maxAutoDefers > 0
            ? params.maxAutoDefers
            : guardConfigRef.current.maxAutoDefers,
        deferMinutes:
          Number.isFinite(params.deferMinutes) && params.deferMinutes > 0
            ? params.deferMinutes
            : guardConfigRef.current.autoDeferMinutes,
        matchedProcesses: [],
        cpuBusy: false,
        cpuPct: 0,
        reasonSummaryEn: params.reasonEn,
        reasonSummaryKo: params.reasonKo,
        source: params.source,
        triggeredAtMs: Date.now(),
      });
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
    syncDeferState,
    applyHostDeferralNotice,
    resetDeferralSession,
    dismissDeferralBanner,
  };
}
