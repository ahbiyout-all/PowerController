import React from 'react';
import { Clock, Play, ShieldAlert, X } from 'lucide-react';
import type { ThemeType } from '../../types';
import type { AppLang } from '../../utils/i18n';
import type { AutoDeferNoticeState } from '../../utils/preShutdownGuards';

interface AutoDeferAlertBannerProps {
  theme: ThemeType;
  lang: AppLang;
  notice: AutoDeferNoticeState | null;
  onExtendMinutes: (minutes: number) => void;
  onRunNow: () => void;
  onCancelTimer: () => void;
  onDismiss: () => void;
}

const EXTEND_OPTIONS = [5, 10, 15] as const;

export const AutoDeferAlertBanner: React.FC<AutoDeferAlertBannerProps> = ({
  theme,
  lang,
  notice,
  onExtendMinutes,
  onRunNow,
  onCancelTimer,
  onDismiss,
}) => {
  if (!notice) return null;

  const isEn = lang === 'en';
  const isDark = theme === 'dark' || theme === 'gray';

  const surface = isDark
    ? 'border-amber-500/45 bg-amber-950/45 text-amber-100'
    : theme === 'beige'
      ? 'border-amber-700/35 bg-amber-100/90 text-[#4a3210]'
      : 'border-amber-400 bg-amber-50 text-amber-950';

  const extendBtn = isDark
    ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/30'
    : 'border-amber-600/30 bg-white/80 text-amber-900 hover:bg-amber-200/70';

  const reason = isEn ? notice.reasonSummaryEn : notice.reasonSummaryKo;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pc-surface-enter rounded-xl border px-3.5 py-2.5 shadow-sm ${surface}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
              <span>
                {isEn
                  ? `Action Auto-Deferred (+${notice.deferMinutes}m)`
                  : `시스템 작업으로 자동 연기됨 (+${notice.deferMinutes}분)`}
              </span>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px]">
                {notice.deferCount}/{notice.maxAutoDefers}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] opacity-90">
              {reason || (isEn ? 'Active workload detected before power action.' : '활성 작업이 감지되어 안전하게 연기했습니다.')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label={isEn ? 'Dismiss notice' : '알림 닫기'}
          className="rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {EXTEND_OPTIONS.map(mins => (
          <button
            key={mins}
            type="button"
            onClick={() => onExtendMinutes(mins)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${extendBtn}`}
          >
            <Clock className="h-3 w-3" />
            <span>+{mins}{isEn ? 'm' : '분'}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={onRunNow}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-500 transition-colors hover:bg-rose-500/25"
        >
          <Play className="h-3 w-3" />
          <span>{isEn ? 'Run Now' : '지금 실행'}</span>
        </button>

        <button
          type="button"
          onClick={onCancelTimer}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${extendBtn}`}
        >
          <span>{isEn ? 'Cancel' : '타이머 취소'}</span>
        </button>
      </div>
    </div>
  );
};
