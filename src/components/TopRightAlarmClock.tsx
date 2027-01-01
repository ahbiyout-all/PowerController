import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, BellRing, Clock, EyeOff, Pause, Settings, X } from 'lucide-react';
import type { PowerMode, PowerSchedule } from '../types';
import type { AppLang } from '../utils/i18n';
import { getPowerModeLabel } from '../utils/webPowerHelpers';
import {
  computeNextAlarmForDesktopClock,
  formatAlarmClockDate,
  formatAlarmClockTime,
  formatShortCountdown,
  getAlarmClockPositionClass,
  getAlarmClockUrgency,
  type AlarmClockDisplayMode,
  type AlarmClockPosition,
  type AlarmClockSettings,
  type AlarmClockSize,
} from '../utils/alarmClockHelpers';

export interface TopRightAlarmClockProps {
  settings: AlarmClockSettings;
  onChangeSettings: (next: AlarmClockSettings) => void;
  lang: AppLang;
  isLight: boolean;
  isTimerRunning?: boolean;
  isTimerPaused?: boolean;
  remainingSeconds?: number;
  powerMode?: PowerMode;
  rules?: PowerSchedule[];
  /**
   * 'inline' renders compact bar (legacy fallback);
   * 'floating' renders as a desktop/viewport top overlay (top-center by default).
   */
  placement: 'inline' | 'floating';
  /** Offset class when floating in views that have a top toolbar (e.g. 'top-2' or 'top-14'). */
  topOffsetClass?: string;
}

