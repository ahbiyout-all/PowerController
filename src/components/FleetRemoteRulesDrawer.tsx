import React from 'react';
import { Calendar, Trash2, X } from 'lucide-react';
import type { RemoteScheduleRule } from '../types';

export interface FleetRemoteRulesDrawerProps {
  L: (ko: string, en: string) => string;
  cardSurface: string;
  subtleBtn: string;
  subText: string;
  inputSurface: string;
  dividerBorder: string;
  rulesTargetIp: string;
  rulesLoading: boolean;
  remoteRules: RemoteScheduleRule[];
  newRuleName: string;
  newRuleTime: string;
  newRuleCmd: string;
  newRuleDays: string;
  onReload: () => void;
  onSyncRules: () => void;
  onClose: () => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onChangeNewRuleName: (val: string) => void;
  onChangeNewRuleTime: (val: string) => void;
  onChangeNewRuleCmd: (val: string) => void;
  onChangeNewRuleDays: (val: string) => void;
  onAddRule: () => void;
}

export const FleetRemoteRulesDrawer: React.FC<FleetRemoteRulesDrawerProps> = ({
  L,
  cardSurface,
  subtleBtn,
  subText,
  inputSurface,
  dividerBorder,
  rulesTargetIp,
  rulesLoading,
  remoteRules,
  newRuleName,
  newRuleTime,
  newRuleCmd,
  newRuleDays,
  onReload,
  onSyncRules,
  onClose,
  onToggleRule,
  onDeleteRule,
  onChangeNewRuleName,
  onChangeNewRuleTime,
  onChangeNewRuleCmd,
  onChangeNewRuleDays,
  onAddRule,
}) => (
  <div
    role="region"
    aria-label={L('원격 스케줄 규칙', 'Remote Schedule Rules')}
    onKeyDown={e => { if (e.key === 'Escape') onClose(); }}
    className={`border rounded p-2.5 space-y-2 ${cardSurface}`}
  >
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="font-bold text-[11.5px] flex items-center gap-1.5">
        <Calendar className="w-3.5 h-3.5 text-blue-500" />
        <span>
          {L(`클라이언트 스케줄 규칙 원격 조회 및 동기화 (${rulesTargetIp})`, `Remote Schedule Rules (${rulesTargetIp})`)}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onReload}
          disabled={rulesLoading || !rulesTargetIp}
          className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
        >
          {rulesLoading ? L('조회 중...', 'Loading...') : L('새로고침', 'Reload')}
        </button>
        <button
          type="button"
          onClick={onSyncRules}
          disabled={!rulesTargetIp}
          className="px-2.5 py-0.5 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10.5px] font-bold cursor-pointer"
        >
          {L('규칙 동기화 반영', 'Sync Rules')}
        </button>
        <button
          type="button"
          onClick={onClose}
          title={L('닫기', 'Close')}
          aria-label={L('원격 스케줄 규칙 패널 닫기', 'Close remote schedule rules panel')}
          className={`p-0.5 rounded border cursor-pointer ${subtleBtn}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {remoteRules.length === 0 ? (
      <div className={`text-[11px] py-1.5 ${subText}`}>
        {rulesLoading
          ? L('대상 PC의 예약 규칙을 불러오는 중입니다...', 'Fetching remote schedule rules...')
          : L('등록된 원격 규칙이 없거나 조회 응답이 비어 있습니다. 아래에서 새 규칙을 추가 후 동기화할 수 있습니다.', 'No rules reported. Add a rule below and sync.')}
      </div>
    ) : (
      <div className={`divide-y border rounded ${dividerBorder}`}>
        {remoteRules.map(rule => (
          <div key={rule.id} className="p-1.5 px-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={() => onToggleRule(rule.id)}
                aria-label={L(`${rule.ruleName} 규칙 활성화`, `Enable rule ${rule.ruleName}`)}
                className="rounded cursor-pointer"
              />
              <span className="font-mono tabular-nums font-bold">{rule.scheduleTime}</span>
              <span className="font-semibold truncate">{rule.ruleName}</span>
              <span className={`font-mono text-[10px] ${subText}`}>
                {rule.cmd} · {rule.daysCsv}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onDeleteRule(rule.id)}
              title={L('규칙 삭제', 'Delete rule')}
              aria-label={L(`${rule.ruleName} 규칙 삭제`, `Delete rule ${rule.ruleName}`)}
              className="p-1 text-red-500 hover:opacity-80 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    )}

    <div className="grid grid-cols-1 sm:grid-cols-6 gap-1.5 pt-1">
      <input
        type="text"
        value={newRuleName}
        onChange={e => onChangeNewRuleName(e.target.value)}
        placeholder={L('새 규칙 이름', 'New rule name')}
        aria-label={L('새 규칙 이름', 'New rule name')}
        className={`sm:col-span-2 border rounded px-2 py-1 text-[11px] ${inputSurface}`}
      />
      <input
        type="time"
        value={newRuleTime}
        onChange={e => onChangeNewRuleTime(e.target.value)}
        aria-label={L('실행 시각', 'Rule time')}
        className={`border rounded px-2 py-1 text-[11px] font-mono tabular-nums ${inputSurface}`}
      />
      <select
        value={newRuleCmd}
        onChange={e => onChangeNewRuleCmd(e.target.value)}
        aria-label={L('실행 동작', 'Rule action')}
        className={`border rounded px-2 py-1 text-[11px] ${inputSurface}`}
      >
        <option value="shutdown">{L('종료', 'Shutdown')}</option>
        <option value="reboot">{L('재시작', 'Reboot')}</option>
        <option value="sleep">{L('절전', 'Sleep')}</option>
        <option value="screenoff">{L('화면끔', 'Screen Off')}</option>
        <option value="alarm">{L('알람', 'Alarm')}</option>
      </select>
      <select
        value={newRuleDays}
        onChange={e => onChangeNewRuleDays(e.target.value)}
        aria-label={L('반복 요일', 'Repeat days')}
        className={`border rounded px-2 py-1 text-[11px] ${inputSurface}`}
      >
        <option value="1,2,3,4,5">{L('평일 (월~금)', 'Weekdays')}</option>
        <option value="0,1,2,3,4,5,6">{L('매일', 'Daily')}</option>
        <option value="0,6">{L('주말 (토·일)', 'Weekends')}</option>
      </select>
      <button
        type="button"
        onClick={onAddRule}
        className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[11px] cursor-pointer"
      >
        {L('+ 규칙 추가', '+ Add Rule')}
      </button>
    </div>
  </div>
);
