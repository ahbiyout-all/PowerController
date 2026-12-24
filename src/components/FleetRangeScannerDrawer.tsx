import React from 'react';

export interface FleetRangeScannerDrawerProps {
  L: (ko: string, en: string) => string;
  cardSurface: string;
  subText: string;
  inputSurface: string;
  rangeStartIp: string;
  rangeEndIp: string;
  rangeSeatPrefix: string;
  rangeGroup: string;
  scanOnlyReachable: boolean;
  batchRunning: boolean;
  onChangeStartIp: (val: string) => void;
  onChangeEndIp: (val: string) => void;
  onChangeSeatPrefix: (val: string) => void;
  onChangeGroup: (val: string) => void;
  onChangeScanOnlyReachable: (val: boolean) => void;
  onRunScan: () => void;
}

export const FleetRangeScannerDrawer: React.FC<FleetRangeScannerDrawerProps> = ({
  L,
  cardSurface,
  subText,
  inputSurface,
  rangeStartIp,
  rangeEndIp,
  rangeSeatPrefix,
  rangeGroup,
  scanOnlyReachable,
  batchRunning,
  onChangeStartIp,
  onChangeEndIp,
  onChangeSeatPrefix,
  onChangeGroup,
  onChangeScanOnlyReachable,
  onRunScan,
}) => (
  <div
    role="region"
    aria-label={L('IP 대역 스캐너', 'IP Range Scanner')}
    className={`border rounded p-2.5 space-y-2 ${cardSurface}`}
  >
    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('시작 IP', 'Start IP')}</label>
        <input
          type="text"
          value={rangeStartIp}
          onChange={e => onChangeStartIp(e.target.value)}
          placeholder="192.168.0.1"
          className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
        />
      </div>
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('종료 IP', 'End IP')}</label>
        <input
          type="text"
          value={rangeEndIp}
          onChange={e => onChangeEndIp(e.target.value)}
          placeholder="192.168.0.50"
          className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
        />
      </div>
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('좌석 접두어', 'Seat Prefix')}</label>
        <input
          type="text"
          value={rangeSeatPrefix}
          onChange={e => onChangeSeatPrefix(e.target.value)}
          className={`w-full border rounded px-2 py-1 font-mono text-[11px] ${inputSurface}`}
        />
      </div>
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('소속 그룹명', 'Group Name')}</label>
        <input
          type="text"
          value={rangeGroup}
          onChange={e => onChangeGroup(e.target.value)}
          className={`w-full border rounded px-2 py-1 text-[11px] ${inputSurface}`}
        />
      </div>
      <button
        type="button"
        disabled={batchRunning}
        onClick={onRunScan}
        className="py-1.5 px-3 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded font-bold text-[11px] cursor-pointer whitespace-nowrap"
      >
        {L('실제 대역 스캔', 'Run Live Scan')}
      </button>
    </div>
    <label className={`flex items-center gap-1.5 text-[11px] cursor-pointer select-none ${subText}`}>
      <input
        type="checkbox"
        checked={scanOnlyReachable}
        onChange={e => onChangeScanOnlyReachable(e.target.checked)}
        className="rounded border-gray-500 text-teal-600 focus:ring-0"
      />
      <span>
        {L(
          'TCP 9988 응답 또는 ARP MAC이 확인된 실제 PC만 목록에 등록 (해제 시 대역 전체 오프라인 포함 매핑)',
          'Only register hosts answering TCP 9988 or ARP (uncheck to map entire subnet grid)'
        )}
      </span>
    </label>
  </div>
);
