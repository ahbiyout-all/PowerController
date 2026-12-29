import { useState } from 'react';
import {
  loadAlarmClockSettings,
  saveAlarmClockSettings,
  type AlarmClockSettings,
} from '../utils/alarmClockHelpers';
import {
  invokeCppHostRpc,
  isCppWebView2Runtime,
  postCppHostRpc,
} from '../utils/cppWebViewBridge';

export interface UseDesktopHostPrefsParams {
  propNetworkReceive?: boolean;
  onNetworkReceiveChange?: (enabled: boolean) => void;
  propHostAuthToken?: string;
  onHostAuthTokenChange?: (token: string) => void;
  propSchedulerAuthToken?: string;
  onSchedulerAuthTokenChange?: (token: string) => void;
  propMasterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (key: string) => void;
  L: (ko: string, en: string) => string;
  showInAppToast: (msg: string) => void;
}

export function useDesktopHostPrefs({
  propNetworkReceive,
  onNetworkReceiveChange,
  propHostAuthToken,
  onHostAuthTokenChange,
  propSchedulerAuthToken,
  onSchedulerAuthTokenChange,
  propMasterRecoveryKey,
  onMasterRecoveryKeyChange,
  L,
  showInAppToast,
}: UseDesktopHostPrefsParams) {
  const readPreviewBool = (key: string, fallback: boolean): boolean => {
    if (isCppWebView2Runtime()) return fallback;
    try {
      const saved = localStorage.getItem(key);
      return saved !== null ? saved === 'true' : fallback;
    } catch {
      return fallback;
    }
  };
  const writePreviewBool = (key: string, val: boolean): void => {
    if (isCppWebView2Runtime()) return;
    try {
      localStorage.setItem(key, val ? 'true' : 'false');
    } catch {
      // Ignore storage quota errors
    }
  };

  const [autoStart, setAutoStart] = useState(() => readPreviewBool('power_desktop_auto_start', false));
  const [bootToTray, setBootToTray] = useState(() => readPreviewBool('power_desktop_boot_to_tray', false));
  const [minimizeToTray, setMinimizeToTray] = useState(() => readPreviewBool('power_desktop_minimize_to_tray', true));
  const [forceClose, setForceClose] = useState(() => readPreviewBool('power_force_close_enabled', true));
  const [alarmClockSettings, setAlarmClockSettings] = useState<AlarmClockSettings>(() =>
    loadAlarmClockSettings()
  );

  const [internalNetworkReceive, setInternalNetworkReceive] = useState(true);
  const networkReceive = propNetworkReceive ?? internalNetworkReceive;
  const setNetworkReceive = (enabled: boolean) => {
    setInternalNetworkReceive(enabled);
    onNetworkReceiveChange?.(enabled);
  };

  const [internalHostAuthToken, setInternalHostAuthToken] = useState<string>('');
  const hostAuthToken = propHostAuthToken ?? internalHostAuthToken;
  const setHostAuthToken = (token: string) => {
    setInternalHostAuthToken(token);
    onHostAuthTokenChange?.(token);
  };

  const [internalSchedulerAuthToken, setInternalSchedulerAuthToken] = useState<string>('');
  const schedulerAuthToken = propSchedulerAuthToken ?? internalSchedulerAuthToken;
  const setSchedulerAuthToken = (token: string) => {
    setInternalSchedulerAuthToken(token);
    onSchedulerAuthTokenChange?.(token);
  };

  const [internalMasterRecoveryKey, setInternalMasterRecoveryKey] = useState<string>('');
  const masterRecoveryKey = propMasterRecoveryKey ?? internalMasterRecoveryKey;
  const setMasterRecoveryKey = (key: string) => {
    setInternalMasterRecoveryKey(key);
    onMasterRecoveryKeyChange?.(key);
  };

  const handleAlarmClockSettingsChange = (next: AlarmClockSettings) => {
    setAlarmClockSettings(next);
    saveAlarmClockSettings(next);
  };

  const handleAutoStartChange = async (enabled: boolean) => {
    if (isCppWebView2Runtime()) {
      const resp = await invokeCppHostRpc<{ id: string; ok: boolean; enabled?: boolean }>('set_auto_start', {
        enabled,
        start_in_tray: bootToTray,
      });
      const actual = typeof resp?.enabled === 'boolean' ? resp.enabled : enabled;
      setAutoStart(actual);
      if (resp?.ok) {
        showInAppToast(
          actual
            ? L('Windows 시작 프로그램에 등록되었습니다.', 'Added to Windows startup registry.')
            : L('Windows 시작 프로그램에서 해제되었습니다.', 'Removed from Windows startup registry.')
        );
      } else {
        showInAppToast(L('시작 프로그램 레지스트리 설정에 실패했습니다.', 'Failed to update startup registry.'));
      }
    } else {
      setAutoStart(enabled);
      writePreviewBool('power_desktop_auto_start', enabled);
    }
  };

  const handleBootToTrayChange = (enabled: boolean) => {
    setBootToTray(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { boot_to_tray: enabled });
      if (autoStart) {
        postCppHostRpc('set_auto_start', { enabled: true, start_in_tray: enabled });
      }
    } else {
      writePreviewBool('power_desktop_boot_to_tray', enabled);
    }
  };

  const handleMinimizeToTrayChange = (enabled: boolean) => {
    setMinimizeToTray(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { minimize_to_tray: enabled });
    } else {
      writePreviewBool('power_desktop_minimize_to_tray', enabled);
    }
  };

  const handleForceCloseChange = (enabled: boolean) => {
    setForceClose(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { force_close: enabled });
    } else {
      writePreviewBool('power_force_close_enabled', enabled);
    }
  };

  const handleNetworkReceiveToggle = (enabled: boolean) => {
    setNetworkReceive(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_receiver_enabled', { enabled });
      postCppHostRpc('save_agent_prefs', { receiver_enabled: enabled });
    } else {
      void fetch('/api/fleet/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiverEnabled: enabled }),
      }).catch(() => undefined);
    }
  };

  return {
    autoStart,
    setAutoStart,
    bootToTray,
    setBootToTray,
    minimizeToTray,
    setMinimizeToTray,
    forceClose,
    setForceClose,
    alarmClockSettings,
    setAlarmClockSettings,
    networkReceive,
    setNetworkReceive,
    hostAuthToken,
    setHostAuthToken,
    schedulerAuthToken,
    setSchedulerAuthToken,
    masterRecoveryKey,
    setMasterRecoveryKey,
    handleAlarmClockSettingsChange,
    handleAutoStartChange,
    handleBootToTrayChange,
    handleMinimizeToTrayChange,
    handleForceCloseChange,
    handleNetworkReceiveToggle,
  };
}
