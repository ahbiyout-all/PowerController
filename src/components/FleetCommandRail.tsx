import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckSquare,
  Copy,
  FileSpreadsheet,
  Megaphone,
  Monitor,
  Moon,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Send,
  Square,
  Stethoscope,
  Terminal,
  Zap,
} from 'lucide-react';
import { LabDevice, LabScheduleProfile } from '../types';
import { AppLang } from '../utils/i18n';
import { LAB_SCHEDULE_PROFILES } from '../utils/fleetRosterUtils';
import { isDestructivePowerAction } from '../utils/uxHelpers';
import type { FleetBatchActionOpts } from './FleetHostMatrix';

export interface FleetCommandRailProps {
  lang: AppLang;
  isLight: boolean;
  panelSurface: string;
  cardSurface: string;
  inputSurface: string;
  dividerBorder: string;
  subText: string;
  subtleBtn: string;
  filteredDevices: LabDevice[];
  selectedIps: string[];
  failedIps: string[];
  batchRunning: boolean;
  wolStepMs: number;
  selectedProfileId: string;
  activeProfile: LabScheduleProfile;
  consoleLogs: string[];
  onSetSelectedIps: (ips: string[]) => void;
  onPlaySound?: (kind: 'buttonClick' | 'actionSuccess' | 'timerAlarm') => void;
  onWolStepMsChange: (ms: number) => void;
  onRunBatch: (label: string, targetList: string[], opts: FleetBatchActionOpts) => void;
  onRunStaggeredWol: () => void;
  onRemoteTimerControl: (action: 'pause' | 'resume' | 'cancel') => void;
  onOpenRemoteRules: (ip: string) => void;
  onSelectedProfileIdChange: (profileId: string) => void;
  onClearConsoleLogs: () => void;
  onDiagnoseWol?: () => void;
  onVerifyState?: (expected: 'online' | 'offline') => void;
}

