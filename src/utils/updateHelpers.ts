/**
 * Pure helper utilities for auto-update detection, manifest validation,
 * download failure classification, explicit user confirmation state management,
 * version skipping, and progress formatting.
 */

export const AUTO_CHECK_UPDATES_KEY = 'power_auto_check_updates';
export const SKIPPED_UPDATE_VERSION_KEY = 'power_skipped_update_version';
export const UPDATE_STATUS_SYNC_EVENT = 'power:auto-update-status';

export interface AutoUpdatePrefs {
  autoCheckOnStartup: boolean;
  skippedVersion: string;
}

export interface AutoUpdateStatusSnapshot {
  isChecking: boolean;
  hasUpdate: boolean;
  latestTag: string;
  checkError: string | null;
  manifestWarning: string | null;
}

export type SelfUpdateStage = 'idle' | 'confirming' | 'installing' | 'launched' | 'error';

export interface SelfUpdateProgressState {
  stage: string;
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
  message: string;
}

export interface RawReleaseAsset {
  name?: unknown;
  browser_download_url?: unknown;
}

export interface RawReleaseManifestInput {
  tag_name?: unknown;
  name?: unknown;
  published_at?: unknown;
  html_url?: unknown;
  body?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
  download_url?: unknown;
  installer_filename?: unknown;
  expected_sha256?: unknown;
}

export interface ValidatedReleaseManifest {
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  body: string;
  downloadUrl: string;
  installerFilename: string;
  expectedSha256?: string;
  assetMissing: boolean;
  downloadUrlValid: boolean;
  sawOtherAppSha: boolean;
  warning: string | null;
}

export type ManifestValidationResult =
  | { ok: true; manifest: ValidatedReleaseManifest }
  | { ok: false; error: string; code: UpdateErrorCode };

export type UpdateErrorCode =
  | 'manifest_invalid'
  | 'http_not_found'
  | 'http_rate_limit'
  | 'http_server'
  | 'untrusted_url'
  | 'tls_error'
  | 'proxy_network'
  | 'timeout'
  | 'sha256_mismatch'
  | 'invalid_pe'
  | 'permission_disk'
  | 'launch_failed'
  | 'rpc_disconnected'
  | 'unknown';

export interface ClassifiedUpdateError {
  code: UpdateErrorCode;
  title: string;
  detail: string;
  hint: string;
}

const TRUSTED_RELEASE_HOSTS = new Set<string>([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
  'codeload.github.com',
]);

export function normalizeReleaseTag(tag: string | undefined | null): string {
  const clean = (tag || '').trim();
  if (!clean) return '';
  return clean.replace(/^[vV]/, '').toLowerCase();
}

export function isValidSemverTag(tag: unknown): tag is string {
  if (typeof tag !== 'string') return false;
  const clean = tag.trim();
  if (!clean || clean.length > 48) return false;
  const match = clean.match(/^[vV]?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-[0-9A-Za-z.-]+)?$/);
  return Boolean(match);
}

export function parseSemver(ver: string): [number, number, number] {
  const clean = ver.replace(/^[vV]/, '').trim();
  const parts = clean.split('.').map((p) => parseInt(p, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isNewerVersion(latestVer: string, currentVer: string): boolean {
  if (!isValidSemverTag(latestVer) || !isValidSemverTag(currentVer)) {
    return false;
  }
  const l = parseSemver(latestVer);
  const c = parseSemver(currentVer);
  for (let i = 0; i < 3; i++) {
    if (l[i] > c[i]) return true;
    if (l[i] < c[i]) return false;
  }
  return false;
}

/**
 * Mirrors cpp/src/self_updater.cpp SelfUpdater::isTrustedReleaseUrl so both
 * browser and native WebView2 paths enforce identical release URL security.
 */
export function isTrustedReleaseDownloadUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.length < 12 || url.length > 4096) return false;
  if (url.slice(0, 8).toLowerCase() !== 'https://') return false;

  const queryPos = url.indexOf('?');
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code <= 0x20 || code >= 0x7f) return false;
    const ch = url[i];
    if (
      ch === '"' ||
      ch === "'" ||
      ch === '`' ||
      ch === ';' ||
      ch === '|' ||
      ch === '<' ||
      ch === '>' ||
      ch === '$' ||
      ch === '\\' ||
      ch === '#'
    ) {
      return false;
    }
    // Allow '&' strictly inside the query string (signed GitHub CDN URLs require ?sp=r&sv=...&sig=...)
    if (ch === '&' && (queryPos === -1 || i <= queryPos)) {
      return false;
    }
  }

  const rest = url.slice(8);
  const slash = rest.indexOf('/');
  if (slash <= 0 || slash + 1 >= rest.length) return false;

  const authority = rest.slice(0, slash);
  if (authority.includes('@')) return false;

  const restQuery = rest.indexOf('?');
  const pathOnly = restQuery === -1 ? rest.slice(slash) : rest.slice(slash, restQuery);
  if (pathOnly.includes('..')) return false;

  const colon = authority.indexOf(':');
  const host = (colon === -1 ? authority : authority.slice(0, colon)).toLowerCase();
  if (colon !== -1 && authority.slice(colon + 1) !== '443') {
    return false;
  }

  if (TRUSTED_RELEASE_HOSTS.has(host)) return true;

  const s3Prefix = 'github-production-release-asset-';
  const s3Suffix = '.s3.amazonaws.com';
  if (host.startsWith(s3Prefix) && host.endsWith(s3Suffix)) {
    const idPart = host.slice(s3Prefix.length, host.length - s3Suffix.length);
    return /^[0-9a-f]+$/.test(idPart);
  }
  return false;
}

export function isSafeGitHubHtmlUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.length < 18 || url.length > 2048) return false;
  if (url.slice(0, 8).toLowerCase() !== 'https://') return false;
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code <= 0x20 || code >= 0x7f) return false;
  }
  if (/["'`<>\\]/.test(url)) return false;
  const rest = url.slice(8);
  const slash = rest.indexOf('/');
  if (slash <= 0) return false;
  const authority = rest.slice(0, slash);
  if (authority.includes('@')) return false;
  const host = authority.split(':')[0].toLowerCase();
  return host === 'github.com' && (!authority.includes(':') || authority.endsWith(':443'));
}

export function sanitizeExpectedSha256(raw: unknown): {
  valid: boolean;
  value?: string;
} {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, value: undefined };
  }
  if (typeof raw !== 'string') {
    return { valid: false };
  }
  const clean = raw.trim().toLowerCase();
  if (!clean) {
    return { valid: true, value: undefined };
  }
  if (/^[0-9a-f]{64}$/.test(clean)) {
    return { valid: true, value: clean };
  }
  return { valid: false };
}

export function sanitizeInstallerFilename(
  rawName: unknown,
  fallbackTag: string,
  assetPrefix: string
): string {
  const safePrefix = assetPrefix.toLowerCase().includes('networkscheduler')
    ? 'PowerNetworkScheduler_Setup_'
    : 'PowerController_Setup_';

  if (typeof rawName === 'string' && rawName.trim()) {
    const base = rawName.trim().split(/[/\\]/).pop() || '';
    const stripped = base.replace(/[^a-zA-Z0-9._-]/g, '');
    if (
      stripped.startsWith(safePrefix) &&
      stripped.length > safePrefix.length + 4 &&
      stripped.toLowerCase().endsWith('.exe') &&
      !stripped.includes('..')
    ) {
      return stripped;
    }
  }

  const cleanTag = fallbackTag.replace(/[^a-zA-Z0-9._-]/g, '');
  const normalizedTag = cleanTag.startsWith('v') || cleanTag.startsWith('V') ? cleanTag : `v${cleanTag}`;
  return `${safePrefix}${normalizedTag}.exe`;
}

export function extractExpectedSha256FromBody(
  body: string,
  installerFilename: string,
  assetPrefix: string
): { sha256?: string; sawOtherAppSha: boolean } {
  const isScheduler =
    assetPrefix.toLowerCase().includes('networkscheduler') ||
    assetPrefix.toLowerCase().includes('netscheduler');
  const altPrefixes = isScheduler
    ? ['powercontroller_setup_']
    : ['powernetworkscheduler_setup_', 'powernetscheduler_setup_'];
  const targetNameLower = installerFilename.toLowerCase();
  const targetPrefixLower = assetPrefix.toLowerCase();

  let sawOtherAppSha = false;
  for (const line of body.split(/\r?\n/)) {
    const lowerLine = line.toLowerCase();
    const match = line.match(/\b([0-9a-fA-F]{64})\b/);
    if (!match) continue;
    if (lowerLine.includes(targetNameLower) || lowerLine.includes(targetPrefixLower)) {
      return { sha256: match[1].toLowerCase(), sawOtherAppSha };
    }
    if (altPrefixes.some((p) => lowerLine.includes(p))) {
      sawOtherAppSha = true;
    }
  }

  if (!sawOtherAppSha) {
    const generic = body.match(/sha-?256[^0-9a-fA-F]{0,32}([0-9a-fA-F]{64})/i);
    if (generic) {
      return { sha256: generic[1].toLowerCase(), sawOtherAppSha: false };
    }
  }
  return { sha256: undefined, sawOtherAppSha };
}

