import crypto from 'crypto';
import path from 'path';
import {
  DEFAULT_NETWORK_TCP_PORT,
  isAllowedLanIpv4,
  parsePort,
  sanitizeText,
} from './networkUtils';

export interface RemoteScheduleRule {
  id: string;
  ruleName: string;
  cmd: string;
  scheduleTime: string;
  daysCsv: string;
  enabled: boolean;
  forceClose: boolean;
}

export interface PendingCommandEntry {
  queueId: string;
  targetIp: string;
  targetPort: number;
  targetHwid: string;
  kind: string;
  cmd: string;
  summaryLabel: string;
  payloadObj: Record<string, unknown>;
  createdUtc: number;
  expiresUtc: number;
  attempts: number;
  status: 'queued' | 'delivered' | 'expired';
  lastError?: string;
}

export const MAX_PENDING_QUEUE_ENTRIES = 512;

export function assertSafeDataPath(dataDir: string, targetFile: string): void {
  const resolvedDir = path.resolve(dataDir);
  const resolvedTarget = path.resolve(targetFile);
  if (!resolvedTarget.startsWith(resolvedDir + path.sep)) {
    throw new Error('Unsafe storage path');
  }
}

export function normalizeRemoteRulesArray(rawArr: unknown): RemoteScheduleRule[] {
  if (!Array.isArray(rawArr)) return [];
  const out: RemoteScheduleRule[] = [];
  for (const r of rawArr.slice(0, 64)) {
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    out.push({
      id: sanitizeText(obj.id, 48, `rule-${out.length + 1}`),
      ruleName: sanitizeText(obj.rule_name ?? obj.ruleName ?? obj.label, 64, 'Scheduled Rule'),
      cmd: sanitizeText(obj.cmd ?? obj.mode, 24, 'alarm'),
      scheduleTime: sanitizeText(obj.schedule_time ?? obj.scheduleTime ?? obj.time, 8, '18:00'),
      daysCsv: sanitizeText(obj.days_csv ?? obj.daysCsv, 32, '0,1,2,3,4,5,6'),
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      forceClose:
        typeof obj.force_close === 'boolean'
          ? obj.force_close
          : typeof obj.forceClose === 'boolean'
          ? obj.forceClose
          : true,
    });
  }
  return out;
}

export function parsePendingQueueEntries(
  rawArr: unknown,
  defaultTcpPort = DEFAULT_NETWORK_TCP_PORT,
  nowSec = Math.floor(Date.now() / 1000)
): PendingCommandEntry[] {
  if (!Array.isArray(rawArr)) return [];
  const out: PendingCommandEntry[] = [];
  for (const item of rawArr) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (!isAllowedLanIpv4(rec.targetIp)) continue;
    const expiresUtc = typeof rec.expiresUtc === 'number' ? rec.expiresUtc : nowSec + 1800;
    const rawStatus =
      rec.status === 'delivered' || rec.status === 'expired' ? rec.status : 'queued';
    out.push({
      queueId: sanitizeText(rec.queueId, 48, `q-${crypto.randomBytes(4).toString('hex')}`),
      targetIp: rec.targetIp,
      targetPort: parsePort(rec.targetPort, defaultTcpPort),
      targetHwid: sanitizeText(rec.targetHwid, 32, ''),
      kind: sanitizeText(rec.kind, 24, 'power'),
      cmd: sanitizeText(rec.cmd, 24, 'alarm'),
      summaryLabel: sanitizeText(rec.summaryLabel, 96, 'Queued Command'),
      payloadObj:
        rec.payloadObj && typeof rec.payloadObj === 'object'
          ? (rec.payloadObj as Record<string, unknown>)
          : { type: 'command', cmd: 'alarm' },
      createdUtc: typeof rec.createdUtc === 'number' ? rec.createdUtc : nowSec,
      expiresUtc,
      attempts: typeof rec.attempts === 'number' ? rec.attempts : 0,
      status: rawStatus === 'queued' && nowSec > expiresUtc ? 'expired' : rawStatus,
      lastError: sanitizeText(rec.lastError, 160, ''),
    });
  }
  return out;
}

export function createPendingQueueEntry(
  targetIp: string,
  targetPort: number,
  targetHwid: string,
  kind: string,
  cmd: string,
  summaryLabel: string,
  payloadObj: Record<string, unknown>,
  ttlSec?: number,
  nowSec = Math.floor(Date.now() / 1000)
): PendingCommandEntry {
  const effectiveTtl =
    typeof ttlSec === 'number' && ttlSec > 0
      ? ttlSec
      : kind === 'power' || kind === 'timer_control'
      ? 1800
      : 604800;
  return {
    queueId: `q-${crypto.randomBytes(6).toString('hex')}`,
    targetIp,
    targetPort,
    targetHwid,
    kind,
    cmd,
    summaryLabel,
    payloadObj,
    createdUtc: nowSec,
    expiresUtc: nowSec + effectiveTtl,
    attempts: 0,
    status: 'queued',
  };
}

export function expirePendingQueueEntries(
  entries: PendingCommandEntry[],
  nowSec = Math.floor(Date.now() / 1000)
): { dirty: boolean; queuedByIp: Map<string, number> } {
  let dirty = false;
  const queuedByIp = new Map<string, number>();
  for (const q of entries) {
    if (q.status === 'queued' && q.expiresUtc > 0 && nowSec > q.expiresUtc) {
      q.status = 'expired';
      dirty = true;
    }
    if (q.status === 'queued') {
      queuedByIp.set(q.targetIp, (queuedByIp.get(q.targetIp) || 0) + 1);
    }
  }
  return { dirty, queuedByIp };
}
