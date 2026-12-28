import React from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Github,
  Loader2,
  ShieldCheck,
  SkipForward,
} from 'lucide-react';
import {
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  COPYRIGHT_OWNER,
  DEVELOPER_NAME,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
} from '../../types';
import {
  SelfUpdateProgressState,
  SelfUpdateStage,
  formatUpdateBytes,
  getUpdateStageLabel,
} from '../../utils/updateHelpers';

export interface UpdateConfirmPanelProps {
  lang: 'ko' | 'en';
  currentVer: string;
  latestVer: string;
  installerFilename: string;
  expectedSha256?: string;
  relaunchApp: string;
  onSkipVersion?: (tag: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const UpdateConfirmPanel: React.FC<UpdateConfirmPanelProps> = ({
  lang,
  currentVer,
  latestVer,
  installerFilename,
  expectedSha256,
  relaunchApp,
  onSkipVersion,
  onCancel,
  onConfirm,
}) => (
  <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-500/60 space-y-3">
    <div className="flex items-start gap-2.5 text-amber-200">
      <ShieldCheck className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
      <div className="space-y-1.5 text-xs min-w-0 flex-1">
        <p className="font-bold text-amber-300 text-sm">
          {lang === 'en'
            ? `Confirm Self-Update (${currentVer} → ${latestVer})`
            : `셀프 업데이트 실행 확인 (${currentVer} → ${latestVer})`}
        </p>
        <p className="leading-relaxed text-amber-100/90">
          {lang === 'en'
            ? `Proceeding will download ${installerFilename}, verify PE${
                expectedSha256 ? ' & SHA-256' : ''
              } integrity, close the running app, apply the update silently, and automatically relaunch ${relaunchApp}.`
            : `확인을 누르면 "${installerFilename}" 설치 파일을 다운로드 및 무결성(PE${
                expectedSha256 ? ' + SHA-256' : ''
              }) 검증한 뒤, 현재 앱을 안전 종료하고 업데이트 완료 후 ${relaunchApp}를 자동 재시작합니다.`}
        </p>
        {expectedSha256 && (
          <div className="p-1.5 rounded bg-black/40 border border-amber-500/30 font-mono text-[10px] text-amber-200 break-all">
            SHA-256: {expectedSha256}
          </div>
        )}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      {onSkipVersion ? (
        <button
          type="button"
          onClick={() => onSkipVersion(latestVer)}
          className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-300 text-[11px] font-semibold border border-slate-700 cursor-pointer flex items-center gap-1"
        >
          <SkipForward className="w-3.5 h-3.5" />
          <span>{lang === 'en' ? 'Skip this version' : '이 버전 건너뛰기'}</span>
        </button>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 cursor-pointer"
        >
          {lang === 'en' ? 'Cancel' : '취소'}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{lang === 'en' ? 'Confirm & Install Update' : '예, 지금 업데이트 진행'}</span>
        </button>
      </div>
    </div>
  </div>
);

export interface UpdateProgressPanelProps {
  lang: 'ko' | 'en';
  selfUpdateStage: SelfUpdateStage;
  selfUpdateMsg: string;
  progress: SelfUpdateProgressState | null;
  inDesktopRuntime: boolean;
  hasUpdate: boolean;
  onRetry: () => void;
}

export const UpdateProgressPanel: React.FC<UpdateProgressPanelProps> = ({
  lang,
  selfUpdateStage,
  selfUpdateMsg,
  progress,
  inDesktopRuntime,
  hasUpdate,
  onRetry,
}) => (
  <div
    className={`p-3.5 rounded-xl border text-xs space-y-2 ${
      selfUpdateStage === 'error'
        ? 'bg-rose-950/60 border-rose-700 text-rose-200'
        : selfUpdateStage === 'launched'
        ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
        : 'bg-blue-950/60 border-blue-700 text-blue-200'
    }`}
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        {selfUpdateStage === 'installing' && <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />}
        {selfUpdateStage === 'launched' && <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
        {selfUpdateStage === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />}
        <span className="font-semibold truncate">
          {progress
            ? getUpdateStageLabel(progress.stage, lang === 'en' ? 'en' : 'ko')
            : selfUpdateStage === 'error'
            ? getUpdateStageLabel('error', lang === 'en' ? 'en' : 'ko')
            : selfUpdateStage === 'launched'
            ? getUpdateStageLabel('done', lang === 'en' ? 'en' : 'ko')
            : selfUpdateMsg}
        </span>
      </div>
      {progress && (
        <span className="font-mono font-bold tabular-nums shrink-0">{progress.percent}%</span>
      )}
    </div>

    {selfUpdateStage === 'installing' && (
      <>
        <div className="w-full h-2 rounded-full bg-slate-900/90 overflow-hidden border border-blue-500/30">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all duration-200"
            style={{ width: `${Math.max(5, Math.min(100, progress?.percent ?? 10))}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-blue-200/80 font-mono tabular-nums">
          <span className="truncate">{selfUpdateMsg}</span>
          {progress && progress.bytesDownloaded > 0 && (
            <span className="shrink-0 ml-2">
              {formatUpdateBytes(progress.bytesDownloaded)}
              {progress.totalBytes > 0 ? ` / ${formatUpdateBytes(progress.totalBytes)}` : ''}
            </span>
          )}
        </div>
      </>
    )}

    {selfUpdateStage !== 'installing' && selfUpdateMsg && (
      <p className="text-[11px] leading-relaxed opacity-90">{selfUpdateMsg}</p>
    )}

    {selfUpdateStage === 'error' && inDesktopRuntime && hasUpdate && (
      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1 rounded bg-rose-700 hover:bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
        >
          {lang === 'en' ? 'Retry Self-Update' : '셀프 업데이트 다시 시도'}
        </button>
      </div>
    )}
  </div>
);

export interface UpdateRepoInfoCardProps {
  lang: 'ko' | 'en';
  repoFullUrl: string;
  releasesFullUrl: string;
  releaseDate: string;
  copied: boolean;
  onCopyRepoUrl: () => void;
}

export const UpdateRepoInfoCard: React.FC<UpdateRepoInfoCardProps> = ({
  lang,
  repoFullUrl,
  releasesFullUrl,
  releaseDate,
  copied,
  onCopyRepoUrl,
}) => (
  <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
    <div className="flex items-center justify-between text-xs">
      <span className="font-semibold text-slate-300 flex items-center gap-1.5">
        <Github className="w-4 h-4 text-slate-400" />
        {lang === 'en' ? 'Official GitHub Repository' : '공식 깃허브(GitHub) 저장소 및 배포 경로'}
      </span>
      <button
        type="button"
        onClick={onCopyRepoUrl}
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
);

export const UpdateDeveloperFooterCard: React.FC<{ lang: 'ko' | 'en' }> = ({ lang }) => (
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
);
