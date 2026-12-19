import React, { useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Clock,
  LogOut,
  Monitor,
  Moon,
  Pause,
  Play,
  Power,
  RotateCcw,
  RotateCw,
  Square,
  Timer,
} from 'lucide-react';
import { isFinalTenSecondsActive } from '../utils/timerHelpers';
import { getScheduleTargetHint } from '../utils/uxHelpers';

export type PowerModeType = 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';
export type SoundEffectTrigger = 'buttonClick' | 'warningTick' | 'hourlyChime' | 'timerAlarm' | 'actionSuccess';

export interface DesktopControlTabProps {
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
  isPinned: boolean;
  onAlwaysOnTopChange: (checked: boolean) => void;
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
  isPinned,
  onAlwaysOnTopChange,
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
}) => {
  // Power Mode UI Display format: 'dropdown' (clean, compact) vs 'grid' (expanded buttons)
  const [powerModeDisplayMode, setPowerModeDisplayMode] = useState<'dropdown' | 'grid'>(() => {
    try {
      const saved = localStorage.getItem('desktop_power_mode_display');
      return (saved as 'dropdown' | 'grid') || 'dropdown';
    } catch {
      return 'dropdown';
    }
  });

  const isFinalTenSeconds = isFinalTenSecondsActive(isTimerRunning, remainingSeconds, isTimerPaused);
  const langKey = L('ko', 'en') as 'ko' | 'en';
  const scheduleHint =
    !isTimerRunning && runType === 'schedule'
      ? getScheduleTargetHint(inputH, inputM, new Date(), langKey)
      : null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch">
        {/* Left Column: Run Mode + Digital Countdown + Primary CTA */}
        <div className={`md:col-span-5 border rounded-lg p-3.5 flex flex-col justify-between gap-3 ${panelBg}`}>
          {/* Run Type Switch */}
          <div className={`grid grid-cols-2 gap-1 p-1 rounded border ${cardBg}`}>
            <button
              type="button"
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

          {/* Digital Counter Display */}
          <div
            className={`border rounded-md py-6 px-3 text-center flex-1 flex flex-col items-center justify-center transition-all duration-300 ${cardBg} ${
              isFinalTenSeconds
                ? isLight
                  ? 'border-rose-500/80 ring-2 ring-rose-500/20 bg-rose-50/40'
                  : 'border-rose-500/80 ring-2 ring-rose-500/25 shadow-lg shadow-rose-500/10'
                : ''
            }`}
          >
            <div
              className={`text-[11px] font-semibold mb-2 tabular-nums ${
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
              className={`text-4xl sm:text-[44px] leading-none font-mono font-bold tracking-wider tabular-nums transition-colors duration-200 ${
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
            <div className={`text-[11px] mt-2.5 font-semibold ${secondaryText}`}>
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

          {/* Primary Execution Buttons */}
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
          {/* Power Action Selector */}
          <div className="space-y-1.5">
            <div className={`flex items-center justify-between text-[11px] font-semibold ${secondaryText}`}>
              <span>{L('전원 동작 선택', 'Power Action')}</span>
              <button
                type="button"
                onClick={() => {
                  const next = powerModeDisplayMode === 'dropdown' ? 'grid' : 'dropdown';
                  setPowerModeDisplayMode(next);
                  try {
                    localStorage.setItem('desktop_power_mode_display', next);
                  } catch {}
                  playSoundEffect('buttonClick');
                }}
                className="underline cursor-pointer hover:opacity-80 whitespace-nowrap"
              >
                {powerModeDisplayMode === 'dropdown'
                  ? L('버튼 그리드 보기', 'Expand Grid')
                  : L('드롭다운 접기', 'Compact Select')}
              </button>
            </div>

            {powerModeDisplayMode === 'dropdown' ? (
              <div className="relative">
                <select
                  value={powerMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as PowerModeType;
                    setPowerMode(nextMode);
                    playSoundEffect('buttonClick');
                    const labels: Record<string, string> = {
                      shutdown: L('시스템 종료', 'Shutdown'),
                      restart: L('다시 시작', 'Restart'),
                      sleep: L('절전 모드', 'Sleep'),
                      screenoff: L('화면 끄기', 'Screen Off'),
                      logout: L('로그아웃', 'Sign Out'),
                      alarm: L('알람 알림', 'Alarm Only'),
                    };
                    showInAppToast(
                      L(
                        `전원 동작: [${labels[nextMode] || nextMode}] 설정됨`,
                        `Power Action set to [${labels[nextMode] || nextMode}]`
                      )
                    );
                  }}
                  className={`w-full border hover:border-blue-500/70 rounded px-3 py-2 text-xs font-bold appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-8 ${inputFieldBg}`}
                >
                  <option value="shutdown">{L('1. 시스템 종료 (Shutdown) - 모든 앱 닫고 PC 전원 끄기', '1. Shutdown - Close all apps and power off PC')}</option>
                  <option value="restart">{L('2. 다시 시작 (Restart) - 운영체제 안전 재부팅', '2. Restart - Reboot operating system safely')}</option>
                  <option value="sleep">{L('3. 절전 모드 (Sleep) - RAM 상태 유지 저전력 대기', '3. Sleep - Keep session in RAM in low-power state')}</option>
                  <option value="screenoff">{L('4. 화면 끄기 (Screen Off) - 작업 유지 및 모니터 소등', '4. Screen Off - Turn off monitor while running tasks')}</option>
                  <option value="logout">{L('5. 로그아웃 (Sign Out) - 현재 사용자 세션 종료', '5. Sign Out - Safely log off current user session')}</option>
                  <option value="alarm">{L('6. 알람 알림 (Alarm Only) - 전원 동작 없이 알림음만 실행', '6. Alarm Only - Ring alert chime without power action')}</option>
                </select>
                <ChevronDown className={`w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${secondaryText}`} />
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'shutdown' as const, label: L('종료', 'Shutdown'), icon: Power, color: 'bg-red-600 text-white' },
                  { id: 'restart' as const, label: L('재시작', 'Restart'), icon: RotateCw, color: 'bg-orange-600 text-white' },
                  { id: 'sleep' as const, label: L('절전', 'Sleep'), icon: Moon, color: 'bg-indigo-600 text-white' },
                  { id: 'screenoff' as const, label: L('화면끔', 'Screen Off'), icon: Monitor, color: 'bg-purple-600 text-white' },
                  { id: 'logout' as const, label: L('로그아웃', 'Sign Out'), icon: LogOut, color: 'bg-slate-700 text-white' },
                  { id: 'alarm' as const, label: L('알람', 'Alarm'), icon: Bell, color: 'bg-amber-600 text-white' },
                ].map((mode) => {
                  const isSelected = powerMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setPowerMode(mode.id);
                        playSoundEffect('buttonClick');
                      }}
                      className={`py-1.5 px-2 rounded font-bold text-[11px] flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                        isSelected ? `${mode.color} border-transparent` : subtleBtnBg
                      }`}
                    >
                      <mode.icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Time Spinbox Inputs + Quick Presets */}
          <div className={`border rounded-md p-2.5 space-y-2.5 ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-[11px] font-semibold ${secondaryText}`}>
                {runType === 'schedule'
                  ? L('실행 시각 지정 (24시간제 시:분)', 'Target 24h Time (H : M)')
                  : L('타이머 시간 지정 (시 / 분 / 초)', 'Timer Duration (H / M / S)')}
              </span>
              <div className="flex items-center gap-2 font-mono tabular-nums">
                {/* Hour */}
                <div className="flex items-center gap-1">
                  <div className={`flex items-center border rounded ${inputFieldBg}`}>
                    <input
                      type="number"
                      aria-label={runType === 'schedule' ? L('실행 시', 'Target Hour') : L('시간', 'Hours')}
                      min="0"
                      max={runType === 'schedule' ? 23 : 99}
                      value={inputH}
                      onChange={(e) => {
                        const maxH = runType === 'schedule' ? 23 : 99;
                        setInputH(Math.min(maxH, Math.max(0, parseInt(e.target.value, 10) || 0)));
                      }}
                      className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
                    />
                    <div className={`flex flex-col border-l ${subtleDivider}`}>
                      <button
                        type="button"
                        aria-label={L('시간 증가', 'Increase hours')}
                        onClick={() => setInputH((prev) => Math.min(runType === 'schedule' ? 23 : 99, prev + 1))}
                        className={`px-1 cursor-pointer ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                      >
                        <ChevronUp className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={L('시간 감소', 'Decrease hours')}
                        onClick={() => setInputH((prev) => Math.max(0, prev - 1))}
                        className={`px-1 cursor-pointer ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                      >
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                  <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('시', 'H')}</span>
                </div>

                {/* Minute */}
                <div className="flex items-center gap-1">
                  <div className={`flex items-center border rounded ${inputFieldBg}`}>
                    <input
                      type="number"
                      aria-label={runType === 'schedule' ? L('실행 분', 'Target Minute') : L('분', 'Minutes')}
                      min="0"
                      max="59"
                      value={inputM}
                      onChange={(e) => setInputM(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                      className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
                    />
                    <div className={`flex flex-col border-l ${subtleDivider}`}>
                      <button
                        type="button"
                        aria-label={L('분 증가', 'Increase minutes')}
                        onClick={() => setInputM((prev) => Math.min(59, prev + 1))}
                        className={`px-1 cursor-pointer ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                      >
                        <ChevronUp className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={L('분 감소', 'Decrease minutes')}
                        onClick={() => setInputM((prev) => Math.max(0, prev - 1))}
                        className={`px-1 cursor-pointer ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                      >
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                  <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('분', 'M')}</span>
                </div>

                {/* Second */}
                {runType === 'timer' && (
                  <div className="flex items-center gap-1">
                    <div className={`flex items-center border rounded ${inputFieldBg}`}>
                      <input
                        type="number"
                        aria-label={L('초', 'Seconds')}
                        min="0"
                        max="59"
                        value={inputS}
                        onChange={(e) => setInputS(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                        className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
                      />
                      <div className={`flex flex-col border-l ${subtleDivider}`}>
                        <button
                          type="button"
                          aria-label={L('초 증가', 'Increase seconds')}
                          onClick={() => setInputS((prev) => Math.min(59, prev + 1))}
                          className={`px-1 cursor-pointer ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                        >
                          <ChevronUp className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={L('초 감소', 'Decrease seconds')}
                          onClick={() => setInputS((prev) => Math.max(0, prev - 1))}
                          className={`px-1 cursor-pointer ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`}
                        >
                          <ChevronDown className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('초', 'S')}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Quick Presets */}
            <div className={`flex items-center gap-1.5 pt-2 border-t ${subtleDivider}`}>
              <div className="relative flex-1">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    if (val.startsWith('add:')) {
                      const sec = parseInt(val.split(':')[1], 10);
                      addPresetTime(sec);
                    } else if (val.startsWith('set:')) {
                      const sec = parseInt(val.split(':')[1], 10);
                      applyPresetSeconds(sec);
                    }
                    e.target.value = '';
                  }}
                  className={`w-full border rounded px-2.5 py-1 text-[11px] appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-7 font-medium ${inputFieldBg}`}
                >
                  <option value="">{L('빠른 시간 프리셋 선택...', 'Quick time preset...')}</option>
                  <optgroup label={L('시간 추가 (누적)', 'Add Time')}>
                    <option value="add:300">{L('+5분 추가', '+5m Add')}</option>
                    <option value="add:600">{L('+10분 추가', '+10m Add')}</option>
                    <option value="add:900">{L('+15분 추가', '+15m Add')}</option>
                    <option value="add:1800">{L('+30분 추가', '+30m Add')}</option>
                    <option value="add:2700">{L('+45분 추가', '+45m Add')}</option>
                    <option value="add:3600">{L('+1시간 추가', '+1h Add')}</option>
                    <option value="add:7200">{L('+2시간 추가', '+2h Add')}</option>
                  </optgroup>
                  <optgroup label={L('즉시 타이머 설정 (리셋)', 'Quick Set Timer')}>
                    <option value="set:1800">{L('30분 타이머 설정', 'Set 30m Timer')}</option>
                    <option value="set:3600">{L('1시간 타이머 설정', 'Set 1h Timer')}</option>
                    <option value="set:7200">{L('2시간 타이머 설정', 'Set 2h Timer')}</option>
                    <option value="set:10800">{L('3시간 타이머 설정', 'Set 3h Timer')}</option>
                  </optgroup>
                </select>
                <ChevronDown className={`w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${secondaryText}`} />
              </div>
              <button
                type="button"
                onClick={() => addPresetTime(10 * 60)}
                className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer shrink-0 whitespace-nowrap ${subtleBtnBg}`}
              >
                {L('+10분', '+10m')}
              </button>
              <button
                type="button"
                onClick={() => addPresetTime(30 * 60)}
                className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer shrink-0 whitespace-nowrap ${subtleBtnBg}`}
              >
                {L('+30분', '+30m')}
              </button>
              <button
                type="button"
                onClick={() => addPresetTime(60 * 60)}
                className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer shrink-0 whitespace-nowrap ${subtleBtnBg}`}
              >
                {L('+1시간', '+1h')}
              </button>
            </div>
          </div>

          {/* Core Execution Options (Clean General-User Options) */}
          <div className={`border rounded-md p-2.5 ${cardBg}`}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 text-[11px]">
              <label className={`flex items-center gap-1.5 cursor-pointer font-semibold ${primaryText}`}>
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => onAlwaysOnTopChange(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
                />
                <span>{L('상단 고정', 'Always on Top')}</span>
              </label>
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
                className={`flex items-center gap-1.5 cursor-pointer font-semibold col-span-2 sm:col-span-2 ${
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
    </div>
  );
};
