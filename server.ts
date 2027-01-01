import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import net from 'net';
import { createServer as createViteServer } from 'vite';
import type { EnvelopeV3 } from './src/types';
import {
  buildEnvelopeV3,
  ReplayGuardV3,
} from './src/utils/protocolV3';
import { createRuntimeSecurityManager } from './server/systemSecurity';
import {
  choosePreferredHostname,
  DEFAULT_NETWORK_TCP_PORT,
  isAllowedLanIpv4,
  normalizeMac,
  parsePort,
  sanitizeText,
} from './server/networkUtils';
import { sendWsTextFrame } from './server/wsFrame';
import {
  assertSafeDataPath as assertSafeDataPathInDir,
  createPendingQueueEntry,
  expirePendingQueueEntries,
  MAX_PENDING_QUEUE_ENTRIES,
  parsePendingQueueEntries,
  type PendingCommandEntry,
  type RemoteScheduleRule,
} from './server/fleetStoreHelpers';
import { createSystemStatusCollector } from './server/systemStatus';
import {
  detectLocalInterface,
  sendTcpCommandV3 as sendTcpCommandV3Raw,
  serverHwid,
} from './server/lanTransport';
import {
  createLanListeners,
  deduplicateRosterByHwid,
  type ActiveTcpSession,
  type OutgoingPairingSession,
  type ServerFleetHost,
} from './server/lanListeners';
import { createFleetRouter } from './server/fleetRoutes';
import { attachFleetWsUpgrade } from './server/wsUpgrade';
import { createOperatorAuthManager } from './server/operatorAuth';
import { createFleetAuditLogger } from './server/auditLog';

const app = express();
app.use(express.json({ limit: '256kb' }));

// AI Studio cloud proxy requires port 3000; local runs can override via CUSTOM_PORT.
const parsedCustomPort = process.env.CUSTOM_PORT ? Number.parseInt(process.env.CUSTOM_PORT, 10) : 3000;
const PORT = Number.isInteger(parsedCustomPort) && parsedCustomPort >= 1 && parsedCustomPort <= 65535 ? parsedCustomPort : 3000;
const DEFAULT_TCP_PORT = DEFAULT_NETWORK_TCP_PORT;
const DEFAULT_SESSION_PORT = 9989;
const DEFAULT_PAIRING_PORT = 9990;
const DEFAULT_BEACON_PORT = 9986;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const ROSTER_FILE = path.resolve(DATA_DIR, 'fleet_roster_v3.json');
const SECURITY_FILE = path.resolve(DATA_DIR, 'fleet_security_v3.json');
const QUEUE_FILE = path.resolve(DATA_DIR, 'fleet_pending_queue_v3.json');
const OPERATORS_FILE = path.resolve(DATA_DIR, 'fleet_operators_v3.json');
const AUDIT_FILE = path.resolve(DATA_DIR, 'fleet_audit_v3.jsonl');

const securityManager = createRuntimeSecurityManager(DATA_DIR, SECURITY_FILE);
const operatorAuth = createOperatorAuthManager(DATA_DIR, OPERATORS_FILE, () =>
  securityManager.isMasterKeyRequired()
);
const auditLogger = createFleetAuditLogger(DATA_DIR, AUDIT_FILE);
const getRuntimeSiteSecret = () => securityManager.getRuntimeSiteSecret();

function updateRuntimeSiteSecret(nextSecret: string): void {
  securityManager.updateRuntimeSiteSecret(nextSecret, () => {
    for (const [ip, sess] of activeSessions.entries()) {
      try { sess.socket.destroy(); } catch {}
      activeSessions.delete(ip);
      const host = fleetRoster.get(ip);
      if (host) {
        host.sessionConnected = false;
        host.lastAck = 'Secret Rotated';
      }
    }
    broadcastWsEvent({ event: 'fleet_update' });
  });
}

// ServerFleetHost, OutgoingPairingSession & ActiveTcpSession types live in ./server/lanListeners.ts.
// RemoteScheduleRule & PendingCommandEntry types live in ./server/fleetStoreHelpers.ts.

// ---------------------------------------------------------------------------
// Commercial Protocol v3.0 Crypto & Anti-Replay Engine (Shared SSOT)
// Reuses src/utils/protocolV3.ts for byte-for-byte parity with Web & C++20.
// ---------------------------------------------------------------------------
const sharedReplayGuard = new ReplayGuardV3(60, 120, 8192);
const serverReplayGuard = {
  verifyAndUnseal(
    raw: string,
    siteSecret: string
  ): { ok: boolean; error?: string; env?: EnvelopeV3; plaintext?: string } {
    let env: EnvelopeV3;
    try {
      env = JSON.parse(raw) as EnvelopeV3;
    } catch {
      return { ok: false, error: 'Malformed JSON envelope' };
    }
    const res = sharedReplayGuard.verifyAndUnseal(env, siteSecret);
    if (!res.ok) {
      return { ok: false, error: res.errorMessage };
    }
    return { ok: true, env, plaintext: res.plaintextJson };
  },
};

