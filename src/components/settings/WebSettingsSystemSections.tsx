import React from 'react';
import { AlertTriangle, ChevronDown, Download, RefreshCw } from 'lucide-react';
import { APP_VERSION } from '../../types';
import { CompactWidgetDesign } from '../compact/CompactWidgetShared';
import { COMPACT_PREF_BOUNDS } from '../../hooks/useCompactWidgetPrefs';
import { AppLang } from '../../utils/i18n';
import {
  classifyUpdateError,
  type AutoUpdateStatusSnapshot,
} from '../../utils/updateHelpers';
import { isCppWebView2Runtime } from '../../utils/cppWebViewBridge';
import { DEFAULT_ALARM_CLOCK_SETTINGS } from '../../utils/alarmClockHelpers';
import { AlarmClockOptionsCard } from '../AlarmClockOptionsCard';
import type { DraftSettingsState } from '../WebSettingsModal';

export interface WebSettingsSystemSectionsProps {
  draftSettings: DraftSettingsState;
  setDraftSettings: React.Dispatch<React.SetStateAction<DraftSettingsState | null>>;
  lang: AppLang;
  selectLightClass: string;
  autoCheckUpdates: boolean;
  onAutoCheckUpdatesChange?: (enabled: boolean) => void;
  skippedUpdateVersion: string;
  onClearSkippedUpdate?: () => void;
  onOpenUpdateModal?: () => void;
  updateStatus?: AutoUpdateStatusSnapshot;
  masterKeyRequired?: boolean;
  masterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (val: string) => void;
}

