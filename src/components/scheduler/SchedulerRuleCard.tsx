import React from 'react';
import {
  Clock,
  Copy,
  Edit2,
  History,
  Laptop,
  LogOut,
  Moon,
  Play,
  Power,
  RotateCw,
  Timer,
  Trash2,
} from 'lucide-react';
import { PowerMode, PowerSchedule, ThemeType } from '../../types';
import {
  getDaysLabel,
  getNextOccurrenceString,
  getSchedulerPowerModeColor,
  getSchedulerPowerModeLabel,
  getScheduleTypeLabel,
  SchedulerThemeConfig,
} from '../../utils/schedulerRuleHelpers';

export interface SchedulerRuleCardProps {
  rule: PowerSchedule;
  overlapCount: number;
  nowTime: Date;
  lang: 'ko' | 'en';
  theme: ThemeType;
  currentSchedTheme: SchedulerThemeConfig;
  confirmingTestId: string | null;
  deletingRuleId: string | null;
  onToggleActive: (id: string, e: React.MouseEvent) => void;
  onManualTrigger: (rule: PowerSchedule, e: React.MouseEvent) => void;
  onStartEdit: (rule: PowerSchedule, e: React.MouseEvent) => void;
  onDuplicate: (rule: PowerSchedule, e: React.MouseEvent) => void;
  onDelete: (id: string, e: React.MouseEvent) => void;
}

function renderPowerModeIcon(m: PowerMode) {
  switch (m) {
    case 'shutdown':
      return <Power className="w-3.5 h-3.5" />;
    case 'restart':
      return <RotateCw className="w-3.5 h-3.5 animate-spin-slow" />;
    case 'sleep':
      return <Moon className="w-3.5 h-3.5" />;
    case 'screenoff':
      return <Laptop className="w-3.5 h-3.5" />;
    case 'logout':
      return <LogOut className="w-3.5 h-3.5" />;
    case 'alarm':
      return <Clock className="w-3.5 h-3.5" />;
  }
}

