import React from 'react';
import { AnimatePresence } from 'motion/react';

export interface WebWorkspaceFrameProps {
  bgClass: string;
  fontClass: string;
  alwaysOnTop: boolean;
  topBanner: React.ReactNode;
  simulatorOverlay?: React.ReactNode;
  compactStage: React.ReactNode;
  explorerWindow: React.ReactNode;
  modals: React.ReactNode;
}

export const WebWorkspaceFrame: React.FC<WebWorkspaceFrameProps> = ({
  bgClass,
  fontClass,
  alwaysOnTop,
  topBanner,
  simulatorOverlay,
  compactStage,
  explorerWindow,
  modals,
}) => {
  return (
    <div
      id="explorer-main-container"
      className={`min-h-screen p-3 md:p-6 flex flex-col items-center justify-center gap-5 transition-colors duration-300 ${bgClass} ${fontClass}`}
    >
      {topBanner}
      {simulatorOverlay}

      <AnimatePresence mode="wait" initial={false}>
        {alwaysOnTop ? compactStage : explorerWindow}
      </AnimatePresence>

      {modals}
    </div>
  );
};
