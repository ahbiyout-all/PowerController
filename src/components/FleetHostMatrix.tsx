import React from 'react';
import { Clock, Pause, RotateCcw } from 'lucide-react';
import { LabDevice, ThemeType } from '../types';
import { AppLang } from '../utils/i18n';
import {
  formatLatencyBadge,
  formatTimerShort,
  getTagChipColor,
  type LocalInterfaceInfo,
} from '../utils/fleetRosterUtils';

export interface FleetBatchActionOpts {
  kind: 'power' | 'profile' | 'poll' | 'clear' | 'announce';
  cmd?: string;
  message?: string;
  durationSec?: number;
  rulesAdded?: number;
  profileRules?: { name: string; cmd: string; time: string; days_csv: string }[];
  silent?: boolean;
}

export interface FleetHostMatrixProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  panelSurface: string;
  cardSurface: string;
  dividerBorder: string;
  subText: string;
  subtleBtn: string;
  devicesCount: number;
  filteredDevices: LabDevice[];
  selectedIps: string[];
  failedIps: string[];
  viewMode: 'grid' | 'table';
  gridCols: number;
  localInterface: LocalInterfaceInfo | null;
  batchRunning: boolean;
  batchProgress: { done: number; total: number; ok: number; fail: number; label: string };
  lastBatchAction: {
    label: string;
    kind: 'power' | 'profile' | 'poll' | 'clear' | 'announce';
    cmd?: string;
    message?: string;
    durationSec?: number;
    rulesAdded?: number;
    profileRules?: { name: string; cmd: string; time: string; days_csv: string }[];
  } | null;
  onToggleSelectIp: (ip: string) => void;
  onToggleSelectAllVisible?: () => void;
  onSortColumn: (col: 'seatNo' | 'ip' | 'status' | 'rulesCount') => void;
  onOpenAddHost: () => void;
  onOpenRangeScanner: () => void;
  onRegisterSelfHost: () => void;
  onOpenRemoteRules: (ip: string) => void;
  onRetryFailed: () => void;
  onClearRoster: () => void;
}

