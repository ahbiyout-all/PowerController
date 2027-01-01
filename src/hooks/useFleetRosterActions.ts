import React, { useCallback, useRef, useState } from 'react';
import { LabDevice } from '../types';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';
import {
  type BackendHostItem,
  type LocalInterfaceInfo,
  escapeCsvCell,
  ipToInt,
  isValidIpv4,
  normalizeMacInput,
  normalizeHostTags,
  parseCsvRoster,
  parseTagsInput,
} from '../utils/fleetRosterUtils';

export interface UseFleetRosterActionsParams {
  L: (ko: string, en: string) => string;
  authToken: string;
  authBearerToken?: string;
  gridCols: 5 | 8 | 10;
  devices: LabDevice[];
  selectedIps: string[];
  batchRunning: boolean;
  batchRunningRef: React.MutableRefObject<boolean>;
  setBatchRunning: (val: boolean) => void;
  setBatchProgress: (p: { done: number; total: number; ok: number; fail: number; label: string }) => void;
  setDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  setSelectedIps: React.Dispatch<React.SetStateAction<string[]>>;
  setFailedIps: React.Dispatch<React.SetStateAction<string[]>>;
  setGroupFilter: (val: string) => void;
  hydrateRosterRef: React.MutableRefObject<(selectIfEmpty?: boolean) => Promise<void>>;
  runBatchOnTargets: (
    label: string,
    targetList: string[],
    opts: {
      kind: 'power' | 'profile' | 'poll' | 'clear' | 'announce';
      cmd?: string;
      message?: string;
      durationSec?: number;
      rulesAdded?: number;
      profileRules?: { name: string; cmd: string; time: string; days_csv: string }[];
      silent?: boolean;
    }
  ) => Promise<void>;
  appendLog: (line: string) => void;
  onToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onPlaySound?: (kind: 'buttonClick' | 'actionSuccess' | 'timerAlarm') => void;
}

