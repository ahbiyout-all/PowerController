import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, ShieldAlert, Info, X } from 'lucide-react';
import type { WebNotification } from '../hooks/useWebLogsAndNotifications';

interface WebNotificationToastProps {
  notification: WebNotification | null;
  windowBgClass: string;
  textClass: string;
  subtextClass: string;
  onDismiss: () => void;
  lang?: 'ko' | 'en';
}

export const WebNotificationToast: React.FC<WebNotificationToastProps> = ({
  notification,
  windowBgClass,
  textClass,
  subtextClass,
  onDismiss,
  lang = 'ko',
}) => {
  return (
    <AnimatePresence>
      {notification && (
        <motion.div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          initial={{ opacity: 0, y: 50, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          className={`fixed bottom-6 right-6 z-[9999] max-w-sm w-full backdrop-blur border rounded-xl p-4 shadow-2xl flex items-start gap-3 transition-colors duration-300 ${windowBgClass} ${textClass}`}
        >
          <div
            className={`p-1.5 rounded-lg ${
              notification.type === 'success'
                ? 'bg-emerald-500/20 text-emerald-400'
                : notification.type === 'error'
                ? 'bg-rose-500/20 text-rose-400'
                : 'bg-blue-500/20 text-blue-400'
            }`}
          >
            {notification.type === 'success' && <Play className="w-5 h-5 fill-emerald-400/20" />}
            {notification.type === 'error' && <ShieldAlert className="w-5 h-5" />}
            {notification.type === 'info' && <Info className="w-5 h-5" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className={`text-[13.5px] font-semibold whitespace-pre-line leading-relaxed ${textClass}`}>
              {notification.message}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={lang === 'en' ? 'Dismiss notification' : '알림 닫기'}
            title={lang === 'en' ? 'Dismiss' : '닫기'}
            className={`transition-colors cursor-pointer ${subtextClass} hover:opacity-85`}
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
