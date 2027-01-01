import React, { useState, useEffect, useRef } from 'react';
import { Calendar, LayoutList, Plus, Search } from 'lucide-react';
import { PowerMode, PowerSchedule, ScheduleType, ThemeType } from '../types';
import { useBackupRestoreSync } from '../hooks/useBackupRestoreSync';
import {
  countOverlappingRuleTimes,
  filterScheduleRules,
  formatRelativeDuration,
  generateUniqueRuleId,
  getTodayIsoLocal,
  isDestructivePowerAction,
  summarizeScheduleRules,
  type ScheduleRuleFilterMode,
} from '../utils/uxHelpers';
import {
  WEB_RULES_CHANGED_EVENT,
  evaluateAndAdvanceWebSchedules,
  loadWebScheduleRules,
  saveWebScheduleRules,
} from '../utils/webScheduleRunner';
import {
  duplicateScheduleRule,
  getBulkRuleToggleState,
  getSchedulerPowerModeLabel,
  POPULAR_SCHEDULE_TITLES,
  SCHEDULER_THEME_CONFIGS,
  setAllScheduleRulesActive,
} from '../utils/schedulerRuleHelpers';
import { SchedulerRuleForm } from './scheduler/SchedulerRuleForm';
import { SchedulerRuleCard } from './scheduler/SchedulerRuleCard';
import { WeeklyScheduleTimeline } from './scheduler/WeeklyScheduleTimeline';
import { ScheduleExceptionsCard } from './scheduler/ScheduleExceptionsCard';
import {
  SCHEDULE_EXCEPTIONS_EVENT,
  loadScheduleExceptions,
  normalizeScheduleExceptions,
  saveScheduleExceptions,
  type ScheduleExceptionEntry,
} from '../utils/schedulerHolidays';

export { POPULAR_SCHEDULE_TITLES };

interface AdvancedSchedulerProps {
  onTriggerRule: (mode: PowerMode, label: string, forceCloseApps: boolean, warningNotification: boolean) => void;
  addLog: (msg: string) => void;
  soundEnabled: boolean;
  playWarningTick: () => void;
  lang?: 'ko' | 'en';
  theme?: ThemeType;
  disableInternalRunner?: boolean;
}

