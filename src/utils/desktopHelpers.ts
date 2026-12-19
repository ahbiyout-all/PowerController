import { APP_VERSION, PairingState, ThemeType } from '../types';
import { AppLang } from './i18n';

export interface ScheduleRuleItem {
  id: string;
  name: string;
  mode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';
  time: string;
  days: string[];
  enabled: boolean;
  forceClose: boolean;
}

export interface DesktopThemeClasses {
  isLight: boolean;
  desktopBg: string;
  windowBg: string;
  titleBarBg: string;
  panelBg: string;
  cardBg: string;
  primaryText: string;
  secondaryText: string;
  inputFieldBg: string;
  subtleBtnBg: string;
  headerChipBg: string;
  subtleDivider: string;
}

export function getDesktopThemeClasses(currentTheme: ThemeType): DesktopThemeClasses {
  const isLight = currentTheme === 'white' || currentTheme === 'beige';
  const isDark = currentTheme === 'dark';
  const isGray = currentTheme === 'gray';
  const isWhite = currentTheme === 'white';

  return {
    isLight,
    desktopBg: isDark
      ? 'bg-[#0b0e14] text-slate-100'
      : isGray
      ? 'bg-[#1a2232] text-slate-100'
      : isWhite
      ? 'bg-[#f1f5f9] text-slate-900'
      : 'bg-[#efe7da] text-[#2c2217]',
    windowBg: isDark
      ? 'bg-[#11151f] text-slate-100 border-[#23293a]'
      : isGray
      ? 'bg-[#263244] text-slate-100 border-[#3c4b62]'
      : isWhite
      ? 'bg-[#ffffff] text-slate-900 border-slate-200'
      : 'bg-[#fbf7f0] text-[#2c2217] border-[#d3c5b0]',
    titleBarBg: isDark
      ? 'bg-[#0e121b] border-[#23293a] text-slate-100'
      : isGray
      ? 'bg-[#1e293b] border-[#3c4b62] text-slate-100'
      : isWhite
      ? 'bg-[#ffffff] border-slate-200 text-slate-900'
      : 'bg-[#f3eadc] border-[#d3c5b0] text-[#2c2217]',
    panelBg: isDark
      ? 'bg-[#161b27] border-[#252c3e] text-slate-200'
      : isGray
      ? 'bg-[#1e293b] border-[#3b4a62] text-slate-100'
      : isWhite
      ? 'bg-slate-50 border-slate-200 text-slate-900'
      : 'bg-[#f3ebde] border-[#d3c5b0] text-[#2c2217]',
    cardBg: isDark
      ? 'bg-[#1b2130] border-[#2a3247] text-slate-100'
      : isGray
      ? 'bg-[#2b374b] border-[#42536e] text-slate-100'
      : isWhite
      ? 'bg-white border-slate-200 text-slate-900'
      : 'bg-[#fdfaf4] border-[#d8cbb8] text-[#2c2217]',
    primaryText: isDark
      ? 'text-slate-100'
      : isGray
      ? 'text-slate-100'
      : isWhite
      ? 'text-slate-900'
      : 'text-[#2c2217]',
    secondaryText: isDark
      ? 'text-slate-400'
      : isGray
      ? 'text-slate-300'
      : isWhite
      ? 'text-slate-600'
      : 'text-[#6c5942]',
    inputFieldBg: isDark
      ? 'bg-[#0e121b] border-[#2f384e] text-slate-100'
      : isGray
      ? 'bg-[#172030] border-[#475569] text-slate-100'
      : isWhite
      ? 'bg-white border-slate-300 text-slate-900'
      : 'bg-[#faf5ec] border-[#c8bcaa] text-[#2c2217]',
    subtleBtnBg: isDark
      ? 'bg-[#1f2637] hover:bg-[#293247] text-slate-200 border-[#2f384e]'
      : isGray
      ? 'bg-[#293548] hover:bg-[#334259] text-slate-100 border-[#475569]'
      : isWhite
      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
      : 'bg-[#ebe1d1] hover:bg-[#e1d4bf] text-[#2c2217] border-[#c8bcaa]',
    headerChipBg: isDark
      ? 'bg-[#161b27] border-[#252c3e] text-slate-200'
      : isGray
      ? 'bg-[#293548] border-[#475569] text-slate-100'
      : isWhite
      ? 'bg-slate-100 border-slate-200 text-slate-800'
      : 'bg-[#ebe1d1] border-[#d3c5b0] text-[#2c2217]',
    subtleDivider: isDark
      ? 'border-[#252c3e]'
      : isGray
      ? 'border-[#3c4b62]'
      : isWhite
      ? 'border-slate-200'
      : 'border-[#d3c5b0]',
  };
}

