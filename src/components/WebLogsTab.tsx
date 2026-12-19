import React from 'react';
import { AppLang } from '../utils/i18n';
import { WebThemeConfig } from '../utils/themeConfigs';

export interface WebLogsTabProps {
  lang: AppLang;
  themeConfig: WebThemeConfig;
  logs: string[];
  onDownloadLogs: () => void;
  onClearLogs: () => void;
}

export const WebLogsTab: React.FC<WebLogsTabProps> = ({
  lang,
  themeConfig,
  logs,
  onDownloadLogs,
  onClearLogs,
}) => (
  <div className="flex-1 flex flex-col min-h-[480px]">
    <div className={`text-[13.5px] font-bold mb-2 pl-1 select-none ${themeConfig.subtext}`}>
      {lang === 'en' ? 'Power Control & Timer Logs' : '시스템 전원 제어 및 타이머 동작 기록'}
    </div>
    <div className={`rounded border p-1 font-mono text-[13.5px] flex-1 flex flex-col mb-3 transition-colors duration-300 ${themeConfig.logsPanelBg} ${themeConfig.text}`}>
      <div className={`flex items-center gap-2 border-b pb-1 px-1 mb-1 text-[13.5px] select-none ${themeConfig.panelBorder} ${themeConfig.subtext}`}>
        <span>{lang === 'en' ? 'File(F)' : '파일(F)'}</span>
        <span>{lang === 'en' ? 'Edit(E)' : '편집(E)'}</span>
        <span>{lang === 'en' ? 'Format(O)' : '서식(O)'}</span>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={onDownloadLogs}
            className="px-2 py-0.5 text-blue-500 dark:text-blue-400 font-semibold border border-blue-500/30 rounded hover:bg-blue-500/15 cursor-pointer text-[13.5px]"
          >
            <span>{lang === 'en' ? 'Save as .txt File' : '텍스트 파일로 저장'}</span>
          </button>
        </div>
      </div>
      <div className={`flex-1 p-2 overflow-y-auto max-h-[380px] no-scrollbar flex flex-col space-y-1 transition-colors duration-300 ${themeConfig.logsInnerBg}`}>
        {logs.length === 0 ? (
          <div className="text-gray-500 italic text-center py-10">
            --- {lang === 'en' ? 'No system logs recorded.' : '기록된 시스템 트랙이 존재하지 않습니다.'} ---
          </div>
        ) : (
          logs.map((log, idx) => (
            <div key={idx} className={`flex gap-1.5 rounded px-1 py-0.5 transition-colors duration-200 ${themeConfig.logsLineHover}`}>
              <span className="text-blue-500 font-bold">&gt;</span>
              <span className={`break-all font-mono text-[10.5px] ${themeConfig.text}`}>{log}</span>
            </div>
          ))
        )}
      </div>
    </div>
    <button
      onClick={onClearLogs}
      className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[13.5px] cursor-pointer transition-colors"
    >
      {lang === 'en' ? 'Clear Logs' : '로그 기록 초기화'}
    </button>
  </div>
);
