import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Cpu,
  Download,
  FileSpreadsheet,
  Globe,
  Grid,
  KeyRound,
  Link2,
  List,
  Moon,
  Monitor,
  Pause,
  Play,
  Plus,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  SlidersHorizontal,
  Square,
  Terminal,
  Trash2,
  Upload,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  DiscoveredLanAgent,
  LabDevice,
  LabDeviceStatus,
  LabScheduleProfile,
  LicenseInfo,
  OutgoingPairingSession,
  PendingCommandEntry,
  RemoteScheduleRule,
  ThemeType,
} from '../types';
import { AppLang } from '../utils/i18n';
import { enforceSeatQuota } from '../utils/licenseV3';
import { invokeCppHostRpc, isCppWebView2Runtime, subscribeCppHostEvents } from '../utils/cppWebViewBridge';

export const LAB_SCHEDULE_PROFILES: LabScheduleProfile[] = [
  {
    id: 'standard-day',
    nameKo: '1. 정규 일과 규칙 (08:50 알람 + 12:30 재부팅 + 17:30 종료)',
    nameEn: '1. Standard Day Policy (08:50 Bell + 12:30 Reboot + 17:30 Shutdown)',
    descKo: '평일 수업/업무 준비 알람, 점심 리프레시 재부팅, 일과 종료 규칙 일괄 배포',
    descEn: 'Deploys 3 weekday rules: 08:50 bell, 12:30 lunch reboot, and 17:30 shutdown.',
    rulesCount: 3,
    summaryRules: [
      { labelKo: '1교시 준비 알람', labelEn: 'Morning Prep Bell', time: '08:50', mode: 'alarm' },
      { labelKo: '점심 리프레시 재부팅', labelEn: 'Lunch Reboot', time: '12:30', mode: 'reboot' },
      { labelKo: '일과 종료 자동 종료', labelEn: 'EOD Shutdown', time: '17:30', mode: 'shutdown' },
    ],
  },
  {
    id: 'after-hours-eco',
    nameKo: '2. 야간·방과후 절전 & 안전 종료 (18:00 절전 + 21:30 최종 종료)',
    nameEn: '2. After-Hours Eco Policy (18:00 Sleep + 21:30 Final Shutdown)',
    descKo: '일과 후 미사용 PC 자동 절전 및 야간 보안 최종 종료 규칙 배포',
    descEn: 'Enters Sleep on idle after 18:00 and enforces hard shutdown at 21:30.',
    rulesCount: 2,
    summaryRules: [
      { labelKo: '일과 후 절전 전환', labelEn: 'After-Hours Sleep', time: '18:00', mode: 'sleep' },
      { labelKo: '야간 최종 종료', labelEn: 'Night Final Shutdown', time: '21:30', mode: 'shutdown' },
    ],
  },
  {
    id: 'exam-focus',
    nameKo: '3. 시험·집중 통제 (11:45 알람 + 11:50 화면 끄기)',
    nameEn: '3. Exam / Focus Control (11:45 Alert + 11:50 Screen Off)',
    descKo: '예고 알람 후 일괄 화면 소등 제어 규칙 배포',
    descEn: 'Triggers warning bell then powers off displays across selected seats.',
    rulesCount: 2,
    summaryRules: [
      { labelKo: '종료 5분 전 알림', labelEn: '5m Warning Bell', time: '11:45', mode: 'alarm' },
      { labelKo: '일괄 화면 소등', labelEn: 'All Displays Off', time: '11:50', mode: 'screenoff' },
    ],
  },
  {
    id: 'weekend-maint',
    nameKo: '4. 주말 정기 점검 (일 04:00 재부팅 + 04:30 종료)',
    nameEn: '4. Weekend Maintenance (Sun 04:00 Reboot + 04:30 Off)',
    descKo: '주말 새벽 정기 리부팅 후 안전 종료 대기 규칙 배포',
    descEn: 'Sunday 04:00 maintenance reboot followed by 04:30 safe shutdown.',
    rulesCount: 2,
    summaryRules: [
      { labelKo: '주말 새벽 재부팅', labelEn: 'Weekend Maint Reboot', time: '04:00', mode: 'reboot' },
      { labelKo: '점검 완료 후 안전 종료', labelEn: 'Post-Maint Safe Off', time: '04:30', mode: 'shutdown' },
    ],
  },
];

interface LocalInterfaceInfo {
  ip: string;
  mac: string;
  hostname: string;
}

interface BackendHostItem {
  ip: string;
  port?: number;
  hwid?: string;
  seat_no?: string;
  seatNo?: string;
  hostname?: string;
  mac?: string;
  group?: string;
  row?: number;
  col?: number;
  memo?: string;
  is_self?: boolean;
  isSelf?: boolean;
  status?: string;
  latency_ms?: number;
  latencyMs?: number;
  rules_count?: number;
  rulesCount?: number;
  timer_running?: boolean;
  timerRunning?: boolean;
  timer_paused?: boolean;
  timerPaused?: boolean;
  remaining_seconds?: number;
  remainingSeconds?: number;
  active_mode?: string;
  activeMode?: string;
  paired?: boolean;
  same_pc_linked?: boolean;
  samePcLinked?: boolean;
  session_connected?: boolean;
  sessionConnected?: boolean;
  queued_count?: number;
  queuedCount?: number;
  last_ack?: string;
  lastAck?: string;
  last_error?: string;
  lastError?: string;
}

function mapBackendHost(item: BackendHostItem, index: number): LabDevice {
  const rawStatus = (item.status || 'offline').toLowerCase();
  const status: LabDeviceStatus =
    rawStatus === 'online' ? 'online' : rawStatus === 'failed' ? 'failed' : 'offline';
  const rawLatency = typeof item.latencyMs === 'number' ? item.latencyMs : item.latency_ms;
  return {
    ip: item.ip,
    port: typeof item.port === 'number' && item.port > 0 ? item.port : 9988,
    hwid: item.hwid || undefined,
    seatNo: item.seatNo || item.seat_no || `PC-${String(index + 1).padStart(2, '0')}`,
    hostname: item.hostname || item.ip,
    mac: (item.mac || '').toUpperCase(),
    group: item.group || 'Default',
    row: typeof item.row === 'number' && item.row > 0 ? item.row : Math.floor(index / 10) + 1,
    col: typeof item.col === 'number' && item.col > 0 ? item.col : (index % 10) + 1,
    memo: item.memo || '',
    isSelf: Boolean(item.isSelf ?? item.is_self),
    status,
    latencyMs: status === 'online' && typeof rawLatency === 'number' && rawLatency >= 0 ? Math.max(1, Math.round(rawLatency)) : undefined,
    rulesCount: typeof item.rulesCount === 'number' ? item.rulesCount : item.rules_count ?? 0,
    timerRunning: Boolean(item.timerRunning ?? item.timer_running),
    timerPaused: Boolean(item.timerPaused ?? item.timer_paused),
    remainingSeconds:
      typeof item.remainingSeconds === 'number' ? item.remainingSeconds : item.remaining_seconds ?? 0,
    activeMode: item.activeMode || item.active_mode || undefined,
    paired: item.paired !== undefined ? Boolean(item.paired) : undefined,
    samePcLinked: item.samePcLinked !== undefined || item.same_pc_linked !== undefined
      ? Boolean(item.samePcLinked ?? item.same_pc_linked)
      : undefined,
    sessionConnected: Boolean(item.sessionConnected ?? item.session_connected),
    queuedCount: typeof item.queuedCount === 'number' ? item.queuedCount : item.queued_count ?? 0,
    lastAck: item.lastAck || item.last_ack || '',
    lastError: item.lastError || item.last_error || undefined,
  };
}