// ---------------------------------------------------------------------------
// ECDH P-256 (prime256v1) + 4-Digit SAS Pairing Crypto (Matches C++ CryptoV3)
// ---------------------------------------------------------------------------
// ECDH P-256 + 4-digit SAS pairing crypto helpers live in ./server/pairingCrypto.ts.

// ---------------------------------------------------------------------------
// Validation, Interface Detection, Persistence, ARP/DNS & Socket Transport
// ---------------------------------------------------------------------------
// Validation, SSRF allowlist, MAC normalization, sanitization, port parsing & WOL live in ./server/networkUtils.ts.
// Interface detection, ARP/DNS lookup, pool runner, and raw/v3.0 TCP/UDP transport live in ./server/lanTransport.ts.
const sendTcpCommandV3 = (
  ip: string,
  port: number,
  plaintextObj: Record<string, unknown>,
  siteSecret: string,
  timeoutMs = 2200
) => sendTcpCommandV3Raw(ip, port, plaintextObj, siteSecret, serverReplayGuard, serverHwid(), timeoutMs);

// ---------------------------------------------------------------------------
// Fleet Roster, Pending Offline Queue, Pairing & Persistent Session Hub
// ---------------------------------------------------------------------------
const fleetRoster = new Map<string, ServerFleetHost>();
const pendingQueue: PendingCommandEntry[] = [];
const pairingSessions = new Map<string, OutgoingPairingSession>();
const cachedRulesByIp = new Map<string, RemoteScheduleRule[]>();
const activeSessions = new Map<string, ActiveTcpSession>();

// RFC 6455 native WebSocket subscriber set (/ws/fleet)
const wsSubscribers = new Set<net.Socket>();

// RFC 6455 WebSocket text frame encoder/sender lives in ./server/wsFrame.ts.

function broadcastWsEvent(payload: Record<string, unknown>): void {
  if (wsSubscribers.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const sock of Array.from(wsSubscribers)) {
    if (!sendWsTextFrame(sock, serialized)) {
      wsSubscribers.delete(sock);
      try { sock.destroy(); } catch {}
    }
  }
}

function assertSafeDataPath(targetFile: string) {
  assertSafeDataPathInDir(DATA_DIR, targetFile);
}

function refreshQueuedCounts() {
  const { dirty, queuedByIp } = expirePendingQueueEntries(pendingQueue);
  for (const [ip, h] of fleetRoster.entries()) {
    h.queuedCount = queuedByIp.get(ip) || 0;
  }
  if (dirty) savePendingQueueToDisk();
}

function saveRosterToDisk() {
  try {
    assertSafeDataPath(ROSTER_FILE);
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    refreshQueuedCounts();
    const list = Array.from(fleetRoster.values());
    fs.writeFileSync(ROSTER_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.error('[Fleet] Failed saving roster:', err);
  }
}

function savePendingQueueToDisk() {
  try {
    assertSafeDataPath(QUEUE_FILE);
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(pendingQueue, null, 2), 'utf8');
  } catch (err) {
    console.error('[Fleet] Failed saving pending queue:', err);
  }
}

function loadPendingQueueFromDisk() {
  try {
    assertSafeDataPath(QUEUE_FILE);
    if (!fs.existsSync(QUEUE_FILE)) return;
    const raw = fs.readFileSync(QUEUE_FILE, 'utf8');
    const arr = JSON.parse(raw);
    for (const entry of parsePendingQueueEntries(arr, DEFAULT_TCP_PORT)) {
      pendingQueue.push(entry);
    }
  } catch {
    // Ignore corrupt queue file
  }
}

function enqueuePendingCommand(
  targetIp: string,
  targetPort: number,
  targetHwid: string,
  kind: string,
  cmd: string,
  summaryLabel: string,
  payloadObj: Record<string, unknown>,
  ttlSec?: number
): PendingCommandEntry {
  const entry = createPendingQueueEntry(
    targetIp,
    targetPort,
    targetHwid,
    kind,
    cmd,
    summaryLabel,
    payloadObj,
    ttlSec
  );
  if (pendingQueue.length >= MAX_PENDING_QUEUE_ENTRIES) {
    pendingQueue.shift();
  }
  pendingQueue.push(entry);
  refreshQueuedCounts();
  savePendingQueueToDisk();
  broadcastWsEvent({ event: 'pending_queue_update', items: pendingQueue });
  return entry;
}

