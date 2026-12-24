import React from 'react';
import { AlertCircle, CheckSquare, Square } from 'lucide-react';
import { PowerMode, ScheduleType, ThemeType } from '../../types';
import { getTodayIsoLocal } from '../../utils/uxHelpers';
import { POPULAR_SCHEDULE_TITLES, SchedulerThemeConfig } from '../../utils/schedulerRuleHelpers';

export interface SchedulerRuleFormProps {
  formContainerRef: React.RefObject<HTMLFormElement | null>;
  currentSchedTheme: SchedulerThemeConfig;
  theme: ThemeType;
  lang: 'ko' | 'en';
  editingRuleId: string | null;
  label: string;
  setLabel: (val: string) => void;
  type: ScheduleType;
  setType: (val: ScheduleType) => void;
  mode: PowerMode;
  setMode: (val: PowerMode) => void;
  onceDate: string;
  setOnceDate: (val: string) => void;
  timeH: string;
  setTimeH: (val: string) => void;
  timeM: string;
  setTimeM: (val: string) => void;
  intervalMins: number;
  setIntervalMins: (val: number) => void;
  selectedDays: number[];
  toggleDaySelection: (dayNum: number) => void;
  forceCloseApps: boolean;
  setForceCloseApps: (val: boolean) => void;
  warningNotification: boolean;
  setWarningNotification: (val: boolean) => void;
  errorMsg: string;
  onSubmit: (e: React.FormEvent) => void;
  onReset: () => void;
}

