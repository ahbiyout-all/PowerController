import React, { Suspense } from 'react';
import { motion } from 'motion/react';
import {
  ExplorerFolder,
  APP_VERSION,
  DEVELOPER_NAME,
  COPYRIGHT_OWNER,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  COMPANY_URL,
  COMPANY_NAME_KO,
  COMPANY_NAME_EN,
  SoundTheme,
  ThemeType,
  LabDevice,
} from '../types';
import { WebExplorerHeader } from './WebExplorerHeader';
import { WebTimerControlTab } from './WebTimerControlTab';
import { WebLogsTab } from './WebLogsTab';
import { WebExplorerFooter } from './WebExplorerFooter';
import type AdvancedSchedulerType from './AdvancedScheduler';
import type LabNetworkFleetPanelType from './LabNetworkFleetPanel';
import { soundEngine } from '../utils/soundEngine';
import { postCppHostRpc, type NativeAppRole } from '../utils/cppWebViewBridge';
import type { AppLang } from '../utils/i18n';
import type { WebNotificationType } from '../hooks/useWebLogsAndNotifications';

type TimerTabProps = React.ComponentProps<typeof WebTimerControlTab>;
type FooterProps = React.ComponentProps<typeof WebExplorerFooter>;
type FleetPanelProps = React.ComponentProps<typeof LabNetworkFleetPanelType>;

interface WebExplorerWindowProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  themeConfig: TimerTabProps['themeConfig'] & { windowBg: string; mainAreaBg: string; text: string };
  mainOpacity: number;
  lockedNativeRole: NativeAppRole | null;
  nativeRuntime: boolean;
  activeFolder: ExplorerFolder;
  setActiveFolder: (folder: ExplorerFolder) => void;
  soundVolume: number;
  prevVolume: number;
  soundEnabled: boolean;
  soundTheme: SoundTheme;
  soundFeedbackEnabled: boolean;
  onToggleMuteAll: () => void;
  onToggleAlwaysOnTop: () => void;
  onCycleTheme: () => void;
  onLangChange: (lang: AppLang) => void;
  addLog: (msg: string) => void;
  triggerNotification: (msg: string, type?: WebNotificationType) => void;
  timerTabProps: Omit<
    TimerTabProps,
    'lang' | 'theme' | 'isLight' | 'themeConfig' | 'activeFolder' | 'setActiveFolder' | 'soundTheme' | 'onNotify'
  >;
  AdvancedSchedulerComponent: React.LazyExoticComponent<typeof AdvancedSchedulerType>;
  onTriggerRule: React.ComponentProps<typeof AdvancedSchedulerType>['onTriggerRule'];
  disableInternalScheduleRunner?: boolean;
  playWarningTick: () => void;
  LabNetworkFleetPanelComponent: React.LazyExoticComponent<typeof LabNetworkFleetPanelType>;
  labDevices: LabDevice[];
  onDevicesChange: FleetPanelProps['onDevicesChange'];
  selectedLabIps: string[];
  onSelectedIpsChange: FleetPanelProps['onSelectedIpsChange'];
  remoteControlLogs: string[];
  onAppendRemoteLog: FleetPanelProps['onAppendConsoleLog'];
  onClearRemoteLogs: FleetPanelProps['onClearConsoleLogs'];
  schedulerAuthToken: string;
  masterRecoveryKey: string;
  licenseInfo: FleetPanelProps['licenseInfo'];
  deviceHwid: string;
  onOpenCommercialLicense: () => void;
  logs: string[];
  onDownloadLogs: () => void;
  onClearLogs: () => void;
  battery: FooterProps['battery'];
  powerModeLabel: string;
  timerState: FooterProps['timerState'];
  currentTimeText: string;
  itemsReadyCount: number;
  onOpenSettings: () => void;
}

