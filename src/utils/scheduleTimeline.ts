import type { PowerMode, ScheduleType } from '../types';
import { isDestructivePowerAction } from './uxHelpers';

export type ConflictSeverity = 'none' | 'stacked' | 'destructive_overlap' | 'proximity';

export interface TimelineRuleInput {
  id: string;
  label?: string;
  name?: string;
  mode: PowerMode | string;
  time?: string;
  type?: ScheduleType;
  date?: string;
  days?: Array<number | string>;
  intervalMinutes?: number;
  isActive?: boolean;
  enabled?: boolean;
}

export interface TimelineEventItem {
  id: string;
  ruleId: string;
  label: string;
  mode: PowerMode;
  day: number; // 0=Sun .. 6=Sat
  minuteOfDay: number; // 0..1439
  timeText: string;
  isActive: boolean;
  isDestructive: boolean;
  type: ScheduleType;
}

export interface TimelineConflictCluster {
  key: string;
  day: number;
  minuteOfDay: number;
  timeText: string;
  severity: Exclude<ConflictSeverity, 'none'>;
  events: TimelineEventItem[];
  orderedEvents: TimelineEventItem[];
}

export interface WeeklyTimelineData {
  byDay: TimelineEventItem[][];
  conflicts: TimelineConflictCluster[];
  conflictKeysByEvent: Record<string, ConflictSeverity>;
  totalActiveEvents: number;
  totalPausedEvents: number;
  exactOverlapCount: number;
  destructiveOverlapCount: number;
  proximityWarningCount: number;
  intervalRulesCount: number;
}

const PROXIMITY_WINDOW_MINUTES = 15;

const DAY_TOKEN_MAP: Record<string, number[]> = {
  '0': [0],
  '1': [1],
  '2': [2],
  '3': [3],
  '4': [4],
  '5': [5],
  '6': [6],
  sun: [0],
  sunday: [0],
  '일': [0],
  '일요일': [0],
  mon: [1],
  monday: [1],
  '월': [1],
  '월요일': [1],
  tue: [2],
  tues: [2],
  tuesday: [2],
  '화': [2],
  '화요일': [2],
  wed: [3],
  wednesday: [3],
  '수': [3],
  '수요일': [3],
  thu: [4],
  thur: [4],
  thurs: [4],
  thursday: [4],
  '목': [4],
  '목요일': [4],
  fri: [5],
  friday: [5],
  '금': [5],
  '금요일': [5],
  sat: [6],
  saturday: [6],
  '토': [6],
  '토요일': [6],
  daily: [0, 1, 2, 3, 4, 5, 6],
  everyday: [0, 1, 2, 3, 4, 5, 6],
  '매일': [0, 1, 2, 3, 4, 5, 6],
  weekdays: [1, 2, 3, 4, 5],
  weekday: [1, 2, 3, 4, 5],
  '평일': [1, 2, 3, 4, 5],
  weekends: [0, 6],
  weekend: [0, 6],
  '주말': [0, 6],
};

function normalizeMode(raw: string): PowerMode {
  const m = raw.toLowerCase();
  if (m === 'restart' || m === 'reboot') return 'restart';
  if (m === 'sleep' || m === 'hibernate') return 'sleep';
  if (m === 'screenoff' || m === 'screen') return 'screenoff';
  if (m === 'logout' || m === 'signout') return 'logout';
  if (m === 'alarm') return 'alarm';
  return 'shutdown';
}

export function parseTimeToMinutes(time?: string): number | null {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function parseDaysForTimeline(
  days?: Array<number | string>,
  type: ScheduleType = 'daily',
  onceDate?: string,
  now: Date = new Date()
): number[] {
  if (type === 'daily') return [0, 1, 2, 3, 4, 5, 6];
  if (type === 'once') {
    if (onceDate) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(onceDate.trim());
      if (m) {
        const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        if (!Number.isNaN(dt.getTime())) return [dt.getDay()];
      }
    }
    return [now.getDay()];
  }
  if (!Array.isArray(days) || days.length === 0) {
    return type === 'weekly' ? [] : [0, 1, 2, 3, 4, 5, 6];
  }

  const out = new Set<number>();
  for (const raw of days) {
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 6) {
      out.add(raw);
      continue;
    }
    const token = String(raw).trim().toLowerCase();
    if (!token) continue;
    const mapped = DAY_TOKEN_MAP[token];
    if (mapped) {
      mapped.forEach((d) => out.add(d));
    } else if (token.includes('매일') || token.includes('daily') || token.includes('everyday')) {
      [0, 1, 2, 3, 4, 5, 6].forEach((d) => out.add(d));
    } else if (token.includes('평일') || token.includes('weekday')) {
      [1, 2, 3, 4, 5].forEach((d) => out.add(d));
    } else if (token.includes('주말') || token.includes('weekend')) {
      [0, 6].forEach((d) => out.add(d));
    }
  }
  return Array.from(out).sort((a, b) => a - b);
}

export function resolveConflictSeverity(events: TimelineEventItem[]): ConflictSeverity {
  if (events.length < 2) return 'none';
  const uniqueMinutes = new Set(events.map((e) => e.minuteOfDay));
  const destructiveCount = events.filter((e) => e.isDestructive).length;
  if (uniqueMinutes.size === 1) {
    return destructiveCount >= 2 ? 'destructive_overlap' : 'stacked';
  }
  return destructiveCount >= 1 ? 'proximity' : 'none';
}