export const SchedulerRuleForm: React.FC<SchedulerRuleFormProps> = ({
  formContainerRef,
  currentSchedTheme,
  theme,
  lang,
  editingRuleId,
  label,
  setLabel,
  type,
  setType,
  mode,
  setMode,
  onceDate,
  setOnceDate,
  timeH,
  setTimeH,
  timeM,
  setTimeM,
  intervalMins,
  setIntervalMins,
  selectedDays,
  toggleDaySelection,
  forceCloseApps,
  setForceCloseApps,
  warningNotification,
  setWarningNotification,
  errorMsg,
  onSubmit,
  onReset,
}) => {
  return (
    <form
      ref={formContainerRef}
      onSubmit={onSubmit}
      className={`mb-4 p-3.5 rounded-lg border space-y-3 max-h-[350px] overflow-y-auto no-scrollbar transition-all duration-350 ${currentSchedTheme.form} ${
        editingRuleId
          ? 'border-amber-500 shadow-md shadow-amber-500/10 ring-1 ring-amber-500/30'
          : ''
      }`}
    >
      {editingRuleId && (
        <div className="bg-amber-500/10 border border-amber-500/20 text-amber-500 text-[11px] font-bold p-2 rounded-md flex items-center justify-between mb-2">
          <span>{lang === 'en' ? 'Modify Schedule Rule' : '스케줄 규칙 내용 수정 중'}</span>
          <button
            type="button"
            onClick={onReset}
            className="hover:underline text-[10px] text-gray-400 cursor-pointer"
          >
            {lang === 'en' ? 'Reset' : '원래대로'}
          </button>
        </div>
      )}

      {/* Label name */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-[10px] uppercase font-bold text-gray-400">
            {lang === 'en' ? 'Schedule Title / Memo' : '스케줄 이름 (메모)'}
          </label>
          <div className="flex items-center gap-1">
            <select
              id="select-popular-schedule-title"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  setLabel(e.target.value);
                  e.target.value = '';
                }
              }}
              className={`text-[10px] font-medium px-2 py-0.5 rounded border focus:outline-none cursor-pointer transition-colors ${currentSchedTheme.input}`}
              title={lang === 'en' ? 'Choose from 10 popular schedule titles' : '자주 사용하는 10개 스케줄 제목 중 선택'}
            >
              <option value="" disabled>
                {lang === 'en' ? 'Popular Titles (10)...' : '자주 쓰는 제목 (10개)...'}
              </option>
              {POPULAR_SCHEDULE_TITLES.map((t, idx) => (
                <option key={idx} value={lang === 'en' ? t.en : t.ko}>
                  {idx + 1}. {lang === 'en' ? t.en : t.ko}
                </option>
              ))}
            </select>
          </div>
        </div>
        <input
          type="text"
          id="input-sched-label"
          list="sched-title-presets"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={lang === 'en' ? 'e.g. Midnight Auto Shutdown' : '예: 심야 PC 자동 종료'}
          maxLength={60}
          className={`w-full text-xs px-2.5 py-1.5 rounded-md border focus:outline-none focus:ring-1 ${currentSchedTheme.input}`}
        />
        <datalist id="sched-title-presets">
          {POPULAR_SCHEDULE_TITLES.map((t, idx) => (
            <option key={idx} value={lang === 'en' ? t.en : t.ko} />
          ))}
        </datalist>
      </div>

      {/* Type Picker Tabs */}
      <div>
        <label className="block text-[10px] uppercase font-bold text-gray-400 mb-1">
          {lang === 'en' ? 'Repeat Frequency Type' : '반복 플랜 타입'}
        </label>
        <div className="grid grid-cols-4 gap-1 text-[10px] text-center font-semibold">
          {[
            { id: 'once', label: lang === 'en' ? 'Once' : '한 번' },
            { id: 'daily', label: lang === 'en' ? 'Daily' : '매일' },
            { id: 'weekly', label: lang === 'en' ? 'Weekly' : '매주 요일' },
            { id: 'interval', label: lang === 'en' ? 'Interval' : '동작주기' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setType(t.id as ScheduleType)}
              className={`py-1.5 rounded-md border cursor-pointer ${
                type === t.id
                  ? 'bg-blue-600 border-blue-600 text-white font-bold'
                  : theme === 'white'
                  ? 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                  : theme === 'beige'
                  ? 'bg-[#ebe2d4] border-[#dfd5c6] text-[#4a3e2b]'
                  : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-500 hover:text-gray-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Conditional inputs */}
      {type !== 'interval' ? (
        <div className="bg-white/40 dark:bg-black/20 p-2.5 rounded-lg border border-gray-200/50 dark:border-gray-800/40">
          <label className="block text-[10px] uppercase font-bold text-gray-400 mb-1">
            {lang === 'en' ? 'Trigger Time (24 Hour Format)' : '정밀 알람 격발 시각 (24시)'}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {type === 'once' && (
              <input
                type="date"
                aria-label={lang === 'en' ? 'Execution date' : '실행 날짜'}
                value={onceDate}
                min={getTodayIsoLocal()}
                onChange={(e) => setOnceDate(e.target.value)}
                className={`text-xs rounded-md p-1 font-mono focus:outline-none ${currentSchedTheme.input}`}
              />
            )}
            <select
              aria-label={lang === 'en' ? 'Execution hour' : '실행 시'}
              value={timeH}
              onChange={(e) => setTimeH(e.target.value)}
              className={`text-xs rounded-md p-1 font-mono w-16 focus:outline-none ${currentSchedTheme.input}`}
            >
              {Array.from({ length: 24 }).map((_, i) => {
                const ts = i.toString().padStart(2, '0');
                return (
                  <option key={ts} value={ts}>
                    {ts}
                    {lang === 'en' ? 'h' : '시'}
                  </option>
                );
              })}
            </select>
            <span className="text-gray-400 font-bold">:</span>
            <select
              aria-label={lang === 'en' ? 'Execution minute' : '실행 분'}
              value={timeM}
              onChange={(e) => setTimeM(e.target.value)}
              className={`text-xs rounded-md p-1 font-mono w-16 focus:outline-none ${currentSchedTheme.input}`}
            >
              {Array.from({ length: 60 }).map((_, i) => {
                const ts = i.toString().padStart(2, '0');
                return (
                  <option key={ts} value={ts}>
                    {ts}
                    {lang === 'en' ? 'm' : '분'}
                  </option>
                );
              })}
            </select>
          </div>

          {type === 'weekly' && (
            <div className="mt-2.5">
              <label className="block text-[9px] uppercase font-bold text-gray-400 mb-1">
                {lang === 'en' ? 'Setup Weekly Days' : '경로 요일 설정'}
              </label>
              <div className="flex items-center justify-between gap-1">
                {(lang === 'en'
                  ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
                  : ['일', '월', '화', '수', '목', '금', '토']
                ).map((nm, idx) => {
                  const active = selectedDays.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleDaySelection(idx)}
                      className={`flex-1 py-1 rounded-md text-[10px] border font-bold cursor-pointer transition-all ${
                        active
                          ? 'bg-blue-500/20 border-blue-500/60 text-blue-500 text-xs'
                          : theme === 'white'
                          ? 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                          : theme === 'beige'
                          ? 'bg-[#ebe2d4] border-[#dfd5c6] text-[#4a3e2b]'
                          : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      {nm}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white/40 dark:bg-black/20 p-2.5 rounded-lg border border-gray-200/50 dark:border-gray-800/40">
          <label className="block text-[10px] uppercase font-bold text-gray-400 mb-1">
            {lang === 'en' ? 'Loop Interval Sequence (Minutes)' : '작동 발생 주기 지연 (분 단위)'}
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={intervalMins}
              onChange={(e) => setIntervalMins(Math.max(1, parseInt(e.target.value, 10) || 30))}
              className={`text-xs rounded-md p-1 font-mono w-20 text-center font-bold focus:outline-none ${currentSchedTheme.input}`}
            />
            <span className="text-xs text-gray-400 font-medium">
              {lang === 'en' ? 'mins interval loop' : '분 간격마다 순환 가동'}
            </span>
          </div>
        </div>
      )}

      {/* Action power state */}
      <div>
        <label className="block text-[10px] uppercase font-bold text-gray-400 mb-1">
          {lang === 'en' ? 'Task Power Action' : '배치 시그널 전원 행동'}
        </label>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-[10px] font-semibold text-center">
          {[
            { id: 'shutdown' as PowerMode, label: lang === 'en' ? 'Shutdown' : '종료' },
            { id: 'restart' as PowerMode, label: lang === 'en' ? 'Reboot' : '재시동' },
            { id: 'sleep' as PowerMode, label: lang === 'en' ? 'Sleep' : '절전' },
            { id: 'screenoff' as PowerMode, label: lang === 'en' ? 'Screen O' : '화면끄기' },
            { id: 'logout' as PowerMode, label: lang === 'en' ? 'Log Out' : '로그아웃' },
            { id: 'alarm' as PowerMode, label: lang === 'en' ? 'Alarm' : '알람' },
          ].map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`py-1.5 rounded-md border cursor-pointer ${
                  active
                    ? 'bg-indigo-600 border-indigo-600 text-white font-bold'
                    : theme === 'white'
                    ? 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                    : theme === 'beige'
                    ? 'bg-[#ebe2d4] border-[#dfd5c6] text-[#4a3e2b]'
                    : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-500 hover:text-gray-200'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Flags Toggles */}
      <div className="bg-white/40 dark:bg-black/20 p-2.5 rounded-lg border border-gray-200/50 dark:border-gray-800/40 space-y-2 text-[11px] font-medium text-gray-600 dark:text-gray-300">
        <button
          type="button"
          role="checkbox"
          aria-checked={forceCloseApps}
          className="w-full flex items-center justify-between cursor-pointer text-left"
          onClick={() => setForceCloseApps(!forceCloseApps)}
        >
          <span>
            {lang === 'en' ? 'Force close active background apps (/f)' : '구동 중인 파일/프로그램 강제 종료 (/f)'}
          </span>
          {forceCloseApps ? (
            <CheckSquare className="w-4.5 h-4.5 text-blue-500 shrink-0" />
          ) : (
            <Square className="w-4.5 h-4.5 text-gray-400 shrink-0" />
          )}
        </button>

        <button
          type="button"
          role="checkbox"
          aria-checked={warningNotification}
          className="w-full flex items-center justify-between cursor-pointer text-left"
          onClick={() => setWarningNotification(!warningNotification)}
        >
          <span>
            {lang === 'en' ? 'Sound alarm warnings 1 minute before action' : '종료 예정 1분 전 비프 경고 가동'}
          </span>
          {warningNotification ? (
            <CheckSquare className="w-4.5 h-4.5 text-blue-500 shrink-0" />
          ) : (
            <Square className="w-4.5 h-4.5 text-gray-400 shrink-0" />
          )}
        </button>
      </div>

      {errorMsg && (
        <p className="text-[10px] text-rose-500 font-mono font-medium flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5" />
          {errorMsg}
        </p>
      )}

      {editingRuleId ? (
        <div className="flex gap-2">
          <button
            type="submit"
            id="btn-submit-schedule"
            className="flex-1 text-xs font-bold py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white rounded-md transition-all shadow-md active:scale-95 cursor-pointer"
          >
            {lang === 'en' ? 'Save Changes' : '스케줄 규칙 수정 반영하기'}
          </button>
          <button
            type="button"
            id="btn-cancel-edit-schedule"
            onClick={onReset}
            className="text-xs font-bold py-2 px-4.5 bg-gray-500 hover:bg-gray-600 text-white rounded-md transition-all active:scale-95 cursor-pointer"
          >
            {lang === 'en' ? 'Cancel' : '취소'}
          </button>
        </div>
      ) : (
        <button
          type="submit"
          id="btn-submit-schedule"
          className="w-full text-xs font-semibold py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-md transition-all shadow-md active:scale-95 cursor-pointer"
        >
          {lang === 'en' ? 'Add Rule to Active Schedules' : '스케줄 규칙 등록 및 감시 엔진에 합류'}
        </button>
      )}
    </form>
  );
};
