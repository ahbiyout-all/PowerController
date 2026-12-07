import express from 'express';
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
const DEFAULT_BEACON_PORT = 9986;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const ROSTER_FILE = path.resolve(DATA_DIR, 'fleet_roster_v3.json');
const SECURITY_FILE = path.resolve(DATA_DIR, 'fleet_security_v3.json');

interface RuntimeSecurityStore {
  siteSecret: string;
  signingSecret: string;
}

let cachedSecurityStore: RuntimeSecurityStore | null = null;

function loadOrInitSecurityStore(): RuntimeSecurityStore {
  if (cachedSecurityStore) return cachedSecurityStore;
  let storedSite = '';
  let storedSigning = '';
  try {
    if (fs.existsSync(SECURITY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SECURITY_FILE, 'utf8')) as Partial<RuntimeSecurityStore>;
      if (typeof parsed.siteSecret === 'string') storedSite = parsed.siteSecret.trim();
      if (typeof parsed.signingSecret === 'string') storedSigning = parsed.signingSecret.trim();
    }
  } catch {
    // Regenerate on corrupt store
  }

  let dirty = false;
  if (!storedSite) {
    storedSite = crypto.randomBytes(24).toString('hex');
    dirty = true;
  }
  if (!storedSigning) {
    storedSigning = crypto.randomBytes(32).toString('hex');
    dirty = true;
  }
  if (dirty) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(
        SECURITY_FILE,
        JSON.stringify({ siteSecret: storedSite, signingSecret: storedSigning }, null, 2),
        { encoding: 'utf8', mode: 0o600 }
      );
    } catch {
      // Non-fatal in read-only environments; keep in memory
    }
  }
  cachedSecurityStore = { siteSecret: storedSite, signingSecret: storedSigning };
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
  remainingSeconds?: number;
  activeMode?: string;
  lastAck?: string;
  lastError?: string;
  lastSeenUtc?: number;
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

async function runPool<T, R>(items: T[], concurrency: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = nextIdx++;
        if (idx >= items.length) break;
        results[idx] = await fn(items[idx], idx);
      }
    })
  );
  return results;
}

function buildWolMagicPacket(mac: string): Buffer | null {
  const norm = normalizeMac(mac);
  if (!norm) return null;
  const macBytes = Buffer.from(norm.replace(/:/g, ''), 'hex');
  if (macBytes.length !== 6) return null;
  const packet = Buffer.alloc(102, 0xff);
  for (let i = 0; i < 16; i++) {
    macBytes.copy(packet, 6 + i * 6);
  }
  return packet;
}

