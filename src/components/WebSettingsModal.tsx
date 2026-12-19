import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Palette, X, ChevronDown, Volume2, VolumeX, Play } from 'lucide-react';
import { APP_VERSION, SoundTheme, ThemeType } from '../types';
import { soundEngine, SOUND_THEMES } from '../utils/soundEngine';
import { CompactWidgetDesign } from './CompactWidget';
import { AppLang } from '../utils/i18n';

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
}) => {
  const [webSoundTestTrigger, setWebSoundTestTrigger] = useState<SoundTestTrigger>('preview');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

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
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          {/* Modal Body */}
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
            {/* Header */}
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

            {/* Body */}
            <div className="flex flex-col gap-3 max-h-[460px] overflow-y-auto pr-1">
              {/* 0. Language Auto-Detection & Manual Override */}
              <div className="flex flex-col gap-1.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">
                    {lang === 'en' ? 'Display & Script Language' : '화면 및 생성 스크립트 언어'}
                  </span>
                  <span className="text-[10.5px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/30 font-mono">
                    {langSource === 'auto'
                      ? (lang === 'en' ? 'Auto-Detected' : '브라우저 자동 감지')
                      : (lang === 'en' ? 'Manual Selection' : '사용자 수동 설정')}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <button
                    type="button"
                    onClick={() => onLangChange('ko')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      lang === 'ko'
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:bg-gray-700'
                    }`}
                  >
                    한국어 (KO)
                  </button>
                  <button
                    type="button"
                    onClick={() => onLangChange('en')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      lang === 'en'
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-gray-800/80 text-gray-300 border-gray-700 hover:bg-gray-700'
                    }`}
                  >
                    English (EN)
                  </button>
                  <button
                    type="button"
                    onClick={onResetLangAuto}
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
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, theme: e.target.value as ThemeType })
                    }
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

                {/* Volume Slider & Mute Toggle */}
                <div className="flex items-center gap-3 bg-black/20 p-2 rounded-lg border border-gray-500/10">
                  <button
                    onClick={() => {
                      const newVol = draftSettings.soundVolume === 0 ? 80 : 0;
                      setDraftSettings({ ...draftSettings, soundVolume: newVol });
                      soundEngine.setVolume(newVol);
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
                    min="0"
                    max="100"
                    step="5"
                    value={draftSettings.soundVolume}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setDraftSettings({ ...draftSettings, soundVolume: val });
                      soundEngine.setVolume(val);
                    }}
                    className="w-full accent-emerald-500 cursor-pointer h-1.5 bg-gray-700 rounded-lg"
                  />
                  <span className="text-[11px] font-mono text-gray-300 min-w-[32px] text-right">
                    {draftSettings.soundVolume}%
                  </span>
                </div>

                {/* Sound Theme Selection Pull-down */}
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
                          soundEngine.play(newTh, 'preview');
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
                      onClick={() => soundEngine.play(draftSettings.soundTheme, 'timerAlarm')}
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

                {/* Sound Trigger Audition Test Hub (Pull-down) */}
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
                      onClick={() => soundEngine.play(draftSettings.soundTheme, webSoundTestTrigger)}
                      className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow shrink-0"
                    >
                      <Play className="w-3 h-3 fill-white" />
                      <span>{lang === 'en' ? 'Test Play' : '테스트 재생'}</span>
                    </button>
                  </div>
                </div>

                {/* UI Interaction Sound Feedback Toggle */}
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
                        if (e.target.checked) soundEngine.play(draftSettings.soundTheme, 'buttonClick');
                      }}
                      className="sr-only peer"
                    />
                    <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                {/* Hourly Chime Toggle */}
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

                {/* Startup Tasks Alert Toggle */}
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

                {/* Low Battery Warning (<15%) on Active Timer Toggle */}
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

                {/* Power Saving Mode Toggle */}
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

              {/* 3. Compact Floating Widget Designs & Size Controls */}
              <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                <span className="text-[13.5px] font-bold text-indigo-400 flex items-center gap-1">
                  {lang === 'en' ? 'Compact Widget Style & Size' : '컴팩트 위젯 디자인 및 크기 조절'}
                </span>

                {/* Design Preset Selector */}
                <div className="flex flex-col gap-1">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Window Style (Pull-down)' : '창 디자인 스타일 (드롭다운 / 풀다운)'}
                  </span>
                  <div className="relative">
                    <select
                      value={draftSettings.widgetDesign}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          widgetDesign: e.target.value as CompactWidgetDesign,
                        })
                      }
                      className="w-full bg-gray-800/90 border border-gray-700 hover:border-indigo-500/70 rounded-lg px-3 py-2 text-xs font-bold text-gray-200 appearance-none focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer pr-8 shadow-inner"
                    >
                      <option value="standard" className="bg-gray-900">
                        {lang === 'en'
                          ? 'Neon Ring (Circular Indicator)'
                          : '네온 링 (Neon Ring - 미려한 원형 인디케이터)'}
                      </option>
                      <option value="cyber_hud" className="bg-gray-900">
                        {lang === 'en'
                          ? 'Cyber HUD (Futuristic Terminal)'
                          : '사이버 HUD (Cyber HUD - 네온 사이버펑크 디스플레이)'}
                      </option>
                      <option value="minimal_bar" className="bg-gray-900">
                        {lang === 'en'
                          ? 'Slim Bar (Ultra Compact)'
                          : '슬림 바 (Slim Bar - 공간 절약형 미니멀 바)'}
                      </option>
                      <option value="retro_led" className="bg-gray-900">
                        {lang === 'en'
                          ? 'Retro LED (Digital Clock)'
                          : '레트로 LED (Retro LED - 클래식 디지털 세그먼트)'}
                      </option>
                      <option value="clean_card" className="bg-gray-900">
                        {lang === 'en'
                          ? 'Clean Card (Flat Simple)'
                          : '클린 카드 (Clean Card - 정돈된 미니멀 플랫 카드)'}
                      </option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Widget Width Slider */}
                <div className="flex items-center justify-between gap-4 pt-1">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Widget Width' : '상단창 너비'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                    <input
                      type="range"
                      min={260}
                      max={460}
                      step={10}
                      value={draftSettings.widgetWidth}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, widgetWidth: parseInt(e.target.value, 10) })
                      }
                      className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    />
                    <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">
                      {draftSettings.widgetWidth}px
                    </span>
                  </div>
                </div>

                {/* Clock Font Size Slider */}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Clock Font Size' : '시계 글자 크기'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                    <input
                      type="range"
                      min={8}
                      max={28}
                      step={1}
                      value={draftSettings.clockFontSize}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, clockFontSize: parseInt(e.target.value, 10) })
                      }
                      className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    />
                    <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">
                      {draftSettings.clockFontSize}px
                    </span>
                  </div>
                </div>

                {/* Timer Font Size Slider */}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Timer Font Size' : '타이머 글자 크기'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                    <input
                      type="range"
                      min={16}
                      max={36}
                      step={2}
                      value={draftSettings.timerFontSize}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, timerFontSize: parseInt(e.target.value, 10) })
                      }
                      className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    />
                    <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">
                      {draftSettings.timerFontSize}px
                    </span>
                  </div>
                </div>

                {/* Show Current Time Checkbox */}
                <div className="flex items-center justify-between gap-4 pt-1">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Show Clock in Widget' : '위젯 내 현재 시간표시'}
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draftSettings.showCurrentTimeCompact}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, showCurrentTimeCompact: e.target.checked })
                      }
                      className="sr-only peer"
                    />
                    <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>

                {/* Widget Opacity */}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Widget Opacity' : '위젯 투명도'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                    <input
                      type="range"
                      min={30}
                      max={100}
                      step={5}
                      value={draftSettings.widgetOpacity}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, widgetOpacity: parseInt(e.target.value, 10) })
                      }
                      className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                    />
                    <span className="font-mono text-blue-500 font-bold text-[13.5px] shrink-0 w-9 text-right">
                      {draftSettings.widgetOpacity}%
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Window opacity & Font settings */}
              <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                <span className="text-[13.5px] font-bold text-rose-400 flex items-center gap-1">
                  {lang === 'en' ? 'Main Window settings' : '메인창 설정'}
                </span>
                <div className="flex items-center justify-between gap-4 mt-1">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Window Opacity' : '창 투명도'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                    <input
                      type="range"
                      min={20}
                      max={100}
                      step={5}
                      value={draftSettings.mainOpacity}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, mainOpacity: parseInt(e.target.value, 10) })
                      }
                      className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                    />
                    <span className="font-mono text-indigo-500 font-bold text-[13.5px] shrink-0 w-9 text-right">
                      {draftSettings.mainOpacity}%
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Font Family' : '폰트 선택'}
                  </span>
                  <select
                    value={draftSettings.selectedFont}
                    onChange={(e) => setDraftSettings({ ...draftSettings, selectedFont: e.target.value })}
                    className="bg-gray-800 text-gray-300 text-[13.5px] rounded px-1.5 py-1 border border-gray-700 focus:outline-none focus:border-blue-500"
                  >
                    <option value="font-sans">Inter (Sans-Serif)</option>
                    <option value="font-segoe">
                      {lang === 'en' ? 'Segoe UI (Windows System)' : 'Segoe UI (윈도우 기본)'}
                    </option>
                    <option value="font-malgun">
                      {lang === 'en' ? 'Malgun Gothic (Windows)' : '맑은 고딕 (윈도우 기본)'}
                    </option>
                    <option value="font-dotum">
                      {lang === 'en' ? 'Dotum (Windows)' : '돋움 (윈도우 기본)'}
                    </option>
                    <option value="font-gulim">
                      {lang === 'en' ? 'Gulim (Windows)' : '굴림 (윈도우 기본)'}
                    </option>
                    <option value="font-batang">
                      {lang === 'en' ? 'Batang (Windows)' : '바탕 (윈도우 기본)'}
                    </option>
                    <option value="font-gungsuh">
                      {lang === 'en' ? 'Gungsuh (Windows)' : '궁서 (윈도우 기본)'}
                    </option>
                    <option value="font-consolas">
                      {lang === 'en' ? 'Consolas (Windows Mono)' : 'Consolas (윈도우 코딩용)'}
                    </option>
                    <option value="font-display">Space Grotesk (Tech)</option>
                    <option value="font-mono">JetBrains Mono (Coding)</option>
                    <option value="font-serif">{lang === 'en' ? 'Myeongjo (Serif)' : '나눔명조 (세리프)'}</option>
                    <option value="font-arial">Arial (Standard)</option>
                    <option value="font-tahoma">Tahoma (Windows)</option>
                    <option value="font-calibri">Calibri (Windows)</option>
                  </select>
                </div>
              </div>

              {/* 5. Reservation Alert Settings */}
              <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                <span className="text-[13.5px] font-bold text-amber-400 flex items-center gap-1">
                  {lang === 'en' ? 'Reservation Warning Delay' : '예약작업 안내 대기 시간'}
                </span>
                <div className="flex items-center justify-between gap-4 mt-1">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Warning Countdown' : '안내 대기시간'}
                  </span>
                  <select
                    value={draftSettings.graceSeconds}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, graceSeconds: parseInt(e.target.value, 10) })
                    }
                    className="bg-gray-800 text-gray-300 text-[13.5px] rounded px-1.5 py-1 border border-gray-700 focus:outline-none focus:border-blue-500 cursor-pointer"
                  >
                    <option value="5">5{lang === 'en' ? ' seconds' : '초'}</option>
                    <option value="10">10{lang === 'en' ? ' seconds' : '초'}</option>
                    <option value="20">20{lang === 'en' ? ' seconds' : '초'}</option>
                    <option value="30">30{lang === 'en' ? ' seconds' : '초'}</option>
                    <option value="60">1{lang === 'en' ? ' minute' : '분'}</option>
                    <option value="180">3{lang === 'en' ? ' minutes' : '분'}</option>
                    <option value="300">5{lang === 'en' ? ' minutes' : '분'}</option>
                  </select>
                </div>
              </div>

              {/* 6. Force Close Running Apps Flag (/f Parameter) */}
              <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                <span className="text-[13.5px] font-bold text-rose-400 flex items-center gap-1">
                  {lang === 'en'
                    ? 'Force Close Running Programs (/f Parameter)'
                    : '실행 중인 프로그램 강제 종료 (/f 파라미터)'}
                </span>
                <p className="text-[13.5px] text-gray-400 leading-relaxed">
                  {lang === 'en'
                    ? 'Appends Windows /f parameter to system shutdown/restart. Forces running apps or unsaved prompt dialogs to close without freezing or halting the power action. (Default: Enabled)'
                    : '컴퓨터 종료/재시작 시 저장 확인 창이나 응답 없는 프로그램이 있더라도 시스템 제어가 중단되지 않도록 Windows /f 파라미터를 강제 적용합니다. (기본: 옵션 활성화 상태)'}
                </p>
                <label className="flex items-center gap-2 cursor-pointer mt-0.5">
                  <input
                    type="checkbox"
                    checked={draftSettings.forceCloseEnabled}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, forceCloseEnabled: e.target.checked })
                    }
                    className="rounded border-gray-600 text-rose-600 focus:ring-0 cursor-pointer"
                  />
                  <span className="text-[13.5px] text-gray-200 font-semibold">
                    {lang === 'en'
                      ? 'Enable Force Close (/f) by default'
                      : '실행 중인 프로그램 강제 종료 (/f) 활성화 (기본 권장)'}
                  </span>
                </label>
              </div>

              {/* 7. Auto-Lock Desktop Session on Idle while Timer Active */}
              <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">
                    {lang === 'en'
                      ? 'Auto-Lock Desktop on Idle (Timer Running)'
                      : '타이머 가동 중 유휴 시 자동 화면 잠금'}
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                    <input
                      type="checkbox"
                      checked={draftSettings.idleLockEnabled}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, idleLockEnabled: e.target.checked })
                      }
                      className="sr-only peer"
                    />
                    <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>
                <p className="text-[12.5px] text-gray-400 leading-relaxed">
                  {lang === 'en'
                    ? 'Automatically locks the desktop session (Win + L) if no user input (mouse/keyboard) is detected for the specified timeout while a timer is active.'
                    : '타이머 또는 전원 예약이 가동 중일 때 지정된 시간 동안 마우스/키보드 입력이 없으면(자리 비움) 윈도우 데스크톱 세션을 자동으로 안전하게 잠급니다.'}
                </p>
                <div className="flex items-center justify-between gap-4 mt-1 pt-1 border-t border-gray-500/10">
                  <span className="text-[13.5px] text-gray-400">
                    {lang === 'en' ? 'Idle Timeout' : '유휴 감지 시간'}
                  </span>
                  <select
                    value={draftSettings.idleLockMinutes}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, idleLockMinutes: parseInt(e.target.value, 10) })
                    }
                    disabled={!draftSettings.idleLockEnabled}
                    className={`${selectLightClass} text-[13.5px] rounded px-2 py-1 border focus:outline-none focus:border-blue-500 cursor-pointer ${
                      !draftSettings.idleLockEnabled ? 'opacity-50 cursor-not-allowed' : ''
                    }`}
                  >
                    <option value="1">1{lang === 'en' ? ' minute' : '분'}</option>
                    <option value="2">2{lang === 'en' ? ' minutes' : '분'}</option>
                    <option value="3">3{lang === 'en' ? ' minutes' : '분'}</option>
                    <option value="5">5{lang === 'en' ? ' minutes' : '분 (기본)'}</option>
                    <option value="10">10{lang === 'en' ? ' minutes' : '분'}</option>
                    <option value="15">15{lang === 'en' ? ' minutes' : '분'}</option>
                    <option value="30">30{lang === 'en' ? ' minutes' : '분'}</option>
                  </select>
                </div>
              </div>

              {/* 8. Network Remote Security (TCP 9988 & Host Auth Token) */}
              <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-bold text-cyan-400 flex items-center gap-1">
                    {lang === 'en' ? 'Network Remote Security (TCP 9988)' : '네트워크 원격 제어 보안 (TCP 9988)'}
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                    <input
                      type="checkbox"
                      checked={draftSettings.networkReceiveEnabled}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, networkReceiveEnabled: e.target.checked })
                      }
                      className="sr-only peer"
                    />
                    <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-cyan-600"></div>
                  </label>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] text-gray-400">
                    {lang === 'en'
                      ? 'Update Site Secret (HMAC-SHA256, 8+ chars)'
                      : '사이트 시크릿 변경 (HMAC-SHA256 검증용, 8자+)'}
                  </span>
                  <input
                    type="password"
                    value={draftSettings.hostAuthToken}
                    onChange={(e) => setDraftSettings({ ...draftSettings, hostAuthToken: e.target.value })}
                    placeholder={
                      lang === 'en'
                        ? 'Enter 8+ chars to rotate (leave blank to keep)'
                        : '변경 시 8자+ 입력 (비워두면 기존 키 유지)'
                    }
                    className={`w-full ${selectLightClass} text-xs font-mono rounded px-2.5 py-1.5 border focus:outline-none focus:border-cyan-500`}
                  />
                </div>
              </div>
            </div>

            {/* Confirm / Cancel Buttons */}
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
