import os from 'os';
import fs from 'fs';
import net from 'net';
import dgram from 'dgram';
import crypto from 'crypto';
import dns from 'dns/promises';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
  buildEnvelopeV3,
} from '../src/utils/protocolV3';
import type { EnvelopeV3 } from '../src/types';
import {
  intToIp,
  ipToInt,
  isAllowedLanIpv4,
  isIpInSubnet,
  isValidIpv4,
  normalizeMac,
} from './networkUtils';

const execFileAsync = promisify(execFile);

export interface EnvelopeVerifierV3 {
  verifyAndUnseal(
    raw: string,
    siteSecret: string
  ): { ok: boolean; error?: string; env?: EnvelopeV3; plaintext?: string };
}

export interface TcpJsonResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  ackJson?: Record<string, unknown>;
}

export interface LocalInterfaceDetails {
  ip: string;
  mac: string;
  hostname: string;
}

export interface SubnetBroadcastEntry {
  ip: string;
  netmask: string;
  broadcastIp: string;
}

export interface AdapterCandidate {
  name: string;
  ip: string;
  netmask: string;
  broadcastIp: string;
  mac: string;
  hasGateway: boolean;
  isVirtual: boolean;
}

const VIRTUAL_INTERFACE_SUBSTRINGS = [
  'vethernet', 'wsl', 'hyper-v', 'default switch',
  'virtualbox', 'vbox', 'host-only',
  'vmware', 'vmnet',
  'docker', 'podman', 'virbr', 'veth', 'cni', 'flannel', 'calico',
  'loopback', 'npcap', 'km-test', 'teredo', 'isatap', '6to4', 'ip-https',
  'wintun', 'wireguard', 'tailscale', 'zerotier', 'hamachi', 'radmin',
  'tap-windows', 'openvpn', 'anyconnect', 'nordlynx', 'mullvad', 'cloudflare',
  'bluetooth', 'miniport', 'virtual adapter', 'virtual ethernet',
];

const VIRTUAL_INTERFACE_TOKEN_PREFIXES = [
  'br-', 'veth', 'virbr', 'docker', 'tun', 'tap', 'wg', 'zt', 'vmnet', 'vboxnet',
];

export function isVirtualInterfaceName(name: string): boolean {
  if (!name) return false;
  const low = name.toLowerCase();
  if (VIRTUAL_INTERFACE_SUBSTRINGS.some(kw => low.includes(kw))) return true;
  const tokens = low.split(/[\s|/,]+/).filter(Boolean);
  return tokens.some(tok => tok === 'lo' || VIRTUAL_INTERFACE_TOKEN_PREFIXES.some(pf => tok.startsWith(pf)));
}

export function scoreAdapterCandidate(cand: AdapterCandidate): number {
  if (!isValidIpv4(cand.ip)) return -10000;
  if (cand.ip.startsWith('127.') || cand.ip.startsWith('169.254.') || cand.ip === '0.0.0.0') {
    return -1000;
  }
  let score = 0;
  if (!cand.isVirtual && !isVirtualInterfaceName(cand.name)) score += 1000;
  if (cand.hasGateway) score += 500;
  if (cand.ip.startsWith('192.168.') || cand.ip.startsWith('10.')) score += 120;
  else if (isAllowedLanIpv4(cand.ip)) score += 100;
  if (cand.mac && cand.mac !== '00:00:00:00:00:00') score += 10;
  return score;
}

export function selectPreferredInterface(
  candidates: AdapterCandidate[],
  hostname = os.hostname() || 'localhost'
): LocalInterfaceDetails {
  let best: AdapterCandidate | null = null;
  let bestScore = -999999;
  for (const cand of candidates) {
    const score = scoreAdapterCandidate(cand);
    if (score > bestScore && score > -100) {
      bestScore = score;
      best = cand;
    }
  }
  if (best) {
    return { ip: best.ip, mac: best.mac, hostname: hostname || 'localhost' };
  }
  return { ip: '127.0.0.1', mac: '', hostname: hostname || 'localhost' };
}

