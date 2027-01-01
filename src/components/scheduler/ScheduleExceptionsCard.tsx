import React, { useState } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import {
  isValidIsoDate,
  type ScheduleExceptionEntry,
} from '../../utils/schedulerHolidays';
import { generateUniqueRuleId, getTodayIsoLocal } from '../../utils/uxHelpers';

export interface ScheduleExceptionsCardProps {
  lang: 'ko' | 'en';
  exceptions: ScheduleExceptionEntry[];
  onChange: (next: ScheduleExceptionEntry[]) => void;
  cardClassName: string;
  inputClassName: string;
  subtextClassName: string;
}

export const ScheduleExceptionsCard: React.FC<ScheduleExceptionsCardProps> = ({
  lang,
  exceptions,
  onChange,
  cardClassName,
  inputClassName,
  subtextClassName,
}) => {
  const isEn = lang === 'en';
  const L = (ko: string, en: string) => (isEn ? en : ko);

  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [startDate, setStartDate] = useState(() => getTodayIsoLocal());
  const [endDate, setEndDate] = useState(() => getTodayIsoLocal());
  const [mode, setMode] = useState<'skip' | 'only'>('skip');
  const [err, setErr] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!isValidIsoDate(startDate)) {
      setErr(L('올바른 시작일을 선택하세요.', 'Please choose a valid start date.'));
      return;
    }
    const normalizedEnd = endDate && isValidIsoDate(endDate) ? endDate : startDate;
    if (normalizedEnd < startDate) {
      setErr(L('종료일은 시작일과 같거나 이후여야 합니다.', 'End date must be on or after start date.'));
      return;
    }
    const entry: ScheduleExceptionEntry = {
      id: generateUniqueRuleId('exc'),
      label: label.trim() || (mode === 'skip' ? L('휴일 예외', 'Holiday Skip') : L('집중 운영', 'Active Window')),
      startDate,
      endDate: normalizedEnd,
      mode,
    };
    onChange([...exceptions, entry].sort((a, b) => a.startDate.localeCompare(b.startDate)));
    setLabel('');
  };

  return (
    <div className={`border rounded-lg p-2.5 mb-2.5 text-[11px] ${cardClassName}`}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="flex items-center gap-1.5 font-bold cursor-pointer hover:opacity-80"
        >
          <CalendarOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>{L('휴일·시험기간 예외 날짜', 'Holiday & Date Exceptions')}</span>
          <span className={`font-mono tabular-nums text-[10px] ${subtextClassName}`}>
            ({exceptions.length})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="text-[10.5px] font-semibold text-blue-500 hover:underline cursor-pointer"
        >
          {open ? L('접기', 'Hide') : L('관리', 'Manage')}
        </button>
      </div>

      {open && (
        <div className="mt-2 pt-2 border-t border-gray-500/15 space-y-2">
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
            <input
              type="text"
              value={label}
              onChange={e => setLabel(e.target.value)}
              maxLength={48}
              placeholder={L('예: 기말고사, 추석연휴', 'e.g. Exam Week, Holiday')}
              className={`sm:col-span-3 border rounded px-2 py-1 text-[11px] ${inputClassName}`}
            />
            <input
              type="date"
              aria-label={L('예외 시작일', 'Exception start date')}
              value={startDate}
              onChange={e => {
                const v = e.target.value;
                setStartDate(v);
                if (!endDate || endDate < v) setEndDate(v);
              }}
              className={`sm:col-span-3 border rounded px-1.5 py-1 text-[10.5px] font-mono ${inputClassName}`}
            />
            <input
              type="date"
              aria-label={L('예외 종료일', 'Exception end date')}
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className={`sm:col-span-3 border rounded px-1.5 py-1 text-[10.5px] font-mono ${inputClassName}`}
            />
            <select
              aria-label={L('예외 유형', 'Exception mode')}
              value={mode}
              onChange={e => setMode(e.target.value === 'only' ? 'only' : 'skip')}
              className={`sm:col-span-2 border rounded px-1.5 py-1 text-[10.5px] font-semibold cursor-pointer ${inputClassName}`}
            >
              <option value="skip">{L('실행 제외', 'Skip')}</option>
              <option value="only">{L('기간만 실행', 'Only')}</option>
            </select>
            <button
              type="submit"
              aria-label={L('예외 추가', 'Add exception')}
              className="sm:col-span-1 py-1 px-2 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          {err && <div className="text-rose-500 text-[10.5px] font-medium">{err}</div>}

          {exceptions.length === 0 ? (
            <div className={`text-[10.5px] ${subtextClassName}`}>
              {L(
                '등록된 예외 날짜가 없습니다. 공휴일·시험기간을 등록하면 반복 스케줄이 자동 생략됩니다.',
                'No date exceptions configured. Add holidays or exam weeks to pause recurring rules automatically.'
              )}
            </div>
          ) : (
            <div className="space-y-1 max-h-28 overflow-y-auto">
              {exceptions.map(ex => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-gray-500/15"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                        ex.mode === 'skip'
                          ? 'bg-amber-500/15 text-amber-500'
                          : 'bg-emerald-500/15 text-emerald-500'
                      }`}
                    >
                      {ex.mode === 'skip' ? L('제외', 'SKIP') : L('전용', 'ONLY')}
                    </span>
                    <span className="font-semibold truncate">{ex.label}</span>
                    <span className={`font-mono tabular-nums text-[10px] shrink-0 ${subtextClassName}`}>
                      {ex.startDate === ex.endDate ? ex.startDate : `${ex.startDate} ~ ${ex.endDate}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={L(`${ex.label} 삭제`, `Delete ${ex.label}`)}
                    onClick={() => onChange(exceptions.filter(item => item.id !== ex.id))}
                    className="p-0.5 text-gray-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
