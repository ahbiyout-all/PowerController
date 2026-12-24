import React from 'react';
import { ExternalLink } from 'lucide-react';
import {
  APP_VERSION,
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  COPYRIGHT_OWNER,
  DEVELOPER_NAME,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
} from '../../types';

export interface DesktopSettingsDeveloperCardProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  panelBg: string;
  primaryText: string;
  secondaryText: string;
  subtleDivider: string;
}

export const DesktopSettingsDeveloperCard: React.FC<DesktopSettingsDeveloperCardProps> = ({
  isLight,
  isEn,
  L,
  panelBg,
  primaryText,
  secondaryText,
  subtleDivider,
}) => {
  const linkClass = `inline-flex items-center gap-1 hover:underline font-mono ${isLight ? 'text-blue-700' : 'text-blue-400'}`;

  return (
    <div className={`sm:col-span-2 p-3 rounded-lg border space-y-2 ${panelBg}`}>
      <div className={`flex items-center justify-between pb-1.5 border-b ${subtleDivider}`}>
        <span className={`font-bold ${primaryText}`}>
          {L('[제작자 및 공식 채널 안내]', '[Developer & Official Channels]')}
        </span>
        <span className={`text-[11px] font-mono ${secondaryText}`}>v{APP_VERSION}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className={secondaryText}>{L('개발자', 'Developer')}</span>
          <span className={`font-semibold ${primaryText}`}>{DEVELOPER_NAME}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={secondaryText}>{L('저작권', 'Copyright')}</span>
          <span className={`font-semibold ${primaryText}`}>{COPYRIGHT_OWNER}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={secondaryText}>{L('소속회사', 'Company')}</span>
          <span className={`font-semibold ${primaryText}`}>
            {isEn ? `${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : COMPANY_NAME_KO}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={secondaryText}>{L('소속', 'Website')}</span>
          <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            <span>{COMPANY_URL}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={secondaryText}>{L('GitHub 저장소', 'GitHub Repo')}</span>
          <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            <span>{GITHUB_PROFILE_URL}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={secondaryText}>{L('공식 구글 블로그', 'Official Blog')}</span>
          <a href={OFFICIAL_BLOG_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            <span>{OFFICIAL_BLOG_URL}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
      </div>
    </div>
  );
};
