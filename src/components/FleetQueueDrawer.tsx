import React from 'react';
import { Clock, X } from 'lucide-react';
import type { PendingCommandEntry } from '../types';

export interface FleetQueueDrawerProps {
  L: (ko: string, en: string) => string;
  cardSurface: string;
  subtleBtn: string;
  subText: string;
  dividerBorder: string;
  pendingQueue: PendingCommandEntry[];
  onClose: () => void;
  onCancelCommand: (queueId: string) => void;
}

export const FleetQueueDrawer: React.FC<FleetQueueDrawerProps> = ({
  L,
  cardSurface,
  subtleBtn,
  subText,
  dividerBorder,
  pendingQueue,
  onClose,
  onCancelCommand,
}) => (
  <div
    role="region"
    aria-label={L('오프라인 대기 명령 큐', 'Offline Pending Command Queue')}
    onKeyDown={e => { if (e.key === 'Escape') onClose(); }}
    className={`border rounded p-2.5 space-y-2 ${cardSurface}`}
  >
    <div className="flex items-center justify-between gap-2">
      <div className="font-bold text-[11.5px] flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 text-amber-500" />
        <span>{L('오프라인 PC 대기 명령 큐 (재접속/부팅 시 자동 전달)', 'Offline Pending Command Queue (Auto-Flush on Reconnect)')}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        title={L('닫기', 'Close')}
        aria-label={L('오프라인 대기 큐 닫기', 'Close offline pending queue')}
        className={`p-0.5 rounded border cursor-pointer ${subtleBtn}`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
    {pendingQueue.length === 0 ? (
      <div className={`text-[11px] py-2 ${subText}`}>
        {L('대기 중인 오프라인 전달 명령이 없습니다.', 'No pending commands in queue.')}
      </div>
    ) : (
      <div className={`divide-y border rounded ${dividerBorder}`}>
        {pendingQueue.map(item => {
          const remainMin = Math.max(0, Math.round((item.expiresUtc - Math.floor(Date.now() / 1000)) / 60));
          return (
            <div key={item.queueId} className="p-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
              <div>
                <span className="font-bold">{item.targetIp}</span>
                <span className={`ml-2 font-sans ${subText}`}>
                  {item.summaryLabel} · {item.status} · TTL ~{remainMin}m
                </span>
              </div>
              <button
                type="button"
                onClick={() => onCancelCommand(item.queueId)}
                className={`px-2 py-0.5 rounded border text-[10.5px] font-bold cursor-pointer ${subtleBtn}`}
              >
                {L('취소', 'Cancel')}
              </button>
            </div>
          );
        })}
      </div>
    )}
  </div>
);
