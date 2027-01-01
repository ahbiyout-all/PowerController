import React, { useEffect, useState } from 'react';
import {
  Pause,
  Play,
  Power,
  RotateCcw,
} from 'lucide-react';
import {
  ExplorerFolder,
  PowerMode,
  SoundTheme,
  ThemeType,
  TimerState,
} from '../types';
import { AppLang } from '../utils/i18n';
import { soundEngine } from '../utils/soundEngine';
import { isFinalMinutePulseActive, isFinalTenSecondsActive } from '../utils/timerHelpers';
import {
  formatEstimatedCompletionTime,
  getScheduleTargetHint,
  resolveScheduleQuickTarget,
  type ScheduleQuickTargetPreset,
} from '../utils/uxHelpers';

import { WebTimerModeSelector } from './timer/WebTimerModeSelector';
import { WebTimerTelemetryPanel } from './timer/WebTimerTelemetryPanel';
import { WebTimerSubToolsPanel } from './timer/WebTimerSubToolsPanel';
import { CountdownProgressRing } from './timer/CountdownProgressRing';
import { PreShutdownGuardCard } from './timer/PreShutdownGuardCard';
import { AutoDeferAlertBanner } from './timer/AutoDeferAlertBanner';
import type {
  AutoDeferNoticeState,
  PreShutdownGuardConfig,
  PreShutdownGuardEvaluation,
} from '../utils/preShutdownGuards';
import type { SystemTelemetrySnapshot } from '../hooks/useSystemTelemetry';

export interface WebTimerControlThemeConfig {
  text: string;
  subtext: string;
  panelBg: string;
  panelBorder: string;
  inputContainerBg: string;
  inputBox: string;
  btnInactive: string;
  subPanelBg: string;
  presetBtn: string;
  favoritesBoxBg: string;
}

export interface WebTimerSystemStatus {
  cpu: number;
  memory: { pct: number };
  disk: { pct: number };
  network: { online: boolean; latency: number };
  battery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
}

export interface WebTimerControlTabProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  themeConfig: WebTimerControlThemeConfig;
  activeFolder: ExplorerFolder;
  setActiveFolder: React.Dispatch<React.SetStateAction<ExplorerFolder>>;
  powerMode: PowerMode;
  onModeChange: (mode: PowerMode) => void;
  getPowerModeLabel: (mode: PowerMode) => string;
  soundTheme: SoundTheme;
  runType: 'timer' | 'schedule';
  setRunType: React.Dispatch<React.SetStateAction<'timer' | 'schedule'>>;
  timerState: TimerState;
  timerStateStatusLabels: Record<TimerState, string>;
  scheduledTimePrefix: string;
  secondsRemaining: number;
  totalSeconds?: number;
  inputH: number;
  setInputH: React.Dispatch<React.SetStateAction<number>>;
  inputM: number;
  setInputM: React.Dispatch<React.SetStateAction<number>>;
  inputS: number;
  setInputS: React.Dispatch<React.SetStateAction<number>>;
  formatTimeStr: (secs: number) => string;
  systemStatus: SystemTelemetrySnapshot | WebTimerSystemStatus | null;
  forceCloseEnabled: boolean;
  onToggleForceClose: () => void;
  onStartTimer: () => void;
  onPauseTimer: () => void;
  onResumeTimer: () => void;
  onResetTimer: () => void;
  onTimerComplete: () => void;
  onQuickPreset: (minutes: number) => void;
  onAddPresetTime?: (deltaSec: number) => void;
  onApplyDirectPreset: (totalSec: number) => void;
  onFavoriteSelect: (selectedMode: PowerMode, durationSec: number) => void;
  onNotify: (message: string, type?: 'info' | 'error' | 'success') => void;
  onOpenLicense?: () => void;
  guardConfig?: PreShutdownGuardConfig;
  onGuardConfigChange?: (next: PreShutdownGuardConfig) => void;
  guardEvaluation?: PreShutdownGuardEvaluation | null;
  deferNotice?: AutoDeferNoticeState | null;
  onExtendMinutes?: (minutes: number) => void;
  onDismissDeferNotice?: () => void;
}

