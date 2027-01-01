import React from 'react';
import { ChevronDown, Play, Volume2, VolumeX } from 'lucide-react';
import { SoundTheme, ThemeType } from '../../types';
import { soundEngine, SOUND_THEMES } from '../../utils/soundEngine';
import { AppLang, detectBrowserLanguage } from '../../utils/i18n';
import type { DraftSettingsState, SoundTestTrigger } from '../WebSettingsModal';

export interface WebSettingsGeneralSectionsProps {
  draftSettings: DraftSettingsState;
  setDraftSettings: React.Dispatch<React.SetStateAction<DraftSettingsState | null>>;
  lang: AppLang;
  langSource: 'auto' | 'manual';
  webSoundTestTrigger: SoundTestTrigger;
  setWebSoundTestTrigger: (tr: SoundTestTrigger) => void;
}

export const WebSettingsGeneralSections: React.FC<WebSettingsGeneralSectionsProps> = ({
  draftSettings,
  setDraftSettings,
  lang,
  langSource,
  webSoundTestTrigger,
  setWebSoundTestTrigger,
}) => {
  const activeLang = draftSettings.lang ?? lang;
  const activeLangSource = draftSettings.langSource ?? langSource;
  const previewDraftSound = (theme: SoundTheme, trigger: 'preview' | 'warningTick' | 'hourlyChime' | 'timerAlarm' | 'actionSuccess' | 'buttonClick') => {
    soundEngine.previewPlay(theme, trigger, draftSettings.soundVolume);
  };
  return (
    <>
      {/* 0. Language Auto-Detection & Manual Override */}
      <div className="flex flex-col gap-1.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">
            {lang === 'en' ? 'Display & Script Language' : '화면 및 생성 스크립트 언어'}
          </span>
          <span className="text-[10.5px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/30 font-mono">
            {activeLangSource === 'auto'
              ? lang === 'en' ? 'Auto-Detected' : '브라우저 자동 감지'
              : lang === 'en' ? 'Manual Selection' : '사용자 수동 설정'}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <button
            type="button"
            onClick={() => setDraftSettings({ ...draftSettings, lang: 'ko', langSource: 'manual' })}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
              activeLang === 'ko'
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:bg-gray-700'
            }`}
          >
            한국어 (KO)
          </button>
          <button
            type="button"
            onClick={() => setDraftSettings({ ...draftSettings, lang: 'en', langSource: 'manual' })}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
              activeLang === 'en'
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:bg-gray-700'
            }`}
          >
            English (EN)
          </button>
          <button
            type="button"
            onClick={() =>
              setDraftSettings({
                ...draftSettings,
                lang: detectBrowserLanguage().lang,
                langSource: 'auto',
              })
            }
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 cursor-pointer whitespace-nowrap shrink-0"
          >
            {lang === 'en' ? 'Auto Reset' : '자동 감지'}
          </button>
        </div>
      </div>

      {/* 1. Theme Selection */}
      <div className="flex flex-col gap-1.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">
          {lang === 'en' ? 'Theme Style (Pull-down)' : '테마 스타일 (풀다운)'}
        </span>
        <div className="relative mt-0.5">
          <select
            value={draftSettings.theme}
            onChange={(e) => setDraftSettings({ ...draftSettings, theme: e.target.value as ThemeType })}
            className="w-full bg-gray-800/90 border border-gray-700 hover:border-blue-500/70 rounded-lg px-3 py-2 text-xs font-bold text-gray-200 appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-8 shadow-inner"
          >
            <option value="dark" className="bg-gray-900">
              {lang === 'en' ? 'Fluent Dark (Modern Dark)' : '다크 (Fluent Dark - 현대적 어두운 테마)'}
            </option>
            <option value="gray" className="bg-gray-900">
              {lang === 'en' ? 'Simple Gray (Balanced Neutral Slate)' : '그레이 (Simple Gray - 차분한 뉴트럴 슬레이트)'}
            </option>
            <option value="white" className="bg-gray-900">
              {lang === 'en' ? 'Clean White (Bright Modern Minimalist)' : '화이트 (Clean White - 깔끔하고 밝은 미니멀 테마)'}
            </option>
            <option value="beige" className="bg-gray-900">
              {lang === 'en' ? 'Cozy Beige (Default Warm & Soft Amber)' : '베이지 (Cozy Beige - 기본 따뜻한 웜톤 테마)'}
            </option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* 2. Sound & Hourly Chime */}
      <div className="flex flex-col gap-2.5 p-3.5 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-emerald-400 flex items-center gap-1.5">
            {lang === 'en' ? 'Sound & Alerts (Soundbank)' : '효과음 & 알림 사운드 뱅크'}
          </span>
          <span className="text-[11px] font-mono font-bold text-emerald-300/80 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
            {draftSettings.soundVolume}% Vol
          </span>
        </div>

        <div className="flex items-center gap-3 bg-black/20 p-2 rounded-lg border border-gray-500/10">
          <button
            type="button"
            aria-pressed={draftSettings.soundVolume === 0}
            aria-label={
              draftSettings.soundVolume === 0
                ? lang === 'en' ? 'Unmute sound' : '음소거 해제'
                : lang === 'en' ? 'Mute sound' : '음소거'
            }
            onClick={() => {
              const newVol = draftSettings.soundVolume === 0 ? 80 : 0;
              setDraftSettings({ ...draftSettings, soundVolume: newVol });
            }}
            className="p-1 rounded hover:bg-white/10 text-gray-300 text-xs font-bold"
            title={lang === 'en' ? 'Mute / Unmute' : '음소거 / 해제'}
          >
            {draftSettings.soundVolume === 0 ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            )}
          </button>
          <input
            type="range"
            aria-label={lang === 'en' ? 'Sound volume' : '효과음 볼륨'}
            min="0"
            max="100"
            step="5"
            value={draftSettings.soundVolume}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              setDraftSettings({ ...draftSettings, soundVolume: val });
            }}
            className="w-full accent-emerald-500 cursor-pointer h-1.5 bg-gray-700 rounded-lg"
          />
          <span className="text-[11px] font-mono text-gray-300 min-w-[32px] text-right">
            {draftSettings.soundVolume}%
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-gray-300 font-semibold">
            <span>
              {lang === 'en' ? 'Sound Theme Preset (Pull-down):' : '알림음 테마 선택 (드롭다운 / 풀다운):'}
            </span>
            <span className="text-[10px] text-emerald-400 font-mono">
              {lang === 'en'
                ? SOUND_THEMES.find((t) => t.id === draftSettings.soundTheme)?.nameEn
                : SOUND_THEMES.find((t) => t.id === draftSettings.soundTheme)?.nameKo}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <select
                value={draftSettings.soundTheme}
                onChange={(e) => {
                  const newTh = e.target.value as SoundTheme;
                  setDraftSettings({ ...draftSettings, soundTheme: newTh });
                  previewDraftSound(newTh, 'preview');
                }}
                className="w-full bg-gray-800/90 border border-gray-700 hover:border-emerald-500/70 rounded-lg px-3 py-2 text-xs font-bold text-gray-100 appearance-none focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer pl-8 pr-8 shadow-inner"
              >
                {SOUND_THEMES.map((th) => (
                  <option key={th.id} value={th.id} className="bg-gray-900 text-gray-100 py-1 font-medium">
                    {lang === 'en' ? th.nameEn : th.nameKo} ({th.id}) - {lang === 'en' ? th.descEn : th.descKo}
                  </option>
                ))}
              </select>
              <Volume2 className="w-3.5 h-3.5 text-emerald-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <button
              type="button"
              onClick={() => previewDraftSound(draftSettings.soundTheme, 'timerAlarm')}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow shrink-0"
              title={lang === 'en' ? 'Play Test Selected Alarm Sound' : '선택된 알림음 즉시 테스트 재생'}
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>{lang === 'en' ? 'Play Test' : 'Play Test (테스트 재생)'}</span>
            </button>
          </div>
          <div className="text-[10px] text-gray-400 pl-1">
            {lang === 'en'
              ? SOUND_THEMES.find((t) => t.id === draftSettings.soundTheme)?.descEn
              : SOUND_THEMES.find((t) => t.id === draftSettings.soundTheme)?.descKo}
          </div>
        </div>

        <div className="bg-black/20 p-2.5 rounded-lg border border-gray-500/10 space-y-1.5">
          <span className="text-[11px] text-gray-300 font-bold flex items-center gap-1">
            {lang === 'en' ? 'Sound Trigger Preview Test (Pull-down):' : '상황별 알림음 동작 테스트 (풀다운):'}
          </span>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <select
                value={webSoundTestTrigger}
                onChange={(e) => setWebSoundTestTrigger(e.target.value as SoundTestTrigger)}
                className="w-full bg-gray-800/90 border border-gray-700 hover:border-blue-500/70 rounded-lg px-3 py-2 text-xs text-gray-200 appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-8 font-medium shadow-inner"
              >
                <option value="preview" className="bg-gray-900">
                  1. {lang === 'en' ? 'Theme Signature Preview' : '테마 대표 시그니처 톤 (미리듣기)'}
                </option>
                <option value="warningTick" className="bg-gray-900">
                  2. {lang === 'en' ? '10s Countdown Warning Tick' : '10초 카운트다운 틱 경고음 (Tick)'}
                </option>
                <option value="hourlyChime" className="bg-gray-900">
                  3. {lang === 'en' ? 'Hourly Clock Chime (00 Min)' : '매시 정각 시계탑 차임벨 (00분 정각)'}
                </option>
                <option value="timerAlarm" className="bg-gray-900">
                  4. {lang === 'en' ? 'Timer Alarm / Finish Alert' : '타이머 만료 알람 경보음 (Alarm)'}
                </option>
                <option value="actionSuccess" className="bg-gray-900">
                  5. {lang === 'en' ? 'Operation Success Chime' : '전원 명령 실행 및 작업 완료음'}
                </option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <button
              type="button"
              onClick={() => previewDraftSound(draftSettings.soundTheme, webSoundTestTrigger)}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow shrink-0"
            >
              <Play className="w-3 h-3 fill-white" />
              <span>{lang === 'en' ? 'Test Play' : '테스트 재생'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10 mt-1">
          <div className="flex flex-col">
            <span className="text-[10px] text-gray-300 flex items-center gap-1 font-medium">
              {lang === 'en' ? 'UI Sound Effects & Button Feedback' : 'UI 조작 및 버튼 클릭 효과음 (피드백)'}
            </span>
            <span className="text-[9px] text-gray-400 pl-4">
              {lang === 'en'
                ? 'Plays pleasant acoustic click sounds on button presses and actions.'
                : '버튼 클릭, 타이머 제어, 스케줄 작업 등록 시 상황별 효과음을 재생합니다.'}
            </span>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draftSettings.soundFeedbackEnabled}
              onChange={(e) => {
                setDraftSettings({ ...draftSettings, soundFeedbackEnabled: e.target.checked });
                if (e.target.checked) previewDraftSound(draftSettings.soundTheme, 'buttonClick');
              }}
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10 mt-1">
          <span className="text-[10px] text-gray-300 flex items-center gap-1">
            {lang === 'en' ? 'Hourly Chime Notification (Every 00 Min)' : '매 정각 알림 기능 (시계 종소리)'}
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draftSettings.hourlyChime}
              onChange={(e) => setDraftSettings({ ...draftSettings, hourlyChime: e.target.checked })}
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10">
          <span className="text-[10px] text-gray-300 flex items-center gap-1">
            {lang === 'en'
              ? 'Tray Briefing for Today Tasks on Startup'
              : '컴퓨터 부팅/시작 시 오늘 예약 작업 트레이 브리핑'}
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draftSettings.startupTasksAlert}
              onChange={(e) => setDraftSettings({ ...draftSettings, startupTasksAlert: e.target.checked })}
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10">
          <div className="flex flex-col">
            <span className="text-[10px] text-gray-300 flex items-center gap-1 font-medium">
              {lang === 'en'
                ? 'Low Battery Alert (<15%) on Active Timer'
                : '타이머 가동 중 배터리 15% 이하 시 지속적 알림(토스트)'}
            </span>
            <span className="text-[9px] text-gray-400 pl-4">
              {lang === 'en'
                ? 'Shows a persistent warning toast prompting AC power connection if battery drops below 15%.'
                : '타이머 또는 전원 예약 가동 중 배터리가 15% 이하로 떨어지면 충전기 연결을 유도하는 지속형 토스트를 표시합니다.'}
            </span>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={draftSettings.lowBatteryAlert}
              onChange={(e) => setDraftSettings({ ...draftSettings, lowBatteryAlert: e.target.checked })}
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-amber-600"></div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2 border-t border-gray-500/10">
          <div className="flex flex-col">
            <span className="text-[10px] text-gray-300 flex items-center gap-1 font-medium">
              {lang === 'en'
                ? 'Smart Power Saving Mode (<20% Battery)'
                : '스마트 절전 모드 (배터리 20% 이하 시 자동 절전)'}
            </span>
            <span className="text-[9px] text-gray-400 pl-4">
              {lang === 'en'
                ? 'Automatically reduces widget opacity and dims background animations when battery drops below 20% to conserve power.'
                : '배터리 잔량이 20% 이하로 떨어지면 위젯 투명도를 자동으로 낮추고 배경 애니메이션을 어둡게 감쇠하여 배터리 소모를 억제합니다.'}
            </span>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={draftSettings.powerSavingMode}
              onChange={(e) => setDraftSettings({ ...draftSettings, powerSavingMode: e.target.checked })}
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>
      </div>
    </>
  );
};