export function formatMinutesAsHHMM(minuteOfDay: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(minuteOfDay)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getTimelineDayLabel(day: number, lang: 'ko' | 'en'): string {
  const ko = ['일', '월', '화', '수', '목', '금', '토'];
  const en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return lang === 'en' ? en[day] ?? 'Sun' : ko[day] ?? '일';
}

export function getSeverityRank(severity: ConflictSeverity): number {
  switch (severity) {
    case 'destructive_overlap':
      return 3;
    case 'stacked':
      return 2;
    case 'proximity':
      return 1;
    default:
      return 0;
  }
}

export function buildWeeklyTimeline(
  rules: ReadonlyArray<TimelineRuleInput>,
  now: Date = new Date()
): WeeklyTimelineData {
  const byDay: TimelineEventItem[][] = [[], [], [], [], [], [], []];
  let totalActiveEvents = 0;
  let totalPausedEvents = 0;
  let intervalRulesCount = 0;

  for (const rule of rules) {
    const type: ScheduleType = rule.type || (rule.days && rule.days.length > 0 ? 'weekly' : 'daily');
    if (type === 'interval') {
      intervalRulesCount += 1;
      continue;
    }
    const minuteOfDay = parseTimeToMinutes(rule.time);
    if (minuteOfDay === null) continue;

    const effectiveDays = parseDaysForTimeline(rule.days, type, rule.date, now);
    if (effectiveDays.length === 0) continue;

    const isActive = rule.isActive !== undefined ? rule.isActive : rule.enabled !== false;
    const mode = normalizeMode(String(rule.mode));
    const isDestructive = isDestructivePowerAction(mode);
    const label = (rule.label || rule.name || mode).trim();
    const timeText = formatMinutesAsHHMM(minuteOfDay);

    for (const day of effectiveDays) {
      const event: TimelineEventItem = {
        id: `${rule.id}-d${day}`,
        ruleId: rule.id,
        label,
        mode,
        day,
        minuteOfDay,
        timeText,
        isActive,
        isDestructive,
        type,
      };
      byDay[day].push(event);
      if (isActive) totalActiveEvents += 1;
      else totalPausedEvents += 1;
    }
  }

  const conflicts: TimelineConflictCluster[] = [];
  const conflictKeysByEvent: Record<string, ConflictSeverity> = {};
  let exactOverlapCount = 0;
  let destructiveOverlapCount = 0;
  let proximityWarningCount = 0;

  const markSeverity = (eventId: string, severity: Exclude<ConflictSeverity, 'none'>) => {
    const existing = conflictKeysByEvent[eventId] || 'none';
    if (getSeverityRank(severity) > getSeverityRank(existing)) {
      conflictKeysByEvent[eventId] = severity;
    }
  };

  for (let day = 0; day < 7; day++) {
    byDay[day].sort((a, b) => {
      if (a.minuteOfDay !== b.minuteOfDay) return a.minuteOfDay - b.minuteOfDay;
      if (a.isDestructive !== b.isDestructive) return a.isDestructive ? 1 : -1;
      return a.label.localeCompare(b.label);
    });

    const activeDayEvents = byDay[day].filter((e) => e.isActive);

    // 1) Exact same-minute stacked clusters
    const byMinute = new Map<number, TimelineEventItem[]>();
    for (const ev of activeDayEvents) {
      const arr = byMinute.get(ev.minuteOfDay) || [];
      arr.push(ev);
      byMinute.set(ev.minuteOfDay, arr);
    }

    for (const [minuteOfDay, events] of byMinute.entries()) {
      if (events.length < 2) continue;
      const severity = resolveConflictSeverity(events);
      if (severity === 'none') continue;
      const orderedEvents = [...events].sort((a, b) =>
        a.isDestructive === b.isDestructive ? 0 : a.isDestructive ? 1 : -1
      );
      conflicts.push({
        key: `exact-d${day}-m${minuteOfDay}`,
        day,
        minuteOfDay,
        timeText: formatMinutesAsHHMM(minuteOfDay),
        severity,
        events,
        orderedEvents,
      });
      exactOverlapCount += 1;
      if (severity === 'destructive_overlap') destructiveOverlapCount += 1;
      events.forEach((ev) => markSeverity(ev.id, severity));
    }

    // 2) Proximity warnings: active rules within 15 mins of a different destructive minute
    for (let i = 0; i < activeDayEvents.length; i++) {
      const a = activeDayEvents[i];
      for (let j = i + 1; j < activeDayEvents.length; j++) {
        const b = activeDayEvents[j];
        const diff = b.minuteOfDay - a.minuteOfDay;
        if (diff === 0) continue;
        if (diff > PROXIMITY_WINDOW_MINUTES) break;
        if (!a.isDestructive && !b.isDestructive) continue;
        // Skip warning if both already share a destructive overlap conflict
        const pairKey = `prox-d${day}-${a.ruleId}-${b.ruleId}`;
        if (!conflicts.some((c) => c.key === pairKey)) {
          conflicts.push({
            key: pairKey,
            day,
            minuteOfDay: a.minuteOfDay,
            timeText: `${a.timeText} → ${b.timeText}`,
            severity: 'proximity',
            events: [a, b],
            orderedEvents: [a, b],
          });
          proximityWarningCount += 1;
          markSeverity(a.id, 'proximity');
          markSeverity(b.id, 'proximity');
        }
      }
    }
  }

  conflicts.sort((a, b) => {
    const rankDiff = getSeverityRank(b.severity) - getSeverityRank(a.severity);
    if (rankDiff !== 0) return rankDiff;
    if (a.day !== b.day) return a.day - b.day;
    return a.minuteOfDay - b.minuteOfDay;
  });

  return {
    byDay,
    conflicts,
    conflictKeysByEvent,
    totalActiveEvents,
    totalPausedEvents,
    exactOverlapCount,
    destructiveOverlapCount,
    proximityWarningCount,
    intervalRulesCount,
  };
}
