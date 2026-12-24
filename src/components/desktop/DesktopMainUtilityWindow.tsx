import React from 'react';
import { Calendar, Clock, FileText, Settings } from 'lucide-react';
import {
  APP_VERSION,
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  COPYRIGHT_OWNER,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
} from '../../types';
import type { AlarmClockSettings } from '../../utils/alarmClockHelpers';
import type { AppLang } from '../../utils/i18n';
import type { PowerModeType, SoundEffectTrigger } from '../DesktopControlTab';
import { DesktopControlTab } from '../DesktopControlTab';
import { DesktopHistoryTab, DesktopSchedulerTab } from '../DesktopSchedulerHistoryTabs';
import { DesktopSettingsTab } from '../DesktopSettingsTab';
import { TopRightAlarmClock } from '../TopRightAlarmClock';
import type { DesktopControlTabProps } from '../DesktopControlTab';
import type { DesktopSchedulerTabProps, DesktopHistoryTabProps } from '../DesktopSchedulerHistoryTabs';
import type { DesktopSettingsTabProps } from '../DesktopSettingsTab';
import type { ScheduleRuleItem } from '../../utils/desktopHelpers';

export interface DesktopMainUtilityWindowProps {
  L: (ko: string, en: string) => string;
  isEn: boolean;
  isLight: boolean;
  currentLang: AppLang;
  isWindowMaximized: boolean;
  activeTab: 'control' | 'scheduler' | 'history' | 'settings';
  setActiveTab: (tab: 'control' | 'scheduler' | 'history' | 'settings') => void;
  rules: ScheduleRuleItem[];
  alarmClockSettings: AlarmClockSettings;
  onAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
  isTimerRunning: boolean;
  isTimerPaused: boolean;
  remainingSeconds: number;
  powerMode: PowerModeType;
  showToast: string;
  playSoundEffect: (trigger: SoundEffectTrigger) => void;
  onOpenLicense?: () => void;
  windowBg: string;
  titleBarBg: string;
  secondaryText: string;
  subtleDivider: string;
  controlTabProps: DesktopControlTabProps;
  schedulerTabProps: DesktopSchedulerTabProps;
  historyTabProps: DesktopHistoryTabProps;
  settingsTabProps: DesktopSettingsTabProps;
}

export const DesktopMainUtilityWindow: React.FC<DesktopMainUtilityWindowProps> = ({
  L,
  isEn,
  isLight,
  currentLang,
  isWindowMaximized,
  activeTab,
  setActiveTab,
  rules,
  alarmClockSettings,
  onAlarmClockSettingsChange,
  isTimerRunning,
  isTimerPaused,
  remainingSeconds,
  powerMode,
  showToast,
  playSoundEffect,
  onOpenLicense,
  windowBg,
  titleBarBg,
  secondaryText,
  subtleDivider,
  controlTabProps,
  schedulerTabProps,
  historyTabProps,
  settingsTabProps,
}) => {
  return (
    <div
      className={`w-full max-w-[780px] rounded-lg overflow-hidden flex flex-col border ${windowBg} ${
        isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
      }`}
      style={{ fontFamily: "'Plus Jakarta Sans', 'Noto Sans KR', 'Malgun Gothic', 'Segoe UI', sans-serif" }}
    >
      {/* Top Utility Tab Navigation Strip */}
      <div className={`flex items-center justify-between gap-2 border-b px-4 pt-2 ${titleBarBg}`}>
        <div
          role="tablist"
          aria-label={L('데스크톱 제어 탭', 'Desktop control tabs')}
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {[
            { id: 'control' as const, label: L('간편 제어', 'Quick Control'), icon: Clock },
            { id: 'scheduler' as const, label: L(`반복 스케줄 (${rules.length})`, `Scheduler (${rules.length})`), icon: Calendar },
            { id: 'history' as const, label: L('동작 기록', 'Activity Logs'), icon: FileText },
            { id: 'settings' as const, label: L('환경 설정', 'Settings'), icon: Settings },
          ].map(tab => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(tab.id);
                  playSoundEffect('buttonClick');
                }}
                className={`px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap -mb-[1px] ${
                  isActive
                    ? isLight
                      ? 'border-blue-600 text-blue-700'
                      : 'border-blue-400 text-blue-400'
                    : `border-transparent ${secondaryText} hover:opacity-85`
                }`}
              >
                <tab.icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        {alarmClockSettings.displayMode === 'docked' && (
          <div className="pb-1.5 shrink-0">
            <TopRightAlarmClock
              settings={alarmClockSettings}
              onChangeSettings={onAlarmClockSettingsChange}
              lang={currentLang}
              isLight={isLight}
              isTimerRunning={isTimerRunning}
              isTimerPaused={isTimerPaused}
              remainingSeconds={remainingSeconds}
              powerMode={powerMode}
              rules={rules}
              placement="inline"
            />
          </div>
        )}
      </div>

      {showToast && (
        <div role="status" aria-live="polite" className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
          {showToast}
        </div>
      )}

      <div className="p-4 space-y-3.5 text-xs">
        {activeTab === 'control' && <DesktopControlTab {...controlTabProps} />}
        {activeTab === 'scheduler' && <DesktopSchedulerTab {...schedulerTabProps} />}
        {activeTab === 'history' && <DesktopHistoryTab {...historyTabProps} />}
        {activeTab === 'settings' && <DesktopSettingsTab {...settingsTabProps} />}

        <div className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${subtleDivider} ${secondaryText}`}>
          <span className="font-mono tabular-nums">
            PowerController v{APP_VERSION} · Copyright © {COPYRIGHT_OWNER} · {isEn ? COMPANY_NAME_EN : COMPANY_NAME_KO}
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
              GitHub
            </a>
            <a href={OFFICIAL_BLOG_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {L('공식 블로그', 'Blog')}
            </a>
            <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
              cisnet.co.kr
            </a>
            {onOpenLicense && (
              <button
                type="button"
                onClick={onOpenLicense}
                className="hover:underline cursor-pointer"
              >
                {L('사용권 약관 (EULA)', 'License & Terms (EULA)')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
