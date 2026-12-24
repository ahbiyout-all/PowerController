import React, { Suspense } from 'react';
import { motion } from 'motion/react';
import type { CompactWidgetProps } from './CompactWidget';

export interface WebCompactWidgetStageProps {
  CompactWidgetComponent: React.ComponentType<CompactWidgetProps>;
  widgetProps: CompactWidgetProps;
}

export const WebCompactWidgetStage: React.FC<WebCompactWidgetStageProps> = ({
  CompactWidgetComponent,
  widgetProps,
}) => {
  return (
    <motion.div
      key="compact-widget-container"
      initial={{ opacity: 0, scale: 0.88, filter: 'blur(6px)', y: -8 }}
      animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', y: 0 }}
      exit={{ opacity: 0, scale: 0.88, filter: 'blur(6px)', y: -8 }}
      transition={{ type: 'spring', stiffness: 280, damping: 24, mass: 0.85 }}
      className="flex items-center justify-center w-full"
    >
      <Suspense fallback={<div className="h-32 w-64 rounded-xl bg-black/10 animate-pulse" />}>
        <CompactWidgetComponent {...widgetProps} />
      </Suspense>
    </motion.div>
  );
};
