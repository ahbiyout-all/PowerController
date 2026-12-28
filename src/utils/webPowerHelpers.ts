import { ExplorerFolder, PowerMode } from '../types';
import { invokeCppHostRpc, isCppWebView2Runtime } from './cppWebViewBridge';
import { AppLang } from './i18n';

export function formatWebTimeStr(totalSecs: number): string {
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function formatWebDurationLabel(totalSecs: number, lang: AppLang): string {
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  const elements: string[] = [];
  if (lang === 'en') {
    if (h > 0) elements.push(`${h}h`);
    if (m > 0) elements.push(`${m}m`);
    if (s > 0 || elements.length === 0) elements.push(`${s}s`);
  } else {
    if (h > 0) elements.push(`${h}시간`);
    if (m > 0) elements.push(`${m}분`);
    if (s > 0 || elements.length === 0) elements.push(`${s}초`);
  }
  return elements.join(' ');
}

export function getPowerModeLabel(mode: PowerMode, lang: AppLang): string {
  if (lang === 'en') {
    switch (mode) {
      case 'shutdown':
        return 'System Shutdown';
      case 'restart':
        return 'System Restart';
      case 'sleep':
        return 'Enter Sleep Mode';
      case 'screenoff':
        return 'Turn Off Monitor';
      case 'logout':
        return 'Account Log Out';
      case 'alarm':
        return 'Trigger Sound Alarm';
    }
  }
  switch (mode) {
    case 'shutdown':
      return '시스템 종료';
    case 'restart':
      return '시스템 재시작';
    case 'sleep':
      return '절전 대기 진입';
    case 'screenoff':
      return '모니터 화면 끄기';
    case 'logout':
      return '계정 로그아웃';
    case 'alarm':
      return '예약 사운드 알람';
  }
}

export function getExplorerFolderLabel(folder: ExplorerFolder, lang: AppLang): string {
  if (lang === 'en') {
    switch (folder) {
      case 'timer':
        return 'Time_Controller.exe';
      case 'scheduler':
        return 'Task_Scheduler.msc';
      case 'network':
        return 'Network_Lab_50.exe';
      case 'packager':
        return 'Single_File_Packager.lnk';
      case 'command':
        return 'Terminal_CLI_Command.cmd';
      case 'favorites':
        return 'Favorites_Folder';
      case 'logs':
        return 'notepad_logs.txt';
    }
  }
  switch (folder) {
    case 'timer':
      return '시간_제어기.exe';
    case 'scheduler':
      return '작업_스케줄러.msc';
    case 'network':
      return '원격_50대_관제.exe';
    case 'packager':
      return '단일_파일_패키저.lnk';
    case 'command':
      return '터미널_CLI_명령.cmd';
    case 'favorites':
      return '즐겨찾기_폴더';
    case 'logs':
      return 'notepad_logs.txt';
  }
}

export function getFontDisplayLabel(fontKey: string, lang: AppLang): string {
  const labels: Record<string, { en: string; ko: string }> = {
    'font-sans': { en: 'Inter (Sans)', ko: 'Inter (산세리프)' },
    'font-display': { en: 'Space Grotesk', ko: 'Space Grotesk (디스플레이)' },
    'font-mono': { en: 'JetBrains Mono', ko: 'JetBrains Mono (고정폭)' },
    'font-serif': { en: 'Myeongjo (Serif)', ko: '나눔명조 (세리프)' },
    'font-segoe': { en: 'Segoe UI (Windows)', ko: 'Segoe UI (윈도우 기본)' },
    'font-malgun': { en: 'Malgun Gothic (Windows)', ko: '맑은 고딕 (윈도우 기본)' },
    'font-dotum': { en: 'Dotum (Windows)', ko: '돋움 (윈도우 기본)' },
    'font-gulim': { en: 'Gulim (Windows)', ko: '굴림 (윈도우 기본)' },
    'font-batang': { en: 'Batang (Windows)', ko: '바탕 (윈도우 기본)' },
    'font-gungsuh': { en: 'Gungsuh (Windows)', ko: '궁서 (윈도우 기본)' },
    'font-consolas': { en: 'Consolas (Windows Mono)', ko: 'Consolas (윈도우 코딩용)' },
    'font-arial': { en: 'Arial', ko: 'Arial (영문 표준)' },
    'font-tahoma': { en: 'Tahoma', ko: 'Tahoma (윈도우)' },
    'font-calibri': { en: 'Calibri', ko: 'Calibri (윈도우)' },
  };
  const entry = labels[fontKey];
  return entry ? (lang === 'en' ? entry.en : entry.ko) : fontKey;
}

export async function collectStartupTodayTasks(): Promise<any[]> {
  const today = new Date();
  const todayDayOfWeek = today.getDay();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const todayDateStr = `${yyyy}-${mm}-${dd}`;
  const dayNamesKo = ['일', '월', '화', '수', '목', '금', '토'];
  const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todays: any[] = [];

  const isWeekday = todayDayOfWeek >= 1 && todayDayOfWeek <= 5;
  const isWeekend = todayDayOfWeek === 0 || todayDayOfWeek === 6;

  try {
    const stored = localStorage.getItem('system_power_scheduler_rules_v2');
    if (stored) {
      const parsedRules = JSON.parse(stored);
      if (Array.isArray(parsedRules)) {
        parsedRules.forEach((r: any) => {
          if (!r || !r.isActive) return;
          if (
            r.type === 'daily' ||
            (r.type === 'weekly' && Array.isArray(r.days) && r.days.includes(todayDayOfWeek)) ||
            (r.type === 'once' && r.date === todayDateStr) ||
            r.type === 'interval'
          ) {
            todays.push(r);
          }
        });
      }
    }
  } catch {
    // Ignore malformed web scheduler rules JSON
  }

  if (isCppWebView2Runtime()) {
    try {
      const resp = await invokeCppHostRpc<{ ok: boolean; rules?: Array<Record<string, unknown>> }>('get_rules');
      if (resp?.ok && Array.isArray(resp.rules)) {
        resp.rules.forEach(r => {
          if (r.enabled === false) return;
          const daysCsv = String(r.days_csv || '0,1,2,3,4,5,6')
            .split(',')
            .map(s => s.trim());
          if (daysCsv.includes(String(todayDayOfWeek))) {
            todays.push({
              id: String(r.id || ''),
              label: String(r.name || r.rule_name || 'Scheduled Rule'),
              type: 'daily',
              mode: r.cmd === 'reboot' ? 'restart' : String(r.cmd || 'shutdown'),
              time: String(r.time || '18:00'),
              isActive: true,
            });
          }
        });
      }
    } catch {
      // Ignore native bridge query failure
    }
  } else if (todays.length === 0) {
    try {
      const desktopStored = localStorage.getItem('power_desktop_schedule_rules');
      if (desktopStored) {
        const parsed = JSON.parse(desktopStored);
        if (Array.isArray(parsed)) {
          parsed.forEach((r: any) => {
            if (!r || !r.enabled) return;
            const days: string[] = Array.isArray(r.days) ? r.days : [];
            if (
              days.includes('매일') ||
              days.includes('Daily') ||
              days.includes(dayNamesKo[todayDayOfWeek]) ||
              days.includes(dayNamesEn[todayDayOfWeek]) ||
              (isWeekday && (days.includes('평일') || days.includes('Weekdays'))) ||
              (isWeekend && (days.includes('주말') || days.includes('Weekends')))
            ) {
              todays.push({
                id: r.id,
                label: r.name,
                type: 'daily',
                mode: r.mode,
                time: r.time,
                isActive: true,
              });
            }
          });
        }
      }
    } catch {
      // Ignore malformed desktop scheduler rules JSON
    }
  }

  return todays;
}
