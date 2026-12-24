import React from 'react';
import { ChevronDown, Play, Pause, RotateCcw, Power } from 'lucide-react';
import type { PowerMode, TimerState } from '../../types';
import { isDestructivePowerAction } from '../../utils/uxHelpers';
import {
  getMergedQuickPresetGroups,
  getQuickPresetCategoryMeta,
  getQuickPresetGroups,
  getQuickPresetSlotButtons,
  parseQuickPresetValue,
} from '../../utils/quickPresets';
import {
  QuickPresetCategoryFilter,
  useCustomQuickPresets,
  useQuickPresetCategory,
} from '../timer/QuickPresetCategoryFilter';

export interface CompactControlButtonsProps {
  lang: 'ko' | 'en';
  powerMode: PowerMode;
  timerState: TimerState;
  confirmTriggerArmed: boolean;
  setConfirmTriggerArmed: (armed: boolean) => void;
  textColorClass: string;
  getPowerModeKorean: (m: PowerMode) => string;
  handleStartTimer: () => void;
  handlePauseTimer: () => void;
  handleResumeTimer: () => void;
  handleResetTimer: () => void;
  handleTimerComplete: () => void;
}

export const CompactControlButtons: React.FC<CompactControlButtonsProps> = ({
  lang,
  powerMode,
  timerState,
  confirmTriggerArmed,
  setConfirmTriggerArmed,
  textColorClass,
  getPowerModeKorean,
  handleStartTimer,
  handlePauseTimer,
  handleResumeTimer,
  handleResetTimer,
  handleTimerComplete,
}) => {
  const needsConfirm = isDestructivePowerAction(powerMode);
  return (
    <div className="grid grid-cols-2 gap-2">
      {timerState === 'idle' ? (
        <button
          type="button"
          onClick={handleStartTimer}
          className="col-span-2 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[13.5px] font-bold transition-transform active:scale-95 flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-white" />
          {lang === 'en' ? 'Start Timer' : '타이머 가동 시작'}
        </button>
      ) : (
        <>
          {timerState === 'running' ? (
            <button
              type="button"
              onClick={handlePauseTimer}
              className="py-2 bg-amber-500 hover:bg-amber-400 text-white rounded-xl text-[13.5px] font-semibold flex items-center justify-center gap-1 shadow cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              {lang === 'en' ? 'Pause' : '일시정지'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleResumeTimer}
              className="py-2 bg-green-600 hover:bg-green-500 text-white rounded-xl text-[13.5px] font-semibold flex items-center justify-center gap-1 shadow cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              {lang === 'en' ? 'Resume' : '재개'}
            </button>
          )}
          <button
            type="button"
            onClick={handleResetTimer}
            className={`py-2 bg-gray-500/20 hover:bg-gray-500/30 rounded-xl text-[13.5px] font-semibold border border-gray-500/25 flex items-center justify-center gap-1 cursor-pointer ${textColorClass}`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {lang === 'en' ? 'Reset' : '리셋'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (needsConfirm && !confirmTriggerArmed) {
                setConfirmTriggerArmed(true);
                return;
              }
              setConfirmTriggerArmed(false);
              handleTimerComplete();
            }}
            className={`col-span-2 py-1.5 text-white rounded-xl text-[13.5px] font-bold flex items-center justify-center gap-1 shadow-sm cursor-pointer transition-colors ${
              confirmTriggerArmed
                ? 'bg-red-700 hover:bg-red-600 ring-2 ring-amber-400'
                : 'bg-rose-600 hover:bg-rose-500'
            }`}
          >
            <Power className="w-3 h-3" />
            {confirmTriggerArmed
              ? lang === 'en'
                ? `Click Again: Confirm ${getPowerModeKorean(powerMode)}`
                : `한 번 더 클릭: [${getPowerModeKorean(powerMode)}] 실행`
              : lang === 'en'
              ? 'Trigger Action Now'
              : '즉시 예약 동작 격발'}
          </button>
        </>
      )}
    </div>
  );
};

