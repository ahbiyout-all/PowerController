import express from 'express';
import http from 'http';
import path from 'path';
import os from 'os';
import fs from 'fs';
import net from 'net';
import dgram from 'dgram';
import crypto from 'crypto';
import dns from 'dns/promises';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { createServer as createViteServer } from 'vite';

const execFileAsync = promisify(execFile);

const app = express();
app.use(express.json({ limit: '256kb' }));

// AI Studio cloud proxy requires port 3000; local runs can override via CUSTOM_PORT.
const PORT = process.env.CUSTOM_PORT ? parseInt(process.env.CUSTOM_PORT, 10) : 3000;
const DEFAULT_TCP_PORT = 9988;
const DEFAULT_SESSION_PORT = 9989;
const DEFAULT_PAIRING_PORT = 9990;
const DEFAULT_BEACON_PORT = 9986;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const ROSTER_FILE = path.resolve(DATA_DIR, 'fleet_roster_v3.json');
const SECURITY_FILE = path.resolve(DATA_DIR, 'fleet_security_v3.json');
const QUEUE_FILE = path.resolve(DATA_DIR, 'fleet_pending_queue_v3.json');

interface RuntimeSecurityStore {
  siteSecret: string;
  signingSecret: string;
  receiverEnabled?: boolean;
}

let cachedSecurityStore: RuntimeSecurityStore | null = null;
let samePcAnchorActive = false;

function getSharedSuiteAnchorPath(): string {
  const overrideDir = (process.env.POWERCONTROLLER_SUITE_DATA_DIR || '').trim();
  if (overrideDir) {
    return path.resolve(overrideDir, 'shared_local_secret.dat');
  }
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'PowerControllerSuite', 'shared_local_secret.dat');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'PowerControllerSuite', 'shared_local_secret.dat');
}

function readSharedSuiteAnchor(): string {
  try {
    const p = getSharedSuiteAnchorPath();
    if (fs.existsSync(p)) {
      const val = fs.readFileSync(p, 'utf8').trim();
      if (val.length >= 8) return val;
    }
  } catch {
    // Ignore read error cleanly
  }
  return '';
}

function writeSharedSuiteAnchor(secret: string): boolean {
  try {
    if (!secret || secret.length < 8) return false;
    const p = getSharedSuiteAnchorPath();
    const dir = path.dirname(p);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(p, `${secret}\n`, { encoding: 'utf8', mode: 0o600 });
    samePcAnchorActive = true;
    return true;
  } catch {
    return false;
  }
}

function loadOrInitSecurityStore(): RuntimeSecurityStore {
  if (cachedSecurityStore) return cachedSecurityStore;
  let storedSite = '';
  let storedSigning = '';
  let storedReceiverEnabled: boolean | undefined;
  try {
    if (fs.existsSync(SECURITY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SECURITY_FILE, 'utf8')) as Partial<RuntimeSecurityStore>;
      if (typeof parsed.siteSecret === 'string') storedSite = parsed.siteSecret.trim();
      if (typeof parsed.signingSecret === 'string') storedSigning = parsed.signingSecret.trim();
      if (typeof parsed.receiverEnabled === 'boolean') storedReceiverEnabled = parsed.receiverEnabled;
    }
  } catch {
    // Regenerate on corrupt store
  }

  // Same-PC anchor adoption when env secret isn't forcing a custom key
  const envSec = (process.env.POWERCONTROLLER_SITE_SECRET || '').trim();
  const anchor = envSec ? '' : readSharedSuiteAnchor();
  let dirty = false;
  if (anchor && anchor.length >= 8) {
    if (storedSite !== anchor) {
      storedSite = anchor;
      dirty = true;
    }
    samePcAnchorActive = true;
  } else if (!storedSite) {
    storedSite = crypto.randomBytes(24).toString('hex');
    dirty = true;
  }
  if (!storedSigning) {
    storedSigning = crypto.randomBytes(32).toString('hex');
    dirty = true;
  }
  if (!anchor && !envSec && storedSite.length >= 8) {
    writeSharedSuiteAnchor(storedSite);
  }
  const nextStore: RuntimeSecurityStore = {
    siteSecret: storedSite,
    signingSecret: storedSigning,
    ...(storedReceiverEnabled !== undefined ? { receiverEnabled: storedReceiverEnabled } : {}),
  };
  if (dirty) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(SECURITY_FILE, JSON.stringify(nextStore, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // Non-fatal in read-only environments; keep in memory
    }
  }
  cachedSecurityStore = nextStore;
  return cachedSecurityStore;
}

function getRuntimeSiteSecret(): { secret: string; source: 'env' | 'runtime' } {
  const envSec = (process.env.POWERCONTROLLER_SITE_SECRET || '').trim();
  if (envSec) return { secret: envSec, source: 'env' };
  return { secret: loadOrInitSecurityStore().siteSecret, source: 'runtime' };
}

function updateRuntimeSiteSecret(nextSecret: string): void {
  const store = loadOrInitSecurityStore();
  store.siteSecret = nextSecret;
  cachedSecurityStore = store;
  writeSharedSuiteAnchor(nextSecret);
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
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SECURITY_FILE, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Non-fatal
  }
}

function getReceiverEnabled(): boolean {
  const store = loadOrInitSecurityStore();
  return store.receiverEnabled !== false;
}

function setReceiverEnabled(enabled: boolean): void {
  const store = loadOrInitSecurityStore();
  store.receiverEnabled = enabled;
  cachedSecurityStore = store;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SECURITY_FILE, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Non-fatal
  }
}

function getCommercialSigningSecret(): string {
  const envSec = (process.env.POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET || '').trim();
  if (envSec) return envSec;
  return loadOrInitSecurityStore().signingSecret;
}

interface ServerFleetHost {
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

interface RemoteScheduleRule {
  id: string;
  ruleName: string;
  cmd: string;
  scheduleTime: string;
  daysCsv: string;
  enabled: boolean;
  forceClose: boolean;
}

interface PendingCommandEntry {
  queueId: string;
  targetIp: string;
  targetPort: number;
  targetHwid: string;
  kind: string;
  cmd: string;
  summaryLabel: string;
  payloadObj: Record<string, unknown>;
  createdUtc: number;
  expiresUtc: number;
  attempts: number;
  status: 'queued' | 'delivered' | 'expired';
  lastError?: string;
}

interface OutgoingPairingSession {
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

interface EnvelopeV3 {
  proto_ver: string;
  msg_id: string;
  timestamp: number;
  sender_hwid: string;
  target_ip: string;
  cipher_payload: string;
  hmac: string;
}

// ---------------------------------------------------------------------------
// Commercial Protocol v3.0 Crypto & Anti-Replay Engine (Node.js native crypto)
// Byte-for-byte compatible with C++20 pc_v3::CryptoV3 and src/utils/protocolV3.ts
// ---------------------------------------------------------------------------
function deriveKeystream(secret: string, salt: Buffer, length: number): Buffer {
  const secretBuf = Buffer.from(secret, 'utf8');
  const out = Buffer.allocUnsafe(length);
  let offset = 0;
  let counter = 1;
  while (offset < length) {
    const blockIn = Buffer.allocUnsafe(secretBuf.length + 16 + 4);
    secretBuf.copy(blockIn, 0);
    salt.copy(blockIn, secretBuf.length);
    blockIn.writeUInt32LE(counter >>> 0, secretBuf.length + 16);
    const digest = crypto.createHash('sha256').update(blockIn).digest();
    const chunk = Math.min(digest.length, length - offset);
    digest.copy(out, offset, 0, chunk);
    offset += chunk;
    counter += 1;
  }
  return out;
}

function sealPayloadV3(plaintext: string, siteSecret: string): string {
  const ptBuf = Buffer.from(plaintext, 'utf8');
  const salt = crypto.randomBytes(16);
  const tag = crypto.createHmac('sha256', Buffer.from(siteSecret, 'utf8')).update(ptBuf).digest();
  const ks = deriveKeystream(siteSecret, salt, ptBuf.length);
  const envelope = Buffer.allocUnsafe(16 + 32 + ptBuf.length);
  salt.copy(envelope, 0);
  tag.copy(envelope, 16);
  for (let i = 0; i < ptBuf.length; i++) {
    envelope[48 + i] = ptBuf[i] ^ ks[i];
  }
  return envelope.toString('base64');
}

function unsealPayloadV3(sealedB64: string, siteSecret: string): string | null {
  try {
    const raw = Buffer.from(sealedB64, 'base64');
    if (raw.length < 48) return null;
    const salt = raw.subarray(0, 16);
    const expectedTag = raw.subarray(16, 48);
    const ct = raw.subarray(48);
    const ks = deriveKeystream(siteSecret, salt, ct.length);
    const pt = Buffer.allocUnsafe(ct.length);
    for (let i = 0; i < ct.length; i++) {
      pt[i] = ct[i] ^ ks[i];
    }
    const actualTag = crypto.createHmac('sha256', Buffer.from(siteSecret, 'utf8')).update(pt).digest();
    if (!crypto.timingSafeEqual(expectedTag, actualTag)) return null;
    return pt.toString('utf8');
  } catch {
    return null;
  }
}

function jsonEscape(str: string): string {
  return JSON.stringify(str).slice(1, -1);
}

function canonicalSigningStringV3(env: Omit<EnvelopeV3, 'hmac'> | EnvelopeV3): string {
  return `{"cipher_payload": "${jsonEscape(env.cipher_payload)}", "msg_id": "${jsonEscape(env.msg_id)}", "proto_ver": "${jsonEscape(env.proto_ver)}", "sender_hwid": "${jsonEscape(env.sender_hwid)}", "target_ip": "${jsonEscape(env.target_ip)}", "timestamp": ${env.timestamp}}`;
}

function buildEnvelopeV3(plaintextJson: string, siteSecret: string, senderHwid: string, targetIp: string): EnvelopeV3 {
  const base: Omit<EnvelopeV3, 'hmac'> = {
    proto_ver: '3.0',
    msg_id: crypto.randomBytes(16).toString('hex'),
    timestamp: Math.floor(Date.now() / 1000),
    sender_hwid: senderHwid,
    target_ip: targetIp,
    cipher_payload: sealPayloadV3(plaintextJson, siteSecret),
  };
  const hmac = crypto
    .createHmac('sha256', Buffer.from(siteSecret, 'utf8'))
    .update(canonicalSigningStringV3(base), 'utf8')
    .digest('hex');
  return { ...base, hmac };
}

class ServerReplayGuard {
  private seen = new Map<string, number>();
  private readonly maxSkewSec = 60;
  private readonly ttlSec = 120;
  private readonly maxEntries = 8192;

