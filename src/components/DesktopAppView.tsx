import React from 'react';
import {
  HostControlBridge,
  LabDevice,
  LicenseInfo,
  SoundTheme,
  ThemeType,
} from '../types';
import type { NativeAppRole } from '../utils/cppWebViewBridge';
import type { AppLang } from '../utils/i18n';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import { useDesktopController, DesktopWindowType } from '../hooks/useDesktopController';
import type { SystemTelemetrySnapshot } from '../hooks/useSystemTelemetry';
import { DesktopTopToolbar } from './DesktopTopToolbar';
import { DesktopMainUtilityWindow } from './desktop/DesktopMainUtilityWindow';
import { DesktopSecondaryWindows } from './desktop/DesktopSecondaryWindows';
import { DesktopOverlays } from './desktop/DesktopOverlays';

export type { DesktopWindowType };

interface DesktopAppViewProps {
  onSwitchToWeb?: () => void;
  onOpenLicense?: () => void;
  isWebAvailable?: boolean;
  lockedRole?: NativeAppRole | null;
  isNativeRuntime?: boolean;
  lang?: AppLang;
  onLangChange?: (lang: AppLang) => void;
  langSource?: 'auto' | 'manual';
  onResetLangAuto?: () => void;
  battery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
  systemStatus?: SystemTelemetrySnapshot | null;
  isPowerSavingActive?: boolean;
  soundTheme?: SoundTheme;
  onSoundThemeChange?: (theme: SoundTheme) => void;
  soundVolume?: number;
  onSoundVolumeChange?: (volume: number) => void;
  hourlyChime?: boolean;
  onHourlyChimeChange?: (enabled: boolean) => void;
  soundFeedbackEnabled?: boolean;
  onSoundFeedbackChange?: (enabled: boolean) => void;
  theme?: ThemeType;
  onThemeChange?: (theme: ThemeType) => void;
  activeApp?: DesktopWindowType;
  onActiveAppChange?: (app: DesktopWindowType) => void;
  labDevices?: LabDevice[];
  onLabDevicesChange?: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  selectedIps?: string[];
  onSelectedIpsChange?: React.Dispatch<React.SetStateAction<string[]>>;
  remoteControlLogs?: string[];
  onAppendRemoteLog?: (line: string) => void;
  onClearRemoteLogs?: () => void;
  networkReceive?: boolean;
  onNetworkReceiveChange?: (enabled: boolean) => boolean | void | Promise<boolean | void>;
  onForceCloseChange?: (enabled: boolean) => void;
  onPowerSavingChange?: (enabled: boolean) => void;
  onIdleLockEnabledChange?: (enabled: boolean) => void;
  onIdleLockMinutesChange?: (minutes: number) => void;
  onAlarmClockSettingsChange?: (next: AlarmClockSettings) => void;
  hostAuthToken?: string;
  onHostAuthTokenChange?: (token: string) => void;
  schedulerAuthToken?: string;
  onSchedulerAuthTokenChange?: (token: string) => void;
  masterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (key: string) => void;
  hostControl?: HostControlBridge;
  licenseInfo?: LicenseInfo;
  deviceHwid?: string;
  onOpenCommercialLicense?: () => void;
  requestedTab?: { tab: 'control' | 'scheduler' | 'history' | 'settings'; nonce: number } | null;
  onTimerActiveChange?: (active: boolean) => void;
  remoteHandlersRef?: React.MutableRefObject<{
    lockDesktop: () => void;
    setPowerMode: (mode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm') => void;
    setTimerIdle: () => void;
  } | null>;
}

export const DesktopAppView: React.FC<DesktopAppViewProps> = ({
  onSwitchToWeb,
  onOpenLicense,
  isWebAvailable = true,
  lockedRole = null,
  isNativeRuntime = false,
  lang: propLang,
  onLangChange,
  langSource: propLangSource,
  onResetLangAuto,
  battery,
  systemStatus = null,
  isPowerSavingActive = false,
  soundTheme: propSoundTheme,
  onSoundThemeChange,
  soundVolume: propSoundVolume,
  onSoundVolumeChange,
  hourlyChime: propHourlyChime,
  onHourlyChimeChange,
  soundFeedbackEnabled: propSoundFeedbackEnabled,
  onSoundFeedbackChange,
  theme: propTheme,
  onThemeChange,
  activeApp: propActiveApp,
  onActiveAppChange,
  labDevices: propLabDevices,
  onLabDevicesChange,
  selectedIps: propSelectedIps,
  onSelectedIpsChange,
  remoteControlLogs: propRemoteControlLogs,
  onAppendRemoteLog,
  onClearRemoteLogs,
  networkReceive: propNetworkReceive,
  onNetworkReceiveChange,
  onForceCloseChange,
  onPowerSavingChange,
  onIdleLockEnabledChange,
  onIdleLockMinutesChange,
  onAlarmClockSettingsChange,
  hostAuthToken: propHostAuthToken,
  onHostAuthTokenChange,
  schedulerAuthToken: propSchedulerAuthToken,
  onSchedulerAuthTokenChange,
  masterRecoveryKey: propMasterRecoveryKey,
  onMasterRecoveryKeyChange,
  hostControl,
  licenseInfo,
  deviceHwid,
  onOpenCommercialLicense,
  requestedTab = null,
  onTimerActiveChange,
  remoteHandlersRef,
}) => {
  const c = useDesktopController({
    lockedRole,
    propLang,
    onLangChange,
    propLangSource,
    onResetLangAuto,
    battery,
    systemStatus,
    isPowerSavingActive,
    propSoundTheme,
    onSoundThemeChange,
    propSoundVolume,
    onSoundVolumeChange,
    propHourlyChime,
    onHourlyChimeChange,
    propSoundFeedbackEnabled,
    onSoundFeedbackChange,
    propTheme,
    propActiveApp,
    onActiveAppChange,
    propLabDevices,
    onLabDevicesChange,
    propSelectedIps,
    onSelectedIpsChange,
    propRemoteControlLogs,
    onAppendRemoteLog,
    onClearRemoteLogs,
    propNetworkReceive,
    onNetworkReceiveChange,
    onForceCloseChange,
    onPowerSavingChange,
    onIdleLockEnabledChange,
    onIdleLockMinutesChange,
    onAlarmClockSettingsChange,
    propHostAuthToken,
    onHostAuthTokenChange,
    propSchedulerAuthToken,
    onSchedulerAuthTokenChange,
    propMasterRecoveryKey,
    onMasterRecoveryKeyChange,
    hostControl,
    requestedTab,
    onTimerActiveChange,
    remoteHandlersRef,
  });

  const {
    isLight,
    desktopBg,
    windowBg,
    titleBarBg,
    panelBg,
    cardBg,
    primaryText,
    secondaryText,
    inputFieldBg,
    subtleBtnBg,
    headerChipBg,
    subtleDivider,
  } = c.themeClasses;

  const handleOpenUpdateModal = () => {
    c.setUpdateConfirmOnOpen(c.hasUpdate);
    c.setShowUpdateModal(true);
  };

  const handleAutoCheckUpdatesChange = (enabled: boolean) => {
    c.setAutoCheckOnStartup(enabled);
    c.showInAppToast(
      enabled
        ? c.L('자동 업데이트 확인이 활성화되었습니다.', 'Auto-update check enabled.')
        : c.L('자동 업데이트 확인이 비활성화되었습니다.', 'Auto-update check disabled.')
    );
  };

  const handleClearSkippedUpdate = () => {
    c.clearSkippedUpdateVersion();
    c.showInAppToast(c.L('건너뛴 업데이트 버전 기록을 초기화했습니다.', 'Cleared skipped update version.'));
  };

  return (
    <div className={`min-h-screen ${desktopBg} flex flex-col font-sans select-none antialiased`}>
      <DesktopTopToolbar
        L={c.L}
        isEn={c.isEn}
        isLight={isLight}
        currentLang={c.currentLang}
        internalLangSource={c.internalLangSource}
        onLangSwitch={c.handleDesktopLangSwitch}
        lockedRole={lockedRole}
        activeApp={c.activeApp}
        onSelectApp={c.setActiveApp}
        isNativeRuntime={isNativeRuntime}
        isWebAvailable={isWebAvailable}
        onSwitchToWeb={onSwitchToWeb}
        labDevices={c.labDevices}
        battery={battery}
        effectiveEcoActive={c.effectiveEcoActive}
        currentSoundVolume={c.currentSoundVolume}
        prevSoundVolume={c.prevSoundVolume}
        onToggleMuteAll={c.handleToggleMuteAllDesktop}
        onOpenSettingsModal={() => c.setShowSettingsModal(true)}
        hasUpdate={c.hasUpdate}
        updateBannerDismissed={c.updateBannerDismissed}
        onDismissUpdateBanner={() => c.setUpdateBannerDismissed(true)}
        latestRelease={c.latestRelease}
        isCheckingUpdates={c.isCheckingUpdates}
        onCheckUpdate={() => void c.checkUpdate(true)}
        onOpenUpdateModal={handleOpenUpdateModal}
        licenseInfo={licenseInfo}
        onOpenCommercialLicense={onOpenCommercialLicense}
        onOpenLicense={onOpenLicense}
        playSoundEffect={c.playSoundEffect}
        titleBarBg={titleBarBg}
        panelBg={panelBg}
        headerChipBg={headerChipBg}
        subtleBtnBg={subtleBtnBg}
        primaryText={primaryText}
        secondaryText={secondaryText}
      />

      <main
        className={`flex-1 ${c.activeApp === 'main' ? 'p-3 sm:p-4' : 'p-3 sm:p-5'} flex flex-col items-center justify-start overflow-y-auto transition-opacity duration-300 ${desktopBg} ${c.effectiveEcoActive ? 'opacity-90' : 'opacity-100'}`}
      >
        {c.activeApp === 'main' && (
          <DesktopMainUtilityWindow
            L={c.L}
            isEn={c.isEn}
            isLight={isLight}
            isWindowMaximized={c.isWindowMaximized}
            activeTab={c.activeTab}
            setActiveTab={c.setActiveTab}
            rules={c.rules}
            showToast={c.showToast}
            playSoundEffect={c.playSoundEffect}
            onOpenLicense={onOpenLicense}
            windowBg={windowBg}
            titleBarBg={titleBarBg}
            secondaryText={secondaryText}
            subtleDivider={subtleDivider}
            controlTabProps={{
              theme: c.currentTheme,
              isLight,
              L: c.L,
              runType: c.runType,
              setRunType: c.setRunType,
              powerMode: c.powerMode,
              setPowerMode: c.setPowerMode,
              inputH: c.inputH,
              setInputH: c.setInputH,
              inputM: c.inputM,
              setInputM: c.setInputM,
              inputS: c.inputS,
              setInputS: c.setInputS,
              remainingSeconds: c.remainingSeconds,
              totalSeconds: c.totalSeconds,
              isTimerRunning: c.isTimerRunning,
              isTimerPaused: c.isTimerPaused,
              formatDigitalTime: c.formatDigitalTime,
              startTimer: c.startTimer,
              pauseTimer: c.pauseTimer,
              resumeTimer: c.resumeTimer,
              stopTimer: c.stopTimer,
              resetTimer: c.resetTimer,
              addPresetTime: c.addPresetTime,
              applyPresetSeconds: c.applyPresetSeconds,
              autoStart: c.autoStart,
              onAutoStartChange: c.handleAutoStartChange,
              bootToTray: c.bootToTray,
              onBootToTrayChange: c.handleBootToTrayChange,
              minimizeToTray: c.minimizeToTray,
              onMinimizeToTrayChange: c.handleMinimizeToTrayChange,
              forceClose: c.forceClose,
              onForceCloseChange: c.handleForceCloseChange,
              playSoundEffect: c.playSoundEffect,
              showInAppToast: c.showInAppToast,
              panelBg,
              cardBg,
              inputFieldBg,
              subtleBtnBg,
              subtleDivider,
              primaryText,
              secondaryText,
              systemStatus,
              guardConfig: c.guardConfig,
              onGuardConfigChange: c.updateGuardConfig,
              guardEvaluation: c.guardEvaluation,
              deferNotice: c.deferNotice,
              onRunNow: c.overrideExecuteNow,
              onDismissDeferNotice: c.dismissDeferralBanner,
            }}
            schedulerTabProps={{
              theme: c.currentTheme,
              isLight,
              isEn: c.isEn,
              L: c.L,
              rules: c.rules,
              setRules: c.setRules,
              persistScheduleRules: c.persistScheduleRules,
              scheduleExceptions: c.scheduleExceptions,
              onScheduleExceptionsChange: c.updateScheduleExceptions,
              forceClose: c.forceClose,
              setLogs: c.setLogs,
              playSoundEffect: c.playSoundEffect,
              showInAppToast: c.showInAppToast,
              panelBg,
              cardBg,
              inputFieldBg,
              primaryText,
              secondaryText,
            }}
            historyTabProps={{
              isLight,
              isEn: c.isEn,
              L: c.L,
              logs: c.logs,
              setLogs: c.setLogs,
              showInAppToast: c.showInAppToast,
              panelBg,
              primaryText,
              subtleDivider,
            }}
            settingsTabProps={{
              isLight,
              isEn: c.isEn,
              L: c.L,
              currentLang: c.currentLang,
              internalLangSource: c.internalLangSource,
              handleDesktopLangSwitch: c.handleDesktopLangSwitch,
              handleDesktopLangAutoReset: c.handleDesktopLangAutoReset,
              currentTheme: c.currentTheme,
              setCurrentTheme: c.setCurrentTheme,
              onThemeChange,
              powerSavingToggle: c.powerSavingToggle,
              setPowerSavingToggle: c.setPowerSavingToggle,
              idleLockEnabled: c.idleLockEnabled,
              setIdleLockEnabled: c.setIdleLockEnabled,
              idleLockMinutes: c.idleLockMinutes,
              setIdleLockMinutes: c.setIdleLockMinutes,
              onOpenUpdateModal: handleOpenUpdateModal,
              autoCheckUpdates: c.autoUpdatePrefs.autoCheckOnStartup,
              onAutoCheckUpdatesChange: handleAutoCheckUpdatesChange,
              skippedUpdateVersion: c.autoUpdatePrefs.skippedVersion,
              onClearSkippedUpdate: handleClearSkippedUpdate,
              currentSoundVolume: c.currentSoundVolume,
              handleVolumeChange: c.handleVolumeChange,
              currentSoundTheme: c.currentSoundTheme,
              handleSelectSoundTheme: c.handleSelectSoundTheme,
              selectedSoundTestTrigger: c.selectedSoundTestTrigger,
              setSelectedSoundTestTrigger: c.setSelectedSoundTestTrigger,
              playSoundEffect: c.playSoundEffect,
              currentHourlyChime: c.currentHourlyChime,
              handleHourlyChimeToggle: c.handleHourlyChimeToggle,
              soundFeedbackEnabled: c.soundFeedbackEnabled,
              setSoundFeedbackEnabled: c.setSoundFeedbackEnabled,
              onSoundFeedbackChange,
              pairingState: c.pairingState,
              handleApprovePairing: c.handleApprovePairing,
              handleDeclinePairing: c.handleDeclinePairing,
              handleDisconnectPairing: c.handleDisconnectPairing,
              networkReceive: c.networkReceive,
              handleNetworkReceiveToggle: c.handleNetworkReceiveToggle,
              alarmClockSettings: c.alarmClockSettings,
              onAlarmClockSettingsChange: c.handleAlarmClockSettingsChange,
              showInAppToast: c.showInAppToast,
              panelBg,
              cardBg,
              inputFieldBg,
              primaryText,
              secondaryText,
              subtleBtnBg,
              subtleDivider,
            }}
          />
        )}

        <DesktopSecondaryWindows
          activeApp={c.activeApp}
          setActiveApp={c.setActiveApp}
          lockedRole={lockedRole}
          isLight={isLight}
          isEn={c.isEn}
          L={c.L}
          isWindowMaximized={c.isWindowMaximized}
          setIsWindowMaximized={c.setIsWindowMaximized}
          showToast={c.showToast}
          currentLang={c.currentLang}
          currentTheme={c.currentTheme}
          labDevices={c.labDevices}
          setLabDevices={c.setLabDevices}
          selectedDeviceIPs={c.selectedDeviceIPs}
          setSelectedDeviceIPs={c.setSelectedDeviceIPs}
          remoteControlLogs={c.remoteControlLogs}
          appendRemoteLog={c.appendRemoteLog}
          clearRemoteLogs={c.clearRemoteLogs}
          schedulerAuthToken={c.schedulerAuthToken}
          setSchedulerAuthToken={c.setSchedulerAuthToken}
          masterRecoveryKey={c.masterRecoveryKey}
          setMasterRecoveryKey={c.setMasterRecoveryKey}
          licenseInfo={licenseInfo}
          deviceHwid={deviceHwid}
          onOpenCommercialLicense={onOpenCommercialLicense}
          onOpenLicense={onOpenLicense}
          networkReceive={c.networkReceive}
          secretStatus={c.secretStatus}
          setSecretStatus={c.setSecretStatus}
          refreshSecretStatus={c.refreshSecretStatus}
          setHostAuthToken={c.setHostAuthToken}
          rules={c.rules}
          setRules={c.setRules}
          persistScheduleRules={c.persistScheduleRules}
          setLogs={c.setLogs}
          playSoundEffect={c.playSoundEffect}
          showInAppToast={c.showInAppToast}
          windowBg={windowBg}
          titleBarBg={titleBarBg}
          panelBg={panelBg}
          cardBg={cardBg}
          inputFieldBg={inputFieldBg}
          primaryText={primaryText}
          secondaryText={secondaryText}
          subtleBtnBg={subtleBtnBg}
          subtleDivider={subtleDivider}
        />
      </main>

      <DesktopOverlays
        L={c.L}
        isEn={c.isEn}
        isLight={isLight}
        currentLang={c.currentLang}
        internalLangSource={c.internalLangSource}
        handleDesktopLangSwitch={c.handleDesktopLangSwitch}
        handleDesktopLangAutoReset={c.handleDesktopLangAutoReset}
        currentTheme={c.currentTheme}
        setCurrentTheme={c.setCurrentTheme}
        onThemeChange={onThemeChange}
        activeApp={c.activeApp}
        updateAppRole={c.updateAppRole}
        showSettingsModal={c.showSettingsModal}
        setShowSettingsModal={c.setShowSettingsModal}
        handleOpenUpdateModal={handleOpenUpdateModal}
        autoCheckUpdates={c.autoUpdatePrefs.autoCheckOnStartup}
        handleAutoCheckUpdatesChange={handleAutoCheckUpdatesChange}
        skippedUpdateVersion={c.autoUpdatePrefs.skippedVersion}
        handleClearSkippedUpdate={handleClearSkippedUpdate}
        windowBg={windowBg}
        titleBarBg={titleBarBg}
        panelBg={panelBg}
        cardBg={cardBg}
        primaryText={primaryText}
        secondaryText={secondaryText}
        inputFieldBg={inputFieldBg}
        subtleBtnBg={subtleBtnBg}
        subtleDivider={subtleDivider}
        autoStart={c.autoStart}
        handleAutoStartChange={c.handleAutoStartChange}
        bootToTray={c.bootToTray}
        handleBootToTrayChange={c.handleBootToTrayChange}
        minimizeToTray={c.minimizeToTray}
        handleMinimizeToTrayChange={c.handleMinimizeToTrayChange}
        forceClose={c.forceClose}
        handleForceCloseChange={c.handleForceCloseChange}
        alarmClockSettings={c.alarmClockSettings}
        handleAlarmClockSettingsChange={c.handleAlarmClockSettingsChange}
        networkReceive={c.networkReceive}
        handleNetworkReceiveToggle={c.handleNetworkReceiveToggle}
        secretStatus={c.secretStatus}
        settingsSecretDraft={c.settingsSecretDraft}
        setSettingsSecretDraft={c.setSettingsSecretDraft}
        masterRecoveryKey={c.masterRecoveryKey}
        setMasterRecoveryKey={c.setMasterRecoveryKey}
        setHostAuthToken={c.setHostAuthToken}
        setSchedulerAuthToken={c.setSchedulerAuthToken}
        refreshSecretStatus={c.refreshSecretStatus}
        currentSoundTheme={c.currentSoundTheme}
        handleSelectSoundTheme={c.handleSelectSoundTheme}
        currentSoundVolume={c.currentSoundVolume}
        handleVolumeChange={c.handleVolumeChange}
        currentHourlyChime={c.currentHourlyChime}
        handleHourlyChimeToggle={c.handleHourlyChimeToggle}
        soundFeedbackEnabled={c.soundFeedbackEnabled}
        setSoundFeedbackEnabled={c.setSoundFeedbackEnabled}
        onSoundFeedbackChange={onSoundFeedbackChange}
        selectedSoundTestTrigger={c.selectedSoundTestTrigger}
        setSelectedSoundTestTrigger={c.setSelectedSoundTestTrigger}
        playSoundEffect={c.playSoundEffect}
        powerSavingToggle={c.powerSavingToggle}
        setPowerSavingToggle={c.setPowerSavingToggle}
        idleLockEnabled={c.idleLockEnabled}
        setIdleLockEnabled={c.setIdleLockEnabled}
        idleLockMinutes={c.idleLockMinutes}
        setIdleLockMinutes={c.setIdleLockMinutes}
        isDesktopLocked={c.isDesktopLocked}
        setIsDesktopLocked={c.setIsDesktopLocked}
        lockClockText={c.lockClockText}
        lastUserActivityRef={c.lastUserActivityRef}
        isTimerRunning={c.isTimerRunning}
        isTimerPaused={c.isTimerPaused}
        remainingSeconds={c.remainingSeconds}
        powerMode={c.powerMode}
        finalWarningDismissed={c.finalWarningDismissed}
        setFinalWarningDismissed={c.setFinalWarningDismissed}
        stopTimer={c.stopTimer}
        pauseTimer={c.pauseTimer}
        addPresetTime={c.addPresetTime}
        showUpdateModal={c.showUpdateModal}
        setShowUpdateModal={c.setShowUpdateModal}
        updateConfirmOnOpen={c.updateConfirmOnOpen}
        setUpdateConfirmOnOpen={c.setUpdateConfirmOnOpen}
        latestRelease={c.latestRelease}
        checkUpdate={c.checkUpdate}
        isCheckingUpdates={c.isCheckingUpdates}
        checkError={c.updateCheckError}
        manifestWarning={c.updateManifestWarning}
        skipUpdateVersion={c.skipUpdateVersion}
        rules={c.rules}
        showInAppToast={c.showInAppToast}
        busyGuardReason={
          c.guardEvaluation.shouldDefer
            ? c.isEn
              ? c.guardEvaluation.reasonSummaryEn
              : c.guardEvaluation.reasonSummaryKo
            : null
        }
      />
    </div>
  );
};

export default DesktopAppView;
