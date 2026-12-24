import React from 'react';
import { HardDrive, Maximize2, Minimize2, ShieldCheck, X } from 'lucide-react';
import { APP_VERSION, LabDevice } from '../types';
import { isCppWebView2Runtime, postCppHostRpc } from '../utils/cppWebViewBridge';

export interface DesktopSharedScheduleRuleItem {
  id: string;
  name: string;
  mode: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';
  time: string;
  days: string[];
  enabled: boolean;
  forceClose: boolean;
}

export interface DesktopSharedScheduleWindowProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  isWindowMaximized: boolean;
  setIsWindowMaximized: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
  showToast: string | null;
  rules: DesktopSharedScheduleRuleItem[];
  setRules: React.Dispatch<React.SetStateAction<DesktopSharedScheduleRuleItem[]>>;
  persistScheduleRules: (nextRules: DesktopSharedScheduleRuleItem[]) => void;
  setLogs: React.Dispatch<React.SetStateAction<string[]>>;
  setLabDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  playSoundEffect: (trigger: 'buttonClick' | 'actionSuccess') => void;
  showInAppToast: (msg: string) => void;
  windowBg: string;
  titleBarBg: string;
  panelBg: string;
  cardBg: string;
  primaryText: string;
  secondaryText: string;
  subtleBtnBg: string;
}

/**
 * Window 3: ApplySharedSchedules.exe — One-click standard offline schedule injector.
 */