export const TopRightAlarmClock: React.FC<TopRightAlarmClockProps> = ({
  settings,
  onChangeSettings,
  lang,
  isLight,
  isTimerRunning = false,
  isTimerPaused = false,
  remainingSeconds = 0,
  powerMode = 'shutdown' as PowerMode,
  rules = [],
  placement,
  topOffsetClass = 'top-2',
}) => {
  const L = (ko: string, en: string) => (lang === 'en' ? en : ko);
  const [now, setNow] = useState<Date>(() => new Date());
  const [popoverOpen, setPopoverOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!settings.enabled) return;
    const id = window.setInterval(() => setNow(new Date()), 500);
    return () => window.clearInterval(id);
  }, [settings.enabled]);

  useEffect(() => {
    if (!popoverOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [popoverOpen]);

  const minuteBucket = Math.floor(now.getTime() / 60000);
  const nextAlarmInfo = useMemo(() => {
    if (!settings.showNextAlarm || rules.length === 0) return { text: '', label: '' };
    return computeNextAlarmForDesktopClock(rules, now);
  }, [rules, minuteBucket, settings.showNextAlarm]);

  if (!settings.enabled) return null;

  const urgency = getAlarmClockUrgency(isTimerRunning, isTimerPaused, remainingSeconds);
  const { main, meridiem } = formatAlarmClockTime(now, settings.use24Hour, settings.showSeconds, lang);
  const dateText = formatAlarmClockDate(now, lang);
  const showActiveCountdown = settings.showCountdown && isTimerRunning;
  const flashActive = settings.alarmFlash && (urgency === 'critical' || urgency === 'warning');

  const baseSurface = isLight
    ? 'bg-white/95 border-stone-300 text-stone-900 shadow-sm'
    : 'bg-slate-900/92 border-slate-700 text-slate-100 shadow-lg';

  const urgencySurface =
    urgency === 'critical' && settings.alarmFlash
      ? 'bg-rose-600 border-rose-400 text-white shadow-lg shadow-rose-600/30 animate-pulse'
      : urgency === 'warning' && settings.alarmFlash
      ? isLight
        ? 'bg-amber-50 border-amber-400 text-amber-950 shadow-sm'
        : 'bg-amber-950/90 border-amber-500/70 text-amber-100 shadow-lg'
      : baseSurface;

  const sizeClass =
    placement === 'inline'
      ? settings.size === 'lg'
        ? 'text-[14px]'
        : settings.size === 'sm'
        ? 'text-[11px]'
        : 'text-[12.5px]'
      : settings.size === 'lg'
      ? 'text-xl'
      : settings.size === 'sm'
      ? 'text-sm'
      : 'text-base';

  const popoverAlignClass =
    placement === 'inline'
      ? 'right-0 top-full mt-1.5'
      : settings.position === 'top-center'
      ? 'left-1/2 -translate-x-1/2 top-full mt-1.5'
      : settings.position.startsWith('bottom')
      ? settings.position.endsWith('left')
        ? 'left-0 bottom-full mb-1.5'
        : 'right-0 bottom-full mb-1.5'
      : settings.position.endsWith('left')
      ? 'left-0 top-full mt-1.5'
      : 'right-0 top-full mt-1.5';

  const update = (patch: Partial<AlarmClockSettings>) =>
    onChangeSettings({ ...settings, ...patch });

  const mutedText =
    urgency === 'critical' && settings.alarmFlash
      ? 'text-white/85'
      : isLight
      ? 'text-stone-500'
      : 'text-slate-400';

  const nextAlarmText = nextAlarmInfo.text;
  const nextAlarmLabel = nextAlarmInfo.label;

  const IconComp = flashActive ? BellRing : isTimerPaused ? Pause : showActiveCountdown ? AlarmClock : Clock;

  return (
    <div
      ref={containerRef}
      className={
        placement === 'floating'
          ? `fixed z-40 select-none ${getAlarmClockPositionClass(settings.position, topOffsetClass)}`
          : 'relative shrink-0 select-none'
      }
      style={{ opacity: settings.opacity / 100 }}
      aria-label={L('알람 시계', 'Alarm Clock')}
    >
      {placement === 'inline' ? (
        <div
          className={`flex items-center gap-2 px-2.5 py-1 rounded border transition-colors ${urgencySurface}`}
        >
          <IconComp
            className={`w-3.5 h-3.5 shrink-0 ${
              urgency === 'critical' && settings.alarmFlash
                ? 'text-white'
                : urgency === 'warning'
                ? 'text-amber-500'
                : showActiveCountdown
                ? 'text-blue-500'
                : 'text-emerald-500'
            }`}
          />
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            {meridiem && (
              <span className={`text-[10px] font-semibold ${mutedText}`}>{meridiem}</span>
            )}
            <span className={`font-mono font-bold tabular-nums leading-none ${sizeClass}`}>
              {main}
            </span>
            {settings.showDate && (
              <span className={`hidden sm:inline text-[10.5px] font-mono tabular-nums ${mutedText}`}>
                {dateText}
              </span>
            )}
          </div>

          {showActiveCountdown && (
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[10.5px] font-bold tabular-nums whitespace-nowrap ${
                urgency === 'critical' && settings.alarmFlash
                  ? 'bg-white/20 text-white'
                  : urgency === 'warning'
                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-200'
                  : isLight
                  ? 'bg-blue-50 text-blue-700'
                  : 'bg-blue-500/20 text-blue-300'
              }`}
              title={getPowerModeLabel(powerMode, lang)}
            >
              {formatShortCountdown(remainingSeconds)}
            </span>
          )}

          {!showActiveCountdown && nextAlarmText && (
            <span
              className={`hidden md:inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums whitespace-nowrap ${mutedText}`}
              title={nextAlarmLabel || L('다음 예약 알람', 'Next scheduled alarm')}
            >
              <BellRing className="w-2.5 h-2.5 text-amber-500" />
              {nextAlarmText}
            </span>
          )}

          <button
            type="button"
            onClick={() => setPopoverOpen((v) => !v)}
            aria-label={L('알람 시계 옵션', 'Alarm clock options')}
            aria-expanded={popoverOpen}
            className={`p-0.5 rounded cursor-pointer transition-opacity hover:opacity-100 opacity-75 ${
              urgency === 'critical' && settings.alarmFlash
                ? 'hover:bg-white/20 text-white'
                : isLight
                ? 'hover:bg-stone-200 text-stone-600'
                : 'hover:bg-slate-700 text-slate-300'
            }`}
            title={L('알람 시계 옵션', 'Alarm clock options')}
          >
            <Settings className="w-3 h-3" />
          </button>
        </div>
      ) : (
        <div
          className={`rounded-lg border px-3 py-2 backdrop-blur-sm transition-colors min-w-[148px] ${urgencySurface}`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <IconComp
                className={`w-3.5 h-3.5 shrink-0 ${
                  urgency === 'critical' && settings.alarmFlash
                    ? 'text-white'
                    : urgency === 'warning'
                    ? 'text-amber-500'
                    : showActiveCountdown
                    ? 'text-blue-500'
                    : 'text-emerald-500'
                }`}
              />
              {settings.showDate && (
                <span className={`text-[10.5px] font-mono tabular-nums ${mutedText}`}>
                  {dateText}
                </span>
              )}
              {!settings.showDate && (
                <span className={`text-[10px] font-semibold ${mutedText}`}>
                  {L('알람 시계', 'Alarm Clock')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setPopoverOpen((v) => !v)}
                aria-label={L('알람 시계 옵션', 'Alarm clock options')}
                aria-expanded={popoverOpen}
                className={`p-1 rounded cursor-pointer transition-opacity opacity-70 hover:opacity-100 ${
                  urgency === 'critical' && settings.alarmFlash
                    ? 'hover:bg-white/20 text-white'
                    : isLight
                    ? 'hover:bg-stone-200 text-stone-600'
                    : 'hover:bg-slate-700 text-slate-300'
                }`}
                title={L('알람 시계 옵션', 'Alarm clock options')}
              >
                <Settings className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => update({ enabled: false })}
                aria-label={L('시계 숨기기 (환경설정에서 다시 켜기)', 'Hide clock (re-enable in Settings)')}
                className={`p-1 rounded cursor-pointer transition-opacity opacity-70 hover:opacity-100 ${
                  urgency === 'critical' && settings.alarmFlash
                    ? 'hover:bg-white/20 text-white'
                    : isLight
                    ? 'hover:bg-stone-200 text-stone-600'
                    : 'hover:bg-slate-700 text-slate-300'
                }`}
                title={L('시계 숨기기 (환경설정에서 다시 켜기)', 'Hide clock (re-enable in Settings)')}
              >
                <EyeOff className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 mt-0.5 whitespace-nowrap">
            {meridiem && (
              <span className={`text-[11px] font-semibold ${mutedText}`}>{meridiem}</span>
            )}
            <span className={`font-mono font-bold tabular-nums leading-tight ${sizeClass}`}>
              {main}
            </span>
          </div>

          {showActiveCountdown && (
            <div
              className={`mt-1.5 pt-1.5 border-t flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums ${
                urgency === 'critical' && settings.alarmFlash
                  ? 'border-white/25 text-white'
                  : isLight
                  ? 'border-stone-200 text-blue-700'
                  : 'border-slate-700 text-blue-300'
              }`}
            >
              <span className="truncate font-sans text-[10.5px] font-semibold">
                {isTimerPaused
                  ? L('일시정지', 'Paused')
                  : getPowerModeLabel(powerMode, lang)}
              </span>
              <span className="font-bold">{formatShortCountdown(remainingSeconds)}</span>
            </div>
          )}

          {!showActiveCountdown && nextAlarmText && (
            <div
              className={`mt-1.5 pt-1.5 border-t flex items-center justify-between gap-2 text-[10.5px] ${
                isLight ? 'border-stone-200 text-stone-600' : 'border-slate-700 text-slate-300'
              }`}
            >
              <span className="inline-flex items-center gap-1 truncate">
                <BellRing className="w-3 h-3 text-amber-500 shrink-0" />
                <span className="truncate">
                  {nextAlarmLabel || L('다음 알람', 'Next Alarm')}
                </span>
              </span>
              <span className="font-mono font-bold tabular-nums shrink-0">{nextAlarmText}</span>
            </div>
          )}
        </div>
      )}

      {/* Quick Inline Options Popover */}
      {popoverOpen && (
        <div
          role="dialog"
          aria-label={L('알람 시계 빠른 설정', 'Alarm Clock Options')}
          className={`absolute z-50 w-64 rounded-lg border p-3 shadow-xl space-y-2.5 text-[11px] ${popoverAlignClass} ${
            isLight
              ? 'bg-white border-stone-300 text-stone-800'
              : 'bg-slate-900 border-slate-700 text-slate-100'
          }`}
        >
          <div
            className={`flex items-center justify-between pb-1.5 border-b ${
              isLight ? 'border-stone-200' : 'border-slate-700'
            }`}
          >
            <span className="font-bold flex items-center gap-1.5">
              <AlarmClock className="w-3.5 h-3.5 text-blue-500" />
              {L('알람 시계 빠른 설정', 'Alarm Clock Options')}
            </span>
            <button
              type="button"
              onClick={() => setPopoverOpen(false)}
              className="p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer"
              title={L('닫기', 'Close')}
              aria-label={L('알람 시계 옵션 닫기', 'Close alarm clock options')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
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
              <span>{L('날짜 표시', 'Date')}</span>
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

          <div className="space-y-1">
            <span className={`block text-[10.5px] font-semibold ${isLight ? 'text-stone-500' : 'text-slate-400'}`}>
              {L('데스크탑 배치 / 위치', 'Desktop Top / Position')}
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() =>
                  update({
                    displayMode: 'desktop-top',
                    position: settings.position.startsWith('bottom') ? 'top-center' : settings.position,
                  })
                }
                className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${
                  (settings.displayMode === 'docked' ? 'desktop-top' : settings.displayMode) === 'desktop-top'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : isLight
                    ? 'border-stone-300 hover:bg-stone-100'
                    : 'border-slate-700 hover:bg-slate-800'
                }`}
              >
                {L('데스크탑 상단', 'Desktop Top')}
              </button>
              <button
                type="button"
                onClick={() => update({ displayMode: 'floating' })}
                className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer ${
                  settings.displayMode === 'floating'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : isLight
                    ? 'border-stone-300 hover:bg-stone-100'
                    : 'border-slate-700 hover:bg-slate-800'
                }`}
              >
                {L('모서리 배치', 'Corner Float')}
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1 pt-0.5">
              {(
                [
                  { id: 'top-left', label: L('좌상', 'TL'), mode: 'desktop-top' as const },
                  { id: 'top-center', label: L('중앙', 'Top'), mode: 'desktop-top' as const },
                  { id: 'top-right', label: L('우상', 'TR'), mode: 'desktop-top' as const },
                  { id: 'bottom-left', label: L('좌하', 'BL'), mode: 'floating' as const },
                  { id: 'bottom-right', label: L('우하', 'BR'), mode: 'floating' as const },
                ] as Array<{ id: AlarmClockPosition; label: string; mode: AlarmClockDisplayMode }>
              ).map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => update({ position: pos.id, displayMode: pos.mode })}
                  className={`px-1 py-1 rounded border text-[10px] font-semibold cursor-pointer ${
                    settings.position === pos.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : isLight
                      ? 'border-stone-300 hover:bg-stone-100'
                      : 'border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 items-center">
            <div className="space-y-1">
              <span className={`block text-[10.5px] font-semibold ${isLight ? 'text-stone-500' : 'text-slate-400'}`}>
                {L('크기', 'Size')}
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
                        : isLight
                        ? 'border-stone-300 hover:bg-stone-100'
                        : 'border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <span className={`block text-[10.5px] font-semibold font-mono tabular-nums ${isLight ? 'text-stone-500' : 'text-slate-400'}`}>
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

          <button
            type="button"
            onClick={() => {
              setPopoverOpen(false);
              update({ enabled: false });
            }}
            className={`w-full py-1 rounded border flex items-center justify-center gap-1 text-[10.5px] font-semibold cursor-pointer ${
              isLight
                ? 'border-stone-300 text-stone-600 hover:bg-stone-100'
                : 'border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <EyeOff className="w-3 h-3" />
            <span>{L('시계 숨기기', 'Hide Clock')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
