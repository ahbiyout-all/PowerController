import type {
  LabDevice,
  LabDeviceStatus,
  LabScheduleProfile,
  OutgoingPairingSession,
  PendingCommandEntry,
  RemoteScheduleRule,
} from '../types';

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

export interface LocalInterfaceInfo {
  ip: string;
  mac: string;
  hostname: string;
}

export interface BackendHostItem {
  ip: string;
  port?: number;
  hwid?: string;
  seat_no?: string;
  seatNo?: string;
  hostname?: string;
  mac?: string;
  group?: string;
  tags?: string[] | string;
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

export function mapBackendHost(item: BackendHostItem, index: number): LabDevice {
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
    tags: normalizeHostTags(item.tags),
    row: typeof item.row === 'number' && item.row > 0 ? item.row : Math.floor(index / 10) + 1,
    col: typeof item.col === 'number' && item.col > 0 ? item.col : (index % 10) + 1,
    memo: item.memo || '',
    isSelf: Boolean(item.isSelf ?? item.is_self),
    status,
    latencyMs:
      status === 'online' && typeof rawLatency === 'number' && rawLatency >= 0
        ? Math.max(1, Math.round(rawLatency))
        : undefined,
    rulesCount: typeof item.rulesCount === 'number' ? item.rulesCount : item.rules_count ?? 0,
    timerRunning: Boolean(item.timerRunning ?? item.timer_running),
    timerPaused: Boolean(item.timerPaused ?? item.timer_paused),
    remainingSeconds:
      typeof item.remainingSeconds === 'number' ? item.remainingSeconds : item.remaining_seconds ?? 0,
    activeMode: item.activeMode || item.active_mode || undefined,
    paired: item.paired !== undefined ? Boolean(item.paired) : undefined,
    samePcLinked:
      item.samePcLinked !== undefined || item.same_pc_linked !== undefined
        ? Boolean(item.samePcLinked ?? item.same_pc_linked)
        : undefined,
    sessionConnected: Boolean(item.sessionConnected ?? item.session_connected),
    queuedCount: typeof item.queuedCount === 'number' ? item.queuedCount : item.queued_count ?? 0,
    lastAck: item.lastAck || item.last_ack || '',
    lastError: item.lastError || item.last_error || undefined,
  };
}

export function ipToInt(ip: string): number {
  const parts = ip.trim().split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`Invalid IPv4: ${ip}`);
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

export function normalizeMacInput(mac: string): string {
  const hex = mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) return '';
  return hex.match(/.{2}/g)!.join(':');
}

