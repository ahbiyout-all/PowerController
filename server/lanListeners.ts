import crypto from 'crypto';
import dgram from 'dgram';
import net from 'net';
import type { PendingCommandEntry, RemoteScheduleRule } from './fleetStoreHelpers';
import type { EnvelopeVerifierV3 } from './lanTransport';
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
