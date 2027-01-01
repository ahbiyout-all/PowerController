import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, Copy, LayoutList, Plus, Search, Trash2 } from 'lucide-react';
import type { ScheduleRuleItem as DesktopSharedScheduleRuleItem } from '../utils/desktopHelpers';
import { WeeklyScheduleTimeline } from './scheduler/WeeklyScheduleTimeline';
import { ScheduleExceptionsCard } from './scheduler/ScheduleExceptionsCard';
import {
  SCHEDULE_EXCEPTIONS_EVENT,
  loadScheduleExceptions,
  normalizeScheduleExceptions,
  saveScheduleExceptions,
  type ScheduleExceptionEntry,
} from '../utils/schedulerHolidays';
import type { ThemeType } from '../types';
import {
  countOverlappingRuleTimes,
  filterActivityLogs,
  filterScheduleRules,
  generateUniqueRuleId,
  type ScheduleRuleFilterMode,
} from '../utils/uxHelpers';

export interface DesktopSchedulerTabProps {
  theme?: ThemeType;
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  rules: DesktopSharedScheduleRuleItem[];
  setRules: React.Dispatch<React.SetStateAction<DesktopSharedScheduleRuleItem[]>>;
  persistScheduleRules: (nextRules: DesktopSharedScheduleRuleItem[]) => void;
  scheduleExceptions?: ScheduleExceptionEntry[];
  onScheduleExceptionsChange?: (next: ScheduleExceptionEntry[]) => void;
  forceClose: boolean;
  setLogs: React.Dispatch<React.SetStateAction<string[]>>;
  playSoundEffect: (trigger: 'buttonClick' | 'actionSuccess') => void;
  showInAppToast: (msg: string) => void;
  panelBg: string;
  cardBg: string;
  inputFieldBg: string;
  primaryText: string;
  secondaryText: string;
}

/**
 * TAB 2: PowerController Scheduler Tab — Recurring power rule management & quick rule creator.
 */
