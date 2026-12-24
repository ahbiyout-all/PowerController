/**
 * Categorized quick timer presets shared across DesktopTimeInputsPanel,
 * WebTimerSubToolsPanel, and CompactQuickPresets.
 */

export type QuickPresetCategory = 'all' | 'breaks' | 'shifts' | 'maintenance';
export type QuickPresetAction = 'add' | 'set';

export interface QuickPresetCategoryMeta {
  id: QuickPresetCategory;
  labelKo: string;
  labelEn: string;
  compactLabelKo: string;
  compactLabelEn: string;
}

export interface QuickPresetItem {
  id: string;
  category: Exclude<QuickPresetCategory, 'all'>;
  action: QuickPresetAction;
  seconds: number;
  labelKo: string;
  labelEn: string;
  shortKo: string;
  shortEn: string;
}

export const QUICK_PRESET_CATEGORY_STORAGE_KEY = 'power_ctrl_preset_category';
export const QUICK_PRESET_CATEGORY_EVENT = 'power-ctrl:preset-category-changed';

export const QUICK_PRESET_CATEGORIES: ReadonlyArray<QuickPresetCategoryMeta> = [
  { id: 'all', labelKo: '전체', labelEn: 'All', compactLabelKo: '전체', compactLabelEn: 'All' },
  { id: 'breaks', labelKo: '휴식', labelEn: 'Quick Breaks', compactLabelKo: '휴식', compactLabelEn: 'Breaks' },
  { id: 'shifts', labelKo: '퇴근·교대', labelEn: 'Shift Endings', compactLabelKo: '교대', compactLabelEn: 'Shifts' },
  { id: 'maintenance', labelKo: '점검·유지보수', labelEn: 'Maintenance', compactLabelKo: '점검', compactLabelEn: 'Maint.' },
];