export const WebSettingsSystemSections: React.FC<WebSettingsSystemSectionsProps> = ({
  draftSettings,
  setDraftSettings,
  lang,
  selectLightClass,
  autoCheckUpdates,
  onAutoCheckUpdatesChange,
  skippedUpdateVersion,
  onClearSkippedUpdate,
  onOpenUpdateModal,
  updateStatus,
  masterKeyRequired = false,
  masterRecoveryKey = '',
  onMasterRecoveryKeyChange,
}) => {
  const classifiedCheckError = updateStatus?.checkError
    ? classifyUpdateError(updateStatus.checkError, lang === 'en' ? 'en' : 'ko')
    : null;
  const isLightAlarmTheme = draftSettings.theme === 'white' || draftSettings.theme === 'beige';
  const alarmCardBg = isLightAlarmTheme
    ? 'bg-white/75 border-black/10 text-slate-800'
    : 'bg-gray-900/50 border-gray-700/60 text-gray-200';
  const alarmSubtleBtnBg = isLightAlarmTheme
    ? 'bg-white/80 hover:bg-white border-black/15 text-slate-800'
    : 'bg-gray-800 hover:bg-gray-700 border-gray-700 text-gray-200';
  return (
    <>
      {/* 3. Compact Floating Widget Designs & Size Controls */}
      <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <span className="text-[13.5px] font-bold text-indigo-400 flex items-center gap-1">
          {lang === 'en' ? 'Compact Widget Style & Size' : '컴팩트 위젯 디자인 및 크기 조절'}
        </span>

        <div className="flex flex-col gap-1">
          <span className="text-[13.5px] text-gray-400">
            {lang === 'en' ? 'Window Style (Pull-down)' : '창 디자인 스타일 (드롭다운 / 풀다운)'}
          </span>
          <div className="relative">
            <select
              value={draftSettings.widgetDesign}
              onChange={(e) =>
                setDraftSettings({
                  ...draftSettings,
                  widgetDesign: e.target.value as CompactWidgetDesign,
                })
              }
              className="w-full bg-gray-800/90 border border-gray-700 hover:border-indigo-500/70 rounded-lg px-3 py-2 text-xs font-bold text-gray-200 appearance-none focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer pr-8 shadow-inner"
            >
              <option value="standard" className="bg-gray-900">
                {lang === 'en' ? 'Neon Ring (Circular Indicator)' : '네온 링 (원형 인디케이터)'}
              </option>
              <option value="minimal_bar" className="bg-gray-900">
                {lang === 'en' ? 'Slim Bar (Ultra Compact)' : '슬림 바 (초소형 바)'}
              </option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-1">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Widget Width' : '상단창 너비'}</span>
          <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
            <input
              type="range"
              min={COMPACT_PREF_BOUNDS.widgetWidth[0]}
              max={COMPACT_PREF_BOUNDS.widgetWidth[1]}
              step={10}
              value={draftSettings.widgetWidth}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, widgetWidth: parseInt(e.target.value, 10) })
              }
              className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
            <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">
              {draftSettings.widgetWidth}px
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Clock Font Size' : '시계 글자 크기'}</span>
          <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
            <input
              type="range"
              min={COMPACT_PREF_BOUNDS.clockFontSize[0]}
              max={COMPACT_PREF_BOUNDS.clockFontSize[1]}
              step={1}
              value={draftSettings.clockFontSize}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, clockFontSize: parseInt(e.target.value, 10) })
              }
              className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
            <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">
              {draftSettings.clockFontSize}px
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Timer Font Size' : '타이머 글자 크기'}</span>
          <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
            <input
              type="range"
              min={COMPACT_PREF_BOUNDS.timerFontSize[0]}
              max={COMPACT_PREF_BOUNDS.timerFontSize[1]}
              step={2}
              value={draftSettings.timerFontSize}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, timerFontSize: parseInt(e.target.value, 10) })
              }
              className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
            <span className="font-mono text-indigo-400 font-bold text-[13.5px] shrink-0 w-9 text-right">
              {draftSettings.timerFontSize}px
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-1">
          <span className="text-[13.5px] text-gray-400">
            {lang === 'en' ? 'Show Clock in Widget' : '위젯 내 현재 시간표시'}
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draftSettings.showCurrentTimeCompact}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, showCurrentTimeCompact: e.target.checked })
              }
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Widget Opacity' : '위젯 투명도'}</span>
          <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
            <input
              type="range"
              min={COMPACT_PREF_BOUNDS.widgetOpacity[0]}
              max={COMPACT_PREF_BOUNDS.widgetOpacity[1]}
              step={5}
              value={draftSettings.widgetOpacity}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, widgetOpacity: parseInt(e.target.value, 10) })
              }
              className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
            <span className="font-mono text-blue-500 font-bold text-[13.5px] shrink-0 w-9 text-right">
              {draftSettings.widgetOpacity}%
            </span>
          </div>
        </div>
      </div>

      {/* 4. Window opacity & Font settings */}
      <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <span className="text-[13.5px] font-bold text-rose-400 flex items-center gap-1">
          {lang === 'en' ? 'Main Window settings' : '메인창 설정'}
        </span>
        <div className="flex items-center justify-between gap-4 mt-1">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Window Opacity' : '창 투명도'}</span>
          <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
            <input
              type="range"
              min={COMPACT_PREF_BOUNDS.mainOpacity[0]}
              max={COMPACT_PREF_BOUNDS.mainOpacity[1]}
              step={5}
              value={draftSettings.mainOpacity}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, mainOpacity: parseInt(e.target.value, 10) })
              }
              className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
            <span className="font-mono text-indigo-500 font-bold text-[13.5px] shrink-0 w-9 text-right">
              {draftSettings.mainOpacity}%
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Font Family' : '폰트 선택'}</span>
          <select
            value={draftSettings.selectedFont}
            onChange={(e) => setDraftSettings({ ...draftSettings, selectedFont: e.target.value })}
            className="bg-gray-800 text-gray-300 text-[13.5px] rounded px-1.5 py-1 border border-gray-700 focus:outline-none focus:border-blue-500"
          >
            <option value="font-sans">Inter (Sans-Serif)</option>
            <option value="font-segoe">{lang === 'en' ? 'Segoe UI (Windows System)' : 'Segoe UI (윈도우 기본)'}</option>
            <option value="font-malgun">{lang === 'en' ? 'Malgun Gothic (Windows)' : '맑은 고딕 (윈도우 기본)'}</option>
            <option value="font-mono">JetBrains Mono (Mono)</option>
          </select>
        </div>
      </div>

      {/* 5. Reservation Alert Settings */}
      <div className="flex flex-col gap-2.5 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <span className="text-[13.5px] font-bold text-amber-400 flex items-center gap-1">
          {lang === 'en' ? 'Reservation Warning Delay' : '예약작업 안내 대기 시간'}
        </span>
        <div className="flex items-center justify-between gap-4 mt-1">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Warning Countdown' : '안내 대기시간'}</span>
          <select
            value={draftSettings.graceSeconds}
            onChange={(e) =>
              setDraftSettings({ ...draftSettings, graceSeconds: parseInt(e.target.value, 10) })
            }
            className="bg-gray-800 text-gray-300 text-[13.5px] rounded px-1.5 py-1 border border-gray-700 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="0">0{lang === 'en' ? ' seconds (Immediate)' : '초 (즉시)'}</option>
            <option value="5">5{lang === 'en' ? ' seconds' : '초'}</option>
            <option value="10">10{lang === 'en' ? ' seconds' : '초'}</option>
            <option value="20">20{lang === 'en' ? ' seconds' : '초'}</option>
            <option value="30">30{lang === 'en' ? ' seconds' : '초'}</option>
            <option value="60">1{lang === 'en' ? ' minute' : '분'}</option>
            <option value="180">3{lang === 'en' ? ' minutes' : '분'}</option>
            <option value="300">5{lang === 'en' ? ' minutes' : '분'}</option>
          </select>
        </div>
      </div>

      {/* 6. Force Close Running Apps Flag (/f Parameter) */}
      <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <span className="text-[13.5px] font-bold text-rose-400 flex items-center gap-1">
          {lang === 'en'
            ? 'Force Close Running Programs (/f Parameter)'
            : '실행 중인 프로그램 강제 종료 (/f 파라미터)'}
        </span>
        <p className="text-[13.5px] text-gray-400 leading-relaxed">
          {lang === 'en'
            ? 'Appends Windows /f parameter to system shutdown/restart. Forces running apps or unsaved prompt dialogs to close without freezing or halting the power action. (Default: Enabled)'
            : '컴퓨터 종료/재시작 시 저장 확인 창이나 응답 없는 프로그램이 있더라도 시스템 제어가 중단되지 않도록 Windows /f 파라미터를 강제 적용합니다. (기본: 옵션 활성화 상태)'}
        </p>
        <label className="flex items-center gap-2 cursor-pointer mt-0.5">
          <input
            type="checkbox"
            checked={draftSettings.forceCloseEnabled}
            onChange={(e) =>
              setDraftSettings({ ...draftSettings, forceCloseEnabled: e.target.checked })
            }
            className="rounded border-gray-600 text-rose-600 focus:ring-0 cursor-pointer"
          />
          <span className="text-[13.5px] text-gray-200 font-semibold">
            {lang === 'en'
              ? 'Enable Force Close (/f) by default'
              : '실행 중인 프로그램 강제 종료 (/f) 활성화 (기본 권장)'}
          </span>
        </label>
      </div>

      {/* 7. Auto-Lock Desktop Session on Idle */}
      <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1">
            {lang === 'en'
              ? 'Auto-Lock Desktop on Idle (Timer Running)'
              : '타이머 가동 중 유휴 시 자동 화면 잠금'}
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={draftSettings.idleLockEnabled}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, idleLockEnabled: e.target.checked })
              }
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>
        <p className="text-[12.5px] text-gray-400 leading-relaxed">
          {lang === 'en'
            ? 'Automatically locks the desktop session (Win + L) if no user input (mouse/keyboard) is detected for the specified timeout while a timer is active. Real OS locking runs in the Windows desktop app (PowerController.exe); web preview only shows a notice.'
            : '타이머 또는 전원 예약이 가동 중일 때 지정된 시간 동안 마우스/키보드 입력이 없으면 윈도우 세션을 자동으로 잠급니다(Win + L). 실제 OS 화면 잠금은 Windows 데스크톱 앱(PowerController.exe)에서만 동작하며, 웹 미리보기에서는 안내 알림만 표시됩니다.'}
        </p>
        <div className="flex items-center justify-between gap-4 mt-1 pt-1 border-t border-gray-500/10">
          <span className="text-[13.5px] text-gray-400">{lang === 'en' ? 'Idle Timeout' : '유휴 감지 시간'}</span>
          <select
            value={draftSettings.idleLockMinutes}
            onChange={(e) =>
              setDraftSettings({ ...draftSettings, idleLockMinutes: parseInt(e.target.value, 10) })
            }
            disabled={!draftSettings.idleLockEnabled}
            className={`${selectLightClass} text-[13.5px] rounded px-2 py-1 border focus:outline-none focus:border-blue-500 cursor-pointer ${
              !draftSettings.idleLockEnabled ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          >
            <option value="1">1{lang === 'en' ? ' minute' : '분'}</option>
            <option value="2">2{lang === 'en' ? ' minutes' : '분'}</option>
            <option value="3">3{lang === 'en' ? ' minutes' : '분'}</option>
            <option value="5">5{lang === 'en' ? ' minutes' : '분 (기본)'}</option>
            <option value="10">10{lang === 'en' ? ' minutes' : '분'}</option>
            <option value="15">15{lang === 'en' ? ' minutes' : '분'}</option>
            <option value="30">30{lang === 'en' ? ' minutes' : '분'}</option>
          </select>
        </div>
      </div>

      {/* 7-1. Screen-Top Alarm Clock Options (Web mode re-enable & layout) */}
      {!isCppWebView2Runtime() && (
        <AlarmClockOptionsCard
          settings={draftSettings.alarmClockSettings ?? DEFAULT_ALARM_CLOCK_SETTINGS}
          onChange={(next) =>
            setDraftSettings({ ...draftSettings, alarmClockSettings: next })
          }
          L={(ko, en) => (lang === 'en' ? en : ko)}
          isLight={isLightAlarmTheme}
          panelBg="bg-black/10 dark:bg-white/5 border-gray-500/10"
          cardBg={alarmCardBg}
          primaryText={isLightAlarmTheme ? 'text-slate-800' : 'text-gray-100'}
          secondaryText={isLightAlarmTheme ? 'text-slate-500' : 'text-gray-400'}
          subtleDivider={isLightAlarmTheme ? 'border-black/10' : 'border-gray-500/15'}
          subtleBtnBg={alarmSubtleBtnBg}
          title={lang === 'en' ? 'Screen-Top Alarm Clock' : '화면 상단 알람 시계 설정'}
        />
      )}

      {/* 8. Network Remote Security */}
      <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-cyan-400 flex items-center gap-1">
            {lang === 'en' ? 'Network Remote Security (TCP 9988)' : '네트워크 원격 제어 보안 (TCP 9988)'}
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={draftSettings.networkReceiveEnabled}
              onChange={(e) =>
                setDraftSettings({ ...draftSettings, networkReceiveEnabled: e.target.checked })
              }
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-cyan-600"></div>
          </label>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[12px] text-gray-400">
            {lang === 'en'
              ? 'Update Site Secret (HMAC-SHA256, 8+ chars)'
              : '사이트 시크릿 변경 (HMAC-SHA256 검증용, 8자+)'}
          </span>
          <input
            type="password"
            value={draftSettings.hostAuthToken}
            onChange={(e) => setDraftSettings({ ...draftSettings, hostAuthToken: e.target.value })}
            aria-label={lang === 'en' ? 'Update Site Secret' : '사이트 시크릿 변경'}
            placeholder={
              lang === 'en'
                ? 'Enter 8+ chars to rotate (leave blank to keep)'
                : '변경 시 8자+ 입력 (비워두면 기존 키 유지)'
            }
            className={`w-full ${selectLightClass} text-xs font-mono rounded px-2.5 py-1.5 border focus:outline-none focus:border-cyan-500`}
          />
        </div>
        {!isCppWebView2Runtime() && masterKeyRequired && onMasterRecoveryKeyChange && (
          <div className="flex flex-col gap-1 pt-1">
            <span className="text-[12px] text-amber-400 font-semibold">
              {lang === 'en' ? 'Operator Confirm Key (Required)' : '관리자 확인 키 (필수)'}
            </span>
            <input
              type="password"
              value={masterRecoveryKey}
              onChange={(e) => onMasterRecoveryKeyChange(e.target.value)}
              aria-label={lang === 'en' ? 'Operator confirm key' : '관리자 확인 키'}
              placeholder={
                lang === 'en'
                  ? 'Enter server POWERCONTROLLER_MASTER_KEY'
                  : '서버 POWERCONTROLLER_MASTER_KEY 입력'
              }
              className={`w-full ${selectLightClass} text-xs font-mono rounded px-2.5 py-1.5 border focus:outline-none focus:border-cyan-500`}
            />
          </div>
        )}
      </div>

      {/* 9. GitHub Live Updates & Auto-Check */}
      {(onAutoCheckUpdatesChange || onOpenUpdateModal) && (
        <div className="flex flex-col gap-2 p-3 bg-black/10 dark:bg-white/5 rounded-xl border border-gray-500/10">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-bold text-blue-400 flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" />
              <span>
                {lang === 'en' ? 'GitHub Live Updates & Auto-Check' : 'GitHub 실시간 업데이트 및 자동 확인'}
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {updateStatus?.isChecking && (
                <span className="text-[10.5px] font-semibold text-blue-400 flex items-center gap-1">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>{lang === 'en' ? 'Checking...' : '확인 중...'}</span>
                </span>
              )}
              {!updateStatus?.isChecking && updateStatus?.hasUpdate && updateStatus.latestTag && (
                <span className="text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {updateStatus.latestTag}
                </span>
              )}
              <span className="text-[11px] font-mono tabular-nums font-bold text-blue-400">
                v{APP_VERSION}
              </span>
            </div>
          </div>
          {classifiedCheckError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-[11px] text-rose-300 flex flex-col gap-0.5"
            >
              <div className="flex items-center gap-1.5 font-bold text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{classifiedCheckError.title}</span>
              </div>
              <span className="text-rose-200/90 leading-snug break-words">
                {classifiedCheckError.detail}
              </span>
              {classifiedCheckError.hint && (
                <span className="text-rose-200/75 leading-snug">{classifiedCheckError.hint}</span>
              )}
            </div>
          )}
          {updateStatus?.manifestWarning && !classifiedCheckError && (
            <div
              role="status"
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-300 flex items-start gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="leading-snug break-words">{updateStatus.manifestWarning}</span>
            </div>
          )}
          {onAutoCheckUpdatesChange && (
            <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
              <span className="text-[12px] text-gray-400 leading-snug">
                {lang === 'en'
                  ? 'Auto-check on startup (asks user confirmation before self-update)'
                  : '시작 시 자동 확인 (새 버전 감지 시 사용자 확인 후 셀프 업데이트)'}
              </span>
              <input
                type="checkbox"
                checked={autoCheckUpdates}
                onChange={(e) => onAutoCheckUpdatesChange(e.target.checked)}
                className="rounded cursor-pointer shrink-0"
              />
            </label>
          )}
          {skippedUpdateVersion && onClearSkippedUpdate && (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-gray-400 tabular-nums">
                {lang === 'en'
                  ? `Skipped version: ${skippedUpdateVersion}`
                  : `건너뛴 버전: ${skippedUpdateVersion}`}
              </span>
              <button
                type="button"
                onClick={onClearSkippedUpdate}
                className="px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 text-[10.5px] font-semibold cursor-pointer"
              >
                {lang === 'en' ? 'Reset' : '초기화'}
              </button>
            </div>
          )}
          {onOpenUpdateModal && (
            <button
              type="button"
              disabled={Boolean(updateStatus?.isChecking)}
              onClick={onOpenUpdateModal}
              className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {updateStatus?.isChecking ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {updateStatus?.isChecking
                  ? lang === 'en'
                    ? 'Checking for Updates...'
                    : '업데이트 확인 중...'
                  : lang === 'en'
                  ? 'Check for Updates & Open Release Notes'
                  : '업데이트 확인 및 릴리스 노트 열기'}
              </span>
            </button>
          )}
        </div>
      )}
    </>
  );
};
