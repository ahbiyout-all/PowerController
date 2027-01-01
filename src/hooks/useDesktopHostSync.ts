import React, { useEffect, useState } from 'react';
import { PairingState, SoundTheme } from '../types';
import { soundEngine } from '../utils/soundEngine';
import {
  invokeCppHostRpc,
  isCppWebView2Runtime,
  NativeAppRole,
  postCppHostRpc,
  subscribeCppHostEvents,
} from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';
import {
  decodeDaysCsv,
  mapCmdToRuleMode,
  normalizePairingPayload,
  ScheduleRuleItem,
} from '../utils/desktopHelpers';
import type { ReleaseInfo } from '../components/GitHubUpdateBanner';
import type { DesktopSoundTrigger } from './useDesktopSoundPrefs';
import {
  computeNextAlarmForDesktopClock,
  normalizeAlarmClockSettings,
  saveAlarmClockSettings,
  type AlarmClockSettings,
} from '../utils/alarmClockHelpers';
import {
  loadScheduleExceptions,
  normalizeScheduleExceptions,
  saveScheduleExceptions,
  type ScheduleExceptionEntry,
} from '../utils/schedulerHolidays';

export interface DesktopSecretStatus {
  configured: boolean;
  secretLength: number;
  fingerprint: string;
  masterKeyRequired?: boolean;
}

