import { EnvelopeV3, ReplayGuardStats, VerifyStatusV3 } from '../types';

/**
 * Pure synchronous TypeScript Commercial v3.0 Crypto & Anti-Replay Engine.
 * Byte-for-byte compatible with C++20 pc_v3::CryptoV3 and pc_v3::ReplayGuard.
 */

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function utf8ToBytes(str: string): Uint8Array {
  return textEncoder.encode(str);
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLenHi = Math.floor((data.length * 8) / 0x100000000);
  const bitLenLo = (data.length * 8) >>> 0;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, bitLenHi, false);
  dv.setUint32(paddedLen - 4, bitLenLo, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = H[0], b = H[1], c = H[2], d = H[3];
    let e = H[4], f = H[5], g = H[6], h = H[7];

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outDv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    outDv.setUint32(i * 4, H[i], false);
  }
  return out;
}

export function sha256Hex(str: string): string {
  return bytesToHex(sha256Bytes(utf8ToBytes(str)));
}

export function hmacSha256Bytes(key: string, data: Uint8Array): Uint8Array {
  const keyRaw = utf8ToBytes(key);
  const keyBlock = new Uint8Array(64);
  if (keyRaw.length > 64) {
    keyBlock.set(sha256Bytes(keyRaw));
  } else {
    keyBlock.set(keyRaw);
  }

  const ipad = new Uint8Array(64 + data.length);
  const opad = new Uint8Array(64 + 32);
  for (let i = 0; i < 64; i++) {
    ipad[i] = keyBlock[i] ^ 0x36;
    opad[i] = keyBlock[i] ^ 0x5c;
  }
  ipad.set(data, 64);
  const inner = sha256Bytes(ipad);
  opad.set(inner, 64);
  return sha256Bytes(opad);
}

export function hmacSha256Hex(key: string, data: string): string {
  return bytesToHex(hmacSha256Bytes(key, utf8ToBytes(data)));
}

export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  for (let i = 0; i < la.length; i++) {
    diff |= la.charCodeAt(i) ^ lb.charCodeAt(i);
  }
  return diff === 0;
}

function constantTimeBytesEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function randomBytes(len: number): Uint8Array {
  const arr = new Uint8Array(len);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < len; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return arr;
}

