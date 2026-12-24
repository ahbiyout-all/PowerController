import { useState, useRef, useEffect, useCallback } from 'react';
import { AppLang } from '../utils/i18n';

export type WebNotificationType = 'info' | 'error' | 'success';

export interface WebNotification {
  message: string;
  type: WebNotificationType;
}

export function useWebLogsAndNotifications(lang: AppLang) {
  const [logs, setLogs] = useState<string[]>([]);
  const [notification, setNotification] = useState<WebNotification | null>(null);
  const langRef = useRef<AppLang>(lang);
  langRef.current = lang;

  const triggerNotification = useCallback((message: string, type: WebNotificationType = 'info') => {
    setNotification({ message, type });
  }, []);

  const dismissNotification = useCallback(() => {
    setNotification(null);
  }, []);

  const addLog = useCallback((msg: string) => {
    const timestamp = new Date().toLocaleTimeString(langRef.current === 'en' ? 'en-US' : 'ko-KR', {
      hour12: false,
    });
    setLogs((prev) => [`[${timestamp}] ${msg}`, ...prev.slice(0, 49)]);
  }, []);

  // Auto-dismiss notification after 3.5 seconds
  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => {
      setNotification(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [notification]);

  const handleCleanLogs = useCallback(() => {
    setLogs([]);
    if (langRef.current === 'en') {
      addLog('Memory logs permanently cleared.');
    } else {
      addLog('메모리 보존 로그 파일을 영구 소각 완료했습니다.');
    }
  }, [addLog]);

  const handleDownloadLogs = useCallback(() => {
    if (logs.length === 0) {
      if (langRef.current === 'en') {
        addLog('No logs available for download.');
      } else {
        addLog('다운로드할 로그가 없습니다.');
      }
      return;
    }
    const logText = logs.slice().reverse().join('\r\n'); // chronological order since logs is prepended
    const blob = new Blob([logText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `system_power_logs_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (langRef.current === 'en') {
      addLog('System logs successfully downloaded as a text file (.txt).');
    } else {
      addLog('시스템 로그를 텍스트 파일(.txt)로 다운로드 완료했습니다.');
    }
  }, [logs, addLog]);

  return {
    logs,
    addLog,
    notification,
    triggerNotification,
    dismissNotification,
    handleCleanLogs,
    handleDownloadLogs,
  };
}
