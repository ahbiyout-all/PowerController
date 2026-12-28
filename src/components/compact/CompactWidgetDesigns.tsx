import React from 'react';
import { motion } from 'motion/react';
import { Activity, Maximize2, Sliders, Terminal } from 'lucide-react';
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
            className={`font-mono font-bold tracking-tight tabnum leading-none transition-all duration-300 ease-in-out ${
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

/**
 * DESIGN 2: CYBER HUD
 */
export const CompactCyberHudView: React.FC<CompactDesignSharedProps> = ({
  lang,
  widgetWidth,
  effectiveOpacity,
  clockFontSize,
  timerFontSize,
  showCurrentTimeCompact,
  currentTimeFormatted,
  powerMode,
  handleModeChange,
  secondsRemaining,
  totalSeconds,
  isFinalMinute = false,
  isFinalTenSeconds,
  isPaused = false,
  isPowerSavingActive,
  batteryLevel,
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
    key="cyber-hud"
    layout
    initial={{ opacity: 0, scale: 0.88, y: -10 }}
    animate={{ opacity: effectiveOpacity / 100, scale: 1, y: 0 }}
    exit={{ opacity: 0, scale: 0.88, y: -10 }}
    transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    style={{ width: `${widgetWidth}px` }}
    className="rounded-xl overflow-hidden shadow-2xl border-2 border-cyan-500/80 bg-gray-950 text-cyan-400 font-mono select-none flex flex-col max-h-[calc(100vh-2rem)] transition-colors duration-300 ease-in-out"
  >
    <div className="shrink-0 bg-cyan-950/70 border-b border-cyan-500/30 px-3 py-1.5 flex items-center justify-between text-[13.5px] font-bold transition-all duration-300 ease-in-out">
      <div className="flex items-center gap-1.5 text-cyan-300">
        <Terminal className="w-3.5 h-3.5" />
        <span>SYS.HUD // {getPowerModeKorean(powerMode).toUpperCase()}</span>
        {isPowerSavingActive && (
          <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9.5px] font-mono font-bold">
            ECO {batteryLevel ? `${batteryLevel}%` : ''}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleConfigDrawer}
          aria-expanded={showConfigDrawer}
          className="p-1 rounded hover:bg-cyan-800/40 text-cyan-300"
          aria-label={lang === 'en' ? 'HUD Options' : 'HUD 설정'}
          title={lang === 'en' ? 'HUD Options' : 'HUD 설정'}
        >
          <Sliders className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={toggleAlwaysOnTop}
          className="p-1 rounded hover:bg-cyan-800/40 text-cyan-300"
          aria-label={lang === 'en' ? 'Maximize to main window' : '전체 창으로 복귀'}
          title={lang === 'en' ? 'Maximize to main window' : '전체 창으로 복귀'}
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>
    </div>

    {renderConfigDrawer(true)}

    <div className="flex-1 min-h-0 p-3 space-y-3 overflow-y-auto flex flex-col transition-all duration-300 ease-in-out">
      <div className="flex-1 min-h-0 relative p-3 bg-cyan-950/20 border border-cyan-500/30 rounded-lg text-center flex flex-col items-center justify-center transition-all duration-300 ease-in-out">
        <span className="absolute -top-1 -left-1 text-[13.5px] text-cyan-400">┌</span>
        <span className="absolute -top-1 -right-1 text-[13.5px] text-cyan-400">┐</span>
        <span className="absolute -bottom-1 -left-1 text-[13.5px] text-cyan-400">└</span>
        <span className="absolute -bottom-1 -right-1 text-[13.5px] text-cyan-400">┘</span>

        <CountdownProgressRing
          remainingSeconds={secondsRemaining}
          totalSeconds={totalSeconds}
          size={148}
          strokeWidth={4}
          trackClassName={isFinalTenSeconds ? 'stroke-rose-950' : 'stroke-cyan-900/60'}
          progressClassName={isFinalTenSeconds ? 'stroke-rose-500' : 'stroke-cyan-400'}
          glowClassName={isFinalTenSeconds ? 'stroke-rose-500' : 'stroke-cyan-400'}
          isPaused={isPaused}
          isFinalMinute={isFinalMinute}
          isFinalTenSeconds={isFinalTenSeconds}
          ariaLabel={lang === 'en' ? 'HUD timer progress' : 'HUD 타이머 진행률'}
          className="my-1"
        >
          {showCurrentTimeCompact && (
            <div
              style={{ fontSize: `${clockFontSize}px` }}
              className="text-cyan-400/80 tracking-wider mb-0.5 leading-none transition-all duration-300 ease-in-out"
            >
              {currentTimeFormatted}
            </div>
          )}
          <div
            style={{ fontSize: `${timerFontSize}px` }}
            className={`font-bold tracking-wider leading-none transition-all duration-300 ease-in-out ${
              isFinalTenSeconds
                ? 'text-rose-400 animate-countdown-pulse drop-shadow-[0_0_12px_rgba(244,63,94,0.65)]'
                : 'text-cyan-300 text-shadow-cyan'
            }`}
          >
            {formatTimeStr(secondsRemaining)}
          </div>
          <div className="text-[10.5px] tracking-widest text-cyan-400/80 mt-1">
            [ {getPowerModeKorean(powerMode)} ]
          </div>
        </CountdownProgressRing>

        {renderDialerInput(true)}
      </div>

      <div className="shrink-0 grid grid-cols-6 gap-1">
        {COMPACT_ACTION_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = powerMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleModeChange(item.id)}
              className={`py-1.5 rounded border text-[13.5px] font-bold flex flex-col items-center transition-all duration-300 ${
                active
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-[0_0_8px_rgba(6,182,212,0.4)]'
                  : 'border-cyan-900/50 bg-black/40 text-gray-500 hover:text-cyan-400'
              }`}
              aria-label={lang === 'en' ? item.labelEn : item.labelKo}
              title={lang === 'en' ? item.labelEn : item.labelKo}
            >
              <Icon className="w-3 h-3" />
            </button>
          );
        })}
      </div>
    </div>

    <div className="shrink-0 px-3 pb-3 space-y-2 transition-all duration-300 ease-in-out">
      {renderControlButtons()}
      {renderQuickPresets(true)}
    </div>
  </motion.div>
);

/**
 * DESIGN 4: RETRO LED MATRIX
 */
export const CompactRetroLedView: React.FC<CompactDesignSharedProps> = ({
  lang,
  widgetWidth,
  effectiveOpacity,
  clockFontSize,
  timerFontSize,
  showCurrentTimeCompact,
  currentTimeFormatted,
  powerMode,
  handleModeChange,
  secondsRemaining,
  totalSeconds,
  isFinalMinute = false,
  isFinalTenSeconds,
  isPaused = false,
  isPowerSavingActive,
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
    key="retro-led"
    layout
    initial={{ opacity: 0, scale: 0.88, y: -10 }}
    animate={{ opacity: effectiveOpacity / 100, scale: 1, y: 0 }}
    exit={{ opacity: 0, scale: 0.88, y: -10 }}
    transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    style={{ width: `${widgetWidth}px` }}
    className="rounded-2xl overflow-hidden shadow-2xl border-4 border-[#2b2416] bg-[#140f07] text-[#f59e0b] select-none flex flex-col max-h-[calc(100vh-2rem)] transition-colors duration-300 ease-in-out"
  >
    <div className="shrink-0 bg-[#1f170b] border-b border-[#3d2c10] px-3 py-1.5 flex items-center justify-between text-[13.5px] font-bold tracking-widest text-[#d97706] transition-all duration-300 ease-in-out">
      <div className="flex items-center gap-1.5">
        <span>DIGITAL POWER CONTROLLER // LED-7S</span>
        {isPowerSavingActive && (
          <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 text-[9.5px]">
            ECO
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleConfigDrawer}
          aria-expanded={showConfigDrawer}
          className="p-1 hover:text-white cursor-pointer"
          aria-label={lang === 'en' ? 'Widget options' : '위젯 옵션'}
          title={lang === 'en' ? 'Widget options' : '위젯 옵션'}
        >
          <Sliders className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={toggleAlwaysOnTop}
          className="p-1 hover:text-white cursor-pointer"
          aria-label={lang === 'en' ? 'Maximize to main window' : '전체 창으로 복귀'}
          title={lang === 'en' ? 'Maximize to main window' : '전체 창으로 복귀'}
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>
    </div>

    {renderConfigDrawer(true)}

    <div className="flex-1 min-h-0 p-3.5 space-y-3 overflow-y-auto flex flex-col transition-all duration-300 ease-in-out">
      <div className="flex-1 min-h-0 p-3 bg-[#0a0703] border-2 border-[#2b200b] rounded-xl text-center shadow-inner flex flex-col items-center justify-center transition-all duration-300 ease-in-out">
        <CountdownProgressRing
          remainingSeconds={secondsRemaining}
          totalSeconds={totalSeconds}
          size={148}
          strokeWidth={4}
          trackClassName="stroke-[#3d2c10]/70"
          progressClassName={isFinalTenSeconds ? 'stroke-rose-500' : 'stroke-[#f59e0b]'}
          glowClassName={isFinalTenSeconds ? 'stroke-rose-500' : 'stroke-[#f59e0b]'}
          isPaused={isPaused}
          isFinalMinute={isFinalMinute}
          isFinalTenSeconds={isFinalTenSeconds}
          ariaLabel={lang === 'en' ? 'LED timer progress' : 'LED 타이머 진행률'}
          className="my-1"
        >
          {showCurrentTimeCompact && (
            <div
              style={{ fontSize: `${clockFontSize}px` }}
              className="font-mono text-[#b45309] tracking-wider mb-0.5 leading-none transition-all duration-300 ease-in-out"
            >
              {currentTimeFormatted}
            </div>
          )}
          <div
            style={{ fontSize: `${timerFontSize}px` }}
            className={`font-mono font-extrabold tracking-wider leading-none transition-all duration-300 ease-in-out ${
              isFinalTenSeconds
                ? 'text-rose-400 animate-countdown-pulse drop-shadow-[0_0_12px_rgba(244,63,94,0.75)]'
                : 'text-[#fbbf24] drop-shadow-[0_0_10px_rgba(245,158,11,0.5)]'
            }`}
          >
            {formatTimeStr(secondsRemaining)}
          </div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#d97706] mt-1 transition-all duration-300 ease-in-out">
            [ {getPowerModeKorean(powerMode)} ]
          </div>
        </CountdownProgressRing>
        {renderDialerInput(true)}
      </div>

      <div className="shrink-0 grid grid-cols-6 gap-1">
        {COMPACT_ACTION_ITEMS.map((item) => {
          const active = powerMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleModeChange(item.id)}
              className={`py-1 rounded border text-[13.5px] font-bold transition-all duration-300 ${
                active
                  ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#fbbf24]'
                  : 'border-[#3d2c10] text-[#78511a] hover:text-[#d97706]'
              }`}
              aria-label={lang === 'en' ? item.labelEn : item.labelKo}
              title={lang === 'en' ? item.labelEn : item.labelKo}
            >
              {lang === 'en' ? item.labelEn.slice(0, 4) : item.labelKo.slice(0, 2)}
            </button>
          );
        })}
      </div>
    </div>

    <div className="shrink-0 px-3.5 pb-3.5 space-y-2 transition-all duration-300 ease-in-out">
      {renderControlButtons()}
      {renderQuickPresets(true)}
    </div>
  </motion.div>
);

/**
 * DESIGN 5: CLEAN CARD
 */
export const CompactCleanCardView: React.FC<CompactDesignSharedProps> = ({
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
  isFinalMinute = false,
  isFinalTenSeconds,
  isPaused = false,
  isLightTheme,
  isPowerSavingActive,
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
    key="clean-card"
    layout
    initial={{ opacity: 0, scale: 0.88, y: -10 }}
    animate={{ opacity: effectiveOpacity / 100, scale: 1, y: 0 }}
    exit={{ opacity: 0, scale: 0.88, y: -10 }}
    transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    style={{ width: `${widgetWidth}px` }}
    className={`rounded-2xl overflow-hidden shadow-2xl border border-gray-500/20 flex flex-col max-h-[calc(100vh-2rem)] transition-colors duration-300 ease-in-out ${currentThemeConfig.windowBg} ${selectedFont}`}
  >
    <div className={`shrink-0 p-4 pb-2 flex items-center justify-between border-b border-gray-500/15 transition-all duration-300 ease-in-out ${currentThemeConfig.text}`}>
      <div className="flex items-center gap-2">
        <Activity className="w-4 h-4 text-blue-500" />
        <span className="font-bold text-[13.5px]">{lang === 'en' ? 'Power Widget' : '전원 관리 미니창'}</span>
        {isPowerSavingActive && (
          <span
            className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ${
              isLightTheme ? 'bg-emerald-500/15 text-emerald-700' : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {lang === 'en' ? 'Eco' : '절전'}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleConfigDrawer}
          aria-expanded={showConfigDrawer}
          className={`p-1 rounded-lg hover:bg-gray-500/15 ${currentThemeConfig.subtext}`}
          aria-label={lang === 'en' ? 'Options' : '옵션 설정'}
          title={lang === 'en' ? 'Options' : '옵션 설정'}
        >
          <Sliders className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={toggleAlwaysOnTop}
          className={`p-1 rounded-lg hover:bg-gray-500/15 ${currentThemeConfig.subtext}`}
          aria-label={lang === 'en' ? 'Maximize' : '전체 창 복귀'}
          title={lang === 'en' ? 'Maximize' : '전체 창 복귀'}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {renderConfigDrawer()}

    <div className="flex-1 min-h-0 p-4 space-y-3 overflow-y-auto flex flex-col transition-all duration-300 ease-in-out">
      <div className="shrink-0 flex items-center justify-between px-1">
        <span
          className={`text-[13.5px] font-bold px-2 py-0.5 rounded-full transition-all duration-300 ${
            powerMode === 'shutdown'
              ? isLightTheme
                ? 'bg-rose-500/15 text-rose-700'
                : 'bg-rose-500/15 text-rose-400'
              : isLightTheme
              ? 'bg-blue-500/15 text-blue-700'
              : 'bg-blue-500/15 text-blue-400'
          }`}
        >
          {getPowerModeKorean(powerMode)}
        </span>
        {showCurrentTimeCompact && (
          <span style={{ fontSize: `${clockFontSize}px` }} className={`font-mono transition-all duration-300 ease-in-out ${currentThemeConfig.subtext}`}>
            {currentTimeFormatted}
          </span>
        )}
      </div>

      <div
        className={`shrink-0 grid grid-cols-6 gap-1 p-1 rounded-xl border transition-all duration-300 ease-in-out ${
          isLightTheme ? 'bg-black/5 border-black/10' : 'bg-black/25 border-white/10'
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
              className={`py-1.5 rounded-lg flex items-center justify-center transition-all duration-200 cursor-pointer ${
                active
                  ? powerMode === 'shutdown'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'bg-blue-600 text-white shadow-sm'
                  : isLightTheme
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-black/5'
                  : 'text-gray-400 hover:text-white hover:bg-white/10'
              }`}
              aria-label={lang === 'en' ? item.labelEn : item.labelKo}
              title={lang === 'en' ? item.labelEn : item.labelKo}
            >
              <Icon className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 text-center py-2 flex flex-col items-center justify-center transition-all duration-300 ease-in-out">
        <CountdownProgressRing
          remainingSeconds={secondsRemaining}
          totalSeconds={totalSeconds}
          size={152}
          strokeWidth={5}
          trackClassName={isLightTheme ? 'stroke-slate-300/70' : 'stroke-gray-600/35'}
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
          className="my-1"
        >
          <div
            style={{ fontSize: `${timerFontSize}px` }}
            className={`font-bold tracking-tight font-mono leading-none transition-all duration-300 ease-in-out ${
              isFinalTenSeconds
                ? `${isLightTheme ? 'text-rose-600' : 'text-rose-400'} animate-countdown-pulse drop-shadow-[0_0_10px_rgba(244,63,94,0.45)]`
                : currentThemeConfig.text
            }`}
          >
            {formatTimeStr(secondsRemaining)}
          </div>
          <span
            className={`text-[11px] font-mono tabular-nums font-semibold mt-1.5 ${
              isLightTheme ? 'text-slate-500' : 'text-gray-400'
            }`}
          >
            {totalSeconds > 0
              ? Math.round(Math.max(0, Math.min(1, secondsRemaining / totalSeconds)) * 100)
              : secondsRemaining > 0
              ? 100
              : 0}
            %
          </span>
        </CountdownProgressRing>
        {renderDialerInput()}
      </div>
    </div>

    <div className="shrink-0 px-4 pb-4 space-y-2 transition-all duration-300 ease-in-out">
      {renderControlButtons()}
      {renderQuickPresets()}
    </div>
  </motion.div>
);
