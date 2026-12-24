import React from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Bell,
  Download,
  FileText,
  KeyRound,
  Minimize2,
  Power,
  Settings,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { APP_VERSION, LabDevice, LicenseInfo } from '../types';
import { AppLang } from '../utils/i18n';
import { isCppWebView2Runtime, NativeAppRole, postCppHostRpc } from '../utils/cppWebViewBridge';
import { PowerControllerLogo } from './PowerControllerLogo';
import type { DesktopWindowType } from './DesktopAppView';
import type { SoundEffectTrigger } from './DesktopControlTab';

export interface DesktopTopToolbarProps {
  L: (ko: string, en: string) => string;
  isEn: boolean;
  isLight: boolean;
  currentLang: AppLang;
  internalLangSource: 'auto' | 'manual';
  onLangSwitch: (lang: AppLang) => void;
  lockedRole?: NativeAppRole | null;
  activeApp: DesktopWindowType;
  onSelectApp: (app: DesktopWindowType) => void;
  isNativeRuntime?: boolean;
  isWebAvailable?: boolean;
  onSwitchToWeb?: () => void;
  labDevices: LabDevice[];
  battery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
  effectiveEcoActive: boolean;
  currentSoundVolume: number;
  prevSoundVolume: number;
  onToggleMuteAll: () => void;
  onOpenSettingsModal: () => void;
  hasUpdate: boolean;
  updateBannerDismissed: boolean;
  onDismissUpdateBanner: () => void;
  latestRelease: { tagName: string } | null;
  isCheckingUpdates: boolean;
  onCheckUpdate: () => void;
  onOpenUpdateModal: () => void;
  licenseInfo?: LicenseInfo;
  onOpenCommercialLicense?: () => void;
  onOpenLicense?: () => void;
  playSoundEffect: (trigger: SoundEffectTrigger) => void;
  titleBarBg: string;
  panelBg: string;
  headerChipBg: string;
  subtleBtnBg: string;
  primaryText: string;
  secondaryText: string;
}

