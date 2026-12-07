import { LicenseInfo, LicenseTier, QuotaCheckResult } from '../types';
import { sha256Hex } from './protocolV3';
import { invokeCppHostRpc, isCppWebView2Runtime } from './cppWebViewBridge';

/**
 * Commercial v3.0 HWID-Bound License Client Utilities
 * Key Format: PCR3-<TRL|PRO|ENT>-<SEATS>-<YYYYMMDD|PERPETUAL>-<HWID_COMPACT|ANY>-<SIG24>
 * Signature generation & cryptographic verification run exclusively on the C++20 native host or Express backend.
 */

export const TRIAL_MAX_SEATS = 5;
export const PRO_MAX_SEATS = 50;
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

export function getSavedLicenseKey(): string {
  try {
    return localStorage.getItem(LICENSE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function loadSavedLicense(localHwid: string): LicenseInfo {
  // Cryptographic verification happens asynchronously against native C++ or Express backend on mount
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

export async function verifyLicenseKeyRemote(
  rawKey: string,
  localHwid: string
): Promise<LicenseInfo> {
  const clean = rawKey.trim().toUpperCase();
  if (!clean) {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'License key cannot be empty',
    };
  }

  if (isCppWebView2Runtime()) {
    const resp = await invokeCppHostRpc<{
      id: string;
      ok: boolean;
      hwid?: string;
      tier?: string;
      max_seats?: number;
      expires_at?: string;
      license_key?: string;
      message?: string;
    }>('activate_license', { license_key: clean }, 4000);

    if (!resp) {
      return {
        valid: false,
        tier: 'TRIAL',
        maxSeats: TRIAL_MAX_SEATS,
        boundHwid: localHwid,
        expiresAt: '-',
        licenseKey: '',
        statusMessage: 'Native license verification bridge timed out',
      };
    }

    const tier: LicenseTier =
      resp.tier === 'ENTERPRISE' || resp.tier === 'PRO' || resp.tier === 'TRIAL'
        ? resp.tier
        : 'TRIAL';
    return {
      valid: Boolean(resp.ok),
      tier,
      maxSeats: typeof resp.max_seats === 'number' ? resp.max_seats : TRIAL_MAX_SEATS,
      boundHwid: resp.hwid || localHwid,
      expiresAt: resp.expires_at || '-',
      licenseKey: resp.ok ? resp.license_key || clean : '',
      statusMessage: resp.message || (resp.ok ? `${tier} license verified` : 'License verification failed'),
    };
  }

  try {
    const res = await fetch('/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ licenseKey: clean, hwid: localHwid }),
    });
    const data = (await res.json()) as { ok: boolean; license?: LicenseInfo; message?: string };
    if (data.license) {
      return data.license;
    }
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: data.message || 'Server license verification failed',
    };
  } catch {
    return {
      valid: false,
      tier: 'TRIAL',
      maxSeats: TRIAL_MAX_SEATS,
      boundHwid: localHwid,
      expiresAt: '-',
      licenseKey: '',
      statusMessage: 'License verification service unreachable',
    };
  }
}

export async function issueDemoLicenseKeyRemote(
  tier: LicenseTier,
  localHwid: string
): Promise<{ ok: boolean; licenseKey?: string; message: string }> {
  if (isCppWebView2Runtime()) {
    const resp = await invokeCppHostRpc<{
      id: string;
      ok: boolean;
      license_key?: string;
      message?: string;
    }>('generate_demo_license', { tier }, 4000);
    if (resp?.ok && resp.license_key) {
      return { ok: true, licenseKey: resp.license_key, message: 'Demo key issued via C++ native engine' };
    }
    return { ok: false, message: resp?.message || 'Failed issuing demo license key natively' };
  }

  try {
    const res = await fetch('/api/license/demo-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier, hwid: localHwid }),
    });
    const data = (await res.json()) as { ok: boolean; licenseKey?: string; message?: string };
    return {
      ok: Boolean(res.ok && data.ok && data.licenseKey),
      licenseKey: data.licenseKey,
      message: data.message || (data.ok ? 'Demo license key issued' : 'Demo key issuance failed'),
    };
  } catch {
    return { ok: false, message: 'License server unreachable' };
  }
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
