import React from 'react';
import type { PowerMode, PowerSchedule, SoundTheme, ThemeType } from '../../types';
import { soundEngine } from '../../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime, type NativeAppRole } from '../../utils/cppWebViewBridge';
import type { AppLang } from '../../utils/i18n';
import type { AlarmClockSettings } from '../../utils/alarmClockHelpers';
import type { ScheduleRuleItem } from '../../utils/desktopHelpers';
import { shouldShowFinalWarningOverlay } from '../../utils/timerHelpers';
import { UpdateModal, type ReleaseInfo } from '../GitHubUpdateBanner';
import {
  DesktopSettingsModal,
  type DesktopSecretStatus,
  type DesktopSoundTestTrigger,
  type DesktopSoundTrigger,
} from '../DesktopSettingsModal';
import { FinalWarningOverlay } from '../FinalWarningOverlay';
import { TopRightAlarmClock } from '../TopRightAlarmClock';
import type { DesktopWindowType } from '../../hooks/useDesktopController';

export interface DesktopOverlaysProps {
  L: (ko: string, en: string) => string;
  isEn: boolean;
  isLight: boolean;
  currentLang: AppLang;
  internalLangSource: 'auto' | 'manual';
  handleDesktopLangSwitch: (next: AppLang) => void;
  handleDesktopLangAutoReset: () => void;
  currentTheme: ThemeType;
  setCurrentTheme: (next: ThemeType) => void;
  onThemeChange?: (theme: ThemeType) => void;
  activeApp: DesktopWindowType;
  updateAppRole: NativeAppRole;
  showSettingsModal: boolean;
  setShowSettingsModal: (open: boolean) => void;
  handleOpenUpdateModal: () => void;
  autoCheckUpdates: boolean;
  handleAutoCheckUpdatesChange: (enabled: boolean) => void;
  skippedUpdateVersion: string;
  handleClearSkippedUpdate: () => void;
  windowBg: string;
  titleBarBg: string;
  panelBg: string;
  cardBg: string;
  primaryText: string;
  secondaryText: string;
  inputFieldBg: string;
  subtleBtnBg: string;
  subtleDivider: string;
  autoStart: boolean;
  handleAutoStartChange: (enabled: boolean, overrideBootToTray?: boolean) => void | Promise<boolean | void>;
  bootToTray: boolean;
  handleBootToTrayChange: (enabled: boolean, overrideAutoStart?: boolean) => void;
  minimizeToTray: boolean;
  handleMinimizeToTrayChange: (enabled: boolean) => void;
  forceClose: boolean;
  handleForceCloseChange: (enabled: boolean) => void;
  alarmClockSettings: AlarmClockSettings;
  handleAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
  networkReceive: boolean;
  handleNetworkReceiveToggle: (enabled: boolean) => boolean | void | Promise<boolean | void>;
  secretStatus: DesktopSecretStatus | null;
  settingsSecretDraft: string;
  setSettingsSecretDraft: (val: string) => void;
  masterRecoveryKey?: string;
  setMasterRecoveryKey?: (val: string) => void;
  setHostAuthToken: (token: string) => void;
  setSchedulerAuthToken?: (token: string) => void;
  refreshSecretStatus: () => Promise<void>;
  currentSoundTheme: SoundTheme;
  handleSelectSoundTheme: (theme: SoundTheme) => void;
  currentSoundVolume: number;
  handleVolumeChange: (vol: number) => void;
  currentHourlyChime: boolean;
  handleHourlyChimeToggle: (enabled: boolean) => void;
  soundFeedbackEnabled: boolean;
  setSoundFeedbackEnabled: (enabled: boolean) => void;
  onSoundFeedbackChange?: (enabled: boolean) => void;
  selectedSoundTestTrigger: DesktopSoundTestTrigger;
  setSelectedSoundTestTrigger: (trigger: DesktopSoundTestTrigger) => void;
  playSoundEffect: (trigger: DesktopSoundTrigger) => void;
  powerSavingToggle: boolean;
  setPowerSavingToggle: (enabled: boolean) => void;
  idleLockEnabled: boolean;
  setIdleLockEnabled: (enabled: boolean) => void;
  idleLockMinutes: number;
  setIdleLockMinutes: (mins: number) => void;
  isDesktopLocked: boolean;
  setIsDesktopLocked: (locked: boolean) => void;
  lockClockText: string;
  lastUserActivityRef: React.MutableRefObject<number>;
  isTimerRunning: boolean;
  isTimerPaused: boolean;
  remainingSeconds: number;
  powerMode: PowerMode;
  finalWarningDismissed: boolean;
  setFinalWarningDismissed: (dismissed: boolean) => void;
  stopTimer: () => void;
  pauseTimer: () => void;
  addPresetTime: (deltaSec: number) => void;
  showUpdateModal: boolean;
  setShowUpdateModal: (open: boolean) => void;
  updateConfirmOnOpen: boolean;
  setUpdateConfirmOnOpen: (confirm: boolean) => void;
  latestRelease: ReleaseInfo | null;
  checkUpdate: (manual?: boolean) => Promise<void>;
  isCheckingUpdates: boolean;
  checkError?: string | null;
  manifestWarning?: string | null;
  skipUpdateVersion: (tag: string) => void;
  rules: ScheduleRuleItem[];
  showInAppToast: (msg: string) => void;
  busyGuardReason?: string | null;
}