export const SchedulerRuleCard: React.FC<SchedulerRuleCardProps> = ({
  rule,
  overlapCount,
  nowTime,
  lang,
  theme,
  currentSchedTheme,
  confirmingTestId,
  deletingRuleId,
  onToggleActive,
  onManualTrigger,
  onStartEdit,
  onDuplicate,
  onDelete,
}) => {
  const isThemeActive = rule.isActive;
  const modeStyle = getSchedulerPowerModeColor(rule.mode);
  const modeLabel = getSchedulerPowerModeLabel(rule.mode, lang);
  const emphasisText =
    theme === 'white' ? 'text-[#0f172a]' : theme === 'beige' ? 'text-[#4a3e2b]' : 'text-gray-300';

  return (
    <div
      id={`rule-item-${rule.id}`}
      className={`relative p-3.5 rounded-xl border transition-all duration-300 ${currentSchedTheme.card} ${
        isThemeActive ? 'opacity-100 hover:border-blue-400' : 'opacity-65'
      }`}
    >
      <div className="flex items-start justify-between">
        <div className="space-y-1 text-left">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-[10px] border px-1.5 py-0.5 rounded-md font-bold font-sans ${currentSchedTheme.badge}`}>
              {getScheduleTypeLabel(rule.type, lang)}
            </span>

            <span className={`text-[10px] border px-1.5 py-0.5 rounded-md font-bold flex items-center gap-1 ${modeStyle}`}>
              {renderPowerModeIcon(rule.mode)}
              {modeLabel}
            </span>

            {overlapCount > 1 && (
              <span
                className="text-[10px] border px-1.5 py-0.5 rounded-md font-bold font-mono tabular-nums bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/35"
                title={
                  lang === 'en'
                    ? 'Multiple active rules share this time and all run together'
                    : '동일 시각에 등록된 활성 규칙들이 모두 함께 실행됩니다'
                }
              >
                {lang === 'en' ? `×${overlapCount} stacked` : `동시 ${overlapCount}건`}
              </span>
            )}
          </div>

          <h4
            className={`text-xs font-extrabold mt-1 tracking-tight line-clamp-1 ${
              theme === 'white' ? 'text-[#0f172a]' : theme === 'beige' ? 'text-[#4a3e2b]' : 'text-gray-100'
            }`}
          >
            {rule.label}
          </h4>

          <div className={`text-[10.5px] font-sans space-y-0.5 leading-snug ${currentSchedTheme.cardSubtext}`}>
            {rule.type !== 'interval' && (
              <p className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-blue-500 font-bold" />
                <span>
                  {lang === 'en' ? 'Trigger time: ' : '기동 시간: '}
                  <strong className={emphasisText}>
                    {rule.type === 'once' && rule.date ? `${rule.date} ${rule.time}` : rule.time}
                  </strong>
                </span>
              </p>
            )}

            {rule.type === 'weekly' && (
              <p>
                {lang === 'en' ? 'Weekdays: ' : '요일: '}
                <strong className={emphasisText}>{getDaysLabel(rule.days, lang)}</strong>
              </p>
            )}

            {rule.type === 'interval' && (
              <p className="flex items-center gap-1">
                <Timer className="w-3 h-3 text-purple-500 font-semibold" />
                <span>
                  {lang === 'en' ? 'Loop interval: ' : '순환 주기: '}
                  <strong className={emphasisText}>
                    {lang === 'en' ? `Every ${rule.intervalMinutes} mins` : `매 ${rule.intervalMinutes}분 마다`}
                  </strong>
                </span>
              </p>
            )}

            <div className="flex items-center gap-2 text-[9px] text-gray-400/80 mt-1 uppercase font-mono">
              {rule.forceCloseApps && (
                <span className="bg-rose-500/5 px-1 rounded text-red-400 border border-red-950/20">
                  {lang === 'en' ? 'Force Close' : '강제종료(/f)'}
                </span>
              )}
              {rule.warningNotification && (
                <span className="bg-yellow-500/5 px-1 rounded text-yellow-500 border border-yellow-950/20">
                  {lang === 'en' ? 'Audio Warning' : '소리경고온'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2.5">
          <button
            type="button"
            id={`btn-toggle-sched-on-${rule.id}`}
            role="switch"
            aria-checked={isThemeActive}
            aria-label={lang === 'en' ? `Toggle ${rule.label}` : `${rule.label} 활성화 전환`}
            onClick={(e) => onToggleActive(rule.id, e)}
            className={`relative w-8.5 h-5 rounded-full transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-blue-500/40 ${
              isThemeActive ? 'bg-blue-500 shadow-sm shadow-blue-500/25' : 'bg-gray-300 dark:bg-gray-700'
            }`}
          >
            <div
              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-md transition-all duration-200 ${
                isThemeActive ? 'left-4' : 'left-0.5'
              }`}
            />
          </button>

          <div className="flex items-center gap-1 flex-wrap justify-end">
            <button
              type="button"
              id={`btn-sched-trigger-${rule.id}`}
              onClick={(e) => onManualTrigger(rule, e)}
              className={`flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer transition-colors shadow-sm ${
                confirmingTestId === rule.id
                  ? 'bg-red-600 text-white border-red-500 hover:bg-red-500'
                  : 'bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 dark:text-blue-400 hover:text-blue-600 border-blue-500/10'
              }`}
              title={
                confirmingTestId === rule.id
                  ? lang === 'en' ? 'Click again to run immediately' : '한 번 더 클릭하여 즉시 실행'
                  : lang === 'en' ? 'Run rule now' : '예약 동작을 즉시 실행해 봅니다.'
              }
            >
              <Play className="w-3 h-3 fill-current" />
              <span>
                {confirmingTestId === rule.id
                  ? lang === 'en' ? 'Confirm Run?' : '실행 확인?'
                  : lang === 'en' ? 'Test' : '테스트'}
              </span>
            </button>

            <button
              type="button"
              id={`btn-sched-edit-${rule.id}`}
              onClick={(e) => onStartEdit(rule, e)}
              className="flex items-center gap-1 px-1.5 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 dark:text-amber-400 hover:text-amber-600 border border-amber-500/10 text-[10px] font-bold cursor-pointer transition-colors shadow-sm"
              title={lang === 'en' ? 'Edit rule parameters' : '예약 설정 편집 수정'}
            >
              <Edit2 className="w-3 h-3" />
              <span>{lang === 'en' ? 'Edit' : '수정'}</span>
            </button>

            <button
              type="button"
              id={`btn-sched-duplicate-${rule.id}`}
              onClick={(e) => onDuplicate(rule, e)}
              className="flex items-center gap-1 px-1.5 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/15 text-[10px] font-bold cursor-pointer transition-colors shadow-sm"
              title={lang === 'en' ? 'Duplicate rule at same time' : '동일 시각으로 규칙 복제 (중복 예약)'}
            >
              <Copy className="w-3 h-3" />
              <span>{lang === 'en' ? 'Dup' : '복제'}</span>
            </button>

            <button
              type="button"
              id={`btn-sched-delete-${rule.id}`}
              onClick={(e) => onDelete(rule.id, e)}
              className={`flex items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer transition-colors shadow-sm ${
                deletingRuleId === rule.id
                  ? 'bg-rose-600 text-white border-rose-500 hover:bg-rose-500'
                  : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 dark:text-rose-400 hover:text-rose-600 border-rose-500/10'
              }`}
              title={
                deletingRuleId === rule.id
                  ? lang === 'en' ? 'Click again to delete permanently' : '한 번 더 클릭하여 영구 삭제'
                  : lang === 'en' ? 'Delete rule' : '규칙 삭제'
              }
            >
              <Trash2 className="w-3 h-3" />
              <span>
                {deletingRuleId === rule.id
                  ? lang === 'en' ? 'Confirm?' : '삭제 확인?'
                  : lang === 'en' ? 'Delete' : '삭제'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-2.5 pt-2 border-t border-gray-100/10 flex items-center justify-between text-[10px] font-mono leading-none">
        <div className="flex items-center gap-1 text-gray-400">
          <History className="w-3 h-3" />
          <span>
            {lang === 'en' ? 'Last run: ' : '최종 기동: '}
            <span className="text-gray-500">
              {rule.lastExecuted || (lang === 'en' ? 'Never' : '한 번도 실행 없음')}
            </span>
          </span>
        </div>

        <span className={`font-semibold tabular-nums ${isThemeActive ? 'text-blue-500 dark:text-blue-400' : 'text-gray-400/50'}`}>
          {getNextOccurrenceString(rule, nowTime, lang)}
        </span>
      </div>
    </div>
  );
};
