import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BatteryLow, X } from 'lucide-react';
import { AppLang } from '../utils/i18n';

export interface LowBatteryWarningToastProps {
  toast: { level: number } | null;
  lang: AppLang;
  onDismiss: () => void;
}

export const LowBatteryWarningToast: React.FC<LowBatteryWarningToastProps> = ({
  toast,
  lang,
  onDismiss,
}) => {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          initial={{ opacity: 0, y: 50, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          className="fixed bottom-6 right-6 z-[10000] max-w-md w-full backdrop-blur-md bg-gradient-to-br from-rose-950/95 via-[#18181b]/95 to-amber-950/95 border-2 border-rose-500/80 rounded-2xl p-4 shadow-[0_10px_40px_rgba(244,63,94,0.4)] flex flex-col gap-2.5 text-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 animate-pulse shrink-0">
                <BatteryLow className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[13.5px] text-rose-200">
                    {lang === 'en' ? 'Critical Low Battery Alert' : '배터리 부족 긴급 지속 경고'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white font-mono font-bold text-xs animate-bounce shadow">
                    {toast.level}%
                  </span>
                </div>
                <span className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping inline-block"></span>
                  {lang === 'en' ? 'Power Timer is currently running' : '전원 제어 카운트다운 타이머 가동 중'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
              title={lang === 'en' ? 'Dismiss' : '닫기'}
              aria-label={lang === 'en' ? 'Dismiss low battery warning' : '배터리 부족 경고 닫기'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[12px] text-gray-200 leading-relaxed pl-1">
            {lang === 'en'
              ? `Battery level dropped below 15% (${toast.level}%). Please plug in AC power to prevent unexpected shutdown before your scheduled power timer completes.`
              : `타이머가 가동 중인 상태에서 배터리가 15% 이하(${toast.level}%)로 떨어졌습니다. 예약된 전원 제어 작업이 중단 없이 안전하게 완료될 수 있도록 전원 어댑터(충전기)를 즉시 연결해 주세요.`}
          </p>
          <div className="flex items-center justify-between pt-1 border-t border-rose-500/20">
            <span className="text-[10.5px] text-rose-300/80">
              {lang === 'en' ? 'Persistent warning until plugged in' : '전원 연결 또는 닫기 시까지 유지됨'}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="px-3 py-1 bg-white/10 hover:bg-white/20 border border-white/20 text-gray-200 text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              {lang === 'en' ? 'Dismiss' : '확인 (닫기)'}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
