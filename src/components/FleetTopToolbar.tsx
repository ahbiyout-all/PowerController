import React from 'react';
import {
  Clock,
  Download,
  Globe,
  Grid,
  History,
  KeyRound,
  Leaf,
  List,
  Monitor,
  Plus,
  Radio,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import { LabDeviceStatus, LicenseInfo } from '../types';

export interface FleetTopToolbarProps {
  L: (ko: string, en: string) => string;
  isLight: boolean;
  panelSurface: string;
  cardSurface: string;
  inputSurface: string;
  dividerBorder: string;
  subText: string;
  subtleBtn: string;
  kpis: {
    total: number;
    online: number;
    offline: number;
    failed: number;
    selected: number;
  };
  beaconActive: boolean;
  authToolbarAction?: React.ReactNode;
  licenseInfo?: LicenseInfo;
  onOpenCommercialLicense?: () => void;
  isDiscovering: boolean;
  onDiscoverLanAgents: () => void;
  pendingQueueCount: number;
  onToggleQueueDrawer: () => void;
  onToggleAddHost: () => void;
  onToggleRangeScanner: () => void;
  onTriggerCsvImport: () => void;
  onExportCsv: () => void;
  devicesCount: number;
  selectedCount: number;
  onRemoveSelectedHosts: () => void;
  onOpenMainController?: () => void;
  onToggleAuditDrawer?: () => void;
  onToggleEnergyDrawer?: () => void;
  onToggleOperatorAuth?: () => void;
  operatorLabel?: string;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  groupFilter: string;
  onGroupFilterChange: (val: string) => void;
  groups: string[];
  statusFilter: 'all' | LabDeviceStatus;
  onStatusFilterChange: (val: 'all' | LabDeviceStatus) => void;
  viewMode: 'grid' | 'table';
  onViewModeChange: (val: 'grid' | 'table') => void;
  gridCols: 5 | 8 | 10;
  onGridColsChange: (val: 5 | 8 | 10) => void;
  autoPoll: boolean;
  onAutoPollChange: (val: boolean) => void;
  children?: React.ReactNode;
}

export const FleetTopToolbar: React.FC<FleetTopToolbarProps> = ({
  L,
  isLight,
  panelSurface,
  cardSurface,
  inputSurface,
  dividerBorder,
  subText,
  subtleBtn,
  kpis,
  beaconActive,
  authToolbarAction,
  licenseInfo,
  onOpenCommercialLicense,
  isDiscovering,
  onDiscoverLanAgents,
  pendingQueueCount,
  onToggleQueueDrawer,
  onToggleAddHost,
  onToggleRangeScanner,
  onTriggerCsvImport,
  onExportCsv,
  devicesCount,
  selectedCount,
  onRemoveSelectedHosts,
  onOpenMainController,
  onToggleAuditDrawer,
  onToggleEnergyDrawer,
  onToggleOperatorAuth,
  operatorLabel,
  searchQuery,
  onSearchQueryChange,
  groupFilter,
  onGroupFilterChange,
  groups,
  statusFilter,
  onStatusFilterChange,
  viewMode,
  onViewModeChange,
  gridCols,
  onGridColsChange,
  autoPoll,
  onAutoPollChange,
  children,
}) => {
  return (
    <div className={`border rounded-lg p-2.5 space-y-2 ${panelSurface}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <div className="font-bold text-[13px] flex items-center gap-1.5 whitespace-nowrap">
            <Monitor className="w-4 h-4 text-blue-500 shrink-0" />
            <span>{L('네트워크 통합 원격 관제 타워', 'Network Fleet Control Tower')}</span>
          </div>
          <div className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${subText}`}>
            {L(
              `등록 ${kpis.total} · 온라인 ${kpis.online} · 오프라인 ${kpis.offline} · 실패 ${kpis.failed} · 선택 ${kpis.selected}`,
              `Registered ${kpis.total} · Online ${kpis.online} · Offline ${kpis.offline} · Failed ${kpis.failed} · Selected ${kpis.selected}`
            )}
          </div>
          <div
            className={`text-[10.5px] font-mono flex items-center gap-1 whitespace-nowrap ${
              beaconActive ? (isLight ? 'text-emerald-700' : 'text-emerald-400') : subText
            }`}
            title={L('TCP 9988/9989 상시 세션 및 UDP 9986 자동 탐색 상태', 'TCP 9988/9989 Session & UDP 9986 Beacon Status')}
          >
            <Radio className="w-3 h-3 shrink-0" />
            <span>{beaconActive ? 'TCP 9989 · UDP 9986' : 'TCP 9989 Standby'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {authToolbarAction}
          {onOpenCommercialLicense && (
            <button
              type="button"
              onClick={onOpenCommercialLicense}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-500" />
              <span>{licenseInfo ? `${licenseInfo.tier} (${licenseInfo.maxSeats === 0 ? '∞' : licenseInfo.maxSeats})` : 'v3.0 License'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDiscoverLanAgents}
            disabled={isDiscovering}
            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Wifi className={`w-3.5 h-3.5 ${isDiscovering ? 'animate-pulse' : ''}`} />
            <span>{L('LAN 자동 탐지', 'Auto Discover')}</span>
          </button>
          <button
            type="button"
            onClick={onToggleQueueDrawer}
            className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap font-mono tabular-nums ${
              pendingQueueCount > 0
                ? isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-amber-600/20 border-amber-500/40 text-amber-300'
                : subtleBtn
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{L(`대기 큐 (${pendingQueueCount})`, `Queue (${pendingQueueCount})`)}</span>
          </button>
          <button
            type="button"
            onClick={onToggleAddHost}
            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{L('PC 등록', 'Add PC')}</span>
          </button>
          <button
            type="button"
            onClick={onToggleRangeScanner}
            className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
          >
            <Globe className="w-3.5 h-3.5 text-teal-500" />
            <span>{L('IP 대역 스캔', 'LAN Scan')}</span>
          </button>
          <button
            type="button"
            onClick={onTriggerCsvImport}
            className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
          >
            <Upload className="w-3.5 h-3.5 text-indigo-500" />
            <span>{L('CSV 등록', 'Import')}</span>
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            disabled={devicesCount === 0}
            className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap ${subtleBtn}`}
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span>{L('CSV 저장', 'Export')}</span>
          </button>
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={onRemoveSelectedHosts}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              title={L('선택한 PC를 목록에서 제거', 'Remove selected PCs from roster')}
            >
              <Trash2 className="w-3.5 h-3.5 text-red-500" />
              <span>{L(`선택 삭제 (${selectedCount})`, `Remove (${selectedCount})`)}</span>
            </button>
          )}
          {onToggleEnergyDrawer && (
            <button
              type="button"
              onClick={onToggleEnergyDrawer}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              title={L('예상 절전량 및 요금 절감 리포트', 'Energy & Cost Savings Report')}
            >
              <Leaf className="w-3.5 h-3.5 text-emerald-500" />
              <span>{L('절전 리포트', 'Energy')}</span>
            </button>
          )}
          {onToggleAuditDrawer && (
            <button
              type="button"
              onClick={onToggleAuditDrawer}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              title={L('영구 운영 감사 로그', 'Persistent Audit Log')}
            >
              <History className="w-3.5 h-3.5 text-blue-500" />
              <span>{L('감사 로그', 'Audit')}</span>
            </button>
          )}
          {onToggleOperatorAuth && (
            <button
              type="button"
              onClick={onToggleOperatorAuth}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
              title={L('운영자 계정 · 권한 관리', 'Operator Accounts & RBAC')}
            >
              <Shield className="w-3.5 h-3.5 text-indigo-500" />
              <span>{operatorLabel || L('운영자', 'Auth')}</span>
            </button>
          )}
          {onOpenMainController && (
            <button
              type="button"
              onClick={onOpenMainController}
              className={`px-2.5 py-1 rounded border font-semibold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap ${subtleBtn}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-500" />
              <span>{L('메인 컨트롤러', 'Main Controller')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Drawers */}
      {children}

      {/* Filter, Search, Layout View Switch, Cols & Auto-Poll */}
      <div className={`flex flex-wrap items-center gap-2 pt-2 border-t ${dividerBorder}`}>
        <div className="relative flex-1 min-w-[160px]">
          <Search className={`w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 ${subText}`} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder={L('좌석번호 / IP / 호스트명 / MAC 검색...', 'Search Seat# / IP / Host / MAC...')}
            className={`w-full border rounded pl-7 pr-2 py-1 text-[11px] font-mono ${inputSurface}`}
          />
        </div>

        <select
          value={groupFilter}
          onChange={(e) => onGroupFilterChange(e.target.value)}
          className={`border rounded px-2 py-1 text-[11px] font-semibold cursor-pointer ${inputSurface}`}
        >
          {groups.map((g) => (
            <option key={g} value={g}>
              {g === 'ALL' ? L('전체 그룹', 'All Groups') : g}
            </option>
          ))}
        </select>

        <div className={`flex items-center border rounded p-0.5 ${cardSurface}`}>
          {(['all', 'online', 'offline', 'failed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onStatusFilterChange(st)}
              className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? st === 'failed'
                    ? 'bg-red-600 text-white'
                    : st === 'online'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-blue-600 text-white'
                  : subText
              }`}
            >
              {st === 'all' && L('전체', 'All')}
              {st === 'online' && L('온라인', 'Online')}
              {st === 'offline' && L('오프라인', 'Offline')}
              {st === 'failed' && L('실패', 'Failed')}
            </button>
          ))}
        </div>

        {/* Seat Grid <-> Table View Switch */}
        <div className={`flex items-center border rounded p-0.5 ${cardSurface}`}>
          <button
            type="button"
            onClick={() => onViewModeChange('grid')}
            className={`px-2 py-0.5 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              viewMode === 'grid' ? 'bg-blue-600 text-white' : subText
            }`}
          >
            <Grid className="w-3 h-3" />
            <span>{L('좌석 그리드', 'Seat Grid')}</span>
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('table')}
            className={`px-2 py-0.5 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              viewMode === 'table' ? 'bg-blue-600 text-white' : subText
            }`}
          >
            <List className="w-3 h-3" />
            <span>{L('상세 목록', 'Table')}</span>
          </button>
        </div>

        {viewMode === 'grid' && (
          <select
            value={gridCols}
            onChange={(e) => onGridColsChange(Number(e.target.value) as 5 | 8 | 10)}
            className={`border rounded px-1.5 py-1 text-[11px] font-mono tabular-nums cursor-pointer ${inputSurface}`}
            title={L('좌석 배치 열 수', 'Seat Map Columns')}
          >
            <option value={5}>5 {L('열', 'cols')}</option>
            <option value={8}>8 {L('열', 'cols')}</option>
            <option value={10}>10 {L('열', 'cols')}</option>
          </select>
        )}

        <label className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={autoPoll}
            onChange={(e) => onAutoPollChange(e.target.checked)}
            className="rounded border-gray-500 text-emerald-600 focus:ring-0"
          />
          <span className={autoPoll ? (isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400 font-bold') : subText}>
            {L('15초 실폴링', '15s Live Poll')}
          </span>
        </label>
      </div>
    </div>
  );
};
