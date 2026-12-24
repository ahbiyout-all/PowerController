import React from 'react';
import PowerSimulator from './PowerSimulator';
import type { PowerMode } from '../types';
import type { AppLang } from '../utils/i18n';

export interface WebSimulatorOverlayProps {
  show: boolean;
  mode: PowerMode;
  lang: AppLang;
  forceClose: boolean;
  totalSeconds: number;
  onCloseSimulator: () => void;
  onResetTimerIdle: () => void;
  onRestoreRemainingSeconds: (seconds: number) => void;
  addLog: (msg: string) => void;
}

export const WebSimulatorOverlay: React.FC<WebSimulatorOverlayProps> = ({
  show,
  mode,
  lang,
  forceClose,
  totalSeconds,
  onCloseSimulator,
  onResetTimerIdle,
  onRestoreRemainingSeconds,
  addLog,
}) => {
  if (!show) return null;

  return (
    <PowerSimulator
      mode={mode}
      lang={lang}
      forceClose={forceClose}
      onClose={() => {
        onCloseSimulator();
        onResetTimerIdle();
        onRestoreRemainingSeconds(totalSeconds);
        addLog(
          lang === 'en'
            ? 'Simulator safely aborted and restored to the main queue.'
            : '시뮬레이터를 안전하게 중단하고 메인 대기열로 복구했습니다.'
        );
      }}
      onRestartSimulation={() => {
        onCloseSimulator();
        onResetTimerIdle();
        addLog(
          lang === 'en'
            ? 'System power control reset. Configure a new action.'
            : '시스템 전원 제어를 리셋했습니다. 새 작동을 구성하세요.'
        );
      }}
    />
  );
};
