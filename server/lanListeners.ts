import crypto from 'crypto';
import dgram from 'dgram';
import net from 'net';
import { buildEnvelopeV3, sealPayloadV3 } from '../src/utils/protocolV3';
import {
  normalizeRemoteRulesArray,
  type PendingCommandEntry,
  type RemoteScheduleRule,
} from './fleetStoreHelpers';
import {
  lookupArpTable,
  serverHwid,
  type EnvelopeVerifierV3,
} from './lanTransport';
import {
  isAllowedLanIpv4,
  normalizeMac,
  parsePort,
  sanitizeText,
} from './networkUtils';
import {
  computeEcdhP256SharedSecretHex,
  derivePairingWrapKey,
} from './pairingCrypto';

export interface ServerFleetHost {
  ip: string;
  port: number;
  seatNo: string;
  hostname: string;
  mac: string;
  group: string;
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

  const startPairingTcpListener = () => {
    const tryListen = (port: number) => {
      const srv = net.createServer(socket => {
        const peerIp = (socket.remoteAddress || '').replace(/^::ffff:/, '');
        if (!isAllowedLanIpv4(peerIp)) {
          socket.destroy();
          return;
        }
        let buf = '';
        socket.setTimeout(4000);
        socket.on('timeout', () => socket.destroy());
        socket.on('error', () => socket.destroy());
        socket.on('data', chunk => {
          buf += chunk.toString('utf8');
          if (buf.length > 65536) {
            socket.destroy();
            return;
          }
          const idx = buf.indexOf('\n');
          const raw = idx !== -1 ? buf.slice(0, idx).trim() : buf.trim();
          if (!raw.endsWith('}')) return;

          let respObj: Record<string, unknown> = { ok: false, message: 'Unsupported pairing_op' };
          try {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            if (parsed.pairing_op === 'pair_confirm' && !parsed.cipher_payload) {
              const reqId = sanitizeText(parsed.req_id, 64, '');
              const approved = Boolean(parsed.approved);
              const clientHwid = sanitizeText(parsed.client_hwid, 64, '');
              const clientPub = sanitizeText(parsed.client_pubkey_hex, 200, '');
              const proofHmac = sanitizeText(parsed.proof_hmac, 128, '').toLowerCase();
              const sess = ctx.pairingSessions.get(reqId);
              if (!sess) {
                respObj = { ok: false, message: 'Unknown pairing request ID' };
              } else if (!approved) {
                sess.status = 'declined';
                sess.message = 'Client declined pairing';
                ctx.broadcastWsEvent({
                  event: 'pairing_update',
                  req_id: reqId,
                  target_ip: sess.targetIp,
                  status: 'declined',
                });
                respObj = { ok: true, status: 'declined' };
              } else {
                const sharedX = computeEcdhP256SharedSecretHex(sess.ecdh, clientPub);
                if (!sharedX) {
                  respObj = { ok: false, message: 'ECDH shared secret derivation failed' };
                } else {
                  const wrapKey = derivePairingWrapKey(sharedX, serverHwid(), clientHwid);
                  const expectedProof = crypto
                    .createHmac('sha256', Buffer.from(wrapKey, 'utf8'))
                    .update(`APPROVE:${reqId}`, 'utf8')
                    .digest('hex')
                    .toLowerCase();
                  const match =
                    expectedProof.length === proofHmac.length &&
                    /^[0-9a-f]{64}$/.test(proofHmac) &&
                    crypto.timingSafeEqual(
                      Buffer.from(expectedProof, 'utf8'),
                      Buffer.from(proofHmac, 'utf8')
                    );
                  if (!match) {
                    respObj = { ok: false, message: 'Invalid pairing proof HMAC' };
                  } else {
                    const sealedSecret = sealPayloadV3(ctx.getSiteSecret(), wrapKey);
                    sess.status = 'completed';
                    sess.message = 'Paired securely via ECDH P-256';
                    sess.clientHwid = clientHwid;
                    const hostIp = sess.targetIp || peerIp;
                    const existing = ctx.fleetRoster.get(hostIp);
                    const nextIdx = ctx.fleetRoster.size + (existing ? 0 : 1);
                    ctx.fleetRoster.set(hostIp, {
                      ip: hostIp,
                      port: sess.targetPort || ctx.defaultTcpPort,
                      seatNo: existing?.seatNo || `PC-${String(nextIdx).padStart(2, '0')}`,
                      hostname: existing?.hostname || sess.clientHostname || hostIp,
                      mac: existing?.mac || '',
                      group: existing?.group || 'LAN',
                      row: existing?.row || Math.floor((nextIdx - 1) / 10) + 1,
                      col: existing?.col || ((nextIdx - 1) % 10) + 1,
                      memo: existing?.memo || '',
                      isSelf: existing?.isSelf || false,
                      hwid: clientHwid,
                      tier: existing?.tier || 'TRIAL',
                      status: 'online',
                      latencyMs: existing?.latencyMs ?? 1,
                      rulesCount: existing?.rulesCount ?? 0,
                      timerRunning: existing?.timerRunning ?? false,
                      timerPaused: existing?.timerPaused ?? false,
                      remainingSeconds: existing?.remainingSeconds ?? 0,
                      activeMode: existing?.activeMode,
                      paired: true,
                      samePcLinked: existing?.samePcLinked ?? false,
                      sessionConnected: existing?.sessionConnected ?? false,
                      queuedCount: existing?.queuedCount ?? 0,
                      lastAck: 'Paired v3.0',
                      lastSeenUtc: Math.floor(Date.now() / 1000),
                    });
                    ctx.saveRosterToDisk();
                    ctx.broadcastWsEvent({
                      event: 'pairing_update',
                      req_id: reqId,
                      target_ip: hostIp,
                      status: 'completed',
                    });
                    ctx.broadcastWsEvent({ event: 'fleet_update' });
                    respObj = {
                      ok: true,
                      status: 'completed',
                      scheduler_hwid: serverHwid(),
                      scheduler_session_port: activeSessionPort,
                      sealed_secret: sealedSecret,
                    };
                  }
                }
              }
            }
          } catch {
            respObj = { ok: false, message: 'Invalid JSON' };
          }
          socket.end(`${JSON.stringify(respObj)}\n`);
        });
      });

      pairingServer = srv;
      srv.once('error', err => {
        const code = (err as NodeJS.ErrnoException).code;
        if (port === ctx.defaultPairingPort && (code === 'EADDRINUSE' || code === 'EACCES')) {
          tryListen(0);
        }
      });
      srv.listen(port, '0.0.0.0', () => {
        const addr = srv.address();
        if (addr && typeof addr === 'object') {
          activePairingPort = addr.port;
        }
      });
    };
    tryListen(ctx.defaultPairingPort);
  };