export interface CompactDialerInputProps {
  lang: 'ko' | 'en';
  lightDialer: boolean;
  timerState: TimerState;
  inputH: number;
  inputM: number;
  inputS: number;
  setInputH: (h: number) => void;
  setInputM: (m: number) => void;
  setInputS: (s: number) => void;
  handleStartTimer: () => void;
  etaLabel: string | null;
}

export const CompactDialerInput: React.FC<CompactDialerInputProps> = ({
  lang,
  lightDialer,
  timerState,
  inputH,
  inputM,
  inputS,
  setInputH,
  setInputM,
  setInputS,
  handleStartTimer,
  etaLabel,
}) => {
  const dialerInputCls = lightDialer
    ? 'w-10 text-center text-[13.5px] p-1 rounded border border-slate-300 bg-white text-slate-900 font-mono font-semibold'
    : 'w-10 text-center text-[13.5px] p-1 rounded border border-gray-600 bg-black/40 text-white font-mono font-semibold';

  const handleKeyDownStart = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleStartTimer();
    }
  };

  if (timerState !== 'idle') {
    return etaLabel ? (
      <div
        className={`mt-1 text-[11px] font-mono tabular-nums font-semibold ${
          lightDialer ? 'text-slate-600' : 'text-gray-300'
        }`}
      >
        {etaLabel}
      </div>
    ) : null;
  }

  return (
    <div className="flex flex-col items-center gap-1 my-1">
      <div className={`flex items-center justify-center gap-1.5 ${lightDialer ? 'text-slate-700' : 'text-white'}`}>
        <input
          type="number"
          aria-label={lang === 'en' ? 'Hours' : '시간'}
          min={0}
          max={99}
          value={inputH}
          onChange={(e) => setInputH(Math.min(99, Math.max(0, parseInt(e.target.value, 10) || 0)))}
          onKeyDown={handleKeyDownStart}
          className={dialerInputCls}
        />
        <span>:</span>
        <input
          type="number"
          aria-label={lang === 'en' ? 'Minutes' : '분'}
          min={0}
          max={59}
          value={inputM}
          onChange={(e) => setInputM(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
          onKeyDown={handleKeyDownStart}
          className={dialerInputCls}
        />
        <span>:</span>
        <input
          type="number"
          aria-label={lang === 'en' ? 'Seconds' : '초'}
          min={0}
          max={59}
          value={inputS}
          onChange={(e) => setInputS(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
          onKeyDown={handleKeyDownStart}
          className={dialerInputCls}
        />
      </div>
      {etaLabel && (
        <div className={`text-[10.5px] font-mono tabular-nums ${lightDialer ? 'text-slate-500' : 'text-gray-400'}`}>
          {etaLabel}
        </div>
      )}
    </div>
  );
};

export interface CompactQuickPresetsProps {
  lang: 'ko' | 'en';
  lightPreset: boolean;
  timerState: TimerState;
  handleQuickPreset: (mins: number) => void;
  onExtendTimer?: (deltaSeconds: number) => void;
}

export const CompactQuickPresets: React.FC<CompactQuickPresetsProps> = ({
  lang,
  lightPreset,
  timerState,
  handleQuickPreset,
  onExtendTimer,
}) => {
  const [presetCategory, setPresetCategory] = useQuickPresetCategory();
  const [customPresets] = useCustomQuickPresets();
  const isRunningExtend = timerState !== 'idle' && Boolean(onExtendTimer);
  const action = isRunningExtend ? 'add' : 'set';
  const presetGroups = getQuickPresetGroups(presetCategory);
  const mergedGroups = getMergedQuickPresetGroups(presetCategory, customPresets);
  const dropdownItems = isRunningExtend ? presetGroups.add : presetGroups.set;
  const customDropdownItems = isRunningExtend ? mergedGroups.customAdd : mergedGroups.customSet;
  const slotButtons = getQuickPresetSlotButtons(presetCategory, action, 3);
  const categoryMeta = getQuickPresetCategoryMeta(presetCategory);

  const presetCls = lightPreset
    ? 'py-1 text-[12px] border border-slate-300/80 rounded hover:bg-black/5 text-slate-700 cursor-pointer font-semibold tabular-nums'
    : 'py-1 text-[12px] border border-gray-500/20 rounded hover:bg-white/5 text-gray-300 cursor-pointer font-medium tabular-nums';

  const selectCls = lightPreset
    ? 'bg-white border-slate-300/90 text-slate-800'
    : 'bg-black/35 border-gray-500/25 text-gray-200';

  const optionCls = lightPreset ? 'bg-white text-slate-900' : 'bg-slate-900 text-gray-100';

  const applyItemSeconds = (seconds: number) => {
    if (isRunningExtend && onExtendTimer) {
      onExtendTimer(seconds);
    } else {
      handleQuickPreset(Math.max(1, Math.round(seconds / 60)));
    }
  };

  return (
    <div className="space-y-1.5">
      <QuickPresetCategoryFilter
        value={presetCategory}
        onChange={setPresetCategory}
        lang={lang}
        variant={lightPreset ? 'compact-light' : 'compact-dark'}
        compact
      />

      <div className="relative">
        <select
          value=""
          aria-label={lang === 'en' ? 'Compact quick presets' : '컴팩트 빠른 프리셋 선택'}
          onChange={(e) => {
            const parsed = parseQuickPresetValue(e.target.value);
            if (!parsed) return;
            applyItemSeconds(parsed.seconds);
          }}
          className={`w-full border rounded px-2 py-1 text-[11px] appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-6 font-medium ${selectCls}`}
        >
          <option value="" className={optionCls}>
            {isRunningExtend
              ? presetCategory === 'all'
                ? lang === 'en'
                  ? 'Extend timer preset...'
                  : '시간 연장 프리셋...'
                : lang === 'en'
                ? `Extend: ${categoryMeta.labelEn}...`
                : `연장: ${categoryMeta.labelKo}...`
              : presetCategory === 'all'
              ? lang === 'en'
                ? 'Quick presets dropdown...'
                : '빠른 프리셋 선택...'
              : lang === 'en'
              ? `${categoryMeta.labelEn} presets...`
              : `${categoryMeta.labelKo} 프리셋...`}
          </option>
          {customDropdownItems.length > 0 && (
            <optgroup label={lang === 'en' ? '★ Custom Presets' : '★ 내 커스텀 프리셋'}>
              {customDropdownItems.map((item) => (
                <option key={item.id} value={`${action}:${item.seconds}`} className={optionCls}>
                  {lang === 'en' ? item.labelEn : item.labelKo}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup
            label={
              isRunningExtend
                ? lang === 'en'
                  ? '+ Extend Time'
                  : '+ 시간 연장'
                : lang === 'en'
                ? categoryMeta.labelEn
                : categoryMeta.labelKo
            }
          >
            {dropdownItems.map((item) => (
              <option key={item.id} value={`${action}:${item.seconds}`} className={optionCls}>
                {lang === 'en' ? item.labelEn : item.labelKo}
              </option>
            ))}
          </optgroup>
        </select>
        <ChevronDown
          className={`w-3 h-3 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${
            lightPreset ? 'text-slate-500' : 'text-gray-400'
          }`}
        />
      </div>

      <div className="grid grid-cols-3 gap-1">
        {slotButtons.map((item) => (
          <button
            key={item.id}
            type="button"
            title={lang === 'en' ? item.labelEn : item.labelKo}
            onClick={() => applyItemSeconds(item.seconds)}
            className={presetCls}
          >
            {lang === 'en' ? item.shortEn : item.shortKo}
          </button>
        ))}
      </div>
    </div>
  );
};
