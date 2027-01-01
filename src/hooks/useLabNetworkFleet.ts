import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LabDevice,
  LabDeviceStatus,
  LicenseInfo,
  OutgoingPairingSession,
  RemoteScheduleRule,
} from '../types';
import { AppLang } from '../utils/i18n';
import { enforceSeatQuota } from '../utils/licenseV3';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import { setOperatorBearerToken } from '../utils/operatorSession';
import {
  LAB_SCHEDULE_PROFILES,
  type BackendHostItem,
  type LocalInterfaceInfo,
  collectFleetTags,
  computeGroupSummaries,
  mapBackendHost,
} from '../utils/fleetRosterUtils';
import { useFleetRealtimeSync } from './useFleetRealtimeSync';
import { useFleetRosterActions } from './useFleetRosterActions';
import { useFleetRemoteActions } from './useFleetRemoteActions';

export interface UseLabNetworkFleetParams {
  lang: AppLang;
  controlledDevices?: LabDevice[];
  onDevicesChange?: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  controlledSelectedIps?: string[];
  onSelectedIpsChange?: React.Dispatch<React.SetStateAction<string[]>>;
  controlledConsoleLogs?: string[];
  onAppendConsoleLog?: (line: string) => void;
  onClearConsoleLogs?: () => void;
  authToken?: string;
  authBearerToken?: string;
  licenseInfo?: LicenseInfo;
  onOpenCommercialLicense?: () => void;
  onToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onPlaySound?: (kind: 'buttonClick' | 'actionSuccess' | 'timerAlarm') => void;
  onTargetIpsSync?: (ipsJoined: string) => void;
}

