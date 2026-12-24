import type { AppLang } from '../i18n';

export interface ScriptTemplateContext {
  lang: AppLang;
  isEn: boolean;
  safeName: string;
  appVersion: string;
}

export interface FirewallPortRule {
  protocol: 'TCP' | 'UDP';
  port: number;
  deleteRunOnceId: string;
}

export const SCRIPT_METADATA = {
  author: 'AhBiYout',
  companyEn: 'Cheongun Information System',
  companyKo: '(주)청운정보시스템',
  companyUrl: 'https://www.cisnet.co.kr',
  githubUrl: 'https://github.com/AhBiYout-all',
  blogUrl: 'https://ahbiyoutvibe.blogspot.com/',
  publisher: 'AhBiYout ((주)청운정보시스템)',
  copyright: 'Copyright (c) 2026 AhBiYout. All rights reserved.',
  innoAppId: '5A8C9B23-7F12-4D39-8C92-E6B3C0F59871',
} as const;

export const NATIVE_DLL_FILES: readonly string[] = [
  'PowerCoreNative.dll',
  'NetBeaconEngine.dll',
  'FirewallNative.dll',
  'SysPowerHook.dll',
  'ScheduleCrypto.dll',
  'DiskFlushNative.dll',
  'AudioDimmerNative.dll',
  'DisplayDdcNative.dll',
  'LowLevelInputIdleNative.dll',
  'CommanderTcpDispatcherNative.dll',
  'CommanderPingScannerNative.dll',
  'PowerExecNative.dll',
];

export const FIREWALL_PORT_RULES: readonly FirewallPortRule[] = [
  { protocol: 'TCP', port: 9988, deleteRunOnceId: 'DelFwRuleTCP' },
  { protocol: 'TCP', port: 9989, deleteRunOnceId: 'DelFwRuleTCP9989' },
  { protocol: 'TCP', port: 9990, deleteRunOnceId: 'DelFwRuleTCP9990' },
  { protocol: 'UDP', port: 9986, deleteRunOnceId: 'DelFwRuleUDP' },
];

export function sanitizeScriptName(desktopName: string): string {
  return desktopName.replace(/[^a-zA-Z0-9_-]/g, '') || 'PowerController';
}

export function createScriptTemplateContext(
  lang: AppLang,
  desktopName: string,
  appVersion: string
): ScriptTemplateContext {
  return {
    lang,
    isEn: lang === 'en',
    safeName: sanitizeScriptName(desktopName),
    appVersion,
  };
}