export function selectActiveSubnetBroadcasts(candidates: AdapterCandidate[]): SubnetBroadcastEntry[] {
  const out: SubnetBroadcastEntry[] = [];
  const seen = new Set<string>();
  let anyNonVirtual = false;
  let anyNonVirtualGateway = false;
  for (const c of candidates) {
    if (scoreAdapterCandidate(c) < 0) continue;
    const virt = c.isVirtual || isVirtualInterfaceName(c.name);
    if (!virt) {
      anyNonVirtual = true;
      if (c.hasGateway) anyNonVirtualGateway = true;
    }
  }
  for (const c of candidates) {
    if (scoreAdapterCandidate(c) < 0) continue;
    const virt = c.isVirtual || isVirtualInterfaceName(c.name);
    if (anyNonVirtual && virt) continue;
    if (anyNonVirtualGateway && !c.hasGateway) continue;
    const mask = c.netmask && isValidIpv4(c.netmask) ? c.netmask : '255.255.255.0';
    const bcast =
      c.broadcastIp && isValidIpv4(c.broadcastIp)
        ? c.broadcastIp
        : intToIp(((ipToInt(c.ip) | (~ipToInt(mask) >>> 0)) >>> 0));
    if (!seen.has(bcast)) {
      seen.add(bcast);
      out.push({ ip: c.ip, netmask: mask, broadcastIp: bcast });
    }
  }
  if (!seen.has('255.255.255.255')) {
    out.push({ ip: '0.0.0.0', netmask: '0.0.0.0', broadcastIp: '255.255.255.255' });
  }
  return out;
}

export function isIpInActiveLanSubnets(ip: string, subnets: SubnetBroadcastEntry[]): boolean {
  if (!isAllowedLanIpv4(ip) || ip.startsWith('127.')) return false;
  for (const sn of subnets) {
    if (sn.ip === '0.0.0.0' || sn.netmask === '0.0.0.0') continue;
    if (isIpInSubnet(ip, sn.ip, sn.netmask)) return true;
  }
  return false;
}

function getDefaultGatewayInterfaces(): Set<string> {
  const set = new Set<string>();
  if (process.platform === 'linux' && fs.existsSync('/proc/net/route')) {
    try {
      const lines = fs.readFileSync('/proc/net/route', 'utf8').split(/\r?\n/).slice(1);
      for (const line of lines) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 2 && cols[1] === '00000000' && cols[0]) {
          set.add(cols[0]);
        }
      }
    } catch {
      // Ignore proc route read errors
    }
  }
  return set;
}

function collectAdapterCandidates(): AdapterCandidate[] {
  const nets = os.networkInterfaces();
  const gwIfaces = getDefaultGatewayInterfaces();
  const out: AdapterCandidate[] = [];
  for (const [ifName, entries] of Object.entries(nets)) {
    if (!entries) continue;
    const isVirtual = isVirtualInterfaceName(ifName);
    const hasGateway = gwIfaces.has(ifName);
    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal || !info.address) continue;
      if (info.address.startsWith('127.') || info.address.startsWith('169.254.')) continue;
      const mask = info.netmask && isValidIpv4(info.netmask) ? info.netmask : '255.255.255.0';
      const bcast = intToIp(((ipToInt(info.address) | (~ipToInt(mask) >>> 0)) >>> 0));
      out.push({
        name: ifName,
        ip: info.address,
        netmask: mask,
        broadcastIp: bcast,
        mac: normalizeMac(info.mac),
        hasGateway,
        isVirtual,
      });
    }
  }
  return out;
}

export function detectLocalInterface(): LocalInterfaceDetails {
  const hostname = os.hostname() || 'localhost';
  return selectPreferredInterface(collectAdapterCandidates(), hostname);
}

export function serverHwid(): string {
  const nic = detectLocalInterface();
  const digest = crypto.createHash('sha256').update(`${os.hostname()}|${nic.mac || nic.ip}`).digest('hex').toUpperCase();
  return `PC30-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`;
}

export async function lookupArpTable(): Promise<Map<string, string>> {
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

export async function resolveHostnameSafe(ip: string): Promise<string> {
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

export function probeTcpPort(
  ip: string,
  port: number,
  timeoutMs = 400
): Promise<{ reachable: boolean; latencyMs: number; error?: string }> {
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

export function sendTcpCommandV3(
  ip: string,
  port: number,
  plaintextObj: Record<string, unknown>,
  siteSecret: string,
  replayGuard: EnvelopeVerifierV3,
  senderId: string,
  timeoutMs = 2200
): Promise<TcpJsonResult> {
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
      const env = buildEnvelopeV3(JSON.stringify(plaintextObj), siteSecret, senderId, ip);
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
        const verified = replayGuard.verifyAndUnseal(line, siteSecret);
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
          const verified = replayGuard.verifyAndUnseal(recvBuf.trim(), siteSecret);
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

export function enumerateSubnetBroadcasts(): SubnetBroadcastEntry[] {
  return selectActiveSubnetBroadcasts(collectAdapterCandidates());
}

export async function runPool<T, R>(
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

export function sendUdpRaw(ip: string, port: number, payload: string): Promise<boolean> {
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

export function sendRawTcpJson(
  ip: string,
  port: number,
  payloadObj: Record<string, unknown>,
  timeoutMs = 1800
): Promise<TcpJsonResult> {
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
