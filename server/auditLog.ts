import fs from 'fs';
import path from 'path';

export interface FleetAuditRecord {
  id: string;
  ts: string;
  actor: string;
  role: string;
  action: string;
  targets: string[];
  outcome: 'ok' | 'partial' | 'failed' | 'denied';
  detail: string;
  clientIp?: string;
}

const MAX_AUDIT_BYTES = 2 * 1024 * 1024; // 2 MB per file
const MAX_ROTATED_FILES = 3;

function csvCell(val: string): string {
  const cleaned = val.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  const safe = neutralized.replace(/"/g, '""');
  return `"${safe}"`;
}

/**
 * Persistent rotating JSONL audit log writer/reader for fleet control operations.
 * Never persists secrets, tokens, or passwords.
 */
export function createFleetAuditLogger(dataDir: string, auditFile: string) {
  const resolvedDir = path.resolve(dataDir);
  const resolvedFile = path.resolve(auditFile);
  if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
    throw new Error('Unsafe audit log path');
  }

  let seq = 0;

  const rotateIfNeeded = () => {
    try {
      if (!fs.existsSync(resolvedFile)) return;
      const stat = fs.statSync(resolvedFile);
      if (stat.size < MAX_AUDIT_BYTES) return;
      for (let i = MAX_ROTATED_FILES - 1; i >= 1; i--) {
        const src = `${resolvedFile}.${i}`;
        const dst = `${resolvedFile}.${i + 1}`;
        if (fs.existsSync(src)) {
          fs.renameSync(src, dst);
        }
      }
      fs.renameSync(resolvedFile, `${resolvedFile}.1`);
    } catch {
      // Best-effort rotation
    }
  };

  const record = (entry: Omit<FleetAuditRecord, 'id' | 'ts'>): FleetAuditRecord => {
    seq += 1;
    const item: FleetAuditRecord = {
      id: `aud-${Date.now().toString(36)}-${seq.toString(36)}`,
      ts: new Date().toISOString(),
      actor: entry.actor.slice(0, 40),
      role: entry.role.slice(0, 16),
      action: entry.action.slice(0, 48),
      targets: entry.targets.slice(0, 50).map(t => t.slice(0, 64)),
      outcome: entry.outcome,
      detail: entry.detail.slice(0, 240),
      ...(entry.clientIp ? { clientIp: entry.clientIp.slice(0, 64) } : {}),
    };
    try {
      if (!fs.existsSync(resolvedDir)) fs.mkdirSync(resolvedDir, { recursive: true });
      rotateIfNeeded();
      fs.appendFileSync(resolvedFile, `${JSON.stringify(item)}\n`, { encoding: 'utf8', mode: 0o600 });
    } catch {
      // Non-fatal in read-only environments
    }
    return item;
  };

  const query = (opts?: { limit?: number; action?: string }): FleetAuditRecord[] => {
    const limit = Math.min(500, Math.max(1, opts?.limit ?? 100));
    const actionFilter = (opts?.action || '').trim().toLowerCase();
    try {
      if (!fs.existsSync(resolvedFile)) return [];
      const lines = fs.readFileSync(resolvedFile, 'utf8').split(/\r?\n/).filter(Boolean);
      const out: FleetAuditRecord[] = [];
      for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
        try {
          const parsed = JSON.parse(lines[i]) as FleetAuditRecord;
          if (actionFilter && !String(parsed.action || '').toLowerCase().includes(actionFilter)) {
            continue;
          }
          out.push(parsed);
        } catch {
          // Skip malformed line
        }
      }
      return out;
    } catch {
      return [];
    }
  };

  const toCsv = (items: FleetAuditRecord[]): string => {
    const header = 'timestamp,actor,role,action,outcome,targets,detail,clientIp';
    const rows = items.map(it =>
      [
        csvCell(it.ts),
        csvCell(it.actor),
        csvCell(it.role),
        csvCell(it.action),
        csvCell(it.outcome),
        csvCell(it.targets.join(';')),
        csvCell(it.detail),
        csvCell(it.clientIp || ''),
      ].join(',')
    );
    return `\uFEFF${header}\n${rows.join('\n')}`;
  };

  return { record, query, toCsv };
}
