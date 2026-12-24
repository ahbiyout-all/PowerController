import React from 'react';
import { Download } from 'lucide-react';
import {
  APP_VERSION,
  PairingState,
  SoundTheme,
  ThemeType,
} from '../types';
import type { AppLang } from '../utils/i18n';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import { AlarmClockOptionsCard } from './AlarmClockOptionsCard';
import { BackupRestoreCard } from './BackupRestoreCard';
import type { SoundTestTrigger } from './WebSettingsModal';
import { DesktopSettingsSoundCard } from './desktop/DesktopSettingsSoundCard';
import { DesktopSettingsConnectionCard } from './desktop/DesktopSettingsConnectionCard';
import { DesktopSettingsDeveloperCard } from './desktop/DesktopSettingsDeveloperCard';

export interface DesktopSettingsTabProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  currentLang: AppLang;
  internalLangSource: 'auto' | 'manual';
  handleDesktopLangSwitch: (lang: AppLang) => void;
  handleDesktopLangAutoReset: () => void;
  currentTheme: ThemeType;
  setCurrentTheme: React.Dispatch<React.SetStateAction<ThemeType>>;
  onThemeChange?: (theme: ThemeType) => void;
  powerSavingToggle: boolean;
  setPowerSavingToggle: React.Dispatch<React.SetStateAction<boolean>>;
  idleLockEnabled: boolean;
  setIdleLockEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  idleLockMinutes: number;
  setIdleLockMinutes: React.Dispatch<React.SetStateAction<number>>;
  onOpenUpdateModal: () => void;
  autoCheckUpdates: boolean;
  onAutoCheckUpdatesChange: (enabled: boolean) => void;
  skippedUpdateVersion?: string;
  onClearSkippedUpdate?: () => void;
  currentSoundVolume: number;
  handleVolumeChange: (val: number) => void;
  currentSoundTheme: SoundTheme;
  handleSelectSoundTheme: (th: SoundTheme) => void;
  selectedSoundTestTrigger: SoundTestTrigger;
  setSelectedSoundTestTrigger: React.Dispatch<React.SetStateAction<SoundTestTrigger>>;
  playSoundEffect: (trigger: SoundTestTrigger | 'buttonClick') => void;
  currentHourlyChime: boolean;
  handleHourlyChimeToggle: (checked: boolean) => void;
  soundFeedbackEnabled: boolean;
  setSoundFeedbackEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  onSoundFeedbackChange?: (enabled: boolean) => void;
  pairingState: PairingState | null;
  handleApprovePairing: (reqId: string) => void;
  handleDeclinePairing: (reqId: string) => void;
  handleDisconnectPairing: () => void;
  networkReceive: boolean;
  handleNetworkReceiveToggle: (checked: boolean) => void;
  alarmClockSettings: AlarmClockSettings;
  onAlarmClockSettingsChange: (next: AlarmClockSettings) => void;
  showInAppToast: (msg: string) => void;
  panelBg: string;
  cardBg: string;
  inputFieldBg: string;
  primaryText: string;
  secondaryText: string;
  subtleBtnBg: string;
  subtleDivider: string;
}

/**
 * TAB 4: PowerController Settings Tab — Language, theme, eco/idle lock, audio, remote pairing, and developer info.
 */
