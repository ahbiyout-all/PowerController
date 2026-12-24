import React, { useEffect, useState } from 'react';
import { Plus, Star, Trash2, X } from 'lucide-react';
import type { ThemeType } from '../../types';
import {
  MAX_CUSTOM_QUICK_PRESETS,
  createCustomQuickPreset,
  deleteCustomQuickPreset,
  formatPresetDurationShort,
  type CustomQuickPreset,
  type QuickPresetAction,
  type QuickPresetConcreteCategory,
} from '../../utils/quickPresets';

export interface CustomQuickPresetModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: 'ko' | 'en';
  theme: ThemeType;
  presets: CustomQuickPreset[];
  onSavePresets: (next: CustomQuickPreset[]) => void;
  onApplyPreset?: (action: QuickPresetAction, seconds: number) => void;
  defaultCategory?: QuickPresetConcreteCategory;
}

export const CustomQuickPresetModal: React.FC<CustomQuickPresetModalProps> = ({
  isOpen,
  onClose,
  lang,
  theme,
  presets,
  onSavePresets,
  onApplyPreset,
  defaultCategory = 'breaks',
}) => {
  const L = (ko: string, en: string) => (lang === 'en' ? en : ko);
  const isLight = theme === 'white' || theme === 'beige';

  const [label, setLabel] = useState('');
  const [category, setCategory] = useState<QuickPresetConcreteCategory>(defaultCategory);
  const [action, setAction] = useState<QuickPresetAction>('set');
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(25);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setCategory(defaultCategory);
    setError('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, defaultCategory, onClose]);

  if (!isOpen) return null;

  const surfaceCls =
    theme === 'beige'
      ? 'bg-[#faf5ec] border-[#d3c5b0] text-[#2c2217]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-[#1e293b] border-[#475569] text-slate-100'
      : 'bg-[#151822] border-[#2d3246] text-slate-100';

  const inputCls =
    theme === 'beige'
      ? 'bg-white border-[#c8bcaa] text-[#2c2217] focus:border-[#8c785c]'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
      : 'bg-black/35 border-slate-700 text-slate-100 focus:border-blue-500';

  const mutedCls = theme === 'beige' ? 'text-[#6c5942]' : isLight ? 'text-slate-600' : 'text-slate-400';

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (presets.length >= MAX_CUSTOM_QUICK_PRESETS) {
      setError(
        L(
          `커스텀 프리셋은 최대 ${MAX_CUSTOM_QUICK_PRESETS}개까지 등록할 수 있습니다.`,
          `Maximum ${MAX_CUSTOM_QUICK_PRESETS} custom presets allowed.`
        )
      );
      return;
    }
    const totalSeconds = Math.max(0, hours) * 3600 + Math.max(0, minutes) * 60;
    if (totalSeconds < 60) {
      setError(L('최소 1분 이상 시간을 입력하세요.', 'Please enter a duration of at least 1 minute.'));
      return;
    }
    const created = createCustomQuickPreset({
      label,
      category,
      action,
      seconds: totalSeconds,
    });
    if (!created) {
      setError(L('프리셋 이름(라벨)을 입력하세요.', 'Please enter a label for your preset.'));
      return;
    }
    onSavePresets([created, ...presets]);
    setLabel('');
    setError('');
  };

  const handleDelete = (id: string) => {
    onSavePresets(deleteCustomQuickPreset(presets, id));
  };

  const categoryLabel = (cat: QuickPresetConcreteCategory) => {
    if (cat === 'breaks') return L('휴식', 'Breaks');
    if (cat === 'shifts') return L('퇴근·교대', 'Shifts');
    return L('점검', 'Maint.');
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-preset-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`pc-surface-enter w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden ${surfaceCls}`}
      >
        <div className={`flex items-center justify-between px-4 py-3 border-b ${isLight ? 'border-black/10' : 'border-white/10'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <Star className="w-4 h-4 text-amber-500 shrink-0" />
            <h2 id="custom-preset-modal-title" className="font-bold text-sm truncate">
              {L('나만의 커스텀 빠른 프리셋', 'Custom Quick Presets')}
            </h2>
            <span className={`text-[10.5px] font-mono tabular-nums ${mutedCls}`}>
              {presets.length}/{MAX_CUSTOM_QUICK_PRESETS}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={L('커스텀 프리셋 창 닫기', 'Close custom presets modal')}
            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="p-4 space-y-3">
          <div>
            <label htmlFor="custom-preset-label" className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>
              {L('라벨 이름 (예: 점심 집중, 야간 빌드)', 'Preset Label (e.g., Focus Sprint, Night Build)')}
            </label>
            <input
              id="custom-preset-label"
              type="text"
              maxLength={32}
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (error) setError('');
              }}
              placeholder={L('예: 포모도로 25분', 'e.g., Pomodoro 25m')}
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputCls}`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="custom-preset-category" className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>
                {L('카테고리', 'Category')}
              </label>
              <select
                id="custom-preset-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as QuickPresetConcreteCategory)}
                className={`w-full rounded-lg border px-2 py-1.5 text-xs cursor-pointer focus:outline-none ${inputCls}`}
              >
                <option value="breaks">{L('휴식 (Quick Breaks)', 'Quick Breaks')}</option>
                <option value="shifts">{L('퇴근·교대 (Shift Endings)', 'Shift Endings')}</option>
                <option value="maintenance">{L('점검·유지보수 (Maintenance)', 'Maintenance')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="custom-preset-action" className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>
                {L('동작 방식', 'Behavior')}
              </label>
              <select
                id="custom-preset-action"
                value={action}
                onChange={(e) => setAction(e.target.value as QuickPresetAction)}
                className={`w-full rounded-lg border px-2 py-1.5 text-xs cursor-pointer focus:outline-none ${inputCls}`}
              >
                <option value="set">{L('즉시 시간 지정', 'Set Timer Directly')}</option>
                <option value="add">{L('현재 시간에 추가 (+)', 'Add to Timer (+)')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="custom-preset-hours" className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>
                {L('시간 (0~99)', 'Hours (0–99)')}
              </label>
              <input
                id="custom-preset-hours"
                type="number"
                min={0}
                max={99}
                value={hours}
                onChange={(e) => setHours(Math.min(99, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none ${inputCls}`}
              />
            </div>
            <div>
              <label htmlFor="custom-preset-mins" className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>
                {L('분 (0~59)', 'Minutes (0–59)')}
              </label>
              <input
                id="custom-preset-mins"
                type="number"
                min={0}
                max={59}
                value={minutes}
                onChange={(e) => setMinutes(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none ${inputCls}`}
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-[11px] font-semibold text-rose-500">
              {error}
            </p>
          )}

          <button
            type="submit"
            className={`w-full py-2 rounded-lg text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.99] ${
              theme === 'beige' ? 'bg-[#8c785c] hover:bg-[#77644b]' : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{L('커스텀 프리셋 저장', 'Save Custom Preset')}</span>
          </button>
        </form>

        <div className={`px-4 pb-4 max-h-56 overflow-y-auto space-y-1.5 border-t pt-3 ${isLight ? 'border-black/10' : 'border-white/10'}`}>
          <div className={`text-[11px] font-bold mb-1 ${mutedCls}`}>
            {L('저장된 커스텀 프리셋', 'Saved Custom Presets')}
          </div>
          {presets.length === 0 ? (
            <div className={`text-[11px] text-center py-5 border border-dashed rounded-lg ${isLight ? 'border-black/15' : 'border-white/15'} ${mutedCls}`}>
              {L('아직 등록된 커스텀 프리셋이 없습니다.', 'No custom presets yet. Create one above!')}
            </div>
          ) : (
            presets.map((p) => (
              <div
                key={p.id}
                className={`pc-card-lift flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${
                  isLight ? 'bg-black/[0.025] border-black/10' : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onApplyPreset?.(p.action, p.seconds);
                    onClose();
                  }}
                  className="flex-1 flex items-center gap-2 text-left min-w-0 cursor-pointer"
                  title={L('클릭하여 즉시 적용', 'Click to apply now')}
                >
                  <Star className="w-3 h-3 text-amber-500 shrink-0" />
                  <span className="font-semibold truncate">{p.label}</span>
                  <span className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 ${isLight ? 'bg-black/5' : 'bg-white/10'}`}>
                    {formatPresetDurationShort(p.seconds, lang, p.action)}
                  </span>
                  <span className={`text-[10px] shrink-0 ${mutedCls}`}>
                    {categoryLabel(p.category)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  aria-label={L(`${p.label} 삭제`, `Delete ${p.label}`)}
                  className="p-1 rounded text-rose-500 hover:bg-rose-500/15 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