export function validateReleaseManifest(
  raw: unknown,
  opts: {
    assetPrefix: string;
    repoOwner: string;
    repoName: string;
    fallbackReleasesUrl: string;
  }
): ManifestValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      code: 'manifest_invalid',
      error: 'Invalid release manifest: expected a JSON object from GitHub Releases.',
    };
  }

  const data = raw as RawReleaseManifestInput;
  if (data.draft === true) {
    return {
      ok: false,
      code: 'manifest_invalid',
      error: 'Invalid release manifest: latest release is still a draft and not publicly installable.',
    };
  }

  const rawTag = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
  if (!isValidSemverTag(rawTag)) {
    return {
      ok: false,
      code: 'manifest_invalid',
      error: rawTag
        ? `Invalid release manifest: malformed version tag "${rawTag}".`
        : 'Invalid release manifest: missing tag_name field.',
    };
  }

  const bodyStr = typeof data.body === 'string' ? data.body : '';
  const releaseName =
    typeof data.name === 'string' && data.name.trim() ? data.name.trim() : rawTag;
  const publishedAt =
    typeof data.published_at === 'string' && !Number.isNaN(Date.parse(data.published_at))
      ? data.published_at
      : '';
  const htmlUrl = isSafeGitHubHtmlUrl(data.html_url) ? data.html_url : opts.fallbackReleasesUrl;

  let matchedAsset: RawReleaseAsset | undefined;
  let assetMissing = false;
  let untrustedAssetUrlFound = false;

  if (Array.isArray(data.assets)) {
    const prefixLower = opts.assetPrefix.toLowerCase();
    for (const item of data.assets) {
      if (!item || typeof item !== 'object') continue;
      const asset = item as RawReleaseAsset;
      const name = typeof asset.name === 'string' ? asset.name.trim() : '';
      if (
        name.toLowerCase().startsWith(prefixLower) &&
        name.toLowerCase().endsWith('.exe') &&
        !name.includes('..')
      ) {
        if (asset.browser_download_url !== undefined) {
          if (isTrustedReleaseDownloadUrl(asset.browser_download_url)) {
            matchedAsset = asset;
            break;
          }
          untrustedAssetUrlFound = true;
        } else {
          matchedAsset = asset;
          break;
        }
      }
    }
    if (!matchedAsset) {
      assetMissing = true;
    }
  }

  if (untrustedAssetUrlFound && !matchedAsset) {
    return {
      ok: false,
      code: 'untrusted_url',
      error: 'Rejected release manifest: installer asset download URL is not a trusted HTTPS GitHub Releases URL.',
    };
  }

  const installerFilename = sanitizeInstallerFilename(
    matchedAsset?.name ?? data.installer_filename,
    rawTag,
    opts.assetPrefix
  );

  const candidateDownloadUrl =
    (typeof matchedAsset?.browser_download_url === 'string' && matchedAsset.browser_download_url) ||
    (typeof data.download_url === 'string' && data.download_url.trim()) ||
    `https://github.com/${opts.repoOwner}/${opts.repoName}/releases/download/${rawTag}/${installerFilename}`;

  if (!isTrustedReleaseDownloadUrl(candidateDownloadUrl)) {
    return {
      ok: false,
      code: 'untrusted_url',
      error: `Rejected release manifest: untrusted installer download URL (${installerFilename}).`,
    };
  }

  let expectedSha256: string | undefined;
  let sawOtherAppSha = false;
  if (data.expected_sha256 !== undefined && data.expected_sha256 !== null && data.expected_sha256 !== '') {
    const shaCheck = sanitizeExpectedSha256(data.expected_sha256);
    if (!shaCheck.valid) {
      return {
        ok: false,
        code: 'manifest_invalid',
        error: 'Invalid release manifest: malformed SHA-256 checksum (expected 64 hex characters).',
      };
    }
    expectedSha256 = shaCheck.value;
  } else if (bodyStr) {
    const extracted = extractExpectedSha256FromBody(bodyStr, installerFilename, opts.assetPrefix);
    expectedSha256 = extracted.sha256;
    sawOtherAppSha = extracted.sawOtherAppSha;
  }

  let warning: string | null = null;
  if (assetMissing) {
    warning = `Release ${rawTag} does not list ${installerFilename} in assets yet; download may return HTTP 404.`;
  } else if (!expectedSha256 && sawOtherAppSha) {
    warning = `SHA-256 checksum for ${installerFilename} was not found in release notes (only the companion installer hash is listed).`;
  }

  return {
    ok: true,
    manifest: {
      tagName: rawTag,
      name: releaseName,
      publishedAt,
      htmlUrl,
      body: bodyStr,
      downloadUrl: candidateDownloadUrl,
      installerFilename,
      expectedSha256,
      assetMissing,
      downloadUrlValid: true,
      sawOtherAppSha,
      warning,
    },
  };
}

