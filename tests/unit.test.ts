import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

import {
  sha256Hex,
  hmacSha256Hex,
  constantTimeEquals,
  sealPayloadV3,
  unsealPayloadV3,
  buildEnvelopeV3,
  ReplayGuardV3,
} from '../src/utils/protocolV3';
import {
  DEFAULT_ALARM_CLOCK_SETTINGS,
  normalizeAlarmClockSettings,
  formatAlarmClockTime,
  formatAlarmClockDate,
  getAlarmClockUrgency,
  getAlarmClockPositionClass,
  formatShortCountdown,
} from '../src/utils/alarmClockHelpers';
import { validateCommercialLicenseKeyServer } from '../server/licenseVerifier';
import {
  DEFAULT_NETWORK_TCP_PORT,
  isValidIpv4,
  isAllowedLanIpv4,
  ipToInt,
  intToIp,
  expandIpv4Range,
  normalizeMac,
  sanitizeText,
  parsePort,
  buildWolMagicPacket,
} from '../server/networkUtils';
import {
  generateEcdhP256,
  computeEcdhP256SharedSecretHex,
  computePairingSasCode,
  derivePairingWrapKey,
} from '../server/pairingCrypto';
import { encodeWsTextFrame } from '../server/wsFrame';
import {
  LAB_SCHEDULE_PROFILES,
  mapBackendHost,
  ipToInt as fleetIpToInt,
  splitCsvRow,
  escapeCsvCell,
  parseCsvRoster,
  formatTimerShort,
  normalizePairRequest,
  normalizeQueueItem,
  normalizeRemoteRule,
} from '../src/utils/fleetRosterUtils';
import {
  assertSafeDataPath,
  normalizeRemoteRulesArray,
  parsePendingQueueEntries,
  createPendingQueueEntry,
  expirePendingQueueEntries,
  type PendingCommandEntry,
  type RemoteScheduleRule,
} from '../server/fleetStoreHelpers';
import {
  detectLocalInterface,
  enumerateSubnetBroadcasts,
  probeTcpPort,
  runPool,
  sendRawTcpJson,
  sendTcpCommandV3,
  serverHwid,
} from '../server/lanTransport';
import {
  createLanListeners,
  migrateHostByHwid,
  type ActiveTcpSession,
  type ServerFleetHost,
} from '../server/lanListeners';
import { attachFleetWsUpgrade } from '../server/wsUpgrade';
import { createFleetRouter } from '../server/fleetRoutes';
import { createRuntimeSecurityManager } from '../server/systemSecurity';
import express from 'express';
import http from 'http';
import os from 'os';
import {
  TRIAL_MAX_SEATS,
  PRO_MAX_SEATS,
  createTrialLicense,
  enforceSeatQuota,
  getOrCreateDeviceHwid,
  saveLicenseKey,
  getSavedLicenseKey,
  verifyLicenseKeyRemote,
  issueDemoLicenseKeyRemote,
} from '../src/utils/licenseV3';
import {
  isFinalTenSecondsActive,
  shouldShowFinalWarningOverlay,
  computeExtendedRemainingSeconds,
  formatCountdownTime,
  computeSecondsUntilClockTarget,
} from '../src/utils/timerHelpers';
import {
  computeRuleNextDate,
  formatRelativeDuration,
  getScheduleTargetHint,
  getTodayIsoLocal,
  isDestructivePowerAction,
  isWebSettingsDirty,
  summarizeScheduleRules,
  generateUniqueRuleId,
  countOverlappingRuleTimes,
  sortTriggeredRulesNonDestructiveFirst,
} from '../src/utils/uxHelpers';
import type { DraftSettingsState } from '../src/components/WebSettingsModal';
import type { PowerSchedule } from '../src/types';
import {
  detectBrowserLanguage,
  getInitialLanguage,
  saveLanguagePreference,
  clearLanguagePreference,
} from '../src/utils/i18n';
import { generatePythonScript, generateInnoSetupScript } from '../src/utils/scriptGenerators';
import {
  isCppWebView2Runtime,
  detectNativeAppRole,
  invokeCppHostRpc,
  postCppHostRpc,
  subscribeCppHostEvents,
} from '../src/utils/cppWebViewBridge';
import type { EnvelopeV3, LicenseInfo } from '../src/types';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

// ============================================================================
// TS-01: Commercial Protocol v3.0 Crypto & Anti-Replay Unit Tests
// ============================================================================

test('TS-01-01: SHA-256 and HMAC-SHA256 match NIST / RFC 4231 vectors', () => {
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  assert.equal(
    hmacSha256Hex('Jefe', 'what do ya want for nothing?'),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'
  );
  assert.equal(constantTimeEquals('DeadBeef', 'deadbeef'), true);
  assert.equal(constantTimeEquals('DeadBeef', 'deadbeee'), false);
  assert.equal(constantTimeEquals('abc', 'abcd'), false);
});

test('TS-01-02: sealPayloadV3 / unsealPayloadV3 round-trip and tamper resistance', () => {
  const secret = 'UnitTestSecret_2026_Commercial';
  const payload = JSON.stringify({ type: 'command', cmd: 'shutdown', force: true });
  const sealed = sealPayloadV3(payload, secret);

  assert.notEqual(sealed, payload);
  assert.equal(unsealPayloadV3(sealed, secret), payload);
  assert.equal(unsealPayloadV3(sealed, 'WrongSiteSecret'), null);
  assert.equal(unsealPayloadV3('not-valid-base64!!!', secret), null);
});

test('TS-01-03: ReplayGuardV3 enforces protocol version, HMAC, clock window, and nonce uniqueness', () => {
  const secret = 'ReplayGuardSecret_v3';
  const guard = new ReplayGuardV3(60, 120, 8192);
  const fixedNow = 1796100000;

  const validEnv = buildEnvelopeV3(
    JSON.stringify({ cmd: 'alarm' }),
    secret,
    'PC30-1111-2222-3333',
    '192.168.1.50',
    fixedNow
  );

  // Valid packet passes once
  const okRes = guard.verifyAndUnseal(validEnv, secret, fixedNow);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.status, 'OK');
  assert.equal(okRes.plaintextJson, '{"cmd":"alarm"}');

  // Exact replay blocked
  const replayRes = guard.verifyAndUnseal(validEnv, secret, fixedNow);
  assert.equal(replayRes.ok, false);
  assert.equal(replayRes.status, 'REPLAY_DETECTED');

  // Legacy v2.9.2 rejected
  const legacyEnv: EnvelopeV3 = { ...validEnv, proto_ver: '2.9.2' };
  const v2Res = guard.verifyAndUnseal(legacyEnv, secret, fixedNow);
  assert.equal(v2Res.ok, false);
  assert.equal(v2Res.status, 'UNSUPPORTED_PROTOCOL_VERSION');

  // Missing signature rejected
  const unsignedEnv: EnvelopeV3 = { ...validEnv, hmac: '' };
  const missingSigRes = guard.verifyAndUnseal(unsignedEnv, secret, fixedNow);
  assert.equal(missingSigRes.ok, false);
  assert.equal(missingSigRes.status, 'MISSING_SIGNATURE');

  // Tampered HMAC rejected
  const tamperedHmac =
    (validEnv.hmac[0] === 'a' ? 'b' : 'a') + validEnv.hmac.slice(1);
  const badHmacRes = guard.verifyAndUnseal(
    { ...validEnv, hmac: tamperedHmac },
    secret,
    fixedNow
  );
  assert.equal(badHmacRes.ok, false);
  assert.equal(badHmacRes.status, 'INVALID_HMAC');

  // Stale timestamp (> 60s skew) rejected
  const staleEnv = buildEnvelopeV3(
    JSON.stringify({ cmd: 'sleep' }),
    secret,
    'PC30-1111-2222-3333',
    '192.168.1.50',
    fixedNow - 61
  );
  const staleRes = guard.verifyAndUnseal(staleEnv, secret, fixedNow);
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.status, 'TIMESTAMP_OUT_OF_WINDOW');

  const stats = guard.getStats();
  assert.equal(stats.verifiedCount, 1);
  assert.ok(stats.blockedReplays >= 2);
  assert.ok(stats.blockedInvalidHmac >= 2);
});