export const WebExplorerWindow: React.FC<WebExplorerWindowProps> = ({
  lang,
  theme,
  isLight,
  themeConfig,
  mainOpacity,
  lockedNativeRole,
  nativeRuntime,
  activeFolder,
  setActiveFolder,
  soundVolume,
  prevVolume,
  soundEnabled,
  soundTheme,
  soundFeedbackEnabled,
  onToggleMuteAll,
  onToggleAlwaysOnTop,
  onCycleTheme,
  onLangChange,
  addLog,
  triggerNotification,
  timerTabProps,
  AdvancedSchedulerComponent,
  onTriggerRule,
  disableInternalScheduleRunner = false,
  playWarningTick,
  LabNetworkFleetPanelComponent,
  labDevices,
  onDevicesChange,
  selectedLabIps,
  onSelectedIpsChange,
  remoteControlLogs,
  onAppendRemoteLog,
  onClearRemoteLogs,
  schedulerAuthToken,
  masterRecoveryKey,
  licenseInfo,
  deviceHwid,
  onOpenCommercialLicense,
  logs,
  onDownloadLogs,
  onClearLogs,
  battery,
  powerModeLabel,
  timerState,
  currentTimeText,
  itemsReadyCount,
  onOpenSettings,
}) => {
  return (
    <motion.div
      key="desktop-explorer-window"
      id="explorer-app-window"
      initial={{ opacity: 0, scale: 0.93, filter: 'blur(6px)', y: 8 }}
      animate={{ opacity: mainOpacity / 100, scale: 1, filter: 'blur(0px)', y: 0 }}
      exit={{ opacity: 0, scale: 0.93, filter: 'blur(6px)', y: 8 }}
      transition={{ type: 'spring', stiffness: 280, damping: 24, mass: 0.85 }}
      className={`w-full ${
        activeFolder === 'network' ? 'max-w-[960px]' : 'max-w-[485px]'
      } rounded-xl overflow-hidden shadow-2xl flex flex-col border transition-all duration-300 ${themeConfig.windowBg}`}
      style={{ minHeight: '740px' }}
    >
      <WebExplorerHeader
        lang={lang}
        theme={theme}
        isLight={isLight}
        themeConfig={themeConfig}
        lockedNativeRole={lockedNativeRole}
        activeFolder={activeFolder}
        setActiveFolder={setActiveFolder}
        soundVolume={soundVolume}
        prevVolume={prevVolume}
        onToggleMuteAll={onToggleMuteAll}
        onToggleAlwaysOnTop={onToggleAlwaysOnTop}
        onMaximizeWindow={() => {
          if (nativeRuntime) {
            postCppHostRpc('window_action', { action: 'toggle_maximize' });
          }
          addLog(lang === 'en' ? 'Window maximize toggled.' : '창 크기 전환을 요청했습니다.');
        }}
        onMinimizeToTray={() => {
          if (nativeRuntime) {
            postCppHostRpc('window_action', { action: 'hide_to_tray' });
            return;
          }
          triggerNotification(
            lang === 'en'
              ? 'Minimized to tray view (desktop tray residency active in native Windows app).'
              : '트레이 최소화 동작이 요청되었습니다 (네이티브 Windows 앱에서 시스템 트레이로 상주).',
            'info'
          );
          addLog(lang === 'en' ? 'Window minimized.' : '창을 최소화했습니다.');
        }}
        onMenuFile={onOpenSettings}
        onMenuEdit={() => setActiveFolder('favorites')}
        fileMenuItems={[
          {
            id: 'settings',
            label: lang === 'en' ? 'Settings & Backup...' : '환경설정 · 백업...',
            onSelect: onOpenSettings,
          },
          {
            id: 'export-logs',
            label: lang === 'en' ? 'Save Activity Logs' : '동작 기록 저장 (.txt)',
            onSelect: onDownloadLogs,
          },
          {
            id: 'mini-widget',
            label: lang === 'en' ? 'Compact Mini Widget' : '컴팩트 미니 위젯 전환',
            onSelect: onToggleAlwaysOnTop,
          },
          {
            id: 'minimize-tray',
            label: lang === 'en' ? 'Minimize to Tray' : '트레이로 최소화',
            onSelect: () => {
              if (nativeRuntime) {
                postCppHostRpc('window_action', { action: 'hide_to_tray' });
                return;
              }
              triggerNotification(
                lang === 'en'
                  ? 'Minimized to tray view (desktop tray residency active in native Windows app).'
                  : '트레이 최소화 동작이 요청되었습니다 (네이티브 Windows 앱에서 시스템 트레이로 상주).',
                'info'
              );
              addLog(lang === 'en' ? 'Window minimized.' : '창을 최소화했습니다.');
            },
          },
        ]}
        editMenuItems={[
          {
            id: 'add-5m',
            label: lang === 'en' ? 'Add +5m to Timer' : '타이머 +5분 추가',
            onSelect: () => timerTabProps.onAddPresetTime(300),
          },
          {
            id: 'reset-timer',
            label: lang === 'en' ? 'Reset Timer' : '타이머 초기화',
            onSelect: timerTabProps.onResetTimer,
          },
          {
            id: 'open-scheduler',
            label: lang === 'en' ? 'Manage Schedules' : '스케줄 규칙 편집',
            onSelect: () => setActiveFolder('scheduler'),
          },
          {
            id: 'clear-logs',
            label: lang === 'en' ? 'Clear Activity Logs' : '동작 기록 비우기',
            onSelect: onClearLogs,
            danger: true,
          },
        ]}
        onMenuView={() => {
          addLog(lang === 'en' ? 'Menu [View] triggered.' : '메뉴 [보기] 실행.');
          onCycleTheme();
        }}
        onMenuLanguage={() => {
          onLangChange(lang === 'ko' ? 'en' : 'ko');
        }}
        onMenuHelp={() =>
          triggerNotification(
            lang === 'en'
              ? `PowerController v${APP_VERSION}\nDeveloper: ${DEVELOPER_NAME}\nCopyright: ${COPYRIGHT_OWNER}\nGitHub: ${GITHUB_PROFILE_URL}\nGoogle Blog: ${OFFICIAL_BLOG_URL}\nAffiliation: ${COMPANY_URL}\nCompany: ${COMPANY_NAME_EN} (${COMPANY_NAME_KO})`
              : `PowerController v${APP_VERSION}\n[제작자 및 공식 채널 안내]\n개발자: ${DEVELOPER_NAME}\n저작권: ${COPYRIGHT_OWNER}\nGitHub 저장소: ${GITHUB_PROFILE_URL}\n공식 구글 블로그: ${OFFICIAL_BLOG_URL}\n소속: ${COMPANY_URL}\n소속회사: ${COMPANY_NAME_KO}`,
            'info'
          )
        }
      />

      <div
        className={`flex-1 p-4 overflow-y-auto [scrollbar-width:thin] flex flex-col no-scrollbar transition-colors duration-300 ${themeConfig.mainAreaBg} ${themeConfig.text}`}
      >
        {(activeFolder === 'timer' || activeFolder === 'favorites') && (
          <WebTimerControlTab
            {...timerTabProps}
            lang={lang}
            theme={theme}
            isLight={isLight}
            themeConfig={themeConfig}
            activeFolder={activeFolder}
            setActiveFolder={setActiveFolder}
            soundTheme={soundTheme}
            onNotify={triggerNotification}
          />
        )}

        {activeFolder === 'scheduler' && (
          <div className="flex-1 flex flex-col min-h-[500px]">
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center text-xs opacity-60">
                  {lang === 'en' ? 'Loading scheduler...' : '스케줄러 불러오는 중...'}
                </div>
              }
            >
              <AdvancedSchedulerComponent
                onTriggerRule={onTriggerRule}
                addLog={addLog}
                soundEnabled={soundEnabled}
                playWarningTick={playWarningTick}
                lang={lang}
                theme={theme}
                disableInternalRunner={disableInternalScheduleRunner}
              />
            </Suspense>
          </div>
        )}

        {activeFolder === 'network' && (
          <div className="flex-1 flex flex-col min-h-[540px]">
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center text-xs opacity-60">
                  {lang === 'en'
                    ? 'Loading fleet control tower...'
                    : '네트워크 관제 화면 불러오는 중...'}
                </div>
              }
            >
              <LabNetworkFleetPanelComponent
                lang={lang}
                theme={theme}
                devices={labDevices}
                onDevicesChange={onDevicesChange}
                selectedIps={selectedLabIps}
                onSelectedIpsChange={onSelectedIpsChange}
                consoleLogs={remoteControlLogs}
                onAppendConsoleLog={onAppendRemoteLog}
                onClearConsoleLogs={onClearRemoteLogs}
                authToken={schedulerAuthToken}
                masterKey={masterRecoveryKey}
                licenseInfo={licenseInfo}
                senderHwid={deviceHwid}
                onOpenCommercialLicense={onOpenCommercialLicense}
                onOpenMainController={() => setActiveFolder('timer')}
                onToast={(msg, type) => triggerNotification(msg, type || 'info')}
                onPlaySound={(kind) => {
                  if (soundFeedbackEnabled || kind !== 'buttonClick') {
                    soundEngine.play(soundTheme, kind);
                  }
                }}
              />
            </Suspense>
          </div>
        )}

        {activeFolder === 'logs' && (
          <WebLogsTab
            lang={lang}
            themeConfig={themeConfig}
            logs={logs}
            onDownloadLogs={onDownloadLogs}
            onClearLogs={onClearLogs}
            onNotify={(msg, type) => triggerNotification(msg, type || 'info')}
          />
        )}
      </div>

      <WebExplorerFooter
        lang={lang}
        theme={theme}
        isLight={isLight}
        themeConfig={themeConfig}
        battery={battery}
        powerModeLabel={powerModeLabel}
        timerState={timerState}
        currentTimeText={currentTimeText}
        itemsReadyCount={itemsReadyCount}
        onOpenSettings={onOpenSettings}
      />
    </motion.div>
  );
};
