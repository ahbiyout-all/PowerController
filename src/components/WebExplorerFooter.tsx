import React from 'react';
import { BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, ChevronRight, Palette } from 'lucide-react';
import { ThemeType, TimerState } from '../types';
import { AppLang } from '../utils/i18n';
import { WebThemeConfig } from '../utils/themeConfigs';

export interface WebExplorerFooterProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  themeConfig: WebThemeConfig;
  battery?: { level: number; charging: boolean; statusText?: string };
  powerModeLabel: string;
  timerState: TimerState;
  currentTimeText: string;
  itemsReadyCount: number;
  onOpenSettings: () => void;
}

export const WebExplorerFooter: React.FC<WebExplorerFooterProps> = ({
  lang,
  theme,
  isLight,
  themeConfig,
  battery,
  powerModeLabel,
  timerState,
  currentTimeText,
  itemsReadyCount,
  onOpenSettings,
}) => (
  <>
    {/* Window & Widget Display Settings Trigger */}
    <div className="border-t border-gray-500/10 bg-black/10 dark:bg-white/5 select-none text-[13.5px]">
      <button
        onClick={onOpenSettings}
        className={`w-full px-4 py-3 flex items-center justify-between hover:bg-black/10 text-[13.5px] font-bold transition-colors cursor-pointer ${
          isLight ? (theme === 'white' ? 'text-[#0f172a]' : 'text-[#2c2217]') : 'text-gray-200'
        }`}
      >
        <span className={`flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
          <Palette className="w-4 h-4" />
          {lang === 'en' ? 'Settings ...' : '설정 ...'}
        </span>
        <ChevronRight
          className={`w-4 h-4 ${isLight ? (theme === 'white' ? 'text-slate-500' : 'text-[#5c4d38]') : 'text-gray-400'}`}
        />
      </button>
    </div>

    {/* Explorer Footer Status Bar */}
    <div className={`p-1.5 px-4 text-[13.5px] flex justify-between items-center font-medium ${themeConfig.statusBarBg}`}>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 pr-2">
          <span>{lang === 'en' ? `${itemsReadyCount} items ready` : `${itemsReadyCount}개 항목 대기`}</span>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {battery && (
          <div
            className="flex items-center gap-1.5 border-r border-gray-500/20 pr-4 select-none cursor-default"
            title={
              lang === 'en'
                ? `Battery: ${battery.level}% (${battery.charging ? 'Charging / AC Power' : 'On Battery'}${battery.statusText ? ` - ${battery.statusText}` : ''})`
                : `배터리 상태: ${battery.level}% (${battery.charging ? '충전 중 (전원 연결됨)' : '배터리 사용 중'}${battery.statusText ? ` - ${battery.statusText}` : ''})`
            }
          >
            <div className="relative flex items-center">
              {battery.charging ? (
                <BatteryCharging className={`w-4 h-4 ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400'} animate-pulse`} />
              ) : battery.level <= 20 ? (
                <BatteryLow className="w-4 h-4 text-rose-500 animate-bounce" />
              ) : battery.level <= 60 ? (
                <BatteryMedium className={`w-4 h-4 ${isLight ? 'text-amber-700 font-bold' : 'text-amber-400'}`} />
              ) : (
                <BatteryFull className={`w-4 h-4 ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400'}`} />
              )}
            </div>
            <span className="font-mono font-bold text-xs flex items-center gap-1">
              <span>{battery.level}%</span>
              <span
                className={`text-[10px] px-1 py-0.2 rounded font-sans font-semibold ${
                  battery.charging
                    ? isLight
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                    : battery.level <= 20
                    ? 'bg-rose-500/20 text-rose-400'
                    : isLight
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-black/30 text-gray-300'
                }`}
              >
                {battery.charging
                  ? (lang === 'en' ? 'Charging' : '충전중')
                  : (lang === 'en' ? 'Battery' : '배터리')}
              </span>
            </span>
          </div>
        )}
        <span className="border-r border-gray-500/20 pr-4">
          {lang === 'en' ? 'Selected Power: ' : '선택한 전원: '}
          <strong className={isLight ? 'text-blue-800 font-extrabold' : 'text-blue-400 font-bold'}>{powerModeLabel}</strong>
        </span>
        <span className="border-r border-gray-500/20 pr-4 hidden md:inline">
          {lang === 'en' ? 'Status: ' : '상태: '}
          <strong>{timerState === 'running' ? (lang === 'en' ? 'Monitoring' : '감시 작동 중') : (lang === 'en' ? 'Idle' : '대기')}</strong>
        </span>
        <span className="hidden lg:inline pr-2">{currentTimeText}</span>
      </div>
    </div>
  </>
);
