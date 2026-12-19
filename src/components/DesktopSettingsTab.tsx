import React from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Link2,
  Play,
  Unlink,
  Volume2,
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
  PairingState,
  SoundTheme,
  ThemeType,
} from '../types';
import { SOUND_THEMES } from '../utils/soundEngine';
import type { AppLang } from '../utils/i18n';
import { isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import { invokeCppHostRpc } from '../utils/cppWebViewBridge';
import type { AlarmClockSettings } from '../utils/alarmClockHelpers';
import { AlarmClockOptionsCard } from './AlarmClockOptionsCard';
import type { SoundTestTrigger } from './WebSettingsModal';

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
          <p className={`text-[11px] leading-relaxed ${secondaryText}`}>
            {L(
              '최신 버전이 출시되었는지 확인하고 간편하게 업데이트를 진행합니다.',
              'Check for the latest release and update safely.'
            )}
          </p>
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
        <div className={`p-3 rounded-lg space-y-2.5 border h-full flex flex-col justify-between ${panelBg}`}>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className={`font-bold flex items-center gap-1.5 ${primaryText}`}>
                <Volume2 className="w-4 h-4 text-emerald-500" />
                <span>{L('알림음 및 사운드 볼륨', 'Alert Sound & Volume')}</span>
              </span>
              <span className={`font-mono tabular-nums font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                {currentSoundVolume}%
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const newVol = currentSoundVolume === 0 ? 80 : 0;
                  handleVolumeChange(newVol);
                  if (newVol > 0) playSoundEffect('buttonClick');
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              >
                {currentSoundVolume === 0 ? L('해제', 'Unmute') : L('음소거', 'Mute')}
              </button>
              <input
                type="range"
                min="0"
                max="100"
                value={currentSoundVolume}
                onChange={(e) => handleVolumeChange(parseInt(e.target.value, 10))}
                className="flex-1 accent-emerald-500 cursor-pointer h-1.5"
              />
              {isCppWebView2Runtime() && (
                <button
                  type="button"
                  onClick={() => {
                    void invokeCppHostRpc<{ ok: boolean; muted?: boolean }>('set_system_mute', {
                      muted: currentSoundVolume > 0,
                    }).then(res => {
                      if (res?.ok) {
                        showInAppToast(
                          res.muted
                            ? L('Windows OS 마스터 오디오가 음소거되었습니다.', 'Windows OS master audio muted.')
                            : L('Windows OS 마스터 오디오 음소거가 해제되었습니다.', 'Windows OS master audio unmuted.')
                        );
                      }
                    });
                  }}
                  className={`px-2 py-1 rounded text-[10.5px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                  title={L('AudioDimmerNative Core Audio 마스터 음소거 전환', 'Toggle Windows OS master mute via AudioDimmerNative')}
                >
                  {L('OS 음소거', 'OS Mute')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              {[0, 30, 50, 80, 100].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    handleVolumeChange(v);
                    if (v > 0) playSoundEffect('buttonClick');
                  }}
                  className={`flex-1 py-0.5 rounded text-[10.5px] font-mono tabular-nums font-bold cursor-pointer border ${
                    currentSoundVolume === v
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : subtleBtnBg
                  }`}
                >
                  {v}%
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 pt-1">
              <select
                value={currentSoundTheme}
                onChange={(e) => handleSelectSoundTheme(e.target.value as SoundTheme)}
                className={`flex-1 border rounded px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${inputFieldBg}`}
              >
                {SOUND_THEMES.map((th) => (
                  <option key={th.id} value={th.id}>
                    {isEn ? `${th.nameEn} - ${th.descEn}` : `${th.nameKo} (${th.nameEn})`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => playSoundEffect('timerAlarm')}
                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-3 h-3 fill-white" />
                <span>{L('테스트', 'Test')}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={selectedSoundTestTrigger}
                onChange={(e) => setSelectedSoundTestTrigger(e.target.value as SoundTestTrigger)}
                className={`flex-1 border rounded px-2.5 py-1.5 text-xs cursor-pointer ${inputFieldBg}`}
              >
                <option value="preview">{L('1. 테마 대표 시그니처 톤', '1. Signature Theme Tone')}</option>
                <option value="warningTick">{L('2. 10초 카운트다운 틱 경고음', '2. 10-Second Warning Tick')}</option>
                <option value="hourlyChime">{L('3. 매시 정각 시계탑 차임벨', '3. Hourly Chime')}</option>
                <option value="timerAlarm">{L('4. 타이머 만료 알람 경보음', '4. Expiration Alarm')}</option>
                <option value="actionSuccess">{L('5. 명령 완료 성공음', '5. Action Success Chime')}</option>
              </select>
              <button
                type="button"
                onClick={() => playSoundEffect(selectedSoundTestTrigger)}
                className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-3 h-3 fill-white" />
                <span>{L('재생', 'Play')}</span>
              </button>
            </div>
          </div>

          <div className={`space-y-1.5 pt-2.5 border-t text-[11px] ${subtleDivider}`}>
            <label className="flex items-center justify-between cursor-pointer">
              <span>{L('매시 정각 시계탑 차임벨 알림', 'Hourly Top-of-Hour Chime')}</span>
              <input
                type="checkbox"
                checked={currentHourlyChime}
                onChange={(e) => handleHourlyChimeToggle(e.target.checked)}
                className="rounded cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>{L('버튼 클릭 인터랙션 효과음', 'Button Click Sound Feedback')}</span>
              <input
                type="checkbox"
                checked={soundFeedbackEnabled}
                onChange={(e) => {
                  setSoundFeedbackEnabled(e.target.checked);
                  onSoundFeedbackChange?.(e.target.checked);
                  try { localStorage.setItem('power_sound_feedback', e.target.checked ? 'true' : 'false'); } catch {}
                  if (e.target.checked) playSoundEffect('buttonClick');
                }}
                className="rounded cursor-pointer"
              />
            </label>
          </div>
        </div>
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

      {/* Remote Control Tower Connection (Settings Only) */}
      <div className={`sm:col-span-2 p-3 rounded-lg border space-y-2.5 ${panelBg}`}>
        <div className={`flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b ${subtleDivider}`}>
          <span className={`font-bold flex items-center gap-1.5 ${primaryText}`}>
            <Link2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>{L('원격 관제 연결', 'Remote Control Connection')}</span>
          </span>
          <span
            className={`text-[11px] font-mono tabular-nums ${
              pairingState?.paired || pairingState?.samePcLinked
                ? isLight ? 'text-emerald-700 font-semibold' : 'text-emerald-400 font-semibold'
                : secondaryText
            }`}
          >
            {pairingState?.samePcLinked
              ? L('동일 PC 관제 타워와 자동 연동됨', 'Auto-linked to local Control Tower')
              : pairingState?.paired
              ? `${pairingState.schedulerHostname || 'PowerNetworkScheduler'} (${pairingState.schedulerIp || '-'}) · ${
                  pairingState.sessionConnected
                    ? L('상시 연결됨', 'Session Active')
                    : L('연결 대기', 'Standby')
                }`
              : L('미연결 (대기 중)', 'Not Connected (Standby)')}
          </span>
        </div>

        {pairingState?.pendingRequest?.active && (
          <div className={`border rounded p-2.5 flex flex-wrap items-center justify-between gap-2.5 ${cardBg}`}>
            <div className="space-y-0.5 min-w-0">
              <div className={`font-bold text-[11.5px] ${primaryText}`}>
                {L('관제 타워 연결 승인 요청이 도착했습니다', 'Control Tower Pairing Request')}
              </div>
              <div className={`text-[11px] font-mono tabular-nums ${secondaryText}`}>
                {pairingState.pendingRequest.schedulerHostname} ({pairingState.pendingRequest.schedulerIp}) ·{' '}
                {L('확인 코드', 'SAS Code')}:{' '}
                <strong className={`text-sm tracking-widest ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                  {pairingState.pendingRequest.sasCode}
                </strong>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleApprovePairing(pairingState.pendingRequest!.reqId)}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{L('연결 승인', 'Approve')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeclinePairing(pairingState.pendingRequest!.reqId)}
                className={`px-3 py-1.5 font-bold rounded border text-[11px] cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              >
                {L('거절', 'Decline')}
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 cursor-pointer text-[11px]">
            <input
              type="checkbox"
              checked={networkReceive}
              onChange={(e) => handleNetworkReceiveToggle(e.target.checked)}
              className="rounded cursor-pointer"
            />
            <span className={secondaryText}>
              {L('원격 전원 및 스케줄 제어 수신 허용', 'Allow remote power & schedule control')}
            </span>
          </label>

          {(pairingState?.paired || pairingState?.samePcLinked) && isCppWebView2Runtime() && (
            <button
              type="button"
              onClick={handleDisconnectPairing}
              className={`px-2.5 py-1 rounded border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                isLight ? 'bg-red-50 border-red-300 hover:bg-red-100 text-red-700' : 'bg-red-600/20 border-red-500/40 hover:bg-red-600/30 text-red-300'
              }`}
            >
              <Unlink className="w-3 h-3" />
              <span>{L('연결 해제', 'Disconnect')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Official Creator & Channel Info */}
      <div className={`sm:col-span-2 p-3 rounded-lg border space-y-2 ${panelBg}`}>
        <div className={`flex items-center justify-between pb-1.5 border-b ${subtleDivider}`}>
          <span className={`font-bold ${primaryText}`}>
            {L('[제작자 및 공식 채널 안내]', '[Developer & Official Channels]')}
          </span>
          <span className={`text-[11px] font-mono ${secondaryText}`}>v{APP_VERSION}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('개발자', 'Developer')}</span>
            <span className={`font-semibold ${primaryText}`}>{DEVELOPER_NAME}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('저작권', 'Copyright')}</span>
            <span className={`font-semibold ${primaryText}`}>{COPYRIGHT_OWNER}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('소속회사', 'Company')}</span>
            <span className={`font-semibold ${primaryText}`}>
              {isEn ? `${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : COMPANY_NAME_KO}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('소속', 'Website')}</span>
            <a
              href={COMPANY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
            >
              <span>{COMPANY_URL}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('GitHub 저장소', 'GitHub Repo')}</span>
            <a
              href={GITHUB_PROFILE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
            >
              <span>{GITHUB_PROFILE_URL}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('공식 구글 블로그', 'Official Blog')}</span>
            <a
              href={OFFICIAL_BLOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
            >
              <span>{OFFICIAL_BLOG_URL}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
