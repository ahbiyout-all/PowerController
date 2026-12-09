import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine
} from 'recharts';
import {
  BatteryCharging,
  BatteryLow,
  BatteryMedium,
  BatteryFull,
  AlertTriangle,
  TrendingDown,
  Clock,
  ShieldCheck,
  Activity,
  Gauge,
  Zap
} from 'lucide-react';
import { ThemeType } from '../types';

export interface BatterySnapshot {
  timestamp: number;
  timeLabel: string;
  level: number;
  charging: boolean;
}

interface BatteryHistoryChartProps {
  currentBattery?: {
    level: number;
    charging: boolean;
    statusText?: string;
  };
  timerState: 'idle' | 'running' | 'paused' | 'complete';
  secondsRemaining: number;
  lang: 'ko' | 'en';
  theme: ThemeType;
  compact?: boolean;
}

const STORAGE_KEY = 'power_battery_history_real_v3';
const LEGACY_FAKE_STORAGE_KEY = 'power_battery_history_60m';

export const BatteryHistoryChart: React.FC<BatteryHistoryChartProps> = ({
  currentBattery,
  timerState,
  secondsRemaining,
  lang,
  theme,
  compact = false
}) => {
  const [history, setHistory] = useState<BatterySnapshot[]>(() => {
    try {
      localStorage.removeItem(LEGACY_FAKE_STORAGE_KEY);
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: BatterySnapshot[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cutoff = Date.now() - 65 * 60 * 1000;
          return parsed.filter(
            p =>
              p &&
              typeof p.timestamp === 'number' &&
              p.timestamp >= cutoff &&
              typeof p.level === 'number' &&
              p.level >= 0 &&
              p.level <= 100
          );
        }
      }
    } catch {}
    return [];
  });

  const [isExpanded, setIsExpanded] = useState<boolean>(true);

  // Record genuine hardware battery measurements only when real battery hardware is reported
  useEffect(() => {
    if (!currentBattery || typeof currentBattery.level !== 'number' || currentBattery.level < 0) {
      return;
    }

    const now = new Date();
    const timeLabel = now.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit'
    });
    const currentPoint: BatterySnapshot = {
      timestamp: now.getTime(),
      timeLabel,
      level: Math.max(0, Math.min(100, Math.round(currentBattery.level))),
      charging: Boolean(currentBattery.charging)
    };

    setHistory(prev => {
      const last = prev[prev.length - 1];
      if (
        last &&
        now.getTime() - last.timestamp < 30000 &&
        last.level === currentPoint.level &&
        last.charging === currentPoint.charging
      ) {
        return prev;
      }

      const cutoff = now.getTime() - 65 * 60 * 1000;
      const filtered = prev.filter(p => p.timestamp >= cutoff);
      const updated = [...filtered, currentPoint];

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated.slice(-40)));
      } catch {}

      return updated;
    });
  }, [currentBattery?.level, currentBattery?.charging, lang]);

  const analytics = useMemo(() => {
    if (!currentBattery) {
      return null;
    }

    const level = Math.max(0, Math.min(100, Math.round(currentBattery.level)));
    const isCharging = Boolean(currentBattery.charging);
    const timerMinutes = Math.ceil(secondsRemaining / 60);

    // Compute genuine rate only from recorded samples across at least 60 seconds
    let measuredRatePerHour: number | null = null;
    if (history.length >= 2) {
      const sameStatePoints = history.filter(p => p.charging === isCharging);
      const sampleSet = sameStatePoints.length >= 2 ? sameStatePoints : history;
      const first = sampleSet[0];
      const last = sampleSet[sampleSet.length - 1];
      const elapsedSec = (last.timestamp - first.timestamp) / 1000;
      if (elapsedSec >= 60) {
        const elapsedHours = elapsedSec / 3600;
        const delta = last.level - first.level; // positive if charging, negative if discharging
        measuredRatePerHour = Math.round((delta / elapsedHours) * 10) / 10;
      }
    }

    const dischargeRatePerHour =
      !isCharging && measuredRatePerHour !== null && measuredRatePerHour < 0
        ? Math.abs(measuredRatePerHour)
        : null;

    const minutesToDepletion =
      isCharging || dischargeRatePerHour === null || dischargeRatePerHour <= 0
        ? null
        : Math.max(0, Math.round((level / dischargeRatePerHour) * 60));

    const minutesTo15Percent =
      isCharging || dischargeRatePerHour === null || dischargeRatePerHour <= 0
        ? null
        : Math.max(0, Math.round(((level - 15) / dischargeRatePerHour) * 60));

    const estimatedBatteryAtTimerEnd =
      isCharging
        ? measuredRatePerHour !== null && measuredRatePerHour > 0
          ? Math.min(100, Math.round(level + (timerMinutes / 60) * measuredRatePerHour))
          : level
        : dischargeRatePerHour !== null
        ? Math.max(0, Math.round(level - (timerMinutes / 60) * dischargeRatePerHour))
        : null;

    const willDepleteBeforeTimer =
      !isCharging &&
      timerState === 'running' &&
      minutesToDepletion !== null &&
      minutesToDepletion < timerMinutes;

    return {
      level,
      isCharging,
      measuredRatePerHour,
      dischargeRatePerHour,
      minutesToDepletion,
      minutesTo15Percent,
      timerMinutes,
      estimatedBatteryAtTimerEnd,
      willDepleteBeforeTimer
    };
  }, [history, currentBattery, secondsRemaining, timerState]);

  const formatHoursMinutes = (totalMins: number | null) => {
    if (totalMins === null) return lang === 'en' ? 'Sampling...' : '실측 수집 중';
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (lang === 'en') {
      return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
    }
    return h > 0 ? `약 ${h}시간 ${m}분` : `약 ${m}분`;
  };

  const chartColor = useMemo(() => {
    if (!analytics || analytics.isCharging) return '#10b981';
    if (analytics.level <= 15) return '#e11d48';
    if (analytics.level <= 40) return '#d97706';
    return '#2563eb';
  }, [analytics]);

  const isLight = theme === 'white' || theme === 'beige';
  const surfaceCls = theme === 'dark'
    ? 'bg-[#161b27] border-[#252c3e] text-slate-100'
    : theme === 'gray'
    ? 'bg-[#1e293b] border-[#3b4a62] text-slate-100'
    : theme === 'white'
    ? 'bg-slate-50 border-slate-200 text-slate-900'
    : 'bg-[#f3ebde] border-[#d3c5b0] text-[#2c2217]';

  const cellCls = theme === 'dark'
    ? 'bg-[#1b2130] border-[#2a3247]'
    : theme === 'gray'
    ? 'bg-[#2b374b] border-[#42536e]'
    : theme === 'white'
    ? 'bg-white border-slate-200'
    : 'bg-[#fdfaf4] border-[#d8cbb8]';

  const mutedCls = theme === 'beige'
    ? 'text-[#6c5942]'
    : isLight
    ? 'text-slate-600'
    : 'text-slate-400';

  const toggleBtnCls = theme === 'beige'
    ? 'bg-[#e8ded0] hover:bg-[#ded1c0] text-[#3d3222] border-[#c8bcaa]'
    : isLight
    ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
    : 'bg-[#22293a] hover:bg-[#2c354b] text-slate-200 border-[#333d54]';

  // Honest AC Desktop / No-Battery state (never fabricates 85% or dummy chart)
  if (!analytics) {
    return (
      <div className={`flex items-center justify-between gap-2 ${compact ? 'p-2.5 rounded-lg' : 'p-3 rounded-lg'} border ${surfaceCls}`}>
        <div className="flex items-center gap-2 min-w-0">
          <div className={`p-1 rounded border ${cellCls}`}>
            <Zap className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">
              {lang === 'en' ? 'Power Source: AC Mains (No Battery Detected)' : '전원 공급: 상시 AC 전원 (배터리 하드웨어 없음)'}
            </div>
            {!compact && (
              <p className={`text-[10.5px] leading-tight ${mutedCls}`}>
                {lang === 'en'
                  ? 'Desktop PC / continuous AC power detected. Battery drain prediction is disabled automatically.'
                  : '데스크톱 환경 또는 배터리 미장착 시스템으로 감지되어 가짜 배터리 예측을 표시하지 않습니다.'}
              </p>
            )}
          </div>
        </div>
        <span className={`font-mono text-[10.5px] font-bold px-2 py-0.5 rounded border shrink-0 ${cellCls}`}>
          AC ON
        </span>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-2 ${compact ? 'p-2.5 rounded-lg' : 'p-3 rounded-lg'} border ${surfaceCls}`}>
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`p-1 rounded border ${cellCls}`}>
            {analytics.isCharging ? (
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
            ) : analytics.level <= 15 ? (
              <BatteryLow className="w-3.5 h-3.5 text-rose-500" />
            ) : analytics.level <= 50 ? (
              <BatteryMedium className="w-3.5 h-3.5 text-amber-500" />
            ) : (
              <BatteryFull className="w-3.5 h-3.5 text-emerald-500" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold truncate">
                {lang === 'en' ? '60-Min Battery Telemetry (Measured)' : '60분 배터리 실측 추이'}
              </span>
              <span className={`font-mono tabular-nums text-[11px] font-bold ${
                analytics.isCharging
                  ? isLight ? 'text-emerald-700' : 'text-emerald-400'
                  : analytics.level <= 15
                  ? isLight ? 'text-rose-700' : 'text-rose-400'
                  : isLight ? 'text-blue-700' : 'text-blue-400'
              }`}>
                {analytics.level}% · {analytics.isCharging ? (lang === 'en' ? 'Charging' : '충전중') : (lang === 'en' ? 'Battery' : '배터리')}
              </span>
            </div>
            {!compact && (
              <p className={`text-[10.5px] tabular-nums leading-tight ${mutedCls}`}>
                {analytics.isCharging
                  ? (lang === 'en'
                      ? `AC power connected.${analytics.measuredRatePerHour !== null ? ` Measured rate: ${analytics.measuredRatePerHour > 0 ? '+' : ''}${analytics.measuredRatePerHour}%/h` : ' Measuring real charge rate...'}`
                      : `전원 어댑터 연결됨.${analytics.measuredRatePerHour !== null ? ` 실측 충전 변화: ${analytics.measuredRatePerHour > 0 ? '+' : ''}${analytics.measuredRatePerHour}%/h` : ' 실측 변화율 수집 중...'}`)
                  : analytics.dischargeRatePerHour !== null
                  ? `${formatHoursMinutes(analytics.minutesToDepletion)} (${lang === 'en' ? 'Measured drain' : '실측 방전'}: ${analytics.dischargeRatePerHour}%/h)`
                  : (lang === 'en' ? 'Collecting real battery drain samples...' : '실제 배터리 방전율 데이터를 수집 중입니다...')}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {compact && (
            <div className={`hidden sm:flex items-center gap-3 text-[11px] font-mono tabular-nums ${mutedCls}`}>
              <span>
                {lang === 'en' ? 'Est:' : '잔여:'}{' '}
                <strong className={isLight ? 'text-slate-900' : 'text-slate-100'}>
                  {analytics.isCharging ? 'AC' : formatHoursMinutes(analytics.minutesToDepletion)}
                </strong>
              </span>
              <span>
                {lang === 'en' ? 'Rate:' : '속도:'}{' '}
                <strong className={analytics.isCharging ? 'text-emerald-500' : 'text-amber-500'}>
                  {analytics.measuredRatePerHour !== null
                    ? `${analytics.measuredRatePerHour > 0 ? '+' : ''}${analytics.measuredRatePerHour}%/h`
                    : '--'}
                </strong>
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className={`text-[11px] font-semibold px-2 py-1 rounded border transition-colors cursor-pointer whitespace-nowrap ${toggleBtnCls}`}
          >
            {isExpanded ? (lang === 'en' ? 'Hide Chart' : '차트 접기') : (lang === 'en' ? 'Show Chart' : '차트 보기')}
          </button>
        </div>
      </div>

      {/* Active Timer Prediction Banner (only when genuinely computable or AC connected) */}
      {timerState === 'running' && (
        <div className={`px-2.5 py-1.5 rounded border flex items-center justify-between gap-2 text-[11px] ${
          analytics.willDepleteBeforeTimer
            ? isLight ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            : analytics.estimatedBatteryAtTimerEnd !== null && analytics.estimatedBatteryAtTimerEnd < 15
            ? isLight ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
            : isLight ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
        }`}>
          <div className="flex items-center gap-1.5 font-medium truncate">
            {analytics.willDepleteBeforeTimer ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            ) : analytics.estimatedBatteryAtTimerEnd !== null && analytics.estimatedBatteryAtTimerEnd < 15 ? (
              <TrendingDown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            )}
            <span className="truncate">
              {lang === 'en' ? 'Timer Status: ' : '타이머 배터리 예측: '}
              <strong>
                {analytics.willDepleteBeforeTimer
                  ? (lang === 'en' ? 'Risk of battery depletion before timer ends' : '타이머 종료 전 배터리 방전 위험 — 충전기를 연결하세요')
                  : analytics.isCharging
                  ? (lang === 'en' ? `Safe on AC power (${analytics.level}%+)` : `안전 (어댑터 충전 중 · 현재 ${analytics.level}%)`)
                  : analytics.estimatedBatteryAtTimerEnd !== null
                  ? (lang === 'en' ? `Est. ~${analytics.estimatedBatteryAtTimerEnd}% remaining` : `완료 시 예상 ~${analytics.estimatedBatteryAtTimerEnd}%`)
                  : (lang === 'en' ? `Measuring rate (${history.length} samples)` : `실측 데이터 수집 중 (${history.length}회 기록)`)}
              </strong>
            </span>
          </div>
          <span className="font-mono tabular-nums font-bold text-[10px] shrink-0">
            {analytics.timerMinutes}{lang === 'en' ? 'm' : '분'}
          </span>
        </div>
      )}

      {/* 3-Column Metrics Strip */}
      {!compact && (
        <div className={`p-2.5 rounded border ${cellCls}`}>
          <div className="flex items-center justify-between pb-1.5 border-b border-gray-500/15 mb-2">
            <span className={`text-[11px] font-bold flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
              <Activity className="w-3.5 h-3.5 text-blue-500" />
              {lang === 'en' ? 'Measured Battery Telemetry' : '실측 배터리 상태 및 변화율'}
            </span>
            <span className={`text-[10px] font-mono tabular-nums font-semibold ${
              analytics.isCharging ? 'text-emerald-500' : analytics.level <= 15 ? 'text-rose-500' : 'text-blue-500'
            }`}>
              {analytics.measuredRatePerHour !== null
                ? `${analytics.measuredRatePerHour > 0 ? '+' : ''}${analytics.measuredRatePerHour}%/h`
                : (lang === 'en' ? `${history.length} sample(s)` : `실측 ${history.length}개 샘플`)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className={`p-2 rounded border flex flex-col justify-between ${surfaceCls}`}>
              <div className={`flex items-center gap-1 text-[10px] ${mutedCls}`}>
                <Clock className="w-3 h-3 text-blue-500" />
                <span>{lang === 'en' ? 'Estimated Remaining' : '예상 잔여 사용 시간'}</span>
              </div>
              <div className="my-1">
                <span className={`text-sm font-bold font-mono tabular-nums ${
                  analytics.isCharging
                    ? 'text-emerald-500'
                    : analytics.level <= 15
                    ? 'text-rose-500'
                    : isLight ? 'text-slate-900' : 'text-slate-100'
                }`}>
                  {analytics.isCharging
                    ? (lang === 'en' ? 'Continuous (AC)' : '상시 지속 (AC)')
                    : formatHoursMinutes(analytics.minutesToDepletion)}
                </span>
              </div>
              <span className={`text-[9.5px] leading-tight ${mutedCls}`}>
                {analytics.isCharging
                  ? (lang === 'en' ? 'Unlimited runtime on AC' : '어댑터 전원 공급 중')
                  : (lang === 'en' ? 'Derived from real samples' : '실측 방전 샘플 기반')}
              </span>
            </div>

            <div className={`p-2 rounded border flex flex-col justify-between ${surfaceCls}`}>
              <div className={`flex items-center gap-1 text-[10px] ${mutedCls}`}>
                <Gauge className="w-3 h-3 text-amber-500" />
                <span>{lang === 'en' ? 'Measured Rate' : '실측 방전/충전 속도'}</span>
              </div>
              <div className="my-1">
                <span className={`text-sm font-bold font-mono tabular-nums ${
                  analytics.isCharging ? 'text-emerald-500' : 'text-amber-500'
                }`}>
                  {analytics.measuredRatePerHour !== null
                    ? `${analytics.measuredRatePerHour > 0 ? '+' : ''}${analytics.measuredRatePerHour}% / hr`
                    : (lang === 'en' ? 'Measuring...' : '수집 중...')}
                </span>
              </div>
              <span className={`text-[9.5px] leading-tight ${mutedCls}`}>
                {analytics.measuredRatePerHour !== null
                  ? (lang === 'en' ? `Computed from ${history.length} pts` : `${history.length}개 실측 기록 계산`)
                  : (lang === 'en' ? 'Needs >= 60s delta' : '60초 이상 변화 측정 대기')}
              </span>
            </div>

            <div className={`p-2 rounded border flex flex-col justify-between ${surfaceCls}`}>
              <div className={`flex items-center gap-1 text-[10px] ${mutedCls}`}>
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                <span>{lang === 'en' ? 'Safe Window (To 15%)' : '안전 작동 (15%까지)'}</span>
              </div>
              <div className="my-1">
                <span className={`text-sm font-bold font-mono tabular-nums ${
                  analytics.isCharging
                    ? 'text-emerald-500'
                    : analytics.minutesTo15Percent !== null && analytics.minutesTo15Percent <= 30
                    ? 'text-rose-500'
                    : isLight ? 'text-slate-900' : 'text-emerald-400'
                }`}>
                  {analytics.isCharging
                    ? (lang === 'en' ? 'Safe' : '안전')
                    : analytics.level <= 15
                    ? (lang === 'en' ? 'Below 15%' : '15% 이하')
                    : formatHoursMinutes(analytics.minutesTo15Percent)}
                </span>
              </div>
              <span className={`text-[9.5px] leading-tight ${mutedCls}`}>
                {analytics.isCharging
                  ? (lang === 'en' ? 'No discharge risk' : '방전 종료 위험 없음')
                  : (lang === 'en' ? 'Before low-battery alert' : '저전력 경고 전 여유')}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Recharts Area Chart (Real samples only) */}
      {isExpanded && (
        <div className={`w-full ${compact ? 'h-24' : 'h-36'} pt-0.5`}>
          {history.length < 2 ? (
            <div className={`w-full h-full rounded border flex items-center justify-center text-[11px] font-mono ${cellCls} ${mutedCls}`}>
              {lang === 'en'
                ? `Recording real battery telemetry (${history.length}/2 samples)...`
                : `실측 배터리 추이 기록 중 (${history.length}/2 샘플 확보)...`}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history} margin={{ top: 6, right: 8, left: -26, bottom: 0 }}>
                <defs>
                  <linearGradient id="batteryGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartColor} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={chartColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={isLight ? '#cbd5e1' : '#334155'} opacity={0.45} />
                <XAxis
                  dataKey="timeLabel"
                  tick={{ fontSize: 9.5, fill: isLight ? '#475569' : '#94a3b8' }}
                  tickLine={false}
                  axisLine={{ stroke: isLight ? '#cbd5e1' : '#475569', opacity: 0.5 }}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 50, 100]}
                  tick={{ fontSize: 9.5, fill: isLight ? '#475569' : '#94a3b8' }}
                  tickLine={false}
                  axisLine={{ stroke: isLight ? '#cbd5e1' : '#475569', opacity: 0.5 }}
                  unit="%"
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload as BatterySnapshot;
                      return (
                        <div className="bg-slate-900 border border-slate-700 rounded p-2 text-xs shadow-lg text-white font-mono tabular-nums space-y-0.5">
                          <div className="text-[10px] text-slate-400">{data.timeLabel}</div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-emerald-400">{data.level}%</span>
                            <span className="text-[10px] text-slate-300">
                              {data.charging ? (lang === 'en' ? 'Charging' : '충전중') : (lang === 'en' ? 'Battery' : '배터리')}
                            </span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <ReferenceLine
                  y={15}
                  stroke="#e11d48"
                  strokeDasharray="4 4"
                  label={{
                    value: '15%',
                    fill: '#e11d48',
                    fontSize: 9,
                    position: 'insideBottomRight'
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="level"
                  stroke={chartColor}
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#batteryGradient)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      )}
    </div>
  );
};

export default BatteryHistoryChart;
