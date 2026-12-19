import React, { useEffect } from 'react';
import {
  Download,
  ExternalLink,
  Play,
  Settings,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  COPYRIGHT_OWNER,
  DEVELOPER_NAME,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  SoundTheme,
  ThemeType,
} from '../types';
import { SOUND_THEMES } from '../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import { AlarmClockOptionsCard } from './AlarmClockOptionsCard';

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
}

export interface DesktopSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenUpdateModal: () => void;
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
          {/* 0. Display Language */}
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
                  currentLang === 'ko'
                    ? 'bg-blue-600 text-white border-blue-500'
                    : subtleBtnBg
                }`}
              >
                한국어 (KO)
              </button>
              <button
                type="button"
                onClick={() => onLangSwitch('en')}
                className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  currentLang === 'en'
                    ? 'bg-blue-600 text-white border-blue-500'
                    : subtleBtnBg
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
              <input
                type="checkbox"
                checked={autoStart}
                onChange={(e) => onAutoStartChange(e.target.checked)}
              />
              <span>
                {L(
                  'Windows 시작 시 자동 실행 (레지스트리 Run 키)',
                  'Run automatically at Windows startup (Registry)'
                )}
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={bootToTray}
                onChange={(e) => onBootToTrayChange(e.target.checked)}
              />
              <span>
                {L(
                  '부팅 시 화면 표시 없이 트레이로 바로 숨기기',
                  'Start silently minimized to system tray on boot'
                )}
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={minimizeToTray}
                onChange={(e) => onMinimizeToTrayChange(e.target.checked)}
              />
              <span>
                {L(
                  '최소화 버튼 클릭 시 작업표시줄 대신 트레이로 숨김',
                  'Hide to system tray instead of taskbar when minimized'
                )}
              </span>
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
            title={L('1-1. 알람 시계 (우측 상단)', '1-1. Alarm Clock (Top-Right)')}
          />

          <div className={`${panelBg} p-3 rounded space-y-2 border`}>
            <span className={`font-bold block ${primaryText}`}>
              {L('2. 강제 닫기 플래그 (/f)', '2. Force Close Flag (/f)')}
            </span>
            <label
              className={`flex items-center gap-2 cursor-pointer font-bold ${
                isLight ? 'text-emerald-700' : 'text-emerald-400'
              }`}
            >
              <input
                type="checkbox"
                checked={forceClose}
                onChange={(e) => onForceCloseChange(e.target.checked)}
              />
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
                <span
                  className={`text-[10.5px] font-mono ${
                    isLight ? 'text-emerald-700' : 'text-emerald-400'
                  }`}
                >
                  FP #{secretStatus.fingerprint.slice(0, 6)} ({secretStatus.secretLength}B)
                </span>
              )}
            </div>
            <label
              className={`flex items-center gap-2 cursor-pointer font-bold ${
                isLight ? 'text-blue-700' : 'text-blue-400'
              }`}
            >
              <input
                type="checkbox"
                checked={networkReceive}
                onChange={(e) => onNetworkReceiveToggle(e.target.checked)}
              />
              <span>
                {L('TCP 9988 포트 원격 스케줄 수신 활성화', 'Enable TCP 9988 remote command listener')}
              </span>
            </label>
            <div className="flex items-center gap-2 pt-1">
              <span className={secondaryText}>{L('사이트 시크릿 변경:', 'Update Site Secret:')}</span>
              <input
                type="password"
                value={settingsSecretDraft}
                onChange={(e) => onSettingsSecretDraftChange(e.target.value)}
                placeholder={
                  secretStatus?.configured
                    ? L('변경 시 새 8자+ 키 입력 (비워두면 유지)', 'Enter 8+ chars to rotate (leave blank to keep)')
                    : L('공용 HMAC 사이트 시크릿 (8자+)', 'Shared HMAC Site Secret (8+ chars)')
                }
                className={`border px-2 py-1 rounded font-mono flex-1 text-xs ${inputFieldBg}`}
              />
            </div>
          </div>

          {/* 4. Sound & Alert Themes */}
          <div className={`${panelBg} p-3 rounded space-y-3 border`}>
            <div className="flex items-center justify-between">
              <div
                className={`flex items-center gap-1.5 font-bold ${
                  isLight ? 'text-emerald-700' : 'text-emerald-400'
                }`}
              >
                <Volume2 className={`w-4 h-4 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} />
                <span>{L('4. 알림 효과음 사운드 뱅크', '4. Sound Alert Bank')}</span>
              </div>
              <span
                className={`text-[10px] px-2 py-0.5 rounded border font-mono ${
                  isLight
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
                }`}
              >
                {isEn
                  ? SOUND_THEMES.find((t) => t.id === currentSoundTheme)?.nameEn || 'Classic Bell'
                  : SOUND_THEMES.find((t) => t.id === currentSoundTheme)?.nameKo || '클래식 벨'}
              </span>
            </div>

            {/* Master Volume Controller */}
            <div className={`${cardBg} p-2.5 rounded border space-y-2`}>
              <div className="flex items-center justify-between text-xs">
                <span className={`font-semibold flex items-center gap-1.5 ${primaryText}`}>
                  {currentSoundVolume === 0 ? (
                    <VolumeX className="w-4 h-4 text-rose-500" />
                  ) : currentSoundVolume < 50 ? (
                    <Volume1 className="w-4 h-4 text-amber-500" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-emerald-500" />
                  )}
                  <span>{L('마스터 볼륨 (Master Volume)', 'Master Volume')}</span>
                </span>
                <span
                  className={`font-mono tabular-nums font-bold text-sm ${
                    isLight ? 'text-emerald-700' : 'text-emerald-400'
                  }`}
                >
                  {currentSoundVolume}%
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const newVol = currentSoundVolume === 0 ? 80 : 0;
                    onVolumeChange(newVol);
                    if (newVol > 0) playSoundEffect('buttonClick');
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                >
                  {currentSoundVolume === 0 ? L('음소거 해제', 'Unmute') : L('음소거', 'Mute')}
                </button>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={currentSoundVolume}
                  onChange={(e) => onVolumeChange(parseInt(e.target.value, 10))}
                  className="flex-1 accent-emerald-500 cursor-pointer h-1.5 bg-slate-500/30 rounded-lg"
                />
              </div>

              <div className={`flex items-center justify-between gap-1 pt-1 border-t ${subtleDivider}`}>
                <span className={`text-[10px] font-medium ${secondaryText}`}>
                  {L('빠른 볼륨:', 'Quick Presets:')}
                </span>
                <div className="flex items-center gap-1">
                  {[0, 30, 50, 80, 100].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        onVolumeChange(v);
                        if (v > 0) playSoundEffect('buttonClick');
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums font-bold transition-colors cursor-pointer border ${
                        currentSoundVolume === v
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : subtleBtnBg
                      }`}
                    >
                      {v}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Sound Theme Selection */}
            <div className="space-y-1.5">
              <div className={`flex items-center justify-between text-[11px] font-semibold ${primaryText}`}>
                <span>{L('알림음 테마 선택:', 'Select Alert Sound Theme:')}</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={currentSoundTheme}
                  onChange={(e) => onSelectSoundTheme(e.target.value as SoundTheme)}
                  className={`flex-1 border rounded px-2.5 py-2 text-xs font-bold cursor-pointer ${inputFieldBg}`}
                >
                  {SOUND_THEMES.map((th) => (
                    <option key={th.id} value={th.id}>
                      {isEn ? `${th.nameEn} - ${th.descEn}` : `${th.nameKo} (${th.nameEn}) - ${th.descKo}`}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    playSoundEffect('timerAlarm');
                    const selected = SOUND_THEMES.find((t) => t.id === currentSoundTheme);
                    showInAppToast(
                      L(
                        `[${selected?.nameKo}] 알림음 사운드 테스트 재생`,
                        `Playing [${selected?.nameEn}] sound preview`
                      )
                    );
                  }}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3 fill-white" />
                  <span>{L('테스트 재생', 'Play Test')}</span>
                </button>
              </div>
            </div>

            {/* Situational Sound Audition */}
            <div className={`${cardBg} p-2.5 rounded border space-y-2`}>
              <div className={`flex items-center justify-between text-xs font-semibold ${primaryText}`}>
                <span>{L('상황별 효과음 테스트:', 'Situational Sound Audition:')}</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={selectedSoundTestTrigger}
                  onChange={(e) =>
                    onSelectedSoundTestTriggerChange(e.target.value as DesktopSoundTestTrigger)
                  }
                  className={`flex-1 border rounded px-2.5 py-2 text-xs cursor-pointer font-medium ${inputFieldBg}`}
                >
                  <option value="preview">{L('1. 테마 대표 시그니처 톤', '1. Signature Theme Tone')}</option>
                  <option value="warningTick">{L('2. 10초 카운트다운 틱 경고음', '2. 10-Second Countdown Tick')}</option>
                  <option value="hourlyChime">{L('3. 매시 정각 시계탑 차임벨', '3. Hourly Bell Tower Chime')}</option>
                  <option value="timerAlarm">{L('4. 타이머 만료 알람 경보음', '4. Timer Expiration Alarm')}</option>
                  <option value="actionSuccess">{L('5. 명령 완료 성공음', '5. Command Success Chime')}</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    playSoundEffect(selectedSoundTestTrigger);
                    const labels: Record<string, string> = {
                      preview: L('테마 대표 시그니처 톤', 'Signature Tone'),
                      warningTick: L('10초 카운트다운 틱 경고음', '10s Warning Tick'),
                      hourlyChime: L('정각 시계탑 차임벨', 'Hourly Chime'),
                      timerAlarm: L('타이머 만료 알람 경보음', 'Timer Alarm'),
                      actionSuccess: L('명령 실행 및 성공음', 'Action Success'),
                    };
                    showInAppToast(
                      `[${labels[selectedSoundTestTrigger] || selectedSoundTestTrigger}] ${L('재생', 'Played')}`
                    );
                  }}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3 fill-white" />
                  <span>{L('테스트 재생', 'Audition')}</span>
                </button>
              </div>
            </div>

            <div className={`space-y-1.5 pt-1 border-t ${subtleDivider}`}>
              <label className={`flex items-center justify-between cursor-pointer py-1 ${primaryText}`}>
                <span className="text-xs">
                  {L('매시 정각 시계탑 차임벨 (00분 00초) 알림', 'Hourly Top-of-Hour Chime (00m 00s)')}
                </span>
                <input
                  type="checkbox"
                  checked={currentHourlyChime}
                  onChange={(e) => onHourlyChimeToggle(e.target.checked)}
                  className="rounded border-slate-400 text-emerald-600 focus:ring-0 w-4 h-4 cursor-pointer"
                />
              </label>
              <label className={`flex items-center justify-between cursor-pointer py-1 ${primaryText}`}>
                <span className="text-xs">
                  {L('버튼 클릭 및 조작 인터랙션 효과음', 'Interactive Button Click Sound Feedback')}
                </span>
                <input
                  type="checkbox"
                  checked={soundFeedbackEnabled}
                  onChange={(e) => onSoundFeedbackToggle(e.target.checked)}
                  className="rounded border-slate-400 text-emerald-600 focus:ring-0 w-4 h-4 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* 5. Smart Power Saving Mode */}
          <div className={`${panelBg} p-3 rounded space-y-2 border`}>
            <div className="flex items-center justify-between">
              <span className={`font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                {L('5. 스마트 절전 모드 (배터리 20% 이하 감지)', '5. Smart Eco Mode (<20% Battery Auto Dim)')}
              </span>
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={powerSavingToggle}
                  onChange={(e) => onPowerSavingToggle(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>
            <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
              {L(
                '배터리 잔량이 20% 이하로 떨어지면 플로팅 위젯의 투명도를 자동으로 낮추고 배터리 방전을 지연시킵니다.',
                'Automatically dims floating widgets when battery drops below 20%.'
              )}
            </div>
          </div>

          {/* 6. Auto-Lock Desktop Session on Idle */}
          <div className={`${panelBg} p-3 rounded space-y-2 border`}>
            <div className="flex items-center justify-between">
              <span className={`font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                {L('6. 타이머 가동 중 자동 화면 잠금 (Auto-Lock)', '6. Auto-Lock Desktop Session on Idle')}
              </span>
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={idleLockEnabled}
                  onChange={(e) => onIdleLockToggle(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
            <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
              {L(
                '타이머 가동 중 지정된 시간 동안 입력이 없으면 Windows 세션을 자동으로 잠급니다(Win + L).',
                'Automatically locks Windows session (Win + L) after idle timeout while a timer is active.'
              )}
            </div>
            <div className={`flex items-center justify-between gap-2 pt-1 border-t ${subtleDivider}`}>
              <span className={`text-xs ${secondaryText}`}>{L('유휴 감지 시간:', 'Idle Timeout:')}</span>
              <select
                value={idleLockMinutes}
                onChange={(e) => onIdleLockMinutesChange(parseInt(e.target.value, 10))}
                disabled={!idleLockEnabled}
                className={`text-xs font-semibold rounded px-2.5 py-1 border cursor-pointer ${inputFieldBg} ${
                  !idleLockEnabled ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                <option value="1">{L('1분 (1 min)', '1 min')}</option>
                <option value="2">{L('2분 (2 mins)', '2 mins')}</option>
                <option value="3">{L('3분 (3 mins)', '3 mins')}</option>
                <option value="5">{L('5분 (5 mins - 기본)', '5 mins (Default)')}</option>
                <option value="10">{L('10분 (10 mins)', '10 mins')}</option>
                <option value="15">{L('15분 (15 mins)', '15 mins')}</option>
                <option value="30">{L('30분 (30 mins)', '30 mins')}</option>
              </select>
            </div>
          </div>

          {/* 7. Real-time Update Section */}
          <div className={`p-3 rounded space-y-2 border ${panelBg}`}>
            <div className="flex items-center justify-between">
              <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-300'}`}>
                <Download className="w-3.5 h-3.5" />
                <span>{L('7. GitHub 실시간 업데이트 & 버전 정보', '7. GitHub Live Updates & Version Info')}</span>
              </span>
              <span className={`font-mono tabular-nums font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                v{APP_VERSION}
              </span>
            </div>
            <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
              {L(
                'GitHub 공식 저장소의 최신 버전 태그와 배포 인스톨러(.exe)를 비교하고 안전하게 업데이트합니다.',
                'Compare installed version with official GitHub releases and download verified installers.'
              )}
            </div>
            <button
              type="button"
              onClick={onOpenUpdateModal}
              className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{L('업데이트 확인 및 릴리스 노트 열기', 'Check for Updates & Open Release Notes')}</span>
            </button>
          </div>

          {/* 8. Developer & Official Channels */}
          <div className={`p-3 rounded space-y-1.5 border ${panelBg}`}>
            <div className={`flex items-center justify-between pb-1 border-b ${subtleDivider}`}>
              <span className={`font-bold ${primaryText}`}>
                {L('8. 제작자 및 공식 채널 안내', '8. Developer & Official Channels')}
              </span>
              <span className={`font-semibold ${primaryText}`}>{DEVELOPER_NAME}</span>
            </div>
            <div className="space-y-1 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className={secondaryText}>{L('개발자 / 저작권:', 'Developer / Copyright:')}</span>
                <span className={`font-semibold ${primaryText}`}>
                  {DEVELOPER_NAME} / {COPYRIGHT_OWNER}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={secondaryText}>{L('소속회사:', 'Company:')}</span>
                <span className={`font-semibold ${primaryText}`}>
                  {isEn ? `${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : COMPANY_NAME_KO}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={secondaryText}>{L('GitHub 저장소:', 'GitHub Repository:')}</span>
                <a
                  href={GITHUB_PROFILE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 hover:underline font-mono ${
                    isLight ? 'text-blue-700' : 'text-blue-400'
                  }`}
                >
                  <span>{GITHUB_PROFILE_URL}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={secondaryText}>{L('공식 구글 블로그:', 'Official Google Blog:')}</span>
                <a
                  href={OFFICIAL_BLOG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 hover:underline font-mono ${
                    isLight ? 'text-blue-700' : 'text-blue-400'
                  }`}
                >
                  <span>{OFFICIAL_BLOG_URL}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={secondaryText}>{L('소속:', 'Affiliation:')}</span>
                <a
                  href={COMPANY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 hover:underline font-mono ${
                    isLight ? 'text-blue-700' : 'text-blue-400'
                  }`}
                >
                  <span>{COMPANY_URL}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            </div>
          </div>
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
                      body: JSON.stringify({ siteSecret: candidate }),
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
