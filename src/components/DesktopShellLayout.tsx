import React, { Suspense } from 'react';
import DesktopAppView, { DesktopWindowType } from './DesktopAppView';
import StartupTodayTasksModal from './StartupTodayTasksModal';
import { LowBatteryWarningToast } from './LowBatteryWarningToast';
import type { CommercialLicenseModal as CommercialLicenseModalType } from './CommercialLicenseModal';
import type { LicenseTermsModal as LicenseTermsModalType } from './LicenseTermsModal';
import type { NativeAppRole } from '../utils/cppWebViewBridge';
import type { AppLang } from '../utils/i18n';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import type { ThemeType, SoundTheme, LabDevice } from '../types';

type CommercialProps = React.ComponentProps<typeof CommercialLicenseModalType>;
type LicenseTermsProps = React.ComponentProps<typeof LicenseTermsModalType>;
type DesktopViewProps = React.ComponentProps<typeof DesktopAppView>;
type LowBatteryToastProp = React.ComponentProps<typeof LowBatteryWarningToast>['toast'];
type TodayTasksProp = React.ComponentProps<typeof StartupTodayTasksModal>['tasks'];

interface DesktopShellLayoutProps {
  selectedFont: string;
  nativeRuntime: boolean;
  lockedNativeRole: NativeAppRole | null;
  resolvedActiveApp: DesktopWindowType;
  onSwitchToWeb: () => void;
  onOpenLicense: () => void;
  battery: DesktopViewProps['battery'];
  systemStatus?: DesktopViewProps['systemStatus'];
  isPowerSavingActive: boolean;
  soundTheme: SoundTheme;
  onSoundThemeChange: (v: SoundTheme) => void;
  soundVolume: number;
  onSoundVolumeChange: (v: number) => void;
  hourlyChime: boolean;
  onHourlyChimeChange: (v: boolean) => void;
  soundFeedbackEnabled: boolean;
  onSoundFeedbackChange: (v: boolean) => void;
  theme: ThemeType;
  onThemeChange: (v: ThemeType) => void;
  lang: AppLang;
  onLangChange: (v: AppLang) => void;
  langSource: 'auto' | 'manual';
  onResetLangAuto: () => void;
  onActiveAppChange: (nextApp: DesktopWindowType) => void;
  labDevices: LabDevice[];
  onLabDevicesChange: DesktopViewProps['onLabDevicesChange'];
  selectedLabIps: string[];
  onSelectedIpsChange: DesktopViewProps['onSelectedIpsChange'];
  remoteControlLogs: string[];
  onAppendRemoteLog: DesktopViewProps['onAppendRemoteLog'];
  onClearRemoteLogs: DesktopViewProps['onClearRemoteLogs'];
  networkReceive: boolean;
  onNetworkReceiveChange: (enabled: boolean) => boolean | void | Promise<boolean | void>;
  onForceCloseChange?: (enabled: boolean) => void;
  onPowerSavingChange?: (enabled: boolean) => void;
  onIdleLockEnabledChange?: (enabled: boolean) => void;
  onIdleLockMinutesChange?: (minutes: number) => void;
  onAlarmClockSettingsChange?: (next: AlarmClockSettings) => void;
  hostAuthToken: string;
  onHostAuthTokenChange: (v: string) => void;
  schedulerAuthToken: string;
  onSchedulerAuthTokenChange: (v: string) => void;
  masterRecoveryKey: string;
  onMasterRecoveryKeyChange: (v: string) => void;
  hostControl: DesktopViewProps['hostControl'];
  licenseInfo: DesktopViewProps['licenseInfo'];
  deviceHwid: string;
  onOpenCommercialLicense: () => void;
  requestedTab: DesktopViewProps['requestedTab'];
  onTimerActiveChange: (active: boolean) => void;
  remoteHandlersRef?: DesktopViewProps['remoteHandlersRef'];
  CommercialLicenseModalComponent: React.LazyExoticComponent<typeof CommercialLicenseModalType>;
  commercialModalProps: CommercialProps;
  LicenseTermsModalComponent: React.LazyExoticComponent<typeof LicenseTermsModalType>;
  licenseModalProps: Omit<LicenseTermsProps, 'variant'>;
  todayTasksModalOpen: boolean;
  todayTasks: TodayTasksProp;
  onCloseTodayTasks: () => void;
  onNavigateToSchedulerFromTasks: () => void;
  lowBatteryToast: LowBatteryToastProp;
  onDismissLowBatteryToast: () => void;
}

