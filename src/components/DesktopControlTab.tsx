import React, { useEffect, useState } from 'react';
import {
  Clock,
  Pause,
  Play,
  RotateCcw,
  Square,
  Timer,
} from 'lucide-react';
import { isFinalMinutePulseActive, isFinalTenSecondsActive } from '../utils/timerHelpers';
import {
  formatEstimatedCompletionTime,
  getScheduleTargetHint,
  resolveScheduleQuickTarget,
  type ScheduleQuickTargetPreset,
} from '../utils/uxHelpers';
import { DesktopPowerModeSelector } from './timer/DesktopPowerModeSelector';
import { DesktopTimeInputsPanel } from './timer/DesktopTimeInputsPanel';
import { CountdownProgressRing } from './timer/CountdownProgressRing';
import { PreShutdownGuardCard } from './timer/PreShutdownGuardCard';
import { AutoDeferAlertBanner } from './timer/AutoDeferAlertBanner';
import type { ThemeType } from '../types';
import type { SystemTelemetrySnapshot } from '../hooks/useSystemTelemetry';
import type {
  AutoDeferNoticeState,
  PreShutdownGuardConfig,
  PreShutdownGuardEvaluation,
} from '../utils/preShutdownGuards';

export type PowerModeType = 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';
export type SoundEffectTrigger = 'buttonClick' | 'warningTick' | 'hourlyChime' | 'timerAlarm' | 'actionSuccess';

export interface DesktopControlTabProps {
  theme?: ThemeType;
  isLight: boolean;
  L: (ko: string, en: string) => string;
  runType: 'timer' | 'schedule';
  setRunType: React.Dispatch<React.SetStateAction<'timer' | 'schedule'>>;
  powerMode: PowerModeType;
  setPowerMode: React.Dispatch<React.SetStateAction<PowerModeType>>;
  inputH: number;
  setInputH: React.Dispatch<React.SetStateAction<number>>;
  inputM: number;
  setInputM: React.Dispatch<React.SetStateAction<number>>;
  inputS: number;
  setInputS: React.Dispatch<React.SetStateAction<number>>;
  remainingSeconds: number;
  totalSeconds?: number;
  isTimerRunning: boolean;
  isTimerPaused: boolean;
  formatDigitalTime: (sec: number) => string;
  startTimer: () => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  stopTimer: () => void;
  resetTimer: () => void;
  addPresetTime: (sec: number) => void;
  applyPresetSeconds: (sec: number) => void;
  autoStart: boolean;
  onAutoStartChange: (checked: boolean) => void;
  bootToTray: boolean;
  onBootToTrayChange: (checked: boolean) => void;
  minimizeToTray: boolean;
  onMinimizeToTrayChange: (checked: boolean) => void;
  forceClose: boolean;
  onForceCloseChange: (checked: boolean) => void;
  playSoundEffect: (trigger: SoundEffectTrigger) => void;
  showInAppToast: (msg: string) => void;
  panelBg: string;
  cardBg: string;
  inputFieldBg: string;
  subtleBtnBg: string;
  subtleDivider: string;
  primaryText: string;
  secondaryText: string;
  systemStatus?: SystemTelemetrySnapshot | null;
  guardConfig?: PreShutdownGuardConfig;
  onGuardConfigChange?: (next: PreShutdownGuardConfig) => void;
  guardEvaluation?: PreShutdownGuardEvaluation | null;
  deferNotice?: AutoDeferNoticeState | null;
  onRunNow?: () => void;
  onDismissDeferNotice?: () => void;
}

