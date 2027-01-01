import React, { useEffect, useRef } from 'react';
import { Bell, Info, RotateCcw, X } from 'lucide-react';
import type { PowerMode } from '../types';
import type { AppLang } from '../utils/i18n';

export interface WebSimulatorOverlayProps {
  show: boolean;
  mode: PowerMode;
  lang: AppLang;
  forceClose: boolean;
  totalSeconds: number;
  onCloseSimulator: () => void;
  onResetTimerIdle: () => void;
  onRestoreRemainingSeconds: (seconds: number) => void;
  addLog: (msg: string) => void;
}

const MODE_LABELS: Record<PowerMode, { ko: string; en: string }> = {
  shutdown: { ko: '시스템 종료', en: 'Shutdown' },
  restart: { ko: '시스템 재시작', en: 'Restart' },
  sleep: { ko: '절전 모드', en: 'Sleep' },
  screenoff: { ko: '화면 끄기', en: 'Screen Off' },
  logout: { ko: '로그아웃', en: 'Logout' },
  alarm: { ko: '알람 알림', en: 'Alarm' },
};

export const WebSimulatorOverlay: React.FC<WebSimulatorOverlayProps> = ({
  show,
  mode,
  lang,
  forceClose,
  totalSeconds,
  onCloseSimulator,
  onResetTimerIdle,
  onRestoreRemainingSeconds,
  addLog,
}) => {
  const isEn = lang === 'en';

  const handleClose = () => {
    onCloseSimulator();
    onResetTimerIdle();
    onRestoreRemainingSeconds(totalSeconds);
    addLog(
      isEn
        ? 'Timer preview dismissed and restored to ready state.'
        : '웹 미리보기 알림을 닫고 대기 상태로 복귀했습니다.'
    );
  };

  const handleReset = () => {
    onCloseSimulator();
    onResetTimerIdle();
    addLog(
      isEn
        ? 'Timer reset. Ready to configure a new task.'
        : '타이머를 초기화했습니다. 새 작업을 설정하세요.'
    );
  };

  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;

  useEffect(() => {
    if (!show) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') handleCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [show]);

  if (!show) return null;

  const modeLabel = isEn ? MODE_LABELS[mode].en : MODE_LABELS[mode].ko;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Web Timer Completion Notice' : '웹 타이머 만료 안내'}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2 font-bold text-sm">
            {mode === 'alarm' ? (
              <Bell className="w-4 h-4 text-amber-400" />
            ) : (
              <Info className="w-4 h-4 text-blue-400" />
            )}
            <span>{isEn ? `${modeLabel} Timer Reached` : `${modeLabel} 타이머 만료`}</span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={isEn ? 'Close' : '닫기'}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs leading-relaxed text-slate-300">
          {mode === 'alarm' ? (
            <p>
              {isEn
                ? 'The scheduled alarm timer has finished.'
                : '설정한 알람 타이머가 완료되었습니다.'}
            </p>
          ) : (
            <>
              <p>
                {isEn
                  ? `The scheduled "${modeLabel}" timer finished${forceClose ? ' (force close enabled).' : '.'}`
                  : `설정한 "${modeLabel}" 타이머가 만료되었습니다${forceClose ? ' (강제 종료 옵션 포함).' : '.'}`}
              </p>
              <p className="rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-2 text-[11.5px] text-slate-400">
                {isEn
                  ? 'Browser preview cannot execute host OS power commands. Use the installed Windows app (PowerController.exe) for real shutdown, restart, sleep, or logout actions.'
                  : '웹 브라우저는 보안상 PC 전원 명령을 직접 실행할 수 없습니다. 실제 종료·재시작·절전·로그아웃은 Windows 설치형 앱(PowerController.exe)에서 동작합니다.'}
              </p>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-800 bg-slate-950/40">
          <button
            type="button"
            onClick={handleReset}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isEn ? 'Reset Timer' : '타이머 초기화'}</span>
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
          >
            {isEn ? 'Close' : '확인'}
          </button>
        </div>
      </div>
    </div>
  );
};