export const DesktopOverlays: React.FC<DesktopOverlaysProps> = ({
  L,
  isEn,
  isLight,
  currentLang,
  internalLangSource,
  handleDesktopLangSwitch,
  handleDesktopLangAutoReset,
  currentTheme,
  setCurrentTheme,
  onThemeChange,
  activeApp,
  updateAppRole,
  showSettingsModal,
  setShowSettingsModal,
  handleOpenUpdateModal,
  autoCheckUpdates,
  handleAutoCheckUpdatesChange,
  skippedUpdateVersion,
  handleClearSkippedUpdate,
  windowBg,
  titleBarBg,
  panelBg,
  cardBg,
  primaryText,
  secondaryText,
  inputFieldBg,
  subtleBtnBg,
  subtleDivider,
  autoStart,
  handleAutoStartChange,
  bootToTray,
  handleBootToTrayChange,
  minimizeToTray,
  handleMinimizeToTrayChange,
  forceClose,
  handleForceCloseChange,
  alarmClockSettings,
  handleAlarmClockSettingsChange,
  networkReceive,
  handleNetworkReceiveToggle,
  secretStatus,
  settingsSecretDraft,
  setSettingsSecretDraft,
  masterRecoveryKey = '',
  setMasterRecoveryKey,
  setHostAuthToken,
  setSchedulerAuthToken,
  refreshSecretStatus,
  currentSoundTheme,
  handleSelectSoundTheme,
  currentSoundVolume,
  handleVolumeChange,
  currentHourlyChime,
  handleHourlyChimeToggle,
  soundFeedbackEnabled,
  setSoundFeedbackEnabled,
  onSoundFeedbackChange,
  selectedSoundTestTrigger,
  setSelectedSoundTestTrigger,
  playSoundEffect,
  powerSavingToggle,
  setPowerSavingToggle,
  idleLockEnabled,
  setIdleLockEnabled,
  idleLockMinutes,
  setIdleLockMinutes,
  isDesktopLocked,
  setIsDesktopLocked,
  lockClockText,
  lastUserActivityRef,
  isTimerRunning,
  isTimerPaused,
  remainingSeconds,
  powerMode,
  finalWarningDismissed,
  setFinalWarningDismissed,
  stopTimer,
  pauseTimer,
  addPresetTime,
  showUpdateModal,
  setShowUpdateModal,
  updateConfirmOnOpen,
  setUpdateConfirmOnOpen,
  latestRelease,
  checkUpdate,
  isCheckingUpdates,
  checkError = null,
  manifestWarning = null,
  skipUpdateVersion,
  rules,
  showInAppToast,
  busyGuardReason = null,
}) => (
  <>
    <DesktopSettingsModal
      open={showSettingsModal}
      onClose={() => setShowSettingsModal(false)}
      onOpenUpdateModal={() => {
        setShowSettingsModal(false);
        handleOpenUpdateModal();
      }}
      autoCheckUpdates={autoCheckUpdates}
      onAutoCheckUpdatesChange={handleAutoCheckUpdatesChange}
      skippedUpdateVersion={skippedUpdateVersion}
      onClearSkippedUpdate={handleClearSkippedUpdate}
      currentLang={currentLang}
      isEn={isEn}
      internalLangSource={internalLangSource}
      onLangSwitch={handleDesktopLangSwitch}
      onLangAutoReset={handleDesktopLangAutoReset}
      currentTheme={currentTheme}
      onThemeSelect={(newTh) => {
        setCurrentTheme(newTh);
        try {
          localStorage.setItem('power_theme', newTh);
        } catch {}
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
      masterRecoveryKey={masterRecoveryKey}
      onMasterRecoveryKeyChange={setMasterRecoveryKey}
      onHostAuthTokenSaved={setHostAuthToken}
      onSchedulerAuthTokenSaved={setSchedulerAuthToken}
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
      busyGuardReason={busyGuardReason}
    />

    <UpdateModal
      isOpen={showUpdateModal}
      onClose={() => {
        setShowUpdateModal(false);
        setUpdateConfirmOnOpen(false);
      }}
      lang={currentLang}
      appRole={updateAppRole}
      latestRelease={latestRelease}
      onRefresh={() => void checkUpdate(true)}
      isChecking={isCheckingUpdates}
      checkError={checkError}
      manifestWarning={manifestWarning}
      defaultConfirming={updateConfirmOnOpen}
      onSkipVersion={(tag) => {
        skipUpdateVersion(tag);
        showInAppToast(
          L(`버전 ${tag} 자동 업데이트 알림을 건너뛰었습니다.`, `Skipped automatic prompt for ${tag}.`)
        );
      }}
      skippedVersion={skippedUpdateVersion}
    />

    {!isCppWebView2Runtime() && alarmClockSettings.enabled && (
      <TopRightAlarmClock
        settings={alarmClockSettings}
        onChangeSettings={handleAlarmClockSettingsChange}
        lang={currentLang}
        isLight={isLight}
        isTimerRunning={isTimerRunning}
        isTimerPaused={isTimerPaused}
        remainingSeconds={remainingSeconds}
        powerMode={powerMode}
        rules={rules as unknown as PowerSchedule[]}
        placement="floating"
        topOffsetClass="top-2"
      />
    )}
  </>
);
