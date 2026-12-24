import React, { useState } from 'react';
import { Layers, Tag, X } from 'lucide-react';
import { AppLang } from '../../utils/i18n';
import {
  formatLatencyBadge,
  getTagChipColor,
  type GroupSummary,
} from '../../utils/fleetRosterUtils';

export interface FleetGroupSummaryStripProps {
  lang: AppLang;
  isLight: boolean;
  panelSurface: string;
  inputSurface: string;
  subtleBtn: string;
  subText: string;
  totalDevices: number;
  groupSummaries: GroupSummary[];
  groupFilter: string;
  onSelectGroup: (group: string) => void;
  allTags: string[];
  tagFilter: string;
  onSelectTag: (tag: string) => void;
  selectedIps: string[];
  onBulkAssignMeta: (
    ips: string[],
    patch: { group?: string; addTag?: string; removeTag?: string }
  ) => Promise<void>;
}

export const FleetGroupSummaryStrip: React.FC<FleetGroupSummaryStripProps> = ({
  lang,
  isLight,
  panelSurface,
  inputSurface,
  subtleBtn,
  subText,
  totalDevices,
  groupSummaries,
  groupFilter,
  onSelectGroup,
  allTags,
  tagFilter,
  onSelectTag,
  selectedIps,
  onBulkAssignMeta,
}) => {
  const L = (ko: string, en: string) => (lang === 'en' ? en : ko);
  const [bulkGroup, setBulkGroup] = useState('');
  const [bulkTag, setBulkTag] = useState('');
  const [busy, setBusy] = useState(false);

  if (totalDevices === 0) return null;

  const handleApplyGroup = async () => {
    const clean = bulkGroup.trim();
    if (!clean || selectedIps.length === 0 || busy) return;
    setBusy(true);
    try {
      await onBulkAssignMeta(selectedIps, { group: clean });
      setBulkGroup('');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyTag = async () => {
    const clean = bulkTag.trim();
    if (!clean || selectedIps.length === 0 || busy) return;
    setBusy(true);
    try {
      await onBulkAssignMeta(selectedIps, { addTag: clean });
      setBulkTag('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={L('호스트 그룹 및 태그 필터', 'Host groups and tag filters')}
      className={`border rounded-lg p-2.5 space-y-2 pc-surface-enter ${panelSurface}`}
    >
      {/* Group summary row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`text-[10.5px] font-bold flex items-center gap-1 mr-1 ${subText}`}>
          <Layers className="w-3 h-3 shrink-0" />
          <span>{L('그룹', 'Groups')}</span>
        </span>
        <button
          type="button"
          aria-pressed={groupFilter === 'ALL'}
          onClick={() => onSelectGroup('ALL')}
          className={`px-2 py-0.5 rounded border text-[10.5px] font-bold font-mono tabular-nums cursor-pointer transition-colors ${
            groupFilter === 'ALL'
              ? 'bg-blue-600 border-blue-500 text-white'
              : subtleBtn
          }`}
        >
          {L('전체', 'ALL')} ({totalDevices})
        </button>
        {groupSummaries.map((g) => {
          const active = groupFilter === g.group;
          const badge = formatLatencyBadge(
            g.avgLatencyMs,
            g.online > 0 ? 'online' : g.failed > 0 ? 'failed' : 'offline',
            lang,
            isLight
          );
          return (
            <button
              key={g.group}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectGroup(active ? 'ALL' : g.group)}
              className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                active
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : subtleBtn
              }`}
            >
              <span className="truncate max-w-[120px]">{g.group}</span>
              <span
                className={`font-mono tabular-nums text-[10px] ${
                  active
                    ? 'text-blue-100'
                    : g.online > 0
                    ? isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                    : subText
                }`}
              >
                {g.online}/{g.total}
              </span>
              {g.avgLatencyMs !== undefined && (
                <span
                  className={`font-mono tabular-nums text-[9.5px] px-1 rounded border ${
                    active ? 'bg-white/15 border-white/25 text-white' : badge.badgeClass
                  }`}
                >
                  {badge.label}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tag filter row */}
      {allTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-[10.5px] font-bold flex items-center gap-1 mr-1 ${subText}`}>
            <Tag className="w-3 h-3 shrink-0" />
            <span>{L('태그', 'Tags')}</span>
          </span>
          {tagFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectTag('ALL')}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${subtleBtn}`}
              title={L('태그 필터 해제', 'Clear tag filter')}
            >
              <X className="w-2.5 h-2.5" />
              <span>{L('해제', 'Clear')}</span>
            </button>
          )}
          {allTags.map((tag) => {
            const active = tagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectTag(active ? 'ALL' : tag)}
                className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : getTagChipColor(tag, isLight)
                }`}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      )}

      {/* Bulk group / tag assignment bar when hosts are selected */}
      {selectedIps.length > 0 && (
        <div
          className={`flex flex-wrap items-center gap-2 pt-2 border-t text-[10.5px] ${
            isLight ? 'border-slate-200' : 'border-white/10'
          }`}
        >
          <span className="font-bold text-blue-500 font-mono tabular-nums whitespace-nowrap">
            {L(`선택 ${selectedIps.length}대 일괄 분류:`, `Bulk tag (${selectedIps.length} selected):`)}
          </span>
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={bulkGroup}
              onChange={(e) => setBulkGroup(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleApplyGroup();
              }}
              placeholder={L('새 그룹명 (예: 2층)', 'Group name...')}
              aria-label={L('선택 호스트에 지정할 그룹명', 'Group name to assign to selected hosts')}
              className={`w-32 border rounded px-2 py-0.5 text-[10.5px] ${inputSurface}`}
            />
            <button
              type="button"
              disabled={busy || !bulkGroup.trim()}
              onClick={() => void handleApplyGroup()}
              className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-bold cursor-pointer whitespace-nowrap"
            >
              {L('그룹 적용', 'Set Group')}
            </button>
          </div>
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={bulkTag}
              onChange={(e) => setBulkTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleApplyTag();
              }}
              placeholder={L('태그 추가 (예: gpu, exam)', 'Add tag (comma-sep)')}
              aria-label={L('선택 호스트에 추가할 태그', 'Tag to add to selected hosts')}
              className={`w-36 border rounded px-2 py-0.5 text-[10.5px] font-mono ${inputSurface}`}
            />
            <button
              type="button"
              disabled={busy || !bulkTag.trim()}
              onClick={() => void handleApplyTag()}
              className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white font-bold cursor-pointer whitespace-nowrap"
            >
              {L('+ 태그', '+ Tag')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
