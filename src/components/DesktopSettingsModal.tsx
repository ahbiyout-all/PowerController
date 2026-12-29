import React, { useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { SoundTheme, ThemeType } from '../types';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';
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
  onAutoStartChange: (val: boolean) => void;
  bootToTray: boolean;
  onBootToTrayChange: (val: boolean) => void;
  minimizeToTray: boolean;
  onMinimizeToTrayChange: (val: boolean) => void;
  forceClose: boolean;
  onForceCloseChange: (val: boolean) => void;
  alarmClockSettings: AlarmClockSettings;
  onAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
  networkReceive: boolean;
  onNetworkReceiveToggle: (val: boolean) => void;
  secretStatus: DesktopSecretStatus | null;
  settingsSecretDraft: string;
  onSettingsSecretDraftChange: (val: string) => void;
  masterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (val: string) => void;
  onHostAuthTokenSaved: (token: string) => void;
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

export const DesktopSettingsModal: React.FC<DesktopSettingsModalProps> = ({
  open,
  onClose,
  onOpenUpdateModal,
  autoCheckUpdates,
  onAutoCheckUpdatesChange,
  skippedUpdateVersion = '',
  onClearSkippedUpdate,
  currentLang,
  isEn,
  internalLangSource,
  onLangSwitch,
  onLangAutoReset,
  currentTheme,
  onThemeSelect,
  isLight,
  windowBg,
  titleBarBg,
  panelBg,
  cardBg,
  primaryText,
  secondaryText,
  inputFieldBg,
  subtleBtnBg,
  subtleDivider,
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
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const L = (ko: string, en: string) => (isEn ? en : ko);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={L('PowerController 환경설정', 'PowerController Settings')}
        className={`w-full max-w-[480px] rounded-lg shadow-2xl overflow-hidden text-xs border ${windowBg}`}
      >
        <div className={`border-b px-3.5 py-2.5 flex items-center justify-between font-bold ${titleBarBg}`}>
          <span className={`flex items-center gap-1.5 ${primaryText}`}>
            <Settings className="w-4 h-4 text-blue-500" />
            <span>{L('PowerController 환경설정 (Settings)', 'PowerController Settings')}</span>
          </span>
          <button
            type="button"
            aria-label={L('닫기', 'Close')}
            onClick={onClose}
            className="hover:bg-red-600 hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          <div className={`p-3 rounded space-y-2 border ${panelBg}`}>
            <div className="flex items-center justify-between">
              <span className={`font-bold ${primaryText}`}>
                {L('인터페이스 언어 (Language)', 'Interface Language')}
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-mono ${
                  isLight
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                }`}
              >
                {internalLangSource === 'auto'
                  ? L('브라우저 자동 감지', 'Auto-Detected')
                  : L('사용자 수동 설정', 'Manual Override')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onLangSwitch('ko')}
                className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  currentLang === 'ko' ? 'bg-blue-600 text-white border-blue-500' : subtleBtnBg
                }`}
              >
                한국어 (KO)
              </button>
              <button
                type="button"
                onClick={() => onLangSwitch('en')}
                className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  currentLang === 'en' ? 'bg-blue-600 text-white border-blue-500' : subtleBtnBg
                }`}
              >
                English (EN)
              </button>
              <button
                type="button"
                onClick={onLangAutoReset}
                className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${subtleBtnBg}`}
              >
                {L('자동 복원', 'Auto Reset')}
              </button>
            </div>
          </div>

          <div className={`p-3 rounded space-y-2 border ${panelBg}`}>
            <span className={`font-bold block ${primaryText}`}>
              {L('테마 스타일 변경 (4종 테마)', 'Theme Selection')}
            </span>
            <select
              value={currentTheme}
              onChange={(e) => onThemeSelect(e.target.value as ThemeType)}
              className={`w-full p-2 rounded text-xs font-bold cursor-pointer border ${inputFieldBg}`}
            >
              <option value="dark">{L('다크 (Fluent Dark)', 'Fluent Dark')}</option>
              <option value="gray">{L('그레이 (Simple Gray)', 'Simple Gray')}</option>
              <option value="white">{L('화이트 (Clean White)', 'Clean White')}</option>
              <option value="beige">{L('베이지 (Cozy Beige)', 'Cozy Beige')}</option>
            </select>
          </div>

          <div className={`${panelBg} p-3 rounded space-y-2 border`}>
            <span className={`font-bold block ${primaryText}`}>
              {L('1. 부팅 및 트레이 동작', '1. Boot & System Tray Behavior')}
            </span>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={autoStart} onChange={(e) => onAutoStartChange(e.target.checked)} />
              <span>{L('Windows 시작 시 자동 실행 (레지스트리 Run 키)', 'Run automatically at Windows startup (Registry)')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={bootToTray} onChange={(e) => onBootToTrayChange(e.target.checked)} />
              <span>{L('부팅 시 화면 표시 없이 트레이로 바로 숨기기', 'Start silently minimized to system tray on boot')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={minimizeToTray} onChange={(e) => onMinimizeToTrayChange(e.target.checked)} />
              <span>{L('최소화 버튼 클릭 시 작업표시줄 대신 트레이로 숨김', 'Hide to system tray instead of taskbar when minimized')}</span>
            </label>
          </div>

          <AlarmClockOptionsCard
            settings={alarmClockSettings}
            onChange={onAlarmClockSettingsChange}
            L={L}
            isLight={isLight}
            panelBg={panelBg}
            cardBg={cardBg}
            primaryText={primaryText}
            secondaryText={secondaryText}
            subtleDivider={subtleDivider}
            subtleBtnBg={subtleBtnBg}
            title={L('1-1. 데스크탑 상단 알람 시계', '1-1. Desktop-Top Alarm Clock')}
          />

          <div className={`${panelBg} p-3 rounded space-y-2 border`}>
            <span className={`font-bold block ${primaryText}`}>
              {L('2. 강제 닫기 플래그 (/f)', '2. Force Close Flag (/f)')}
            </span>
            <label className={`flex items-center gap-2 cursor-pointer font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
              <input type="checkbox" checked={forceClose} onChange={(e) => onForceCloseChange(e.target.checked)} />
              <span>
                {L(
                  '전원 명령 시 저장되지 않은 프로그램 강제 종료 (/f) 기본 활성화',
                  'Force terminate unsaved applications (/f) by default'
                )}
              </span>
            </label>
            <div className={`text-[11px] ${secondaryText}`}>
              {L(
                '컴퓨터 종료 시 메모장 등 저장 대화상자로 인한 전원 차단 중단 방지.',
                'Prevents Windows shutdown from stalling on unsaved document prompts.'
              )}
            </div>
          </div>

          <div className={`${panelBg} p-3 rounded space-y-2 border`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`font-bold ${primaryText}`}>
                {L('3. 네트워크 원격 보안', '3. Network Remote Security')}
              </span>
              {secretStatus?.configured && (
                <span className={`text-[10.5px] font-mono ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                  FP #{secretStatus.fingerprint.slice(0, 6)} ({secretStatus.secretLength}B)
                </span>
              )}
            </div>
            <label className={`flex items-center gap-2 cursor-pointer font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
              <input type="checkbox" checked={networkReceive} onChange={(e) => onNetworkReceiveToggle(e.target.checked)} />
              <span>{L('TCP 9988 포트 원격 스케줄 수신 활성화', 'Enable TCP 9988 remote command listener')}</span>
            </label>
            <div className="flex items-center gap-2 pt-1">
              <span className={secondaryText}>{L('사이트 시크릿 변경:', 'Update Site Secret:')}</span>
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
                className={`border px-2 py-1 rounded font-mono flex-1 text-xs ${inputFieldBg}`}
              />
            </div>
            {!isCppWebView2Runtime() && secretStatus?.masterKeyRequired && onMasterRecoveryKeyChange && (
              <div className="flex items-center gap-2 pt-1">
                <span className={secondaryText}>{L('관리자 확인 키 (필수):', 'Operator Key (Required):')}</span>
                <input
                  type="password"
                  value={masterRecoveryKey}
                  onChange={(e) => onMasterRecoveryKeyChange(e.target.value)}
                  aria-label={L('관리자 확인 키', 'Operator confirm key')}
                  placeholder={L('POWERCONTROLLER_MASTER_KEY 입력', 'Enter POWERCONTROLLER_MASTER_KEY')}
                  className={`border px-2 py-1 rounded font-mono flex-1 text-xs ${inputFieldBg}`}
                />
              </div>
            )}
          </div>

          <DesktopSettingsSoundSection
            L={L}
            isEn={isEn}
            isLight={isLight}
            panelBg={panelBg}
            cardBg={cardBg}
            primaryText={primaryText}
            secondaryText={secondaryText}
            inputFieldBg={inputFieldBg}
            subtleBtnBg={subtleBtnBg}
            subtleDivider={subtleDivider}
            currentSoundTheme={currentSoundTheme}
            onSelectSoundTheme={onSelectSoundTheme}
            currentSoundVolume={currentSoundVolume}
            onVolumeChange={onVolumeChange}
            currentHourlyChime={currentHourlyChime}
            onHourlyChimeToggle={onHourlyChimeToggle}
            soundFeedbackEnabled={soundFeedbackEnabled}
            onSoundFeedbackToggle={onSoundFeedbackToggle}
            selectedSoundTestTrigger={selectedSoundTestTrigger}
            onSelectedSoundTestTriggerChange={onSelectedSoundTestTriggerChange}
            playSoundEffect={playSoundEffect}
            showInAppToast={showInAppToast}
          />

          <DesktopSettingsInfoSections
            L={L}
            isEn={isEn}
            isLight={isLight}
            panelBg={panelBg}
            primaryText={primaryText}
            secondaryText={secondaryText}
            inputFieldBg={inputFieldBg}
            subtleBtnBg={subtleBtnBg}
            subtleDivider={subtleDivider}
            powerSavingToggle={powerSavingToggle}
            onPowerSavingToggle={onPowerSavingToggle}
            idleLockEnabled={idleLockEnabled}
            onIdleLockToggle={onIdleLockToggle}
            idleLockMinutes={idleLockMinutes}
            onIdleLockMinutesChange={onIdleLockMinutesChange}
            autoCheckUpdates={autoCheckUpdates}
            onAutoCheckUpdatesChange={onAutoCheckUpdatesChange}
            skippedUpdateVersion={skippedUpdateVersion}
            onClearSkippedUpdate={onClearSkippedUpdate}
            onOpenUpdateModal={onOpenUpdateModal}
          />
        </div>

        <div className={`border-t px-3.5 py-2.5 flex items-center justify-end gap-2 ${panelBg}`}>
          <button
            type="button"
            onClick={async () => {
              const candidate = settingsSecretDraft.trim();
              if (candidate.length > 0) {
                if (candidate.length < 8) {
                  playSoundEffect('warningTick');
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
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        siteSecret: candidate,
                        masterKey: masterRecoveryKey.trim() || undefined,
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.ok) throw new Error(data.message || 'Failed to save site secret');
                  }
                  onHostAuthTokenSaved(candidate);
                  onSettingsSecretDraftChange('');
                  await onRefreshSecretStatus();
                } catch (err) {
                  playSoundEffect('warningTick');
                  showInAppToast(err instanceof Error ? err.message : String(err));
                  return;
                }
              }
              onClose();
              showInAppToast(L('환경설정이 안전하게 저장되었습니다.', 'Preferences saved safely.'));
            }}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded text-xs cursor-pointer whitespace-nowrap"
          >
            {L('확인 (적용)', 'Apply & Save')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`px-3 py-1.5 rounded text-xs border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
          >
            {L('취소', 'Cancel')}
          </button>
        </div>
      </div>
    </div>
  );
};
