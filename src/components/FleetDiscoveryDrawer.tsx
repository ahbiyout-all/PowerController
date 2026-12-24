import React from 'react';
import { Link2, Wifi, X } from 'lucide-react';
import type { DiscoveredLanAgent, OutgoingPairingSession } from '../types';

export interface FleetDiscoveryDrawerProps {
  L: (ko: string, en: string) => string;
  isLight: boolean;
  cardSurface: string;
  panelSurface: string;
  subtleBtn: string;
  subText: string;
  dividerBorder: string;
  isDiscovering: boolean;
  pairingRequests: OutgoingPairingSession[];
  discoveredAgents: DiscoveredLanAgent[];
  onRescan: () => void;
  onClose: () => void;
  onAddHost: (agent: DiscoveredLanAgent) => void;
  onSendPairRequest: (agent: DiscoveredLanAgent) => void;
}

export const FleetDiscoveryDrawer: React.FC<FleetDiscoveryDrawerProps> = ({
  L,
  isLight,
  cardSurface,
  panelSurface,
  subtleBtn,
  subText,
  dividerBorder,
  isDiscovering,
  pairingRequests,
  discoveredAgents,
  onRescan,
  onClose,
  onAddHost,
  onSendPairRequest,
}) => (
  <div
    role="region"
    aria-label={L('LAN 자동 탐지 및 페어링', 'LAN Auto-Discovery and Pairing')}
    onKeyDown={e => { if (e.key === 'Escape') onClose(); }}
    className={`border rounded p-2.5 space-y-2 ${cardSurface}`}
  >
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="font-bold text-[11.5px] flex items-center gap-1.5">
        <Wifi className="w-3.5 h-3.5 text-emerald-500" />
        <span>{L('LAN 실행 중인 PowerController 자동 탐지 및 P-256 페어링', 'LAN Auto-Discovery & P-256 Pairing')}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onRescan}
          disabled={isDiscovering}
          className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
        >
          {isDiscovering ? L('탐지 중...', 'Scanning...') : L('다시 탐지', 'Rescan')}
        </button>
        <button
          type="button"
          onClick={onClose}
          title={L('닫기', 'Close')}
          aria-label={L('LAN 자동 탐지 패널 닫기', 'Close LAN auto-discovery panel')}
          className={`p-0.5 rounded border cursor-pointer ${subtleBtn}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {pairingRequests.length > 0 && (
      <div className={`border rounded p-2 space-y-1 text-[11px] font-mono tabular-nums ${panelSurface}`}>
        {pairingRequests.slice(0, 4).map(req => (
          <div key={req.reqId} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {req.clientHostname || req.targetIp} ({req.targetIp}) · {L('확인 코드', 'SAS')}:{' '}
              <strong className={isLight ? 'text-blue-700' : 'text-blue-400'}>{req.sasCode}</strong>
            </span>
            <span
              className={
                req.status === 'completed' || req.status === 'approved'
                  ? isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400 font-bold'
                  : req.status === 'declined' || req.status === 'expired' || req.status === 'error'
                  ? 'text-red-500 font-bold'
                  : 'text-amber-500 font-bold'
              }
            >
              {req.status === 'completed' || req.status === 'approved'
                ? L('승인됨', 'Approved')
                : req.status === 'declined'
                ? L('거절됨', 'Declined')
                : req.status === 'expired'
                ? L('만료됨', 'Expired')
                : req.status === 'error'
                ? L('오류', 'Error')
                : L('클라이언트 설정 승인 대기', 'Awaiting Client Approval')}
            </span>
          </div>
        ))}
      </div>
    )}

    {discoveredAgents.length === 0 ? (
      <div className={`text-[11px] py-2 ${subText}`}>
        {isDiscovering
          ? L('로컬 서브넷에서 응답하는 PowerController를 탐색 중입니다...', 'Probing local subnet for PowerController agents...')
          : L('발견된 실행 중 클라이언트가 없습니다. 상대 PC에서 PowerController가 실행 중인지 확인하세요.', 'No active agents answered LAN probe.')}
      </div>
    ) : (
      <div className={`divide-y border rounded ${dividerBorder}`}>
        {discoveredAgents.map(agent => (
          <div key={agent.ip} className="p-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="font-mono tabular-nums">
              <span className="font-bold">{agent.hostname || agent.ip}</span>
              <span className={`ml-2 ${subText}`}>
                {agent.ip} · {agent.mac || '-'} · {agent.latencyMs}ms ·{' '}
                {agent.samePcLinked
                  ? L('동일 PC 연동', 'Same-PC Linked')
                  : agent.paired
                  ? L('연결됨', 'Paired')
                  : L('미연결', 'Unpaired')}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onAddHost(agent)}
                className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtn}`}
              >
                {L('목록 추가', 'Add')}
              </button>
              {!agent.samePcLinked && !agent.paired && (
                <button
                  type="button"
                  onClick={() => onSendPairRequest(agent)}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Link2 className="w-3 h-3" />
                  <span>{L('연결 요청', 'Request Pair')}</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);
