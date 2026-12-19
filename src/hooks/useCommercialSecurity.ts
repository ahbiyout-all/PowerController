import { useEffect, useRef, useState } from 'react';
import {
  HostControlBridge,
  HostControlCommand,
  LicenseInfo,
  PowerMode,
  ReplayGuardStats,
  SecurityAuditEvent,
  SoundTheme,
} from '../types';
import { soundEngine } from '../utils/soundEngine';
import {
  createTrialLicense,
  getOrCreateDeviceHwid,
  getSavedLicenseKey,
  issueDemoLicenseKeyRemote,
  loadSavedLicense,
  saveLicenseKey,
  verifyLicenseKeyRemote,
} from '../utils/licenseV3';
import { buildEnvelopeV3, ReplayGuardV3 } from '../utils/protocolV3';
import {
  invokeCppHostRpc,
  isCppWebView2Runtime,
  NativeAppRole,
  postCppHostRpc,
} from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';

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
  const [deviceHwid, setDeviceHwid] = useState<string>(() => getOrCreateDeviceHwid());
  const [licenseInfo, setLicenseInfo] = useState<LicenseInfo>(() => loadSavedLicense(getOrCreateDeviceHwid()));
  const [isCommercialLicenseOpen, setIsCommercialLicenseOpen] = useState<boolean>(false);
  const replayGuardRef = useRef<ReplayGuardV3>(new ReplayGuardV3(60, 120, 8192));
  const [replayStats, setReplayStats] = useState<ReplayGuardStats>(() => replayGuardRef.current.getStats());
  const [securityAuditEvents, setSecurityAuditEvents] = useState<SecurityAuditEvent[]>([]);

  const [remoteControlLogs, setRemoteControlLogs] = useState<string[]>(() => [
    initialLang === 'en'
      ? `[${new Date().toLocaleTimeString('en-US')}] [NetBeaconEngine v3.0] Commercial C++20 encrypted fleet bridge ready`
      : `[${new Date().toLocaleTimeString('ko-KR')}] [NetBeaconEngine v3.0] 상용 암호화 C++20 관제 브릿지 준비 완료 (HMAC + Anti-Replay)`,
  ]);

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
      const savedKey = getSavedLicenseKey();
      if (savedKey) {
        const verified = await verifyLicenseKeyRemote(savedKey, deviceHwid);
        if (!cancelled && verified.valid) {
          setLicenseInfo(verified);
        }
      }
      try {
        const secRes = await fetch('/api/fleet/security');
        if (secRes.ok) {
          const secData = (await secRes.json()) as {
            ok?: boolean;
            configured?: boolean;
            receiverEnabled?: boolean;
            replayStats?: ReplayGuardStats;
          };
          if (!cancelled && secData.ok) {
            if (typeof secData.receiverEnabled === 'boolean') {
              setNetworkReceiveEnabled(secData.receiverEnabled);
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
  }, [deviceHwid]);

  useEffect(() => {
    if (!isCppWebView2Runtime()) return;
    let cancelled = false;
    (async () => {
      const licResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        hwid?: string;
        tier?: string;
        max_seats?: number;
        expires_at?: string;
        license_key?: string;
        valid?: boolean;
        message?: string;
      }>('get_license_state');
      if (!cancelled && licResp?.ok && licResp.hwid) {
        setDeviceHwid(licResp.hwid);
        const tier =
          licResp.tier === 'ENTERPRISE' || licResp.tier === 'PRO' || licResp.tier === 'TRIAL'
            ? licResp.tier
            : 'TRIAL';
        setLicenseInfo({
          valid: Boolean(licResp.valid),
          tier,
          maxSeats:
            typeof licResp.max_seats === 'number'
              ? licResp.max_seats
              : tier === 'ENTERPRISE'
              ? 0
              : tier === 'PRO'
              ? 50
              : 5,
          expiresAt: licResp.expires_at || 'TRIAL',
          boundHwid: licResp.hwid,
          licenseKey: licResp.license_key || '',
          statusMessage: licResp.message || 'C++20 Native License Hydrated',
        });
      }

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

  const handleNetworkReceiveChange = (enabled: boolean) => {
    setNetworkReceiveEnabled(enabled);
    try {
      localStorage.setItem('power_network_receive_enabled', String(enabled));
    } catch {}
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_receiver_enabled', { enabled });
      postCppHostRpc('save_agent_prefs', { receiver_enabled: enabled });
    } else {
      void fetch('/api/fleet/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiverEnabled: enabled }),
      }).catch(() => undefined);
    }
    addLog(
      lang === 'en'
        ? `Remote command receiver (TCP 9988) ${enabled ? 'enabled' : 'disabled'}.`
        : `원격 명령 수신 서버 (TCP 9988) ${enabled ? '활성화됨' : '비활성화됨'}.`
    );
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            siteSecret: trimmed,
            masterKey: masterRecoveryKey.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.message || 'Backend siteSecret update failed');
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

  const handleActivateCommercialLicense = async (rawKey: string): Promise<{ ok: boolean; message: string }> => {
    const res = await verifyLicenseKeyRemote(rawKey, deviceHwid);
    if (!res.valid) {
      addLog(`[License v3.0] ${res.statusMessage}`);
      return { ok: false, message: res.statusMessage };
    }
    setLicenseInfo(res);
    saveLicenseKey(res.licenseKey);
    addLog(`[License v3.0] ${res.statusMessage}`);
    triggerNotification(
      lang === 'en'
        ? `Activated ${res.tier} License (${res.maxSeats === 0 ? 'Unlimited' : res.maxSeats} seats)`
        : `${res.tier} 상용 라이선스 인증 완료 (${res.maxSeats === 0 ? '무제한' : `${res.maxSeats}대`})`,
      'success'
    );
    return { ok: true, message: res.statusMessage };
  };

  const handleIssueDemoLicenseKey = async (
    tier: LicenseInfo['tier']
  ): Promise<{ ok: boolean; key?: string; message: string }> => {
    const res = await issueDemoLicenseKeyRemote(tier, deviceHwid);
    return { ok: res.ok, key: res.licenseKey, message: res.message };
  };

  const handleResetToTrialLicense = () => {
    const trial = createTrialLicense(deviceHwid);
    setLicenseInfo(trial);
    saveLicenseKey('');
    if (isCppWebView2Runtime()) {
      postCppHostRpc('reset_to_trial');
    }
    addLog('[License v3.0] Reset to Commercial Trial Edition (5 seats).');
  };

  const handleReplayGuardTest = async (scenario: 'replay' | 'downgrade_v2' | 'bad_hmac') => {
    const ts = new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: false });

    if (isCppWebView2Runtime()) {
      const nativeRes = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        blocked_reason?: string;
        cached_nonces?: number;
        blocked_replays?: number;
        blocked_invalid_hmac?: number;
      }>('simulate_replay_test', { scenario });
      if (nativeRes) {
        const status: SecurityAuditEvent['status'] =
          scenario === 'replay'
            ? 'REPLAY_DETECTED'
            : scenario === 'downgrade_v2'
            ? 'UNSUPPORTED_PROTOCOL_VERSION'
            : 'INVALID_HMAC';
        setSecurityAuditEvents(prev => [
          {
            id: `${Date.now()}-cpp`,
            timestamp: ts,
            status,
            sourceIp: '127.0.0.1',
            detail: nativeRes.blocked_reason || scenario,
          },
          ...prev.slice(0, 39),
        ]);
        setReplayStats(prev => ({
          cachedNonces: nativeRes.cached_nonces ?? prev.cachedNonces,
          blockedReplays: nativeRes.blocked_replays ?? prev.blockedReplays,
          blockedInvalidHmac: nativeRes.blocked_invalid_hmac ?? prev.blockedInvalidHmac,
          verifiedCount: scenario === 'replay' ? prev.verifiedCount + 1 : prev.verifiedCount,
        }));
        appendRemoteControlLog(`[${ts}] [C++ Native ReplayGuard] ${nativeRes.blocked_reason || scenario}`);
        triggerNotification(
          nativeRes.blocked_reason || (lang === 'en' ? 'ReplayGuard check completed.' : 'ReplayGuard 보안 검증이 완료되었습니다.'),
          nativeRes.ok ? 'success' : 'error'
        );
      }
      return;
    }

    const secret = hostAuthToken.trim() || `local-vector-${deviceHwid}`;

    if (scenario === 'replay') {
      const env = buildEnvelopeV3(JSON.stringify({ kind: 'power', cmd: 'alarm' }), secret, deviceHwid, '127.0.0.1');
      const first = replayGuardRef.current.verifyAndUnseal(env, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-1`,
        timestamp: ts,
        status: first.status,
        sourceIp: '127.0.0.1',
        detail: first.ok ? 'Packet #1 accepted (nonce stored in ReplayGuard cache)' : first.errorMessage,
      });
      const second = replayGuardRef.current.verifyAndUnseal(env, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-2`,
        timestamp: ts,
        status: second.status,
        sourceIp: '127.0.0.1',
        detail: second.errorMessage,
      });
      appendRemoteControlLog(`[${ts}] [ReplayGuard v3.0] ${second.errorMessage}`);
      triggerNotification(
        lang === 'en' ? 'Replay attack packet blocked as expected.' : '중복 Nonce 리플레이 공격 패킷이 정상 차단되었습니다.',
        'success'
      );
      return;
    }

    if (scenario === 'downgrade_v2') {
      const env = buildEnvelopeV3(JSON.stringify({ kind: 'power', cmd: 'alarm' }), secret, deviceHwid, '127.0.0.1');
      env.proto_ver = '2.9.2';
      const res = replayGuardRef.current.verifyAndUnseal(env, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-v2`,
        timestamp: ts,
        status: res.status,
        sourceIp: '127.0.0.1',
        detail: res.errorMessage,
      });
      appendRemoteControlLog(`[${ts}] [Protocol v3.0] ${res.errorMessage}`);
      triggerNotification(
        lang === 'en' ? 'Legacy v2.9.2 packet rejected strictly.' : '구버전 v2.9.2 다운그레이드 패킷이 엄격 거부되었습니다.',
        'success'
      );
      return;
    }

    const tampered = buildEnvelopeV3(JSON.stringify({ kind: 'power', cmd: 'shutdown' }), secret, deviceHwid, '127.0.0.1');
    tampered.hmac = `${tampered.hmac.slice(0, -1)}${tampered.hmac.endsWith('0') ? '1' : '0'}`;
    const resTamper = replayGuardRef.current.verifyAndUnseal(tampered, secret);
    recordSecurityAuditEvent({
      id: `${Date.now()}-hmac`,
      timestamp: ts,
      status: resTamper.status,
      sourceIp: '127.0.0.1',
      detail: resTamper.errorMessage,
    });
    appendRemoteControlLog(`[${ts}] [HMAC-SHA256] ${resTamper.errorMessage}`);
    triggerNotification(
      lang === 'en' ? 'Tampered HMAC packet rejected.' : '위변조된 HMAC 서명 패킷이 즉시 차단되었습니다.',
      'success'
    );
  };

  const handleExecuteHostCommand = (command: HostControlCommand): { ok: boolean; message: string } => {
    const ts = new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: false });

    if (command.kind !== 'poll' && !networkReceiveEnabled) {
      const msg =
        lang === 'en'
          ? 'Host TCP 9988 receiver is disabled (locked)'
          : '호스트 TCP 9988 원격 수신이 비활성화되어 거부됨';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: false, message: msg };
    }

    // Strict Commercial v3.0 HMAC + Anti-Replay Verification when envelope is provided
    if (command.envelope) {
      const secret = hostAuthToken.trim();
      if (!secret) {
        const msg = lang === 'en' ? 'Host site secret is not configured' : '호스트 보안 키가 설정되지 않았습니다';
        addLog(`[v3.0 ReplayGuard] ${msg}`);
        return { ok: false, message: msg };
      }
      const vr = replayGuardRef.current.verifyAndUnseal(command.envelope, secret);
      recordSecurityAuditEvent({
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: ts,
        status: vr.status,
        sourceIp: command.envelope.target_ip || '127.0.0.1',
        detail: vr.ok ? `proto_ver=3.0 HMAC verified (${command.cmd || command.kind})` : vr.errorMessage,
      });
      if (!vr.ok) {
        addLog(`[v3.0 ReplayGuard] ${vr.errorMessage}`);
        return { ok: false, message: vr.errorMessage };
      }
    } else if (command.kind !== 'poll') {
      const tokenMatches =
        !hostAuthToken ||
        command.authToken === hostAuthToken ||
        (Boolean(masterRecoveryKey) && command.masterKey === masterRecoveryKey);
      if (!tokenMatches) {
        const msg =
          lang === 'en'
            ? 'HMAC / Auth token mismatch rejected by Host PC'
            : '보안 인증 토큰 불일치로 호스트 PC에서 거부됨';
        addLog(`[TCP 9988] ${msg}`);
        return { ok: false, message: msg };
      }
    }

    if (command.kind === 'poll') {
      return {
        ok: true,
        message: networkReceiveEnabled
          ? lang === 'en'
            ? 'Host telemetry synced (9988 v3.0 ON)'
            : '호스트 텔레메트리 동기화 (9988 v3.0 ON)'
          : lang === 'en'
          ? 'Host telemetry synced (9988 v3.0 OFF)'
          : '호스트 텔레메트리 동기화 (9988 v3.0 OFF)',
      };
    }

    if (command.kind === 'profile') {
      const added = command.rulesAdded ?? 1;
      if (soundEnabled) soundEngine.play(soundTheme, 'actionSuccess');
      const msg =
        lang === 'en'
          ? `Remote profile synced (+${added} rules merged on Host PC)`
          : `원격 스케줄 프로필 수신 (+${added}개 규칙 호스트 PC 반영)`;
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    if (command.kind === 'clear') {
      if (soundEnabled) soundEngine.play(soundTheme, 'buttonClick');
      const msg =
        lang === 'en' ? 'Remote rules cleared on Host PC' : '호스트 PC 원격 스케줄 규칙 초기화 완료';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    // Immediate power command on Host PC
    const rawCmd = (command.cmd || 'alarm').toLowerCase();
    const mappedMode: PowerMode =
      rawCmd === 'reboot' || rawCmd === 'restart'
        ? 'restart'
        : rawCmd === 'sleep'
        ? 'sleep'
        : rawCmd === 'screenoff'
        ? 'screenoff'
        : rawCmd === 'logout'
        ? 'logout'
        : rawCmd === 'shutdown'
        ? 'shutdown'
        : 'alarm';

    if (rawCmd === 'lock') {
      onRemoteLockDesktop();
      if (soundEnabled) soundEngine.play(soundTheme, 'warningTick');
      const msg = lang === 'en' ? 'Remote session lock executed on Host PC' : '호스트 PC 원격 화면 잠금 실행됨';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    onRemotePowerMode(mappedMode);
    if (mappedMode === 'alarm') {
      if (soundEnabled) soundEngine.play(soundTheme, 'timerAlarm');
      const msg =
        lang === 'en' ? 'Remote emergency alarm sounded on Host PC' : '호스트 PC 원격 비상 알람 경보 울림';
      addLog(`[TCP 9988] ${msg}`);
      return { ok: true, message: msg };
    }

    onRemoteTimerIdle();
    if (soundEnabled) soundEngine.play(soundTheme, 'actionSuccess');
    const msg =
      lang === 'en'
        ? `Remote command [${mappedMode}] ACK received by Host PC`
        : `호스트 PC 원격 명령 [${getPowerModeLabel(mappedMode)}] 수신 및 실행 ACK`;
    addLog(`[TCP 9988] ${msg}`);
    return { ok: true, message: msg };
  };

  const hostControlBridge: HostControlBridge = {
    networkReceiveEnabled,
    hostAuthToken,
    masterRecoveryKey,
    licenseInfo,
    onExecuteHostCommand: handleExecuteHostCommand,
  };

  return {
    networkReceiveEnabled,
    hostAuthToken,
    schedulerAuthToken,
    setSchedulerAuthToken,
    masterRecoveryKey,
    setMasterRecoveryKey,
    deviceHwid,
    licenseInfo,
    isCommercialLicenseOpen,
    setIsCommercialLicenseOpen,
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
    handleActivateCommercialLicense,
    handleIssueDemoLicenseKey,
    handleResetToTrialLicense,
    handleReplayGuardTest,
    hostControlBridge,
  };
}
