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
  Gauge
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

const STORAGE_KEY = 'power_battery_history_60m';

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
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: BatterySnapshot[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}

    // Seed realistic 60-minute history based on current level
    const now = Date.now();
    const currentLvl = currentBattery?.level ?? 85;
    const isChg = currentBattery?.charging ?? false;
    const initialPoints: BatterySnapshot[] = [];

    // Generate 12 historical points spaced by 5 mins (covering past 60 mins)
    for (let i = 12; i >= 0; i--) {
      const pastTime = new Date(now - i * 5 * 60 * 1000);
      const timeStr = pastTime.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit' });
      
      let simulatedLevel: number;
      if (isChg) {
        simulatedLevel = Math.max(10, Math.min(100, Math.round(currentLvl - (i * 1.5))));
      } else {
        simulatedLevel = Math.max(5, Math.min(100, Math.round(currentLvl + (i * 0.8))));
      }

      initialPoints.push({
        timestamp: pastTime.getTime(),
        timeLabel: timeStr,
        level: simulatedLevel,
        charging: isChg
      });
    }
    return initialPoints;
  });

  const [isExpanded, setIsExpanded] = useState<boolean>(true);

  // Record battery measurements periodically
  useEffect(() => {
    if (!currentBattery) return;

    const now = new Date();
    const timeLabel = now.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit' });
    const currentPoint: BatterySnapshot = {
      timestamp: now.getTime(),
      timeLabel,
      level: currentBattery.level,
      charging: currentBattery.charging
    };

    setHistory((prev) => {
      const last = prev[prev.length - 1];
      if (last && (now.getTime() - last.timestamp < 30000) && last.level === currentBattery.level && last.charging === currentBattery.charging) {
        return prev;
      }

      const cutoff = now.getTime() - 65 * 60 * 1000;
      const filtered = prev.filter((p) => p.timestamp >= cutoff);
      const updated = [...filtered, currentPoint];

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated.slice(-25)));
      } catch {}

      return updated;
    });
  }, [currentBattery?.level, currentBattery?.charging]);

  const analytics = useMemo(() => {
    const level = currentBattery?.level ?? 85;
    const isCharging = currentBattery?.charging ?? false;

    let dischargeRatePerHour = 14;
    if (history.length >= 4) {
      const first = history[0];
      const last = history[history.length - 1];
      const elapsedHours = Math.max(0.1, (last.timestamp - first.timestamp) / (3600 * 1000));
      const levelDiff = first.level - last.level;
      if (!isCharging && levelDiff > 0) {
        dischargeRatePerHour = Math.max(5, Math.min(45, Math.round(levelDiff / elapsedHours)));
      }
    }

    const minutesToDepletion = isCharging 
      ? 999 
      : Math.max(0, Math.round((level / dischargeRatePerHour) * 60));
    const minutesTo15Percent = isCharging
      ? 999
      : Math.max(0, Math.round(((level - 15) / dischargeRatePerHour) * 60));

    const timerMinutes = Math.ceil(secondsRemaining / 60);
    const estimatedBatteryAtTimerEnd = isCharging
      ? Math.min(100, Math.round(level + (timerMinutes / 60) * 20))
      : Math.max(0, Math.round(level - (timerMinutes / 60) * dischargeRatePerHour));

    const isTimerSafe = isCharging || estimatedBatteryAtTimerEnd >= 15;
    const willDepleteBeforeTimer = !isCharging && timerState === 'running' && minutesToDepletion < timerMinutes;

    return {
      level,
      isCharging,
      dischargeRatePerHour,
      minutesToDepletion,
      minutesTo15Percent,
      timerMinutes,
      estimatedBatteryAtTimerEnd,
      isTimerSafe,
      willDepleteBeforeTimer
    };
  }, [history, currentBattery, secondsRemaining, timerState]);

  const formatHoursMinutes = (totalMins: number) => {
    if (totalMins >= 999) return lang === 'en' ? 'AC Connected' : '전원 연결됨';
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (lang === 'en') {
      return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
    }
    return h > 0 ? `약 ${h}시간 ${m}분` : `약 ${m}분`;
  };

  const chartColor = useMemo(() => {
    if (analytics.isCharging) return '#10b981';
    if (analytics.level <= 15) return '#e11d48';
    if (analytics.level <= 40) return '#d97706';
    return '#2563eb';
  }, [analytics.isCharging, analytics.level]);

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
                {lang === 'en' ? '60-Min Battery & Runtime Prediction' : '60분 배터리 추이 및 완주 예측'}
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
                  ? (lang === 'en' ? 'AC power connected. Battery level is rising steadily.' : '전원 어댑터가 연결되어 안정적으로 충전 중입니다.')
                  : `${formatHoursMinutes(analytics.minutesToDepletion)} (${lang === 'en' ? 'Discharge Rate' : '방전 속도'}: ~${analytics.dischargeRatePerHour}%/h)`}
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
                  {formatHoursMinutes(analytics.minutesToDepletion)}
                </strong>
              </span>
              <span>
                {lang === 'en' ? 'Rate:' : '속도:'}{' '}
                <strong className={analytics.isCharging ? 'text-emerald-500' : 'text-amber-500'}>
                  {analytics.isCharging ? '+20%/h' : `-${analytics.dischargeRatePerHour}%/h`}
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

      {/* Active Timer Prediction Banner */}
      {timerState === 'running' && (
        <div className={`px-2.5 py-1.5 rounded border flex items-center justify-between gap-2 text-[11px] ${
          analytics.willDepleteBeforeTimer
            ? isLight ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            : analytics.estimatedBatteryAtTimerEnd < 15
            ? isLight ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
            : isLight ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
        }`}>
          <div className="flex items-center gap-1.5 font-medium truncate">
            {analytics.willDepleteBeforeTimer ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            ) : analytics.estimatedBatteryAtTimerEnd < 15 ? (
              <TrendingDown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            )}
            <span className="truncate">
              {lang === 'en' ? 'Timer Prediction: ' : '타이머 완주 예측: '}
              <strong>
                {analytics.willDepleteBeforeTimer
                  ? (lang === 'en' ? 'High risk of battery exhaustion before timer ends' : '타이머 종료 전 배터리 방전 위험 — 충전기를 연결하세요')
                  : analytics.isCharging
                  ? (lang === 'en' ? `Safe (Est. ~${analytics.estimatedBatteryAtTimerEnd}% at completion)` : `안전 (완료 시 예상 ~${analytics.estimatedBatteryAtTimerEnd}%)`)
                  : (lang === 'en' ? `Safe (~${analytics.estimatedBatteryAtTimerEnd}% remaining at completion)` : `완료 가능 (완료 시 예상 ~${analytics.estimatedBatteryAtTimerEnd}%)`)}
              </strong>
            </span>
          </div>
          <span className="font-mono tabular-nums font-bold text-[10px] shrink-0">
            {analytics.timerMinutes}{lang === 'en' ? 'm' : '분'}
          </span>
        </div>
      )}

      {/* 3-Column Metrics Strip (Simplified & Clean in compact mode, full cards in standard mode) */}
      {!compact && (
        <div className={`p-2.5 rounded border ${cellCls}`}>
          <div className="flex items-center justify-between pb-1.5 border-b border-gray-500/15 mb-2">
            <span className={`text-[11px] font-bold flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
              <Activity className="w-3.5 h-3.5 text-blue-500" />
              {lang === 'en' ? 'Battery Health & Discharge Telemetry' : '배터리 상태 및 잔여 시간 예측'}
            </span>
            <span className={`text-[10px] font-mono tabular-nums font-semibold ${
              analytics.isCharging ? 'text-emerald-500' : analytics.level <= 15 ? 'text-rose-500' : 'text-blue-500'
            }`}>
              {analytics.isCharging
                ? (lang === 'en' ? 'AC Charging' : '전원 충전 중')
                : (lang === 'en' ? `Discharge: ~${analytics.dischargeRatePerHour}%/h` : `방전율: ~${analytics.dischargeRatePerHour}%/h`)}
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
                  : (lang === 'en' ? 'Based on 60-min rate' : '60분 방전 속도 기준')}
              </span>
            </div>

            <div className={`p-2 rounded border flex flex-col justify-between ${surfaceCls}`}>
              <div className={`flex items-center gap-1 text-[10px] ${mutedCls}`}>
                <Gauge className="w-3 h-3 text-amber-500" />
                <span>{lang === 'en' ? 'Discharge Rate' : '현재 방전/충전 속도'}</span>
              </div>
              <div className="my-1">
                <span className={`text-sm font-bold font-mono tabular-nums ${
                  analytics.isCharging ? 'text-emerald-500' : 'text-amber-500'
                }`}>
                  {analytics.isCharging
                    ? (lang === 'en' ? '+20% / hr' : '+약 20% / 시간')
                    : `-${analytics.dischargeRatePerHour}% / hr`}
                </span>
              </div>
              <span className={`text-[9.5px] leading-tight ${mutedCls}`}>
                {analytics.isCharging
                  ? (lang === 'en' ? 'Accumulating charge' : '충전 용량 상승 중')
                  : (lang === 'en' ? 'Current load average' : '현재 작업 부하 기준')}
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
                    : analytics.minutesTo15Percent <= 30
                    ? 'text-rose-500'
                    : isLight ? 'text-slate-900' : 'text-emerald-400'
                }`}>
                  {analytics.isCharging
                    ? (lang === 'en' ? 'Safe' : '안전')
                    : analytics.minutesTo15Percent === 0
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

      {/* Recharts Area Chart */}
      {isExpanded && (
        <div className={`w-full ${compact ? 'h-24' : 'h-36'} pt-0.5`}>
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
        </div>
      )}
    </div>
  );
};

export default BatteryHistoryChart;