export const QUICK_PRESET_ITEMS: ReadonlyArray<QuickPresetItem> = [
  // Quick Breaks
  { id: 'break-add-3m', category: 'breaks', action: 'add', seconds: 180, labelKo: '+3분 (짧은 휴식)', labelEn: '+3m (Quick Break)', shortKo: '+3분', shortEn: '+3m' },
  { id: 'break-add-5m', category: 'breaks', action: 'add', seconds: 300, labelKo: '+5분 (커피 브레이크)', labelEn: '+5m (Coffee Break)', shortKo: '+5분', shortEn: '+5m' },
  { id: 'break-add-10m', category: 'breaks', action: 'add', seconds: 600, labelKo: '+10분 (스트레칭)', labelEn: '+10m (Stretch)', shortKo: '+10분', shortEn: '+10m' },
  { id: 'break-add-15m', category: 'breaks', action: 'add', seconds: 900, labelKo: '+15분 (휴식 연장)', labelEn: '+15m (Break Extend)', shortKo: '+15분', shortEn: '+15m' },
  { id: 'break-set-3m', category: 'breaks', action: 'set', seconds: 180, labelKo: '3분 짧은 휴식 설정', labelEn: 'Set 3m Quick Break', shortKo: '3분', shortEn: '3m' },
  { id: 'break-set-5m', category: 'breaks', action: 'set', seconds: 300, labelKo: '5분 커피 브레이크 설정', labelEn: 'Set 5m Coffee Break', shortKo: '5분', shortEn: '5m' },
  { id: 'break-set-10m', category: 'breaks', action: 'set', seconds: 600, labelKo: '10분 스트레칭 설정', labelEn: 'Set 10m Stretch', shortKo: '10분', shortEn: '10m' },
  { id: 'break-set-15m', category: 'breaks', action: 'set', seconds: 900, labelKo: '15분 휴식 타이머 설정', labelEn: 'Set 15m Break', shortKo: '15분', shortEn: '15m' },

  // Shift Endings
  { id: 'shift-add-30m', category: 'shifts', action: 'add', seconds: 1800, labelKo: '+30분 (마무리 연장)', labelEn: '+30m (Wrap-up)', shortKo: '+30분', shortEn: '+30m' },
  { id: 'shift-add-45m', category: 'shifts', action: 'add', seconds: 2700, labelKo: '+45분 (마감 준비)', labelEn: '+45m (Shift Wrap)', shortKo: '+45분', shortEn: '+45m' },
  { id: 'shift-add-1h', category: 'shifts', action: 'add', seconds: 3600, labelKo: '+1시간 (야근 연장)', labelEn: '+1h (Overtime)', shortKo: '+1시간', shortEn: '+1h' },
  { id: 'shift-set-30m', category: 'shifts', action: 'set', seconds: 1800, labelKo: '30분 후 종료 준비', labelEn: 'Set 30m Wrap-up', shortKo: '30분', shortEn: '30m' },
  { id: 'shift-set-1h', category: 'shifts', action: 'set', seconds: 3600, labelKo: '1시간 후 퇴근', labelEn: 'Set 1h Shift End', shortKo: '1시간', shortEn: '1h' },
  { id: 'shift-set-4h', category: 'shifts', action: 'set', seconds: 14400, labelKo: '4시간 (반일 근무)', labelEn: 'Set 4h Half Shift', shortKo: '4시간', shortEn: '4h' },
  { id: 'shift-set-8h', category: 'shifts', action: 'set', seconds: 28800, labelKo: '8시간 (정규 근무)', labelEn: 'Set 8h Full Shift', shortKo: '8시간', shortEn: '8h' },

  // Maintenance
  { id: 'maint-add-1h', category: 'maintenance', action: 'add', seconds: 3600, labelKo: '+1시간 (점검 연장)', labelEn: '+1h (Extend Window)', shortKo: '+1시간', shortEn: '+1h' },
  { id: 'maint-add-2h', category: 'maintenance', action: 'add', seconds: 7200, labelKo: '+2시간 (장시간 작업)', labelEn: '+2h (Long Task)', shortKo: '+2시간', shortEn: '+2h' },
  { id: 'maint-add-3h', category: 'maintenance', action: 'add', seconds: 10800, labelKo: '+3시간 (야간 점검)', labelEn: '+3h (Overnight)', shortKo: '+3시간', shortEn: '+3h' },
  { id: 'maint-set-1h', category: 'maintenance', action: 'set', seconds: 3600, labelKo: '1시간 점검 창 설정', labelEn: 'Set 1h Maintenance', shortKo: '1시간', shortEn: '1h' },
  { id: 'maint-set-2h', category: 'maintenance', action: 'set', seconds: 7200, labelKo: '2시간 업데이트 설정', labelEn: 'Set 2h Update', shortKo: '2시간', shortEn: '2h' },
  { id: 'maint-set-3h', category: 'maintenance', action: 'set', seconds: 10800, labelKo: '3시간 백업·검증 설정', labelEn: 'Set 3h Backup', shortKo: '3시간', shortEn: '3h' },
];

export function isValidQuickPresetCategory(value: unknown): value is QuickPresetCategory {
  return value === 'all' || value === 'breaks' || value === 'shifts' || value === 'maintenance';
}

export function getQuickPresetCategoryMeta(category: QuickPresetCategory): QuickPresetCategoryMeta {
  return QUICK_PRESET_CATEGORIES.find((c) => c.id === category) || QUICK_PRESET_CATEGORIES[0];
}

export function filterQuickPresets(
  category: QuickPresetCategory,
  action?: QuickPresetAction
): QuickPresetItem[] {
  return QUICK_PRESET_ITEMS.filter(
    (item) =>
      (category === 'all' || item.category === category) &&
      (action === undefined || item.action === action)
  );
}

export function getQuickPresetGroups(category: QuickPresetCategory): {
  add: QuickPresetItem[];
  set: QuickPresetItem[];
} {
  const dedupeBySeconds = (items: QuickPresetItem[]): QuickPresetItem[] => {
    const seen = new Set<number>();
    const out: QuickPresetItem[] = [];
    for (const item of items) {
      if (seen.has(item.seconds)) continue;
      seen.add(item.seconds);
      out.push(item);
    }
    return out;
  };
  return {
    add: dedupeBySeconds(filterQuickPresets(category, 'add')),
    set: dedupeBySeconds(filterQuickPresets(category, 'set')),
  };
}

