import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Star } from 'lucide-react';
import type { ScheduleQuickTargetPreset } from '../../utils/uxHelpers';
import type { ThemeType } from '../../types';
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
} from './QuickPresetCategoryFilter';
import { CustomQuickPresetModal } from './CustomQuickPresetModal';

export interface DesktopTimeInputsPanelProps {
  theme?: ThemeType;
  isLight: boolean;
  L: (ko: string, en: string) => string;
  runType: 'timer' | 'schedule';
  isTimerRunning: boolean;
  inputH: number;
  setInputH: React.Dispatch<React.SetStateAction<number>>;
  inputM: number;
  setInputM: React.Dispatch<React.SetStateAction<number>>;
  inputS: number;
  setInputS: React.Dispatch<React.SetStateAction<number>>;
  startTimer: () => void;
  addPresetTime: (sec: number) => void;
  applyPresetSeconds: (sec: number) => void;
  onApplyScheduleQuickTarget: (preset: ScheduleQuickTargetPreset) => void;
  cardBg: string;
  inputFieldBg: string;
  subtleBtnBg: string;
  subtleDivider: string;
  secondaryText: string;
}

export const DesktopTimeInputsPanel: React.FC<DesktopTimeInputsPanelProps> = ({
  theme,
  isLight,
  L,
  runType,
  isTimerRunning,
  inputH,
  setInputH,
  inputM,
  setInputM,
  inputS,
  setInputS,
  startTimer,
  addPresetTime,
  applyPresetSeconds,
  onApplyScheduleQuickTarget,
  cardBg,
  inputFieldBg,
  subtleBtnBg,
  subtleDivider,
  secondaryText,
}) => {
  const [presetCategory, setPresetCategory] = useQuickPresetCategory();
  const [customPresets, setCustomPresets] = useCustomQuickPresets();
  const [showCustomModal, setShowCustomModal] = useState(false);
  const langKey = L('ko', 'en') as 'ko' | 'en';
  const presetGroups = getQuickPresetGroups(presetCategory);
  const mergedGroups = getMergedQuickPresetGroups(presetCategory, customPresets);
  const slotButtons = getQuickPresetSlotButtons(presetCategory, 'add', 3);
  const categoryMeta = getQuickPresetCategoryMeta(presetCategory);
  const stepBtnClass = `px-1 cursor-pointer ${isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-slate-300'}`;
  const maxH = runType === 'schedule' ? 23 : 99;

  return (
    <div className={`border rounded-md p-2.5 space-y-2.5 ${cardBg}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`text-[11px] font-semibold ${secondaryText}`}>
          {runType === 'schedule'
            ? L('실행 시각 지정 (24시간제 시:분)', 'Target 24h Time (H : M)')
            : L('타이머 시간 지정 (시 / 분 / 초)', 'Timer Duration (H / M / S)')}
        </span>
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <div className="flex items-center gap-1">
            <div className={`flex items-center border rounded ${inputFieldBg}`}>
              <input
                type="number"
                aria-label={runType === 'schedule' ? L('실행 시', 'Target Hour') : L('시간', 'Hours')}
                min="0"
                max={maxH}
                value={inputH}
                onChange={(e) => setInputH(Math.min(maxH, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isTimerRunning) {
                    e.preventDefault();
                    startTimer();
                  }
                }}
                className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
              />
              <div className={`flex flex-col border-l ${subtleDivider}`}>
                <button
                  type="button"
                  aria-label={L('시간 증가', 'Increase hours')}
                  onClick={() => setInputH((prev) => Math.min(maxH, prev + 1))}
                  className={stepBtnClass}
                >
                  <ChevronUp className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  aria-label={L('시간 감소', 'Decrease hours')}
                  onClick={() => setInputH((prev) => Math.max(0, prev - 1))}
                  className={stepBtnClass}
                >
                  <ChevronDown className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
            <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('시', 'H')}</span>
          </div>

          <div className="flex items-center gap-1">
            <div className={`flex items-center border rounded ${inputFieldBg}`}>
              <input
                type="number"
                aria-label={runType === 'schedule' ? L('실행 분', 'Target Minute') : L('분', 'Minutes')}
                min="0"
                max="59"
                value={inputM}
                onChange={(e) => setInputM(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isTimerRunning) {
                    e.preventDefault();
                    startTimer();
                  }
                }}
                className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
              />
              <div className={`flex flex-col border-l ${subtleDivider}`}>
                <button
                  type="button"
                  aria-label={L('분 증가', 'Increase minutes')}
                  onClick={() => setInputM((prev) => Math.min(59, prev + 1))}
                  className={stepBtnClass}
                >
                  <ChevronUp className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  aria-label={L('분 감소', 'Decrease minutes')}
                  onClick={() => setInputM((prev) => Math.max(0, prev - 1))}
                  className={stepBtnClass}
                >
                  <ChevronDown className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
            <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('분', 'M')}</span>
          </div>

          {runType === 'timer' && (
            <div className="flex items-center gap-1">
              <div className={`flex items-center border rounded ${inputFieldBg}`}>
                <input
                  type="number"
                  aria-label={L('초', 'Seconds')}
                  min="0"
                  max="59"
                  value={inputS}
                  onChange={(e) => setInputS(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isTimerRunning) {
                      e.preventDefault();
                      startTimer();
                    }
                  }}
                  className="w-10 text-center bg-transparent font-bold py-1 text-xs focus:outline-none"
                />
                <div className={`flex flex-col border-l ${subtleDivider}`}>
                  <button
                    type="button"
                    aria-label={L('초 증가', 'Increase seconds')}
                    onClick={() => setInputS((prev) => Math.min(59, prev + 1))}
                    className={stepBtnClass}
                  >
                    <ChevronUp className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={L('초 감소', 'Decrease seconds')}
                    onClick={() => setInputS((prev) => Math.max(0, prev - 1))}
                    className={stepBtnClass}
                  >
                    <ChevronDown className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
              <span className={`text-[10.5px] font-sans ${secondaryText}`}>{L('초', 'S')}</span>
            </div>
          )}
        </div>
      </div>

      {runType === 'schedule' && !isTimerRunning ? (
        <div className={`flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t ${subtleDivider}`}>
          <span className={`text-[11px] font-semibold ${secondaryText}`}>
            {L('빠른 목표 시각:', 'Quick Target:')}
          </span>
          <div className="flex items-center gap-1.5">
            {(['+30m', '+1h', '18:00', '23:00'] as ScheduleQuickTargetPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onApplyScheduleQuickTarget(preset)}
                className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              >
                {preset === '+30m'
                  ? L('+30분', '+30m')
                  : preset === '+1h'
                  ? L('+1시간', '+1h')
                  : preset}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={`space-y-1.5 pt-2 border-t ${subtleDivider}`}>
          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0">
              <QuickPresetCategoryFilter
                value={presetCategory}
                onChange={setPresetCategory}
                lang={langKey}
                variant={isLight ? 'light' : 'dark'}
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCustomModal(true)}
              aria-label={L('커스텀 빠른 프리셋 관리', 'Manage custom quick presets')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer shrink-0 whitespace-nowrap transition-colors ${subtleBtnBg}`}
            >
              <Plus className="w-3 h-3 text-amber-500" />
              <span>{L('커스텀', 'Custom')}</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <select
                value=""
                aria-label={L('빠른 시간 프리셋 선택', 'Quick time preset')}
                onChange={(e) => {
                  const parsed = parseQuickPresetValue(e.target.value);
                  if (!parsed) return;
                  if (parsed.action === 'add') {
                    addPresetTime(parsed.seconds);
                  } else {
                    applyPresetSeconds(parsed.seconds);
                  }
                }}
                className={`w-full border rounded px-2.5 py-1 text-[11px] appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer pr-7 font-medium ${inputFieldBg}`}
              >
                <option value="">
                  {presetCategory === 'all'
                    ? L('빠른 시간 프리셋 선택...', 'Quick time preset...')
                    : L(`${categoryMeta.labelKo} 프리셋 선택...`, `${categoryMeta.labelEn} presets...`)}
                </option>
                {(mergedGroups.customAdd.length > 0 || mergedGroups.customSet.length > 0) && (
                  <optgroup label={L('★ 내 커스텀 프리셋', '★ Custom Presets')}>
                    {mergedGroups.customAdd.map((item) => (
                      <option key={item.id} value={`add:${item.seconds}`}>
                        {langKey === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                    {mergedGroups.customSet.map((item) => (
                      <option key={item.id} value={`set:${item.seconds}`}>
                        {langKey === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                  </optgroup>
                )}
                {presetGroups.add.length > 0 && (
                  <optgroup label={L('시간 추가 (누적)', 'Add Time')}>
                    {presetGroups.add.map((item) => (
                      <option key={item.id} value={`add:${item.seconds}`}>
                        {langKey === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                  </optgroup>
                )}
                {presetGroups.set.length > 0 && (
                  <optgroup label={L('즉시 타이머 설정 (리셋)', 'Quick Set Timer')}>
                    {presetGroups.set.map((item) => (
                      <option key={item.id} value={`set:${item.seconds}`}>
                        {langKey === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <ChevronDown className={`w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${secondaryText}`} />
            </div>
            {slotButtons.map((item) => (
              <button
                key={item.id}
                type="button"
                title={langKey === 'en' ? item.labelEn : item.labelKo}
                onClick={() => addPresetTime(item.seconds)}
                className={`px-2 py-1 rounded text-[11px] font-bold font-mono tabular-nums border cursor-pointer shrink-0 whitespace-nowrap ${subtleBtnBg}`}
              >
                {langKey === 'en' ? item.shortEn : item.shortKo}
              </button>
            ))}
          </div>
          {(mergedGroups.customSet.length > 0 || mergedGroups.customAdd.length > 0) && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {[...mergedGroups.customAdd, ...mergedGroups.customSet].slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={langKey === 'en' ? item.labelEn : item.labelKo}
                  onClick={() => (item.action === 'add' ? addPresetTime(item.seconds) : applyPresetSeconds(item.seconds))}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-amber-50 border-amber-300/70 text-amber-900 hover:bg-amber-100'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                  }`}
                >
                  <Star className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                  <span className="truncate max-w-[110px]">{langKey === 'en' ? item.shortEn : item.shortKo}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <CustomQuickPresetModal
        isOpen={showCustomModal}
        onClose={() => setShowCustomModal(false)}
        lang={langKey}
        theme={theme ?? (isLight ? 'beige' : 'dark')}
        presets={customPresets}
        onSavePresets={setCustomPresets}
        defaultCategory={presetCategory === 'all' ? 'breaks' : presetCategory}
        onApplyPreset={(action, seconds) => {
          if (action === 'add') {
            addPresetTime(seconds);
          } else {
            applyPresetSeconds(seconds);
          }
        }}
      />
    </div>
  );
};
