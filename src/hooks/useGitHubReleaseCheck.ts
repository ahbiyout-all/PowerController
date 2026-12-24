import { useState, useEffect, useCallback } from 'react';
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
  isNewerVersion,
  isVersionSkipped,
  loadAutoUpdatePrefs,
  saveAutoUpdatePrefs,
  shouldAutoOpenUpdateModal,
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
}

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

export function useGitHubReleaseCheck(autoOpenOnDetect = false, appRole?: NativeAppRole | null) {
  const [latestRelease, setLatestRelease] = useState<ReleaseInfo | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [confirmOnOpen, setConfirmOnOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [autoUpdatePrefs, setAutoUpdatePrefs] = useState<AutoUpdatePrefs>(() => loadAutoUpdatePrefs());

  const meta = resolveUpdateAppMeta(appRole);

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

  const applyExternalRelease = useCallback((release: ReleaseInfo, openConfirm = true) => {
    setLatestRelease(release);
    const newer = isNewerVersion(release.tagName, APP_VERSION);
    setHasUpdate(newer);
    setDismissed(false);
    if (newer) {
      setConfirmOnOpen(openConfirm);
      setShowModal(true);
    }
  }, []);

  const checkUpdate = useCallback(
    async (isManualCheck = true) => {
      setIsChecking(true);
      try {
        const currentPrefs = loadAutoUpdatePrefs();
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
          }>('check_for_updates', { asset_prefix: meta.assetPrefix }, 15000);

          if (rpc?.ok && rpc.latest_tag) {
            const release: ReleaseInfo = {
              tagName: rpc.latest_tag,
              name: rpc.release_name || rpc.latest_tag,
              publishedAt: rpc.published_at || '',
              htmlUrl: rpc.html_url || GITHUB_RELEASES_URL,
              body: rpc.body || '',
              downloadUrl: rpc.download_url,
              installerFilename: rpc.installer_filename,
              expectedSha256: rpc.expected_sha256,
            };
            setLatestRelease(release);
            const newer = Boolean(rpc.update_available || isNewerVersion(rpc.latest_tag, APP_VERSION));
            setHasUpdate(newer);
            if (newer) {
              const skipped = !isManualCheck && isVersionSkipped(rpc.latest_tag, currentPrefs.skippedVersion);
              setDismissed(skipped);
              if (
                shouldAutoOpenUpdateModal({
                  autoOpenOnDetect,
                  autoCheckOnStartup: currentPrefs.autoCheckOnStartup,
                  latestTag: rpc.latest_tag,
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
            return;
          }
        }

        const res = await fetch(
          `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`,
          {
            headers: { Accept: 'application/vnd.github.v3+json' },
          }
        );
        if (res.ok) {
          const data = await res.json();
          const tag = (data.tag_name || '').trim();
          const exeAsset = Array.isArray(data.assets)
            ? data.assets.find(
                (a: { name?: string }) =>
                  typeof a?.name === 'string' &&
                  a.name.startsWith(meta.assetPrefix) &&
                  a.name.toLowerCase().endsWith('.exe')
              )
            : undefined;
          const release: ReleaseInfo = {
            tagName: tag,
            name: data.name || tag,
            publishedAt: data.published_at || '',
            htmlUrl: data.html_url || GITHUB_RELEASES_URL,
            body: data.body || '',
            installerFilename: exeAsset?.name || `${meta.assetPrefix}${tag}.exe`,
            downloadUrl:
              exeAsset?.browser_download_url ||
              `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/download/${tag}/${meta.assetPrefix}${tag}.exe`,
          };
          setLatestRelease(release);
          const newer = isNewerVersion(tag, APP_VERSION);
          setHasUpdate(newer);
          if (newer) {
            const skipped = !isManualCheck && isVersionSkipped(tag, currentPrefs.skippedVersion);
            setDismissed(skipped);
            if (
              shouldAutoOpenUpdateModal({
                autoOpenOnDetect,
                autoCheckOnStartup: currentPrefs.autoCheckOnStartup,
                latestTag: tag,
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
        }
      } catch {
        // Offline or rate limited - ignore silently
      } finally {
        setIsChecking(false);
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
