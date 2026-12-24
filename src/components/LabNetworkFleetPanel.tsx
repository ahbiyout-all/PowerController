import React from 'react';
import {
  LabDevice,
  LicenseInfo,
  ThemeType,
} from '../types';
import { AppLang } from '../utils/i18n';
import { LAB_SCHEDULE_PROFILES, parseTagsInput } from '../utils/fleetRosterUtils';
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
  onOpenDeviceController?: () => void;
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
  onOpenDeviceController,
  onOpenMainController,
  onToast,
  onPlaySound,
  onTargetIpsSync,
  authToolbarAction,
  authDrawerContent,
}) => {
  const isLight = theme === 'white' || theme === 'beige';

  const {
    L,
    devices,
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
    licenseInfo,
    onOpenCommercialLicense,
    onToast,
    onPlaySound,
    onTargetIpsSync,
  });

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
        onOpenDeviceController={onOpenDeviceController}
        onOpenMainController={onOpenMainController}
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
              void runBatchOnTargets(`Retry ${lastBatchAction.label}`, failedIps, lastBatchAction);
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
        />
      </div>
    </div>
  );
};

export default LabNetworkFleetPanel;
