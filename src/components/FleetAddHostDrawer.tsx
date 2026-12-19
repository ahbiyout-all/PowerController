import React from 'react';
import type { LocalInterfaceInfo } from '../utils/fleetRosterUtils';

export interface FleetAddHostDrawerProps {
  L: (ko: string, en: string) => string;
  cardSurface: string;
  subtleBtn: string;
  subText: string;
  inputSurface: string;
  localInterface: LocalInterfaceInfo | null;
  addIp: string;
  addPort: string;
  addSeatNo: string;
  addHostname: string;
  addMac: string;
  addGroup: string;
  onChangeIp: (val: string) => void;
  onChangePort: (val: string) => void;
  onChangeSeatNo: (val: string) => void;
  onChangeHostname: (val: string) => void;
  onChangeMac: (val: string) => void;
  onChangeGroup: (val: string) => void;
  onAddSelf: () => void;
  onSaveHost: () => void;
}

export const FleetAddHostDrawer: React.FC<FleetAddHostDrawerProps> = ({
  L,
  cardSurface,
  subtleBtn,
  subText,
  inputSurface,
  localInterface,
  addIp,
  addPort,
  addSeatNo,
  addHostname,
  addMac,
  addGroup,
  onChangeIp,
  onChangePort,
  onChangeSeatNo,
  onChangeHostname,
  onChangeMac,
  onChangeGroup,
  onAddSelf,
  onSaveHost,
}) => (
  <div className={`border rounded p-2.5 space-y-2 ${cardSurface}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-bold text-[11px]">
        {L('실제 관리 대상 PC 직접 등록 (TCP 9988 즉시 연결 확인)', 'Register Target PC (Live TCP 9988 Probe)')}
      </span>
      {localInterface && (
        <button
          type="button"
          onClick={onAddSelf}
          className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
        >
          {L(`이 PC 등록 (${localInterface.ip})`, `Add This PC (${localInterface.ip})`)}
        </button>
      )}
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>IPv4 *</label>
        <input
          type="text"
          value={addIp}
          onChange={e => onChangeIp(e.target.value)}
          placeholder="192.168.0.10"
          className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
        />
      </div>
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('포트', 'Port')}</label>
        <input
          type="text"
          value={addPort}
          onChange={e => onChangePort(e.target.value)}
          placeholder="9988"
          className={`w-full border rounded px-2 py-1 font-mono tabular-nums text-[11px] ${inputSurface}`}
        />
      </div>
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('좌석 번호', 'Seat #')}</label>
        <input
          type="text"
          value={addSeatNo}
          onChange={e => onChangeSeatNo(e.target.value)}
          placeholder="PC-01"
          className={`w-full border rounded px-2 py-1 font-mono text-[11px] ${inputSurface}`}
        />
      </div>
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>{L('호스트명', 'Hostname')}</label>
        <input
          type="text"
          value={addHostname}
          onChange={e => onChangeHostname(e.target.value)}
          placeholder={L('자동 조회', 'Auto DNS')}
          className={`w-full border rounded px-2 py-1 text-[11px] ${inputSurface}`}
        />
      </div>
      <div>
        <label className={`block text-[10px] font-semibold mb-1 ${subText}`}>MAC (WOL)</label>
        <input
          type="text"
          value={addMac}
          onChange={e => onChangeMac(e.target.value)}
          placeholder={L('자동(ARP) / XX:XX...', 'Auto ARP / MAC')}
          className={`w-full border rounded px-2 py-1 font-mono text-[11px] ${inputSurface}`}
        />
      </div>
      <div className="flex gap-1.5">
        <input
          type="text"
          value={addGroup}
          onChange={e => onChangeGroup(e.target.value)}
          placeholder="LAN"
          className={`w-20 border rounded px-2 py-1 text-[11px] ${inputSurface}`}
        />
        <button
          type="button"
          onClick={onSaveHost}
          className="flex-1 py-1 px-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[11px] cursor-pointer whitespace-nowrap"
        >
          {L('등록', 'Save')}
        </button>
      </div>
    </div>
  </div>
);