function sendSessionFrame(ip: string, payloadObj: Record<string, unknown>): boolean {
  let sess = activeSessions.get(ip);
  if (!sess || sess.socket.destroyed || !sess.socket.writable) {
    const targetHwid = fleetRoster.get(ip)?.hwid;
    sess = undefined;
    for (const cand of activeSessions.values()) {
      if (cand.socket.destroyed || !cand.socket.writable) continue;
      if (cand.reportedIp === ip || (targetHwid && cand.peerHwid === targetHwid) || cand.peerHwid === ip) {
        sess = cand;
        break;
      }
    }
  }
  if (!sess || sess.socket.destroyed || !sess.socket.writable) return false;
  try {
    const env = buildEnvelopeV3(JSON.stringify(payloadObj), getRuntimeSiteSecret().secret, serverHwid(), ip);
    sess.socket.write(`${JSON.stringify(env)}\n`);
    return true;
  } catch {
    return false;
  }
}

const flushingHosts = new Set<string>();
async function flushPendingQueueForHost(ip: string, hwid = '') {
  if (flushingHosts.has(ip)) return;
  flushingHosts.add(ip);
  try {
    const now = Math.floor(Date.now() / 1000);
    let dirty = false;
    const secret = getRuntimeSiteSecret().secret;
    for (const q of pendingQueue) {
      if (q.status !== 'queued') continue;
      if (q.expiresUtc > 0 && now > q.expiresUtc) {
        q.status = 'expired';
        dirty = true;
        continue;
      }
      const matches = q.targetIp === ip || (hwid && q.targetHwid && q.targetHwid === hwid);
      if (!matches) continue;

      if (ip && q.targetIp !== ip) {
        q.targetIp = ip;
      }
      q.attempts += 1;
      dirty = true;
      if (sendSessionFrame(ip, q.payloadObj)) {
        q.status = 'delivered';
        q.lastError = undefined;
      } else {
        const res = await sendTcpCommandV3(ip, q.targetPort || DEFAULT_TCP_PORT, q.payloadObj, secret, 1800);
        if (res.ok) {
          q.status = 'delivered';
          q.lastError = undefined;
        } else {
          q.lastError = res.message;
        }
      }
      const hostRec = fleetRoster.get(ip) || fleetRoster.get(q.targetIp);
      if (hostRec) {
        if (q.status === 'delivered') {
          hostRec.status = 'online';
          hostRec.lastAck = `Queued Sent (${q.summaryLabel})`;
          hostRec.lastError = undefined;
          hostRec.lastSeenUtc = now;
        } else if (q.lastError) {
          hostRec.lastError = q.lastError;
        }
      }
    }
    if (dirty) {
      refreshQueuedCounts();
      savePendingQueueToDisk();
      saveRosterToDisk();
      broadcastWsEvent({ event: 'pending_queue_update', items: pendingQueue });
      broadcastWsEvent({ event: 'fleet_update' });
    }
  } finally {
    flushingHosts.delete(ip);
  }
}

