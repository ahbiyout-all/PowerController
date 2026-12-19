import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { DesktopSharedScheduleRuleItem } from './DesktopSharedScheduleWindow';

export interface DesktopSchedulerTabProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  rules: DesktopSharedScheduleRuleItem[];
  setRules: React.Dispatch<React.SetStateAction<DesktopSharedScheduleRuleItem[]>>;
  persistScheduleRules: (nextRules: DesktopSharedScheduleRuleItem[]) => void;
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
  isLight,
  isEn,
  L,
  rules,
  setRules,
  persistScheduleRules,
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
  const [newRuleName, setNewRuleName] = useState(() => (isEn ? 'Night Auto Shutdown' : '야간 자동 종료'));
  const [newRuleTime, setNewRuleTime] = useState('23:00');
  const [newRuleMode, setNewRuleMode] = useState<'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm'>('shutdown');

  useEffect(() => {
    setNewRuleName(prev =>
      prev === '야간 자동 종료' || prev === 'Night Auto Shutdown'
        ? isEn
          ? 'Night Auto Shutdown'
          : '야간 자동 종료'
        : prev
    );
  }, [isEn]);

  const addScheduleRule = () => {
    if (!newRuleName.trim()) return;
    playSoundEffect('actionSuccess');
    const newRule: DesktopSharedScheduleRuleItem = {
      id: Date.now().toString(),
      name: newRuleName.trim(),
      mode: newRuleMode,
      time: newRuleTime,
      days: [L('매일', 'Daily')],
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

  const toggleRuleEnabled = (id: string) => {
    const nextRules = rules.map(r => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    setRules(nextRules);
    persistScheduleRules(nextRules);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className={`font-bold text-[13px] ${primaryText}`}>{L('예약된 전원 제어 규칙 목록', 'Scheduled Power Rules')}</span>
        <span className={`text-[11px] font-mono tabular-nums font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
          {L(`${rules.length}개 등록됨`, `${rules.length} Rules`)}
        </span>
      </div>

      <div className={`border rounded-lg p-2.5 max-h-[280px] overflow-y-auto space-y-1.5 ${panelBg}`}>
        {rules.length === 0 ? (
          <div className={`py-8 text-center text-xs ${secondaryText}`}>
            {L(
              '등록된 반복 스케줄이 없습니다. 아래 양식에서 새 규칙을 추가하세요.',
              'No recurring schedules registered yet. Add a new rule below.'
            )}
          </div>
        ) : (
          rules.map(rule => (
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
                  <div className={`font-bold flex items-center gap-2 ${primaryText}`}>
                    <span className="truncate">{rule.name}</span>
                    <span className={`px-1.5 py-0.5 text-[10px] rounded font-mono font-bold uppercase ${
                      isLight ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                    }`}>
                      {rule.mode}
                    </span>
                  </div>
                  <div className={`text-[11px] font-mono tabular-nums mt-0.5 ${secondaryText}`}>
                    {rule.time} · {rule.days.join(', ')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => deleteScheduleRule(rule.id)}
                className={`hover:text-red-500 p-1.5 rounded cursor-pointer shrink-0 ${secondaryText}`}
                title={L('삭제', 'Delete')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Quick Add Rule Form */}
      <div className={`border p-3 rounded-lg space-y-2 ${panelBg}`}>
        <div className={`text-xs font-bold ${primaryText}`}>{L('새 스케줄 규칙 등록', 'Add New Schedule Rule')}</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            placeholder={L('규칙 제목', 'Rule Title')}
            value={newRuleName}
            onChange={e => setNewRuleName(e.target.value)}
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
        <div className="flex justify-end">
          <button
            type="button"
            onClick={addScheduleRule}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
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
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className={`font-bold text-[13px] ${primaryText}`}>
          {L('타이머 및 전원 제어 동작 기록', 'Timer & Power Activity Logs')}
        </span>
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
      <div
        className={`border rounded-lg p-3 text-[11px] font-mono tabular-nums h-[300px] overflow-y-auto space-y-1.5 ${panelBg} ${primaryText}`}
      >
        {logs.map((log, i) => (
          <div key={i} className={`leading-relaxed border-b pb-1 ${subtleDivider}`}>
            {log}
          </div>
        ))}
      </div>
    </div>
  );
};
