import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  HardDrive,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wifi,
  X,
} from 'lucide-react';
import type { SystemTelemetrySnapshot } from '../../hooks/useSystemTelemetry';
import type { ThemeType } from '../../types';
import type { AppLang } from '../../utils/i18n';
import {
  DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG,
  doesProcessMatchRule,
  formatIoRate,
  MAX_PROTECTED_APPS,
  normalizeProcessToken,
  parseProtectedAppsInput,
  PreShutdownGuardConfig,
  PreShutdownGuardEvaluation,
} from '../../utils/preShutdownGuards';

interface PreShutdownGuardCardProps {
  theme: ThemeType;
  lang: AppLang;
  config: PreShutdownGuardConfig;
  onChange: (next: PreShutdownGuardConfig) => void;
  systemStatus?: SystemTelemetrySnapshot | null;
  evaluation?: PreShutdownGuardEvaluation | null;
  compact?: boolean;
}

const CPU_PRESETS = [50, 65, 70, 80, 90] as const;
const NET_PRESETS_KBPS = [100, 500, 1024, 5120, 10240] as const;
const DISK_PRESETS_KBPS = [512, 1024, 5120, 20480, 51200] as const;
const DEFER_MINUTE_PRESETS = [3, 5, 10, 15, 30] as const;

export const PreShutdownGuardCard: React.FC<PreShutdownGuardCardProps> = ({
  theme,
  lang,
  config,
  onChange,
  systemStatus,
  evaluation,
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [appInput, setAppInput] = useState('');
  const [showLivePicker, setShowLivePicker] = useState(false);
  const isEn = lang === 'en';
  const isDark = theme === 'dark' || theme === 'gray';

  const matchedProcesses = evaluation?.matchedProcesses ?? [];

  const liveSuggestions = useMemo(() => {
    const active = systemStatus?.activeProcesses ?? [];
    if (!active.length) return [];
    const existing = new Set(config.protectedApps.map(a => a.toLowerCase()));
    return active.filter(name => !existing.has(name.toLowerCase())).slice(0, 18);
  }, [systemStatus?.activeProcesses, config.protectedApps]);

  const cardSurface = isDark
    ? 'bg-neutral-900/75 border-neutral-700/80 text-neutral-100'
    : theme === 'beige'
      ? 'bg-[#efe6d6]/90 border-[#d6c7b0] text-[#3e3226]'
      : 'bg-white/90 border-slate-200 text-slate-800';

  const mutedText = isDark
    ? 'text-neutral-400'
    : theme === 'beige'
      ? 'text-[#6c5d4c]'
      : 'text-slate-500';

  const chipBg = isDark
    ? 'bg-neutral-800 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
    : theme === 'beige'
      ? 'bg-[#e5d9c5] border-[#cbb99f] text-[#3e3226] hover:bg-[#dacbb4]'
      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200';

  const inputBg = isDark
    ? 'bg-neutral-950/90 border-neutral-700 text-neutral-100 placeholder:text-neutral-500'
    : theme === 'beige'
      ? 'bg-[#faf4e8] border-[#cbb99f] text-[#3e3226] placeholder:text-[#8b7a68]'
      : 'bg-slate-50 border-slate-300 text-slate-800 placeholder:text-slate-400';

  const isBusy = Boolean(evaluation?.blocked);
  const isBypassedMode = Boolean(config.enabled && evaluation && !evaluation.applicable);
  const netGuardEnabled = Boolean(config.networkGuardEnabled);
  const netThresholdKBps = config.networkThresholdKBps ?? DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.networkThresholdKBps;
  const diskGuardEnabled = Boolean(config.diskGuardEnabled);
  const diskThresholdKBps = config.diskThresholdKBps ?? DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG.diskThresholdKBps;
  const activeRulesCount =
    (config.cpuGuardEnabled ? 1 : 0) +
    (netGuardEnabled ? 1 : 0) +
    (diskGuardEnabled ? 1 : 0) +
    (config.processGuardEnabled ? config.protectedApps.length : 0);

  const addAppsFromInput = (raw: string) => {
    const parsed = parseProtectedAppsInput(raw);
    if (!parsed.length) return;
    const merged = [...config.protectedApps];
    const seen = new Set(merged.map(m => m.toLowerCase()));
    for (const item of parsed) {
      if (merged.length >= MAX_PROTECTED_APPS) break;
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        merged.push(item);
      }
    }
    onChange({ ...config, protectedApps: merged });
    setAppInput('');
  };

  const addSingleApp = (name: string) => {
    const token = normalizeProcessToken(name);
    if (!token || config.protectedApps.length >= MAX_PROTECTED_APPS) return;
    if (config.protectedApps.some(a => a.toLowerCase() === token.toLowerCase())) return;
    onChange({ ...config, protectedApps: [...config.protectedApps, token] });
  };

  const removeApp = (name: string) => {
    onChange({
      ...config,
      protectedApps: config.protectedApps.filter(a => a.toLowerCase() !== name.toLowerCase()),
    });
  };

  return (
    <section
      aria-label={isEn ? 'Smart Pre-Shutdown Guards' : '스마트 종료 전 안전 가드'}
      className={`rounded-xl border transition-colors ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} ${cardSurface}`}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded(prev => !prev)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
              !config.enabled || isBypassedMode
                ? isDark
                  ? 'border-neutral-700 bg-neutral-800 text-neutral-400'
                  : 'border-slate-200 bg-slate-100 text-slate-400'
                : isBusy
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-500'
                  : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
            }`}
          >
            {isBusy ? <ShieldAlert className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-xs font-semibold">
                {isEn ? 'Smart Pre-Shutdown Guards' : '스마트 종료 전 안전 가드'}
              </span>
              <span
                className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                  !config.enabled || isBypassedMode
                    ? isDark
                      ? 'bg-neutral-800 text-neutral-400'
                      : 'bg-slate-200 text-slate-500'
                    : isBusy
                      ? 'bg-amber-500/20 text-amber-500'
                      : activeRulesCount > 0
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : isDark
                          ? 'bg-neutral-800 text-neutral-300'
                          : 'bg-slate-100 text-slate-600'
                }`}
              >
                {!config.enabled
                  ? isEn
                    ? 'OFF'
                    : '꺼짐'
                  : isBypassedMode
                    ? isEn
                      ? 'Not applied to mode'
                      : '이 모드 미적용'
                    : isBusy
                      ? isEn
                        ? `Busy · Auto-Defer +${config.autoDeferMinutes}m`
                        : `사용 중 · 자동 연기 +${config.autoDeferMinutes}분`
                      : activeRulesCount > 0
                        ? isEn
                          ? `${activeRulesCount} Guard${activeRulesCount > 1 ? 's' : ''} Armed`
                          : `${activeRulesCount}개 가드 활성`
                        : isEn
                          ? 'Standby'
                          : '대기 중'}
              </span>
            </div>
            <p className={`truncate text-[11px] ${mutedText}`}>
              {isBypassedMode
                ? isEn
                  ? 'Guards only run for Shutdown, Restart, Sleep, and Sign Out.'
                  : '종료·재시작·절전·로그아웃 모드에서만 안전 가드가 동작합니다.'
                : isBusy
                  ? isEn
                    ? evaluation?.reasonSummaryEn
                    : evaluation?.reasonSummaryKo
                  : isEn
                    ? `CPU ${config.cpuGuardEnabled ? `>=${config.cpuThresholdPct}%` : 'off'} · NET ${netGuardEnabled ? `>=${formatIoRate(netThresholdKBps)}` : 'off'} · Disk ${diskGuardEnabled ? `>=${formatIoRate(diskThresholdKBps)}` : 'off'} · Apps: ${config.protectedApps.length} · Defer +${config.autoDeferMinutes}m`
                    : `CPU ${config.cpuGuardEnabled ? `>=${config.cpuThresholdPct}%` : '끔'} · NET ${netGuardEnabled ? `>=${formatIoRate(netThresholdKBps)}` : '끔'} · 디스크 ${diskGuardEnabled ? `>=${formatIoRate(diskThresholdKBps)}` : '끔'} · 보호 앱 ${config.protectedApps.length}개 · 연기 +${config.autoDeferMinutes}분`}
            </p>
          </div>
          {expanded ? (
            <ChevronUp className={`h-4 w-4 shrink-0 ${mutedText}`} />
          ) : (
            <ChevronDown className={`h-4 w-4 shrink-0 ${mutedText}`} />
          )}
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          aria-label={isEn ? 'Toggle pre-shutdown guards' : '종료 전 안전 가드 사용'}
          onClick={() => onChange({ ...config, enabled: !config.enabled })}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
            config.enabled
              ? 'border-emerald-500 bg-emerald-500'
              : isDark
                ? 'border-neutral-600 bg-neutral-800'
                : 'border-slate-300 bg-slate-200'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              config.enabled ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {expanded && (
        <div className="mt-2.5 space-y-2.5 border-t border-current/10 pt-2.5 text-xs">
          {/* CPU Threshold Guard */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={config.cpuGuardEnabled}
                  onChange={e => onChange({ ...config, cpuGuardEnabled: e.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <Cpu className="h-3.5 w-3.5 text-sky-500" />
                <span>{isEn ? 'Defer while CPU load is high' : 'CPU 사용률이 높으면 자동 연기'}</span>
              </label>
              <span className={`font-mono text-[11px] ${mutedText}`}>
                {isEn ? 'Live' : '현재'}: {systemStatus?.cpu ?? '--'}% / {config.cpuThresholdPct}%
              </span>
            </div>

            {config.cpuGuardEnabled && (
              <div className="flex flex-wrap items-center gap-2 pl-5">
                <input
                  type="range"
                  min={10}
                  max={95}
                  step={5}
                  aria-label={isEn ? 'CPU threshold percentage' : 'CPU 임계치(%)'}
                  value={config.cpuThresholdPct}
                  onChange={e =>
                    onChange({ ...config, cpuThresholdPct: Number.parseInt(e.target.value, 10) || 70 })
                  }
                  className="h-1.5 flex-1 min-w-[110px] accent-sky-500"
                />
                <div className="flex flex-wrap gap-1">
                  {CPU_PRESETS.map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => onChange({ ...config, cpuThresholdPct: pct })}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                        config.cpuThresholdPct === pct
                          ? 'border-sky-500 bg-sky-500/20 text-sky-400'
                          : chipBg
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Network I/O Idle Guard */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={netGuardEnabled}
                  onChange={e => onChange({ ...config, networkGuardEnabled: e.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <Wifi className="h-3.5 w-3.5 text-emerald-500" />
                <span>{isEn ? 'Defer while network transfer is active' : '네트워크 전송 중이면 자동 연기'}</span>
              </label>
              <span className={`font-mono text-[11px] ${mutedText}`}>
                {isEn ? 'Live' : '현재'}:{' '}
                {typeof systemStatus?.netIoKBps === 'number' ? formatIoRate(systemStatus.netIoKBps) : '--'} /{' '}
                {formatIoRate(netThresholdKBps)}
              </span>
            </div>

            {netGuardEnabled && (
              <div className="flex flex-wrap items-center gap-2 pl-5">
                <input
                  type="range"
                  min={50}
                  max={20480}
                  step={50}
                  aria-label={isEn ? 'Network threshold (KB/s)' : '네트워크 임계치(KB/s)'}
                  value={Math.min(20480, netThresholdKBps)}
                  onChange={e =>
                    onChange({
                      ...config,
                      networkThresholdKBps: Number.parseInt(e.target.value, 10) || 500,
                    })
                  }
                  className="h-1.5 flex-1 min-w-[110px] accent-emerald-500"
                />
                <div className="flex flex-wrap gap-1">
                  {NET_PRESETS_KBPS.map(kbps => (
                    <button
                      key={kbps}
                      type="button"
                      onClick={() => onChange({ ...config, networkThresholdKBps: kbps })}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                        netThresholdKBps === kbps
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-500'
                          : chipBg
                      }`}
                    >
                      {formatIoRate(kbps)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Disk I/O Idle Guard */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={diskGuardEnabled}
                  onChange={e => onChange({ ...config, diskGuardEnabled: e.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <HardDrive className="h-3.5 w-3.5 text-violet-500" />
                <span>{isEn ? 'Defer while disk I/O is active' : '디스크 읽기/쓰기 중이면 자동 연기'}</span>
              </label>
              <span className={`font-mono text-[11px] ${mutedText}`}>
                {isEn ? 'Live' : '현재'}:{' '}
                {typeof systemStatus?.diskIoKBps === 'number' ? formatIoRate(systemStatus.diskIoKBps) : '--'} /{' '}
                {formatIoRate(diskThresholdKBps)}
              </span>
            </div>

            {diskGuardEnabled && (
              <div className="flex flex-wrap items-center gap-2 pl-5">
                <input
                  type="range"
                  min={100}
                  max={51200}
                  step={100}
                  aria-label={isEn ? 'Disk I/O threshold (KB/s)' : '디스크 I/O 임계치(KB/s)'}
                  value={Math.min(51200, diskThresholdKBps)}
                  onChange={e =>
                    onChange({
                      ...config,
                      diskThresholdKBps: Number.parseInt(e.target.value, 10) || 1024,
                    })
                  }
                  className="h-1.5 flex-1 min-w-[110px] accent-violet-500"
                />
                <div className="flex flex-wrap gap-1">
                  {DISK_PRESETS_KBPS.map(kbps => (
                    <button
                      key={kbps}
                      type="button"
                      onClick={() => onChange({ ...config, diskThresholdKBps: kbps })}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                        diskThresholdKBps === kbps
                          ? 'border-violet-500 bg-violet-500/20 text-violet-400'
                          : chipBg
                      }`}
                    >
                      {formatIoRate(kbps)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Protected Apps Guard */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={config.processGuardEnabled}
                  onChange={e => {
                    const checked = e.target.checked;
                    onChange({ ...config, processGuardEnabled: checked });
                    if (!checked) setShowLivePicker(false);
                  }}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <Terminal className="h-3.5 w-3.5 text-amber-500" />
                <span>
                  {isEn ? 'Defer while protected apps are running' : '보호 앱이 실행 중이면 자동 연기'}
                </span>
              </label>
              <button
                type="button"
                onClick={() => {
                  if (!config.processGuardEnabled) {
                    onChange({ ...config, processGuardEnabled: true });
                    setShowLivePicker(true);
                    return;
                  }
                  setShowLivePicker(prev => !prev);
                }}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${chipBg}`}
              >
                {config.processGuardEnabled && showLivePicker
                  ? isEn
                    ? 'Hide Running'
                    : '목록 닫기'
                  : isEn
                    ? `Pick Running (${liveSuggestions.length})`
                    : `실행 중 앱 선택 (${liveSuggestions.length})`}
              </button>
            </div>

            {config.processGuardEnabled && (
              <div className="space-y-1.5 pl-5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={appInput}
                    onChange={e => setAppInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addAppsFromInput(appInput);
                      }
                    }}
                    placeholder={
                      isEn ? 'e.g. ffmpeg, obs64, docker, blender' : '예: ffmpeg, obs64, docker, blender'
                    }
                    className={`flex-1 rounded-lg border px-2.5 py-1 text-xs outline-none focus:border-emerald-500 ${inputBg}`}
                  />
                  <button
                    type="button"
                    onClick={() => addAppsFromInput(appInput)}
                    disabled={!appInput.trim() || config.protectedApps.length >= MAX_PROTECTED_APPS}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-500 transition-colors hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isEn ? 'Add' : '추가'}
                  </button>
                </div>

                {config.protectedApps.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {config.protectedApps.map(app => {
                      const activeNow = matchedProcesses.some(m => doesProcessMatchRule(m, app));
                      return (
                        <span
                          key={app}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            activeNow
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-500'
                              : chipBg
                          }`}
                        >
                          <span>{app}</span>
                          {activeNow && (
                            <span className="text-[9px] font-bold uppercase">
                              {isEn ? 'RUN' : '실행'}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={isEn ? `Remove ${app}` : `${app} 제거`}
                            onClick={() => removeApp(app)}
                            className="opacity-70 hover:opacity-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {showLivePicker && (
                  <div className={`rounded-lg border p-2 ${inputBg}`}>
                    <p className={`mb-1.5 text-[10px] font-medium ${mutedText}`}>
                      {liveSuggestions.length > 0
                        ? isEn
                          ? 'Click a live OS process below to protect it:'
                          : '현재 OS에서 실행 중인 프로세스를 클릭하여 추가하세요:'
                        : isEn
                          ? 'No additional unadded processes detected right now.'
                          : '추가할 수 있는 실행 중 프로세스가 없습니다.'}
                    </p>
                    <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                      {liveSuggestions.map(proc => (
                        <button
                          key={proc}
                          type="button"
                          onClick={() => addSingleApp(proc)}
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${chipBg}`}
                        >
                          <Plus className="h-2.5 w-2.5" />
                          <span>{proc}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Auto-Defer Policy */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-current/10 pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`text-[11px] font-medium ${mutedText}`}>
                {isEn ? 'Auto-Defer:' : '자동 연기:'}
              </span>
              {DEFER_MINUTE_PRESETS.map(min => (
                <button
                  key={min}
                  type="button"
                  onClick={() => onChange({ ...config, autoDeferMinutes: min })}
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    config.autoDeferMinutes === min
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-500'
                      : chipBg
                  }`}
                >
                  +{min}
                  {isEn ? 'm' : '분'}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1.5 text-[11px]">
              <span className={mutedText}>{isEn ? 'Max Defers:' : '최대 연기:'}</span>
              <select
                value={config.maxAutoDefers}
                onChange={e =>
                  onChange({ ...config, maxAutoDefers: Number.parseInt(e.target.value, 10) || 0 })
                }
                aria-label={isEn ? 'Max auto deferrals' : '최대 자동 연기 횟수'}
                className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold outline-none ${inputBg}`}
              >
                {[0, 1, 2, 3, 5, 10].map(n => (
                  <option key={n} value={n}>
                    {n === 0 ? (isEn ? '0 (Off)' : '0회 (안 함)') : `${n}x`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </section>
  );
};
