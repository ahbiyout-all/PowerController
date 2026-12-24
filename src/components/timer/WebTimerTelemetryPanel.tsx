import React from 'react';
import { Cpu, HardDrive, Network } from 'lucide-react';
import type { ThemeType } from '../../types';
import type { AppLang } from '../../utils/i18n';
import type { WebTimerSystemStatus } from '../WebTimerControlTab';

export interface WebTimerTelemetryPanelProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  panelBg: string;
  panelBorder: string;
  systemStatus: WebTimerSystemStatus | null;
}

export const WebTimerTelemetryPanel: React.FC<WebTimerTelemetryPanelProps> = ({
  lang,
  theme,
  isLight,
  panelBg,
  panelBorder,
  systemStatus,
}) => {
  const valueTextClass = isLight
    ? theme === 'white'
      ? 'text-[#0f172a]'
      : 'text-[#2c2217]'
    : 'text-gray-200';

  return (
    <div className={`grid grid-cols-2 gap-2.5 p-2.5 rounded-xl border transition-all duration-300 ${panelBg} ${panelBorder}`}>
      <div className="space-y-2">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between text-[13.5px] font-bold">
            <span className={`flex items-center gap-1 ${isLight ? 'text-blue-700 font-bold' : 'text-blue-400'}`}>
              <Cpu className="w-3 h-3" />
              CPU {lang === 'en' ? 'Usage' : '점유율'}
            </span>
            <span className={`font-mono text-[13.5px] font-bold ${valueTextClass}`}>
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
            <span className={`font-mono text-[13.5px] font-bold ${valueTextClass}`}>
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

      <div className="space-y-2">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between text-[13.5px] font-bold">
            <span className={`flex items-center gap-1 ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400'}`}>
              <HardDrive className="w-3 h-3" />
              Disk C: {lang === 'en' ? 'Usage' : '디스크'}
            </span>
            <span className={`font-mono text-[13.5px] font-bold ${valueTextClass}`}>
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
  );
};