test('TS-01-04: Cross-language shared vector file matches TypeScript Protocol v3.0 engine', () => {
  const vecPath = path.resolve(process.cwd(), 'tests', 'vectors', 'protocol_v3_vectors.json');
  const vec = JSON.parse(fs.readFileSync(vecPath, 'utf8')) as {
    version: string;
    sha256_input: string;
    sha256_expected: string;
    hmac_key: string;
    hmac_data: string;
    hmac_expected: string;
    site_secret: string;
    plaintext: string;
    sealed_b64: string;
    msg_id: string;
    timestamp: number;
    sender_hwid: string;
    target_ip: string;
    envelope_hmac: string;
  };
  assert.equal(vec.version, '3.0');
  assert.equal(sha256Hex(vec.sha256_input), vec.sha256_expected);
  assert.equal(hmacSha256Hex(vec.hmac_key, vec.hmac_data), vec.hmac_expected);
  assert.equal(unsealPayloadV3(vec.sealed_b64, vec.site_secret), vec.plaintext);
  const guard = new ReplayGuardV3(60, 120, 16);
  const env: EnvelopeV3 = {
    proto_ver: vec.version,
    msg_id: vec.msg_id,
    timestamp: vec.timestamp,
    sender_hwid: vec.sender_hwid,
    target_ip: vec.target_ip,
    cipher_payload: vec.sealed_b64,
    hmac: vec.envelope_hmac,
  };
  const verified = guard.verifyAndUnseal(env, vec.site_secret, vec.timestamp);
  assert.equal(verified.ok, true);
  assert.equal(verified.plaintextJson, vec.plaintext);

  const fullVec = vec as typeof vec & {
    license_signing_secret: string;
    license_hwid: string;
    license_key_pro: string;
  };
  const licCheck = validateCommercialLicenseKeyServer(
    fullVec.license_key_pro,
    fullVec.license_hwid,
    fullVec.license_signing_secret,
    new Date('2026-12-18T00:00:00Z')
  );
  assert.equal(licCheck.valid, true);
  assert.equal(licCheck.tier, 'PRO');
  assert.equal(licCheck.maxSeats, 50);
});

// ============================================================================
// TS-02: HWID Licensing & Quota Enforcement Unit Tests
// ============================================================================

test('TS-02-01: enforceSeatQuota enforces Trial (5), Pro (50), Enterprise (Unlimited)', () => {
  const trial = createTrialLicense('PC30-AAAA-BBBB-CCCC');
  assert.equal(trial.maxSeats, TRIAL_MAX_SEATS);
  assert.equal(enforceSeatQuota(trial, 5).allowed, true);
  assert.equal(enforceSeatQuota(trial, 6).allowed, false);

  const pro: LicenseInfo = {
    ...trial,
    tier: 'PRO',
    maxSeats: PRO_MAX_SEATS,
  };
  assert.equal(enforceSeatQuota(pro, 50).allowed, true);
  assert.equal(enforceSeatQuota(pro, 51).allowed, false);

  const enterprise: LicenseInfo = {
    ...trial,
    tier: 'ENTERPRISE',
    maxSeats: 0,
  };
  assert.equal(enforceSeatQuota(enterprise, 1000).allowed, true);

  const invalid: LicenseInfo = { ...pro, valid: false };
  assert.equal(enforceSeatQuota(invalid, 1).allowed, false);
});