  verifyAndUnseal(raw: string, siteSecret: string): { ok: boolean; error?: string; env?: EnvelopeV3; plaintext?: string } {
    let env: EnvelopeV3;
    try {
      env = JSON.parse(raw) as EnvelopeV3;
    } catch {
      return { ok: false, error: 'Malformed JSON envelope' };
    }
    if (!env || env.proto_ver !== '3.0') {
      return { ok: false, error: 'Rejected: Protocol v3.0 required' };
    }
    if (typeof env.hmac !== 'string' || !/^[0-9a-fA-F]{64}$/.test(env.hmac)) {
      return { ok: false, error: 'Rejected: Invalid or missing HMAC-SHA256' };
    }
    const expected = crypto
      .createHmac('sha256', Buffer.from(siteSecret, 'utf8'))
      .update(canonicalSigningStringV3(env), 'utf8')
      .digest();
    const provided = Buffer.from(env.hmac, 'hex');
    if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
      return { ok: false, error: 'Rejected: HMAC-SHA256 mismatch' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof env.timestamp !== 'number' || Math.abs(now - env.timestamp) > this.maxSkewSec) {
      return { ok: false, error: 'Rejected: Timestamp outside +/-60s window' };
    }
    if (typeof env.msg_id !== 'string' || env.msg_id.length < 16) {
      return { ok: false, error: 'Rejected: Invalid nonce' };
    }
    for (const [k, ts] of this.seen.entries()) {
      if (now - ts > this.ttlSec || this.seen.size > this.maxEntries) {
        this.seen.delete(k);
      } else {
        break;
      }
    }
    if (this.seen.has(env.msg_id)) {
      return { ok: false, error: 'Rejected: Replay attack detected' };
    }
    this.seen.set(env.msg_id, now);
    const plaintext = unsealPayloadV3(env.cipher_payload, siteSecret);
    if (plaintext === null) {
      return { ok: false, error: 'Rejected: Payload decryption failed' };
    }
    return { ok: true, env, plaintext };
  }
}

const serverReplayGuard = new ServerReplayGuard();

// ---------------------------------------------------------------------------
// ECDH P-256 (prime256v1) + 4-Digit SAS Pairing Crypto (Matches C++ CryptoV3)
// ---------------------------------------------------------------------------
function generateEcdhP256(): { ecdh: crypto.ECDH; publicKeyHex: string } {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const publicKeyHex = ecdh.getPublicKey('hex', 'uncompressed').toLowerCase();
  return { ecdh, publicKeyHex };
}

function computeEcdhP256SharedSecretHex(ecdh: crypto.ECDH, peerPubHex: string): string | null {
  try {
    const clean = peerPubHex.trim().toLowerCase();
    if (clean.length !== 130 || !clean.startsWith('04') || !/^[0-9a-f]{130}$/.test(clean)) {
      return null;
    }
    const secret = ecdh.computeSecret(Buffer.from(clean, 'hex'));
    if (secret.length !== 32) return null;
    return secret.toString('hex').padStart(64, '0').toLowerCase();
  } catch {
    return null;
  }
}

function computePairingSasCode(pubA: string, pubB: string, schedHwid: string, clientHwid: string): string {
  const a = pubA.trim().toLowerCase();
  const b = pubB.trim().toLowerCase();
  const [first, second] = a <= b ? [a, b] : [b, a];
  const material = `PC_V3_SAS:${first}:${second}:${schedHwid.trim().toLowerCase()}:${clientHwid.trim().toLowerCase()}`;
  const digest = crypto.createHash('sha256').update(material, 'utf8').digest();
  const num = ((digest[0] << 8) | digest[1]) % 10000;
  return String(num).padStart(4, '0');
}

function derivePairingWrapKey(sharedXHex: string, schedHwid: string, clientHwid: string): string {
  const material = `PC_V3_PAIR_WRAP:${sharedXHex.trim().toLowerCase()}:${schedHwid.trim().toLowerCase()}:${clientHwid.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(material, 'utf8').digest('hex').toLowerCase();
}

// ---------------------------------------------------------------------------
// Validation, Interface Detection, Persistence, ARP/DNS & Socket Transport
// ---------------------------------------------------------------------------
function isValidIpv4(ip: unknown): ip is string {
  if (typeof ip !== 'string') return false;
  const trimmed = ip.trim();
  if (!net.isIPv4(trimmed)) return false;
  const parts = trimmed.split('.');
  return parts.length === 4 && parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

/**
 * SSRF Allowlist: permits only RFC1918 LAN, CGNAT (100.64/10), and loopback (127/8).
 * Blocks link-local cloud metadata (169.254.0.0/16), 0.0.0.0/8, multicast, and public WAN IPs.
 */
function isAllowedLanIpv4(ip: unknown): ip is string {
  if (!isValidIpv4(ip)) return false;
  const [a, b] = ip.trim().split('.').map(Number);
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  return false;
}

function ipToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function intToIp(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

function expandIpv4Range(startIp: string, endIp: string, maxHosts = 254): string[] {
  if (!isAllowedLanIpv4(startIp) || !isAllowedLanIpv4(endIp)) return [];
  const s = ipToInt(startIp);
  const e = ipToInt(endIp);
  if (e < s) return [];
  const count = Math.min(maxHosts, e - s + 1);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const candidate = intToIp((s + i) >>> 0);
    if (isAllowedLanIpv4(candidate)) {
      out.push(candidate);
    }
  }
  return out;
}

function normalizeMac(mac: unknown): string {
  if (typeof mac !== 'string') return '';
  const hex = mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) return '';
  return hex.match(/.{2}/g)!.join(':');
}

function sanitizeText(val: unknown, maxLen = 64, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const clean = val.replace(/[\x00-\x1f\x7f]/g, '').trim();
  return clean ? clean.slice(0, maxLen) : fallback;
}

function parsePort(val: unknown, fallback = DEFAULT_TCP_PORT): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return fallback;
  return n;
}

function detectLocalInterface(): { ip: string; mac: string; hostname: string } {
  const hostname = os.hostname() || 'localhost';
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address && !info.address.startsWith('169.254.')) {
        return {
          ip: info.address,
          mac: normalizeMac(info.mac),
          hostname,
        };
      }
    }
  }
  return { ip: '127.0.0.1', mac: '', hostname };
}

function serverHwid(): string {
  const nic = detectLocalInterface();
  const digest = crypto.createHash('sha256').update(`${os.hostname()}|${nic.mac || nic.ip}`).digest('hex').toUpperCase();
  return `PC30-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`;
}

async function lookupArpTable(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (process.platform === 'linux' && fs.existsSync('/proc/net/arp')) {
    try {
      const content = fs.readFileSync('/proc/net/arp', 'utf8');
      for (const line of content.split(/\r?\n/).slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 4 && isValidIpv4(cols[0])) {
          const mac = normalizeMac(cols[3]);
          if (mac && mac !== '00:00:00:00:00:00') {
            map.set(cols[0], mac);
          }
        }
      }
      return map;
    } catch {
      return map;
    }
  }
  try {
    const { stdout } = await execFileAsync('arp', ['-a'], { timeout: 1500 });
    for (const line of stdout.split(/\r?\n/)) {
      const ipMatch = line.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
      const macMatch = line.match(/\b([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})\b/);
      if (ipMatch && macMatch && isValidIpv4(ipMatch[1])) {
        const mac = normalizeMac(macMatch[1]);
        if (mac && mac !== '00:00:00:00:00:00') {
          map.set(ipMatch[1], mac);
        }
      }
    }
  } catch {
    // ARP unavailable in restricted environments
  }
  return map;
}

async function resolveHostnameSafe(ip: string): Promise<string> {
  if (!isValidIpv4(ip)) return '';
  try {
    const res = await Promise.race([
      dns.reverse(ip),
      new Promise<string[]>((_, rej) => setTimeout(() => rej(new Error('dns timeout')), 300)),
    ]);
    return Array.isArray(res) && res[0] ? res[0] : '';
  } catch {
    return '';
  }
}

function probeTcpPort(ip: string, port: number, timeoutMs = 400): Promise<{ reachable: boolean; latencyMs: number; error?: string }> {
  return new Promise(resolve => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;
    const finish = (reachable: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ reachable, latencyMs: Math.max(1, Date.now() - start), error });
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, `TCP ${port} timeout`));
    socket.once('error', err => finish(false, err.message || `TCP ${port} unreachable`));
    socket.connect(port, ip);
  });
}

function sendTcpCommandV3(
  ip: string,
  port: number,
  plaintextObj: Record<string, unknown>,
  siteSecret: string,
  timeoutMs = 2200
): Promise<{ ok: boolean; latencyMs: number; message: string; ackJson?: Record<string, unknown> }> {
  return new Promise(resolve => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;
    let recvBuf = '';

    const finish = (ok: boolean, message: string, ackJson?: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, latencyMs: Math.max(1, Date.now() - start), message, ackJson });
    };

    socket.setTimeout(timeoutMs);
    socket.once('timeout', () => finish(false, `TCP ${port} timeout / unreachable`));
    socket.once('error', err => {
      const code = (err as NodeJS.ErrnoException).code;
      finish(false, code === 'ECONNREFUSED' ? `TCP ${port} connection refused (Agent offline)` : err.message || 'TCP socket error');
    });

    socket.once('connect', () => {
      const env = buildEnvelopeV3(JSON.stringify(plaintextObj), siteSecret, serverHwid(), ip);
      socket.write(`${JSON.stringify(env)}\n`);
    });

    socket.on('data', chunk => {
      recvBuf += chunk.toString('utf8');
      if (recvBuf.length > 65536) {
        finish(false, 'ACK response too large');
        return;
      }
      const nlIdx = recvBuf.indexOf('\n');
      if (nlIdx !== -1) {
        const line = recvBuf.slice(0, nlIdx).trim();
        const verified = serverReplayGuard.verifyAndUnseal(line, siteSecret);
        if (!verified.ok || !verified.plaintext) {
          finish(false, verified.error || 'ACK verification failed');
          return;
        }
        try {
          const parsed = JSON.parse(verified.plaintext) as Record<string, unknown>;
          const ackOk = typeof parsed.ok === 'boolean' ? parsed.ok : true;
          const ackMsg = typeof parsed.message === 'string' ? parsed.message : 'Verified v3.0 ACK';
          finish(ackOk, ackMsg, parsed);
        } catch {
          finish(false, 'Invalid plaintext ACK JSON');
        }
      }
    });

    socket.once('close', () => {
      if (!settled) {
        if (recvBuf.trim()) {
          const verified = serverReplayGuard.verifyAndUnseal(recvBuf.trim(), siteSecret);
          if (verified.ok && verified.plaintext) {
            try {
              const parsed = JSON.parse(verified.plaintext) as Record<string, unknown>;
              const ackOk = typeof parsed.ok === 'boolean' ? parsed.ok : true;
              const ackMsg = typeof parsed.message === 'string' ? parsed.message : 'Verified v3.0 ACK';
              finish(ackOk, ackMsg, parsed);
              return;
            } catch {
              // Fall through to error
            }
          }
          finish(false, verified.error || 'Malformed v3.0 ACK');
        } else {
          finish(false, `TCP ${port} closed without ACK`);
        }
      }
    });

    socket.connect(port, ip);
  });
}

function enumerateSubnetBroadcasts(): { ip: string; netmask: string; broadcastIp: string }[] {
  const out: { ip: string; netmask: string; broadcastIp: string }[] = [];
  const seen = new Set<string>();
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal || !info.address || info.address.startsWith('169.254.')) continue;
      const mask = info.netmask && isValidIpv4(info.netmask) ? info.netmask : '255.255.255.0';
      const ipInt = ipToInt(info.address);
      const maskInt = ipToInt(mask);
      const bcastInt = (ipInt | (~maskInt >>> 0)) >>> 0;
      const bcast = intToIp(bcastInt);
      if (!seen.has(bcast)) {
        seen.add(bcast);
        out.push({ ip: info.address, netmask: mask, broadcastIp: bcast });
      }
    }
  }
  if (!seen.has('255.255.255.255')) {
    out.push({ ip: '0.0.0.0', netmask: '0.0.0.0', broadcastIp: '255.255.255.255' });
  }
  return out;
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= items.length) break;
        results[idx] = await worker(items[idx], idx);
      }
    })
  );
  return results;
}

function sendWolUdpPacket(mac: string, broadcastIp: string, port = 9): Promise<{ ok: boolean; error?: string }> {
  return new Promise(resolve => {
    const clean = normalizeMac(mac);
    if (!clean) {
      resolve({ ok: false, error: 'Invalid MAC address' });
      return;
    }
    if (!isValidIpv4(broadcastIp)) {
      resolve({ ok: false, error: 'Invalid broadcast IPv4' });
      return;
    }
    const macBytes = Buffer.from(clean.replace(/:/g, ''), 'hex');
    const packet = Buffer.allocUnsafe(102);
    packet.fill(0xff, 0, 6);
    for (let i = 0; i < 16; i++) {
      macBytes.copy(packet, 6 + i * 6);
    }
    const sock = dgram.createSocket('udp4');
    sock.once('error', err => {
      try { sock.close(); } catch {}
      resolve({ ok: false, error: err.message || 'WOL UDP error' });
    });
    sock.bind(0, () => {
      try { sock.setBroadcast(true); } catch {}
      sock.send(packet, port, broadcastIp, err => {
        try { sock.close(); } catch {}
        resolve(err ? { ok: false, error: err.message } : { ok: true });
      });
    });
  });
}

function sendUdpRaw(ip: string, port: number, payload: string): Promise<boolean> {
  return new Promise(resolve => {
    if (!isValidIpv4(ip)) {
      resolve(false);
      return;
    }
    const sock = dgram.createSocket('udp4');
    sock.once('error', () => {
      try { sock.close(); } catch {}
      resolve(false);
    });
    sock.bind(0, () => {
      try { sock.setBroadcast(true); } catch {}
      const buf = Buffer.from(payload, 'utf8');
      sock.send(buf, port, ip, err => {
        try { sock.close(); } catch {}
        resolve(!err);
      });
    });
  });
}

function sendRawTcpJson(
  ip: string,
  port: number,
  payloadObj: Record<string, unknown>,
  timeoutMs = 1800
): Promise<{ ok: boolean; latencyMs: number; message: string; ackJson?: Record<string, unknown> }> {
  return new Promise(resolve => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;
    let recvBuf = '';
    const finish = (ok: boolean, message: string, ackJson?: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, latencyMs: Math.max(1, Date.now() - start), message, ackJson });
    };
    socket.setTimeout(timeoutMs);
    socket.once('timeout', () => finish(false, `TCP ${port} timeout`));
    socket.once('error', err => finish(false, err.message || `TCP ${port} unreachable`));
    socket.once('connect', () => {
      socket.write(`${JSON.stringify(payloadObj)}\n`);
    });
    const tryParse = (rawLine: string) => {
      try {
        const parsed = JSON.parse(rawLine) as Record<string, unknown>;
        const ackOk = typeof parsed.ok === 'boolean' ? parsed.ok : true;
        const ackMsg = typeof parsed.message === 'string' ? parsed.message : 'OK';
        finish(ackOk, ackMsg, parsed);
      } catch {
        finish(false, 'Malformed JSON response');
      }
    };
    socket.on('data', chunk => {
      recvBuf += chunk.toString('utf8');
      if (recvBuf.length > 65536) {
        finish(false, 'Response too large');
        return;
      }
      const idx = recvBuf.indexOf('\n');
      if (idx !== -1) {
        tryParse(recvBuf.slice(0, idx).trim());
      }
    });
    socket.once('close', () => {
      if (!settled) {
        if (recvBuf.trim()) tryParse(recvBuf.trim());
        else finish(false, `TCP ${port} closed without response`);
      }
    });
    socket.connect(port, ip);
  });
}

// ---------------------------------------------------------------------------
// Fleet Roster, Pending Offline Queue, Pairing & Persistent Session Hub
// ---------------------------------------------------------------------------
const fleetRoster = new Map<string, ServerFleetHost>();
const pendingQueue: PendingCommandEntry[] = [];
const pairingSessions = new Map<string, OutgoingPairingSession>();
const cachedRulesByIp = new Map<string, RemoteScheduleRule[]>();
const activeSessions = new Map<string, { socket: net.Socket; peerIp: string; peerHwid: string; tcpPort: number; connectedAt: number }>();

let beaconListenerActive = false;
let activeSessionPort = DEFAULT_SESSION_PORT;
let activePairingPort = DEFAULT_PAIRING_PORT;

// RFC 6455 native WebSocket subscriber set (/ws/fleet)
const wsSubscribers = new Set<net.Socket>();

function sendWsTextFrame(socket: net.Socket, text: string): boolean {
  if (socket.destroyed || !socket.writable) return false;
  try {
    const payload = Buffer.from(text, 'utf8');
    let header: Buffer;
    if (payload.length < 126) {
      header = Buffer.allocUnsafe(2);
      header[0] = 0x81;
      header[1] = payload.length;
    } else if (payload.length < 65536) {
      header = Buffer.allocUnsafe(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.allocUnsafe(10);
      header[0] = 0x81;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    socket.write(Buffer.concat([header, payload]));
    return true;
  } catch {
    return false;
  }
}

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
  if (!targetFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe storage path');
  }
}

function refreshQueuedCounts() {
  const now = Math.floor(Date.now() / 1000);
  let dirty = false;
  const counts = new Map<string, number>();
  for (const q of pendingQueue) {
    if (q.status === 'queued' && q.expiresUtc > 0 && now > q.expiresUtc) {
      q.status = 'expired';
      dirty = true;
    }
    if (q.status === 'queued') {
      counts.set(q.targetIp, (counts.get(q.targetIp) || 0) + 1);
    }
  }
  for (const [ip, h] of fleetRoster.entries()) {
    h.queuedCount = counts.get(ip) || 0;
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
    if (!Array.isArray(arr)) return;
    const now = Math.floor(Date.now() / 1000);
    for (const item of arr) {
      if (!item || typeof item !== 'object' || !isAllowedLanIpv4(item.targetIp)) continue;
      const expiresUtc = typeof item.expiresUtc === 'number' ? item.expiresUtc : now + 1800;
      const rawStatus = item.status === 'delivered' || item.status === 'expired' ? item.status : 'queued';
      pendingQueue.push({
        queueId: sanitizeText(item.queueId, 48, `q-${crypto.randomBytes(4).toString('hex')}`),
        targetIp: item.targetIp,
        targetPort: parsePort(item.targetPort, DEFAULT_TCP_PORT),
        targetHwid: sanitizeText(item.targetHwid, 32, ''),
        kind: sanitizeText(item.kind, 24, 'power'),
        cmd: sanitizeText(item.cmd, 24, 'alarm'),
        summaryLabel: sanitizeText(item.summaryLabel, 96, 'Queued Command'),
        payloadObj: item.payloadObj && typeof item.payloadObj === 'object' ? item.payloadObj : { type: 'command', cmd: 'alarm' },
        createdUtc: typeof item.createdUtc === 'number' ? item.createdUtc : now,
        expiresUtc,
        attempts: typeof item.attempts === 'number' ? item.attempts : 0,
        status: rawStatus === 'queued' && now > expiresUtc ? 'expired' : rawStatus,
        lastError: sanitizeText(item.lastError, 160, ''),
      });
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
  const now = Math.floor(Date.now() / 1000);
  const effectiveTtl =
    typeof ttlSec === 'number' && ttlSec > 0
      ? ttlSec
      : kind === 'power' || kind === 'timer_control'
      ? 1800
      : 604800;
  const entry: PendingCommandEntry = {
    queueId: `q-${crypto.randomBytes(6).toString('hex')}`,
    targetIp,
    targetPort,
    targetHwid,
    kind,
    cmd,
    summaryLabel,
    payloadObj,
    createdUtc: now,
    expiresUtc: now + effectiveTtl,
    attempts: 0,
    status: 'queued',
  };
  if (pendingQueue.length >= 512) {
    pendingQueue.shift();
  }
  pendingQueue.push(entry);
  refreshQueuedCounts();
  savePendingQueueToDisk();
  broadcastWsEvent({ event: 'pending_queue_update', items: pendingQueue });
  return entry;
}

function sendSessionFrame(ip: string, payloadObj: Record<string, unknown>): boolean {
  const sess = activeSessions.get(ip);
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
      if (item && isValidIpv4(item.ip)) {
        fleetRoster.set(item.ip, {
          ip: item.ip,
          port: parsePort(item.port, DEFAULT_TCP_PORT),
          seatNo: sanitizeText(item.seatNo, 24, String(fleetRoster.size + 1).padStart(2, '0')),
          hostname: sanitizeText(item.hostname, 64, item.ip),
          mac: normalizeMac(item.mac),
          group: sanitizeText(item.group, 48, 'Default'),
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
  } catch {
    // Ignore malformed saved file cleanly
  }
}

function migrateHostByHwid(newIp: string, hwid: string): void {
  if (!hwid || !newIp || newIp === '127.0.0.1' || fleetRoster.has(newIp)) return;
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
      return;
    }
  }
}

function normalizeRemoteRulesArray(rawArr: unknown): RemoteScheduleRule[] {
  if (!Array.isArray(rawArr)) return [];
  const out: RemoteScheduleRule[] = [];
  for (const r of rawArr.slice(0, 64)) {
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    out.push({
      id: sanitizeText(obj.id, 48, `rule-${out.length + 1}`),
      ruleName: sanitizeText(obj.rule_name ?? obj.ruleName ?? obj.label, 64, 'Scheduled Rule'),
      cmd: sanitizeText(obj.cmd ?? obj.mode, 24, 'alarm'),
      scheduleTime: sanitizeText(obj.schedule_time ?? obj.scheduleTime ?? obj.time, 8, '18:00'),
      daysCsv: sanitizeText(obj.days_csv ?? obj.daysCsv, 32, '0,1,2,3,4,5,6'),
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      forceClose: typeof obj.force_close === 'boolean' ? obj.force_close : typeof obj.forceClose === 'boolean' ? obj.forceClose : true,
    });
  }
  return out;
}

function startPairingTcpListener() {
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
            const sess = pairingSessions.get(reqId);
            if (!sess) {
              respObj = { ok: false, message: 'Unknown pairing request ID' };
            } else if (!approved) {
              sess.status = 'declined';
              sess.message = 'Client declined pairing';
              broadcastWsEvent({ event: 'pairing_update', req_id: reqId, target_ip: sess.targetIp, status: 'declined' });
              respObj = { ok: true, status: 'declined' };
            } else {
              const sharedX = computeEcdhP256SharedSecretHex(sess.ecdh, clientPub);
              if (!sharedX) {
                respObj = { ok: false, message: 'ECDH shared secret derivation failed' };
              } else {
                const wrapKey = derivePairingWrapKey(sharedX, serverHwid(), clientHwid);
                const expectedProof = crypto.createHmac('sha256', Buffer.from(wrapKey, 'utf8')).update(`APPROVE:${reqId}`, 'utf8').digest('hex').toLowerCase();
                const match =
                  expectedProof.length === proofHmac.length &&
                  /^[0-9a-f]{64}$/.test(proofHmac) &&
                  crypto.timingSafeEqual(Buffer.from(expectedProof, 'utf8'), Buffer.from(proofHmac, 'utf8'));
                if (!match) {
                  respObj = { ok: false, message: 'Invalid pairing proof HMAC' };
                } else {
                  const sealedSecret = sealPayloadV3(getRuntimeSiteSecret().secret, wrapKey);
                  sess.status = 'completed';
                  sess.message = 'Paired securely via ECDH P-256';
                  sess.clientHwid = clientHwid;
                  const hostIp = sess.targetIp || peerIp;
                  const existing = fleetRoster.get(hostIp);
                  const nextIdx = fleetRoster.size + (existing ? 0 : 1);
                  fleetRoster.set(hostIp, {
                    ip: hostIp,
                    port: sess.targetPort || DEFAULT_TCP_PORT,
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
                  saveRosterToDisk();
                  broadcastWsEvent({ event: 'pairing_update', req_id: reqId, target_ip: hostIp, status: 'completed' });
                  broadcastWsEvent({ event: 'fleet_update' });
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

    srv.once('error', err => {
      const code = (err as NodeJS.ErrnoException).code;
      if (port === DEFAULT_PAIRING_PORT && (code === 'EADDRINUSE' || code === 'EACCES')) {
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
  tryListen(DEFAULT_PAIRING_PORT);
}

function startSessionServer() {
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
      let peerTcpPort = DEFAULT_TCP_PORT;

      const cleanup = () => {
        if (authed) {
          const cur = activeSessions.get(peerIp);
          if (cur && cur.socket === socket) {
            activeSessions.delete(peerIp);
          }
          let rec = fleetRoster.get(peerIp);
          if (!rec && peerHwid) {
            for (const candidate of fleetRoster.values()) {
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
          broadcastWsEvent({ event: 'fleet_update' });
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

          const secret = getRuntimeSiteSecret().secret;
          const vr = serverReplayGuard.verifyAndUnseal(line, secret);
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
              peerTcpPort = parsePort(parsed.tcp_port ?? parsed.port, DEFAULT_TCP_PORT);
              migrateHostByHwid(peerIp, peerHwid);
              activeSessions.set(peerIp, {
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
              migrateHostByHwid(peerIp, peerHwid);
              const rules = normalizeRemoteRulesArray(parsed.rules);
              cachedRulesByIp.set(peerIp, rules);
              const existing = fleetRoster.get(peerIp);
              if (existing) {
                existing.rulesCount = rules.length;
                existing.sessionConnected = true;
                existing.lastSeenUtc = Math.floor(Date.now() / 1000);
                saveRosterToDisk();
              }
              broadcastWsEvent({ event: 'device_rules', ip: peerIp, rules });
              broadcastWsEvent({ event: 'fleet_update' });
              continue;
            }

            migrateHostByHwid(peerIp, peerHwid);
            const existing = fleetRoster.get(peerIp);
            const isNew = !existing;
            const countAfter = fleetRoster.size + (isNew ? 1 : 0);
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
              rulesCount: typeof parsed.rules_count === 'number' ? parsed.rules_count : existing?.rulesCount || 0,
              timerRunning: typeof parsed.timer_running === 'boolean' ? parsed.timer_running : existing?.timerRunning || false,
              timerPaused: typeof parsed.timer_paused === 'boolean' ? parsed.timer_paused : existing?.timerPaused || false,
              remainingSeconds: typeof parsed.remaining_seconds === 'number' ? parsed.remaining_seconds : existing?.remainingSeconds || 0,
              activeMode: sanitizeText(parsed.active_mode, 24, existing?.activeMode || ''),
              paired: typeof parsed.paired === 'boolean' ? parsed.paired : existing?.paired || false,
              samePcLinked: typeof parsed.same_pc_linked === 'boolean' ? parsed.same_pc_linked : existing?.samePcLinked || false,
              sessionConnected: true,
              queuedCount: existing?.queuedCount || 0,
              lastAck: ftype === 'session_auth' ? 'Session Active' : 'Session Telemetry',
              lastError: undefined,
              lastSeenUtc: Math.floor(Date.now() / 1000),
            };
            fleetRoster.set(peerIp, rec);
            if (isNew) saveRosterToDisk();
            broadcastWsEvent({ event: 'fleet_update' });

            if (ftype === 'session_auth') {
              void flushPendingQueueForHost(peerIp, peerHwid);
            }
          } catch {
            // Ignore malformed JSON inside envelope
          }
        }
      });
    });

    srv.once('error', err => {
      const code = (err as NodeJS.ErrnoException).code;
      if (port === DEFAULT_SESSION_PORT && (code === 'EADDRINUSE' || code === 'EACCES')) {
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
  tryListen(DEFAULT_SESSION_PORT);
}

function startUdpBeaconReceiver() {
  try {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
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
      const vr = serverReplayGuard.verifyAndUnseal(msg.toString('utf8'), getRuntimeSiteSecret().secret);
      if (!vr.ok || !vr.plaintext) return;
      try {
        const parsed = JSON.parse(vr.plaintext) as Record<string, unknown>;
        const rawHwid = sanitizeText(parsed.hwid, 32, vr.env?.sender_hwid || '');
        migrateHostByHwid(rinfo.address, rawHwid);
        const existing = fleetRoster.get(rinfo.address);
        let mac = normalizeMac(parsed.mac) || existing?.mac || '';
        if (!mac) {
          const arp = await lookupArpTable();
          mac = arp.get(rinfo.address) || '';
        }
        const isNew = !existing;
        const countAfter = fleetRoster.size + (isNew ? 1 : 0);
        const hwid = rawHwid || existing?.hwid || '';
        const rec: ServerFleetHost = {
          ip: rinfo.address,
          port: parsePort(parsed.port ?? parsed.tcp_port, existing?.port || DEFAULT_TCP_PORT),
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
          rulesCount: typeof parsed.rules_count === 'number' ? parsed.rules_count : existing?.rulesCount || 0,
          timerRunning: typeof parsed.timer_running === 'boolean' ? parsed.timer_running : existing?.timerRunning || false,
          timerPaused: typeof parsed.timer_paused === 'boolean' ? parsed.timer_paused : existing?.timerPaused || false,
          remainingSeconds: typeof parsed.remaining_seconds === 'number' ? parsed.remaining_seconds : existing?.remainingSeconds || 0,
          activeMode: sanitizeText(parsed.active_mode, 24, existing?.activeMode || ''),
          paired: typeof parsed.paired === 'boolean' ? parsed.paired : existing?.paired || false,
          samePcLinked: typeof parsed.same_pc_linked === 'boolean' ? parsed.same_pc_linked : existing?.samePcLinked || false,
          sessionConnected: activeSessions.has(rinfo.address) || Boolean(parsed.session_connected),
          queuedCount: existing?.queuedCount || 0,
          lastAck: 'Beacon v3.0',
          lastError: undefined,
          lastSeenUtc: Math.floor(Date.now() / 1000),
        };
        fleetRoster.set(rinfo.address, rec);
        if (isNew) saveRosterToDisk();
        broadcastWsEvent({ event: 'fleet_update' });
        if (pendingQueue.some(q => q.status === 'queued' && (q.targetIp === rinfo.address || (hwid && q.targetHwid === hwid)))) {
          void flushPendingQueueForHost(rinfo.address, hwid);
        }
      } catch {
        // Ignore invalid telemetry payload
      }
    });
    sock.bind(DEFAULT_BEACON_PORT, () => {
      beaconListenerActive = true;
    });
  } catch {
    beaconListenerActive = false;
  }
}

loadRosterFromDisk();
loadPendingQueueFromDisk();
refreshQueuedCounts();
startPairingTcpListener();
startSessionServer();
startUdpBeaconReceiver();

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
// Fleet Control Tower REST API (100% Real Sockets, ARP/DNS & Persistence)
// ---------------------------------------------------------------------------
app.get('/api/fleet/roster', (_req, res) => {
  refreshQueuedCounts();
  res.json({
    ok: true,
    count: fleetRoster.size,
    hosts: Array.from(fleetRoster.values()),
    localInterface: detectLocalInterface(),
    beaconListenerActive,
    beaconPort: DEFAULT_BEACON_PORT,
    tcpPort: activePairingPort,
    sessionPort: activeSessionPort,
    sessionCount: activeSessions.size,
    samePcAnchorActive,
  });
});

app.post('/api/fleet/discover', async (req, res) => {
  const nic = detectLocalInterface();
  const body = (req.body || {}) as Record<string, unknown>;
  const port = parsePort(body.port, DEFAULT_TCP_PORT);
  const probePayload = {
    proto_ver: '3.0',
    pairing_op: 'lan_discover',
    scheduler_ip: nic.ip,
    scheduler_hwid: serverHwid(),
  };

  const udpFound = new Map<string, Record<string, unknown>>();
  await new Promise<void>(resolve => {
    let sock: dgram.Socket | null = null;
    try {
      sock = dgram.createSocket('udp4');
      sock.on('error', () => {
        try { sock?.close(); } catch {}
        resolve();
      });
      sock.on('message', (msg, rinfo) => {
        if (!isAllowedLanIpv4(rinfo.address)) return;
        try {
          const ackJson = JSON.parse(msg.toString('utf8')) as Record<string, unknown>;
          if (ackJson.pairing_op !== 'lan_discover_ack') return;
          const appRole = sanitizeText(ackJson.app_role, 24, '');
          const hwid = sanitizeText(ackJson.hwid, 32, '');
          if (appRole === 'scheduler') return;
          if (appRole !== 'client' && hwid === serverHwid() && rinfo.address !== '127.0.0.1') return;
          udpFound.set(rinfo.address, {
            ip: rinfo.address,
            port: parsePort(ackJson.tcp_port, port),
            hwid,
            hostname: sanitizeText(ackJson.hostname, 64, rinfo.address),
            mac: normalizeMac(ackJson.mac) || '',
            paired: Boolean(ackJson.paired),
            same_pc_linked: Boolean(ackJson.same_pc_linked),
            latency_ms: 1,
          });
        } catch {
          // Ignore malformed UDP ACK
        }
      });
      sock.bind(0, () => {
        try { sock?.setBroadcast(true); } catch {}
        const buf = Buffer.from(JSON.stringify(probePayload), 'utf8');
        for (const sn of enumerateSubnetBroadcasts()) {
          sock?.send(buf, DEFAULT_BEACON_PORT, sn.broadcastIp);
        }
        setTimeout(() => {
          try { sock?.close(); } catch {}
          resolve();
        }, 320);
      });
    } catch {
      resolve();
    }
  });

  const candidateSet = new Set<string>(['127.0.0.1']);
  if (isAllowedLanIpv4(nic.ip) && nic.ip !== '127.0.0.1') {
    const prefix = nic.ip.split('.').slice(0, 3).join('.');
    for (const ip of expandIpv4Range(`${prefix}.1`, `${prefix}.254`, 254)) {
      candidateSet.add(ip);
    }
  }
  for (const ip of fleetRoster.keys()) {
    if (isAllowedLanIpv4(ip)) candidateSet.add(ip);
  }

  const candidates = Array.from(candidateSet);
  const arp = await lookupArpTable();
  const foundMap = new Map<string, Record<string, unknown>>();
  for (const [ip, item] of udpFound.entries()) {
    foundMap.set(ip, { ...item, mac: item.mac || arp.get(ip) || '' });
  }
  await runPool(candidates, 32, async ip => {
    const probe = await probeTcpPort(ip, port, 280);
    if (!probe.reachable) return;
    const ack = await sendRawTcpJson(ip, port, probePayload, 900);
    if (ack.ok && ack.ackJson && ack.ackJson.pairing_op === 'lan_discover_ack') {
      const appRole = sanitizeText(ack.ackJson.app_role, 24, '');
      const hwid = sanitizeText(ack.ackJson.hwid, 32, '');
      if (appRole === 'scheduler') return;
      if (appRole !== 'client' && hwid === serverHwid() && ip !== '127.0.0.1') return;
      foundMap.set(ip, {
        ip,
        port: parsePort(ack.ackJson.tcp_port, port),
        hwid,
        hostname: sanitizeText(ack.ackJson.hostname, 64, ip),
        mac: normalizeMac(ack.ackJson.mac) || arp.get(ip) || '',
        paired: Boolean(ack.ackJson.paired),
        same_pc_linked: Boolean(ack.ackJson.same_pc_linked),
        latency_ms: probe.latencyMs,
      });
    }
  });

  res.json({ ok: true, agents: Array.from(foundMap.values()) });
});

app.post('/api/fleet/pair', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawIp = body.targetIp ?? body.target_ip ?? body.ip;
  if (!isAllowedLanIpv4(rawIp)) {
    res.status(400).json({ ok: false, message: '사설 LAN / 루프백 IPv4 주소만 페어링할 수 있습니다.' });
    return;
  }
  const targetIp = rawIp.trim();
  const targetPort = parsePort(body.port, DEFAULT_TCP_PORT);
  const nic = detectLocalInterface();
  const advIp = targetIp === '127.0.0.1' ? '127.0.0.1' : nic.ip;
  const { ecdh, publicKeyHex } = generateEcdhP256();
  const reqId = `pair-${crypto.randomBytes(8).toString('hex')}`;

  const pairPayload = {
    proto_ver: '3.0',
    pairing_op: 'pair_request',
    req_id: reqId,
    scheduler_ip: advIp,
    scheduler_port: activePairingPort,
    scheduler_session_port: activeSessionPort,
    scheduler_hwid: serverHwid(),
    scheduler_hostname: nic.hostname,
    pubkey_hex: publicKeyHex,
  };

  const resp = await sendRawTcpJson(targetIp, targetPort, pairPayload, 2600);
  if (!resp.ok || !resp.ackJson) {
    res.status(502).json({ ok: false, message: resp.message || '대상 PC가 연결 요청에 응답하지 않았습니다.' });
    return;
  }

  const clientPub = sanitizeText(resp.ackJson.client_pubkey_hex, 200, '');
  const clientHwid = sanitizeText(resp.ackJson.client_hwid, 64, '');
  const clientHostname = sanitizeText(resp.ackJson.client_hostname, 64, targetIp);
  const sharedX = computeEcdhP256SharedSecretHex(ecdh, clientPub);
  if (!sharedX || !clientHwid) {
    res.status(400).json({ ok: false, message: '클라이언트의 ECDH P-256 공개키 검증에 실패했습니다.' });
    return;
  }
  const sasCode = computePairingSasCode(publicKeyHex, clientPub, serverHwid(), clientHwid);
  const now = Math.floor(Date.now() / 1000);
  const sess: OutgoingPairingSession = {
    reqId,
    targetIp,
    targetPort,
    clientHwid,
    clientHostname,
    clientPubkeyHex: clientPub,
    sasCode,
    status: 'awaiting_approval',
    ecdh,
    createdUtc: now,
    expiresUtc: now + 180,
  };
  pairingSessions.set(reqId, sess);
  broadcastWsEvent({ event: 'pairing_update', req_id: reqId, target_ip: targetIp, status: 'awaiting_approval', sas_code: sasCode });

  res.json({
    ok: true,
    req_id: reqId,
    target_ip: targetIp,
    client_hwid: clientHwid,
    client_hostname: clientHostname,
    sas_code: sasCode,
    status: 'awaiting_approval',
  });
});

app.get('/api/fleet/pairing-requests', (_req, res) => {
  const now = Math.floor(Date.now() / 1000);
  const list = [];
  for (const s of pairingSessions.values()) {
    if (s.status === 'awaiting_approval' && now > s.expiresUtc) {
      s.status = 'expired';
    }
    list.push({
      req_id: s.reqId,
      target_ip: s.targetIp,
      client_hwid: s.clientHwid,
      client_hostname: s.clientHostname,
      sas_code: s.sasCode,
      status: s.status,
    });
  }
  res.json({ ok: true, sessions: list });
});

app.post('/api/fleet/rules', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  if (!isAllowedLanIpv4(body.ip)) {
    res.status(400).json({ ok: false, message: '유효한 LAN IPv4 주소가 필요합니다.' });
    return;
  }
  const ip = body.ip.trim();
  const port = parsePort(body.port, fleetRoster.get(ip)?.port || DEFAULT_TCP_PORT);
  const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

  const ack = await sendTcpCommandV3(ip, port, { type: 'rules_query' }, secret, 1800);
  if (ack.ok && ack.ackJson) {
    const rules = normalizeRemoteRulesArray(ack.ackJson.rules);
    cachedRulesByIp.set(ip, rules);
    res.json({ ok: true, ip, rules });
    return;
  }
  if (sendSessionFrame(ip, { type: 'rules_query' })) {
    res.json({ ok: true, ip, rules: cachedRulesByIp.get(ip) || [], via: 'session' });
    return;
  }
  res.json({ ok: false, offline: true, ip, rules: cachedRulesByIp.get(ip) || [], message: ack.message });
});

app.post('/api/fleet/rules/sync', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  if (!isAllowedLanIpv4(body.ip)) {
    res.status(400).json({ ok: false, message: '유효한 LAN IPv4 주소가 필요합니다.' });
    return;
  }
  const ip = body.ip.trim();
  const port = parsePort(body.port, fleetRoster.get(ip)?.port || DEFAULT_TCP_PORT);
  const op = sanitizeText(body.op, 16, 'replace');
  const ruleId = sanitizeText(body.ruleId ?? body.rule_id, 48, '');
  const enabled = typeof body.enabled === 'boolean' ? body.enabled : true;
  const queueIfOffline = body.queueIfOffline !== false;
  const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

  const wireRules = Array.isArray(body.rules)
    ? body.rules.slice(0, 32).map((item: unknown) => {
        const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          id: sanitizeText(r.id, 48, `net-${crypto.randomBytes(3).toString('hex')}`),
          rule_name: sanitizeText(r.ruleName ?? r.rule_name ?? r.label, 64, 'Remote Rule'),
          cmd: sanitizeText(r.cmd ?? r.mode, 24, 'alarm'),
          schedule_time: sanitizeText(r.scheduleTime ?? r.schedule_time ?? r.time, 8, '18:00'),
          days_csv: sanitizeText(r.daysCsv ?? r.days_csv, 32, '0,1,2,3,4,5,6'),
          enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
          force_close: typeof r.forceClose === 'boolean' ? r.forceClose : typeof r.force_close === 'boolean' ? r.force_close : true,
        };
      })
    : undefined;

  const payloadObj: Record<string, unknown> = {
    type: 'rules_sync',
    op,
    enabled,
    ...(ruleId ? { rule_id: ruleId } : {}),
    ...(wireRules ? { rules: wireRules } : {}),
    ...(body.ruleName ? { rule_name: sanitizeText(body.ruleName, 64, '') } : {}),
    ...(body.cmd ? { cmd: sanitizeText(body.cmd, 24, 'alarm') } : {}),
    ...(body.time ? { time: sanitizeText(body.time, 8, '18:00') } : {}),
    ...(typeof body.days_csv === 'string' || typeof body.daysCsv === 'string'
      ? { days_csv: sanitizeText(body.days_csv ?? body.daysCsv, 32, '0,1,2,3,4,5,6') }
      : {}),
    ...(typeof body.force_close === 'boolean' || typeof body.forceClose === 'boolean'
      ? { force_close: Boolean(body.force_close ?? body.forceClose) }
      : {}),
  };

  if (sendSessionFrame(ip, payloadObj)) {
    const existing = fleetRoster.get(ip);
    let updatedRules = cachedRulesByIp.get(ip) || [];
    if (op === 'replace' && Array.isArray(wireRules)) {
      updatedRules = normalizeRemoteRulesArray(wireRules);
    } else if (op === 'toggle' && ruleId) {
      updatedRules = updatedRules.map(r => (r.id === ruleId ? { ...r, enabled } : r));
    } else if (op === 'delete' && ruleId) {
      updatedRules = updatedRules.filter(r => r.id !== ruleId);
    } else if (op === 'upsert') {
      if (Array.isArray(wireRules) && wireRules.length > 0) {
        const nextList = [...updatedRules];
        for (const nr of normalizeRemoteRulesArray(wireRules)) {
          const idx = nextList.findIndex(r => r.id === nr.id || (r.ruleName === nr.ruleName && r.scheduleTime === nr.scheduleTime));
          if (idx >= 0) nextList[idx] = nr;
          else nextList.push(nr);
        }
        updatedRules = nextList;
      } else if (payloadObj.rule_name) {
        const nr: RemoteScheduleRule = {
          id: ruleId || `net-${crypto.randomBytes(3).toString('hex')}`,
          ruleName: String(payloadObj.rule_name),
          cmd: String(payloadObj.cmd || 'alarm'),
          scheduleTime: String(payloadObj.time || '18:00'),
          daysCsv: sanitizeText(payloadObj.days_csv, 32, '0,1,2,3,4,5,6'),
          enabled,
          forceClose: typeof payloadObj.force_close === 'boolean' ? payloadObj.force_close : true,
        };
        updatedRules = [...updatedRules, nr];
      }
    }
    cachedRulesByIp.set(ip, updatedRules);
    if (existing) {
      existing.rulesCount = updatedRules.length;
      existing.lastAck = 'Rules Synced (Session)';
      fleetRoster.set(ip, existing);
      saveRosterToDisk();
      broadcastWsEvent({ event: 'device_rules', ip, rules: updatedRules });
      broadcastWsEvent({ event: 'fleet_update' });
    }
    res.json({ ok: true, queued: false, via: 'session', rules: updatedRules });
    return;
  }
  const ack = await sendTcpCommandV3(ip, port, payloadObj, secret, 2000);
  if (ack.ok) {
    let outRules = ack.ackJson ? normalizeRemoteRulesArray(ack.ackJson.rules) : [];
    if (outRules.length === 0 && op === 'replace' && Array.isArray(wireRules)) {
      outRules = normalizeRemoteRulesArray(wireRules);
    }
    if (outRules.length > 0 || op === 'replace' || op === 'delete') {
      cachedRulesByIp.set(ip, outRules);
    }
    const existing = fleetRoster.get(ip);
    if (existing) {
      if (ack.ackJson && typeof ack.ackJson.rules_count === 'number') {
        existing.rulesCount = ack.ackJson.rules_count;
      } else if (op === 'replace' && Array.isArray(wireRules)) {
        existing.rulesCount = outRules.length;
      }
      existing.lastAck = 'Rules Synced';
      fleetRoster.set(ip, existing);
      saveRosterToDisk();
      broadcastWsEvent({ event: 'device_rules', ip, rules: outRules });
      broadcastWsEvent({ event: 'fleet_update' });
    }
    res.json({ ok: true, queued: false, via: 'tcp', rules: outRules });
    return;
  }
  if (queueIfOffline) {
    const hwid = fleetRoster.get(ip)?.hwid || '';
    const entry = enqueuePendingCommand(ip, port, hwid, 'rules_sync', op, `규칙 동기화 (${op})`, payloadObj);
    res.json({ ok: true, queued: true, queue_id: entry.queueId, message: '오프라인 대기열에 규칙 동기화가 예약되었습니다.' });
    return;
  }
  res.status(502).json({ ok: false, message: ack.message });
});

app.post('/api/fleet/timer-control', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawList = Array.isArray(body.targets) ? body.targets : body.ip ? [body.ip] : [];
  const rawIps = rawList.map(t =>
    typeof t === 'string' ? t : t && typeof t === 'object' && 'ip' in t && typeof (t as { ip?: unknown }).ip === 'string' ? (t as { ip: string }).ip : ''
  );
  if (rawIps.some(t => t.trim().length > 0 && !isAllowedLanIpv4(t))) {
    res.status(400).json({ ok: false, message: '허용되지 않은 IPv4 대역이 포함되어 차단되었습니다.' });
    return;
  }
  const targets = rawIps.filter(isAllowedLanIpv4).map(ip => ip.trim()).slice(0, 254);
  if (targets.length === 0) {
    res.status(400).json({ ok: false, message: '제어 대상 PC가 없습니다.' });
    return;
  }
  const action = sanitizeText(body.action, 16, 'pause');
  const minutes = typeof body.minutes === 'number' && body.minutes > 0 ? Math.min(1440, Math.floor(body.minutes)) : 0;
  const cmd = sanitizeText(body.cmd, 24, 'shutdown');
  const queueIfOffline = Boolean(body.queueIfOffline);
  const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

  const payloadObj: Record<string, unknown> = {
    type: 'timer_control',
    action,
    ...(minutes > 0 ? { minutes } : {}),
    ...(cmd ? { cmd } : {}),
  };

  let delivered = 0;
  let queued = 0;
  await runPool(targets, 24, async ip => {
    const existing = fleetRoster.get(ip);
    const port = existing?.port || DEFAULT_TCP_PORT;
    let ok = sendSessionFrame(ip, payloadObj);
    if (!ok) {
      const ack = await sendTcpCommandV3(ip, port, payloadObj, secret, 1600);
      ok = ack.ok;
    }
    if (ok) {
      delivered += 1;
      if (existing) {
        if (action === 'pause') existing.timerPaused = true;
        else if (action === 'resume') existing.timerPaused = false;
        else if (action === 'cancel') {
          existing.timerRunning = false;
          existing.timerPaused = false;
          existing.remainingSeconds = 0;
        }
        fleetRoster.set(ip, existing);
      }
    } else if (queueIfOffline) {
      enqueuePendingCommand(ip, port, existing?.hwid || '', 'timer_control', action, `타이머 제어 (${action})`, payloadObj, 1800);
      queued += 1;
    }
  });
  saveRosterToDisk();
  broadcastWsEvent({ event: 'fleet_update' });
  res.json({ ok: true, delivered, queued, hosts: Array.from(fleetRoster.values()) });
});

app.get('/api/fleet/queue', (_req, res) => {
  refreshQueuedCounts();
  res.json({ ok: true, items: pendingQueue });
});

app.delete('/api/fleet/queue/:id', (req, res) => {
  const qid = sanitizeText(req.params.id, 64, '');
  const idx = pendingQueue.findIndex(item => item.queueId === qid);
  if (idx === -1) {
    res.status(404).json({ ok: false, message: '대기 명령을 찾을 수 없습니다.' });
    return;
  }
  pendingQueue.splice(idx, 1);
  refreshQueuedCounts();
  savePendingQueueToDisk();
  saveRosterToDisk();
  broadcastWsEvent({ event: 'pending_queue_update', items: pendingQueue });
  broadcastWsEvent({ event: 'fleet_update' });
  res.json({ ok: true, items: pendingQueue });
});

// Runtime site security & commercial license endpoints (never leaks stored secrets)
app.get('/api/fleet/security', (_req, res) => {
  const info = getRuntimeSiteSecret();
  const fingerprint = crypto.createHash('sha256').update(`fp:${info.secret}`, 'utf8').digest('hex').slice(0, 12);
  res.json({
    ok: true,
    configured: info.secret.length >= 8,
    source: info.source,
    secretLength: info.secret.length,
    fingerprint,
    receiverEnabled: getReceiverEnabled(),
    samePcLinked: samePcAnchorActive,
    samePcAnchorActive,
  });
});

app.post('/api/fleet/security', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const hasSecret = typeof body.siteSecret === 'string' && body.siteSecret.trim().length > 0;
  const hasReceiver = typeof body.receiverEnabled === 'boolean';

  if (!hasSecret && !hasReceiver) {
    res.status(400).json({ ok: false, message: '변경할 Site Secret 또는 수신 설정이 필요합니다.' });
    return;
  }

  if (hasSecret) {
    const nextSecret = sanitizeText(body.siteSecret, 128, '');
    if (nextSecret.length < 8) {
      res.status(400).json({ ok: false, message: 'Site Secret은 최소 8자 이상이어야 합니다.' });
      return;
    }
    updateRuntimeSiteSecret(nextSecret);
  }
  if (hasReceiver) {
    setReceiverEnabled(Boolean(body.receiverEnabled));
  }

  const info = getRuntimeSiteSecret();
  const fingerprint = crypto.createHash('sha256').update(`fp:${info.secret}`, 'utf8').digest('hex').slice(0, 12);
  res.json({
    ok: true,
    configured: info.secret.length >= 8,
    source: info.source,
    secretLength: info.secret.length,
    fingerprint,
    receiverEnabled: getReceiverEnabled(),
    samePcLinked: samePcAnchorActive,
    samePcAnchorActive,
  });
});

function validateCommercialLicenseKeyServer(
  rawKey: string,
  localHwid: string
): {
  valid: boolean;
  tier: 'TRIAL' | 'PRO' | 'ENTERPRISE';
  maxSeats: number;
  boundHwid: string;
  expiresAt: string;
  licenseKey: string;
  statusMessage: string;
} {
  const clean = rawKey.trim().toUpperCase();
  const parts = clean.split('-');
  if (parts.length !== 6 || parts[0] !== 'PCR3') {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid license key format (expected PCR3-...)',
    };
  }
  const [prefix, tierCode, seatsStr, expStr, hwidPart, sigPart] = parts;
  if (sigPart.length !== 24 || !/^[0-9A-F]{24}$/.test(sigPart)) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid license signature format',
    };
  }
  const canonical = `${prefix}-${tierCode}-${seatsStr}-${expStr}-${hwidPart}`;
  const expectedSig = crypto
    .createHmac('sha256', Buffer.from(getCommercialSigningSecret(), 'utf8'))
    .update(canonical, 'utf8')
    .digest('hex')
    .toUpperCase()
    .slice(0, 24);
  const sigMatch =
    expectedSig.length === sigPart.length &&
    crypto.timingSafeEqual(Buffer.from(expectedSig, 'utf8'), Buffer.from(sigPart, 'utf8'));
  if (!sigMatch) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'License cryptographic signature verification failed',
    };
  }
  const tier = tierCode === 'PRO' ? 'PRO' : tierCode === 'ENT' ? 'ENTERPRISE' : tierCode === 'TRL' ? 'TRIAL' : null;
  if (!tier || !/^\d+$/.test(seatsStr)) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid license tier or seat quota',
    };
  }
  const maxSeats = Number.parseInt(seatsStr, 10);
  if (hwidPart !== 'ANY') {
    const localCompact = localHwid.replace(/-/g, '').toUpperCase();
    if (
      localCompact.length !== hwidPart.length ||
      !crypto.timingSafeEqual(Buffer.from(localCompact, 'utf8'), Buffer.from(hwidPart, 'utf8'))
    ) {
      return {
        valid: false,
        tier: 'TRIAL',
        maxSeats: 5,
        boundHwid: localHwid,
        expiresAt: '-',
        licenseKey: '',
        statusMessage: 'HWID mismatch: license key is bound to another machine',
      };
    }
  }
  let expiresAt = 'PERPETUAL';
  if (expStr !== 'PERPETUAL') {
    if (!/^\d{8}$/.test(expStr)) {
      return {
        valid: false,
        tier: 'TRIAL',
        maxSeats: 5,
        boundHwid: localHwid,
        expiresAt: '-',
        licenseKey: '',
        statusMessage: 'Invalid expiration date format',
      };
    }
    const now = new Date();
    const today = now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
    if (today > Number.parseInt(expStr, 10)) {
      return {
        valid: false,
        tier: 'TRIAL',
        maxSeats: 5,
        boundHwid: localHwid,
        expiresAt: '-',
        licenseKey: '',
        statusMessage: 'License key has expired',
      };
    }
    expiresAt = `${expStr.slice(0, 4)}-${expStr.slice(4, 6)}-${expStr.slice(6, 8)}`;
  }
  return {
    valid: true,
    tier,
    maxSeats,
    boundHwid: hwidPart === 'ANY' ? 'ANY' : localHwid,
    expiresAt,
    licenseKey: clean,
    statusMessage: `${tier} license verified (${maxSeats === 0 ? 'Unlimited seats' : `${maxSeats} seats`})`,
  };
}

app.post('/api/license/verify', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawKey = sanitizeText(body.licenseKey, 256, '');
  const hwid = sanitizeText(body.hwid, 64, serverHwid());
  const license = validateCommercialLicenseKeyServer(rawKey, hwid);
  res.status(license.valid ? 200 : 400).json({ ok: license.valid, license, message: license.statusMessage });
});

app.post('/api/license/demo-key', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const tierRaw = sanitizeText(body.tier, 24, 'PRO').toUpperCase();
  const hwid = sanitizeText(body.hwid, 64, serverHwid()).toUpperCase();
  const hwidPart = hwid === 'ANY' ? 'ANY' : hwid.replace(/[^0-9A-Z]/g, '');
  if (!hwidPart) {
    res.status(400).json({ ok: false, message: 'Invalid HWID' });
    return;
  }
  const tierCode = tierRaw === 'ENTERPRISE' ? 'ENT' : tierRaw === 'TRIAL' ? 'TRL' : 'PRO';
  const maxSeats = tierCode === 'ENT' ? 0 : tierCode === 'TRL' ? 5 : 50;
  const exp = tierCode === 'ENT' ? 'PERPETUAL' : '20271231';
  const canonical = `PCR3-${tierCode}-${maxSeats}-${exp}-${hwidPart}`;
  const sig = crypto
    .createHmac('sha256', Buffer.from(getCommercialSigningSecret(), 'utf8'))
    .update(canonical, 'utf8')
    .digest('hex')
    .toUpperCase()
    .slice(0, 24);
  res.json({ ok: true, licenseKey: `${canonical}-${sig}` });
});

app.post('/api/fleet/host', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  if (!isAllowedLanIpv4(body.ip)) {
    res.status(400).json({ ok: false, message: '사설 LAN / 루프백 IPv4 주소만 허용됩니다 (외부 IP 및 링크로컬 메타데이터 대역 차단).' });
    return;
  }
  const ip = body.ip.trim();
  const port = parsePort(body.port, DEFAULT_TCP_PORT);
  const existing = fleetRoster.get(ip);
  const arp = await lookupArpTable();
  const mac = normalizeMac(body.mac) || existing?.mac || arp.get(ip) || '';
  let hostname = sanitizeText(body.hostname, 64, existing?.hostname || '');
  if (!hostname) {
    hostname = (await resolveHostnameSafe(ip)) || ip;
  }

  let status: 'online' | 'offline' | 'failed' = existing?.status || 'offline';
  let latencyMs = existing?.latencyMs;
  let lastAck = existing?.lastAck || 'Registered';
  let lastError = existing?.lastError;
  let rulesCount = existing?.rulesCount ?? 0;
  let timerRunning = existing?.timerRunning ?? false;
  let timerPaused = existing?.timerPaused ?? false;
  let remainingSeconds = existing?.remainingSeconds ?? 0;
  let activeMode = existing?.activeMode;
  let hwid = existing?.hwid || '';
  let tier = existing?.tier || 'TRIAL';
  let paired = existing?.paired ?? false;
  let samePcLinked = existing?.samePcLinked ?? false;
  let sessionConnected = activeSessions.has(ip) || (existing?.sessionConnected ?? false);
  let resolvedMac = mac;

  if (body.probeNow !== false) {
    const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);
    const probe = await probeTcpPort(ip, port, 400);
    if (probe.reachable) {
      status = 'online';
      latencyMs = probe.latencyMs;
      lastAck = `TCP ${port} Open`;
      lastError = undefined;
      const qres = await sendTcpCommandV3(ip, port, { type: 'query_status' }, secret, 1200);
      if (qres.ok && qres.ackJson) {
        if (typeof qres.ackJson.hostname === 'string' && qres.ackJson.hostname) hostname = qres.ackJson.hostname;
        if (typeof qres.ackJson.mac === 'string' && normalizeMac(qres.ackJson.mac)) resolvedMac = normalizeMac(qres.ackJson.mac);
        if (typeof qres.ackJson.hwid === 'string' && qres.ackJson.hwid) hwid = sanitizeText(qres.ackJson.hwid, 32, hwid);
        if (typeof qres.ackJson.tier === 'string' && qres.ackJson.tier) tier = sanitizeText(qres.ackJson.tier, 24, tier);
        if (typeof qres.ackJson.rules_count === 'number') rulesCount = qres.ackJson.rules_count;
        if (typeof qres.ackJson.timer_running === 'boolean') timerRunning = qres.ackJson.timer_running;
        if (typeof qres.ackJson.timer_paused === 'boolean') timerPaused = qres.ackJson.timer_paused;
        if (typeof qres.ackJson.remaining_seconds === 'number') remainingSeconds = qres.ackJson.remaining_seconds;
        if (typeof qres.ackJson.active_mode === 'string') activeMode = qres.ackJson.active_mode;
        if (typeof qres.ackJson.paired === 'boolean') paired = qres.ackJson.paired;
        if (typeof qres.ackJson.same_pc_linked === 'boolean') samePcLinked = qres.ackJson.same_pc_linked;
        if (typeof qres.ackJson.session_connected === 'boolean') sessionConnected = activeSessions.has(ip) || qres.ackJson.session_connected;
        lastAck = 'Agent v3.0 Ready';
      }
    } else {
      status = 'offline';
      latencyMs = undefined;
      lastAck = 'Offline';
      lastError = probe.error;
    }
  }

  const nextIdx = fleetRoster.size + (existing ? 0 : 1);
  const record: ServerFleetHost = {
    ip,
    port,
    seatNo: sanitizeText(body.seatNo, 24, existing?.seatNo || `PC-${String(nextIdx).padStart(2, '0')}`),
    hostname,
    mac: resolvedMac,
    group: sanitizeText(body.group, 48, existing?.group || 'Default'),
    row: Number.isInteger(body.row) && Number(body.row) > 0 ? Number(body.row) : existing?.row || Math.floor((nextIdx - 1) / 10) + 1,
    col: Number.isInteger(body.col) && Number(body.col) > 0 ? Number(body.col) : existing?.col || ((nextIdx - 1) % 10) + 1,
    memo: sanitizeText(body.memo, 120, existing?.memo || ''),
    isSelf: typeof body.isSelf === 'boolean' ? body.isSelf : existing?.isSelf || false,
    hwid,
    tier,
    paired,
    samePcLinked,
    sessionConnected,
    queuedCount: existing?.queuedCount ?? 0,
    status,
    latencyMs,
    rulesCount,
    timerRunning,
    timerPaused,
    remainingSeconds,
    activeMode,
    lastAck,
    lastError,
    lastSeenUtc: status === 'online' ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
  };

  fleetRoster.set(ip, record);
  refreshQueuedCounts();
  saveRosterToDisk();
  broadcastWsEvent({ event: 'fleet_update' });
  res.json({ ok: true, host: fleetRoster.get(ip) || record, count: fleetRoster.size });
});

app.post('/api/fleet/import', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawList = Array.isArray(body.hosts) ? body.hosts : [];
  const replace = Boolean(body.replace);
  if (replace) {
    fleetRoster.clear();
    cachedRulesByIp.clear();
  }

  const arp = await lookupArpTable();
  const imported: ServerFleetHost[] = [];
  for (const item of rawList.slice(0, 254)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (!isAllowedLanIpv4(rec.ip)) continue;
    const ip = rec.ip.trim();
    const existing = fleetRoster.get(ip);
    const nextIdx = fleetRoster.size + (existing ? 0 : 1);
    const host: ServerFleetHost = {
      ip,
      port: parsePort(rec.port, DEFAULT_TCP_PORT),
      seatNo: sanitizeText(rec.seatNo, 24, existing?.seatNo || String(nextIdx).padStart(2, '0')),
      hostname: sanitizeText(rec.hostname, 64, existing?.hostname || ip),
      mac: normalizeMac(rec.mac) || existing?.mac || arp.get(ip) || '',
      group: sanitizeText(rec.group, 48, existing?.group || 'Default'),
      row: Number.isInteger(rec.row) && Number(rec.row) > 0 ? Number(rec.row) : Math.floor((nextIdx - 1) / 10) + 1,
      col: Number.isInteger(rec.col) && Number(rec.col) > 0 ? Number(rec.col) : ((nextIdx - 1) % 10) + 1,
      memo: sanitizeText(rec.memo, 120, existing?.memo || ''),
      isSelf: existing?.isSelf || false,
      hwid: existing?.hwid || '',
      tier: existing?.tier || 'TRIAL',
      paired: existing?.paired ?? false,
      samePcLinked: existing?.samePcLinked ?? false,
      sessionConnected: activeSessions.has(ip),
      queuedCount: existing?.queuedCount ?? 0,
      status: existing?.status || 'offline',
      rulesCount: existing?.rulesCount ?? 0,
      lastAck: existing?.lastAck || 'CSV Registered (Unverified)',
    };
    fleetRoster.set(ip, host);
    imported.push(host);
  }
  refreshQueuedCounts();
  saveRosterToDisk();
  broadcastWsEvent({ event: 'fleet_update' });
  res.json({ ok: true, importedCount: imported.length, hosts: Array.from(fleetRoster.values()) });
});

app.delete('/api/fleet/host', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  if (body.clearAll === true) {
    fleetRoster.clear();
    cachedRulesByIp.clear();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, removed: -1, count: 0 });
    return;
  }
  const ips = Array.isArray(body.ips) ? body.ips : [];
  let removed = 0;
  for (const ip of ips) {
    if (isValidIpv4(ip)) {
      const cleanIp = ip.trim();
      if (fleetRoster.delete(cleanIp)) {
        cachedRulesByIp.delete(cleanIp);
        removed += 1;
      }
    }
  }
  saveRosterToDisk();
  broadcastWsEvent({ event: 'fleet_update' });
  res.json({ ok: true, removed, count: fleetRoster.size, hosts: Array.from(fleetRoster.values()) });
});

app.post('/api/fleet/scan', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  if (!isAllowedLanIpv4(body.startIp) || !isAllowedLanIpv4(body.endIp)) {
    res.status(400).json({ ok: false, message: '사설 LAN / 루프백 시작·종료 IPv4 주소만 스캔할 수 있습니다.' });
    return;
  }
  const ips = expandIpv4Range(body.startIp.trim(), body.endIp.trim(), 254);
  if (ips.length === 0) {
    res.status(400).json({ ok: false, message: 'IP 범위가 비어있거나 허용된 사설 대역을 벗어났습니다.' });
    return;
  }

  const port = parsePort(body.port, DEFAULT_TCP_PORT);
  const seatPrefix = sanitizeText(body.seatPrefix, 16, 'PC-');
  const group = sanitizeText(body.group, 48, 'LAN');
  const cols = Number.isInteger(body.cols) && Number(body.cols) >= 1 && Number(body.cols) <= 20 ? Number(body.cols) : 10;
  const registerAll = body.registerAll !== false;
  const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

  const scanned = await runPool(ips, 32, async (ip, idx) => {
    const probe = await probeTcpPort(ip, port, 350);
    const existing = fleetRoster.get(ip);
    const rec: ServerFleetHost = {
      ip,
      port,
      seatNo: `${seatPrefix}${String(idx + 1).padStart(2, '0')}`,
      hostname: existing?.hostname || ip,
      mac: existing?.mac || '',
      group,
      row: Math.floor(idx / cols) + 1,
      col: (idx % cols) + 1,
      memo: existing?.memo || '',
      isSelf: existing?.isSelf || false,
      status: probe.reachable ? 'online' : 'offline',
      latencyMs: probe.reachable ? probe.latencyMs : undefined,
      rulesCount: existing?.rulesCount ?? 0,
      lastAck: probe.reachable ? `TCP ${port} Open` : 'Unreachable',
      lastError: probe.reachable ? undefined : probe.error,
    };

    if (probe.reachable) {
      rec.lastSeenUtc = Math.floor(Date.now() / 1000);
      const [rdns, qres] = await Promise.all([
        resolveHostnameSafe(ip),
        sendTcpCommandV3(ip, port, { type: 'query_status' }, secret, 1000),
      ]);
      if (rdns) rec.hostname = rdns;
      if (qres.ok && qres.ackJson) {
        if (typeof qres.ackJson.hostname === 'string' && qres.ackJson.hostname) rec.hostname = qres.ackJson.hostname;
        if (typeof qres.ackJson.mac === 'string' && normalizeMac(qres.ackJson.mac)) rec.mac = normalizeMac(qres.ackJson.mac);
        if (typeof qres.ackJson.hwid === 'string') rec.hwid = qres.ackJson.hwid;
        if (typeof qres.ackJson.tier === 'string') rec.tier = qres.ackJson.tier;
        if (typeof qres.ackJson.rules_count === 'number') rec.rulesCount = qres.ackJson.rules_count;
        if (typeof qres.ackJson.timer_running === 'boolean') rec.timerRunning = qres.ackJson.timer_running;
        if (typeof qres.ackJson.timer_paused === 'boolean') rec.timerPaused = qres.ackJson.timer_paused;
        if (typeof qres.ackJson.remaining_seconds === 'number') rec.remainingSeconds = qres.ackJson.remaining_seconds;
        if (typeof qres.ackJson.active_mode === 'string') rec.activeMode = qres.ackJson.active_mode;
        if (typeof qres.ackJson.paired === 'boolean') rec.paired = qres.ackJson.paired;
        if (typeof qres.ackJson.same_pc_linked === 'boolean') rec.samePcLinked = qres.ackJson.same_pc_linked;
        if (typeof qres.ackJson.session_connected === 'boolean') rec.sessionConnected = qres.ackJson.session_connected;
        rec.lastAck = 'Agent v3.0 Ready';
      }
    }
    return rec;
  });

  // Read updated ARP table right after TCP connect wave so LAN MAC addresses populate naturally
  const arp = await lookupArpTable();
  let online = 0;
  let offline = 0;
  const savedHosts: ServerFleetHost[] = [];
  for (const h of scanned) {
    if (!h.mac && arp.has(h.ip)) {
      h.mac = arp.get(h.ip)!;
    }
    if (h.status === 'online') online += 1;
    else offline += 1;

    if (registerAll || h.status === 'online' || Boolean(h.mac)) {
      fleetRoster.set(h.ip, h);
      savedHosts.push(h);
    }
  }
  refreshQueuedCounts();
  saveRosterToDisk();
  broadcastWsEvent({ event: 'fleet_update' });

  res.json({
    ok: true,
    scanned: scanned.length,
    online,
    offline,
    hosts: savedHosts,
  });
});

app.post('/api/fleet/poll', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawList = Array.isArray(body.targets) ? body.targets : Array.from(fleetRoster.keys());
  const rawTargets = rawList.map(t =>
    typeof t === 'string' ? t : t && typeof t === 'object' && 'ip' in t && typeof (t as { ip?: unknown }).ip === 'string' ? (t as { ip: string }).ip : ''
  );
  if (rawTargets.some(t => t.trim().length > 0 && !isAllowedLanIpv4(t))) {
    res.status(400).json({ ok: false, message: '허용되지 않은 IPv4 대역(외부 IP 또는 링크로컬 메타데이터 대역)이 포함되어 차단되었습니다.' });
    return;
  }
  const validTargets = rawTargets.filter(isAllowedLanIpv4).map(ip => ip.trim()).slice(0, 254);
  if (validTargets.length === 0) {
    res.json({ ok: true, total: 0, online: 0, offline: 0, results: [], hosts: Array.from(fleetRoster.values()) });
    return;
  }

  const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);
  const arpPromise = lookupArpTable();

  const results = await runPool(validTargets, 24, async ip => {
    const existing = fleetRoster.get(ip);
    const port = existing?.port || DEFAULT_TCP_PORT;
    const ack = await sendTcpCommandV3(ip, port, { type: 'query_status' }, secret, 1200);
    return { ip, port, ack };
  });

  const arp = await arpPromise;
  let online = 0;
  let offline = 0;

  const formattedResults = results.map(({ ip, port, ack }) => {
    const existing = fleetRoster.get(ip);
    const resolvedMac =
      (ack.ackJson && typeof ack.ackJson.mac === 'string' && normalizeMac(ack.ackJson.mac)) ||
      existing?.mac ||
      arp.get(ip) ||
      '';
    const next: ServerFleetHost = {
      ip,
      port,
      seatNo: existing?.seatNo || ip,
      hostname:
        (ack.ackJson && typeof ack.ackJson.hostname === 'string' && ack.ackJson.hostname) ||
        existing?.hostname ||
        ip,
      mac: resolvedMac,
      group: existing?.group || 'Default',
      row: existing?.row || 1,
      col: existing?.col || 1,
      memo: existing?.memo || '',
      isSelf: existing?.isSelf || false,
      hwid: (ack.ackJson && typeof ack.ackJson.hwid === 'string' && ack.ackJson.hwid) || existing?.hwid,
      tier: (ack.ackJson && typeof ack.ackJson.tier === 'string' && ack.ackJson.tier) || existing?.tier,
      status: ack.ok ? 'online' : 'offline',
      latencyMs: ack.ok ? ack.latencyMs : undefined,
      rulesCount:
        ack.ackJson && typeof ack.ackJson.rules_count === 'number'
          ? ack.ackJson.rules_count
          : existing?.rulesCount ?? 0,
      timerRunning:
        ack.ackJson && typeof ack.ackJson.timer_running === 'boolean'
          ? ack.ackJson.timer_running
          : false,
      timerPaused:
        ack.ackJson && typeof ack.ackJson.timer_paused === 'boolean'
          ? ack.ackJson.timer_paused
          : false,
      remainingSeconds:
        ack.ackJson && typeof ack.ackJson.remaining_seconds === 'number'
          ? ack.ackJson.remaining_seconds
          : 0,
      activeMode:
        ack.ackJson && typeof ack.ackJson.active_mode === 'string'
          ? ack.ackJson.active_mode
          : existing?.activeMode,
      paired:
        ack.ackJson && typeof ack.ackJson.paired === 'boolean'
          ? ack.ackJson.paired
          : existing?.paired,
      samePcLinked:
        ack.ackJson && typeof ack.ackJson.same_pc_linked === 'boolean'
          ? ack.ackJson.same_pc_linked
          : existing?.samePcLinked,
      sessionConnected:
        activeSessions.has(ip) ||
        Boolean(ack.ackJson && typeof ack.ackJson.session_connected === 'boolean' ? ack.ackJson.session_connected : existing?.sessionConnected),
      queuedCount: existing?.queuedCount || 0,
      lastAck: ack.ok ? 'Poll OK' : 'Offline',
      lastError: ack.ok ? undefined : ack.message,
      lastSeenUtc: ack.ok ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
    };
    fleetRoster.set(ip, next);
    if (ack.ok) {
      online += 1;
      const nhwid = next.hwid || '';
      if (pendingQueue.some(q => q.status === 'queued' && (q.targetIp === ip || (nhwid && q.targetHwid === nhwid)))) {
        void flushPendingQueueForHost(ip, nhwid);
      }
    } else {
      offline += 1;
    }
    return {
      ip,
      ok: ack.ok,
      latencyMs: ack.latencyMs,
      message: ack.message,
      host: next,
    };
  });

  saveRosterToDisk();
  broadcastWsEvent({ event: 'fleet_update' });
  res.json({
    ok: true,
    total: validTargets.length,
    online,
    offline,
    results: formattedResults,
    hosts: Array.from(fleetRoster.values()),
  });
});

app.post('/api/fleet/dispatch', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawList = Array.isArray(body.targets) ? body.targets : [];
  const rawTargets = rawList.map(t =>
    typeof t === 'string' ? t : t && typeof t === 'object' && 'ip' in t && typeof (t as { ip?: unknown }).ip === 'string' ? (t as { ip: string }).ip : ''
  );
  if (rawTargets.some(t => t.trim().length > 0 && !isAllowedLanIpv4(t))) {
    res.status(400).json({ ok: false, message: '허용되지 않은 IPv4 대역(외부 IP 또는 링크로컬 메타데이터 대역)이 포함되어 차단되었습니다.' });
    return;
  }
  const targets = rawTargets.filter(isAllowedLanIpv4).map(ip => ip.trim()).slice(0, 254);
  if (targets.length === 0) {
    res.status(400).json({ ok: false, message: '전송 대상 IPv4 목록이 비어 있습니다.' });
    return;
  }

  const kind = sanitizeText(body.kind, 16, 'power');
  const cmd = sanitizeText(body.cmd, 24, 'alarm');
  const ruleName = sanitizeText(body.ruleName, 64, 'Fleet Command');
  const rulesAdded = Number.isInteger(body.rulesAdded) ? Math.min(20, Math.max(1, Number(body.rulesAdded))) : 1;
  const queueIfOffline = body.queueIfOffline !== false && kind !== 'poll';
  const ttlSec = typeof body.ttlSec === 'number' && body.ttlSec > 0 ? Math.floor(body.ttlSec) : undefined;
  const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

  let wireType = 'command';
  if (kind === 'poll') wireType = 'query_status';
  else if (kind === 'profile') wireType = 'add_rules';
  else if (kind === 'clear') wireType = 'clear_rules';

  const rawProfileRules = Array.isArray(body.profileRules) ? body.profileRules : [];
  const sanitizedRules = rawProfileRules
    .slice(0, 20)
    .map(item => {
      if (!item || typeof item !== 'object') return null;
      const r = item as Record<string, unknown>;
      const name = sanitizeText(r.name, 64, '');
      const time = sanitizeText(r.time, 8, '');
      const rCmd = sanitizeText(r.cmd, 24, 'alarm');
      const daysCsv = sanitizeText(r.daysCsv, 32, '0,1,2,3,4,5,6');
      if (!name || !/^\d{2}:\d{2}$/.test(time)) return null;
      return {
        name,
        cmd: rCmd,
        time,
        days_csv: daysCsv,
        enabled: true,
        force_close: true,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const payloadObj: Record<string, unknown> = {
    type: wireType,
    cmd,
    rule_name: ruleName,
    rules_added: sanitizedRules.length > 0 ? sanitizedRules.length : rulesAdded,
    ...(sanitizedRules.length > 0 ? { rules: sanitizedRules } : {}),
  };

  const results = await runPool(targets, 24, async ip => {
    const existing = fleetRoster.get(ip);
    const port = existing?.port || DEFAULT_TCP_PORT;
    const ack = await sendTcpCommandV3(ip, port, payloadObj, secret, 2200);
    if (!ack.ok && kind !== 'poll' && sendSessionFrame(ip, payloadObj)) {
      return {
        ip,
        ack: { ok: true, latencyMs: 1, message: `Session v3.0 ACK (${cmd})`, ackJson: undefined as Record<string, unknown> | undefined },
      };
    }
    return { ip, ack };
  });

  let succeeded = 0;
  let failed = 0;
  let queued = 0;
  const itemSummaries = results.map(({ ip, ack }) => {
    const existing = fleetRoster.get(ip);
    const powersOff = kind === 'power' && (cmd === 'shutdown' || cmd === 'sleep' || cmd === 'hibernate');
    const next: ServerFleetHost = {
      ip,
      port: existing?.port || DEFAULT_TCP_PORT,
      seatNo: existing?.seatNo || ip,
      hostname:
        (ack.ackJson && typeof ack.ackJson.hostname === 'string' && ack.ackJson.hostname) ||
        existing?.hostname ||
        ip,
      mac:
        (ack.ackJson && typeof ack.ackJson.mac === 'string' && normalizeMac(ack.ackJson.mac)) ||
        existing?.mac ||
        '',
      group: existing?.group || 'Default',
      row: existing?.row || 1,
      col: existing?.col || 1,
      memo: existing?.memo || '',
      isSelf: existing?.isSelf || false,
      hwid: (ack.ackJson && typeof ack.ackJson.hwid === 'string' && ack.ackJson.hwid) || existing?.hwid,
      tier: (ack.ackJson && typeof ack.ackJson.tier === 'string' && ack.ackJson.tier) || existing?.tier,
      status: ack.ok ? (powersOff ? 'offline' : 'online') : queueIfOffline ? 'offline' : 'failed',
      latencyMs: ack.ok && !powersOff ? ack.latencyMs : undefined,
      rulesCount:
        ack.ackJson && typeof ack.ackJson.rules_count === 'number'
          ? ack.ackJson.rules_count
          : kind === 'clear' && ack.ok
          ? 0
          : existing?.rulesCount ?? 0,
      timerRunning:
        powersOff || !ack.ok
          ? false
          : ack.ackJson && typeof ack.ackJson.timer_running === 'boolean'
          ? ack.ackJson.timer_running
          : existing?.timerRunning,
      timerPaused:
        powersOff || !ack.ok
          ? false
          : ack.ackJson && typeof ack.ackJson.timer_paused === 'boolean'
          ? ack.ackJson.timer_paused
          : existing?.timerPaused,
      remainingSeconds:
        powersOff || !ack.ok
          ? 0
          : ack.ackJson && typeof ack.ackJson.remaining_seconds === 'number'
          ? ack.ackJson.remaining_seconds
          : existing?.remainingSeconds,
      activeMode:
        ack.ackJson && typeof ack.ackJson.active_mode === 'string'
          ? ack.ackJson.active_mode
          : existing?.activeMode,
      paired: existing?.paired,
      samePcLinked: existing?.samePcLinked,
      sessionConnected: activeSessions.has(ip) || existing?.sessionConnected,
      queuedCount: existing?.queuedCount || 0,
      lastAck: ack.ok ? ack.message : queueIfOffline ? 'Queued' : 'ERR',
      lastError: ack.ok ? undefined : queueIfOffline ? 'Offline (Queued for boot auto-delivery)' : ack.message,
      lastSeenUtc: ack.ok ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
    };
    fleetRoster.set(ip, next);
    if (ack.ok && kind === 'clear') {
      cachedRulesByIp.set(ip, []);
    } else if (ack.ok && kind === 'profile' && sanitizedRules.length > 0) {
      const existingCached = cachedRulesByIp.get(ip) || [];
      const merged = [...existingCached];
      for (const sr of sanitizedRules) {
        if (!merged.some(m => m.ruleName === sr.name && m.scheduleTime === sr.time)) {
          merged.push({
            id: `net-${crypto.randomBytes(3).toString('hex')}`,
            ruleName: sr.name,
            cmd: sr.cmd,
            scheduleTime: sr.time,
            daysCsv: sr.days_csv,
            enabled: true,
            forceClose: true,
          });
        }
      }
      cachedRulesByIp.set(ip, merged);
      if (!ack.ackJson || typeof ack.ackJson.rules_count !== 'number') {
        next.rulesCount = merged.length;
        fleetRoster.set(ip, next);
      }
    }
    if (ack.ok) {
      succeeded += 1;
    } else {
      failed += 1;
      if (queueIfOffline) {
        enqueuePendingCommand(ip, next.port, next.hwid || '', kind, cmd, `${ruleName} (${cmd})`, payloadObj, ttlSec);
        queued += 1;
      }
    }
    return {
      ip,
      ok: ack.ok,
      queued: !ack.ok && queueIfOffline,
      latencyMs: ack.latencyMs,
      message: ack.message,
      host: next,
    };
  });

  saveRosterToDisk();
  broadcastWsEvent({ event: 'fleet_update' });
  res.json({
    ok: true,
    total: targets.length,
    succeeded,
    failed,
    queued,
    results: itemSummaries,
    hosts: Array.from(fleetRoster.values()),
  });
});

app.post('/api/fleet/wol', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawTargets = Array.isArray(body.targets) ? body.targets : [];
  const stepMs = typeof body.stepMs === 'number' ? Math.min(1500, Math.max(100, body.stepMs)) : 250;
  const targets = rawTargets.slice(0, 254);

  if (targets.length === 0) {
    res.status(400).json({ ok: false, message: 'WOL 대상 MAC 주소가 없습니다.' });
    return;
  }

  const nicBcasts = enumerateSubnetBroadcasts().map(s => s.broadcastIp);
  let sent = 0;
  const results: { ip: string; mac: string; ok: boolean; error?: string }[] = [];
  for (let i = 0; i < targets.length; i++) {
    const entry = (targets[i] || {}) as Record<string, unknown>;
    const ip = isAllowedLanIpv4(entry.ip) ? entry.ip.trim() : '';
    const mac = normalizeMac(entry.mac) || (ip ? fleetRoster.get(ip)?.mac || '' : '');
    if (!mac) {
      results.push({ ip, mac: '', ok: false, error: 'Missing or invalid MAC' });
    } else {
      const bcastSet = new Set<string>(nicBcasts);
      if (ip) bcastSet.add(`${ip.split('.').slice(0, 3).join('.')}.255`);
      let anyOk = false;
      let lastErr: string | undefined;
      for (const bcast of bcastSet) {
        const r = await sendWolUdpPacket(mac, bcast, 9);
        if (r.ok) anyOk = true;
        else lastErr = r.error;
      }
      if (anyOk) {
        sent += 1;
        if (ip && fleetRoster.has(ip)) {
          const cur = fleetRoster.get(ip)!;
          cur.lastAck = `WOL Sent (${stepMs}ms)`;
          cur.lastError = undefined;
          fleetRoster.set(ip, cur);
        }
      }
      results.push({ ip, mac, ok: anyOk, error: anyOk ? undefined : lastErr });
    }
    if (i + 1 < targets.length) {
      await new Promise(r => setTimeout(r, stepMs));
    }
  }
  saveRosterToDisk();
  res.json({ ok: true, total: targets.length, sent, stepMs, results, hosts: Array.from(fleetRoster.values()) });
});

// ---------------------------------------------------------------------------
// Local PC Telemetry Endpoint
// ---------------------------------------------------------------------------
let lastCpuTimes = getCpuTimes();

function getCpuTimes() {
  const cpus = os.cpus();
  let user = 0;
  let nice = 0;
  let sys = 0;
  let idle = 0;
  let irq = 0;
  for (const cpu of cpus) {
    user += cpu.times.user;
    nice += cpu.times.nice;
    sys += cpu.times.sys;
    idle += cpu.times.idle;
    irq += cpu.times.irq;
  }
  const total = user + nice + sys + idle + irq;
  return { idle, total };
}

function getCpuUsage() {
  const current = getCpuTimes();
  const idleDiff = current.idle - lastCpuTimes.idle;
  const totalDiff = current.total - lastCpuTimes.total;
  lastCpuTimes = current;
  if (totalDiff === 0) return 0;
  return Math.min(100, Math.max(0, Math.round((1 - idleDiff / totalDiff) * 100)));
}

let cachedWanOnline = false;
let cachedWanLatency = 0;
let lastWanCheckAt = 0;

app.get('/api/system-status', async (_req, res) => {
  const cpu = getCpuUsage();

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memoryPct = Math.round((usedMem / totalMem) * 100);

  let diskPct = 0;
  let diskTotal = 0;
  let diskFree = 0;
  let diskUsed = 0;

  try {
    if (fs.statfsSync) {
      const stats = fs.statfsSync('.');
      diskTotal = stats.bsize * stats.blocks;
      diskFree = stats.bsize * stats.bfree;
      diskUsed = diskTotal - diskFree;
      diskPct = diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 100) : 0;
    }
  } catch {
    // Graceful fallback if statfs unsupported
  }

  const nic = detectLocalInterface();
  const hasLanNic = Boolean(nic.ip && nic.ip !== '127.0.0.1');
  const nowMs = Date.now();
  if (nowMs - lastWanCheckAt > 15000) {
    lastWanCheckAt = nowMs;
    try {
      const start = Date.now();
      await fetch('https://www.google.com', { method: 'HEAD', signal: AbortSignal.timeout(600) });
      cachedWanOnline = true;
      cachedWanLatency = Math.max(1, Date.now() - start);
    } catch {
      cachedWanOnline = false;
      cachedWanLatency = 0;
    }
  }
  const online = cachedWanOnline || hasLanNic;
  const latency = cachedWanOnline ? cachedWanLatency : 0;

  let battery: { level: number; charging: boolean; statusText: string } | null = null;
  try {
    if (process.platform === 'linux') {
      for (const batName of ['BAT0', 'BAT1', 'BATT', 'BATC']) {
        const capFile = `/sys/class/power_supply/${batName}/capacity`;
        if (fs.existsSync(capFile)) {
          const cap = Number.parseInt(fs.readFileSync(capFile, 'utf8').trim(), 10);
          const statusFile = `/sys/class/power_supply/${batName}/status`;
          const statusText = fs.existsSync(statusFile)
            ? fs.readFileSync(statusFile, 'utf8').trim() || 'Present'
            : 'Present';
          if (Number.isFinite(cap) && cap >= 0 && cap <= 100) {
            const low = statusText.toLowerCase();
            battery = {
              level: cap,
              charging: low === 'charging' || low === 'full',
              statusText,
            };
          }
          break;
        }
      }
    }
  } catch {
    battery = null;
  }

  res.json({
    cpu,
    memory: { total: totalMem, free: freeMem, used: usedMem, pct: memoryPct },
    disk: { total: diskTotal, free: diskFree, used: diskUsed, pct: diskPct },
    network: { online, latency },
    battery,
    powerSource: battery ? battery.statusText : 'AC Power (No Battery)',
    uptime: os.uptime(),
    platform: os.platform(),
  });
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
  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath !== '/ws/fleet') return;

    // Validate same-origin/host for CSWSH protection
    const originHeader = req.headers.origin;
    const hostHeader = req.headers.host;
    if (originHeader && hostHeader) {
      try {
        const originHost = new URL(originHeader).host;
        if (originHost !== hostHeader) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      } catch {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    const key = req.headers['sec-websocket-key'];
    if (typeof key !== 'string' || !key) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');

    const netSocket = socket as net.Socket;
    netSocket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n')
    );

    if (head && head.length > 0) netSocket.unshift(head);
    wsSubscribers.add(netSocket);

    // Handle control frames per RFC 6455 (close -> echo close & destroy, ping -> unmask & echo pong payload)
    netSocket.on('data', buf => {
      if (buf.length < 2) return;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      const len = buf[1] & 0x7f;
      if (opcode === 0x08) {
        wsSubscribers.delete(netSocket);
        try { netSocket.write(Buffer.from([0x88, 0x00])); } catch {}
        netSocket.destroy();
      } else if (opcode === 0x09 && len < 126) {
        const maskOffset = 2;
        const dataOffset = masked ? maskOffset + 4 : maskOffset;
        if (buf.length >= dataOffset + len) {
          const pong = Buffer.allocUnsafe(2 + len);
          pong[0] = 0x8a;
          pong[1] = len;
          for (let i = 0; i < len; i++) {
            const b = buf[dataOffset + i];
            pong[2 + i] = masked ? b ^ buf[maskOffset + (i % 4)] : b;
          }
          try { netSocket.write(pong); } catch {}
        }
      }
    });
    const removeWs = () => wsSubscribers.delete(netSocket);
    netSocket.on('close', removeWs);
    netSocket.on('error', removeWs);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
