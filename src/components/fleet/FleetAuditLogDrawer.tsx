import React, { useCallback, useEffect, useState } from 'react';
import { Download, History, RefreshCw, X } from 'lucide-react';
import { isCppWebView2Runtime } from '../../utils/cppWebViewBridge';

export interface FleetAuditItem {
  id: string;
  ts: string;
  actor: string;
  role: string;
  action: string;
  targets: string[];
  outcome: 'ok' | 'partial' | 'failed' | 'denied';
  detail: string;
}

export interface FleetAuditLogDrawerProps {
  L: (ko: string, en: string) => string;
  authBearerToken: string;
  cardSurface: string;
  inputSurface: string;
  subtleBtn: string;
  subText: string;
  dividerBorder: string;
  onOpenAuth?: () => void;
  onClose: () => void;
}

export const FleetAuditLogDrawer: React.FC<FleetAuditLogDrawerProps> = ({
  L,
  authBearerToken,
  cardSurface,
  inputSurface,
  subtleBtn,
  subText,
  dividerBorder,
  onOpenAuth,
  onClose,
}) => {
  const isNativeWebView = isCppWebView2Runtime();
  const [items, setItems] = useState<FleetAuditItem[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (isNativeWebView) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (filter.trim()) qs.set('action', filter.trim());
      const res = await fetch(`/api/fleet/audit?${qs.toString()}`, {
        headers: authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : undefined,
      });
      const data = (await res.json()) as { ok?: boolean; items?: FleetAuditItem[]; message?: string };
      if (!res.ok || !data.ok) {
        if (res.status === 401) {
          throw new Error(data.message || L('운영자 로그인이 필요합니다 (401).', 'Operator sign-in required (401).'));
        }
        throw new Error(data.message || L('감사 로그 조회 실패', 'Failed to load audit log'));
      }
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [L, authBearerToken, filter, isNativeWebView]);

  useEffect(() => {
    if (!isNativeWebView) {
      void load();
    }
  }, [isNativeWebView, load]);

  const handleExportCsv = async () => {
    if (isNativeWebView) return;
    try {
      const qs = new URLSearchParams({ limit: '500', format: 'csv' });
      if (filter.trim()) qs.set('action', filter.trim());
      const res = await fetch(`/api/fleet/audit?${qs.toString()}`, {
        headers: authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : undefined,
      });
      if (!res.ok) throw new Error(L('CSV 다운로드 실패', 'CSV export failed'));
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fleet_audit_log_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className={`border rounded-lg p-3 space-y-2 text-[11px] ${cardSurface}`}>
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-2 border-b ${dividerBorder}`}>
        <div className="font-bold flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-blue-500" />
          <span>{L('영구 운영 감사 로그 (JSONL 순환)', 'Persistent Operator Audit Log')}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder={L('작업 필터 (예: dispatch, wol)', 'Filter (e.g. dispatch)')}
            className={`border rounded px-2 py-0.5 text-[10.5px] font-mono ${inputSurface}`}
          />
          <button
            type="button"
            onClick={() => void load()}
            aria-label={L('새로고침', 'Refresh')}
            className={`p-1 rounded border cursor-pointer ${subtleBtn}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className={`px-2 py-0.5 rounded border font-semibold inline-flex items-center gap-1 cursor-pointer ${subtleBtn}`}
          >
            <Download className="w-3 h-3 text-emerald-500" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={L('감사 로그 닫기', 'Close audit log')}
            className={`p-1 rounded border cursor-pointer ${subtleBtn}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isNativeWebView ? (
        <div className={`py-3 px-2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-500 text-[10.5px] font-medium`}>
          {L(
            '영구 JSONL 감사 로그는 Express 서버 모드에서만 제공됩니다. 독립 실행형 C++20 데스크톱 앱에서는 콘솔 로그를 이용해 주세요.',
            'Persistent JSONL audit logs require Express server mode. Use the console log in standalone C++20 desktop mode.'
          )}
        </div>
      ) : (
        <>
          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-rose-500 text-[10.5px] font-medium">
              <span>{error}</span>
              {onOpenAuth && /401|로그인|sign in|인증/i.test(error) && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold cursor-pointer shrink-0"
                >
                  {L('운영자 로그인', 'Sign In')}
                </button>
              )}
            </div>
          )}

          <div className="max-h-44 overflow-y-auto space-y-1 font-mono tabular-nums text-[10px]">
            {items.length === 0 ? (
              <div className={`py-3 text-center font-sans ${subText}`}>
                {L('기록된 감사 로그가 없습니다.', 'No audit records found.')}
              </div>
            ) : (
              items.map(it => (
                <div
                  key={it.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded border border-gray-500/15"
                >
                  <div className="min-w-0 truncate">
                    <span className={subText}>[{it.ts.replace('T', ' ').slice(0, 19)}]</span>{' '}
                    <span className="font-bold text-blue-500">{it.actor}</span>
                    <span className={subText}>({it.role})</span>{' '}
                    <span className="font-semibold">{it.action}</span>{' '}
                    <span className={subText}>— {it.detail}</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                      it.outcome === 'ok'
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : it.outcome === 'partial'
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-rose-500/15 text-rose-500'
                    }`}
                  >
                    {it.outcome.toUpperCase()}
                  </span>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
