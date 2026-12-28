import { PowerMode, PowerSchedule, ScheduleType, ThemeType } from '../types';
import { generateUniqueRuleId } from './uxHelpers';

export interface SchedulerThemeConfig {
  container: string;
  form: string;
  input: string;
  card: string;
  cardSubtext: string;
  badge: string;
}

export const SCHEDULER_THEME_CONFIGS: Record<ThemeType, SchedulerThemeConfig> = {
  dark: {
    container: 'bg-[#181a24] border-[#2d3142]/60 text-[#e1e4ed]',
    form: 'bg-[#1a1d29] border-[#2d3142]/60',
    input: 'bg-black/40 text-white border-gray-700 focus:ring-blue-500 focus:border-blue-500',
    card: 'bg-[#1a1d29] border-[#2d3142]/60 text-[#e1e4ed]',
    cardSubtext: 'text-gray-400',
    badge: 'bg-gray-800 border-gray-700 text-gray-300',
  },
  gray: {
    container: 'bg-[#242f41] border-[#475569]/60 text-[#f1f5f9]',
    form: 'bg-[#1e293b]/50 border-[#475569]/60',
    input: 'bg-[#1e293b]/70 text-[#f1f5f9] border-[#475569] focus:ring-blue-400 focus:border-blue-400',
    card: 'bg-[#1e293b]/60 border-[#475569]/65 text-[#f1f5f9]',
    cardSubtext: 'text-slate-300',
    badge: 'bg-[#475569] border-[#475569] text-slate-200',
  },
  white: {
    container: 'bg-white border-[#cbd5e1] text-[#0f172a]',
    form: 'bg-[#f8fafc] border-[#cbd5e1]',
    input: 'bg-white text-[#0f172a] border-[#cbd5e1] focus:ring-blue-500 focus:border-blue-500',
    card: 'bg-white border-[#cbd5e1] text-[#0f172a] hover:border-blue-400',
    cardSubtext: 'text-slate-600',
    badge: 'bg-blue-50 border-blue-200 text-blue-700 font-semibold',
  },
  beige: {
    container: 'bg-white border-[#dfd5c6] text-[#4a3e2b]',
    form: 'bg-[#faf6ee] border-[#dfd5c6]',
    input: 'bg-white text-[#4a3e2b] border-[#dfd5c6] focus:ring-[#8c785c] focus:border-[#8c785c]',
    card: 'bg-[#faf6ee] border-[#dfd5c6] text-[#4a3e2b]',
    cardSubtext: 'text-[#6e5d47]',
    badge: 'bg-[#ebe2d4] border-[#dfd5c6] text-[#8c785c]',
  },
};

export const POPULAR_SCHEDULE_TITLES = [
  { ko: '심야 PC 자동 종료', en: 'Midnight Auto Shutdown' },
  { ko: '퇴근 시간 전원 끄기', en: 'End of Work Shutdown' },
  { ko: '대용량 다운로드 후 종료', en: 'Post-Download Auto Shutdown' },
  { ko: '점심시간 빠른 재부팅', en: 'Lunch Break Reboot' },
  { ko: '자리 비움 절전 모드', en: 'Away / Idle Sleep Mode' },
  { ko: '새벽 정기 시스템 점검 재시작', en: 'Dawn Scheduled System Reboot' },
  { ko: '업무 시작 준비 알람', en: 'Work Start Reminder Alarm' },
  { ko: '영화/영상 시청 후 종료', en: 'Post-Movie Auto Shutdown' },
  { ko: '미사용 모니터 화면 끄기', en: 'Screen Off on Inactivity' },
  { ko: '렌더링/인코딩 완료 후 종료', en: 'Post-Rendering Auto Shutdown' },
];

export function getSchedulerPowerModeLabel(m: PowerMode, lang: 'ko' | 'en'): string {
  switch (m) {
    case 'shutdown':
      return lang === 'en' ? 'Shutdown' : '시스템 종료';
    case 'restart':
      return lang === 'en' ? 'System Restart' : '시스템 재시작';
    case 'sleep':
      return lang === 'en' ? 'Standby Sleep' : '절전 대기 진입';
    case 'screenoff':
      return lang === 'en' ? 'Screen Off' : '화면 전원 끄기';
    case 'logout':
      return lang === 'en' ? 'Account Logout' : '계정 로그아웃';
    case 'alarm':
      return lang === 'en' ? 'Scheduler Alarm' : '예약 알람 알림';
  }
}

export function getSchedulerPowerModeColor(m: PowerMode): string {
  switch (m) {
    case 'shutdown':
      return 'text-rose-500 bg-rose-500/10 border-rose-500/20';
    case 'restart':
      return 'text-blue-500 bg-blue-500/10 border-blue-500/20';
    case 'sleep':
      return 'text-purple-500 bg-purple-500/10 border-purple-500/20';
    case 'screenoff':
      return 'text-amber-500 bg-amber-500/10 border-amber-500/20';
    case 'logout':
      return 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20';
    case 'alarm':
      return 'text-pink-500 bg-pink-500/10 border-pink-500/20';
  }
}

export function getScheduleTypeLabel(t: ScheduleType, lang: 'ko' | 'en'): string {
  switch (t) {
    case 'once':
      return lang === 'en' ? 'Once' : '특정 한 번';
    case 'daily':
      return lang === 'en' ? 'Daily' : '매일 반복';
    case 'weekly':
      return lang === 'en' ? 'Weekly' : '매주 특정 요일';
    case 'interval':
      return lang === 'en' ? 'Interval' : '주기적 타이머';
  }
}