function sendWolUdpPacket(mac: string, broadcastIp = '255.255.255.255', port = 9): Promise<{ ok: boolean; error?: string }> {
  return new Promise(resolve => {
    const packet = buildWolMagicPacket(mac);
    if (!packet) {
      resolve({ ok: false, error: 'Invalid MAC address' });
      return;
    }
    const targetBcast = isValidIpv4(broadcastIp) ? broadcastIp : '255.255.255.255';
    const sock = dgram.createSocket('udp4');
    sock.once('error', err => {
      sock.close();
      resolve({ ok: false, error: err.message || 'UDP WOL send failed' });
    });
    sock.bind(0, () => {
      try {
        sock.setBroadcast(true);
      } catch {
        // Continue best-effort
      }
      sock.send(packet, port, targetBcast, err => {
        sock.close();
        if (err) resolve({ ok: false, error: err.message });
        else resolve({ ok: true });
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Fleet Roster Persistence (.data/fleet_roster_v3.json)
// ---------------------------------------------------------------------------
const fleetRoster = new Map<string, ServerFleetHost>();
let beaconListenerActive = false;

function assertSafeRosterPath() {
  if (!ROSTER_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe roster storage path');
  }
}

function saveRosterToDisk() {
  try {
    assertSafeRosterPath();
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const list = Array.from(fleetRoster.values());
    fs.writeFileSync(ROSTER_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.error('[Fleet] Failed saving roster:', err);
  }
}

function loadRosterFromDisk() {
  try {
    assertSafeRosterPath();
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
          remainingSeconds: typeof item.remainingSeconds === 'number' ? item.remainingSeconds : 0,
          activeMode: sanitizeText(item.activeMode, 24, ''),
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
        const existing = fleetRoster.get(rinfo.address);
        let mac = normalizeMac(parsed.mac) || existing?.mac || '';
        if (!mac) {
          const arp = await lookupArpTable();
          mac = arp.get(rinfo.address) || '';
        }
        const isNew = !existing;
        const countAfter = fleetRoster.size + (isNew ? 1 : 0);
        const rec: ServerFleetHost = {
          ip: rinfo.address,
          port: parsePort(parsed.port, existing?.port || DEFAULT_TCP_PORT),
          seatNo: existing?.seatNo || `PC-${String(countAfter).padStart(2, '0')}`,
          hostname: sanitizeText(parsed.hostname, 64, existing?.hostname || rinfo.address),
          mac,
          group: existing?.group || 'LAN',
          row: existing?.row || Math.floor((countAfter - 1) / 10) + 1,
          col: existing?.col || ((countAfter - 1) % 10) + 1,
          memo: existing?.memo || '',
          isSelf: existing?.isSelf || false,
          hwid: sanitizeText(parsed.hwid, 32, vr.env?.sender_hwid || existing?.hwid || ''),
          tier: sanitizeText(parsed.tier, 24, existing?.tier || 'TRIAL'),
          status: 'online',
          latencyMs: existing?.latencyMs ?? 1,
          rulesCount: typeof parsed.rules_count === 'number' ? parsed.rules_count : existing?.rulesCount || 0,
          timerRunning: typeof parsed.timer_running === 'boolean' ? parsed.timer_running : existing?.timerRunning || false,
          remainingSeconds: typeof parsed.remaining_seconds === 'number' ? parsed.remaining_seconds : existing?.remainingSeconds || 0,
          activeMode: sanitizeText(parsed.active_mode, 24, existing?.activeMode || ''),
          lastAck: 'Beacon v3.0',
          lastError: undefined,
          lastSeenUtc: Math.floor(Date.now() / 1000),
        };
        fleetRoster.set(rinfo.address, rec);
        if (isNew) saveRosterToDisk();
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
startUdpBeaconReceiver();

// ---------------------------------------------------------------------------
// Fleet Control Tower REST API (100% Real Sockets, ARP/DNS & Persistence)
// ---------------------------------------------------------------------------
app.get('/api/fleet/roster', (_req, res) => {
  res.json({
    ok: true,
    count: fleetRoster.size,
    hosts: Array.from(fleetRoster.values()),
    localInterface: detectLocalInterface(),
    beaconListenerActive,
    beaconPort: DEFAULT_BEACON_PORT,
    tcpPort: DEFAULT_TCP_PORT,
  });
});

// Runtime site security & commercial license endpoints (never leaks stored secrets)
app.get('/api/fleet/security', (_req, res) => {
  const info = getRuntimeSiteSecret();
  res.json({ ok: true, configured: info.secret.length >= 8, source: info.source });
});

app.post('/api/fleet/security', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const nextSecret = sanitizeText(body.siteSecret, 128, '');
  if (nextSecret.length < 8) {
    res.status(400).json({ ok: false, message: 'Site Secret은 최소 8자 이상이어야 합니다.' });
    return;
  }
  updateRuntimeSiteSecret(nextSecret);
  res.json({ ok: true, configured: true, source: 'runtime' });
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
  let remainingSeconds = existing?.remainingSeconds ?? 0;
  let activeMode = existing?.activeMode;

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
        if (typeof qres.ackJson.rules_count === 'number') rulesCount = qres.ackJson.rules_count;
        if (typeof qres.ackJson.timer_running === 'boolean') timerRunning = qres.ackJson.timer_running;
        if (typeof qres.ackJson.remaining_seconds === 'number') remainingSeconds = qres.ackJson.remaining_seconds;
        if (typeof qres.ackJson.active_mode === 'string') activeMode = qres.ackJson.active_mode;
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
    mac,
    group: sanitizeText(body.group, 48, existing?.group || 'Default'),
    row: Number.isInteger(body.row) && Number(body.row) > 0 ? Number(body.row) : existing?.row || Math.floor((nextIdx - 1) / 10) + 1,
    col: Number.isInteger(body.col) && Number(body.col) > 0 ? Number(body.col) : existing?.col || ((nextIdx - 1) % 10) + 1,
    memo: sanitizeText(body.memo, 120, existing?.memo || ''),
    isSelf: typeof body.isSelf === 'boolean' ? body.isSelf : existing?.isSelf || false,
    status,
    latencyMs,
    rulesCount,
    timerRunning,
    remainingSeconds,
    activeMode,
    lastAck,
    lastError,
    lastSeenUtc: status === 'online' ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
  };

  fleetRoster.set(ip, record);
  saveRosterToDisk();
  res.json({ ok: true, host: record, count: fleetRoster.size });
});

app.post('/api/fleet/import', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawList = Array.isArray(body.hosts) ? body.hosts : [];
  const replace = Boolean(body.replace);
  if (replace) fleetRoster.clear();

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
      status: 'offline',
      rulesCount: existing?.rulesCount ?? 0,
      lastAck: 'CSV Registered (Unverified)',
    };
    fleetRoster.set(ip, host);
    imported.push(host);
  }
  saveRosterToDisk();
  res.json({ ok: true, importedCount: imported.length, hosts: Array.from(fleetRoster.values()) });
});

app.delete('/api/fleet/host', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  if (body.clearAll === true) {
    fleetRoster.clear();
    saveRosterToDisk();
    res.json({ ok: true, removed: -1, count: 0 });
    return;
  }
  const ips = Array.isArray(body.ips) ? body.ips : [];
  let removed = 0;
  for (const ip of ips) {
    if (isValidIpv4(ip) && fleetRoster.delete(ip.trim())) {
      removed += 1;
    }
  }
  saveRosterToDisk();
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
        if (typeof qres.ackJson.remaining_seconds === 'number') rec.remainingSeconds = qres.ackJson.remaining_seconds;
        if (typeof qres.ackJson.active_mode === 'string') rec.activeMode = qres.ackJson.active_mode;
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
  saveRosterToDisk();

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
      remainingSeconds:
        ack.ackJson && typeof ack.ackJson.remaining_seconds === 'number'
          ? ack.ackJson.remaining_seconds
          : 0,
      activeMode:
        ack.ackJson && typeof ack.ackJson.active_mode === 'string'
          ? ack.ackJson.active_mode
          : existing?.activeMode,
      lastAck: ack.ok ? 'Poll OK' : 'Offline',
      lastError: ack.ok ? undefined : ack.message,
      lastSeenUtc: ack.ok ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
    };
    fleetRoster.set(ip, next);
    if (ack.ok) online += 1;
    else offline += 1;
    return {
      ip,
      ok: ack.ok,
      latencyMs: ack.latencyMs,
      message: ack.message,
      host: next,
    };
  });

  saveRosterToDisk();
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
  const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

  let wireType = 'command';
  if (kind === 'poll') wireType = 'query_status';
  else if (kind === 'profile') wireType = 'add_rules';
  else if (kind === 'clear') wireType = 'clear_rules';

  const payloadObj: Record<string, unknown> = {
    type: wireType,
    cmd,
    rule_name: ruleName,
    rules_added: rulesAdded,
  };

  const results = await runPool(targets, 24, async ip => {
    const existing = fleetRoster.get(ip);
    const port = existing?.port || DEFAULT_TCP_PORT;
    const ack = await sendTcpCommandV3(ip, port, payloadObj, secret, 2200);
    return { ip, ack };
  });

  let succeeded = 0;
  let failed = 0;
  const itemSummaries = results.map(({ ip, ack }) => {
    const existing = fleetRoster.get(ip);
    const powersOff = kind === 'power' && (cmd === 'shutdown' || cmd === 'sleep');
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
      status: ack.ok ? (powersOff ? 'offline' : 'online') : 'failed',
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
      lastAck: ack.ok ? ack.message : 'ERR',
      lastError: ack.ok ? undefined : ack.message,
      lastSeenUtc: ack.ok ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
    };
    fleetRoster.set(ip, next);
    if (ack.ok) succeeded += 1;
    else failed += 1;
    return {
      ip,
      ok: ack.ok,
      latencyMs: ack.latencyMs,
      message: ack.message,
      host: next,
    };
  });

  saveRosterToDisk();
  res.json({
    ok: true,
    total: targets.length,
    succeeded,
    failed,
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

  let sent = 0;
  const results: { ip: string; mac: string; ok: boolean; error?: string }[] = [];
  for (let i = 0; i < targets.length; i++) {
    const entry = (targets[i] || {}) as Record<string, unknown>;
    const ip = isAllowedLanIpv4(entry.ip) ? entry.ip.trim() : '';
    const mac = normalizeMac(entry.mac) || (ip ? fleetRoster.get(ip)?.mac || '' : '');
    if (!mac) {
      results.push({ ip, mac: '', ok: false, error: 'Missing or invalid MAC' });
    } else {
      // Derive directed subnet broadcast (e.g. x.y.z.255) when LAN ip available, otherwise global 255.255.255.255
      const bcast = ip ? `${ip.split('.').slice(0, 3).join('.')}.255` : '255.255.255.255';
      const r = await sendWolUdpPacket(mac, bcast, 9);
      if (bcast !== '255.255.255.255') {
        await sendWolUdpPacket(mac, '255.255.255.255', 9);
      }
      if (r.ok) {
        sent += 1;
        if (ip && fleetRoster.has(ip)) {
          const cur = fleetRoster.get(ip)!;
          cur.lastAck = `WOL Sent (${stepMs}ms)`;
          cur.lastError = undefined;
          fleetRoster.set(ip, cur);
        }
      }
      results.push({ ip, mac, ok: r.ok, error: r.error });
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

  let online = true;
  let latency = 0;
  try {
    const start = Date.now();
    await fetch('https://www.google.com', { method: 'HEAD', signal: AbortSignal.timeout(1000) });
    latency = Date.now() - start;
  } catch {
    online = false;
  }

  let batteryLevel = 100;
  let batteryCharging = true;
  let batteryStatusText = 'AC Power Connected';
  try {
    if (process.platform === 'linux' && fs.existsSync('/sys/class/power_supply/BAT0/capacity')) {
      const cap = fs.readFileSync('/sys/class/power_supply/BAT0/capacity', 'utf8').trim();
      const status = fs.readFileSync('/sys/class/power_supply/BAT0/status', 'utf8').trim();
      batteryLevel = parseInt(cap, 10) || 100;
      batteryCharging = status.toLowerCase() === 'charging' || status.toLowerCase() === 'full';
      batteryStatusText = status;
    }
  } catch {
    // Graceful fallback
  }

  res.json({
    cpu,
    memory: { total: totalMem, free: freeMem, used: usedMem, pct: memoryPct },
    disk: { total: diskTotal, free: diskFree, used: diskUsed, pct: diskPct },
    network: { online, latency },
    battery: { level: batteryLevel, charging: batteryCharging, statusText: batteryStatusText },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