export function base64EncodeBytes(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function base64DecodeBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function deriveKeystream(secret: string, salt: Uint8Array, length: number): Uint8Array {
  const secretBytes = utf8ToBytes(secret);
  const out = new Uint8Array(length);
  let offset = 0;
  let counter = 1;
  while (offset < length) {
    const blockIn = new Uint8Array(secretBytes.length + 16 + 4);
    blockIn.set(secretBytes, 0);
    blockIn.set(salt, secretBytes.length);
    const cPos = secretBytes.length + 16;
    blockIn[cPos] = counter & 0xff;
    blockIn[cPos + 1] = (counter >>> 8) & 0xff;
    blockIn[cPos + 2] = (counter >>> 16) & 0xff;
    blockIn[cPos + 3] = (counter >>> 24) & 0xff;
    const digest = sha256Bytes(blockIn);
    const chunk = Math.min(digest.length, length - offset);
    out.set(digest.subarray(0, chunk), offset);
    offset += chunk;
    counter += 1;
  }
  return out;
}

export function sealPayloadV3(plaintext: string, siteSecret: string): string {
  const ptBytes = utf8ToBytes(plaintext);
  const salt = randomBytes(16);
  const tag = hmacSha256Bytes(siteSecret, ptBytes);
  const ks = deriveKeystream(siteSecret, salt, ptBytes.length);
  const envelope = new Uint8Array(16 + 32 + ptBytes.length);
  envelope.set(salt, 0);
  envelope.set(tag, 16);
  for (let i = 0; i < ptBytes.length; i++) {
    envelope[48 + i] = ptBytes[i] ^ ks[i];
  }
  return base64EncodeBytes(envelope);
}

export function unsealPayloadV3(sealedB64: string, siteSecret: string): string | null {
  const raw = base64DecodeBytes(sealedB64);
  if (!raw || raw.length < 48) return null;
  const salt = raw.subarray(0, 16);
  const expectedTag = raw.subarray(16, 48);
  const ct = raw.subarray(48);
  const ks = deriveKeystream(siteSecret, salt, ct.length);
  const pt = new Uint8Array(ct.length);
  for (let i = 0; i < ct.length; i++) {
    pt[i] = ct[i] ^ ks[i];
  }
  const actualTag = hmacSha256Bytes(siteSecret, pt);
  if (!constantTimeBytesEquals(expectedTag, actualTag)) return null;
  return textDecoder.decode(pt);
}

function jsonEscape(str: string): string {
  return JSON.stringify(str).slice(1, -1);
}

export function canonicalSigningStringV3(env: Omit<EnvelopeV3, 'hmac'> | EnvelopeV3): string {
  return `{"cipher_payload": "${jsonEscape(env.cipher_payload)}", "msg_id": "${jsonEscape(env.msg_id)}", "proto_ver": "${jsonEscape(env.proto_ver)}", "sender_hwid": "${jsonEscape(env.sender_hwid)}", "target_ip": "${jsonEscape(env.target_ip)}", "timestamp": ${env.timestamp}}`;
}

export function buildEnvelopeV3(
  plaintextJson: string,
  siteSecret: string,
  senderHwid: string,
  targetIp: string,
  overrideTimestamp?: number
): EnvelopeV3 {
  const msg_id = bytesToHex(randomBytes(16));
  const timestamp = overrideTimestamp ?? Math.floor(Date.now() / 1000);
  const cipher_payload = sealPayloadV3(plaintextJson, siteSecret);
  const base: Omit<EnvelopeV3, 'hmac'> = {
    proto_ver: '3.0',
    msg_id,
    timestamp,
    sender_hwid: senderHwid,
    target_ip: targetIp,
    cipher_payload,
  };
  const hmac = hmacSha256Hex(siteSecret, canonicalSigningStringV3(base));
  return { ...base, hmac };
}

export interface VerifyEnvelopeResult {
  ok: boolean;
  status: VerifyStatusV3;
  errorMessage: string;
  plaintextJson?: string;
}

export class ReplayGuardV3 {
  private seenNonces = new Map<string, number>();
  private blockedReplays = 0;
  private blockedInvalidHmac = 0;
  private verifiedCount = 0;

  constructor(
    private readonly maxClockSkewSec = 300,
    private readonly nonceTtlSec = 600,
    private readonly maxEntries = 8192
  ) {}

  private evictExpired(nowUtc: number) {
    for (const [nonce, ts] of this.seenNonces.entries()) {
      if (nowUtc - ts > this.nonceTtlSec || this.seenNonces.size > this.maxEntries) {
        this.seenNonces.delete(nonce);
      } else {
        break;
      }
    }
  }

  verifyAndUnseal(env: EnvelopeV3, siteSecret: string, overrideNowUtc?: number): VerifyEnvelopeResult {
    if (!env || typeof env !== 'object') {
      return { ok: false, status: 'INVALID_JSON', errorMessage: 'Malformed v3.0 envelope' };
    }
    if (env.proto_ver !== '3.0') {
      return {
        ok: false,
        status: 'UNSUPPORTED_PROTOCOL_VERSION',
        errorMessage: `Rejected: Commercial Protocol v3.0 required (got "${env.proto_ver || 'legacy'}")`,
      };
    }
    if (!env.hmac || env.hmac.length !== 64) {
      this.blockedInvalidHmac += 1;
      return {
        ok: false,
        status: 'MISSING_SIGNATURE',
        errorMessage: 'Rejected: Mandatory HMAC-SHA256 signature missing',
      };
    }
    const expected = hmacSha256Hex(siteSecret, canonicalSigningStringV3(env));
    if (!constantTimeEquals(expected, env.hmac)) {
      this.blockedInvalidHmac += 1;
      return {
        ok: false,
        status: 'INVALID_HMAC',
        errorMessage: 'Rejected: HMAC-SHA256 verification failed',
      };
    }

    const nowUtc = overrideNowUtc ?? Math.floor(Date.now() / 1000);
    if (Math.abs(nowUtc - env.timestamp) > this.maxClockSkewSec) {
      this.blockedReplays += 1;
      return {
        ok: false,
        status: 'TIMESTAMP_OUT_OF_WINDOW',
        errorMessage: `Rejected: Timestamp outside +/-${this.maxClockSkewSec}s anti-replay window`,
      };
    }

    if (!env.msg_id || env.msg_id.length < 16) {
      this.blockedReplays += 1;
      return {
        ok: false,
        status: 'REPLAY_DETECTED',
        errorMessage: 'Rejected: Invalid msg_id nonce',
      };
    }

    this.evictExpired(nowUtc);
    if (this.seenNonces.has(env.msg_id)) {
      this.blockedReplays += 1;
      return {
        ok: false,
        status: 'REPLAY_DETECTED',
        errorMessage: `Rejected: Replay attack blocked (duplicate nonce ${env.msg_id.slice(0, 12)}…)`,
      };
    }
    this.seenNonces.set(env.msg_id, nowUtc);

    const plaintext = unsealPayloadV3(env.cipher_payload, siteSecret);
    if (plaintext === null) {
      return {
        ok: false,
        status: 'DECRYPT_FAILED',
        errorMessage: 'Rejected: Encrypted payload integrity failure',
      };
    }
    this.verifiedCount += 1;
    return {
      ok: true,
      status: 'OK',
      errorMessage: 'Verified v3.0',
      plaintextJson: plaintext,
    };
  }

  getStats(): ReplayGuardStats {
    return {
      cachedNonces: this.seenNonces.size,
      blockedReplays: this.blockedReplays,
      blockedInvalidHmac: this.blockedInvalidHmac,
      verifiedCount: this.verifiedCount,
    };
  }

  clear() {
    this.seenNonces.clear();
    this.blockedReplays = 0;
    this.blockedInvalidHmac = 0;
    this.verifiedCount = 0;
  }
}