export function getDaysLabel(days: number[] | undefined, lang: 'ko' | 'en'): string {
  if (!days || days.length === 0) return lang === 'en' ? 'None' : '없음';
  const dayNames =
    lang === 'en'
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['일', '월', '화', '수', '목', '금', '토'];

  if (days.length === 7) return lang === 'en' ? 'Everyday' : '매일';
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) {
    return lang === 'en' ? 'Weekdays (Mon-Fri)' : '평일(월~금)';
  }
  return days.map(d => dayNames[d]).join(', ');
}

export function getNextOccurrenceDate(schedule: PowerSchedule, nowTime: Date): Date | null {
  const targetTimeStr = schedule.time || '00:00';
  const [tgtH, tgtM] = targetTimeStr.split(':').map(Number);

  const checkDate = new Date(nowTime);

  if (schedule.type === 'once' || schedule.type === 'daily') {
    if (schedule.type === 'once' && schedule.date) {
      const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(schedule.date);
      if (parsed) {
        checkDate.setFullYear(Number(parsed[1]), Number(parsed[2]) - 1, Number(parsed[3]));
        checkDate.setHours(tgtH, tgtM, 0, 0);
        if (checkDate.getTime() <= nowTime.getTime()) return null;
        return checkDate;
      }
    }
    checkDate.setHours(tgtH, tgtM, 0, 0);
    if (checkDate.getTime() < nowTime.getTime()) {
      checkDate.setDate(checkDate.getDate() + 1);
    }
    return checkDate;
  }

  if (schedule.type === 'weekly') {
    const allowedDays = schedule.days || [];
    if (allowedDays.length === 0) return null;

    for (let i = 0; i <= 8; i++) {
      const prospectiveDate = new Date(nowTime);
      prospectiveDate.setDate(prospectiveDate.getDate() + i);
      prospectiveDate.setHours(tgtH, tgtM, 0, 0);

      const currentDayOfWeek = prospectiveDate.getDay();
      if (allowedDays.includes(currentDayOfWeek) && prospectiveDate.getTime() > nowTime.getTime()) {
        return prospectiveDate;
      }
    }
    return null;
  }

  if (schedule.type === 'interval') {
    const rawInterval = Number(schedule.intervalMinutes);
    const interval = Number.isFinite(rawInterval) && rawInterval >= 1 ? Math.floor(rawInterval) : 30;
    const createdDate = new Date(schedule.createdAt);
    if (Number.isNaN(createdDate.getTime())) return null;

    const elapsedMs = nowTime.getTime() - createdDate.getTime();
    if (elapsedMs < 0) {
      return new Date(createdDate.getTime());
    }
    const elapsedMins = Math.floor(elapsedMs / 60000);
    const intervalsPassed = Math.floor(elapsedMins / interval);
    const nextIntervalCount = intervalsPassed + 1;

    return new Date(createdDate.getTime() + nextIntervalCount * interval * 60000);
  }

  return null;
}

export function getNextOccurrenceString(
  schedule: PowerSchedule,
  nowTime: Date,
  lang: 'ko' | 'en'
): string {
  if (!schedule.isActive) return lang === 'en' ? 'Paused' : '일시 정지됨';

  const calculatedDate = getNextOccurrenceDate(schedule, nowTime);
  if (!calculatedDate) {
    if (schedule.type === 'once' && schedule.date) {
      return lang === 'en' ? 'Expired' : '만료됨';
    }
    return lang === 'en' ? 'Pending calculation' : '계산 보류';
  }

  const diffMs = calculatedDate.getTime() - nowTime.getTime();
  if (diffMs <= 0) return lang === 'en' ? 'Trigger imminent' : '곧 트리거 예상';

  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  const secs = Math.floor((diffMs % 60000) / 1000);

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}${lang === 'en' ? 'h' : '시간'}`);
  if (mins > 0) parts.push(`${mins}${lang === 'en' ? 'm' : '분'}`);
  parts.push(`${secs}${lang === 'en' ? 's' : '초'}`);

  return lang === 'en' ? `Runs in ${parts.join(' ')}` : `${parts.join(' ')} 후 실행`;
}

export function duplicateScheduleRule(
  rule: PowerSchedule,
  lang: 'ko' | 'en',
  createdAtIso?: string
): PowerSchedule {
  return {
    ...rule,
    id: generateUniqueRuleId('rule'),
    label: `${rule.label} (${lang === 'en' ? 'Copy' : '복제'})`,
    days: rule.days ? [...rule.days] : undefined,
    isActive: true,
    createdAt: createdAtIso || new Date().toISOString(),
    lastExecuted: undefined,
  };
}

export function setAllScheduleRulesActive(
  rules: PowerSchedule[],
  targetActive: boolean
): PowerSchedule[] {
  return rules.map(r => ({ ...r, isActive: targetActive }));
}

export type BulkRuleToggleState = 'empty' | 'all_active' | 'all_paused' | 'mixed';

export function getBulkRuleToggleState(rules: PowerSchedule[]): BulkRuleToggleState {
  if (rules.length === 0) return 'empty';
  const activeCount = rules.filter(r => r.isActive).length;
  if (activeCount === rules.length) return 'all_active';
  if (activeCount === 0) return 'all_paused';
  return 'mixed';
}
