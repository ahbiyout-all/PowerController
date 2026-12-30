import crypto from 'crypto';
import dgram from 'dgram';
import net from 'net';
import type { PendingCommandEntry, RemoteScheduleRule } from './fleetStoreHelpers';
import {
  enumerateSubnetBroadcasts,
  isIpInActiveLanSubnets,
  type EnvelopeVerifierV3,
  type SubnetBroadcastEntry,
} from './lanTransport';
import { choosePreferredHostname, isAllowedLanIpv4 } from './networkUtils';
import { startPairingTcpListener } from './lanPairingListener';
import { startSessionServer } from './lanSessionListener';
import { startUdpBeaconReceiver } from './lanBeaconListener';

export interface ServerFleetHost {
  ip: string;
  port: number;
  seatNo: string;
  hostname: string;
  mac: string;
  group: string;
  tags?: string[];
  row: number;
  col: number;
  memo?: string;
  isSelf?: boolean;
  hwid?: string;
  tier?: string;
  status: 'online' | 'offline' | 'failed';
  latencyMs?: number;
  rulesCount: number;
  timerRunning?: boolean;
  timerPaused?: boolean;
  remainingSeconds?: number;
  activeMode?: string;
  paired?: boolean;
  samePcLinked?: boolean;
  sessionConnected?: boolean;
  queuedCount?: number;
  lastAck?: string;
  lastError?: string;
  lastSeenUtc?: number;
}

export interface OutgoingPairingSession {
  reqId: string;
  targetIp: string;
  targetPort: number;
  clientHwid: string;
  clientHostname: string;
  clientPubkeyHex: string;
  sasCode: string;
  status: 'awaiting_approval' | 'completed' | 'declined' | 'expired';
  ecdh: crypto.ECDH;
  createdUtc: number;
  expiresUtc: number;
  message?: string;
}

export interface ActiveTcpSession {
  socket: net.Socket;
  peerIp: string;
  reportedIp?: string;
  peerHwid: string;
  tcpPort: number;
  connectedAt: number;
}

export interface LanListenersStatus {
  beaconListenerActive: boolean;
  activeSessionPort: number;
  activePairingPort: number;
}

export interface LanListenersContext {
  defaultTcpPort: number;
  defaultSessionPort: number;
  defaultPairingPort: number;
  defaultBeaconPort: number;
  fleetRoster: Map<string, ServerFleetHost>;
  pendingQueue: PendingCommandEntry[];
  pairingSessions: Map<string, OutgoingPairingSession>;
  cachedRulesByIp: Map<string, RemoteScheduleRule[]>;
  activeSessions: Map<string, ActiveTcpSession>;
  replayGuard: EnvelopeVerifierV3;
  getSiteSecret: () => string;
  saveRosterToDisk: () => void;
  broadcastWsEvent: (payload: Record<string, unknown>) => void;
  flushPendingQueueForHost: (ip: string, hwid?: string) => Promise<void>;
}

export interface LanListenersController {
  startAll: () => void;
  stopAll: () => void;
  getStatus: () => LanListenersStatus;
}

export function scoreHostIpForRoster(ip: string, activeSubnets: SubnetBroadcastEntry[]): number {
  if (!ip || !isAllowedLanIpv4(ip)) return -1;
  if (ip.startsWith('127.')) return 10;
  const hasActiveSubnet = activeSubnets.some(sn => sn.ip !== '0.0.0.0' && sn.netmask !== '0.0.0.0');
  if (hasActiveSubnet) {
    if (isIpInActiveLanSubnets(ip, activeSubnets)) {
      return ip.startsWith('192.168.') || ip.startsWith('10.') ? 220 : 210;
    }
    return 30;
  }
  return ip.startsWith('192.168.') || ip.startsWith('10.') ? 120 : 100;
}

