import React from 'react';
import {
  Bell,
  ChevronDown,
  LogOut,
  Monitor,
  Moon,
  Power,
  RotateCw,
} from 'lucide-react';
import type { PowerModeType, SoundEffectTrigger } from '../DesktopControlTab';

export interface DesktopPowerModeSelectorProps {
  L: (ko: string, en: string) => string;
  powerMode: PowerModeType;
  setPowerMode: React.Dispatch<React.SetStateAction<PowerModeType>>;
  powerModeDisplayMode: 'dropdown' | 'grid';
  onDisplayModeChange: (next: 'dropdown' | 'grid') => void;
  inputFieldBg: string;
  subtleBtnBg: string;
  secondaryText: string;
  playSoundEffect: (trigger: SoundEffectTrigger) => void;
  showInAppToast: (msg: string) => void;
}

export const DesktopPowerModeSelector: React.FC<DesktopPowerModeSelectorProps> = ({
  L,
  powerMode,
  setPowerMode,
  powerModeDisplayMode,
  onDisplayModeChange,
  inputFieldBg,
  subtleBtnBg,
  secondaryText,
  playSoundEffect,
  showInAppToast,
}) => {
  return (
    <div className="space-y-1.5">
      <div className={`flex items-center justify-between text-[11px] font-semibold ${secondaryText}`}>
        <span>{L('전원 동작 선택', 'Power Action')}</span>
        <button
          type="button"
          onClick={() => {
            const next = powerModeDisplayMode === 'dropdown' ? 'grid' : 'dropdown';
            onDisplayModeChange(next);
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
  );
};
