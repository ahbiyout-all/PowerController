import React, { useEffect, useRef, useState } from 'react';
import {
  DiscoveredLanAgent,
  LabDevice,
  OutgoingPairingSession,
  RemoteScheduleRule,
} from '../types';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import {
  type BackendHostItem,
  mapBackendHost,
  normalizePairRequest,
  normalizeRemoteRule,
} from '../utils/fleetRosterUtils';

export interface UseFleetRemoteActionsParams {
  L: (ko: string, en: string) => string;
  authBearerToken?: string;
  selectedIps: string[];
  getPortForIp: (ip: string) => number;
  setDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  setPairingRequests: React.Dispatch<React.SetStateAction<OutgoingPairingSession[]>>;
  refreshPairingRequests: () => Promise<void>;
  refreshPendingQueue: () => Promise<void>;
  hydrateRosterFromBackend: (selectIfEmpty?: boolean) => Promise<void>;
  appendLog: (line: string) => void;
  onToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onPlaySound?: (kind: 'buttonClick' | 'actionSuccess' | 'timerAlarm') => void;
}

export function useFleetRemoteActions({
  L,
  authBearerToken = '',
  selectedIps,
  getPortForIp,
  setDevices,
  setPairingRequests,
  refreshPairingRequests,
  refreshPendingQueue,
  hydrateRosterFromBackend,
  appendLog,
  onToast,
  onPlaySound,
}: UseFleetRemoteActionsParams) {
  const [showDiscoveryDrawer, setShowDiscoveryDrawer] = useState(false);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveredAgents, setDiscoveredAgents] = useState<DiscoveredLanAgent[]>([]);

  const [showQueueDrawer, setShowQueueDrawer] = useState(false);

  const [showRulesDrawer, setShowRulesDrawer] = useState(false);
  const [rulesTargetIp, setRulesTargetIp] = useState('');
  const rulesTargetIpRef = useRef(rulesTargetIp);
  useEffect(() => {
    rulesTargetIpRef.current = rulesTargetIp;
  }, [rulesTargetIp]);
  const rulesRequestSeqRef = useRef(0);

  const [rulesLoading, setRulesLoading] = useState(false);
  const [remoteRules, setRemoteRules] = useState<RemoteScheduleRule[]>([]);
  const [newRemoteRuleName, setNewRemoteRuleName] = useState('');
  const [newRemoteRuleTime, setNewRemoteRuleTime] = useState('18:00');
  const [newRemoteRuleCmd, setNewRemoteRuleCmd] = useState('shutdown');
  const [newRemoteRuleDays, setNewRemoteRuleDays] = useState('1,2,3,4,5');

  const handleDiscoverLanAgents = async () => {
    if (isDiscovering) return;
    setShowDiscoveryDrawer(true);
    setIsDiscovering(true);
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; agents?: Record<string, unknown>[]; message?: string }>(
          'discover_lan_agents',
          { timeout_ms: 1500 },
          4000
        );
        if (!resp?.ok) throw new Error(resp?.message || L('LAN 탐지 실패', 'LAN discovery failed'));
        const list: DiscoveredLanAgent[] = (resp.agents || []).map(a => ({
          ip: String(a.ip || ''),
          port: Number(a.port ?? 9988),
          hwid: String(a.hwid || ''),
          hostname: String(a.hostname || a.ip || ''),
          mac: String(a.mac || '').toUpperCase(),
          paired: Boolean(a.paired),
          samePcLinked: Boolean(a.samePcLinked ?? a.same_pc_linked),
          latencyMs: Number(a.latencyMs ?? a.latency_ms ?? 1),
        }));
        setDiscoveredAgents(list);
        appendLog(L(`LAN 자동 탐지 완료: ${list.length}대 발견`, `LAN discovery complete: ${list.length} agent(s)`));
      } else {
        const res = await fetch('/api/fleet/discover', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({ timeoutMs: 1500 }),
        });
        const data = (await res.json()) as { ok: boolean; agents?: Record<string, unknown>[]; message?: string };
        if (!res.ok || !data.ok) throw new Error(data.message || L('LAN 탐지 실패', 'LAN discovery failed'));
        const list: DiscoveredLanAgent[] = (data.agents || []).map(a => ({
          ip: String(a.ip || ''),
          port: Number(a.port ?? 9988),
          hwid: String(a.hwid || ''),
          hostname: String(a.hostname || a.ip || ''),
          mac: String(a.mac || '').toUpperCase(),
          paired: Boolean(a.paired),
          samePcLinked: Boolean(a.samePcLinked ?? a.same_pc_linked),
          latencyMs: Number(a.latencyMs ?? a.latency_ms ?? 1),
        }));
        setDiscoveredAgents(list);
        appendLog(L(`LAN 자동 탐지 완료: ${list.length}대 발견`, `LAN discovery complete: ${list.length} agent(s)`));
      }
      await refreshPairingRequests();
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleSendPairRequest = async (agent: DiscoveredLanAgent) => {
    try {
      onPlaySound?.('buttonClick');
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc(
          'send_pair_request',
          { target_ip: agent.ip, port: agent.port || 9988 },
          5000
        );
        if (!resp?.ok) throw new Error(String(resp?.message || L('페어링 요청 실패', 'Pairing request failed')));
        const req = normalizePairRequest(resp);
        setPairingRequests(prev => [req, ...prev.filter(x => x.reqId !== req.reqId)]);
        appendLog(L(`연결 승인 요청 발송 (${agent.ip}, 확인 코드 ${req.sasCode})`, `Sent pairing request to ${agent.ip} (SAS ${req.sasCode})`));
        onToast?.(L(`${agent.hostname || agent.ip}에 확인 코드 [${req.sasCode}] 요청을 보냈습니다.`, `Pairing SAS [${req.sasCode}] sent to ${agent.ip}`), 'info');
      } else {
        const res = await fetch('/api/fleet/pair', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({ targetIp: agent.ip, port: agent.port || 9988 }),
        });
        const data = (await res.json()) as Record<string, unknown>;
        if (!res.ok || !data.ok) throw new Error(String(data.message || L('페어링 요청 실패', 'Pairing request failed')));
        const req = normalizePairRequest(data);
        setPairingRequests(prev => [req, ...prev.filter(x => x.reqId !== req.reqId)]);
        appendLog(L(`연결 승인 요청 발송 (${agent.ip}, 확인 코드 ${req.sasCode})`, `Sent pairing request to ${agent.ip} (SAS ${req.sasCode})`));
        onToast?.(L(`${agent.hostname || agent.ip}에 확인 코드 [${req.sasCode}] 요청을 보냈습니다.`, `Pairing SAS [${req.sasCode}] sent to ${agent.ip}`), 'info');
      }
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  const handleCancelQueuedCommand = async (queueId: string) => {
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean }>('cancel_pending_command', { queue_id: queueId });
        if (!resp?.ok) throw new Error(L('대기 명령 취소 실패', 'Failed to cancel queued command'));
      } else {
        const res = await fetch(`/api/fleet/queue/${encodeURIComponent(queueId)}`, {
          method: 'DELETE',
          headers: authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : undefined,
        });
        if (!res.ok) throw new Error(L('대기 명령 취소 실패', 'Failed to cancel queued command'));
      }
      await refreshPendingQueue();
      await hydrateRosterFromBackend(false);
      onPlaySound?.('buttonClick');
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  const handleOpenRemoteRules = async (ip: string) => {
    const port = getPortForIp(ip);
    const reqSeq = ++rulesRequestSeqRef.current;
    rulesTargetIpRef.current = ip;
    setRulesTargetIp(ip);
    setRemoteRules([]);
    setShowRulesDrawer(true);
    setRulesLoading(true);
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          ok: boolean;
          offline?: boolean;
          queued?: boolean;
          message?: string;
          rules?: Record<string, unknown>[];
        }>('query_device_rules', { ip, port }, 4000);
        if (rulesRequestSeqRef.current !== reqSeq || rulesTargetIpRef.current !== ip) return;
        if (!resp?.ok && !resp?.offline && !resp?.queued) {
          throw new Error(resp?.message || L('원격 규칙 조회 실패', 'Failed to query device rules'));
        }
        setRemoteRules((resp.rules || []).map(normalizeRemoteRule));
        if (resp?.offline) {
          onToast?.(L('오프라인 상태여서 마지막 캐시 규칙을 표시합니다.', 'Host offline; displaying cached rules.'), 'info');
        }
      } else {
        const res = await fetch('/api/fleet/rules', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({ ip, port }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          offline?: boolean;
          queued?: boolean;
          message?: string;
          rules?: Record<string, unknown>[];
        };
        if (rulesRequestSeqRef.current !== reqSeq || rulesTargetIpRef.current !== ip) return;
        if (!res.ok || (!data.ok && !data.offline && !data.queued)) {
          throw new Error(data.message || L('원격 규칙 조회 실패', 'Failed to query device rules'));
        }
        setRemoteRules((data.rules || []).map(normalizeRemoteRule));
        if (data.offline) {
          onToast?.(L('오프라인 상태여서 마지막 캐시 규칙을 표시합니다.', 'Host offline; displaying cached rules.'), 'info');
        }
      }
      onPlaySound?.('buttonClick');
    } catch (err) {
      if (rulesRequestSeqRef.current !== reqSeq || rulesTargetIpRef.current !== ip) return;
      setRemoteRules([]);
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    } finally {
      if (rulesRequestSeqRef.current === reqSeq) {
        setRulesLoading(false);
      }
    }
  };

  const handleSyncRemoteRules = async (rulesToSync: RemoteScheduleRule[]) => {
    if (!rulesTargetIp) return;
    const port = getPortForIp(rulesTargetIp);
    try {
      if (isCppWebView2Runtime()) {
        const targetIp = rulesTargetIp;
        const resp = await invokeCppHostRpc<{
          ok: boolean;
          queued?: boolean;
          message?: string;
          rules?: Record<string, unknown>[];
        }>(
          'sync_device_rules',
          {
            ip: targetIp,
            port,
            op: 'replace',
            queue_if_offline: true,
            rules: rulesToSync.map(r => ({
              id: r.id,
              rule_name: r.ruleName,
              cmd: r.cmd,
              time: r.scheduleTime,
              schedule_time: r.scheduleTime,
              days_csv: r.daysCsv,
              enabled: r.enabled,
              force_close: r.forceClose,
            })),
          },
          4000
        );
        if (!resp?.ok && !resp?.queued) throw new Error(resp?.message || L('규칙 동기화 실패', 'Rule sync failed'));
        if (Array.isArray(resp.rules) && rulesTargetIpRef.current === targetIp) {
          setRemoteRules(resp.rules.map(normalizeRemoteRule));
        }
        onPlaySound?.('actionSuccess');
        appendLog(
          resp.queued
            ? L(`[대기 큐 등록] ${rulesTargetIp} 규칙 ${rulesToSync.length}건 부팅 시 자동 동기화 예정`, `[Queued] ${rulesToSync.length} rule(s) for ${rulesTargetIp}`)
            : L(`[규칙 동기화] ${rulesTargetIp}에 규칙 ${rulesToSync.length}건 반영 완료`, `[Rules Synced] Applied ${rulesToSync.length} rule(s) to ${rulesTargetIp}`)
        );
        onToast?.(
          resp.queued
            ? L('오프라인 상태여서 대기 큐에 등록되었습니다.', 'Host offline; rule sync queued.')
            : L(`${rulesTargetIp}에 규칙을 동기화했습니다.`, `Synced rules to ${rulesTargetIp}.`),
          'success'
        );
      } else {
        const res = await fetch('/api/fleet/rules/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({
            ip: rulesTargetIp,
            port,
            op: 'replace',
            queueIfOffline: true,
            rules: rulesToSync,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          queued?: boolean;
          message?: string;
          rules?: Record<string, unknown>[];
        };
        if (!res.ok || (!data.ok && !data.queued)) {
          throw new Error(data.message || L('규칙 동기화 실패', 'Rule sync failed'));
        }
        if (Array.isArray(data.rules) && rulesTargetIpRef.current === rulesTargetIp) {
          setRemoteRules(data.rules.map(normalizeRemoteRule));
        }
        onPlaySound?.('actionSuccess');
        appendLog(
          data.queued
            ? L(`[대기 큐 등록] ${rulesTargetIp} 규칙 ${rulesToSync.length}건 부팅 시 자동 동기화 예정`, `[Queued] ${rulesToSync.length} rule(s) for ${rulesTargetIp}`)
            : L(`[규칙 동기화] ${rulesTargetIp}에 규칙 ${rulesToSync.length}건 반영 완료`, `[Rules Synced] Applied ${rulesToSync.length} rule(s) to ${rulesTargetIp}`)
        );
        onToast?.(
          data.queued
            ? L('오프라인 상태여서 대기 큐에 등록되었습니다.', 'Host offline; rule sync queued.')
            : L(`${rulesTargetIp}에 규칙을 동기화했습니다.`, `Synced rules to ${rulesTargetIp}.`),
          'success'
        );
      }
      await refreshPendingQueue();
      await hydrateRosterFromBackend(false);
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  const handleRemoteTimerControl = async (action: 'pause' | 'resume' | 'cancel') => {
    if (selectedIps.length === 0) {
      onToast?.(L('타이머를 제어할 PC를 먼저 선택해 주세요.', 'Select target PC(s) first.'), 'error');
      return;
    }
    try {
      onPlaySound?.('buttonClick');
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          ok: boolean;
          delivered?: number;
          succeeded?: number;
          queued?: number;
          message?: string;
        }>(
          'control_device_timer',
          {
            ips_csv: selectedIps.map(ip => `${ip}:${getPortForIp(ip)}`).join(','),
            action,
            queue_if_offline: true,
          },
          4000
        );
        if (!resp?.ok) throw new Error(resp?.message || L('원격 타이머 제어 실패', 'Timer control failed'));
        const okCount = resp.delivered ?? resp.succeeded ?? 0;
        const qCount = resp.queued ?? 0;
        const failCount = Math.max(0, selectedIps.length - okCount - qCount);
        appendLog(
          L(
            `[타이머 ${action}] 전달 ${okCount}대 · 대기 큐 ${qCount}대 · 미응답 ${failCount}대`,
            `[Timer ${action}] ${okCount} OK · ${qCount} queued · ${failCount} failed`
          )
        );
      } else {
        const res = await fetch('/api/fleet/timer-control', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({ targets: selectedIps, action, queueIfOffline: true }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          delivered?: number;
          succeeded?: number;
          queued?: number;
          hosts?: BackendHostItem[];
          message?: string;
        };
        if (!res.ok || !data.ok) throw new Error(data.message || L('원격 타이머 제어 실패', 'Timer control failed'));
        if (Array.isArray(data.hosts)) {
          setDevices(data.hosts.map((h, i) => mapBackendHost(h, i)));
        }
        const okCount = data.delivered ?? data.succeeded ?? 0;
        const qCount = data.queued ?? 0;
        const failCount = Math.max(0, selectedIps.length - okCount - qCount);
        appendLog(
          L(
            `[타이머 ${action}] 전달 ${okCount}대 · 대기 큐 ${qCount}대 · 미응답 ${failCount}대`,
            `[Timer ${action}] ${okCount} OK · ${qCount} queued · ${failCount} failed`
          )
        );
      }
      await refreshPendingQueue();
      await hydrateRosterFromBackend(false);
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  return {
    showDiscoveryDrawer,
    setShowDiscoveryDrawer,
    isDiscovering,
    discoveredAgents,
    showQueueDrawer,
    setShowQueueDrawer,
    showRulesDrawer,
    setShowRulesDrawer,
    rulesTargetIp,
    rulesTargetIpRef,
    rulesLoading,
    remoteRules,
    setRemoteRules,
    newRemoteRuleName,
    setNewRemoteRuleName,
    newRemoteRuleTime,
    setNewRemoteRuleTime,
    newRemoteRuleCmd,
    setNewRemoteRuleCmd,
    newRemoteRuleDays,
    setNewRemoteRuleDays,
    handleDiscoverLanAgents,
    handleSendPairRequest,
    handleCancelQueuedCommand,
    handleOpenRemoteRules,
    handleSyncRemoteRules,
    handleRemoteTimerControl,
  };
}
