import { ThemeType } from '../types';

export interface WebThemeConfig {
  bg: string;
  windowBg: string;
  titleBar: string;
  sidebarBg: string;
  mainAreaBg: string;
  border: string;
  text: string;
  subtext: string;
  accentBg: string;
  statusBarBg: string;
  itemHover: string;
  name: string;
  panelBg: string;
  panelBorder: string;
  inputContainerBg: string;
  inputBox: string;
  btnInactive: string;
  subPanelBg: string;
  presetBtn: string;
  favoritesBoxBg: string;
  logsPanelBg: string;
  logsInnerBg: string;
  logsLineHover: string;
}

export const WEB_THEME_CONFIGS: Record<ThemeType, WebThemeConfig> = {
  dark: {
    bg: 'bg-[#0a0d16] text-[#e1e4ed]',
    windowBg: 'bg-[#181a24] border-[#2d3142]',
    titleBar: 'bg-gradient-to-r from-[#11131a] to-[#1c202d] text-gray-100 border-[#2b2f3d]',
    sidebarBg: 'bg-[#0f111a] border-r border-[#262938]',
    mainAreaBg: 'bg-[#141620]',
    border: 'border-[#2a2d3d]',
    text: 'text-[#e1e4ed]',
    subtext: 'text-gray-400',
    accentBg: 'bg-blue-600 hover:bg-blue-500 text-white',
    statusBarBg: 'bg-[#0d0e15] border-t border-[#1e212f] text-gray-400',
    itemHover: 'hover:bg-[#202436]',
    name: '윈도우 11 Fluent 다크',
    panelBg: 'bg-[#1f2330]',
    panelBorder: 'border-[#2d3142]/80',
    inputContainerBg: 'bg-[#11131a] border-[#2d3142]',
    inputBox: 'bg-black/40 text-white border-gray-700',
    btnInactive: 'bg-[#1a1d29] hover:bg-[#252a3b] text-gray-300 border border-[#2d3142]/65',
    subPanelBg: 'bg-[#181a24] border-[#2d3142]',
    presetBtn: 'border-gray-800 hover:border-blue-500 bg-black/20 hover:text-blue-400 text-gray-300',
    favoritesBoxBg: 'border-gray-800/50 bg-black/15',
    logsPanelBg: 'border-gray-800 bg-[#1a1d29]',
    logsInnerBg: 'bg-black/30',
    logsLineHover: 'hover:bg-zinc-800',
  },
  gray: {
    bg: 'bg-[#1e293b] text-[#f8fafc]',
    windowBg: 'bg-[#334155] border-[#475569] shadow-2xl',
    titleBar: 'bg-gradient-to-r from-[#1e293b] to-[#334155] text-white border-b border-[#475569]',
    sidebarBg: 'bg-[#1e293b] border-r border-[#475569]',
    mainAreaBg: 'bg-[#334155]',
    border: 'border-[#475569]',
    text: 'text-[#f8fafc]',
    subtext: 'text-[#e2e8f0]',
    accentBg: 'bg-[#475569] hover:bg-[#64748b] text-white border border-[#475569]',
    statusBarBg: 'bg-[#1e293b] border-t border-[#475569] text-[#f1f5f9]',
    itemHover: 'hover:bg-[#475569]',
    name: '심플 그레이',
    panelBg: 'bg-[#1e293b]/80',
    panelBorder: 'border-[#475569]',
    inputContainerBg: 'bg-[#0f172a]/40 border-[#475569]',
    inputBox: 'bg-[#1e293b] text-[#f8fafc] border-[#475569]',
    btnInactive: 'bg-[#273142] hover:bg-[#344156] text-slate-100 border border-[#475569]',
    subPanelBg: 'bg-[#242f41] border-[#475569]',
    presetBtn: 'border-[#64748b] hover:border-blue-400 bg-black/30 hover:text-blue-300 text-slate-100 font-medium',
    favoritesBoxBg: 'border-[#475569] bg-black/20',
    logsPanelBg: 'border-[#475569] bg-[#242f41]',
    logsInnerBg: 'bg-[#1e293b]',
    logsLineHover: 'hover:bg-[#334155]',
  },
  white: {
    bg: 'bg-[#f8fafc] text-[#0f172a]',
    windowBg: 'bg-[#ffffff] border-[#cbd5e1] shadow-xl',
    titleBar: 'bg-gradient-to-r from-[#f1f5f9] to-[#e2e8f0] text-[#0f172a] border-b border-[#cbd5e1]',
    sidebarBg: 'bg-[#f1f5f9] border-r border-[#cbd5e1]',
    mainAreaBg: 'bg-[#ffffff]',
    border: 'border-[#cbd5e1]',
    text: 'text-[#0f172a]',
    subtext: 'text-[#475569]',
    accentBg: 'bg-blue-600 hover:bg-blue-700 text-white border border-blue-700',
    statusBarBg: 'bg-[#f1f5f9] border-t border-[#cbd5e1] text-[#334155]',
    itemHover: 'hover:bg-[#f1f5f9]',
    name: '클린 화이트',
    panelBg: 'bg-[#f8fafc]',
    panelBorder: 'border-[#cbd5e1]',
    inputContainerBg: 'bg-white border-[#cbd5e1]',
    inputBox: 'bg-[#ffffff] text-[#0f172a] border-[#cbd5e1] font-semibold',
    btnInactive: 'bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#1e293b] border border-[#cbd5e1] font-medium',
    subPanelBg: 'bg-[#f8fafc] border-[#cbd5e1]',
    presetBtn: 'border-[#cbd5e1] hover:border-blue-600 bg-white hover:text-blue-600 text-[#334155] font-medium',
    favoritesBoxBg: 'border-[#cbd5e1] bg-white',
    logsPanelBg: 'border-[#cbd5e1] bg-white',
    logsInnerBg: 'bg-[#f8fafc]',
    logsLineHover: 'hover:bg-[#f1f5f9]',
  },
  beige: {
    bg: 'bg-[#f5f0e6] text-[#2c2217]',
    windowBg: 'bg-[#faf6ee] border-[#c8bcaa] shadow-xl',
    titleBar: 'bg-gradient-to-r from-[#ebe2d4] to-[#ded4c3] text-[#2c2217] border-b border-[#c8bcaa]',
    sidebarBg: 'bg-[#ebe2d4] border-r border-[#c8bcaa]',
    mainAreaBg: 'bg-[#faf6ee]',
    border: 'border-[#c8bcaa]',
    text: 'text-[#2c2217]',
    subtext: 'text-[#5c4d38]',
    accentBg: 'bg-[#6e5d47] hover:bg-[#584835] text-white border border-[#584835]',
    statusBarBg: 'bg-[#ebe2d4] border-t border-[#c8bcaa] text-[#3d3222]',
    itemHover: 'hover:bg-[#f5f0e6]',
    name: '아늑한 베이지',
    panelBg: 'bg-[#eee7da]',
    panelBorder: 'border-[#c8bcaa]',
    inputContainerBg: 'bg-white border-[#c8bcaa]',
    inputBox: 'bg-[#faf6ee] text-[#2c2217] border-[#c8bcaa] font-bold',
    btnInactive: 'bg-[#e8ded0] hover:bg-[#ded1c0] text-[#3d3222] border border-[#c8bcaa] font-semibold',
    subPanelBg: 'bg-[#f0e8dc] border-[#c8bcaa]',
    presetBtn: 'border-[#c8bcaa] hover:border-[#584835] bg-white hover:text-[#2c2217] text-[#3d3222] font-semibold',
    favoritesBoxBg: 'border-[#c8bcaa] bg-white',
    logsPanelBg: 'border-[#c8bcaa] bg-white',
    logsInnerBg: 'bg-[#faf6ee]',
    logsLineHover: 'hover:bg-[#eee7da]',
  },
};

export function applyWebThemeStyles(newTheme: ThemeType): void {
  document.body.className = '';
  if (newTheme === 'dark') {
    document.body.style.backgroundColor = '#0a0d16';
    document.body.classList.add('dark-mode');
  } else if (newTheme === 'gray') {
    document.body.style.backgroundColor = '#1e293b';
  } else if (newTheme === 'white') {
    document.body.style.backgroundColor = '#f8fafc';
  } else if (newTheme === 'beige') {
    document.body.style.backgroundColor = '#eee6d8';
  }
}