export const DesktopShellLayout: React.FC<DesktopShellLayoutProps> = ({
  selectedFont,
  nativeRuntime,
  lockedNativeRole,
  resolvedActiveApp,
  onSwitchToWeb,
  onOpenLicense,
  battery,
  systemStatus = null,
  isPowerSavingActive,
  soundTheme,
  onSoundThemeChange,
  soundVolume,
  onSoundVolumeChange,
  hourlyChime,
  onHourlyChimeChange,
  soundFeedbackEnabled,
  onSoundFeedbackChange,
  theme,
  onThemeChange,
  lang,
  onLangChange,
  langSource,
  onResetLangAuto,
  onActiveAppChange,
  labDevices,
  onLabDevicesChange,
  selectedLabIps,
  onSelectedIpsChange,
  remoteControlLogs,
  onAppendRemoteLog,
  onClearRemoteLogs,
  networkReceive,
  onNetworkReceiveChange,
  onForceCloseChange,
  onPowerSavingChange,
  onIdleLockEnabledChange,
  onIdleLockMinutesChange,
  onAlarmClockSettingsChange,
  hostAuthToken,
  onHostAuthTokenChange,
  schedulerAuthToken,
  onSchedulerAuthTokenChange,
  masterRecoveryKey,
  onMasterRecoveryKeyChange,
  hostControl,
  licenseInfo,
  deviceHwid,
  onOpenCommercialLicense,
  requestedTab,
  onTimerActiveChange,
  remoteHandlersRef,
  CommercialLicenseModalComponent,
  commercialModalProps,
  LicenseTermsModalComponent,
  licenseModalProps,
  todayTasksModalOpen,
  todayTasks,
  onCloseTodayTasks,
  onNavigateToSchedulerFromTasks,
  lowBatteryToast,
  onDismissLowBatteryToast,
}) => {
  return (
    <div className={selectedFont}>
      <DesktopAppView
        onSwitchToWeb={onSwitchToWeb}
        onOpenLicense={onOpenLicense}
        isWebAvailable={!nativeRuntime}
        lockedRole={lockedNativeRole}
        isNativeRuntime={nativeRuntime}
        battery={battery}
        systemStatus={systemStatus}
        isPowerSavingActive={isPowerSavingActive}
        soundTheme={soundTheme}
        onSoundThemeChange={onSoundThemeChange}
        soundVolume={soundVolume}
        onSoundVolumeChange={onSoundVolumeChange}
        hourlyChime={hourlyChime}
        onHourlyChimeChange={onHourlyChimeChange}
        soundFeedbackEnabled={soundFeedbackEnabled}
        onSoundFeedbackChange={onSoundFeedbackChange}
        theme={theme}
        onThemeChange={onThemeChange}
        lang={lang}
        onLangChange={onLangChange}
        langSource={langSource}
        onResetLangAuto={onResetLangAuto}
        activeApp={resolvedActiveApp}
        onActiveAppChange={onActiveAppChange}
        labDevices={labDevices}
        onLabDevicesChange={onLabDevicesChange}
        selectedIps={selectedLabIps}
        onSelectedIpsChange={onSelectedIpsChange}
        remoteControlLogs={remoteControlLogs}
        onAppendRemoteLog={onAppendRemoteLog}
        onClearRemoteLogs={onClearRemoteLogs}
        networkReceive={networkReceive}
        onNetworkReceiveChange={onNetworkReceiveChange}
        onForceCloseChange={onForceCloseChange}
        onPowerSavingChange={onPowerSavingChange}
        onIdleLockEnabledChange={onIdleLockEnabledChange}
        onIdleLockMinutesChange={onIdleLockMinutesChange}
        onAlarmClockSettingsChange={onAlarmClockSettingsChange}
        hostAuthToken={hostAuthToken}
        onHostAuthTokenChange={onHostAuthTokenChange}
        schedulerAuthToken={schedulerAuthToken}
        onSchedulerAuthTokenChange={onSchedulerAuthTokenChange}
        masterRecoveryKey={masterRecoveryKey}
        onMasterRecoveryKeyChange={onMasterRecoveryKeyChange}
        hostControl={hostControl}
        licenseInfo={licenseInfo}
        deviceHwid={deviceHwid}
        onOpenCommercialLicense={onOpenCommercialLicense}
        requestedTab={requestedTab}
        onTimerActiveChange={onTimerActiveChange}
        remoteHandlersRef={remoteHandlersRef}
      />

      <Suspense fallback={null}>
        {commercialModalProps.isOpen && (
          <CommercialLicenseModalComponent {...commercialModalProps} />
        )}
        {licenseModalProps.isOpen && (
          <LicenseTermsModalComponent {...licenseModalProps} variant="desktop" />
        )}
      </Suspense>

      {resolvedActiveApp === 'main' && lockedNativeRole !== 'scheduler' && (
        <StartupTodayTasksModal
          isOpen={todayTasksModalOpen}
          tasks={todayTasks}
          lang={lang}
          theme={theme}
          onClose={onCloseTodayTasks}
          onNavigateToScheduler={onNavigateToSchedulerFromTasks}
        />
      )}

      <LowBatteryWarningToast
        toast={lowBatteryToast}
        lang={lang}
        onDismiss={onDismissLowBatteryToast}
      />
    </div>
  );
};
