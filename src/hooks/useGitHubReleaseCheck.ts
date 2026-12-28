import { useState, useEffect, useCallback, useRef } from 'react';
import {
  APP_VERSION,
  GITHUB_REPO_OWNER,
  GITHUB_REPO_NAME,
  GITHUB_RELEASES_URL,
} from '../types';
import {
  detectNativeAppRole,
  invokeCppHostRpc,
  isCppWebView2Runtime,
  NativeAppRole,
  postCppHostRpc,
} from '../utils/cppWebViewBridge';
import {
  AutoUpdatePrefs,
  AutoUpdateStatusSnapshot,
  UPDATE_STATUS_SYNC_EVENT,
  formatHttpUpdateError,
  isNewerVersion,
  isVersionSkipped,
  loadAutoUpdatePrefs,
  saveAutoUpdatePrefs,
  shouldAutoOpenUpdateModal,
  validateReleaseManifest,
} from '../utils/updateHelpers';

export interface ReleaseInfo {
  tagName: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  body: string;
  downloadUrl?: string;
  installerFilename?: string;
  expectedSha256?: string;
  assetMissing?: boolean;
  manifestWarning?: string | null;
}

const FETCH_TIMEOUT_MS = 12000;

export function resolveUpdateAppMeta(appRole?: NativeAppRole | null) {
  const effectiveRole: NativeAppRole = appRole || detectNativeAppRole() || 'client';
  if (effectiveRole === 'scheduler') {
    return {
      role: effectiveRole,
      appName: 'PowerNetworkScheduler',
      assetPrefix: 'PowerNetworkScheduler_Setup_',
      relaunchApp: 'PowerNetworkScheduler.exe',
    };
  }
  return {
    role: effectiveRole,
    appName: 'PowerController',
    assetPrefix: 'PowerController_Setup_',
    relaunchApp: 'PowerController.exe',
  };
}

export const isNewer = isNewerVersion;

function emitUpdateStatus(snapshot: AutoUpdateStatusSnapshot) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(UPDATE_STATUS_SYNC_EVENT, { detail: snapshot }));
  } catch {
    // Ignore CustomEvent failures in restricted runtimes
  }
}

