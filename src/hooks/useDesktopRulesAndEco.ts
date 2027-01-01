import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../utils/soundEngine';
import { isCppWebView2Runtime, NativeAppRole, postCppHostRpc } from '../utils/cppWebViewBridge';
import type { SoundTheme } from '../types';
import {
  ScheduleRuleItem,
  encodeDaysCsv,
  serializeRulesForCpp,
  buildDefaultDesktopLogs,
} from '../utils/desktopHelpers';
import type { AppLang } from '../utils/i18n';
import {
  SCHEDULE_EXCEPTIONS_EVENT,
  SCHEDULE_EXCEPTIONS_STORAGE_KEY,
  evaluateDateException,
  loadScheduleExceptions,
  normalizeScheduleExceptions,
  saveScheduleExceptions,
  type ScheduleExceptionEntry,
} from '../utils/schedulerHolidays';

export interface UseDesktopRulesAndEcoParams {
  lockedRole?: NativeAppRole | null;
  currentLang: AppLang;
  currentLangRef: React.MutableRefObject<AppLang>;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  currentSoundTheme: SoundTheme;
  powerSavingToggle: boolean;
  isPowerSavingActive: boolean;
  battery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
  showInAppToast: (msg: string) => void;
  onRuleBeforeTrigger?: (rule: ScheduleRuleItem) => boolean;
  onRuleTriggerPreview?: (rule: ScheduleRuleItem) => void;
}

