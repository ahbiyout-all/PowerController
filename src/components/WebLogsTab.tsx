import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Search, X } from 'lucide-react';
import { AppLang } from '../utils/i18n';
import { WebThemeConfig } from '../utils/themeConfigs';
import { filterActivityLogs } from '../utils/uxHelpers';

export interface WebLogsTabProps {
  lang: AppLang;
  themeConfig: WebThemeConfig;
  logs: string[];
  onDownloadLogs: () => void;
  onClearLogs: () => void;
  onNotify?: (message: string, type?: 'info' | 'error' | 'success') => void;
}

export const WebLogsTab: React.FC<WebLogsTabProps> = ({
  lang,
  themeConfig,
  logs,
  onDownloadLogs,
  onClearLogs,
  onNotify,
}) => {
  const [logQuery, setLogQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const visibleLogs = useMemo(() => filterActivityLogs(logs, logQuery), [logs, logQuery]);

  const handleCopyLogs = async () => {
    if (visibleLogs.length === 0) return;
    try {
      await navigator.clipboard?.writeText(visibleLogs.join('\n'));
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 1600);
      onNotify?.(
        lang === 'en'
          ? `Copied ${visibleLogs.length} log entries to clipboard.`
          : `${visibleLogs.length}건의 로그를 클립보드에 복사했습니다.`,
        'success'
      );
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-[480px]">
      <div className={`text-[13.5px] font-bold mb-2 pl-1 select-none ${themeConfig.subtext}`}>
        {lang === 'en' ? 'Power Control & Timer Logs' : '시스템 전원 제어 및 타이머 동작 기록'}
      </div>
      <div className={`rounded border p-1 font-mono text-[13.5px] flex-1 flex flex-col mb-3 transition-colors duration-300 ${themeConfig.logsPanelBg} ${themeConfig.text}`}>
        <div className={`flex flex-wrap items-center gap-2 border-b pb-1.5 px-1 mb-1.5 text-[13.5px] select-none ${themeConfig.panelBorder} ${themeConfig.subtext}`}>
          <span>{lang === 'en' ? 'File(F)' : '파일(F)'}</span>
          <span>{lang === 'en' ? 'Edit(E)' : '편집(E)'}</span>
          <span>{lang === 'en' ? 'Format(O)' : '서식(O)'}</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              disabled={visibleLogs.length === 0}
              onClick={handleCopyLogs}
              className="px-2 py-0.5 font-semibold border border-gray-500/30 rounded hover:bg-gray-500/15 cursor-pointer text-[12px] inline-flex items-center gap-1 disabled:opacity-45"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? (lang === 'en' ? 'Copied' : '복사됨') : (lang === 'en' ? 'Copy' : '복사')}</span>
            </button>
            <button
              type="button"
              onClick={onDownloadLogs}
              className="px-2 py-0.5 text-blue-500 dark:text-blue-400 font-semibold border border-blue-500/30 rounded hover:bg-blue-500/15 cursor-pointer text-[12px]"
            >
              <span>{lang === 'en' ? 'Save as .txt File' : '텍스트 파일로 저장'}</span>
            </button>
          </div>
        </div>

        {/* Live Search Filter */}
        <div className="px-1 mb-1.5 relative">
          <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${themeConfig.subtext}`} />
          <input
            type="text"
            value={logQuery}
            onChange={(e) => setLogQuery(e.target.value)}
            aria-label={lang === 'en' ? 'Search logs' : '로그 키워드 검색'}
            placeholder={lang === 'en' ? 'Search logs (timer, shutdown, WOL, update)...' : '로그 키워드 검색 (타이머, 종료, WOL, 업데이트)...'}
            className={`w-full border rounded pl-8 pr-7 py-1 text-[11.5px] font-mono focus:outline-none focus:border-blue-500 ${themeConfig.panelBorder} ${themeConfig.logsInnerBg} ${themeConfig.text}`}
          />
          {logQuery && (
            <button
              type="button"
              onClick={() => setLogQuery('')}
              aria-label={lang === 'en' ? 'Clear search' : '검색어 지우기'}
              className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-gray-500/20 cursor-pointer ${themeConfig.subtext}`}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div
          role="log"
          aria-label={lang === 'en' ? 'System activity logs' : '시스템 동작 기록'}
          aria-live="polite"
          className={`flex-1 p-2 overflow-y-auto max-h-[340px] no-scrollbar flex flex-col space-y-1 transition-colors duration-300 ${themeConfig.logsInnerBg}`}
        >
          {logs.length === 0 ? (
            <div className="text-gray-500 italic text-center py-10">
              --- {lang === 'en' ? 'No system logs recorded.' : '기록된 시스템 트랙이 존재하지 않습니다.'} ---
            </div>
          ) : visibleLogs.length === 0 ? (
            <div className="text-gray-500 text-center py-10 space-y-2 text-xs">
              <div>{lang === 'en' ? 'No matching log entries.' : '검색 조건과 일치하는 로그가 없습니다.'}</div>
              <button
                type="button"
                onClick={() => setLogQuery('')}
                className="text-blue-500 hover:underline font-semibold cursor-pointer"
              >
                {lang === 'en' ? 'Reset filter' : '필터 초기화'}
              </button>
            </div>
          ) : (
            visibleLogs.map((log, idx) => (
              <div key={idx} className={`flex gap-1.5 rounded px-1 py-0.5 transition-colors duration-200 ${themeConfig.logsLineHover}`}>
                <span className="text-blue-500 font-bold">&gt;</span>
                <span className={`break-all font-mono text-[10.5px] ${themeConfig.text}`}>{log}</span>
              </div>
            ))
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onClearLogs}
        className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[13.5px] cursor-pointer transition-colors"
      >
        {lang === 'en' ? 'Clear Logs' : '로그 기록 초기화'}
      </button>
    </div>
  );
};