function mergeServerHostMetadata(dst: ServerFleetHost, src: ServerFleetHost): ServerFleetHost {
  const nextGroup =
    (!dst.group || dst.group === 'Default' || dst.group === 'LAN') &&
    src.group &&
    src.group !== 'Default'
      ? src.group
      : dst.group;
  const tags = Array.from(new Set([...(dst.tags || []), ...(src.tags || [])])).slice(0, 8);
  return {
    ...dst,
    seatNo: dst.seatNo || src.seatNo,
    group: nextGroup,
    tags,
    memo: dst.memo || src.memo || '',
    mac: dst.mac || src.mac || '',
    hwid: dst.hwid || src.hwid || '',
    hostname: choosePreferredHostname(dst.hostname, src.hostname, dst.ip),
    paired: Boolean(dst.paired || src.paired),
    samePcLinked: Boolean(dst.samePcLinked || src.samePcLinked),
    sessionConnected: Boolean(dst.sessionConnected || src.sessionConnected),
    rulesCount: dst.rulesCount === 0 && src.rulesCount > 0 ? src.rulesCount : dst.rulesCount,
    lastSeenUtc: Math.max(dst.lastSeenUtc || 0, src.lastSeenUtc || 0) || undefined,
  };
}

export function resolveEffectiveIncomingIp(
  fleetRoster: Map<string, ServerFleetHost>,
  peerIp: string,
  payloadIp: string | undefined,
  hwid: string,
  activeSubnets: SubnetBroadcastEntry[] = enumerateSubnetBroadcasts()
): string {
  let chosen = peerIp;
  if (payloadIp && isAllowedLanIpv4(payloadIp)) {
    if (scoreHostIpForRoster(payloadIp, activeSubnets) > scoreHostIpForRoster(chosen, activeSubnets)) {
      chosen = payloadIp;
    }
  }
  if (hwid) {
    let chosenScore = scoreHostIpForRoster(chosen, activeSubnets);
    for (const [existingIp, existingRec] of fleetRoster.entries()) {
      if (existingRec.hwid === hwid && existingIp !== chosen) {
        const exScore = scoreHostIpForRoster(existingIp, activeSubnets);
        if (exScore > chosenScore) {
          chosen = existingIp;
          chosenScore = exScore;
        }
      }
    }
  }
  return chosen;
}

export function absorbDuplicateHwidEntries(
  fleetRoster: Map<string, ServerFleetHost>,
  cachedRulesByIp: Map<string, RemoteScheduleRule[]>,
  pendingQueue: PendingCommandEntry[],
  activeSessions: Map<string, ActiveTcpSession>,
  targetIp: string,
  hwid: string
): number {
  if (!targetIp || !hwid) return 0;
  let removed = 0;
  let targetRec = fleetRoster.get(targetIp);
  for (const [oldIp, oldRec] of Array.from(fleetRoster.entries())) {
    if (oldIp !== targetIp && oldRec.hwid === hwid) {
      if (targetRec) {
        targetRec = mergeServerHostMetadata(targetRec, oldRec);
        fleetRoster.set(targetIp, targetRec);
      } else {
        targetRec = {
          ...oldRec,
          ip: targetIp,
          sessionConnected: activeSessions.has(targetIp) || Boolean(oldRec.sessionConnected),
        };
        fleetRoster.set(targetIp, targetRec);
      }
      fleetRoster.delete(oldIp);
      const cached = cachedRulesByIp.get(oldIp);
      if (cached && !cachedRulesByIp.has(targetIp)) {
        cachedRulesByIp.set(targetIp, cached);
      }
      cachedRulesByIp.delete(oldIp);
      for (const q of pendingQueue) {
        if (q.status === 'queued' && (q.targetIp === oldIp || q.targetHwid === hwid)) {
          q.targetIp = targetIp;
        }
      }
      removed += 1;
    }
  }
  return removed;
}