  const startSessionServer = () => {
    const tryListen = (port: number) => {
      const srv = net.createServer(socket => {
        const peerIp = (socket.remoteAddress || '').replace(/^::ffff:/, '');
        if (!isAllowedLanIpv4(peerIp)) {
          socket.destroy();
          return;
        }
        socket.setKeepAlive(true, 10000);
        socket.setNoDelay(true);
        let recvBuf = '';
        let authed = false;
        let peerHwid = '';
        let peerTcpPort = ctx.defaultTcpPort;

        const cleanup = () => {
          if (authed) {
            const cur = ctx.activeSessions.get(peerIp);
            if (cur && cur.socket === socket) {
              ctx.activeSessions.delete(peerIp);
            }
            let rec = ctx.fleetRoster.get(peerIp);
            if (!rec && peerHwid) {
              for (const candidate of ctx.fleetRoster.values()) {
                if (candidate.hwid === peerHwid) {
                  rec = candidate;
                  break;
                }
              }
            }
            if (rec) {
              rec.sessionConnected = false;
              if (rec.lastAck?.startsWith('Session')) rec.lastAck = 'Session Closed';
            }
            ctx.broadcastWsEvent({ event: 'fleet_update' });
          }
        };

        socket.on('close', cleanup);
        socket.on('error', () => {
          cleanup();
          socket.destroy();
        });

        socket.on('data', chunk => {
          recvBuf += chunk.toString('utf8');
          if (recvBuf.length > 131072) {
            socket.destroy();
            return;
          }
          while (true) {
            const nl = recvBuf.indexOf('\n');
            if (nl === -1) break;
            const line = recvBuf.slice(0, nl).trim();
            recvBuf = recvBuf.slice(nl + 1);
            if (!line) continue;

            const secret = ctx.getSiteSecret();
            const vr = ctx.replayGuard.verifyAndUnseal(line, secret);
            if (!vr.ok || !vr.plaintext) {
              if (!authed) {
                socket.destroy();
                return;
              }
              continue;
            }

            try {
              const parsed = JSON.parse(vr.plaintext) as Record<string, unknown>;
              const ftype = sanitizeText(parsed.type, 32, 'heartbeat');

              if (!authed) {
                if (ftype !== 'session_auth') {
                  socket.destroy();
                  return;
                }
                authed = true;
                peerHwid = sanitizeText(parsed.hwid, 32, vr.env?.sender_hwid || '');
                peerTcpPort = parsePort(parsed.tcp_port ?? parsed.port, ctx.defaultTcpPort);
                migrate(peerIp, peerHwid);
                ctx.activeSessions.set(peerIp, {
                  socket,
                  peerIp,
                  peerHwid,
                  tcpPort: peerTcpPort,
                  connectedAt: Math.floor(Date.now() / 1000),
                });
                const ackEnv = buildEnvelopeV3(
                  JSON.stringify({ type: 'session_auth_ack', ok: true, scheduler_hwid: serverHwid() }),
                  secret,
                  serverHwid(),
                  peerIp
                );
                socket.write(`${JSON.stringify(ackEnv)}\n`);
              }

              if (ftype === 'rules_list') {
                migrate(peerIp, peerHwid);
                const rules = normalizeRemoteRulesArray(parsed.rules);
                ctx.cachedRulesByIp.set(peerIp, rules);
                const existing = ctx.fleetRoster.get(peerIp);
                if (existing) {
                  existing.rulesCount = rules.length;
                  existing.sessionConnected = true;
                  existing.lastSeenUtc = Math.floor(Date.now() / 1000);
                  ctx.saveRosterToDisk();
                }
                ctx.broadcastWsEvent({ event: 'device_rules', ip: peerIp, rules });
                ctx.broadcastWsEvent({ event: 'fleet_update' });
                continue;
              }

              migrate(peerIp, peerHwid);
              const existing = ctx.fleetRoster.get(peerIp);
              const isNew = !existing;
              const countAfter = ctx.fleetRoster.size + (isNew ? 1 : 0);
              const rec: ServerFleetHost = {
                ip: peerIp,
                port: parsePort(parsed.tcp_port ?? parsed.port, existing?.port || peerTcpPort),
                seatNo: existing?.seatNo || `PC-${String(countAfter).padStart(2, '0')}`,
                hostname: sanitizeText(parsed.hostname, 64, existing?.hostname || peerIp),
                mac: normalizeMac(parsed.mac) || existing?.mac || '',
                group: existing?.group || 'LAN',
                row: existing?.row || Math.floor((countAfter - 1) / 10) + 1,
                col: existing?.col || ((countAfter - 1) % 10) + 1,
                memo: existing?.memo || '',
                isSelf: existing?.isSelf || false,
                hwid: peerHwid || existing?.hwid || '',
                tier: sanitizeText(parsed.tier, 24, existing?.tier || 'TRIAL'),
                status: 'online',
                latencyMs: existing?.latencyMs ?? 1,
                rulesCount:
                  typeof parsed.rules_count === 'number'
                    ? parsed.rules_count
                    : existing?.rulesCount || 0,
                timerRunning:
                  typeof parsed.timer_running === 'boolean'
                    ? parsed.timer_running
                    : existing?.timerRunning || false,
                timerPaused:
                  typeof parsed.timer_paused === 'boolean'
                    ? parsed.timer_paused
                    : existing?.timerPaused || false,
                remainingSeconds:
                  typeof parsed.remaining_seconds === 'number'
                    ? parsed.remaining_seconds
                    : existing?.remainingSeconds || 0,
                activeMode: sanitizeText(parsed.active_mode, 24, existing?.activeMode || ''),
                paired: typeof parsed.paired === 'boolean' ? parsed.paired : existing?.paired || false,
                samePcLinked:
                  typeof parsed.same_pc_linked === 'boolean'
                    ? parsed.same_pc_linked
                    : existing?.samePcLinked || false,
                sessionConnected: true,
                queuedCount: existing?.queuedCount || 0,
                lastAck: ftype === 'session_auth' ? 'Session Active' : 'Session Telemetry',
                lastError: undefined,
                lastSeenUtc: Math.floor(Date.now() / 1000),
              };
              ctx.fleetRoster.set(peerIp, rec);
              if (isNew) ctx.saveRosterToDisk();
              ctx.broadcastWsEvent({ event: 'fleet_update' });

              if (ftype === 'session_auth') {
                void ctx.flushPendingQueueForHost(peerIp, peerHwid);
              }
            } catch {
              // Ignore malformed JSON inside envelope
            }
          }
        });
      });

      sessionServer = srv;
      srv.once('error', err => {
        const code = (err as NodeJS.ErrnoException).code;
        if (port === ctx.defaultSessionPort && (code === 'EADDRINUSE' || code === 'EACCES')) {
          tryListen(0);
        }
      });
      srv.listen(port, '0.0.0.0', () => {
        const addr = srv.address();
        if (addr && typeof addr === 'object') {
          activeSessionPort = addr.port;
        }
      });
    };
    tryListen(ctx.defaultSessionPort);
  };