const DAY_TOKEN_TO_INDEX: Record<string, string> = {
  '일': '0', Sun: '0', '0': '0',
  '월': '1', Mon: '1', '1': '1',
  '화': '2', Tue: '2', '2': '2',
  '수': '3', Wed: '3', '3': '3',
  '목': '4', Thu: '4', '4': '4',
  '금': '5', Fri: '5', '5': '5',
  '토': '6', Sat: '6', '6': '6',
};
const INDEX_TO_DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
const INDEX_TO_DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function encodeDaysCsv(days: string[]): string {
  if (days.includes('매일') || days.includes('Daily')) return '0,1,2,3,4,5,6';
  if (days.includes('평일') || days.includes('Weekdays')) return '1,2,3,4,5';
  if (days.includes('주말') || days.includes('Weekends')) return '0,6';
  const indices = days
    .map(d => DAY_TOKEN_TO_INDEX[d.trim()])
    .filter((v): v is string => Boolean(v));
  return indices.length > 0 ? Array.from(new Set(indices)).join(',') : '0,1,2,3,4,5,6';
}

export function decodeDaysCsv(daysCsv: string, targetLang: AppLang): string[] {
  const parts = daysCsv.split(',').map(s => s.trim()).filter(Boolean);
  const unique = Array.from(new Set(parts)).sort();
  if (unique.join(',') === '0,1,2,3,4,5,6' || parts.length === 0) {
    return [targetLang === 'en' ? 'Daily' : '매일'];
  }
  const table = targetLang === 'en' ? INDEX_TO_DAY_EN : INDEX_TO_DAY_KO;
  return unique.map(idx => table[Number(idx)]).filter(Boolean);
}

export function mapCmdToRuleMode(cmd: string): ScheduleRuleItem['mode'] {
  const c = (cmd || '').toLowerCase();
  if (c === 'reboot' || c === 'restart') return 'restart';
  if (c === 'sleep' || c === 'hibernate') return 'sleep';
  if (c === 'screenoff') return 'screenoff';
  if (c === 'logout') return 'logout';
  if (c === 'alarm') return 'alarm';
  return 'shutdown';
}

export function serializeRulesForCpp(items: ScheduleRuleItem[]) {
  return items.map(r => ({
    id: r.id,
    name: r.name,
    rule_name: r.name,
    cmd: r.mode === 'restart' ? 'reboot' : r.mode,
    time: r.time,
    days_csv: encodeDaysCsv(r.days),
    enabled: r.enabled,
    force_close: r.forceClose,
  }));
}

export function normalizePairingPayload(raw: Record<string, unknown> | null | undefined): PairingState | null {
  if (!raw) return null;
  const pendingRaw = (raw.pending_request || raw.pendingRequest) as Record<string, unknown> | undefined;
  const reqId = String(pendingRaw?.req_id || pendingRaw?.reqId || '');
  const sasCode = String(pendingRaw?.sas_code || pendingRaw?.sasCode || '');
  return {
    paired: Boolean(raw.paired),
    samePcLinked: Boolean(raw.same_pc_linked ?? raw.samePcLinked),
    sessionConnected: Boolean(raw.session_connected ?? raw.sessionConnected),
    schedulerIp: String(raw.scheduler_ip || raw.schedulerIp || ''),
    schedulerHostname: String(raw.scheduler_hostname || raw.schedulerHostname || ''),
    schedulerHwid: String(raw.scheduler_hwid || raw.schedulerHwid || ''),
    pendingRequest:
      pendingRaw && (pendingRaw.active || reqId)
        ? {
            active: Boolean(pendingRaw.active ?? Boolean(reqId)),
            reqId,
            schedulerIp: String(pendingRaw.scheduler_ip || pendingRaw.schedulerIp || ''),
            schedulerHostname: String(pendingRaw.scheduler_hostname || pendingRaw.schedulerHostname || ''),
            schedulerHwid: String(pendingRaw.scheduler_hwid || pendingRaw.schedulerHwid || ''),
            sasCode,
            expiresUtc: Number(pendingRaw.expires_utc ?? pendingRaw.expiresUtc ?? 0),
          }
        : null,
  };
}

export function buildDefaultDesktopLogs(targetLang: AppLang): string[] {
  return targetLang === 'en'
    ? [`[${new Date().toLocaleTimeString('en-US')}] [System] PowerController v${APP_VERSION} ready.`]
    : [`[${new Date().toLocaleTimeString('ko-KR')}] [시스템] PowerController v${APP_VERSION} 준비 완료.`];
}

export function formatDigitalTime(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