export const DesktopSettingsTab: React.FC<DesktopSettingsTabProps> = ({
  isLight,
  isEn,
  L,
  currentLang,
  internalLangSource,
  handleDesktopLangSwitch,
  handleDesktopLangAutoReset,
  currentTheme,
  setCurrentTheme,
  onThemeChange,
  powerSavingToggle,
  setPowerSavingToggle,
  idleLockEnabled,
  setIdleLockEnabled,
  idleLockMinutes,
  setIdleLockMinutes,
  onOpenUpdateModal,
  autoCheckUpdates,
  onAutoCheckUpdatesChange,
  skippedUpdateVersion = '',
  onClearSkippedUpdate,
  currentSoundVolume,
  handleVolumeChange,
  currentSoundTheme,
  handleSelectSoundTheme,
  selectedSoundTestTrigger,
  setSelectedSoundTestTrigger,
  playSoundEffect,
  currentHourlyChime,
  handleHourlyChimeToggle,
  soundFeedbackEnabled,
  setSoundFeedbackEnabled,
  onSoundFeedbackChange,
  pairingState,
  handleApprovePairing,
  handleDeclinePairing,
  handleDisconnectPairing,
  networkReceive,
  handleNetworkReceiveToggle,
  alarmClockSettings,
  onAlarmClockSettingsChange,
  showInAppToast,
  panelBg,
  cardBg,
  inputFieldBg,
  primaryText,
  secondaryText,
  subtleBtnBg,
  subtleDivider,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
      {/* Left Settings Column: Language, Theme, Eco & Auto-Lock */}
      <div className="space-y-2.5">
        <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
          <div className="flex items-center justify-between">
            <span className={`font-bold ${primaryText}`}>{L('인터페이스 언어', 'Interface Language')}</span>
            <span className={`text-[10.5px] font-mono ${secondaryText}`}>
              {internalLangSource === 'auto' ? L('자동 감지', 'Auto') : L('수동 선택', 'Manual')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleDesktopLangSwitch('ko')}
              className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                currentLang === 'ko' ? 'bg-blue-600 text-white border-blue-500' : subtleBtnBg
              }`}
            >
              한국어 (KO)
            </button>
            <button
              type="button"
              onClick={() => handleDesktopLangSwitch('en')}
              className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                currentLang === 'en' ? 'bg-blue-600 text-white border-blue-500' : subtleBtnBg
              }`}
            >
              English (EN)
            </button>
            <button
              type="button"
              onClick={handleDesktopLangAutoReset}
              className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${subtleBtnBg}`}
            >
              {L('자동 복원', 'Auto Reset')}
            </button>
          </div>
        </div>

        <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
          <span className={`font-bold block ${primaryText}`}>{L('화면 테마', 'Theme Style')}</span>
          <select
            value={currentTheme}
            onChange={(e) => {
              const newTh = e.target.value as ThemeType;
              setCurrentTheme(newTh);
              localStorage.setItem('power_theme', newTh);
              onThemeChange?.(newTh);
              showInAppToast(L(`테마가 [${newTh}]로 변경되었습니다.`, `Theme changed to [${newTh}].`));
            }}
            className={`w-full p-2 rounded text-xs font-bold cursor-pointer border ${inputFieldBg}`}
          >
            <option value="dark">{L('다크 (Fluent Dark)', 'Fluent Dark')}</option>
            <option value="gray">{L('그레이 (Simple Gray)', 'Simple Gray')}</option>
            <option value="white">{L('화이트 (Clean White)', 'Clean White')}</option>
            <option value="beige">{L('베이지 (Cozy Beige)', 'Cozy Beige')}</option>
          </select>
        </div>

        <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
          <span className={`font-bold block ${primaryText}`}>{L('절전 및 자리 비움 잠금', 'Power Saving & Auto-Lock')}</span>
          <label className="flex items-center justify-between cursor-pointer">
            <span className={secondaryText}>{L('배터리 20% 이하 스마트 절전', 'Smart Eco Mode (<20% Battery)')}</span>
            <input
              type="checkbox"
              checked={powerSavingToggle}
              onChange={(e) => {
                setPowerSavingToggle(e.target.checked);
                try { localStorage.setItem('power_saving_mode', e.target.checked ? 'true' : 'false'); } catch {}
              }}
              className="rounded cursor-pointer"
            />
          </label>
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={idleLockEnabled}
                onChange={(e) => {
                  setIdleLockEnabled(e.target.checked);
                  try { localStorage.setItem('power_idle_lock_enabled', e.target.checked ? 'true' : 'false'); } catch {}
                }}
                className="rounded cursor-pointer"
              />
              <span className={secondaryText}>{L('자리 비움 시 화면 자동 잠금 (Win+L)', 'Auto-Lock on Idle')}</span>
            </label>
            <select
              value={idleLockMinutes}
              onChange={(e) => {
                const m = parseInt(e.target.value, 10);
                setIdleLockMinutes(m);
                try { localStorage.setItem('power_idle_lock_minutes', m.toString()); } catch {}
              }}
              disabled={!idleLockEnabled}
              className={`text-[11px] font-mono rounded px-2 py-1 border ${inputFieldBg} ${!idleLockEnabled ? 'opacity-50' : ''}`}
            >
              <option value="1">1m</option>
              <option value="2">2m</option>
              <option value="5">5m</option>
              <option value="10">10m</option>
              <option value="15">15m</option>
              <option value="30">30m</option>
            </select>
          </div>
        </div>

        <div className={`p-3 rounded-lg space-y-2 border ${panelBg}`}>
          <div className="flex items-center justify-between">
            <span className={`font-bold ${primaryText}`}>{L('프로그램 업데이트', 'Software Update')}</span>
            <span className={`font-mono font-bold tabular-nums ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>v{APP_VERSION}</span>
          </div>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className={secondaryText}>
              {L(
                '자동 업데이트 확인 (새 버전 발견 시 사용자 확인 후 설치)',
                'Auto-check updates (always asks confirmation first)'
              )}
            </span>
            <input
              type="checkbox"
              checked={autoCheckUpdates}
              onChange={(e) => onAutoCheckUpdatesChange(e.target.checked)}
              className="rounded cursor-pointer shrink-0"
            />
          </label>
          {skippedUpdateVersion && onClearSkippedUpdate && (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className={secondaryText}>
                {L(`건너뛴 버전: ${skippedUpdateVersion}`, `Skipped version: ${skippedUpdateVersion}`)}
              </span>
              <button
                type="button"
                onClick={onClearSkippedUpdate}
                className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtnBg}`}
              >
                {L('초기화', 'Reset')}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenUpdateModal}
            className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{L('최신 업데이트 확인', 'Check for Updates')}</span>
          </button>
        </div>
      </div>

      {/* Right Settings Column: Sound & Alerts */}
      <div className="space-y-2.5">
        <DesktopSettingsSoundCard
          isLight={isLight}
          isEn={isEn}
          L={L}
          currentSoundVolume={currentSoundVolume}
          handleVolumeChange={handleVolumeChange}
          currentSoundTheme={currentSoundTheme}
          handleSelectSoundTheme={handleSelectSoundTheme}
          selectedSoundTestTrigger={selectedSoundTestTrigger}
          setSelectedSoundTestTrigger={setSelectedSoundTestTrigger}
          playSoundEffect={playSoundEffect}
          currentHourlyChime={currentHourlyChime}
          handleHourlyChimeToggle={handleHourlyChimeToggle}
          soundFeedbackEnabled={soundFeedbackEnabled}
          setSoundFeedbackEnabled={setSoundFeedbackEnabled}
          onSoundFeedbackChange={onSoundFeedbackChange}
          showInAppToast={showInAppToast}
          panelBg={panelBg}
          inputFieldBg={inputFieldBg}
          primaryText={primaryText}
          subtleBtnBg={subtleBtnBg}
          subtleDivider={subtleDivider}
        />
      </div>

      {/* Top-Right Alarm Clock Options */}
      <div className="sm:col-span-2">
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
        />
      </div>

      {/* JSON Backup & Restore */}
      <div className="sm:col-span-2">
        <BackupRestoreCard
          L={L}
          isLight={isLight}
          panelClass={panelBg}
          primaryTextClass={primaryText}
          secondaryTextClass={secondaryText}
          subtleBtnClass={subtleBtnBg}
          onRestored={(msg) => showInAppToast(msg)}
        />
      </div>

      {/* Remote Control Tower Connection (Settings Only) */}
      <DesktopSettingsConnectionCard
        isLight={isLight}
        L={L}
        pairingState={pairingState}
        handleApprovePairing={handleApprovePairing}
        handleDeclinePairing={handleDeclinePairing}
        handleDisconnectPairing={handleDisconnectPairing}
        networkReceive={networkReceive}
        handleNetworkReceiveToggle={handleNetworkReceiveToggle}
        panelBg={panelBg}
        cardBg={cardBg}
        primaryText={primaryText}
        secondaryText={secondaryText}
        subtleBtnBg={subtleBtnBg}
        subtleDivider={subtleDivider}
      />

      {/* Official Creator & Channel Info */}
      <DesktopSettingsDeveloperCard
        isLight={isLight}
        isEn={isEn}
        L={L}
        panelBg={panelBg}
        primaryText={primaryText}
        secondaryText={secondaryText}
        subtleDivider={subtleDivider}
      />
    </div>
  );
};
