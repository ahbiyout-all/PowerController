import React, { Suspense, useEffect, useState } from 'react';
import StartupTodayTasksModal from './StartupTodayTasksModal';
import { WebNotificationToast } from './WebNotificationToast';
import { LowBatteryWarningToast } from './LowBatteryWarningToast';
import { FinalWarningOverlay } from './FinalWarningOverlay';
import { TopRightAlarmClock } from './TopRightAlarmClock';
import type { CommercialLicenseModal as CommercialLicenseModalType } from './CommercialLicenseModal';
import type { LicenseTermsModal as LicenseTermsModalType } from './LicenseTermsModal';
import type { WebSettingsModal as WebSettingsModalType } from './WebSettingsModal';
import type { WebNotification } from '../hooks/useWebLogsAndNotifications';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import { BACKUP_RESTORED_EVENT } from '../utils/backupHelpers';
import type { PowerMode, PowerSchedule, ThemeType, TimerState } from '../types';
import type { AppLang } from '../utils/i18n';
import { shouldShowFinalWarningOverlay } from '../utils/timerHelpers';
import { isCppWebView2Runtime } from '../utils/cppWebViewBridge';

type CommercialProps = React.ComponentProps<typeof CommercialLicenseModalType>;
type LicenseTermsProps = React.ComponentProps<typeof LicenseTermsModalType>;
type WebSettingsProps = React.ComponentProps<typeof WebSettingsModalType>;
type LowBatteryToastProp = React.ComponentProps<typeof LowBatteryWarningToast>['toast'];
type TodayTasksProp = React.ComponentProps<typeof StartupTodayTasksModal>['tasks'];

interface WebExplorerModalsProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  windowBgClass: string;
  textClass: string;
  subtextClass: string;
  todayTasksModalOpen: boolean;
  todayTasks: TodayTasksProp;
  onCloseTodayTasks: () => void;
  onNavigateToSchedulerFromTasks: () => void;
  notification: WebNotification | null;
  onDismissNotification: () => void;
  lowBatteryToast: LowBatteryToastProp;
  onDismissLowBatteryToast: () => void;
  CommercialLicenseModalComponent: React.LazyExoticComponent<typeof CommercialLicenseModalType>;
  commercialModalProps: CommercialProps;
  LicenseTermsModalComponent: React.LazyExoticComponent<typeof LicenseTermsModalType>;
  licenseModalProps: Omit<LicenseTermsProps, 'variant' | 'themeClasses'> & {
    themeClasses: LicenseTermsProps['themeClasses'];
  };
  WebSettingsModalComponent: React.LazyExoticComponent<typeof WebSettingsModalType>;
  webSettingsModalProps: WebSettingsProps;
  isDesktopLocked: boolean;
  currentTimeText: string;
  idleLockMinutes: number;
  onUnlockDesktop: () => void;
  timerState: TimerState;
  secondsRemaining: number;
  finalWarningDismissed: boolean;
  powerMode: PowerMode;
  forceCloseEnabled: boolean;
  onCancelFinalWarning: () => void;
  onPauseTimer: () => void;
  onExtendTimer: (deltaSeconds: number) => void;
  onDismissFinalWarning: () => void;
  alarmClockSettings: AlarmClockSettings;
  onAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
  busyGuardReason?: string | null;
}

export const WebExplorerModals: React.FC<WebExplorerModalsProps> = ({
  lang,
  theme,
  isLight,
  windowBgClass,
  textClass,
  subtextClass,
  todayTasksModalOpen,
  todayTasks,
  onCloseTodayTasks,
  onNavigateToSchedulerFromTasks,
  notification,
  onDismissNotification,
  lowBatteryToast,
  onDismissLowBatteryToast,
  CommercialLicenseModalComponent,
  commercialModalProps,
  LicenseTermsModalComponent,
  licenseModalProps,
  WebSettingsModalComponent,
  webSettingsModalProps,
  isDesktopLocked,
  currentTimeText,
  idleLockMinutes,
  onUnlockDesktop,
  timerState,
  secondsRemaining,
  finalWarningDismissed,
  powerMode,
  forceCloseEnabled,
  onCancelFinalWarning,
  onPauseTimer,
  onExtendTimer,
  onDismissFinalWarning,
  alarmClockSettings,
  onAlarmClockSettingsChange,
  busyGuardReason = null,
}) => {
  const [webRules, setWebRules] = useState<PowerSchedule[]>(() => {
    try {
      const raw = localStorage.getItem('system_power_scheduler_rules_v2');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const syncRules = () => {
      try {
        const raw = localStorage.getItem('system_power_scheduler_rules_v2');
        const parsed = raw ? JSON.parse(raw) : [];
        setWebRules(Array.isArray(parsed) ? parsed : []);
      } catch {
        setWebRules([]);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'system_power_scheduler_rules_v2') {
        syncRules();
      }
    };
    window.addEventListener('power:web-rules-changed', syncRules);
    window.addEventListener(BACKUP_RESTORED_EVENT, syncRules);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('power:web-rules-changed', syncRules);
      window.removeEventListener(BACKUP_RESTORED_EVENT, syncRules);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return (
    <>
      <StartupTodayTasksModal
        isOpen={todayTasksModalOpen}
        tasks={todayTasks}
        lang={lang}
        theme={theme}
        onClose={onCloseTodayTasks}
        onNavigateToScheduler={onNavigateToSchedulerFromTasks}
      />

      <WebNotificationToast
        notification={notification}
        windowBgClass={windowBgClass}
        textClass={textClass}
        subtextClass={subtextClass}
        onDismiss={onDismissNotification}
      />

      <LowBatteryWarningToast
        toast={lowBatteryToast}
        lang={lang}
        onDismiss={onDismissLowBatteryToast}
      />

      <Suspense fallback={null}>
        {commercialModalProps.isOpen && (
          <CommercialLicenseModalComponent {...commercialModalProps} />
        )}

        {licenseModalProps.isOpen && (
          <LicenseTermsModalComponent {...licenseModalProps} variant="web" />
        )}

        {webSettingsModalProps.open && (
          <WebSettingsModalComponent {...webSettingsModalProps} />
        )}
      </Suspense>

      <FinalWarningOverlay
        open={shouldShowFinalWarningOverlay(timerState, secondsRemaining, {
          dismissed: finalWarningDismissed,
          isLocked: isDesktopLocked,
        })}
        secondsRemaining={secondsRemaining}
        powerMode={powerMode}
        lang={lang}
        forceClose={forceCloseEnabled}
        onCancel={onCancelFinalWarning}
        onPause={onPauseTimer}
        onExtend={onExtendTimer}
        onDismiss={onDismissFinalWarning}
        busyGuardReason={busyGuardReason}
      />

      {!isCppWebView2Runtime() && (
        <TopRightAlarmClock
          settings={alarmClockSettings}
          onChangeSettings={onAlarmClockSettingsChange}
          lang={lang}
          isLight={isLight}
          isTimerRunning={timerState === 'running' || timerState === 'paused'}
          isTimerPaused={timerState === 'paused'}
          remainingSeconds={secondsRemaining}
          powerMode={powerMode}
          rules={webRules}
          placement="floating"
          topOffsetClass="top-2"
        />
      )}
    </>
  );
};
