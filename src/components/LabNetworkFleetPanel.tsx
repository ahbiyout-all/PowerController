import React, { useEffect, useState } from 'react';
import {
  LabDevice,
  LicenseInfo,
  ThemeType,
} from '../types';
import { AppLang } from '../utils/i18n';
import { isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import {
  clearOperatorBearerToken,
  getOperatorAuthHeaders,
  getOperatorBearerToken,
  getOperatorUser,
  setOperatorSession,
} from '../utils/operatorSession';
import {
  type BackendHostItem,
  LAB_SCHEDULE_PROFILES,
  mapBackendHost,
  normalizeMacInput,
  parseTagsInput,
} from '../utils/fleetRosterUtils';
import { useLabNetworkFleet } from '../hooks/useLabNetworkFleet';
import { FleetRangeScannerDrawer } from './FleetRangeScannerDrawer';
import { FleetDiscoveryDrawer } from './FleetDiscoveryDrawer';
import { FleetQueueDrawer } from './FleetQueueDrawer';
import { FleetAddHostDrawer } from './FleetAddHostDrawer';
import { FleetRemoteRulesDrawer } from './FleetRemoteRulesDrawer';
import { FleetHostMatrix } from './FleetHostMatrix';
import { FleetCommandRail } from './FleetCommandRail';
import { FleetTopToolbar } from './FleetTopToolbar';
import { FleetGroupSummaryStrip } from './fleet/FleetGroupSummaryStrip';
import { FleetAuditLogDrawer } from './fleet/FleetAuditLogDrawer';
import { FleetEnergyReportDrawer } from './fleet/FleetEnergyReportDrawer';
import { FleetOperatorAuthDrawer, type OperatorUser } from './fleet/FleetOperatorAuthDrawer';

export { LAB_SCHEDULE_PROFILES };

export interface LabNetworkFleetPanelProps {
  lang: AppLang;
  theme: ThemeType;
  devices?: LabDevice[];
  onDevicesChange?: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  selectedIps?: string[];
  onSelectedIpsChange?: React.Dispatch<React.SetStateAction<string[]>>;
  consoleLogs?: string[];
  onAppendConsoleLog?: (line: string) => void;
  onClearConsoleLogs?: () => void;
  authToken?: string;
  masterKey?: string;
  onOpenMainController?: () => void;
  licenseInfo?: LicenseInfo;
  senderHwid?: string;
  onOpenCommercialLicense?: () => void;
  onToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onPlaySound?: (kind: 'buttonClick' | 'actionSuccess' | 'timerAlarm') => void;
  onTargetIpsSync?: (ipsJoined: string) => void;
  authToolbarAction?: React.ReactNode;
  authDrawerContent?: React.ReactNode;
}

export const LabNetworkFleetPanel: React.FC<LabNetworkFleetPanelProps> = ({
  lang,
  theme,
  devices: controlledDevices,
  onDevicesChange,
  selectedIps: controlledSelectedIps,
  onSelectedIpsChange,
  consoleLogs: controlledConsoleLogs,
  onAppendConsoleLog,
  onClearConsoleLogs,
  authToken = '',
  licenseInfo,
  onOpenCommercialLicense,
  onOpenMainController,
  onToast,
  onPlaySound,
  onTargetIpsSync,
  authToolbarAction,
  authDrawerContent,
}) => {
  const isLight = theme === 'white' || theme === 'beige';

  // Operator session token lives strictly in JS/React memory (never persisted to localStorage)
  const [authBearerToken, setAuthBearerToken] = useState<string>(() => getOperatorBearerToken() || '');
  const [operatorUser, setOperatorUser] = useState<OperatorUser | null>(() => getOperatorUser());
  const [operatorAuthEnabled, setOperatorAuthEnabled] = useState(false);
  const [operatorSetupRequired, setOperatorSetupRequired] = useState(false);
  const [operatorMasterKeyRequired, setOperatorMasterKeyRequired] = useState(false);
  const [showOperatorAuth, setShowOperatorAuth] = useState(false);
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);
  const [showEnergyDrawer, setShowEnergyDrawer] = useState(false);

  useEffect(() => {
    if (isCppWebView2Runtime()) return;
    let active = true;
    fetch('/api/auth/status', { headers: getOperatorAuthHeaders() })
      .then(res => (res.ok ? res.json() : null))
      .then((data: {
        authEnabled?: boolean;
        setupRequired?: boolean;
        masterKeyRequired?: boolean;
        user?: OperatorUser | null;
      } | null) => {
        if (!active || !data) return;
        const enabled = Boolean(data.authEnabled);
        setOperatorAuthEnabled(enabled);
        setOperatorSetupRequired(Boolean(data.setupRequired));
        setOperatorMasterKeyRequired(Boolean(data.masterKeyRequired));
        if (data.user) {
          setOperatorUser(data.user);
          setOperatorSession(getOperatorBearerToken(), data.user);
        } else if (enabled && getOperatorBearerToken()) {
          clearOperatorBearerToken();
          setAuthBearerToken('');
          setOperatorUser(null);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const {
    L,
    devices,
    setDevices,
    selectedIps,
    setSelectedIps,
    localInterface,
    beaconActive,
    viewMode,
    setViewMode,
    gridCols,
    setGridCols,
    groupFilter,
    setGroupFilter,
    tagFilter,
    setTagFilter,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    autoPoll,
    setAutoPoll,
    wolStepMs,
    setWolStepMs,
    selectedProfileId,
    setSelectedProfileId,
    activeProfile,
    failedIps,
    batchRunning,
    batchProgress,
    lastBatchAction,
    showAddHost,
    setShowAddHost,
    addIp,
    setAddIp,
    addPort,
    setAddPort,
    addSeatNo,
    setAddSeatNo,
    addHostname,
    setAddHostname,
    addMac,
    setAddMac,
    addGroup,
    setAddGroup,
    addTags,
    setAddTags,
    showRangeScanner,
    setShowRangeScanner,
    rangeStartIp,
    setRangeStartIp,
    rangeEndIp,
    setRangeEndIp,
    rangeSeatPrefix,
    setRangeSeatPrefix,
    rangeGroup,
    setRangeGroup,
    scanOnlyReachable,
    setScanOnlyReachable,
    showDiscoveryDrawer,
    setShowDiscoveryDrawer,
    isDiscovering,
    discoveredAgents,
    pairingRequests,
    showQueueDrawer,
    setShowQueueDrawer,
    pendingQueue,
    showRulesDrawer,
    setShowRulesDrawer,
    rulesTargetIp,
    rulesLoading,
    remoteRules,
    setRemoteRules,
    newRemoteRuleName,
    setNewRemoteRuleName,
    newRemoteRuleTime,
    setNewRemoteRuleTime,
    newRemoteRuleCmd,
    setNewRemoteRuleCmd,
    newRemoteRuleDays,
    setNewRemoteRuleDays,
    setSortBy,
    setSortDesc,
    consoleLogs,
    fileInputRef,
    groups,
    allTags,
    groupSummaries,
    filteredDevices,
    kpis,
    refreshPendingQueue,
    runBatchOnTargets,
    runStaggeredWol,
    handleRunRangeScan,
    handleUpsertHost,
    handleRemoveSelectedHosts,
    handleClearRoster,
    handleExportCsv,
    handleImportCsvFile,
    handleBulkAssignMeta,
    toggleSelectIp,
    handleDiscoverLanAgents,
    handleSendPairRequest,
    handleCancelQueuedCommand,
    handleOpenRemoteRules,
    handleSyncRemoteRules,
    handleRemoteTimerControl,
    handleClearConsoleLogs,
  } = useLabNetworkFleet({
    lang,
    controlledDevices,
    onDevicesChange,
    controlledSelectedIps,
    onSelectedIpsChange,
    controlledConsoleLogs,
    onAppendConsoleLog,
    onClearConsoleLogs,
    authToken,
    authBearerToken,
    licenseInfo,
    onOpenCommercialLicense,
    onToast,
    onPlaySound,
    onTargetIpsSync,
  });

  const handleDiagnoseWol = async () => {
    try {
      const targetList =
        selectedIps.length > 0 ? devices.filter(d => selectedIps.includes(d.ip)) : devices;
      if (isCppWebView2Runtime()) {
        const localPrefix =
          localInterface?.ip && localInterface.ip !== '127.0.0.1'
            ? localInterface.ip.split('.').slice(0, 3).join('.')
            : '';
        let readyCount = 0;
        let missingMacCount = 0;
        let crossVlanCount = 0;
        for (const d of targetList) {
          const validMac = Boolean(normalizeMacInput(d.mac || ''));
          if (!validMac) {
            missingMacCount += 1;
            continue;
          }
          const devPrefix = d.ip.split('.').slice(0, 3).join('.');
          if (localPrefix && devPrefix !== localPrefix) {
            crossVlanCount += 1;
          } else {
            readyCount += 1;
          }
        }
        const summary = L(
          `WOL 사전 진단(로컬): ${readyCount}/${targetList.length}대 준비 · MAC 누락 ${missingMacCount}대 · 다른 VLAN 주의 ${crossVlanCount}대 (BIOS WOL / 빠른 시작 해제 권장)`,
          `WOL Check (local): ${readyCount}/${targetList.length} ready · ${missingMacCount} missing MAC · ${crossVlanCount} cross-VLAN (verify BIOS WOL & Fast Startup off)`
        );
        onToast?.(summary, missingMacCount > 0 || crossVlanCount > 0 ? 'info' : 'success');
        return;
      }
      const res = await fetch('/api/fleet/wol/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targets: targetList.map(d => ({ ip: d.ip, mac: d.mac })),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        total?: number;
        readyCount?: number;
        crossVlanCount?: number;
        missingMacCount?: number;
        message?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.message || L('WOL 진단 실패', 'WOL diagnostic failed'));
      const summary = L(
        `WOL 사전 진단: ${data.readyCount ?? 0}/${data.total ?? 0}대 준비 · MAC 누락 ${data.missingMacCount ?? 0}대 · 다른 VLAN 주의 ${data.crossVlanCount ?? 0}대`,
        `WOL Check: ${data.readyCount ?? 0}/${data.total ?? 0} ready · ${data.missingMacCount ?? 0} missing MAC · ${data.crossVlanCount ?? 0} cross-VLAN`
      );
      onToast?.(summary, (data.missingMacCount ?? 0) > 0 || (data.crossVlanCount ?? 0) > 0 ? 'info' : 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleVerifyState = async (expectedState: 'online' | 'offline') => {
    try {
      const label = expectedState === 'online' ? L('온라인', 'ONLINE') : L('종료', 'OFFLINE');
      if (isCppWebView2Runtime()) {
        const targetIps = selectedIps.length > 0 ? selectedIps : devices.map(d => d.ip);
        if (targetIps.length === 0) {
          onToast?.(L('검증할 대상 PC가 없습니다.', 'No target PCs to verify.'), 'info');
          return;
        }
        await runBatchOnTargets(`Verify ${label}`, targetIps, { kind: 'poll', silent: true });
        const targetSet = new Set(targetIps);
        let notified = false;
        setDevices(prev => {
          if (!notified) {
            notified = true;
            const targetsNow = prev.filter(d => targetSet.has(d.ip));
            const matched = targetsNow.filter(d =>
              expectedState === 'online' ? d.status === 'online' : d.status !== 'online'
            ).length;
            const pending = targetsNow.length - matched;
            const msg = L(
              `${label} 검증(폴링): ${matched}/${targetsNow.length}대 일치 (대기 ${pending}대)`,
              `Verify ${label} (poll): ${matched}/${targetsNow.length} matched (${pending} pending)`
            );
            const tone: 'info' | 'success' = pending > 0 ? 'info' : 'success';
            queueMicrotask(() => onToast?.(msg, tone));
          }
          return prev;
        });
        return;
      }
      const res = await fetch('/api/fleet/verify-state', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
        },
        body: JSON.stringify({ targets: selectedIps, expectedState }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        matched?: number;
        total?: number;
        pending?: number;
        message?: string;
        hosts?: BackendHostItem[];
      };
      if (!res.ok || !data.ok) throw new Error(data.message || L('상태 검증 실패', 'State verification failed'));
      if (Array.isArray(data.hosts)) {
        setDevices(data.hosts.map((h, i) => mapBackendHost(h, i)));
      }
      onToast?.(
        L(
          `${label} 검증: ${data.matched ?? 0}/${data.total ?? 0}대 일치 (대기 ${data.pending ?? 0}대)`,
          `Verify ${label}: ${data.matched ?? 0}/${data.total ?? 0} matched (${data.pending ?? 0} pending)`
        ),
        (data.pending ?? 0) > 0 ? 'info' : 'success'
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const panelSurface =
    theme === 'dark'
      ? 'bg-[#161b27] border-[#252c3e] text-slate-100'
      : theme === 'gray'
      ? 'bg-[#1e293b] border-[#3b4a62] text-slate-100'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200 text-slate-900'
      : 'bg-[#f3ebde] border-[#d3c5b0] text-[#2c2217]';

  const cardSurface =
    theme === 'dark'
      ? 'bg-[#1b2130] border-[#2a3247] text-slate-100'
      : theme === 'gray'
      ? 'bg-[#2b374b] border-[#42536e] text-slate-100'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : 'bg-[#fdfaf4] border-[#d8cbb8] text-[#2c2217]';

  const inputSurface =
    theme === 'dark'
      ? 'bg-[#11151f] border-[#2f384e] text-slate-100'
      : theme === 'gray'
      ? 'bg-[#172030] border-[#475569] text-slate-100'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-900'
      : 'bg-[#faf5ec] border-[#c8bcaa] text-[#2c2217]';

  const subtleBtn =
    theme === 'dark'
      ? 'bg-[#202738] hover:bg-[#2a3349] border-[#303a52] text-slate-200'
      : theme === 'gray'
      ? 'bg-[#293548] hover:bg-[#334259] border-[#475569] text-slate-100'
      : theme === 'white'
      ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
      : 'bg-[#ebe1d1] hover:bg-[#e1d4bf] border-[#c8bcaa] text-[#2c2217]';

  const dividerBorder =
    theme === 'dark'
      ? 'border-[#252c3e]'
      : theme === 'gray'
      ? 'border-[#3b4a62]'
      : theme === 'white'
      ? 'border-slate-200'
      : 'border-[#d3c5b0]';

  const subText =
    theme === 'beige' ? 'text-[#6c5942]' : isLight ? 'text-slate-600' : 'text-slate-400';

  return (
    <div className="space-y-3 text-xs">
      <input ref={fileInputRef} type="file" accept=".csv" onChange={handleImportCsvFile} className="hidden" />

      {/* Top Utility Toolbar: Live KPIs + Real Discovery/Registration + Filters */}
      <FleetTopToolbar
        L={L}
        isLight={isLight}
        panelSurface={panelSurface}
        cardSurface={cardSurface}
        inputSurface={inputSurface}
        dividerBorder={dividerBorder}
        subText={subText}
        subtleBtn={subtleBtn}
        kpis={kpis}
        beaconActive={beaconActive}
        authToolbarAction={authToolbarAction}
        licenseInfo={licenseInfo}
        onOpenCommercialLicense={onOpenCommercialLicense}
        isDiscovering={isDiscovering}
        onDiscoverLanAgents={handleDiscoverLanAgents}
        pendingQueueCount={pendingQueue.length}
        onToggleQueueDrawer={() => {
          setShowQueueDrawer(v => !v);
          refreshPendingQueue();
        }}
        onToggleAddHost={() => setShowAddHost(v => !v)}
        onToggleRangeScanner={() => setShowRangeScanner(v => !v)}
        onTriggerCsvImport={() => fileInputRef.current?.click()}
        onExportCsv={handleExportCsv}
        devicesCount={devices.length}
        selectedCount={selectedIps.length}
        onRemoveSelectedHosts={handleRemoveSelectedHosts}
        onOpenMainController={onOpenMainController}
        onToggleAuditDrawer={() => setShowAuditDrawer(v => !v)}
        onToggleEnergyDrawer={() => setShowEnergyDrawer(v => !v)}
        onToggleOperatorAuth={() => setShowOperatorAuth(v => !v)}
        operatorLabel={operatorUser ? `${operatorUser.username}` : operatorAuthEnabled ? L('로그인', 'Login') : L('운영자', 'Auth')}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        groupFilter={groupFilter}
        onGroupFilterChange={setGroupFilter}
        groups={groups}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        gridCols={gridCols}
        onGridColsChange={setGridCols}
        autoPoll={autoPoll}
        onAutoPollChange={setAutoPoll}
      >
        {/* Optional Collapsible Admin Security Auth Drawer */}
        {authDrawerContent}

        {showOperatorAuth && (
          <FleetOperatorAuthDrawer
            L={L}
            authBearerToken={authBearerToken}
            currentUser={operatorUser}
            authEnabled={operatorAuthEnabled}
            setupRequired={operatorSetupRequired && !operatorAuthEnabled}
            masterKeyRequired={operatorMasterKeyRequired}
            onSessionChange={(token, user, enabled) => {
              setOperatorSession(token, user);
              setAuthBearerToken(token);
              setOperatorUser(user);
              setOperatorAuthEnabled(enabled);
              if (enabled) setOperatorSetupRequired(false);
            }}
            cardSurface={cardSurface}
            inputSurface={inputSurface}
            subtleBtn={subtleBtn}
            subText={subText}
            dividerBorder={dividerBorder}
            onClose={() => setShowOperatorAuth(false)}
          />
        )}

        {showAuditDrawer && (
          <FleetAuditLogDrawer
            L={L}
            authBearerToken={authBearerToken}
            cardSurface={cardSurface}
            inputSurface={inputSurface}
            subtleBtn={subtleBtn}
            subText={subText}
            dividerBorder={dividerBorder}
            onOpenAuth={() => {
              setShowAuditDrawer(false);
              setShowOperatorAuth(true);
            }}
            onClose={() => setShowAuditDrawer(false)}
          />
        )}

        {showEnergyDrawer && (
          <FleetEnergyReportDrawer
            L={L}
            hostCount={devices.length}
            cardSurface={cardSurface}
            inputSurface={inputSurface}
            subtleBtn={subtleBtn}
            subText={subText}
            dividerBorder={dividerBorder}
            onClose={() => setShowEnergyDrawer(false)}
          />
        )}

        {/* Collapsible Direct Host Registration Drawer */}
        {showAddHost && (
          <FleetAddHostDrawer
            L={L}
            cardSurface={cardSurface}
            subtleBtn={subtleBtn}
            subText={subText}
            inputSurface={inputSurface}
            localInterface={localInterface}
            addIp={addIp}
            addPort={addPort}
            addSeatNo={addSeatNo}
            addHostname={addHostname}
            addMac={addMac}
            addGroup={addGroup}
            addTags={addTags}
            onChangeIp={setAddIp}
            onChangePort={setAddPort}
            onChangeSeatNo={setAddSeatNo}
            onChangeHostname={setAddHostname}
            onChangeMac={setAddMac}
            onChangeGroup={setAddGroup}
            onChangeTags={setAddTags}
            onAddSelf={() => {
              if (!localInterface) return;
              handleUpsertHost({
                ip: localInterface.ip,
                port: 9988,
                seatNo: 'HOST',
                hostname: localInterface.hostname,
                mac: localInterface.mac,
                group: 'Local',
                isSelf: true,
              });
            }}
            onSaveHost={() =>
              handleUpsertHost({
                ip: addIp,
                port: parseInt(addPort, 10) || 9988,
                seatNo: addSeatNo,
                hostname: addHostname,
                mac: addMac,
                group: addGroup || 'LAN',
                tags: parseTagsInput(addTags),
              })
            }
          />
        )}

        {/* Collapsible Real IP Range Scanner Drawer */}
        {showRangeScanner && (
          <FleetRangeScannerDrawer
            L={L}
            cardSurface={cardSurface}
            subText={subText}
            inputSurface={inputSurface}
            rangeStartIp={rangeStartIp}
            rangeEndIp={rangeEndIp}
            rangeSeatPrefix={rangeSeatPrefix}
            rangeGroup={rangeGroup}
            scanOnlyReachable={scanOnlyReachable}
            batchRunning={batchRunning}
            onChangeStartIp={setRangeStartIp}
            onChangeEndIp={setRangeEndIp}
            onChangeSeatPrefix={setRangeSeatPrefix}
            onChangeGroup={setRangeGroup}
            onChangeScanOnlyReachable={setScanOnlyReachable}
            onRunScan={handleRunRangeScan}
          />
        )}

        {/* Collapsible LAN Auto-Discovery & ECDH Pairing Drawer */}
        {showDiscoveryDrawer && (
          <FleetDiscoveryDrawer
            L={L}
            isLight={isLight}
            cardSurface={cardSurface}
            panelSurface={panelSurface}
            subtleBtn={subtleBtn}
            subText={subText}
            dividerBorder={dividerBorder}
            isDiscovering={isDiscovering}
            pairingRequests={pairingRequests}
            discoveredAgents={discoveredAgents}
            onRescan={handleDiscoverLanAgents}
            onClose={() => setShowDiscoveryDrawer(false)}
            onAddHost={agent =>
              handleUpsertHost({
                ip: agent.ip,
                port: agent.port || 9988,
                hostname: agent.hostname,
                mac: agent.mac,
                group: 'LAN',
              })
            }
            onSendPairRequest={handleSendPairRequest}
          />
        )}

        {/* Collapsible Offline Pending Command Queue Drawer */}
        {showQueueDrawer && (
          <FleetQueueDrawer
            L={L}
            cardSurface={cardSurface}
            subtleBtn={subtleBtn}
            subText={subText}
            dividerBorder={dividerBorder}
            pendingQueue={pendingQueue}
            onClose={() => setShowQueueDrawer(false)}
            onCancelCommand={handleCancelQueuedCommand}
          />
        )}

        {/* Collapsible Remote Client Schedule Rules Inspector & Sync Drawer */}
        {showRulesDrawer && (
          <FleetRemoteRulesDrawer
            L={L}
            cardSurface={cardSurface}
            subtleBtn={subtleBtn}
            subText={subText}
            inputSurface={inputSurface}
            dividerBorder={dividerBorder}
            rulesTargetIp={rulesTargetIp}
            rulesLoading={rulesLoading}
            remoteRules={remoteRules}
            newRuleName={newRemoteRuleName}
            newRuleTime={newRemoteRuleTime}
            newRuleCmd={newRemoteRuleCmd}
            newRuleDays={newRemoteRuleDays}
            onReload={() => handleOpenRemoteRules(rulesTargetIp)}
            onSyncRules={() => handleSyncRemoteRules(remoteRules)}
            onClose={() => setShowRulesDrawer(false)}
            onToggleRule={id =>
              setRemoteRules(prev => prev.map(x => (x.id === id ? { ...x, enabled: !x.enabled } : x)))
            }
            onDeleteRule={id => setRemoteRules(prev => prev.filter(x => x.id !== id))}
            onChangeNewRuleName={setNewRemoteRuleName}
            onChangeNewRuleTime={setNewRemoteRuleTime}
            onChangeNewRuleCmd={setNewRemoteRuleCmd}
            onChangeNewRuleDays={setNewRemoteRuleDays}
            onAddRule={() => {
              if (!newRemoteRuleName.trim()) return;
              setRemoteRules(prev => [
                ...prev,
                {
                  id: `remote-${Date.now()}`,
                  ruleName: newRemoteRuleName.trim(),
                  cmd: newRemoteRuleCmd,
                  scheduleTime: newRemoteRuleTime,
                  daysCsv: newRemoteRuleDays || '1,2,3,4,5',
                  enabled: true,
                  forceClose: true,
                },
              ]);
              setNewRemoteRuleName('');
            }}
          />
        )}
      </FleetTopToolbar>

      {/* Group Summary, Tag Filters & Bulk Classification Strip */}
      <FleetGroupSummaryStrip
        lang={lang}
        isLight={isLight}
        panelSurface={panelSurface}
        inputSurface={inputSurface}
        subtleBtn={subtleBtn}
        subText={subText}
        totalDevices={devices.length}
        groupSummaries={groupSummaries}
        groupFilter={groupFilter}
        onSelectGroup={setGroupFilter}
        allTags={allTags}
        tagFilter={tagFilter}
        onSelectTag={setTagFilter}
        selectedIps={selectedIps}
        onBulkAssignMeta={handleBulkAssignMeta}
      />

      {/* Main 2-Column Asymmetric Workspace: Left Host Matrix + Right Sticky Control Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <FleetHostMatrix
          lang={lang}
          theme={theme}
          isLight={isLight}
          panelSurface={panelSurface}
          cardSurface={cardSurface}
          dividerBorder={dividerBorder}
          subText={subText}
          subtleBtn={subtleBtn}
          devicesCount={devices.length}
          filteredDevices={filteredDevices}
          selectedIps={selectedIps}
          failedIps={failedIps}
          viewMode={viewMode}
          gridCols={gridCols}
          localInterface={localInterface}
          batchRunning={batchRunning}
          batchProgress={batchProgress}
          lastBatchAction={lastBatchAction}
          onToggleSelectIp={toggleSelectIp}
          onToggleSelectAllVisible={() => {
            const visibleIps = filteredDevices.map(d => d.ip);
            const allSelected = visibleIps.length > 0 && visibleIps.every(ip => selectedIps.includes(ip));
            setSelectedIps(allSelected ? [] : visibleIps);
            onPlaySound?.('buttonClick');
          }}
          onSortColumn={col => {
            setSortBy(col);
            setSortDesc(s => !s);
          }}
          onOpenAddHost={() => setShowAddHost(true)}
          onOpenRangeScanner={() => setShowRangeScanner(true)}
          onRegisterSelfHost={() => {
            if (!localInterface) return;
            handleUpsertHost({
              ip: localInterface.ip,
              port: 9988,
              seatNo: 'HOST',
              hostname: localInterface.hostname,
              mac: localInterface.mac,
              group: 'Local',
              isSelf: true,
            });
          }}
          onOpenRemoteRules={handleOpenRemoteRules}
          onRetryFailed={() => {
            if (lastBatchAction) {
              const retryLabel = lastBatchAction.label.startsWith('Retry ')
                ? lastBatchAction.label
                : `Retry ${lastBatchAction.label}`;
              void runBatchOnTargets(retryLabel, failedIps, lastBatchAction);
            }
          }}
          onClearRoster={handleClearRoster}
        />

        <FleetCommandRail
          lang={lang}
          isLight={isLight}
          panelSurface={panelSurface}
          cardSurface={cardSurface}
          inputSurface={inputSurface}
          dividerBorder={dividerBorder}
          subText={subText}
          subtleBtn={subtleBtn}
          filteredDevices={filteredDevices}
          selectedIps={selectedIps}
          failedIps={failedIps}
          batchRunning={batchRunning}
          wolStepMs={wolStepMs}
          selectedProfileId={selectedProfileId}
          activeProfile={activeProfile}
          consoleLogs={consoleLogs}
          onSetSelectedIps={setSelectedIps}
          onPlaySound={onPlaySound}
          onWolStepMsChange={setWolStepMs}
          onRunBatch={runBatchOnTargets}
          onRunStaggeredWol={runStaggeredWol}
          onRemoteTimerControl={handleRemoteTimerControl}
          onOpenRemoteRules={handleOpenRemoteRules}
          onSelectedProfileIdChange={setSelectedProfileId}
          onClearConsoleLogs={handleClearConsoleLogs}
          onDiagnoseWol={handleDiagnoseWol}
          onVerifyState={handleVerifyState}
        />
      </div>
    </div>
  );
};

export default LabNetworkFleetPanel;