export default function AdvancedScheduler({
  onTriggerRule,
  addLog,
  lang = 'ko',
  theme = 'beige',
  disableInternalRunner = false,
}: AdvancedSchedulerProps) {
  const currentSchedTheme = SCHEDULER_THEME_CONFIGS[theme] || SCHEDULER_THEME_CONFIGS.beige;
  const [rules, setRules] = useState<PowerSchedule[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null);
  const [confirmingTestId, setConfirmingTestId] = useState<string | null>(null);
  const [ruleQuery, setRuleQuery] = useState('');
  const [ruleFilter, setRuleFilter] = useState<ScheduleRuleFilterMode>('all');
  const [viewMode, setViewMode] = useState<'list' | 'timeline'>('list');
  const [exceptions, setExceptions] = useState<ScheduleExceptionEntry[]>(() =>
    loadScheduleExceptions()
  );

  const [label, setLabel] = useState('');
  const [type, setType] = useState<ScheduleType>('daily');
  const [mode, setMode] = useState<PowerMode>('shutdown');
  const [onceDate, setOnceDate] = useState<string>(() => getTodayIsoLocal());
  const [timeH, setTimeH] = useState('22');
  const [timeM, setTimeM] = useState('00');
  const [intervalMins, setIntervalMins] = useState(60);
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [forceCloseApps, setForceCloseApps] = useState(true);
  const [warningNotification, setWarningNotification] = useState(true);

  const [nowTime, setNowTime] = useState<Date>(new Date());
  const schedulerTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastFiredRuleMinuteRef = useRef<Record<string, string>>({});
  const formContainerRef = useRef<HTMLFormElement | null>(null);
  const langRef = useRef(lang);
  langRef.current = lang;
  const addLogRef = useRef(addLog);
  addLogRef.current = addLog;
  const onTriggerRuleRef = useRef(onTriggerRule);
  onTriggerRuleRef.current = onTriggerRule;

  useEffect(() => {
    if (!deletingRuleId) return;
    const t = setTimeout(() => setDeletingRuleId(null), 4000);
    return () => clearTimeout(t);
  }, [deletingRuleId]);

  useEffect(() => {
    if (!confirmingTestId) return;
    const t = setTimeout(() => setConfirmingTestId(null), 4000);
    return () => clearTimeout(t);
  }, [confirmingTestId]);

  useEffect(() => {
    if (!showAddForm) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        resetForm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddForm]);

  useEffect(() => {
    setRules(loadWebScheduleRules());
    const onRulesChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source?: string }> | undefined)?.detail;
      if (detail?.source === 'editor') return;
      setRules(loadWebScheduleRules());
    };
    window.addEventListener(WEB_RULES_CHANGED_EVENT, onRulesChanged);
    return () => window.removeEventListener(WEB_RULES_CHANGED_EVENT, onRulesChanged);
  }, []);

  useBackupRestoreSync((snapshot) => {
    setRules(snapshot.schedules as unknown as PowerSchedule[]);
    if (Array.isArray(snapshot.preferences?.scheduleExceptions)) {
      setExceptions(normalizeScheduleExceptions(snapshot.preferences.scheduleExceptions));
    } else {
      setExceptions(loadScheduleExceptions());
    }
  });

  const saveRules = (updatedRules: PowerSchedule[]) => {
    setRules(updatedRules);
    saveWebScheduleRules(updatedRules, 'editor');
  };

  useEffect(() => {
    schedulerTimerRef.current = setInterval(() => {
      const currentNow = new Date();
      setNowTime(currentNow);
      if (!disableInternalRunner) {
        checkAndExecuteRules(currentNow);
      }
    }, 1000);

    return () => {
      if (schedulerTimerRef.current) {
        clearInterval(schedulerTimerRef.current);
      }
    };
  }, [rules, exceptions, disableInternalRunner]);

  const checkAndExecuteRules = (currentDate: Date) => {
    const activeLang = langRef.current;
    const result = evaluateAndAdvanceWebSchedules(
      rules,
      exceptions,
      currentDate,
      lastFiredRuleMinuteRef.current,
      activeLang
    );

    if (result.listChanged) {
      saveRules(result.updatedRules);
      for (const rule of result.triggeredRules) {
        const modeLabel = getSchedulerPowerModeLabel(rule.mode, activeLang);
        if (activeLang === 'en') {
          addLogRef.current(`[Scheduler triggered] Rule "${rule.label}" matched. Initiating [${modeLabel}] action.`);
        } else {
          addLogRef.current(`[스케줄러 작동 트리거] "${rule.label}" 규칙 조건이 부합하여 [${modeLabel}] 동작을 실행합니다.`);
        }
        onTriggerRuleRef.current(rule.mode, rule.label, rule.forceCloseApps, rule.warningNotification);
      }
    }
  };

  const resetForm = () => {
    setLabel('');
    setType('daily');
    setMode('shutdown');
    setOnceDate(getTodayIsoLocal());
    setTimeH('22');
    setTimeM('00');
    setIntervalMins(60);
    setSelectedDays([1, 2, 3, 4, 5]);
    setForceCloseApps(true);
    setWarningNotification(true);
    setErrorMsg('');
    setEditingRuleId(null);
    setShowAddForm(false);
  };

  const handleStartEdit = (rule: PowerSchedule, e: React.MouseEvent) => {
    e.stopPropagation();
    setErrorMsg('');
    setDeletingRuleId(null);
    setConfirmingTestId(null);
    setEditingRuleId(rule.id);
    setLabel(rule.label);
    setType(rule.type);
    setMode(rule.mode);
    setOnceDate(rule.date || getTodayIsoLocal());
    if (rule.time) {
      const [rawH = '22', rawM = '00'] = rule.time.split(':');
      const parsedH = Math.min(23, Math.max(0, Number.parseInt(rawH, 10) || 0));
      const parsedM = Math.min(59, Math.max(0, Number.parseInt(rawM, 10) || 0));
      setTimeH(String(parsedH).padStart(2, '0'));
      setTimeM(String(parsedM).padStart(2, '0'));
    }
    if (rule.days) {
      setSelectedDays(rule.days);
    }
    if (rule.intervalMinutes) {
      setIntervalMins(rule.intervalMinutes);
    }
    setForceCloseApps(!!rule.forceCloseApps);
    setWarningNotification(!!rule.warningNotification);
    setShowAddForm(true);
    addLog(lang === 'en' ? `Entering edit mode for rule: "${rule.label}"` : `스케줄러 수정 모드 진입: "${rule.label}"`);

    setTimeout(() => {
      formContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setErrorMsg(lang === 'en' ? 'Please provide a schedule name description.' : '규칙 설명(예: 전원 안전 끄기)을 명시해주세요.');
      return;
    }

    if (type === 'weekly' && selectedDays.length === 0) {
      setErrorMsg(lang === 'en' ? 'Please select at least one weekday.' : '반복할 요일을 하루 이상 지정해주세요.');
      return;
    }

    if (type === 'interval' && (!intervalMins || intervalMins <= 0)) {
      setErrorMsg(lang === 'en' ? 'Interval must be at least 1 minute.' : '반복 간격은 최소 1분 이상 설정해야 합니다.');
      return;
    }

    if (editingRuleId) {
      const updated = rules.map(r =>
        r.id === editingRuleId
          ? {
              ...r,
              label: trimmedLabel,
              type,
              mode,
              date: type === 'once' ? onceDate || getTodayIsoLocal() : undefined,
              time: type !== 'interval' ? `${timeH.padStart(2, '0')}:${timeM.padStart(2, '0')}` : undefined,
              days: type === 'weekly' ? selectedDays : undefined,
              intervalMinutes: type === 'interval' ? intervalMins : undefined,
              forceCloseApps,
              warningNotification,
            }
          : r
      );
      saveRules(updated);
      addLog(lang === 'en' ? `Schedule rule updated: "${trimmedLabel}"` : `스케줄 규칙 수정 완료: "${trimmedLabel}"`);
      resetForm();
    } else {
      const newRule: PowerSchedule = {
        id: generateUniqueRuleId('rule'),
        label: trimmedLabel,
        type,
        mode,
        date: type === 'once' ? onceDate || getTodayIsoLocal() : undefined,
        time: type !== 'interval' ? `${timeH.padStart(2, '0')}:${timeM.padStart(2, '0')}` : undefined,
        days: type === 'weekly' ? selectedDays : undefined,
        intervalMinutes: type === 'interval' ? intervalMins : undefined,
        forceCloseApps,
        warningNotification,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      saveRules([...rules, newRule]);
      addLog(lang === 'en' ? `New schedule rule registered successfully: "${trimmedLabel}"` : `새 예약 스케줄 규칙 등록 성공: "${trimmedLabel}"`);
      resetForm();
    }
  };

  const handleDeleteRule = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (deletingRuleId !== id) {
      setDeletingRuleId(id);
      setConfirmingTestId(null);
      return;
    }
    setDeletingRuleId(null);
    saveRules(rules.filter(r => r.id !== id));
    addLog(lang === 'en' ? 'Schedule rule completely deleted.' : '스케줄 규칙을 데이터베이스에서 삭제했습니다.');
  };

  const handleDuplicateRule = (rule: PowerSchedule, e: React.MouseEvent) => {
    e.stopPropagation();
    const copy = duplicateScheduleRule(rule, lang);
    saveRules([...rules, copy]);
    addLog(
      lang === 'en'
        ? `Schedule rule duplicated at same time: "${copy.label}"`
        : `동일 시각 중복 예약 규칙 복제 완료: "${copy.label}"`
    );
  };

  const toggleRuleActive = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = rules.map(r => {
      if (r.id === id) {
        const newState = !r.isActive;
        addLog(
          lang === 'en'
            ? `Scheduler rule "${r.label}" status set to [${newState ? 'On' : 'Off'}].`
            : `스케줄러 "${r.label}" 활성 상태를 [${newState ? '켜기' : '끄기'}] 설정했습니다.`
        );
        return { ...r, isActive: newState };
      }
      return r;
    });
    saveRules(updated);
  };

  const handleManualTrigger = (rule: PowerSchedule, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDestructivePowerAction(rule.mode) && confirmingTestId !== rule.id) {
      setConfirmingTestId(rule.id);
      setDeletingRuleId(null);
      return;
    }
    setConfirmingTestId(null);
    addLog(
      lang === 'en'
        ? `Manual override triggered for schedule rule "${rule.label}".`
        : `사용자가 스케줄 규칙 "${rule.label}"을 즉시 실행하였습니다.`
    );
    onTriggerRule(rule.mode, rule.label, rule.forceCloseApps, rule.warningNotification);
  };

  const toggleDaySelection = (dayNum: number) => {
    if (selectedDays.includes(dayNum)) {
      setSelectedDays(selectedDays.filter(d => d !== dayNum));
    } else {
      setSelectedDays([...selectedDays, dayNum].sort());
    }
  };

  const handleSetAllRulesActive = (targetActive: boolean) => {
    const updated = setAllScheduleRulesActive(rules, targetActive);
    saveRules(updated);
    addLog(
      lang === 'en'
        ? `${targetActive ? 'Enabled' : 'Paused'} all ${updated.length} schedule rules.`
        : `전체 ${updated.length}개 스케줄 규칙을 [${targetActive ? '모두 켜기' : '모두 끄기'}] 처리했습니다.`
    );
  };

  const summary = summarizeScheduleRules(rules, nowTime);
  const nextDiffSec = summary.nextDate
    ? Math.max(0, Math.floor((summary.nextDate.getTime() - nowTime.getTime()) / 1000))
    : null;
  const filteredRules = filterScheduleRules<PowerSchedule>(rules, ruleQuery, ruleFilter);
  const bulkState = getBulkRuleToggleState(rules);

  return (
    <div className={`rounded-xl border p-4 transition-all duration-300 flex flex-col flex-1 h-full select-none text-left ${currentSchedTheme.container}`}>
      <div className="flex items-center justify-between mb-2.5 border-b border-gray-100/10 pb-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Calendar className="w-4.5 h-4.5 text-blue-500 shrink-0" />
          <h3 className="font-display font-semibold text-sm truncate">
            {lang === 'en' ? 'Adaptive Multi-Scheduler Engine' : '고성능 전력 다중 스케줄러'}
          </h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label={lang === 'en' ? 'Schedule view mode' : '스케줄 보기 방식'}
            className="flex items-center gap-0.5 p-0.5 rounded-lg border border-gray-500/20"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`px-2 py-1 rounded-md text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'list' ? 'bg-blue-600 text-white' : currentSchedTheme.cardSubtext
              }`}
            >
              <LayoutList className="w-3 h-3" />
              <span>{lang === 'en' ? 'List' : '목록'}</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'timeline'}
              onClick={() => setViewMode('timeline')}
              className={`px-2 py-1 rounded-md text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'timeline' ? 'bg-blue-600 text-white' : currentSchedTheme.cardSubtext
              }`}
            >
              <Calendar className="w-3 h-3" />
              <span>{lang === 'en' ? 'Timeline' : '타임라인'}</span>
            </button>
          </div>
          <button
            id="btn-toggle-add-sched"
            type="button"
            onClick={() => {
              setErrorMsg('');
              if (editingRuleId) {
                resetForm();
              } else {
                setShowAddForm(!showAddForm);
              }
            }}
            className={`text-xs flex items-center gap-1 shrink-0 ${editingRuleId ? 'bg-amber-500 hover:bg-amber-600' : 'bg-blue-500 hover:bg-blue-600'} active:scale-95 text-white px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-all shadow`}
          >
            {editingRuleId
              ? lang === 'en' ? 'Cancel Edit' : '수정 취소'
              : showAddForm
              ? lang === 'en' ? 'Collapse' : '접기'
              : lang === 'en' ? 'Create Rule' : '규칙 생성'}
            <Plus className={`w-3.5 h-3.5 transition-transform duration-200 ${showAddForm || editingRuleId ? 'rotate-45' : ''}`} />
          </button>
        </div>
      </div>

      {/* Compact status summary strip with quick Enable-All / Pause-All bulk controls */}
      <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] mb-2.5 px-2.5 py-1.5 rounded-lg border ${currentSchedTheme.form}`}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`font-semibold tabular-nums ${currentSchedTheme.cardSubtext}`}>
            {lang === 'en'
              ? `Active ${summary.active} / ${summary.total} rules`
              : `활성 ${summary.active} / 전체 ${summary.total}개 규칙`}
          </span>
          {(bulkState === 'all_paused' || bulkState === 'mixed') && (
            <button
              type="button"
              id="btn-sched-enable-all"
              onClick={() => handleSetAllRulesActive(true)}
              className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              {lang === 'en' ? 'Enable All' : '모두 켜기'}
            </button>
          )}
          {(bulkState === 'all_active' || bulkState === 'mixed') && (
            <button
              type="button"
              id="btn-sched-pause-all"
              onClick={() => handleSetAllRulesActive(false)}
              className="text-[10.5px] font-bold text-blue-500 hover:underline cursor-pointer whitespace-nowrap"
            >
              {lang === 'en' ? 'Pause All' : '모두 끄기'}
            </button>
          )}
        </div>
        {summary.nextRule && nextDiffSec !== null ? (
          <span className="font-mono tabular-nums font-semibold text-blue-500 truncate max-w-[260px]">
            {lang === 'en'
              ? `Next: ${summary.nextRule.label} (in ${formatRelativeDuration(nextDiffSec, 'en')})`
              : `다음: ${summary.nextRule.label} (${formatRelativeDuration(nextDiffSec, 'ko')} 후)`}
          </span>
        ) : (
          <span className={currentSchedTheme.cardSubtext}>
            {lang === 'en' ? 'No upcoming active rule' : '예정된 활성 규칙 없음'}
          </span>
        )}
      </div>

      {rules.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
          <div className="relative flex-1 min-w-[140px]">
            <Search className="w-3 h-3 text-gray-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={ruleQuery}
              onChange={(e) => setRuleQuery(e.target.value)}
              placeholder={lang === 'en' ? 'Filter rules by name, time, or mode...' : '규칙명, 시각(23:00), 동작 검색...'}
              className={`w-full text-[11px] pl-6 pr-2 py-1 rounded-md border focus:outline-none focus:ring-1 ${currentSchedTheme.input}`}
            />
          </div>
          <div className="flex items-center gap-0.5 p-0.5 rounded-md border border-gray-500/20">
            {(['all', 'active', 'paused'] as ScheduleRuleFilterMode[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setRuleFilter(f)}
                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  ruleFilter === f ? 'bg-blue-600 text-white' : currentSchedTheme.cardSubtext
                }`}
              >
                {f === 'all'
                  ? lang === 'en' ? 'All' : '전체'
                  : f === 'active'
                  ? lang === 'en' ? 'Active' : '활성'
                  : lang === 'en' ? 'Paused' : '꺼짐'}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-3 leading-relaxed">
        {lang === 'en'
          ? 'Coordinate multiple automated computer power down operations. Multiple scheduler criteria run securely inside localized background checks.'
          : '시간/요일/단위 간격을 조율해 컴퓨터 전원 자동 오프 동작을 세대 수준으로 조율하세요. 다중 배치 제어가 로컬 캐시를 기반으로 상시 감시 전개됩니다.'}
      </p>

      <ScheduleExceptionsCard
        lang={lang}
        exceptions={exceptions}
        onChange={(next) => {
          setExceptions(next);
          saveScheduleExceptions(next);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(SCHEDULE_EXCEPTIONS_EVENT, { detail: next }));
          }
          addLog(
            lang === 'en'
              ? `Updated schedule date exceptions (${next.length} total).`
              : `스케줄 예외 날짜를 업데이트했습니다 (총 ${next.length}건).`
          );
        }}
        cardClassName={currentSchedTheme.card}
        inputClassName={currentSchedTheme.input}
        subtextClassName={currentSchedTheme.cardSubtext}
      />

      {showAddForm && (
        <SchedulerRuleForm
          formContainerRef={formContainerRef}
          currentSchedTheme={currentSchedTheme}
          theme={theme}
          lang={lang}
          editingRuleId={editingRuleId}
          label={label}
          setLabel={setLabel}
          type={type}
          setType={setType}
          mode={mode}
          setMode={setMode}
          onceDate={onceDate}
          setOnceDate={setOnceDate}
          timeH={timeH}
          setTimeH={setTimeH}
          timeM={timeM}
          setTimeM={setTimeM}
          intervalMins={intervalMins}
          setIntervalMins={setIntervalMins}
          selectedDays={selectedDays}
          toggleDaySelection={toggleDaySelection}
          forceCloseApps={forceCloseApps}
          setForceCloseApps={setForceCloseApps}
          warningNotification={warningNotification}
          setWarningNotification={setWarningNotification}
          errorMsg={errorMsg}
          onSubmit={handleCreateRule}
          onReset={resetForm}
        />
      )}

      {viewMode === 'timeline' && (
        <div className="mb-3">
          <WeeklyScheduleTimeline
            rules={rules}
            lang={lang}
            theme={theme}
            nowTime={nowTime}
            onSelectRule={(ruleId) => {
              const target = rules.find((r) => r.id === ruleId);
              if (target) {
                setRuleQuery(target.label);
                setRuleFilter('all');
              }
            }}
            onOpenRuleInList={(ruleId) => {
              const target = rules.find((r) => r.id === ruleId);
              if (target) {
                setRuleQuery(target.label);
                setRuleFilter('all');
              }
              setViewMode('list');
            }}
          />
        </div>
      )}

      <div className={`space-y-2 max-h-[380px] overflow-y-auto pr-1 style-scrollbar flex-1 ${viewMode === 'timeline' ? 'hidden' : ''}`}>
        {rules.length === 0 ? (
          <div className="text-center py-10 text-xs text-gray-400 border-2 border-dashed border-gray-100/10 rounded-xl">
            {lang === 'en'
              ? 'No active schedules configured. Start by creating a rule above!'
              : '활성화된 스케줄이 없습니다. 원격 자동 제어를 구축해보세요!'}
          </div>
        ) : filteredRules.length === 0 ? (
          <div className="text-center py-8 text-xs text-gray-400 border border-dashed border-gray-500/25 rounded-xl space-y-2">
            <div>{lang === 'en' ? 'No rules match the current search or filter.' : '검색 및 필터 조건에 맞는 규칙이 없습니다.'}</div>
            <button
              type="button"
              onClick={() => {
                setRuleQuery('');
                setRuleFilter('all');
              }}
              className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer"
            >
              {lang === 'en' ? 'Reset Filter' : '필터 초기화'}
            </button>
          </div>
        ) : (() => {
          const overlapCounts = countOverlappingRuleTimes(rules);
          return filteredRules.map((rule) => {
            const overlapCount =
              rule.isActive && rule.type !== 'interval' && rule.time
                ? overlapCounts.get(rule.time.trim()) || 0
                : 0;
            return (
              <SchedulerRuleCard
                key={rule.id}
                rule={rule}
                overlapCount={overlapCount}
                nowTime={nowTime}
                lang={lang}
                theme={theme}
                currentSchedTheme={currentSchedTheme}
                confirmingTestId={confirmingTestId}
                deletingRuleId={deletingRuleId}
                onToggleActive={toggleRuleActive}
                onManualTrigger={handleManualTrigger}
                onStartEdit={handleStartEdit}
                onDuplicate={handleDuplicateRule}
                onDelete={handleDeleteRule}
              />
            );
          });
        })()}
      </div>
    </div>
  );
}