export const FleetCommandRail: React.FC<FleetCommandRailProps> = ({
  lang,
  isLight,
  panelSurface,
  cardSurface,
  inputSurface,
  dividerBorder,
  subText,
  subtleBtn,
  filteredDevices,
  selectedIps,
  failedIps,
  batchRunning,
  wolStepMs,
  selectedProfileId,
  activeProfile,
  consoleLogs,
  onSetSelectedIps,
  onPlaySound,
  onWolStepMsChange,
  onRunBatch,
  onRunStaggeredWol,
  onRemoteTimerControl,
  onOpenRemoteRules,
  onSelectedProfileIdChange,
  onClearConsoleLogs,
  onDiagnoseWol,
  onVerifyState,
}) => {
  const isEn = lang === 'en';
  const L = (ko: string, en: string) => (isEn ? en : ko);

  const [armedBatchAction, setArmedBatchAction] = useState<{
    label: string;
    cmd: 'shutdown' | 'reboot' | 'sleep';
  } | null>(null);
  const [announceText, setAnnounceText] = useState('');
  const [copiedLogs, setCopiedLogs] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!armedBatchAction) return;
    const t = setTimeout(() => setArmedBatchAction(null), 5000);
    return () => clearTimeout(t);
  }, [armedBatchAction]);

  useEffect(() => {
    if (selectedIps.length === 0) setArmedBatchAction(null);
  }, [selectedIps.length]);

  const noSelection = selectedIps.length === 0;

  const triggerPowerAction = (label: string, cmd: 'shutdown' | 'reboot' | 'sleep' | 'screenoff' | 'alarm') => {
    if (noSelection || batchRunning) return;
    if (isDestructivePowerAction(cmd) && (cmd === 'shutdown' || cmd === 'reboot' || cmd === 'sleep')) {
      if (armedBatchAction?.cmd !== cmd) {
        setArmedBatchAction({ label, cmd });
        return;
      }
      setArmedBatchAction(null);
    }
    onRunBatch(label, selectedIps, { kind: 'power', cmd });
  };

  const handleCopyLogs = async () => {
    if (consoleLogs.length === 0) return;
    try {
      await navigator.clipboard?.writeText(consoleLogs.join('\n'));
      setCopiedLogs(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedLogs(false);
      }, 1600);
    } catch {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setCopiedLogs(false);
    }
  };

  return (
    <div className="lg:col-span-4 lg:sticky lg:top-3 space-y-2.5 min-w-0">
      {/* Card 1: Target Selection & Poll/WOL */}
      <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
        <div className="flex items-center justify-between font-bold">
          <span>{L('대상 선택 및 기상 (WOL)', 'Target Selection & Wake')}</span>
          <span className={`font-mono tabular-nums text-[11px] ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
            {L(`${selectedIps.length}대 선택`, `${selectedIps.length} armed`)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onSetSelectedIps(filteredDevices.map(d => d.ip));
              onPlaySound?.('buttonClick');
            }}
            className={`px-2 py-1 border rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
          >
            <CheckSquare className="w-3 h-3 text-blue-500" />
            <span>{L('표시 전체', 'All Visible')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSetSelectedIps([]);
              onPlaySound?.('buttonClick');
            }}
            className={`px-2 py-1 border rounded text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
          >
            <Square className="w-3 h-3" />
            <span>{L('해제', 'Clear')}</span>
          </button>
          <button
            type="button"
            onClick={() => onSetSelectedIps(filteredDevices.filter(d => d.status === 'online').map(d => d.ip))}
            className={`px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
              isLight
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                : 'bg-emerald-600/20 border-emerald-500/40 text-emerald-400 hover:bg-emerald-600/30'
            }`}
          >
            {L('온라인만', 'Online Only')}
          </button>
          <button
            type="button"
            onClick={() => onSetSelectedIps(filteredDevices.filter(d => d.status === 'offline').map(d => d.ip))}
            className={`px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
              isLight
                ? 'bg-indigo-50 border-indigo-300 text-indigo-700 hover:bg-indigo-100'
                : 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300 hover:bg-indigo-600/30'
            }`}
          >
            {L('오프라인 (WOL)', 'Offline (WOL)')}
          </button>
          {failedIps.length > 0 && (
            <button
              type="button"
              onClick={() => onSetSelectedIps(failedIps)}
              className={`px-2 py-1 rounded border text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                isLight
                  ? 'bg-red-50 border-red-300 text-red-700'
                  : 'bg-red-600/20 border-red-500/40 text-red-400'
              }`}
            >
              {L(`실패만 (${failedIps.length})`, `Failed (${failedIps.length})`)}
            </button>
          )}
        </div>

        <div className={`flex flex-wrap items-center gap-1.5 pt-2 border-t ${dividerBorder}`}>
          <button
            type="button"
            disabled={batchRunning}
            onClick={() => onRunBatch('Poll Status', filteredDevices.map(d => d.ip), { kind: 'poll' })}
            className="flex-1 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3 h-3 ${batchRunning ? 'animate-spin' : ''}`} />
            <span>{L('상태 일괄 폴링', 'Poll All')}</span>
          </button>

          <select
            value={wolStepMs}
            onChange={e => onWolStepMsChange(Number(e.target.value))}
            className={`border rounded px-1.5 py-1.5 text-[10.5px] font-mono tabular-nums cursor-pointer ${inputSurface}`}
            title={L('순차 WOL 간격(돌입전류 방지)', 'Staggered WOL step delay')}
          >
            <option value={100}>100ms</option>
            <option value={250}>250ms</option>
            <option value={500}>500ms</option>
            <option value={1000}>1000ms</option>
          </select>

          <button
            type="button"
            disabled={batchRunning}
            onClick={onRunStaggeredWol}
            className="flex-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3 h-3" />
            <span>{L('순차 WOL 기상', 'Staggered WOL')}</span>
          </button>
        </div>

        {(onDiagnoseWol || onVerifyState) && (
          <div className={`flex flex-wrap items-center gap-1.5 pt-1.5 border-t ${dividerBorder}`}>
            {onDiagnoseWol && (
              <button
                type="button"
                onClick={onDiagnoseWol}
                className={`flex-1 px-2 py-1 border rounded font-semibold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              >
                <Stethoscope className="w-3 h-3 text-teal-500" />
                <span>{L('WOL 사전 진단', 'WOL Check')}</span>
              </button>
            )}
            {onVerifyState && (
              <button
                type="button"
                disabled={batchRunning || noSelection}
                onClick={() => onVerifyState('online')}
                className={`px-2 py-1 border rounded font-semibold text-[10.5px] cursor-pointer disabled:opacity-45 whitespace-nowrap ${subtleBtn}`}
              >
                {L('온라인 확인', 'Verify ON')}
              </button>
            )}
            {onVerifyState && (
              <button
                type="button"
                disabled={batchRunning || noSelection}
                onClick={() => onVerifyState('offline')}
                className={`px-2 py-1 border rounded font-semibold text-[10.5px] cursor-pointer disabled:opacity-45 whitespace-nowrap ${subtleBtn}`}
              >
                {L('종료 확인', 'Verify OFF')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Card 2: Immediate Remote Power Actions */}
      <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
        <div className="flex items-center justify-between font-bold">
          <span>
            {L(`즉시 병렬 전원 제어 (${selectedIps.length}대)`, `Immediate Parallel Actions (${selectedIps.length})`)}
          </span>
          <span className={`font-mono text-[10px] font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
            TCP 9988
          </span>
        </div>
        {noSelection && (
          <div className={`text-[10.5px] px-2 py-1.5 rounded border ${cardSurface} ${subText}`}>
            {L(
              '선택된 PC가 없습니다. 위 목록에서 대상 PC를 선택하거나 [표시 전체] / [온라인만]을 클릭하세요.',
              'No PCs selected. Pick hosts from the matrix or click All Visible / Online Only.'
            )}
          </div>
        )}
        {armedBatchAction && selectedIps.length > 0 && (
          <div
            className={`text-[10.5px] px-2.5 py-2 rounded border flex items-center justify-between gap-2 ${
              isLight
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
            }`}
          >
            <span className="flex items-center gap-1.5 font-bold min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              <span className="truncate">
                {L(
                  `${selectedIps.length}대에 [${armedBatchAction.label}] 실행 확인`,
                  `Confirm ${armedBatchAction.label} on ${selectedIps.length} PC${selectedIps.length === 1 ? '' : 's'}?`
                )}
              </span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => triggerPowerAction(armedBatchAction.label, armedBatchAction.cmd)}
                className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white font-bold cursor-pointer"
              >
                {L('실행', 'Run')}
              </button>
              <button
                type="button"
                onClick={() => setArmedBatchAction(null)}
                className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${subtleBtn}`}
              >
                {L('취소', 'Cancel')}
              </button>
            </div>
          </div>
        )}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={batchRunning || noSelection}
            onClick={() => triggerPowerAction(L('즉시 종료', 'Shutdown'), 'shutdown')}
            className={`py-1.5 px-2 bg-red-600 hover:bg-red-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              armedBatchAction?.cmd === 'shutdown' ? 'ring-2 ring-amber-400' : ''
            }`}
          >
            <Power className="w-3 h-3 shrink-0" />
            <span>{L('종료', 'Shutdown')}</span>
          </button>
          <button
            type="button"
            disabled={batchRunning || noSelection}
            onClick={() => triggerPowerAction(L('즉시 재시작', 'Reboot'), 'reboot')}
            className={`py-1.5 px-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              armedBatchAction?.cmd === 'reboot' ? 'ring-2 ring-amber-300' : ''
            }`}
          >
            <RotateCw className="w-3 h-3 shrink-0" />
            <span>{L('재시작', 'Reboot')}</span>
          </button>
          <button
            type="button"
            disabled={batchRunning || noSelection}
            onClick={() => triggerPowerAction(L('절전', 'Sleep'), 'sleep')}
            className={`py-1.5 px-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              armedBatchAction?.cmd === 'sleep' ? 'ring-2 ring-amber-400' : ''
            }`}
          >
            <Moon className="w-3 h-3 shrink-0" />
            <span>{L('절전', 'Sleep')}</span>
          </button>
          <button
            type="button"
            disabled={batchRunning || noSelection}
            onClick={() => triggerPowerAction(L('화면끔', 'ScreenOff'), 'screenoff')}
            className="py-1.5 px-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Monitor className="w-3 h-3 shrink-0" />
            <span>{L('화면끔', 'Screen')}</span>
          </button>
          <button
            type="button"
            disabled={batchRunning || noSelection}
            onClick={() => triggerPowerAction(L('비상 알람', 'Alarm'), 'alarm')}
            className="col-span-2 py-1.5 px-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Bell className="w-3 h-3 shrink-0" />
            <span>{L('비상 알람 송출', 'Send Alarm')}</span>
          </button>
        </div>
        {/* Real-Time Timer Remote Control Row */}
        <div className={`grid grid-cols-3 gap-1.5 pt-1.5 border-t ${dividerBorder}`}>
          <button
            type="button"
            disabled={selectedIps.length === 0}
            onClick={() => onRemoteTimerControl('pause')}
            className={`py-1 px-2 border rounded font-semibold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
          >
            <Pause className="w-3 h-3 text-amber-500 shrink-0" />
            <span>{L('타이머 정지', 'Pause Timer')}</span>
          </button>
          <button
            type="button"
            disabled={selectedIps.length === 0}
            onClick={() => onRemoteTimerControl('resume')}
            className={`py-1 px-2 border rounded font-semibold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
          >
            <Play className="w-3 h-3 text-emerald-500 shrink-0" />
            <span>{L('타이머 재개', 'Resume Timer')}</span>
          </button>
          <button
            type="button"
            disabled={selectedIps.length === 0}
            onClick={() => onRemoteTimerControl('cancel')}
            className={`py-1 px-2 border rounded font-semibold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
          >
            <Square className="w-3 h-3 text-red-500 shrink-0" />
            <span>{L('타이머 취소', 'Cancel Timer')}</span>
          </button>
        </div>

        {/* Broadcast Notice Message Row */}
        <div className={`flex items-center gap-1.5 pt-1.5 border-t ${dividerBorder}`}>
          <input
            type="text"
            value={announceText}
            onChange={e => setAnnounceText(e.target.value)}
            maxLength={160}
            placeholder={L('안내 공지 (예: 5분 뒤 종료)', 'Notice (e.g. Shutdown in 5m)')}
            className={`flex-1 min-w-0 border rounded px-2 py-1 text-[10.5px] ${inputSurface}`}
          />
          <button
            type="button"
            disabled={batchRunning || noSelection || !announceText.trim()}
            onClick={() => {
              const msg = announceText.trim();
              if (!msg) return;
              onRunBatch(L('공지 전송', 'Notice'), selectedIps, {
                kind: 'announce',
                cmd: 'announce',
                message: msg,
                durationSec: 30,
              });
              setAnnounceText('');
            }}
            className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded font-bold text-[10.5px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Megaphone className="w-3 h-3" />
            <span>{L('공지', 'Send')}</span>
          </button>
        </div>
      </div>

      {/* Card 3: Class-Period / Schedule Profile Bundle Push */}
      <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
        <div className="flex items-center justify-between font-bold gap-2">
          <span className="flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-teal-500" />
            <span>{L('일과별 스케줄 프로필 배포', 'Schedule Profile Push')}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {selectedIps.length >= 1 && (
              <button
                type="button"
                onClick={() => onOpenRemoteRules(selectedIps[0])}
                className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${subtleBtn}`}
              >
                {L('규칙 조회/편집', 'Inspect Rules')}
              </button>
            )}
            <span className={`text-[10px] font-mono tabular-nums ${subText}`}>{activeProfile.rulesCount} rules</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            value={selectedProfileId}
            onChange={e => onSelectedProfileIdChange(e.target.value)}
            className={`flex-1 min-w-0 border rounded px-2 py-1.5 text-[11px] font-semibold cursor-pointer ${inputSurface}`}
          >
            {LAB_SCHEDULE_PROFILES.map(p => (
              <option key={p.id} value={p.id}>
                {isEn ? p.nameEn : p.nameKo}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={batchRunning || noSelection}
            onClick={() => {
              const daysCsv = activeProfile.id === 'weekend-maint' ? '0' : '1,2,3,4,5';
              onRunBatch(
                isEn ? `Profile (${activeProfile.rulesCount}R)` : `프로필 (${activeProfile.rulesCount}종)`,
                selectedIps,
                {
                  kind: 'profile',
                  cmd: activeProfile.summaryRules[0]?.mode || 'shutdown',
                  rulesAdded: activeProfile.rulesCount,
                  profileRules: activeProfile.summaryRules.map(r => ({
                    name: isEn ? r.labelEn : r.labelKo,
                    cmd: r.mode,
                    time: r.time,
                    days_csv: daysCsv,
                  })),
                }
              );
            }}
            className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3 h-3" />
            <span>{L('일괄 배포', 'Deploy')}</span>
          </button>
        </div>
        <div className={`text-[10.5px] leading-snug ${subText}`}>
          {activeProfile.summaryRules.map(r => `${r.time} ${isEn ? r.labelEn : r.labelKo}`).join(' · ')}
        </div>
      </div>

      {/* Card 4: Live Remote Execution Console */}
      <div className={`border rounded-lg p-2.5 font-mono tabular-nums text-[10px] space-y-1.5 ${cardSurface}`}>
        <div
          className={`font-sans font-bold text-[11px] flex items-center justify-between pb-1.5 border-b ${dividerBorder} ${subText}`}
        >
          <span className="flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-emerald-500" />
            <span>{L('TCP 9988 ACK 실시간 콘솔', 'TCP 9988 ACK Console')}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={consoleLogs.length === 0}
              onClick={handleCopyLogs}
              className="hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1"
            >
              {copiedLogs ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedLogs ? L('복사됨', 'Copied') : L('복사', 'Copy')}</span>
            </button>
            <button type="button" onClick={onClearConsoleLogs} className="hover:underline cursor-pointer">
              {L('비우기', 'Clear')}
            </button>
          </div>
        </div>
        <div className="max-h-36 overflow-y-auto space-y-1 [scrollbar-width:thin]">
          {consoleLogs.length === 0 ? (
            <div className={subText}>{L('--- 콘솔 로그 없음 ---', '--- Console empty ---')}</div>
          ) : (
            consoleLogs.map((l, idx) => (
              <div key={idx} className={`truncate ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                {l}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
