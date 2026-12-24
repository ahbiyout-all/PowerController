/**
 * Pure helper utilities for auto-update detection, explicit user confirmation
 * state management, version skipping, and progress formatting.
 */

export const AUTO_CHECK_UPDATES_KEY = 'power_auto_check_updates';
export const SKIPPED_UPDATE_VERSION_KEY = 'power_skipped_update_version';

export interface AutoUpdatePrefs {
  autoCheckOnStartup: boolean;
  skippedVersion: string;
}

export type SelfUpdateStage = 'idle' | 'confirming' | 'installing' | 'launched' | 'error';

export interface SelfUpdateProgressState {
  stage: string;
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
  message: string;
}

export function normalizeReleaseTag(tag: string | undefined | null): string {
  const clean = (tag || '').trim();
  if (!clean) return '';
  return clean.replace(/^[vV]/, '').toLowerCase();
}

export function parseSemver(ver: string): [number, number, number] {
  const clean = ver.replace(/^[vV]/, '').trim();
  const parts = clean.split('.').map((p) => parseInt(p, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isNewerVersion(latestVer: string, currentVer: string): boolean {
  const l = parseSemver(latestVer);
  const c = parseSemver(currentVer);
  for (let i = 0; i < 3; i++) {
    if (l[i] > c[i]) return true;
    if (l[i] < c[i]) return false;
  }
  return false;
}

export function loadAutoUpdatePrefs(
  storage?: Pick<Storage, 'getItem'> | null
): AutoUpdatePrefs {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!target) {
    return { autoCheckOnStartup: true, skippedVersion: '' };
  }
  try {
    const rawAuto = target.getItem(AUTO_CHECK_UPDATES_KEY);
    const rawSkipped = target.getItem(SKIPPED_UPDATE_VERSION_KEY) || '';
    return {
      autoCheckOnStartup: rawAuto !== 'false',
      skippedVersion: rawSkipped.trim(),
    };
  } catch {
    return { autoCheckOnStartup: true, skippedVersion: '' };
  }
}

export function saveAutoUpdatePrefs(
  patch: Partial<AutoUpdatePrefs>,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): AutoUpdatePrefs {
  const current = loadAutoUpdatePrefs(storage);
  const next: AutoUpdatePrefs = {
    autoCheckOnStartup:
      typeof patch.autoCheckOnStartup === 'boolean'
        ? patch.autoCheckOnStartup
        : current.autoCheckOnStartup,
    skippedVersion:
      typeof patch.skippedVersion === 'string'
        ? patch.skippedVersion.trim()
        : current.skippedVersion,
  };
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (target) {
    try {
      target.setItem(AUTO_CHECK_UPDATES_KEY, next.autoCheckOnStartup ? 'true' : 'false');
      target.setItem(SKIPPED_UPDATE_VERSION_KEY, next.skippedVersion);
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function isVersionSkipped(latestTag: string, skippedVersion: string): boolean {
  const normLatest = normalizeReleaseTag(latestTag);
  const normSkipped = normalizeReleaseTag(skippedVersion);
  return Boolean(normLatest && normSkipped && normLatest === normSkipped);
}

export function shouldAutoOpenUpdateModal(params: {
  autoOpenOnDetect: boolean;
  autoCheckOnStartup: boolean;
  latestTag: string;
  currentVersion: string;
  skippedVersion: string;
  isManualCheck: boolean;
}): boolean {
  if (!isNewerVersion(params.latestTag, params.currentVersion)) {
    return false;
  }
  if (params.isManualCheck) {
    return true;
  }
  if (!params.autoOpenOnDetect || !params.autoCheckOnStartup) {
    return false;
  }
  return !isVersionSkipped(params.latestTag, params.skippedVersion);
}

export function formatUpdateBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getUpdateStageLabel(stage: string, lang: 'ko' | 'en'): string {
  const isEn = lang === 'en';
  switch (stage) {
    case 'confirm':
      return isEn ? 'Verifying User Confirmation' : '사용자 승인 확인 중';
    case 'validate':
      return isEn ? 'Validating Release URL' : '공식 배포 경로 검증 중';
    case 'download':
      return isEn ? 'Downloading Verified Installer' : '설치 파일 HTTPS 다운로드 중';
    case 'verify':
      return isEn ? 'Checking PE & SHA-256 Integrity' : '무결성(PE/SHA-256) 검증 중';
    case 'launch':
      return isEn ? 'Launching Installer & Relaunching' : '설치 마법사 실행 및 재시작 준비 중';
    case 'done':
      return isEn ? 'Ready to Update' : '업데이트 실행 완료';
    case 'error':
      return isEn ? 'Update Failed' : '업데이트 오류';
    default:
      return isEn ? 'Preparing Self-Update' : '셀프 업데이트 준비 중';
  }
}