export function getQuickPresetSlotButtons(
  category: QuickPresetCategory,
  action: QuickPresetAction,
  maxCount: number
): QuickPresetItem[] {
  if (category === 'all' && maxCount === 3) {
    const preferred = action === 'add' ? [600, 1800, 3600] : [600, 1800, 3600];
    return preferred
      .map((sec) => QUICK_PRESET_ITEMS.find((i) => i.action === action && i.seconds === sec))
      .filter((i): i is QuickPresetItem => Boolean(i));
  }
  if (category === 'all' && maxCount === 6 && action === 'set') {
    const preferred = [180, 600, 900, 1800, 3600, 7200];
    return preferred
      .map((sec) => QUICK_PRESET_ITEMS.find((i) => i.action === 'set' && i.seconds === sec))
      .filter((i): i is QuickPresetItem => Boolean(i));
  }
  const { add, set } = getQuickPresetGroups(category);
  const pool = action === 'add' ? add : set;
  return pool.slice(0, Math.max(0, maxCount));
}

export function parseQuickPresetValue(
  raw: string
): { action: QuickPresetAction; seconds: number } | null {
  const trimmed = raw.trim();
  const match = /^(add|set):(\d+)$/.exec(trimmed);
  if (!match) return null;
  const seconds = parseInt(match[2], 10);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return { action: match[1] as QuickPresetAction, seconds };
}

export function loadQuickPresetCategory(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): QuickPresetCategory {
  try {
    const saved = storage?.getItem(QUICK_PRESET_CATEGORY_STORAGE_KEY);
    return isValidQuickPresetCategory(saved) ? saved : 'all';
  } catch {
    return 'all';
  }
}

export function saveQuickPresetCategory(
  category: QuickPresetCategory,
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): QuickPresetCategory {
  const safeCategory: QuickPresetCategory = isValidQuickPresetCategory(category) ? category : 'all';
  try {
    storage?.setItem(QUICK_PRESET_CATEGORY_STORAGE_KEY, safeCategory);
  } catch {
    // ignore storage quota/privacy failures
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(QUICK_PRESET_CATEGORY_EVENT, { detail: safeCategory }));
  }
  return safeCategory;
}

// ============================================================================
// v3.1.0: User-Created Custom Quick Presets with Labels
// ============================================================================

export type QuickPresetConcreteCategory = Exclude<QuickPresetCategory, 'all'>;

export interface CustomQuickPreset {
  id: string;
  label: string;
  category: QuickPresetConcreteCategory;
  action: QuickPresetAction;
  seconds: number;
  createdAt: string;
}

export const CUSTOM_QUICK_PRESETS_STORAGE_KEY = 'power_ctrl_custom_presets_v1';
export const CUSTOM_QUICK_PRESETS_EVENT = 'power-ctrl:custom-presets-changed';
export const MAX_CUSTOM_QUICK_PRESETS = 24;
export const MAX_CUSTOM_PRESET_SECONDS = 99 * 3600 + 59 * 60 + 59;

