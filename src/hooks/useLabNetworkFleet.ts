import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DiscoveredLanAgent,
  LabDevice,
  LabDeviceStatus,
  LicenseInfo,
  OutgoingPairingSession,
  PendingCommandEntry,
  RemoteScheduleRule,
} from '../types';
import { AppLang } from '../utils/i18n';
import { enforceSeatQuota } from '../utils/licenseV3';
import { invokeCppHostRpc, isCppWebView2Runtime, subscribeCppHostEvents } from '../utils/cppWebViewBridge';
import {
  LAB_SCHEDULE_PROFILES,
  type LocalInterfaceInfo,
  type BackendHostItem,
  mapBackendHost,
  ipToInt,
  isValidIpv4,
  normalizeMacInput,
  escapeCsvCell,
  parseCsvRoster,
  normalizePairRequest,
  normalizeQueueItem,
  normalizeRemoteRule,
} from '../utils/fleetRosterUtils';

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

  const [localInterface, setLocalInterface] = useState<LocalInterfaceInfo | null>(null);
  const [beaconActive, setBeaconActive] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [gridCols, setGridCols] = useState<5 | 8 | 10>(10);
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | LabDeviceStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoPoll, setAutoPoll] = useState(true);
  const [wolStepMs, setWolStepMs] = useState<number>(250);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(LAB_SCHEDULE_PROFILES[0].id);

  // Batch Progress & Failed Targets
  const [failedIps, setFailedIps] = useState<string[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const batchRunningRef = useRef(false);
  useEffect(() => {
    batchRunningRef.current = batchRunning;
  }, [batchRunning]);

  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0, ok: 0, fail: 0, label: '' });
  const [lastBatchAction, setLastBatchAction] = useState<{
    label: string;
    kind: 'power' | 'profile' | 'poll' | 'clear';
    cmd?: string;
    rulesAdded?: number;
  } | null>(null);

  // Manual Host Add Drawer
  const [showAddHost, setShowAddHost] = useState(false);
  const [addIp, setAddIp] = useState('');
  const [addPort, setAddPort] = useState('9988');
  const [addSeatNo, setAddSeatNo] = useState('');
  const [addHostname, setAddHostname] = useState('');
  const [addMac, setAddMac] = useState('');
  const [addGroup, setAddGroup] = useState('LAN');

  // Real IP Range Scanner Panel
  const [showRangeScanner, setShowRangeScanner] = useState(false);
  const [rangeStartIp, setRangeStartIp] = useState('');
  const [rangeEndIp, setRangeEndIp] = useState('');
  const [rangeSeatPrefix, setRangeSeatPrefix] = useState('PC-');
  const [rangeGroup, setRangeGroup] = useState('LAN');
  const [scanOnlyReachable, setScanOnlyReachable] = useState(true);

  // LAN Auto-Discovery & ECDH Pairing Drawer
  const [showDiscoveryDrawer, setShowDiscoveryDrawer] = useState(false);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveredAgents, setDiscoveredAgents] = useState<DiscoveredLanAgent[]>([]);
  const [pairingRequests, setPairingRequests] = useState<OutgoingPairingSession[]>([]);

  // Offline Pending Queue Drawer
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [pendingQueue, setPendingQueue] = useState<PendingCommandEntry[]>([]);

  // Remote Client Schedule Rules Drawer
  const [showRulesDrawer, setShowRulesDrawer] = useState(false);
  const [rulesTargetIp, setRulesTargetIp] = useState('');
  const [rulesLoading, setRulesLoading] = useState(false);
  const [remoteRules, setRemoteRules] = useState<RemoteScheduleRule[]>([]);
  const [newRemoteRuleName, setNewRemoteRuleName] = useState('');
  const [newRemoteRuleTime, setNewRemoteRuleTime] = useState('18:00');
  const [newRemoteRuleCmd, setNewRemoteRuleCmd] = useState('shutdown');
  const [newRemoteRuleDays, setNewRemoteRuleDays] = useState('1,2,3,4,5');

  // Table Sorting
  const [sortBy, setSortBy] = useState<'seatNo' | 'ip' | 'status' | 'rulesCount'>('seatNo');
  const [sortDesc, setSortDesc] = useState(false);

  // Live Console Logs
  const [internalConsoleLogs, setInternalConsoleLogs] = useState<string[]>(() => [
    isEn
      ? `[${new Date().toLocaleTimeString('en-US')}] Real Protocol v3.0 Fleet Engine initialized (TCP 9988 · UDP 9986 Beacon)`
      : `[${new Date().toLocaleTimeString('ko-KR')}] 실전 Protocol v3.0 관제 엔진 준비 완료 (TCP 9988 · UDP 9986 비콘 수신 대기)`,
  ]);
  const consoleLogs = controlledConsoleLogs ?? internalConsoleLogs;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const initializedRangeRef = useRef(false);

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

  // Sync roster & UDP 9986 beacon discoveries from native C++ host or Express backend
  const hydrateRosterFromBackend = useCallback(
    async (selectIfEmpty = false) => {
      try {
        if (isCppWebView2Runtime()) {
          const resp = await invokeCppHostRpc<{
            id: string;
            ok: boolean;
            beacon_active?: boolean;
            hosts?: BackendHostItem[];
            local_interface?: LocalInterfaceInfo;
          }>('get_fleet_roster', {}, 2500);
          if (resp?.ok) {
            setBeaconActive(Boolean(resp.beacon_active));
            if (resp.local_interface) {
              setLocalInterface(resp.local_interface);
              if (!initializedRangeRef.current && isValidIpv4(resp.local_interface.ip)) {
                if (resp.local_interface.ip !== '127.0.0.1') {
                  const prefix = resp.local_interface.ip.split('.').slice(0, 3).join('.');
                  setRangeStartIp(`${prefix}.1`);
                  setRangeEndIp(`${prefix}.50`);
                } else {
                  setRangeStartIp('127.0.0.1');
                  setRangeEndIp('127.0.0.1');
                }
                setAddIp(prev => prev || resp.local_interface!.ip);
                initializedRangeRef.current = true;
              }
            }
            if (Array.isArray(resp.hosts)) {
              const mapped = resp.hosts.map((h, i) => mapBackendHost(h, i));
              setDevices(mapped);
              if (selectIfEmpty && mapped.length > 0) {
                setSelectedIps(prev => (prev.length === 0 ? mapped.map(m => m.ip) : prev));
              }
            }
          }
          return;
        }

        const res = await fetch('/api/fleet/roster');
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok: boolean;
          hosts?: BackendHostItem[];
          localInterface?: LocalInterfaceInfo;
          beaconListenerActive?: boolean;
        };
        if (data.ok) {
          setBeaconActive(Boolean(data.beaconListenerActive));
          if (data.localInterface) {
            setLocalInterface(data.localInterface);
            if (!initializedRangeRef.current && isValidIpv4(data.localInterface.ip)) {
              if (data.localInterface.ip !== '127.0.0.1') {
                const prefix = data.localInterface.ip.split('.').slice(0, 3).join('.');
                setRangeStartIp(`${prefix}.1`);
                setRangeEndIp(`${prefix}.50`);
              } else {
                setRangeStartIp('127.0.0.1');
                setRangeEndIp('127.0.0.1');
              }
              setAddIp(prev => prev || data.localInterface!.ip);
              initializedRangeRef.current = true;
            }
          }
          if (Array.isArray(data.hosts)) {
            const mapped = data.hosts.map((h, i) => mapBackendHost(h, i));
            setDevices(mapped);
            if (selectIfEmpty && mapped.length > 0) {
              setSelectedIps(prev => (prev.length === 0 ? mapped.map(m => m.ip) : prev));
            }
          }
        }
      } catch {
        // Ignore transient fetch errors during startup
      }
    },
    [setDevices, setSelectedIps]
  );

  const refreshPendingQueue = useCallback(async () => {
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; items?: Record<string, unknown>[] }>('get_pending_queue', {});
        if (resp?.ok && Array.isArray(resp.items)) {
          setPendingQueue(resp.items.map(normalizeQueueItem));
        }
        return;
      }
      const res = await fetch('/api/fleet/queue');
      if (res.ok) {
        const data = (await res.json()) as { ok: boolean; items?: Record<string, unknown>[] };
        if (data.ok && Array.isArray(data.items)) {
          setPendingQueue(data.items.map(normalizeQueueItem));
        }
      }
    } catch {
      // Ignore transient queue fetch errors
    }
  }, []);

  const refreshPairingRequests = useCallback(async () => {
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          ok: boolean;
          sessions?: Record<string, unknown>[];
          requests?: Record<string, unknown>[];
        }>('get_pairing_requests', {});
        const list = resp?.sessions ?? resp?.requests;
        if (resp?.ok && Array.isArray(list)) {
          setPairingRequests(list.map(normalizePairRequest));
        }
        return;
      }
      const res = await fetch('/api/fleet/pairing-requests');
      if (res.ok) {
        const data = (await res.json()) as {
          ok: boolean;
          sessions?: Record<string, unknown>[];
          requests?: Record<string, unknown>[];
        };
        const list = data.sessions ?? data.requests;
        if (data.ok && Array.isArray(list)) {
          setPairingRequests(list.map(normalizePairRequest));
        }
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  // Hydrate persisted + beacon-discovered hosts on mount, and refresh passively every 5s
  useEffect(() => {
    hydrateRosterFromBackend(true);
    refreshPendingQueue();
    refreshPairingRequests();
    const id = setInterval(() => {
      if (!batchRunningRef.current) {
        hydrateRosterFromBackend(false);
      }
    }, 5000);
    return () => clearInterval(id);
  }, [hydrateRosterFromBackend, refreshPendingQueue, refreshPairingRequests]);

  // Poll pairing requests every 2s while any request is still pending approval
  useEffect(() => {
    const hasPending = pairingRequests.some(r => r.status === 'awaiting_approval' || r.status === 'pending');
    if (!hasPending) return;
    const id = setInterval(() => {
      refreshPairingRequests();
      hydrateRosterFromBackend(false);
    }, 2000);
    return () => clearInterval(id);
  }, [pairingRequests, refreshPairingRequests, hydrateRosterFromBackend]);

  // Real-time event stream (C++ native push events OR Browser RFC 6455 /ws/fleet)
  const rulesTargetIpRef = useRef(rulesTargetIp);
  useEffect(() => {
    rulesTargetIpRef.current = rulesTargetIp;
  }, [rulesTargetIp]);

  useEffect(() => {
    if (isCppWebView2Runtime()) {
      const unsub = subscribeCppHostEvents(payload => {
        const ev = payload.event;
        if (ev === 'pairing_update' || ev === 'pairing_status') {
          const req = normalizePairRequest(payload);
          if (req.reqId) {
            setPairingRequests(prev => {
              const idx = prev.findIndex(x => x.reqId === req.reqId);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = req;
                return next;
              }
              return [req, ...prev];
            });
            if (req.status === 'completed' || req.status === 'approved') {
              onPlaySound?.('actionSuccess');
              appendLog(L(`[페어링 완료] ${req.clientHostname || req.targetIp} 연결 승인됨`, `[Paired] ${req.clientHostname || req.targetIp} approved`));
              hydrateRosterFromBackend(false);
            }
          } else {
            refreshPairingRequests();
          }
        } else if (ev === 'pending_queue_update' || ev === 'queue_flushed') {
          refreshPendingQueue();
          hydrateRosterFromBackend(false);
        } else if ((ev === 'device_rules' || ev === 'rules_list') && Array.isArray(payload.rules)) {
          const ip = String(payload.ip || payload.target_ip || '');
          if (!rulesTargetIpRef.current || ip === rulesTargetIpRef.current) {
            setRemoteRules((payload.rules as Record<string, unknown>[]).map(normalizeRemoteRule));
          }
        } else if (ev === 'fleet_update' || ev === 'session_update') {
          hydrateRosterFromBackend(false);
        }
      });
      return unsub;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let closedByCleanup = false;

    const connectWs = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/fleet`;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      ws.onopen = () => {
        attempt = 0;
      };
      ws.onmessage = msgEvent => {
        try {
          const msg = JSON.parse(String(msgEvent.data)) as Record<string, unknown>;
          const ev = typeof msg.event === 'string' ? msg.event : '';
          const p = (msg.payload && typeof msg.payload === 'object' ? msg.payload : msg) as Record<string, unknown>;
          if (ev === 'fleet_update') {
            if (Array.isArray(p.hosts)) {
              setDevices((p.hosts as BackendHostItem[]).map((h, i) => mapBackendHost(h, i)));
            } else {
              hydrateRosterFromBackend(false);
            }
          } else if (ev === 'pairing_update') {
            const req = normalizePairRequest(p);
            if (req.reqId) {
              setPairingRequests(prev => {
                const idx = prev.findIndex(x => x.reqId === req.reqId);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = req;
                  return next;
                }
                return [req, ...prev];
              });
              if (req.status === 'completed' || req.status === 'approved') {
                onPlaySound?.('actionSuccess');
                appendLog(L(`[페어링 완료] ${req.clientHostname || req.targetIp} 연결 승인됨`, `[Paired] ${req.clientHostname || req.targetIp} approved`));
                hydrateRosterFromBackend(false);
              }
            }
          } else if (ev === 'pending_queue_update') {
            if (Array.isArray(p.items)) {
              setPendingQueue((p.items as Record<string, unknown>[]).map(normalizeQueueItem));
            } else {
              refreshPendingQueue();
            }
          } else if (ev === 'device_rules' && Array.isArray(p.rules)) {
            if (!rulesTargetIpRef.current || String(p.ip || '') === rulesTargetIpRef.current) {
              setRemoteRules((p.rules as Record<string, unknown>[]).map(normalizeRemoteRule));
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };
      ws.onclose = () => {
        if (closedByCleanup) return;
        const delay = Math.min(15000, 1500 * Math.pow(1.6, Math.min(attempt, 5)));
        attempt++;
        reconnectTimer = setTimeout(connectWs, delay);
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [L, appendLog, hydrateRosterFromBackend, onPlaySound, refreshPairingRequests, refreshPendingQueue, setDevices]);

  // Keep parent Target IP input synchronized if callback provided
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

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = devices.filter(d => {
      if (groupFilter !== 'ALL' && d.group !== groupFilter) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (q) {
        const hay = `${d.seatNo} ${d.ip} ${d.hostname} ${d.mac} ${d.memo || ''}`.toLowerCase();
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
  }, [devices, groupFilter, statusFilter, searchQuery, sortBy, sortDesc]);

  const kpis = useMemo(() => {
    const online = devices.filter(d => d.status === 'online').length;
    const offline = devices.filter(d => d.status === 'offline').length;
    const failed = devices.filter(d => d.status === 'failed').length;
    return { total: devices.length, online, offline, failed, selected: selectedIps.length };
  }, [devices, selectedIps]);

  // Real Parallel Batch Coordinator (C++20 WinSock2 OR Node.js Express TCP 9988)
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
        kind: 'power' | 'profile' | 'poll' | 'clear';
        cmd?: string;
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
        setLastBatchAction({ label, kind: opts.kind, cmd: opts.cmd, rulesAdded: opts.rulesAdded });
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
          if (totalQueued > 0) refreshPendingQueue();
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

        // Express Real Backend Dispatch / Poll
        const endpoint = opts.kind === 'poll' ? '/api/fleet/poll' : '/api/fleet/dispatch';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targets: targetList,
            kind: opts.kind,
            cmd: opts.cmd || 'alarm',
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

        if (totalQueued > 0) refreshPendingQueue();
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
    [L, appendLog, authToken, getPortForIp, licenseInfo, onOpenCommercialLicense, onPlaySound, onToast, refreshPendingQueue, setDevices]
  );

  // Automatic 15s genuine TCP 9988 status polling when enabled and hosts exist
  useEffect(() => {
    if (!autoPoll) return;
    const id = setInterval(() => {
      if (batchRunningRef.current || devicesRef.current.length === 0) return;
      const ips = devicesRef.current.map(d => d.ip);
      runBatchOnTargets('Auto Poll', ips, { kind: 'poll', silent: true });
    }, 15000);
    return () => clearInterval(id);
  }, [autoPoll, runBatchOnTargets]);

  // Real Staggered Wake-on-LAN Execution
  const runStaggeredWol = async () => {
    if (batchRunning) return;
    const selectedTargets = devices.filter(d => selectedIps.includes(d.ip) && d.mac && d.status !== 'online');
    const targets =
      selectedTargets.length > 0
        ? selectedTargets
        : filteredDevices.filter(d => d.status !== 'online' && Boolean(d.mac));

    if (targets.length === 0) {
      onToast?.(
        L(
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
          headers: { 'Content-Type': 'application/json' },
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

  // Real IPv4 Range Scan (TCP 9988 + ARP MAC + Reverse DNS)
  const handleRunRangeScan = async () => {
    if (batchRunning) return;
    try {
      const startNum = ipToInt(rangeStartIp);
      const endNum = ipToInt(rangeEndIp);
      if (endNum < startNum) throw new Error(L('종료 IP가 시작 IP보다 작습니다.', 'End IP must be >= Start IP.'));
      const count = endNum - startNum + 1;
      if (count > 254) throw new Error(L('최대 254대까지만 일괄 스캔할 수 있습니다.', 'Maximum 254 hosts per scan.'));

      setBatchRunning(true);
      batchRunningRef.current = true;
      setBatchProgress({ done: 0, total: count, ok: 0, fail: 0, label: L('대역 실제 스캔', 'LAN Scan') });

      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          id: string;
          ok: boolean;
          quota_allowed?: boolean;
          message?: string;
          scanned?: number;
          online?: number;
          offline?: number;
          hosts?: BackendHostItem[];
        }>(
          'scan_ip_range',
          {
            start_ip: rangeStartIp.trim(),
            end_ip: rangeEndIp.trim(),
            port: 9988,
            seat_prefix: rangeSeatPrefix || 'PC-',
            group: rangeGroup || 'LAN',
            cols: gridCols,
            register_all: !scanOnlyReachable,
          },
          Math.max(8000, count * 60)
        );
        if (!resp || !resp.ok) {
          throw new Error(resp?.message || L('네이티브 IP 대역 스캔 실패', 'Native range scan failed'));
        }
        await hydrateRosterFromBackend(true);
        setShowRangeScanner(false);
        setGroupFilter('ALL');
        setFailedIps([]);
        setBatchProgress({
          done: resp.scanned || count,
          total: resp.scanned || count,
          ok: resp.online || 0,
          fail: resp.offline || 0,
          label: L('대역 스캔', 'LAN Scan'),
        });
        onPlaySound?.('actionSuccess');
        appendLog(
          L(
            `실제 IP 대역 스캔 완료 (${rangeStartIp}~${rangeEndIp}): 응답 ${resp.online || 0}대 / 무응답 ${resp.offline || 0}대`,
            `LAN scan completed (${rangeStartIp}–${rangeEndIp}): ${resp.online || 0} online · ${resp.offline || 0} offline`
          )
        );
        onToast?.(
          L(
            `스캔 완료: 온라인 ${resp.online || 0}대 확인 (${resp.hosts?.length || 0}대 등록)`,
            `Scan complete: ${resp.online || 0} online (${resp.hosts?.length || 0} registered)`
          ),
          'success'
        );
        return;
      }

      const res = await fetch('/api/fleet/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startIp: rangeStartIp.trim(),
          endIp: rangeEndIp.trim(),
          port: 9988,
          seatPrefix: rangeSeatPrefix || 'PC-',
          group: rangeGroup || 'LAN',
          cols: gridCols,
          registerAll: !scanOnlyReachable,
          authToken: authToken || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        scanned?: number;
        online?: number;
        offline?: number;
        hosts?: BackendHostItem[];
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.message || L('서버 IP 대역 스캔 실패', 'Backend range scan failed'));
      }
      await hydrateRosterFromBackend(true);
      setShowRangeScanner(false);
      setGroupFilter('ALL');
      setFailedIps([]);
      setBatchProgress({
        done: data.scanned || count,
        total: data.scanned || count,
        ok: data.online || 0,
        fail: data.offline || 0,
        label: L('대역 스캔', 'LAN Scan'),
      });
      onPlaySound?.('actionSuccess');
      appendLog(
        L(
          `실제 IP 대역 스캔 완료 (${rangeStartIp}~${rangeEndIp}): 응답 ${data.online || 0}대 / 무응답 ${data.offline || 0}대`,
          `LAN scan completed (${rangeStartIp}–${rangeEndIp}): ${data.online || 0} online · ${data.offline || 0} offline`
        )
      );
      onToast?.(
        L(
          `스캔 완료: 온라인 ${data.online || 0}대 확인 (${data.hosts?.length || 0}대 등록)`,
          `Scan complete: ${data.online || 0} online (${data.hosts?.length || 0} registered)`
        ),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`[Scan] ERR: ${msg}`);
      onToast?.(msg, 'error');
    } finally {
      setBatchRunning(false);
      batchRunningRef.current = false;
    }
  };

  // Register a real host manually (or local interface)
  const handleUpsertHost = async (payload: {
    ip: string;
    port?: number;
    seatNo?: string;
    hostname?: string;
    mac?: string;
    group?: string;
    isSelf?: boolean;
  }) => {
    if (!isValidIpv4(payload.ip)) {
      onToast?.(L('올바른 IPv4 주소를 입력하세요 (예: 192.168.0.10).', 'Enter a valid IPv4 address.'), 'error');
      return;
    }
    const cleanMac = payload.mac ? normalizeMacInput(payload.mac) : '';
    if (payload.mac && !cleanMac) {
      onToast?.(L('MAC 주소 형식이 올바르지 않습니다 (예: 00:1A:2B:3C:4D:5E).', 'Invalid MAC format.'), 'error');
      return;
    }

    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ id: string; ok: boolean; message?: string }>('upsert_fleet_host', {
          ip: payload.ip.trim(),
          port: payload.port || 9988,
          seat_no: payload.seatNo || '',
          hostname: payload.hostname || '',
          mac: cleanMac,
          group: payload.group || 'LAN',
          is_self: Boolean(payload.isSelf),
        });
        if (!resp?.ok) {
          throw new Error(resp?.message || L('호스트 등록 실패', 'Failed to add host'));
        }
        await hydrateRosterFromBackend(false);
        await runBatchOnTargets('Poll Host', [payload.ip.trim()], { kind: 'poll', silent: true });
      } else {
        const res = await fetch('/api/fleet/host', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: payload.ip.trim(),
            port: payload.port || 9988,
            seatNo: payload.seatNo || undefined,
            hostname: payload.hostname || undefined,
            mac: cleanMac || undefined,
            group: payload.group || 'LAN',
            isSelf: Boolean(payload.isSelf),
            authToken: authToken || undefined,
          }),
        });
        const data = (await res.json()) as { ok: boolean; message?: string; host?: BackendHostItem };
        if (!res.ok || !data.ok) {
          throw new Error(data.message || L('호스트 등록 실패', 'Failed to add host'));
        }
        await hydrateRosterFromBackend(false);
      }

      setSelectedIps(prev => (prev.includes(payload.ip.trim()) ? prev : [...prev, payload.ip.trim()]));
      setShowAddHost(false);
      setAddIp('');
      setAddSeatNo('');
      setAddHostname('');
      setAddMac('');
      onPlaySound?.('actionSuccess');
      appendLog(L(`PC 등록 및 연결 확인 완료: ${payload.ip.trim()}`, `Registered & probed host: ${payload.ip.trim()}`));
      onToast?.(L(`${payload.ip.trim()} 등록 완료`, `Registered ${payload.ip.trim()}`), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onToast?.(msg, 'error');
    }
  };

  const handleRemoveSelectedHosts = async () => {
    if (selectedIps.length === 0) return;
    try {
      if (isCppWebView2Runtime()) {
        await invokeCppHostRpc('remove_fleet_host', { ips_csv: selectedIps.join(',') });
      } else {
        await fetch('/api/fleet/host', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ips: selectedIps }),
        });
      }
      const removedCount = selectedIps.length;
      setSelectedIps([]);
      setFailedIps(prev => prev.filter(ip => !selectedIps.includes(ip)));
      await hydrateRosterFromBackend(false);
      appendLog(L(`선택된 PC ${removedCount}대 목록에서 제거`, `Removed ${removedCount} selected host(s)`));
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  const handleClearRoster = async () => {
    if (devices.length === 0) return;
    try {
      if (isCppWebView2Runtime()) {
        await invokeCppHostRpc('clear_fleet_roster', {});
      } else {
        await fetch('/api/fleet/host', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clearAll: true }),
        });
      }
      setDevices([]);
      setSelectedIps([]);
      setFailedIps([]);
      appendLog(L('등록된 관제 PC 목록이 초기화되었습니다.', 'Fleet roster cleared.'));
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  // CSV Export & Import
  const handleExportCsv = () => {
    const header = 'seat_no,ip,mac,hostname,group,row,col,memo';
    const body = devices
      .map(d =>
        [d.seatNo, d.ip, d.mac, d.hostname, d.group, d.row, d.col, d.memo || '']
          .map(escapeCsvCell)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([`\uFEFF${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'powernetworkscheduler_roster.csv';
    a.click();
    URL.revokeObjectURL(url);
    onPlaySound?.('actionSuccess');
    appendLog(L(`CSV 내보내기 완료 (${devices.length}대)`, `Exported CSV (${devices.length} seats).`));
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || '');
      const parsed = parseCsvRoster(text);
      if (parsed.length === 0) {
        onToast?.(L('CSV에서 유효한 IP 행을 찾지 못했습니다.', 'No valid IP rows found in CSV.'), 'error');
        return;
      }

      try {
        if (isCppWebView2Runtime()) {
          await invokeCppHostRpc('clear_fleet_roster', {});
          for (const d of parsed) {
            await invokeCppHostRpc('upsert_fleet_host', {
              ip: d.ip,
              port: 9988,
              seat_no: d.seatNo,
              hostname: d.hostname,
              mac: d.mac,
              group: d.group,
              row: d.row,
              col: d.col,
              memo: d.memo || '',
            });
          }
          await hydrateRosterFromBackend(true);
        } else {
          const res = await fetch('/api/fleet/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hosts: parsed, replace: true }),
          });
          if (res.ok) {
            await hydrateRosterFromBackend(true);
          }
        }
        const importedIps = parsed.map(p => p.ip);
        setSelectedIps(importedIps);
        setFailedIps([]);
        onPlaySound?.('actionSuccess');
        appendLog(L(`CSV 대장 등록 완료 (${parsed.length}대) — 실상태 폴링 시작`, `Imported ${parsed.length} PC(s) from CSV; probing...`));
        onToast?.(L(`${parsed.length}대 CSV 등록 완료 · 실상태 확인 중`, `Imported ${parsed.length} PC(s) · polling status`), 'success');
        await runBatchOnTargets('CSV Poll', importedIps, { kind: 'poll', silent: true });
      } catch (err) {
        onToast?.(String(err instanceof Error ? err.message : err), 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const toggleSelectIp = (ip: string) => {
    onPlaySound?.('buttonClick');
    setSelectedIps(prev => (prev.includes(ip) ? prev.filter(x => x !== ip) : [...prev, ip]));
  };

  // LAN Auto-Discovery & ECDH Pairing Handlers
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
          headers: { 'Content-Type': 'application/json' },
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
          headers: { 'Content-Type': 'application/json' },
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
        const res = await fetch(`/api/fleet/queue/${encodeURIComponent(queueId)}`, { method: 'DELETE' });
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
    setRulesTargetIp(ip);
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
        }>(
          'query_device_rules',
          { ip, port },
          4000
        );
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ip, port }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          offline?: boolean;
          queued?: boolean;
          message?: string;
          rules?: Record<string, unknown>[];
        };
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
      setRemoteRules([]);
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    } finally {
      setRulesLoading(false);
    }
  };

  const handleSyncRemoteRules = async (rulesToSync: RemoteScheduleRule[]) => {
    if (!rulesTargetIp) return;
    const port = getPortForIp(rulesTargetIp);
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; queued?: boolean; message?: string }>(
          'sync_device_rules',
          {
            ip: rulesTargetIp,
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: rulesTargetIp,
            port,
            op: 'replace',
            queueIfOffline: true,
            rules: rulesToSync,
          }),
        });
        const data = (await res.json()) as { ok: boolean; queued?: boolean; message?: string };
        if (!res.ok || (!data.ok && !data.queued)) {
          throw new Error(data.message || L('규칙 동기화 실패', 'Rule sync failed'));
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
          headers: { 'Content-Type': 'application/json' },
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
    selectedIps,
    setSelectedIps,
    localInterface,
    beaconActive,
    viewMode,
    setViewMode,
    gridCols,
    setGridCols,
    groupFilter,
    setGroupFilter,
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
    showAddHost,
    setShowAddHost,
    addIp,
    setAddIp,
    addPort,
    setAddPort,
    addSeatNo,
    setAddSeatNo,
    addHostname,
    setAddHostname,
    addMac,
    setAddMac,
    addGroup,
    setAddGroup,
    showRangeScanner,
    setShowRangeScanner,
    rangeStartIp,
    setRangeStartIp,
    rangeEndIp,
    setRangeEndIp,
    rangeSeatPrefix,
    setRangeSeatPrefix,
    rangeGroup,
    setRangeGroup,
    scanOnlyReachable,
    setScanOnlyReachable,
    showDiscoveryDrawer,
    setShowDiscoveryDrawer,
    isDiscovering,
    discoveredAgents,
    pairingRequests,
    showQueueDrawer,
    setShowQueueDrawer,
    pendingQueue,
    showRulesDrawer,
    setShowRulesDrawer,
    rulesTargetIp,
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
    setSortBy,
    setSortDesc,
    consoleLogs,
    fileInputRef,
    groups,
    filteredDevices,
    kpis,
    refreshPendingQueue,
    runBatchOnTargets,
    runStaggeredWol,
    handleRunRangeScan,
    handleUpsertHost,
    handleRemoveSelectedHosts,
    handleClearRoster,
    handleExportCsv,
    handleImportCsvFile,
    toggleSelectIp,
    handleDiscoverLanAgents,
    handleSendPairRequest,
    handleCancelQueuedCommand,
    handleOpenRemoteRules,
    handleSyncRemoteRules,
    handleRemoteTimerControl,
    handleClearConsoleLogs,
  };
}