export function formatHttpUpdateError(status: number, lang: 'ko' | 'en'): string {
  const isEn = lang === 'en';
  if (status === 404) {
    return isEn
      ? `GitHub HTTP status 404 (repository may be private or no public release is published yet)`
      : `GitHub HTTP status 404 (저장소가 비공개이거나 아직 공개 릴리스가 없습니다)`;
  }
  if (status === 403 || status === 429) {
    return isEn
      ? `GitHub HTTP status ${status} (API rate limit exceeded — please retry later)`
      : `GitHub HTTP status ${status} (API 요청 한도 초과 — 잠시 후 다시 시도하세요)`;
  }
  if (status >= 500) {
    return isEn
      ? `GitHub HTTP status ${status} (GitHub service temporarily unavailable)`
      : `GitHub HTTP status ${status} (GitHub 서버 일시 장애)`;
  }
  return `GitHub HTTP status ${status}`;
}

export function classifyUpdateError(rawMessage: string, lang: 'ko' | 'en'): ClassifiedUpdateError {
  const isEn = lang === 'en';
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (lower.includes('invalid release manifest') || lower.includes('malformed') || lower.includes('draft') || lower.includes('not valid json')) {
    return {
      code: 'manifest_invalid',
      title: isEn ? 'Release Manifest Validation Failed' : '릴리스 매니페스트 검증 실패',
      detail: msg,
      hint: isEn
        ? 'The update response was incomplete, corrupted, or altered by a proxy page. Please retry later or download manually from GitHub.'
        : '업데이트 응답 형식이 손상되었거나 프록시 안내 페이지가 반환되었습니다. 잠시 후 다시 시도하거나 GitHub에서 수동 다운로드하세요.',
    };
  }
  if (lower.includes('untrusted') || lower.includes('blocked untrusted redirect')) {
    return {
      code: 'untrusted_url',
      title: isEn ? 'Blocked Untrusted Download URL' : '신뢰할 수 없는 다운로드 경로 차단',
      detail: msg,
      hint: isEn
        ? 'Only verified HTTPS GitHub Releases and CDN redirect hosts are allowed.'
        : '공식 HTTPS GitHub Releases 및 서명된 CDN 호스트만 허용됩니다.',
    };
  }
  if (lower.includes('http status 404') || lower.includes('404')) {
    return {
      code: 'http_not_found',
      title: isEn ? 'Release Not Found (HTTP 404)' : '릴리스를 찾을 수 없음 (HTTP 404)',
      detail: msg,
      hint: isEn
        ? 'Ensure the repository is public and the target installer (.exe) is uploaded to the GitHub Release.'
        : '저장소가 공개 상태인지 및 해당 버전의 설치 파일(.exe)이 GitHub 릴리스에 업로드되었는지 확인하세요.',
    };
  }
  if (lower.includes('http status 403') || lower.includes('http status 429') || lower.includes('rate limit')) {
    return {
      code: 'http_rate_limit',
      title: isEn ? 'GitHub API Rate Limited' : 'GitHub API 요청 한도 초과',
      detail: msg,
      hint: isEn
        ? 'Wait a few minutes before retrying, or download directly from the GitHub Releases page.'
        : '잠시 후 다시 시도하거나 아래 GitHub 릴리스 페이지에서 직접 다운로드하세요.',
    };
  }
  if (lower.includes('sha-256') || lower.includes('sha256') || lower.includes('integrity')) {
    return {
      code: 'sha256_mismatch',
      title: isEn ? 'Installer Integrity Check Failed' : '설치 파일 무결성(SHA-256) 검증 실패',
      detail: msg,
      hint: isEn
        ? 'The downloaded file did not match the published SHA-256 hash and was discarded for safety.'
        : '다운로드된 파일이 공식 SHA-256 해시와 일치하지 않아 안전을 위해 삭제되었습니다. 다시 시도하세요.',
    };
  }
  if (lower.includes('mz signature') || lower.includes('pe executable') || lower.includes('corrupted executable')) {
    return {
      code: 'invalid_pe',
      title: isEn ? 'Corrupted Installer Download' : '설치 파일 손상 감지',
      detail: msg,
      hint: isEn
        ? 'The server did not return a valid Windows executable (.exe). Check proxy/antivirus interference.'
        : '올바른 Windows 실행 파일(.exe)이 수신되지 않았습니다. 네트워크·프록시·백신 차단을 확인하세요.',
    };
  }
  if (lower.includes('tls') || lower.includes('certificate') || lower.includes('12175')) {
    return {
      code: 'tls_error',
      title: isEn ? 'TLS / Certificate Error' : '보안 연결(TLS/인증서) 오류',
      detail: msg,
      hint: isEn
        ? 'Check Windows system date/time, root certificates, or corporate HTTPS inspection proxies.'
        : 'Windows 날짜/시간, 루트 인증서, 또는 사내 HTTPS 보안 프록시 설정을 확인하세요.',
    };
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort')) {
    return {
      code: 'timeout',
      title: isEn ? 'Connection Timed Out' : '연결 시간 초과',
      detail: msg,
      hint: isEn
        ? 'GitHub took too long to respond. Verify your internet connection and retry.'
        : 'GitHub 응답 시간이 초과되었습니다. 인터넷 연결 상태를 확인한 뒤 다시 시도하세요.',
    };
  }
  if (
    lower.includes('proxy') ||
    lower.includes('dns') ||
    lower.includes('cannot connect') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('connection reset')
  ) {
    return {
      code: 'proxy_network',
      title: isEn ? 'Network / Proxy Connection Error' : '네트워크 / 프록시 연결 실패',
      detail: msg,
      hint: isEn
        ? 'Check internet connectivity, VPN, firewall, or proxy settings.'
        : '인터넷 연결, VPN, 방화벽 또는 프록시 설정을 확인하세요.',
    };
  }
  if (lower.includes('destination path') || lower.includes('disk write') || lower.includes('finalize') || lower.includes('access denied')) {
    return {
      code: 'permission_disk',
      title: isEn ? 'Disk Write / Permission Error' : '디스크 쓰기 또는 권한 오류',
      detail: msg,
      hint: isEn
        ? 'Check free disk space, antivirus file locking, and folder write permissions.'
        : '디스크 여유 공간, 백신 파일 잠금 여부 및 폴더 쓰기 권한을 확인하세요.',
    };
  }
  if (lower.includes('rpc') || lower.includes('disconnect') || lower.includes('bridge')) {
    return {
      code: 'rpc_disconnected',
      title: isEn ? 'Desktop Host Communication Error' : '데스크톱 호스트 통신 오류',
      detail: msg,
      hint: isEn
        ? 'The update request timed out or lost contact with the native host. Please retry.'
        : '네이티브 호스트와 통신이 지연되거나 끊겼습니다. 다시 시도해 주세요.',
    };
  }
  if (lower.includes('launch installer') || lower.includes('win32 error')) {
    return {
      code: 'launch_failed',
      title: isEn ? 'Installer Launch Failed' : '설치 마법사 실행 실패',
      detail: msg,
      hint: isEn
        ? 'Windows policy, UAC, or antivirus may have blocked launching the installer.'
        : 'Windows 보안 정책, UAC 또는 백신에 의해 설치 마법사 실행이 차단되었을 수 있습니다.',
    };
  }
  if (lower.includes('http status 5')) {
    return {
      code: 'http_server',
      title: isEn ? 'GitHub Server Error' : 'GitHub 서버 일시 오류',
      detail: msg,
      hint: isEn
        ? 'GitHub Releases is temporarily unavailable. Please try again shortly.'
        : 'GitHub 릴리스 서버가 일시적으로 응답하지 않습니다. 잠시 후 다시 시도하세요.',
    };
  }
  return {
    code: 'unknown',
    title: isEn ? 'Update Failed' : '업데이트 오류',
    detail: msg || (isEn ? 'Unknown update failure.' : '알 수 없는 업데이트 오류가 발생했습니다.'),
    hint: isEn
      ? 'Please retry or download the installer manually from GitHub Releases.'
      : '다시 시도하거나 아래 GitHub 릴리스 페이지에서 수동으로 다운로드하세요.',
  };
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
