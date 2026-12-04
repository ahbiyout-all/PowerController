import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckSquare,
  Clock,
  Cpu,
  Crown,
  Download,
  FileSpreadsheet,
  Globe,
  Grid,
  KeyRound,
  List,
  Moon,
  Monitor,
  Pause,
  Power,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  SlidersHorizontal,
  Square,
  Terminal,
  Upload,
  Zap,
} from 'lucide-react';
import {
  HostControlBridge,
  LabDevice,
  LabDeviceStatus,
  LabScheduleProfile,
  LicenseInfo,
  ThemeType,
} from '../types';
import { AppLang } from '../utils/i18n';
import { enforceSeatQuota } from '../utils/licenseV3';
import { buildEnvelopeV3 } from '../utils/protocolV3';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';

export const LAB_SCHEDULE_PROFILES: LabScheduleProfile[] = [
  {
    id: 'standard-day',
    nameKo: '1. 정규 컴퓨터실 일과 (08:50 알람 + 12:30 재부팅 + 17:30 종료)',
    nameEn: '1. Standard Lab Day (08:50 Bell + 12:30 Reboot + 17:30 Shutdown)',
    descKo: '평일 수업 준비 알람, 점심 리프레시 재부팅, 방과후 일괄 종료 3종 규칙 일괄 배포',
    descEn: 'Deploys 3 weekday rules: 08:50 bell, 12:30 lunch reboot, and 17:30 shutdown.',
    rulesCount: 3,
    summaryRules: [
      { labelKo: '1교시 수업 준비 알람', labelEn: '1st Period Prep Bell', time: '08:50', mode: 'alarm' },
      { labelKo: '점심시간 랩실 리프레시 재부팅', labelEn: 'Lunch Lab Reboot', time: '12:30', mode: 'reboot' },
      { labelKo: '방과후 컴퓨터실 일괄 종료', labelEn: 'EOD Lab Shutdown', time: '17:30', mode: 'shutdown' },
    ],
  },
  {
    id: 'after-hours-eco',
    nameKo: '2. 야간·방과후 절전 & 안전 종료 (18:00 절전 + 21:30 최종 종료)',
    nameEn: '2. After-Hours Eco Policy (18:00 Sleep + 21:30 Final Shutdown)',
    descKo: '방과후 미사용 좌석 자동 절전 후 야간 보안 소등 최종 종료 규칙 배포',
    descEn: 'Enters Sleep on idle after 18:00 and enforces hard shutdown at 21:30.',
    rulesCount: 2,
    summaryRules: [
      { labelKo: '방과후 미사용 PC 절전', labelEn: 'After-School Idle Sleep', time: '18:00', mode: 'sleep' },
      { labelKo: '야간 컴퓨터실 최종 종료', labelEn: 'Night Final Shutdown', time: '21:30', mode: 'shutdown' },
    ],
  },
  {
    id: 'exam-focus',
    nameKo: '3. 실기시험·수업 집중 통제 (11:45 알람 + 11:50 화면 끄기/잠금)',
    nameEn: '3. Exam / Class Focus Control (11:45 Alert + 11:50 Lock/Screen Off)',
    descKo: '시험 종료 5분 전 예고 알람 후 일괄 화면 소등 및 워크스테이션 잠금',
    descEn: 'Triggers 5-min warning bell then locks screens across all seats.',
    rulesCount: 2,
    summaryRules: [
      { labelKo: '시험 종료 5분 전 알림', labelEn: 'Exam 5m Warning', time: '11:45', mode: 'alarm' },
      { labelKo: '시험 종료 화면 잠금', labelEn: 'Exam End Screen Off', time: '11:50', mode: 'screenoff' },
    ],
  },
  {
    id: 'weekend-maint',
    nameKo: '4. 주말 대청소 & 임시파일 초기화 (일 04:00 리셋 + 04:30 종료)',
    nameEn: '4. Weekend Clean Reset (Sun 04:00 Reboot + 04:30 Off)',
    descKo: '일요일 새벽 %TEMP% 정리 재부팅 후 월요일 수업 전까지 안전 종료 대기',
    descEn: 'Sunday 04:00 clean-temp reboot followed by 04:30 safe shutdown.',
    rulesCount: 2,
    summaryRules: [
      { labelKo: '주말 임시파일 정리 리셋', labelEn: 'Weekend Temp Clean Reboot', time: '04:00', mode: 'reboot' },
      { labelKo: '점검 완료 후 안전 종료', labelEn: 'Post-Maint Safe Off', time: '04:30', mode: 'shutdown' },
    ],
  },
];

