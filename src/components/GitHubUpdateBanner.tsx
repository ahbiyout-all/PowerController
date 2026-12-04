import React, { useState, useEffect, useCallback } from 'react';
import {
  APP_VERSION,
  APP_RELEASE_DATE,
  DEVELOPER_NAME,
  COPYRIGHT_OWNER,
  GITHUB_REPO_OWNER,
  GITHUB_PROFILE_URL,
  GITHUB_REPO_NAME,
  GITHUB_REPO_URL,
  GITHUB_RELEASES_URL,
  OFFICIAL_BLOG_URL,
  COMPANY_URL,
  COMPANY_NAME_KO,
  COMPANY_NAME_EN
} from '../types';
import { detectNativeAppRole, invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole } from '../utils/cppWebViewBridge';
import {
  Download,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  Sparkles,
  ShieldCheck,
  Clock,
  Github,
  X,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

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

function parseSemver(ver: string): number[] {
  const clean = ver.replace(/^[vV]/, '').trim();
  const parts = clean.split('.').map(p => parseInt(p, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3);
}

export function isNewer(latestVer: string, currentVer: string): boolean {
  const l = parseSemver(latestVer);
  const c = parseSemver(currentVer);
  for (let i = 0; i < 3; i++) {
    if (l[i] > c[i]) return true;
    if (l[i] < c[i]) return false;
  }
  return false;
}

export function useGitHubReleaseCheck(autoOpenOnDetect = false, appRole?: NativeAppRole | null) {
  const [latestRelease, setLatestRelease] = useState<ReleaseInfo | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const meta = resolveUpdateAppMeta(appRole);

  const checkUpdate = useCallback(async () => {
    setIsChecking(true);
    try {
      // Prefer native WinHTTP check inside C++20 WebView2 desktop runtime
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
          if (rpc.update_available || isNewer(rpc.latest_tag, APP_VERSION)) {
            setHasUpdate(true);
            setDismissed(false);
            if (autoOpenOnDetect) setShowModal(true);
          } else {
            setHasUpdate(false);
          }
          return;
        }
      }

      const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`, {
        headers: { Accept: 'application/vnd.github.v3+json' },
      });
      if (res.ok) {
        const data = await res.json();
        const tag = (data.tag_name || '').trim();
        const exeAsset = Array.isArray(data.assets)
          ? data.assets.find((a: { name?: string }) =>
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
        if (isNewer(tag, APP_VERSION)) {
          setHasUpdate(true);
          setDismissed(false);
          if (autoOpenOnDetect) setShowModal(true);
        } else {
          setHasUpdate(false);
        }
      }
    } catch {
      // Offline or rate limited - ignore silently
    } finally {
      setIsChecking(false);
    }
  }, [autoOpenOnDetect, meta.assetPrefix]);

  useEffect(() => {
    checkUpdate();
  }, [checkUpdate]);

  return {
    latestRelease,
    hasUpdate,
    isChecking,
    showModal,
    setShowModal,
    dismissed,
    setDismissed,
    checkUpdate,
    appMeta: meta,
  };
}

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang?: 'ko' | 'en';
  appRole?: NativeAppRole | null;
  latestRelease?: ReleaseInfo | null;
  onRefresh?: () => void;
  isChecking?: boolean;
}

type SelfUpdateStage = 'idle' | 'confirming' | 'installing' | 'launched' | 'error';

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  onClose,
  lang = 'ko',
  appRole,
  latestRelease,
  onRefresh,
  isChecking = false
}) => {
  const [copied, setCopied] = useState(false);
  const [selfUpdateStage, setSelfUpdateStage] = useState<SelfUpdateStage>('idle');
  const [selfUpdateMsg, setSelfUpdateMsg] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setSelfUpdateStage('idle');
      setSelfUpdateMsg('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const appMeta = resolveUpdateAppMeta(appRole);
  const currentVer = `v${APP_VERSION}`;
  const latestVer = latestRelease?.tagName || `v${APP_VERSION}`;
  const hasUpdate = isNewer(latestVer, APP_VERSION);
  const releaseDate = latestRelease?.publishedAt
    ? new Date(latestRelease.publishedAt).toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    : APP_RELEASE_DATE;

  const installerFilename = latestRelease?.installerFilename || `${appMeta.assetPrefix}${latestVer}.exe`;
  const downloadUrl =
    latestRelease?.downloadUrl ||
    `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/download/${latestVer}/${installerFilename}`;
  const repoFullUrl = GITHUB_REPO_URL;
  const releasesFullUrl = GITHUB_RELEASES_URL;
  const inDesktopRuntime = isCppWebView2Runtime();

  const handleCopyRepoUrl = () => {
    navigator.clipboard.writeText(repoFullUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirmAndSelfUpdate = async () => {
    if (!inDesktopRuntime) return;
    setSelfUpdateStage('installing');
    setSelfUpdateMsg(
      lang === 'en'
        ? `Downloading and verifying ${installerFilename} over HTTPS...`
        : `"${installerFilename}" 공식 설치 파일을 HTTPS로 다운로드하고 무결성(PE/SHA-256)을 검증하는 중입니다...`
    );

    const res = await invokeCppHostRpc<{
      id: string;
      ok: boolean;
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
      120000
    );

    if (res?.ok && res.restarted_to_installer) {
      setSelfUpdateStage('launched');
      setSelfUpdateMsg(
        lang === 'en'
          ? `Installer started. ${appMeta.appName} will close automatically and relaunch after updating.`
          : `설치 마법사가 시작되었습니다. ${appMeta.appName} 앱이 자동 종료되고 업데이트 완료 후 재시작됩니다.`
      );
    } else if (res?.user_declined) {
      setSelfUpdateStage('idle');
      setSelfUpdateMsg(
        lang === 'en'
          ? 'Self-update cancelled by user.'
          : '사용자 요청에 의해 셀프 업데이트가 취소되었습니다.'
      );
    } else {
      setSelfUpdateStage('error');
      setSelfUpdateMsg(
        res?.message ||
          (lang === 'en'
            ? 'Self-update failed. Please download manually from GitHub.'
            : '셀프 업데이트에 실패했습니다. 아래 GitHub 직접 다운로드 버튼을 이용해 주세요.')
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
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
                  {hasUpdate ? (lang === 'en' ? 'New Update Available' : '새 업데이트 발견') : (lang === 'en' ? 'Version Information' : '버전 및 업데이트 정보')}
                </span>
              </div>
              <h2 className="text-lg font-bold text-white mt-1 flex items-center gap-1.5 tabular-nums">
                {appMeta.appName} {hasUpdate ? latestVer : currentVer}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="z-10 p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/20 transition cursor-pointer"
            title={lang === 'en' ? 'Close' : '닫기'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs sm:text-sm">
          {/* 1. Version Comparison Card */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-slate-400 block">
                {lang === 'en' ? 'Installed Version' : '현재 설치된 버전'}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-slate-200 font-mono">
                  {currentVer}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                  {lang === 'en' ? 'Current' : '현재 앱'}
                </span>
              </div>
            </div>

            <div className="space-y-1 border-l border-slate-800/80 pl-3">
              <span className="text-[11px] font-semibold text-slate-400 block">
                {lang === 'en' ? 'Latest Release Version' : 'GitHub 최신 릴리스'}
              </span>
              <div className="flex items-center gap-2">
                <span className={`text-base font-bold font-mono ${hasUpdate ? 'text-emerald-400' : 'text-blue-400'}`}>
                  {latestVer}
                </span>
                {hasUpdate ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700 font-bold">
                    {lang === 'en' ? 'New' : '최신 버전'}
                  </span>
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-700">
                    {lang === 'en' ? 'Up to date' : '최신 상태'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Explicit User Confirmation Step for Self-Update */}
          {inDesktopRuntime && hasUpdate && selfUpdateStage === 'confirming' && (
            <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-500/60 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-200">
                <ShieldCheck className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-amber-300 text-sm">
                    {lang === 'en'
                      ? `Confirm Self-Update (${currentVer} → ${latestVer})`
                      : `셀프 업데이트 실행 확인 (${currentVer} → ${latestVer})`}
                  </p>
                  <p className="leading-relaxed text-amber-100/90">
                    {lang === 'en'
                      ? `Proceeding will download ${installerFilename}, verify PE integrity, close the running app, apply the update, and automatically relaunch.`
                      : `확인을 누르면 "${installerFilename}" 파일을 다운로드 및 무결성 검증한 뒤, 현재 실행 중인 앱을 자동 종료하고 업데이트 완료 후 다시 실행합니다.`}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={() => setSelfUpdateStage('idle')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 cursor-pointer"
                >
                  {lang === 'en' ? 'Cancel' : '취소'}
                </button>
                <button
                  onClick={handleConfirmAndSelfUpdate}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Confirm & Install Update' : '예, 지금 업데이트 진행'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Self-Update Progress / Result Banner */}
          {(selfUpdateStage === 'installing' || selfUpdateStage === 'launched' || selfUpdateStage === 'error' || (selfUpdateStage === 'idle' && selfUpdateMsg)) && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 ${
                selfUpdateStage === 'error'
                  ? 'bg-rose-950/60 border-rose-700 text-rose-200'
                  : selfUpdateStage === 'launched'
                  ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
                  : 'bg-blue-950/60 border-blue-700 text-blue-200'
              }`}
            >
              {selfUpdateStage === 'installing' && <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />}
              {selfUpdateStage === 'launched' && <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
              {selfUpdateStage === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />}
              <span>{selfUpdateMsg}</span>
            </div>
          )}

          {/* 2. GitHub Repository & Path Information Card */}
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                <Github className="w-4 h-4 text-slate-400" />
                {lang === 'en' ? 'Official GitHub Repository' : '공식 깃허브(GitHub) 저장소 및 배포 경로'}
              </span>
              <button
                onClick={handleCopyRepoUrl}
                className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer border border-slate-700"
                title={lang === 'en' ? 'Copy URL' : 'URL 복사'}
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-400 font-semibold">{lang === 'en' ? 'Copied' : '복사됨'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-slate-400" />
                    <span>{lang === 'en' ? 'Copy URL' : '주소 복사'}</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800/80 font-mono text-[11px] text-blue-300 break-all select-all">
              {repoFullUrl}
            </div>

            <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-1">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-500" />
                {lang === 'en' ? 'Release Date: ' : '릴리스 출시일: '}
                <strong className="text-slate-300">{releaseDate}</strong>
              </span>
              <a
                href={releasesFullUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:text-blue-300 underline flex items-center gap-1"
              >
                <span>{lang === 'en' ? 'View Releases History' : '전체 릴리스 이력 보기'}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* 3. Patch Notes & Changelog Area */}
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

          {/* 4. Official Channels & Developer Information Card */}
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 text-[11px] text-slate-300 space-y-2">
            <div className="flex items-center justify-between text-slate-200 font-semibold text-xs border-b border-slate-800/80 pb-1.5">
              <span>{lang === 'en' ? '[Developer & Official Channels]' : '[제작자 및 공식 채널 안내]'}</span>
              <span className="text-blue-400 font-bold">{DEVELOPER_NAME}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 leading-relaxed">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{lang === 'en' ? 'Developer:' : '개발자:'}</span>
                <span className="font-semibold text-slate-100">{DEVELOPER_NAME}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{lang === 'en' ? 'Copyright:' : '저작권:'}</span>
                <span className="font-semibold text-slate-100">{COPYRIGHT_OWNER}</span>
              </div>
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <span className="text-slate-400 shrink-0">{lang === 'en' ? 'Company:' : '소속회사:'}</span>
                <span className="font-semibold text-slate-100 text-right">
                  {lang === 'en' ? `${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : COMPANY_NAME_KO}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <span className="text-slate-400 shrink-0">{lang === 'en' ? 'GitHub Repository:' : 'GitHub 저장소:'}</span>
                <a
                  href={GITHUB_PROFILE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 underline font-mono truncate"
                >
                  <span className="truncate">{GITHUB_PROFILE_URL}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <span className="text-slate-400 shrink-0">{lang === 'en' ? 'Official Google Blog:' : '공식 구글 블로그:'}</span>
                <a
                  href={OFFICIAL_BLOG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 underline font-mono truncate"
                >
                  <span className="truncate">{OFFICIAL_BLOG_URL}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <span className="text-slate-400 shrink-0">{lang === 'en' ? 'Affiliation:' : '소속:'}</span>
                <a
                  href={COMPANY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 underline font-mono truncate"
                >
                  <span className="truncate">{COMPANY_URL}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row gap-2.5">
          {inDesktopRuntime && hasUpdate ? (
            <button
              onClick={() => setSelfUpdateStage('confirming')}
              disabled={selfUpdateStage === 'installing' || selfUpdateStage === 'launched' || selfUpdateStage === 'confirming'}
              className="flex-1 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-center text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {lang === 'en'
                  ? `Self-Update Now (${latestVer})`
                  : `지금 셀프 업데이트 설치 (${latestVer})`}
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
                onClick={onRefresh}
                disabled={isChecking || selfUpdateStage === 'installing'}
                className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition text-xs font-semibold flex items-center gap-1.5 border border-slate-700 disabled:opacity-50 cursor-pointer"
                title={lang === 'en' ? 'Check for updates again' : '업데이트 다시 확인'}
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

export const GitHubUpdateBanner: React.FC<{
  lang?: 'ko' | 'en';
  appRole?: NativeAppRole | null;
}> = ({ lang = 'ko', appRole }) => {
  const {
    latestRelease,
    hasUpdate,
    isChecking,
    showModal,
    setShowModal,
    dismissed,
    setDismissed,
    checkUpdate,
    appMeta,
  } = useGitHubReleaseCheck(true, appRole);

  return (
    <>
      {hasUpdate && !dismissed && latestRelease && (
        <div className="bg-blue-700 text-white px-4 py-2 text-xs flex items-center justify-between border-b border-blue-600 z-40 relative">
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
              onClick={() => setShowModal(true)}
              className="px-2.5 py-1 rounded bg-white text-indigo-700 font-bold hover:bg-slate-100 transition shadow-sm text-[11px] cursor-pointer whitespace-nowrap"
            >
              {lang === 'en' ? 'Update & Confirm' : '업데이트 확인 / 설치'}
            </button>
            <a
              href={latestRelease.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded bg-white/20 hover:bg-white/30 text-white font-medium transition text-[11px] whitespace-nowrap"
            >
              GitHub ➔
            </a>
            <button
              onClick={() => setDismissed(true)}
              title={lang === 'en' ? 'Dismiss' : '닫기'}
              className="p-1 hover:bg-white/20 rounded text-white/80 hover:text-white transition cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <UpdateModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        lang={lang}
        appRole={appRole}
        latestRelease={latestRelease}
        onRefresh={checkUpdate}
        isChecking={isChecking}
      />
    </>
  );
};
