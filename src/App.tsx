import React, { useState, useRef } from 'react';
import { ExplorerFolder, LabDevice, PowerMode } from './types';
import type { DesktopWindowType } from './components/DesktopAppView';
import { DesktopShellLayout } from './components/DesktopShellLayout';
import { WebDashboardTopBanner } from './components/WebExplorerHeader';
import { WebWorkspaceFrame } from './components/WebWorkspaceFrame';
import { WebSimulatorOverlay } from './components/WebSimulatorOverlay';
import { WebCompactWidgetStage } from './components/WebCompactWidgetStage';
import { WebExplorerWindow } from './components/WebExplorerWindow';
import { WebExplorerModals } from './components/WebExplorerModals';
import { getExplorerFolderLabel } from './utils/webPowerHelpers';
import { useSystemTelemetry } from './hooks/useSystemTelemetry';
import { useCommercialSecurity } from './hooks/useCommercialSecurity';
import { useWebSafetyMonitors } from './hooks/useWebSafetyMonitors';
import { useCompactWidgetPrefs } from './hooks/useCompactWidgetPrefs';
import { useWebRuntimeSync } from './hooks/useWebRuntimeSync';
import { useWebLogsAndNotifications, type WebNotificationType } from './hooks/useWebLogsAndNotifications';
import { useWebAppPreferences } from './hooks/useWebAppPreferences';
import { useWebSettingsDraft } from './hooks/useWebSettingsDraft';
import { useWebTimerController } from './hooks/useWebTimerController';
import { useWebScheduleRunner } from './hooks/useWebScheduleRunner';
import { detectNativeAppRole, invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole } from './utils/cppWebViewBridge';

const AdvancedScheduler = React.lazy(() => import('./components/AdvancedScheduler'));
const CompactWidget = React.lazy(() => import('./components/CompactWidget'));
const LabNetworkFleetPanel = React.lazy(() => import('./components/LabNetworkFleetPanel'));
const CommercialLicenseModal = React.lazy(() => import('./components/CommercialLicenseModal').then((m) => ({ default: m.CommercialLicenseModal })));
const LicenseTermsModal = React.lazy(() => import('./components/LicenseTermsModal').then((m) => ({ default: m.LicenseTermsModal })));
const WebSettingsModal = React.lazy(() => import('./components/WebSettingsModal').then((m) => ({ default: m.WebSettingsModal })));

