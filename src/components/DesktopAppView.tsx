import React from 'react';
import {
  Settings,
  Calendar,
  Clock,
  FileText,
} from 'lucide-react';
import {
  APP_VERSION,
  COPYRIGHT_OWNER,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  COMPANY_URL,
  COMPANY_NAME_KO,
  COMPANY_NAME_EN,
  HostControlBridge,
  LabDevice,
  LicenseInfo,
  SoundTheme,
  ThemeType,
} from '../types';
import { soundEngine } from '../utils/soundEngine';
import { UpdateModal } from './GitHubUpdateBanner';
import { invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole, postCppHostRpc } from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';
import { shouldShowFinalWarningOverlay } from '../utils/timerHelpers';
import { useDesktopController, DesktopWindowType } from '../hooks/useDesktopController';
import { FinalWarningOverlay } from './FinalWarningOverlay';
import { DesktopSessionLockOverlay } from './DesktopSessionLockOverlay';
import { DesktopSettingsModal } from './DesktopSettingsModal';
import { DesktopSharedScheduleWindow } from './DesktopSharedScheduleWindow';
import { DesktopDeviceControllerWindow } from './DesktopDeviceControllerWindow';
import { DesktopSchedulerTab, DesktopHistoryTab } from './DesktopSchedulerHistoryTabs';
import { DesktopSettingsTab } from './DesktopSettingsTab';
import { DesktopControlTab } from './DesktopControlTab';
import { DesktopNetworkSchedulerWindow } from './DesktopNetworkSchedulerWindow';
import { DesktopTopToolbar } from './DesktopTopToolbar';
import { TopRightAlarmClock } from './TopRightAlarmClock';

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
  onNetworkReceiveChange?: (enabled: boolean) => void;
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
}) => {
  const {
    currentLang,
    internalLangSource,
    isEn,
    L,
    currentTheme,
    setCurrentTheme,
    themeClasses,
    activeApp,
    setActiveApp,
    updateAppRole,
    isWindowMaximized,
    setIsWindowMaximized,
    activeTab,
    setActiveTab,
    powerMode,
    setPowerMode,
    runType,
    setRunType,
    inputH,
    setInputH,
    inputM,
    setInputM,
    inputS,
    setInputS,
    remainingSeconds,
    isTimerRunning,
    isTimerPaused,
    pairingState,
    autoStart,
    bootToTray,
    minimizeToTray,
    forceClose,
    alarmClockSettings,
    handleAlarmClockSettingsChange,
    networkReceive,
    setHostAuthToken,
    schedulerAuthToken,
    setSchedulerAuthToken,
    masterRecoveryKey,
    setMasterRecoveryKey,
    powerSavingToggle,
    setPowerSavingToggle,
    idleLockEnabled,
    setIdleLockEnabled,
    idleLockMinutes,
    setIdleLockMinutes,
    isDesktopLocked,
    setIsDesktopLocked,
    finalWarningDismissed,
    setFinalWarningDismissed,
    lastUserActivityRef,
    showSettingsModal,
    setShowSettingsModal,
    settingsSecretDraft,
    setSettingsSecretDraft,
    secretStatus,
    setSecretStatus,
    refreshSecretStatus,
    latestRelease,
    hasUpdate,
    isCheckingUpdates,
    showUpdateModal,
    setShowUpdateModal,
    updateBannerDismissed,
    setUpdateBannerDismissed,
    checkUpdate,
    showToast,
    showInAppToast,
    lockClockText,
    currentSoundTheme,
    currentSoundVolume,
    prevSoundVolume,
    currentHourlyChime,
    soundFeedbackEnabled,
    setSoundFeedbackEnabled,
    selectedSoundTestTrigger,
    setSelectedSoundTestTrigger,
    playSoundEffect,
    handleSelectSoundTheme,
    handleVolumeChange,
    handleToggleMuteAllDesktop,
    handleHourlyChimeToggle,
    rules,
    setRules,
    persistScheduleRules,
    logs,
    setLogs,
    effectiveEcoActive,
    labDevices,
    setLabDevices,
    selectedDeviceIPs,
    setSelectedDeviceIPs,
    remoteControlLogs,
    appendRemoteLog,
    clearRemoteLogs,
    handleDesktopLangSwitch,
    handleDesktopLangAutoReset,
    handleAutoStartChange,
    handleBootToTrayChange,
    handleMinimizeToTrayChange,
    handleForceCloseChange,
    handleNetworkReceiveToggle,
    formatDigitalTime,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    resetTimer,
    handleApprovePairing,
    handleDeclinePairing,
    handleDisconnectPairing,
    addPresetTime,
    applyPresetSeconds,
  } = useDesktopController({
    lockedRole,
    propLang,
    onLangChange,
    propLangSource,
    onResetLangAuto,
    battery,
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
    propHostAuthToken,
    onHostAuthTokenChange,
    propSchedulerAuthToken,
    onSchedulerAuthTokenChange,
    propMasterRecoveryKey,
    onMasterRecoveryKeyChange,
    hostControl,
    requestedTab,
    onTimerActiveChange,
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
  } = themeClasses;

  return (
    <div className={`min-h-screen ${desktopBg} flex flex-col font-sans select-none antialiased`}>
      <DesktopTopToolbar
        L={L}
        isEn={isEn}
        isLight={isLight}
        currentLang={currentLang}
        internalLangSource={internalLangSource}
        onLangSwitch={handleDesktopLangSwitch}
        lockedRole={lockedRole}
        activeApp={activeApp}
        onSelectApp={setActiveApp}
        isNativeRuntime={isNativeRuntime}
        isWebAvailable={isWebAvailable}
        onSwitchToWeb={onSwitchToWeb}
        labDevices={labDevices}
        battery={battery}
        effectiveEcoActive={effectiveEcoActive}
        currentSoundVolume={currentSoundVolume}
        prevSoundVolume={prevSoundVolume}
        onToggleMuteAll={handleToggleMuteAllDesktop}
        onOpenSettingsModal={() => setShowSettingsModal(true)}
        hasUpdate={hasUpdate}
        updateBannerDismissed={updateBannerDismissed}
        onDismissUpdateBanner={() => setUpdateBannerDismissed(true)}
        latestRelease={latestRelease}
        isCheckingUpdates={isCheckingUpdates}
        onCheckUpdate={checkUpdate}
        onOpenUpdateModal={() => setShowUpdateModal(true)}
        licenseInfo={licenseInfo}
        onOpenCommercialLicense={onOpenCommercialLicense}
        onOpenLicense={onOpenLicense}
        playSoundEffect={playSoundEffect}
        titleBarBg={titleBarBg}
        panelBg={panelBg}
        headerChipBg={headerChipBg}
        subtleBtnBg={subtleBtnBg}
        primaryText={primaryText}
        secondaryText={secondaryText}
      />

      {/* Main Desktop Workspace Area */}
      <main className={`flex-1 ${activeApp === 'main' ? 'p-3 sm:p-4' : 'p-3 sm:p-5'} flex flex-col items-center justify-start overflow-y-auto transition-opacity duration-300 ${desktopBg} ${effectiveEcoActive ? 'opacity-90' : 'opacity-100'}`}>
        {/* ========================================================================= */}
        {/* WINDOW 1: PowerController.exe (Clean End-User Desktop Utility Window)     */}
        {/* ========================================================================= */}
        {activeApp === 'main' && (
          <div
            className={`w-full max-w-[780px] rounded-lg overflow-hidden flex flex-col border ${windowBg} ${
              isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
            }`}
            style={{ fontFamily: "'Plus Jakarta Sans', 'Noto Sans KR', 'Malgun Gothic', 'Segoe UI', sans-serif" }}
          >
            {/* Top Utility Tab Navigation Strip */}
            <div className={`flex items-center justify-between gap-2 border-b px-4 pt-2 ${titleBarBg}`}>
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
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
                    onChangeSettings={handleAlarmClockSettingsChange}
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

            {/* In-app Toast Notification */}
            {showToast && (
              <div className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
                {showToast}
              </div>
            )}

            {/* Utility Window Body */}
            <div className="p-4 space-y-3.5 text-xs">
              {activeTab === 'control' && (
                <DesktopControlTab
                  isLight={isLight}
                  L={L}
                  runType={runType}
                  setRunType={setRunType}
                  powerMode={powerMode}
                  setPowerMode={setPowerMode}
                  inputH={inputH}
                  setInputH={setInputH}
                  inputM={inputM}
                  setInputM={setInputM}
                  inputS={inputS}
                  setInputS={setInputS}
                  remainingSeconds={remainingSeconds}
                  isTimerRunning={isTimerRunning}
                  isTimerPaused={isTimerPaused}
                  formatDigitalTime={formatDigitalTime}
                  startTimer={startTimer}
                  pauseTimer={pauseTimer}
                  resumeTimer={resumeTimer}
                  stopTimer={stopTimer}
                  resetTimer={resetTimer}
                  addPresetTime={addPresetTime}
                  applyPresetSeconds={applyPresetSeconds}
                  autoStart={autoStart}
                  onAutoStartChange={handleAutoStartChange}
                  bootToTray={bootToTray}
                  onBootToTrayChange={handleBootToTrayChange}
                  minimizeToTray={minimizeToTray}
                  onMinimizeToTrayChange={handleMinimizeToTrayChange}
                  forceClose={forceClose}
                  onForceCloseChange={handleForceCloseChange}
                  playSoundEffect={playSoundEffect}
                  showInAppToast={showInAppToast}
                  panelBg={panelBg}
                  cardBg={cardBg}
                  inputFieldBg={inputFieldBg}
                  subtleBtnBg={subtleBtnBg}
                  subtleDivider={subtleDivider}
                  primaryText={primaryText}
                  secondaryText={secondaryText}
                />
              )}

              {activeTab === 'scheduler' && (
                <DesktopSchedulerTab
                  isLight={isLight}
                  isEn={isEn}
                  L={L}
                  rules={rules}
                  setRules={setRules}
                  persistScheduleRules={persistScheduleRules}
                  forceClose={forceClose}
                  setLogs={setLogs}
                  playSoundEffect={playSoundEffect}
                  showInAppToast={showInAppToast}
                  panelBg={panelBg}
                  cardBg={cardBg}
                  inputFieldBg={inputFieldBg}
                  primaryText={primaryText}
                  secondaryText={secondaryText}
                />
              )}

              {activeTab === 'history' && (
                <DesktopHistoryTab
                  isLight={isLight}
                  isEn={isEn}
                  L={L}
                  logs={logs}
                  setLogs={setLogs}
                  showInAppToast={showInAppToast}
                  panelBg={panelBg}
                  primaryText={primaryText}
                  subtleDivider={subtleDivider}
                />
              )}

              {activeTab === 'settings' && (
                <DesktopSettingsTab
                  isLight={isLight}
                  isEn={isEn}
                  L={L}
                  currentLang={currentLang}
                  internalLangSource={internalLangSource}
                  handleDesktopLangSwitch={handleDesktopLangSwitch}
                  handleDesktopLangAutoReset={handleDesktopLangAutoReset}
                  currentTheme={currentTheme}
                  setCurrentTheme={setCurrentTheme}
                  onThemeChange={onThemeChange}
                  powerSavingToggle={powerSavingToggle}
                  setPowerSavingToggle={setPowerSavingToggle}
                  idleLockEnabled={idleLockEnabled}
                  setIdleLockEnabled={setIdleLockEnabled}
                  idleLockMinutes={idleLockMinutes}
                  setIdleLockMinutes={setIdleLockMinutes}
                  onOpenUpdateModal={() => setShowUpdateModal(true)}
                  currentSoundVolume={currentSoundVolume}
                  handleVolumeChange={handleVolumeChange}
                  currentSoundTheme={currentSoundTheme}
                  handleSelectSoundTheme={handleSelectSoundTheme}
                  selectedSoundTestTrigger={selectedSoundTestTrigger}
                  setSelectedSoundTestTrigger={setSelectedSoundTestTrigger}
                  playSoundEffect={playSoundEffect}
                  currentHourlyChime={currentHourlyChime}
                  handleHourlyChimeToggle={handleHourlyChimeToggle}
                  soundFeedbackEnabled={soundFeedbackEnabled}
                  setSoundFeedbackEnabled={setSoundFeedbackEnabled}
                  onSoundFeedbackChange={onSoundFeedbackChange}
                  pairingState={pairingState}
                  handleApprovePairing={handleApprovePairing}
                  handleDeclinePairing={handleDeclinePairing}
                  handleDisconnectPairing={handleDisconnectPairing}
                  networkReceive={networkReceive}
                  handleNetworkReceiveToggle={handleNetworkReceiveToggle}
                  alarmClockSettings={alarmClockSettings}
                  onAlarmClockSettingsChange={handleAlarmClockSettingsChange}
                  showInAppToast={showInAppToast}
                  panelBg={panelBg}
                  cardBg={cardBg}
                  inputFieldBg={inputFieldBg}
                  primaryText={primaryText}
                  secondaryText={secondaryText}
                  subtleBtnBg={subtleBtnBg}
                  subtleDivider={subtleDivider}
                />
              )}

              {/* Minimal Utility Footer */}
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
        )}

        {/* ========================================================================= */}
        {/* WINDOW 2: PowerNetworkScheduler.exe (50-PC Lab Fleet Control Tower)       */}
        {/* ========================================================================= */}
        {activeApp === 'network' && (
          <DesktopNetworkSchedulerWindow
            isLight={isLight}
            isEn={isEn}
            L={L}
            lockedRole={lockedRole}
            isWindowMaximized={isWindowMaximized}
            onToggleMaximize={() => {
              setIsWindowMaximized(prev => !prev);
              if (isCppWebView2Runtime()) postCppHostRpc('window_action', { action: 'maximize' });
            }}
            onClose={() => setActiveApp('main')}
            showToast={showToast}
            currentLang={currentLang}
            currentTheme={currentTheme}
            labDevices={labDevices}
            onDevicesChange={setLabDevices}
            selectedDeviceIPs={selectedDeviceIPs}
            onSelectedIpsChange={setSelectedDeviceIPs}
            remoteControlLogs={remoteControlLogs}
            onAppendConsoleLog={appendRemoteLog}
            onClearConsoleLogs={clearRemoteLogs}
            schedulerAuthToken={schedulerAuthToken}
            onSchedulerAuthTokenChange={setSchedulerAuthToken}
            masterRecoveryKey={masterRecoveryKey}
            onMasterRecoveryKeyChange={setMasterRecoveryKey}
            licenseInfo={licenseInfo}
            deviceHwid={deviceHwid}
            onOpenCommercialLicense={onOpenCommercialLicense}
            onOpenDeviceController={lockedRole ? undefined : () => setActiveApp('devices')}
            onOpenMainController={lockedRole ? undefined : () => setActiveApp('main')}
            onOpenLicense={onOpenLicense}
            networkReceive={networkReceive}
            secretStatus={secretStatus}
            onSecretStatusChange={setSecretStatus}
            onRefreshSecretStatus={refreshSecretStatus}
            onHostAuthTokenSaved={setHostAuthToken}
            showInAppToast={showInAppToast}
            playSoundEffect={playSoundEffect}
            windowBg={windowBg}
            titleBarBg={titleBarBg}
            cardBg={cardBg}
            inputFieldBg={inputFieldBg}
            primaryText={primaryText}
            secondaryText={secondaryText}
            subtleBtnBg={subtleBtnBg}
            subtleDivider={subtleDivider}
          />
        )}

        {/* ========================================================================= */}
        {/* WINDOW 3: ApplySharedSchedules.exe (One-Click Offline Schedule Injector)   */}
        {/* ========================================================================= */}
        {activeApp === 'injector' && (
          <DesktopSharedScheduleWindow
            isLight={isLight}
            isEn={isEn}
            L={L}
            isWindowMaximized={isWindowMaximized}
            setIsWindowMaximized={setIsWindowMaximized}
            onClose={() => setActiveApp('main')}
            showToast={showToast}
            rules={rules}
            setRules={setRules}
            persistScheduleRules={persistScheduleRules}
            setLogs={setLogs}
            setLabDevices={setLabDevices}
            playSoundEffect={playSoundEffect}
            showInAppToast={showInAppToast}
            windowBg={windowBg}
            titleBarBg={titleBarBg}
            panelBg={panelBg}
            cardBg={cardBg}
            primaryText={primaryText}
            secondaryText={secondaryText}
            subtleBtnBg={subtleBtnBg}
          />
        )}

        {/* ========================================================================= */}
        {/* WINDOW 4: DeviceController.exe (Dedicated Individual Device Control Panel) */}
        {/* ========================================================================= */}
        {activeApp === 'devices' && (
          <DesktopDeviceControllerWindow
            isLight={isLight}
            isEn={isEn}
            L={L}
            isWindowMaximized={isWindowMaximized}
            setIsWindowMaximized={setIsWindowMaximized}
            onSwitchApp={(target) => setActiveApp(target)}
            showToast={showToast}
            labDevices={labDevices}
            setLabDevices={setLabDevices}
            networkReceive={networkReceive}
            secretStatus={secretStatus}
            schedulerAuthToken={schedulerAuthToken}
            remoteControlLogs={remoteControlLogs}
            appendRemoteLog={appendRemoteLog}
            clearRemoteLogs={clearRemoteLogs}
            playSoundEffect={playSoundEffect}
            showInAppToast={showInAppToast}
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
        )}
      </main>

      {/* Settings Modal (Used when invoked outside PowerController Main Window) */}
      <DesktopSettingsModal
        open={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        onOpenUpdateModal={() => {
          setShowSettingsModal(false);
          setShowUpdateModal(true);
        }}
        currentLang={currentLang}
        isEn={isEn}
        internalLangSource={internalLangSource}
        onLangSwitch={handleDesktopLangSwitch}
        onLangAutoReset={handleDesktopLangAutoReset}
        currentTheme={currentTheme}
        onThemeSelect={(newTh) => {
          setCurrentTheme(newTh);
          localStorage.setItem('power_theme', newTh);
          onThemeChange?.(newTh);
          showInAppToast(L(`테마가 [${newTh}]로 변경되었습니다.`, `Theme changed to [${newTh}].`));
        }}
        isLight={isLight}
        windowBg={windowBg}
        titleBarBg={titleBarBg}
        panelBg={panelBg}
        cardBg={cardBg}
        primaryText={primaryText}
        secondaryText={secondaryText}
        inputFieldBg={inputFieldBg}
        subtleBtnBg={subtleBtnBg}
        subtleDivider={subtleDivider}
        autoStart={autoStart}
        onAutoStartChange={handleAutoStartChange}
        bootToTray={bootToTray}
        onBootToTrayChange={handleBootToTrayChange}
        minimizeToTray={minimizeToTray}
        onMinimizeToTrayChange={handleMinimizeToTrayChange}
        forceClose={forceClose}
        onForceCloseChange={handleForceCloseChange}
        alarmClockSettings={alarmClockSettings}
        onAlarmClockSettingsChange={handleAlarmClockSettingsChange}
        networkReceive={networkReceive}
        onNetworkReceiveToggle={handleNetworkReceiveToggle}
        secretStatus={secretStatus}
        settingsSecretDraft={settingsSecretDraft}
        onSettingsSecretDraftChange={setSettingsSecretDraft}
        onHostAuthTokenSaved={setHostAuthToken}
        onRefreshSecretStatus={refreshSecretStatus}
        currentSoundTheme={currentSoundTheme}
        onSelectSoundTheme={handleSelectSoundTheme}
        currentSoundVolume={currentSoundVolume}
        onVolumeChange={handleVolumeChange}
        currentHourlyChime={currentHourlyChime}
        onHourlyChimeToggle={handleHourlyChimeToggle}
        soundFeedbackEnabled={soundFeedbackEnabled}
        onSoundFeedbackToggle={(enabled) => {
          setSoundFeedbackEnabled(enabled);
          onSoundFeedbackChange?.(enabled);
          try {
            localStorage.setItem('power_sound_feedback', enabled ? 'true' : 'false');
          } catch {}
          if (enabled) playSoundEffect('buttonClick');
        }}
        selectedSoundTestTrigger={selectedSoundTestTrigger}
        onSelectedSoundTestTriggerChange={setSelectedSoundTestTrigger}
        playSoundEffect={playSoundEffect}
        powerSavingToggle={powerSavingToggle}
        onPowerSavingToggle={(enabled) => {
          setPowerSavingToggle(enabled);
          try {
            localStorage.setItem('power_saving_mode', enabled ? 'true' : 'false');
          } catch {}
          showInAppToast(
            enabled
              ? L('스마트 절전 모드가 활성화되었습니다.', 'Smart Eco Mode enabled.')
              : L('스마트 절전 모드가 비활성화되었습니다.', 'Smart Eco Mode disabled.')
          );
        }}
        idleLockEnabled={idleLockEnabled}
        onIdleLockToggle={(enabled) => {
          setIdleLockEnabled(enabled);
          try {
            localStorage.setItem('power_idle_lock_enabled', enabled ? 'true' : 'false');
          } catch {}
          showInAppToast(
            enabled
              ? L('유휴 상태 자동 화면 잠금이 활성화되었습니다.', 'Idle Auto-Lock enabled.')
              : L('유휴 상태 자동 화면 잠금이 비활성화되었습니다.', 'Idle Auto-Lock disabled.')
          );
        }}
        idleLockMinutes={idleLockMinutes}
        onIdleLockMinutesChange={(m) => {
          setIdleLockMinutes(m);
          try {
            localStorage.setItem('power_idle_lock_minutes', m.toString());
          } catch {}
        }}
        showInAppToast={showInAppToast}
      />

      {/* Full-screen Desktop Session Lock Screen Overlay in Desktop View */}
      <DesktopSessionLockOverlay
        open={isDesktopLocked}
        clockText={lockClockText}
        idleLockMinutes={idleLockMinutes}
        lang={currentLang}
        variant="desktop"
        onUnlock={() => {
          setIsDesktopLocked(false);
          lastUserActivityRef.current = Date.now();
          soundEngine.play(currentSoundTheme, 'actionSuccess');
          showInAppToast(L('데스크톱 세션 잠금이 정상 해제되었습니다.', 'Desktop session unlocked successfully.'));
        }}
      />

      {/* Full-screen Final 10-Second Countdown Safety Warning Overlay */}
      <FinalWarningOverlay
        open={shouldShowFinalWarningOverlay(isTimerRunning, remainingSeconds, {
          isPaused: isTimerPaused,
          dismissed: finalWarningDismissed,
          isLocked: isDesktopLocked,
        })}
        secondsRemaining={remainingSeconds}
        powerMode={powerMode}
        lang={currentLang}
        forceClose={forceClose}
        onCancel={() => {
          stopTimer();
          if (isCppWebView2Runtime()) {
            void invokeCppHostRpc('native_power_action', { action: 'cancel', force_close: false });
          }
          showInAppToast(L('카운트다운이 안전하게 취소되었습니다.', 'Countdown cancelled safely.'));
        }}
        onPause={pauseTimer}
        onExtend={(deltaSec) => addPresetTime(deltaSec)}
        onDismiss={() => setFinalWarningDismissed(true)}
      />

      {/* Global Real-time Update Modal */}
      <UpdateModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        lang={currentLang}
        appRole={updateAppRole}
        latestRelease={latestRelease}
        onRefresh={checkUpdate}
        isChecking={isCheckingUpdates}
      />

      {/* Floating Corner Alarm Clock (when user selects floating mode or in Control Tower view) */}
      {(alarmClockSettings.displayMode === 'floating' || activeApp !== 'main') && (
        <TopRightAlarmClock
          settings={alarmClockSettings}
          onChangeSettings={handleAlarmClockSettingsChange}
          lang={currentLang}
          isLight={isLight}
          isTimerRunning={isTimerRunning}
          isTimerPaused={isTimerPaused}
          remainingSeconds={remainingSeconds}
          powerMode={powerMode}
          rules={rules}
          placement="floating"
          topOffsetClass="top-14"
        />
      )}
    </div>
  );
};

export default DesktopAppView;
