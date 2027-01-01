import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings, X } from 'lucide-react';
import { SoundTheme, ThemeType } from '../types';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import { AppLang, detectBrowserLanguage } from '../utils/i18n';
import { getOperatorAuthHeaders } from '../utils/operatorSession';
import { getDesktopThemeClasses } from '../utils/desktopHelpers';
import { soundEngine } from '../utils/soundEngine';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import { AlarmClockOptionsCard } from './AlarmClockOptionsCard';
import { DesktopSettingsSoundSection } from './settings/DesktopSettingsSoundSection';
import { DesktopSettingsInfoSections } from './settings/DesktopSettingsInfoSections';

export type DesktopSoundTrigger =
  | 'buttonClick'
  | 'actionSuccess'
  | 'warningTick'
  | 'timerAlarm'
  | 'hourlyChime'
  | 'preview';

export type DesktopSoundTestTrigger =
  | 'preview'
  | 'warningTick'
  | 'hourlyChime'
  | 'timerAlarm'
  | 'actionSuccess';

export interface DesktopSecretStatus {
  configured: boolean;
  secretLength: number;
  fingerprint: string;
  masterKeyRequired?: boolean;
}

export interface DesktopSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenUpdateModal: () => void;
  autoCheckUpdates: boolean;
  onAutoCheckUpdatesChange: (enabled: boolean) => void;
  skippedUpdateVersion?: string;
  onClearSkippedUpdate?: () => void;
  currentLang: AppLang;
  isEn: boolean;
  internalLangSource: 'auto' | 'manual';
  onLangSwitch: (nextLang: AppLang) => void;
  onLangAutoReset: () => void;
  currentTheme: ThemeType;
  onThemeSelect: (nextTheme: ThemeType) => void;
  isLight: boolean;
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
  onAutoStartChange: (val: boolean, overrideBootToTray?: boolean) => void | Promise<boolean | void>;
  bootToTray: boolean;
  onBootToTrayChange: (val: boolean, overrideAutoStart?: boolean) => void;
  minimizeToTray: boolean;
  onMinimizeToTrayChange: (val: boolean) => void;
  forceClose: boolean;
  onForceCloseChange: (val: boolean) => void;
  alarmClockSettings: AlarmClockSettings;
  onAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
  networkReceive: boolean;
  onNetworkReceiveToggle: (val: boolean) => boolean | void | Promise<boolean | void>;
  secretStatus: DesktopSecretStatus | null;
  settingsSecretDraft: string;
  onSettingsSecretDraftChange: (val: string) => void;
  masterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (val: string) => void;
  onHostAuthTokenSaved: (token: string) => void;
  onSchedulerAuthTokenSaved?: (token: string) => void;
  onRefreshSecretStatus: () => Promise<void>;
  currentSoundTheme: SoundTheme;
  onSelectSoundTheme: (th: SoundTheme) => void;
  currentSoundVolume: number;
  onVolumeChange: (vol: number) => void;
  currentHourlyChime: boolean;
  onHourlyChimeToggle: (val: boolean) => void;
  soundFeedbackEnabled: boolean;
  onSoundFeedbackToggle: (val: boolean) => void;
  selectedSoundTestTrigger: DesktopSoundTestTrigger;
  onSelectedSoundTestTriggerChange: (tr: DesktopSoundTestTrigger) => void;
  playSoundEffect: (trigger: DesktopSoundTrigger) => void;
  powerSavingToggle: boolean;
  onPowerSavingToggle: (val: boolean) => void;
  idleLockEnabled: boolean;
  onIdleLockToggle: (val: boolean) => void;
  idleLockMinutes: number;
  onIdleLockMinutesChange: (mins: number) => void;
  showInAppToast: (msg: string) => void;
}