export const DesktopSharedScheduleWindow: React.FC<DesktopSharedScheduleWindowProps> = ({
  isLight,
  isEn,
  L,
  isWindowMaximized,
  setIsWindowMaximized,
  onClose,
  showToast,
  rules,
  setRules,
  persistScheduleRules,
  setLogs,
  setLabDevices,
  playSoundEffect,
  showInAppToast,
  windowBg,
  titleBarBg,
  panelBg,
  cardBg,
  primaryText,
  secondaryText,
  subtleBtnBg,
}) => {
  return (
    <div
      className={`w-full max-w-[540px] rounded-lg overflow-hidden flex flex-col border font-sans ${windowBg} ${
        isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
      }`}
    >
      <div className={`border-b px-4 py-2 flex items-center justify-between text-xs select-none ${titleBarBg}`}>
        <div className={`flex items-center gap-2 font-bold ${primaryText}`}>
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <span>ApplySharedSchedules v{APP_VERSION} · {L('스케줄 원클릭 주입기', 'One-Click Schedule Injector')}</span>
        </div>
        <div className={`flex items-center gap-1 ${secondaryText}`}>
          <button
            type="button"
            onClick={() => {
              setIsWindowMaximized(prev => !prev);
              if (isCppWebView2Runtime()) postCppHostRpc('window_action', { action: 'maximize' });
            }}
            className={`p-1 rounded cursor-pointer ${subtleBtnBg}`}
            title={L('최대화', 'Maximize')}
            aria-label={isWindowMaximized ? L('창 원래 크기로 복원', 'Restore window size') : L('창 최대화', 'Maximize window')}
          >
            {isWindowMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              playSoundEffect('buttonClick');
            }}
            className="p-1 hover:bg-red-600 hover:text-white rounded cursor-pointer"
            title={L('닫기', 'Close')}
            aria-label={L('스케줄 주입기 창 닫기', 'Close schedule injector window')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showToast && (
        <div role="status" aria-live="polite" className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
          {showToast}
        </div>
      )}

      <div className="p-4 space-y-3.5 text-xs">
        <div className={`border p-3 rounded space-y-1 ${isLight ? 'bg-blue-50 border-blue-200' : 'bg-blue-950/30 border-blue-500/30'}`}>
          <div className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
            <HardDrive className="w-4 h-4" />
            <span>{L('표준 전원 스케줄 일괄 등록기', 'Standard Power Schedule Preset Injector')}</span>
          </div>
          <div className={`text-[11px] ${secondaryText}`}>
            {L(
              '아래 표준 3종 스케줄을 중복 없이 로컬 스케줄 저장소 및 실행 중인 제어 엔진에 등록·동기화합니다.',
              'Registers and syncs the 3 standard power schedules below without duplicates into your local rule store and active scheduler.'
            )}
          </div>
        </div>

        {/* Preset Schedule Preview */}
        <div className={`border p-3 rounded space-y-2 ${panelBg}`}>
          <div className={`font-bold ${primaryText}`}>{L('주입 대상 스케줄 규칙 (미리보기)', 'Standard Schedule Rules Preview')}</div>
          <div className={`border p-2.5 rounded text-[11px] font-mono tabular-nums space-y-1 ${cardBg} ${primaryText}`}>
            <div>{L('1. 정시 퇴근 자동 종료 (18:30 월~금)', '1. Office EOD Shutdown (18:30 Mon-Fri)')}</div>
            <div>{L('2. 야간 심야 자동 종료 (23:30 매일)', '2. Midnight Auto Shutdown (23:30 Daily)')}</div>
            <div>{L('3. 월요일 아침 정기 리부팅 (08:30 월)', '3. Weekly Monday Reboot (08:30 Mon)')}</div>
          </div>
        </div>

        {/* Target Location */}
        <div className={`border p-3 rounded space-y-1 text-[11px] ${panelBg}`}>
          <div className={`font-bold ${primaryText}`}>{L('저장 위치', 'Target Rule Storage')}</div>
          <div className={`font-mono break-all ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
            {isCppWebView2Runtime()
              ? '%LOCALAPPDATA%\\PowerController\\power_scheduler_rules.json'
              : L('브라우저 로컬 스토리지 (power_desktop_schedule_rules)', 'Browser localStorage (power_desktop_schedule_rules)')}
          </div>
        </div>

        {/* Action Button */}
        <button
          type="button"
          onClick={() => {
            const injectedRules: DesktopSharedScheduleRuleItem[] = [
              { id: 'shared-1', name: L('정시 퇴근 자동 종료 (공유)', 'Office EOD Shutdown (Shared)'), mode: 'shutdown', time: '18:30', days: isEn ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] : ['월', '화', '수', '목', '금'], enabled: true, forceClose: true },
              { id: 'shared-2', name: L('야간 심야 자동 종료 (공유)', 'Midnight Auto Shutdown (Shared)'), mode: 'shutdown', time: '23:30', days: [L('매일', 'Daily')], enabled: true, forceClose: true },
              { id: 'shared-3', name: L('월요일 아침 정기 리부팅 (공유)', 'Monday Reboot (Shared)'), mode: 'restart', time: '08:30', days: [L('월', 'Mon')], enabled: true, forceClose: true },
            ];
            const existingIds = new Set(rules.map(r => r.id));
            const fresh = injectedRules.filter(r => !existingIds.has(r.id));
            if (fresh.length === 0) {
              playSoundEffect('buttonClick');
              showInAppToast(L('표준 스케줄 3건이 이미 등록되어 있습니다.', 'All 3 standard schedule rules are already registered.'));
              return;
            }
            const merged = [...rules, ...fresh];
            setRules(merged);
            persistScheduleRules(merged);
            const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
            setLogs(prev => [
              `[${ts}] [ApplySharedSchedules] ${L(`표준 공유 스케줄 ${fresh.length}건 등록 및 동기화 완료`, `Added & synced ${fresh.length} shared schedule rule(s)`)}`,
              ...prev.slice(0, 49),
            ]);
            setLabDevices(prev => prev.map(d => (d.isSelf ? { ...d, rulesCount: merged.length, lastAck: `Rules: ${merged.length}` } : d)));
            playSoundEffect('actionSuccess');
            showInAppToast(
              L(
                `표준 스케줄 ${fresh.length}건이 등록 및 동기화되었습니다.`,
                `${fresh.length} standard schedule rule(s) registered & synced.`
              )
            );
          }}
          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded flex items-center justify-center gap-2 transition-colors text-xs cursor-pointer"
        >
          <HardDrive className="w-4 h-4" />
          <span>{L('스케줄 원클릭 즉시 주입 및 적용', 'One-Click Inject & Apply Schedules')}</span>
        </button>
      </div>
    </div>
  );
};
