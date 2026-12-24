import { useCallback, useState } from 'react';
import type { CompactWidgetDesign } from '../components/compact/CompactWidgetShared';
import { VALID_FONTS } from '../utils/backup/backupSchema';
import { getFontDisplayLabel } from '../utils/webPowerHelpers';

const LEGACY_DESIGN_MAP: Record<string, CompactWidgetDesign> = {
  standard: 'standard',
  cyber: 'cyber_hud',
  cyber_hud: 'cyber_hud',
  slim: 'minimal_bar',
  minimal_bar: 'minimal_bar',
  retro: 'retro_led',
  retro_led: 'retro_led',
  minimal: 'clean_card',
  clean_card: 'clean_card',
};

export const COMPACT_PREF_BOUNDS = {
  widgetWidth: [260, 440, 340],
  clockFontSize: [8, 28, 11],
  timerFontSize: [16, 38, 24],
  widgetOpacity: [20, 100, 100],
  mainOpacity: [30, 100, 100],
} as const;

export function parseClampedCompactInt(
  raw: string | number | null | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
      ? Number.parseInt(raw, 10)
      : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function sanitizeCompactFont(raw: string | null | undefined): string {
  return raw && VALID_FONTS.includes(raw) ? raw : 'font-malgun';
}

export function sanitizeCompactDesign(raw: string | null | undefined): CompactWidgetDesign {
  return (raw && LEGACY_DESIGN_MAP[raw]) || 'standard';
}

function persistCompactKey(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export interface UseCompactWidgetPrefsParams {
  lang: 'ko' | 'en';
  addLog: (msg: string) => void;
}

export function useCompactWidgetPrefs({ lang, addLog }: UseCompactWidgetPrefsParams) {
  const [widgetDesign, setWidgetDesignState] = useState<CompactWidgetDesign>(() => {
    try {
      return sanitizeCompactDesign(localStorage.getItem('power_widget_design'));
    } catch {
      return 'standard';
    }
  });

  const [widgetWidth, setWidgetWidthState] = useState<number>(() => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.widgetWidth;
    try {
      return parseClampedCompactInt(localStorage.getItem('power_widget_width'), def, min, max);
    } catch {
      return def;
    }
  });

  const [clockFontSize, setClockFontSizeState] = useState<number>(() => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.clockFontSize;
    try {
      return parseClampedCompactInt(localStorage.getItem('power_clock_font_size'), def, min, max);
    } catch {
      return def;
    }
  });

  const [timerFontSize, setTimerFontSizeState] = useState<number>(() => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.timerFontSize;
    try {
      return parseClampedCompactInt(localStorage.getItem('power_timer_font_size'), def, min, max);
    } catch {
      return def;
    }
  });

  const [widgetOpacity, setWidgetOpacityState] = useState<number>(() => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.widgetOpacity;
    try {
      return parseClampedCompactInt(localStorage.getItem('power_widget_opacity'), def, min, max);
    } catch {
      return def;
    }
  });

  const [showCurrentTimeCompact, setShowCurrentTimeCompact] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('power_show_current_time_compact');
      return saved ? saved === 'true' : false;
    } catch {
      return false;
    }
  });

  const [mainOpacity, setMainOpacityState] = useState<number>(() => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.mainOpacity;
    try {
      return parseClampedCompactInt(localStorage.getItem('power_main_opacity'), def, min, max);
    } catch {
      return def;
    }
  });

  const [selectedFont, setSelectedFontState] = useState<string>(() => {
    try {
      return sanitizeCompactFont(localStorage.getItem('power_selected_font'));
    } catch {
      return 'font-malgun';
    }
  });

  const setWidgetDesign = useCallback((val: CompactWidgetDesign) => {
    const next = sanitizeCompactDesign(val);
    setWidgetDesignState(next);
    persistCompactKey('power_widget_design', next);
  }, []);

  const setWidgetWidth = useCallback((val: number) => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.widgetWidth;
    const next = parseClampedCompactInt(val, def, min, max);
    setWidgetWidthState(next);
    persistCompactKey('power_widget_width', String(next));
  }, []);

  const setClockFontSize = useCallback((val: number) => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.clockFontSize;
    const next = parseClampedCompactInt(val, def, min, max);
    setClockFontSizeState(next);
    persistCompactKey('power_clock_font_size', String(next));
  }, []);

  const setTimerFontSize = useCallback((val: number) => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.timerFontSize;
    const next = parseClampedCompactInt(val, def, min, max);
    setTimerFontSizeState(next);
    persistCompactKey('power_timer_font_size', String(next));
  }, []);

  const setWidgetOpacity = useCallback((val: number) => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.widgetOpacity;
    const next = parseClampedCompactInt(val, def, min, max);
    setWidgetOpacityState(next);
    persistCompactKey('power_widget_opacity', String(next));
  }, []);

  const setMainOpacity = useCallback((val: number) => {
    const [min, max, def] = COMPACT_PREF_BOUNDS.mainOpacity;
    const next = parseClampedCompactInt(val, def, min, max);
    setMainOpacityState(next);
    persistCompactKey('power_main_opacity', String(next));
  }, []);

  const setSelectedFont = useCallback((val: string) => {
    const next = sanitizeCompactFont(val);
    setSelectedFontState(next);
    persistCompactKey('power_selected_font', next);
  }, []);

  const handleWidgetOpacityChange = useCallback(
    (val: number) => {
      setWidgetOpacity(val);
    },
    [setWidgetOpacity]
  );

  const handleShowCurrentTimeCompactChange = useCallback(
    (val: boolean) => {
      setShowCurrentTimeCompact(val);
      persistCompactKey('power_show_current_time_compact', String(val));
      if (lang === 'en') {
        addLog(val ? 'Show Current Time option enabled.' : 'Show Current Time option disabled.');
      } else {
        addLog(val ? '현재 시간 표시 옵션이 활성화되었습니다.' : '현재 시간 표시 옵션이 비활성화되었습니다.');
      }
    },
    [lang, addLog]
  );

  const handleFontChange = useCallback(
    (val: string) => {
      const next = sanitizeCompactFont(val);
      setSelectedFont(next);
      const fontLabel = getFontDisplayLabel(next, lang);
      addLog(lang === 'en' ? `Font changed to ${fontLabel}.` : `폰트가 ${fontLabel}로 변경되었습니다.`);
    },
    [lang, addLog, setSelectedFont]
  );

  return {
    widgetDesign,
    setWidgetDesign,
    widgetWidth,
    setWidgetWidth,
    clockFontSize,
    setClockFontSize,
    timerFontSize,
    setTimerFontSize,
    widgetOpacity,
    setWidgetOpacity,
    showCurrentTimeCompact,
    setShowCurrentTimeCompact,
    mainOpacity,
    setMainOpacity,
    selectedFont,
    setSelectedFont,
    handleWidgetOpacityChange,
    handleShowCurrentTimeCompactChange,
    handleFontChange,
  };
}