function ipToInt(ip: string): number {
  const parts = ip.trim().split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`Invalid IPv4: ${ip}`);
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function normalizeMacInput(mac: string): string {
  const hex = mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) return '';
  return hex.match(/.{2}/g)!.join(':');
}

function splitCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r?\n/g, ' ');
  if (raw.includes(',') || raw.includes('"')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function parseCsvRoster(csvText: string): LabDevice[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCsvRow(lines[0]).map(h => h.toLowerCase().replace(/^\uFEFF/, ''));
  const devices: LabDevice[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvRow(lines[i]);
    const rowObj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rowObj[h] = cells[idx] || '';
    });
    const ip = (rowObj['ip'] || rowObj['ip_address'] || rowObj['host_ip'] || '').trim();
    if (!ip || !isValidIpv4(ip)) continue;
    const seatNo = rowObj['seat_no'] || rowObj['seat'] || String(devices.length + 1).padStart(2, '0');
    const mac = normalizeMacInput(rowObj['mac'] || rowObj['mac_address'] || '');
    const hostname = rowObj['hostname'] || rowObj['host'] || rowObj['pc_name'] || ip;
    const group = rowObj['group'] || 'Default';
    const rowNum = parseInt(rowObj['row'] || '0', 10) || Math.floor(devices.length / 10) + 1;
    const colNum = parseInt(rowObj['col'] || '0', 10) || (devices.length % 10) + 1;
    devices.push({
      ip,
      seatNo,
      hostname,
      mac,
      group,
      row: rowNum,
      col: colNum,
      memo: rowObj['memo'] || rowObj['note'] || '',
      status: 'offline',
      rulesCount: 0,
      lastAck: 'Unverified',
    });
  }
  return devices;
}

