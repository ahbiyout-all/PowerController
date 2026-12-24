import React, { useState } from 'react';
import { ChevronDown, Plus, Star } from 'lucide-react';
import type { ExplorerFolder, PowerMode, ThemeType } from '../../types';
import type { AppLang } from '../../utils/i18n';
import CommandCopier from '../CommandCopier';
import FavoritesManager from '../FavoritesManager';
import PackagerGuide from '../PackagerGuide';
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

export interface WebTimerSubToolsPanelProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  optionClass: string;
  subPanelBg: string;
  subtext: string;
  btnInactive: string;
  presetBtn: string;
  favoritesBoxBg: string;
  activeFolder: ExplorerFolder;
  setActiveFolder: React.Dispatch<React.SetStateAction<ExplorerFolder>>;
  powerMode: PowerMode;
  secondsRemaining: number;
  forceCloseEnabled: boolean;
  onToggleForceClose: () => void;
  onQuickPreset: (minutes: number) => void;
  onAddPresetTime?: (deltaSec: number) => void;
  onApplyDirectPreset: (totalSec: number) => void;
  onFavoriteSelect: (selectedMode: PowerMode, durationSec: number) => void;
}

export const WebTimerSubToolsPanel: React.FC<WebTimerSubToolsPanelProps> = ({
  lang,
  theme,
  isLight,
  optionClass,
  subPanelBg,
  subtext,
  btnInactive,
  presetBtn,
  favoritesBoxBg,
  activeFolder,
  setActiveFolder,
  powerMode,
  secondsRemaining,
  forceCloseEnabled,
  onToggleForceClose,
  onQuickPreset,
  onAddPresetTime,
  onApplyDirectPreset,
  onFavoriteSelect,
}) => {
  const [presetCategory, setPresetCategory] = useQuickPresetCategory();
  const [customPresets, setCustomPresets] = useCustomQuickPresets();
  const [showCustomModal, setShowCustomModal] = useState(false);
  const presetGroups = getQuickPresetGroups(presetCategory);
  const mergedGroups = getMergedQuickPresetGroups(presetCategory, customPresets);
  const slotButtons = getQuickPresetSlotButtons(presetCategory, 'set', 6);
  const categoryMeta = getQuickPresetCategoryMeta(presetCategory);
  const activeTabClass = isLight
    ? theme === 'white'
      ? 'bg-blue-50 border border-blue-300 text-blue-700 font-extrabold'
      : 'bg-[#8c785c]/15 border border-[#8c785c]/40 text-[#8c785c] font-extrabold'
    : 'bg-blue-600/25 border border-blue-500/40 text-blue-400 font-extrabold';

  return (
    <div className={`p-2.5 rounded border space-y-3 flex-1 flex flex-col min-h-[220px] transition-colors duration-300 ${subPanelBg}`}>
      <div className="flex border-b border-gray-500/10 pb-2 gap-1.5 select-none">
        <button
          type="button"
          onClick={() => setActiveFolder('timer')}
          className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
            activeFolder === 'timer' || activeFolder === 'favorites'
              ? activeTabClass
              : `${btnInactive} text-[13.5px]`
          }`}
        >
          {lang === 'en' ? 'Quick Slots' : '단축 퀵 슬롯'}
        </button>
        <button
          type="button"
          onClick={() => setActiveFolder('packager')}
          className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
            activeFolder === 'packager' ? activeTabClass : `${btnInactive} text-[13.5px]`
          }`}
        >
          {lang === 'en' ? 'File Builder' : '단일 파일 빌더'}
        </button>
        <button
          type="button"
          onClick={() => setActiveFolder('command')}
          className={`px-2.5 py-1 text-[13.5px] font-bold rounded cursor-pointer transition-all ${
            activeFolder === 'command' ? activeTabClass : `${btnInactive} text-[13.5px]`
          }`}
        >
          {lang === 'en' ? 'CLI Script' : 'CLI 명령창'}
        </button>
      </div>

      {activeFolder === 'timer' && (
        <>
          <div className="flex items-center justify-between px-2 py-1.5 bg-black/10 dark:bg-white/5 rounded border border-gray-500/15 text-[13.5px]">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceCloseEnabled}
                onChange={onToggleForceClose}
                className="rounded border-gray-500 text-rose-600 focus:ring-0 cursor-pointer"
              />
              <span className="font-bold text-rose-500 flex items-center gap-1">
                {lang === 'en' ? 'Force Close Running Apps (/f)' : '실행 중인 앱 강제 종료 (/f)'}
              </span>
            </label>
            <span className="text-[13.5px] text-gray-400 font-medium">
              {forceCloseEnabled ? (lang === 'en' ? 'Default: Enabled' : '기본: 활성화 상태') : lang === 'en' ? 'Disabled' : '비활성화'}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[13.5px] font-bold pl-0.5 gap-2">
              <span className={subtext}>
                {lang === 'en' ? 'Quick Delay Presets (Pull-down & Fast Slots)' : '지연 시간 프리셋 (풀다운 / 빠른 슬롯)'}
              </span>
              <button
                type="button"
                onClick={() => setShowCustomModal(true)}
                aria-label={lang === 'en' ? 'Manage custom quick presets' : '커스텀 빠른 프리셋 관리'}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border cursor-pointer transition-colors shrink-0 ${
                  theme === 'beige'
                    ? 'border-[#c2aa8b] text-[#5b4c39] hover:bg-[#e1d1bc]'
                    : theme === 'white'
                    ? 'border-blue-200 text-blue-700 hover:bg-blue-50'
                    : 'border-amber-500/35 text-amber-300 hover:bg-amber-500/15'
                }`}
              >
                <Plus className="w-3 h-3" />
                <span>{lang === 'en' ? `Custom${customPresets.length > 0 ? ` (${customPresets.length})` : ''}` : `커스텀${customPresets.length > 0 ? ` (${customPresets.length})` : ''}`}</span>
              </button>
            </div>

            <QuickPresetCategoryFilter
              value={presetCategory}
              onChange={setPresetCategory}
              lang={lang}
              variant={theme === 'white' ? 'light' : theme === 'beige' ? 'beige' : 'dark'}
            />

            <div className="relative">
              <select
                value=""
                aria-label={lang === 'en' ? 'Quick time presets' : '빠른 시간 프리셋 선택'}
                onChange={(e) => {
                  const parsed = parseQuickPresetValue(e.target.value);
                  if (!parsed) return;
                  if (parsed.action === 'add') {
                    if (onAddPresetTime) {
                      onAddPresetTime(parsed.seconds);
                    } else {
                      onQuickPreset(Math.max(1, Math.round(parsed.seconds / 60)));
                    }
                  } else {
                    onApplyDirectPreset(parsed.seconds);
                  }
                }}
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold appearance-none cursor-pointer pr-8 border shadow-inner ${
                  theme === 'white'
                    ? 'bg-white border-[#cbd5e1] text-[#0f172a]'
                    : theme === 'beige'
                    ? 'bg-[#ebdcc9] border-[#c2aa8b] text-[#2c2217]'
                    : 'bg-black/20 dark:bg-white/5 border-gray-500/20 text-gray-200'
                }`}
              >
                <option value="" className={optionClass}>
                  {presetCategory === 'all'
                    ? lang === 'en'
                      ? 'Frequently used time presets (Pull-down)...'
                      : '자주 쓰는 시간 프리셋 풀다운...'
                    : lang === 'en'
                    ? `${categoryMeta.labelEn} presets...`
                    : `${categoryMeta.labelKo} 프리셋 선택...`}
                </option>
                {(mergedGroups.customAdd.length > 0 || mergedGroups.customSet.length > 0) && (
                  <optgroup label={lang === 'en' ? '★ Custom Presets' : '★ 내 커스텀 프리셋'}>
                    {mergedGroups.customAdd.map((item) => (
                      <option key={item.id} value={`add:${item.seconds}`} className={optionClass}>
                        {lang === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                    {mergedGroups.customSet.map((item) => (
                      <option key={item.id} value={`set:${item.seconds}`} className={optionClass}>
                        {lang === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                  </optgroup>
                )}
                {presetGroups.add.length > 0 && (
                  <optgroup label={lang === 'en' ? '+ Add Delay Time' : '+ 시간 추가 (현재 시간에 누적)'}>
                    {presetGroups.add.map((item) => (
                      <option key={item.id} value={`add:${item.seconds}`} className={optionClass}>
                        {lang === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                  </optgroup>
                )}
                {presetGroups.set.length > 0 && (
                  <optgroup label={lang === 'en' ? 'Set Directly (Idle/Reset)' : '즉시 지정 (지정 시간으로 설정)'}>
                    {presetGroups.set.map((item) => (
                      <option key={item.id} value={`set:${item.seconds}`} className={optionClass}>
                        {lang === 'en' ? item.labelEn : item.labelKo}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <div
              className={`grid gap-1 ${
                slotButtons.length >= 6
                  ? 'grid-cols-6'
                  : slotButtons.length === 4
                  ? 'grid-cols-4'
                  : 'grid-cols-3'
              }`}
            >
              {slotButtons.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={lang === 'en' ? preset.labelEn : preset.labelKo}
                  onClick={() => onQuickPreset(Math.max(1, Math.round(preset.seconds / 60)))}
                  className={`py-1 rounded cursor-pointer text-[13.5px] font-semibold transition-all duration-300 ${presetBtn}`}
                >
                  {lang === 'en' ? preset.shortEn : preset.shortKo}
                </button>
              ))}
            </div>
            {(mergedGroups.customSet.length > 0 || mergedGroups.customAdd.length > 0) && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {[...mergedGroups.customSet, ...mergedGroups.customAdd].slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={lang === 'en' ? item.labelEn : item.labelKo}
                    onClick={() => {
                      if (item.action === 'add' && onAddPresetTime) {
                        onAddPresetTime(item.seconds);
                      } else if (item.action === 'add') {
                        onQuickPreset(Math.max(1, Math.round(item.seconds / 60)));
                      } else {
                        onApplyDirectPreset(item.seconds);
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                      theme === 'beige'
                        ? 'bg-[#efe4d3] border-[#c8b294] text-[#4a3e2b] hover:bg-[#e5d5bc]'
                        : theme === 'white'
                        ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    <Star className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                    <span className="truncate max-w-[120px]">{lang === 'en' ? item.shortEn : item.shortKo}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col min-h-[110px]">
            <span className={`block text-[13.5px] uppercase font-bold pl-0.5 mb-1 flex items-center gap-1 ${subtext}`}>
              <span>{lang === 'en' ? 'Click preset to load' : '클릭 시 즉시 단축 예약 로드'}</span>
            </span>
            <div className={`flex-1 rounded border p-1 overflow-hidden flex flex-col transition-colors duration-300 ${favoritesBoxBg}`}>
              <FavoritesManager onFavSelect={onFavoriteSelect} lang={lang} theme={theme} />
            </div>
          </div>
        </>
      )}

      {activeFolder === 'packager' && <PackagerGuide lang={lang} />}

      {activeFolder === 'command' && <CommandCopier mode={powerMode} durationSeconds={secondsRemaining} lang={lang} theme={theme} />}

      <CustomQuickPresetModal
        isOpen={showCustomModal}
        onClose={() => setShowCustomModal(false)}
        lang={lang}
        theme={theme}
        presets={customPresets}
        onSavePresets={setCustomPresets}
        defaultCategory={presetCategory === 'all' ? 'breaks' : presetCategory}
        onApplyPreset={(action, seconds) => {
          if (action === 'add' && onAddPresetTime) {
            onAddPresetTime(seconds);
          } else if (action === 'add') {
            onQuickPreset(Math.max(1, Math.round(seconds / 60)));
          } else {
            onApplyDirectPreset(seconds);
          }
        }}
      />
    </div>
  );
};
