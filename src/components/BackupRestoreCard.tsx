import React, { useMemo, useRef, useState } from 'react';
import { Download, Upload, CheckCircle2, AlertCircle, Eye, X, Undo2 } from 'lucide-react';
import { APP_VERSION } from '../types';
import {
  applyBackupSnapshot,
  createBackupSnapshot,
  downloadBackupFile,
  parseAndValidateBackup,
  resolveBackupMergeStats,
  summarizeBackupSnapshot,
  type BackupRestoreMode,
  type PowerControllerBackupV1,
} from '../utils/backupHelpers';

export interface BackupRestoreCardProps {
  L: (ko: string, en: string) => string;
  isLight: boolean;
  panelClass: string;
  primaryTextClass: string;
  secondaryTextClass: string;
  subtleBtnClass: string;
  onRestored?: (message: string) => void;
}

function formatPreviewTimestamp(iso: string, L: (ko: string, en: string) => string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(L('ko-KR', 'en-US'), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const BackupRestoreCard: React.FC<BackupRestoreCardProps> = ({
  L,
  isLight,
  panelClass,
  primaryTextClass,
  secondaryTextClass,
  subtleBtnClass,
  onRestored,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<PowerControllerBackupV1 | null>(null);
  const [pendingFilename, setPendingFilename] = useState<string>('');
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [undoSnapshot, setUndoSnapshot] = useState<PowerControllerBackupV1 | null>(null);

  const handleExport = () => {
    try {
      const snapshot = createBackupSnapshot(APP_VERSION);
      const filename = downloadBackupFile(snapshot);
      const totalRules = snapshot.schedules.length + snapshot.desktopSchedules.length;
      setStatus({
        kind: 'ok',
        text: L(
          `백업 저장 완료: ${filename} (규칙 ${totalRules}건 · 즐겨찾기 ${snapshot.favorites.length}건)`,
          `Exported ${filename} (${totalRules} rules · ${snapshot.favorites.length} favorites)`
        ),
      });
    } catch {
      setStatus({
        kind: 'err',
        text: L('백업 파일을 생성하지 못했습니다.', 'Failed to create backup file.'),
      });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseAndValidateBackup(text);
      if ('error' in parsed) {
        setPendingBackup(null);
        setPendingFilename('');
        const msg =
          parsed.error === 'file_too_large'
            ? L('백업 파일 크기가 제한(2MB)을 초과했습니다.', 'Backup file exceeds 2MB limit.')
            : parsed.error === 'unsupported_app' || parsed.error === 'unsupported_schema'
            ? L('지원하지 않는 백업 형식 또는 버전입니다.', 'Unsupported backup format or schema version.')
            : L('유효한 JSON 백업 파일이 아닙니다.', 'Invalid JSON backup file.');
        setStatus({ kind: 'err', text: msg });
        return;
      }

      setStatus(null);
      setRestoreMode('merge');
      setPendingFilename(file.name);
      setPendingBackup(parsed.data);
    } catch {
      setPendingBackup(null);
      setPendingFilename('');
      setStatus({
        kind: 'err',
        text: L('백업 파일을 읽는 중 오류가 발생했습니다.', 'Error reading backup file.'),
      });
    }
  };

  const handleConfirmApply = () => {
    if (!pendingBackup) return;
    // Capture current state right before applying so user can roll back in one click
    const rollback = createBackupSnapshot(APP_VERSION);
    const summary = applyBackupSnapshot(pendingBackup, undefined, { mode: restoreMode });
    setUndoSnapshot(rollback);
    setPendingBackup(null);
    setPendingFilename('');
    const modeLabel =
      summary.mode === 'merge' ? L('병합', 'Merged') : L('전체 교체', 'Replaced');
    const totalUpdated =
      summary.updatedWebRules + summary.updatedDesktopRules + summary.updatedFavorites;
    const msg =
      summary.mode === 'merge'
        ? L(
            `실시간 복원 완료 (${modeLabel}): 설정 ${summary.appliedPreferences}개 · 웹 규칙 ${summary.webRulesCount}건(+${summary.addedWebRules}${summary.updatedWebRules > 0 ? `/↻${summary.updatedWebRules}` : ''}) · 데스크톱 ${summary.desktopRulesCount}건(+${summary.addedDesktopRules}${summary.updatedDesktopRules > 0 ? `/↻${summary.updatedDesktopRules}` : ''}) · 즐겨찾기 ${summary.favoritesCount}건(+${summary.addedFavorites}${summary.updatedFavorites > 0 ? `/↻${summary.updatedFavorites}` : ''})${totalUpdated > 0 ? ` · 중복 덮어쓰기 ${totalUpdated}건` : ''}`,
            `Applied live (${modeLabel}): ${summary.appliedPreferences} settings · ${summary.webRulesCount} web rules (+${summary.addedWebRules}${summary.updatedWebRules > 0 ? `/↻${summary.updatedWebRules}` : ''}) · ${summary.desktopRulesCount} desktop (+${summary.addedDesktopRules}${summary.updatedDesktopRules > 0 ? `/↻${summary.updatedDesktopRules}` : ''}) · ${summary.favoritesCount} favorites (+${summary.addedFavorites}${summary.updatedFavorites > 0 ? `/↻${summary.updatedFavorites}` : ''})${totalUpdated > 0 ? ` · ${totalUpdated} updated` : ''}`
          )
        : L(
            `실시간 복원 완료 (${modeLabel}): 설정 ${summary.appliedPreferences}개 · 웹 규칙 ${summary.webRulesCount}건 · 데스크톱 규칙 ${summary.desktopRulesCount}건 · 즐겨찾기 ${summary.favoritesCount}건`,
            `Applied live (${modeLabel}): ${summary.appliedPreferences} settings · ${summary.webRulesCount} web rules · ${summary.desktopRulesCount} desktop rules · ${summary.favoritesCount} favorites`
          );
    setStatus({ kind: 'ok', text: msg });
    onRestored?.(msg);
  };

  const handleUndoRestore = () => {
    if (!undoSnapshot) return;
    const summary = applyBackupSnapshot(undoSnapshot, undefined, { mode: 'replace' });
    setUndoSnapshot(null);
    const msg = L(
      `이전 상태로 되돌림 완료: 설정 ${summary.appliedPreferences}개 · 웹 규칙 ${summary.webRulesCount}건 · 데스크톱 규칙 ${summary.desktopRulesCount}건 · 즐겨찾기 ${summary.favoritesCount}건`,
      `Reverted to previous state: ${summary.appliedPreferences} settings · ${summary.webRulesCount} web rules · ${summary.desktopRulesCount} desktop rules · ${summary.favoritesCount} favorites`
    );
    setStatus({ kind: 'ok', text: msg });
    onRestored?.(msg);
  };

  const handleCancelPreview = () => {
    setPendingBackup(null);
    setPendingFilename('');
  };

  const preview = useMemo(
    () => (pendingBackup ? summarizeBackupSnapshot(pendingBackup) : null),
    [pendingBackup]
  );

  const mergeStats = useMemo(() => {
    if (!pendingBackup) return null;
    try {
      return resolveBackupMergeStats(createBackupSnapshot(APP_VERSION), pendingBackup);
    } catch {
      return null;
    }
  }, [pendingBackup]);

  const totalMergeConflicts = mergeStats
    ? mergeStats.web.updated + mergeStats.desktop.updated + mergeStats.favorites.updated
    : 0;

  const chipClass = isLight
    ? 'bg-white border-black/10 text-slate-700'
    : 'bg-white/5 border-white/10 text-gray-200';

  const modeBtnActive = 'bg-blue-600 text-white border-blue-600';
  const modeBtnIdle = isLight
    ? 'bg-white text-slate-700 border-black/15 hover:bg-slate-50'
    : 'bg-white/5 text-gray-300 border-white/15 hover:bg-white/10';

  return (
    <div className={`p-3 rounded-lg border space-y-2 ${panelClass}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`font-bold text-xs ${primaryTextClass}`}>
          {L('설정 및 스케줄 JSON 백업 · 복원', 'Settings & Schedule JSON Backup')}
        </span>
        <span className={`text-[10.5px] font-mono ${secondaryTextClass}`}>Schema v1</span>
      </div>
      <p className={`text-[11px] leading-snug ${secondaryTextClass}`}>
        {L(
          '예약 규칙, 즐겨찾기, 알람 시계, 위젯/타이머, 테마·사운드 설정을 병합 또는 교체 방식으로 미리보기 후 즉시 복원합니다.',
          'Export, or preview and apply schedules, favorites, alarm clock, widget/timer, theme, and audio settings via Merge or Replace.'
        )}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={handleExport}
          className={`py-1.5 px-2.5 rounded border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${subtleBtnClass}`}
        >
          <Download className="w-3.5 h-3.5 text-blue-500" />
          <span>{L('백업 내보내기 (.json)', 'Export Backup')}</span>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={`py-1.5 px-2.5 rounded border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${subtleBtnClass}`}
        >
          <Upload className="w-3.5 h-3.5 text-emerald-500" />
          <span>{L('백업 불러오기', 'Import Backup')}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label={L('백업 JSON 파일 선택', 'Choose backup JSON file')}
          onChange={handleImportFile}
          className="hidden"
        />
      </div>

      {preview && (
        <div
          role="region"
          aria-label={L('백업 복원 미리보기', 'Backup restore preview')}
          className={`rounded-lg border p-2.5 space-y-2 ${
            isLight
              ? 'bg-blue-50/70 border-blue-200 text-slate-800'
              : 'bg-blue-500/10 border-blue-500/30 text-blue-100'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Eye className="w-3.5 h-3.5 shrink-0 text-blue-500" />
              <span className="text-[11px] font-bold truncate">
                {L('복원 미리보기', 'Restore Preview')}
                {pendingFilename ? `: ${pendingFilename}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelPreview}
              aria-label={L('미리보기 닫기', 'Close preview')}
              className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className={`text-[10.5px] font-mono tabular-nums flex flex-wrap gap-x-3 gap-y-0.5 ${secondaryTextClass}`}>
            <span>v{preview.appVersion}</span>
            <span>{formatPreviewTimestamp(preview.exportedAt, L)}</span>
          </div>

          <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label={L('복원 방식 선택', 'Restore mode')}>
            <button
              type="button"
              role="radio"
              aria-checked={restoreMode === 'merge'}
              onClick={() => setRestoreMode('merge')}
              className={`py-1 px-2 rounded border text-[10.5px] font-bold cursor-pointer transition-colors ${
                restoreMode === 'merge' ? modeBtnActive : modeBtnIdle
              }`}
            >
              {L('병합 (기존 유지)', 'Merge (Keep Existing)')}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={restoreMode === 'replace'}
              onClick={() => setRestoreMode('replace')}
              className={`py-1 px-2 rounded border text-[10.5px] font-bold cursor-pointer transition-colors ${
                restoreMode === 'replace' ? modeBtnActive : modeBtnIdle
              }`}
            >
              {L('전체 교체 (덮어쓰기)', 'Replace (Overwrite)')}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 text-center">
            <div className={`rounded border px-1.5 py-1 ${chipClass}`}>
              <div className="text-[11px] font-bold tabular-nums">{preview.preferenceCount}</div>
              <div className={`text-[9.5px] ${secondaryTextClass}`}>{L('설정', 'Settings')}</div>
            </div>
            <div className={`rounded border px-1.5 py-1 ${chipClass}`}>
              <div className="text-[11px] font-bold tabular-nums">
                {restoreMode === 'merge' && mergeStats ? mergeStats.web.total : preview.webRulesCount}
              </div>
              <div className={`text-[9.5px] ${secondaryTextClass}`}>
                {L('웹 규칙', 'Web Rules')}
                {restoreMode === 'merge' && mergeStats && mergeStats.web.added > 0
                  ? ` (+${mergeStats.web.added})`
                  : ''}
                {restoreMode === 'merge' && mergeStats && mergeStats.web.updated > 0
                  ? ` ↻${mergeStats.web.updated}`
                  : ''}
              </div>
            </div>
            <div className={`rounded border px-1.5 py-1 ${chipClass}`}>
              <div className="text-[11px] font-bold tabular-nums">
                {restoreMode === 'merge' && mergeStats ? mergeStats.desktop.total : preview.desktopRulesCount}
              </div>
              <div className={`text-[9.5px] ${secondaryTextClass}`}>
                {L('데스크톱', 'Desktop')}
                {restoreMode === 'merge' && mergeStats && mergeStats.desktop.added > 0
                  ? ` (+${mergeStats.desktop.added})`
                  : ''}
                {restoreMode === 'merge' && mergeStats && mergeStats.desktop.updated > 0
                  ? ` ↻${mergeStats.desktop.updated}`
                  : ''}
              </div>
            </div>
            <div className={`rounded border px-1.5 py-1 ${chipClass}`}>
              <div className="text-[11px] font-bold tabular-nums">
                {restoreMode === 'merge' && mergeStats ? mergeStats.favorites.total : preview.favoritesCount}
              </div>
              <div className={`text-[9.5px] ${secondaryTextClass}`}>
                {L('즐겨찾기', 'Favorites')}
                {restoreMode === 'merge' && mergeStats && mergeStats.favorites.added > 0
                  ? ` (+${mergeStats.favorites.added})`
                  : ''}
                {restoreMode === 'merge' && mergeStats && mergeStats.favorites.updated > 0
                  ? ` ↻${mergeStats.favorites.updated}`
                  : ''}
              </div>
            </div>
          </div>

          {restoreMode === 'merge' && totalMergeConflicts > 0 && (
            <div
              role="note"
              className={`rounded border px-2 py-1 text-[10px] leading-snug ${
                isLight
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}
            >
              {L(
                `ID가 동일한 기존 항목 ${totalMergeConflicts}건은 백업 내용으로 업데이트되며, 나머지 항목은 그대로 유지됩니다.`,
                `${totalMergeConflicts} existing item(s) share matching IDs and will be updated; all other existing items stay untouched.`
              )}
            </div>
          )}

          {(preview.theme ||
            preview.lang ||
            preview.soundTheme ||
            preview.soundVolume !== undefined ||
            preview.alarmClockEnabled !== undefined ||
            preview.widgetDesign ||
            preview.graceSeconds !== undefined ||
            preview.preShutdownGuardEnabled !== undefined ||
            preview.customPresetsCount !== undefined) && (
            <div className="flex flex-wrap gap-1">
              {preview.theme && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${chipClass}`}>
                  {L('테마', 'Theme')}: {preview.theme}
                </span>
              )}
              {preview.lang && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${chipClass}`}>
                  {L('언어', 'Lang')}: {preview.lang.toUpperCase()}
                </span>
              )}
              {preview.soundTheme && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${chipClass}`}>
                  {L('사운드', 'Sound')}: {preview.soundTheme}
                </span>
              )}
              {preview.soundVolume !== undefined && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums ${chipClass}`}>
                  {L('볼륨', 'Vol')}: {preview.soundVolume}%
                </span>
              )}
              {preview.alarmClockEnabled !== undefined && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${chipClass}`}>
                  {L('알람 시계', 'Clock')}: {preview.alarmClockEnabled ? 'ON' : 'OFF'}
                </span>
              )}
              {preview.widgetDesign && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${chipClass}`}>
                  {L('위젯', 'Widget')}: {preview.widgetDesign}
                </span>
              )}
              {preview.graceSeconds !== undefined && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums ${chipClass}`}>
                  {L('유예', 'Grace')}: {preview.graceSeconds}s
                </span>
              )}
              {preview.preShutdownGuardEnabled !== undefined && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums ${chipClass}`}>
                  {L('가드', 'Guards')}: {preview.preShutdownGuardEnabled ? `ON (${preview.preShutdownGuardAppsCount ?? 0})` : 'OFF'}
                </span>
              )}
              {preview.customPresetsCount !== undefined && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums ${chipClass}`}>
                  {L('프리셋', 'Presets')}: {preview.customPresetsCount}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={handleConfirmApply}
              className="py-1.5 px-2.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer transition-colors"
            >
              {L('즉시 적용', 'Apply Live')}
            </button>
            <button
              type="button"
              onClick={handleCancelPreview}
              className={`py-1.5 px-2.5 rounded border text-[11px] font-bold cursor-pointer transition-colors ${subtleBtnClass}`}
            >
              {L('취소', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {status && (
        <div
          role="status"
          className={`text-[10.5px] flex items-start justify-between gap-2 rounded px-2 py-1.5 border ${
            status.kind === 'ok'
              ? isLight
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : isLight
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <div className="flex items-start gap-1.5 min-w-0">
            {status.kind === 'ok' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span className="leading-snug break-words">{status.text}</span>
          </div>
          {status.kind === 'ok' && undoSnapshot && (
            <button
              type="button"
              onClick={handleUndoRestore}
              className={`shrink-0 px-2 py-0.5 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                isLight
                  ? 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/60'
              }`}
            >
              <Undo2 className="w-3 h-3" />
              <span>{L('되돌리기', 'Undo')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
