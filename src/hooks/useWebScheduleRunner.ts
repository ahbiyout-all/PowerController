import { useEffect, useRef } from 'react';
import type { PowerMode, PowerSchedule } from '../types';
import { BACKUP_RESTORED_EVENT } from '../utils/backupHelpers';
import type { AppLang } from '../utils/i18n';
import {
  SCHEDULE_EXCEPTIONS_EVENT,
  SCHEDULE_EXCEPTIONS_STORAGE_KEY,
  loadScheduleExceptions,
  type ScheduleExceptionEntry,
} from '../utils/schedulerHolidays';
import { getSchedulerPowerModeLabel } from '../utils/schedulerRuleHelpers';
import {
  WEB_RULES_CHANGED_EVENT,
  WEB_SCHEDULE_RULES_KEY,
  evaluateAndAdvanceWebSchedules,
  loadWebScheduleRules,
  saveWebScheduleRules,
} from '../utils/webScheduleRunner';

export interface UseWebScheduleRunnerOptions {
  enabled: boolean;
  lang: AppLang;
  onTriggerRule: (
    mode: PowerMode,
    label: string,
    forceCloseApps: boolean,
    warningNotification: boolean
  ) => void;
  addLog: (msg: string) => void;
}

export function useWebScheduleRunner({
  enabled,
  lang,
  onTriggerRule,
  addLog,
}: UseWebScheduleRunnerOptions) {
  const rulesRef = useRef<PowerSchedule[]>(loadWebScheduleRules());
  const exceptionsRef = useRef<ScheduleExceptionEntry[]>(loadScheduleExceptions());
  const lastFiredMinuteRef = useRef<Record<string, string>>({});

  const langRef = useRef(lang);
  langRef.current = lang;
  const onTriggerRuleRef = useRef(onTriggerRule);
  onTriggerRuleRef.current = onTriggerRule;
  const addLogRef = useRef(addLog);
  addLogRef.current = addLog;

  useEffect(() => {
    if (!enabled) return;

    rulesRef.current = loadWebScheduleRules();
    exceptionsRef.current = loadScheduleExceptions();

    const syncRules = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }> | undefined)?.detail;
      if (detail?.source === 'runner') return;
      rulesRef.current = loadWebScheduleRules();
    };

    const syncExceptions = () => {
      exceptionsRef.current = loadScheduleExceptions();
    };

    const syncFromBackup = () => {
      rulesRef.current = loadWebScheduleRules();
      exceptionsRef.current = loadScheduleExceptions();
    };

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === WEB_SCHEDULE_RULES_KEY) {
        rulesRef.current = loadWebScheduleRules();
      }
      if (ev.key === null || ev.key === SCHEDULE_EXCEPTIONS_STORAGE_KEY) {
        exceptionsRef.current = loadScheduleExceptions();
      }
    };

    window.addEventListener(WEB_RULES_CHANGED_EVENT, syncRules);
    window.addEventListener(SCHEDULE_EXCEPTIONS_EVENT, syncExceptions);
    window.addEventListener(BACKUP_RESTORED_EVENT, syncFromBackup);
    window.addEventListener('storage', onStorage);

    const intervalId = window.setInterval(() => {
      const now = new Date();
      const activeLang = langRef.current;
      const result = evaluateAndAdvanceWebSchedules(
        rulesRef.current,
        exceptionsRef.current,
        now,
        lastFiredMinuteRef.current,
        activeLang
      );
      if (!result.listChanged) return;

      rulesRef.current = result.updatedRules;
      saveWebScheduleRules(result.updatedRules, 'runner');

      for (const rule of result.triggeredRules) {
        const modeLabel = getSchedulerPowerModeLabel(rule.mode, activeLang);
        if (activeLang === 'en') {
          addLogRef.current(
            `[Scheduler triggered] Rule "${rule.label}" matched. Initiating [${modeLabel}] action.`
          );
        } else {
          addLogRef.current(
            `[스케줄러 작동 트리거] "${rule.label}" 규칙 조건이 부합하여 [${modeLabel}] 동작을 실행합니다.`
          );
        }
        onTriggerRuleRef.current(
          rule.mode,
          rule.label,
          rule.forceCloseApps,
          rule.warningNotification
        );
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener(WEB_RULES_CHANGED_EVENT, syncRules);
      window.removeEventListener(SCHEDULE_EXCEPTIONS_EVENT, syncExceptions);
      window.removeEventListener(BACKUP_RESTORED_EVENT, syncFromBackup);
      window.removeEventListener('storage', onStorage);
    };
  }, [enabled]);
}