  const startUdpBeaconReceiver = () => {
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      beaconSocket = sock;
      sock.on('error', err => {
        beaconListenerActive = false;
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'EADDRINUSE' && code !== 'EACCES') {
          console.warn('[Fleet UDP 9986] Listener note:', err.message);
        }
        try {
          sock.close();
        } catch {}
      });
      sock.on('message', async (msg, rinfo) => {
        if (!isAllowedLanIpv4(rinfo.address)) return;
        const vr = ctx.replayGuard.verifyAndUnseal(msg.toString('utf8'), ctx.getSiteSecret());
        if (!vr.ok || !vr.plaintext) return;
        try {
          const parsed = JSON.parse(vr.plaintext) as Record<string, unknown>;
          const rawHwid = sanitizeText(parsed.hwid, 32, vr.env?.sender_hwid || '');
          migrate(rinfo.address, rawHwid);
          const existing = ctx.fleetRoster.get(rinfo.address);
          let mac = normalizeMac(parsed.mac) || existing?.mac || '';
          if (!mac) {
            const arp = await lookupArpTable();
            mac = arp.get(rinfo.address) || '';
          }
          const isNew = !existing;
          const countAfter = ctx.fleetRoster.size + (isNew ? 1 : 0);
          const hwid = rawHwid || existing?.hwid || '';
          const rec: ServerFleetHost = {
            ip: rinfo.address,
            port: parsePort(parsed.port ?? parsed.tcp_port, existing?.port || ctx.defaultTcpPort),
            seatNo: existing?.seatNo || `PC-${String(countAfter).padStart(2, '0')}`,
            hostname: sanitizeText(parsed.hostname, 64, existing?.hostname || rinfo.address),
            mac,
            group: existing?.group || 'LAN',
            row: existing?.row || Math.floor((countAfter - 1) / 10) + 1,
            col: existing?.col || ((countAfter - 1) % 10) + 1,
            memo: existing?.memo || '',
            isSelf: existing?.isSelf || false,
            hwid,
            tier: sanitizeText(parsed.tier, 24, existing?.tier || 'TRIAL'),
            status: 'online',
            latencyMs: existing?.latencyMs ?? 1,
            rulesCount:
              typeof parsed.rules_count === 'number' ? parsed.rules_count : existing?.rulesCount || 0,
            timerRunning:
              typeof parsed.timer_running === 'boolean'
                ? parsed.timer_running
                : existing?.timerRunning || false,
            timerPaused:
              typeof parsed.timer_paused === 'boolean'
                ? parsed.timer_paused
                : existing?.timerPaused || false,
            remainingSeconds:
              typeof parsed.remaining_seconds === 'number'
                ? parsed.remaining_seconds
                : existing?.remainingSeconds || 0,
            activeMode: sanitizeText(parsed.active_mode, 24, existing?.activeMode || ''),
            paired: typeof parsed.paired === 'boolean' ? parsed.paired : existing?.paired || false,
            samePcLinked:
              typeof parsed.same_pc_linked === 'boolean'
                ? parsed.same_pc_linked
                : existing?.samePcLinked || false,
            sessionConnected: ctx.activeSessions.has(rinfo.address) || Boolean(parsed.session_connected),
            queuedCount: existing?.queuedCount || 0,
            lastAck: 'Beacon v3.0',
            lastError: undefined,
            lastSeenUtc: Math.floor(Date.now() / 1000),
          };
          ctx.fleetRoster.set(rinfo.address, rec);
          if (isNew) ctx.saveRosterToDisk();
          ctx.broadcastWsEvent({ event: 'fleet_update' });
          if (
            ctx.pendingQueue.some(
              q => q.status === 'queued' && (q.targetIp === rinfo.address || (hwid && q.targetHwid === hwid))
            )
          ) {
            void ctx.flushPendingQueueForHost(rinfo.address, hwid);
          }
        } catch {
          // Ignore invalid telemetry payload
        }
      });
      sock.bind(ctx.defaultBeaconPort, () => {
        beaconListenerActive = true;
      });
    } catch {
      beaconListenerActive = false;
    }
  };

  return {
    startAll() {
      startPairingTcpListener();
      startSessionServer();
      startUdpBeaconReceiver();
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
