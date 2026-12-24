import React from 'react';
import { Play, Volume1, Volume2, VolumeX } from 'lucide-react';
import { SoundTheme } from '../../types';
import { SOUND_THEMES } from '../../utils/soundEngine';
import type { DesktopSoundTestTrigger, DesktopSoundTrigger } from '../DesktopSettingsModal';

export interface DesktopSettingsSoundSectionProps {
  L: (ko: string, en: string) => string;
  isEn: boolean;
  isLight: boolean;
  panelBg: string;
  cardBg: string;
  primaryText: string;
  secondaryText: string;
  inputFieldBg: string;
  subtleBtnBg: string;
  subtleDivider: string;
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
  showInAppToast: (msg: string) => void;
}

export const DesktopSettingsSoundSection: React.FC<DesktopSettingsSoundSectionProps> = ({
  L,
  isEn,
  isLight,
  panelBg,
  cardBg,
  primaryText,
  secondaryText,
  inputFieldBg,
  subtleBtnBg,
  subtleDivider,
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
  showInAppToast,
}) => {
  return (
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
  );
};
