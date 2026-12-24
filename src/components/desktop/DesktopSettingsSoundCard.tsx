import React from 'react';
import { Play, Volume2 } from 'lucide-react';
import type { SoundTheme } from '../../types';
import { SOUND_THEMES } from '../../utils/soundEngine';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../../utils/cppWebViewBridge';
import type { SoundTestTrigger } from '../WebSettingsModal';

export interface DesktopSettingsSoundCardProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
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
  showInAppToast: (msg: string) => void;
  panelBg: string;
  inputFieldBg: string;
  primaryText: string;
  subtleBtnBg: string;
  subtleDivider: string;
}

export const DesktopSettingsSoundCard: React.FC<DesktopSettingsSoundCardProps> = ({
  isLight,
  isEn,
  L,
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
  showInAppToast,
  panelBg,
  inputFieldBg,
  primaryText,
  subtleBtnBg,
  subtleDivider,
}) => {
  return (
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
  );
};
