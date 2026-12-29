import type React from 'react';
import type {
  HostControlCommand,
  PowerMode,
  SecurityAuditEvent,
  SoundTheme,
} from '../types';
import { soundEngine } from '../utils/soundEngine';
import type { ReplayGuardV3 } from '../utils/protocolV3';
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
  recordSecurityAuditEvent: (evt: SecurityAuditEvent) => void;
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
    replayGuardRef,
    recordSecurityAuditEvent,
    addLog,
    triggerNotification,
    getPowerModeLabel,
    onRemoteLockDesktop,
    onRemotePowerMode,
    onRemoteTimerIdle,
  } = params;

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
    handleExecuteHostCommand,
  };
}