function loadRosterFromDisk() {
  try {
    assertSafeDataPath(ROSTER_FILE);
    if (!fs.existsSync(ROSTER_FILE)) return;
    const raw = fs.readFileSync(ROSTER_FILE, 'utf8');
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (item && isAllowedLanIpv4(item.ip)) {
        const cleanIp = item.ip.trim();
        const rawTags = Array.isArray(item.tags)
          ? item.tags
          : typeof item.tags === 'string'
          ? item.tags.split(/[;,|]+/)
          : [];
        const tagSeen = new Set<string>();
        const tags: string[] = [];
        for (const t of rawTags) {
          if (typeof t !== 'string') continue;
          const cleanTag = sanitizeText(t, 20, '').toLowerCase();
          if (!cleanTag || tagSeen.has(cleanTag)) continue;
          tagSeen.add(cleanTag);
          tags.push(cleanTag);
          if (tags.length >= 8) break;
        }
        fleetRoster.set(cleanIp, {
          ip: cleanIp,
          port: parsePort(item.port, DEFAULT_TCP_PORT),
          seatNo: sanitizeText(item.seatNo, 24, String(fleetRoster.size + 1).padStart(2, '0')),
          hostname: choosePreferredHostname(undefined, item.hostname, cleanIp),
          mac: normalizeMac(item.mac),
          group: sanitizeText(item.group, 48, 'Default'),
          tags,
          row: Number.isInteger(item.row) && item.row > 0 ? item.row : 1,
          col: Number.isInteger(item.col) && item.col > 0 ? item.col : 1,
          memo: sanitizeText(item.memo, 120, ''),
          isSelf: Boolean(item.isSelf),
          hwid: sanitizeText(item.hwid, 32, ''),
          tier: sanitizeText(item.tier, 24, 'TRIAL'),
          status: item.status === 'online' || item.status === 'failed' ? item.status : 'offline',
          latencyMs: typeof item.latencyMs === 'number' ? item.latencyMs : undefined,
          rulesCount: typeof item.rulesCount === 'number' ? item.rulesCount : 0,
          timerRunning: Boolean(item.timerRunning),
          timerPaused: Boolean(item.timerPaused),
          remainingSeconds: typeof item.remainingSeconds === 'number' ? item.remainingSeconds : 0,
          activeMode: sanitizeText(item.activeMode, 24, ''),
          paired: Boolean(item.paired),
          samePcLinked: Boolean(item.samePcLinked),
          sessionConnected: false,
          queuedCount: 0,
          lastAck: sanitizeText(item.lastAck, 120, 'Saved'),
          lastError: sanitizeText(item.lastError, 160, ''),
          lastSeenUtc: typeof item.lastSeenUtc === 'number' ? item.lastSeenUtc : undefined,
        });
      }
    }
    const dedupRemoved = deduplicateRosterByHwid(fleetRoster, cachedRulesByIp, pendingQueue, activeSessions);
    if (dedupRemoved > 0) {
      saveRosterToDisk();
    }
  } catch {
    // Ignore malformed saved file cleanly
  }
}

// normalizeRemoteRulesArray lives in ./server/fleetStoreHelpers.ts.
// Pairing TCP listener, persistent session TCP listener & UDP beacon receiver live in ./server/lanListeners.ts.
const lanListeners = createLanListeners({
  defaultTcpPort: DEFAULT_TCP_PORT,
  defaultSessionPort: DEFAULT_SESSION_PORT,
  defaultPairingPort: DEFAULT_PAIRING_PORT,
  defaultBeaconPort: DEFAULT_BEACON_PORT,
  fleetRoster,
  pendingQueue,
  pairingSessions,
  cachedRulesByIp,
  activeSessions,
  replayGuard: serverReplayGuard,
  getSiteSecret: () => getRuntimeSiteSecret().secret,
  saveRosterToDisk,
  broadcastWsEvent,
  flushPendingQueueForHost,
});

loadRosterFromDisk();
loadPendingQueueFromDisk();
refreshQueuedCounts();
lanListeners.startAll();

setInterval(() => {
  const now = Math.floor(Date.now() / 1000);
  let changed = false;
  for (const host of fleetRoster.values()) {
    if (!host.sessionConnected && host.status === 'online' && host.lastSeenUtc && now - host.lastSeenUtc > 25) {
      host.status = 'offline';
      host.latencyMs = undefined;
      host.lastAck = 'Heartbeat Timeout';
      changed = true;
    }
  }
  if (changed) {
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
  }
}, 5000).unref();

// ---------------------------------------------------------------------------
// Fleet Control Tower REST API & Commercial Licensing Router
// ---------------------------------------------------------------------------
app.use(
  createFleetRouter({
    defaultTcpPort: DEFAULT_TCP_PORT,
    defaultBeaconPort: DEFAULT_BEACON_PORT,
    fleetRoster,
    pendingQueue,
    pairingSessions,
    cachedRulesByIp,
    activeSessions,
    securityManager,
    operatorAuth,
    auditLogger,
    updateRuntimeSiteSecret,
    lanListeners,
    refreshQueuedCounts,
    saveRosterToDisk,
    savePendingQueueToDisk,
    enqueuePendingCommand,
    sendSessionFrame,
    sendTcpCommandV3,
    broadcastWsEvent,
    flushPendingQueueForHost,
  })
);

// ---------------------------------------------------------------------------
// Local PC Telemetry Endpoint
// ---------------------------------------------------------------------------
const collectSystemStatus = createSystemStatusCollector();

app.get('/api/system-status', async (_req, res) => {
  const nic = detectLocalInterface();
  const hasLanNic = Boolean(nic.ip && nic.ip !== '127.0.0.1');
  res.json(await collectSystemStatus(hasLanNic));
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachFleetWsUpgrade(httpServer, wsSubscribers);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
