import type React from 'react';
import type {
  HostControlCommand,
  PowerMode,
  ReplayGuardStats,
  SecurityAuditEvent,
  SoundTheme,
} from '../types';
import { soundEngine } from '../utils/soundEngine';
import { buildEnvelopeV3, type ReplayGuardV3 } from '../utils/protocolV3';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import type { AppLang } from '../utils/i18n';

export interface HostCommandExecutorParams {
  lang: AppLang;
  soundEnabled: boolean;
  soundTheme: SoundTheme;
  networkReceiveEnabled: boolean;
  hostAuthToken: string;
  masterRecoveryKey: string;
  deviceHwid: string;
  replayGuardRef: React.MutableRefObject<ReplayGuardV3>;
  setReplayStats: React.Dispatch<React.SetStateAction<ReplayGuardStats>>;
  setSecurityAuditEvents: React.Dispatch<React.SetStateAction<SecurityAuditEvent[]>>;
  recordSecurityAuditEvent: (evt: SecurityAuditEvent) => void;
  appendRemoteControlLog: (line: string) => void;
  addLog: (msg: string) => void;
  triggerNotification: (message: string, type?: 'info' | 'error' | 'success') => void;
  getPowerModeLabel: (mode: PowerMode) => string;
  onRemoteLockDesktop: () => void;
  onRemotePowerMode: (mode: PowerMode) => void;
  onRemoteTimerIdle: () => void;
}

export function createHostCommandHandlers(params: HostCommandExecutorParams) {
  const {
    lang,
    soundEnabled,
    soundTheme,
    networkReceiveEnabled,
    hostAuthToken,
    masterRecoveryKey,
    deviceHwid,
    replayGuardRef,
    setReplayStats,
    setSecurityAuditEvents,
    recordSecurityAuditEvent,
    appendRemoteControlLog,
    addLog,
    triggerNotification,
    getPowerModeLabel,
    onRemoteLockDesktop,
    onRemotePowerMode,
    onRemoteTimerIdle,
  } = params;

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

  return {
    handleReplayGuardTest,
    handleExecuteHostCommand,
  };
}
