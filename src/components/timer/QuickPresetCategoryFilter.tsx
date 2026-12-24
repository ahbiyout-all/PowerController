import React, { useCallback, useEffect, useState } from 'react';
import {
  CUSTOM_QUICK_PRESETS_EVENT,
  QUICK_PRESET_CATEGORIES,
  QUICK_PRESET_CATEGORY_EVENT,
  isValidQuickPresetCategory,
  loadCustomQuickPresets,
  loadQuickPresetCategory,
  sanitizeCustomQuickPresets,
  saveCustomQuickPresets,
  saveQuickPresetCategory,
  type CustomQuickPreset,
  type QuickPresetCategory,
} from '../../utils/quickPresets';

/**
 * Shared stateful hook that persists and cross-syncs the active quick preset category
 * between the desktop timer tab, web timer tab, and compact widget without re-dispatch loops.
 */
export function useQuickPresetCategory(): [QuickPresetCategory, (category: QuickPresetCategory) => void] {
  const [category, setCategory] = useState<QuickPresetCategory>(() => loadQuickPresetCategory());

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      if (isValidQuickPresetCategory(detail)) {
        setCategory(detail);
      }
    };
    window.addEventListener(QUICK_PRESET_CATEGORY_EVENT, handler);
    return () => window.removeEventListener(QUICK_PRESET_CATEGORY_EVENT, handler);
  }, []);

  const updateCategory = useCallback((next: QuickPresetCategory) => {
    const saved = saveQuickPresetCategory(next);
    setCategory(saved);
  }, []);

  return [category, updateCategory];
}

/**
 * Shared stateful hook persisting and cross-syncing user-created custom quick presets
 * across Web, Desktop, and Compact Widget surfaces.
 */
export function useCustomQuickPresets(): [CustomQuickPreset[], (next: CustomQuickPreset[]) => void] {
  const [presets, setPresets] = useState<CustomQuickPreset[]>(() => loadCustomQuickPresets());

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      setPresets(sanitizeCustomQuickPresets(detail));
    };
    window.addEventListener(CUSTOM_QUICK_PRESETS_EVENT, handler);
    return () => window.removeEventListener(CUSTOM_QUICK_PRESETS_EVENT, handler);
  }, []);

  const updatePresets = useCallback((next: CustomQuickPreset[]) => {
    const saved = saveCustomQuickPresets(next);
    setPresets(saved);
  }, []);

  return [presets, updatePresets];
}

export interface QuickPresetCategoryFilterProps {
  value: QuickPresetCategory;
  onChange: (category: QuickPresetCategory) => void;
  lang: 'ko' | 'en';
  variant?: 'light' | 'dark' | 'beige' | 'compact-light' | 'compact-dark';
  compact?: boolean;
  ariaLabel?: string;
}

export const QuickPresetCategoryFilter: React.FC<QuickPresetCategoryFilterProps> = ({
  value,
  onChange,
  lang,
  variant = 'dark',
  compact = false,
  ariaLabel,
}) => {
  const containerCls =
    variant === 'light'
      ? 'bg-slate-200/70 border-slate-300/80'
      : variant === 'beige'
      ? 'bg-[#e1d1bc] border-[#c2aa8b]/70'
      : variant === 'compact-light'
      ? 'bg-black/5 border-black/10'
      : variant === 'compact-dark'
      ? 'bg-black/30 border-white/10'
      : 'bg-black/25 border-white/10';

  const getBtnCls = (active: boolean) => {
    if (active) {
      if (variant === 'beige') return 'bg-[#8c785c] text-white font-bold shadow-sm';
      return 'bg-blue-600 text-white font-bold shadow-sm';
    }
    if (variant === 'light' || variant === 'compact-light') {
      return 'text-slate-600 hover:text-slate-900 hover:bg-black/5 font-semibold';
    }
    if (variant === 'beige') {
      return 'text-[#5b4c39] hover:text-[#2c2217] hover:bg-black/5 font-semibold';
    }
    return 'text-gray-400 hover:text-white hover:bg-white/5 font-semibold';
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel || (lang === 'en' ? 'Preset category filter' : '프리셋 카테고리 필터')}
      className={`grid grid-cols-4 gap-0.5 p-0.5 rounded border ${containerCls}`}
    >
      {QUICK_PRESET_CATEGORIES.map((cat) => {
        const active = value === cat.id;
        const fullLabel = lang === 'en' ? cat.labelEn : cat.labelKo;
        const visibleLabel = compact ? (lang === 'en' ? cat.compactLabelEn : cat.compactLabelKo) : fullLabel;
        return (
          <button
            key={cat.id}
            type="button"
            aria-pressed={active}
            aria-label={fullLabel}
            title={fullLabel}
            onClick={() => onChange(cat.id)}
            className={`${
              compact ? 'py-0.5 px-1 text-[10px]' : 'py-1 px-1.5 text-[10.5px]'
            } rounded transition-colors cursor-pointer whitespace-nowrap truncate ${getBtnCls(active)}`}
          >
            {visibleLabel}
          </button>
        );
      })}
    </div>
  );
};
