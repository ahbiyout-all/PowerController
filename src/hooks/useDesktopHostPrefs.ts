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
import { getOperatorAuthHeaders } from '../utils/operatorSession';

export interface UseDesktopHostPrefsParams {
  propNetworkReceive?: boolean;
  onNetworkReceiveChange?: (enabled: boolean) => boolean | void | Promise<boolean | void>;
  onForceCloseChange?: (enabled: boolean) => void;
  onAlarmClockSettingsChange?: (next: AlarmClockSettings) => void;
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
  onForceCloseChange,
  onAlarmClockSettingsChange,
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
    onAlarmClockSettingsChange?.(next);
  };

  const handleAutoStartChange = async (enabled: boolean, overrideBootToTray?: boolean): Promise<boolean> => {
    if (isCppWebView2Runtime()) {
      const resp = await invokeCppHostRpc<{ id: string; ok: boolean; enabled?: boolean }>('set_auto_start', {
        enabled,
        start_in_tray: overrideBootToTray ?? bootToTray,
      });
      const actual = typeof resp?.enabled === 'boolean' ? resp.enabled : enabled;
      setAutoStart(actual);
      if (resp?.ok) {
        showInAppToast(
          actual
            ? L('Windows 시작 프로그램에 등록되었습니다.', 'Added to Windows startup registry.')
            : L('Windows 시작 프로그램에서 해제되었습니다.', 'Removed from Windows startup registry.')
        );
        return true;
      } else {
        showInAppToast(L('시작 프로그램 레지스트리 설정에 실패했습니다.', 'Failed to update startup registry.'));
        return false;
      }
    } else {
      setAutoStart(enabled);
      writePreviewBool('power_desktop_auto_start', enabled);
      return true;
    }
  };

  const handleBootToTrayChange = (enabled: boolean, overrideAutoStart?: boolean) => {
    const effectiveAutoStart = overrideAutoStart ?? autoStart;
    setBootToTray(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { boot_to_tray: enabled });
      if (effectiveAutoStart) {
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
    onForceCloseChange?.(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('save_agent_prefs', { force_close: enabled });
    } else {
      writePreviewBool('power_force_close_enabled', enabled);
    }
  };

  const handleNetworkReceiveToggle = async (enabled: boolean): Promise<boolean> => {
    if (onNetworkReceiveChange) {
      setInternalNetworkReceive(enabled);
      const res = await onNetworkReceiveChange(enabled);
      if (res === false) {
        setInternalNetworkReceive(!enabled);
        showInAppToast(
          L(
            '원격 수신 설정을 변경할 수 없습니다. 관리자(admin) 로그인 여부를 확인하세요.',
            'Failed to update remote receiver setting. Verify admin sign-in.'
          )
        );
        return false;
      }
      return true;
    }

    setInternalNetworkReceive(enabled);
    if (isCppWebView2Runtime()) {
      postCppHostRpc('set_receiver_enabled', { enabled });
      postCppHostRpc('save_agent_prefs', { receiver_enabled: enabled });
      return true;
    } else {
      try {
        const res = await fetch('/api/fleet/security', {
          method: 'POST',
          headers: getOperatorAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ receiverEnabled: enabled }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
        if (!res.ok || data.ok === false) {
          setInternalNetworkReceive(!enabled);
          showInAppToast(
            data.message ||
              L(
                '원격 수신 설정을 변경하려면 관리자(admin) 운영자 로그인이 필요합니다.',
                'Admin operator sign-in is required to update remote receiver settings.'
              )
          );
          return false;
        }
        return true;
      } catch {
        setInternalNetworkReceive(!enabled);
        showInAppToast(L('원격 수신 설정 저장 중 네트워크 오류가 발생했습니다.', 'Network error updating remote receiver.'));
        return false;
      }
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