export const DesktopSchedulerTab: React.FC<DesktopSchedulerTabProps> = ({
  theme,
  isLight,
  isEn,
  L,
  rules,
  setRules,
  persistScheduleRules,
  scheduleExceptions,
  onScheduleExceptionsChange,
  forceClose,
  setLogs,
  playSoundEffect,
  showInAppToast,
  panelBg,
  cardBg,
  inputFieldBg,
  primaryText,
  secondaryText,
}) => {
  const [fallbackExceptions, setFallbackExceptions] = useState<ScheduleExceptionEntry[]>(() =>
    loadScheduleExceptions()
  );
  const resolvedExceptions = scheduleExceptions ?? fallbackExceptions;
  const handleExceptionsChange = (next: ScheduleExceptionEntry[]) => {
    const normalized = normalizeScheduleExceptions(next);
    if (onScheduleExceptionsChange) {
      onScheduleExceptionsChange(normalized);
    } else {
      saveScheduleExceptions(normalized);
      setFallbackExceptions(normalized);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(SCHEDULE_EXCEPTIONS_EVENT, { detail: normalized }));
      }
    }
    showInAppToast(
      L(
        `예외 날짜가 저장되었습니다 (${normalized.length}건).`,
        `Date exceptions saved (${normalized.length} total).`
      )
    );
  };
  const [newRuleName, setNewRuleName] = useState(() => (isEn ? 'Night Auto Shutdown' : '야간 자동 종료'));
  const [newRuleTime, setNewRuleTime] = useState('23:00');
  const [newRuleMode, setNewRuleMode] = useState<'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm'>('shutdown');
  const [selectedDayIndices, setSelectedDayIndices] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [ruleQuery, setRuleQuery] = useState('');
  const [ruleFilter, setRuleFilter] = useState<ScheduleRuleFilterMode>('all');
  const [viewMode, setViewMode] = useState<'list' | 'timeline'>('list');

  useEffect(() => {
    setNewRuleName(prev =>
      prev === '야간 자동 종료' || prev === 'Night Auto Shutdown'
        ? isEn
          ? 'Night Auto Shutdown'
          : '야간 자동 종료'
        : prev
    );
  }, [isEn]);

  const timeOverlapCounts = useMemo(() => countOverlappingRuleTimes(rules), [rules]);
  const filteredRules = useMemo(
    () => filterScheduleRules(rules, ruleQuery, ruleFilter),
    [rules, ruleQuery, ruleFilter]
  );
  const allRulesEnabled = rules.length > 0 && rules.every((r) => r.enabled);

  const dayLabelsKo = ['일', '월', '화', '수', '목', '금', '토'];
  const dayLabelsEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const formatSelectedDays = (indices: number[]): string[] => {
    const uniq = Array.from(new Set(indices)).sort((a, b) => a - b);
    if (uniq.length === 0 || uniq.length === 7) return [L('매일', 'Daily')];
    if (uniq.length === 5 && [1, 2, 3, 4, 5].every((d) => uniq.includes(d))) {
      return [L('평일', 'Weekdays')];
    }
    if (uniq.length === 2 && uniq.includes(0) && uniq.includes(6)) {
      return [L('주말', 'Weekends')];
    }
    return uniq.map((d) => (isEn ? dayLabelsEn[d] : dayLabelsKo[d]));
  };

  const toggleDayIndex = (dayIdx: number) => {
    setSelectedDayIndices((prev) =>
      prev.includes(dayIdx)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayIdx)
          : prev
        : [...prev, dayIdx].sort((a, b) => a - b)
    );
  };

  const addScheduleRule = () => {
    if (!newRuleName.trim()) {
      playSoundEffect('buttonClick');
      showInAppToast(L('규칙 제목을 입력해 주세요.', 'Please enter a rule title.'));
      return;
    }
    playSoundEffect('actionSuccess');
    const newRule: DesktopSharedScheduleRuleItem = {
      id: generateUniqueRuleId('sched'),
      name: newRuleName.trim(),
      mode: newRuleMode,
      time: newRuleTime,
      days: formatSelectedDays(selectedDayIndices),
      enabled: true,
      forceClose,
    };
    const nextRules = [...rules, newRule];
    setRules(nextRules);
    persistScheduleRules(nextRules);
    setNewRuleName('');
    showInAppToast(L(`'${newRule.name}' 스케줄이 등록되었습니다.`, `Rule '${newRule.name}' registered.`));
    setLogs(prev => [
      isEn
        ? `[${new Date().toLocaleTimeString('en-US')}] [Schedule Added] ${newRule.name} (${newRule.time})`
        : `[${new Date().toLocaleTimeString('ko-KR')}] [신규 스케줄 등록] ${newRule.name} (${newRule.time})`,
      ...prev.slice(0, 49),
    ]);
  };

  const deleteScheduleRule = (id: string) => {
    playSoundEffect('buttonClick');
    const nextRules = rules.filter(r => r.id !== id);
    setRules(nextRules);
    persistScheduleRules(nextRules);
    showInAppToast(L('스케줄 규칙이 삭제되었습니다.', 'Schedule rule deleted.'));
  };

  const duplicateScheduleRule = (rule: DesktopSharedScheduleRuleItem) => {
    playSoundEffect('actionSuccess');
    const copy: DesktopSharedScheduleRuleItem = {
      ...rule,
      id: generateUniqueRuleId('sched'),
      name: `${rule.name} (${L('복제', 'Copy')})`,
      days: [...rule.days],
      enabled: true,
    };
    const nextRules = [...rules, copy];
    setRules(nextRules);
    persistScheduleRules(nextRules);
    showInAppToast(L(`'${rule.time}' 시각에 동일 규칙이 중복 등록되었습니다.`, `Duplicated rule at ${rule.time}.`));
    setLogs(prev => [
      isEn
        ? `[${new Date().toLocaleTimeString('en-US')}] [Schedule Duplicated] ${copy.name} (${copy.time})`
        : `[${new Date().toLocaleTimeString('ko-KR')}] [중복 스케줄 복제] ${copy.name} (${copy.time})`,
      ...prev.slice(0, 49),
    ]);
  };

  const toggleRuleEnabled = (id: string) => {
    const nextRules = rules.map(r => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    setRules(nextRules);
    persistScheduleRules(nextRules);
  };

  const toggleAllRulesEnabled = () => {
    const nextState = !allRulesEnabled;
    const nextRules = rules.map((r) => ({ ...r, enabled: nextState }));
    setRules(nextRules);
    persistScheduleRules(nextRules);
    playSoundEffect('buttonClick');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`font-bold text-[13px] ${primaryText}`}>{L('예약된 전원 제어 규칙 목록', 'Scheduled Power Rules')}</span>
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label={L('스케줄 보기 방식', 'Schedule view mode')}
            className={`flex items-center gap-0.5 border rounded p-0.5 ${cardBg}`}
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`px-1.5 py-0.5 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer ${
                viewMode === 'list' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              <LayoutList className="w-3 h-3" />
              <span>{L('목록', 'List')}</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'timeline'}
              onClick={() => setViewMode('timeline')}
              className={`px-1.5 py-0.5 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer ${
                viewMode === 'timeline' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              <Calendar className="w-3 h-3" />
              <span>{L('타임라인', 'Timeline')}</span>
            </button>
          </div>
          {rules.length > 1 && (
            <button
              type="button"
              onClick={toggleAllRulesEnabled}
              className={`text-[11px] font-bold hover:underline cursor-pointer ${isLight ? 'text-blue-700' : 'text-blue-400'}`}
            >
              {allRulesEnabled ? L('모두 끄기', 'Pause All') : L('모두 켜기', 'Enable All')}
            </button>
          )}
          <span className={`text-[11px] font-mono tabular-nums font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
            {L(`${rules.length}개 등록됨`, `${rules.length} Rules`)}
          </span>
        </div>
      </div>

      {rules.length > 2 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative flex-1 min-w-[140px]">
            <Search className={`w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none ${secondaryText}`} />
            <input
              type="text"
              value={ruleQuery}
              onChange={(e) => setRuleQuery(e.target.value)}
              placeholder={L('규칙명 또는 시각 검색...', 'Filter rules by title or time...')}
              className={`w-full border rounded pl-6 pr-2 py-1 text-[11px] ${inputFieldBg}`}
            />
          </div>
          <div className={`flex items-center gap-0.5 border rounded p-0.5 ${cardBg}`}>
            {(['all', 'active', 'paused'] as ScheduleRuleFilterMode[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setRuleFilter(f)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer ${
                  ruleFilter === f ? 'bg-blue-600 text-white' : secondaryText
                }`}
              >
                {f === 'all' ? L('전체', 'All') : f === 'active' ? L('활성', 'Active') : L('끄기', 'Paused')}
              </button>
            ))}
          </div>
        </div>
      )}

      <ScheduleExceptionsCard
        lang={isEn ? 'en' : 'ko'}
        exceptions={resolvedExceptions}
        onChange={handleExceptionsChange}
        cardClassName={panelBg}
        inputClassName={inputFieldBg}
        subtextClassName={secondaryText}
      />

      {viewMode === 'timeline' ? (
        <WeeklyScheduleTimeline
          rules={rules}
          lang={isEn ? 'en' : 'ko'}
          theme={theme ?? (isLight ? 'beige' : 'dark')}
          onSelectRule={(ruleId) => {
            const target = rules.find((r) => r.id === ruleId);
            if (target) {
              setRuleQuery(target.name);
              setRuleFilter('all');
            }
          }}
          onOpenRuleInList={(ruleId) => {
            const target = rules.find((r) => r.id === ruleId);
            if (target) {
              setRuleQuery(target.name);
              setRuleFilter('all');
            }
            setViewMode('list');
          }}
        />
      ) : (
      <div className={`border rounded-lg p-2.5 max-h-[280px] overflow-y-auto space-y-1.5 ${panelBg}`}>
        {rules.length === 0 ? (
          <div className={`py-8 text-center text-xs ${secondaryText}`}>
            {L(
              '등록된 반복 스케줄이 없습니다. 아래 양식에서 새 규칙을 추가하세요.',
              'No recurring schedules registered yet. Add a new rule below.'
            )}
          </div>
        ) : filteredRules.length === 0 ? (
          <div className={`py-6 text-center text-xs space-y-1.5 ${secondaryText}`}>
            <div>{L('검색 또는 필터 조건과 일치하는 규칙이 없습니다.', 'No rules match the current filter.')}</div>
            <button
              type="button"
              onClick={() => {
                setRuleQuery('');
                setRuleFilter('all');
              }}
              className="text-blue-500 hover:underline font-semibold cursor-pointer"
            >
              {L('필터 초기화', 'Reset filter')}
            </button>
          </div>
        ) : (
          filteredRules.map(rule => {
            const overlapCount = rule.enabled ? timeOverlapCounts.get(rule.time.trim()) || 0 : 0;
            return (
              <div
                key={rule.id}
                className={`border px-3 py-2 rounded flex items-center justify-between gap-2 text-xs ${cardBg}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => toggleRuleEnabled(rule.id)}
                    className="rounded border-slate-400 text-blue-600 w-4 h-4 cursor-pointer shrink-0"
                  />
                  <div className="min-w-0">
                    <div className={`font-bold flex items-center gap-1.5 flex-wrap ${primaryText}`}>
                      <span className="truncate">{rule.name}</span>
                      <span className={`px-1.5 py-0.5 text-[10px] rounded font-mono font-bold uppercase ${
                        isLight ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                      }`}>
                        {rule.mode}
                      </span>
                      {overlapCount > 1 && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] rounded font-mono font-bold tabular-nums border ${
                            isLight ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          }`}
                          title={L('같은 예약 시각에 등록된 활성 규칙들이 모두 함께 실행됩니다.', 'All enabled rules at this time run together.')}
                        >
                          {L(`동시 ${overlapCount}건`, `×${overlapCount} stacked`)}
                        </span>
                      )}
                    </div>
                    <div className={`text-[11px] font-mono tabular-nums mt-0.5 ${secondaryText}`}>
                      {rule.time} · {rule.days.join(', ')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => duplicateScheduleRule(rule)}
                    className={`hover:text-blue-500 p-1.5 rounded cursor-pointer ${secondaryText}`}
                    title={L('동일 시각으로 규칙 복제 (중복 예약)', 'Duplicate rule at same time')}
                    aria-label={L(`${rule.name} 규칙 복제`, `Duplicate rule ${rule.name}`)}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteScheduleRule(rule.id)}
                    className={`hover:text-red-500 p-1.5 rounded cursor-pointer ${secondaryText}`}
                    title={L('삭제', 'Delete')}
                    aria-label={L(`${rule.name} 규칙 삭제`, `Delete rule ${rule.name}`)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      )}

      {/* Quick Add Rule Form */}
      <div className={`border p-3 rounded-lg space-y-2 ${panelBg}`}>
        <div className={`text-xs font-bold ${primaryText}`}>{L('새 스케줄 규칙 등록', 'Add New Schedule Rule')}</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            placeholder={L('규칙 제목', 'Rule Title')}
            value={newRuleName}
            onChange={e => setNewRuleName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addScheduleRule();
              }
            }}
            className={`sm:col-span-2 border rounded px-2.5 py-1.5 text-xs ${inputFieldBg}`}
          />
          <input
            type="time"
            value={newRuleTime}
            onChange={e => setNewRuleTime(e.target.value)}
            className={`border rounded px-2.5 py-1.5 text-xs font-mono tabular-nums ${inputFieldBg}`}
          />
          <select
            value={newRuleMode}
            onChange={e => setNewRuleMode(e.target.value as 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm')}
            className={`border rounded px-2 py-1.5 text-xs ${inputFieldBg}`}
          >
            <option value="shutdown">{L('종료 (Shutdown)', 'Shutdown')}</option>
            <option value="restart">{L('재시작 (Restart)', 'Restart')}</option>
            <option value="sleep">{L('절전 (Sleep)', 'Sleep')}</option>
            <option value="screenoff">{L('화면끔 (Screen Off)', 'Screen Off')}</option>
            <option value="logout">{L('로그아웃 (Sign Out)', 'Sign Out')}</option>
            <option value="alarm">{L('알람 (Alarm)', 'Alarm')}</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className={`text-[10.5px] font-semibold mr-0.5 ${secondaryText}`}>
            {L('반복 요일:', 'Days:')}
          </span>
          {(isEn ? dayLabelsEn : dayLabelsKo).map((label, idx) => {
            const active = selectedDayIndices.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                aria-pressed={active}
                onClick={() => toggleDayIndex(idx)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold border cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : isLight
                    ? 'bg-white border-stone-300 text-stone-600 hover:bg-stone-100'
                    : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedDayIndices([1, 2, 3, 4, 5])}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold hover:underline cursor-pointer ${secondaryText}`}
          >
            {L('평일', 'Weekdays')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedDayIndices([0, 6])}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold hover:underline cursor-pointer ${secondaryText}`}
          >
            {L('주말', 'Weekends')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedDayIndices([0, 1, 2, 3, 4, 5, 6])}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold hover:underline cursor-pointer ${secondaryText}`}
          >
            {L('매일', 'Daily')}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`text-[11px] ${secondaryText}`}>
            {L(
              '동일 시각에 여러 규칙을 중복 등록하면 모두 함께 실행됩니다. (알림 우선 실행)',
              'Multiple rules at the same time stack and all run together (alerts run first).'
            )}
          </span>
          <button
            type="button"
            onClick={addScheduleRule}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{L('규칙 등록', 'Add Rule')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export interface DesktopHistoryTabProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  logs: string[];
  setLogs: React.Dispatch<React.SetStateAction<string[]>>;
  showInAppToast: (msg: string) => void;
  panelBg: string;
  primaryText: string;
  subtleDivider: string;
}

/**
 * TAB 3: PowerController History Tab — Timer and power activity log viewer.
 */
export const DesktopHistoryTab: React.FC<DesktopHistoryTabProps> = ({
  isLight,
  isEn,
  L,
  logs,
  setLogs,
  showInAppToast,
  panelBg,
  primaryText,
  subtleDivider,
}) => {
  const [logQuery, setLogQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const visibleLogs = useMemo(() => filterActivityLogs(logs, logQuery), [logs, logQuery]);

  const handleCopyLogs = async () => {
    if (visibleLogs.length === 0) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(visibleLogs.join('\n'));
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 1600);
      showInAppToast(L(`${visibleLogs.length}건의 로그를 클립보드에 복사했습니다.`, `Copied ${visibleLogs.length} log entries.`));
    } catch {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setCopied(false);
      showInAppToast(
        L(
          '클립보드 복사에 실패했습니다. 브라우저 권한 또는 HTTPS 환경을 확인하세요.',
          'Failed to copy logs to clipboard. Check browser permissions or HTTPS context.'
        )
      );
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`font-bold text-[13px] ${primaryText}`}>
          {L('타이머 및 전원 제어 동작 기록', 'Timer & Power Activity Logs')}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={visibleLogs.length === 0}
            onClick={handleCopyLogs}
            className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer border inline-flex items-center gap-1 disabled:opacity-45 ${
              isLight ? 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800' : 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
            }`}
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? L('복사됨', 'Copied') : L('복사', 'Copy')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLogs([
                `[${new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR')}] ${L('기록이 초기화되었습니다.', 'Logs cleared.')}`,
              ]);
              showInAppToast(L('기록이 초기화되었습니다.', 'Logs have been cleared.'));
            }}
            className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer border ${
              isLight ? 'bg-red-50 border-red-300 hover:bg-red-100 text-red-700' : 'bg-red-600/20 border-red-500/40 hover:bg-red-600/30 text-red-300'
            }`}
          >
            {L('기록 지우기', 'Clear Logs')}
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${isLight ? 'text-slate-500' : 'text-slate-400'}`} />
        <input
          type="text"
          value={logQuery}
          onChange={(e) => setLogQuery(e.target.value)}
          placeholder={L('로그 키워드 검색 (예: 타이머, 종료, 스케줄, 업데이트)...', 'Search activity logs...')}
          className={`w-full border rounded pl-8 pr-2.5 py-1.5 text-[11px] font-mono ${panelBg} ${primaryText}`}
        />
      </div>

      <div
        className={`border rounded-lg p-3 text-[11px] font-mono tabular-nums h-[270px] overflow-y-auto space-y-1.5 ${panelBg} ${primaryText}`}
      >
        {visibleLogs.length === 0 ? (
          <div className="py-10 text-center opacity-70">
            {L('일치하는 동작 기록이 없습니다.', 'No matching log entries.')}
          </div>
        ) : (
          visibleLogs.map((log, i) => (
            <div key={i} className={`leading-relaxed border-b pb-1 ${subtleDivider}`}>
              {log}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
