import type { PowerSchedule } from '../types';
import type { AppLang } from './i18n';
import {
  evaluateDateException,
  type ScheduleExceptionEntry,
} from './schedulerHolidays';
import { sortTriggeredRulesNonDestructiveFirst } from './uxHelpers';

export const WEB_SCHEDULE_RULES_KEY = 'system_power_scheduler_rules_v2';
export const WEB_RULES_CHANGED_EVENT = 'power:web-rules-changed';

export function loadWebScheduleRules(): PowerSchedule[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WEB_SCHEDULE_RULES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PowerSchedule[]) : [];
  } catch {
    return [];
  }
}

export function saveWebScheduleRules(updatedRules: PowerSchedule[], source = 'editor'): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(WEB_SCHEDULE_RULES_KEY, JSON.stringify(updatedRules));
    } catch {
      // Ignore storage quota errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WEB_RULES_CHANGED_EVENT, { detail: { source } }));
  }
}

export interface EvaluateWebSchedulesResult {
  listChanged: boolean;
  updatedRules: PowerSchedule[];
  triggeredRules: PowerSchedule[];
}

export function evaluateAndAdvanceWebSchedules(
  rules: PowerSchedule[],
  exceptions: ScheduleExceptionEntry[],
  currentDate: Date,
  lastFiredRuleMinute: Record<string, string>,
  lang: AppLang = 'ko'
): EvaluateWebSchedulesResult {
  const curH = currentDate.getHours();
  const curM = currentDate.getMinutes();
  const curDay = currentDate.getDay();
  const todayIso = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
  const minuteStamp = `${todayIso} ${String(curH).padStart(2, '0')}:${String(curM).padStart(2, '0')}`;
  const exceptionCheck = evaluateDateException(todayIso, exceptions);

  let listChanged = false;
  const matchedRules: PowerSchedule[] = [];

  const updatedRules = rules.map((rule) => {
    if (!rule.isActive) return rule;
    if (lastFiredRuleMinute[rule.id] === minuteStamp) return rule;
    if (rule.type !== 'once' && !exceptionCheck.allowed) return rule;

    let shouldTrigger = false;
    const targetTimeStr = rule.time || '';
    const [tgtH, tgtM] = targetTimeStr.split(':').map(Number);

    if (rule.type === 'once') {
      const matchesDate = !rule.date || rule.date === todayIso;
      if (matchesDate && Number.isFinite(tgtH) && Number.isFinite(tgtM) && curH === tgtH && curM === tgtM) {
        shouldTrigger = true;
      }
    } else if (rule.type === 'daily') {
      if (Number.isFinite(tgtH) && Number.isFinite(tgtM) && curH === tgtH && curM === tgtM) {
        shouldTrigger = true;
      }
    } else if (rule.type === 'weekly') {
      const matchesDay = rule.days?.includes(curDay);
      if (matchesDay && Number.isFinite(tgtH) && Number.isFinite(tgtM) && curH === tgtH && curM === tgtM) {
        shouldTrigger = true;
      }
    } else if (rule.type === 'interval') {
      const createdDate = new Date(rule.createdAt);
      const diffMs = currentDate.getTime() - createdDate.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      const interval = rule.intervalMinutes || 30;
      if (Number.isFinite(diffMins) && diffMins > 0 && diffMins % interval === 0) {
        shouldTrigger = true;
      }
    }

    if (shouldTrigger) {
      lastFiredRuleMinute[rule.id] = minuteStamp;
      listChanged = true;
      matchedRules.push(rule);
      return {
        ...rule,
        isActive: rule.type === 'once' ? false : rule.isActive,
        lastExecuted: currentDate.toLocaleString(lang === 'en' ? 'en-US' : 'ko-KR'),
      };
    }
    return rule;
  });

  return {
    listChanged,
    updatedRules,
    triggeredRules: sortTriggeredRulesNonDestructiveFirst(matchedRules),
  };
}
