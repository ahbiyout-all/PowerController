import React, { useEffect, useState } from 'react';
import {
  APP_VERSION,
  APP_RELEASE_DATE,
  GITHUB_REPO_OWNER,
  GITHUB_REPO_NAME,
  GITHUB_REPO_URL,
  GITHUB_RELEASES_URL,
} from '../../types';
import {
  invokeCppHostRpc,
  isCppWebView2Runtime,
  NativeAppRole,
  subscribeCppHostEvents,
} from '../../utils/cppWebViewBridge';
import {
  SelfUpdateProgressState,
  SelfUpdateStage,
  isNewerVersion,
  isVersionSkipped,
} from '../../utils/updateHelpers';
import { ReleaseInfo, resolveUpdateAppMeta } from '../../hooks/useGitHubReleaseCheck';
import {
  AlertCircle,
  Download,
  ExternalLink,
  RefreshCw,
  Sparkles,
  Github,
  X,
} from 'lucide-react';
import {
  UpdateConfirmPanel,
  UpdateDeveloperFooterCard,
  UpdateProgressPanel,
  UpdateRepoInfoCard,
} from './UpdateModalSections';

export interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang?: 'ko' | 'en';
  appRole?: NativeAppRole | null;
  latestRelease?: ReleaseInfo | null;
  onRefresh?: () => void;
  isChecking?: boolean;
  checkError?: string | null;
  defaultConfirming?: boolean;
  onSkipVersion?: (tag: string) => void;
  skippedVersion?: string;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  onClose,
  lang = 'ko',
  appRole,
  latestRelease,
  onRefresh,
  isChecking = false,
  checkError = null,
  defaultConfirming = false,
  onSkipVersion,
  skippedVersion = '',
}) => {
  const [copied, setCopied] = useState(false);
  const [selfUpdateStage, setSelfUpdateStage] = useState<SelfUpdateStage>('idle');
  const [selfUpdateMsg, setSelfUpdateMsg] = useState('');
  const [progress, setProgress] = useState<SelfUpdateProgressState | null>(null);

  const appMeta = resolveUpdateAppMeta(appRole);
  const currentVer = `v${APP_VERSION}`;
  const latestVer = latestRelease?.tagName || `v${APP_VERSION}`;
  const hasUpdate = isNewerVersion(latestVer, APP_VERSION);
  const inDesktopRuntime = isCppWebView2Runtime();
  const isSkippedTag = Boolean(hasUpdate && isVersionSkipped(latestVer, skippedVersion));

  useEffect(() => {
    if (!isOpen) {
      setSelfUpdateStage('idle');
      setSelfUpdateMsg('');
      setProgress(null);
      return;
    }
    if (defaultConfirming && inDesktopRuntime && hasUpdate) {
      setSelfUpdateStage('confirming');
    }
  }, [isOpen, defaultConfirming, inDesktopRuntime, hasUpdate]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selfUpdateStage !== 'installing') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, selfUpdateStage, onClose]);

  useEffect(() => {
    if (!isOpen || !inDesktopRuntime) return;
    return subscribeCppHostEvents((payload) => {
      const ev = String(payload.event || '');
      if (ev === 'self_update_progress') {
        const stage = String(payload.stage || 'download');
        const percent = Number(payload.percent || 0);
        const bytesDownloaded = Number(payload.bytes_downloaded || 0);
        const totalBytes = Number(payload.total_bytes || 0);
        const message = String(payload.message || '');
        if (stage === 'error') {
          setSelfUpdateStage('error');
          setProgress(null);
          if (message) {
            setSelfUpdateMsg(message);
          }
          return;
        }
        setSelfUpdateStage('installing');
        setProgress({ stage, percent, bytesDownloaded, totalBytes, message });
        if (message) {
          setSelfUpdateMsg(message);
        }
      } else if (ev === 'self_update_finished') {
        const ok = Boolean(payload.ok);
        const restarted = Boolean(payload.restarted_to_installer);
        const declined = Boolean(payload.user_declined);
        const msg = String(payload.message || '');
        if (ok && restarted) {
          setSelfUpdateStage('launched');
          setProgress({
            stage: 'done',
            percent: 100,
            bytesDownloaded: 0,
            totalBytes: 0,
            message: msg,
          });
          setSelfUpdateMsg(
            lang === 'en'
              ? `Installer started. ${appMeta.appName} will close automatically and relaunch after updating.`
              : `설치 마법사가 시작되었습니다. ${appMeta.appName} 앱이 자동 종료되고 업데이트 완료 후 재시작됩니다.`
          );
        } else if (declined) {
          setSelfUpdateStage('idle');
          setProgress(null);
          setSelfUpdateMsg(
            msg || (lang === 'en' ? 'Self-update cancelled by user.' : '사용자 요청에 의해 셀프 업데이트가 취소되었습니다.')
          );
        } else {
          setSelfUpdateStage('error');
          setProgress(null);
          setSelfUpdateMsg(
            msg ||
              (lang === 'en'
                ? 'Self-update failed. Please retry or download manually from GitHub.'
                : '셀프 업데이트에 실패했습니다. 다시 시도하거나 아래 GitHub 직접 다운로드 버튼을 이용해 주세요.')
          );
        }
      }
    });
  }, [isOpen, inDesktopRuntime, lang, appMeta.appName]);

  if (!isOpen) return null;

  const releaseDate = latestRelease?.publishedAt
    ? new Date(latestRelease.publishedAt).toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : APP_RELEASE_DATE;

  const installerFilename = latestRelease?.installerFilename || `${appMeta.assetPrefix}${latestVer}.exe`;
  const downloadUrl =
    latestRelease?.downloadUrl ||
    `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/download/${latestVer}/${installerFilename}`;
  const repoFullUrl = GITHUB_REPO_URL;
  const releasesFullUrl = GITHUB_RELEASES_URL;

  const handleCopyRepoUrl = () => {
    void navigator.clipboard.writeText(repoFullUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirmAndSelfUpdate = async () => {
    if (!inDesktopRuntime) return;
    setSelfUpdateStage('installing');
    setProgress({
      stage: 'download',
      percent: 5,
      bytesDownloaded: 0,
      totalBytes: 0,
      message: '',
    });
    setSelfUpdateMsg(
      lang === 'en'
        ? `Downloading and verifying ${installerFilename} over HTTPS...`
        : `"${installerFilename}" 공식 설치 파일을 HTTPS로 다운로드하고 무결성(PE/SHA-256)을 검증하는 중입니다...`
    );

    const res = await invokeCppHostRpc<{
      id: string;
      ok: boolean;
      async_started?: boolean;
      user_declined?: boolean;
      restarted_to_installer?: boolean;
      stage?: string;
      message?: string;
    }>(
      'perform_self_update',
      {
        tag_name: latestVer,
        download_url: downloadUrl,
        installer_filename: installerFilename,
        asset_prefix: appMeta.assetPrefix,
        relaunch_app: appMeta.relaunchApp,
        expected_sha256: latestRelease?.expectedSha256 || '',
        user_confirmed: true,
        silent_install: true,
      },
      180000
    );

    if (res?.ok && res.async_started) {
      return;
    }

    if (res?.ok && res.restarted_to_installer) {
      setSelfUpdateStage('launched');
      setProgress({ stage: 'done', percent: 100, bytesDownloaded: 0, totalBytes: 0, message: '' });
      setSelfUpdateMsg(
        lang === 'en'
          ? `Installer started. ${appMeta.appName} will close automatically and relaunch after updating.`
          : `설치 마법사가 시작되었습니다. ${appMeta.appName} 앱이 자동 종료되고 업데이트 완료 후 재시작됩니다.`
      );
    } else if (res?.user_declined) {
      setSelfUpdateStage('idle');
      setProgress(null);
      setSelfUpdateMsg(
        lang === 'en' ? 'Self-update cancelled by user.' : '사용자 요청에 의해 셀프 업데이트가 취소되었습니다.'
      );
    } else {
      setSelfUpdateStage('error');
      setProgress(null);
      setSelfUpdateMsg(
        res?.message ||
          (lang === 'en'
            ? 'Self-update failed. Please download manually from GitHub.'
            : '셀프 업데이트에 실패했습니다. 아래 GitHub 직접 다운로드 버튼을 이용해 주세요.')
      );
    }
  };

  return (
    <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-label={
          hasUpdate
            ? lang === 'en'
              ? `${appMeta.appName} ${latestVer} Update Available`
              : `${appMeta.appName} ${latestVer} 새 업데이트`
            : lang === 'en'
            ? `${appMeta.appName} Version Information`
            : `${appMeta.appName} 버전 및 업데이트 정보`
        }
      >
        <div className="bg-slate-950 border-b border-slate-800 p-5 text-white flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-white/90 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  {hasUpdate
                    ? lang === 'en' ? 'New Update Available' : '새 업데이트 발견'
                    : lang === 'en' ? 'Version Information' : '버전 및 업데이트 정보'}
                </span>
              </div>
              <h2 className="text-lg font-bold text-white mt-1 flex items-center gap-1.5 tabular-nums">
                {appMeta.appName} {hasUpdate ? latestVer : currentVer}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={selfUpdateStage === 'installing'}
            className="z-10 p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/20 transition cursor-pointer disabled:opacity-40"
            aria-label={lang === 'en' ? 'Close' : '닫기'}
            title={lang === 'en' ? 'Close' : '닫기'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs sm:text-sm">
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-slate-400 block">
                {lang === 'en' ? 'Installed Version' : '현재 설치된 버전'}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-slate-200 font-mono">{currentVer}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                  {lang === 'en' ? 'Current' : '현재 앱'}
                </span>
              </div>
            </div>

            <div className="space-y-1 border-l border-slate-800/80 pl-3">
              <span className="text-[11px] font-semibold text-slate-400 block">
                {lang === 'en' ? 'Latest Release Version' : 'GitHub 최신 릴리스'}
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-base font-bold font-mono ${hasUpdate ? 'text-emerald-400' : 'text-blue-400'}`}>
                  {latestVer}
                </span>
                {hasUpdate ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700 font-bold">
                    {lang === 'en' ? 'New' : '최신 버전'}
                  </span>
                ) : checkError ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700 font-bold">
                    {lang === 'en' ? 'Check Failed' : '확인 실패'}
                  </span>
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-700">
                    {lang === 'en' ? 'Up to date' : '최신 상태'}
                  </span>
                )}
                {isSkippedTag && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 border border-amber-500/40 font-semibold">
                    {lang === 'en' ? 'Skipped on startup' : '자동 알림 건너뜀'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {checkError && selfUpdateStage !== 'error' && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700/80 text-rose-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-bold text-rose-300">
                  {lang === 'en'
                    ? 'Could not reach GitHub Releases'
                    : 'GitHub 릴리스 확인에 실패했습니다'}
                </p>
                <p className="text-[11px] font-mono break-all opacity-90">{checkError}</p>
                <p className="text-[11px] opacity-80 leading-relaxed">
                  {lang === 'en'
                    ? 'If the repository is private, has no published release yet (HTTP 404), or a proxy/TLS firewall is blocking access, auto-update cannot fetch the installer.'
                    : '저장소가 비공개이거나 아직 배포된 공식 릴리스가 없는 경우(HTTP 404), 또는 프록시/보안 프로그램이 차단 중인 경우 자동 업데이트를 시작할 수 없습니다.'}
                </p>
              </div>
            </div>
          )}

          {inDesktopRuntime && hasUpdate && selfUpdateStage === 'confirming' && (
            <UpdateConfirmPanel
              lang={lang}
              currentVer={currentVer}
              latestVer={latestVer}
              installerFilename={installerFilename}
              expectedSha256={latestRelease?.expectedSha256}
              relaunchApp={appMeta.relaunchApp}
              onSkipVersion={onSkipVersion}
              onCancel={() => setSelfUpdateStage('idle')}
              onConfirm={handleConfirmAndSelfUpdate}
            />
          )}

          {(selfUpdateStage === 'installing' ||
            selfUpdateStage === 'launched' ||
            selfUpdateStage === 'error' ||
            (selfUpdateStage === 'idle' && selfUpdateMsg)) && (
            <UpdateProgressPanel
              lang={lang}
              selfUpdateStage={selfUpdateStage}
              selfUpdateMsg={selfUpdateMsg}
              progress={progress}
              inDesktopRuntime={inDesktopRuntime}
              hasUpdate={hasUpdate}
              onRetry={() => setSelfUpdateStage('confirming')}
            />
          )}

          <UpdateRepoInfoCard
            lang={lang}
            repoFullUrl={repoFullUrl}
            releasesFullUrl={releasesFullUrl}
            releaseDate={releaseDate}
            copied={copied}
            onCopyRepoUrl={handleCopyRepoUrl}
          />

          <div className="space-y-1.5">
            <span className="font-semibold text-slate-300 text-xs block">
              {lang === 'en' ? 'Release Details & Changelog' : '주요 변경 내역 및 패치 노트'}
            </span>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 max-h-36 overflow-y-auto font-mono whitespace-pre-wrap leading-relaxed shadow-inner">
              {latestRelease?.body ||
                (lang === 'en'
                  ? `• Official Windows Installer (Inno Setup 6) release.\n• C++20 Win32 + WebView2 verified self-update with user confirmation.\n• Multi-level silent process force kill & file unlock pipeline.\n• Single Source of Truth versioning synchronization (v${APP_VERSION}).`
                  : `• Windows 공식 설치 마법사(Inno Setup 6) 릴리스.\n• 사용자 확인 후 무결성 검증(PE/SHA-256) 및 자동 재시작 셀프 업데이트 지원.\n• 원격 무인 설치 시 프로세스 무음 강제 종료 및 파일 락 자동 해제.\n• 3단계 SemVer 규약 및 버전 정보 일괄 동기화(v${APP_VERSION}).`)}
            </div>
          </div>

          <UpdateDeveloperFooterCard lang={lang} />
        </div>

        <div className="p-4 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row gap-2.5">
          {inDesktopRuntime && hasUpdate ? (
            <button
              type="button"
              onClick={() => setSelfUpdateStage('confirming')}
              disabled={selfUpdateStage === 'installing' || selfUpdateStage === 'launched' || selfUpdateStage === 'confirming'}
              className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-center text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {lang === 'en' ? `Review & Confirm Update (${latestVer})` : `확인 후 셀프 업데이트 (${latestVer})`}
              </span>
            </button>
          ) : (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-center text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {lang === 'en'
                  ? `Download Windows Installer (${installerFilename})`
                  : `Windows 공식 설치 프로그램 다운로드 (${installerFilename})`}
              </span>
            </a>
          )}

          <div className="flex gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isChecking || selfUpdateStage === 'installing'}
                className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition text-xs font-semibold flex items-center gap-1.5 border border-slate-700 disabled:opacity-50 cursor-pointer"
                title={lang === 'en' ? 'Check for updates again' : '업데이트 다시 확인'}
                aria-label={lang === 'en' ? 'Check for updates again' : '업데이트 다시 확인'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin text-blue-400' : ''}`} />
                <span className="hidden sm:inline">{lang === 'en' ? 'Check Again' : '다시 확인'}</span>
              </button>
            )}

            <a
              href={latestRelease?.htmlUrl || releasesFullUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition text-xs font-semibold flex items-center gap-1.5 border border-slate-700"
            >
              <Github className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'GitHub' : '깃허브'}</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>

            <button
              type="button"
              onClick={onClose}
              disabled={selfUpdateStage === 'installing'}
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition text-xs font-medium border border-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {lang === 'en' ? 'Close' : '닫기'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