function formatTimerShort(sec?: number): string {
  if (!sec || sec <= 0) return '-';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h > 0
    ? `${h}:${String(mm).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(mm).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface LabNetworkFleetPanelProps {
  lang: AppLang;
  theme: ThemeType;
  devices?: LabDevice[];
  onDevicesChange?: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  selectedIps?: string[];
  onSelectedIpsChange?: React.Dispatch<React.SetStateAction<string[]>>;
  consoleLogs?: string[];
  onAppendConsoleLog?: (line: string) => void;
  onClearConsoleLogs?: () => void;
  authToken?: string;
  masterKey?: string;
  onOpenDeviceController?: () => void;
  onOpenMainController?: () => void;
  licenseInfo?: LicenseInfo;
  senderHwid?: string;
  onOpenCommercialLicense?: () => void;
  onToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onPlaySound?: (kind: 'buttonClick' | 'actionSuccess' | 'timerAlarm') => void;
  onTargetIpsSync?: (ipsJoined: string) => void;
  authToolbarAction?: React.ReactNode;
  authDrawerContent?: React.ReactNode;
}

export const LabNetworkFleetPanel: React.FC<LabNetworkFleetPanelProps> = ({
  lang,
  theme,
  devices: controlledDevices,
  onDevicesChange,
  selectedIps: controlledSelectedIps,
  onSelectedIpsChange,
  consoleLogs: controlledConsoleLogs,
  onAppendConsoleLog,
  onClearConsoleLogs,
  authToken = '',
  licenseInfo,
  onOpenCommercialLicense,
  onOpenDeviceController,
  onOpenMainController,
  onToast,
  onPlaySound,
  onTargetIpsSync,
  authToolbarAction,
  authDrawerContent,
}) => {
  const isEn = lang === 'en';
  const L = (ko: string, en: string) => (isEn ? en : ko);
  const isLight = theme === 'white' || theme === 'beige';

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

  const normalizePairRequest = (r: Record<string, unknown>): OutgoingPairingSession => ({
    reqId: String(r.reqId || r.req_id || ''),
    targetIp: String(r.targetIp || r.target_ip || ''),
    clientHwid: String(r.clientHwid || r.client_hwid || ''),
    clientHostname: String(r.clientHostname || r.client_hostname || ''),
    sasCode: String(r.sasCode || r.sas_code || ''),
    status: (String(r.status || 'awaiting_approval') as OutgoingPairingSession['status']),
    createdUtc: Number(r.createdUtc ?? r.created_utc ?? 0),
    expiresUtc: Number(r.expiresUtc ?? r.expires_utc ?? 0),
  });

  const normalizeQueueItem = (q: Record<string, unknown>): PendingCommandEntry => ({
    queueId: String(q.queueId || q.queue_id || ''),
    targetIp: String(q.targetIp || q.target_ip || ''),
    targetPort: Number(q.targetPort ?? q.target_port ?? 9988),
    targetHwid: String(q.targetHwid || q.target_hwid || ''),
    kind: String(q.kind || 'power'),
    cmd: String(q.cmd || ''),
    summaryLabel: String(q.summaryLabel || q.summary_label || q.kind || 'Command'),
    createdUtc: Number(q.createdUtc ?? q.created_utc ?? 0),
    expiresUtc: Number(q.expiresUtc ?? q.expires_utc ?? 0),
    attempts: Number(q.attempts ?? 0),
    status: (String(q.status || 'queued') as PendingCommandEntry['status']),
    lastError: String(q.lastError || q.last_error || ''),
  });

  const normalizeRemoteRule = (r: Record<string, unknown>, idx: number): RemoteScheduleRule => ({
    id: String(r.id || `rule-${idx + 1}`),
    ruleName: String(r.ruleName || r.rule_name || r.name || 'Rule'),
    cmd: String(r.cmd || 'shutdown'),
    scheduleTime: String(r.scheduleTime || r.schedule_time || r.time || '18:00'),
    daysCsv: String(r.daysCsv || r.days_csv || '0,1,2,3,4,5,6'),
    enabled: r.enabled !== false,
    forceClose: r.forceClose !== undefined ? Boolean(r.forceClose) : r.force_close !== false,
  });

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
  }, [appendLog, hydrateRosterFromBackend, onPlaySound, refreshPairingRequests, refreshPendingQueue, setDevices]);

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

  // -----------------------------------------------------------------------
  // Real Parallel Batch Coordinator (C++20 WinSock2 OR Node.js Express TCP 9988)
  // -----------------------------------------------------------------------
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
              const r = byIp.get(d.ip) as
                | {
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
                  }
                | undefined;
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
    [L, appendLog, authToken, licenseInfo, onOpenCommercialLicense, onPlaySound, onToast, refreshPendingQueue, setDevices]
  );

  // Automatic 15s genuine TCP 9988 status polling when enabled and hosts exist
  const devicesRef = useRef<LabDevice[]>(devices);
  useEffect(() => {
    devicesRef.current = devices;
  }, [devices]);
  const getPortForIp = useCallback(
    (ip: string) => devicesRef.current.find(d => d.ip === ip)?.port || 9988,
    []
  );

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

  const panelSurface =
    theme === 'dark'
      ? 'bg-[#161b27] border-[#252c3e] text-slate-100'
      : theme === 'gray'
      ? 'bg-[#1e293b] border-[#3b4a62] text-slate-100'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200 text-slate-900'
      : 'bg-[#f3ebde] border-[#d3c5b0] text-[#2c2217]';

  const cardSurface =
    theme === 'dark'
      ? 'bg-[#1b2130] border-[#2a3247] text-slate-100'
      : theme === 'gray'
      ? 'bg-[#2b374b] border-[#42536e] text-slate-100'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : 'bg-[#fdfaf4] border-[#d8cbb8] text-[#2c2217]';

  const inputSurface =
    theme === 'dark'
      ? 'bg-[#11151f] border-[#2f384e] text-slate-100'
      : theme === 'gray'
      ? 'bg-[#172030] border-[#475569] text-slate-100'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-900'
      : 'bg-[#faf5ec] border-[#c8bcaa] text-[#2c2217]';

  const subtleBtn =
    theme === 'dark'
      ? 'bg-[#202738] hover:bg-[#2a3349] border-[#303a52] text-slate-200'
      : theme === 'gray'
      ? 'bg-[#293548] hover:bg-[#334259] border-[#475569] text-slate-100'
      : theme === 'white'
      ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
      : 'bg-[#ebe1d1] hover:bg-[#e1d4bf] border-[#c8bcaa] text-[#2c2217]';

  const dividerBorder =
    theme === 'dark'
      ? 'border-[#252c3e]'
      : theme === 'gray'
      ? 'border-[#3b4a62]'
      : theme === 'white'
      ? 'border-slate-200'
      : 'border-[#d3c5b0]';

  const subText =
    theme === 'beige' ? 'text-[#6c5942]' : isLight ? 'text-slate-600' : 'text-slate-400';

  const activeProfile = LAB_SCHEDULE_PROFILES.find(p => p.id === selectedProfileId) || LAB_SCHEDULE_PROFILES[0];

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileInputRef} type="file" accept=".csv" onChange={handleImportCsvFile} className="hidden" />

      {/* Top Utility Toolbar: Live KPIs + Real Discovery/Registration + Filters */}
      <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <div className="font-bold text-[13px] flex items-center gap-1.5 whitespace-nowrap">
              <Monitor className="w-4 h-4 text-blue-500 shrink-0" />
              <span>{L('네트워크 통합 원격 관제 타워', 'Network Fleet Control Tower')}</span>
            </div>
            <div className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${subText}`}>
              {L(
                `등록 ${kpis.total} · 온라인 ${kpis.online} · 오프라인 ${kpis.offline} · 실패 ${kpis.failed} · 선택 ${kpis.selected}`,
                `Registered ${kpis.total} · Online ${kpis.online} · Offline ${kpis.offline} · Failed ${kpis.failed} · Selected ${kpis.selected}`
              )}
            </div>
            <div
              className={`text-[10.5px] font-mono flex items-center gap-1 whitespace-nowrap ${
                beaconActive ? (isLight ? 'text-emerald-700' : 'text-emerald-400') : subText
              }`}
              title={L('TCP 9988/9989 상시 세션 및 UDP 9986 자동 탐색 상태', 'TCP 9988/9989 Session & UDP 9986 Beacon Status')}
            >
              <Radio className="w-3 h-3 shrink-0" />
              <span>{beaconActive ? 'TCP 9989 · UDP 9986' : 'TCP 9989 Standby'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {authToolbarAction}
            {onOpenCommercialLicense && (
              <button
                type="button"
                onClick={onOpenCommercialLicense}
                className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                <span>{licenseInfo ? `${licenseInfo.tier} (${licenseInfo.maxSeats === 0 ? '∞' : licenseInfo.maxSeats})` : 'v3.0 License'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDiscoverLanAgents}
              disabled={isDiscovering}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Wifi className={`w-3.5 h-3.5 ${isDiscovering ? 'animate-pulse' : ''}`} />
              <span>{L('LAN 자동 탐지', 'Auto Discover')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowQueueDrawer(v => !v);
                refreshPendingQueue();
              }}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                pendingQueue.length > 0
                  ? isLight ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-amber-600/20 border-amber-500/40 text-amber-300'
                  : subtleBtn
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{L(`대기 큐 (${pendingQueue.length})`, `Queue (${pendingQueue.length})`)}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddHost(v => !v)}
              className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{L('PC 등록', 'Add PC')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRangeScanner(v => !v)}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
            >
              <Globe className="w-3.5 h-3.5 text-teal-500" />
              <span>{L('IP 대역 스캔', 'LAN Scan')}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
            >
              <Upload className="w-3.5 h-3.5 text-indigo-500" />
              <span>{L('CSV 등록', 'Import')}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={devices.length === 0}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>{L('CSV 저장', 'Export')}</span>
            </button>
            {selectedIps.length > 0 && (
              <button
                type="button"
                onClick={handleRemoveSelectedHosts}
                className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
                title={L('선택한 PC를 목록에서 제거', 'Remove selected PCs from roster')}
              >
                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                <span>{L(`선택 삭제 (${selectedIps.length})`, `Remove (${selectedIps.length})`)}</span>
              </button>
            )}
            {onOpenDeviceController && (
              <button
                type="button"
                onClick={onOpenDeviceController}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>{L('개별 제어', 'DeviceController')}</span>
              </button>
            )}
            {onOpenMainController && (
              <button
                type="button"
                onClick={onOpenMainController}
                className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-500" />
                <span>{L('메인 컨트롤러', 'Main Controller')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Optional Collapsible Admin Security Auth Drawer */}
        {authDrawerContent}

        {/* Collapsible Direct Host Registration Drawer */}
        {showAddHost && (
          <div className={`border rounded p-2.5 space-y-2 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[11px]">
                {L('실제 관리 대상 PC 직접 등록 (TCP 9988 즉시 연결 확인)', 'Register Target PC (Live TCP 9988 Probe)')}
              </span>
              {localInterface && (
                <button
                  type="button"
                  onClick={() =>
                    handleUpsertHost({
                      ip: localInterface.ip,
                      port: 9988,
                      seatNo: 'HOST',
                      hostname: localInterface.hostname,
                      mac: localInterface.mac,
                      group: 'Local',
                      isSelf: true,
                    })
                  }
                  className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
                >
                  {L(`이 PC 등록 (${localInterface.ip})`, `Add This PC (${localInterface.ip})`)}
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>IPv4 *</label>
                <input
                  type="text"
                  value={addIp}
                  onChange={e => setAddIp(e.target.value)}
                  placeholder="192.168.0.10"
                  className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('포트', 'Port')}</label>
                <input
                  type="text"
                  value={addPort}
                  onChange={e => setAddPort(e.target.value)}
                  placeholder="9988"
                  className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('좌석 번호', 'Seat #')}</label>
                <input
                  type="text"
                  value={addSeatNo}
                  onChange={e => setAddSeatNo(e.target.value)}
                  placeholder="PC-01"
                  className={`w-full border rounded px-2 py-1 font-mono text-[11px] ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('호스트명', 'Hostname')}</label>
                <input
                  type="text"
                  value={addHostname}
                  onChange={e => setAddHostname(e.target.value)}
                  placeholder={L('자동 조회', 'Auto DNS')}
                  className={`w-full border rounded px-2 py-1 text-[11px] ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>MAC (WOL)</label>
                <input
                  type="text"
                  value={addMac}
                  onChange={e => setAddMac(e.target.value)}
                  placeholder={L('자동(ARP) / XX:XX...', 'Auto ARP / MAC')}
                  className={`w-full border rounded px-2 py-1 font-mono text-[11px] ${inputSurface}`}
                />
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={addGroup}
                  onChange={e => setAddGroup(e.target.value)}
                  placeholder="LAN"
                  className={`w-20 border rounded px-2 py-1 text-[11px] ${inputSurface}`}
                />
                <button
                  type="button"
                  onClick={() =>
                    handleUpsertHost({
                      ip: addIp,
                      port: parseInt(addPort, 10) || 9988,
                      seatNo: addSeatNo,
                      hostname: addHostname,
                      mac: addMac,
                      group: addGroup || 'LAN',
                    })
                  }
                  className="flex-1 py-1 px-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[11px] cursor-pointer whitespace-nowrap"
                >
                  {L('등록', 'Save')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Real IP Range Scanner Drawer */}
        {showRangeScanner && (
          <div className={`border rounded p-2.5 space-y-2 ${cardSurface}`}>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('시작 IP', 'Start IP')}</label>
                <input
                  type="text"
                  value={rangeStartIp}
                  onChange={e => setRangeStartIp(e.target.value)}
                  placeholder="192.168.0.1"
                  className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('종료 IP', 'End IP')}</label>
                <input
                  type="text"
                  value={rangeEndIp}
                  onChange={e => setRangeEndIp(e.target.value)}
                  placeholder="192.168.0.50"
                  className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('좌석 접두어', 'Seat Prefix')}</label>
                <input
                  type="text"
                  value={rangeSeatPrefix}
                  onChange={e => setRangeSeatPrefix(e.target.value)}
                  className={`w-full border rounded px-2 py-1 font-mono text-[11px] ${inputSurface}`}
                />
              </div>
              <div>
                <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('소속 그룹명', 'Group Name')}</label>
                <input
                  type="text"
                  value={rangeGroup}
                  onChange={e => setRangeGroup(e.target.value)}
                  className={`w-full border rounded px-2 py-1 text-[11px] ${inputSurface}`}
                />
              </div>
              <button
                type="button"
                disabled={batchRunning}
                onClick={handleRunRangeScan}
                className="py-1.5 px-3 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded font-bold text-[11px] cursor-pointer whitespace-nowrap"
              >
                {L('실제 대역 스캔', 'Run Live Scan')}
              </button>
            </div>
            <label className={`flex items-center gap-1.5 text-[11px] cursor-pointer select-none ${subText}`}>
              <input
                type="checkbox"
                checked={scanOnlyReachable}
                onChange={e => setScanOnlyReachable(e.target.checked)}
                className="rounded border-gray-500 text-teal-600 focus:ring-0"
              />
              <span>
                {L(
                  'TCP 9988 응답 또는 ARP MAC이 확인된 실제 PC만 목록에 등록 (해제 시 대역 전체 오프라인 포함 매핑)',
                  'Only register hosts answering TCP 9988 or ARP (uncheck to map entire subnet grid)'
                )}
              </span>
            </label>
          </div>
        )}

        {/* Collapsible LAN Auto-Discovery & ECDH Pairing Drawer */}
        {showDiscoveryDrawer && (
          <div className={`border rounded p-2.5 space-y-2 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[11.5px] flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-emerald-500" />
                <span>{L('LAN 실행 중인 PowerController 자동 탐지 및 P-256 페어링', 'LAN Auto-Discovery & P-256 Pairing')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDiscoverLanAgents}
                  disabled={isDiscovering}
                  className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
                >
                  {isDiscovering ? L('탐지 중...', 'Scanning...') : L('다시 탐지', 'Rescan')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiscoveryDrawer(false)}
                  className={`p-0.5 rounded border cursor-pointer ${subtleBtn}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {pairingRequests.length > 0 && (
              <div className={`border rounded p-2 space-y-1 text-[11px] font-mono tabular-nums ${panelSurface}`}>
                {pairingRequests.slice(0, 4).map(req => (
                  <div key={req.reqId} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {req.clientHostname || req.targetIp} ({req.targetIp}) · {L('확인 코드', 'SAS')}:{' '}
                      <strong className={isLight ? 'text-blue-700' : 'text-blue-400'}>{req.sasCode}</strong>
                    </span>
                    <span
                      className={
                        req.status === 'completed' || req.status === 'approved'
                          ? isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400 font-bold'
                          : req.status === 'declined' || req.status === 'expired' || req.status === 'error'
                          ? 'text-red-500 font-bold'
                          : 'text-amber-500 font-bold'
                      }
                    >
                      {req.status === 'completed' || req.status === 'approved'
                        ? L('승인됨', 'Approved')
                        : req.status === 'declined'
                        ? L('거절됨', 'Declined')
                        : req.status === 'expired'
                        ? L('만료됨', 'Expired')
                        : req.status === 'error'
                        ? L('오류', 'Error')
                        : L('클라이언트 설정 승인 대기', 'Awaiting Client Approval')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {discoveredAgents.length === 0 ? (
              <div className={`text-[11px] py-2 ${subText}`}>
                {isDiscovering
                  ? L('로컬 서브넷에서 응답하는 PowerController를 탐색 중입니다...', 'Probing local subnet for PowerController agents...')
                  : L('발견된 실행 중 클라이언트가 없습니다. 상대 PC에서 PowerController가 실행 중인지 확인하세요.', 'No active agents answered LAN probe.')}
              </div>
            ) : (
              <div className={`divide-y border rounded ${dividerBorder}`}>
                {discoveredAgents.map(agent => (
                  <div key={agent.ip} className="p-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="font-mono tabular-nums">
                      <span className="font-bold">{agent.hostname || agent.ip}</span>
                      <span className={`ml-2 ${subText}`}>
                        {agent.ip} · {agent.mac || '-'} · {agent.latencyMs}ms ·{' '}
                        {agent.samePcLinked
                          ? L('동일 PC 연동', 'Same-PC Linked')
                          : agent.paired
                          ? L('연결됨', 'Paired')
                          : L('미연결', 'Unpaired')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpsertHost({
                            ip: agent.ip,
                            port: agent.port || 9988,
                            hostname: agent.hostname,
                            mac: agent.mac,
                            group: 'LAN',
                          })
                        }
                        className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
                      >
                        {L('목록 추가', 'Add')}
                      </button>
                      {!agent.samePcLinked && !agent.paired && (
                        <button
                          type="button"
                          onClick={() => handleSendPairRequest(agent)}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>{L('연결 요청', 'Request Pair')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Collapsible Offline Pending Command Queue Drawer */}
        {showQueueDrawer && (
          <div className={`border rounded p-2.5 space-y-2 ${cardSurface}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-[11.5px] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                <span>{L('오프라인 PC 대기 명령 큐 (재접속/부팅 시 자동 전달)', 'Offline Pending Command Queue (Auto-Flush on Reconnect)')}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowQueueDrawer(false)}
                className={`p-0.5 rounded border cursor-pointer ${subtleBtn}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {pendingQueue.length === 0 ? (
              <div className={`text-[11px] py-2 ${subText}`}>
                {L('대기 중인 오프라인 전달 명령이 없습니다.', 'No pending commands in queue.')}
              </div>
            ) : (
              <div className={`divide-y border rounded ${dividerBorder}`}>
                {pendingQueue.map(item => {
                  const remainMin = Math.max(0, Math.round((item.expiresUtc - Math.floor(Date.now() / 1000)) / 60));
                  return (
                    <div key={item.queueId} className="p-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                      <div>
                        <span className="font-bold">{item.targetIp}</span>
                        <span className={`ml-2 font-sans ${subText}`}>
                          {item.summaryLabel} · {item.status} · TTL ~{remainMin}m
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCancelQueuedCommand(item.queueId)}
                        className={`px-2 py-0.5 rounded border text-[10.5px] font-bold cursor-pointer ${subtleBtn}`}
                      >
                        {L('취소', 'Cancel')}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Collapsible Remote Client Schedule Rules Inspector & Sync Drawer */}
        {showRulesDrawer && (
          <div className={`border rounded p-2.5 space-y-2 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[11.5px] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-500" />
                <span>
                  {L(`클라이언트 스케줄 규칙 원격 조회 및 동기화 (${rulesTargetIp})`, `Remote Schedule Rules (${rulesTargetIp})`)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOpenRemoteRules(rulesTargetIp)}
                  disabled={rulesLoading || !rulesTargetIp}
                  className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
                >
                  {rulesLoading ? L('조회 중...', 'Loading...') : L('새로고침', 'Reload')}
                </button>
                <button
                  type="button"
                  onClick={() => handleSyncRemoteRules(remoteRules)}
                  disabled={!rulesTargetIp}
                  className="px-2.5 py-0.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10.5px] font-bold cursor-pointer"
                >
                  {L('규칙 동기화 반영', 'Sync Rules')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRulesDrawer(false)}
                  className={`p-0.5 rounded border cursor-pointer ${subtleBtn}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {remoteRules.length === 0 ? (
              <div className={`text-[11px] py-1.5 ${subText}`}>
                {rulesLoading
                  ? L('대상 PC의 예약 규칙을 불러오는 중입니다...', 'Fetching remote schedule rules...')
                  : L('등록된 원격 규칙이 없거나 조회 응답이 비어 있습니다. 아래에서 새 규칙을 추가 후 동기화할 수 있습니다.', 'No rules reported. Add a rule below and sync.')}
              </div>
            ) : (
              <div className={`divide-y border rounded ${dividerBorder}`}>
                {remoteRules.map(rule => (
                  <div key={rule.id} className="p-1.5 px-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() =>
                          setRemoteRules(prev => prev.map(x => (x.id === rule.id ? { ...x, enabled: !x.enabled } : x)))
                        }
                        className="rounded cursor-pointer"
                      />
                      <span className="font-mono tabular-nums font-bold">{rule.scheduleTime}</span>
                      <span className="font-semibold truncate">{rule.ruleName}</span>
                      <span className={`font-mono text-[10px] ${subText}`}>
                        {rule.cmd} · {rule.daysCsv}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRemoteRules(prev => prev.filter(x => x.id !== rule.id))}
                      className="p-1 text-red-500 hover:opacity-80 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-6 gap-1.5 pt-1">
              <input
                type="text"
                value={newRemoteRuleName}
                onChange={e => setNewRemoteRuleName(e.target.value)}
                placeholder={L('새 규칙 이름', 'New rule name')}
                className={`sm:col-span-2 border rounded px-2 py-1 text-[11px] ${inputSurface}`}
              />
              <input
                type="time"
                value={newRemoteRuleTime}
                onChange={e => setNewRemoteRuleTime(e.target.value)}
                className={`border rounded px-2 py-1 text-[11px] font-mono tabular-nums ${inputSurface}`}
              />
              <select
                value={newRemoteRuleCmd}
                onChange={e => setNewRemoteRuleCmd(e.target.value)}
                className={`border rounded px-2 py-1 text-[11px] ${inputSurface}`}
              >
                <option value="shutdown">{L('종료', 'Shutdown')}</option>
                <option value="reboot">{L('재시작', 'Reboot')}</option>
                <option value="sleep">{L('절전', 'Sleep')}</option>
                <option value="screenoff">{L('화면끔', 'Screen Off')}</option>
                <option value="alarm">{L('알람', 'Alarm')}</option>
              </select>
              <select
                value={newRemoteRuleDays}
                onChange={e => setNewRemoteRuleDays(e.target.value)}
                className={`border rounded px-2 py-1 text-[11px] ${inputSurface}`}
              >
                <option value="1,2,3,4,5">{L('평일 (월~금)', 'Weekdays')}</option>
                <option value="0,1,2,3,4,5,6">{L('매일', 'Daily')}</option>
                <option value="0,6">{L('주말 (토·일)', 'Weekends')}</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (!newRemoteRuleName.trim()) return;
                  setRemoteRules(prev => [
                    ...prev,
                    {
                      id: `remote-${Date.now()}`,
                      ruleName: newRemoteRuleName.trim(),
                      cmd: newRemoteRuleCmd,
                      scheduleTime: newRemoteRuleTime,
                      daysCsv: newRemoteRuleDays || '1,2,3,4,5',
                      enabled: true,
                      forceClose: true,
                    },
                  ]);
                  setNewRemoteRuleName('');
                }}
                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[11px] cursor-pointer"
              >
                {L('+ 규칙 추가', '+ Add Rule')}
              </button>
            </div>
          </div>
        )}

        {/* Filter, Search, Layout View Switch, Cols & Auto-Poll */}
        <div className={`flex flex-wrap items-center gap-2 pt-2 border-t ${dividerBorder}`}>
          <div className="relative flex-1 min-w-[160px]">
            <Search className={`w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 ${subText}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={L('좌석번호 / IP / 호스트명 / MAC 검색...', 'Search Seat# / IP / Host / MAC...')}
              className={`w-full border rounded pl-7 pr-2 py-1 text-[11px] font-mono ${inputSurface}`}
            />
          </div>

          <select
            value={groupFilter}
            onChange={e => setGroupFilter(e.target.value)}
            className={`border rounded px-2 py-1 text-[11px] font-semibold cursor-pointer ${inputSurface}`}
          >
            {groups.map(g => (
              <option key={g} value={g}>
                {g === 'ALL' ? L('전체 그룹', 'All Groups') : g}
              </option>
            ))}
          </select>

          <div className={`flex items-center border rounded p-0.5 ${cardSurface}`}>
            {(['all', 'online', 'offline', 'failed'] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? st === 'failed'
                      ? 'bg-red-600 text-white'
                      : st === 'online'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-blue-600 text-white'
                    : subText
                }`}
              >
                {st === 'all' && L('전체', 'All')}
                {st === 'online' && L('온라인', 'Online')}
                {st === 'offline' && L('오프라인', 'Offline')}
                {st === 'failed' && L('실패', 'Failed')}
              </button>
            ))}
          </div>

          {/* Seat Grid <-> Table View Switch */}
          <div className={`flex items-center border rounded p-0.5 ${cardSurface}`}>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2 py-0.5 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                viewMode === 'grid' ? 'bg-blue-600 text-white' : subText
              }`}
            >
              <Grid className="w-3 h-3" />
              <span>{L('좌석 그리드', 'Seat Grid')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2 py-0.5 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                viewMode === 'table' ? 'bg-blue-600 text-white' : subText
              }`}
            >
              <List className="w-3 h-3" />
              <span>{L('상세 목록', 'Table')}</span>
            </button>
          </div>

          {viewMode === 'grid' && (
            <select
              value={gridCols}
              onChange={e => setGridCols(Number(e.target.value) as 5 | 8 | 10)}
              className={`border rounded px-1.5 py-1 text-[11px] font-mono tabular-nums cursor-pointer ${inputSurface}`}
              title={L('좌석 배치 열 수', 'Seat Map Columns')}
            >
              <option value={5}>5 {L('열', 'cols')}</option>
              <option value={8}>8 {L('열', 'cols')}</option>
              <option value={10}>10 {L('열', 'cols')}</option>
            </select>
          )}

          <label className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoPoll}
              onChange={e => setAutoPoll(e.target.checked)}
              className="rounded border-gray-500 text-emerald-600 focus:ring-0"
            />
            <span className={autoPoll ? (isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400 font-bold') : subText}>
              {L('15초 실폴링', '15s Live Poll')}
            </span>
          </label>
        </div>
      </div>

      {/* Main 2-Column Asymmetric Workspace: Left Host Matrix + Right Sticky Control Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* LEFT COLUMN (68%): Seat Matrix / Data Table + Batch Progress */}
        <div className="lg:col-span-8 space-y-2.5 min-w-0">
          <div className={`border rounded-lg p-2.5 ${panelSurface}`}>
            {filteredDevices.length === 0 ? (
              <div className={`text-center py-10 space-y-2.5 text-xs ${subText}`}>
                <div className="font-semibold">
                  {devices.length === 0
                    ? L(
                        '등록된 관리 대상 PC가 없습니다. 가짜 샘플 대신 실제 PC를 등록하거나 대역을 스캔하세요.',
                        'No registered target PCs yet. Add a real PC, import CSV, or scan your LAN.'
                      )
                    : L('검색·필터 조건에 맞는 PC가 없습니다.', 'No PCs match the current filter.')}
                </div>
                {devices.length === 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddHost(true)}
                      className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] cursor-pointer"
                    >
                      {L('+ PC 직접 등록', '+ Add Target PC')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRangeScanner(true)}
                      className="px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white font-bold text-[11px] cursor-pointer"
                    >
                      {L('IP 대역 실제 스캔', 'Scan IP Range')}
                    </button>
                    {localInterface && (
                      <button
                        type="button"
                        onClick={() =>
                          handleUpsertHost({
                            ip: localInterface.ip,
                            port: 9988,
                            seatNo: 'HOST',
                            hostname: localInterface.hostname,
                            mac: localInterface.mac,
                            group: 'Local',
                            isSelf: true,
                          })
                        }
                        className={`px-3 py-1.5 rounded border font-semibold text-[11px] cursor-pointer ${subtleBtn}`}
                      >
                        {L(`이 PC 추가 (${localInterface.ip})`, `Register This PC (${localInterface.ip})`)}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : viewMode === 'grid' ? (
              <div
                className="grid gap-1.5 max-h-[460px] overflow-y-auto pr-0.5 [scrollbar-width:thin]"
                style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
              >
                {filteredDevices.map(pc => {
                  const isSelected = selectedIps.includes(pc.ip);
                  const shortIp = `.${pc.ip.split('.').slice(-1)[0]}`;
                  const tileStyle = isSelected
                    ? isLight
                      ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500'
                      : 'bg-blue-950/60 border-blue-400 ring-1 ring-blue-400'
                    : pc.status === 'failed'
                    ? isLight
                      ? 'bg-red-50 border-red-400'
                      : 'bg-red-950/40 border-red-500/70'
                    : pc.status === 'online'
                    ? theme === 'beige'
                      ? 'bg-[#fdfaf4] border-emerald-600/50 hover:border-emerald-600'
                      : isLight
                      ? 'bg-white border-emerald-400/80 hover:border-emerald-500'
                      : 'bg-[#1b2130] border-emerald-500/40 hover:border-emerald-400'
                    : theme === 'beige'
                    ? 'bg-[#e7dcc9] border-[#c8bcaa] opacity-80'
                    : isLight
                    ? 'bg-slate-100 border-slate-300 opacity-80'
                    : 'bg-[#11151f] border-[#23293a] opacity-75';

                  return (
                    <button
                      key={pc.ip}
                      type="button"
                      onClick={() => toggleSelectIp(pc.ip)}
                      title={`${pc.seatNo} · ${pc.ip} · ${pc.hostname} · MAC: ${pc.mac || '-'} · ${pc.lastError || pc.lastAck || ''}`}
                      className={`text-left border rounded p-1.5 transition-colors cursor-pointer select-none flex flex-col justify-between gap-0.5 ${tileStyle}`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span className="font-mono tabular-nums font-bold text-[10px] truncate">{pc.seatNo}</span>
                        <span
                          className={`font-mono text-[9px] font-bold shrink-0 ${
                            pc.status === 'online'
                              ? isLight ? 'text-emerald-700' : 'text-emerald-400'
                              : pc.status === 'failed'
                              ? isLight ? 'text-red-700' : 'text-red-400'
                              : subText
                          }`}
                        >
                          {pc.status === 'online' ? 'ON' : pc.status === 'failed' ? 'ERR' : 'OFF'}
                        </span>
                      </div>
                      <div className={`font-mono tabular-nums text-[10px] font-semibold truncate ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                        {shortIp}
                      </div>
                      <div className={`text-[9px] font-mono tabular-nums truncate flex items-center gap-1 ${subText}`}>
                        {pc.timerRunning && pc.remainingSeconds ? (
                          <>
                            {pc.timerPaused ? <Pause className="w-2.5 h-2.5 text-amber-500 shrink-0" /> : <Clock className="w-2.5 h-2.5 shrink-0" />}
                            <span>{formatTimerShort(pc.remainingSeconds)}</span>
                            {pc.timerPaused && <span className="text-amber-500">II</span>}
                          </>
                        ) : (
                          <span>
                            {`R:${pc.rulesCount} · ${pc.latencyMs ? `${pc.latencyMs}ms` : '-'}${
                              pc.sessionConnected ? ' · S' : ''
                            }${pc.queuedCount && pc.queuedCount > 0 ? ` · Q${pc.queuedCount}` : ''}`}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="max-h-[460px] overflow-auto [scrollbar-width:thin]">
                <table className="w-full text-left border-collapse font-mono tabular-nums text-[11px]">
                  <thead className={`sticky top-0 z-10 border-b ${cardSurface}`}>
                    <tr>
                      <th className="py-2 px-2 w-7">
                        <Check className="w-3 h-3" />
                      </th>
                      <th className="py-2 px-2 cursor-pointer" onClick={() => { setSortBy('seatNo'); setSortDesc(s => !s); }}>
                        {L('좌석', 'Seat')}
                      </th>
                      <th className="py-2 px-2 cursor-pointer" onClick={() => { setSortBy('ip'); setSortDesc(s => !s); }}>
                        IP
                      </th>
                      <th className="py-2 px-2">{L('호스트명', 'Host')}</th>
                      <th className="py-2 px-2">MAC (WOL)</th>
                      <th className="py-2 px-2 cursor-pointer" onClick={() => { setSortBy('status'); setSortDesc(s => !s); }}>
                        {L('상태', 'Status')}
                      </th>
                      <th className="py-2 px-2">{L('타이머', 'Timer')}</th>
                      <th className="py-2 px-2 cursor-pointer" onClick={() => { setSortBy('rulesCount'); setSortDesc(s => !s); }}>
                        {L('규칙', 'Rules')}
                      </th>
                      <th className="py-2 px-2">{L('응답', 'ACK')}</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dividerBorder}`}>
                    {filteredDevices.map(pc => {
                      const isSelected = selectedIps.includes(pc.ip);
                      return (
                        <tr
                          key={pc.ip}
                          onClick={() => toggleSelectIp(pc.ip)}
                          className={`h-9 cursor-pointer transition-colors ${
                            isSelected
                              ? isLight
                                ? 'bg-blue-50 font-semibold'
                                : 'bg-blue-600/20 font-semibold'
                              : isLight
                              ? 'hover:bg-black/5'
                              : 'hover:bg-white/5'
                          }`}
                        >
                          <td className="py-1.5 px-2">
                            <input type="checkbox" checked={isSelected} onChange={() => {}} className="rounded cursor-pointer" />
                          </td>
                          <td className="py-1.5 px-2 font-bold">{pc.seatNo}</td>
                          <td className={`py-1.5 px-2 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>{pc.ip}</td>
                          <td className="py-1.5 px-2 font-sans">{pc.hostname}</td>
                          <td className={`py-1.5 px-2 ${subText}`}>{pc.mac || '-'}</td>
                          <td className="py-1.5 px-2 font-sans font-bold">
                            <span
                              className={`inline-flex items-center gap-1.5 ${
                                pc.status === 'online'
                                  ? isLight ? 'text-emerald-700' : 'text-emerald-400'
                                  : pc.status === 'failed'
                                  ? isLight ? 'text-red-700' : 'text-red-400'
                                  : subText
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  pc.status === 'online'
                                    ? 'bg-emerald-500'
                                    : pc.status === 'failed'
                                    ? 'bg-red-500'
                                    : 'bg-slate-400'
                                }`}
                              />
                              {pc.status === 'online'
                                ? L('온라인', 'Online')
                                : pc.status === 'failed'
                                ? L('실패', 'Failed')
                                : L('오프라인', 'Offline')}
                              {pc.sessionConnected && <span className={`text-[10px] font-mono ${subText}`}>· 세션</span>}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-amber-500">
                            {pc.timerRunning ? `${formatTimerShort(pc.remainingSeconds)}${pc.timerPaused ? ' II' : ''}` : '-'}
                          </td>
                          <td className="py-1.5 px-2">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleOpenRemoteRules(pc.ip);
                              }}
                              className="underline hover:opacity-80 cursor-pointer"
                              title={L('원격 스케줄 규칙 조회 및 편집', 'Inspect & Sync Rules')}
                            >
                              {pc.rulesCount}
                            </button>
                          </td>
                          <td className={`py-1.5 px-2 font-sans truncate max-w-[140px] ${pc.status === 'failed' ? 'text-red-500' : subText}`}>
                            {pc.queuedCount && pc.queuedCount > 0
                              ? `${L('대기', 'Q')}${pc.queuedCount} · ${pc.lastError || pc.lastAck || '-'}`
                              : pc.lastError || pc.lastAck || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Batch Progress Bar & Retry Failed / Clear Roster */}
          <div className={`border rounded-lg p-2.5 space-y-1.5 ${panelSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono tabular-nums text-[11px] font-bold">
                {batchProgress.total > 0
                  ? `${batchProgress.label}: ${batchProgress.done}/${batchProgress.total} · OK ${batchProgress.ok} · Fail ${batchProgress.fail}`
                  : L(`대기 중 · 선택 ${selectedIps.length}대 준비됨`, `Idle · ${selectedIps.length} target(s) armed`)}
              </div>
              <div className="flex items-center gap-1.5">
                {failedIps.length > 0 && lastBatchAction && (
                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={() => runBatchOnTargets(`Retry ${lastBatchAction.label}`, failedIps, lastBatchAction)}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{L(`실패 PC 재시도 (${failedIps.length})`, `Retry Failed (${failedIps.length})`)}</span>
                  </button>
                )}
                {devices.length > 0 && (
                  <button
                    type="button"
                    disabled={batchRunning}
                    onClick={handleClearRoster}
                    className={`px-2 py-1 border rounded text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
                  >
                    {L('목록 초기화', 'Clear Roster')}
                  </button>
                )}
              </div>
            </div>
            <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-black/10' : 'bg-white/10'}`}>
              <div
                className={`h-full transition-all duration-200 ${batchProgress.fail > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                style={{
                  width: batchProgress.total > 0 ? `${Math.round((batchProgress.done / batchProgress.total) * 100)}%` : '0%',
                }}
              />
            </div>
          </div>
        </div>

        {/* RIGHT STICKY COMMAND RAIL (32%): Selection, WOL, Parallel Actions, Profile Push, ACK Console */}
        <div className="lg:col-span-4 lg:sticky lg:top-3 space-y-2.5 min-w-0">
          {/* Card 1: Target Selection & Poll/WOL */}
          <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
            <div className="flex items-center justify-between font-bold">
              <span>{L('대상 선택 및 기상 (WOL)', 'Target Selection & Wake')}</span>
              <span className={`font-mono tabular-nums text-[11px] ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                {L(`${selectedIps.length}대 선택`, `${selectedIps.length} armed`)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedIps(filteredDevices.map(d => d.ip));
                  onPlaySound?.('buttonClick');
                }}
                className={`px-2 py-1 border rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              >
                <CheckSquare className="w-3 h-3 text-blue-500" />
                <span>{L('표시 전체', 'All Visible')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedIps([]);
                  onPlaySound?.('buttonClick');
                }}
                className={`px-2 py-1 border rounded text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              >
                <Square className="w-3 h-3" />
                <span>{L('해제', 'Clear')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedIps(filteredDevices.filter(d => d.status === 'online').map(d => d.ip))}
                className={`px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                  isLight ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100' : 'bg-emerald-600/20 border-emerald-500/40 text-emerald-400 hover:bg-emerald-600/30'
                }`}
              >
                {L('온라인만', 'Online Only')}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIps(filteredDevices.filter(d => d.status === 'offline').map(d => d.ip))}
                className={`px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                  isLight ? 'bg-indigo-50 border-indigo-300 text-indigo-700 hover:bg-indigo-100' : 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300 hover:bg-indigo-600/30'
                }`}
              >
                {L('오프라인 (WOL)', 'Offline (WOL)')}
              </button>
              {failedIps.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIps(failedIps)}
                  className={`px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                    isLight ? 'bg-red-50 border-red-300 text-red-700' : 'bg-red-600/20 border-red-500/40 text-red-400'
                  }`}
                >
                  {L(`실패만 (${failedIps.length})`, `Failed (${failedIps.length})`)}
                </button>
              )}
            </div>

            <div className={`flex flex-wrap items-center gap-1.5 pt-2 border-t ${dividerBorder}`}>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => runBatchOnTargets('Poll Status', filteredDevices.map(d => d.ip), { kind: 'poll' })}
                className="flex-1 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${batchRunning ? 'animate-spin' : ''}`} />
                <span>{L('상태 일괄 폴링', 'Poll All')}</span>
              </button>

              <select
                value={wolStepMs}
                onChange={e => setWolStepMs(Number(e.target.value))}
                className={`border rounded px-1.5 py-1.5 text-[10.5px] font-mono tabular-nums cursor-pointer ${inputSurface}`}
                title={L('순차 WOL 간격(돌입전류 방지)', 'Staggered WOL step delay')}
              >
                <option value={100}>100ms</option>
                <option value={250}>250ms</option>
                <option value={500}>500ms</option>
                <option value={1000}>1000ms</option>
              </select>

              <button
                type="button"
                disabled={batchRunning}
                onClick={runStaggeredWol}
                className="flex-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Zap className="w-3 h-3" />
                <span>{L('순차 WOL 기상', 'Staggered WOL')}</span>
              </button>
            </div>
          </div>

          {/* Card 2: Immediate Remote Power Actions */}
          <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
            <div className="flex items-center justify-between font-bold">
              <span>{L(`즉시 병렬 전원 제어 (${selectedIps.length}대)`, `Immediate Parallel Actions (${selectedIps.length})`)}</span>
              <span className={`font-mono text-[10px] font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>TCP 9988</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => runBatchOnTargets(L('즉시 종료', 'Shutdown'), selectedIps, { kind: 'power', cmd: 'shutdown' })}
                className="py-1.5 px-2 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Power className="w-3 h-3 shrink-0" />
                <span>{L('종료', 'Shutdown')}</span>
              </button>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => runBatchOnTargets(L('즉시 재시작', 'Reboot'), selectedIps, { kind: 'power', cmd: 'reboot' })}
                className="py-1.5 px-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCw className="w-3 h-3 shrink-0" />
                <span>{L('재시작', 'Reboot')}</span>
              </button>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => runBatchOnTargets(L('절전', 'Sleep'), selectedIps, { kind: 'power', cmd: 'sleep' })}
                className="py-1.5 px-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Moon className="w-3 h-3 shrink-0" />
                <span>{L('절전', 'Sleep')}</span>
              </button>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => runBatchOnTargets(L('화면끔', 'ScreenOff'), selectedIps, { kind: 'power', cmd: 'screenoff' })}
                className="py-1.5 px-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Monitor className="w-3 h-3 shrink-0" />
                <span>{L('화면끔', 'Screen')}</span>
              </button>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => runBatchOnTargets(L('비상 알람', 'Alarm'), selectedIps, { kind: 'power', cmd: 'alarm' })}
                className="col-span-2 py-1.5 px-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-3 h-3 shrink-0" />
                <span>{L('비상 알람 송출', 'Send Alarm')}</span>
              </button>
            </div>
            {/* Real-Time Timer Remote Control Row */}
            <div className={`grid grid-cols-3 gap-1.5 pt-1.5 border-t ${dividerBorder}`}>
              <button
                type="button"
                disabled={selectedIps.length === 0}
                onClick={() => handleRemoteTimerControl('pause')}
                className={`py-1 px-2 border rounded font-semibold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
              >
                <Pause className="w-3 h-3 text-amber-500 shrink-0" />
                <span>{L('타이머 정지', 'Pause Timer')}</span>
              </button>
              <button
                type="button"
                disabled={selectedIps.length === 0}
                onClick={() => handleRemoteTimerControl('resume')}
                className={`py-1 px-2 border rounded font-semibold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
              >
                <Play className="w-3 h-3 text-emerald-500 shrink-0" />
                <span>{L('타이머 재개', 'Resume Timer')}</span>
              </button>
              <button
                type="button"
                disabled={selectedIps.length === 0}
                onClick={() => handleRemoteTimerControl('cancel')}
                className={`py-1 px-2 border rounded font-semibold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
              >
                <Square className="w-3 h-3 text-red-500 shrink-0" />
                <span>{L('타이머 취소', 'Cancel Timer')}</span>
              </button>
            </div>
          </div>

          {/* Card 3: Class-Period / Schedule Profile Bundle Push */}
          <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
            <div className="flex items-center justify-between font-bold gap-2">
              <span className="flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-teal-500" />
                <span>{L('일과별 스케줄 프로필 배포', 'Schedule Profile Push')}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {selectedIps.length >= 1 && (
                  <button
                    type="button"
                    onClick={() => handleOpenRemoteRules(selectedIps[0])}
                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${subtleBtn}`}
                  >
                    {L('규칙 조회/편집', 'Inspect Rules')}
                  </button>
                )}
                <span className={`text-[10px] font-mono tabular-nums ${subText}`}>{activeProfile.rulesCount} rules</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={selectedProfileId}
                onChange={e => setSelectedProfileId(e.target.value)}
                className={`flex-1 min-w-0 border rounded px-2 py-1.5 text-[11px] font-semibold cursor-pointer ${inputSurface}`}
              >
                {LAB_SCHEDULE_PROFILES.map(p => (
                  <option key={p.id} value={p.id}>
                    {isEn ? p.nameEn : p.nameKo}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => {
                  const daysCsv = activeProfile.id === 'weekend-maint' ? '0' : '1,2,3,4,5';
                  runBatchOnTargets(
                    isEn ? `Profile (${activeProfile.rulesCount}R)` : `프로필 (${activeProfile.rulesCount}종)`,
                    selectedIps,
                    {
                      kind: 'profile',
                      cmd: activeProfile.summaryRules[0]?.mode || 'shutdown',
                      rulesAdded: activeProfile.rulesCount,
                      profileRules: activeProfile.summaryRules.map(r => ({
                        name: isEn ? r.labelEn : r.labelKo,
                        cmd: r.mode,
                        time: r.time,
                        days_csv: daysCsv,
                      })),
                    }
                  );
                }}
                className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-3 h-3" />
                <span>{L('일괄 배포', 'Deploy')}</span>
              </button>
            </div>
            <div className={`text-[10.5px] leading-snug ${subText}`}>
              {activeProfile.summaryRules.map(r => `${r.time} ${isEn ? r.labelEn : r.labelKo}`).join(' · ')}
            </div>
          </div>

          {/* Card 4: Live Remote Execution Console */}
          <div className={`border rounded-lg p-2.5 font-mono tabular-nums text-[10px] space-y-1.5 ${cardSurface}`}>
            <div className={`font-sans font-bold text-[11px] flex items-center justify-between pb-1.5 border-b ${dividerBorder} ${subText}`}>
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-emerald-500" />
                <span>{L('TCP 9988 ACK 실시간 콘솔', 'TCP 9988 ACK Console')}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  if (onClearConsoleLogs) {
                    onClearConsoleLogs();
                  } else {
                    setInternalConsoleLogs([]);
                  }
                }}
                className="hover:underline cursor-pointer"
              >
                {L('비우기', 'Clear')}
              </button>
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1 [scrollbar-width:thin]">
              {consoleLogs.length === 0 ? (
                <div className={subText}>{L('--- 콘솔 로그 없음 ---', '--- Console empty ---')}</div>
              ) : (
                consoleLogs.map((l, idx) => (
                  <div key={idx} className={`truncate ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                    {l}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LabNetworkFleetPanel;
