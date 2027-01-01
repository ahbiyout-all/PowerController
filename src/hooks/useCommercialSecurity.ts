import { useEffect, useRef, useState } from 'react';
import {
  HostControlBridge,
  PowerMode,
  ReplayGuardStats,
  SecurityAuditEvent,
  SoundTheme,
} from '../types';
import { ReplayGuardV3 } from '../utils/protocolV3';
import {
  invokeCppHostRpc,
  isCppWebView2Runtime,
  NativeAppRole,
  postCppHostRpc,
} from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';
import { getOperatorAuthHeaders } from '../utils/operatorSession';
import { useCommercialLicenseState } from './useCommercialLicenseState';
import { createHostCommandHandlers } from './useHostCommandExecutor';

export interface UseCommercialSecurityParams {
  lang: AppLang;
  initialLang: AppLang;
  soundEnabled: boolean;
  soundTheme: SoundTheme;
  addLog: (msg: string) => void;
  triggerNotification: (message: string, type?: 'info' | 'error' | 'success') => void;
  getPowerModeLabel: (mode: PowerMode) => string;
  onRemoteLockDesktop: () => void;
  onRemotePowerMode: (mode: PowerMode) => void;
  onRemoteTimerIdle: () => void;
  onHostRoleDetected: (role: NativeAppRole) => void;
}

