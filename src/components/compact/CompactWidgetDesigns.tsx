import React from 'react';
import { motion } from 'motion/react';
import { Maximize2, Sliders } from 'lucide-react';
import type { PowerMode } from '../../types';
import { PowerControllerLogo } from '../PowerControllerLogo';
import { CountdownProgressRing } from '../timer/CountdownProgressRing';
import { COMPACT_ACTION_ITEMS } from './CompactWidgetShared';

export interface CompactDesignSharedProps {
  lang: 'ko' | 'en';
  widgetWidth: number;
  effectiveOpacity: number;
  clockFontSize: number;
  timerFontSize: number;
  showCurrentTimeCompact: boolean;
  currentTimeFormatted: string;
  selectedFont: string;
  powerMode: PowerMode;
  handleModeChange: (mode: PowerMode) => void;
  secondsRemaining: number;
  totalSeconds: number;
  isWarningActive: boolean;
  isFinalMinute?: boolean;
  isFinalTenSeconds: boolean;
  isPaused?: boolean;
  isLightTheme: boolean;
  isPowerSavingActive: boolean;
  batteryLevel?: number;
  currentThemeConfig: any;
  formatTimeStr: (s: number) => string;
  getPowerModeKorean: (m: PowerMode) => string;
  showConfigDrawer: boolean;
  onToggleConfigDrawer: () => void;
  toggleAlwaysOnTop: () => void;
  getStrokeDashOffset: () => number;
  renderConfigDrawer: (forceDark?: boolean) => React.ReactNode;
  renderControlButtons: () => React.ReactNode;
  renderDialerInput: (forceDark?: boolean) => React.ReactNode;
  renderQuickPresets: (forceDark?: boolean) => React.ReactNode;
}

/**
 * DESIGN 1: STANDARD NEON RING
 */
