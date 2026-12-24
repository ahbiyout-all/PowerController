import React from 'react';
import { Check, Link2, Unlink } from 'lucide-react';
import type { PairingState } from '../../types';
import { isCppWebView2Runtime } from '../../utils/cppWebViewBridge';

export interface DesktopSettingsConnectionCardProps {
  isLight: boolean;
  L: (ko: string, en: string) => string;
  pairingState: PairingState | null;
  handleApprovePairing: (reqId: string) => void;
  handleDeclinePairing: (reqId: string) => void;
  handleDisconnectPairing: () => void;
  networkReceive: boolean;
  handleNetworkReceiveToggle: (checked: boolean) => void;
  panelBg: string;
  cardBg: string;
  primaryText: string;
  secondaryText: string;
  subtleBtnBg: string;
  subtleDivider: string;
}

export const DesktopSettingsConnectionCard: React.FC<DesktopSettingsConnectionCardProps> = ({
  isLight,
  L,
  pairingState,
  handleApprovePairing,
  handleDeclinePairing,
  handleDisconnectPairing,
  networkReceive,
  handleNetworkReceiveToggle,
  panelBg,
  cardBg,
  primaryText,
  secondaryText,
  subtleBtnBg,
  subtleDivider,
}) => {
  return (
    <div className={`sm:col-span-2 p-3 rounded-lg border space-y-2.5 ${panelBg}`}>
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b ${subtleDivider}`}>
        <span className={`font-bold flex items-center gap-1.5 ${primaryText}`}>
          <Link2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <span>{L('원격 관제 연결', 'Remote Control Connection')}</span>
        </span>
        <span
          className={`text-[11px] font-mono tabular-nums ${
            pairingState?.paired || pairingState?.samePcLinked
              ? isLight ? 'text-emerald-700 font-semibold' : 'text-emerald-400 font-semibold'
              : secondaryText
          }`}
        >
          {pairingState?.samePcLinked
            ? L('동일 PC 관제 타워와 자동 연동됨', 'Auto-linked to local Control Tower')
            : pairingState?.paired
            ? `${pairingState.schedulerHostname || 'PowerNetworkScheduler'} (${pairingState.schedulerIp || '-'}) · ${
                pairingState.sessionConnected
                  ? L('상시 연결됨', 'Session Active')
                  : L('연결 대기', 'Standby')
              }`
            : L('미연결 (대기 중)', 'Not Connected (Standby)')}
        </span>
      </div>

      {pairingState?.pendingRequest?.active && (
        <div className={`border rounded p-2.5 flex flex-wrap items-center justify-between gap-2.5 ${cardBg}`}>
          <div className="space-y-0.5 min-w-0">
            <div className={`font-bold text-[11.5px] ${primaryText}`}>
              {L('관제 타워 연결 승인 요청이 도착했습니다', 'Control Tower Pairing Request')}
            </div>
            <div className={`text-[11px] font-mono tabular-nums ${secondaryText}`}>
              {pairingState.pendingRequest.schedulerHostname} ({pairingState.pendingRequest.schedulerIp}) ·{' '}
              {L('확인 코드', 'SAS Code')}:{' '}
              <strong className={`text-sm tracking-widest ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
                {pairingState.pendingRequest.sasCode}
              </strong>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleApprovePairing(pairingState.pendingRequest!.reqId)}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{L('연결 승인', 'Approve')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDeclinePairing(pairingState.pendingRequest!.reqId)}
              className={`px-3 py-1.5 font-bold rounded border text-[11px] cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
            >
              {L('거절', 'Decline')}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 cursor-pointer text-[11px]">
          <input
            type="checkbox"
            checked={networkReceive}
            onChange={(e) => handleNetworkReceiveToggle(e.target.checked)}
            className="rounded cursor-pointer"
          />
          <span className={secondaryText}>
            {L('원격 전원 및 스케줄 제어 수신 허용', 'Allow remote power & schedule control')}
          </span>
        </label>

        {(pairingState?.paired || pairingState?.samePcLinked) && isCppWebView2Runtime() && (
          <button
            type="button"
            onClick={handleDisconnectPairing}
            className={`px-2.5 py-1 rounded border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              isLight ? 'bg-red-50 border-red-300 hover:bg-red-100 text-red-700' : 'bg-red-600/20 border-red-500/40 hover:bg-red-600/30 text-red-300'
            }`}
          >
            <Unlink className="w-3 h-3" />
            <span>{L('연결 해제', 'Disconnect')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
