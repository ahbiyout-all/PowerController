import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Clock, Layers } from 'lucide-react';
import type { PowerMode, ThemeType } from '../../types';
import {
  buildWeeklyTimeline,
  getTimelineDayLabel,
  type ConflictSeverity,
  type TimelineConflictCluster,
  type TimelineEventItem,
  type TimelineRuleInput,
} from '../../utils/scheduleTimeline';

export interface WeeklyScheduleTimelineProps {
  rules: ReadonlyArray<TimelineRuleInput>;
  lang: 'ko' | 'en';
  theme: ThemeType;
  nowTime?: Date;
  onSelectRule?: (ruleId: string) => void;
  onOpenRuleInList?: (ruleId: string) => void;
}

const MODE_DOT_COLOR: Record<PowerMode, string> = {
  shutdown: 'bg-rose-500 border-rose-400',
  restart: 'bg-blue-500 border-blue-400',
  sleep: 'bg-purple-500 border-purple-400',
  screenoff: 'bg-amber-500 border-amber-400',
  logout: 'bg-emerald-500 border-emerald-400',
  alarm: 'bg-pink-500 border-pink-400',
};

const HOUR_MARKS = [0, 6, 12, 18, 24] as const;

export const WeeklyScheduleTimeline: React.FC<WeeklyScheduleTimelineProps> = ({
  rules,
  lang,
  theme,
  nowTime,
  onSelectRule,
  onOpenRuleInList,
}) => {
  const L = (ko: string, en: string) => (lang === 'en' ? en : ko);
  const isLight = theme === 'white' || theme === 'beige';
  const [selectedEvent, setSelectedEvent] = useState<TimelineEventItem | null>(null);
  const [selectedConflict, setSelectedConflict] = useState<TimelineConflictCluster | null>(null);

  const stableNow = useMemo(() => nowTime ?? new Date(), [nowTime]);
  const timeline = useMemo(() => buildWeeklyTimeline(rules, stableNow), [rules, stableNow]);
  const todayDay = stableNow.getDay();
  const nowMinutes = stableNow.getHours() * 60 + stableNow.getMinutes();
  const nowPercent = (nowMinutes / 1440) * 100;

  // Ordered Monday -> Sunday for natural weekly reading
  const dayOrder = [1, 2, 3, 4, 5, 6, 0];

  const surfaceCls =
    theme === 'beige'
      ? 'bg-[#faf6ee] border-[#dfd5c6] text-[#2c2217]'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-[#1e293b]/70 border-[#475569]/70 text-slate-100'
      : 'bg-[#141722] border-[#2d3142]/80 text-slate-100';

  const rowBgCls =
    theme === 'beige'
      ? 'bg-white/75 border-[#e3d9ca]'
      : theme === 'white'
      ? 'bg-white border-slate-200/90'
      : 'bg-black/20 border-white/10';

  const mutedCls = theme === 'beige' ? 'text-[#6c5942]' : isLight ? 'text-slate-600' : 'text-slate-400';

  const severityBadgeCls = (sev: ConflictSeverity) => {
    if (sev === 'destructive_overlap') {
      return isLight
        ? 'bg-rose-50 text-rose-700 border-rose-300'
        : 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    }
    if (sev === 'stacked') {
      return isLight
        ? 'bg-amber-50 text-amber-800 border-amber-300'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    }
    return isLight
      ? 'bg-sky-50 text-sky-800 border-sky-300'
      : 'bg-sky-500/15 text-sky-300 border-sky-500/40';
  };

  const severityLabel = (sev: ConflictSeverity) => {
    if (sev === 'destructive_overlap') return L('전원 충돌', 'Power Conflict');
    if (sev === 'stacked') return L('동시 실행', 'Stacked');
    if (sev === 'proximity') return L('근접 주의', 'Near (<15m)');
    return '';
  };

  return (
    <div className={`pc-surface-enter rounded-xl border p-3 space-y-3 ${surfaceCls}`}>
      {/* Header & Conflict Summary KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Calendar className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <span>{L('주간 스케줄 타임라인 · 충돌 뷰', 'Weekly Schedule Timeline & Conflicts')}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono tabular-nums">
          <span className={`px-1.5 py-0.5 rounded border ${isLight ? 'bg-white border-black/10' : 'bg-white/5 border-white/10'}`}>
            {L(`활성 ${timeline.totalActiveEvents}`, `${timeline.totalActiveEvents} active`)}
          </span>
          {timeline.destructiveOverlapCount > 0 && (
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-bold ${severityBadgeCls('destructive_overlap')}`}>
              <AlertTriangle className="w-3 h-3" />
              {L(`충돌 ${timeline.destructiveOverlapCount}`, `${timeline.destructiveOverlapCount} conflict`)}
            </span>
          )}
          {timeline.exactOverlapCount > timeline.destructiveOverlapCount && (
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-bold ${severityBadgeCls('stacked')}`}>
              <Layers className="w-3 h-3" />
              {L(
                `동시 ${timeline.exactOverlapCount - timeline.destructiveOverlapCount}`,
                `${timeline.exactOverlapCount - timeline.destructiveOverlapCount} stacked`
              )}
            </span>
          )}
          {timeline.proximityWarningCount > 0 && (
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-bold ${severityBadgeCls('proximity')}`}>
              <Clock className="w-3 h-3" />
              {L(`근접 ${timeline.proximityWarningCount}`, `${timeline.proximityWarningCount} near`)}
            </span>
          )}
        </div>
      </div>

      {/* Mode Legend */}
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold ${mutedCls}`}>
        {([
          ['shutdown', L('종료', 'Shutdown')],
          ['restart', L('재시작', 'Restart')],
          ['sleep', L('절전', 'Sleep')],
          ['screenoff', L('화면 끄기', 'Screen Off')],
          ['logout', L('로그아웃', 'Sign Out')],
          ['alarm', L('알람', 'Alarm')],
        ] as Array<[PowerMode, string]>).map(([mode, label]) => (
          <span key={mode} className="inline-flex items-center gap-1">
            <span className={`w-2 h-2 rounded-full border ${MODE_DOT_COLOR[mode]}`} />
            <span>{label}</span>
          </span>
        ))}
        {timeline.intervalRulesCount > 0 && (
          <span className="ml-auto italic">
            {L(
              `주기형 규칙 ${timeline.intervalRulesCount}건 제외`,
              `${timeline.intervalRulesCount} interval rule(s) omitted`
            )}
          </span>
        )}
      </div>

      {/* 7-Day × 24-Hour Interactive Timeline */}
      <div className="space-y-1.5 overflow-x-auto pb-1">
        <div className="min-w-[420px] space-y-1.5">
          {/* Hour Axis */}
          <div className="flex items-center gap-2">
            <div className="w-10 shrink-0" />
            <div className={`relative flex-1 h-4 text-[10px] font-mono tabular-nums ${mutedCls}`}>
              {HOUR_MARKS.map((hr) => (
                <span
                  key={hr}
                  className="absolute top-0 -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
                  style={{ left: `${(hr / 24) * 100}%` }}
                >
                  {`${String(hr).padStart(2, '0')}:00`}
                </span>
              ))}
            </div>
          </div>

          {dayOrder.map((day) => {
            const events = timeline.byDay[day];
            const isToday = day === todayDay;
            return (
              <div key={day} className="flex items-center gap-2">
                <div
                  className={`w-10 shrink-0 text-center text-[11px] font-bold py-1 rounded ${
                    isToday
                      ? 'bg-blue-600 text-white shadow-sm'
                      : day === 0
                      ? 'text-rose-500'
                      : day === 6
                      ? 'text-blue-500'
                      : mutedCls
                  }`}
                >
                  {getTimelineDayLabel(day, lang)}
                </div>
                <div
                  className={`relative flex-1 h-8 rounded-md border overflow-hidden ${rowBgCls} ${
                    isToday ? 'ring-1 ring-blue-500/40' : ''
                  }`}
                >
                  {/* Vertical 6-hour grid lines */}
                  {[6, 12, 18].map((hr) => (
                    <div
                      key={hr}
                      aria-hidden="true"
                      className={`absolute top-0 bottom-0 w-px ${isLight ? 'bg-black/[0.06]' : 'bg-white/[0.07]'}`}
                      style={{ left: `${(hr / 24) * 100}%` }}
                    />
                  ))}

                  {/* Live Current-Time Marker on Today */}
                  {isToday && (
                    <div
                      aria-hidden="true"
                      title={L('현재 시각', 'Current time')}
                      className="absolute top-0 bottom-0 w-[2px] bg-blue-500/85 z-10 pointer-events-none"
                      style={{ left: `${nowPercent}%` }}
                    >
                      <span className="absolute -top-0.5 -left-[3px] w-2 h-2 rounded-full bg-blue-500" />
                    </div>
                  )}

                  {/* Event Markers (staggered horizontally when sharing the exact same minute) */}
                  {(() => {
                    const minuteBuckets = new Map<number, TimelineEventItem[]>();
                    for (const ev of events) {
                      const arr = minuteBuckets.get(ev.minuteOfDay) || [];
                      arr.push(ev);
                      minuteBuckets.set(ev.minuteOfDay, arr);
                    }
                    return events.map((ev) => {
                      const group = minuteBuckets.get(ev.minuteOfDay) || [ev];
                      const slotIdx = group.indexOf(ev);
                      const staggerPct =
                        group.length > 1 ? (slotIdx - (group.length - 1) / 2) * 1.4 : 0;
                      const leftPct = (ev.minuteOfDay / 1440) * 100 + staggerPct;
                      const sev = timeline.conflictKeysByEvent[ev.id] || 'none';
                      const isSelected = selectedEvent?.id === ev.id;
                      const ringCls =
                        sev === 'destructive_overlap'
                          ? 'ring-2 ring-rose-500'
                          : sev === 'stacked'
                          ? 'ring-2 ring-amber-400'
                          : sev === 'proximity'
                          ? 'ring-1 ring-sky-400'
                          : '';
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => {
                            setSelectedEvent(ev);
                            setSelectedConflict(null);
                            onSelectRule?.(ev.ruleId);
                          }}
                          title={`${ev.timeText} · ${ev.label} (${ev.mode})${sev !== 'none' ? ` [${severityLabel(sev)}]` : ''}`}
                          aria-label={`${getTimelineDayLabel(day, lang)} ${ev.timeText} ${ev.label}`}
                          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-5 rounded-full border transition-transform hover:scale-125 focus:scale-125 focus:outline-none cursor-pointer ${
                            isSelected ? 'z-30 scale-125 ring-2 ring-white' : 'z-20'
                          } ${MODE_DOT_COLOR[ev.mode]} ${ringCls} ${
                            ev.isActive ? 'opacity-100 shadow-sm' : 'opacity-35 grayscale'
                          }`}
                          style={{ left: `${Math.min(98.2, Math.max(1.8, leftPct))}%` }}
                        />
                      );
                    });
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Event Quick Inspector */}
      {selectedEvent && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px] ${rowBgCls}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${MODE_DOT_COLOR[selectedEvent.mode]}`} />
            <span className="font-mono font-bold tabular-nums">{selectedEvent.timeText}</span>
            <span className="font-bold truncate">{selectedEvent.label}</span>
            <span className={`uppercase font-mono text-[10px] ${mutedCls}`}>{selectedEvent.mode}</span>
            {!selectedEvent.isActive && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded ${isLight ? 'bg-black/5' : 'bg-white/10'}`}>
                {L('일시정지', 'Paused')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {timeline.conflictKeysByEvent[selectedEvent.id] && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${severityBadgeCls(timeline.conflictKeysByEvent[selectedEvent.id])}`}>
                {severityLabel(timeline.conflictKeysByEvent[selectedEvent.id])}
              </span>
            )}
            {onOpenRuleInList && (
              <button
                type="button"
                onClick={() => onOpenRuleInList(selectedEvent.ruleId)}
                className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer transition-colors"
              >
                {L('목록에서 보기', 'View in List')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conflict Clusters List */}
      {timeline.conflicts.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-gray-500/15">
          <div className={`text-[11px] font-bold flex items-center gap-1.5 ${mutedCls}`}>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>
              {L(
                `감지된 시간 중복·충돌 (${timeline.conflicts.length}건)`,
                `Detected Overlaps & Conflicts (${timeline.conflicts.length})`
              )}
            </span>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
            {timeline.conflicts.slice(0, 12).map((cluster) => {
              const isOpen = selectedConflict?.key === cluster.key;
              return (
                <button
                  key={cluster.key}
                  type="button"
                  onClick={() => setSelectedConflict(isOpen ? null : cluster)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${severityBadgeCls(cluster.severity)}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold font-mono tabular-nums">
                      [{getTimelineDayLabel(cluster.day, lang)}] {cluster.timeText}
                    </span>
                    <span className="text-[10px] font-bold">
                      {severityLabel(cluster.severity)} · {cluster.events.length}
                    </span>
                  </div>
                  <div className="text-[10.5px] opacity-90 mt-0.5 truncate">
                    {cluster.orderedEvents.map((e) => `${e.label} (${e.mode})`).join(' → ')}
                  </div>
                  {isOpen && (
                    <div className="text-[10px] mt-1 opacity-85 border-t border-current/20 pt-1">
                      {cluster.severity === 'destructive_overlap'
                        ? L(
                            '여러 전원 차단 동작이 같은 시각에 겹칩니다. 하나로 통합하거나 시각을 분산하는 것을 권장합니다.',
                            'Multiple destructive power actions share this exact time. Consider spacing or merging them.'
                          )
                        : cluster.severity === 'stacked'
                        ? L(
                            '비파괴 알림/알람 규칙이 전원 동작보다 먼저 안전하게 실행됩니다.',
                            'Non-destructive alerts run safely before any power action at this minute.'
                          )
                        : L(
                            '전원 차단 동작 전후 15분 이내에 다른 규칙이 예정되어 있습니다.',
                            'Another rule is scheduled within 15 minutes of a destructive power action.'
                          )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
