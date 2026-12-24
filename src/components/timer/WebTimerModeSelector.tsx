import React from 'react';
import {
  ChevronDown,
  LogOut,
  Monitor,
  Moon,
  Power,
  RotateCw,
  Volume2,
} from 'lucide-react';
import type { PowerMode, SoundTheme, ThemeType, TimerState } from '../../types';
import type { AppLang } from '../../utils/i18n';
import { soundEngine } from '../../utils/soundEngine';

export interface WebTimerModeSelectorProps {
  lang: AppLang;
  theme: ThemeType;
  optionClass: string;
  subtextClass: string;
  btnInactiveClass: string;
  powerMode: PowerMode;
  onModeChange: (mode: PowerMode) => void;
  getPowerModeLabel: (mode: PowerMode) => string;
  soundTheme: SoundTheme;
  powerModeDisplayMode: 'dropdown' | 'grid';
  onDisplayModeChange: (next: 'dropdown' | 'grid') => void;
  runType: 'timer' | 'schedule';
  setRunType: React.Dispatch<React.SetStateAction<'timer' | 'schedule'>>;
  timerState: TimerState;
  setInputH: React.Dispatch<React.SetStateAction<number>>;
  setInputM: React.Dispatch<React.SetStateAction<number>>;
  setInputS: React.Dispatch<React.SetStateAction<number>>;
  onNotify: (message: string, type?: 'info' | 'error' | 'success') => void;
}

export const WebTimerModeSelector: React.FC<WebTimerModeSelectorProps> = ({
  lang,
  theme,
  optionClass,
  subtextClass,
  btnInactiveClass,
  powerMode,
  onModeChange,
  getPowerModeLabel,
  soundTheme,
  powerModeDisplayMode,
  onDisplayModeChange,
  runType,
  setRunType,
  timerState,
  setInputH,
  setInputM,
  setInputS,
  onNotify,
}) => {
  return (
    <>
      <div className="space-y-1.5 select-none">
        <div className="flex items-center justify-between text-xs font-bold px-0.5">
          <div className="flex items-center gap-1.5">
            <span className={subtextClass}>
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
              onDisplayModeChange(next);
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
              aria-label={lang === 'en' ? 'Power action mode' : '전원 동작 모드'}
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
                  aria-pressed={active}
                  onClick={() => onModeChange(modeItem.id)}
                  className={`group relative py-2.5 px-1 rounded-lg font-bold cursor-pointer transition-all duration-200 flex flex-col items-center justify-center gap-1.5 ${
                    active ? `${modeItem.activeBg} scale-[1.02]` : `${btnInactiveClass} hover:scale-[1.02]`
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

      <div className="grid grid-cols-2 gap-2 select-none">
        <button
          type="button"
          aria-pressed={runType === 'timer'}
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
            runType === 'timer' ? 'bg-[#3b82f6] text-white shadow font-bold' : btnInactiveClass
          }`}
        >
          {lang === 'en' ? 'Timer (Delay)' : '시간 타이머 (후)'}
        </button>
        <button
          type="button"
          aria-pressed={runType === 'schedule'}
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
            runType === 'schedule' ? 'bg-[#3b82f6] text-white shadow font-bold' : btnInactiveClass
          }`}
        >
          {lang === 'en' ? 'Clock (Specific)' : '특정 시각 예약 (정시)'}
        </button>
      </div>
    </>
  );
};
