import React, { useCallback, useEffect, useState } from 'react';
import { LabDevice, OutgoingPairingSession, PendingCommandEntry, RemoteScheduleRule } from '../types';
import { invokeCppHostRpc, isCppWebView2Runtime, subscribeCppHostEvents } from '../utils/cppWebViewBridge';
import {
  type BackendHostItem,
  type LocalInterfaceInfo,
  mapBackendHost,
  normalizePairRequest,
  normalizeQueueItem,
  normalizeRemoteRule,
} from '../utils/fleetRosterUtils';

export interface UseFleetRealtimeSyncParams {
  L: (ko: string, en: string) => string;
  batchRunningRef: React.MutableRefObject<boolean>;
  rulesTargetIpRef: React.MutableRefObject<string>;
  setDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  setSelectedIps: React.Dispatch<React.SetStateAction<string[]>>;
  setRemoteRules: React.Dispatch<React.SetStateAction<RemoteScheduleRule[]>>;
  onLocalInterfaceDetected: (info: LocalInterfaceInfo) => void;
  appendLog: (line: string) => void;
  onPlaySound?: (kind: 'buttonClick' | 'actionSuccess' | 'timerAlarm') => void;
}

export function useFleetRealtimeSync({
  L,
  batchRunningRef,
  rulesTargetIpRef,
  setDevices,
  setSelectedIps,
  setRemoteRules,
  onLocalInterfaceDetected,
  appendLog,
  onPlaySound,
}: UseFleetRealtimeSyncParams) {
  const [localInterface, setLocalInterface] = useState<LocalInterfaceInfo | null>(null);
  const [beaconActive, setBeaconActive] = useState<boolean>(false);
  const [pairingRequests, setPairingRequests] = useState<OutgoingPairingSession[]>([]);
  const [pendingQueue, setPendingQueue] = useState<PendingCommandEntry[]>([]);

  const hydrateRosterFromBackend = useCallback(
    async (selectIfEmpty = false) => {
      try {
        if (isCppWebView2Runtime()) {
          const resp = await invokeCppHostRpc<{
            id: string;
            ok: boolean;
            beacon_active?: boolean;
            hosts?: BackendHostItem[];
            local_interface?: LocalInterfaceInfo;
          }>('get_fleet_roster', {}, 2500);
          if (resp?.ok) {
            setBeaconActive(Boolean(resp.beacon_active));
            if (resp.local_interface) {
              setLocalInterface(resp.local_interface);
              onLocalInterfaceDetected(resp.local_interface);
            }
            if (Array.isArray(resp.hosts)) {
              const mapped = resp.hosts.map((h, i) => mapBackendHost(h, i));
              setDevices(mapped);
              if (selectIfEmpty && mapped.length > 0) {
                setSelectedIps(prev => (prev.length === 0 ? mapped.map(m => m.ip) : prev));
              }
            }
          }
          return;
        }

        const res = await fetch('/api/fleet/roster');
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok: boolean;
          hosts?: BackendHostItem[];
          localInterface?: LocalInterfaceInfo;
          beaconListenerActive?: boolean;
        };
        if (data.ok) {
          setBeaconActive(Boolean(data.beaconListenerActive));
          if (data.localInterface) {
            setLocalInterface(data.localInterface);
            onLocalInterfaceDetected(data.localInterface);
          }
          if (Array.isArray(data.hosts)) {
            const mapped = data.hosts.map((h, i) => mapBackendHost(h, i));
            setDevices(mapped);
            if (selectIfEmpty && mapped.length > 0) {
              setSelectedIps(prev => (prev.length === 0 ? mapped.map(m => m.ip) : prev));
            }
          }
        }
      } catch {
        // Ignore transient fetch errors during startup
      }
    },
    [onLocalInterfaceDetected, setDevices, setSelectedIps]
  );

  const refreshPendingQueue = useCallback(async () => {
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{ ok: boolean; items?: Record<string, unknown>[] }>('get_pending_queue', {});
        if (resp?.ok && Array.isArray(resp.items)) {
          setPendingQueue(resp.items.map(normalizeQueueItem));
        }
        return;
      }
      const res = await fetch('/api/fleet/queue');
      if (res.ok) {
        const data = (await res.json()) as { ok: boolean; items?: Record<string, unknown>[] };
        if (data.ok && Array.isArray(data.items)) {
          setPendingQueue(data.items.map(normalizeQueueItem));
        }
      }
    } catch {
      // Ignore transient queue fetch errors
    }
  }, []);

  const refreshPairingRequests = useCallback(async () => {
    try {
      if (isCppWebView2Runtime()) {
        const resp = await invokeCppHostRpc<{
          ok: boolean;
          sessions?: Record<string, unknown>[];
          requests?: Record<string, unknown>[];
        }>('get_pairing_requests', {});
        const list = resp?.sessions ?? resp?.requests;
        if (resp?.ok && Array.isArray(list)) {
          setPairingRequests(list.map(normalizePairRequest));
        }
        return;
      }
      const res = await fetch('/api/fleet/pairing-requests');
      if (res.ok) {
        const data = (await res.json()) as {
          ok: boolean;
          sessions?: Record<string, unknown>[];
          requests?: Record<string, unknown>[];
        };
        const list = data.sessions ?? data.requests;
        if (data.ok && Array.isArray(list)) {
          setPairingRequests(list.map(normalizePairRequest));
        }
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    void hydrateRosterFromBackend(true);
    void refreshPendingQueue();
    void refreshPairingRequests();
    const id = setInterval(() => {
      if (!batchRunningRef.current) {
        void hydrateRosterFromBackend(false);
      }
    }, 5000);
    return () => clearInterval(id);
  }, [batchRunningRef, hydrateRosterFromBackend, refreshPendingQueue, refreshPairingRequests]);

  useEffect(() => {
    const hasPending = pairingRequests.some(r => r.status === 'awaiting_approval' || r.status === 'pending');
    if (!hasPending) return;
    const id = setInterval(() => {
      void refreshPairingRequests();
      void hydrateRosterFromBackend(false);
    }, 2000);
    return () => clearInterval(id);
  }, [pairingRequests, refreshPairingRequests, hydrateRosterFromBackend]);

  useEffect(() => {
    if (isCppWebView2Runtime()) {
      const unsub = subscribeCppHostEvents(payload => {
        const ev = payload.event;
        if (ev === 'pairing_update' || ev === 'pairing_status') {
          const req = normalizePairRequest(payload);
          if (req.reqId) {
            let displayTarget = req.clientHostname || req.targetIp;
            setPairingRequests(prev => {
              const idx = prev.findIndex(x => x.reqId === req.reqId);
              if (idx >= 0) {
                const existing = prev[idx];
                const merged = {
                  ...existing,
                  status: req.status || existing.status,
                  targetIp: req.targetIp || existing.targetIp,
                  clientHwid: req.clientHwid || existing.clientHwid,
                  clientHostname: req.clientHostname || existing.clientHostname,
                  sasCode: req.sasCode || existing.sasCode,
                  createdUtc: req.createdUtc || existing.createdUtc,
                  expiresUtc: req.expiresUtc || existing.expiresUtc,
                };
                displayTarget = merged.clientHostname || merged.targetIp;
                const next = [...prev];
                next[idx] = merged;
                return next;
              }
              return [req, ...prev];
            });
            if (req.status === 'completed' || req.status === 'approved') {
              onPlaySound?.('actionSuccess');
              appendLog(L(`[페어링 완료] ${displayTarget} 연결 승인됨`, `[Paired] ${displayTarget} approved`));
              void hydrateRosterFromBackend(false);
            }
          } else {
            void refreshPairingRequests();
          }
        } else if (ev === 'pending_queue_update' || ev === 'queue_flushed') {
          void refreshPendingQueue();
          void hydrateRosterFromBackend(false);
        } else if ((ev === 'device_rules' || ev === 'rules_list') && Array.isArray(payload.rules)) {
          const ip = String(payload.ip || payload.target_ip || '');
          if (!rulesTargetIpRef.current || ip === rulesTargetIpRef.current) {
            setRemoteRules((payload.rules as Record<string, unknown>[]).map(normalizeRemoteRule));
          }
        } else if (ev === 'fleet_update' || ev === 'session_update') {
          void hydrateRosterFromBackend(false);
        }
      });
      return unsub;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let closedByCleanup = false;

    const connectWs = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/fleet`;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      ws.onopen = () => {
        attempt = 0;
      };
      ws.onmessage = msgEvent => {
        try {
          const msg = JSON.parse(String(msgEvent.data)) as Record<string, unknown>;
          const ev = typeof msg.event === 'string' ? msg.event : '';
          const p = (msg.payload && typeof msg.payload === 'object' ? msg.payload : msg) as Record<string, unknown>;
          if (ev === 'fleet_update') {
            if (Array.isArray(p.hosts)) {
              setDevices((p.hosts as BackendHostItem[]).map((h, i) => mapBackendHost(h, i)));
            } else {
              void hydrateRosterFromBackend(false);
            }
          } else if (ev === 'pairing_update') {
            const req = normalizePairRequest(p);
            if (req.reqId) {
              let displayTarget = req.clientHostname || req.targetIp;
              setPairingRequests(prev => {
                const idx = prev.findIndex(x => x.reqId === req.reqId);
                if (idx >= 0) {
                  const existing = prev[idx];
                  const merged = {
                    ...existing,
                    status: req.status || existing.status,
                    targetIp: req.targetIp || existing.targetIp,
                    clientHwid: req.clientHwid || existing.clientHwid,
                    clientHostname: req.clientHostname || existing.clientHostname,
                    sasCode: req.sasCode || existing.sasCode,
                    createdUtc: req.createdUtc || existing.createdUtc,
                    expiresUtc: req.expiresUtc || existing.expiresUtc,
                  };
                  displayTarget = merged.clientHostname || merged.targetIp;
                  const next = [...prev];
                  next[idx] = merged;
                  return next;
                }
                return [req, ...prev];
              });
              if (req.status === 'completed' || req.status === 'approved') {
                onPlaySound?.('actionSuccess');
                appendLog(L(`[페어링 완료] ${displayTarget} 연결 승인됨`, `[Paired] ${displayTarget} approved`));
                void hydrateRosterFromBackend(false);
              }
            }
          } else if (ev === 'pending_queue_update') {
            if (Array.isArray(p.items)) {
              setPendingQueue((p.items as Record<string, unknown>[]).map(normalizeQueueItem));
            } else {
              void refreshPendingQueue();
            }
          } else if (ev === 'device_rules' && Array.isArray(p.rules)) {
            if (!rulesTargetIpRef.current || String(p.ip || '') === rulesTargetIpRef.current) {
              setRemoteRules((p.rules as Record<string, unknown>[]).map(normalizeRemoteRule));
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };
      ws.onclose = () => {
        if (closedByCleanup) return;
        const delay = Math.min(15000, 1500 * Math.pow(1.6, Math.min(attempt, 5)));
        attempt++;
        reconnectTimer = setTimeout(connectWs, delay);
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [
    L,
    appendLog,
    hydrateRosterFromBackend,
    onPlaySound,
    refreshPairingRequests,
    refreshPendingQueue,
    rulesTargetIpRef,
    setDevices,
    setRemoteRules,
  ]);

  return {
    localInterface,
    beaconActive,
    pairingRequests,
    setPairingRequests,
    pendingQueue,
    hydrateRosterFromBackend,
    refreshPendingQueue,
    refreshPairingRequests,
  };
}