export function formatPresetDurationShort(seconds: number, lang: 'ko' | 'en', action: QuickPresetAction = 'set'): string {
  const safeSec = Math.max(1, Math.round(seconds));
  const h = Math.floor(safeSec / 3600);
  const m = Math.floor((safeSec % 3600) / 60);
  const s = safeSec % 60;
  const prefix = action === 'add' ? '+' : '';
  if (h > 0 && m === 0 && s === 0) return `${prefix}${h}${lang === 'en' ? 'h' : '시간'}`;
  if (h > 0 && s === 0) return `${prefix}${h}${lang === 'en' ? 'h' : '시간'}${m}${lang === 'en' ? 'm' : '분'}`;
  if (h > 0) return `${prefix}${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (m > 0 && s === 0) return `${prefix}${m}${lang === 'en' ? 'm' : '분'}`;
  if (m > 0) return `${prefix}${m}${lang === 'en' ? 'm' : '분'}${s}${lang === 'en' ? 's' : '초'}`;
  return `${prefix}${s}${lang === 'en' ? 's' : '초'}`;
}

export function customPresetToQuickItem(preset: CustomQuickPreset): QuickPresetItem {
  const shortKo = formatPresetDurationShort(preset.seconds, 'ko', preset.action);
  const shortEn = formatPresetDurationShort(preset.seconds, 'en', preset.action);
  return {
    id: preset.id,
    category: preset.category,
    action: preset.action,
    seconds: preset.seconds,
    labelKo: `★ ${preset.label} (${shortKo})`,
    labelEn: `★ ${preset.label} (${shortEn})`,
    shortKo: preset.label.length <= 6 ? preset.label : shortKo,
    shortEn: preset.label.length <= 7 ? preset.label : shortEn,
  };
}

export function sanitizeCustomQuickPresets(raw: unknown): CustomQuickPreset[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomQuickPreset[] = [];
  for (const entry of raw) {
    if (out.length >= MAX_CUSTOM_QUICK_PRESETS) break;
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const label = String(obj.label ?? '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 32);
    if (!label) continue;
    const rawCat = obj.category;
    const category: QuickPresetConcreteCategory =
      rawCat === 'breaks' || rawCat === 'shifts' || rawCat === 'maintenance' ? rawCat : 'breaks';
    const action: QuickPresetAction = obj.action === 'add' ? 'add' : 'set';
    const secsRaw = Number(obj.seconds);
    if (!Number.isFinite(secsRaw) || secsRaw <= 0) continue;
    const seconds = Math.min(MAX_CUSTOM_PRESET_SECONDS, Math.max(10, Math.round(secsRaw)));
    const rawId = String(obj.id ?? '').trim().slice(0, 48);
    const id = rawId && !seen.has(rawId) ? rawId : `custom-${out.length + 1}-${seconds}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const createdAt =
      typeof obj.createdAt === 'string' && obj.createdAt.trim()
        ? obj.createdAt.trim().slice(0, 40)
        : new Date(0).toISOString();
    out.push({ id, label, category, action, seconds, createdAt });
  }
  return out;
}

export function loadCustomQuickPresets(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): CustomQuickPreset[] {
  try {
    const raw = storage?.getItem(CUSTOM_QUICK_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCustomQuickPresets(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCustomQuickPresets(
  presets: CustomQuickPreset[],
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): CustomQuickPreset[] {
  const safe = sanitizeCustomQuickPresets(presets);
  try {
    storage?.setItem(CUSTOM_QUICK_PRESETS_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage quota/privacy failures
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(CUSTOM_QUICK_PRESETS_EVENT, { detail: safe }));
  }
  return safe;
}

export function createCustomQuickPreset(input: {
  label: string;
  category: QuickPresetConcreteCategory;
  action: QuickPresetAction;
  seconds: number;
  id?: string;
  createdAt?: string;
}): CustomQuickPreset | null {
  const label = input.label
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 32);
  if (!label) return null;
  if (!Number.isFinite(input.seconds) || input.seconds <= 0) return null;
  const seconds = Math.min(MAX_CUSTOM_PRESET_SECONDS, Math.max(10, Math.round(input.seconds)));
  const category: QuickPresetConcreteCategory =
    input.category === 'shifts' || input.category === 'maintenance' ? input.category : 'breaks';
  const action: QuickPresetAction = input.action === 'add' ? 'add' : 'set';
  const uniqueSuffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: input.id?.trim() || `custom-${uniqueSuffix}`,
    label,
    category,
    action,
    seconds,
    createdAt: input.createdAt || new Date().toISOString(),
  };
}

export function deleteCustomQuickPreset(
  presets: CustomQuickPreset[],
  id: string
): CustomQuickPreset[] {
  return presets.filter((p) => p.id !== id);
}

export function getMergedQuickPresetGroups(
  category: QuickPresetCategory,
  customPresets: ReadonlyArray<CustomQuickPreset> = []
): {
  add: QuickPresetItem[];
  set: QuickPresetItem[];
  customAdd: QuickPresetItem[];
  customSet: QuickPresetItem[];
} {
  const base = getQuickPresetGroups(category);
  const filteredCustom = customPresets
    .filter((p) => category === 'all' || p.category === category)
    .map(customPresetToQuickItem);
  return {
    add: base.add,
    set: base.set,
    customAdd: filteredCustom.filter((i) => i.action === 'add'),
    customSet: filteredCustom.filter((i) => i.action === 'set'),
  };
}