export function deduplicateRosterByHwid(
  fleetRoster: Map<string, ServerFleetHost>,
  cachedRulesByIp: Map<string, RemoteScheduleRule[]>,
  pendingQueue: PendingCommandEntry[],
  activeSessions: Map<string, ActiveTcpSession>,
  activeSubnets: SubnetBroadcastEntry[] = enumerateSubnetBroadcasts()
): number {
  const byHwid = new Map<string, string[]>();
  for (const [ip, rec] of fleetRoster.entries()) {
    if (rec.hwid) {
      const list = byHwid.get(rec.hwid) || [];
      list.push(ip);
      byHwid.set(rec.hwid, list);
    }
  }
  let removed = 0;
  for (const [hwid, ips] of byHwid.entries()) {
    if (ips.length <= 1) continue;
    let winnerIp = ips[0];
    let bestScore = -1;
    let bestSeen = -1;
    for (const ip of ips) {
      const rec = fleetRoster.get(ip)!;
      const sc = scoreHostIpForRoster(ip, activeSubnets) * 10 + (rec.status === 'online' ? 5 : 0);
      const seen = rec.lastSeenUtc || 0;
      if (sc > bestScore || (sc === bestScore && seen > bestSeen)) {
        bestScore = sc;
        bestSeen = seen;
        winnerIp = ip;
      }
    }
    removed += absorbDuplicateHwidEntries(
      fleetRoster,
      cachedRulesByIp,
      pendingQueue,
      activeSessions,
      winnerIp,
      hwid
    );
  }
  return removed;
}

export function migrateHostByHwid(
  fleetRoster: Map<string, ServerFleetHost>,
  cachedRulesByIp: Map<string, RemoteScheduleRule[]>,
  pendingQueue: PendingCommandEntry[],
  activeSessions: Map<string, ActiveTcpSession>,
  newIp: string,
  hwid: string
): boolean {
  if (!hwid || !newIp || newIp === '127.0.0.1' || fleetRoster.has(newIp)) return false;
  for (const [oldIp, oldRec] of fleetRoster.entries()) {
    if (oldIp !== newIp && oldIp !== '127.0.0.1' && oldRec.hwid === hwid) {
      fleetRoster.delete(oldIp);
      fleetRoster.set(newIp, {
        ...oldRec,
        ip: newIp,
        sessionConnected: activeSessions.has(newIp),
      });
      const cached = cachedRulesByIp.get(oldIp);
      if (cached) {
        cachedRulesByIp.set(newIp, cached);
        cachedRulesByIp.delete(oldIp);
      }
      for (const q of pendingQueue) {
        if (q.status === 'queued' && (q.targetIp === oldIp || q.targetHwid === hwid)) {
          q.targetIp = newIp;
        }
      }
      return true;
    }
  }
  return false;
}

export function createLanListeners(ctx: LanListenersContext): LanListenersController {
  let beaconListenerActive = false;
  let activeSessionPort = ctx.defaultSessionPort;
  let activePairingPort = ctx.defaultPairingPort;

  let pairingServer: net.Server | null = null;
  let sessionServer: net.Server | null = null;
  let beaconSocket: dgram.Socket | null = null;

  const migrate = (newIp: string, hwid: string) =>
    migrateHostByHwid(
      ctx.fleetRoster,
      ctx.cachedRulesByIp,
      ctx.pendingQueue,
      ctx.activeSessions,
      newIp,
      hwid
    );

  return {
    startAll() {
      startPairingTcpListener(
        ctx,
        () => activeSessionPort,
        srv => { pairingServer = srv; },
        port => { activePairingPort = port; }
      );
      startSessionServer(
        ctx,
        migrate,
        srv => { sessionServer = srv; },
        port => { activeSessionPort = port; }
      );
      startUdpBeaconReceiver(
        ctx,
        migrate,
        sock => { beaconSocket = sock; },
        active => { beaconListenerActive = active; }
      );
    },
    stopAll() {
      beaconListenerActive = false;
      try {
        pairingServer?.close();
      } catch {}
      pairingServer = null;
      try {
        sessionServer?.close();
      } catch {}
      sessionServer = null;
      try {
        beaconSocket?.close();
      } catch {}
      beaconSocket = null;
      for (const sess of ctx.activeSessions.values()) {
        try {
          sess.socket.destroy();
        } catch {}
      }
      ctx.activeSessions.clear();
    },
    getStatus() {
      return {
        beaconListenerActive,
        activeSessionPort,
        activePairingPort,
      };
    },
  };
}