export const FleetHostMatrix: React.FC<FleetHostMatrixProps> = ({
  lang,
  theme,
  isLight,
  panelSurface,
  cardSurface,
  dividerBorder,
  subText,
  subtleBtn,
  devicesCount,
  filteredDevices,
  selectedIps,
  failedIps,
  viewMode,
  gridCols,
  localInterface,
  batchRunning,
  batchProgress,
  lastBatchAction,
  onToggleSelectIp,
  onToggleSelectAllVisible,
  onSortColumn,
  onOpenAddHost,
  onOpenRangeScanner,
  onRegisterSelfHost,
  onOpenRemoteRules,
  onRetryFailed,
  onClearRoster,
}) => {
  const L = (ko: string, en: string) => (lang === 'en' ? en : ko);
  const allVisibleSelected =
    filteredDevices.length > 0 && filteredDevices.every((pc) => selectedIps.includes(pc.ip));

  return (
    <div className="lg:col-span-8 space-y-2.5 min-w-0">
      <div className={`border rounded-lg p-2.5 ${panelSurface}`}>
        {filteredDevices.length === 0 ? (
          <div className={`text-center py-10 space-y-2.5 text-xs ${subText}`}>
            <div className="font-semibold">
              {devicesCount === 0
                ? L(
                    '등록된 관리 대상 PC가 없습니다. 가짜 샘플 대신 실제 PC를 등록하거나 대역을 스캔하세요.',
                    'No registered target PCs yet. Add a real PC, import CSV, or scan your LAN.'
                  )
                : L('검색·필터 조건에 맞는 PC가 없습니다.', 'No PCs match the current filter.')}
            </div>
            {devicesCount === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenAddHost}
                  className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] cursor-pointer"
                >
                  {L('+ PC 직접 등록', '+ Add Target PC')}
                </button>
                <button
                  type="button"
                  onClick={onOpenRangeScanner}
                  className="px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white font-bold text-[11px] cursor-pointer"
                >
                  {L('IP 대역 실제 스캔', 'Scan IP Range')}
                </button>
                {localInterface && (
                  <button
                    type="button"
                    onClick={onRegisterSelfHost}
                    className={`px-3 py-1.5 rounded border font-semibold text-[11px] cursor-pointer ${subtleBtn}`}
                  >
                    {L(`이 PC 추가 (${localInterface.ip})`, `Register This PC (${localInterface.ip})`)}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          <div
            className="grid gap-1.5 max-h-[460px] overflow-y-auto pr-0.5 [scrollbar-width:thin]"
            style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
          >
            {filteredDevices.map(pc => {
              const isSelected = selectedIps.includes(pc.ip);
              const shortIp = `.${pc.ip.split('.').slice(-1)[0]}`;
              const tileStyle = isSelected
                ? isLight
                  ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500'
                  : 'bg-blue-950/60 border-blue-400 ring-1 ring-blue-400'
                : pc.status === 'failed'
                ? isLight
                  ? 'bg-red-50 border-red-400'
                  : 'bg-red-950/40 border-red-500/70'
                : pc.status === 'online'
                ? theme === 'beige'
                  ? 'bg-[#fdfaf4] border-emerald-600/50 hover:border-emerald-600'
                  : isLight
                  ? 'bg-white border-emerald-400/80 hover:border-emerald-500'
                  : 'bg-[#1b2130] border-emerald-500/40 hover:border-emerald-400'
                : theme === 'beige'
                ? 'bg-[#e7dcc9] border-[#c8bcaa] opacity-80'
                : isLight
                ? 'bg-slate-100 border-slate-300 opacity-80'
                : 'bg-[#11151f] border-[#23293a] opacity-75';

              const latBadge = formatLatencyBadge(pc.latencyMs, pc.status, lang, isLight);
              const hostTags = pc.tags || [];
              const visibleTags = hostTags.slice(0, 2);
              const extraTags = Math.max(0, hostTags.length - visibleTags.length);

              return (
                <button
                  key={pc.ip}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onToggleSelectIp(pc.ip)}
                  title={`${pc.seatNo} · ${pc.ip} · ${pc.hostname} · ${pc.group}${hostTags.length ? ` [${hostTags.map(t => `#${t}`).join(' ')}]` : ''} · MAC: ${pc.mac || '-'} · ${latBadge.title} · ${pc.lastError || pc.lastAck || ''}`}
                  className={`text-left border rounded p-1.5 transition-colors cursor-pointer select-none flex flex-col justify-between gap-0.5 pc-card-lift ${tileStyle}`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className="font-mono tabular-nums font-bold text-[10px] truncate">{pc.seatNo}</span>
                    <span
                      className={`font-mono text-[9px] font-bold shrink-0 inline-flex items-center gap-1 ${
                        pc.status === 'online'
                          ? isLight
                            ? 'text-emerald-700'
                            : 'text-emerald-400'
                          : pc.status === 'failed'
                          ? isLight
                            ? 'text-red-700'
                            : 'text-red-400'
                          : subText
                      }`}
                    >
                      {pc.status === 'online' && (
                        <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-500 pc-status-ping" />
                      )}
                      {pc.status === 'online' ? 'ON' : pc.status === 'failed' ? 'ERR' : 'OFF'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`font-mono tabular-nums text-[10px] font-semibold truncate ${
                        isLight ? 'text-blue-700' : 'text-blue-400'
                      }`}
                    >
                      {shortIp}
                    </span>
                    <span
                      title={latBadge.title}
                      className={`font-mono tabular-nums text-[8.5px] font-bold px-1 rounded border leading-tight shrink-0 ${latBadge.badgeClass}`}
                    >
                      {latBadge.label}
                    </span>
                  </div>
                  {visibleTags.length > 0 && (
                    <div className="flex items-center gap-0.5 overflow-hidden">
                      {visibleTags.map(tag => (
                        <span
                          key={tag}
                          className={`text-[8px] font-mono px-1 rounded border leading-tight truncate max-w-[54px] ${getTagChipColor(tag, isLight)}`}
                        >
                          #{tag}
                        </span>
                      ))}
                      {extraTags > 0 && (
                        <span className={`text-[8px] font-mono shrink-0 ${subText}`}>+{extraTags}</span>
                      )}
                    </div>
                  )}
                  <div className={`text-[9px] font-mono tabular-nums truncate flex items-center gap-1 ${subText}`}>
                    {pc.timerRunning && pc.remainingSeconds ? (
                      <>
                        {pc.timerPaused ? (
                          <Pause className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                        ) : (
                          <Clock className="w-2.5 h-2.5 shrink-0" />
                        )}
                        <span>{formatTimerShort(pc.remainingSeconds)}</span>
                        {pc.timerPaused && <span className="text-amber-500">II</span>}
                      </>
                    ) : (
                      <span className="truncate">
                        {`${pc.group || 'Default'} · R:${pc.rulesCount}${
                          pc.sessionConnected ? ' · S' : ''
                        }${pc.queuedCount && pc.queuedCount > 0 ? ` · Q${pc.queuedCount}` : ''}`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="max-h-[460px] overflow-auto [scrollbar-width:thin]">
            <table className="w-full text-left border-collapse font-mono tabular-nums text-[11px]">
              <thead className={`sticky top-0 z-10 border-b ${cardSurface}`}>
                <tr>
                  <th className="py-2 px-2 w-7">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={() => onToggleSelectAllVisible?.()}
                      aria-label={L('표시된 전체 선택/해제', 'Select or deselect all visible hosts')}
                      title={L('표시된 전체 선택/해제', 'Select or deselect all visible hosts')}
                      className="rounded cursor-pointer"
                    />
                  </th>
                  <th className="py-2 px-2 cursor-pointer" onClick={() => onSortColumn('seatNo')}>
                    {L('좌석', 'Seat')}
                  </th>
                  <th className="py-2 px-2 cursor-pointer" onClick={() => onSortColumn('ip')}>
                    IP
                  </th>
                  <th className="py-2 px-2">{L('호스트명', 'Host')}</th>
                  <th className="py-2 px-2">{L('그룹 / 태그', 'Group / Tags')}</th>
                  <th className="py-2 px-2">MAC (WOL)</th>
                  <th className="py-2 px-2 cursor-pointer" onClick={() => onSortColumn('status')}>
                    {L('상태', 'Status')}
                  </th>
                  <th className="py-2 px-2">{L('지연', 'Latency')}</th>
                  <th className="py-2 px-2">{L('타이머', 'Timer')}</th>
                  <th className="py-2 px-2 cursor-pointer" onClick={() => onSortColumn('rulesCount')}>
                    {L('규칙', 'Rules')}
                  </th>
                  <th className="py-2 px-2">{L('응답', 'ACK')}</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dividerBorder}`}>
                {filteredDevices.map(pc => {
                  const isSelected = selectedIps.includes(pc.ip);
                  const latBadge = formatLatencyBadge(pc.latencyMs, pc.status, lang, isLight);
                  const hostTags = pc.tags || [];
                  return (
                    <tr
                      key={pc.ip}
                      onClick={() => onToggleSelectIp(pc.ip)}
                      className={`h-9 cursor-pointer transition-colors ${
                        isSelected
                          ? isLight
                            ? 'bg-blue-50 font-semibold'
                            : 'bg-blue-600/20 font-semibold'
                          : isLight
                          ? 'hover:bg-black/5'
                          : 'hover:bg-white/5'
                      }`}
                    >
                      <td className="py-1.5 px-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => onToggleSelectIp(pc.ip)}
                          aria-label={L(`${pc.seatNo} (${pc.ip}) 선택`, `Select ${pc.seatNo} (${pc.ip})`)}
                          className="rounded cursor-pointer"
                        />
                      </td>
                      <td className="py-1.5 px-2 font-bold">{pc.seatNo}</td>
                      <td className={`py-1.5 px-2 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>{pc.ip}</td>
                      <td className="py-1.5 px-2 font-sans">{pc.hostname}</td>
                      <td className="py-1.5 px-2 font-sans">
                        <div className="flex flex-wrap items-center gap-1 max-w-[160px]">
                          <span className={`text-[10px] font-semibold ${subText}`}>{pc.group || 'Default'}</span>
                          {hostTags.slice(0, 2).map(tag => (
                            <span
                              key={tag}
                              className={`text-[9px] font-mono px-1 rounded border leading-tight ${getTagChipColor(tag, isLight)}`}
                            >
                              #{tag}
                            </span>
                          ))}
                          {hostTags.length > 2 && (
                            <span className={`text-[9px] font-mono ${subText}`} title={hostTags.map(t => `#${t}`).join(' ')}>
                              +{hostTags.length - 2}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`py-1.5 px-2 ${subText}`}>{pc.mac || '-'}</td>
                      <td className="py-1.5 px-2 font-sans font-bold">
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            pc.status === 'online'
                              ? isLight
                                ? 'text-emerald-700'
                                : 'text-emerald-400'
                              : pc.status === 'failed'
                              ? isLight
                                ? 'text-red-700'
                                : 'text-red-400'
                              : subText
                          }`}
                        >
                          <span
                            className={`relative inline-flex w-1.5 h-1.5 rounded-full ${
                              pc.status === 'online'
                                ? 'bg-emerald-500 pc-status-ping'
                                : pc.status === 'failed'
                                ? 'bg-red-500'
                                : 'bg-slate-400'
                            }`}
                          />
                          {pc.status === 'online'
                            ? L('온라인', 'Online')
                            : pc.status === 'failed'
                            ? L('실패', 'Failed')
                            : L('오프라인', 'Offline')}
                          {pc.sessionConnected && <span className={`text-[10px] font-mono ${subText}`}>· 세션</span>}
                        </span>
                      </td>
                      <td className="py-1.5 px-2">
                        <span
                          title={latBadge.title}
                          className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${latBadge.badgeClass}`}
                        >
                          {latBadge.label}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 text-amber-500">
                        {pc.timerRunning ? `${formatTimerShort(pc.remainingSeconds)}${pc.timerPaused ? ' II' : ''}` : '-'}
                      </td>
                      <td className="py-1.5 px-2">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onOpenRemoteRules(pc.ip);
                          }}
                          className="underline hover:opacity-80 cursor-pointer"
                          title={L('원격 스케줄 규칙 조회 및 편집', 'Inspect & Sync Rules')}
                        >
                          {pc.rulesCount}
                        </button>
                      </td>
                      <td
                        className={`py-1.5 px-2 font-sans truncate max-w-[140px] ${
                          pc.status === 'failed' ? 'text-red-500' : subText
                        }`}
                      >
                        {pc.queuedCount && pc.queuedCount > 0
                          ? `${L('대기', 'Q')}${pc.queuedCount} · ${pc.lastError || pc.lastAck || '-'}`
                          : pc.lastError || pc.lastAck || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Batch Progress Bar & Retry Failed / Clear Roster */}
      <div className={`border rounded-lg p-2.5 space-y-1.5 ${panelSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono tabular-nums text-[11px] font-bold">
            {batchProgress.total > 0
              ? `${batchProgress.label}: ${batchProgress.done}/${batchProgress.total} · OK ${batchProgress.ok} · Fail ${batchProgress.fail}`
              : L(`대기 중 · 선택 ${selectedIps.length}대 준비됨`, `Idle · ${selectedIps.length} target(s) armed`)}
          </div>
          <div className="flex items-center gap-1.5">
            {failedIps.length > 0 && lastBatchAction && (
              <button
                type="button"
                disabled={batchRunning}
                onClick={onRetryFailed}
                className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{L(`실패 PC 재시도 (${failedIps.length})`, `Retry Failed (${failedIps.length})`)}</span>
              </button>
            )}
            {devicesCount > 0 && (
              <button
                type="button"
                disabled={batchRunning}
                onClick={onClearRoster}
                className={`px-2 py-1 border rounded text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
              >
                {L('목록 초기화', 'Clear Roster')}
              </button>
            )}
          </div>
        </div>
        <div
          role="progressbar"
          aria-label={L('일괄 작업 진행률', 'Batch operation progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={batchProgress.total > 0 ? Math.round((batchProgress.done / batchProgress.total) * 100) : 0}
          className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-black/10' : 'bg-white/10'}`}
        >
          <div
            className={`h-full transition-all duration-200 ${batchProgress.fail > 0 ? 'bg-amber-500' : 'bg-emerald-500'} ${batchRunning ? 'pc-shimmer-bar' : ''}`}
            style={{
              width: batchProgress.total > 0 ? `${Math.round((batchProgress.done / batchProgress.total) * 100)}%` : '0%',
            }}
          />
        </div>
      </div>
    </div>
  );
};