export function useLabNetworkFleet({
  lang,
  controlledDevices,
  onDevicesChange,
  controlledSelectedIps,
  onSelectedIpsChange,
  controlledConsoleLogs,
  onAppendConsoleLog,
  onClearConsoleLogs,
  authToken = '',
  authBearerToken = '',
  licenseInfo,
  onOpenCommercialLicense,
  onToast,
  onPlaySound,
  onTargetIpsSync,
}: UseLabNetworkFleetParams) {
  const isEn = lang === 'en';
  const L = useCallback((ko: string, en: string) => (isEn ? en : ko), [isEn]);

  const [internalDevices, setInternalDevices] = useState<LabDevice[]>([]);
  const [internalSelectedIps, setInternalSelectedIps] = useState<string[]>([]);

  const devices = controlledDevices ?? internalDevices;
  const setDevices = onDevicesChange ?? setInternalDevices;
  const selectedIps = controlledSelectedIps ?? internalSelectedIps;
  const setSelectedIps = onSelectedIpsChange ?? setInternalSelectedIps;

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [gridCols, setGridCols] = useState<5 | 8 | 10>(10);
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | LabDeviceStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoPoll, setAutoPoll] = useState(true);
  const [wolStepMs, setWolStepMs] = useState<number>(250);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(LAB_SCHEDULE_PROFILES[0].id);

  const [failedIps, setFailedIps] = useState<string[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const batchRunningRef = useRef(false);
  useEffect(() => {
    batchRunningRef.current = batchRunning;
  }, [batchRunning]);

  useEffect(() => {
    setOperatorBearerToken(authBearerToken);
  }, [authBearerToken]);

  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0, ok: 0, fail: 0, label: '' });
  const [lastBatchAction, setLastBatchAction] = useState<{
    label: string;
    kind: 'power' | 'profile' | 'poll' | 'clear' | 'announce';
    cmd?: string;
    message?: string;
    durationSec?: number;
    rulesAdded?: number;
    profileRules?: { name: string; cmd: string; time: string; days_csv: string }[];
  } | null>(null);

  const [sortBy, setSortBy] = useState<'seatNo' | 'ip' | 'status' | 'rulesCount'>('seatNo');
  const [sortDesc, setSortDesc] = useState(false);

  const [internalConsoleLogs, setInternalConsoleLogs] = useState<string[]>(() => [
    isEn
      ? `[${new Date().toLocaleTimeString('en-US')}] Real Protocol v3.0 Fleet Engine initialized (TCP 9988 · UDP 9986 Beacon)`
      : `[${new Date().toLocaleTimeString('ko-KR')}] 실전 Protocol v3.0 관제 엔진 준비 완료 (TCP 9988 · UDP 9986 비콘 수신 대기)`,
  ]);
  const consoleLogs = controlledConsoleLogs ?? internalConsoleLogs;

  const appendLog = useCallback(
    (line: string) => {
      if (onAppendConsoleLog) {
        const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR', { hour12: false });
        onAppendConsoleLog(`[${ts}] ${line}`);
        return;
      }
      const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR', { hour12: false });
      setInternalConsoleLogs(prev => [`[${ts}] ${line}`, ...prev.slice(0, 49)]);
    },
    [isEn, onAppendConsoleLog]
  );

  // Refs bridging mutually-referenced sub-hook callbacks cleanly without circular deps
  const initRangeFromInterfaceRef = useRef<(info: LocalInterfaceInfo) => void>(() => undefined);
  const rulesTargetIpRef = useRef<string>('');
  const setRemoteRulesRef = useRef<React.Dispatch<React.SetStateAction<RemoteScheduleRule[]>>>(() => undefined);
  const setPairingRequestsRef = useRef<React.Dispatch<React.SetStateAction<OutgoingPairingSession[]>>>(() => undefined);
  const hydrateRosterRef = useRef<(selectIfEmpty?: boolean) => Promise<void>>(async () => undefined);
  const refreshPendingQueueRef = useRef<() => Promise<void>>(async () => undefined);
  const refreshPairingRequestsRef = useRef<() => Promise<void>>(async () => undefined);

  const onLocalInterfaceDetected = useCallback((info: LocalInterfaceInfo) => {
    initRangeFromInterfaceRef.current(info);
  }, []);

  const forwardSetRemoteRules: React.Dispatch<React.SetStateAction<RemoteScheduleRule[]>> = useCallback(value => {
    setRemoteRulesRef.current(value);
  }, []);

  const realtime = useFleetRealtimeSync({
    L,
    batchRunningRef,
    rulesTargetIpRef,
    setDevices,
    setSelectedIps,
    setRemoteRules: forwardSetRemoteRules,
    onLocalInterfaceDetected,
    appendLog,
    onPlaySound,
  });

  hydrateRosterRef.current = realtime.hydrateRosterFromBackend;
  refreshPendingQueueRef.current = realtime.refreshPendingQueue;
  refreshPairingRequestsRef.current = realtime.refreshPairingRequests;
  setPairingRequestsRef.current = realtime.setPairingRequests;

  useEffect(() => {
    if (onTargetIpsSync) {
      onTargetIpsSync(selectedIps.join(', '));
    }
  }, [selectedIps, onTargetIpsSync]);

  const groups = useMemo(() => {
    const s = new Set<string>();
    devices.forEach(d => s.add(d.group || 'Default'));
    return ['ALL', ...Array.from(s)];
  }, [devices]);

  const allTags = useMemo(() => collectFleetTags(devices), [devices]);
  const groupSummaries = useMemo(() => computeGroupSummaries(devices), [devices]);

  useEffect(() => {
    if (groupFilter !== 'ALL' && !groups.includes(groupFilter)) {
      setGroupFilter('ALL');
    }
  }, [groupFilter, groups]);

  useEffect(() => {
    if (tagFilter !== 'ALL' && !allTags.includes(tagFilter)) {
      setTagFilter('ALL');
    }
  }, [tagFilter, allTags]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = devices.filter(d => {
      if (groupFilter !== 'ALL' && d.group !== groupFilter) return false;
      if (tagFilter !== 'ALL' && !(d.tags || []).includes(tagFilter)) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (q) {
        const hay = `${d.seatNo} ${d.ip} ${d.hostname} ${d.mac} ${d.group} ${(d.tags || []).join(' ')} ${d.memo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'seatNo') cmp = a.seatNo.localeCompare(b.seatNo, undefined, { numeric: true });
      else if (sortBy === 'ip') cmp = a.ip.localeCompare(b.ip, undefined, { numeric: true });
      else if (sortBy === 'status') cmp = a.status.localeCompare(b.status);
      else if (sortBy === 'rulesCount') cmp = a.rulesCount - b.rulesCount;
      return sortDesc ? -cmp : cmp;
    });
  }, [devices, groupFilter, tagFilter, statusFilter, searchQuery, sortBy, sortDesc]);

  const kpis = useMemo(() => {
    const online = devices.filter(d => d.status === 'online').length;
    const offline = devices.filter(d => d.status === 'offline').length;
    const failed = devices.filter(d => d.status === 'failed').length;
    return { total: devices.length, online, offline, failed, selected: selectedIps.length };
  }, [devices, selectedIps]);

  const devicesRef = useRef<LabDevice[]>(devices);
  useEffect(() => {
    devicesRef.current = devices;
  }, [devices]);
  const getPortForIp = useCallback(
    (ip: string) => devicesRef.current.find(d => d.ip === ip)?.port || 9988,
    []
  );

  const runBatchOnTargets = useCallback(
    async (
      label: string,
      targetList: string[],
      opts: {
        kind: 'power' | 'profile' | 'poll' | 'clear' | 'announce';
        cmd?: string;
        message?: string;
        durationSec?: number;
        rulesAdded?: number;
        profileRules?: { name: string; cmd: string; time: string; days_csv: string }[];
        silent?: boolean;
      }
    ) => {
      if (batchRunningRef.current) return;
      if (targetList.length === 0) {
        if (!opts.silent) {
          onToast?.(L('제어 또는 폴링할 PC를 최소 1대 이상 등록/선택해주세요.', 'Add or select at least one target PC first.'), 'error');
        }
        return;
      }

      if (licenseInfo) {
        const quota = enforceSeatQuota(licenseInfo, targetList.length);
        if (!quota.allowed) {
          appendLog(
            L(
              `[라이선스 초과 차단] ${licenseInfo.tier} 에디션은 최대 ${quota.maxSeats}대까지 제어 가능 (요청 ${targetList.length}대)`,
              `[QUOTA BLOCKED] ${licenseInfo.tier} edition limited to ${quota.maxSeats} seats (requested ${targetList.length})`
            )
          );
          if (!opts.silent) {
            onToast?.(
              L(
                `${licenseInfo.tier} 라이선스 한도(${quota.maxSeats}대)를 초과했습니다. Pro 50석 또는 Enterprise 키를 활성화하세요.`,
                `Exceeded ${licenseInfo.tier} seat limit (${quota.maxSeats}). Activate Pro or Enterprise license.`
              ),
              'error'
            );
            onOpenCommercialLicense?.();
          }
          return;
        }
      }

      if (!opts.silent) {
        onPlaySound?.(opts.cmd === 'alarm' ? 'timerAlarm' : 'actionSuccess');
        setLastBatchAction({
          label,
          kind: opts.kind,
          cmd: opts.cmd,
          message: opts.message,
          durationSec: opts.durationSec,
          rulesAdded: opts.rulesAdded,
          profileRules: opts.profileRules ? opts.profileRules.map(r => ({ ...r })) : undefined,
        });
      }
      setBatchRunning(true);
      batchRunningRef.current = true;
      setBatchProgress({ done: 0, total: targetList.length, ok: 0, fail: 0, label });

      try {
        if (isCppWebView2Runtime()) {
          const targetsCsv = targetList.map(ip => `${ip}:${getPortForIp(ip)}`).join(',');
          const nativeResp = await invokeCppHostRpc<{
            id: string;
            ok: boolean;
            quota_allowed?: boolean;
            quota_reason?: string;
            succeeded?: number;
            failed?: number;
            results?: {
              ip: string;
              ok: boolean;
              queued?: boolean;
              latency_ms?: number;
              message?: string;
              rules_count?: number;
              timer_running?: boolean;
              timer_paused?: boolean;
              remaining_seconds?: number;
              active_mode?: string;
              hostname?: string;
              mac?: string;
            }[];
          }>(
            'dispatch_fleet_batch',
            {
              targets_csv: targetsCsv,
              cmd: opts.cmd || 'alarm',
              kind: opts.kind,
              rule_name: label,
              rules_added: opts.profileRules?.length || opts.rulesAdded || 1,
              ...(opts.kind === 'announce'
                ? {
                    message: opts.message || label,
                    duration_sec: opts.durationSec ?? 30,
                  }
                : {}),
              ...(opts.profileRules ? { rules: opts.profileRules } : {}),
            },
            Math.max(5000, targetList.length * 150)
          );

          if (!nativeResp) {
            throw new Error(L('C++ 네이티브 전송 브릿지 응답 시간이 초과되었습니다.', 'Native C++ TCP bridge timed out.'));
          }
          if (nativeResp.quota_allowed === false) {
            throw new Error(nativeResp.quota_reason || 'Seat quota exceeded');
          }

          const byIp = new Map((nativeResp.results || []).map(r => [r.ip, r]));
          const newFailed: string[] = [];
          setDevices(prev =>
            prev.map(d => {
              const r = byIp.get(d.ip);
              if (!r) return d;
              if (r.ok) {
                const powersOff = opts.kind === 'power' && (opts.cmd === 'shutdown' || opts.cmd === 'sleep' || opts.cmd === 'hibernate');
                return {
                  ...d,
                  hostname: r.hostname || d.hostname,
                  mac: (r.mac || d.mac).toUpperCase(),
                  status: powersOff ? 'offline' : 'online',
                  latencyMs: powersOff ? undefined : Math.max(1, r.latency_ms ?? 1),
                  rulesCount: typeof r.rules_count === 'number' ? r.rules_count : d.rulesCount,
                  timerRunning: powersOff ? false : r.timer_running ?? d.timerRunning,
                  timerPaused: powersOff ? false : r.timer_paused ?? d.timerPaused,
                  remainingSeconds: powersOff ? 0 : r.remaining_seconds ?? d.remainingSeconds,
                  activeMode: r.active_mode || d.activeMode,
                  lastError: undefined,
                  lastAck: r.message || 'v3.0 ACK',
                };
              }
              if (r.queued) {
                return {
                  ...d,
                  queuedCount: (d.queuedCount || 0) + 1,
                  lastAck: r.message || L('오프라인 대기 큐 등록', 'Queued for boot'),
                };
              }
              newFailed.push(d.ip);
              return {
                ...d,
                status: opts.kind === 'poll' ? 'offline' : 'failed',
                latencyMs: undefined,
                lastError: r.message || 'TCP Unreachable',
                lastAck: opts.kind === 'poll' ? 'Offline' : 'ERR',
              };
            })
          );

          const totalOk = nativeResp.succeeded ?? 0;
          const totalQueued =
            (nativeResp as { queued?: number }).queued ?? (nativeResp.results || []).filter(r => Boolean(r.queued)).length;
          const totalFail = nativeResp.failed ?? newFailed.length;
          if (totalQueued > 0) void refreshPendingQueueRef.current();
          setFailedIps(newFailed);
          setBatchProgress({ done: targetList.length, total: targetList.length, ok: totalOk, fail: totalFail, label });
          if (!opts.silent) {
            appendLog(
              L(
                `[${label}] v3.0 완료 — 성공 ${totalOk}대${totalQueued > 0 ? ` · 대기 큐 ${totalQueued}대` : ''} · 실패 ${totalFail}대`,
                `[${label}] v3.0 done — ${totalOk} OK${totalQueued > 0 ? ` · ${totalQueued} queued` : ''} · ${totalFail} failed`
              )
            );
            onToast?.(
              totalQueued > 0
                ? L(`${label}: 전송 ${totalOk}대 · 오프라인 대기 큐 ${totalQueued}대`, `${label}: ${totalOk} sent, ${totalQueued} queued`)
                : totalFail > 0
                ? L(`${label}: 응답 ${totalOk}대 / 무응답·실패 ${totalFail}대`, `${label}: ${totalOk} OK, ${totalFail} failed`)
                : L(`${label}: ${totalOk}대 전송 완료`, `${label}: Dispatched to ${totalOk} PC(s)`),
              totalFail > 0 ? 'info' : 'success'
            );
          }
          return;
        }

        const endpoint = opts.kind === 'poll' ? '/api/fleet/poll' : '/api/fleet/dispatch';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({
            targets: targetList,
            kind: opts.kind,
            cmd: opts.cmd || 'alarm',
            ...(opts.kind === 'announce'
              ? { message: opts.message || label, durationSec: opts.durationSec ?? 30 }
              : {}),
            ruleName: label,
            rulesAdded: opts.profileRules?.length || opts.rulesAdded || 1,
            ...(opts.profileRules
              ? {
                  profileRules: opts.profileRules.map(r => ({
                    name: r.name,
                    cmd: r.cmd,
                    time: r.time,
                    daysCsv: r.days_csv,
                  })),
                }
              : {}),
            authToken: authToken || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          message?: string;
          succeeded?: number;
          online?: number;
          queued?: number;
          failed?: number;
          offline?: number;
          results?: { ip: string; ok: boolean; queued?: boolean; latencyMs?: number; message?: string }[];
          hosts?: BackendHostItem[];
        };

        if (!res.ok || !data.ok) {
          throw new Error(data.message || L('서버 네트워크 제어 요청 실패', 'Backend dispatch request failed'));
        }

        if (Array.isArray(data.hosts)) {
          setDevices(data.hosts.map((h, i) => mapBackendHost(h, i)));
        }
        const resList = data.results || [];
        const totalQueued = data.queued ?? resList.filter(r => r.queued).length;
        const newFailed = resList.filter(r => !r.ok && !r.queued).map(r => r.ip);
        const totalOk =
          opts.kind === 'poll'
            ? data.online ?? resList.filter(r => r.ok).length
            : data.succeeded ?? resList.filter(r => r.ok).length;
        const totalFail =
          opts.kind === 'poll'
            ? data.offline ?? newFailed.length
            : data.failed ?? newFailed.length;

        if (totalQueued > 0) void refreshPendingQueueRef.current();
        setFailedIps(newFailed);
        setBatchProgress({ done: targetList.length, total: targetList.length, ok: totalOk, fail: totalFail, label });

        if (!opts.silent) {
          appendLog(
            L(
              `[${label}] 완료 — 응답 성공 ${totalOk}대${totalQueued > 0 ? ` · 대기 큐 ${totalQueued}대` : ''} · 무응답·실패 ${totalFail}대`,
              `[${label}] Completed — ${totalOk} OK${totalQueued > 0 ? ` · ${totalQueued} queued` : ''} · ${totalFail} Unreachable`
            )
          );
          onToast?.(
            totalQueued > 0
              ? L(`${label}: 전송 ${totalOk}대 · 오프라인 대기 큐 ${totalQueued}대`, `${label}: ${totalOk} sent, ${totalQueued} queued`)
              : totalFail > 0
              ? L(`${label}: 응답 ${totalOk}대 / 무응답·실패 ${totalFail}대`, `${label}: ${totalOk} OK, ${totalFail} failed`)
              : L(`${label}: ${totalOk}대 실전송 완료`, `${label}: Dispatched to ${totalOk} PC(s)`),
            totalFail > 0 ? 'info' : 'success'
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!opts.silent) {
          appendLog(`[${label}] ERR: ${msg}`);
          onToast?.(msg, 'error');
        }
      } finally {
        setBatchRunning(false);
        batchRunningRef.current = false;
      }
    },
    [L, appendLog, authBearerToken, authToken, getPortForIp, licenseInfo, onOpenCommercialLicense, onPlaySound, onToast, setDevices]
  );

  useEffect(() => {
    if (!autoPoll) return;
    const id = setInterval(() => {
      if (batchRunningRef.current || devicesRef.current.length === 0) return;
      const ips = devicesRef.current.map(d => d.ip);
      void runBatchOnTargets('Auto Poll', ips, { kind: 'poll', silent: true });
    }, 15000);
    return () => clearInterval(id);
  }, [autoPoll, runBatchOnTargets]);

  const runStaggeredWol = async () => {
    if (batchRunning) return;
    const hasExplicitSelection = selectedIps.length > 0;
    const targets = hasExplicitSelection
      ? devices.filter(d => selectedIps.includes(d.ip) && d.mac && d.status !== 'online')
      : filteredDevices.filter(d => d.status !== 'online' && Boolean(d.mac));

    if (targets.length === 0) {
      onToast?.(
        hasExplicitSelection
          ? L(
              '선택한 PC 중 MAC 주소가 등록된 오프라인 WOL 대상이 없습니다.',
              'None of the selected PCs are offline with a valid MAC address.'
            )
          : L(
              'MAC 주소가 등록된 오프라인 WOL 대상 PC가 없습니다. 먼저 PC 등록/스캔으로 MAC 주소를 확보하세요.',
              'No offline PCs with valid MAC addresses found for WOL.'
            ),
        'error'
      );
      return;
    }

    if (licenseInfo) {
      const quota = enforceSeatQuota(licenseInfo, targets.length);
      if (!quota.allowed) {
        onToast?.(
          L(
            `${licenseInfo.tier} 라이선스 한도(${quota.maxSeats}대)를 초과했습니다.`,
            `Exceeded ${licenseInfo.tier} limit (${quota.maxSeats} seats) for Staggered WOL.`
          ),
          'error'
        );
        onOpenCommercialLicense?.();
        return;
      }
    }

    onPlaySound?.('actionSuccess');
    setBatchRunning(true);
    batchRunningRef.current = true;
    const label = `Staggered WOL (${wolStepMs}ms)`;
    setBatchProgress({ done: 0, total: targets.length, ok: 0, fail: 0, label });

    try {
      let sentCount = 0;
      if (isCppWebView2Runtime()) {
        const macsCsv = targets.map(t => t.mac).join(',');
        const resp = await invokeCppHostRpc<{
          id: string;
          ok: boolean;
          sent?: number;
          total?: number;
          message?: string;
        }>(
          'dispatch_wol_batch',
          { macs_csv: macsCsv, step_ms: wolStepMs },
          Math.max(4000, targets.length * wolStepMs + 2500)
        );
        if (!resp || !resp.ok) {
          throw new Error(resp?.message || L('C++ WOL 패킷 전송 실패', 'Native WOL send failed'));
        }
        sentCount = resp.sent ?? 0;
      } else {
        const res = await fetch('/api/fleet/wol', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({
            targets: targets.map(t => ({ ip: t.ip, mac: t.mac })),
            stepMs: wolStepMs,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          sent?: number;
          message?: string;
          hosts?: BackendHostItem[];
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.message || L('WOL 패킷 전송 실패', 'WOL request failed'));
        }
        sentCount = data.sent ?? 0;
        if (Array.isArray(data.hosts)) {
          setDevices(data.hosts.map((h, i) => mapBackendHost(h, i)));
        }
      }

      const failCount = targets.length - sentCount;
      setBatchProgress({ done: targets.length, total: targets.length, ok: sentCount, fail: failCount, label });
      appendLog(
        L(
          `순차 WOL UDP 매직 패킷 송출 완료 (${sentCount}/${targets.length}대, ${wolStepMs}ms 간격) — 부팅 후 [상태 일괄 폴링]으로 응답 확인`,
          `Dispatched ${sentCount}/${targets.length} real WOL packets (${wolStepMs}ms step). Poll after boot to verify online status.`
        )
      );
      onToast?.(
        L(
          `${sentCount}/${targets.length}대 WOL 매직 패킷 송출 완료 (부팅 완료 후 폴링으로 상태 확인)`,
          `Sent ${sentCount}/${targets.length} WOL magic packets. Poll to verify boot.`
        ),
        sentCount > 0 ? 'success' : 'error'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`[WOL] ERR: ${msg}`);
      onToast?.(msg, 'error');
    } finally {
      setBatchRunning(false);
      batchRunningRef.current = false;
    }
  };

  const roster = useFleetRosterActions({
    L,
    authToken,
    authBearerToken,
    gridCols,
    devices,
    selectedIps,
    batchRunning,
    batchRunningRef,
    setBatchRunning,
    setBatchProgress,
    setDevices,
    setSelectedIps,
    setFailedIps,
    setGroupFilter,
    hydrateRosterRef,
    runBatchOnTargets,
    appendLog,
    onToast,
    onPlaySound,
  });
  initRangeFromInterfaceRef.current = roster.initRangeFromInterface;

  const remote = useFleetRemoteActions({
    L,
    authBearerToken,
    selectedIps,
    getPortForIp,
    setDevices,
    setPairingRequests: realtime.setPairingRequests,
    refreshPairingRequests: realtime.refreshPairingRequests,
    refreshPendingQueue: realtime.refreshPendingQueue,
    hydrateRosterFromBackend: realtime.hydrateRosterFromBackend,
    appendLog,
    onToast,
    onPlaySound,
  });
  rulesTargetIpRef.current = remote.rulesTargetIp;
  setRemoteRulesRef.current = remote.setRemoteRules;

  const handleClearConsoleLogs = useCallback(() => {
    if (onClearConsoleLogs) {
      onClearConsoleLogs();
    } else {
      setInternalConsoleLogs([]);
    }
  }, [onClearConsoleLogs]);

  const activeProfile = LAB_SCHEDULE_PROFILES.find(p => p.id === selectedProfileId) || LAB_SCHEDULE_PROFILES[0];

  return {
    L,
    devices,
    setDevices,
    selectedIps,
    setSelectedIps,
    localInterface: realtime.localInterface,
    beaconActive: realtime.beaconActive,
    viewMode,
    setViewMode,
    gridCols,
    setGridCols,
    groupFilter,
    setGroupFilter,
    tagFilter,
    setTagFilter,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    autoPoll,
    setAutoPoll,
    wolStepMs,
    setWolStepMs,
    selectedProfileId,
    setSelectedProfileId,
    activeProfile,
    failedIps,
    batchRunning,
    batchProgress,
    lastBatchAction,
    showAddHost: roster.showAddHost,
    setShowAddHost: roster.setShowAddHost,
    addIp: roster.addIp,
    setAddIp: roster.setAddIp,
    addPort: roster.addPort,
    setAddPort: roster.setAddPort,
    addSeatNo: roster.addSeatNo,
    setAddSeatNo: roster.setAddSeatNo,
    addHostname: roster.addHostname,
    setAddHostname: roster.setAddHostname,
    addMac: roster.addMac,
    setAddMac: roster.setAddMac,
    addGroup: roster.addGroup,
    setAddGroup: roster.setAddGroup,
    addTags: roster.addTags,
    setAddTags: roster.setAddTags,
    showRangeScanner: roster.showRangeScanner,
    setShowRangeScanner: roster.setShowRangeScanner,
    rangeStartIp: roster.rangeStartIp,
    setRangeStartIp: roster.setRangeStartIp,
    rangeEndIp: roster.rangeEndIp,
    setRangeEndIp: roster.setRangeEndIp,
    rangeSeatPrefix: roster.rangeSeatPrefix,
    setRangeSeatPrefix: roster.setRangeSeatPrefix,
    rangeGroup: roster.rangeGroup,
    setRangeGroup: roster.setRangeGroup,
    scanOnlyReachable: roster.scanOnlyReachable,
    setScanOnlyReachable: roster.setScanOnlyReachable,
    showDiscoveryDrawer: remote.showDiscoveryDrawer,
    setShowDiscoveryDrawer: remote.setShowDiscoveryDrawer,
    isDiscovering: remote.isDiscovering,
    discoveredAgents: remote.discoveredAgents,
    pairingRequests: realtime.pairingRequests,
    showQueueDrawer: remote.showQueueDrawer,
    setShowQueueDrawer: remote.setShowQueueDrawer,
    pendingQueue: realtime.pendingQueue,
    showRulesDrawer: remote.showRulesDrawer,
    setShowRulesDrawer: remote.setShowRulesDrawer,
    rulesTargetIp: remote.rulesTargetIp,
    rulesLoading: remote.rulesLoading,
    remoteRules: remote.remoteRules,
    setRemoteRules: remote.setRemoteRules,
    newRemoteRuleName: remote.newRemoteRuleName,
    setNewRemoteRuleName: remote.setNewRemoteRuleName,
    newRemoteRuleTime: remote.newRemoteRuleTime,
    setNewRemoteRuleTime: remote.setNewRemoteRuleTime,
    newRemoteRuleCmd: remote.newRemoteRuleCmd,
    setNewRemoteRuleCmd: remote.setNewRemoteRuleCmd,
    newRemoteRuleDays: remote.newRemoteRuleDays,
    setNewRemoteRuleDays: remote.setNewRemoteRuleDays,
    setSortBy,
    setSortDesc,
    consoleLogs,
    fileInputRef: roster.fileInputRef,
    groups,
    allTags,
    groupSummaries,
    filteredDevices,
    kpis,
    refreshPendingQueue: realtime.refreshPendingQueue,
    runBatchOnTargets,
    runStaggeredWol,
    handleRunRangeScan: roster.handleRunRangeScan,
    handleUpsertHost: roster.handleUpsertHost,
    handleRemoveSelectedHosts: roster.handleRemoveSelectedHosts,
    handleClearRoster: roster.handleClearRoster,
    handleExportCsv: roster.handleExportCsv,
    handleImportCsvFile: roster.handleImportCsvFile,
    handleBulkAssignMeta: roster.handleBulkAssignMeta,
    toggleSelectIp: roster.toggleSelectIp,
    handleDiscoverLanAgents: remote.handleDiscoverLanAgents,
    handleSendPairRequest: remote.handleSendPairRequest,
    handleCancelQueuedCommand: remote.handleCancelQueuedCommand,
    handleOpenRemoteRules: remote.handleOpenRemoteRules,
    handleSyncRemoteRules: remote.handleSyncRemoteRules,
    handleRemoteTimerControl: remote.handleRemoteTimerControl,
    handleClearConsoleLogs,
  };
}