interface DesktopSettingsDraft {
  lang: AppLang;
  langSource: 'auto' | 'manual';
  theme: ThemeType;
  autoStart: boolean;
  bootToTray: boolean;
  minimizeToTray: boolean;
  forceClose: boolean;
  alarmClockSettings: AlarmClockSettings;
  networkReceive: boolean;
  soundTheme: SoundTheme;
  soundVolume: number;
  hourlyChime: boolean;
  soundFeedbackEnabled: boolean;
  selectedSoundTestTrigger: DesktopSoundTestTrigger;
  powerSavingToggle: boolean;
  idleLockEnabled: boolean;
  idleLockMinutes: number;
  autoCheckUpdates: boolean;
}

export const DesktopSettingsModal: React.FC<DesktopSettingsModalProps> = ({
  open,
  onClose,
  onOpenUpdateModal,
  autoCheckUpdates,
  onAutoCheckUpdatesChange,
  skippedUpdateVersion = '',
  onClearSkippedUpdate,
  currentLang,
  internalLangSource,
  onLangSwitch,
  onLangAutoReset,
  currentTheme,
  onThemeSelect,
  autoStart,
  onAutoStartChange,
  bootToTray,
  onBootToTrayChange,
  minimizeToTray,
  onMinimizeToTrayChange,
  forceClose,
  onForceCloseChange,
  alarmClockSettings,
  onAlarmClockSettingsChange,
  networkReceive,
  onNetworkReceiveToggle,
  secretStatus,
  settingsSecretDraft,
  onSettingsSecretDraftChange,
  masterRecoveryKey = '',
  onMasterRecoveryKeyChange,
  onHostAuthTokenSaved,
  onSchedulerAuthTokenSaved,
  onRefreshSecretStatus,
  currentSoundTheme,
  onSelectSoundTheme,
  currentSoundVolume,
  onVolumeChange,
  currentHourlyChime,
  onHourlyChimeToggle,
  soundFeedbackEnabled,
  onSoundFeedbackToggle,
  selectedSoundTestTrigger,
  onSelectedSoundTestTriggerChange,
  playSoundEffect,
  powerSavingToggle,
  onPowerSavingToggle,
  idleLockEnabled,
  onIdleLockToggle,
  idleLockMinutes,
  onIdleLockMinutesChange,
  showInAppToast,
}) => {
  const wasOpenRef = useRef(false);
  const baselineRef = useRef<DesktopSettingsDraft | null>(null);
  const [draft, setDraft] = useState<DesktopSettingsDraft | null>(null);

  const buildSnapshot = (): DesktopSettingsDraft => ({
    lang: currentLang,
    langSource: internalLangSource,
    theme: currentTheme,
    autoStart,
    bootToTray,
    minimizeToTray,
    forceClose,
    alarmClockSettings: { ...alarmClockSettings },
    networkReceive,
    soundTheme: currentSoundTheme,
    soundVolume: currentSoundVolume,
    hourlyChime: currentHourlyChime,
    soundFeedbackEnabled,
    selectedSoundTestTrigger,
    powerSavingToggle,
    idleLockEnabled,
    idleLockMinutes,
    autoCheckUpdates,
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const snap = buildSnapshot();
      baselineRef.current = snap;
      setDraft({ ...snap, alarmClockSettings: { ...snap.alarmClockSettings } });
      wasOpenRef.current = true;
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      baselineRef.current = null;
      setDraft(null);
    }
  }, [open]);

  const handleCancel = useCallback(() => {
    onSettingsSecretDraftChange('');
    onClose();
  }, [onSettingsSecretDraftChange, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') handleCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleCancel]);

  const activeDraft: DesktopSettingsDraft = draft ?? buildSnapshot();

  const isDirty = useMemo(() => {
    const base = baselineRef.current;
    if (!base) return false;
    if (settingsSecretDraft.trim().length > 0) return true;
    if (
      activeDraft.lang !== base.lang ||
      activeDraft.langSource !== base.langSource ||
      activeDraft.theme !== base.theme ||
      activeDraft.autoStart !== base.autoStart ||
      activeDraft.bootToTray !== base.bootToTray ||
      activeDraft.minimizeToTray !== base.minimizeToTray ||
      activeDraft.forceClose !== base.forceClose ||
      activeDraft.networkReceive !== base.networkReceive ||
      activeDraft.soundTheme !== base.soundTheme ||
      activeDraft.soundVolume !== base.soundVolume ||
      activeDraft.hourlyChime !== base.hourlyChime ||
      activeDraft.soundFeedbackEnabled !== base.soundFeedbackEnabled ||
      activeDraft.selectedSoundTestTrigger !== base.selectedSoundTestTrigger ||
      activeDraft.powerSavingToggle !== base.powerSavingToggle ||
      activeDraft.idleLockEnabled !== base.idleLockEnabled ||
      activeDraft.idleLockMinutes !== base.idleLockMinutes ||
      activeDraft.autoCheckUpdates !== base.autoCheckUpdates
    ) {
      return true;
    }
    return JSON.stringify(activeDraft.alarmClockSettings) !== JSON.stringify(base.alarmClockSettings);
  }, [activeDraft, settingsSecretDraft]);

  if (!open) return null;

  const draftIsEn = activeDraft.lang === 'en';
  const L = (ko: string, en: string) => (draftIsEn ? en : ko);
  const draftThemeClasses = getDesktopThemeClasses(activeDraft.theme);

  const patchDraft = (patch: Partial<DesktopSettingsDraft>) => {
    setDraft((prev) => ({ ...(prev ?? buildSnapshot()), ...patch }));
  };

  const playDraftSoundEffect = (trigger: DesktopSoundTrigger) => {
    if (
      activeDraft.soundTheme === currentSoundTheme &&
      activeDraft.soundVolume === currentSoundVolume
    ) {
      playSoundEffect(trigger);
      return;
    }
    soundEngine.previewPlay(
      activeDraft.soundTheme,
      trigger === 'preview' ? 'actionSuccess' : trigger,
      activeDraft.soundVolume
    );
  };

  const handleApplyAndSave = async () => {
    const candidate = settingsSecretDraft.trim();
    if (candidate.length > 0) {
      if (candidate.length < 8) {
        playDraftSoundEffect('warningTick');
        showInAppToast(
          L('Site Secret은 최소 8자 이상이어야 합니다.', 'Site secret must be at least 8 characters.')
        );
        return;
      }
      try {
        if (isCppWebView2Runtime()) {
          const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('set_site_secret', {
            site_secret: candidate,
          });
          if (!resp?.ok) throw new Error(resp?.message || 'Failed to save site secret');
        } else {
          const res = await fetch('/api/fleet/security', {
            method: 'POST',
            headers: getOperatorAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              siteSecret: candidate,
              masterKey: masterRecoveryKey.trim() || undefined,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to save site secret');
        }
        onHostAuthTokenSaved(candidate);
        onSchedulerAuthTokenSaved?.(candidate);
        onSettingsSecretDraftChange('');
        await onRefreshSecretStatus();
      } catch (err) {
        playDraftSoundEffect('warningTick');
        showInAppToast(err instanceof Error ? err.message : String(err));
        return;
      }
    }

    const base = baselineRef.current ?? buildSnapshot();
    if (activeDraft.networkReceive !== base.networkReceive) {
      const ok = await onNetworkReceiveToggle(activeDraft.networkReceive);
      if (ok === false) {
        return;
      }
      if (baselineRef.current) {
        baselineRef.current = { ...baselineRef.current, networkReceive: activeDraft.networkReceive };
      }
    }
    const autoStartChanged = activeDraft.autoStart !== base.autoStart;
    const bootToTrayChanged = activeDraft.bootToTray !== base.bootToTray;
    if (autoStartChanged) {
      const autoOk = await onAutoStartChange(activeDraft.autoStart, activeDraft.bootToTray);
      if (autoOk === false) {
        return;
      }
      if (baselineRef.current) {
        baselineRef.current = { ...baselineRef.current, autoStart: activeDraft.autoStart };
      }
    }
    if (activeDraft.langSource === 'auto' && base.langSource !== 'auto') {
      onLangAutoReset();
    } else if (activeDraft.lang !== base.lang || activeDraft.langSource !== base.langSource) {
      onLangSwitch(activeDraft.lang);
    }
    if (activeDraft.theme !== base.theme) {
      onThemeSelect(activeDraft.theme);
    }
    if (bootToTrayChanged) {
      onBootToTrayChange(activeDraft.bootToTray, autoStartChanged ? false : activeDraft.autoStart);
    }
    if (activeDraft.minimizeToTray !== base.minimizeToTray) {
      onMinimizeToTrayChange(activeDraft.minimizeToTray);
    }
    if (activeDraft.forceClose !== base.forceClose) {
      onForceCloseChange(activeDraft.forceClose);
    }
    if (JSON.stringify(activeDraft.alarmClockSettings) !== JSON.stringify(base.alarmClockSettings)) {
      onAlarmClockSettingsChange(activeDraft.alarmClockSettings);
    }
    if (activeDraft.soundTheme !== base.soundTheme) {
      onSelectSoundTheme(activeDraft.soundTheme);
    }
    if (activeDraft.soundVolume !== base.soundVolume) {
      onVolumeChange(activeDraft.soundVolume);
    }
    if (activeDraft.hourlyChime !== base.hourlyChime) {
      onHourlyChimeToggle(activeDraft.hourlyChime);
    }
    if (activeDraft.soundFeedbackEnabled !== base.soundFeedbackEnabled) {
      onSoundFeedbackToggle(activeDraft.soundFeedbackEnabled);
    }
    if (activeDraft.selectedSoundTestTrigger !== base.selectedSoundTestTrigger) {
      onSelectedSoundTestTriggerChange(activeDraft.selectedSoundTestTrigger);
    }
    if (activeDraft.powerSavingToggle !== base.powerSavingToggle) {
      onPowerSavingToggle(activeDraft.powerSavingToggle);
    }
    if (activeDraft.idleLockEnabled !== base.idleLockEnabled) {
      onIdleLockToggle(activeDraft.idleLockEnabled);
    }
    if (activeDraft.idleLockMinutes !== base.idleLockMinutes) {
      onIdleLockMinutesChange(activeDraft.idleLockMinutes);
    }
    if (activeDraft.autoCheckUpdates !== base.autoCheckUpdates) {
      onAutoCheckUpdatesChange(activeDraft.autoCheckUpdates);
    }

    onClose();
    showInAppToast(L('환경설정이 안전하게 저장되었습니다.', 'Preferences saved safely.'));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={L('PowerController 환경설정', 'PowerController Settings')}
        className={`w-full max-w-[480px] rounded-lg shadow-2xl overflow-hidden text-xs border ${draftThemeClasses.windowBg}`}
      >
        <div className={`border-b px-3.5 py-2.5 flex items-center justify-between font-bold ${draftThemeClasses.titleBarBg}`}>
          <span className={`flex items-center gap-1.5 ${draftThemeClasses.primaryText}`}>
            <Settings className="w-4 h-4 text-blue-500" />
            <span>{L('PowerController 환경설정 (Settings)', 'PowerController Settings')}</span>
            {isDirty && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 font-bold">
                {L('변경사항 미저장', 'Unsaved')}
              </span>
            )}
          </span>
          <button
            type="button"
            aria-label={L('닫기', 'Close')}
            onClick={handleCancel}
            className="hover:bg-red-600 hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          <div className={`p-3 rounded space-y-2 border ${draftThemeClasses.panelBg}`}>
            <div className="flex items-center justify-between">
              <span className={`font-bold ${draftThemeClasses.primaryText}`}>
                {L('인터페이스 언어 (Language)', 'Interface Language')}
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-mono ${
                  draftThemeClasses.isLight
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                }`}
              >
                {activeDraft.langSource === 'auto'
                  ? L('브라우저 자동 감지', 'Auto-Detected')
                  : L('사용자 수동 설정', 'Manual Override')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => patchDraft({ lang: 'ko', langSource: 'manual' })}
                className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  activeDraft.lang === 'ko' ? 'bg-blue-600 text-white border-blue-500' : draftThemeClasses.subtleBtnBg
                }`}
              >
                한국어 (KO)
              </button>
              <button
                type="button"
                onClick={() => patchDraft({ lang: 'en', langSource: 'manual' })}
                className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  activeDraft.lang === 'en' ? 'bg-blue-600 text-white border-blue-500' : draftThemeClasses.subtleBtnBg
                }`}
              >
                English (EN)
              </button>
              <button
                type="button"
                onClick={() =>
                  patchDraft({
                    lang: detectBrowserLanguage().lang,
                    langSource: 'auto',
                  })
                }
                className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${draftThemeClasses.subtleBtnBg}`}
              >
                {L('자동 복원', 'Auto Reset')}
              </button>
            </div>
          </div>

          <div className={`p-3 rounded space-y-2 border ${draftThemeClasses.panelBg}`}>
            <span className={`font-bold block ${draftThemeClasses.primaryText}`}>
              {L('테마 스타일 변경 (4종 테마)', 'Theme Selection')}
            </span>
            <select
              value={activeDraft.theme}
              onChange={(e) => patchDraft({ theme: e.target.value as ThemeType })}
              className={`w-full p-2 rounded text-xs font-bold cursor-pointer border ${draftThemeClasses.inputFieldBg}`}
            >
              <option value="dark">{L('다크 (Fluent Dark)', 'Fluent Dark')}</option>
              <option value="gray">{L('그레이 (Simple Gray)', 'Simple Gray')}</option>
              <option value="white">{L('화이트 (Clean White)', 'Clean White')}</option>
              <option value="beige">{L('베이지 (Cozy Beige)', 'Cozy Beige')}</option>
            </select>
          </div>

          <div className={`${draftThemeClasses.panelBg} p-3 rounded space-y-2 border`}>
            <span className={`font-bold block ${draftThemeClasses.primaryText}`}>
              {L('1. 부팅 및 트레이 동작', '1. Boot & System Tray Behavior')}
            </span>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeDraft.autoStart}
                onChange={(e) => patchDraft({ autoStart: e.target.checked })}
              />
              <span>{L('Windows 시작 시 자동 실행 (레지스트리 Run 키)', 'Run automatically at Windows startup (Registry)')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeDraft.bootToTray}
                onChange={(e) => patchDraft({ bootToTray: e.target.checked })}
              />
              <span>{L('부팅 시 화면 표시 없이 트레이로 바로 숨기기', 'Start silently minimized to system tray on boot')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeDraft.minimizeToTray}
                onChange={(e) => patchDraft({ minimizeToTray: e.target.checked })}
              />
              <span>{L('최소화 버튼 클릭 시 작업표시줄 대신 트레이로 숨김', 'Hide to system tray instead of taskbar when minimized')}</span>
            </label>
          </div>

          <AlarmClockOptionsCard
            settings={activeDraft.alarmClockSettings}
            onChange={(next) => patchDraft({ alarmClockSettings: next })}
            L={L}
            isLight={draftThemeClasses.isLight}
            panelBg={draftThemeClasses.panelBg}
            cardBg={draftThemeClasses.cardBg}
            primaryText={draftThemeClasses.primaryText}
            secondaryText={draftThemeClasses.secondaryText}
            subtleDivider={draftThemeClasses.subtleDivider}
            subtleBtnBg={draftThemeClasses.subtleBtnBg}
            title={L('1-1. 데스크탑 상단 알람 시계', '1-1. Desktop-Top Alarm Clock')}
          />

          <div className={`${draftThemeClasses.panelBg} p-3 rounded space-y-2 border`}>
            <span className={`font-bold block ${draftThemeClasses.primaryText}`}>
              {L('2. 강제 닫기 플래그 (/f)', '2. Force Close Flag (/f)')}
            </span>
            <label
              className={`flex items-center gap-2 cursor-pointer font-bold ${
                draftThemeClasses.isLight ? 'text-emerald-700' : 'text-emerald-400'
              }`}
            >
              <input
                type="checkbox"
                checked={activeDraft.forceClose}
                onChange={(e) => patchDraft({ forceClose: e.target.checked })}
              />
              <span>
                {L(
                  '전원 명령 시 저장되지 않은 프로그램 강제 종료 (/f) 기본 활성화',
                  'Force terminate unsaved applications (/f) by default'
                )}
              </span>
            </label>
            <div className={`text-[11px] ${draftThemeClasses.secondaryText}`}>
              {L(
                '컴퓨터 종료 시 메모장 등 저장 대화상자로 인한 전원 차단 중단 방지.',
                'Prevents Windows shutdown from stalling on unsaved document prompts.'
              )}
            </div>
          </div>

          <div className={`${draftThemeClasses.panelBg} p-3 rounded space-y-2 border`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`font-bold ${draftThemeClasses.primaryText}`}>
                {L('3. 네트워크 원격 보안', '3. Network Remote Security')}
              </span>
              {secretStatus?.configured && (
                <span
                  className={`text-[10.5px] font-mono ${
                    draftThemeClasses.isLight ? 'text-emerald-700' : 'text-emerald-400'
                  }`}
                >
                  FP #{secretStatus.fingerprint.slice(0, 6)} ({secretStatus.secretLength}B)
                </span>
              )}
            </div>
            <label
              className={`flex items-center gap-2 cursor-pointer font-bold ${
                draftThemeClasses.isLight ? 'text-blue-700' : 'text-blue-400'
              }`}
            >
              <input
                type="checkbox"
                checked={activeDraft.networkReceive}
                onChange={(e) => patchDraft({ networkReceive: e.target.checked })}
              />
              <span>{L('TCP 9988 포트 원격 스케줄 수신 활성화', 'Enable TCP 9988 remote command listener')}</span>
            </label>
            <div className="flex items-center gap-2 pt-1">
              <span className={draftThemeClasses.secondaryText}>{L('사이트 시크릿 변경:', 'Update Site Secret:')}</span>
              <input
                type="password"
                value={settingsSecretDraft}
                onChange={(e) => onSettingsSecretDraftChange(e.target.value)}
                aria-label={L('사이트 시크릿 변경', 'Update Site Secret')}
                placeholder={
                  secretStatus?.configured
                    ? L('변경 시 새 8자+ 키 입력 (비워두면 유지)', 'Enter 8+ chars to rotate (leave blank to keep)')
                    : L('공용 HMAC 사이트 시크릿 (8자+)', 'Shared HMAC Site Secret (8+ chars)')
                }
                className={`border px-2 py-1 rounded font-mono flex-1 text-xs ${draftThemeClasses.inputFieldBg}`}
              />
            </div>
            {!isCppWebView2Runtime() && secretStatus?.masterKeyRequired && onMasterRecoveryKeyChange && (
              <div className="flex items-center gap-2 pt-1">
                <span className={draftThemeClasses.secondaryText}>{L('관리자 확인 키 (필수):', 'Operator Key (Required):')}</span>
                <input
                  type="password"
                  value={masterRecoveryKey}
                  onChange={(e) => onMasterRecoveryKeyChange(e.target.value)}
                  aria-label={L('관리자 확인 키', 'Operator confirm key')}
                  placeholder={L('POWERCONTROLLER_MASTER_KEY 입력', 'Enter POWERCONTROLLER_MASTER_KEY')}
                  className={`border px-2 py-1 rounded font-mono flex-1 text-xs ${draftThemeClasses.inputFieldBg}`}
                />
              </div>
            )}
          </div>

          <DesktopSettingsSoundSection
            L={L}
            isEn={draftIsEn}
            isLight={draftThemeClasses.isLight}
            panelBg={draftThemeClasses.panelBg}
            cardBg={draftThemeClasses.cardBg}
            primaryText={draftThemeClasses.primaryText}
            secondaryText={draftThemeClasses.secondaryText}
            inputFieldBg={draftThemeClasses.inputFieldBg}
            subtleBtnBg={draftThemeClasses.subtleBtnBg}
            subtleDivider={draftThemeClasses.subtleDivider}
            currentSoundTheme={activeDraft.soundTheme}
            onSelectSoundTheme={(th) => patchDraft({ soundTheme: th })}
            currentSoundVolume={activeDraft.soundVolume}
            onVolumeChange={(vol) => patchDraft({ soundVolume: vol })}
            currentHourlyChime={activeDraft.hourlyChime}
            onHourlyChimeToggle={(val) => patchDraft({ hourlyChime: val })}
            soundFeedbackEnabled={activeDraft.soundFeedbackEnabled}
            onSoundFeedbackToggle={(val) => patchDraft({ soundFeedbackEnabled: val })}
            selectedSoundTestTrigger={activeDraft.selectedSoundTestTrigger}
            onSelectedSoundTestTriggerChange={(tr) => patchDraft({ selectedSoundTestTrigger: tr })}
            playSoundEffect={playDraftSoundEffect}
            showInAppToast={showInAppToast}
          />

          <DesktopSettingsInfoSections
            L={L}
            isEn={draftIsEn}
            isLight={draftThemeClasses.isLight}
            panelBg={draftThemeClasses.panelBg}
            primaryText={draftThemeClasses.primaryText}
            secondaryText={draftThemeClasses.secondaryText}
            inputFieldBg={draftThemeClasses.inputFieldBg}
            subtleBtnBg={draftThemeClasses.subtleBtnBg}
            subtleDivider={draftThemeClasses.subtleDivider}
            powerSavingToggle={activeDraft.powerSavingToggle}
            onPowerSavingToggle={(val) => patchDraft({ powerSavingToggle: val })}
            idleLockEnabled={activeDraft.idleLockEnabled}
            onIdleLockToggle={(val) => patchDraft({ idleLockEnabled: val })}
            idleLockMinutes={activeDraft.idleLockMinutes}
            onIdleLockMinutesChange={(mins) => patchDraft({ idleLockMinutes: mins })}
            autoCheckUpdates={activeDraft.autoCheckUpdates}
            onAutoCheckUpdatesChange={(enabled) => patchDraft({ autoCheckUpdates: enabled })}
            skippedUpdateVersion={skippedUpdateVersion}
            onClearSkippedUpdate={onClearSkippedUpdate}
            onOpenUpdateModal={onOpenUpdateModal}
          />
        </div>

        <div className={`border-t px-3.5 py-2.5 flex items-center justify-end gap-2 ${draftThemeClasses.panelBg}`}>
          <button
            type="button"
            onClick={handleApplyAndSave}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded text-xs cursor-pointer whitespace-nowrap"
          >
            {L('확인 (적용)', 'Apply & Save')}
          </button>
          <button
            type="button"
            onClick={handleCancel}
            className={`px-3 py-1.5 rounded text-xs border cursor-pointer whitespace-nowrap ${draftThemeClasses.subtleBtnBg}`}
          >
            {L('취소', 'Cancel')}
          </button>
        </div>
      </div>
    </div>
  );
};