export function generate50LabPreset(subnetPrefix = '192.168.10.', startLastOctet = 101, cols = 10): LabDevice[] {
  const devices: LabDevice[] = [];
  for (let i = 0; i < 50; i++) {
    const idx = i + 1;
    const seatNo = `LAB-${String(idx).padStart(2, '0')}`;
    const last = startLastOctet + i;
    const ip = `${subnetPrefix}${last}`;
    const row = Math.floor(i / cols) + 1;
    const col = (i % cols) + 1;
    const group = idx <= 25 ? 'Lab-Room-A (1~25)' : 'Lab-Room-B (26~50)';
    // Seed realistic lab conditions: 42 online, 6 offline (for WOL testing), 2 with active countdowns
    const isOffline = idx === 12 || idx === 24 || idx === 31 || idx === 39 || idx === 47 || idx === 50;
    const hasTimer = idx === 3 || idx === 18 || idx === 41;
    const macHex = idx.toString(16).toUpperCase().padStart(2, '0');

    devices.push({
      ip,
      seatNo,
      hostname: `LAB1-PC${String(idx).padStart(2, '0')}`,
      mac: `00:E0:4C:10:A0:${macHex}`,
      group,
      row,
      col,
      memo: `Row ${row} Seat ${col}`,
      isSelf: idx === 1,
      status: isOffline ? 'offline' : 'online',
      latencyMs: isOffline ? undefined : 2 + (idx % 9),
      rulesCount: isOffline ? 0 : (idx % 3) + 1,
      timerRunning: hasTimer,
      remainingSeconds: hasTimer ? 640 + idx * 15 : 0,
      activeMode: hasTimer ? 'shutdown' : undefined,
      lastAck: isOffline ? 'Offline' : 'Ready',
    });
  }
  return devices;
}

export function createInitial5Devices(): LabDevice[] {
  return [
    {
      ip: '192.168.0.10',
      seatNo: '01',
      hostname: 'MY-ADMIN-PC',
      mac: '00:1A:2B:3C:4D:01',
      group: 'Default',
      row: 1,
      col: 1,
      isSelf: true,
      status: 'online',
      latencyMs: 1,
      rulesCount: 2,
      timerRunning: true,
      remainingSeconds: 1520,
      activeMode: 'shutdown',
      lastAck: '1ms',
    },
    {
      ip: '192.168.0.15',
      seatNo: '02',
      hostname: 'DEV-PC-01',
      mac: '00:1A:2B:3C:4D:02',
      group: 'Default',
      row: 1,
      col: 2,
      status: 'online',
      latencyMs: 3,
      rulesCount: 1,
      lastAck: '3ms',
    },
    {
      ip: '192.168.0.22',
      seatNo: '03',
      hostname: 'DESIGN-PC-02',
      mac: '00:1A:2B:3C:4D:03',
      group: 'Default',
      row: 1,
      col: 3,
      status: 'online',
      latencyMs: 4,
      rulesCount: 2,
      lastAck: '4ms',
    },
    {
      ip: '192.168.0.35',
      seatNo: '04',
      hostname: 'LAB-SERVER-A',
      mac: '00:1A:2B:3C:4D:04',
      group: 'Default',
      row: 1,
      col: 4,
      status: 'offline',
      rulesCount: 0,
      lastAck: 'Offline',
    },
    {
      ip: '192.168.0.48',
      seatNo: '05',
      hostname: 'TEST-BENCH-09',
      mac: '00:1A:2B:3C:4D:05',
      group: 'Default',
      row: 1,
      col: 5,
      status: 'online',
      latencyMs: 5,
      rulesCount: 1,
      lastAck: '5ms',
    },
  ];
}

