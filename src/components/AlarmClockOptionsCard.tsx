import React from 'react';
import { AlarmClock, Monitor, RotateCcw } from 'lucide-react';
import {
  DEFAULT_ALARM_CLOCK_SETTINGS,
  type AlarmClockDisplayMode,
  type AlarmClockPosition,
  type AlarmClockSettings,
  type AlarmClockSize,
} from '../utils/alarmClockHelpers';
import { isCppWebView2Runtime } from '../utils/cppWebViewBridge';

export interface AlarmClockOptionsCardProps {
  settings: AlarmClockSettings;
  onChange: (next: AlarmClockSettings) => void;
  L: (ko: string, en: string) => string;
  isLight: boolean;
  panelBg: string;
  cardBg: string;
  primaryText: string;
  secondaryText: string;
  subtleDivider: string;
  subtleBtnBg: string;
  title?: string;
}

export const AlarmClockOptionsCard: React.FC<AlarmClockOptionsCardProps> = ({
  settings,
  onChange,
  L,
  isLight,
  panelBg,
  cardBg,
  primaryText,
  secondaryText,
  subtleDivider,
  subtleBtnBg,
  title,
}) => {
  const update = (patch: Partial<AlarmClockSettings>) => onChange({ ...settings, ...patch });
  const isDesktopRuntime = isCppWebView2Runtime();

  return (
    <div className={`p-3 rounded-lg border space-y-2.5 ${panelBg}`}>
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b ${subtleDivider}`}>
        <div className="space-y-0.5">
          <span className={`font-bold flex items-center gap-1.5 ${primaryText}`}>
            <AlarmClock className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>{title || L('데스크탑 상단 알람 시계', 'Desktop-Top Alarm Clock')}</span>
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                isLight ? 'bg-blue-50 text-blue-700' : 'bg-blue-500/15 text-blue-300'
              }`}
            >
              <Monitor className="w-2.5 h-2.5" />
              {isDesktopRuntime ? L('OS 데스크탑 상단 독립 창', 'Native Desktop Top') : L('화면 최상단 바', 'Screen Top')}
            </span>
          </span>
          <p className={`text-[10.5px] ${secondaryText}`}>
            {isDesktopRuntime
              ? L(
                  '앱 내부가 아닌 Windows 데스크탑 최상단 독립 오버레이로 동작합니다 (트레이 최소화 시에도 유지 · 더블클릭 앱 열기 · 드래그 이동).',
                  'Operates outside the app at the top of the Windows desktop (stays visible when minimized · double-click opens app · drag to move).'
                )
              : L(
                  '앱 창 내부 탭 바가 아닌 브라우저 화면 최상단 오버레이로 동작합니다 (PC 설치 버전에서는 Windows 데스크탑 최상단에 고정됩니다).',
                  'Operates at the top of the screen outside the tab bar (runs as a native Windows desktop-top overlay in PC builds).'
                )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_ALARM_CLOCK_SETTINGS })}
            className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${subtleBtnBg}`}
            title={L('기본 설정 복원', 'Reset defaults')}
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>{L('초기화', 'Reset')}</span>
          </button>
          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => update({ enabled: e.target.checked })}
              className="rounded cursor-pointer"
            />
            <span className={settings.enabled ? (isLight ? 'text-blue-700' : 'text-blue-400') : secondaryText}>
              {settings.enabled ? L('표시 중', 'On') : L('숨김', 'Off')}
            </span>
          </label>
        </div>
      </div>

      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] ${!settings.enabled ? 'opacity-55' : ''}`}>
        <div className={`p-2.5 rounded border space-y-1.5 ${cardBg}`}>
          <span className={`block text-[10.5px] font-bold ${primaryText}`}>
            {L('표시 항목', 'Display Items')}
          </span>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.use24Hour}
                onChange={(e) => update({ use24Hour: e.target.checked })}
                className="rounded cursor-pointer"
              />
              <span>{L('24시간제', '24-hour')}</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showSeconds}
                onChange={(e) => update({ showSeconds: e.target.checked })}
                className="rounded cursor-pointer"
              />
              <span>{L('초 표시', 'Seconds')}</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showDate}
                onChange={(e) => update({ showDate: e.target.checked })}
                className="rounded cursor-pointer"
              />
              <span>{L('날짜/요일', 'Date')}</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showCountdown}
                onChange={(e) => update({ showCountdown: e.target.checked })}
                className="rounded cursor-pointer"
              />
              <span>{L('카운트다운', 'Countdown')}</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showNextAlarm}
                onChange={(e) => update({ showNextAlarm: e.target.checked })}
                className="rounded cursor-pointer"
              />
              <span>{L('다음 알람', 'Next Alarm')}</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.alarmFlash}
                onChange={(e) => update({ alarmFlash: e.target.checked })}
                className="rounded cursor-pointer"
              />
              <span>{L('마감 강조', 'Alert Flash')}</span>
            </label>
          </div>
        </div>

        <div className={`p-2.5 rounded border space-y-2 ${cardBg}`}>
          <div className="space-y-1">
            <span className={`block text-[10.5px] font-bold ${primaryText}`}>
              {L('데스크탑 배치 위치', 'Desktop Top Anchor & Position')}
            </span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'desktop-top', label: L('데스크탑 상단 고정', 'Desktop Top Bar') },
                  { id: 'floating', label: L('모서리 자유 배치', 'Corner Float') },
                ] as Array<{ id: AlarmClockDisplayMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    update({
                      displayMode: m.id,
                      position:
                        m.id === 'desktop-top' && settings.position.startsWith('bottom')
                          ? 'top-center'
                          : settings.position,
                    })
                  }
                  className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${
                    (settings.displayMode === 'docked' ? 'desktop-top' : settings.displayMode) === m.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : subtleBtnBg
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { id: 'top-left', label: L('좌상', 'TL'), mode: 'desktop-top' as const },
                  { id: 'top-center', label: L('상단중앙', 'Top'), mode: 'desktop-top' as const },
                  { id: 'top-right', label: L('우상', 'TR'), mode: 'desktop-top' as const },
                  { id: 'bottom-left', label: L('좌하', 'BL'), mode: 'floating' as const },
                  { id: 'bottom-right', label: L('우하', 'BR'), mode: 'floating' as const },
                ] as Array<{ id: AlarmClockPosition; label: string; mode: AlarmClockDisplayMode }>
              ).map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => update({ position: pos.id, displayMode: pos.mode })}
                  className={`px-1 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                    settings.position === pos.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : subtleBtnBg
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 items-center">
            <div className="space-y-1">
              <span className={`block text-[10.5px] font-semibold ${secondaryText}`}>
                {L('시계 크기', 'Size')}
              </span>
              <div className="flex gap-1">
                {(['sm', 'md', 'lg'] as AlarmClockSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => update({ size: sz })}
                    className={`flex-1 py-0.5 rounded border text-[10px] font-bold uppercase cursor-pointer ${
                      settings.size === sz
                        ? 'bg-blue-600 text-white border-blue-600'
                        : subtleBtnBg
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <span className={`block text-[10.5px] font-mono tabular-nums font-semibold ${secondaryText}`}>
                {L('투명도', 'Opacity')} {settings.opacity}%
              </span>
              <input
                type="range"
                min={45}
                max={100}
                step={5}
                value={settings.opacity}
                onChange={(e) => update({ opacity: Number(e.target.value) })}
                className="w-full cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