export const DesktopTopToolbar: React.FC<DesktopTopToolbarProps> = ({
  L,
  isEn,
  isLight,
  currentLang,
  internalLangSource,
  onLangSwitch,
  lockedRole,
  activeApp,
  onSelectApp,
  isNativeRuntime,
  isWebAvailable,
  onSwitchToWeb,
  labDevices,
  battery,
  effectiveEcoActive,
  currentSoundVolume,
  prevSoundVolume,
  onToggleMuteAll,
  onOpenSettingsModal,
  hasUpdate,
  updateBannerDismissed,
  onDismissUpdateBanner,
  latestRelease,
  isCheckingUpdates,
  onCheckUpdate,
  onOpenUpdateModal,
  licenseInfo,
  onOpenCommercialLicense,
  onOpenLicense,
  playSoundEffect,
  titleBarBg,
  panelBg,
  headerChipBg,
  subtleBtnBg,
  primaryText,
  secondaryText,
}) => {
  return (
    <>
      {hasUpdate && !updateBannerDismissed && latestRelease && (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-700 text-white px-4 py-1.5 text-xs flex items-center justify-between border-b border-emerald-600 z-40"
        >
          <div className="flex items-center gap-2 font-semibold tabular-nums">
            <Bell className="w-3.5 h-3.5 shrink-0" />
            <span>
              {L(
                `새 업데이트 감지됨: ${latestRelease.tagName} (현재 v${APP_VERSION}) — 확인 후 셀프 업데이트를 진행할 수 있습니다.`,
                `New release available: ${latestRelease.tagName} (Current v${APP_VERSION}) — confirm to run self-update.`
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenUpdateModal}
              className="px-2.5 py-0.5 rounded bg-white text-emerald-800 font-bold hover:bg-slate-100 cursor-pointer text-[11px] whitespace-nowrap"
            >
              {L('업데이트 확인 / 설치', 'Review & Update')}
            </button>
            <button
              type="button"
              onClick={onDismissUpdateBanner}
              className="p-1 rounded hover:bg-white/20 text-white/90 cursor-pointer"
              title={L('닫기', 'Dismiss')}
              aria-label={L('업데이트 알림 닫기', 'Dismiss update banner')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Unified 4-Theme Top Application Toolbar */}
      <header className={`border-b px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs ${titleBarBg}`}>
        <div className="flex items-center gap-2.5 shrink-0">
          <PowerControllerLogo
            role={lockedRole === 'scheduler' || activeApp === 'network' || activeApp === 'devices' ? 'scheduler' : 'client'}
            className="w-6 h-6 shrink-0"
          />
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className={`font-bold text-[13px] ${primaryText}`}>
              {lockedRole === 'scheduler' || activeApp === 'network'
                ? 'PowerNetworkScheduler'
                : activeApp === 'devices'
                ? 'DeviceController'
                : activeApp === 'injector'
                ? 'ScheduleInjector'
                : 'PowerController'}
            </span>
            <span className={`font-mono tabular-nums text-[11px] ${secondaryText}`}>
              v{APP_VERSION}
            </span>
          </div>
        </div>

        {/* Center Zone: Role-Locked Telemetry (Scheduler only) OR 2-App Preview Switcher */}
        {lockedRole === 'scheduler' ? (
          <div className="flex items-center gap-4 text-xs tabular-nums whitespace-nowrap">
            <span className={secondaryText}>
              {L('등록 단말', 'Fleet')}{' '}
              <strong className={primaryText}>{labDevices.length}</strong>
            </span>
            <span className={`font-semibold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
              {L('온라인', 'Online')} {labDevices.filter(d => d.status === 'online').length}
            </span>
            <span className={secondaryText}>
              {L('오프라인', 'Offline')} {labDevices.filter(d => d.status === 'offline').length}
            </span>
            <span className={`hidden lg:inline font-mono text-[11px] ${secondaryText}`}>
              TCP 9988/9989 · UDP 9986
            </span>
          </div>
        ) : lockedRole === 'client' ? null : (
          <div
            role="group"
            aria-label={L('앱 화면 전환', 'Switch application view')}
            className={`flex items-center gap-1 p-0.5 rounded border flex-wrap ${panelBg}`}
          >
            <button
              type="button"
              aria-pressed={activeApp === 'main'}
              onClick={() => {
                onSelectApp('main');
                playSoundEffect('buttonClick');
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeApp === 'main'
                  ? 'bg-blue-600 text-white font-bold'
                  : `${secondaryText} hover:opacity-80`
              }`}
            >
              <Power className="w-3 h-3" />
              <span>{L('메인 앱 (일반용)', 'PowerController')}</span>
            </button>
            <button
              type="button"
              aria-pressed={activeApp === 'network' || activeApp === 'devices'}
              onClick={() => {
                onSelectApp('network');
                playSoundEffect('buttonClick');
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeApp === 'network' || activeApp === 'devices'
                  ? 'bg-blue-600 text-white font-bold'
                  : `${secondaryText} hover:opacity-80`
              }`}
            >
              <Wifi className="w-3 h-3" />
              <span>{L('네트워크 관제 앱 (관리용)', 'PowerNetworkScheduler')}</span>
            </button>
          </div>
        )}

        {/* Right Utility Actions */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {battery && lockedRole !== 'scheduler' && activeApp !== 'network' && (
            <div
              className={`flex items-center gap-1.5 px-2 py-1 border rounded whitespace-nowrap text-[11px] font-mono tabular-nums ${headerChipBg}`}
              title={
                isEn
                  ? `Battery: ${battery.level}% (${battery.charging ? 'Charging' : 'On Battery'})`
                  : `배터리 상태: ${battery.level}% (${battery.charging ? '충전 중' : '배터리 사용 중'})`
              }
            >
              {battery.charging ? (
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
              ) : battery.level <= 20 ? (
                <BatteryLow className="w-3.5 h-3.5 text-rose-500" />
              ) : battery.level <= 60 ? (
                <BatteryMedium className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <BatteryFull className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span className="font-bold">{battery.level}%</span>
              <span className={secondaryText}>
                {battery.charging ? L('충전', 'AC') : L('배터리', 'Bat')}
              </span>
              {effectiveEcoActive && (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-sans font-bold">
                  {L('절전', 'ECO')}
                </span>
              )}
            </div>
          )}

          {/* Language Switcher */}
          <div
            className={`flex items-center border rounded p-0.5 ${headerChipBg}`}
            title={
              internalLangSource === 'auto'
                ? L('브라우저 기본 언어 자동 감지됨', 'Auto-detected from browser locale')
                : L('수동 선택된 언어', 'Manually selected language')
            }
          >
            <button
              type="button"
              aria-pressed={currentLang === 'ko'}
              onClick={() => onLangSwitch('ko')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                currentLang === 'ko' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              KO
            </button>
            <button
              type="button"
              aria-pressed={currentLang === 'en'}
              onClick={() => onLangSwitch('en')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                currentLang === 'en' ? 'bg-blue-600 text-white' : secondaryText
              }`}
            >
              EN
            </button>
          </div>

          {/* Sound Volume & Explicit Settings Button (visible in non-main apps like PowerNetworkScheduler) */}
          {activeApp !== 'main' && (
            <button
              type="button"
              onClick={() => {
                playSoundEffect('buttonClick');
                onOpenSettingsModal();
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 border rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              title={L('환경설정, 테마 및 알림음 설정 열기', 'Open Settings, Theme & Alert Audio')}
            >
              <Settings className="w-3.5 h-3.5 text-blue-500" />
              <span>{L('설정', 'Settings')}</span>
              <span className={`font-mono font-bold tabular-nums text-[10.5px] ${secondaryText}`}>
                {currentSoundVolume}%
              </span>
            </button>
          )}

          {/* Mute Toggle */}
          <button
            type="button"
            aria-pressed={currentSoundVolume === 0}
            onClick={onToggleMuteAll}
            className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 border whitespace-nowrap ${
              currentSoundVolume === 0
                ? isLight
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                : subtleBtnBg
            }`}
            title={
              currentSoundVolume === 0
                ? L(`음소거 해제 (${prevSoundVolume}% 복원)`, `Unmute (${prevSoundVolume}%)`)
                : L('모든 효과음 즉시 음소거 (0%)', 'Mute all sounds (0%)')
            }
          >
            {currentSoundVolume === 0 ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-500" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
            )}
            <span>{currentSoundVolume === 0 ? L('음소거 해제', 'Unmute') : L('음소거', 'Mute')}</span>
          </button>

          {/* Update Check */}
          <button
            type="button"
            onClick={() => {
              if (!latestRelease && !isCheckingUpdates) onCheckUpdate();
              onOpenUpdateModal();
            }}
            className={`px-2.5 py-1 text-white font-bold rounded flex items-center gap-1 transition-colors text-[11px] cursor-pointer whitespace-nowrap ${
              hasUpdate ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-blue-600 hover:bg-blue-500'
            }`}
            title={L('최신 버전 및 업데이트 확인', 'Check for updates')}
          >
            <Download className="w-3 h-3" />
            <span>{hasUpdate ? L('새 업데이트', 'Update Ready') : L('업데이트', 'Updates')}</span>
          </button>

          {/* Admin/Commercial License & EULA & Web Switcher — Hidden from regular PowerController users */}
          {activeApp !== 'main' && lockedRole !== 'client' && onOpenCommercialLicense && (
            <button
              type="button"
              onClick={onOpenCommercialLicense}
              className={`px-2 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] font-bold cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                isLight
                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                  : 'bg-amber-600/15 hover:bg-amber-600/25 text-amber-300 border-amber-500/35'
              }`}
              title={L('상용 라이선스(HWID) 및 v3.0 보안 센터', 'Commercial HWID License & v3.0 Security')}
            >
              <KeyRound className="w-3 h-3 text-amber-500" />
              <span>
                {licenseInfo
                  ? `${licenseInfo.tier} (${licenseInfo.maxSeats === 0 ? '∞' : licenseInfo.maxSeats})`
                  : 'v3.0 License'}
              </span>
            </button>
          )}

          {activeApp !== 'main' && lockedRole !== 'client' && onOpenLicense && (
            <button
              type="button"
              onClick={onOpenLicense}
              className={`px-2 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
            >
              <FileText className="w-3 h-3 text-emerald-500" />
              <span>{L('약관', 'EULA')}</span>
            </button>
          )}

          {activeApp !== 'main' && lockedRole !== 'client' && !isNativeRuntime && isWebAvailable && onSwitchToWeb && (
            <button
              type="button"
              onClick={onSwitchToWeb}
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded transition-colors flex items-center gap-1 text-[11px] cursor-pointer whitespace-nowrap"
            >
              <span>{L('웹 대시보드', 'Web View')}</span>
            </button>
          )}

          {(isNativeRuntime || isCppWebView2Runtime()) && (
            <button
              type="button"
              onClick={() => {
                playSoundEffect('buttonClick');
                postCppHostRpc('window_action', { action: 'hide_to_tray' });
              }}
              className={`px-2 py-1 rounded border flex items-center gap-1 transition-colors text-[11px] font-semibold cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
              title={L('시스템 트레이로 최소화 (백그라운드 유지)', 'Hide Window to System Tray')}
            >
              <Minimize2 className="w-3 h-3" />
              <span>{L('트레이', 'Tray')}</span>
            </button>
          )}
        </div>
      </header>
    </>
  );
};
