import React, { useState } from 'react';
import {
  ChevronDown,
  Cpu,
  HardDrive,
  LogOut,
  Monitor,
  Moon,
  Network,
  Pause,
  Play,
  Power,
  RotateCcw,
  RotateCw,
  Volume2,
} from 'lucide-react';
import {
  APP_VERSION,
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  COPYRIGHT_OWNER,
  DEVELOPER_NAME,
  ExplorerFolder,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  PowerMode,
  SoundTheme,
  ThemeType,
  TimerState,
} from '../types';
import { AppLang } from '../utils/i18n';
import { soundEngine } from '../utils/soundEngine';
import { isFinalTenSecondsActive } from '../utils/timerHelpers';
import { getScheduleTargetHint } from '../utils/uxHelpers';
import BatteryHistoryChart from './BatteryHistoryChart';
import CommandCopier from './CommandCopier';
import FavoritesManager from './FavoritesManager';
import PackagerGuide from './PackagerGuide';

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
  inputH: number;
  setInputH: React.Dispatch<React.SetStateAction<number>>;
  inputM: number;
  setInputM: React.Dispatch<React.SetStateAction<number>>;
  inputS: number;
  setInputS: React.Dispatch<React.SetStateAction<number>>;
  formatTimeStr: (secs: number) => string;
  systemStatus: WebTimerSystemStatus | null;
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
  onOpenLicense: () => void;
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
  onOpenLicense,
}) => {
  const [powerModeDisplayMode, setPowerModeDisplayMode] = useState<'dropdown' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('web_power_mode_display');
      return (saved as 'dropdown' | 'grid') || 'dropdown';
    } catch {
      return 'dropdown';
    }
  });

  const isFinalTenSeconds = isFinalTenSecondsActive(timerState, secondsRemaining);
  const optionClass = isLight
    ? theme === 'beige'
      ? 'bg-[#f6efe4] text-[#2c2217]'
      : 'bg-white text-slate-900'
    : 'bg-gray-900 text-gray-100';
  const scheduleHint =
    runType === 'schedule' && timerState === 'idle'
      ? getScheduleTargetHint(inputH, inputM, new Date(), lang)
      : null;

  return (
    <div className="space-y-4 flex flex-col flex-1">
      {/* Mode Selector Row (Clean Pulldown vs Grid Toggle) */}
      <div className="space-y-1.5 select-none">
        <div className="flex items-center justify-between text-xs font-bold px-0.5">
          <div className="flex items-center gap-1.5">
            <span className={themeConfig.subtext}>
              {lang === 'en' ? 'Power Action:' : '전원 동작 모드:'}
            </span>
            <span className="font-extrabold text-blue-500 dark:text-blue-400">
              {powerMode === 'shutdown' && (lang === 'en' ? 'Shutdown' : '시스템 종료')}
              {powerMode === 'restart' && (lang === 'en' ? 'Restart' : '다시 시작')}
              {powerMode === 'sleep' && (lang === 'en' ? 'Sleep' : '절전 모드')}
              {powerMode === 'screenoff' && (lang === 'en' ? 'Screen Off' : '화면 끄기')}
              {powerMode === 'logout' && (lang === 'en' ? 'Sign Out' : '로그아웃')}
              {powerMode === 'alarm' && (lang === 'en' ? 'Alarm Only' : '알람 알림')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = powerModeDisplayMode === 'dropdown' ? 'grid' : 'dropdown';
              setPowerModeDisplayMode(next);
              try {
                localStorage.setItem('web_power_mode_display', next);
              } catch {}
              soundEngine.play(soundTheme, 'buttonClick');
            }}
            className="text-[11px] text-gray-400 hover:text-blue-500 underline cursor-pointer transition-colors"
            title={
              powerModeDisplayMode === 'dropdown'
                ? lang === 'en'
                  ? 'Expand all buttons'
                  : '모든 버튼 그리드로 펼치기'
                : lang === 'en'
                ? 'Collapse into clean dropdown'
                : '드롭다운으로 깔끔히 접기'
            }
          >
            {powerModeDisplayMode === 'dropdown'
              ? lang === 'en'
                ? 'Grid View'
                : '버튼 펼치기'
              : lang === 'en'
              ? 'Dropdown View'
              : '풀다운 깔끔 접기'}
          </button>
        </div>

        {powerModeDisplayMode === 'dropdown' ? (
          <div className="relative">
            <select
              value={powerMode}
              onChange={(e) => onModeChange(e.target.value as PowerMode)}
              className={`w-full py-2.5 pl-9 pr-8 rounded-xl font-bold text-xs appearance-none cursor-pointer border shadow-inner transition-colors duration-200 ${
                theme === 'white'
                  ? 'bg-white border-[#cbd5e1] text-[#0f172a]'
                  : theme === 'beige'
                  ? 'bg-[#ebdcc9] border-[#c2aa8b] text-[#2c2217]'
                  : 'bg-black/20 dark:bg-white/5 border-gray-500/20 text-gray-100 hover:border-blue-500/50'
              }`}
            >
              <option value="shutdown" className={optionClass}>
                1. {lang === 'en' ? 'Shutdown - Fully close apps & power off PC' : '시스템 종료 (Shutdown) - 모든 앱을 닫고 PC 전원을 완전히 끕니다'}
              </option>
              <option value="restart" className={optionClass}>
                2. {lang === 'en' ? 'Restart - Safely reboot system OS' : '다시 시작 (Restart) - 운영체제를 안전하게 재부팅합니다'}
              </option>
              <option value="sleep" className={optionClass}>
                3. {lang === 'en' ? 'Sleep - Preserve memory into low-power standby' : '절전 모드 (Sleep) - 작업 상태를 RAM에 유지하고 저전력 대기로 전환'}
              </option>
              <option value="screenoff" className={optionClass}>
                4. {lang === 'en' ? 'Screen Off - Turn display off while keeping tasks' : '화면 끄기 (Screen Off) - 백그라운드 유지 상태에서 모니터만 절전'}
              </option>
              <option value="logout" className={optionClass}>
                5. {lang === 'en' ? 'Sign Out - Close user session safely' : '로그아웃 (Sign Out) - 현재 계정 세션을 안전하게 종료합니다'}
              </option>
              <option value="alarm" className={optionClass}>
                6. {lang === 'en' ? 'Alarm Only - Trigger alarm sound & alert without power off' : '알람 알림 (Alarm Only) - 전원 차단 없이 알림음과 팝업만 발생'}
              </option>
            </select>
            <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-blue-500">
              {powerMode === 'shutdown' && <Power className="w-4 h-4" />}
              {powerMode === 'restart' && <RotateCw className="w-4 h-4" />}
              {powerMode === 'sleep' && <Moon className="w-4 h-4" />}
              {powerMode === 'screenoff' && <Monitor className="w-4 h-4" />}
              {powerMode === 'logout' && <LogOut className="w-4 h-4" />}
              {powerMode === 'alarm' && <Volume2 className="w-4 h-4" />}
            </span>
            <ChevronDown className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 select-none">
            {[
              {
                id: 'shutdown' as const,
                shortLabel: lang === 'en' ? 'Shutdown' : '종료',
                icon: Power,
                activeBg: 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-lg shadow-rose-900/40 ring-1 ring-rose-400/50',
                iconColor: 'text-rose-400 group-hover:text-rose-300',
              },
              {
                id: 'restart' as const,
                shortLabel: lang === 'en' ? 'Restart' : '재시작',
                icon: RotateCw,
                activeBg: 'bg-gradient-to-b from-blue-500 to-blue-700 text-white shadow-lg shadow-blue-900/40 ring-1 ring-blue-400/50',
                iconColor: 'text-blue-400 group-hover:text-blue-300',
              },
              {
                id: 'sleep' as const,
                shortLabel: lang === 'en' ? 'Sleep' : '절전',
                icon: Moon,
                activeBg: 'bg-gradient-to-b from-indigo-500 to-indigo-700 text-white shadow-lg shadow-indigo-900/40 ring-1 ring-indigo-400/50',
                iconColor: 'text-indigo-400 group-hover:text-indigo-300',
              },
              {
                id: 'screenoff' as const,
                shortLabel: lang === 'en' ? 'Screen' : '화면끔',
                icon: Monitor,
                activeBg: 'bg-gradient-to-b from-amber-500 to-amber-700 text-white shadow-lg shadow-amber-900/40 ring-1 ring-amber-400/50',
                iconColor: 'text-amber-400 group-hover:text-amber-300',
              },
              {
                id: 'logout' as const,
                shortLabel: lang === 'en' ? 'Sign Out' : '로그아웃',
                icon: LogOut,
                activeBg: 'bg-gradient-to-b from-emerald-500 to-emerald-700 text-white shadow-lg shadow-emerald-900/40 ring-1 ring-emerald-400/50',
                iconColor: 'text-emerald-400 group-hover:text-emerald-300',
              },
              {
                id: 'alarm' as const,
                shortLabel: lang === 'en' ? 'Alarm' : '알람',
                icon: Volume2,
                activeBg: 'bg-gradient-to-b from-pink-500 to-pink-700 text-white shadow-lg shadow-pink-900/40 ring-1 ring-pink-400/50',
                iconColor: 'text-pink-400 group-hover:text-pink-300',
              },
            ].map((modeItem) => {
              const active = powerMode === modeItem.id;
              const ModeIcon = modeItem.icon;
              return (
                <button
                  key={modeItem.id}
                  type="button"
                  onClick={() => onModeChange(modeItem.id)}
                  className={`group relative py-2.5 px-1 rounded-lg font-bold cursor-pointer transition-all duration-200 flex flex-col items-center justify-center gap-1.5 ${
                    active ? `${modeItem.activeBg} scale-[1.02]` : `${themeConfig.btnInactive} hover:scale-[1.02]`
                  }`}
                  title={getPowerModeLabel(modeItem.id)}
                >
                  <div className={`p-1 rounded-md transition-colors ${active ? 'bg-white/20 text-white' : modeItem.iconColor}`}>
                    <ModeIcon className="w-5 h-5 stroke-[2.2]" />
                  </div>
                  <span className="text-[11.5px] tracking-tight font-medium">{modeItem.shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Run Type Toggle */}
      <div className="grid grid-cols-2 gap-2 select-none">
        <button
          onClick={() => {
            if (timerState !== 'idle') {
              onNotify(
                lang === 'en'
                  ? 'Cannot switch mode while a task is running. Please reset first.'
                  : '예약이 이미 가동 중일 때는 변경할 수 없습니다. 리셋 후 변경하십시오.',
                'error'
              );
              return;
            }
            setRunType('timer');
          }}
          className={`py-1.5 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
            runType === 'timer' ? 'bg-[#3b82f6] text-white shadow font-bold' : themeConfig.btnInactive
          }`}
        >
          {lang === 'en' ? 'Timer (Delay)' : '시간 타이머 (후)'}
        </button>
        <button
          onClick={() => {
            if (timerState !== 'idle') {
              onNotify(
                lang === 'en'
                  ? 'Cannot switch mode while a task is running. Please reset first.'
                  : '예약이 이미 가동 중일 때는 변경할 수 없습니다. 리셋 후 변경하십시오.',
                'error'
              );
              return;
            }
            setRunType('schedule');
            const now = new Date();
            setInputH((now.getHours() + 1) % 24);
            setInputM(0);
            setInputS(0);
          }}
          className={`py-1.5 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
            runType === 'schedule' ? 'bg-[#3b82f6] text-white shadow font-bold' : themeConfig.btnInactive
          }`}
        >
          {lang === 'en' ? 'Clock (Specific)' : '특정 시각 예약 (정시)'}
        </button>
      </div>

      {/* Big Digital Clock Gauge Panel */}
      <div
        className={`border rounded py-4 text-center select-all shadow-inner transition-all duration-300 ${themeConfig.panelBg} ${
          isFinalTenSeconds ? 'border-rose-500/80 ring-2 ring-rose-500/25 shadow-rose-500/15' : themeConfig.panelBorder
        }`}
      >
        {timerState === 'idle' ? (
          <div className="space-y-1">
            <span className="text-4xl font-mono font-bold tracking-wider text-[#3b82f6] block">
              {runType === 'timer'
                ? `${inputH.toString().padStart(2, '0')}:${inputM.toString().padStart(2, '0')}:${inputS.toString().padStart(2, '0')}`
                : `${inputH.toString().padStart(2, '0')}:${inputM.toString().padStart(2, '0')}:00`}
            </span>
            {scheduleHint && (
              <span className={`text-xs font-semibold tabular-nums block ${themeConfig.subtext}`}>
                {scheduleHint.label}
              </span>
            )}
          </div>
        ) : (
          <div className="space-y-0.5">
            <span
              className={`text-4xl font-mono font-bold tracking-wider block transition-colors duration-200 ${
                isFinalTenSeconds
                  ? 'text-rose-500 animate-countdown-pulse drop-shadow-[0_0_12px_rgba(244,63,94,0.45)]'
                  : 'text-[#3b82f6]'
              }`}
            >
              {formatTimeStr(secondsRemaining)}
            </span>
            <span
              className={`text-[13.5px] font-semibold uppercase tracking-widest font-mono ${
                isFinalTenSeconds ? 'text-rose-400 animate-pulse' : themeConfig.subtext
              }`}
            >
              {timerStateStatusLabels[timerState]} • {getPowerModeLabel(powerMode)}
            </span>
          </div>
        )}
      </div>

      {/* Real-time System Telemetry Panel (Live resource data) */}
      <div className={`grid grid-cols-2 gap-2.5 p-2.5 rounded-xl border transition-all duration-300 ${themeConfig.panelBg} ${themeConfig.panelBorder}`}>
        {/* CPU / MEMORY column */}
        <div className="space-y-2">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[13.5px] font-bold">
              <span className={`flex items-center gap-1 ${isLight ? 'text-blue-700 font-bold' : 'text-blue-400'}`}>
                <Cpu className="w-3 h-3" />
                CPU {lang === 'en' ? 'Usage' : '점유율'}
              </span>
              <span className={`font-mono text-[13.5px] font-bold ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'}`}>
                {systemStatus ? `${systemStatus.cpu}%` : '--%'}
              </span>
            </div>
            <div className="w-full h-1.5 bg-black/20 dark:bg-black/50 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 rounded-full transition-all duration-500"
                style={{ width: `${systemStatus ? systemStatus.cpu : 0}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[13.5px] font-bold">
              <span className={`flex items-center gap-1 ${isLight ? 'text-indigo-700 font-bold' : 'text-indigo-400'}`}>
                <HardDrive className="w-3 h-3" />
                RAM {lang === 'en' ? 'Memory' : '메모리'}
              </span>
              <span className={`font-mono text-[13.5px] font-bold ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'}`}>
                {systemStatus ? `${systemStatus.memory.pct}%` : '--%'}
              </span>
            </div>
            <div className="w-full h-1.5 bg-black/20 dark:bg-black/50 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500 rounded-full transition-all duration-500"
                style={{ width: `${systemStatus ? systemStatus.memory.pct : 0}%` }}
              />
            </div>
          </div>
        </div>

        {/* DISK / NETWORK column */}
        <div className="space-y-2">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[13.5px] font-bold">
              <span className={`flex items-center gap-1 ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400'}`}>
                <HardDrive className="w-3 h-3" />
                Disk C: {lang === 'en' ? 'Usage' : '디스크'}
              </span>
              <span className={`font-mono text-[13.5px] font-bold ${isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'}`}>
                {systemStatus ? `${systemStatus.disk.pct}%` : '--%'}
              </span>
            </div>
            <div className="w-full h-1.5 bg-black/20 dark:bg-black/50 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                style={{ width: `${systemStatus ? systemStatus.disk.pct : 0}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[13.5px] font-bold">
              <span className={`flex items-center gap-1 ${isLight ? 'text-pink-700 font-bold' : 'text-pink-400'}`}>
                <Network className="w-3 h-3" />
                {lang === 'en' ? 'Network' : '네트워크'}
              </span>
              <span
                className={`font-mono text-[13.5px] px-1 rounded font-bold ${
                  systemStatus?.network.online
                    ? isLight
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-emerald-500/15 text-emerald-400'
                    : isLight
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-rose-500/15 text-rose-400'
                }`}
              >
                {systemStatus
                  ? systemStatus.network.online
                    ? systemStatus.network.latency > 0
                      ? `ONLINE (${systemStatus.network.latency}ms)`
                      : 'ONLINE (LAN)'
                    : 'OFFLINE'
                  : '...'}
              </span>
            </div>
            <div className="w-full h-1.5 bg-black/30 dark:bg-black/50 rounded-full overflow-hidden flex items-center">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  systemStatus?.network.online ? 'bg-emerald-500 w-full' : 'bg-rose-500 w-1/4'
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 60-Minute Battery Consumption & Prediction Chart (Recharts) */}
      <BatteryHistoryChart
        currentBattery={systemStatus?.battery}
        timerState={timerState}
        secondsRemaining={secondsRemaining}
        lang={lang}
        theme={theme}
      />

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
                    className={`w-16 text-center py-1.5 text-sm font-bold rounded font-mono transition-colors duration-300 focus:outline-none ${themeConfig.inputBox}`}
                  />
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="text-center py-1.5 text-[13.5px] text-blue-500 dark:text-blue-400 font-bold bg-blue-500/10 rounded-lg border border-blue-500/20 select-none">
            {scheduledTimePrefix}{' '}
            <span className="font-mono">
              {new Date(Date.now() + secondsRemaining * 1000).toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR')}
            </span>
          </div>
        )}
      </div>

      {/* Execution Controls buttons */}
      <div className="grid grid-cols-3 gap-2">
        {timerState === 'idle' ? (
          <button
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
                onClick={onPauseTimer}
                className="py-2.5 bg-amber-500 hover:bg-amber-400 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Pause className="w-3.5 h-3.5" />
                {lang === 'en' ? 'Pause' : '일시정지'}
              </button>
            ) : (
              <button
                onClick={onResumeTimer}
                className="py-2.5 bg-green-600 hover:bg-green-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                {lang === 'en' ? '▶ Resume' : '▶ 다시 시작'}
              </button>
            )}
            <button
              onClick={onResetTimer}
              className="py-2.5 bg-gray-600 hover:bg-gray-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'en' ? 'Reset' : '리셋'}
            </button>
            <button
              onClick={onTimerComplete}
              className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow shadow-rose-600/30"
            >
              <Power className="w-3.5 h-3.5" />
              {lang === 'en' ? 'Trigger' : '즉시 격발'}
            </button>
          </>
        )}
      </div>

      {/* Sub Tools: Quick Slots & Favorites */}
      <div className={`p-2.5 rounded border space-y-3 flex-1 flex flex-col min-h-[220px] transition-colors duration-300 ${themeConfig.subPanelBg}`}>
        {/* Sub Tool Tab Selector */}
        <div className="flex border-b border-gray-500/10 pb-2 gap-1.5 select-none">
          <button
            onClick={() => setActiveFolder('timer')}
            className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
              activeFolder === 'timer' || activeFolder === 'favorites'
                ? isLight
                  ? theme === 'white'
                    ? 'bg-blue-50 border border-blue-300 text-blue-700 font-extrabold'
                    : 'bg-[#8c785c]/15 border border-[#8c785c]/40 text-[#8c785c] font-extrabold'
                  : 'bg-blue-600/25 border border-blue-500/40 text-blue-400 font-extrabold'
                : `${themeConfig.btnInactive} text-[13.5px]`
            }`}
          >
            {lang === 'en' ? 'Quick Slots' : '단축 퀵 슬롯'}
          </button>
          <button
            onClick={() => setActiveFolder('packager')}
            className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
              activeFolder === 'packager'
                ? isLight
                  ? theme === 'white'
                    ? 'bg-blue-50 border border-blue-300 text-blue-700 font-extrabold'
                    : 'bg-[#8c785c]/15 border border-[#8c785c]/40 text-[#8c785c] font-extrabold'
                  : 'bg-blue-600/25 border border-blue-500/40 text-blue-400 font-extrabold'
                : `${themeConfig.btnInactive} text-[13.5px]`
            }`}
          >
            {lang === 'en' ? 'File Builder' : '단일 파일 빌더'}
          </button>
          <button
            onClick={() => setActiveFolder('command')}
            className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
              activeFolder === 'command'
                ? isLight
                  ? theme === 'white'
                    ? 'bg-blue-50 border border-blue-300 text-blue-700 font-extrabold'
                    : 'bg-[#8c785c]/15 border border-[#8c785c]/40 text-[#8c785c] font-extrabold'
                  : 'bg-blue-600/25 border border-blue-500/40 text-blue-400 font-extrabold'
                : `${themeConfig.btnInactive} text-[13.5px]`
            }`}
          >
            {lang === 'en' ? 'CLI Script' : 'CLI 명령창'}
          </button>
        </div>

        {activeFolder === 'timer' && (
          <>
            {/* Force Close Apps Toggle (/f Parameter) */}
            <div className="flex items-center justify-between px-2 py-1.5 bg-black/10 dark:bg-white/5 rounded border border-gray-500/15 text-[13.5px]">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={forceCloseEnabled}
                  onChange={onToggleForceClose}
                  className="rounded border-gray-500 text-rose-600 focus:ring-0 cursor-pointer"
                />
                <span className="font-bold text-rose-500 flex items-center gap-1">
                  {lang === 'en' ? 'Force Close Running Apps (/f)' : '실행 중인 앱 강제 종료 (/f)'}
                </span>
              </label>
              <span className="text-[13.5px] text-gray-400 font-medium">
                {forceCloseEnabled ? (lang === 'en' ? 'Default: Enabled' : '기본: 활성화 상태') : lang === 'en' ? 'Disabled' : '비활성화'}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[13.5px] font-bold pl-0.5">
                <span className={themeConfig.subtext}>
                  {lang === 'en' ? 'Quick Delay Presets (Pull-down & Fast Slots)' : '지연 시간 프리셋 (풀다운 / 빠른 슬롯)'}
                </span>
                <span className="text-[11px] text-blue-400 font-mono">
                  {lang === 'en' ? 'One-click' : '단축 설정'}
                </span>
              </div>

              {/* Pull-down Presets Selector */}
              <div className="relative">
                <select
                  defaultValue=""
                  aria-label={lang === 'en' ? 'Quick time presets' : '빠른 시간 프리셋 선택'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    if (val.startsWith('add:')) {
                      const mins = parseInt(val.split(':')[1], 10);
                      if (onAddPresetTime) {
                        onAddPresetTime(mins * 60);
                      } else {
                        onQuickPreset(mins);
                      }
                    } else if (val.startsWith('set:')) {
                      const totalSec = parseInt(val.split(':')[1], 10);
                      onApplyDirectPreset(totalSec);
                    }
                    e.target.value = '';
                  }}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-semibold appearance-none cursor-pointer pr-8 border shadow-inner ${
                    theme === 'white'
                      ? 'bg-white border-[#cbd5e1] text-[#0f172a]'
                      : theme === 'beige'
                      ? 'bg-[#ebdcc9] border-[#c2aa8b] text-[#2c2217]'
                      : 'bg-black/20 dark:bg-white/5 border-gray-500/20 text-gray-200'
                  }`}
                >
                  <option value="" className={optionClass}>{lang === 'en' ? 'Frequently used time presets (Pull-down)...' : '자주 쓰는 시간 프리셋 풀다운...'}</option>
                  <optgroup label={lang === 'en' ? '+ Add Delay Time' : '+ 시간 추가 (현재 시간에 누적)'}>
                    <option value="add:3" className={optionClass}>+3{lang === 'en' ? 'm Add' : '분 추가'}</option>
                    <option value="add:5" className={optionClass}>+5{lang === 'en' ? 'm Add' : '분 추가'}</option>
                    <option value="add:10" className={optionClass}>+10{lang === 'en' ? 'm Add' : '분 추가'}</option>
                    <option value="add:15" className={optionClass}>+15{lang === 'en' ? 'm Add' : '분 추가'}</option>
                    <option value="add:30" className={optionClass}>+30{lang === 'en' ? 'm Add' : '분 추가'}</option>
                    <option value="add:45" className={optionClass}>+45{lang === 'en' ? 'm Add' : '분 추가'}</option>
                    <option value="add:60" className={optionClass}>+1{lang === 'en' ? 'h Add' : '시간 추가'}</option>
                    <option value="add:120" className={optionClass}>+2{lang === 'en' ? 'h Add' : '시간 추가'}</option>
                    <option value="add:180" className={optionClass}>+3{lang === 'en' ? 'h Add' : '시간 추가'}</option>
                  </optgroup>
                  <optgroup label={lang === 'en' ? 'Set Directly (Idle/Reset)' : '즉시 지정 (지정 시간으로 설정)'}>
                    <option value="set:900" className={optionClass}>{lang === 'en' ? '15m Quick Preset' : '15분 빠른 타이머 설정'}</option>
                    <option value="set:1800" className={optionClass}>{lang === 'en' ? '30m Quick Preset' : '30분 빠른 타이머 설정'}</option>
                    <option value="set:3600" className={optionClass}>{lang === 'en' ? '1h Quick Preset' : '1시간 빠른 타이머 설정'}</option>
                    <option value="set:7200" className={optionClass}>{lang === 'en' ? '2h Quick Preset' : '2시간 빠른 타이머 설정'}</option>
                  </optgroup>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <div className="grid grid-cols-6 gap-1">
                {[
                  { label: lang === 'en' ? '3m' : '3분', m: 3 },
                  { label: lang === 'en' ? '10m' : '10분', m: 10 },
                  { label: lang === 'en' ? '15m' : '15분', m: 15 },
                  { label: lang === 'en' ? '30m' : '30분', m: 30 },
                  { label: lang === 'en' ? '1h' : '1시간', m: 60 },
                  { label: lang === 'en' ? '2h' : '2시간', m: 120 },
                ].map((preset, idx) => (
                  <button
                    key={idx}
                    onClick={() => onQuickPreset(preset.m)}
                    className={`py-1 rounded cursor-pointer text-[13.5px] font-semibold transition-all duration-300 ${themeConfig.presetBtn}`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 flex flex-col min-h-[110px]">
              <span className={`block text-[13.5px] uppercase font-bold pl-0.5 mb-1 flex items-center gap-1 ${themeConfig.subtext}`}>
                <span>{lang === 'en' ? 'Click preset to load' : '클릭 시 즉시 단축 예약 로드'}</span>
              </span>
              <div className={`flex-1 rounded border p-1 overflow-hidden flex flex-col transition-colors duration-300 ${themeConfig.favoritesBoxBg}`}>
                <FavoritesManager onFavSelect={onFavoriteSelect} lang={lang} theme={theme} />
              </div>
            </div>
          </>
        )}

        {activeFolder === 'packager' && <PackagerGuide lang={lang} />}

        {activeFolder === 'command' && <CommandCopier mode={powerMode} durationSeconds={secondsRemaining} lang={lang} theme={theme} />}
      </div>

      {/* Author Info */}
      <div className={`text-center text-[13px] font-mono select-none ${isLight ? (theme === 'white' ? 'text-slate-800' : 'text-[#3d3222]') : 'text-gray-300'}`}>
        <div className="flex flex-col items-center gap-1 mt-1">
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span>{lang === 'en' ? `Developer: ${DEVELOPER_NAME}` : `개발자: ${DEVELOPER_NAME}`}</span>
            <span>|</span>
            <span>{lang === 'en' ? `Copyright: ${COPYRIGHT_OWNER}` : `저작권: ${COPYRIGHT_OWNER}`}</span>
            <span>|</span>
            <span>{lang === 'en' ? `Company: ${COMPANY_NAME_EN}` : `소속회사: ${COMPANY_NAME_KO}`}</span>
            <span>|</span>
            <span className={`${isLight ? 'text-blue-800' : 'text-blue-400'} font-semibold`}>v{APP_VERSION}</span>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap text-[12.5px]">
            <span>
              {lang === 'en' ? 'Affiliation: ' : '소속: '}
              <a
                href={COMPANY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={`${isLight ? 'text-blue-700 hover:underline font-bold' : 'text-blue-400 hover:underline'} cursor-pointer`}
              >
                {COMPANY_URL}
              </a>
            </span>
            <span>|</span>
            <a
              href={GITHUB_PROFILE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`${isLight ? 'text-blue-700 hover:underline font-bold' : 'text-blue-400 hover:underline'} cursor-pointer`}
            >
              {lang === 'en' ? `GitHub: ${GITHUB_PROFILE_URL}` : `GitHub 저장소: ${GITHUB_PROFILE_URL}`}
            </a>
            <span>|</span>
            <a
              href={OFFICIAL_BLOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`${isLight ? 'text-blue-700 hover:underline font-bold' : 'text-blue-400 hover:underline'} cursor-pointer`}
            >
              {lang === 'en' ? `Official Blog: ${OFFICIAL_BLOG_URL}` : `공식 구글 블로그: ${OFFICIAL_BLOG_URL}`}
            </a>
          </div>
          <button
            type="button"
            onClick={onOpenLicense}
            className={`${isLight ? (theme === 'white' ? 'text-slate-700 hover:text-blue-700' : 'text-[#5c4d38] hover:text-blue-700') : 'text-gray-300 hover:text-blue-400'} underline cursor-pointer font-semibold`}
          >
            {lang === 'en' ? 'View License & Terms Agreement Notice (EULA)' : '라이선스 및 약관 동의 고지서 (EULA)'}
          </button>
        </div>
      </div>
    </div>
  );
};
