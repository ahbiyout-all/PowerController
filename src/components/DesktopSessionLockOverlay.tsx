import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Lock, ShieldAlert } from 'lucide-react';
import type { AppLang } from '../utils/i18n';

interface DesktopSessionLockOverlayProps {
  open: boolean;
  clockText: string;
  idleLockMinutes: number;
  lang: AppLang;
  onUnlock: () => void;
  variant?: 'desktop' | 'web';
}

export const DesktopSessionLockOverlay: React.FC<DesktopSessionLockOverlayProps> = ({
  open,
  clockText,
  idleLockMinutes,
  lang,
  onUnlock,
  variant = 'desktop',
}) => {
  const unlockBtnRef = useRef<HTMLButtonElement | null>(null);
  const isEn = lang === 'en';

  useEffect(() => {
    if (open) {
      unlockBtnRef.current?.focus();
    }
  }, [open]);

  if (variant === 'web') {
    return (
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="session-lock-title"
            initial={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)' }}
            exit={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            transition={{ duration: 0.35 }}
            className="fixed inset-0 z-[99999] bg-slate-950/85 flex flex-col items-center justify-center p-6 text-white select-none overflow-hidden"
          >
            <div className="absolute w-[520px] h-[520px] bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              className="relative z-10 flex flex-col items-center text-center max-w-md w-full p-8 rounded-3xl bg-slate-900/85 border border-slate-700/60 shadow-2xl backdrop-blur-md"
            >
              <div className="w-16 h-16 rounded-2xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center mb-4 text-blue-400 shadow-inner">
                <ShieldAlert className="w-8 h-8 animate-pulse" />
              </div>

              <div className="text-4xl font-bold font-mono tracking-tight text-slate-100 mb-1">
                {clockText || new Date().toLocaleTimeString()}
              </div>
              <div className="text-xs font-semibold text-slate-400 mb-5">
                {new Date().toLocaleDateString(isEn ? 'en-US' : 'ko-KR', {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </div>

              <div
                id="session-lock-title"
                className="px-3 py-1 bg-amber-500/20 border border-amber-500/40 rounded-full text-amber-300 text-xs font-bold mb-3 flex items-center gap-1.5"
              >
                <span>{isEn ? 'Desktop Session Locked' : '데스크톱 세션 잠김'}</span>
              </div>
              <p className="text-xs text-slate-300 mb-6 leading-relaxed">
                {isEn
                  ? `System was idle for ${idleLockMinutes} min while timer is running. Session protected.`
                  : `타이머 가동 중 ${idleLockMinutes}분 동안 활동이 없어 화면이 안전하게 보호되었습니다.`}
              </p>

              <button
                ref={unlockBtnRef}
                type="button"
                onClick={onUnlock}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded-xl shadow-lg transition-all transform active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <span>
                  {isEn ? 'Unlock Session (Click or Press Enter)' : '데스크톱 잠금 해제 (클릭 또는 Enter)'}
                </span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-lock-title"
      className="fixed inset-0 z-[99999] bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-white select-none"
    >
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full p-8 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl space-y-4">
        <div className="w-14 h-14 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
          <Lock className="w-7 h-7" />
        </div>
        <div className="text-3xl font-mono tabular-nums font-bold text-slate-100">
          {clockText}
        </div>
        <div
          id="session-lock-title"
          className="px-3 py-1 bg-amber-500/20 border border-amber-500/40 rounded text-amber-300 text-xs font-bold"
        >
          {isEn
            ? 'Desktop Session Locked (Idle Auto-Lock)'
            : '데스크톱 세션 잠김 (Idle Auto-Lock)'}
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          {isEn
            ? `Screen locked automatically after ${idleLockMinutes} minute(s) of inactivity while countdown timer was active.`
            : `타이머 가동 중 ${idleLockMinutes}분 동안 활동이 없어 화면이 자동으로 잠겼습니다.`}
        </p>
        <button
          ref={unlockBtnRef}
          type="button"
          onClick={onUnlock}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg cursor-pointer transition-colors text-xs flex items-center justify-center gap-2"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>
            {isEn ? 'Unlock Session (Click or Enter)' : '잠금 해제 (클릭 또는 Enter)'}
          </span>
        </button>
      </div>
    </div>
  );
};