export const CompactStandardView: React.FC<CompactDesignSharedProps> = ({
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
  isFinalMinute = false,
  isFinalTenSeconds,
  isPaused = false,
  isLightTheme,
  isPowerSavingActive,
  batteryLevel,
  currentThemeConfig,
  formatTimeStr,
  getPowerModeKorean,
  showConfigDrawer,
  onToggleConfigDrawer,
  toggleAlwaysOnTop,
  renderConfigDrawer,
  renderControlButtons,
  renderDialerInput,
  renderQuickPresets,
}) => (
  <motion.div
    key="standard-neon-ring"
    layout
    initial={{ opacity: 0, scale: 0.88, y: -10 }}
    animate={{ opacity: effectiveOpacity / 100, scale: 1, y: 0 }}
    exit={{ opacity: 0, scale: 0.88, y: -10 }}
    transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    style={{ width: `${widgetWidth}px` }}
    className={`rounded-2xl overflow-hidden shadow-2xl border-2 flex flex-col max-h-[calc(100vh-2rem)] transition-colors duration-300 ease-in-out ${
      isWarningActive
        ? 'border-red-500/95 shadow-red-500/30 ring-4 ring-red-500/15'
        : isPowerSavingActive
        ? 'border-emerald-500/60 shadow-none ring-0'
        : 'border-blue-500/80 shadow-blue-500/10'
    } ${currentThemeConfig.windowBg} ${selectedFont}`}
  >
    <div
      className={`shrink-0 text-white text-[13.5px] py-2 px-3 font-semibold flex items-center justify-between transition-all duration-300 ease-in-out ${
        isWarningActive
          ? 'bg-gradient-to-r from-red-600 to-rose-700 animate-pulse'
          : isPowerSavingActive
          ? 'bg-gradient-to-r from-emerald-800/80 via-slate-800 to-slate-900'
          : 'bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-800'
      }`}
    >
      <div className="flex items-center gap-2">
        <PowerControllerLogo className="w-5 h-5 shrink-0" />
        <span className="font-bold tracking-tight">
          {isWarningActive
            ? lang === 'en'
              ? '< 1m Remaining'
              : '1분 미만 임박'
            : lang === 'en'
            ? 'Compact Power Widget'
            : '컴팩트 전원 위젯'}
        </span>
        {isPowerSavingActive && (
          <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono font-bold flex items-center gap-0.5">
            {lang === 'en' ? 'Eco' : '절전'} {batteryLevel ? `${batteryLevel}%` : ''}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleConfigDrawer}
          aria-expanded={showConfigDrawer}
          className="p-1 rounded hover:bg-white/20 text-white transition-colors"
          aria-label={lang === 'en' ? 'Widget Customizer' : '위젯 크기 및 디자인 조절'}
          title={lang === 'en' ? 'Widget Customizer' : '위젯 크기 및 디자인 조절'}
        >
          <Sliders className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={toggleAlwaysOnTop}
          className="p-1 rounded hover:bg-white/20 text-white transition-colors"
          aria-label={lang === 'en' ? 'Maximize to main window' : '전체 창으로 복귀'}
          title={lang === 'en' ? 'Maximize to main window' : '전체 창으로 복귀'}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {renderConfigDrawer()}

    <div className="flex-1 min-h-0 p-3.5 space-y-3 overflow-y-auto flex flex-col transition-all duration-300 ease-in-out">
      <div
        className={`shrink-0 grid grid-cols-6 gap-1 p-1.5 rounded-xl border transition-all duration-300 ease-in-out ${
          isLightTheme ? 'bg-black/5 border-black/10' : 'bg-black/30 border-white/5'
        }`}
      >
        {COMPACT_ACTION_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = powerMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleModeChange(item.id)}
              className={`py-2 rounded-lg flex flex-col items-center justify-center gap-1 transition-all duration-200 cursor-pointer ${
                active
                  ? 'bg-gradient-to-b from-blue-500 to-indigo-600 text-white font-bold shadow-md shadow-blue-900/40 ring-1 ring-blue-400/50 scale-105'
                  : isLightTheme
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-black/5'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
              aria-label={lang === 'en' ? item.labelEn : item.labelKo}
              title={lang === 'en' ? item.labelEn : item.labelKo}
            >
              <Icon className="w-4.5 h-4.5 stroke-[2.2]" />
            </button>
          );
        })}
      </div>

      <div
        className={`flex-1 min-h-0 flex flex-col items-center justify-center py-2 rounded-xl transition-all duration-300 ease-in-out ${
          isLightTheme ? 'bg-black/5' : 'bg-black/10'
        }`}
      >
        <CountdownProgressRing
          remainingSeconds={secondsRemaining}
          totalSeconds={totalSeconds}
          size={144}
          strokeWidth={6}
          trackClassName={isLightTheme ? 'stroke-slate-400/25' : 'stroke-gray-600/30'}
          progressClassName={
            isFinalTenSeconds
              ? 'stroke-rose-500'
              : powerMode === 'shutdown'
              ? 'stroke-rose-500'
              : 'stroke-blue-500'
          }
          glowClassName={
            isFinalTenSeconds
              ? 'stroke-rose-500'
              : powerMode === 'shutdown'
              ? 'stroke-rose-400'
              : 'stroke-blue-400'
          }
          isPaused={isPaused}
          isFinalMinute={isFinalMinute}
          isFinalTenSeconds={isFinalTenSeconds}
          ariaLabel={lang === 'en' ? 'Timer progress' : '타이머 진행률'}
        >
          {showCurrentTimeCompact && (
            <span
              style={{ fontSize: `${clockFontSize}px` }}
              className={`font-mono font-semibold leading-none mb-1 transition-all duration-300 ease-in-out ${
                isLightTheme ? currentThemeConfig.subtext : 'text-gray-300'
              }`}
            >
              {currentTimeFormatted}
            </span>
          )}
          <span
            style={{ fontSize: `${timerFontSize}px` }}
            className={`font-mono font-bold tracking-tight tabular-nums leading-none transition-all duration-300 ease-in-out ${
              isFinalTenSeconds
                ? `${isLightTheme ? 'text-rose-600' : 'text-rose-400'} animate-countdown-pulse drop-shadow-[0_0_10px_rgba(244,63,94,0.5)]`
                : isLightTheme
                ? currentThemeConfig.text
                : 'text-white'
            }`}
          >
            {formatTimeStr(secondsRemaining)}
          </span>
          <span
            className={`text-[12.5px] font-semibold px-2 py-0.5 rounded-full mt-1 transition-all duration-300 ease-in-out ${
              isLightTheme ? 'bg-blue-500/15 text-blue-700' : 'bg-blue-500/20 text-blue-300'
            }`}
          >
            {getPowerModeKorean(powerMode)}
          </span>
        </CountdownProgressRing>
        {renderDialerInput()}
      </div>
    </div>

    <div className="shrink-0 px-3.5 pb-3.5 space-y-2 transition-all duration-300 ease-in-out">
      {renderControlButtons()}
      {renderQuickPresets()}
    </div>
  </motion.div>
);
