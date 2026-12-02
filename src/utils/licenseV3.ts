import { LicenseInfo, LicenseTier, QuotaCheckResult } from '../types';
import { constantTimeEquals, hmacSha256Hex, sha256Hex } from './protocolV3';

/**
 * Commercial v3.0 HWID-Bound License Engine
 * Key Format: PCR3-<TRL|PRO|ENT>-<SEATS>-<YYYYMMDD|PERPETUAL>-<HWID_COMPACT|ANY>-<SIG24>
 * Byte-for-byte compatible with C++20 pc_v3::LicenseEngine.
 */

export const TRIAL_MAX_SEATS = 5;
export const PRO_MAX_SEATS = 50;
const VENDOR_SIGNING_SECRET = 'PCR3_VENDOR_ED_ROOT_SIGNING_2026_COM';
const HWID_STORAGE_KEY = 'powercontroller_v3_device_hwid';
const LICENSE_STORAGE_KEY = 'powercontroller_v3_license_key';

export function getOrCreateDeviceHwid(): string {
  try {
    const saved = localStorage.getItem(HWID_STORAGE_KEY);
    if (saved && /^PC30-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(saved)) {
      return saved;
    }
  } catch {}

  const seed =
    typeof navigator !== 'undefined'
      ? `${navigator.userAgent}|${navigator.platform}|${navigator.hardwareConcurrency || 4}|${Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}`
      : 'POWERCONTROLLER-NODE-HOST';
  const digest = sha256Hex(seed).toUpperCase();
  const hwid = `PC30-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`;
  try {
    localStorage.setItem(HWID_STORAGE_KEY, hwid);
  } catch {}
  return hwid;
}

export function currentUtcYyyyMmDd(): number {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  return y * 10000 + m * 100 + d;
}

export function createTrialLicense(hwid: string): LicenseInfo {
  return {
    valid: true,
    tier: 'TRIAL',
    maxSeats: TRIAL_MAX_SEATS,
    boundHwid: hwid,
    expiresAt: 'TRIAL-14D',
    licenseKey: '',
    statusMessage: 'Commercial Trial Edition active (up to 5 seats)',
  };
}

export function generateSignedLicenseKey(
  tier: LicenseTier,
  maxSeats: number,
  expiresYyyymmddOrPerpetual: string,
  targetHwid: string
): string {
  const tierCode = tier === 'PRO' ? 'PRO' : tier === 'ENTERPRISE' ? 'ENT' : 'TRL';
  let expNorm = expiresYyyymmddOrPerpetual.trim().toUpperCase();
  if (expNorm !== 'PERPETUAL') {
    const digits = expNorm.replace(/\D/g, '');
    expNorm = digits.length === 8 ? digits : '20271231';
  }
  const hwidNorm = targetHwid.trim().toUpperCase();
  const hwidPart = hwidNorm === 'ANY' ? 'ANY' : hwidNorm.replace(/-/g, '');
  const payload = `PCR3-${tierCode}-${maxSeats}-${expNorm}-${hwidPart}`;
  const sig = hmacSha256Hex(VENDOR_SIGNING_SECRET, payload).toUpperCase().slice(0, 24);
  return `${payload}-${sig}`;
}

export function validateLicenseKey(
  rawKey: string,
  localHwid: string,
  overrideTodayYyyyMmDd?: number
): LicenseInfo {
  const clean = rawKey.trim().toUpperCase();
  const parts = clean.split('-');
  if (parts.length !== 6 || parts[0] !== 'PCR3') {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid license key format (expected PCR3-...)',
    };
  }

  const [prefix, tierCode, seatsStr, expStr, hwidPart, sigPart] = parts;
  if (sigPart.length !== 24) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid license signature length',
    };
  }

  const canonical = `${prefix}-${tierCode}-${seatsStr}-${expStr}-${hwidPart}`;
  const expectedSig = hmacSha256Hex(VENDOR_SIGNING_SECRET, canonical).toUpperCase().slice(0, 24);
  if (!constantTimeEquals(expectedSig, sigPart)) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'License cryptographic signature verification failed',
    };
  }

  let tier: LicenseTier;
  if (tierCode === 'PRO') tier = 'PRO';
  else if (tierCode === 'ENT') tier = 'ENTERPRISE';
  else if (tierCode === 'TRL') tier = 'TRIAL';
  else {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Unknown license tier code',
    };
  }

  if (!/^\d+$/.test(seatsStr)) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid seat quota value',
    };
  }
  const maxSeats = Number.parseInt(seatsStr, 10);
  if (Number.isNaN(maxSeats) || maxSeats < 0) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'Invalid seat quota value',
    };
  }

  if (hwidPart !== 'ANY') {
    const localCompact = localHwid.replace(/-/g, '').toUpperCase();
    if (!constantTimeEquals(localCompact, hwidPart)) {
      return {
        valid: false,
        tier: 'TRIAL',
        maxSeats: TRIAL_MAX_SEATS,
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
        maxSeats: TRIAL_MAX_SEATS,
        boundHwid: localHwid,
        expiresAt: '-',
        licenseKey: '',
        statusMessage: 'Invalid expiration date format',
      };
    }
    const expNum = Number.parseInt(expStr, 10);
    const today = overrideTodayYyyyMmDd ?? currentUtcYyyyMmDd();
    if (today > expNum) {
      return {
        valid: false,
        tier: 'TRIAL',
        maxSeats: TRIAL_MAX_SEATS,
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

export function enforceSeatQuota(license: LicenseInfo, requestedSeats: number): QuotaCheckResult {
  if (!license.valid) {
    return { allowed: false, reason: 'No active valid license', maxSeats: 0 };
  }
  if (license.maxSeats === 0) {
    return { allowed: true, reason: 'Enterprise Unlimited seats', maxSeats: 0 };
  }
  if (requestedSeats > license.maxSeats) {
    return {
      allowed: false,
      reason: `Seat quota exceeded: ${requestedSeats} target PCs requested, ${license.tier} limit is ${license.maxSeats}`,
      maxSeats: license.maxSeats,
    };
  }
  return {
    allowed: true,
    reason: 'Within licensed seat quota',
    maxSeats: license.maxSeats,
  };
}

export function loadSavedLicense(localHwid: string): LicenseInfo {
  try {
    const savedKey = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (savedKey) {
      const check = validateLicenseKey(savedKey, localHwid);
      if (check.valid) return check;
    }
  } catch {}
  return createTrialLicense(localHwid);
}

export function saveLicenseKey(key: string): void {
  try {
    if (!key) {
      localStorage.removeItem(LICENSE_STORAGE_KEY);
    } else {
      localStorage.setItem(LICENSE_STORAGE_KEY, key);
    }
  } catch {}
}
