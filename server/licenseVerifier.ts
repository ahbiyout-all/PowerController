import crypto from 'crypto';

export interface ServerLicenseVerification {
  valid: boolean;
  tier: 'TRIAL' | 'PRO' | 'ENTERPRISE';
  maxSeats: number;
  boundHwid: string;
  expiresAt: string;
  licenseKey: string;
  statusMessage: string;
}

/**
 * Generates an HMAC-SHA256 signed PCR3 commercial demo license key bound to hwid (or ANY).
 */
export function issueCommercialDemoKeyServer(
  tierRaw: string,
  hwidRaw: string,
  signingSecret: string
): { ok: true; licenseKey: string } | { ok: false; message: string } {
  const tierNorm = tierRaw.trim().toUpperCase();
  const hwidUpper = hwidRaw.trim().toUpperCase();
  const hwidPart = hwidUpper === 'ANY' ? 'ANY' : hwidUpper.replace(/[^0-9A-Z]/g, '');
  if (!hwidPart) {
    return { ok: false, message: 'Invalid HWID' };
  }
  const tierCode = tierNorm === 'ENTERPRISE' ? 'ENT' : tierNorm === 'TRIAL' ? 'TRL' : 'PRO';
  const maxSeats = tierCode === 'ENT' ? 0 : tierCode === 'TRL' ? 5 : 50;
  const exp = tierCode === 'ENT' ? 'PERPETUAL' : '20271231';
  const canonical = `PCR3-${tierCode}-${maxSeats}-${exp}-${hwidPart}`;
  const sig = crypto
    .createHmac('sha256', Buffer.from(signingSecret, 'utf8'))
    .update(canonical, 'utf8')
    .digest('hex')
    .toUpperCase()
    .slice(0, 24);
  return { ok: true, licenseKey: `${canonical}-${sig}` };
}

/**
 * Verifies a PCR3 commercial license key using constant-time HMAC-SHA256 and HWID/expiry checks.
 */
export function validateCommercialLicenseKeyServer(
  rawKey: string,
  localHwid: string,
  signingSecret: string,
  now = new Date()
): ServerLicenseVerification {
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
  const tier =
    tierCode === 'PRO'
      ? 'PRO'
      : tierCode === 'ENT'
      ? 'ENTERPRISE'
      : tierCode === 'TRL'
      ? 'TRIAL'
      : null;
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
    const today =
      now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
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
