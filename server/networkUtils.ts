import net from 'net';
import dgram from 'dgram';

export const DEFAULT_NETWORK_TCP_PORT = 9988;

export function isValidIpv4(ip: unknown): ip is string {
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
export function isAllowedLanIpv4(ip: unknown): ip is string {
  if (!isValidIpv4(ip)) return false;
  const [a, b] = ip.trim().split('.').map(Number);
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  return false;
}

export function ipToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function intToIp(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export function expandIpv4Range(startIp: string, endIp: string, maxHosts = 254): string[] {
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

export function normalizeMac(mac: unknown): string {
  if (typeof mac !== 'string') return '';
  const hex = mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  if (hex.length !== 12) return '';
  return hex.match(/.{2}/g)!.join(':');
}

export function sanitizeText(val: unknown, maxLen = 64, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const clean = val.replace(/[\x00-\x1f\x7f]/g, '').trim();
  return clean ? clean.slice(0, maxLen) : fallback;
}

export function choosePreferredHostname(
  current: string | undefined,
  incoming: unknown,
  ip: string
): string {
  const curClean = sanitizeText(current, 64, '');
  const incClean = sanitizeText(incoming, 64, '');
  if (incClean) {
    const currentWeak = !curClean || curClean === ip || curClean.includes('\uFFFD');
    const incomingClean = incClean !== ip && !incClean.includes('\uFFFD');
    if (incomingClean || currentWeak) {
      return incClean;
    }
  }
  return curClean || ip;
}

export function isIpInSubnet(ip: string, subnetIp: string, netmask: string): boolean {
  if (!isValidIpv4(ip) || !isValidIpv4(subnetIp) || !isValidIpv4(netmask)) return false;
  const maskInt = ipToInt(netmask);
  if (maskInt === 0) return false;
  return ((ipToInt(ip) & maskInt) >>> 0) === ((ipToInt(subnetIp) & maskInt) >>> 0);
}

export function parsePort(val: unknown, fallback = DEFAULT_NETWORK_TCP_PORT): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return fallback;
  return n;
}

export function buildWolMagicPacket(mac: string): Buffer | null {
  const clean = normalizeMac(mac);
  if (!clean) return null;
  const macBytes = Buffer.from(clean.replace(/:/g, ''), 'hex');
  const packet = Buffer.allocUnsafe(102);
  packet.fill(0xff, 0, 6);
  for (let i = 0; i < 16; i++) {
    macBytes.copy(packet, 6 + i * 6);
  }
  return packet;
}

export function sendWolUdpPacket(
  mac: string,
  broadcastIp: string,
  port = 9
): Promise<{ ok: boolean; error?: string }> {
  return new Promise(resolve => {
    const packet = buildWolMagicPacket(mac);
    if (!packet) {
      resolve({ ok: false, error: 'Invalid MAC address' });
      return;
    }
    if (!isValidIpv4(broadcastIp)) {
      resolve({ ok: false, error: 'Invalid broadcast IPv4' });
      return;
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
