import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Power, RotateCcw, ShieldCheck, Loader2, Moon, Laptop, LogOut, RotateCw, Clock } from 'lucide-react';
import { PowerMode } from '../types';

interface PowerSimulatorProps {
  mode: PowerMode;
  onClose: () => void;
  onRestartSimulation: () => void;
  lang?: 'ko' | 'en';
  forceClose?: boolean;
}

export default function PowerSimulator({ mode, onClose, onRestartSimulation, lang = 'ko', forceClose = true }: PowerSimulatorProps) {
  const [step, setStep] = useState<number>(0);
  const [complete, setComplete] = useState<boolean>(false);
  const [autoCloseSec, setAutoCloseSec] = useState<number>(10);

  // Helper labels for UI display
  const getSimMeta = () => {
    switch (mode) {
      case 'alarm':
        return {
          title: lang === 'en' ? 'Alarm Notification Active' : '예약 알람 알림 작동 중',
          icon: Clock,
          color: 'text-pink-400',
          finalDesc: lang === 'en' ? 'Scheduled alarm notification completed cleanly.' : '예약된 알람 사운드 및 화면 알림이 완료되었습니다.',
          lastStepTitle: lang === 'en' ? 'Alarm Chime Complete' : '알람 사운드 출력 완료',
          lastStepDesc: lang === 'en' ? 'Audio chime and on-screen notification dispatched cleanly.' : '알람 사운드와 화면 시각 알림이 정상적으로 표시되었습니다.'
        };
      case 'shutdown':
        return {
          title: lang === 'en' ? 'Browser Preview: Shutdown Action' : '브라우저 미리보기: 시스템 종료 시퀀스',
          icon: Power,
          color: 'text-red-400',
          finalDesc: lang === 'en' ? 'Web sandbox cannot power off your OS directly. Use the Windows app or CLI script for actual shutdown.' : '웹 브라우저 샌드박스는 OS 전원을 직접 끌 수 없습니다. 실제 종료에는 Windows 설치 앱이나 CLI 스크립트를 사용하세요.',
          lastStepTitle: lang === 'en' ? 'Shutdown Sequence Previewed' : '종료 시퀀스 미리보기 완료',
          lastStepDesc: lang === 'en' ? 'Browser timer lifecycle completed; ready to execute via desktop agent or terminal.' : '웹 타이머 만료 처리가 완료되었습니다. 실제 OS 종료는 데스크톱 앱 또는 터미널에서 실행됩니다.'
        };
      case 'restart':
        return {
          title: lang === 'en' ? 'Browser Preview: System Restart' : '브라우저 미리보기: 시스템 재시작 시퀀스',
          icon: RotateCw,
          color: 'text-blue-400',
          finalDesc: lang === 'en' ? 'Browser timer preview completed. Native OS restart requires the desktop Windows agent.' : '웹 타이머 미리보기가 완료되었습니다. 실제 OS 재부팅은 Windows 데스크톱 앱에서 실행됩니다.',
          lastStepTitle: lang === 'en' ? 'Restart Sequence Previewed' : '재시작 시퀀스 미리보기 완료',
          lastStepDesc: lang === 'en' ? 'Timer state flushed cleanly for restart handoff.' : '재시작 예약 타이머 상태 정리가 완료되었습니다.'
        };
      case 'sleep':
        return {
          title: lang === 'en' ? 'Browser Preview: Sleep Mode' : '브라우저 미리보기: 절전 모드 시퀀스',
          icon: Moon,
          color: 'text-purple-400',
          finalDesc: lang === 'en' ? 'Browser timer preview completed. Native OS sleep requires the Windows desktop agent.' : '웹 타이머 미리보기가 완료되었습니다. 실제 절전 진입은 Windows 데스크톱 앱에서 실행됩니다.',
          lastStepTitle: lang === 'en' ? 'Sleep Handoff Ready' : '절전 진입 시퀀스 완료',
          lastStepDesc: lang === 'en' ? 'Timer session prepared for suspend action.' : '절전 동작을 위한 타이머 정리 단계가 완료되었습니다.'
        };
      case 'screenoff':
        return {
          title: lang === 'en' ? 'Browser Preview: Screen Off' : '브라우저 미리보기: 화면 끄기 시퀀스',
          icon: Laptop,
          color: 'text-amber-400',
          finalDesc: lang === 'en' ? 'Browser timer preview completed. Hardware monitor cutoff requires the Windows desktop agent.' : '웹 타이머 미리보기가 완료되었습니다. 실제 모니터 소등은 Windows 데스크톱 앱에서 실행됩니다.',
          lastStepTitle: lang === 'en' ? 'Display Off Previewed' : '화면 끄기 시퀀스 완료',
          lastStepDesc: lang === 'en' ? 'Display standby trigger previewed cleanly in browser.' : '브라우저 미리보기에서 모니터 절전 타이밍 확인을 마쳤습니다.'
        };
      case 'logout':
        return {
          title: lang === 'en' ? 'Browser Preview: Session Sign Out' : '브라우저 미리보기: 로그아웃 시퀀스',
          icon: LogOut,
          color: 'text-emerald-400',
          finalDesc: lang === 'en' ? 'Browser timer preview completed. OS user logoff requires the Windows desktop agent.' : '웹 타이머 미리보기가 완료되었습니다. 실제 사용자 로그아웃은 Windows 데스크톱 앱에서 실행됩니다.',
          lastStepTitle: lang === 'en' ? 'Session Close Previewed' : '로그아웃 시퀀스 완료',
          lastStepDesc: lang === 'en' ? 'Session logoff sequence preview finished cleanly.' : '세션 종료 타이밍 미리보기를 마쳤습니다.'
        };
      default:
        return {
          title: lang === 'en' ? 'Browser Preview: Power Sequence' : '브라우저 미리보기: 전원 동작 확인',
          icon: Power,
          color: 'text-gray-400',
          finalDesc: lang === 'en' ? 'Browser power preview finished normally.' : '지정된 전원 동작 미리보기가 정상 종료되었습니다.',
          lastStepTitle: lang === 'en' ? 'Sequence Complete' : '시퀀스 완료',
          lastStepDesc: lang === 'en' ? 'Timer session restored to standby.' : '타이머 상태를 대기 상태로 안전하게 정리했습니다.'
        };
    }
  };

  const meta = getSimMeta();

  const steps = [
    { 
      title: lang === 'en' ? 'Validating Active Timer State' : '예약 타이머 상태 확인', 
      desc: lang === 'en' ? 'Confirming selected power mode and force-close preference (/f)...' : '선택된 전원 동작 모드와 강제 종료 옵션(/f)을 확인하는 중...' 
    },
    { 
      title: lang === 'en' ? 'Flushing Browser Preferences' : '로컬 설정 상태 동기화', 
      desc: lang === 'en' ? 'Persisting active logs and schedule state safely to browser storage...' : '동작 기록과 예약 상태를 브라우저 저장소에 안전하게 기록하는 중...' 
    },
    { 
      title: lang === 'en' ? 'Checking Native Host Availability' : '네이티브 데스크톱 권한 확인', 
      desc: lang === 'en' ? 'Web browser preview cannot execute OS shutdown directly; preparing CLI / EXE handoff...' : '브라우저 환경은 OS 전원을 직접 차단할 수 없어 미리보기 모드로 전환하는 중...' 
    },
    { 
      title: meta.lastStepTitle, 
      desc: meta.lastStepDesc 
    }
  ];

  useEffect(() => {
    if (step < steps.length) {
      const timer = setTimeout(() => {
        setStep(prev => prev + 1);
      }, 1200);
      return () => clearTimeout(timer);
    } else {
      setComplete(true);
    }
  }, [step, steps.length]);

  useEffect(() => {
    if (!complete) return;
    
    if (autoCloseSec > 0) {
      const timer = setTimeout(() => {
        setAutoCloseSec(prev => prev - 1);
      }, 1000);
      return () => clearTimeout(timer);
    } else {
      onClose();
    }
  }, [complete, autoCloseSec, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const CurrentIcon = meta.icon;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={meta.title}
        className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070e17] text-white select-none"
      >
        {/* Soft custom color-glowing background ambient light */}
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-[130px]" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-[130px]" />

        {!complete ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="z-10 flex flex-col items-center max-w-md w-full px-6 text-center"
          >
            {/* Elegant Spinning Gear / Circle */}
            <div className="relative w-24 h-24 mb-6 flex items-center justify-center bg-white/5 rounded-full border border-white/10 backdrop-blur-md shadow-2xl">
              <Loader2 className={`w-12 h-12 ${meta.color} animate-spin`} />
              <div className={`absolute inset-0 border border-t-transparent ${meta.color} rounded-full animate-ping opacity-25`} />
            </div>

            {/* Title representing mode */}
            <h2 className="font-display font-extrabold text-2xl tracking-tight mb-1.5 flex items-center gap-2 justify-center">
              <CurrentIcon className={`w-6 h-6 ${meta.color} animate-pulse`} />
              <span>{meta.title}</span>
            </h2>
            <p className="text-gray-400 font-semibold text-[11px] mb-3 uppercase tracking-widest font-mono">
              {lang === 'en' ? `Browser Preview Power Mode: ${mode}` : `브라우저 미리보기 모드: ${mode}`}
            </p>

            {forceClose && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 mb-6 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-400 text-[10px] font-bold">
                <span>{lang === 'en' ? 'Force Close Running Apps (/f) Active' : '실행 중인 앱 강제 종료 플래그 (/f) 적용됨'}</span>
              </div>
            )}

            {/* Sequence Status Bar */}
            <div className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-left backdrop-blur-lg mb-8">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-blue-400 uppercase font-mono">
                  {lang === 'en' ? `Step ${Math.min(step + 1, steps.length)} / ${steps.length}` : `동작 단계 ${Math.min(step + 1, steps.length)} / ${steps.length}`}
                </span>
                <span className="text-[10.5px] text-gray-400 font-mono">
                  {Math.round((Math.min(step, steps.length) / steps.length) * 100)}% {lang === 'en' ? 'Completed' : '진행됨'}
                </span>
              </div>
              
              {/* Progress Bar */}
              <div
                role="progressbar"
                aria-label={meta.title}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round((Math.min(step, steps.length) / steps.length) * 100)}
                className="w-full h-2 bg-white/10 rounded-full overflow-hidden mb-3"
              >
                <motion.div
                  className="h-full bg-blue-500 rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${(Math.min(step, steps.length) / steps.length) * 100}%` }}
                  transition={{ duration: 0.4 }}
                />
              </div>

              {step < steps.length ? (
                <div>
                  <h4 className="text-sm font-semibold mb-0.5 text-gray-200">{steps[step].title}</h4>
                  <p className="text-[11.5px] text-gray-400 leading-relaxed font-sans">{steps[step].desc}</p>
                </div>
              ) : (
                <div>
                  <h4 className="text-sm font-semibold mb-0.5 text-gray-200">{lang === 'en' ? 'Finalizing Preview' : '미리보기 정리 중'}</h4>
                  <p className="text-[11.5px] text-gray-400 leading-relaxed">
                    {lang === 'en' ? 'Completing browser preview sequence...' : '브라우저 미리보기 시퀀스를 마무리하는 중...'}
                  </p>
                </div>
              )}
            </div>

            {/* Instant Emergency Force Cancel */}
            <button
              id="btn-simulation-cancel"
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 bg-white/10 hover:bg-white/15 active:scale-95 border border-white/10 hover:border-white/20 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer"
            >
              {lang === 'en' ? 'Close Preview & Return' : '미리보기 닫기 (작업 공간 복귀)'}
            </button>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="z-10 flex flex-col items-center max-w-sm w-full px-6 text-center"
          >
            <div className="w-20 h-20 bg-green-500/10 border border-green-500/30 rounded-full flex items-center justify-center text-green-400 mb-5 shadow-lg shadow-green-500/5 animate-bounce">
              <ShieldCheck className="w-10 h-10" />
            </div>

            <h3 className="font-display font-bold text-xl mb-2 text-gray-100">
              {lang === 'en' ? 'Preview Completed' : '동작 미리보기 완료'}
            </h3>
            <p className="text-xs text-gray-400 leading-relaxed px-2 mb-2 font-sans">
              {meta.finalDesc}
            </p>
            <p className="text-[11px] text-amber-400 font-medium mb-8 animate-pulse">
              {lang === 'en' 
                ? `Automatically returning to main screen in ${autoCloseSec} seconds...` 
                : `${autoCloseSec}초 후 자동으로 메인 화면으로 복구됩니다...`}
            </p>

            <div className="flex gap-2.5 w-full">
              <button
                id="btn-sim-reset"
                type="button"
                onClick={onRestartSimulation}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 active:scale-95 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-blue-600/30 font-display"
              >
                <Power className="w-3.5 h-3.5" />
                {lang === 'en' ? 'Design New Timer' : '새 예약 설계하기'}
              </button>
              <button
                id="btn-sim-exit"
                type="button"
                onClick={onClose}
                className="flex-1 py-3 bg-white/10 hover:bg-white/15 active:scale-95 border border-white/10 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer font-display"
              >
                {lang === 'en' ? 'Close Main Window' : '메인 창 닫기'}
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </AnimatePresence>
  );
}