export interface UseDesktopHostSyncParams {
  lockedRole: NativeAppRole | null;
  activeApp: 'main' | 'network';
  showSettingsModal: boolean;
  isTimerRunning: boolean;
  isTimerPaused: boolean;
  powerMode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';
  remainingSecondsRef: React.MutableRefObject<number>;
  targetEndMsRef: React.MutableRefObject<number>;
  currentLangRef: React.MutableRefObject<AppLang>;
  currentSoundThemeRef: React.MutableRefObject<SoundTheme>;
  applyExternalReleaseRef: React.MutableRefObject<(release: ReleaseInfo, openConfirm?: boolean) => void>;
  setAutoStart: (val: boolean) => void;
  setBootToTray: (val: boolean) => void;
  setMinimizeToTray: (val: boolean) => void;
  setForceClose: (val: boolean) => void;
  setNetworkReceive: (val: boolean) => void;
  setRules: React.Dispatch<React.SetStateAction<ScheduleRuleItem[]>>;
  setScheduleExceptions?: React.Dispatch<React.SetStateAction<ScheduleExceptionEntry[]>>;
  setLogs: React.Dispatch<React.SetStateAction<string[]>>;
  setIsTimerRunning: (val: boolean) => void;
  setIsTimerPaused: (val: boolean) => void;
  setRemainingSeconds: (val: number) => void;
  setTotalSeconds: React.Dispatch<React.SetStateAction<number>>;
  setPowerMode: (mode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm') => void;
  playSoundEffect: (trigger: DesktopSoundTrigger) => void;
  L: (ko: string, en: string) => string;
  showInAppToast: (msg: string) => void;
  alarmClockSettings: AlarmClockSettings;
  setAlarmClockSettings: React.Dispatch<React.SetStateAction<AlarmClockSettings>>;
  rules: ScheduleRuleItem[];
  currentLang: AppLang;
  isLight: boolean;
  defersUsedRef?: React.MutableRefObject<number>;
  onSyncGuardDefersUsed?: (count: number) => void;
  onApplyHostDeferralNotice?: (params: {
    mode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';
    source: 'timer' | 'rule';
    deferCount: number;
    maxAutoDefers: number;
    deferMinutes: number;
    reasonEn: string;
    reasonKo: string;
  }) => void;
  onClearDeferNotice?: () => void;
}

export function useDesktopHostSync({
  lockedRole,
  activeApp,
  showSettingsModal,
  isTimerRunning,
  isTimerPaused,
  powerMode,
  remainingSecondsRef,
  targetEndMsRef,
  currentLangRef,
  currentSoundThemeRef,
  applyExternalReleaseRef,
  setAutoStart,
  setBootToTray,
  setMinimizeToTray,
  setForceClose,
  setNetworkReceive,
  setRules,
  setScheduleExceptions,
  setLogs,
  setIsTimerRunning,
  setIsTimerPaused,
  setRemainingSeconds,
  setTotalSeconds,
  setPowerMode,
  playSoundEffect,
  L,
  showInAppToast,
  alarmClockSettings,
  setAlarmClockSettings,
  rules,
  currentLang,
  isLight,
  defersUsedRef,
  onSyncGuardDefersUsed,
  onApplyHostDeferralNotice,
  onClearDeferNotice,
}: UseDesktopHostSyncParams) {
  const [pairingState, setPairingState] = useState<PairingState | null>(null);
  const [secretStatus, setSecretStatus] = useState<DesktopSecretStatus | null>(null);
  const isTimerRunningRef = React.useRef<boolean>(isTimerRunning);
  isTimerRunningRef.current = isTimerRunning;
  const powerModeRef = React.useRef(powerMode);
  powerModeRef.current = powerMode;
  const showInAppToastRef = React.useRef(showInAppToast);
  showInAppToastRef.current = showInAppToast;
  const onApplyHostDeferralNoticeRef = React.useRef(onApplyHostDeferralNotice);
  onApplyHostDeferralNoticeRef.current = onApplyHostDeferralNotice;
  const onSyncGuardDefersUsedRef = React.useRef(onSyncGuardDefersUsed);
  onSyncGuardDefersUsedRef.current = onSyncGuardDefersUsed;
  const onClearDeferNoticeRef = React.useRef(onClearDeferNotice);
  onClearDeferNoticeRef.current = onClearDeferNotice;

  const refreshClientPairingState = async () => {
    if (lockedRole === 'scheduler') return;
    if (isCppWebView2Runtime()) {
      const pResp = await invokeCppHostRpc('get_pairing_state');
      if (pResp?.ok) {
        setPairingState(normalizePairingPayload(pResp));
      }
      return;
    }
    try {
      const res = await fetch('/api/fleet/security');
      if (res.ok) {
        const data = await res.json();
        const linked = Boolean(data.samePcLinked ?? data.samePcAnchorActive);
        setPairingState({
          paired: linked,
          samePcLinked: linked,
          sessionConnected: false,
          schedulerIp: linked ? '127.0.0.1' : '',
          schedulerHostname: linked ? 'Local Control Tower' : '',
          schedulerHwid: '',
          pendingRequest: null,
        });
      }
    } catch {
      // Ignore transient network errors
    }
  };

  useEffect(() => {
    let active = true;

    if (!isCppWebView2Runtime()) {
      if (lockedRole !== 'scheduler') {
        void refreshClientPairingState();
      }
      return;
    }

    (async () => {
      const prefsResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        boot_to_tray?: boolean;
        minimize_to_tray?: boolean;
        force_close?: boolean;
        receiver_enabled?: boolean;
        auto_start?: boolean;
      }>('get_agent_prefs');
      if (active && prefsResp?.ok) {
        if (typeof prefsResp.auto_start === 'boolean') setAutoStart(prefsResp.auto_start);
        if (typeof prefsResp.boot_to_tray === 'boolean') setBootToTray(prefsResp.boot_to_tray);
        if (typeof prefsResp.minimize_to_tray === 'boolean') setMinimizeToTray(prefsResp.minimize_to_tray);
        if (typeof prefsResp.force_close === 'boolean') setForceClose(prefsResp.force_close);
        if (typeof prefsResp.receiver_enabled === 'boolean') setNetworkReceive(prefsResp.receiver_enabled);
      }

      if (lockedRole === 'scheduler') return;

      const rulesResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        rules?: Array<{
          id?: string;
          name?: string;
          rule_name?: string;
          cmd?: string;
          time?: string;
          days_csv?: string;
          enabled?: boolean;
          force_close?: boolean;
        }>;
      }>('get_rules');
      if (active && rulesResp?.ok && Array.isArray(rulesResp.rules)) {
        const langNow = currentLangRef.current;
        const isEnNow = langNow === 'en';
        const mapped: ScheduleRuleItem[] = rulesResp.rules.map((r, idx) => ({
          id: r.id || `rule-${idx + 1}`,
          name: r.name || r.rule_name || 'Scheduled Rule',
          mode: mapCmdToRuleMode(r.cmd || 'shutdown'),
          time: r.time || '18:00',
          days: decodeDaysCsv(r.days_csv || '0,1,2,3,4,5,6', langNow),
          enabled: r.enabled !== false,
          forceClose: r.force_close !== false,
        }));
        setRules(mapped);
        try {
          localStorage.setItem('power_desktop_schedule_rules', JSON.stringify(mapped));
        } catch {}
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Native Config] Loaded ${mapped.length} persistent rule(s) from %LOCALAPPDATA%\\PowerController.`
            : `[${ts}] [로컬 설정] %LOCALAPPDATA%\\PowerController에서 예약 규칙 ${mapped.length}건을 불러왔습니다.`,
          ...prev.slice(0, 49),
        ]);
      }

      const excResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        has_file?: boolean;
        exceptions?: unknown[];
      }>('get_schedule_exceptions');
      if (active && excResp?.ok) {
        if (excResp.has_file && Array.isArray(excResp.exceptions)) {
          const normalized = normalizeScheduleExceptions(excResp.exceptions);
          saveScheduleExceptions(normalized);
          setScheduleExceptions?.(normalized);
        } else {
          const localExc = loadScheduleExceptions();
          if (localExc.length > 0) {
            postCppHostRpc('save_schedule_exceptions', { exceptions: localExc });
          }
        }
      }

      const pResp = await invokeCppHostRpc('get_pairing_state');
      if (active && pResp?.ok) {
        setPairingState(normalizePairingPayload(pResp));
      }
    })();

    if (lockedRole === 'scheduler') {
      return () => {
        active = false;
      };
    }

    const unsub = subscribeCppHostEvents(payload => {
      if (!active) return;
      const ev = payload.event;
      const langNow = currentLangRef.current;
      const isEnNow = langNow === 'en';
      if (ev === 'pairing_state') {
        setPairingState(normalizePairingPayload(payload));
      } else if (ev === 'pairing_request') {
        setPairingState(prev => ({
          paired: prev?.paired ?? false,
          samePcLinked: prev?.samePcLinked ?? false,
          sessionConnected: prev?.sessionConnected ?? false,
          schedulerIp: prev?.schedulerIp ?? '',
          schedulerHostname: prev?.schedulerHostname ?? '',
          schedulerHwid: prev?.schedulerHwid ?? '',
          pendingRequest: {
            active: true,
            reqId: String(payload.req_id || ''),
            schedulerIp: String(payload.scheduler_ip || ''),
            schedulerHostname: String(payload.scheduler_hostname || 'PowerNetworkScheduler'),
            schedulerHwid: String(payload.scheduler_hwid || ''),
            sasCode: String(payload.sas_code || ''),
            expiresUtc: Number(payload.expires_utc || 0),
          },
        }));
        soundEngine.play(currentSoundThemeRef.current, 'warningTick');
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Settings] Received Control Tower pairing request (${String(payload.scheduler_ip || '')}, SAS ${String(payload.sas_code || '')}).`
            : `[${ts}] [환경설정] 원격 관제 연결 승인 요청 도착 (${String(payload.scheduler_ip || '')}, 코드 ${String(payload.sas_code || '')}).`,
          ...prev.slice(0, 49),
        ]);
      } else if (ev === 'timer_control') {
        const action = String(payload.action || '').toLowerCase();
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        if (action === 'pause') {
          targetEndMsRef.current = 0;
          setIsTimerPaused(true);
          if (typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0) {
            setRemainingSeconds(payload.remaining_seconds);
          }
          soundEngine.play(currentSoundThemeRef.current, 'buttonClick');
          setLogs(prev => [
            isEnNow ? `[${ts}] [Sync] Timer paused.` : `[${ts}] [동기화] 타이머가 일시 정지되었습니다.`,
            ...prev.slice(0, 49),
          ]);
        } else if (action === 'resume') {
          const nextRem =
            typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0
              ? payload.remaining_seconds
              : remainingSecondsRef.current;
          targetEndMsRef.current = nextRem > 0 ? Date.now() + nextRem * 1000 : 0;
          if (typeof payload.active_mode === 'string' && payload.active_mode) {
            setPowerMode(mapCmdToRuleMode(payload.active_mode));
          }
          setIsTimerRunning(true);
          setIsTimerPaused(false);
          if (typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0) {
            setRemainingSeconds(payload.remaining_seconds);
          }
          if (typeof payload.reason_en === 'string' || typeof payload.reason_ko === 'string') {
            const deferCount = typeof payload.guard_defers_used === 'number' ? payload.guard_defers_used : 1;
            const maxDefers = typeof payload.max_auto_defers === 'number' ? payload.max_auto_defers : 3;
            const mins =
              typeof payload.auto_defer_minutes === 'number'
                ? payload.auto_defer_minutes
                : Math.max(1, Math.round(nextRem / 60));
            const reasonKo = String(payload.reason_ko || payload.reason_en || '');
            const reasonEn = String(payload.reason_en || payload.reason_ko || '');
            const resolvedMode =
              typeof payload.active_mode === 'string' && payload.active_mode
                ? mapCmdToRuleMode(payload.active_mode)
                : powerModeRef.current;
            onApplyHostDeferralNoticeRef.current?.({
              mode: resolvedMode,
              source: payload.defer_source === 'rule' ? 'rule' : 'timer',
              deferCount,
              maxAutoDefers: maxDefers,
              deferMinutes: mins,
              reasonEn,
              reasonKo,
            });
            soundEngine.play(currentSoundThemeRef.current, 'warningTick');
            setLogs(prev => [
              isEnNow
                ? `[${ts}] [Smart Guard ${deferCount}/${maxDefers}] Action auto-deferred +${mins}m (${reasonEn})`
                : `[${ts}] [안전 가드 ${deferCount}/${maxDefers}] 전원 동작 +${mins}분 자동 연기 (${reasonKo})`,
              ...prev.slice(0, 49),
            ]);
            showInAppToastRef.current(
              isEnNow
                ? `[Smart Guard] Auto-deferred +${mins}m (${reasonEn})`
                : `[안전 가드] +${mins}분 자동 연기 (${reasonKo})`
            );
          } else {
            if (typeof payload.guard_defers_used === 'number') {
              onSyncGuardDefersUsedRef.current?.(payload.guard_defers_used);
            }
            soundEngine.play(currentSoundThemeRef.current, 'actionSuccess');
            setLogs(prev => [
              isEnNow ? `[${ts}] [Sync] Timer resumed.` : `[${ts}] [동기화] 타이머가 재개되었습니다.`,
              ...prev.slice(0, 49),
            ]);
          }
        } else if (action === 'cancel') {
          onClearDeferNoticeRef.current?.();
          onSyncGuardDefersUsedRef.current?.(0);
          targetEndMsRef.current = 0;
          setIsTimerRunning(false);
          setIsTimerPaused(false);
          soundEngine.play(currentSoundThemeRef.current, 'warningTick');
          setLogs(prev => [
            isEnNow ? `[${ts}] [Sync] Timer cancelled.` : `[${ts}] [동기화] 타이머가 취소되었습니다.`,
            ...prev.slice(0, 49),
          ]);
        } else if (action === 'start') {
          const nextRem =
            typeof payload.remaining_seconds === 'number' && payload.remaining_seconds > 0
              ? payload.remaining_seconds
              : 600;
          const nextTotal =
            typeof payload.total_seconds === 'number' && payload.total_seconds > 0
              ? payload.total_seconds
              : nextRem;
          targetEndMsRef.current = Date.now() + nextRem * 1000;
          setTotalSeconds(nextTotal);
          setRemainingSeconds(nextRem);
          if (typeof payload.active_mode === 'string' && payload.active_mode) {
            setPowerMode(mapCmdToRuleMode(payload.active_mode));
          }
          setIsTimerRunning(true);
          setIsTimerPaused(false);
          if (typeof payload.reason_en === 'string' || typeof payload.reason_ko === 'string') {
            const deferCount = typeof payload.guard_defers_used === 'number' ? payload.guard_defers_used : 1;
            const maxDefers = typeof payload.max_auto_defers === 'number' ? payload.max_auto_defers : 3;
            const mins =
              typeof payload.auto_defer_minutes === 'number'
                ? payload.auto_defer_minutes
                : Math.max(1, Math.round(nextRem / 60));
            const reasonKo = String(payload.reason_ko || payload.reason_en || '');
            const reasonEn = String(payload.reason_en || payload.reason_ko || '');
            const ruleName = String(payload.rule_name || '');
            const resolvedMode =
              typeof payload.active_mode === 'string' && payload.active_mode
                ? mapCmdToRuleMode(payload.active_mode)
                : powerModeRef.current;
            onApplyHostDeferralNoticeRef.current?.({
              mode: resolvedMode,
              source: payload.defer_source === 'rule' ? 'rule' : 'timer',
              deferCount,
              maxAutoDefers: maxDefers,
              deferMinutes: mins,
              reasonEn,
              reasonKo,
            });
            soundEngine.play(currentSoundThemeRef.current, 'warningTick');
            setLogs(prev => [
              isEnNow
                ? `[${ts}] [Smart Guard ${deferCount}/${maxDefers}] ${ruleName ? `Rule '${ruleName}' ` : 'Action '}auto-deferred +${mins}m (${reasonEn})`
                : `[${ts}] [안전 가드 ${deferCount}/${maxDefers}] ${ruleName ? `규칙 '${ruleName}' ` : '전원 동작 '}+${mins}분 자동 연기 (${reasonKo})`,
              ...prev.slice(0, 49),
            ]);
            showInAppToastRef.current(
              isEnNow
                ? `[Smart Guard] Auto-deferred +${mins}m (${reasonEn})`
                : `[안전 가드] +${mins}분 자동 연기 (${reasonKo})`
            );
          } else {
            if (typeof payload.guard_defers_used === 'number') {
              onSyncGuardDefersUsedRef.current?.(payload.guard_defers_used);
            }
            soundEngine.play(currentSoundThemeRef.current, 'actionSuccess');
            setLogs(prev => [
              isEnNow ? `[${ts}] [Sync] Timer started.` : `[${ts}] [동기화] 타이머가 시작되었습니다.`,
              ...prev.slice(0, 49),
            ]);
          }
        }
      } else if (ev === 'rules_synced' && Array.isArray(payload.rules)) {
        const mapped: ScheduleRuleItem[] = (payload.rules as Array<Record<string, unknown>>).map((r, idx) => ({
          id: String(r.id || `rule-${idx + 1}`),
          name: String(r.name || r.rule_name || 'Scheduled Rule'),
          mode: mapCmdToRuleMode(String(r.cmd || 'shutdown')),
          time: String(r.time || r.schedule_time || '18:00'),
          days: decodeDaysCsv(String(r.days_csv || '0,1,2,3,4,5,6'), langNow),
          enabled: r.enabled !== false,
          forceClose: r.force_close !== false,
        }));
        setRules(mapped);
        try {
          localStorage.setItem('power_desktop_schedule_rules', JSON.stringify(mapped));
        } catch {}
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Schedule Sync] Synced ${mapped.length} rule(s) from Control Tower.`
            : `[${ts}] [스케줄 동기화] 관제 타워에서 예약 규칙 ${mapped.length}건이 동기화되었습니다.`,
          ...prev.slice(0, 49),
        ]);
      } else if (ev === 'remote_command') {
        const action = String(payload.action || 'alarm');
        const cmdType = String(payload.cmd_type || 'command');
        const ruleName = String(payload.rule_name || '');
        const peerIp = String(payload.peer_ip || '');
        const isAlarm = cmdType === 'rule_alert' || action === 'alarm';
        soundEngine.play(currentSoundThemeRef.current, isAlarm ? 'timerAlarm' : 'actionSuccess');
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        const desc = ruleName ? `${ruleName} (${action})` : action;
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Remote Command] Executed "${desc}" from ${peerIp || 'Control Tower'}.`
            : `[${ts}] [원격 제어 수신] ${peerIp || '관제 타워'}에서 "${desc}" 명령을 수신·실행했습니다.`,
          ...prev.slice(0, 49),
        ]);
        showInAppToastRef.current(isEnNow ? `[Remote] Executed ${desc}` : `[원격 수신] "${desc}" 실행됨`);
      } else if (ev === 'rule_triggered') {
        const ruleName = String(payload.rule_name || 'Scheduled Rule');
        const ruleCmd = String(payload.cmd || 'alarm');
        const ruleTime = String(payload.time || '');
        soundEngine.play(currentSoundThemeRef.current, ruleCmd === 'alarm' ? 'timerAlarm' : 'actionSuccess');
        const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEnNow
            ? `[${ts}] [Auto Schedule] "${ruleName}" (${ruleCmd}${ruleTime ? ` @ ${ruleTime}` : ''}) triggered.`
            : `[${ts}] [예약 자동 실행] "${ruleName}" (${ruleCmd}${ruleTime ? ` @ ${ruleTime}` : ''}) 규칙이 실행되었습니다.`,
          ...prev.slice(0, 49),
        ]);
        showInAppToastRef.current(isEnNow ? `[Schedule] ${ruleName} (${ruleCmd})` : `[예약 실행] ${ruleName} (${ruleCmd})`);
      } else if (ev === 'desktop_clock_action') {
        setAlarmClockSettings((prev) => {
          const updated = normalizeAlarmClockSettings({
            ...prev,
            ...(typeof payload.enabled === 'boolean' ? { enabled: payload.enabled } : {}),
            ...(typeof payload.position === 'string' ? { position: payload.position } : {}),
            ...(typeof payload.display_mode === 'string' ? { displayMode: payload.display_mode } : {}),
            ...(typeof payload.use_24_hour === 'boolean' ? { use24Hour: payload.use_24_hour } : {}),
            ...(typeof payload.show_seconds === 'boolean' ? { showSeconds: payload.show_seconds } : {}),
          });
          saveAlarmClockSettings(updated);
          return updated;
        });
      } else if (ev === 'auto_update_available') {
        const latestTag = String(payload.latest_tag || '').trim();
        if (latestTag) {
          applyExternalReleaseRef.current(
            {
              tagName: latestTag,
              name: String(payload.release_name || latestTag),
              publishedAt: String(payload.published_at || ''),
              htmlUrl: String(payload.html_url || ''),
              body: String(payload.body || ''),
              downloadUrl: payload.download_url ? String(payload.download_url) : undefined,
              installerFilename: payload.installer_filename ? String(payload.installer_filename) : undefined,
              expectedSha256: payload.expected_sha256 ? String(payload.expected_sha256) : undefined,
            },
            payload.open_confirm !== false
          );
        }
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [lockedRole]);

  const refreshSecretStatus = async () => {
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          id: string;
          ok: boolean;
          configured?: boolean;
          secret_length?: number;
          fingerprint?: string;
        }>('get_site_secret_status');
        if (resp?.ok) {
          setSecretStatus({
            configured: Boolean(resp.configured),
            secretLength: Number(resp.secret_length || 0),
            fingerprint: String(resp.fingerprint || ''),
          });
        }
        return;
      }
      const res = await fetch('/api/fleet/security');
      if (res.ok) {
        const data = await res.json();
        setSecretStatus({
          configured: Boolean(data.configured),
          secretLength: Number(data.secretLength || 0),
          fingerprint: String(data.fingerprint || ''),
          masterKeyRequired: Boolean(data.masterKeyRequired),
        });
        if (typeof data.receiverEnabled === 'boolean') {
          setNetworkReceive(data.receiverEnabled);
        }
      }
    } catch {
      // Leave null when server unavailable
    }
  };

  useEffect(() => {
    if (activeApp === 'network' || showSettingsModal || lockedRole === 'scheduler') {
      void refreshSecretStatus();
    }
  }, [activeApp, showSettingsModal, lockedRole]);

  const hostTimerHydratedRef = React.useRef(!isCppWebView2Runtime() || lockedRole === 'scheduler');

  useEffect(() => {
    if (!isCppWebView2Runtime() || lockedRole === 'scheduler') {
      hostTimerHydratedRef.current = true;
      return;
    }
    let cancelled = false;
    const hydrateHostTimer = () => {
      invokeCppHostRpc<{
        id: string;
        ok: boolean;
        timer_running?: boolean;
        timer_paused?: boolean;
        remaining_seconds?: number;
        total_seconds?: number;
        active_mode?: string;
        guard_defers_used?: number;
      }>('query_host_status', {})
        .then(resp => {
          if (cancelled) return;
          if (resp && resp.ok) {
            const running = Boolean(resp.timer_running);
            const paused = Boolean(resp.timer_paused);
            const wasRunningLocally = isTimerRunningRef.current;
            if (typeof resp.guard_defers_used === 'number') {
              onSyncGuardDefersUsed?.(running ? resp.guard_defers_used : 0);
            } else if (!running) {
              onSyncGuardDefersUsed?.(0);
            }
            setIsTimerRunning(running);
            setIsTimerPaused(paused);
            if (typeof resp.remaining_seconds === 'number') {
              const nextRem = resp.remaining_seconds;
              if (typeof resp.total_seconds === 'number' && resp.total_seconds > 0) {
                setTotalSeconds(resp.total_seconds);
              } else if (running && nextRem > 0) {
                if (!wasRunningLocally) {
                  setTotalSeconds(nextRem);
                } else {
                  setTotalSeconds(prev => Math.max(prev, nextRem));
                }
              }
              setRemainingSeconds(nextRem);
              targetEndMsRef.current =
                running && !paused && nextRem > 0
                  ? Date.now() + nextRem * 1000
                  : 0;
            } else if (!running || paused) {
              targetEndMsRef.current = 0;
            }
            if (typeof resp.active_mode === 'string' && resp.active_mode) {
              setPowerMode(mapCmdToRuleMode(resp.active_mode));
            }
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) {
            hostTimerHydratedRef.current = true;
          }
        });
    };

    hydrateHostTimer();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        hydrateHostTimer();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [lockedRole]);

  useEffect(() => {
    if (!isCppWebView2Runtime() || lockedRole === 'scheduler' || !hostTimerHydratedRef.current) return;
    postCppHostRpc('sync_timer_state', {
      timer_running: isTimerRunning,
      timer_paused: isTimerPaused,
      remaining_seconds: remainingSecondsRef.current,
      active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
      ...(typeof defersUsedRef?.current === 'number'
        ? { guard_defers_used: defersUsedRef.current }
        : {}),
    });
  }, [isTimerRunning, isTimerPaused, powerMode, lockedRole]);

  useEffect(() => {
    if (!isCppWebView2Runtime() || lockedRole === 'scheduler' || !isTimerRunning) return;
    const syncId = setInterval(() => {
      if (!hostTimerHydratedRef.current) return;
      postCppHostRpc('sync_timer_state', {
        timer_running: true,
        timer_paused: isTimerPaused,
        remaining_seconds: remainingSecondsRef.current,
        active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
        ...(typeof defersUsedRef?.current === 'number'
          ? { guard_defers_used: defersUsedRef.current }
          : {}),
      });
    }, 5000);
    return () => clearInterval(syncId);
  }, [isTimerRunning, isTimerPaused, powerMode, lockedRole]);

  useEffect(() => {
    if (!isCppWebView2Runtime() || lockedRole === 'scheduler') return;
    const pushDesktopClock = () => {
      const nextAlarm = alarmClockSettings.showNextAlarm
        ? computeNextAlarmForDesktopClock(rules)
        : { text: '', label: '' };
      postCppHostRpc('sync_desktop_clock', {
        enabled: alarmClockSettings.enabled,
        position: alarmClockSettings.position,
        display_mode: alarmClockSettings.displayMode,
        use_24_hour: alarmClockSettings.use24Hour,
        show_seconds: alarmClockSettings.showSeconds,
        show_date: alarmClockSettings.showDate,
        show_countdown: alarmClockSettings.showCountdown,
        show_next_alarm: alarmClockSettings.showNextAlarm,
        size: alarmClockSettings.size,
        opacity: alarmClockSettings.opacity,
        alarm_flash: alarmClockSettings.alarmFlash,
        is_light: isLight,
        lang: currentLang,
        timer_running: isTimerRunning,
        timer_paused: isTimerPaused,
        remaining_seconds: remainingSecondsRef.current,
        active_mode: powerMode === 'restart' ? 'reboot' : powerMode,
        next_alarm_text: nextAlarm.text,
        next_alarm_label: nextAlarm.label,
      });
    };
    pushDesktopClock();
    const refreshId = setInterval(pushDesktopClock, isTimerRunning ? 5000 : 30000);
    return () => clearInterval(refreshId);
  }, [
    lockedRole,
    alarmClockSettings,
    rules,
    isTimerRunning,
    isTimerPaused,
    powerMode,
    currentLang,
    isLight,
  ]);

  const handleApprovePairing = async (reqId: string) => {
    if (!isCppWebView2Runtime()) return;
    const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('approve_pairing', { req_id: reqId });
    if (resp?.ok) {
      playSoundEffect('actionSuccess');
      showInAppToast(L('원격 관제 연결이 승인되었습니다.', 'Remote Control Tower pairing approved.'));
      await refreshClientPairingState();
    } else {
      playSoundEffect('warningTick');
      showInAppToast(resp?.message || L('연결 승인 처리에 실패했습니다.', 'Failed to approve pairing.'));
    }
  };

  const handleDeclinePairing = async (reqId: string) => {
    if (!isCppWebView2Runtime()) return;
    await invokeCppHostRpc('decline_pairing', { req_id: reqId });
    playSoundEffect('buttonClick');
    showInAppToast(L('연결 요청을 거절했습니다.', 'Pairing request declined.'));
    await refreshClientPairingState();
  };

  const handleDisconnectPairing = async () => {
    if (!isCppWebView2Runtime()) return;
    const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('disconnect_pairing', {});
    if (resp?.ok) {
      playSoundEffect('buttonClick');
      showInAppToast(L('원격 관제 연결이 해제되었습니다.', 'Remote Control Tower connection disconnected.'));
      await refreshClientPairingState();
    } else {
      showInAppToast(resp?.message || L('연결 해제에 실패했습니다.', 'Failed to disconnect pairing.'));
    }
  };

  return {
    pairingState,
    secretStatus,
    setSecretStatus,
    refreshSecretStatus,
    handleApprovePairing,
    handleDeclinePairing,
    handleDisconnectPairing,
  };
}