export function useGitHubReleaseCheck(autoOpenOnDetect = false, appRole?: NativeAppRole | null) {
  const [latestRelease, setLatestRelease] = useState<ReleaseInfo | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [manifestWarning, setManifestWarning] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [confirmOnOpen, setConfirmOnOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [autoUpdatePrefs, setAutoUpdatePrefs] = useState<AutoUpdatePrefs>(() => loadAutoUpdatePrefs());

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const meta = resolveUpdateAppMeta(appRole);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    emitUpdateStatus({
      isChecking,
      hasUpdate,
      latestTag: latestRelease?.tagName || '',
      checkError,
      manifestWarning,
    });
  }, [isChecking, hasUpdate, latestRelease, checkError, manifestWarning]);

  useEffect(() => {
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_auto_update_check', { enabled: autoUpdatePrefs.autoCheckOnStartup });
    }
  }, [autoUpdatePrefs.autoCheckOnStartup]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPrefsChanged = () => {
      setAutoUpdatePrefs(loadAutoUpdatePrefs());
    };
    window.addEventListener('power:auto-update-prefs-changed', onPrefsChanged);
    return () => window.removeEventListener('power:auto-update-prefs-changed', onPrefsChanged);
  }, []);

  const setAutoCheckOnStartup = useCallback((enabled: boolean) => {
    const next = saveAutoUpdatePrefs({ autoCheckOnStartup: enabled });
    setAutoUpdatePrefs(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('power:auto-update-prefs-changed'));
    }
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_auto_update_check', { enabled });
    }
  }, []);

  const skipVersion = useCallback((tag: string) => {
    const next = saveAutoUpdatePrefs({ skippedVersion: tag });
    setAutoUpdatePrefs(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('power:auto-update-prefs-changed'));
    }
    setDismissed(true);
    setShowModal(false);
    setConfirmOnOpen(false);
  }, []);

  const clearSkippedVersion = useCallback(() => {
    const next = saveAutoUpdatePrefs({ skippedVersion: '' });
    setAutoUpdatePrefs(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('power:auto-update-prefs-changed'));
    }
    setDismissed(false);
  }, []);

  const applyExternalRelease = useCallback(
    (release: ReleaseInfo, openConfirm = true) => {
      const validation = validateReleaseManifest(
        {
          tag_name: release.tagName,
          name: release.name,
          published_at: release.publishedAt,
          html_url: release.htmlUrl,
          body: release.body,
          download_url: release.downloadUrl,
          installer_filename: release.installerFilename,
          expected_sha256: release.expectedSha256,
        },
        {
          assetPrefix: meta.assetPrefix,
          repoOwner: GITHUB_REPO_OWNER,
          repoName: GITHUB_REPO_NAME,
          fallbackReleasesUrl: GITHUB_RELEASES_URL,
        }
      );

      if (!validation.ok) {
        setCheckError((validation as { ok: false; error: string }).error);
        setManifestWarning(null);
        setHasUpdate(false);
        setLatestRelease(null);
        setDismissed(false);
        setConfirmOnOpen(false);
        setShowModal(true);
        return;
      }

      const m = validation.manifest;
      setCheckError(null);
      setManifestWarning(m.warning);
      setLatestRelease({
        tagName: m.tagName,
        name: m.name,
        publishedAt: m.publishedAt,
        htmlUrl: m.htmlUrl,
        body: m.body,
        downloadUrl: m.downloadUrl,
        installerFilename: m.installerFilename,
        expectedSha256: m.expectedSha256,
        assetMissing: m.assetMissing,
        manifestWarning: m.warning,
      });

      const newer = isNewerVersion(m.tagName, APP_VERSION);
      setHasUpdate(newer);
      setDismissed(false);
      if (newer) {
        setConfirmOnOpen(openConfirm);
        setShowModal(true);
      }
    },
    [meta.assetPrefix]
  );

  const checkUpdate = useCallback(
    async (isManualCheck = true) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setIsChecking(true);
      setCheckError(null);
      setManifestWarning(null);

      let nativeError: string | null = null;
      const validationOpts = {
        assetPrefix: meta.assetPrefix,
        repoOwner: GITHUB_REPO_OWNER,
        repoName: GITHUB_REPO_NAME,
        fallbackReleasesUrl: GITHUB_RELEASES_URL,
      };

      const applyValidatedManifest = (
        m: ReturnType<typeof validateReleaseManifest> extends infer R
          ? R extends { ok: true; manifest: infer M }
            ? M
            : never
          : never,
        rpcUpdateAvailable?: boolean
      ) => {
        const currentPrefs = loadAutoUpdatePrefs();
        const release: ReleaseInfo = {
          tagName: m.tagName,
          name: m.name,
          publishedAt: m.publishedAt,
          htmlUrl: m.htmlUrl,
          body: m.body,
          downloadUrl: m.downloadUrl,
          installerFilename: m.installerFilename,
          expectedSha256: m.expectedSha256,
          assetMissing: m.assetMissing,
          manifestWarning: m.warning,
        };
        if (!mountedRef.current) return;
        setCheckError(null);
        setManifestWarning(m.warning);
        setLatestRelease(release);
        const newer = Boolean(
          (rpcUpdateAvailable && isNewerVersion(m.tagName, APP_VERSION)) ||
            isNewerVersion(m.tagName, APP_VERSION)
        );
        setHasUpdate(newer);
        if (newer) {
          const skipped = !isManualCheck && isVersionSkipped(m.tagName, currentPrefs.skippedVersion);
          setDismissed(skipped);
          if (
            shouldAutoOpenUpdateModal({
              autoOpenOnDetect,
              autoCheckOnStartup: currentPrefs.autoCheckOnStartup,
              latestTag: m.tagName,
              currentVersion: APP_VERSION,
              skippedVersion: currentPrefs.skippedVersion,
              isManualCheck,
            })
          ) {
            setConfirmOnOpen(true);
            setShowModal(true);
          }
        } else {
          setDismissed(false);
        }
      };

      try {
        if (isCppWebView2Runtime()) {
          const rpc = await invokeCppHostRpc<{
            id: string;
            ok: boolean;
            update_available?: boolean;
            latest_tag?: string;
            release_name?: string;
            published_at?: string;
            html_url?: string;
            download_url?: string;
            installer_filename?: string;
            expected_sha256?: string;
            body?: string;
            message?: string;
          }>('check_for_updates', { asset_prefix: meta.assetPrefix }, 15000);

          if (rpc?.ok && rpc.latest_tag) {
            const rpcCheck = validateReleaseManifest(
              {
                tag_name: rpc.latest_tag,
                name: rpc.release_name,
                published_at: rpc.published_at,
                html_url: rpc.html_url,
                body: rpc.body,
                download_url: rpc.download_url,
                installer_filename: rpc.installer_filename,
                expected_sha256: rpc.expected_sha256,
              },
              validationOpts
            );
            if (rpcCheck.ok) {
              // Dual-installer isolation flag propagated from manifest validation (sawOtherAppSha)
              void rpcCheck.manifest.sawOtherAppSha;
              applyValidatedManifest(rpcCheck.manifest, rpc.update_available);
              return;
            }
            nativeError = (rpcCheck as { ok: false; error: string }).error;
          } else if (rpc && !rpc.ok && rpc.message) {
            nativeError = rpc.message;
          } else if (rpc === null) {
            nativeError = 'Native host RPC timed out while checking for updates';
          }
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller
          ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
          : null;
        let res: Response;
        try {
          res = await fetch(
            `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`,
            {
              headers: { Accept: 'application/vnd.github.v3+json' },
              signal: controller?.signal,
            }
          );
        } finally {
          if (timeoutId !== null) clearTimeout(timeoutId);
        }

        if (!res.ok) {
          const lang: 'ko' | 'en' =
            typeof document !== 'undefined' && document.documentElement.lang?.startsWith('en')
              ? 'en'
              : 'ko';
          const fallbackHttpMsg = formatHttpUpdateError(res.status, lang) || `GitHub HTTP status ${res.status}`;
          if (mountedRef.current) {
            setHasUpdate(false);
            setCheckError(nativeError || fallbackHttpMsg);
          }
          return;
        }

        let data: unknown;
        try {
          data = await res.json();
        } catch {
          if (mountedRef.current) {
            setHasUpdate(false);
            setCheckError(
              nativeError || 'Invalid release manifest: GitHub response was not valid JSON.'
            );
          }
          return;
        }

        const manifestCheck = validateReleaseManifest(data, validationOpts);
        if (!manifestCheck.ok) {
          if (mountedRef.current) {
            setHasUpdate(false);
            setLatestRelease(null);
            setCheckError(nativeError || (manifestCheck as { ok: false; error: string }).error);
          }
          return;
        }

        applyValidatedManifest(manifestCheck.manifest);
      } catch (err) {
        if (!mountedRef.current) return;
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
        const errMsg = isAbort
          ? 'Request timed out while checking GitHub Releases'
          : err instanceof Error && err.message
          ? err.message
          : 'Network error while checking GitHub Releases';
        setHasUpdate(false);
        setCheckError(nativeError || errMsg);
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setIsChecking(false);
        }
      }
    },
    [autoOpenOnDetect, meta.assetPrefix]
  );

  useEffect(() => {
    if (autoUpdatePrefs.autoCheckOnStartup) {
      void checkUpdate(false);
    }
  }, [checkUpdate, autoUpdatePrefs.autoCheckOnStartup]);

  return {
    latestRelease,
    hasUpdate,
    isChecking,
    checkError,
    manifestWarning,
    showModal,
    setShowModal,
    confirmOnOpen,
    setConfirmOnOpen,
    dismissed,
    setDismissed,
    checkUpdate,
    autoUpdatePrefs,
    setAutoCheckOnStartup,
    skipVersion,
    clearSkippedVersion,
    applyExternalRelease,
    appMeta: meta,
  };
}