export const DesktopControlTab: React.FC<DesktopControlTabProps> = ({
  isLight,
  L,
  runType,
  setRunType,
  powerMode,
  setPowerMode,
  inputH,
  setInputH,
  inputM,
  setInputM,
  inputS,
  setInputS,
  remainingSeconds,
  totalSeconds,
  isTimerRunning,
  isTimerPaused,
  formatDigitalTime,
  startTimer,
  pauseTimer,
  resumeTimer,
  stopTimer,
  resetTimer,
  addPresetTime,
  applyPresetSeconds,
  autoStart,
  onAutoStartChange,
  bootToTray,
  onBootToTrayChange,
  minimizeToTray,
  onMinimizeToTrayChange,
  forceClose,
  onForceCloseChange,
  playSoundEffect,
  showInAppToast,
  panelBg,
  cardBg,
  inputFieldBg,
  subtleBtnBg,
  subtleDivider,
  primaryText,
  secondaryText,
  theme = 'beige',
  systemStatus = null,
  guardConfig,
  onGuardConfigChange,
  guardEvaluation,
  deferNotice,
  onRunNow,
  onDismissDeferNotice,
}) => {
  const [powerModeDisplayMode, setPowerModeDisplayMode] = useState<'dropdown' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('desktop_power_mode_display');
      return (saved as 'dropdown' | 'grid') || 'dropdown';
    } catch {
      return 'dropdown';
    }
  });

  const isFinalTenSeconds = isFinalTenSecondsActive(isTimerRunning, remainingSeconds, isTimerPaused);
  const isFinalMinute = isFinalMinutePulseActive(isTimerRunning, remainingSeconds, isTimerPaused);
  const effectiveTotalSeconds =
    totalSeconds !== undefined && totalSeconds > 0 ? totalSeconds : Math.max(1, remainingSeconds);
  const ringTrackClassName = isLight ? 'stroke-slate-300/70' : 'stroke-slate-700/60';
  const ringProgressClassName = isFinalTenSeconds
    ? 'stroke-rose-500'
    : isTimerRunning
    ? isTimerPaused
      ? 'stroke-amber-500'
      : 'stroke-emerald-500'
    : 'stroke-blue-500';
  const ringGlowClassName = isFinalTenSeconds
    ? 'stroke-rose-500'
    : isTimerRunning
    ? isTimerPaused
      ? 'stroke-amber-400'
      : 'stroke-emerald-400'
    : 'stroke-blue-400';
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const langKey = L('ko', 'en') as 'ko' | 'en';
  const scheduleHint =
    !isTimerRunning && runType === 'schedule'
      ? getScheduleTargetHint(inputH, inputM, nowDate, langKey)
      : null;
  const etaInfo =
    (isTimerRunning && !isTimerPaused) || (!isTimerRunning && runType === 'timer')
      ? formatEstimatedCompletionTime(remainingSeconds, nowDate, langKey)
      : null;

  const handleApplyScheduleQuickTarget = (preset: ScheduleQuickTargetPreset) => {
    const { hour, minute } = resolveScheduleQuickTarget(preset, new Date());
    setInputH(hour);
    setInputM(minute);
    playSoundEffect('buttonClick');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch">
        {/* Left Column: Run Mode + Digital Countdown + Primary CTA */}
        <div className={`md:col-span-5 border rounded-lg p-3.5 flex flex-col justify-between gap-3 ${panelBg}`}>
          <div className={`grid grid-cols-2 gap-1 p-1 rounded border ${cardBg}`}>
            <button
              type="button"
              aria-pressed={runType === 'timer'}
              onClick={() => {
                setRunType('timer');
                playSoundEffect('buttonClick');
              }}
              className={`py-1.5 px-2 rounded font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                runType === 'timer' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              <Timer className="w-3.5 h-3.5 shrink-0" />
              <span>{L('시간 타이머', 'Countdown')}</span>
            </button>
            <button
              type="button"
              aria-pressed={runType === 'schedule'}
              onClick={() => {
                setRunType('schedule');
                if (inputH > 23) setInputH(23);
                playSoundEffect('buttonClick');
              }}
              className={`py-1.5 px-2 rounded font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                runType === 'schedule' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{L('특정 시각 예약', 'Target Time')}</span>
            </button>
          </div>

          <div
            className={`border rounded-md py-6 px-3 text-center flex-1 flex flex-col items-center justify-center transition-all duration-300 ${cardBg} ${
              isFinalTenSeconds
                ? isLight
                  ? 'border-rose-500/80 ring-2 ring-rose-500/20 bg-rose-50/40'
                  : 'border-rose-500/80 ring-2 ring-rose-500/25 shadow-lg shadow-rose-500/10'
                : ''
            }`}
          >
            <CountdownProgressRing
              remainingSeconds={remainingSeconds}
              totalSeconds={effectiveTotalSeconds}
              size={208}
              strokeWidth={7}
              trackClassName={ringTrackClassName}
              progressClassName={ringProgressClassName}
              glowClassName={ringGlowClassName}
              isPaused={isTimerRunning && isTimerPaused}
              isFinalMinute={isFinalMinute}
              isFinalTenSeconds={isFinalTenSeconds}
              ariaLabel={L('타이머 진행률', 'Timer progress')}
            >
              <div
                className={`text-[10.5px] font-semibold mb-1.5 tabular-nums leading-tight ${
                  isFinalTenSeconds
                    ? isLight
                      ? 'text-rose-600 animate-pulse'
                      : 'text-rose-400 animate-pulse'
                    : secondaryText
                }`}
              >
                {isTimerRunning
                  ? isTimerPaused
                    ? L('일시 정지 상태', 'Timer Paused')
                    : isFinalTenSeconds
                    ? L('잠시 후 동작 실행', 'Executing Imminently')
                    : L('카운트다운 실행 중', 'Countdown Running')
                  : runType === 'schedule' && scheduleHint
                  ? L(`목표: ${scheduleHint.label}`, `Target: ${scheduleHint.label}`)
                  : L('대기 상태 (실행 준비)', 'Standby (Ready)')}
              </div>
              <div
                className={`text-[28px] sm:text-[31px] leading-none font-mono font-bold tracking-wider tabular-nums transition-colors duration-200 ${
                  isTimerRunning
                    ? isTimerPaused
                      ? isLight
                        ? 'text-amber-700'
                        : 'text-amber-400'
                      : isFinalTenSeconds
                      ? `${isLight ? 'text-rose-600' : 'text-rose-400'} animate-countdown-pulse drop-shadow-[0_0_12px_rgba(244,63,94,0.45)]`
                      : isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                    : isLight
                    ? 'text-blue-700'
                    : 'text-blue-400'
                }`}
              >
                {formatDigitalTime(remainingSeconds)}
              </div>
              <div className={`text-[10.5px] mt-1.5 font-semibold leading-tight ${secondaryText}`}>
                {L('예정 동작:', 'Action:')}{' '}
                <span className={primaryText}>
                  {powerMode === 'shutdown'
                    ? L('시스템 종료', 'Shutdown')
                    : powerMode === 'restart'
                    ? L('다시 시작', 'Restart')
                    : powerMode === 'sleep'
                    ? L('절전 모드', 'Sleep')
                    : powerMode === 'screenoff'
                    ? L('화면 끄기', 'Screen Off')
                    : powerMode === 'logout'
                    ? L('로그아웃', 'Sign Out')
                    : L('알람 알림', 'Alarm Only')}
                </span>
              </div>
            </CountdownProgressRing>
            {etaInfo && (
              <div className={`text-[11px] mt-1 font-mono tabular-nums font-semibold ${secondaryText}`}>
                {etaInfo.label}
              </div>
            )}
            {isTimerRunning && (
              <div className="mt-3 flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => addPresetTime(5 * 60)}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-bold font-mono tabular-nums border cursor-pointer transition-colors ${subtleBtnBg}`}
                >
                  {L('+5분 연장', '+5m Extend')}
                </button>
                <button
                  type="button"
                  onClick={() => addPresetTime(10 * 60)}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-bold font-mono tabular-nums border cursor-pointer transition-colors ${subtleBtnBg}`}
                >
                  {L('+10분 연장', '+10m Extend')}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!isTimerRunning ? (
              <button
                type="button"
                onClick={startTimer}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>{L('타이머 시작', 'Start Timer')}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={isTimerPaused ? resumeTimer : pauseTimer}
                  className={`flex-1 py-2.5 text-white font-bold rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    isTimerPaused ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-amber-600 hover:bg-amber-500'
                  }`}
                >
                  {isTimerPaused ? <Play className="w-4 h-4 fill-white" /> : <Pause className="w-4 h-4" />}
                  <span>{isTimerPaused ? L('재개', 'Resume') : L('일시정지', 'Pause')}</span>
                </button>
                <button
                  type="button"
                  onClick={stopTimer}
                  className="px-3 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-white" />
                  <span>{L('중지', 'Stop')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={resetTimer}
              className={`px-3 py-2.5 font-bold rounded flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap border ${subtleBtnBg}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{L('리셋', 'Reset')}</span>
            </button>
          </div>
        </div>

        {/* Right Column: Power Action + Time Spinboxes + Quick Presets + Options */}
        <div className={`md:col-span-7 border rounded-lg p-3.5 flex flex-col justify-between gap-3 ${panelBg}`}>
          <DesktopPowerModeSelector
            L={L}
            powerMode={powerMode}
            setPowerMode={setPowerMode}
            powerModeDisplayMode={powerModeDisplayMode}
            onDisplayModeChange={setPowerModeDisplayMode}
            inputFieldBg={inputFieldBg}
            subtleBtnBg={subtleBtnBg}
            secondaryText={secondaryText}
            playSoundEffect={playSoundEffect}
            showInAppToast={showInAppToast}
          />

          <DesktopTimeInputsPanel
            theme={theme}
            isLight={isLight}
            L={L}
            runType={runType}
            isTimerRunning={isTimerRunning}
            inputH={inputH}
            setInputH={setInputH}
            inputM={inputM}
            setInputM={setInputM}
            inputS={inputS}
            setInputS={setInputS}
            startTimer={startTimer}
            addPresetTime={addPresetTime}
            applyPresetSeconds={applyPresetSeconds}
            onApplyScheduleQuickTarget={handleApplyScheduleQuickTarget}
            cardBg={cardBg}
            inputFieldBg={inputFieldBg}
            subtleBtnBg={subtleBtnBg}
            subtleDivider={subtleDivider}
            secondaryText={secondaryText}
          />

          {/* Core Execution Options */}
          <div className={`border rounded-md p-2.5 ${cardBg}`}>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
              <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => onAutoStartChange(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                />
                <span>{L('시작 시 자동 실행', 'Run on Startup')}</span>
              </label>
              <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                <input
                  type="checkbox"
                  checked={bootToTray}
                  onChange={(e) => onBootToTrayChange(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                />
                <span>{L('부팅 시 트레이', 'Boot to Tray')}</span>
              </label>
              <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                <input
                  type="checkbox"
                  checked={minimizeToTray}
                  onChange={(e) => onMinimizeToTrayChange(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                />
                <span>{L('최소화 시 트레이', 'Min to Tray')}</span>
              </label>
              <label
                className={`flex items-center gap-1.5 cursor-pointer font-semibold ${
                  isLight ? 'text-emerald-700' : 'text-emerald-400'
                }`}
                title={L('저장되지 않은 작업 강제 닫기', 'Force close unsaved apps')}
              >
                <input
                  type="checkbox"
                  checked={forceClose}
                  onChange={(e) => onForceCloseChange(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                />
                <span>{L('저장 안 된 앱 강제 종료 (/f)', 'Force Close Unsaved Apps (/f)')}</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {deferNotice && onDismissDeferNotice && (
        <AutoDeferAlertBanner
          theme={theme}
          lang={langKey}
          notice={deferNotice}
          onExtendMinutes={(mins) => addPresetTime(mins * 60)}
          onRunNow={() => onRunNow?.()}
          onCancelTimer={resetTimer}
          onDismiss={onDismissDeferNotice}
        />
      )}

      {guardConfig && onGuardConfigChange && (
        <PreShutdownGuardCard
          theme={theme}
          lang={langKey}
          config={guardConfig}
          onChange={onGuardConfigChange}
          systemStatus={systemStatus}
          evaluation={guardEvaluation}
        />
      )}
    </div>
  );
};