export default function App() {
  const [lockedNativeRole, setLockedNativeRole] = useState<NativeAppRole | null>(() => detectNativeAppRole());
  const [viewMode, setViewMode] = useState<'desktop' | 'web'>('desktop');
  const [isLicenseOpen, setIsLicenseOpen] = useState<boolean>(false);
  const [desktopTimerActive, setDesktopTimerActive] = useState<boolean>(false);
  const [desktopTabRequest, setDesktopTabRequest] = useState<{ tab: 'control' | 'scheduler' | 'history' | 'settings'; nonce: number } | null>(null);

  // Navigation & Explorer layout properties
  const [activeFolder, setActiveFolder] = useState<ExplorerFolder>('timer');
  const [desktopActiveWindow, setDesktopActiveWindow] = useState<DesktopWindowType>(() =>
    detectNativeAppRole() === 'scheduler' ? 'network' : 'main'
  );
  const [labDevices, setLabDevices] = useState<LabDevice[]>([]);
  const [selectedLabIps, setSelectedLabIps] = useState<string[]>([]);

  // Late-bound refs to avoid circular hook dependencies between logs, prefs, security, and timer
  const addLogRef = useRef<(msg: string) => void>(() => {});
  const notifyRef = useRef<(message: string, type?: WebNotificationType) => void>(() => {});
  const lockDesktopRef = useRef<() => void>(() => {});
  const remotePowerModeRef = useRef<(mode: PowerMode) => void>(() => {});
  const remoteTimerIdleRef = useRef<() => void>(() => {});
  const desktopRemoteHandlersRef = useRef<{
    lockDesktop: () => void;
    setPowerMode: (mode: PowerMode) => void;
    setTimerIdle: () => void;
  } | null>(null);
  const powerModeLabelRef = useRef<(mode: PowerMode) => string>((m) => m);
  const isDesktopShellActive = viewMode === 'desktop' || lockedNativeRole !== null;

  const stableAddLog = (msg: string) => addLogRef.current(msg);
  const stableNotify = (message: string, type?: WebNotificationType) => notifyRef.current(message, type);

  const prefs = useWebAppPreferences({
    lockedNativeRole,
    addLog: stableAddLog,
    triggerNotification: stableNotify,
  });

  const {
    logs,
    addLog,
    notification,
    triggerNotification,
    dismissNotification,
    handleCleanLogs,
    handleDownloadLogs,
  } = useWebLogsAndNotifications(prefs.lang);
  addLogRef.current = addLog;
  notifyRef.current = triggerNotification;

  const widgetPrefs = useCompactWidgetPrefs({
    lang: prefs.lang,
    addLog,
  });

  const security = useCommercialSecurity({
    lang: prefs.lang,
    initialLang: prefs.initialLang,
    soundEnabled: prefs.soundEnabled,
    soundTheme: prefs.soundTheme,
    addLog,
    triggerNotification,
    getPowerModeLabel: (mode) => powerModeLabelRef.current(mode),
    onRemoteLockDesktop: () => lockDesktopRef.current(),
    onRemotePowerMode: (mode) => remotePowerModeRef.current(mode),
    onRemoteTimerIdle: () => remoteTimerIdleRef.current(),
    onHostRoleDetected: (role) => {
      setLockedNativeRole(role);
      setDesktopActiveWindow(role === 'scheduler' ? 'network' : 'main');
    },
  });

  const getFolderLabel = (f: ExplorerFolder) => getExplorerFolderLabel(f, prefs.lang);

  const navigateToFolder = (folder: ExplorerFolder) => {
    if (folder === activeFolder) return;
    setActiveFolder(folder);
    if (prefs.lang === 'en') {
      addLog(`Path changed: [My PC > Power Controller > ${getFolderLabel(folder)}]`);
    } else {
      addLog(`경로 이동: [내 PC > 전원제어기 > ${getFolderLabel(folder)}]`);
    }
  };

  // Real-time System Telemetry from C++20 Win32 host or Backend API
  const systemStatus = useSystemTelemetry(3000);

  const timer = useWebTimerController({
    lang: prefs.lang,
    soundEnabled: prefs.soundEnabled,
    soundTheme: prefs.soundTheme,
    warningTimes: prefs.warningTimes,
    graceSeconds: prefs.graceSeconds,
    forceCloseEnabled: prefs.forceCloseEnabled,
    alwaysOnTop: prefs.alwaysOnTop,
    systemStatus,
    addLog,
    triggerNotification,
    navigateToFolder,
    playWarningTick: prefs.playWarningTick,
    playAlertChime: prefs.playAlertChime,
    playChime: prefs.playChime,
    playTimerAlarmSound: prefs.playTimerAlarmSound,
  });
  remotePowerModeRef.current = (mode) => {
    if (isDesktopShellActive && desktopRemoteHandlersRef.current) {
      desktopRemoteHandlersRef.current.setPowerMode(mode);
    } else {
      timer.setPowerMode(mode);
    }
  };
  remoteTimerIdleRef.current = () => {
    if (isDesktopShellActive && desktopRemoteHandlersRef.current) {
      desktopRemoteHandlersRef.current.setTimerIdle();
    } else {
      timer.setTimerState('idle');
    }
  };
  powerModeLabelRef.current = timer.getPowerModeKorean;

  const safety = useWebSafetyMonitors({
    lang: prefs.lang,
    soundEnabled: prefs.soundEnabled,
    soundTheme: prefs.soundTheme,
    hourlyChime: prefs.hourlyChime,
    startupTasksAlert: prefs.startupTasksAlert,
    lowBatteryAlert: prefs.lowBatteryAlert,
    idleLockEnabled: prefs.idleLockEnabled,
    idleLockMinutes: prefs.idleLockMinutes,
    timerState: timer.timerState,
    desktopTimerActive,
    isDesktopShellActive,
    systemStatus,
    addLog,
    triggerNotification,
  });
  lockDesktopRef.current = () => {
    if (isDesktopShellActive && desktopRemoteHandlersRef.current) return desktopRemoteHandlersRef.current.lockDesktop();
    if (isCppWebView2Runtime()) return void invokeCppHostRpc('lock_workstation');
    const msg = prefs.lang === 'en' ? 'Browser preview cannot lock the Windows OS session (Win+L).' : '웹 미리보기에서는 실제 Windows 세션 잠금(Win+L)을 실행할 수 없습니다.';
    addLog(`[Remote Lock] ${msg}`);
    triggerNotification(msg, 'info');
  };

  useWebScheduleRunner({ enabled: !isDesktopShellActive, lang: prefs.lang, onTriggerRule: timer.handleTriggerRule, addLog });

  const settingsDraft = useWebSettingsDraft({
    lang: prefs.lang, langSource: prefs.langSource, onLangChange: prefs.handleLangChange, onResetLangAuto: prefs.handleResetLangAuto,
    addLog,
    triggerNotification,
    theme: prefs.theme,
    setTheme: prefs.setTheme,
    soundTheme: prefs.soundTheme,
    setSoundTheme: prefs.setSoundTheme,
    soundVolume: prefs.soundVolume,
    setSoundVolume: prefs.setSoundVolume,
    soundFeedbackEnabled: prefs.soundFeedbackEnabled,
    setSoundFeedbackEnabled: prefs.setSoundFeedbackEnabled,
    showCurrentTimeCompact: widgetPrefs.showCurrentTimeCompact,
    setShowCurrentTimeCompact: widgetPrefs.setShowCurrentTimeCompact,
    widgetOpacity: widgetPrefs.widgetOpacity,
    setWidgetOpacity: widgetPrefs.setWidgetOpacity,
    mainOpacity: widgetPrefs.mainOpacity,
    setMainOpacity: widgetPrefs.setMainOpacity,
    selectedFont: widgetPrefs.selectedFont,
    setSelectedFont: widgetPrefs.setSelectedFont,
    graceSeconds: prefs.graceSeconds,
    setGraceSeconds: prefs.setGraceSeconds,
    hourlyChime: prefs.hourlyChime,
    setHourlyChime: prefs.setHourlyChime,
    startupTasksAlert: prefs.startupTasksAlert,
    setStartupTasksAlert: prefs.setStartupTasksAlert,
    lowBatteryAlert: prefs.lowBatteryAlert,
    setLowBatteryAlert: prefs.setLowBatteryAlert,
    powerSavingMode: prefs.powerSavingMode,
    setPowerSavingMode: prefs.setPowerSavingMode,
    widgetDesign: widgetPrefs.widgetDesign,
    setWidgetDesign: widgetPrefs.setWidgetDesign,
    widgetWidth: widgetPrefs.widgetWidth,
    setWidgetWidth: widgetPrefs.setWidgetWidth,
    clockFontSize: widgetPrefs.clockFontSize,
    setClockFontSize: widgetPrefs.setClockFontSize,
    timerFontSize: widgetPrefs.timerFontSize,
    setTimerFontSize: widgetPrefs.setTimerFontSize,
    forceCloseEnabled: prefs.forceCloseEnabled,
    setForceCloseEnabled: prefs.setForceCloseEnabled,
    idleLockEnabled: prefs.idleLockEnabled,
    setIdleLockEnabled: prefs.setIdleLockEnabled,
    idleLockMinutes: prefs.idleLockMinutes,
    setIdleLockMinutes: prefs.setIdleLockMinutes,
    networkReceiveEnabled: security.networkReceiveEnabled,
    handleNetworkReceiveChange: security.handleNetworkReceiveChange,
    hostAuthToken: security.hostAuthToken,
    handleApplySiteSecret: security.handleApplySiteSecret,
    alarmClockSettings: prefs.alarmClockSettings,
    onAlarmClockSettingsChange: prefs.handleAlarmClockSettingsChange,
  });

  useWebRuntimeSync({
    viewMode,
    lockedNativeRole,
    timerState: timer.timerState,
    secondsRemaining: timer.secondsRemaining,
    powerMode: timer.powerMode,
    setLabDevices,
    lang: prefs.lang,
    isLight: prefs.isLight,
    alarmClockSettings: prefs.alarmClockSettings,
    onAlarmClockSettingsChange: prefs.handleAlarmClockSettingsChange,
    applyRestoredPreferences: prefs.applyRestoredPreferences,
    setWidgetDesign: widgetPrefs.setWidgetDesign,
    setWidgetWidth: widgetPrefs.setWidgetWidth,
    setClockFontSize: widgetPrefs.setClockFontSize,
    setTimerFontSize: widgetPrefs.setTimerFontSize,
    setWidgetOpacity: widgetPrefs.setWidgetOpacity,
    setMainOpacity: widgetPrefs.setMainOpacity,
    setShowCurrentTimeCompact: widgetPrefs.setShowCurrentTimeCompact,
    setSelectedFont: widgetPrefs.setSelectedFont,
    syncDraftWithBackup: settingsDraft.syncDraftWithBackup,
    addLog,
  });

  const explorerItemsCount = 7;
  const isPowerSavingActive =
    prefs.powerSavingMode && (systemStatus?.battery ? systemStatus.battery.level <= 20 : false);
  const nativeRuntime = isCppWebView2Runtime();

  const commercialModalProps = {
    isOpen: security.isCommercialLicenseOpen,
    onClose: () => security.setIsCommercialLicenseOpen(false),
    lang: prefs.lang,
    theme: prefs.theme,
    deviceHwid: security.deviceHwid,
    licenseInfo: security.licenseInfo,
    siteSecret: security.hostAuthToken,
    replayStats: security.replayStats,
    securityEvents: security.securityAuditEvents,
    onActivateLicense: security.handleActivateCommercialLicense,
    onResetToTrial: security.handleResetToTrialLicense,
    onSiteSecretChange: security.handleApplySiteSecret,
    onRecordAuditEvent: security.recordSecurityAuditEvent,
    masterKeyRequired: security.masterKeyRequired, masterRecoveryKey: security.masterRecoveryKey, onMasterRecoveryKeyChange: security.setMasterRecoveryKey,
    runtimeModeLabel: nativeRuntime
      ? 'C++20 Win32 + Microsoft Edge WebView2 Native Bridge'
      : 'Web Browser / C++20 Hybrid Protocol Engine',
  };

  const licenseModalProps = {
    isOpen: isLicenseOpen,
    onClose: () => setIsLicenseOpen(false),
    lang: prefs.licenseModalLang,
    onChangeLang: prefs.setLicenseModalLang,
  };

  // Option A: Windows Desktop Native App View (Dedicated PowerController.exe or PowerNetworkScheduler.exe)
  if (isDesktopShellActive) {
    const resolvedActiveApp: DesktopWindowType =
      lockedNativeRole === 'scheduler'
        ? 'network'
        : lockedNativeRole === 'client'
        ? 'main'
        : desktopActiveWindow;

    return (
      <DesktopShellLayout
        selectedFont={widgetPrefs.selectedFont}
        nativeRuntime={nativeRuntime}
        lockedNativeRole={lockedNativeRole}
        resolvedActiveApp={resolvedActiveApp}
        onSwitchToWeb={() => { if (!nativeRuntime) setViewMode('web'); }}
        onOpenLicense={() => { prefs.setLicenseModalLang(prefs.lang); setIsLicenseOpen(true); }}
        battery={systemStatus?.battery}
        systemStatus={systemStatus}
        isPowerSavingActive={isPowerSavingActive}
        soundTheme={prefs.soundTheme}
        onSoundThemeChange={prefs.setSoundTheme}
        soundVolume={prefs.soundVolume}
        onSoundVolumeChange={prefs.setSoundVolume}
        hourlyChime={prefs.hourlyChime}
        onHourlyChimeChange={prefs.setHourlyChime}
        soundFeedbackEnabled={prefs.soundFeedbackEnabled}
        onSoundFeedbackChange={prefs.setSoundFeedbackEnabled}
        theme={prefs.theme}
        onThemeChange={prefs.handleThemeChange}
        lang={prefs.lang}
        onLangChange={prefs.handleLangChange}
        langSource={prefs.langSource}
        onResetLangAuto={prefs.handleResetLangAuto}
        onActiveAppChange={(nextApp) => { if (!lockedNativeRole) setDesktopActiveWindow(nextApp); }}
        labDevices={labDevices}
        onLabDevicesChange={setLabDevices}
        selectedLabIps={selectedLabIps}
        onSelectedIpsChange={setSelectedLabIps}
        remoteControlLogs={security.remoteControlLogs}
        onAppendRemoteLog={security.appendRemoteControlLog}
        onClearRemoteLogs={security.clearRemoteControlLogs}
        networkReceive={security.networkReceiveEnabled}
        onNetworkReceiveChange={security.handleNetworkReceiveChange}
        onForceCloseChange={prefs.setForceCloseEnabled}
        onPowerSavingChange={prefs.setPowerSavingMode}
        onIdleLockEnabledChange={prefs.setIdleLockEnabled}
        onIdleLockMinutesChange={prefs.setIdleLockMinutes}
        onAlarmClockSettingsChange={prefs.handleAlarmClockSettingsChange}
        hostAuthToken={security.hostAuthToken}
        onHostAuthTokenChange={security.handleHostAuthTokenChange}
        schedulerAuthToken={security.schedulerAuthToken}
        onSchedulerAuthTokenChange={security.handleSchedulerAuthTokenChange}
        masterRecoveryKey={security.masterRecoveryKey}
        onMasterRecoveryKeyChange={security.setMasterRecoveryKey}
        hostControl={security.hostControlBridge}
        licenseInfo={security.licenseInfo}
        deviceHwid={security.deviceHwid}
        onOpenCommercialLicense={() => security.setIsCommercialLicenseOpen(true)}
        requestedTab={desktopTabRequest}
        onTimerActiveChange={setDesktopTimerActive}
        remoteHandlersRef={desktopRemoteHandlersRef}
        CommercialLicenseModalComponent={CommercialLicenseModal}
        commercialModalProps={commercialModalProps}
        LicenseTermsModalComponent={LicenseTermsModal}
        licenseModalProps={licenseModalProps}
        todayTasksModalOpen={safety.todayTasksModalOpen}
        todayTasks={safety.todayTasks}
        onCloseTodayTasks={() => safety.setTodayTasksModalOpen(false)}
        onNavigateToSchedulerFromTasks={() => { setDesktopTabRequest({ tab: 'scheduler', nonce: Date.now() }); safety.setTodayTasksModalOpen(false); }}
        lowBatteryToast={safety.lowBatteryToast}
        onDismissLowBatteryToast={safety.dismissLowBatteryToast}
      />
    );
  }

  return (
    <WebWorkspaceFrame
      bgClass={prefs.currentThemeConfig.bg}
      fontClass={widgetPrefs.selectedFont}
      alwaysOnTop={prefs.alwaysOnTop}
      topBanner={
        <WebDashboardTopBanner
          lang={prefs.lang}
          langSource={prefs.langSource}
          licenseInfo={security.licenseInfo}
          onLangChange={prefs.handleLangChange}
          onResetLangAuto={prefs.handleResetLangAuto}
          onOpenCommercialLicense={() => security.setIsCommercialLicenseOpen(true)}
          onSwitchToDesktop={() => setViewMode('desktop')}
        />
      }
      simulatorOverlay={
        <WebSimulatorOverlay
          show={timer.showSimulator}
          mode={timer.powerMode}
          lang={prefs.lang}
          forceClose={prefs.forceCloseEnabled}
          totalSeconds={timer.totalSeconds}
          onCloseSimulator={() => timer.setShowSimulator(false)}
          onResetTimerIdle={() => timer.setTimerState('idle')}
          onRestoreRemainingSeconds={(seconds) => timer.setSecondsRemaining(seconds)}
          addLog={addLog}
        />
      }
      compactStage={
        <WebCompactWidgetStage
          key="compact-widget-container"
          CompactWidgetComponent={CompactWidget}
          widgetProps={{
            lang: prefs.lang,
            widgetDesign: widgetPrefs.widgetDesign,
            setWidgetDesign: widgetPrefs.setWidgetDesign,
            widgetWidth: widgetPrefs.widgetWidth,
            setWidgetWidth: widgetPrefs.setWidgetWidth,
            clockFontSize: widgetPrefs.clockFontSize,
            setClockFontSize: widgetPrefs.setClockFontSize,
            timerFontSize: widgetPrefs.timerFontSize,
            setTimerFontSize: widgetPrefs.setTimerFontSize,
            widgetOpacity: widgetPrefs.widgetOpacity,
            handleWidgetOpacityChange: widgetPrefs.handleWidgetOpacityChange,
            showCurrentTimeCompact: widgetPrefs.showCurrentTimeCompact,
            handleShowCurrentTimeCompactChange: widgetPrefs.handleShowCurrentTimeCompactChange,
            selectedFont: widgetPrefs.selectedFont,
            handleFontChange: widgetPrefs.handleFontChange,
            powerMode: timer.powerMode,
            handleModeChange: timer.handleModeChange,
            timerState: timer.timerState,
            secondsRemaining: timer.secondsRemaining,
            totalSeconds: timer.totalSeconds,
            inputH: timer.inputH,
            inputM: timer.inputM,
            inputS: timer.inputS,
            setInputH: timer.setInputH,
            setInputM: timer.setInputM,
            setInputS: timer.setInputS,
            handleStartTimer: timer.handleStartTimer,
            handlePauseTimer: timer.handlePauseTimer,
            handleResumeTimer: timer.handleResumeTimer,
            handleResetTimer: timer.handleResetTimer,
            handleTimerComplete: timer.handleTimerComplete,
            handleQuickPreset: timer.handleQuickPreset,
            onExtendTimer: timer.handleExtendTimer,
            toggleAlwaysOnTop: prefs.toggleAlwaysOnTop,
            isWarningActive: timer.isWarningActive,
            currentThemeConfig: prefs.currentThemeConfig,
            formatTimeStr: timer.formatTimeStr,
            getPowerModeKorean: timer.getPowerModeKorean,
            isPowerSavingActive,
            batteryLevel: systemStatus?.battery?.level,
          }}
        />
      }
      explorerWindow={
        <WebExplorerWindow
          key="desktop-explorer-window"
          lang={prefs.lang}
          theme={prefs.theme}
          isLight={prefs.isLight}
          themeConfig={prefs.currentThemeConfig}
          mainOpacity={widgetPrefs.mainOpacity}
          lockedNativeRole={lockedNativeRole}
          nativeRuntime={nativeRuntime}
          activeFolder={activeFolder}
          setActiveFolder={setActiveFolder}
          soundVolume={prefs.soundVolume}
          prevVolume={prefs.prevVolume}
          soundEnabled={prefs.soundEnabled}
          soundTheme={prefs.soundTheme}
          soundFeedbackEnabled={prefs.soundFeedbackEnabled}
          onToggleMuteAll={prefs.handleToggleMuteAll}
          onToggleAlwaysOnTop={prefs.toggleAlwaysOnTop}
          onCycleTheme={prefs.cycleTheme}
          onLangChange={prefs.handleLangChange}
          addLog={addLog}
          triggerNotification={triggerNotification}
          timerTabProps={{
            powerMode: timer.powerMode,
            onModeChange: timer.handleModeChange,
            getPowerModeLabel: timer.getPowerModeKorean,
            runType: timer.runType,
            setRunType: timer.setRunType,
            timerState: timer.timerState,
            timerStateStatusLabels: timer.timerStateStatusLabels,
            scheduledTimePrefix: timer.scheduledTimePrefix,
            secondsRemaining: timer.secondsRemaining,
            totalSeconds: timer.totalSeconds,
            inputH: timer.inputH,
            setInputH: timer.setInputH,
            inputM: timer.inputM,
            setInputM: timer.setInputM,
            inputS: timer.inputS,
            setInputS: timer.setInputS,
            formatTimeStr: timer.formatTimeStr,
            systemStatus,
            forceCloseEnabled: prefs.forceCloseEnabled,
            onToggleForceClose: prefs.handleToggleForceClose,
            onStartTimer: timer.handleStartTimer,
            onPauseTimer: timer.handlePauseTimer,
            onResumeTimer: timer.handleResumeTimer,
            onResetTimer: timer.handleResetTimer,
            onTimerComplete: timer.handleTimerComplete,
            onQuickPreset: timer.handleQuickPreset,
            onAddPresetTime: timer.handleAddPresetTime,
            onApplyDirectPreset: timer.handleApplyDirectPreset,
            onFavoriteSelect: timer.handleFavoriteSelect,
            onOpenLicense: () => {
              prefs.setLicenseModalLang(prefs.lang);
              setIsLicenseOpen(true);
            },
            guardConfig: timer.guardConfig,
            onGuardConfigChange: timer.updateGuardConfig,
            guardEvaluation: timer.guardEvaluation,
            deferNotice: timer.deferNotice,
            onExtendMinutes: (mins) => timer.handleExtendTimer(mins * 60),
            onDismissDeferNotice: timer.dismissDeferralBanner,
          }}
          AdvancedSchedulerComponent={AdvancedScheduler}
          onTriggerRule={timer.handleTriggerRule}
          disableInternalScheduleRunner={!isDesktopShellActive}
          playWarningTick={prefs.playWarningTick}
          LabNetworkFleetPanelComponent={LabNetworkFleetPanel}
          labDevices={labDevices}
          onDevicesChange={setLabDevices}
          selectedLabIps={selectedLabIps}
          onSelectedIpsChange={setSelectedLabIps}
          remoteControlLogs={security.remoteControlLogs}
          onAppendRemoteLog={security.appendRemoteControlLog}
          onClearRemoteLogs={security.clearRemoteControlLogs}
          schedulerAuthToken={security.schedulerAuthToken}
          masterRecoveryKey={security.masterRecoveryKey}
          licenseInfo={security.licenseInfo}
          deviceHwid={security.deviceHwid}
          onOpenCommercialLicense={() => security.setIsCommercialLicenseOpen(true)}
          logs={logs}
          onDownloadLogs={handleDownloadLogs}
          onClearLogs={handleCleanLogs}
          battery={systemStatus?.battery}
          powerModeLabel={timer.getPowerModeKorean(timer.powerMode)}
          timerState={timer.timerState}
          currentTimeText={safety.currentTimeText}
          itemsReadyCount={explorerItemsCount}
          onOpenSettings={settingsDraft.handleOpenSettings}
        />
      }
      modals={
        <WebExplorerModals
          lang={prefs.lang}
          theme={prefs.theme}
          isLight={prefs.isLight}
          windowBgClass={prefs.currentThemeConfig.windowBg}
          textClass={prefs.currentThemeConfig.text}
          subtextClass={prefs.currentThemeConfig.subtext}
          todayTasksModalOpen={safety.todayTasksModalOpen}
          todayTasks={safety.todayTasks}
          onCloseTodayTasks={() => safety.setTodayTasksModalOpen(false)}
          onNavigateToSchedulerFromTasks={() => { setActiveFolder('scheduler'); safety.setTodayTasksModalOpen(false); }}
          notification={notification}
          onDismissNotification={dismissNotification}
          lowBatteryToast={safety.lowBatteryToast}
          onDismissLowBatteryToast={safety.dismissLowBatteryToast}
          CommercialLicenseModalComponent={CommercialLicenseModal}
          commercialModalProps={commercialModalProps}
          LicenseTermsModalComponent={LicenseTermsModal}
          licenseModalProps={{
            ...licenseModalProps,
            themeClasses: prefs.currentThemeConfig,
          }}
          WebSettingsModalComponent={WebSettingsModal}
          webSettingsModalProps={{
            open: settingsDraft.isSettingsOpen,
            draftSettings: settingsDraft.draftSettings,
            setDraftSettings: settingsDraft.setDraftSettings,
            onCancel: settingsDraft.handleCancelSettings,
            onConfirm: settingsDraft.handleConfirmSettings,
            lang: prefs.lang,
            langSource: prefs.langSource,
            onLangChange: prefs.handleLangChange,
            onResetLangAuto: prefs.handleResetLangAuto,
            windowBgClass: prefs.currentThemeConfig.windowBg,
            textClass: prefs.currentThemeConfig.text,
            hasUnsavedChanges: settingsDraft.hasUnsavedChanges,
            autoCheckUpdates: prefs.webAutoUpdatePrefs.autoCheckOnStartup,
            onAutoCheckUpdatesChange: prefs.handleAutoCheckUpdatesChange,
            skippedUpdateVersion: prefs.webAutoUpdatePrefs.skippedVersion,
            onClearSkippedUpdate: prefs.handleClearSkippedUpdate,
            onOpenUpdateModal: prefs.handleOpenUpdateModal,
            updateStatus: prefs.webUpdateStatus,
            masterKeyRequired: security.masterKeyRequired,
            masterRecoveryKey: security.masterRecoveryKey,
            onMasterRecoveryKeyChange: security.setMasterRecoveryKey,
          }}
          isDesktopLocked={safety.isDesktopLocked}
          currentTimeText={safety.currentTimeText}
          idleLockMinutes={prefs.idleLockMinutes}
          onUnlockDesktop={safety.unlockDesktopManually}
          timerState={timer.timerState}
          secondsRemaining={timer.secondsRemaining}
          finalWarningDismissed={timer.finalWarningDismissed}
          powerMode={timer.powerMode}
          forceCloseEnabled={prefs.forceCloseEnabled}
          onCancelFinalWarning={() => {
            timer.handleResetTimer();
            if (nativeRuntime) void invokeCppHostRpc('native_power_action', { action: 'cancel', force_close: false });
            triggerNotification(prefs.lang === 'en' ? 'Countdown cancelled safely.' : '카운트다운이 안전하게 취소되었습니다.', 'info');
          }}
          onPauseTimer={timer.handlePauseTimer}
          onExtendTimer={timer.handleExtendTimer}
          onDismissFinalWarning={() => timer.setFinalWarningDismissed(true)}
          alarmClockSettings={prefs.alarmClockSettings}
          onAlarmClockSettingsChange={prefs.handleAlarmClockSettingsChange}
          busyGuardReason={timer.guardEvaluation.shouldDefer ? (prefs.lang === 'en' ? timer.guardEvaluation.reasonSummaryEn : timer.guardEvaluation.reasonSummaryKo) : null}
        />
      }
    />
  );
}
