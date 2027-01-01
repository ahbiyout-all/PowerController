import crypto from 'crypto';

export interface AesGcmEnvelopeV31 {
  proto_ver: '3.1';
  alg: 'aes-256-gcm';
  msg_id: string;
  timestamp: number;
  sender_hwid: string;
  target_ip: string;
  iv_b64: string;
  tag_b64: string;
  ciphertext_b64: string;
}

const KEY_DERIVE_INFO = Buffer.from('powercontroller-v3.1-aes-256-gcm', 'utf8');

function deriveAes256Key(sharedSecret: string, salt: Buffer): Buffer {
  const key = crypto.hkdfSync('sha256', Buffer.from(sharedSecret, 'utf8'), salt, KEY_DERIVE_INFO, 32);
  return Buffer.from(key);
}

/**
 * Opt-in Protocol v3.1 helper module (NOT yet negotiated on live TCP/UDP v3.0 wire transport
 * to preserve cross-language compatibility with existing C++20 agents).
 * Encrypts UTF-8 JSON plaintext using standard AES-256-GCM with HKDF-SHA256 key derivation
 * and AAD binding over protocol metadata (proto_ver, msg_id, timestamp, sender_hwid, target_ip).
 */
export function buildEnvelopeV31Gcm(
  plaintextJson: string,
  siteSecret: string,
  senderHwid: string,
  targetIp: string,
  overrideTimestamp?: number
): AesGcmEnvelopeV31 {
  const msg_id = crypto.randomBytes(16).toString('hex');
  const timestamp = overrideTimestamp ?? Math.floor(Date.now() / 1000);
  const iv = crypto.randomBytes(12);
  const key = deriveAes256Key(siteSecret, iv);
  const aad = Buffer.from(`3.1|aes-256-gcm|${msg_id}|${timestamp}|${senderHwid}|${targetIp}`, 'utf8');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintextJson, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    proto_ver: '3.1',
    alg: 'aes-256-gcm',
    msg_id,
    timestamp,
    sender_hwid: senderHwid,
    target_ip: targetIp,
    iv_b64: iv.toString('base64'),
    tag_b64: tag.toString('base64'),
    ciphertext_b64: encrypted.toString('base64'),
  };
}

/**
 * Verifies AES-256-GCM authentication tag, timestamp window, and AAD metadata,
 * returning the decrypted UTF-8 plaintext on success.
 */
export function verifyAndUnsealEnvelopeV31Gcm(
  env: Partial<AesGcmEnvelopeV31>,
  siteSecret: string,
  options?: { maxClockSkewSec?: number; overrideNowUtc?: number }
): { ok: boolean; plaintextJson?: string; error?: string } {
  if (!env || env.proto_ver !== '3.1' || env.alg !== 'aes-256-gcm') {
    return { ok: false, error: 'Unsupported protocol or algorithm (expected 3.1 / aes-256-gcm)' };
  }
  if (
    typeof env.msg_id !== 'string' ||
    env.msg_id.length < 16 ||
    typeof env.timestamp !== 'number' ||
    !Number.isFinite(env.timestamp) ||
    typeof env.sender_hwid !== 'string' ||
    typeof env.target_ip !== 'string' ||
    typeof env.iv_b64 !== 'string' ||
    typeof env.tag_b64 !== 'string' ||
    typeof env.ciphertext_b64 !== 'string'
  ) {
    return { ok: false, error: 'Malformed AES-256-GCM envelope fields' };
  }
  const maxSkew = options?.maxClockSkewSec ?? 300;
  const nowUtc = options?.overrideNowUtc ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowUtc - env.timestamp) > maxSkew) {
    return { ok: false, error: `Timestamp outside +/-${maxSkew}s anti-replay window` };
  }

  try {
    const iv = Buffer.from(env.iv_b64, 'base64');
    const tag = Buffer.from(env.tag_b64, 'base64');
    const ct = Buffer.from(env.ciphertext_b64, 'base64');
    if (iv.length !== 12 || tag.length !== 16) {
      return { ok: false, error: 'Invalid IV or authentication tag length' };
    }
    const key = deriveAes256Key(siteSecret, iv);
    const aad = Buffer.from(
      `3.1|aes-256-gcm|${env.msg_id}|${env.timestamp}|${env.sender_hwid}|${env.target_ip}`,
      'utf8'
    );
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
    return { ok: true, plaintextJson: pt.toString('utf8') };
  } catch {
    return { ok: false, error: 'AES-256-GCM authentication or decryption failed' };
  }
}
