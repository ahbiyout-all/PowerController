import crypto from 'crypto';

export interface ServerLicenseVerification {
  valid: boolean;
  tier: 'TRIAL' | 'PRO' | 'ENTERPRISE';
  maxSeats: number;
  boundHwid: string;
  expiresAt: string;
  licenseKey: string;
  statusMessage: string;
  scheme?: 'PCR4-ED25519' | 'PCR3-HMAC';
}

function normalizePemPublicKey(rawPem: string): string {
  return rawPem.replace(/\\n/g, '\n').trim();
}

function resolveTierCode(tierCode: string): 'TRIAL' | 'PRO' | 'ENTERPRISE' | null {
  if (tierCode === 'PRO') return 'PRO';
  if (tierCode === 'ENT') return 'ENTERPRISE';
  if (tierCode === 'TRL') return 'TRIAL';
  return null;
}

function validateHwidAndExpiry(
  hwidPart: string,
  expStr: string,
  localHwid: string,
  now: Date
): { ok: true; boundHwid: string; expiresAt: string } | { ok: false; message: string } {
  if (hwidPart !== 'ANY') {
    const localCompact = localHwid.replace(/-/g, '').toUpperCase();
    if (
      localCompact.length !== hwidPart.length ||
      !crypto.timingSafeEqual(Buffer.from(localCompact, 'utf8'), Buffer.from(hwidPart, 'utf8'))
    ) {
      return {
        ok: false,
        message: 'HWID mismatch: license key is bound to another machine',
      };
    }
  }
  let expiresAt = 'PERPETUAL';
  if (expStr !== 'PERPETUAL') {
    if (!/^\d{8}$/.test(expStr)) {
      return { ok: false, message: 'Invalid expiration date format' };
    }
    const today =
      now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
    if (today > Number.parseInt(expStr, 10)) {
      return { ok: false, message: 'License key has expired' };
    }
    expiresAt = `${expStr.slice(0, 4)}-${expStr.slice(4, 6)}-${expStr.slice(6, 8)}`;
  }
  return { ok: true, boundHwid: hwidPart === 'ANY' ? 'ANY' : localHwid, expiresAt };
}

/**
 * Verifies an asymmetric Ed25519 PCR4 commercial license key using only a public key (PEM SPKI).
 * Format: PCR4-<TRL|PRO|ENT>-<SEATS>-<YYYYMMDD|PERPETUAL>-<HWID_COMPACT|ANY>-<SIG_BASE64URL>
 */
export function validateEd25519LicenseKeyServer(
  rawKey: string,
  localHwid: string,
  publicKeyPem: string,
  now = new Date()
): ServerLicenseVerification {
  const trimmed = rawKey.trim();
  const match = /^([A-Za-z0-9]+)-([A-Za-z0-9]+)-(\d+)-([A-Za-z0-9]+)-([A-Za-z0-9]+)-([A-Za-z0-9_-]+)$/.exec(trimmed);
  if (!match || match[1].toUpperCase() !== 'PCR4') {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid PCR4 license key format',
      scheme: 'PCR4-ED25519',
    };
  }
  const pem = normalizePemPublicKey(publicKeyPem);
  if (!pem) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage:
        'Ed25519 public key (POWERCONTROLLER_LICENSE_PUBLIC_KEY) is not configured on the server',
      scheme: 'PCR4-ED25519',
    };
  }

  const tierCode = match[2].toUpperCase();
  const seatsStr = match[3];
  const expStr = match[4].toUpperCase();
  const hwidPart = match[5].toUpperCase();
  const sigB64Url = match[6];

  if (!/^[A-Za-z0-9_-]{80,96}$/.test(sigB64Url)) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid Ed25519 signature encoding',
      scheme: 'PCR4-ED25519',
    };
  }

  const canonical = `PCR4-${tierCode}-${seatsStr}-${expStr}-${hwidPart}`;
  let sigOk = false;
  try {
    const pubKey = crypto.createPublicKey(pem);
    const sigBuf = Buffer.from(sigB64Url, 'base64url');
    sigOk = sigBuf.length === 64 && crypto.verify(null, Buffer.from(canonical, 'utf8'), pubKey, sigBuf);
  } catch {
    sigOk = false;
  }
  if (!sigOk) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Ed25519 license signature verification failed',
      scheme: 'PCR4-ED25519',
    };
  }

  const tier = resolveTierCode(tierCode);
  if (!tier || !/^\d+$/.test(seatsStr)) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid license tier or seat quota',
      scheme: 'PCR4-ED25519',
    };
  }
  const maxSeats = Number.parseInt(seatsStr, 10);
  const check = validateHwidAndExpiry(hwidPart, expStr, localHwid, now);
  if (check.ok === false) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: check.message,
      scheme: 'PCR4-ED25519',
    };
  }

  return {
    valid: true,
    tier,
    maxSeats,
    boundHwid: check.boundHwid,
    expiresAt: check.expiresAt,
    licenseKey: `${canonical}-${sigB64Url}`,
    statusMessage: `${tier} Ed25519 license verified (${maxSeats === 0 ? 'Unlimited seats' : `${maxSeats} seats`})`,
    scheme: 'PCR4-ED25519',
  };
}

/**
 * Verifies either an asymmetric Ed25519 PCR4 license key (preferred) or a legacy
 * PCR3 constant-time HMAC-SHA256 license key with HWID and expiry checks.
 */
export function validateCommercialLicenseKeyServer(
  rawKey: string,
  localHwid: string,
  signingSecret: string,
  now = new Date(),
  ed25519PublicKeyPem = process.env.POWERCONTROLLER_LICENSE_PUBLIC_KEY || ''
): ServerLicenseVerification {
  const trimmed = rawKey.trim();
  if (trimmed.toUpperCase().startsWith('PCR4-')) {
    return validateEd25519LicenseKeyServer(trimmed, localHwid, ed25519PublicKeyPem, now);
  }

  const clean = trimmed.toUpperCase();
  const parts = clean.split('-');
  if (parts.length !== 6 || parts[0] !== 'PCR3') {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid license key format (expected PCR4-... or PCR3-...)',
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
    .createHmac('sha256', Buffer.from(signingSecret, 'utf8'))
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
  const tier = resolveTierCode(tierCode);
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
  const check = validateHwidAndExpiry(hwidPart, expStr, localHwid, now);
  if (check.ok === false) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: 5,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: check.message,
    };
  }
  return {
    valid: true,
    tier,
    maxSeats,
    boundHwid: check.boundHwid,
    expiresAt: check.expiresAt,
    licenseKey: clean,
    statusMessage: `${tier} license verified (${maxSeats === 0 ? 'Unlimited seats' : `${maxSeats} seats`})`,
    scheme: 'PCR3-HMAC',
  };
}