export function useFleetRosterActions({
  L,
  authToken,
  authBearerToken = '',
  gridCols,
  devices,
  selectedIps,
  batchRunning,
  batchRunningRef,
  setBatchRunning,
  setBatchProgress,
  setDevices,
  setSelectedIps,
  setFailedIps,
  setGroupFilter,
  hydrateRosterRef,
  runBatchOnTargets,
  appendLog,
  onToast,
  onPlaySound,
}: UseFleetRosterActionsParams) {
  const [showAddHost, setShowAddHost] = useState(false);
  const [addIp, setAddIp] = useState('');
  const [addPort, setAddPort] = useState('9988');
  const [addSeatNo, setAddSeatNo] = useState('');
  const [addHostname, setAddHostname] = useState('');
  const [addMac, setAddMac] = useState('');
  const [addGroup, setAddGroup] = useState('LAN');
  const [addTags, setAddTags] = useState('');

  const [showRangeScanner, setShowRangeScanner] = useState(false);
  const [rangeStartIp, setRangeStartIp] = useState('');
  const [rangeEndIp, setRangeEndIp] = useState('');
  const [rangeSeatPrefix, setRangeSeatPrefix] = useState('PC-');
  const [rangeGroup, setRangeGroup] = useState('LAN');
  const [scanOnlyReachable, setScanOnlyReachable] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const initializedRangeRef = useRef(false);

  const initRangeFromInterface = useCallback((info: LocalInterfaceInfo) => {
    if (initializedRangeRef.current || !isValidIpv4(info.ip)) return;
    if (info.ip !== '127.0.0.1') {
      const prefix = info.ip.split('.').slice(0, 3).join('.');
      setRangeStartIp(`${prefix}.1`);
      setRangeEndIp(`${prefix}.50`);
    } else {
      setRangeStartIp('127.0.0.1');
      setRangeEndIp('127.0.0.1');
    }
    setAddIp(prev => prev || info.ip);
    initializedRangeRef.current = true;
  }, []);

  const handleRunRangeScan = async () => {
    if (batchRunning) return;
    try {
      const startNum = ipToInt(rangeStartIp);
      const endNum = ipToInt(rangeEndIp);
      if (endNum < startNum) throw new Error(L('종료 IP가 시작 IP보다 작습니다.', 'End IP must be >= Start IP.'));
      const count = endNum - startNum + 1;
      if (count > 254) throw new Error(L('최대 254대까지만 일괄 스캔할 수 있습니다.', 'Maximum 254 hosts per scan.'));

      setBatchRunning(true);
      batchRunningRef.current = true;
      setBatchProgress({ done: 0, total: count, ok: 0, fail: 0, label: L('대역 실제 스캔', 'LAN Scan') });

      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          id: string;
          ok: boolean;
          quota_allowed?: boolean;
          message?: string;
          scanned?: number;
          online?: number;
          offline?: number;
          hosts?: BackendHostItem[];
        }>(
          'scan_ip_range',
          {
            start_ip: rangeStartIp.trim(),
            end_ip: rangeEndIp.trim(),
            port: 9988,
            seat_prefix: rangeSeatPrefix || 'PC-',
            group: rangeGroup || 'LAN',
            cols: gridCols,
            register_all: !scanOnlyReachable,
          },
          Math.max(8000, count * 60)
        );
        if (!resp || !resp.ok) {
          throw new Error(resp?.message || L('네이티브 IP 대역 스캔 실패', 'Native range scan failed'));
        }
        await hydrateRosterRef.current(true);
        setShowRangeScanner(false);
        setGroupFilter('ALL');
        setFailedIps([]);
        setBatchProgress({
          done: resp.scanned || count,
          total: resp.scanned || count,
          ok: resp.online || 0,
          fail: resp.offline || 0,
          label: L('대역 스캔', 'LAN Scan'),
        });
        onPlaySound?.('actionSuccess');
        appendLog(
          L(
            `실제 IP 대역 스캔 완료 (${rangeStartIp}~${rangeEndIp}): 응답 ${resp.online || 0}대 / 무응답 ${resp.offline || 0}대`,
            `LAN scan completed (${rangeStartIp}–${rangeEndIp}): ${resp.online || 0} online · ${resp.offline || 0} offline`
          )
        );
        onToast?.(
          L(
            `스캔 완료: 온라인 ${resp.online || 0}대 확인 (${resp.hosts?.length || 0}대 등록)`,
            `Scan complete: ${resp.online || 0} online (${resp.hosts?.length || 0} registered)`
          ),
          'success'
        );
        return;
      }

      const res = await fetch('/api/fleet/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
        },
        body: JSON.stringify({
          startIp: rangeStartIp.trim(),
          endIp: rangeEndIp.trim(),
          port: 9988,
          seatPrefix: rangeSeatPrefix || 'PC-',
          group: rangeGroup || 'LAN',
          cols: gridCols,
          registerAll: !scanOnlyReachable,
          authToken: authToken || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        scanned?: number;
        online?: number;
        offline?: number;
        hosts?: BackendHostItem[];
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.message || L('서버 IP 대역 스캔 실패', 'Backend range scan failed'));
      }
      await hydrateRosterRef.current(true);
      setShowRangeScanner(false);
      setGroupFilter('ALL');
      setFailedIps([]);
      setBatchProgress({
        done: data.scanned || count,
        total: data.scanned || count,
        ok: data.online || 0,
        fail: data.offline || 0,
        label: L('대역 스캔', 'LAN Scan'),
      });
      onPlaySound?.('actionSuccess');
      appendLog(
        L(
          `실제 IP 대역 스캔 완료 (${rangeStartIp}~${rangeEndIp}): 응답 ${data.online || 0}대 / 무응답 ${data.offline || 0}대`,
          `LAN scan completed (${rangeStartIp}–${rangeEndIp}): ${data.online || 0} online · ${data.offline || 0} offline`
        )
      );
      onToast?.(
        L(
          `스캔 완료: 온라인 ${data.online || 0}대 확인 (${data.hosts?.length || 0}대 등록)`,
          `Scan complete: ${data.online || 0} online (${data.hosts?.length || 0} registered)`
        ),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog(`[Scan] ERR: ${msg}`);
      onToast?.(msg, 'error');
    } finally {
      setBatchRunning(false);
      batchRunningRef.current = false;
    }
  };

  const handleUpsertHost = async (payload: {
    ip: string;
    port?: number;
    seatNo?: string;
    hostname?: string;
    mac?: string;
    group?: string;
    tags?: string[];
    isSelf?: boolean;
  }) => {
    if (!isValidIpv4(payload.ip)) {
      onToast?.(L('올바른 IPv4 주소를 입력하세요 (예: 192.168.0.10).', 'Enter a valid IPv4 address.'), 'error');
      return;
    }
    const cleanMac = payload.mac ? normalizeMacInput(payload.mac) : '';
    if (payload.mac && !cleanMac) {
      onToast?.(L('MAC 주소 형식이 올바르지 않습니다 (예: 00:1A:2B:3C:4D:5E).', 'Invalid MAC format.'), 'error');
      return;
    }

    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ id: string; ok: boolean; message?: string }>('upsert_fleet_host', {
          ip: payload.ip.trim(),
          port: payload.port || 9988,
          seat_no: payload.seatNo || '',
          hostname: payload.hostname || '',
          mac: cleanMac,
          group: payload.group || 'LAN',
          ...(payload.tags !== undefined ? { tags: normalizeHostTags(payload.tags).join(',') } : {}),
          ...(typeof payload.isSelf === 'boolean' ? { is_self: payload.isSelf } : {}),
        });
        if (!resp?.ok) {
          throw new Error(resp?.message || L('호스트 등록 실패', 'Failed to add host'));
        }
        await hydrateRosterRef.current(false);
        const trimmedIp = payload.ip.trim();
        const targetPort = payload.port || 9988;
        if (!batchRunningRef.current) {
          await runBatchOnTargets('Poll Host', [trimmedIp], { kind: 'poll', silent: true });
        } else {
          const pollResp = await invokeCppHostRpc<{
            ok: boolean;
            results?: {
              ip: string;
              ok: boolean;
              latency_ms?: number;
              message?: string;
              rules_count?: number;
              timer_running?: boolean;
              timer_paused?: boolean;
              remaining_seconds?: number;
              active_mode?: string;
              hostname?: string;
              mac?: string;
            }[];
          }>(
            'dispatch_fleet_batch',
            {
              targets_csv: `${trimmedIp}:${targetPort}`,
              cmd: 'alarm',
              kind: 'poll',
              rule_name: 'Poll Host',
              rules_added: 1,
            },
            5000
          );
          const r = pollResp?.results?.find(item => item.ip === trimmedIp);
          if (r) {
            setDevices(prev =>
              prev.map(d => {
                if (d.ip !== trimmedIp) return d;
                if (r.ok) {
                  return {
                    ...d,
                    hostname: r.hostname || d.hostname,
                    mac: (r.mac || d.mac).toUpperCase(),
                    status: 'online',
                    latencyMs: Math.max(1, r.latency_ms ?? 1),
                    rulesCount: typeof r.rules_count === 'number' ? r.rules_count : d.rulesCount,
                    timerRunning: r.timer_running ?? d.timerRunning,
                    timerPaused: r.timer_paused ?? d.timerPaused,
                    remainingSeconds: r.remaining_seconds ?? d.remainingSeconds,
                    activeMode: r.active_mode || d.activeMode,
                    lastError: undefined,
                    lastAck: r.message || 'v3.0 ACK',
                  };
                }
                return {
                  ...d,
                  status: 'offline',
                  latencyMs: undefined,
                  lastError: r.message || 'TCP Unreachable',
                  lastAck: 'Offline',
                };
              })
            );
          }
        }
      } else {
        const res = await fetch('/api/fleet/host', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({
            ip: payload.ip.trim(),
            port: payload.port || 9988,
            seatNo: payload.seatNo || undefined,
            hostname: payload.hostname || undefined,
            mac: cleanMac || undefined,
            group: payload.group || 'LAN',
            tags: payload.tags !== undefined ? normalizeHostTags(payload.tags) : undefined,
            ...(typeof payload.isSelf === 'boolean' ? { isSelf: payload.isSelf } : {}),
            authToken: authToken || undefined,
          }),
        });
        const data = (await res.json()) as { ok: boolean; message?: string; host?: BackendHostItem };
        if (!res.ok || !data.ok) {
          throw new Error(data.message || L('호스트 등록 실패', 'Failed to add host'));
        }
        await hydrateRosterRef.current(false);
      }

      setSelectedIps(prev => (prev.includes(payload.ip.trim()) ? prev : [...prev, payload.ip.trim()]));
      setShowAddHost(false);
      setAddIp('');
      setAddSeatNo('');
      setAddHostname('');
      setAddMac('');
      setAddTags('');
      onPlaySound?.('actionSuccess');
      appendLog(L(`PC 등록 및 연결 확인 완료: ${payload.ip.trim()}`, `Registered & probed host: ${payload.ip.trim()}`));
      onToast?.(L(`${payload.ip.trim()} 등록 완료`, `Registered ${payload.ip.trim()}`), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onToast?.(msg, 'error');
    }
  };

  const handleRemoveSelectedHosts = async () => {
    if (selectedIps.length === 0) return;
    const removedIps = [...selectedIps];
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('remove_fleet_host', {
          ips_csv: removedIps.join(','),
        });
        if (!resp?.ok) {
          throw new Error(resp?.message || L('호스트 제거에 실패했습니다.', 'Failed to remove selected host(s).'));
        }
      } else {
        const res = await fetch('/api/fleet/host', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({ ips: removedIps }),
        });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
        if (!res.ok || data?.ok === false) {
          throw new Error(data?.message || L('호스트 제거에 실패했습니다.', 'Failed to remove selected host(s).'));
        }
      }
      const removedCount = removedIps.length;
      setSelectedIps([]);
      setFailedIps(prev => prev.filter(ip => !removedIps.includes(ip)));
      await hydrateRosterRef.current(false);
      appendLog(L(`선택된 PC ${removedCount}대 목록에서 제거`, `Removed ${removedCount} selected host(s)`));
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  const handleClearRoster = async () => {
    if (devices.length === 0) return;
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('clear_fleet_roster', {});
        if (!resp?.ok) {
          throw new Error(resp?.message || L('관제 목록 초기화에 실패했습니다.', 'Failed to clear fleet roster.'));
        }
      } else {
        const res = await fetch('/api/fleet/host', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
          },
          body: JSON.stringify({ clearAll: true }),
        });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
        if (!res.ok || data?.ok === false) {
          throw new Error(data?.message || L('관제 목록 초기화에 실패했습니다.', 'Failed to clear fleet roster.'));
        }
      }
      setDevices([]);
      setSelectedIps([]);
      setFailedIps([]);
      appendLog(L('등록된 관제 PC 목록이 초기화되었습니다.', 'Fleet roster cleared.'));
    } catch (err) {
      onToast?.(String(err instanceof Error ? err.message : err), 'error');
    }
  };

  const handleExportCsv = () => {
    const header = 'seat_no,ip,mac,hostname,group,tags,row,col,memo';
    const body = devices
      .map(d =>
        [d.seatNo, d.ip, d.mac, d.hostname, d.group, (d.tags || []).join(';'), d.row, d.col, d.memo || '']
          .map(escapeCsvCell)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([`\uFEFF${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'powernetworkscheduler_roster.csv';
    a.click();
    URL.revokeObjectURL(url);
    onPlaySound?.('actionSuccess');
    appendLog(L(`CSV 내보내기 완료 (${devices.length}대)`, `Exported CSV (${devices.length} seats).`));
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      let text = '';
      if (reader.result instanceof ArrayBuffer) {
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(reader.result);
        } catch {
          try {
            text = new TextDecoder('euc-kr').decode(reader.result);
          } catch {
            text = new TextDecoder('utf-8').decode(reader.result);
          }
        }
      } else {
        text = String(reader.result || '');
      }
      const parsed = parseCsvRoster(text);
      if (parsed.length === 0) {
        onToast?.(L('CSV에서 유효한 IP 행을 찾지 못했습니다.', 'No valid IP rows found in CSV.'), 'error');
        return;
      }

      try {
        if (isCppWebView2Runtime()) {
          const previousDevices = devices.slice();
          const prevSelfByIp = new Map(previousDevices.map(d => [d.ip, Boolean(d.isSelf)]));
          const clr = await invokeCppHostRpc<{ ok: boolean; message?: string }>('clear_fleet_roster', {});
          if (!clr?.ok) {
            throw new Error(clr?.message || L('기존 관제 목록 초기화 실패', 'Failed to clear roster before import'));
          }
          try {
            for (const d of parsed) {
              const up = await invokeCppHostRpc<{ ok: boolean; message?: string }>('upsert_fleet_host', {
                ip: d.ip,
                port: d.port && d.port > 0 ? d.port : 9988,
                seat_no: d.seatNo,
                hostname: d.hostname,
                mac: d.mac,
                group: d.group,
                tags: normalizeHostTags(d.tags || []).join(','),
                row: d.row,
                col: d.col,
                memo: d.memo || '',
                is_self: Boolean(d.isSelf ?? prevSelfByIp.get(d.ip)),
              });
              if (!up?.ok) {
                throw new Error(up?.message || L(`${d.ip} 등록 실패`, `Failed to import ${d.ip}`));
              }
            }
          } catch (importErr) {
            // Roll back to previous roster so partial CSV import never wipes existing hosts
            await invokeCppHostRpc('clear_fleet_roster', {}).catch(() => {});
            for (const prev of previousDevices) {
              await invokeCppHostRpc('upsert_fleet_host', {
                ip: prev.ip,
                port: prev.port && prev.port > 0 ? prev.port : 9988,
                seat_no: prev.seatNo,
                hostname: prev.hostname,
                mac: prev.mac,
                group: prev.group,
                tags: normalizeHostTags(prev.tags || []).join(','),
                row: prev.row,
                col: prev.col,
                memo: prev.memo || '',
                is_self: Boolean(prev.isSelf),
              }).catch(() => {});
            }
            await hydrateRosterRef.current(false).catch(() => {});
            throw importErr;
          }
          await hydrateRosterRef.current(true);
        } else {
          const res = await fetch('/api/fleet/import', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
            },
            body: JSON.stringify({ hosts: parsed, replace: true }),
          });
          const data = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
          if (!res.ok || data?.ok === false) {
            throw new Error(data?.message || L('CSV 가져오기 요청 실패', 'Failed to import CSV roster'));
          }
          await hydrateRosterRef.current(true);
        }
        const importedIps = parsed.map(p => p.ip);
        setSelectedIps(importedIps);
        setFailedIps([]);
        onPlaySound?.('actionSuccess');
        appendLog(L(`CSV 대장 등록 완료 (${parsed.length}대) — 실상태 폴링 시작`, `Imported ${parsed.length} PC(s) from CSV; probing...`));
        onToast?.(L(`${parsed.length}대 CSV 등록 완료 · 실상태 확인 중`, `Imported ${parsed.length} PC(s) · polling status`), 'success');
        await runBatchOnTargets('CSV Poll', importedIps, { kind: 'poll', silent: true });
      } catch (err) {
        onToast?.(String(err instanceof Error ? err.message : err), 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const toggleSelectIp = (ip: string) => {
    onPlaySound?.('buttonClick');
    setSelectedIps(prev => (prev.includes(ip) ? prev.filter(x => x !== ip) : [...prev, ip]));
  };

  const handleBulkAssignMeta = useCallback(
    async (ips: string[], patch: { group?: string; addTag?: string; removeTag?: string }) => {
      if (ips.length === 0) return;
      const nextGroup = patch.group?.trim() || '';
      const addList = patch.addTag ? parseTagsInput(patch.addTag) : [];
      const removeSet = new Set(patch.removeTag ? parseTagsInput(patch.removeTag) : []);
      if (!nextGroup && addList.length === 0 && removeSet.size === 0) return;

      const targetSet = new Set(ips);
      setDevices(prev =>
        prev.map(d => {
          if (!targetSet.has(d.ip)) return d;
          let nextTags = (d.tags || []).filter(t => !removeSet.has(t));
          if (addList.length > 0) nextTags = normalizeHostTags([...nextTags, ...addList]);
          return {
            ...d,
            group: nextGroup || d.group,
            tags: nextTags,
          };
        })
      );

      try {
        if (!isCppWebView2Runtime()) {
          const res = await fetch('/api/fleet/host/meta', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
            },
            body: JSON.stringify({
              ips,
              group: nextGroup || undefined,
              addTag: addList.length > 0 ? addList : undefined,
              removeTag: removeSet.size > 0 ? Array.from(removeSet) : undefined,
            }),
          });
          if (!res.ok) {
            const errData = (await res.json().catch(() => null)) as { message?: string } | null;
            throw new Error(errData?.message || L('호스트 분류 업데이트 실패', 'Failed to update host classification'));
          }
          await hydrateRosterRef.current(false);
        } else {
          for (const ip of ips) {
            const dev = devices.find(d => d.ip === ip);
            if (!dev) continue;
            let nextTags = (dev.tags || []).filter(t => !removeSet.has(t));
            if (addList.length > 0) nextTags = normalizeHostTags([...nextTags, ...addList]);
            const resp = await invokeCppHostRpc<{ ok: boolean; message?: string }>('upsert_fleet_host', {
              ip: dev.ip,
              port: dev.port || 9988,
              seat_no: dev.seatNo,
              hostname: dev.hostname,
              mac: dev.mac,
              group: nextGroup || dev.group,
              tags: nextTags.join(','),
              row: dev.row,
              col: dev.col,
              memo: dev.memo || '',
            });
            if (!resp?.ok) {
              throw new Error(resp?.message || L('호스트 분류 업데이트 실패', 'Failed to update host classification'));
            }
          }
        }
        onPlaySound?.('actionSuccess');
        const parts: string[] = [];
        if (nextGroup) parts.push(`${L('그룹', 'group')}=${nextGroup}`);
        if (addList.length > 0) parts.push(`+${addList.map(t => `#${t}`).join(' ')}`);
        if (removeSet.size > 0) parts.push(`-${Array.from(removeSet).map(t => `#${t}`).join(' ')}`);
        const summary = parts.join(', ');
        appendLog(L(`일괄 분류 적용 (${ips.length}대): ${summary}`, `Bulk classified ${ips.length} host(s): ${summary}`));
        onToast?.(L(`${ips.length}대 분류 적용: ${summary}`, `Updated ${ips.length} host(s): ${summary}`), 'success');
      } catch (err) {
        await hydrateRosterRef.current(false);
        onToast?.(String(err instanceof Error ? err.message : err), 'error');
      }
    },
    [L, appendLog, authBearerToken, devices, hydrateRosterRef, onPlaySound, onToast, setDevices]
  );

  return {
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
    fileInputRef,
    initRangeFromInterface,
    handleRunRangeScan,
    handleUpsertHost,
    handleRemoveSelectedHosts,
    handleClearRoster,
    handleExportCsv,
    handleImportCsvFile,
    handleBulkAssignMeta,
    toggleSelectIp,
  };
}
