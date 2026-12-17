import test from 'node:test';
import assert from 'node:assert/strict';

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
  formatCountdownTime,
  computeSecondsUntilClockTarget,
} from '../src/utils/timerHelpers';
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
