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
      postCppHostRpc('save_rules', { rules: serializeRulesForCpp(nextRules) });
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
      if (isCppWebView2Runtime()) {
        postCppHostRpc('set_display_brightness', { percent: 45 });
      }
      setLogs(prev => [
        isEnNow
          ? `[${ts}] [Smart Eco Mode] Battery <= 20% detected: Eco dim activated.`
          : `[${ts}] [스마트 절전] 배터리 20% 이하 감지: 화면 절전 및 백라이트 절감 모드가 가동되었습니다.`,
        ...prev.slice(0, 49),
      ]);
      showInAppToast(
        isEnNow
          ? 'Smart Eco Mode active (Battery <= 20%).'
          : '배터리 20% 이하 감지: 스마트 절전 모드가 활성화되었습니다.'
      );
    } else {
      if (isCppWebView2Runtime()) {
        postCppHostRpc('set_display_brightness', { percent: 80 });
      }
      setLogs(prev => [
        isEnNow
          ? `[${ts}] [Smart Eco Mode] Power restored or battery > 20%: normal brightness resumed.`
          : `[${ts}] [스마트 절전] 전원 연결 또는 배터리 회복으로 일반 모드로 복귀했습니다.`,
        ...prev.slice(0, 49),
      ]);
    }
  }, [effectiveEcoActive]);

  const onRuleBeforeTriggerRef = useRef(onRuleBeforeTrigger);
  onRuleBeforeTriggerRef.current = onRuleBeforeTrigger;
  const showInAppToastRef = useRef(showInAppToast);
  showInAppToastRef.current = showInAppToast;
  const labelFnRef = useRef(L);
  labelFnRef.current = L;

  const lastFiredRuleMinuteRef = useRef<Record<string, string>>({});
  useEffect(() => {
    if (isCppWebView2Runtime() || lockedRole === 'scheduler') return;
    const checker = setInterval(() => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const hhmm = `${hh}:${mm}`;
      const dow = String(now.getDay());
      const dateStamp = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()} ${hhmm}`;

      rules.forEach(rule => {
        if (!rule.enabled || rule.time !== hhmm) return;
        const allowedDays = encodeDaysCsv(rule.days).split(',');
        if (!allowedDays.includes(dow)) return;
        if (lastFiredRuleMinuteRef.current[rule.id] === dateStamp) return;
        lastFiredRuleMinuteRef.current[rule.id] = dateStamp;

        if (onRuleBeforeTriggerRef.current?.(rule)) {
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
  }, [rules, currentSoundTheme, lockedRole, isEn]);

  return {
    rules,
    setRules,
    persistScheduleRules,
    logs,
    setLogs,
    effectiveEcoActive,
  };
}
