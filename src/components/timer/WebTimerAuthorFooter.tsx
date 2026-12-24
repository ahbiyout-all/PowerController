import React from 'react';
import {
  APP_VERSION,
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  COPYRIGHT_OWNER,
  DEVELOPER_NAME,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
  ThemeType,
} from '../../types';
import type { AppLang } from '../../utils/i18n';

export interface WebTimerAuthorFooterProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  onOpenLicense: () => void;
}

export const WebTimerAuthorFooter: React.FC<WebTimerAuthorFooterProps> = ({
  lang,
  theme,
  isLight,
  onOpenLicense,
}) => {
  const linkClass = isLight ? 'text-blue-700 hover:underline font-bold' : 'text-blue-400 hover:underline';

  return (
    <div className={`text-center text-[13px] font-mono select-none ${isLight ? (theme === 'white' ? 'text-slate-800' : 'text-[#3d3222]') : 'text-gray-300'}`}>
      <div className="flex flex-col items-center gap-1 mt-1">
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <span>{lang === 'en' ? `Developer: ${DEVELOPER_NAME}` : `개발자: ${DEVELOPER_NAME}`}</span>
          <span>|</span>
          <span>{lang === 'en' ? `Copyright: ${COPYRIGHT_OWNER}` : `저작권: ${COPYRIGHT_OWNER}`}</span>
          <span>|</span>
          <span>{lang === 'en' ? `Company: ${COMPANY_NAME_EN}` : `소속회사: ${COMPANY_NAME_KO}`}</span>
          <span>|</span>
          <span className={`${isLight ? 'text-blue-800' : 'text-blue-400'} font-semibold`}>v{APP_VERSION}</span>
        </div>
        <div className="flex items-center justify-center gap-3 flex-wrap text-[12.5px]">
          <span>
            {lang === 'en' ? 'Affiliation: ' : '소속: '}
            <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className={`${linkClass} cursor-pointer`}>
              {COMPANY_URL}
            </a>
          </span>
          <span>|</span>
          <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" className={`${linkClass} cursor-pointer`}>
            {lang === 'en' ? `GitHub: ${GITHUB_PROFILE_URL}` : `GitHub 저장소: ${GITHUB_PROFILE_URL}`}
          </a>
          <span>|</span>
          <a href={OFFICIAL_BLOG_URL} target="_blank" rel="noopener noreferrer" className={`${linkClass} cursor-pointer`}>
            {lang === 'en' ? `Official Blog: ${OFFICIAL_BLOG_URL}` : `공식 구글 블로그: ${OFFICIAL_BLOG_URL}`}
          </a>
        </div>
        <button
          type="button"
          onClick={onOpenLicense}
          className={`${isLight ? (theme === 'white' ? 'text-slate-700 hover:text-blue-700' : 'text-[#5c4d38] hover:text-blue-700') : 'text-gray-300 hover:text-blue-400'} underline cursor-pointer font-semibold`}
        >
          {lang === 'en' ? 'View License & Terms Agreement Notice (EULA)' : '라이선스 및 약관 동의 고지서 (EULA)'}
        </button>
      </div>
    </div>
  );
};
