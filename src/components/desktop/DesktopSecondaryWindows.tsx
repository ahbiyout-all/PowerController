import React from 'react';
import type { LabDevice, LicenseInfo, ThemeType } from '../../types';
import { isCppWebView2Runtime, type NativeAppRole, postCppHostRpc } from '../../utils/cppWebViewBridge';
import type { AppLang } from '../../utils/i18n';
import type { ScheduleRuleItem } from '../../utils/desktopHelpers';
import type { DesktopSecretStatus, DesktopSoundTrigger } from '../DesktopSettingsModal';
import { DesktopNetworkSchedulerWindow } from '../DesktopNetworkSchedulerWindow';
import { DesktopSharedScheduleWindow } from '../DesktopSharedScheduleWindow';
import { DesktopDeviceControllerWindow } from '../DesktopDeviceControllerWindow';
import type { DesktopWindowType } from '../../hooks/useDesktopController';

export interface DesktopSecondaryWindowsProps {
  activeApp: DesktopWindowType;
  setActiveApp: (next: DesktopWindowType) => void;
  lockedRole?: NativeAppRole | null;
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  isWindowMaximized: boolean;
  setIsWindowMaximized: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: string | null;
  currentLang: AppLang;
  currentTheme: ThemeType;
  labDevices: LabDevice[];
  setLabDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  selectedDeviceIPs: string[];
  setSelectedDeviceIPs: React.Dispatch<React.SetStateAction<string[]>>;
  remoteControlLogs: string[];
  appendRemoteLog: (line: string) => void;
  clearRemoteLogs: () => void;
  schedulerAuthToken: string;
  setSchedulerAuthToken: (token: string) => void;
  masterRecoveryKey: string;
  setMasterRecoveryKey: (key: string) => void;
  licenseInfo?: LicenseInfo;
  deviceHwid?: string;
  onOpenCommercialLicense?: () => void;
  onOpenLicense?: () => void;
  networkReceive: boolean;
  secretStatus: DesktopSecretStatus | null;
  setSecretStatus: React.Dispatch<React.SetStateAction<DesktopSecretStatus | null>>;
  refreshSecretStatus: () => Promise<void>;
  setHostAuthToken: (token: string) => void;
  rules: ScheduleRuleItem[];
  setRules: React.Dispatch<React.SetStateAction<ScheduleRuleItem[]>>;
  persistScheduleRules: (nextRules: ScheduleRuleItem[]) => void;
  setLogs: React.Dispatch<React.SetStateAction<string[]>>;
  playSoundEffect: (trigger: DesktopSoundTrigger) => void;
  showInAppToast: (msg: string) => void;
  windowBg: string;
  titleBarBg: string;
  panelBg: string;
  cardBg: string;
  inputFieldBg: string;
  primaryText: string;
  secondaryText: string;
  subtleBtnBg: string;
  subtleDivider: string;
}

export const DesktopSecondaryWindows: React.FC<DesktopSecondaryWindowsProps> = ({
  activeApp,
  setActiveApp,
  lockedRole = null,
  isLight,
  isEn,
  L,
  isWindowMaximized,
  setIsWindowMaximized,
  showToast,
  currentLang,
  currentTheme,
  labDevices,
  setLabDevices,
  selectedDeviceIPs,
  setSelectedDeviceIPs,
  remoteControlLogs,
  appendRemoteLog,
  clearRemoteLogs,
  schedulerAuthToken,
  setSchedulerAuthToken,
  masterRecoveryKey,
  setMasterRecoveryKey,
  licenseInfo,
  deviceHwid,
  onOpenCommercialLicense,
  onOpenLicense,
  networkReceive,
  secretStatus,
  setSecretStatus,
  refreshSecretStatus,
  setHostAuthToken,
  rules,
  setRules,
  persistScheduleRules,
  setLogs,
  playSoundEffect,
  showInAppToast,
  windowBg,
  titleBarBg,
  panelBg,
  cardBg,
  inputFieldBg,
  primaryText,
  secondaryText,
  subtleBtnBg,
  subtleDivider,
}) => (
  <>
    {/* WINDOW 2: PowerNetworkScheduler.exe (50-PC Lab Fleet Control Tower) */}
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

    {/* WINDOW 3: ApplySharedSchedules.exe (One-Click Offline Schedule Injector) */}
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

    {/* WINDOW 4: DeviceController.exe (Dedicated Individual Device Control Panel) */}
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
  </>
);
