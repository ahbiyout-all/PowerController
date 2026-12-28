import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  Play,
  Pause,
  RotateCcw,
  Power,
  Maximize2,
  Sliders,
} from 'lucide-react';
import { PowerMode, TimerState } from '../types';
import { isFinalMinutePulseActive, isFinalTenSecondsActive } from '../utils/timerHelpers';
import {
  formatEstimatedCompletionTime,
  resolveCompactPrimaryAction,
} from '../utils/uxHelpers';
import {
  COMPACT_ACTION_ITEMS,
  type CompactWidgetDesign,
} from './compact/CompactWidgetShared';
import { CompactConfigDrawer } from './compact/CompactConfigDrawer';
import {
  CompactControlButtons,
  CompactDialerInput,
  CompactQuickPresets,
} from './compact/CompactControlSections';
import {
  CompactCleanCardView,
  CompactCyberHudView,
  CompactRetroLedView,
  CompactStandardView,
} from './compact/CompactWidgetDesigns';

export type { CompactWidgetDesign };

export interface CompactWidgetProps {
  lang: 'ko' | 'en';
  widgetDesign: CompactWidgetDesign;
  setWidgetDesign: (design: CompactWidgetDesign) => void;
  widgetWidth: number;
  setWidgetWidth: (w: number) => void;
  clockFontSize: number;
  setClockFontSize: (s: number) => void;
  timerFontSize: number;
  setTimerFontSize: (s: number) => void;
  widgetOpacity: number;
  handleWidgetOpacityChange: (op: number) => void;
  showCurrentTimeCompact: boolean;
  handleShowCurrentTimeCompactChange: (show: boolean) => void;
  selectedFont: string;
  handleFontChange: (font: string) => void;
  powerMode: PowerMode;
  handleModeChange: (mode: PowerMode) => void;
  timerState: TimerState;
  secondsRemaining: number;
  totalSeconds: number;
  inputH: number;
  inputM: number;
  inputS: number;
  setInputH: (h: number) => void;
  setInputM: (m: number) => void;
  setInputS: (s: number) => void;
  handleStartTimer: () => void;
  handlePauseTimer: () => void;
  handleResumeTimer: () => void;
  handleResetTimer: () => void;
  handleTimerComplete: () => void;
  handleQuickPreset: (mins: number) => void;
  onExtendTimer?: (deltaSeconds: number) => void;
  toggleAlwaysOnTop: () => void;
  isWarningActive: boolean;
  currentThemeConfig: any;
  formatTimeStr: (s: number) => string;
  getPowerModeKorean: (m: PowerMode) => string;
  isPowerSavingActive?: boolean;
  batteryLevel?: number;
}