export function splitCsvRow(line: string): string[] {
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

export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r?\n/g, ' ');
  if (raw.includes(',') || raw.includes('"')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function parseCsvRoster(csvText: string): LabDevice[] {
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
      tags: normalizeHostTags(rowObj['tags'] || rowObj['tag'] || ''),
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

export function formatTimerShort(sec?: number): string {
  if (!sec || sec <= 0) return '-';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h > 0
    ? `${h}:${String(mm).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(mm).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function normalizePairRequest(r: Record<string, unknown>): OutgoingPairingSession {
  return {
    reqId: String(r.reqId || r.req_id || ''),
    targetIp: String(r.targetIp || r.target_ip || ''),
    clientHwid: String(r.clientHwid || r.client_hwid || ''),
    clientHostname: String(r.clientHostname || r.client_hostname || ''),
    sasCode: String(r.sasCode || r.sas_code || ''),
    status: String(r.status || 'awaiting_approval') as OutgoingPairingSession['status'],
    createdUtc: Number(r.createdUtc ?? r.created_utc ?? 0),
    expiresUtc: Number(r.expiresUtc ?? r.expires_utc ?? 0),
  };
}

export function normalizeQueueItem(q: Record<string, unknown>): PendingCommandEntry {
  return {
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
    status: String(q.status || 'queued') as PendingCommandEntry['status'],
    lastError: String(q.lastError || q.last_error || ''),
  };
}

export function normalizeRemoteRule(r: Record<string, unknown>, idx: number): RemoteScheduleRule {
  return {
    id: String(r.id || `rule-${idx + 1}`),
    ruleName: String(r.ruleName || r.rule_name || r.name || 'Rule'),
    cmd: String(r.cmd || 'shutdown'),
    scheduleTime: String(r.scheduleTime || r.schedule_time || r.time || '18:00'),
    daysCsv: String(r.daysCsv || r.days_csv || '0,1,2,3,4,5,6'),
    enabled: r.enabled !== false,
    forceClose: r.forceClose !== undefined ? Boolean(r.forceClose) : r.force_close !== false,
  };
}

export const MAX_HOST_TAGS = 8;
export const MAX_HOST_TAG_LEN = 20;

export function normalizeHostTags(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[;,|]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = item
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .toLowerCase()
      .slice(0, MAX_HOST_TAG_LEN);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_HOST_TAGS) break;
  }
  return out;
}

export function parseTagsInput(text: string): string[] {
  return normalizeHostTags(text);
}

export type LatencyTier = 'fast' | 'good' | 'slow' | 'offline';

export interface LatencyBadgeInfo {
  tier: LatencyTier;
  label: string;
  title: string;
  badgeClass: string;
  dotClass: string;
}

export function formatLatencyBadge(
  latencyMs?: number,
  status: LabDeviceStatus = 'offline',
  lang: 'ko' | 'en' = 'ko',
  isLight = false
): LatencyBadgeInfo {
  const isEn = lang === 'en';
  if (status !== 'online' || typeof latencyMs !== 'number' || !Number.isFinite(latencyMs) || latencyMs < 0) {
    return {
      tier: 'offline',
      label: '-',
      title: isEn ? 'No live latency sample' : '실시간 응답 지연 정보 없음',
      badgeClass: isLight
        ? 'bg-slate-200/80 text-slate-600 border-slate-300'
        : 'bg-white/5 text-slate-400 border-white/10',
      dotClass: status === 'failed' ? 'bg-red-500' : 'bg-slate-400',
    };
  }
  const ms = Math.max(1, Math.round(latencyMs));
  if (ms <= 25) {
    return {
      tier: 'fast',
      label: `${ms}ms`,
      title: isEn ? `Fast LAN response (${ms}ms)` : `빠른 LAN 응답 (${ms}ms)`,
      badgeClass: isLight
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      dotClass: 'bg-emerald-500',
    };
  }
  if (ms <= 100) {
    return {
      tier: 'good',
      label: `${ms}ms`,
      title: isEn ? `Moderate latency (${ms}ms)` : `양호한 응답 지연 (${ms}ms)`,
      badgeClass: isLight
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dotClass: 'bg-amber-500',
    };
  }
  return {
    tier: 'slow',
    label: `${ms}ms`,
    title: isEn ? `High latency (${ms}ms)` : `지연 높음 (${ms}ms)`,
    badgeClass: isLight
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    dotClass: 'bg-rose-500',
  };
}

const TAG_PALETTE_DARK = [
  'bg-sky-500/15 text-sky-300 border-sky-500/30',
  'bg-violet-500/15 text-violet-300 border-violet-500/30',
  'bg-teal-500/15 text-teal-300 border-teal-500/30',
  'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'bg-rose-500/15 text-rose-300 border-rose-500/30',
  'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
];

const TAG_PALETTE_LIGHT = [
  'bg-sky-50 text-sky-800 border-sky-200',
  'bg-violet-50 text-violet-800 border-violet-200',
  'bg-teal-50 text-teal-800 border-teal-200',
  'bg-amber-50 text-amber-800 border-amber-200',
  'bg-rose-50 text-rose-800 border-rose-200',
  'bg-indigo-50 text-indigo-800 border-indigo-200',
];

export function getTagChipColor(tag: string, isLight: boolean): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  const palette = isLight ? TAG_PALETTE_LIGHT : TAG_PALETTE_DARK;
  return palette[hash % palette.length];
}

export function collectFleetTags(devices: LabDevice[]): string[] {
  const seen = new Set<string>();
  for (const d of devices) {
    for (const tag of d.tags || []) {
      const clean = tag.trim().toLowerCase();
      if (clean) seen.add(clean);
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export interface GroupSummary {
  group: string;
  total: number;
  online: number;
  failed: number;
  avgLatencyMs?: number;
}

export function computeGroupSummaries(devices: LabDevice[]): GroupSummary[] {
  const map = new Map<string, { total: number; online: number; failed: number; latSum: number; latCount: number }>();
  for (const d of devices) {
    const key = d.group || 'Default';
    const cur = map.get(key) || { total: 0, online: 0, failed: 0, latSum: 0, latCount: 0 };
    cur.total += 1;
    if (d.status === 'online') {
      cur.online += 1;
      if (typeof d.latencyMs === 'number' && Number.isFinite(d.latencyMs) && d.latencyMs >= 0) {
        cur.latSum += d.latencyMs;
        cur.latCount += 1;
      }
    } else if (d.status === 'failed') {
      cur.failed += 1;
    }
    map.set(key, cur);
  }
  return Array.from(map.entries())
    .map(([group, stat]) => ({
      group,
      total: stat.total,
      online: stat.online,
      failed: stat.failed,
      avgLatencyMs: stat.latCount > 0 ? Math.max(1, Math.round(stat.latSum / stat.latCount)) : undefined,
    }))
    .sort((a, b) => a.group.localeCompare(b.group));
}