export function useDesktopRulesAndEco({
  lockedRole = null,
  currentLang,
  currentLangRef,
  isEn,
  L,
  currentSoundTheme,
  powerSavingToggle,
  isPowerSavingActive,
  battery,
  showInAppToast,
  onRuleBeforeTrigger,
  onRuleTriggerPreview,
}: UseDesktopRulesAndEcoParams) {
  const [rules, setRules] = useState<ScheduleRuleItem[]>(() => {
    try {
      if (isCppWebView2Runtime()) return [];
      const saved = localStorage.getItem('power_desktop_schedule_rules');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed as ScheduleRuleItem[];
      }
    } catch {
      // Ignore malformed storage
    }
    return [];
  });

  const persistScheduleRules = (nextRules: ScheduleRuleItem[]) => {
    try {
      localStorage.setItem('power_desktop_schedule_rules', JSON.stringify(nextRules));
    } catch {
      // Ignore storage quota errors
    }
    if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
      postCppHostRpc('save_rules', {
        rules: serializeRulesForCpp(nextRules),
        exceptions: loadScheduleExceptions(),
      });
    }
  };

  const [logs, setLogs] = useState<string[]>(() => buildDefaultDesktopLogs(currentLang));

  const effectiveEcoActive =
    powerSavingToggle &&
    (isPowerSavingActive || Boolean(battery && !battery.charging && battery.level <= 20));
  const prevEcoActiveRef = useRef<boolean>(false);
  useEffect(() => {
    if (effectiveEcoActive === prevEcoActiveRef.current) return;
    prevEcoActiveRef.current = effectiveEcoActive;
    const isEnNow = currentLangRef.current === 'en';
    const ts = new Date().toLocaleTimeString(isEnNow ? 'en-US' : 'ko-KR');
    if (effectiveEcoActive) {
      setLogs(prev => [
        isEnNow
          ? `[${ts}] [Smart Eco Mode] Battery <= 20% detected: floating widget dimmed.`
          : `[${ts}] [스마트 절전] 배터리 20% 이하 감지: 플로팅 위젯 투명도를 낮췄습니다 (OS 밝기 제어 미포함).`,
        ...prev.slice(0, 49),
      ]);
      showInAppToast(
        isEnNow
          ? 'Smart Eco Mode active: floating widget dimmed (Battery <= 20%).'
          : '배터리 20% 이하 감지: 플로팅 위젯 투명도를 낮췄습니다.'
      );
    } else {
      setLogs(prev => [
        isEnNow
          ? `[${ts}] [Smart Eco Mode] Power restored or battery > 20%: normal widget opacity resumed.`
          : `[${ts}] [스마트 절전] 전원 연결 또는 배터리 회복으로 일반 모드로 복귀했습니다.`,
        ...prev.slice(0, 49),
      ]);
    }
  }, [effectiveEcoActive]);

  const onRuleBeforeTriggerRef = useRef(onRuleBeforeTrigger);
  onRuleBeforeTriggerRef.current = onRuleBeforeTrigger;
  const onRuleTriggerPreviewRef = useRef(onRuleTriggerPreview);
  onRuleTriggerPreviewRef.current = onRuleTriggerPreview;
  const showInAppToastRef = useRef(showInAppToast);
  showInAppToastRef.current = showInAppToast;
  const labelFnRef = useRef(L);
  labelFnRef.current = L;

  const [scheduleExceptions, setScheduleExceptions] = useState<ScheduleExceptionEntry[]>(() =>
    loadScheduleExceptions()
  );

  const updateScheduleExceptions = (next: ScheduleExceptionEntry[]) => {
    const normalized = normalizeScheduleExceptions(next);
    saveScheduleExceptions(normalized);
    setScheduleExceptions(normalized);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SCHEDULE_EXCEPTIONS_EVENT, { detail: { exceptions: normalized, source: 'self' } }));
    }
    if (isCppWebView2Runtime() && lockedRole !== 'scheduler') {
      postCppHostRpc('save_schedule_exceptions', { exceptions: normalized });
    }
  };

  useEffect(() => {
    const syncExceptions = (ev?: Event) => {
      const rawDetail = (ev as CustomEvent<ScheduleExceptionEntry[] | { exceptions?: ScheduleExceptionEntry[]; source?: string }> | undefined)?.detail;
      const isSelf = !Array.isArray(rawDetail) && rawDetail?.source === 'self';
      const detailList = Array.isArray(rawDetail) ? rawDetail : rawDetail?.exceptions;
      const next = Array.isArray(detailList) ? normalizeScheduleExceptions(detailList) : loadScheduleExceptions();
      setScheduleExceptions(next);
      if (!isSelf && isCppWebView2Runtime() && lockedRole !== 'scheduler') {
        postCppHostRpc('save_schedule_exceptions', { exceptions: next });
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === SCHEDULE_EXCEPTIONS_STORAGE_KEY) {
        syncExceptions();
      }
    };
    window.addEventListener(SCHEDULE_EXCEPTIONS_EVENT, syncExceptions);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SCHEDULE_EXCEPTIONS_EVENT, syncExceptions);
      window.removeEventListener('storage', onStorage);
    };
  }, [lockedRole]);

  const lastFiredRuleMinuteRef = useRef<Record<string, string>>({});
  useEffect(() => {
    if (isCppWebView2Runtime() || lockedRole === 'scheduler') return;
    const checker = setInterval(() => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const hhmm = `${hh}:${mm}`;
      const dow = String(now.getDay());
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const dateStamp = `${todayIso} ${hhmm}`;
      const exceptionCheck = evaluateDateException(todayIso, scheduleExceptions);

      rules.forEach(rule => {
        if (!rule.enabled || rule.time !== hhmm) return;
        const allowedDays = encodeDaysCsv(rule.days).split(',');
        if (!allowedDays.includes(dow)) return;
        if (lastFiredRuleMinuteRef.current[rule.id] === dateStamp) return;
        if (!exceptionCheck.allowed) {
          lastFiredRuleMinuteRef.current[rule.id] = dateStamp;
          const ts = now.toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
          const reasonLabel =
            exceptionCheck.reason === 'skip_holiday'
              ? exceptionCheck.matched?.label || todayIso
              : isEn
              ? 'outside active window'
              : '실행 허용 기간 외';
          setLogs(prev => [
            isEn
              ? `[${ts}] [Schedule Skipped] '${rule.name}' skipped due to exception (${reasonLabel})`
              : `[${ts}] [예외일 건너뜀] '${rule.name}' 규칙(${hhmm}) 실행 생략 (${reasonLabel})`,
            ...prev.slice(0, 49),
          ]);
          return;
        }
        lastFiredRuleMinuteRef.current[rule.id] = dateStamp;

        if (onRuleBeforeTriggerRef.current?.(rule)) {
          return;
        }

        if (onRuleTriggerPreviewRef.current) {
          onRuleTriggerPreviewRef.current(rule);
          return;
        }

        soundEngine.play(currentSoundTheme, rule.mode === 'alarm' ? 'timerAlarm' : 'actionSuccess');
        const ts = now.toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
        setLogs(prev => [
          isEn
            ? `[${ts}] [Schedule Matched] '${rule.name}' triggered (${rule.mode})`
            : `[${ts}] [예약 실행] '${rule.name}' 규칙 시각(${hhmm}) 도달 — 동작: ${rule.mode}`,
          ...prev.slice(0, 49),
        ]);
        showInAppToastRef.current(
          labelFnRef.current(
            `예약 규칙 [${rule.name}] 시각(${hhmm}) 도달`,
            `Scheduled rule [${rule.name}] triggered at ${hhmm}`
          )
        );
      });
    }, 1000);
    return () => clearInterval(checker);
  }, [rules, scheduleExceptions, currentSoundTheme, lockedRole, isEn]);

  return {
    rules,
    setRules,
    persistScheduleRules,
    scheduleExceptions,
    setScheduleExceptions,
    updateScheduleExceptions,
    logs,
    setLogs,
    effectiveEcoActive,
  };
}