export function useCommercialSecurity({
  lang,
  initialLang,
  soundEnabled,
  soundTheme,
  addLog,
  triggerNotification,
  getPowerModeLabel,
  onRemoteLockDesktop,
  onRemotePowerMode,
  onRemoteTimerIdle,
  onHostRoleDetected,
}: UseCommercialSecurityParams) {
  const [networkReceiveEnabled, setNetworkReceiveEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_network_receive_enabled');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const [hostAuthToken, setHostAuthToken] = useState<string>('');
  const [schedulerAuthToken, setSchedulerAuthToken] = useState<string>('');
  const [masterRecoveryKey, setMasterRecoveryKey] = useState<string>('');
  const [masterKeyRequired, setMasterKeyRequired] = useState<boolean>(false);
  const replayGuardRef = useRef<ReplayGuardV3>(new ReplayGuardV3(300, 600, 8192));
  const [replayStats, setReplayStats] = useState<ReplayGuardStats>(() => replayGuardRef.current.getStats());
  const [securityAuditEvents, setSecurityAuditEvents] = useState<SecurityAuditEvent[]>([]);

  const [remoteControlLogs, setRemoteControlLogs] = useState<string[]>(() => [
    initialLang === 'en'
      ? `[${new Date().toLocaleTimeString('en-US')}] [NetBeaconEngine v3.0] Commercial C++20 encrypted fleet bridge ready`
      : `[${new Date().toLocaleTimeString('ko-KR')}] [NetBeaconEngine v3.0] 상용 암호화 C++20 관제 브릿지 준비 완료 (HMAC + Anti-Replay)`,
  ]);

  const licenseState = useCommercialLicenseState({
    lang,
    addLog,
    triggerNotification,
  });

  useEffect(() => {
    try {
      localStorage.removeItem('power_host_auth_token');
      localStorage.removeItem('power_scheduler_auth_token');
    } catch {}
  }, []);

  useEffect(() => {
    if (isCppWebView2Runtime()) return;
    let cancelled = false;
    (async () => {
      try {
        const secRes = await fetch('/api/fleet/security');
        if (secRes.ok) {
          const secData = (await secRes.json()) as {
            ok?: boolean;
            configured?: boolean;
            receiverEnabled?: boolean;
            masterKeyRequired?: boolean;
            replayStats?: ReplayGuardStats;
          };
          if (!cancelled && secData.ok) {
            if (typeof secData.receiverEnabled === 'boolean') {
              setNetworkReceiveEnabled(secData.receiverEnabled);
            }
            if (typeof secData.masterKeyRequired === 'boolean') {
              setMasterKeyRequired(secData.masterKeyRequired);
            }
            if (secData.replayStats) {
              setReplayStats(secData.replayStats);
            }
          }
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [licenseState.deviceHwid]);

  useEffect(() => {
    if (isCppWebView2Runtime() || !hostAuthToken) return;
    let cancelled = false;
    fetch('/api/fleet/security')
      .then((res) => (res.ok ? res.json() : null))
      .then((secData: { ok?: boolean; masterKeyRequired?: boolean } | null) => {
        if (!cancelled && secData?.ok && typeof secData.masterKeyRequired === 'boolean') {
          setMasterKeyRequired(secData.masterKeyRequired);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hostAuthToken]);

  useEffect(() => {
    if (!isCppWebView2Runtime()) return;
    let cancelled = false;
    (async () => {
      await licenseState.hydrateNativeLicense(() => cancelled);

      const hostResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        role?: string;
      }>('get_host_info');
      if (!cancelled && hostResp?.ok && (hostResp.role === 'scheduler' || hostResp.role === 'client')) {
        onHostRoleDetected(hostResp.role);
      }

      const rgResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        cached_nonces?: number;
        blocked_replays?: number;
        blocked_invalid_hmac?: number;
      }>('get_replay_metrics');
      if (!cancelled && rgResp?.ok) {
        setReplayStats(prev => ({
          ...prev,
          cachedNonces: rgResp.cached_nonces ?? prev.cachedNonces,
          blockedReplays: rgResp.blocked_replays ?? prev.blockedReplays,
          blockedInvalidHmac: rgResp.blocked_invalid_hmac ?? prev.blockedInvalidHmac,
        }));
      }

      const prefsResp = await invokeCppHostRpc<{
        ok: boolean;
        receiver_enabled?: boolean;
      }>('get_agent_prefs');
      if (!cancelled && prefsResp?.ok && typeof prefsResp.receiver_enabled === 'boolean') {
        setNetworkReceiveEnabled(prefsResp.receiver_enabled);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const appendRemoteControlLog = (line: string) => {
    setRemoteControlLogs(prev => [line, ...prev.slice(0, 59)]);
  };

  const clearRemoteControlLogs = () => {
    setRemoteControlLogs([
      `[${new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR')}] ${
        lang === 'en' ? 'Console logs cleared.' : '콘솔 로그가 초기화되었습니다.'
      }`,
    ]);
  };

  const handleNetworkReceiveChange = async (enabled: boolean): Promise<boolean> => {
    setNetworkReceiveEnabled(enabled);
    if (isCppWebView2Runtime()) {
      try {
        localStorage.setItem('power_network_receive_enabled', String(enabled));
      } catch {}
      postCppHostRpc('set_receiver_enabled', { enabled });
      postCppHostRpc('save_agent_prefs', { receiver_enabled: enabled });
      addLog(
        lang === 'en'
          ? `Remote command receiver (TCP 9988) ${enabled ? 'enabled' : 'disabled'}.`
          : `원격 명령 수신 서버 (TCP 9988) ${enabled ? '활성화됨' : '비활성화됨'}.`
      );
      return true;
    }

    try {
      const res = await fetch('/api/fleet/security', {
        method: 'POST',
        headers: getOperatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ receiverEnabled: enabled }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; receiverEnabled?: boolean };
      if (!res.ok || data.ok === false) {
        const errMsg =
          data.message ||
          (res.status === 401 || res.status === 403
            ? lang === 'en'
              ? 'Admin operator sign-in is required to change remote receiver settings.'
              : '원격 수신 설정을 변경하려면 관리자(admin) 운영자 로그인이 필요합니다.'
            : lang === 'en'
              ? `Failed to update remote receiver setting (HTTP ${res.status}).`
              : `원격 수신 설정 변경 실패 (HTTP ${res.status})`);
        setNetworkReceiveEnabled(!enabled);
        try {
          localStorage.setItem('power_network_receive_enabled', String(!enabled));
        } catch {}
        addLog(`[Security] ${errMsg}`);
        triggerNotification(errMsg, 'error');
        return false;
      }
      const persisted = typeof data.receiverEnabled === 'boolean' ? data.receiverEnabled : enabled;
      setNetworkReceiveEnabled(persisted);
      try {
        localStorage.setItem('power_network_receive_enabled', String(persisted));
      } catch {}
      addLog(
        lang === 'en'
          ? `Remote command receiver (TCP 9988) ${persisted ? 'enabled' : 'disabled'}.`
          : `원격 명령 수신 서버 (TCP 9988) ${persisted ? '활성화됨' : '비활성화됨'}.`
      );
      return true;
    } catch (err) {
      setNetworkReceiveEnabled(!enabled);
      try {
        localStorage.setItem('power_network_receive_enabled', String(!enabled));
      } catch {}
      const errMsg =
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Network error while updating remote receiver setting.'
            : '원격 수신 설정 변경 중 네트워크 오류가 발생했습니다.';
      addLog(`[Security] ${errMsg}`);
      triggerNotification(errMsg, 'error');
      return false;
    }
  };

  const handleApplySiteSecret = async (nextSecret: string): Promise<{ ok: boolean; message: string }> => {
    const trimmed = nextSecret.trim();
    if (trimmed.length < 8) {
      return {
        ok: false,
        message: lang === 'en' ? 'Site secret must be at least 8 characters.' : 'Site Secret은 최소 8자 이상이어야 합니다.',
      };
    }
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('set_site_secret', {
          site_secret: trimmed,
        });
        if (!resp?.ok) {
          throw new Error(resp?.message || 'Native site_secret update failed');
        }
      } else {
        const res = await fetch('/api/fleet/security', {
          method: 'POST',
          headers: getOperatorAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            siteSecret: trimmed,
            masterKey: masterRecoveryKey.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.message || 'Backend siteSecret update failed');
        }
        if (typeof data.masterKeyRequired === 'boolean') {
          setMasterKeyRequired(data.masterKeyRequired);
        }
      }
      setHostAuthToken(trimmed);
      setSchedulerAuthToken(trimmed);
      return {
        ok: true,
        message:
          lang === 'en' ? 'Commercial v3.0 Site Secret updated and persisted.' : '상용 v3.0 Site Secret이 저장·동기화되었습니다.',
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  };

  const recordSecurityAuditEvent = (evt: SecurityAuditEvent) => {
    setSecurityAuditEvents(prev => [evt, ...prev.slice(0, 39)]);
    setReplayStats(replayGuardRef.current.getStats());
  };

  const { handleExecuteHostCommand } = createHostCommandHandlers({
    lang,
    soundEnabled,
    soundTheme,
    networkReceiveEnabled,
    hostAuthToken,
    masterRecoveryKey,
    deviceHwid: licenseState.deviceHwid,
    replayGuardRef,
    recordSecurityAuditEvent,
    addLog,
    triggerNotification,
    getPowerModeLabel,
    onRemoteLockDesktop,
    onRemotePowerMode,
    onRemoteTimerIdle,
  });

  const hostControlBridge: HostControlBridge = {
    networkReceiveEnabled,
    hostAuthToken,
    masterRecoveryKey,
    licenseInfo: licenseState.licenseInfo,
    onExecuteHostCommand: handleExecuteHostCommand,
  };

  return {
    networkReceiveEnabled,
    hostAuthToken,
    schedulerAuthToken,
    setSchedulerAuthToken,
    masterRecoveryKey,
    setMasterRecoveryKey,
    masterKeyRequired,
    deviceHwid: licenseState.deviceHwid,
    licenseInfo: licenseState.licenseInfo,
    isCommercialLicenseOpen: licenseState.isCommercialLicenseOpen,
    setIsCommercialLicenseOpen: licenseState.setIsCommercialLicenseOpen,
    replayStats,
    securityAuditEvents,
    remoteControlLogs,
    appendRemoteControlLog,
    clearRemoteControlLogs,
    handleNetworkReceiveChange,
    handleHostAuthTokenChange: setHostAuthToken,
    handleSchedulerAuthTokenChange: setSchedulerAuthToken,
    handleApplySiteSecret,
    recordSecurityAuditEvent,
    handleActivateCommercialLicense: licenseState.handleActivateCommercialLicense,
    handleResetToTrialLicense: licenseState.handleResetToTrialLicense,
    hostControlBridge,
  };
}
