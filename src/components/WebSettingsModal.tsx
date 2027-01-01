import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Palette, X } from 'lucide-react';
import { APP_VERSION, SoundTheme, ThemeType } from '../types';
import { CompactWidgetDesign } from './compact/CompactWidgetShared';
import { AppLang } from '../utils/i18n';
import { BackupRestoreCard } from './BackupRestoreCard';
import { WebSettingsGeneralSections } from './settings/WebSettingsGeneralSections';
import { WebSettingsSystemSections } from './settings/WebSettingsSystemSections';
import type { AutoUpdateStatusSnapshot } from '../utils/updateHelpers';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';

export interface DraftSettingsState {
  theme: ThemeType;
  soundTheme: SoundTheme;
  soundVolume: number;
  soundFeedbackEnabled: boolean;
  showCurrentTimeCompact: boolean;
  widgetOpacity: number;
  mainOpacity: number;
  selectedFont: string;
  graceSeconds: number;
  hourlyChime: boolean;
  startupTasksAlert: boolean;
  lowBatteryAlert: boolean;
  powerSavingMode: boolean;
  widgetDesign: CompactWidgetDesign;
  widgetWidth: number;
  clockFontSize: number;
  timerFontSize: number;
  forceCloseEnabled: boolean;
  idleLockEnabled: boolean;
  idleLockMinutes: number;
  networkReceiveEnabled: boolean;
  hostAuthToken: string;
  alarmClockSettings?: AlarmClockSettings;
  lang?: AppLang;
  langSource?: 'auto' | 'manual';
}

export type SoundTestTrigger =
  | 'preview'
  | 'warningTick'
  | 'hourlyChime'
  | 'timerAlarm'
  | 'actionSuccess';

export interface WebSettingsModalProps {
  open: boolean;
  draftSettings: DraftSettingsState | null;
  setDraftSettings: React.Dispatch<React.SetStateAction<DraftSettingsState | null>>;
  onCancel: () => void;
  onConfirm: () => void;
  lang: AppLang;
  langSource: 'auto' | 'manual';
  onLangChange: (nextLang: AppLang) => void;
  onResetLangAuto: () => void;
  windowBgClass: string;
  textClass: string;
  hasUnsavedChanges?: boolean;
  autoCheckUpdates?: boolean;
  onAutoCheckUpdatesChange?: (enabled: boolean) => void;
  skippedUpdateVersion?: string;
  onClearSkippedUpdate?: () => void;
  onOpenUpdateModal?: () => void;
  updateStatus?: AutoUpdateStatusSnapshot;
  masterKeyRequired?: boolean;
  masterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (val: string) => void;
}

export const WebSettingsModal: React.FC<WebSettingsModalProps> = ({
  open,
  draftSettings,
  setDraftSettings,
  onCancel,
  onConfirm,
  lang,
  langSource,
  onLangChange,
  onResetLangAuto,
  windowBgClass,
  textClass,
  hasUnsavedChanges = false,
  autoCheckUpdates = true,
  onAutoCheckUpdatesChange,
  skippedUpdateVersion = '',
  onClearSkippedUpdate,
  onOpenUpdateModal,
  updateStatus,
  masterKeyRequired = false,
  masterRecoveryKey = '',
  onMasterRecoveryKeyChange,
}) => {
  const [webSoundTestTrigger, setWebSoundTestTrigger] = useState<SoundTestTrigger>('preview');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (typeof document !== 'undefined' && document.querySelector('[data-modal-layer="update"]')) {
          return;
        }
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  const handleOpenUpdateModalFromSettings = onOpenUpdateModal
    ? () => {
        if (!hasUnsavedChanges) {
          onCancel();
        }
        onOpenUpdateModal();
      }
    : undefined;

  const isLightTheme =
    draftSettings?.theme === 'white' || draftSettings?.theme === 'beige';
  const selectLightClass = isLightTheme
    ? draftSettings?.theme === 'beige'
      ? 'bg-[#fbf7f0] text-[#2c2217] border-[#c2aa8b]'
      : 'bg-white text-slate-900 border-slate-300'
    : 'bg-gray-800 text-gray-200 border-gray-700';

  return (
    <AnimatePresence>
      {open && draftSettings && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 select-none">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'en' ? 'Preferences & Customization' : '환경 설정 및 맞춤화'}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', duration: 0.3 }}
            className={`relative w-full max-w-[506px] rounded-2xl border border-gray-500/20 p-5 shadow-2xl flex flex-col gap-3.5 overflow-hidden z-10 ${windowBgClass} ${textClass}`}
          >
            <div className="flex items-center justify-between border-b border-gray-500/10 pb-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <Palette className="w-4 h-4 text-blue-400" />
                <span className="font-bold text-[13.5px]">
                  {lang === 'en' ? 'Preferences & Customization' : '환경 설정 및 맞춤화'}
                </span>
                <span className="text-[13.5px] px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-400 font-mono font-semibold border border-blue-500/30">
                  v{APP_VERSION}
                </span>
                {hasUnsavedChanges && (
                  <span className="text-[10.5px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 font-bold border border-amber-500/30">
                    {lang === 'en' ? 'Unsaved changes' : '변경사항 미저장'}
                  </span>
                )}
              </div>
              <button
                type="button"
                aria-label={lang === 'en' ? 'Cancel & Close' : '취소 후 닫기'}
                onClick={onCancel}
                className="p-1 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white cursor-pointer"
                title={lang === 'en' ? 'Cancel & Close' : '취소 후 닫기'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 max-h-[460px] overflow-y-auto pr-1">
              <WebSettingsGeneralSections
                draftSettings={draftSettings}
                setDraftSettings={setDraftSettings}
                lang={lang}
                langSource={langSource}
                webSoundTestTrigger={webSoundTestTrigger}
                setWebSoundTestTrigger={setWebSoundTestTrigger}
              />

              <WebSettingsSystemSections
                draftSettings={draftSettings}
                setDraftSettings={setDraftSettings}
                lang={lang}
                selectLightClass={selectLightClass}
                autoCheckUpdates={autoCheckUpdates}
                onAutoCheckUpdatesChange={onAutoCheckUpdatesChange}
                skippedUpdateVersion={skippedUpdateVersion}
                onClearSkippedUpdate={onClearSkippedUpdate}
                onOpenUpdateModal={handleOpenUpdateModalFromSettings}
                updateStatus={updateStatus}
                masterKeyRequired={masterKeyRequired}
                masterRecoveryKey={masterRecoveryKey}
                onMasterRecoveryKeyChange={onMasterRecoveryKeyChange}
              />

              <BackupRestoreCard
                L={(ko, en) => (lang === 'en' ? en : ko)}
                isLight={isLightTheme}
                panelClass="bg-black/10 dark:bg-white/5 border-gray-500/10 rounded-xl"
                primaryTextClass="text-blue-400"
                secondaryTextClass="text-gray-400"
                subtleBtnClass={
                  isLightTheme
                    ? 'bg-white/80 hover:bg-white border-black/15 text-slate-800'
                    : 'bg-gray-800 hover:bg-gray-700 border-gray-700 text-gray-200'
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-2 mt-1">
              <button
                type="button"
                onClick={onCancel}
                className="py-2 rounded-xl bg-gray-700 hover:bg-gray-600 text-gray-200 font-semibold text-[13.5px] cursor-pointer transition-all"
              >
                {lang === 'en' ? 'Cancel' : '취소'}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[13.5px] cursor-pointer transition-all shadow-md active:scale-[0.98]"
              >
                {lang === 'en' ? 'Confirm & Apply' : '확인 (적용)'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
