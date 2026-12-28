import React, { useEffect, useRef } from 'react';
import {
  Power,
  RotateCw,
  Moon,
  Monitor,
  LogOut,
  Bell,
  ShieldAlert,
  X,
  Plus,
  Pause,
  EyeOff,
} from 'lucide-react';
import type { PowerMode } from '../types';
import type { AppLang } from '../utils/i18n';
import { FINAL_COUNTDOWN_PULSE_WINDOW_SECONDS, formatCountdownTime } from '../utils/timerHelpers';

export interface FinalWarningOverlayProps {
  open: boolean;
  secondsRemaining: number;
  powerMode: PowerMode;
  lang: AppLang;
  forceClose?: boolean;
  onCancel: () => void;
  onPause?: () => void;
  onExtend: (deltaSeconds: number) => void;
  onDismiss: () => void;
  busyGuardReason?: string | null;
}

const MODE_META: Record<
  PowerMode,
  { ko: string; en: string; icon: React.ComponentType<{ className?: string }>; urgent: boolean }
> = {
  shutdown: { ko: '시스템 종료', en: 'System Shutdown', icon: Power, urgent: true },
  restart: { ko: '시스템 다시 시작', en: 'System Restart', icon: RotateCw, urgent: true },
  sleep: { ko: '절전 모드 전환', en: 'Sleep Mode', icon: Moon, urgent: false },
  screenoff: { ko: '화면 끄기', en: 'Screen Off', icon: Monitor, urgent: false },
  logout: { ko: '로그아웃', en: 'Sign Out', icon: LogOut, urgent: true },
  alarm: { ko: '알람 알림 실행', en: 'Alarm Alert', icon: Bell, urgent: false },
};

/**
 * Full-screen safety warning overlay shown during the final 10 seconds of an active countdown.
 * Supports Esc to immediately cancel, +1m/+5m snooze extensions, pause, and silent hide.
 */
export const FinalWarningOverlay: React.FC<FinalWarningOverlayProps> = ({
  open,
  secondsRemaining,
  powerMode,
  lang,
  forceClose = false,
  onCancel,
  onPause,
  onExtend,
  onDismiss,
  busyGuardReason = null,
}) => {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const isEn = lang === 'en';
  const meta = MODE_META[powerMode] ?? MODE_META.shutdown;
  const ActionIcon = meta.icon;

  // Focus the primary Cancel CTA when the warning appears and bind Escape to cancel immediately
  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onCancel]);

  if (!open) return null;

  const clampedSec = Math.max(0, Math.min(FINAL_COUNTDOWN_PULSE_WINDOW_SECONDS, Math.ceil(secondsRemaining)));
  const progressPct = (clampedSec / FINAL_COUNTDOWN_PULSE_WINDOW_SECONDS) * 100;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-labelledby="final-warning-title"
      aria-describedby="final-warning-desc"
      className="fixed inset-0 z-[100000] bg-slate-950/90 backdrop-blur-lg flex items-center justify-center p-4 sm:p-6 text-white select-none"
    >
      {/* Subtle urgent radial ambient glow */}
      <div
        aria-hidden="true"
        className={`absolute w-[560px] h-[560px] rounded-full blur-3xl pointer-events-none ${
          meta.urgent ? 'bg-rose-600/20' : 'bg-amber-500/20'
        }`}
      />

      <div
        className={`relative z-10 w-full max-w-lg rounded-2xl bg-slate-900/95 border-2 shadow-2xl p-6 sm:p-8 text-center ${
          meta.urgent
            ? 'border-rose-500/80 shadow-rose-950/60 ring-4 ring-rose-500/20'
            : 'border-amber-500/80 shadow-amber-950/60 ring-4 ring-amber-500/20'
        }`}
      >
        {/* Top bar: status tag + silent dismiss */}
        <div className="flex items-center justify-between gap-2 mb-5">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase ${
              meta.urgent
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 animate-pulse" />
            {isEn ? 'Final Countdown Warning' : '실행 임박 최종 경고'}
          </span>

          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            title={isEn ? 'Hide overlay without cancelling timer' : '타이머는 유지하고 경고창만 숨기기'}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>{isEn ? 'Hide' : '숨기기'}</span>
          </button>
        </div>

        {/* Action icon & title */}
        <div
          className={`w-16 h-16 mx-auto mb-4 rounded-2xl flex items-center justify-center border ${
            meta.urgent
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
          }`}
        >
          <ActionIcon className="w-8 h-8" />
        </div>

        <h2 id="final-warning-title" className="text-lg sm:text-xl font-bold text-white mb-1">
          {isEn
            ? `${meta.en} in ${clampedSec} second${clampedSec === 1 ? '' : 's'}`
            : `${clampedSec}초 후 ${meta.ko} 실행 예정`}
        </h2>

        <p id="final-warning-desc" className="text-xs sm:text-sm text-slate-300 mb-4">
          {forceClose
            ? isEn
              ? 'Force close (/f) is enabled. Unsaved work may be lost.'
              : '강제 종료(/f) 옵션이 켜져 있습니다. 저장하지 않은 작업이 유실될 수 있습니다.'
            : isEn
            ? 'Save any open work now, extend the timer, or cancel immediately.'
            : '진행 중인 작업을 저장하거나, 타이머를 연장 또는 즉시 취소할 수 있습니다.'}
        </p>

        {busyGuardReason && (
          <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200">
            {isEn
              ? `Safety Guard Armed · Will auto-defer on 0s (${busyGuardReason})`
              : `안전 가드 활성 · 만료 시 자동 연기 예정 (${busyGuardReason})`}
          </div>
        )}

        {/* Pulsing giant digital countdown */}
        <div className="mb-5">
          <div
            className={`text-6xl sm:text-7xl font-mono font-extrabold tracking-wider tabular-nums leading-none animate-countdown-pulse ${
              meta.urgent
                ? 'text-rose-400 drop-shadow-[0_0_24px_rgba(244,63,94,0.6)]'
                : 'text-amber-300 drop-shadow-[0_0_24px_rgba(245,158,11,0.55)]'
            }`}
          >
            {formatCountdownTime(secondsRemaining)}
          </div>
        </div>

        {/* Smooth 10-second progress bar */}
        <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden mb-7 border border-slate-700/80">
          <div
            className={`h-full transition-all duration-700 ease-linear ${
              meta.urgent ? 'bg-gradient-to-r from-rose-600 to-rose-400' : 'bg-gradient-to-r from-amber-600 to-amber-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Primary Quick Cancel button */}
        <button
          ref={cancelBtnRef}
          type="button"
          onClick={onCancel}
          className="w-full py-3.5 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-[0.99] text-white font-bold text-sm sm:text-base shadow-lg shadow-rose-950/60 flex items-center justify-center gap-2 transition-all cursor-pointer mb-3 focus:outline-none focus:ring-2 focus:ring-white/80"
        >
          <X className="w-5 h-5" />
          <span>{isEn ? 'Cancel Now (Esc)' : '즉시 취소 (Esc)'}</span>
        </button>

        {/* Secondary Snooze / Pause controls */}
        <div className={`grid gap-2 ${onPause ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {onPause && (
            <button
              type="button"
              onClick={onPause}
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4 text-amber-400" />
              <span>{isEn ? 'Pause' : '일시 정지'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onExtend(60)}
            className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-blue-400" />
            <span>{isEn ? '+1 min' : '+1분 연장'}</span>
          </button>
          <button
            type="button"
            onClick={() => onExtend(300)}
            className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-400" />
            <span>{isEn ? '+5 min' : '+5분 연장'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default FinalWarningOverlay;