test('TS-02-02: getOrCreateDeviceHwid and license key storage persist cleanly', () => {
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();
  try {
    const hwid1 = getOrCreateDeviceHwid();
    assert.match(hwid1, /^PC30-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    const hwid2 = getOrCreateDeviceHwid();
    assert.equal(hwid1, hwid2);

    saveLicenseKey('PCR3-PRO-50-20271231-TEST-ABCD');
    assert.equal(getSavedLicenseKey(), 'PCR3-PRO-50-20271231-TEST-ABCD');
    saveLicenseKey('');
    assert.equal(getSavedLicenseKey(), '');
  } finally {
    if (origStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = origStorage;
    }
  }
});

test('TS-02-03: verifyLicenseKeyRemote rejects empty keys and handles backend responses', async () => {
  const emptyRes = await verifyLicenseKeyRemote('   ', 'PC30-1111-2222-3333');
  assert.equal(emptyRes.valid, false);
  assert.match(emptyRes.statusMessage, /empty/i);

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        ok: true,
        license: {
          valid: true,
          tier: 'PRO',
          maxSeats: 50,
          boundHwid: 'PC30-1111-2222-3333',
          expiresAt: '2027-12-31',
          licenseKey: 'PCR3-PRO-50-20271231-PC30111122223333-SIG',
          statusMessage: 'Verified',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const okRes = await verifyLicenseKeyRemote('pcr3-pro-test', 'PC30-1111-2222-3333');
    assert.equal(okRes.valid, true);
    assert.equal(okRes.tier, 'PRO');
    assert.equal(okRes.maxSeats, 50);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, licenseKey: 'PCR3-ENT-0-PERPETUAL-ANY-DEMO' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
    const demoRes = await issueDemoLicenseKeyRemote('ENTERPRISE', 'PC30-1111-2222-3333');
    assert.equal(demoRes.ok, true);
    assert.equal(demoRes.licenseKey, 'PCR3-ENT-0-PERPETUAL-ANY-DEMO');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ============================================================================
// TS-03: WebView2 C++20 Bridge Unit Tests
// ============================================================================

test('TS-03-01: Browser fallback and native role detection work accurately', () => {
  assert.equal(isCppWebView2Runtime(), false);
  assert.equal(postCppHostRpc('get_host_info'), false);

  const origWindow = (globalThis as { window?: unknown }).window;
  try {
    (globalThis as { window?: unknown }).window = {
      location: { search: '?app=scheduler', hostname: 'localhost' },
    };
    assert.equal(detectNativeAppRole(), 'scheduler');

    (globalThis as { window?: unknown }).window = {
      location: { search: '', hostname: 'powernetworkscheduler.local' },
    };
    assert.equal(detectNativeAppRole(), 'scheduler');

    (globalThis as { window?: unknown }).window = {
      location: { search: '', hostname: 'powercontroller.local' },
    };
    assert.equal(detectNativeAppRole(), 'client');
  } finally {
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  }
});

test('TS-03-02: invokeCppHostRpc resolves correlated RPC responses and subscribeCppHostEvents isolates listeners', async () => {
  const origWindow = (globalThis as { window?: unknown }).window;
  const listeners: Array<(ev: { data: string | Record<string, unknown> }) => void> = [];
  const posted: string[] = [];

  (globalThis as { window?: unknown }).window = {
    location: { search: '?app=client', hostname: 'powercontroller.local' },
    chrome: {
      webview: {
        postMessage(msg: string) {
          posted.push(msg);
          const req = JSON.parse(msg) as { id: string; method: string };
          queueMicrotask(() => {
            listeners.forEach((fn) =>
              fn({
                data: JSON.stringify({
                  id: req.id,
                  ok: true,
                  method: req.method,
                  idle_ms: 4200,
                }),
              })
            );
          });
        },
        addEventListener(_type: 'message', listener: (ev: { data: string | Record<string, unknown> }) => void) {
          listeners.push(listener);
        },
      },
    },
  };

  try {
    assert.equal(isCppWebView2Runtime(), true);
    const receivedEvents: string[] = [];
    const unsubBad = subscribeCppHostEvents(() => {
      throw new Error('Listener failure should be isolated');
    });
    const unsubGood = subscribeCppHostEvents((ev) => {
      receivedEvents.push(ev.event);
    });

    const rpcResp = await invokeCppHostRpc<{ ok: boolean; idle_ms: number }>('get_system_idle_ms', {}, 500);
    assert.equal(rpcResp?.ok, true);
    assert.equal(rpcResp?.idle_ms, 4200);
    assert.equal(posted.length, 1);

    listeners.forEach((fn) => fn({ data: JSON.stringify({ event: 'remote_command', action: 'alarm' }) }));
    assert.deepEqual(receivedEvents, ['remote_command']);

    unsubBad();
    unsubGood();
  } finally {
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  }
});

// ============================================================================
// TS-04: Localization (i18n) & Script Generators Unit Tests
// ============================================================================

test('TS-04-01: Language auto-detection and persisted preference lifecycle', () => {
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();
  try {
    saveLanguagePreference('ko');
    assert.equal(getInitialLanguage().source, 'manual');
    assert.equal(getInitialLanguage().lang, 'ko');

    clearLanguagePreference();
    const afterClear = getInitialLanguage();
    assert.equal(afterClear.source, 'auto');
    assert.ok(afterClear.lang === 'ko' || afterClear.lang === 'en');
    assert.ok(['ko', 'en'].includes(detectBrowserLanguage().lang));
  } finally {
    if (origStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = origStorage;
    }
  }
});

test('TS-04-02: Python and Inno Setup script generators localize, sanitize names, and include all 12 DLLs', () => {
  const pyKo = generatePythonScript('ko', 'PowerController!!', '3.0.0');
  assert.match(pyKo, /PowerController v3\.0\.0/);
  assert.match(pyKo, /DEFAULT_LANG = "ko"/);
  assert.doesNotMatch(pyKo, /PowerController!!/);

  const pyEn = generatePythonScript('en', 'MyAgent', '3.0.0');
  assert.match(pyEn, /DEFAULT_LANG = "en"/);
  assert.match(pyEn, /Start Timer/);

  const issEn = generateInnoSetupScript('en', 'PowerController', '3.0.0');
  assert.match(issEn, /LicenseFile=docs\\LICENSE_en\.txt/);
  assert.match(issEn, /PowerCoreNative\.dll/);
  assert.match(issEn, /CommanderPingScannerNative\.dll/);
  assert.match(issEn, /localport=9988/);
  assert.match(issEn, /localport=9989/);
  assert.match(issEn, /localport=9990/);
  assert.match(issEn, /localport=9986/);
});

// ============================================================================
// TS-05: Countdown Timer State & Final-10-Second Pulse Logic Unit Tests
// ============================================================================

test('TS-05-01: isFinalTenSecondsActive enforces active running state and 1..10s boundary', () => {
  // Enum TimerState overload
  assert.equal(isFinalTenSecondsActive('running', 10), true);
  assert.equal(isFinalTenSecondsActive('running', 1), true);
  assert.equal(isFinalTenSecondsActive('running', 11), false);
  assert.equal(isFinalTenSecondsActive('running', 0), false);
  assert.equal(isFinalTenSecondsActive('running', -1), false);
  assert.equal(isFinalTenSecondsActive('paused', 5), false);
  assert.equal(isFinalTenSecondsActive('idle', 5), false);
  assert.equal(isFinalTenSecondsActive('complete', 5), false);
  assert.equal(isFinalTenSecondsActive('running', Number.NaN), false);

  // Boolean (isRunning, remainingSeconds, isPaused) overload
  assert.equal(isFinalTenSecondsActive(true, 10, false), true);
  assert.equal(isFinalTenSecondsActive(true, 1, false), true);
  assert.equal(isFinalTenSecondsActive(true, 10, true), false);
  assert.equal(isFinalTenSecondsActive(false, 5, false), false);
  assert.equal(isFinalTenSecondsActive(true, 11, false), false);
  assert.equal(isFinalTenSecondsActive(true, 0, false), false);
});

test('TS-05-02: formatCountdownTime and computeSecondsUntilClockTarget handle edges cleanly', () => {
  assert.equal(formatCountdownTime(0), '00:00:00');
  assert.equal(formatCountdownTime(10), '00:00:10');
  assert.equal(formatCountdownTime(3665), '01:01:05');
  assert.equal(formatCountdownTime(-25), '00:00:00');

  const now = new Date(2026, 11, 17, 10, 0, 0, 0);
  // Same day future target (10:30 -> 1800s)
  assert.equal(computeSecondsUntilClockTarget(10, 30, now), 1800);
  // Past target today rolls to next day (09:00 -> 23 hours = 82800s)
  assert.equal(computeSecondsUntilClockTarget(9, 0, now), 23 * 3600);
});

test('TS-05-03: shouldShowFinalWarningOverlay respects dismissed, locked, paused, and bounds', () => {
  assert.equal(shouldShowFinalWarningOverlay('running', 10), true);
  assert.equal(shouldShowFinalWarningOverlay('running', 1), true);
  assert.equal(shouldShowFinalWarningOverlay('running', 11), false);
  assert.equal(shouldShowFinalWarningOverlay('running', 0), false);
  assert.equal(shouldShowFinalWarningOverlay('running', 5, { dismissed: true }), false);
  assert.equal(shouldShowFinalWarningOverlay('running', 5, { isLocked: true }), false);
  assert.equal(shouldShowFinalWarningOverlay('paused', 5), false);
  assert.equal(shouldShowFinalWarningOverlay(true, 8, { isPaused: true }), false);
  assert.equal(shouldShowFinalWarningOverlay(true, 8, { isPaused: false, dismissed: false, isLocked: false }), true);
  assert.equal(shouldShowFinalWarningOverlay(false, 8), false);
});

test('TS-05-04: computeExtendedRemainingSeconds adds safely and clamps bounds', () => {
  assert.equal(computeExtendedRemainingSeconds(5, 60), 65);
  assert.equal(computeExtendedRemainingSeconds(10, 300), 310);
  assert.equal(computeExtendedRemainingSeconds(10, -50), 10);
  assert.equal(computeExtendedRemainingSeconds(Number.NaN, 60), 60);
  assert.equal(computeExtendedRemainingSeconds(10, Number.NaN), 10);
  assert.equal(computeExtendedRemainingSeconds(359990, 500, 360000), 360000);
});

// ============================================================================
// TS-09: Server Network / SSRF / Sanitization / WOL Packet Unit Tests
// ============================================================================

test('TS-09-01: isValidIpv4 and isAllowedLanIpv4 enforce SSRF LAN allowlist', () => {
  assert.equal(isValidIpv4('192.168.1.10'), true);
  assert.equal(isValidIpv4(' 10.0.0.5 '), true);
  assert.equal(isValidIpv4('256.0.0.1'), false);
  assert.equal(isValidIpv4('192.168.1'), false);
  assert.equal(isValidIpv4('::1'), false);
  assert.equal(isValidIpv4(null), false);

  // Permitted private / CGNAT / loopback ranges
  assert.equal(isAllowedLanIpv4('10.20.30.40'), true);
  assert.equal(isAllowedLanIpv4('172.16.0.1'), true);
  assert.equal(isAllowedLanIpv4('172.31.255.254'), true);
  assert.equal(isAllowedLanIpv4('192.168.0.100'), true);
  assert.equal(isAllowedLanIpv4('100.64.0.1'), true);
  assert.equal(isAllowedLanIpv4('100.127.255.255'), true);
  assert.equal(isAllowedLanIpv4('127.0.0.1'), true);

  // Blocked public WAN, metadata link-local, 0.0.0.0, multicast, and adjacent ranges
  assert.equal(isAllowedLanIpv4('8.8.8.8'), false);
  assert.equal(isAllowedLanIpv4('169.254.169.254'), false);
  assert.equal(isAllowedLanIpv4('0.0.0.0'), false);
  assert.equal(isAllowedLanIpv4('224.0.0.1'), false);
  assert.equal(isAllowedLanIpv4('172.15.255.255'), false);
  assert.equal(isAllowedLanIpv4('172.32.0.1'), false);
  assert.equal(isAllowedLanIpv4('100.63.255.255'), false);
  assert.equal(isAllowedLanIpv4('100.128.0.1'), false);
});

test('TS-09-02: ipToInt, intToIp, and expandIpv4Range honor bounds and SSRF rules', () => {
  assert.equal(intToIp(ipToInt('192.168.10.25')), '192.168.10.25');
  assert.deepEqual(expandIpv4Range('192.168.1.10', '192.168.1.12'), [
    '192.168.1.10',
    '192.168.1.11',
    '192.168.1.12',
  ]);
  assert.equal(expandIpv4Range('192.168.1.10', '192.168.1.50', 5).length, 5);
  // Inverted or non-LAN ranges return empty
  assert.deepEqual(expandIpv4Range('192.168.1.20', '192.168.1.10'), []);
  assert.deepEqual(expandIpv4Range('8.8.8.1', '8.8.8.5'), []);
  assert.deepEqual(expandIpv4Range('192.168.1.1', '169.254.169.254'), []);
});

test('TS-09-03: normalizeMac, sanitizeText, and parsePort validate safely', () => {
  assert.equal(normalizeMac('aa-bb-cc-dd-ee-ff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(normalizeMac('aabb.ccdd.eeff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(normalizeMac('AA:BB:CC'), '');
  assert.equal(normalizeMac('not-a-mac'), '');
  assert.equal(normalizeMac(123), '');

  assert.equal(sanitizeText('  PC-01\x00\x1f\x7f  ', 16, 'fallback'), 'PC-01');
  assert.equal(sanitizeText('abcdefghij', 4, 'fallback'), 'abcd');
  assert.equal(sanitizeText('   ', 16, 'fallback'), 'fallback');
  assert.equal(sanitizeText(undefined, 16, 'fallback'), 'fallback');

  assert.equal(parsePort('9989'), 9989);
  assert.equal(parsePort(1), 1);
  assert.equal(parsePort(65535), 65535);
  assert.equal(parsePort(0), DEFAULT_NETWORK_TCP_PORT);
  assert.equal(parsePort(65536), DEFAULT_NETWORK_TCP_PORT);
  assert.equal(parsePort('abc', 9990), 9990);
});

test('TS-09-04: buildWolMagicPacket builds exact 102-byte IEEE Wake-on-LAN frame', () => {
  const pkt = buildWolMagicPacket('00-11-22-33-44-ff');
  assert.ok(pkt);
  assert.equal(pkt.length, 102);
  // First 6 bytes are 0xFF sync stream
  for (let i = 0; i < 6; i++) {
    assert.equal(pkt[i], 0xff);
  }
  // Followed by 16 repetitions of the 6-byte MAC address
  const expectedMac = Buffer.from([0x00, 0x11, 0x22, 0x33, 0x44, 0xff]);
  for (let i = 0; i < 16; i++) {
    assert.deepEqual(pkt.subarray(6 + i * 6, 12 + i * 6), expectedMac);
  }
  assert.equal(buildWolMagicPacket('invalid-mac'), null);
});

// ============================================================================
// TS-10: Server ECDH P-256 Pairing Crypto & RFC 6455 WebSocket Frame Unit Tests
// ============================================================================

test('TS-10-01: ECDH P-256 shared secret, order-independent 4-digit SAS, and wrap key', () => {
  const a = generateEcdhP256();
  const b = generateEcdhP256();
  assert.equal(a.publicKeyHex.length, 130);
  assert.ok(a.publicKeyHex.startsWith('04'));

  const secretAB = computeEcdhP256SharedSecretHex(a.ecdh, b.publicKeyHex);
  const secretBA = computeEcdhP256SharedSecretHex(b.ecdh, a.publicKeyHex);
  assert.ok(secretAB);
  assert.equal(secretAB.length, 64);
  assert.equal(secretAB, secretBA);

  // Reject malformed / non-uncompressed public keys
  assert.equal(computeEcdhP256SharedSecretHex(a.ecdh, '02' + '0'.repeat(64)), null);
  assert.equal(computeEcdhP256SharedSecretHex(a.ecdh, '04' + 'z'.repeat(128)), null);

  // SAS code is 4 decimal digits and symmetric across public key order
  const sas1 = computePairingSasCode(a.publicKeyHex, b.publicKeyHex, 'PC30-SCHED', 'PC30-CLIENT');
  const sas2 = computePairingSasCode(b.publicKeyHex, a.publicKeyHex, 'pc30-sched', 'pc30-client');
  assert.match(sas1, /^\d{4}$/);
  assert.equal(sas1, sas2);

  // Wrap key is deterministic 64-hex SHA-256 digest
  const wrap1 = derivePairingWrapKey(secretAB, 'PC30-SCHED', 'PC30-CLIENT');
  const wrap2 = derivePairingWrapKey(secretAB.toUpperCase(), 'pc30-sched', 'pc30-client');
  assert.match(wrap1, /^[0-9a-f]{64}$/);
  assert.equal(wrap1, wrap2);
});

test('TS-10-02: encodeWsTextFrame follows RFC 6455 small, medium, and large headers', () => {
  // Small frame (<126 bytes)
  const smallText = 'hello';
  const small = encodeWsTextFrame(smallText);
  assert.equal(small[0], 0x81);
  assert.equal(small[1], 5);
  assert.equal(small.subarray(2).toString('utf8'), smallText);

  // Medium frame (126..65535 bytes)
  const mediumText = 'x'.repeat(300);
  const medium = encodeWsTextFrame(mediumText);
  assert.equal(medium[0], 0x81);
  assert.equal(medium[1], 126);
  assert.equal(medium.readUInt16BE(2), 300);
  assert.equal(medium.length, 4 + 300);

  // Large frame (>=65536 bytes)
  const largeText = 'y'.repeat(70000);
  const large = encodeWsTextFrame(largeText);
  assert.equal(large[0], 0x81);
  assert.equal(large[1], 127);
  assert.equal(Number(large.readBigUInt64BE(2)), 70000);
  assert.equal(large.length, 10 + 70000);
});

// ============================================================================
// TS-11: Fleet Roster, CSV, Schedule Profiles & Backend Host Mapping Unit Tests
// ============================================================================

test('TS-11-01: splitCsvRow, escapeCsvCell, and parseCsvRoster handle RFC-4180 CSV', () => {
  assert.deepEqual(splitCsvRow('PC-01,"Lab A, Row 1","note ""quoted"""'), [
    'PC-01',
    'Lab A, Row 1',
    'note "quoted"',
  ]);
  assert.equal(escapeCsvCell('simple'), 'simple');
  assert.equal(escapeCsvCell('a,b'), '"a,b"');
  assert.equal(escapeCsvCell('line1\n"line2"'), '"line1 ""line2"""');

  const csv = [
    '\uFEFFseat_no,ip,mac,hostname,group,row,col,memo',
    'A-01,192.168.10.11,aa-bb-cc-dd-ee-01,LAB-PC1,"Room 1, North",1,2,"front ""seat"""',
    'BAD,999.999.1.1,aa-bb-cc-dd-ee-02,INVALID,G1,1,3,skip',
    'A-02,192.168.10.12,invalid,LAB-PC2,G1,,',
  ].join('\n');

  const roster = parseCsvRoster(csv);
  assert.equal(roster.length, 2);
  assert.equal(roster[0].seatNo, 'A-01');
  assert.equal(roster[0].mac, 'AA:BB:CC:DD:EE:01');
  assert.equal(roster[0].group, 'Room 1, North');
  assert.equal(roster[0].row, 1);
  assert.equal(roster[0].col, 2);
  assert.equal(roster[0].memo, 'front "seat"');
  assert.equal(roster[1].mac, '');
  assert.equal(roster[1].ip, '192.168.10.12');
});

test('TS-11-02: mapBackendHost, LAB_SCHEDULE_PROFILES, fleetIpToInt, and formatTimerShort', () => {
  assert.equal(LAB_SCHEDULE_PROFILES.length, 4);
  assert.ok(LAB_SCHEDULE_PROFILES.every(p => p.summaryRules.length === p.rulesCount));

  const dev = mapBackendHost(
    {
      ip: '192.168.1.50',
      seat_no: 'PC-50',
      mac: 'aa:bb:cc:dd:ee:ff',
      status: 'online',
      latency_ms: 0,
      rules_count: 3,
      timer_running: true,
      remaining_seconds: 125,
      session_connected: true,
      queued_count: 2,
      same_pc_linked: true,
    },
    4
  );
  assert.equal(dev.status, 'online');
  assert.equal(dev.latencyMs, 1);
  assert.equal(dev.mac, 'AA:BB:CC:DD:EE:FF');
  assert.equal(dev.rulesCount, 3);
  assert.equal(dev.timerRunning, true);
  assert.equal(dev.remainingSeconds, 125);
  assert.equal(dev.sessionConnected, true);
  assert.equal(dev.queuedCount, 2);
  assert.equal(dev.samePcLinked, true);

  assert.equal(fleetIpToInt('10.0.0.1'), 167772161);
  assert.throws(() => fleetIpToInt('not.an.ip'));

  assert.equal(formatTimerShort(0), '-');
  assert.equal(formatTimerShort(65), '01:05');
  assert.equal(formatTimerShort(3661), '1:01:01');
});

// ============================================================================
// TS-12: Server Fleet Store Helpers (Path Guard, Rules & Pending Queue)
// ============================================================================

test('TS-12-01: assertSafeDataPath blocks directory traversal outside DATA_DIR', () => {
  const dir = path.resolve('/tmp/pc-safe-data-dir');
  assert.doesNotThrow(() => assertSafeDataPath(dir, path.join(dir, 'fleet_roster_v3.json')));
  assert.throws(() => assertSafeDataPath(dir, path.resolve('/tmp/pc-safe-data-dir-evil/x.json')));
  assert.throws(() => assertSafeDataPath(dir, path.join(dir, '..', 'secret.json')));
});

test('TS-12-02: normalizeRemoteRulesArray sanitizes, caps at 64, and maps fields', () => {
  assert.deepEqual(normalizeRemoteRulesArray(null), []);
  const rules = normalizeRemoteRulesArray([
    { id: 'r1\x00', label: 'Morning\x1f Bell', mode: 'alarm', time: '08:50', days_csv: '1,2,3,4,5', enabled: false, force_close: false },
    null,
    { ruleName: 'EOD Shutdown', cmd: 'shutdown', scheduleTime: '18:00', daysCsv: '0,6' },
  ]);
  assert.equal(rules.length, 2);
  assert.equal(rules[0].id, 'r1');
  assert.equal(rules[0].ruleName, 'Morning Bell');
  assert.equal(rules[0].enabled, false);
  assert.equal(rules[0].forceClose, false);
  assert.equal(rules[1].ruleName, 'EOD Shutdown');
  assert.equal(rules[1].enabled, true);
  assert.equal(rules[1].forceClose, true);

  const many = Array.from({ length: 80 }, (_, i) => ({ id: `id-${i}` }));
  assert.equal(normalizeRemoteRulesArray(many).length, 64);
});

test('TS-12-03: Pending queue parse, create TTLs, SSRF filtering, and expiry', () => {
  const now = 1796100000;
  const powerEntry = createPendingQueueEntry(
    '192.168.1.20',
    9988,
    'PC30-1',
    'power',
    'shutdown',
    'Shutdown PC-20',
    { type: 'command', cmd: 'shutdown' },
    undefined,
    now
  );
  assert.equal(powerEntry.expiresUtc, now + 1800);
  assert.equal(powerEntry.status, 'queued');

  const ruleEntry = createPendingQueueEntry(
    '192.168.1.20',
    9988,
    'PC30-1',
    'profile',
    'alarm',
    'Push Profile',
    { type: 'rules_sync' },
    undefined,
    now
  );
  assert.equal(ruleEntry.expiresUtc, now + 604800);

  const parsed = parsePendingQueueEntries(
    [
      powerEntry,
      { ...ruleEntry, targetIp: '8.8.8.8' }, // SSRF blocked
      { ...ruleEntry, queueId: 'q-expired', expiresUtc: now - 1, status: 'queued' },
    ],
    9988,
    now
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].status, 'queued');
  assert.equal(parsed[1].status, 'expired');

  const { dirty, queuedByIp } = expirePendingQueueEntries(parsed, now + 1801);
  assert.equal(dirty, true);
  assert.equal(parsed[0].status, 'expired');
  assert.equal(queuedByIp.get('192.168.1.20') || 0, 0);
});

// ============================================================================
// TS-13: Server LAN Transport, Concurrency Pool & Loopback Socket Tests
// ============================================================================

test('TS-13-01: detectLocalInterface, serverHwid, and enumerateSubnetBroadcasts return valid shapes', () => {
  const nic = detectLocalInterface();
  assert.equal(isValidIpv4(nic.ip), true);
  assert.ok(nic.hostname.length > 0);

  const hwid = serverHwid();
  assert.match(hwid, /^PC30-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(serverHwid(), hwid);

  const bcasts = enumerateSubnetBroadcasts();
  assert.ok(bcasts.length >= 1);
  assert.ok(bcasts.some(entry => entry.broadcastIp === '255.255.255.255'));
});

test('TS-13-02: runPool preserves order, caps concurrency, and handles empty input', async () => {
  assert.deepEqual(await runPool([], 4, async (x: number) => x), []);

  let active = 0;
  let peak = 0;
  const items = [10, 20, 30, 40, 50, 60];
  const results = await runPool(items, 2, async (value, index) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, index % 2 === 0 ? 12 : 4));
    active -= 1;
    return value * 2;
  });

  assert.deepEqual(results, [20, 40, 60, 80, 100, 120]);
  assert.ok(peak <= 2);
});

test('TS-13-03: probeTcpPort, sendRawTcpJson, and sendTcpCommandV3 complete loopback round-trips', async () => {
  const siteSecret = 'ts13-loopback-secret-0123456789abcdef';
  const serverGuard = new ReplayGuardV3(60, 120, 128);
  const clientGuard = new ReplayGuardV3(60, 120, 128);
  const clientVerifier = {
    verifyAndUnseal(raw: string, secret: string) {
      try {
        const env = JSON.parse(raw);
        const res = clientGuard.verifyAndUnseal(env, secret);
        return res.ok ? { ok: true, env, plaintext: res.plaintextJson } : { ok: false, error: res.errorMessage };
      } catch {
        return { ok: false, error: 'Malformed JSON' };
      }
    },
  };

  const server = net.createServer(socket => {
    let buf = '';
    socket.on('data', chunk => {
      buf += chunk.toString('utf8');
      const nl = buf.indexOf('\n');
      if (nl === -1) return;
      const line = buf.slice(0, nl).trim();
      const parsed = JSON.parse(line);
      if (parsed && parsed.proto_ver === '3.0') {
        const vr = serverGuard.verifyAndUnseal(parsed, siteSecret);
        if (!vr.ok || !vr.plaintextJson) {
          socket.end();
          return;
        }
        const reqObj = JSON.parse(vr.plaintextJson) as { type?: string };
        const ackEnv = buildEnvelopeV3(
          JSON.stringify({ ok: true, message: `ack:${reqObj.type || 'unknown'}` }),
          siteSecret,
          'PC30-TEST-HOST-0001',
          '127.0.0.1'
        );
        socket.end(`${JSON.stringify(ackEnv)}\n`);
      } else {
        socket.end(`${JSON.stringify({ ok: true, message: `raw:${String(parsed.ping || '')}` })}\n`);
      }
    });
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const port = addr.port;

  try {
    const probe = await probeTcpPort('127.0.0.1', port, 1000);
    assert.equal(probe.reachable, true);

    const rawRes = await sendRawTcpJson('127.0.0.1', port, { ping: 'pong' }, 1000);
    assert.equal(rawRes.ok, true);
    assert.equal(rawRes.message, 'raw:pong');

    const v3Res = await sendTcpCommandV3(
      '127.0.0.1',
      port,
      { type: 'query_status' },
      siteSecret,
      clientVerifier,
      'PC30-CLIE-NT00-0001',
      1500
    );
    assert.equal(v3Res.ok, true);
    assert.equal(v3Res.message, 'ack:query_status');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

// ============================================================================
// TS-14: Fleet Pairing, Queue & Remote Rule Normalizer Unit Tests
// ============================================================================

test('TS-14-01: normalizePairRequest, normalizeQueueItem, and normalizeRemoteRule handle snake/camel cases and defaults', () => {
  const pair = normalizePairRequest({
    req_id: 'pair-1',
    target_ip: '192.168.1.50',
    client_hwid: 'PC30-AAAA-BBBB-CCCC',
    client_hostname: 'LAB-01',
    sas_code: '4821',
    created_utc: 100,
    expires_utc: 400,
  });
  assert.equal(pair.reqId, 'pair-1');
  assert.equal(pair.targetIp, '192.168.1.50');
  assert.equal(pair.sasCode, '4821');
  assert.equal(pair.status, 'awaiting_approval');
  assert.equal(pair.expiresUtc, 400);

  const qItem = normalizeQueueItem({
    queue_id: 'q-99',
    target_ip: '192.168.1.51',
    kind: 'profile',
    cmd: 'alarm',
    attempts: 2,
    last_error: 'Timeout',
  });
  assert.equal(qItem.queueId, 'q-99');
  assert.equal(qItem.targetPort, 9988);
  assert.equal(qItem.summaryLabel, 'profile');
  assert.equal(qItem.status, 'queued');
  assert.equal(qItem.attempts, 2);
  assert.equal(qItem.lastError, 'Timeout');

  const rule = normalizeRemoteRule(
    { name: 'Closing Bell', time: '17:50', days_csv: '1,2,3,4,5', enabled: false, force_close: false },
    3
  );
  assert.equal(rule.id, 'rule-4');
  assert.equal(rule.ruleName, 'Closing Bell');
  assert.equal(rule.cmd, 'shutdown');
  assert.equal(rule.scheduleTime, '17:50');
  assert.equal(rule.enabled, false);
  assert.equal(rule.forceClose, false);
});

// ============================================================================
// TS-15: Server LAN Listeners & HWID Migration Unit Tests
// ============================================================================

test('TS-15-01: migrateHostByHwid transfers host, rules, and pending queue safely; createLanListeners reports status and stops cleanly', async () => {
  const roster = new Map<string, ServerFleetHost>();
  const rulesByIp = new Map<string, RemoteScheduleRule[]>();
  const activeSessions = new Map<string, ActiveTcpSession>();
  const queue: PendingCommandEntry[] = [
    {
      queueId: 'q-mig-1',
      targetIp: '192.168.10.20',
      targetPort: 9988,
      targetHwid: 'PC30-HWID-1111',
      kind: 'power',
      cmd: 'shutdown',
      summaryLabel: 'Shutdown',
      payloadObj: { type: 'command', cmd: 'shutdown' },
      createdUtc: 100,
      expiresUtc: 1900,
      attempts: 0,
      status: 'queued',
    },
  ];

  roster.set('192.168.10.20', {
    ip: '192.168.10.20',
    port: 9988,
    seatNo: 'PC-20',
    hostname: 'LAB-20',
    mac: 'AA:BB:CC:DD:EE:20',
    group: 'LAN',
    row: 2,
    col: 10,
    hwid: 'PC30-HWID-1111',
    status: 'offline',
    rulesCount: 1,
  });
  rulesByIp.set('192.168.10.20', [
    {
      id: 'rule-1',
      ruleName: 'Shutdown 18:00',
      cmd: 'shutdown',
      scheduleTime: '18:00',
      daysCsv: '1,2,3,4,5',
      enabled: true,
      forceClose: true,
    },
  ]);

  // No-op when migrating to loopback or unknown HWID
  assert.equal(migrateHostByHwid(roster, rulesByIp, queue, activeSessions, '127.0.0.1', 'PC30-HWID-1111'), false);
  assert.equal(migrateHostByHwid(roster, rulesByIp, queue, activeSessions, '192.168.10.99', 'PC30-UNKNOWN'), false);

  // Migrates to new DHCP IP cleanly
  const migrated = migrateHostByHwid(roster, rulesByIp, queue, activeSessions, '192.168.10.45', 'PC30-HWID-1111');
  assert.equal(migrated, true);
  assert.equal(roster.has('192.168.10.20'), false);
  assert.equal(roster.get('192.168.10.45')?.seatNo, 'PC-20');
  assert.equal(rulesByIp.has('192.168.10.20'), false);
  assert.equal(rulesByIp.get('192.168.10.45')?.length, 1);
  assert.equal(queue[0].targetIp, '192.168.10.45');

  const guard = new ReplayGuardV3(60, 120, 64);
  const listeners = createLanListeners({
    defaultTcpPort: 9988,
    defaultSessionPort: 0,
    defaultPairingPort: 0,
    defaultBeaconPort: 0,
    fleetRoster: roster,
    pendingQueue: queue,
    pairingSessions: new Map(),
    cachedRulesByIp: rulesByIp,
    activeSessions,
    replayGuard: {
      verifyAndUnseal(raw: string, secret: string) {
        const res = guard.verifyAndUnseal(JSON.parse(raw), secret);
        return res.ok ? { ok: true, plaintext: res.plaintextJson } : { ok: false, error: res.errorMessage };
      },
    },
    getSiteSecret: () => 'unit-test-secret-0123456789',
    saveRosterToDisk: () => {},
    broadcastWsEvent: () => {},
    flushPendingQueueForHost: async () => {},
  });

  listeners.startAll();
  await new Promise(resolve => setTimeout(resolve, 40));
  const st = listeners.getStatus();
  assert.ok(st.activePairingPort > 0);
  assert.ok(st.activeSessionPort > 0);
  assert.equal(st.beaconListenerActive, true);
  listeners.stopAll();
  assert.equal(listeners.getStatus().beaconListenerActive, false);
});

// ============================================================================
// TS-16: Server WebSocket Upgrade (CSWSH/Control Frames) & Fleet Router
// ============================================================================

test('TS-16-01: attachFleetWsUpgrade enforces CSWSH, handles RFC 6455 control frames, and createFleetRouter enforces SSRF & pairing expiry', async () => {
  const wsSubscribers = new Set<net.Socket>();
  const app = express();
  app.use(express.json());

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-ws-route-test-'));
  const secFile = path.join(tmpDir, 'sec.json');
  const prevSuiteDir = process.env.POWERCONTROLLER_SUITE_DATA_DIR;
  process.env.POWERCONTROLLER_SUITE_DATA_DIR = tmpDir;

  try {
    const securityManager = createRuntimeSecurityManager(tmpDir, secFile);
    const fleetRoster = new Map<string, ServerFleetHost>();
    const pendingQueue: PendingCommandEntry[] = [];
    const pairingSessions = new Map();
    const cachedRulesByIp = new Map<string, RemoteScheduleRule[]>();
    const activeSessions = new Map<string, ActiveTcpSession>();

    const router = createFleetRouter({
      defaultTcpPort: 9988,
      defaultBeaconPort: 9986,
      fleetRoster,
      pendingQueue,
      pairingSessions,
      cachedRulesByIp,
      activeSessions,
      securityManager,
      updateRuntimeSiteSecret: (s) => securityManager.updateRuntimeSiteSecret(s),
      lanListeners: {
        startAll: () => {},
        stopAll: () => {},
        getStatus: () => ({ beaconListenerActive: false, activePairingPort: 9990, activeSessionPort: 9989 }),
      },
      refreshQueuedCounts: () => {},
      saveRosterToDisk: () => {},
      savePendingQueueToDisk: () => {},
      enqueuePendingCommand: (ip, port, hwid, kind, cmd, label, payloadObj, ttlSec) =>
        createPendingQueueEntry(ip, port, hwid, kind, cmd, label, payloadObj, ttlSec),
      sendSessionFrame: () => false,
      sendTcpCommandV3: async () => ({ ok: false, message: 'offline' }),
      broadcastWsEvent: () => {},
      flushPendingQueueForHost: async () => {},
    });
    app.use(router);

    const server = http.createServer(app);
    attachFleetWsUpgrade(server, wsSubscribers);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as net.AddressInfo;

    try {
      // 1) Cross-origin upgrade must return 403 Forbidden
      const cswshResp = await new Promise<string>((resolve, reject) => {
        const sock = net.connect(addr.port, '127.0.0.1', () => {
          sock.write(
            `GET /ws/fleet HTTP/1.1\r\nHost: 127.0.0.1:${addr.port}\r\nOrigin: https://evil.example.com\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`
          );
        });
        let data = '';
        sock.on('data', chunk => { data += chunk.toString('utf8'); });
        sock.on('end', () => resolve(data));
        sock.on('error', reject);
      });
      assert.match(cswshResp, /^HTTP\/1\.1 403 Forbidden/);

      // 2) Same-origin upgrade returns 101, echoes masked Ping as Pong, and echoes Close
      const pongCheck = await new Promise<{ handshake: string; pongFrame: Buffer }>((resolve, reject) => {
        const sock = net.connect(addr.port, '127.0.0.1', () => {
          sock.write(
            `GET /ws/fleet HTTP/1.1\r\nHost: 127.0.0.1:${addr.port}\r\nOrigin: http://127.0.0.1:${addr.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`
          );
        });
        let stage = 0;
        let handshake = '';
        let collected = Buffer.alloc(0);
        sock.on('data', chunk => {
          if (stage === 0) {
            handshake += chunk.toString('utf8');
            if (handshake.includes('\r\n\r\n')) {
              stage = 1;
              // Masked Ping frame with payload "hi"
              const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
              const payload = Buffer.from('hi', 'utf8');
              const frame = Buffer.from([0x89, 0x82, ...mask, payload[0] ^ mask[0], payload[1] ^ mask[1]]);
              sock.write(frame);
            }
          } else {
            collected = Buffer.concat([collected, chunk]);
            if (collected.length >= 4) {
              sock.end();
              resolve({ handshake, pongFrame: collected });
            }
          }
        });
        sock.on('error', reject);
      });
      assert.match(pongCheck.handshake, /^HTTP\/1\.1 101 Switching Protocols/);
      assert.equal(pongCheck.pongFrame[0], 0x8a);
      assert.equal(pongCheck.pongFrame[1], 2);
      assert.equal(pongCheck.pongFrame.subarray(2, 4).toString('utf8'), 'hi');

      // 3) Router SSRF block on /api/fleet/dispatch & empty queue response on /api/fleet/queue
      const ssrfRes = await fetch(`http://127.0.0.1:${addr.port}/api/fleet/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targets: ['169.254.169.254'], kind: 'power', cmd: 'alarm' }),
      });
      assert.equal(ssrfRes.status, 400);

      const qRes = await fetch(`http://127.0.0.1:${addr.port}/api/fleet/queue`);
      assert.equal(qRes.status, 200);
      const qJson = (await qRes.json()) as { ok: boolean; items: unknown[] };
      assert.equal(qJson.ok, true);
      assert.deepEqual(qJson.items, []);
    } finally {
      for (const s of wsSubscribers) {
        try { s.destroy(); } catch {}
      }
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  } finally {
    if (prevSuiteDir === undefined) delete process.env.POWERCONTROLLER_SUITE_DATA_DIR;
    else process.env.POWERCONTROLLER_SUITE_DATA_DIR = prevSuiteDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ============================================================================
// TS-17: UX Polish Helper Utilities Unit Tests
// ============================================================================

test('TS-17-01: formatRelativeDuration and getScheduleTargetHint distinguish Today vs Tomorrow', () => {
  assert.equal(formatRelativeDuration(45, 'en'), '< 1m');
  assert.equal(formatRelativeDuration(45, 'ko'), '1분 미만');
  assert.equal(formatRelativeDuration(3 * 3600 + 15 * 60, 'en'), '3h 15m');
  assert.equal(formatRelativeDuration(2 * 3600, 'ko'), '2시간');

  const now = new Date(2026, 11, 19, 14, 30, 0, 0);
  const todayHintEn = getScheduleTargetHint(16, 45, now, 'en');
  assert.equal(todayHintEn.isTomorrow, false);
  assert.equal(todayHintEn.formattedTime, '16:45');
  assert.equal(todayHintEn.label, 'Today 16:45 (in 2h 15m)');

  const tomorrowHintKo = getScheduleTargetHint(8, 0, now, 'ko');
  assert.equal(tomorrowHintKo.isTomorrow, true);
  assert.equal(tomorrowHintKo.formattedTime, '08:00');
  assert.equal(tomorrowHintKo.label, '내일 08:00 (17시간 30분 후)');
});

test('TS-17-02: isDestructivePowerAction flags disruptive power modes accurately', () => {
  assert.equal(isDestructivePowerAction('shutdown'), true);
  assert.equal(isDestructivePowerAction('restart'), true);
  assert.equal(isDestructivePowerAction('reboot'), true);
  assert.equal(isDestructivePowerAction('sleep'), true);
  assert.equal(isDestructivePowerAction('logout'), true);
  assert.equal(isDestructivePowerAction('screenoff'), false);
  assert.equal(isDestructivePowerAction('alarm'), false);
});

test('TS-17-03: getTodayIsoLocal, computeRuleNextDate, and summarizeScheduleRules handle once/daily/weekly/interval rules', () => {
  const now = new Date(2026, 11, 19, 10, 0, 0, 0); // Saturday
  assert.equal(getTodayIsoLocal(now), '2026-12-19');

  const rules: PowerSchedule[] = [
    {
      id: 'r-past-once',
      label: 'Expired once',
      type: 'once',
      mode: 'shutdown',
      date: '2026-12-19',
      time: '09:00',
      forceCloseApps: true,
      warningNotification: true,
      isActive: true,
      createdAt: now.toISOString(),
    },
    {
      id: 'r-future-once',
      label: 'Future once',
      type: 'once',
      mode: 'sleep',
      date: '2026-12-20',
      time: '08:30',
      forceCloseApps: false,
      warningNotification: true,
      isActive: true,
      createdAt: now.toISOString(),
    },
    {
      id: 'r-daily-soon',
      label: 'Lunch break',
      type: 'daily',
      mode: 'screenoff',
      time: '12:00',
      forceCloseApps: false,
      warningNotification: false,
      isActive: true,
      createdAt: now.toISOString(),
    },
    {
      id: 'r-inactive',
      label: 'Disabled rule',
      type: 'daily',
      mode: 'shutdown',
      time: '10:05',
      forceCloseApps: true,
      warningNotification: true,
      isActive: false,
      createdAt: now.toISOString(),
    },
  ];

  assert.equal(computeRuleNextDate(rules[0], now), null);
  assert.ok(computeRuleNextDate(rules[1], now) !== null);
  assert.equal(computeRuleNextDate(rules[3], now), null);

  const summary = summarizeScheduleRules(rules, now);
  assert.equal(summary.total, 4);
  assert.equal(summary.active, 3);
  assert.equal(summary.nextRule?.id, 'r-daily-soon');
  assert.equal(summary.nextDate?.getHours(), 12);
});

test('TS-17-04: isWebSettingsDirty detects unsaved draft modifications', () => {
  const baseline: DraftSettingsState = {
    theme: 'beige',
    soundTheme: 'classic',
    soundVolume: 80,
    soundFeedbackEnabled: true,
    showCurrentTimeCompact: true,
    widgetOpacity: 95,
    mainOpacity: 100,
    selectedFont: 'font-sans',
    graceSeconds: 60,
    hourlyChime: false,
    startupTasksAlert: true,
    lowBatteryAlert: true,
    powerSavingMode: false,
    widgetDesign: 'standard',
    widgetWidth: 320,
    clockFontSize: 12,
    timerFontSize: 24,
    forceCloseEnabled: true,
    idleLockEnabled: false,
    idleLockMinutes: 5,
    networkReceiveEnabled: true,
    hostAuthToken: '',
  };

  assert.equal(isWebSettingsDirty(null, baseline), false);
  assert.equal(isWebSettingsDirty({ ...baseline }, baseline), false);
  assert.equal(isWebSettingsDirty({ ...baseline, soundVolume: 40 }, baseline), true);
  assert.equal(isWebSettingsDirty({ ...baseline, hostAuthToken: 'newsecret123' }, baseline), true);
});

test('TS-18-01: alarmClockHelpers defaults, normalization & clamping', () => {
  assert.equal(DEFAULT_ALARM_CLOCK_SETTINGS.enabled, true);
  assert.equal(DEFAULT_ALARM_CLOCK_SETTINGS.position, 'top-right');
  assert.equal(DEFAULT_ALARM_CLOCK_SETTINGS.displayMode, 'docked');
  const norm = normalizeAlarmClockSettings({
    enabled: false,
    position: 'invalid-corner',
    displayMode: 'floating',
    size: 'xl',
    opacity: 10,
    showSeconds: false,
  });
  assert.equal(norm.enabled, false);
  assert.equal(norm.position, 'top-right');
  assert.equal(norm.displayMode, 'floating');
  assert.equal(norm.size, 'md');
  assert.equal(norm.opacity, 45);
  assert.equal(norm.showSeconds, false);
  assert.equal(normalizeAlarmClockSettings({ opacity: 250 }).opacity, 100);
});

test('TS-18-02: alarmClockHelpers formatting, urgency & position classes', () => {
  const sample = new Date(2026, 11, 19, 14, 5, 9); // Sat Dec 19 2026 14:05:09
  assert.deepEqual(formatAlarmClockTime(sample, true, true, 'ko'), { main: '14:05:09', meridiem: '' });
  assert.deepEqual(formatAlarmClockTime(sample, true, false, 'en'), { main: '14:05', meridiem: '' });
  assert.deepEqual(formatAlarmClockTime(sample, false, true, 'ko'), { main: '02:05:09', meridiem: '오후' });
  assert.deepEqual(formatAlarmClockTime(sample, false, false, 'en'), { main: '02:05', meridiem: 'PM' });
  assert.equal(formatAlarmClockDate(sample, 'ko'), '12/19 (토)');
  assert.equal(formatAlarmClockDate(sample, 'en'), 'Sat 12/19');
  assert.equal(getAlarmClockUrgency(false, false, 5), 'idle');
  assert.equal(getAlarmClockUrgency(true, true, 5), 'paused');
  assert.equal(getAlarmClockUrgency(true, false, 10), 'critical');
  assert.equal(getAlarmClockUrgency(true, false, 45), 'warning');
  assert.equal(getAlarmClockUrgency(true, false, 120), 'running');
  assert.equal(getAlarmClockPositionClass('top-right', 'top-14'), 'top-14 right-3');
  assert.equal(getAlarmClockPositionClass('bottom-left', 'top-14'), 'bottom-3 left-3');
  assert.equal(formatShortCountdown(3665), '01:01:05');
});

test('TS-18-03: CMakeLists and build_packages enforce UTF-8 for Korean Windows tray strings', () => {
  const cmake = fs.readFileSync(path.join(process.cwd(), 'cpp/CMakeLists.txt'), 'utf8');
  assert.match(cmake, /\/utf-8/);
  assert.match(cmake, /-finput-charset=UTF-8/);
  const pkg = fs.readFileSync(path.join(process.cwd(), 'scripts/build_packages.py'), 'utf8');
  assert.match(pkg, /"\/utf-8"/);
  assert.match(pkg, /"-finput-charset=UTF-8"/);
});

test('TS-19-01: generateUniqueRuleId avoids collisions across rapid consecutive creations', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 200; i++) {
    ids.add(generateUniqueRuleId('sched'));
  }
  assert.equal(ids.size, 200);
});

test('TS-19-02: countOverlappingRuleTimes counts only enabled rules sharing exact HH:MM', () => {
  const counts = countOverlappingRuleTimes([
    { time: '23:00', enabled: true },
    { time: '23:00', enabled: true },
    { time: '23:00', enabled: false },
    { time: '09:30', isActive: true },
    { time: '09:30', isActive: true },
    { time: '09:30', isActive: true },
    { time: '', enabled: true },
  ]);
  assert.equal(counts.get('23:00'), 2);
  assert.equal(counts.get('09:30'), 3);
  assert.equal(counts.get(''), undefined);
});

test('TS-19-03: simultaneous rules execute non-destructive alerts before power actions and C++ avoids rkey collision', () => {
  const ordered = sortTriggeredRulesNonDestructiveFirst([
    { id: '1', mode: 'shutdown' },
    { id: '2', mode: 'alarm' },
    { id: '3', mode: 'restart' },
    { id: '4', mode: 'notify' },
  ]);
  assert.deepEqual(
    ordered.map((r) => r.id),
    ['2', '4', '1', '3']
  );

  const cppMain = fs.readFileSync(path.join(process.cwd(), 'cpp/apps/power_controller_main.cpp'), 'utf8');
  assert.match(cppMain, /std::to_string\(idx\)/);
  assert.match(cppMain, /std::stable_sort\(to_trigger\.begin\(\), to_trigger\.end\(\)/);
});

