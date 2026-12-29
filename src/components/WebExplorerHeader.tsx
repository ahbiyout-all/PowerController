import React from 'react';
import { KeyRound, Maximize2, Minimize2, Monitor, VolumeX, X } from 'lucide-react';
import { APP_VERSION, ExplorerFolder, LicenseInfo, ThemeType } from '../types';
import { NativeAppRole } from '../utils/cppWebViewBridge';
import { AppLang } from '../utils/i18n';
import { WebThemeConfig } from '../utils/themeConfigs';
import { GitHubUpdateBanner } from './GitHubUpdateBanner';
import { PowerControllerLogo } from './PowerControllerLogo';

export interface WebDashboardTopBannerProps {
  lang: AppLang;
  langSource: 'auto' | 'manual';
  licenseInfo: LicenseInfo;
  onLangChange: (lang: AppLang) => void;
  onResetLangAuto: () => void;
  onOpenCommercialLicense: () => void;
  onSwitchToDesktop: () => void;
}

export const WebDashboardTopBanner: React.FC<WebDashboardTopBannerProps> = ({
  lang,
  langSource,
  licenseInfo,
  onLangChange,
  onResetLangAuto,
  onOpenCommercialLicense,
  onSwitchToDesktop,
}) => (
  <div className="w-full max-w-4xl bg-slate-900 border border-slate-700/80 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 shadow-lg text-xs">
    <div className="flex items-center gap-2 min-w-0">
      <span className="px-2 py-0.5 bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 font-bold rounded whitespace-nowrap shrink-0">
        {lang === 'en' ? 'Web Dashboard View' : '웹 대시보드 뷰'}
      </span>
      <span className="text-slate-400 hidden sm:inline truncate">
        {lang === 'en'
          ? 'Switch back to the Windows Desktop App (C++20 + WebView2) view.'
          : 'Windows 데스크톱 앱(C++20 + WebView2) 화면으로 전환할 수 있습니다.'}
      </span>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <div className="flex items-center bg-slate-800 border border-slate-700 rounded-md p-0.5 text-[11px]">
        <button
          type="button"
          aria-pressed={lang === 'ko'}
          onClick={() => onLangChange('ko')}
          className={`px-2 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
            lang === 'ko' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          KO
        </button>
        <button
          type="button"
          aria-pressed={lang === 'en'}
          onClick={() => onLangChange('en')}
          className={`px-2 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
            lang === 'en' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={onResetLangAuto}
          title={
            lang === 'en'
              ? 'Reset to browser auto-detected language'
              : '브라우저 자동 감지 언어로 복원'
          }
          className="px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap border-l border-slate-700 ml-0.5 pl-1.5"
        >
          {langSource === 'auto'
            ? (lang === 'en' ? 'Auto' : '자동')
            : (lang === 'en' ? 'Manual' : '수동')}
        </button>
      </div>
      <button
        type="button"
        onClick={onOpenCommercialLicense}
        className="px-2.5 py-1.5 bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 font-mono"
      >
        <KeyRound className="w-3.5 h-3.5 text-amber-400" />
        <span>
          v3.0 · {licenseInfo.tier} ({licenseInfo.maxSeats === 0 ? '∞' : licenseInfo.maxSeats})
        </span>
      </button>
      <button
        type="button"
        onClick={onSwitchToDesktop}
        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg shadow transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
      >
        <Monitor className="w-3.5 h-3.5" />
        <span>{lang === 'en' ? 'Desktop App View' : '데스크톱 앱 화면으로 전환'}</span>
      </button>
    </div>
  </div>
);

export interface WebMenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

export interface WebExplorerHeaderProps {
  lang: AppLang;
  theme: ThemeType;
  isLight: boolean;
  themeConfig: WebThemeConfig;
  lockedNativeRole: NativeAppRole | null;
  activeFolder: ExplorerFolder;
  setActiveFolder: (folder: ExplorerFolder) => void;
  soundVolume: number;
  prevVolume: number;
  onToggleMuteAll: () => void;
  onToggleAlwaysOnTop: () => void;
  onMaximizeWindow: () => void;
  onMinimizeToTray: () => void;
  onMenuFile: () => void;
  onMenuEdit: () => void;
  fileMenuItems?: WebMenuItem[];
  editMenuItems?: WebMenuItem[];
  onMenuView: () => void;
  onMenuLanguage: () => void;
  onMenuHelp: () => void;
}

export const WebExplorerHeader: React.FC<WebExplorerHeaderProps> = ({
  lang,
  theme,
  isLight,
  themeConfig,
  lockedNativeRole,
  activeFolder,
  setActiveFolder,
  soundVolume,
  prevVolume,
  onToggleMuteAll,
  onToggleAlwaysOnTop,
  onMaximizeWindow,
  onMinimizeToTray,
  onMenuFile,
  onMenuEdit,
  fileMenuItems,
  editMenuItems,
  onMenuView,
  onMenuLanguage,
  onMenuHelp,
}) => {
  const [openMenu, setOpenMenu] = React.useState<'file' | 'edit' | null>(null);
  const menuBarRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!openMenu) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [openMenu]);

  const inactiveTabClass =
    theme === 'white'
      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
      : theme === 'beige'
      ? 'bg-[#ebe2d4] hover:bg-[#ded1c0] text-[#3d3222]'
      : 'bg-black/20 hover:bg-white/5 text-gray-200';

  const dropdownPanelClass = isLight
    ? theme === 'beige'
      ? 'bg-[#fbf7f0] border-[#c8bcaa] text-[#2c2217]'
      : 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900 border-slate-700 text-slate-100';

  const dropdownItemHover = isLight ? 'hover:bg-black/5' : 'hover:bg-white/10';

  const isControlTab =
    activeFolder === 'timer' ||
    activeFolder === 'favorites' ||
    activeFolder === 'packager' ||
    activeFolder === 'command';

  return (
    <>
      <GitHubUpdateBanner
        lang={lang}
        appRole={lockedNativeRole || (activeFolder === 'network' ? 'scheduler' : 'client')}
      />

      {/* 1. App Window Title Bar */}
      <div className={`p-2.5 px-4 flex items-center justify-between border-b select-none ${themeConfig.titleBar}`}>
        <div className="flex items-center gap-2.5">
          <PowerControllerLogo
            role={lockedNativeRole || (activeFolder === 'network' ? 'scheduler' : 'client')}
            className="w-6 h-6 shrink-0"
          />
          <span className="text-[13.5px] font-bold tracking-tight">
            {lang === 'en' ? 'Power Control Center' : '전원 종료/재시작 타이머'}
          </span>
          <span className="text-[12px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 font-mono font-semibold border border-blue-500/30">
            v{APP_VERSION}
          </span>
        </div>

        {/* Header Action Controls & Window System Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={soundVolume === 0}
            onClick={onToggleMuteAll}
            className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm border ${
              soundVolume === 0
                ? 'bg-rose-500/25 text-rose-300 border-rose-500/50 hover:bg-rose-500/35 animate-pulse'
                : 'bg-black/20 hover:bg-black/30 dark:bg-white/10 dark:hover:bg-white/20 text-gray-200 border-gray-500/30'
            }`}
            title={
              soundVolume === 0
                ? (lang === 'en' ? `Unmute All (Restore to ${prevVolume}%)` : `음소거 해제 (${prevVolume}% 복원)`)
                : (lang === 'en' ? 'Instantly Mute All Sounds (0%)' : '모든 사운드 즉시 음소거 (0%)')
            }
          >
            {soundVolume === 0 ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                <span className="text-[11.5px] font-extrabold text-rose-300">
                  {lang === 'en' ? 'Muted (0%)' : '음소거중 (0%)'}
                </span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[11.5px] font-semibold">
                  {lang === 'en' ? 'Mute All' : '음소거'}
                </span>
              </>
            )}
          </button>

          <div className="flex items-center gap-1 border-l border-gray-500/20 pl-2">
            <button
              type="button"
              onClick={onToggleAlwaysOnTop}
              className="p-1 px-1.5 rounded hover:bg-blue-500 hover:text-white transition-colors text-gray-400"
              title={lang === 'en' ? 'Switch to compact mini widget' : '컴팩트 미니 알람 위젯으로 전환'}
              aria-label={lang === 'en' ? 'Switch to compact mini widget' : '컴팩트 미니 알람 위젯으로 전환'}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onMaximizeWindow}
              className="p-1 px-1.5 rounded hover:bg-gray-700 transition-colors text-gray-400"
              title={lang === 'en' ? 'Maximize' : '최대화'}
              aria-label={lang === 'en' ? 'Maximize window' : '창 최대화'}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onMinimizeToTray}
              className="p-1 px-1.5 rounded hover:bg-rose-600 hover:text-white transition-colors text-gray-400"
              title={lang === 'en' ? 'Close to Tray' : '트레이로 최소화'}
              aria-label={lang === 'en' ? 'Close to tray' : '트레이로 최소화'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Classic File Menu Bar (MenuBar) */}
      <div
        ref={menuBarRef}
        className={`relative flex items-center px-4 py-1 text-[13.5px] border-b border-gray-500/10 bg-black/10 dark:bg-white/5 gap-3 select-none ${
          isLight
            ? theme === 'white'
              ? 'text-[#0f172a] font-semibold'
              : 'text-[#2c2217] font-semibold'
            : 'text-gray-200'
        }`}
      >
        <div className="relative">
          <button
            type="button"
            aria-haspopup={fileMenuItems?.length ? 'menu' : undefined}
            aria-expanded={fileMenuItems?.length ? openMenu === 'file' : undefined}
            onClick={() => {
              if (fileMenuItems?.length) {
                setOpenMenu((prev) => (prev === 'file' ? null : 'file'));
              } else {
                onMenuFile();
              }
            }}
            className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}
          >
            {lang === 'en' ? 'File(F)' : '파일(F)'}
          </button>
          {openMenu === 'file' && fileMenuItems?.length ? (
            <div
              role="menu"
              className={`absolute left-0 top-full mt-1 z-40 min-w-[180px] rounded-md border shadow-xl py-1 text-xs font-medium ${dropdownPanelClass}`}
            >
              {fileMenuItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    item.onSelect();
                  }}
                  className={`w-full text-left px-3 py-1.5 cursor-pointer transition-colors ${dropdownItemHover} ${
                    item.danger ? 'text-rose-500 font-semibold' : ''
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="relative">
          <button
            type="button"
            aria-haspopup={editMenuItems?.length ? 'menu' : undefined}
            aria-expanded={editMenuItems?.length ? openMenu === 'edit' : undefined}
            onClick={() => {
              if (editMenuItems?.length) {
                setOpenMenu((prev) => (prev === 'edit' ? null : 'edit'));
              } else {
                onMenuEdit();
              }
            }}
            className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}
          >
            {lang === 'en' ? 'Edit(E)' : '편집(E)'}
          </button>
          {openMenu === 'edit' && editMenuItems?.length ? (
            <div
              role="menu"
              className={`absolute left-0 top-full mt-1 z-40 min-w-[180px] rounded-md border shadow-xl py-1 text-xs font-medium ${dropdownPanelClass}`}
            >
              {editMenuItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    item.onSelect();
                  }}
                  className={`w-full text-left px-3 py-1.5 cursor-pointer transition-colors ${dropdownItemHover} ${
                    item.danger ? 'text-rose-500 font-semibold' : ''
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onMenuView();
          }}
          className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}
        >
          {lang === 'en' ? 'View(V)' : '보기(V)'}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onMenuLanguage();
          }}
          className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}
        >
          {lang === 'en' ? 'Language(L)' : '한/영(L)'}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onMenuHelp();
          }}
          className={`${isLight ? 'hover:bg-black/10' : 'hover:text-white'} cursor-pointer px-1 py-0.5 rounded`}
        >
          {lang === 'en' ? 'Help(H)' : '도움말(H)'}
        </button>
      </div>

      {/* 3. Tab Navigation Header Bar */}
      <div
        role="tablist"
        aria-label={lang === 'en' ? 'Primary sections' : '주요 기능 탭'}
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-2 bg-black/10 border-b border-gray-500/10"
      >
        <button
          type="button"
          role="tab"
          aria-selected={isControlTab}
          onClick={() => setActiveFolder('timer')}
          className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
            isControlTab ? 'bg-[#3b82f6] text-white shadow font-extrabold' : inactiveTabClass
          }`}
        >
          {lang === 'en' ? 'Control' : '간편 제어'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeFolder === 'scheduler'}
          onClick={() => setActiveFolder('scheduler')}
          className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
            activeFolder === 'scheduler' ? 'bg-[#3b82f6] text-white shadow font-extrabold' : inactiveTabClass
          }`}
        >
          {lang === 'en' ? 'Scheduler' : '스케줄러'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeFolder === 'network'}
          onClick={() => setActiveFolder('network')}
          className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
            activeFolder === 'network' ? 'bg-[#3b82f6] text-white shadow font-extrabold' : inactiveTabClass
          }`}
        >
          {lang === 'en' ? 'Lab Fleet 50' : '50대 관제'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeFolder === 'logs'}
          onClick={() => setActiveFolder('logs')}
          className={`py-1.5 rounded text-[13px] font-bold transition-all cursor-pointer ${
            activeFolder === 'logs' ? 'bg-[#3b82f6] text-white shadow font-extrabold' : inactiveTabClass
          }`}
        >
          {lang === 'en' ? 'Logs' : '동작 기록'}
        </button>
      </div>
    </>
  );
};