export const WebTimerControlTab: React.FC<WebTimerControlTabProps> = ({
  lang,
  theme,
  isLight,
  themeConfig,
  activeFolder,
  setActiveFolder,
  powerMode,
  onModeChange,
  getPowerModeLabel,
  soundTheme,
  runType,
  setRunType,
  timerState,
  timerStateStatusLabels,
  scheduledTimePrefix,
  secondsRemaining,
  totalSeconds,
  inputH,
  setInputH,
  inputM,
  setInputM,
  inputS,
  setInputS,
  formatTimeStr,
  systemStatus,
  forceCloseEnabled,
  onToggleForceClose,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onResetTimer,
  onTimerComplete,
  onQuickPreset,
  onAddPresetTime,
  onApplyDirectPreset,
  onFavoriteSelect,
  onNotify,
  guardConfig,
  onGuardConfigChange,
  guardEvaluation,
  deferNotice,
  onExtendMinutes,
  onDismissDeferNotice,
}) => {
  const [powerModeDisplayMode, setPowerModeDisplayMode] = useState<'dropdown' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('web_power_mode_display');
      return (saved as 'dropdown' | 'grid') || 'dropdown';
    } catch {
      return 'dropdown';
    }
  });

  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const isFinalTenSeconds = isFinalTenSecondsActive(timerState, secondsRemaining);
  const isFinalMinute = isFinalMinutePulseActive(timerState, secondsRemaining);
  const idleConfiguredSeconds =
    runType === 'timer'
      ? Math.max(0, inputH * 3600 + inputM * 60 + inputS)
      : (() => {
          const target = new Date(nowDate);
          const h = Math.max(0, Math.min(23, inputH));
          const m = Math.max(0, Math.min(59, inputM));
          target.setHours(h, m, 0, 0);
          if (target.getTime() <= nowDate.getTime()) {
            target.setDate(target.getDate() + 1);
          }
          return Math.max(1, Math.ceil((target.getTime() - nowDate.getTime()) / 1000));
        })();
  const ringRemainingSeconds = timerState === 'idle' ? idleConfiguredSeconds : secondsRemaining;
  const ringTotalSeconds =
    timerState === 'idle'
      ? Math.max(1, idleConfiguredSeconds)
      : totalSeconds !== undefined && totalSeconds > 0
      ? totalSeconds
      : Math.max(1, secondsRemaining);
  const ringTrackClassName =
    theme === 'beige'
      ? 'stroke-[#c2aa8b]/45'
      : isLight
      ? 'stroke-slate-300/70'
      : 'stroke-slate-700/60';
  const ringProgressClassName = isFinalTenSeconds
    ? 'stroke-rose-500'
    : timerState === 'paused'
    ? 'stroke-amber-500'
    : timerState === 'running'
    ? 'stroke-emerald-500'
    : 'stroke-[#3b82f6]';
  const ringGlowClassName = isFinalTenSeconds
    ? 'stroke-rose-500'
    : timerState === 'paused'
    ? 'stroke-amber-400'
    : timerState === 'running'
    ? 'stroke-emerald-400'
    : 'stroke-blue-400';
  const optionClass = isLight
    ? theme === 'beige'
      ? 'bg-[#f6efe4] text-[#2c2217]'
      : 'bg-white text-slate-900'
    : 'bg-gray-900 text-gray-100';
  const scheduleHint =
    runType === 'schedule' && timerState === 'idle'
      ? getScheduleTargetHint(inputH, inputM, nowDate, lang)
      : null;
  const idleEtaInfo =
    runType === 'timer' && timerState === 'idle'
      ? formatEstimatedCompletionTime(secondsRemaining, nowDate, lang)
      : null;

  const handleApplyScheduleQuickTarget = (preset: ScheduleQuickTargetPreset) => {
    const { hour, minute } = resolveScheduleQuickTarget(preset, new Date());
    setInputH(hour);
    setInputM(minute);
    soundEngine.play(soundTheme, 'buttonClick');
  };

  return (
    <div className="space-y-4 flex flex-col flex-1">
      <WebTimerModeSelector
        lang={lang}
        theme={theme}
        optionClass={optionClass}
        subtextClass={themeConfig.subtext}
        btnInactiveClass={themeConfig.btnInactive}
        powerMode={powerMode}
        onModeChange={onModeChange}
        getPowerModeLabel={getPowerModeLabel}
        soundTheme={soundTheme}
        powerModeDisplayMode={powerModeDisplayMode}
        onDisplayModeChange={setPowerModeDisplayMode}
        runType={runType}
        setRunType={setRunType}
        timerState={timerState}
        setInputH={setInputH}
        setInputM={setInputM}
        setInputS={setInputS}
        onNotify={onNotify}
      />

      {/* Big Digital Clock Gauge Panel */}
      <div
        className={`border rounded py-3.5 px-3 text-center select-all shadow-inner transition-all duration-300 flex items-center justify-center ${themeConfig.panelBg} ${
          isFinalTenSeconds ? 'border-rose-500/80 ring-2 ring-rose-500/25 shadow-rose-500/15' : themeConfig.panelBorder
        }`}
      >
        <CountdownProgressRing
          remainingSeconds={ringRemainingSeconds}
          totalSeconds={ringTotalSeconds}
          size={196}
          strokeWidth={7}
          trackClassName={ringTrackClassName}
          progressClassName={ringProgressClassName}
          glowClassName={ringGlowClassName}
          isPaused={timerState === 'paused'}
          isFinalMinute={isFinalMinute}
          isFinalTenSeconds={isFinalTenSeconds}
          ariaLabel={lang === 'en' ? 'Timer progress' : '타이머 진행률'}
        >
          {timerState === 'idle' ? (
            <div className="space-y-1">
              <span className="text-[27px] leading-none font-mono font-bold tracking-wider text-[#3b82f6] block tabular-nums">
                {runType === 'timer'
                  ? `${inputH.toString().padStart(2, '0')}:${inputM.toString().padStart(2, '0')}:${inputS.toString().padStart(2, '0')}`
                  : `${inputH.toString().padStart(2, '0')}:${inputM.toString().padStart(2, '0')}:00`}
              </span>
              {scheduleHint ? (
                <span className={`text-[10.5px] font-semibold tabular-nums block leading-tight ${themeConfig.subtext}`}>
                  {scheduleHint.label}
                </span>
              ) : idleEtaInfo ? (
                <span className={`text-[10.5px] font-mono font-semibold tabular-nums block leading-tight ${themeConfig.subtext}`}>
                  {idleEtaInfo.label}
                </span>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1">
              <span
                className={`text-[27px] leading-none font-mono font-bold tracking-wider block transition-colors duration-200 tabular-nums ${
                  isFinalTenSeconds
                    ? 'text-rose-500 animate-countdown-pulse drop-shadow-[0_0_12px_rgba(244,63,94,0.45)]'
                    : timerState === 'paused'
                    ? isLight
                      ? 'text-amber-700'
                      : 'text-amber-400'
                    : isLight
                    ? 'text-emerald-700'
                    : 'text-emerald-400'
                }`}
              >
                {formatTimeStr(secondsRemaining)}
              </span>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider font-mono block leading-tight ${
                  isFinalTenSeconds ? 'text-rose-400 animate-pulse' : themeConfig.subtext
                }`}
              >
                {timerStateStatusLabels[timerState]} • {getPowerModeLabel(powerMode)}
              </span>
            </div>
          )}
        </CountdownProgressRing>
      </div>

      <WebTimerTelemetryPanel
        lang={lang}
        theme={theme}
        isLight={isLight}
        panelBg={themeConfig.panelBg}
        panelBorder={themeConfig.panelBorder}
        systemStatus={systemStatus}
      />

      {deferNotice && onDismissDeferNotice && (
        <AutoDeferAlertBanner
          theme={theme}
          lang={lang}
          notice={deferNotice}
          onExtendMinutes={(mins) => onExtendMinutes?.(mins)}
          onRunNow={onTimerComplete}
          onCancelTimer={onResetTimer}
          onDismiss={onDismissDeferNotice}
        />
      )}

      {guardConfig && onGuardConfigChange && (
        <PreShutdownGuardCard
          theme={theme}
          lang={lang}
          config={guardConfig}
          onChange={onGuardConfigChange}
          systemStatus={systemStatus as SystemTelemetrySnapshot | null}
          evaluation={guardEvaluation}
          compact
        />
      )}

      {/* Input Fields */}
      <div className={`p-2.5 rounded border transition-colors duration-300 ${themeConfig.inputContainerBg}`}>
        <label className={`block text-[10.5px] font-bold mb-2 leading-tight ${themeConfig.subtext}`}>
          {runType === 'timer'
            ? lang === 'en'
              ? '[Timer Mode] Specify delay in hours/minutes/seconds.'
              : '[경과 시간 입력] 몇 시간/분/초 후에 전원을 제어할지 지정하십시오.'
            : lang === 'en'
            ? '[Clock Mode] Specify target hour and minute (24h format).'
            : '[특정 예약 시각 지정] 오늘/내일 몇 시 몇 분에 실행할지 24시 형식으로 입력하십시오.'}
        </label>

        {timerState === 'idle' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2">
              <div className="flex flex-col items-center">
                <span className={`text-[13.5px] font-bold mb-1 ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#3d3222]') : 'text-gray-300'}`}>
                  {runType === 'timer' ? (lang === 'en' ? 'H' : '시') : lang === 'en' ? 'Hour' : '실행 시'}
                </span>
                <input
                  type="number"
                  aria-label={runType === 'timer' ? (lang === 'en' ? 'Hours' : '시간') : (lang === 'en' ? 'Target Hour' : '실행 시')}
                  min={0}
                  max={runType === 'schedule' ? 23 : 99}
                  value={inputH}
                  onChange={(e) => {
                    const maxH = runType === 'schedule' ? 23 : 99;
                    setInputH(Math.min(maxH, Math.max(0, parseInt(e.target.value, 10) || 0)));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onStartTimer();
                    }
                  }}
                  className={`w-16 text-center py-1.5 text-sm font-bold rounded font-mono transition-colors duration-300 focus:outline-none ${themeConfig.inputBox}`}
                />
              </div>
              <span className={`font-bold mt-4 ${isLight ? (theme === 'white' ? 'text-slate-500' : 'text-[#3d3222]') : 'text-gray-400'}`}>:</span>
              <div className="flex flex-col items-center">
                <span className={`text-[13.5px] font-bold mb-1 ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#3d3222]') : 'text-gray-300'}`}>
                  {runType === 'timer' ? (lang === 'en' ? 'M' : '분') : lang === 'en' ? 'Minute' : '실행 분'}
                </span>
                <input
                  type="number"
                  aria-label={runType === 'timer' ? (lang === 'en' ? 'Minutes' : '분') : (lang === 'en' ? 'Target Minute' : '실행 분')}
                  min={0}
                  max={59}
                  value={inputM}
                  onChange={(e) => setInputM(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onStartTimer();
                    }
                  }}
                  className={`w-16 text-center py-1.5 text-sm font-bold rounded font-mono transition-colors duration-300 focus:outline-none ${themeConfig.inputBox}`}
                />
              </div>
              {runType === 'timer' && (
                <>
                  <span className={`font-bold mt-4 ${isLight ? (theme === 'white' ? 'text-slate-500' : 'text-[#3d3222]') : 'text-gray-400'}`}>:</span>
                  <div className="flex flex-col items-center">
                    <span className={`text-[13.5px] font-bold mb-1 ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#3d3222]') : 'text-gray-300'}`}>
                      {lang === 'en' ? 'S' : '초'}
                    </span>
                    <input
                      type="number"
                      aria-label={lang === 'en' ? 'Seconds' : '초'}
                      min={0}
                      max={59}
                      value={inputS}
                      onChange={(e) => setInputS(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onStartTimer();
                        }
                      }}
                      className={`w-16 text-center py-1.5 text-sm font-bold rounded font-mono transition-colors duration-300 focus:outline-none ${themeConfig.inputBox}`}
                    />
                  </div>
                </>
              )}
            </div>
            {runType === 'schedule' && (
              <div className="flex items-center justify-center gap-1.5 pt-1">
                {(['+30m', '+1h', '18:00', '23:00'] as ScheduleQuickTargetPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleApplyScheduleQuickTarget(preset)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold tabular-nums cursor-pointer transition-colors ${themeConfig.presetBtn}`}
                  >
                    {preset === '+30m'
                      ? (lang === 'en' ? '+30m' : '+30분')
                      : preset === '+1h'
                      ? (lang === 'en' ? '+1h' : '+1시간')
                      : preset}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-1.5 text-[13.5px] text-blue-500 dark:text-blue-400 font-bold bg-blue-500/10 rounded-lg border border-blue-500/20 select-none">
            {timerState === 'paused' ? (
              <>
                {lang === 'en' ? 'Paused — Remaining:' : '일시정지 — 남은 시간:'}{' '}
                <span className="font-mono tabular-nums">{formatTimeStr(secondsRemaining)}</span>
              </>
            ) : (
              <>
                {scheduledTimePrefix}{' '}
                <span className="font-mono tabular-nums">
                  {new Date(nowDate.getTime() + secondsRemaining * 1000).toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR')}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Execution Controls buttons */}
      <div className="grid grid-cols-3 gap-2">
        {timerState === 'idle' ? (
          <button
            type="button"
            onClick={onStartTimer}
            className="col-span-3 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-2 shadow shadow-blue-600/30"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            {runType === 'timer'
              ? lang === 'en'
                ? '▶ Start Timer'
                : '▶ 타이머 시작'
              : lang === 'en'
              ? '▶ Start Clock Timer'
              : '▶ 특정 시각 예약 가동'}
          </button>
        ) : (
          <>
            {timerState === 'running' ? (
              <button
                type="button"
                onClick={onPauseTimer}
                className="py-2.5 bg-amber-500 hover:bg-amber-400 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Pause className="w-3.5 h-3.5" />
                {lang === 'en' ? 'Pause' : '일시정지'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onResumeTimer}
                className="py-2.5 bg-green-600 hover:bg-green-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                {lang === 'en' ? '▶ Resume' : '▶ 다시 시작'}
              </button>
            )}
            <button
              type="button"
              onClick={onResetTimer}
              className="py-2.5 bg-gray-600 hover:bg-gray-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'en' ? 'Reset' : '리셋'}
            </button>
            <button
              type="button"
              onClick={onTimerComplete}
              className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow shadow-rose-600/30"
            >
              <Power className="w-3.5 h-3.5" />
              {lang === 'en' ? 'Trigger' : '즉시 격발'}
            </button>
          </>
        )}
      </div>

      <WebTimerSubToolsPanel
        lang={lang}
        theme={theme}
        isLight={isLight}
        optionClass={optionClass}
        subPanelBg={themeConfig.subPanelBg}
        subtext={themeConfig.subtext}
        btnInactive={themeConfig.btnInactive}
        presetBtn={themeConfig.presetBtn}
        favoritesBoxBg={themeConfig.favoritesBoxBg}
        activeFolder={activeFolder}
        setActiveFolder={setActiveFolder}
        powerMode={powerMode}
        secondsRemaining={secondsRemaining}
        forceCloseEnabled={forceCloseEnabled}
        onToggleForceClose={onToggleForceClose}
        onQuickPreset={onQuickPreset}
        onAddPresetTime={onAddPresetTime}
        onApplyDirectPreset={onApplyDirectPreset}
        onFavoriteSelect={onFavoriteSelect}
      />
    </div>
  );
};