export default function CompactWidget({
  lang,
  widgetDesign,
  setWidgetDesign,
  widgetWidth,
  setWidgetWidth,
  clockFontSize,
  setClockFontSize,
  timerFontSize,
  setTimerFontSize,
  widgetOpacity,
  handleWidgetOpacityChange,
  showCurrentTimeCompact,
  handleShowCurrentTimeCompactChange,
  selectedFont,
  powerMode,
  handleModeChange,
  timerState,
  secondsRemaining,
  totalSeconds,
  inputH,
  inputM,
  inputS,
  setInputH,
  setInputM,
  setInputS,
  handleStartTimer,
  handlePauseTimer,
  handleResumeTimer,
  handleResetTimer,
  handleTimerComplete,
  handleQuickPreset,
  onExtendTimer,
  toggleAlwaysOnTop,
  isWarningActive,
  currentThemeConfig,
  formatTimeStr,
  getPowerModeKorean,
  isPowerSavingActive = false,
  batteryLevel,
}: CompactWidgetProps) {
  const [showConfigDrawer, setShowConfigDrawer] = useState<boolean>(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [confirmTriggerArmed, setConfirmTriggerArmed] = useState<boolean>(false);

  useEffect(() => {
    if (!showCurrentTimeCompact && timerState === 'idle') return;
    setNowTick(Date.now());
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [showCurrentTimeCompact, timerState]);

  useEffect(() => {
    if (!confirmTriggerArmed) return;
    const timeout = setTimeout(() => setConfirmTriggerArmed(false), 4000);
    return () => clearTimeout(timeout);
  }, [confirmTriggerArmed]);

  useEffect(() => {
    setConfirmTriggerArmed(false);
  }, [powerMode, timerState]);

  const isLightTheme =
    Boolean(currentThemeConfig?.text?.includes('#0f172a')) ||
    Boolean(currentThemeConfig?.text?.includes('#2c2217'));

  const effectiveOpacity = isPowerSavingActive ? Math.min(widgetOpacity * 0.65, 45) : widgetOpacity;

  const currentTimeFormatted = new Date(nowTick).toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const getStrokeDashOffset = () => {
    if (totalSeconds === 0) return 0;
    const circumference = 2 * Math.PI * 66;
    const progress = secondsRemaining / totalSeconds;
    return circumference * (1 - progress);
  };

  const etaInfo = formatEstimatedCompletionTime(secondsRemaining, new Date(nowTick), lang);
  const isFinalTenSeconds = isFinalTenSecondsActive(timerState, secondsRemaining);
  const isFinalMinute = isFinalMinutePulseActive(timerState, secondsRemaining);
  const minimalPrimaryAction = resolveCompactPrimaryAction(timerState);

  const renderConfigDrawer = (forceDark = false) => (
    <CompactConfigDrawer
      open={showConfigDrawer}
      lightDrawer={isLightTheme && !forceDark}
      lang={lang}
      widgetDesign={widgetDesign}
      setWidgetDesign={setWidgetDesign}
      widgetWidth={widgetWidth}
      setWidgetWidth={setWidgetWidth}
      clockFontSize={clockFontSize}
      setClockFontSize={setClockFontSize}
      timerFontSize={timerFontSize}
      setTimerFontSize={setTimerFontSize}
      widgetOpacity={widgetOpacity}
      handleWidgetOpacityChange={handleWidgetOpacityChange}
      showCurrentTimeCompact={showCurrentTimeCompact}
      handleShowCurrentTimeCompactChange={handleShowCurrentTimeCompactChange}
    />
  );

  const renderControlButtons = () => (
    <CompactControlButtons
      lang={lang}
      powerMode={powerMode}
      timerState={timerState}
      confirmTriggerArmed={confirmTriggerArmed}
      setConfirmTriggerArmed={setConfirmTriggerArmed}
      textColorClass={currentThemeConfig.text}
      getPowerModeKorean={getPowerModeKorean}
      handleStartTimer={handleStartTimer}
      handlePauseTimer={handlePauseTimer}
      handleResumeTimer={handleResumeTimer}
      handleResetTimer={handleResetTimer}
      handleTimerComplete={handleTimerComplete}
    />
  );

  const renderDialerInput = (forceDark = false) => (
    <CompactDialerInput
      lang={lang}
      lightDialer={isLightTheme && !forceDark}
      timerState={timerState}
      inputH={inputH}
      inputM={inputM}
      inputS={inputS}
      setInputH={setInputH}
      setInputM={setInputM}
      setInputS={setInputS}
      handleStartTimer={handleStartTimer}
      etaLabel={etaInfo ? etaInfo.label : null}
    />
  );

  const renderQuickPresets = (forceDark = false) => (
    <CompactQuickPresets
      lang={lang}
      lightPreset={isLightTheme && !forceDark}
      timerState={timerState}
      handleQuickPreset={handleQuickPreset}
      onExtendTimer={onExtendTimer}
    />
  );

  const sharedDesignProps = {
    lang,
    widgetWidth,
    effectiveOpacity,
    clockFontSize,
    timerFontSize,
    showCurrentTimeCompact,
    currentTimeFormatted,
    selectedFont,
    powerMode,
    handleModeChange,
    secondsRemaining,
    totalSeconds,
    isWarningActive,
    isFinalMinute,
    isFinalTenSeconds,
    isPaused: timerState === 'paused',
    isLightTheme,
    isPowerSavingActive,
    batteryLevel,
    currentThemeConfig,
    formatTimeStr,
    getPowerModeKorean,
    showConfigDrawer,
    onToggleConfigDrawer: () => setShowConfigDrawer(prev => !prev),
    toggleAlwaysOnTop,
    getStrokeDashOffset,
    renderConfigDrawer,
    renderControlButtons,
    renderDialerInput,
    renderQuickPresets,
  };

  if (widgetDesign === 'standard') {
    return <CompactStandardView {...sharedDesignProps} />;
  }

  if (widgetDesign === 'cyber_hud') {
    return <CompactCyberHudView {...sharedDesignProps} />;
  }

  // DESIGN 3: MINIMAL SLIM BAR
  if (widgetDesign === 'minimal_bar') {
    return (
      <motion.div
        key="minimal-bar"
        layout
        initial={{ opacity: 0, scale: 0.88, y: -10 }}
        animate={{ opacity: effectiveOpacity / 100, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.88, y: -10 }}
        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        style={{ width: `${widgetWidth}px` }}
        className="flex flex-col gap-2 select-none"
      >
        <div className="rounded-2xl shadow-2xl border border-blue-500/50 bg-gray-900/95 px-3 pt-2 pb-1.5 text-white flex flex-col gap-1.5 transition-colors duration-300 ease-in-out overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const nextIdx = (COMPACT_ACTION_ITEMS.findIndex((a) => a.id === powerMode) + 1) % COMPACT_ACTION_ITEMS.length;
                handleModeChange(COMPACT_ACTION_ITEMS[nextIdx].id);
              }}
              className={`shrink-0 px-2 py-1 rounded-full text-[13.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                powerMode === 'shutdown' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'
              }`}
              title={lang === 'en' ? 'Click to cycle mode' : '클릭하여 전원 동작 변경'}
              aria-label={lang === 'en' ? 'Cycle power mode' : '전원 동작 변경'}
            >
              <Power className="w-3 h-3" />
              <span>{getPowerModeKorean(powerMode)}</span>
            </button>

            <div className="flex-1 min-h-0 flex items-center justify-center gap-2 font-mono transition-all duration-300 ease-in-out">
              {isPowerSavingActive && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                  {lang === 'en' ? 'ECO' : '절전'}
                </span>
              )}
              {showCurrentTimeCompact && (
                <span style={{ fontSize: `${clockFontSize}px` }} className="text-gray-400 transition-all duration-300 ease-in-out">
                  {currentTimeFormatted}
                </span>
              )}
              <span
                style={{ fontSize: `${timerFontSize}px` }}
                className={`font-bold tabnum transition-all duration-300 ease-in-out ${
                  isFinalTenSeconds
                    ? 'text-rose-400 animate-countdown-pulse drop-shadow-[0_0_8px_rgba(244,63,94,0.55)]'
                    : 'text-white'
                }`}
              >
                {formatTimeStr(secondsRemaining)}
              </span>
            </div>

            <div className="shrink-0 flex items-center gap-1 transition-all duration-300 ease-in-out">
              {minimalPrimaryAction === 'pause' ? (
                <button
                  type="button"
                  onClick={handlePauseTimer}
                  className="p-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-white cursor-pointer"
                  aria-label={lang === 'en' ? 'Pause' : '일시정지'}
                  title={lang === 'en' ? 'Pause' : '일시정지'}
                >
                  <Pause className="w-3 h-3" />
                </button>
              ) : minimalPrimaryAction === 'resume' ? (
                <button
                  type="button"
                  onClick={handleResumeTimer}
                  className="p-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  aria-label={lang === 'en' ? 'Resume' : '재개'}
                  title={lang === 'en' ? 'Resume' : '재개'}
                >
                  <Play className="w-3 h-3 fill-white" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartTimer}
                  className="p-1.5 rounded-full bg-green-600 hover:bg-green-500 text-white cursor-pointer"
                  aria-label={lang === 'en' ? 'Start' : '시작'}
                  title={lang === 'en' ? 'Start' : '시작'}
                >
                  <Play className="w-3 h-3 fill-white" />
                </button>
              )}

              <button
                type="button"
                onClick={handleResetTimer}
                className="p-1.5 rounded-full bg-gray-800 hover:bg-gray-700 text-gray-300 cursor-pointer"
                aria-label={lang === 'en' ? 'Reset' : '리셋'}
                title={lang === 'en' ? 'Reset' : '리셋'}
              >
                <RotateCcw className="w-3 h-3" />
              </button>

              <button
                type="button"
                onClick={() => setShowConfigDrawer(!showConfigDrawer)}
                aria-expanded={showConfigDrawer}
                className="p-1.5 rounded-full hover:bg-gray-800 text-gray-400 cursor-pointer"
                aria-label={lang === 'en' ? 'Options' : '옵션 설정'}
                title={lang === 'en' ? 'Options' : '옵션 설정'}
              >
                <Sliders className="w-3 h-3" />
              </button>

              <button
                type="button"
                onClick={toggleAlwaysOnTop}
                className="p-1.5 rounded-full hover:bg-gray-800 text-gray-400 cursor-pointer"
                aria-label={lang === 'en' ? 'Maximize' : '전체 창 복귀'}
                title={lang === 'en' ? 'Maximize' : '전체 창 복귀'}
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="progressbar"
              aria-label={lang === 'en' ? 'Timer progress' : '타이머 진행률'}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={totalSeconds ? Math.min(100, Math.round((secondsRemaining / totalSeconds) * 100)) : 0}
              className="flex-1 h-1 rounded-full bg-gray-800 overflow-hidden"
            >
              <div
                className={`h-full transition-all duration-500 ${
                  isFinalTenSeconds ? 'bg-rose-500' : timerState === 'paused' ? 'bg-amber-400' : 'bg-blue-500'
                }`}
                style={{ width: `${totalSeconds ? Math.min(100, Math.round((secondsRemaining / totalSeconds) * 100)) : 0}%` }}
              />
            </div>
            {etaInfo && (
              <span className="text-[10px] font-mono tabular-nums text-gray-400 shrink-0">
                {etaInfo.label}
              </span>
            )}
          </div>
        </div>

        {showConfigDrawer && (
          <div className="rounded-2xl overflow-hidden shadow-2xl border border-blue-500/40 bg-gray-900/95">
            {renderConfigDrawer(true)}
          </div>
        )}
      </motion.div>
    );
  }

  if (widgetDesign === 'retro_led') {
    return <CompactRetroLedView {...sharedDesignProps} />;
  }

  return <CompactCleanCardView {...sharedDesignProps} />;
}
