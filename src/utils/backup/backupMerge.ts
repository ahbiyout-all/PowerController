import { APP_VERSION } from '../../types';
import {
  MAX_BACKUP_ITEMS,
  type MergeListResult,
  type PowerControllerBackupV1,
} from './backupSchema';

export function mergeBackupObjectLists(
  existing: Record<string, unknown>[],
  incoming: Record<string, unknown>[]
): MergeListResult {
  const merged: Record<string, unknown>[] = [];
  const indexById = new Map<string, number>();
  const seenNoId = new Set<string>();

  for (const item of existing) {
    if (merged.length >= MAX_BACKUP_ITEMS) break;
    const rawId = item?.id;
    if (typeof rawId === 'string' && rawId.trim().length > 0) {
      if (!indexById.has(rawId)) {
        indexById.set(rawId, merged.length);
        merged.push(item);
      }
    } else {
      const sig = JSON.stringify(item);
      if (!seenNoId.has(sig)) {
        seenNoId.add(sig);
        merged.push(item);
      }
    }
  }

  let added = 0;
  let updated = 0;
  for (const item of incoming) {
    const rawId = item?.id;
    if (typeof rawId === 'string' && rawId.trim().length > 0) {
      const existingIdx = indexById.get(rawId);
      if (existingIdx !== undefined) {
        merged[existingIdx] = item;
        updated++;
      } else if (merged.length < MAX_BACKUP_ITEMS) {
        indexById.set(rawId, merged.length);
        merged.push(item);
        added++;
      }
    } else {
      const sig = JSON.stringify(item);
      if (!seenNoId.has(sig) && merged.length < MAX_BACKUP_ITEMS) {
        seenNoId.add(sig);
        merged.push(item);
        added++;
      }
    }
  }

  return { merged, added, updated, total: merged.length };
}

export function resolveBackupMergeStats(
  current: PowerControllerBackupV1,
  incoming: PowerControllerBackupV1
): {
  web: { total: number; added: number; updated: number };
  desktop: { total: number; added: number; updated: number };
  favorites: { total: number; added: number; updated: number };
} {
  const web = mergeBackupObjectLists(current.schedules, incoming.schedules);
  const desktop = mergeBackupObjectLists(current.desktopSchedules, incoming.desktopSchedules);
  const favorites = mergeBackupObjectLists(current.favorites, incoming.favorites);
  return {
    web: { total: web.total, added: web.added, updated: web.updated },
    desktop: { total: desktop.total, added: desktop.added, updated: desktop.updated },
    favorites: { total: favorites.total, added: favorites.added, updated: favorites.updated },
  };
}

export function serializeBackupSnapshot(snapshot: PowerControllerBackupV1): string {
  return JSON.stringify(snapshot, null, 2);
}

export function buildBackupFilename(
  appVersion: string = APP_VERSION,
  now: Date = new Date(),
  options?: { includeTime?: boolean }
): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  if (options?.includeTime) {
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `powercontroller-backup-v${appVersion}-${yyyy}${mm}${dd}-${hh}${min}${ss}.json`;
  }
  return `powercontroller-backup-v${appVersion}-${yyyy}${mm}${dd}.json`;
}

export function downloadBackupFile(
  snapshot: PowerControllerBackupV1,
  now: Date = new Date()
): string {
  const filename = buildBackupFilename(snapshot.appVersion, now, { includeTime: true });
  if (typeof document === 'undefined' || typeof URL === 'undefined') return filename;
  const blob = new Blob([serializeBackupSnapshot(snapshot)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