function ipToInt(ip: string): number {
  const parts = ip.trim().split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`Invalid IPv4: ${ip}`);
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function intToIp(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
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

function isValidIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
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
    const ip = rowObj['ip'] || rowObj['ip_address'] || rowObj['host_ip'];
    if (!ip || !isValidIpv4(ip)) continue;
    const seatNo = rowObj['seat_no'] || rowObj['seat'] || String(i).padStart(2, '0');
    const mac = (rowObj['mac'] || rowObj['mac_address'] || '').toUpperCase();
    const hostname = rowObj['hostname'] || rowObj['host'] || rowObj['pc_name'] || `LAB-${seatNo}`;
    const group = rowObj['group'] || 'Default';
    const rowNum = parseInt(rowObj['row'] || '0', 10) || Math.floor((devices.length) / 10) + 1;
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
      status: i % 9 === 0 ? 'offline' : 'online',
      latencyMs: i % 9 === 0 ? undefined : 2 + (i % 7),
      rulesCount: 1,
      lastAck: i % 9 === 0 ? 'Offline' : 'Imported',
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
  return h > 0 ? `${h}:${String(mm).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(mm).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
  hostControl?: HostControlBridge;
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
  masterKey = '',
  hostControl,
  onOpenDeviceController,
  onOpenMainController,
  licenseInfo,
  senderHwid = 'PC30-HOST-0001',
  onOpenCommercialLicense,
  onToast,
  onPlaySound,
  onTargetIpsSync,
  authToolbarAction,
  authDrawerContent,
}) => {
  const isEn = lang === 'en';
  const L = (ko: string, en: string) => (isEn ? en : ko);
  const isLight = theme === 'white' || theme === 'beige';

  const [internalDevices, setInternalDevices] = useState<LabDevice[]>(() => generate50LabPreset('192.168.10.', 101, 10));
  const [internalSelectedIps, setInternalSelectedIps] = useState<string[]>(['192.168.10.101', '192.168.10.102', '192.168.10.103']);

  const devices = controlledDevices ?? internalDevices;
  const setDevices = onDevicesChange ?? setInternalDevices;
  const selectedIps = controlledSelectedIps ?? internalSelectedIps;
  const setSelectedIps = onSelectedIpsChange ?? setInternalSelectedIps;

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
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0, ok: 0, fail: 0, label: '' });
  const [lastBatchAction, setLastBatchAction] = useState<{ label: string; kind: 'power' | 'profile' | 'poll' | 'clear'; cmd?: string } | null>(null);

  // IP Range Scanner Panel
  const [showRangeScanner, setShowRangeScanner] = useState(false);
  const [rangeStartIp, setRangeStartIp] = useState('192.168.10.101');
  const [rangeEndIp, setRangeEndIp] = useState('192.168.10.150');
  const [rangeSeatPrefix, setRangeSeatPrefix] = useState('LAB-');
  const [rangeGroup, setRangeGroup] = useState('Lab-Room-A (1~50)');

  // Table Sorting
  const [sortBy, setSortBy] = useState<'seatNo' | 'ip' | 'status' | 'rulesCount'>('seatNo');
  const [sortDesc, setSortDesc] = useState(false);

  // Live Console Logs (uses lifted logs when provided)
  const [internalConsoleLogs, setInternalConsoleLogs] = useState<string[]>(() => [
    isEn
      ? `[${new Date().toLocaleTimeString('en-US')}] Lab Control Tower ready (50-PC seat map · Parallel worker · Staggered WOL).`
      : `[${new Date().toLocaleTimeString('ko-KR')}] 50대 컴퓨터실 통합 관제 타워 준비 완료 (병렬 전송 · 좌석 그리드 · 순차 WOL 지원).`,
  ]);
  const consoleLogs = controlledConsoleLogs ?? internalConsoleLogs;

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tick local countdowns + periodic 15s heartbeat poll
  useEffect(() => {
    let secCount = 0;
    const id = setInterval(() => {
      secCount += 1;
      setDevices(prev => {
        let changed = false;
        const next = prev.map(d => {
          // Host PC (isSelf) timer is synchronized directly from Main Controller
          if (!d.isSelf && d.timerRunning && !d.timerPaused && d.remainingSeconds && d.remainingSeconds > 0) {
            changed = true;
            const nextRem = d.remainingSeconds - 1;
            return { ...d, remainingSeconds: nextRem, timerRunning: nextRem > 0 };
          }
          return d;
        });
        if (autoPoll && secCount % 15 === 0) {
          return next.map(d =>
            d.status === 'online'
              ? { ...d, latencyMs: Math.max(1, (d.latencyMs || 4) + ((secCount % 3) - 1)), lastAck: new Date().toLocaleTimeString([], { hour12: false }) }
              : d
          );
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [autoPoll, setDevices]);

  // Keep parent Target IP input synchronized if callback provided
  useEffect(() => {
    if (onTargetIpsSync) {
      onTargetIpsSync(selectedIps.join(', '));
    }
  }, [selectedIps, onTargetIpsSync]);

  const appendLog = (line: string) => {
    if (onAppendConsoleLog) {
      onAppendConsoleLog(line);
      return;
    }
    const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR', { hour12: false });
    setInternalConsoleLogs(prev => [`[${ts}] ${line}`, ...prev.slice(0, 49)]);
  };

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
  // Parallel Batch Coordinator (Simulated TCP 9988 + Live Progress Bar)
  // -----------------------------------------------------------------------
  const runBatchOnTargets = async (
    label: string,
    targetList: string[],
    opts: { kind: 'power' | 'profile' | 'poll' | 'clear'; cmd?: string; rulesAdded?: number; isRetry?: boolean }
  ) => {
    if (batchRunning) return;
    if (targetList.length === 0) {
      onToast?.(L('제어할 PC를 최소 1대 이상 선택해주세요.', 'Select at least one target PC first.'), 'error');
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
        onToast?.(
          L(
            `${licenseInfo.tier} 라이선스 한도(${quota.maxSeats}대)를 초과했습니다. Pro 50석 또는 Enterprise 키를 활성화하세요.`,
            `Exceeded ${licenseInfo.tier} seat limit (${quota.maxSeats}). Activate Pro or Enterprise license.`
          ),
          'error'
        );
        onOpenCommercialLicense?.();
        return;
      }
    }

    onPlaySound?.(opts.cmd === 'alarm' ? 'timerAlarm' : 'actionSuccess');
    setBatchRunning(true);
    setLastBatchAction({ label, kind: opts.kind, cmd: opts.cmd });
    setBatchProgress({ done: 0, total: targetList.length, ok: 0, fail: 0, label });

    const effectiveSecret = authToken || 'CisnetMasterToken2026';

    // When running inside native C++20 WebView2 PowerNetworkScheduler.exe, dispatch real WinSock2 TCP v3.0 batch
    if (isCppWebView2Runtime()) {
      const targetsCsv = targetList.map(ip => `${ip}:9988`).join(',');
      const nativeResp = await invokeCppHostRpc<{
        id: string;
        ok: boolean;
        quota_allowed?: boolean;
        quota_reason?: string;
        succeeded?: number;
        failed?: number;
        results_csv?: string;
      }>('dispatch_fleet_batch', {
        targets_csv: targetsCsv,
        cmd: opts.cmd || 'alarm',
        kind: opts.kind,
        rule_name: label,
      }, 6000);

      if (nativeResp) {
        const resultMap = new Map<string, boolean>();
        if (nativeResp.results_csv) {
          nativeResp.results_csv.split(',').forEach(entry => {
            const [ip, state] = entry.split('=');
            if (ip) resultMap.set(ip.trim(), state?.trim() === 'OK');
          });
        }
        const nativeFailed: string[] = [];
        let nOk = 0;
        let nFail = 0;
        setDevices(prev =>
          prev.map(d => {
            if (!resultMap.has(d.ip)) return d;
            const passed = Boolean(resultMap.get(d.ip));
            if (passed) {
              nOk += 1;
              return { ...d, status: 'online', lastError: undefined, lastAck: `${label} (C++ v3.0 OK)` };
            }
            nFail += 1;
            nativeFailed.push(d.ip);
            return { ...d, status: 'failed', lastError: 'TCP 9988 NACK/Timeout', lastAck: 'ERR' };
          })
        );
        const totalOk = typeof nativeResp.succeeded === 'number' ? nativeResp.succeeded : nOk;
        const totalFail = typeof nativeResp.failed === 'number' ? nativeResp.failed : nFail;
        setFailedIps(nativeFailed);
        setBatchProgress({ done: targetList.length, total: targetList.length, ok: totalOk, fail: totalFail, label });
        setBatchRunning(false);
        appendLog(
          L(
            `[${label}] C++20 네이티브 TCP v3.0 완료 — 성공 ${totalOk}대 | 실패 ${totalFail}대`,
            `[${label}] Native C++20 TCP v3.0 completed — ${totalOk} OK · ${totalFail} Failed`
          )
        );
        onToast?.(
          totalFail > 0
            ? L(`${label}: 성공 ${totalOk}대 / 실패 ${totalFail}대`, `${label}: ${totalOk} OK, ${totalFail} failed`)
            : L(`${label}: ${totalOk}대 C++ v3.0 전송 완료`, `${label}: Dispatched to ${totalOk} PCs`),
          totalFail > 0 ? 'info' : 'success'
        );
        return;
      }
    }

    const chunkSize = 10; // Browser simulator bounded wave fallback
    let done = 0;
    let ok = 0;
    let fail = 0;
    const newFailed: string[] = [];

    for (let i = 0; i < targetList.length; i += chunkSize) {
      const wave = targetList.slice(i, i + chunkSize);
      await new Promise(res => setTimeout(res, 110));

      const waveSucceeded: string[] = [];
      const waveFailed: Record<string, string> = {};

      wave.forEach(ip => {
        const dev = devices.find(d => d.ip === ip);
        if (dev?.isSelf && hostControl) {
          if (dev.status === 'offline' && opts.kind !== 'poll') {
            fail += 1;
            waveFailed[ip] = L('TCP 9988 무응답 (오프라인)', 'TCP 9988 timeout (offline)');
            newFailed.push(ip);
            done += 1;
            return;
          }
          const envelope = buildEnvelopeV3(
            JSON.stringify({ kind: opts.kind, cmd: opts.cmd || 'poll', rulesAdded: opts.rulesAdded || 0 }),
            effectiveSecret,
            senderHwid,
            ip
          );
          const res = hostControl.onExecuteHostCommand({
            kind: opts.kind,
            cmd: opts.cmd,
            authToken,
            masterKey,
            rulesAdded: opts.rulesAdded,
            envelope,
          });
          done += 1;
          if (!res.ok) {
            fail += 1;
            waveFailed[ip] = res.message;
            newFailed.push(ip);
          } else {
            ok += 1;
            waveSucceeded.push(ip);
          }
          return;
        }

        // On initial dispatch, offline hosts fail TCP reachability; on Retry Failed, non-host failed seats can recover if woken
        const shouldFail = !opts.isRetry ? dev?.status === 'offline' : dev?.status === 'offline';
        done += 1;
        if (shouldFail) {
          fail += 1;
          waveFailed[ip] = L('TCP 9988 무응답 (오프라인)', 'TCP 9988 timeout (offline)');
          newFailed.push(ip);
        } else {
          ok += 1;
          waveSucceeded.push(ip);
        }
      });

      setDevices(prev =>
        prev.map(d => {
          if (waveFailed[d.ip]) {
            return {
              ...d,
              status: 'failed',
              lastError: waveFailed[d.ip],
              lastAck: 'ERR',
            };
          }
          if (waveSucceeded.includes(d.ip)) {
            const nextRules =
              opts.kind === 'profile'
                ? opts.rulesAdded || 3
                : opts.kind === 'clear'
                ? 0
                : d.rulesCount;
            const powersOff = opts.kind === 'power' && (opts.cmd === 'shutdown' || opts.cmd === 'sleep');
            return {
              ...d,
              status: powersOff ? 'offline' : 'online',
              rulesCount: nextRules,
              latencyMs: powersOff ? undefined : d.latencyMs || 3,
              lastError: undefined,
              lastAck: `${label} OK`,
              ...(powersOff ? { timerRunning: false, remainingSeconds: 0, activeMode: opts.cmd } : {}),
            };
          }
          return d;
        })
      );

      setBatchProgress({ done, total: targetList.length, ok, fail, label });
    }

    setFailedIps(newFailed);
    setBatchRunning(false);
    appendLog(
      L(
        `[${label}] 병렬 완료 — 대상 ${targetList.length}대 | 성공 ${ok}대 | 실패 ${fail}대`,
        `[${label}] Batch finished — ${targetList.length} targets · ${ok} OK · ${fail} Failed`
      )
    );
    onToast?.(
      fail > 0
        ? L(
            `${label}: 성공 ${ok}대 / 실패 ${fail}대 ("실패 PC 재시도" 버튼으로 재전송 가능)`,
            `${label}: ${ok} succeeded, ${fail} failed (use Retry Failed).`
          )
        : L(`${label}: ${ok}대 PC에 병렬 전송 완료`, `${label}: Dispatched to ${ok} PC(s)`),
      fail > 0 ? 'info' : 'success'
    );
  };

  // Staggered Wake-on-LAN Execution
  const runStaggeredWol = async () => {
    if (batchRunning) return;
    const offlineSelected = selectedIps.filter(ip => {
      const d = devices.find(x => x.ip === ip);
      return d && d.mac && d.status !== 'online';
    });
    const fallbackTargets =
      offlineSelected.length > 0
        ? offlineSelected
        : filteredDevices.filter(d => d.status !== 'online' && d.mac).map(d => d.ip);

    if (fallbackTargets.length === 0) {
      onToast?.(L('깨울 오프라인/WOL 대상 PC가 없습니다.', 'No offline WOL targets selected.'), 'info');
      return;
    }

    if (licenseInfo) {
      const quota = enforceSeatQuota(licenseInfo, fallbackTargets.length);
      if (!quota.allowed) {
        onToast?.(
          L(
            `${licenseInfo.tier} 라이선스 한도(${quota.maxSeats}대)를 초과했습니다. Pro/Enterprise 인증이 필요합니다.`,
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
    const label = `Staggered WOL (${wolStepMs}ms)`;
    setBatchProgress({ done: 0, total: fallbackTargets.length, ok: 0, fail: 0, label });

    const stepDelay = Math.min(250, Math.max(40, Math.round(wolStepMs / 3)));
    if (isCppWebView2Runtime()) {
      const macsCsv = fallbackTargets
        .map(ip => devices.find(d => d.ip === ip)?.mac || '')
        .filter(Boolean)
        .join(',');
      if (macsCsv) {
        await invokeCppHostRpc('dispatch_wol_batch', {
          macs_csv: macsCsv,
          step_ms: wolStepMs,
        }, Math.max(4000, fallbackTargets.length * wolStepMs + 2000));
      }
    }

    for (let i = 0; i < fallbackTargets.length; i++) {
      const ip = fallbackTargets[i];
      await new Promise(res => setTimeout(res, stepDelay));
      setDevices(prev =>
        prev.map(d =>
          d.ip === ip
            ? { ...d, status: 'online', latencyMs: 6, lastError: undefined, lastAck: `WOL (${wolStepMs}ms)` }
            : d
        )
      );
      setBatchProgress({ done: i + 1, total: fallbackTargets.length, ok: i + 1, fail: 0, label });
    }

    setFailedIps(prev => prev.filter(ip => !fallbackTargets.includes(ip)));
    setBatchRunning(false);
    appendLog(
      L(
        `순차 WOL 기상 완료: ${fallbackTargets.length}대 (${wolStepMs}ms 간격)`,
        `Staggered WOL completed: ${fallbackTargets.length} PC(s) at ${wolStepMs}ms step.`
      )
    );
    onToast?.(
      L(
        `${fallbackTargets.length}대 PC에 ${wolStepMs}ms 간격 순차 WOL 패킷 전송 완료`,
        `Dispatched staggered WOL (${wolStepMs}ms step) to ${fallbackTargets.length} PCs.`
      ),
      'success'
    );
  };

  // IP Range Scan Execution
  const handleRunRangeScan = () => {
    try {
      const startNum = ipToInt(rangeStartIp);
      const endNum = ipToInt(rangeEndIp);
      if (endNum < startNum) throw new Error(L('종료 IP가 시작 IP보다 작습니다.', 'End IP must be >= Start IP.'));
      const count = endNum - startNum + 1;
      if (count > 254) throw new Error(L('최대 254대까지만 일괄 스캔할 수 있습니다.', 'Maximum 254 hosts per scan.'));

      const scanned: LabDevice[] = [];
      for (let i = 0; i < count; i++) {
        const idx = i + 1;
        const ip = intToIp(startNum + i);
        const seatNo = `${rangeSeatPrefix}${String(idx).padStart(2, '0')}`;
        const isOff = idx % 11 === 0;
        scanned.push({
          ip,
          seatNo,
          hostname: `LAB-PC${String(idx).padStart(2, '0')}`,
          mac: `00:E0:4C:20:01:${idx.toString(16).toUpperCase().padStart(2, '0')}`,
          group: rangeGroup || 'Lab-Room-A',
          row: Math.floor(i / gridCols) + 1,
          col: (i % gridCols) + 1,
          memo: 'Range Scan',
          status: isOff ? 'offline' : 'online',
          latencyMs: isOff ? undefined : 2 + (idx % 6),
          rulesCount: isOff ? 0 : 1,
          lastAck: isOff ? 'Offline' : 'Scanned',
        });
      }
      setDevices(scanned);
      setSelectedIps(scanned.map(d => d.ip));
      setFailedIps([]);
      setGroupFilter('ALL');
      setShowRangeScanner(false);
      onPlaySound?.('actionSuccess');
      appendLog(L(`IP 대역 스캔 완료: ${rangeStartIp}~${rangeEndIp} (${scanned.length}대 좌석 매핑)`, `Scanned ${scanned.length} seats (${rangeStartIp}–${rangeEndIp}).`));
      onToast?.(L(`${scanned.length}대 좌석 대역 등록 완료`, `Registered ${scanned.length} lab seats.`), 'success');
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
    a.download = 'powercontroller_lab_roster_50.csv';
    a.click();
    URL.revokeObjectURL(url);
    onPlaySound?.('actionSuccess');
    appendLog(L(`CSV 내보내기 완료 (${devices.length}대)`, `Exported CSV (${devices.length} seats).`));
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseCsvRoster(text);
      if (parsed.length === 0) {
        onToast?.(L('CSV에서 유효한 IP 행을 찾지 못했습니다.', 'No valid IP rows found in CSV.'), 'error');
        return;
      }
      setDevices(parsed);
      setSelectedIps(parsed.map(p => p.ip));
      setFailedIps([]);
      onPlaySound?.('actionSuccess');
      appendLog(L(`CSV 좌석 대장 불러오기 완료 (${parsed.length}대)`, `Imported ${parsed.length} seats from CSV.`));
      onToast?.(L(`${parsed.length}대 PC CSV 등록 완료`, `Imported ${parsed.length} lab PCs.`), 'success');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const toggleSelectIp = (ip: string) => {
    onPlaySound?.('buttonClick');
    setSelectedIps(prev => (prev.includes(ip) ? prev.filter(x => x !== ip) : [...prev, ip]));
  };

  const panelSurface = theme === 'dark'
    ? 'bg-[#161b27] border-[#252c3e] text-slate-100'
    : theme === 'gray'
    ? 'bg-[#1e293b] border-[#3b4a62] text-slate-100'
    : theme === 'white'
    ? 'bg-slate-50 border-slate-200 text-slate-900'
    : 'bg-[#f3ebde] border-[#d3c5b0] text-[#2c2217]';

  const cardSurface = theme === 'dark'
    ? 'bg-[#1b2130] border-[#2a3247] text-slate-100'
    : theme === 'gray'
    ? 'bg-[#2b374b] border-[#42536e] text-slate-100'
    : theme === 'white'
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-[#fdfaf4] border-[#d8cbb8] text-[#2c2217]';

  const inputSurface = theme === 'dark'
    ? 'bg-[#11151f] border-[#2f384e] text-slate-100'
    : theme === 'gray'
    ? 'bg-[#172030] border-[#475569] text-slate-100'
    : theme === 'white'
    ? 'bg-white border-slate-300 text-slate-900'
    : 'bg-[#faf5ec] border-[#c8bcaa] text-[#2c2217]';

  const subtleBtn = theme === 'dark'
    ? 'bg-[#202738] hover:bg-[#2a3349] border-[#303a52] text-slate-200'
    : theme === 'gray'
    ? 'bg-[#293548] hover:bg-[#334259] border-[#475569] text-slate-100'
    : theme === 'white'
    ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
    : 'bg-[#ebe1d1] hover:bg-[#e1d4bf] border-[#c8bcaa] text-[#2c2217]';

  const dividerBorder = theme === 'dark'
    ? 'border-[#252c3e]'
    : theme === 'gray'
    ? 'border-[#3b4a62]'
    : theme === 'white'
    ? 'border-slate-200'
    : 'border-[#d3c5b0]';

  const subText = theme === 'beige'
    ? 'text-[#6c5942]'
    : isLight
    ? 'text-slate-600'
    : 'text-slate-400';

  const activeProfile = LAB_SCHEDULE_PROFILES.find(p => p.id === selectedProfileId) || LAB_SCHEDULE_PROFILES[0];

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileInputRef} type="file" accept=".csv" onChange={handleImportCsvFile} className="hidden" />

      {/* Top Utility Toolbar: Fleet KPIs + Roster Actions + Filters */}
      <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <div className="font-bold text-[13px] flex items-center gap-1.5 whitespace-nowrap">
              <Monitor className="w-4 h-4 text-blue-500 shrink-0" />
              <span>{L('50대 컴퓨터실 원격 통합 관제 타워', '50-PC Lab Control Tower')}</span>
            </div>
            <div className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${subText}`}>
              {L(
                `전체 ${kpis.total} · 온라인 ${kpis.online} · 오프라인 ${kpis.offline} · 실패 ${kpis.failed} · 선택 ${kpis.selected}`,
                `Total ${kpis.total} · Online ${kpis.online} · Offline ${kpis.offline} · Failed ${kpis.failed} · Selected ${kpis.selected}`
              )}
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
              onClick={() => {
                const preset50 = generate50LabPreset('192.168.10.', 101, gridCols);
                setDevices(preset50);
                setSelectedIps(preset50.map(d => d.ip));
                setFailedIps([]);
                setGroupFilter('ALL');
                onPlaySound?.('actionSuccess');
                appendLog(L('컴퓨터실 50대 표준 좌석셋 (192.168.10.101~150) 로드됨', 'Loaded 50-PC standard lab roster (.101–.150).'));
              }}
              className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] cursor-pointer whitespace-nowrap"
            >
              {L('50대 실습실 로드', 'Load 50-PC Lab')}
            </button>
            <button
              type="button"
              onClick={() => setShowRangeScanner(v => !v)}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
            >
              <Globe className="w-3.5 h-3.5 text-teal-500" />
              <span>{L('IP 대역 스캔', 'IP Range')}</span>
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
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>{L('CSV 저장', 'Export')}</span>
            </button>
            {onOpenDeviceController && (
              <button
                type="button"
                onClick={onOpenDeviceController}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title={L('DeviceController.exe 개별 제어 창으로 전환', 'Open DeviceController.exe per-PC panel')}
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
                title={L('메인 컨트롤러(PowerController)로 전환', 'Open Main PowerController')}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-500" />
                <span>{L('메인 컨트롤러', 'Main Controller')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Optional Collapsible Admin Security Auth Drawer */}
        {authDrawerContent}

        {/* Collapsible IP Range Scanner Drawer */}
        {showRangeScanner && (
          <div className={`border rounded p-2.5 grid grid-cols-1 sm:grid-cols-5 gap-2 items-end ${cardSurface}`}>
            <div>
              <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('시작 IP', 'Start IP')}</label>
              <input
                type="text"
                value={rangeStartIp}
                onChange={e => setRangeStartIp(e.target.value)}
                className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
              />
            </div>
            <div>
              <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('종료 IP', 'End IP')}</label>
              <input
                type="text"
                value={rangeEndIp}
                onChange={e => setRangeEndIp(e.target.value)}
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
              onClick={handleRunRangeScan}
              className="py-1.5 px-3 bg-teal-600 hover:bg-teal-500 text-white rounded font-bold text-[11px] cursor-pointer whitespace-nowrap"
            >
              {L('대역 스캔 및 매핑', 'Scan & Map')}
            </button>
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
              placeholder={L('좌석번호 / IP / 호스트명 검색...', 'Search Seat# / IP / Host...')}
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
              {L('15초 폴링', '15s Poll')}
            </span>
          </label>
        </div>
      </div>

      {/* Main 2-Column Asymmetric Workspace: Left 50-PC Seat Map + Right Sticky Control Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* LEFT COLUMN (68%): Seat Matrix / Data Table + Batch Progress */}
        <div className="lg:col-span-8 space-y-2.5 min-w-0">
          <div className={`border rounded-lg p-2.5 ${panelSurface}`}>
            {filteredDevices.length === 0 ? (
              <div className={`text-center py-10 text-xs ${subText}`}>
                {L('조건에 맞는 컴퓨터실 장비가 없습니다. 필터를 변경하거나 [50대 실습실 로드]를 클릭하세요.', 'No devices match filter. Adjust filters or load 50-PC lab preset.')}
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
                      title={`${pc.seatNo} · ${pc.ip} · ${pc.hostname} · MAC: ${pc.mac} · ${pc.lastAck || ''}`}
                      className={`text-left border rounded p-1.5 transition-colors cursor-pointer select-none flex flex-col justify-between gap-0.5 ${tileStyle}`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span className="font-mono tabular-nums font-bold text-[10px] truncate flex items-center gap-0.5">
                          {pc.seatNo.replace('LAB-', '#')}
                          {pc.isSelf && <Crown className="w-2.5 h-2.5 text-amber-500 shrink-0" />}
                        </span>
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
                            {pc.timerPaused ? <Pause className="w-2.5 h-2.5 shrink-0" /> : <Clock className="w-2.5 h-2.5 shrink-0" />}
                            <span>{formatTimerShort(pc.remainingSeconds)}</span>
                          </>
                        ) : (
                          <span>{`R:${pc.rulesCount} · ${pc.latencyMs ? `${pc.latencyMs}ms` : '-'}`}</span>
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
                          <td className="py-1.5 px-2 font-bold">
                            <span className="inline-flex items-center gap-1">
                              {pc.seatNo}
                              {pc.isSelf && <Crown className="w-3 h-3 text-amber-500" />}
                            </span>
                          </td>
                          <td className={`py-1.5 px-2 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>{pc.ip}</td>
                          <td className="py-1.5 px-2 font-sans">{pc.hostname}</td>
                          <td className={`py-1.5 px-2 ${subText}`}>{pc.mac}</td>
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
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-amber-500">{pc.timerRunning ? formatTimerShort(pc.remainingSeconds) : '-'}</td>
                          <td className="py-1.5 px-2">{pc.rulesCount}</td>
                          <td className={`py-1.5 px-2 font-sans truncate max-w-[120px] ${pc.status === 'failed' ? 'text-red-500' : subText}`}>
                            {pc.lastError || pc.lastAck || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Batch Progress Bar & Retry Failed */}
          <div className={`border rounded-lg p-2.5 space-y-1.5 ${panelSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono tabular-nums text-[11px] font-bold">
                {batchProgress.total > 0
                  ? `${batchProgress.label}: ${batchProgress.done}/${batchProgress.total} · OK ${batchProgress.ok} · Fail ${batchProgress.fail}`
                  : L(`대기 중 · 선택 ${selectedIps.length}대 준비됨`, `Idle · ${selectedIps.length} target(s) armed`)}
              </div>
              {failedIps.length > 0 && lastBatchAction && (
                <button
                  type="button"
                  disabled={batchRunning}
                  onClick={() =>
                    runBatchOnTargets(`Retry ${lastBatchAction.label}`, failedIps, {
                      ...lastBatchAction,
                      isRetry: true,
                    })
                  }
                  className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{L(`실패 PC 재시도 (${failedIps.length})`, `Retry Failed (${failedIps.length})`)}</span>
                </button>
              )}
            </div>
            <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-black/10' : 'bg-white/10'}`}>
              <div
                className={`h-full transition-all duration-200 ${
                  batchProgress.fail > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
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
          </div>

          {/* Card 3: Class-Period / Lab Schedule Profile Bundle Push */}
          <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-teal-500" />
                <span>{L('교시·일과별 프로필 일괄 배포', 'Class-Period Lab Profile')}</span>
              </span>
              <span className={`text-[10px] font-mono tabular-nums ${subText}`}>{activeProfile.rulesCount} rules</span>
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
                onClick={() =>
                  runBatchOnTargets(
                    isEn ? `Profile (${activeProfile.rulesCount}R)` : `프로필 (${activeProfile.rulesCount}종)`,
                    selectedIps,
                    { kind: 'profile', rulesAdded: activeProfile.rulesCount }
                  )
                }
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
