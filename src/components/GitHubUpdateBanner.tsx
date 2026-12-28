import React, { useEffect } from 'react';
import { APP_VERSION, GITHUB_RELEASES_URL } from '../types';
import { NativeAppRole } from '../utils/cppWebViewBridge';
import { isSafeGitHubHtmlUrl } from '../utils/updateHelpers';
import {
  ReleaseInfo,
  resolveUpdateAppMeta,
  isNewer,
  useGitHubReleaseCheck,
} from '../hooks/useGitHubReleaseCheck';
import { UpdateModal } from './update/UpdateModal';

export { type ReleaseInfo, resolveUpdateAppMeta, isNewer, useGitHubReleaseCheck, UpdateModal };

export const GitHubUpdateBanner: React.FC<{
  lang?: 'ko' | 'en';
  appRole?: NativeAppRole | null;
}> = ({ lang = 'ko', appRole }) => {
  const {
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
    skipVersion,
    appMeta,
  } = useGitHubReleaseCheck(true, appRole);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOpenModal = () => {
      setConfirmOnOpen(true);
      setShowModal(true);
      void checkUpdate(true);
    };
    window.addEventListener('power:open-update-modal', onOpenModal);
    return () => window.removeEventListener('power:open-update-modal', onOpenModal);
  }, [checkUpdate, setConfirmOnOpen, setShowModal]);

  return (
    <>
      {hasUpdate && !dismissed && latestRelease && (
        <div
          role="status"
          aria-live="polite"
          className="bg-blue-700 text-white px-4 py-2 text-xs flex items-center justify-between border-b border-blue-600 z-40 relative"
        >
          <div className="flex items-center gap-2">
            <span className="font-semibold tabular-nums">
              [{appMeta.appName}]{' '}
              {lang === 'en'
                ? `New update available: ${latestRelease.tagName} (Current: v${APP_VERSION})`
                : `새로운 최신 버전이 출시되었습니다: ${latestRelease.tagName} (현재 실행 중: v${APP_VERSION})`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setConfirmOnOpen(true);
                setShowModal(true);
              }}
              className="px-2.5 py-1 rounded bg-white text-indigo-700 font-bold hover:bg-slate-100 transition shadow-sm text-[11px] cursor-pointer whitespace-nowrap"
            >
              {lang === 'en' ? 'Update & Confirm' : '업데이트 확인 / 설치'}
            </button>
            <a
              href={isSafeGitHubHtmlUrl(latestRelease.htmlUrl) ? latestRelease.htmlUrl : GITHUB_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded bg-white/20 hover:bg-white/30 text-white font-medium transition text-[11px] whitespace-nowrap"
            >
              GitHub ➔
            </a>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              title={lang === 'en' ? 'Dismiss' : '닫기'}
              aria-label={lang === 'en' ? 'Dismiss update banner' : '업데이트 배너 닫기'}
              className="p-1 hover:bg-white/20 rounded text-white/80 hover:text-white transition cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <UpdateModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setConfirmOnOpen(false);
        }}
        lang={lang}
        appRole={appRole}
        latestRelease={latestRelease}
        onRefresh={() => checkUpdate(true)}
        isChecking={isChecking}
        checkError={checkError}
        manifestWarning={manifestWarning}
        defaultConfirming={confirmOnOpen}
        onSkipVersion={skipVersion}
        skippedVersion={autoUpdatePrefs.skippedVersion}
      />
    </>
  );
};
