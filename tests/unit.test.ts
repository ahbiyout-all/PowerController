import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
  computeNextAlarmForDesktopClock,
  loadAlarmClockSettings,
  saveAlarmClockSettings,
} from '../src/utils/alarmClockHelpers';
import {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  BACKUP_RESTORED_EVENT,
  STORAGE_KEYS,
  MAX_BACKUP_BYTES,
  createBackupSnapshot,
  serializeBackupSnapshot,
  parseAndValidateBackup,
  applyBackupSnapshot,
  buildBackupFilename,
  summarizeBackupSnapshot,
  mergeBackupObjectLists,
  resolveBackupMergeStats,
} from '../src/utils/backupHelpers';
import { validateCommercialLicenseKeyServer, validateEd25519LicenseKeyServer } from '../server/licenseVerifier';
import { buildEnvelopeV31Gcm, verifyAndUnsealEnvelopeV31Gcm } from '../server/cryptoGcm';
import {
  clearOperatorBearerToken,
  getOperatorAuthHeaders,
  getOperatorBearerToken,
  getOperatorUser,
  setOperatorBearerToken,
  setOperatorSession,
} from '../src/utils/operatorSession';
import {
  isValidIsoDate,
  normalizeScheduleExceptions,
  evaluateDateException,
} from '../src/utils/schedulerHolidays';
import { evaluateAndAdvanceWebSchedules } from '../src/utils/webScheduleRunner';
import { estimateEnergySavings, buildEnergyReportCsv } from '../src/utils/energyReport';
import { createOperatorAuthManager } from '../server/operatorAuth';
import { createFleetAuditLogger } from '../server/auditLog';
import {
  choosePreferredHostname,
  DEFAULT_NETWORK_TCP_PORT,
  isIpInSubnet,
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
  normalizeHostTags,
  parseTagsInput,
  formatLatencyBadge,
  getTagChipColor,
  collectFleetTags,
  computeGroupSummaries,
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
  isIpInActiveLanSubnets,
  isVirtualInterfaceName,
  parseWindowsRoutePrintGatewayIps,
  probeTcpPort,
  runPool,
  selectActiveSubnetBroadcasts,
  selectPreferredInterface,
  sendRawTcpJson,
  sendTcpCommandV3,
  serverHwid,
  type AdapterCandidate,
} from '../server/lanTransport';
import {
  absorbDuplicateHwidEntries,
  createLanListeners,
  deduplicateRosterByHwid,
  migrateHostByHwid,
  resolveEffectiveIncomingIp,
  scoreHostIpForRoster,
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
} from '../src/utils/licenseV3';
import {
  FINAL_MINUTE_PULSE_WINDOW_SECONDS,
  isFinalMinutePulseActive,
  isFinalTenSecondsActive,
  shouldShowFinalWarningOverlay,
  computeExtendedRemainingSeconds,
  formatCountdownTime,
  computeSecondsUntilClockTarget,
  computeProgressRingGeometry,
} from '../src/utils/timerHelpers';
import {
  QUICK_PRESET_CATEGORIES,
  QUICK_PRESET_CATEGORY_STORAGE_KEY,
  filterQuickPresets,
  getQuickPresetGroups,
  getQuickPresetSlotButtons,
  isValidQuickPresetCategory,
  loadQuickPresetCategory,
  parseQuickPresetValue,
  saveQuickPresetCategory,
  CUSTOM_QUICK_PRESETS_STORAGE_KEY,
  MAX_CUSTOM_QUICK_PRESETS,
  formatPresetDurationShort,
  sanitizeCustomQuickPresets,
  loadCustomQuickPresets,
  saveCustomQuickPresets,
  createCustomQuickPreset,
  deleteCustomQuickPreset,
  getMergedQuickPresetGroups,
} from '../src/utils/quickPresets';
import {
  buildWeeklyTimeline,
  parseDaysForTimeline,
  parseTimeToMinutes,
  resolveConflictSeverity,
} from '../src/utils/scheduleTimeline';
import {
  DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG,
  PRE_SHUTDOWN_GUARDS_STORAGE_KEY,
  MAX_PROTECTED_APPS,
  normalizeProcessToken,
  normalizeProtectedAppsList,
  parseProtectedAppsInput,
  formatProtectedAppsCsv,
  sanitizePreShutdownGuardConfig,
  loadPreShutdownGuards,
  savePreShutdownGuards,
  isGuardApplicableToMode,
  findMatchingProtectedProcesses,
  evaluatePreShutdownGuards,
  formatIoRate,
} from '../src/utils/preShutdownGuards';
import { soundEngine } from '../src/utils/soundEngine';
import { collectStartupTodayTasks } from '../src/utils/webPowerHelpers';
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
  formatEstimatedCompletionTime,
  resolveScheduleQuickTarget,
  filterScheduleRules,
  filterActivityLogs,
  resolveCompactPrimaryAction,
} from '../src/utils/uxHelpers';
import type { DraftSettingsState } from '../src/components/WebSettingsModal';
import type { PowerSchedule } from '../src/types';
import {
  detectBrowserLanguage,
  getInitialLanguage,
  saveLanguagePreference,
  clearLanguagePreference,
} from '../src/utils/i18n';
import {
  SOUND_THEMES,
  normalizeSoundTheme,
} from '../src/utils/soundEngine';
import {
  isCppWebView2Runtime,
  detectNativeAppRole,
  invokeCppHostRpc,
  postCppHostRpc,
  subscribeCppHostEvents,
} from '../src/utils/cppWebViewBridge';
import {
  UPDATE_STATUS_SYNC_EVENT,
  isValidSemverTag,
  isNewerVersion,
  isTrustedReleaseDownloadUrl,
  isSafeGitHubHtmlUrl,
  sanitizeExpectedSha256,
  sanitizeInstallerFilename,
  validateReleaseManifest,
  formatHttpUpdateError,
  classifyUpdateError,
  loadAutoUpdatePrefs,
  saveAutoUpdatePrefs,
  isVersionSkipped,
  shouldAutoOpenUpdateModal,
  formatUpdateBytes,
  getUpdateStageLabel,
} from '../src/utils/updateHelpers';
import {
  duplicateScheduleRule,
  setAllScheduleRulesActive,
  getBulkRuleToggleState,
  getNextOccurrenceDate,
  getNextOccurrenceString,
  getDaysLabel,
  getScheduleTypeLabel,
  getSchedulerPowerModeLabel,
} from '../src/utils/schedulerRuleHelpers';
import {
  COMPACT_PREF_BOUNDS,
  parseClampedCompactInt,
  sanitizeCompactFont,
  sanitizeCompactDesign,
} from '../src/hooks/useCompactWidgetPrefs';
import { APP_VERSION, APP_RELEASE_DATE, type EnvelopeV3, type LicenseInfo } from '../src/types';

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
  const guard = new ReplayGuardV3();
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

  // Moderate LAN clock drift (90s) is accepted under +/-300s window
  const driftEnv = buildEnvelopeV3(
    JSON.stringify({ cmd: 'sleep' }),
    secret,
    'PC30-1111-2222-3333',
    '192.168.1.50',
    fixedNow - 90
  );
  const driftRes = guard.verifyAndUnseal(driftEnv, secret, fixedNow);
  assert.equal(driftRes.ok, true);

  // Stale timestamp (> 300s skew) rejected
  const staleEnv = buildEnvelopeV3(
    JSON.stringify({ cmd: 'sleep' }),
    secret,
    'PC30-1111-2222-3333',
    '192.168.1.50',
    fixedNow - 360
  );
  const staleRes = guard.verifyAndUnseal(staleEnv, secret, fixedNow);
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.status, 'TIMESTAMP_OUT_OF_WINDOW');

  const stats = guard.getStats();
  assert.equal(stats.verifiedCount, 2);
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

test('TS-04-02: Inno Setup installers define 9 core native DLLs and required LAN firewall ports', () => {
  const issSrc = fs.readFileSync(path.join(process.cwd(), 'PowerController.iss'), 'utf8');
  const netIssSrc = fs.readFileSync(path.join(process.cwd(), 'PowerNetworkScheduler.iss'), 'utf8');
  assert.match(issSrc, /PowerCoreNative\.dll/);
  assert.match(issSrc, /CommanderPingScannerNative\.dll/);
  assert.match(issSrc, /PowerExecNative\.dll/);
  assert.doesNotMatch(issSrc, /DiskFlushNative\.dll/);
  assert.doesNotMatch(issSrc, /AudioDimmerNative\.dll/);
  assert.doesNotMatch(issSrc, /DisplayDdcNative\.dll/);
  assert.match(issSrc, /9988/);
  assert.match(issSrc, /9989/);
  assert.match(issSrc, /9986/);
  assert.match(netIssSrc, /9990/);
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
      operatorAuth: createOperatorAuthManager(tmpDir, path.join(tmpDir, 'operators.json'), () => securityManager.isMasterKeyRequired()),
      auditLogger: createFleetAuditLogger(tmpDir, path.join(tmpDir, 'audit.jsonl')),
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

test('TS-18-01: alarmClockHelpers defaults, desktop-top normalization, Schema v1 compat & clamping', () => {
  assert.equal(DEFAULT_ALARM_CLOCK_SETTINGS.enabled, true);
  assert.equal(DEFAULT_ALARM_CLOCK_SETTINGS.position, 'top-center');
  assert.equal(DEFAULT_ALARM_CLOCK_SETTINGS.displayMode, 'desktop-top');
  const norm = normalizeAlarmClockSettings({
    enabled: false,
    position: 'invalid-corner',
    displayMode: 'floating',
    size: 'xl',
    opacity: 10,
    showSeconds: false,
  });
  assert.equal(norm.enabled, false);
  assert.equal(norm.position, 'top-center');
  assert.equal(norm.displayMode, 'floating');
  assert.equal(norm.size, 'md');
  assert.equal(norm.opacity, 45);
  assert.equal(norm.showSeconds, false);
  assert.equal(normalizeAlarmClockSettings({ opacity: 250 }).opacity, 100);
  // Preserve Schema v1 legacy values when valid
  const legacy = normalizeAlarmClockSettings({ position: 'top-right', displayMode: 'docked' });
  assert.equal(legacy.position, 'top-right');
  assert.equal(legacy.displayMode, 'docked');
});

test('TS-18-02: alarmClockHelpers formatting, urgency, top-center position & Desktop/Web next-alarm parity', () => {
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
  assert.equal(getAlarmClockPositionClass('top-center', 'top-2'), 'top-2 left-1/2 -translate-x-1/2');
  assert.equal(getAlarmClockPositionClass('top-right', 'top-14'), 'top-14 right-3');
  assert.equal(getAlarmClockPositionClass('bottom-left', 'top-14'), 'bottom-3 left-3');
  assert.equal(formatShortCountdown(3665), '01:01:05');

  const deskNext = computeNextAlarmForDesktopClock([
    { id: 'r1', enabled: true, name: 'Night Shutdown', time: '23:30', days: ['매일'], mode: 'shutdown' },
  ], sample);
  assert.ok(deskNext && deskNext.text === '23:30' && deskNext.label === 'Night Shutdown');

  const webNext = computeNextAlarmForDesktopClock([
    { id: 'w1', isActive: true, label: 'Morning Alarm', type: 'daily', time: '16:00', mode: 'alarm' },
  ], sample);
  assert.ok(webNext && webNext.text === '16:00' && webNext.label === 'Morning Alarm');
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
  assert.doesNotMatch(cppMain, /std::string rkey\s*=\s*std::to_string\(idx\)/);
  assert.match(cppMain, /seen_in_pass\[base_key\]\+\+/);
  assert.match(cppMain, /dup_ord == 0/);
  assert.match(cppMain, /std::stable_sort\(to_trigger\.begin\(\), to_trigger\.end\(\)/);
});

test('TS-20-01: updateHelpers preferences default enabled and persist skipped version', () => {
  const storage = createMemoryStorage();
  const def = loadAutoUpdatePrefs(storage);
  assert.equal(def.autoCheckOnStartup, true);
  assert.equal(def.skippedVersion, '');

  const updated = saveAutoUpdatePrefs({ autoCheckOnStartup: false, skippedVersion: 'v3.0.2' }, storage);
  assert.equal(updated.autoCheckOnStartup, false);
  assert.equal(updated.skippedVersion, 'v3.0.2');

  const reloaded = loadAutoUpdatePrefs(storage);
  assert.equal(reloaded.autoCheckOnStartup, false);
  assert.equal(reloaded.skippedVersion, 'v3.0.2');
});

test('TS-20-02: updateHelpers confirmation modal gate respects skipped version and manual override', () => {
  assert.equal(isNewerVersion('v3.0.2', '3.0.1'), true);
  assert.equal(isNewerVersion('v3.0.1', '3.0.1'), false);
  assert.equal(isVersionSkipped('v3.0.2', '3.0.2'), true);
  assert.equal(isVersionSkipped('v3.0.3', 'v3.0.2'), false);

  assert.equal(
    shouldAutoOpenUpdateModal({
      autoOpenOnDetect: true,
      autoCheckOnStartup: true,
      latestTag: 'v3.0.2',
      currentVersion: '3.0.1',
      skippedVersion: 'v3.0.2',
      isManualCheck: false,
    }),
    false
  );

  assert.equal(
    shouldAutoOpenUpdateModal({
      autoOpenOnDetect: true,
      autoCheckOnStartup: false,
      latestTag: 'v3.0.2',
      currentVersion: '3.0.1',
      skippedVersion: '',
      isManualCheck: true,
    }),
    true
  );

  assert.equal(
    shouldAutoOpenUpdateModal({
      autoOpenOnDetect: true,
      autoCheckOnStartup: true,
      latestTag: 'v3.0.3',
      currentVersion: '3.0.1',
      skippedVersion: 'v3.0.2',
      isManualCheck: false,
    }),
    true
  );
});

test('TS-20-03: updateHelpers formats download sizes and localized stages cleanly', () => {
  assert.equal(formatUpdateBytes(0), '0 B');
  assert.equal(formatUpdateBytes(512), '512 B');
  assert.equal(formatUpdateBytes(1536), '1.5 KB');
  assert.equal(formatUpdateBytes(2621440), '2.5 MB');
  assert.match(getUpdateStageLabel('download', 'ko'), /다운로드/);
  assert.match(getUpdateStageLabel('verify', 'en'), /PE & SHA-256/);
});

test('TS-21-01: formatEstimatedCompletionTime computes same-day and tomorrow ETA labels', () => {
  const base = new Date(2026, 4, 15, 23, 30, 0);
  assert.equal(formatEstimatedCompletionTime(0, base, 'en'), null);
  assert.equal(formatEstimatedCompletionTime(-5, base, 'ko'), null);

  const sameDay = formatEstimatedCompletionTime(900, base, 'en');
  assert.ok(sameDay);
  assert.equal(sameDay.timeText, '23:45:00');
  assert.equal(sameDay.isTomorrow, false);
  assert.equal(sameDay.label, 'ETA 23:45:00');

  const nextDayKo = formatEstimatedCompletionTime(3600, base, 'ko');
  assert.ok(nextDayKo);
  assert.equal(nextDayKo.timeText, '00:30:00');
  assert.equal(nextDayKo.isTomorrow, true);
  assert.equal(nextDayKo.label, '완료 예정 내일 00:30:00');
});

test('TS-21-02: resolveScheduleQuickTarget computes relative and fixed 24h targets cleanly', () => {
  const late = new Date(2026, 4, 15, 23, 40, 0);
  assert.deepEqual(resolveScheduleQuickTarget('+30m', late), { hour: 0, minute: 10 });
  assert.deepEqual(resolveScheduleQuickTarget('+1h', late), { hour: 0, minute: 40 });
  assert.deepEqual(resolveScheduleQuickTarget('18:00', late), { hour: 18, minute: 0 });
  assert.deepEqual(resolveScheduleQuickTarget('23:00', late), { hour: 23, minute: 0 });
});

test('TS-21-03: filterScheduleRules and filterActivityLogs filter by status and case-insensitive text', () => {
  const rules = [
    { label: 'Nightly Shutdown', time: '23:00', mode: 'shutdown', isActive: true },
    { name: 'Morning Wake Alarm', time: '08:30', mode: 'alarm', enabled: false },
    { label: 'Lunch Lock', time: '12:15', mode: 'lock', isActive: true },
  ];

  assert.equal(filterScheduleRules(rules, '', 'all').length, 3);
  assert.equal(filterScheduleRules(rules, '', 'active').length, 2);
  assert.equal(filterScheduleRules(rules, '', 'paused').length, 1);
  assert.equal(filterScheduleRules(rules, '23:00', 'active').length, 1);
  assert.equal(filterScheduleRules(rules, 'alarm', 'all').length, 1);
  assert.equal(filterScheduleRules(rules, 'alarm', 'active').length, 0);

  const logs = [
    '[10:00:00] Timer started for shutdown',
    '[10:05:00] Fleet WOL sent to 192.168.1.50',
    '[10:10:00] Settings saved cleanly',
  ];
  assert.equal(filterActivityLogs(logs, '').length, 3);
  assert.equal(filterActivityLogs(logs, 'WOL').length, 1);
  assert.equal(filterActivityLogs(logs, 'timer').length, 1);
});

test('TS-21-04: compact widget primary action & fleet/modal UX regressions', () => {
  assert.equal(resolveCompactPrimaryAction('idle'), 'start');
  assert.equal(resolveCompactPrimaryAction('running'), 'pause');
  assert.equal(resolveCompactPrimaryAction('paused'), 'resume');
  assert.equal(resolveCompactPrimaryAction('complete'), 'start');

  const compactSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/CompactWidget.tsx'), 'utf8');
  assert.match(compactSrc, /resolveCompactPrimaryAction\(timerState\)/);
  assert.match(compactSrc, /minimalPrimaryAction === 'resume'/);

  const fleetSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/FleetHostMatrix.tsx'), 'utf8');
  assert.match(fleetSrc, /onToggleSelectAllVisible/);
  assert.doesNotMatch(fleetSrc, /import\s*\{[^}]*\bCheck\b[^}]*\}\s*from\s*'lucide-react'/);
});

test('TS-21-05: WebLogsTab log search/copy parity and TopRightAlarmClock accessibility attributes', () => {
  const webLogsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebLogsTab.tsx'), 'utf8');
  assert.match(webLogsSrc, /filterActivityLogs\(logs,\s*logQuery\)/);
  assert.match(webLogsSrc, /navigator\.clipboard\?\.writeText/);

  const clockSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/TopRightAlarmClock.tsx'), 'utf8');
  assert.match(clockSrc, /aria-label=\{L\('알람 시계 옵션',\s*'Alarm clock options'\)\}/);
  assert.match(clockSrc, /aria-expanded=\{popoverOpen\}/);
});

test('TS-22-01: backupHelpers round-trips preferences, schedules, and favorites cleanly', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  map.set(STORAGE_KEYS.theme, 'dark');
  map.set(STORAGE_KEYS.soundTheme, 'marimba');
  map.set(STORAGE_KEYS.soundVolume, '72');
  map.set(STORAGE_KEYS.hourlyChime, 'true');
  map.set(STORAGE_KEYS.idleLockEnabled, 'true');
  map.set(STORAGE_KEYS.idleLockMinutes, '15');
  map.set(STORAGE_KEYS.webRules, JSON.stringify([{ id: 'r1', label: 'Night Off', time: '23:00', mode: 'shutdown' }]));
  map.set(STORAGE_KEYS.desktopRules, JSON.stringify([{ id: 'd1', name: 'Alarm', time: '09:00', mode: 'alarm' }]));
  map.set(STORAGE_KEYS.favorites, JSON.stringify([{ id: 'f1', label: '30m Sleep', mode: 'sleep', durationSec: 1800 }]));

  const fixedNow = new Date(2026, 11, 20, 15, 0, 0);
  const snapshot = createBackupSnapshot('3.0.1', mockStorage, fixedNow);
  assert.equal(snapshot.schemaVersion, BACKUP_SCHEMA_VERSION);
  assert.equal(snapshot.appId, BACKUP_APP_ID);
  assert.equal(snapshot.preferences.theme, 'dark');
  assert.equal(snapshot.preferences.soundTheme, 'classic');
  assert.equal(snapshot.preferences.soundVolume, 72);
  assert.equal(snapshot.schedules.length, 1);
  assert.equal(snapshot.desktopSchedules.length, 1);
  assert.equal(snapshot.favorites.length, 1);
  assert.equal(buildBackupFilename('3.0.1', fixedNow), 'powercontroller-backup-v3.0.1-20261220.json');

  const raw = serializeBackupSnapshot(snapshot);
  const parsed = parseAndValidateBackup(raw);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const targetMap = new Map<string, string>();
  const targetStorage = {
    getItem: (k: string) => targetMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      targetMap.set(k, v);
    },
  };
  const summary = applyBackupSnapshot(parsed.data, targetStorage);
  assert.equal(summary.appliedPreferences, 6);
  assert.equal(summary.webRulesCount, 1);
  assert.equal(summary.desktopRulesCount, 1);
  assert.equal(summary.favoritesCount, 1);
  assert.equal(targetMap.get(STORAGE_KEYS.theme), 'dark');
  assert.equal(targetMap.get(STORAGE_KEYS.soundTheme), 'classic');
});

test('TS-22-02: parseAndValidateBackup rejects invalid payloads, clamps values, and strips unsafe keys', () => {
  assert.deepEqual(parseAndValidateBackup(''), { ok: false, error: 'empty_payload' });
  assert.deepEqual(parseAndValidateBackup('{broken'), { ok: false, error: 'invalid_json' });
  assert.deepEqual(parseAndValidateBackup('[]'), { ok: false, error: 'invalid_format' });
  assert.deepEqual(
    parseAndValidateBackup(JSON.stringify({ appId: 'OtherApp', schemaVersion: 1 })),
    { ok: false, error: 'unsupported_app' }
  );
  assert.deepEqual(
    parseAndValidateBackup(JSON.stringify({ appId: 'PowerController', schemaVersion: 99 })),
    { ok: false, error: 'unsupported_schema' }
  );
  assert.deepEqual(parseAndValidateBackup('x'.repeat(MAX_BACKUP_BYTES + 1)), {
    ok: false,
    error: 'file_too_large',
  });

  const crafted =
    '{"schemaVersion":1,"appId":"PowerController","appVersion":"3.0.1","preferences":{"theme":"neon","soundTheme":"unknown","soundVolume":180,"idleLockMinutes":0,"alarmClock":{"opacity":12,"size":"xl"}},"schedules":[{"id":"ok","__proto__":{"polluted":true}},"bad-entry",123],"desktopSchedules":[],"favorites":[]}';
  const res = parseAndValidateBackup(crafted);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.preferences.theme, undefined);
  assert.equal(res.data.preferences.soundTheme, undefined);
  assert.equal(res.data.preferences.soundVolume, 100);
  assert.equal(res.data.preferences.idleLockMinutes, 1);
  assert.equal(res.data.preferences.alarmClock?.opacity, 45);
  assert.equal(res.data.preferences.alarmClock?.size, 'md');
  assert.equal(res.data.schedules.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(res.data.schedules[0], '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('TS-22-03: Vite manualChunks and App/DesktopNetworkSchedulerWindow lazy loading are configured', () => {
  const viteSrc = fs.readFileSync(path.join(process.cwd(), 'vite.config.ts'), 'utf8');
  assert.match(viteSrc, /return\s+'vendor-motion'/);
  assert.doesNotMatch(viteSrc, /vendor-charts/);
  assert.match(viteSrc, /return\s+'vendor-react'/);

  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /React\.lazy\(\(\) => import\('\.\/components\/AdvancedScheduler'\)\)/);
  assert.match(appSrc, /React\.lazy\(\(\) => import\('\.\/components\/LabNetworkFleetPanel'\)\)/);
  assert.match(appSrc, /React\.lazy\(\(\) => import\('\.\/components\/CompactWidget'\)\)/);

  const webSettingsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebSettingsModal.tsx'), 'utf8');
  assert.match(webSettingsSrc, /BackupRestoreCard/);
  const desktopSettingsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopSettingsTab.tsx'), 'utf8');
  assert.match(desktopSettingsSrc, /BackupRestoreCard/);
});

test('TS-23-01: summarizeBackupSnapshot computes accurate counts and preview fields', () => {
  const snapshot = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appId: BACKUP_APP_ID,
    appVersion: '3.0.1',
    exportedAt: '2026-12-20T12:00:00.000Z',
    preferences: {
      theme: 'dark' as const,
      lang: 'ko' as const,
      soundTheme: 'classic' as const,
      soundVolume: 65,
      hourlyChime: true,
      alarmClock: { ...DEFAULT_ALARM_CLOCK_SETTINGS, enabled: false },
    },
    schedules: [{ id: 'w1' }, { id: 'w2' }],
    desktopSchedules: [{ id: 'd1' }],
    favorites: [{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }],
  };
  const summary = summarizeBackupSnapshot(snapshot);
  assert.equal(summary.appVersion, '3.0.1');
  assert.equal(summary.preferenceCount, 6);
  assert.equal(summary.webRulesCount, 2);
  assert.equal(summary.desktopRulesCount, 1);
  assert.equal(summary.favoritesCount, 3);
  assert.equal(summary.theme, 'dark');
  assert.equal(summary.lang, 'ko');
  assert.equal(summary.soundTheme, 'classic');
  assert.equal(summary.soundVolume, 65);
  assert.equal(summary.alarmClockEnabled, false);
  assert.equal(BACKUP_RESTORED_EVENT, 'power:backup-restored');
});

test('TS-23-02: BackupRestoreCard stages preview before live apply and listeners sync without reload', () => {
  const cardSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/BackupRestoreCard.tsx'), 'utf8');
  assert.match(cardSrc, /summarizeBackupSnapshot/);
  assert.match(cardSrc, /setPendingBackup\(parsed\.data\)/);
  assert.match(cardSrc, /handleConfirmApply/);
  assert.match(cardSrc, /Apply Live/);
  assert.doesNotMatch(cardSrc, /reload recommended/i);
  assert.doesNotMatch(cardSrc, /새로고침 권장/);

  for (const rel of [
    'src/hooks/useWebRuntimeSync.ts',
    'src/hooks/useDesktopController.ts',
    'src/components/AdvancedScheduler.tsx',
    'src/components/FavoritesManager.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /useBackupRestoreSync\(/, `${rel} must subscribe via useBackupRestoreSync`);
  }
  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /useWebRuntimeSync\(/, 'src/App.tsx must wire useWebRuntimeSync');
});

test('TS-23-03: App.tsx and CompactWidget.tsx extracted hooks and sub-components are wired cleanly', () => {
  const expectedFiles = [
    'src/hooks/useBackupRestoreSync.ts',
    'src/hooks/useCompactWidgetPrefs.ts',
    'src/components/compact/CompactWidgetShared.ts',
    'src/components/compact/CompactConfigDrawer.tsx',
    'src/components/compact/CompactControlSections.tsx',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted module: ${rel}`);
  }

  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /useCompactWidgetPrefs\(/);

  const compactSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/CompactWidget.tsx'), 'utf8');
  assert.match(compactSrc, /CompactConfigDrawer/);
  assert.match(compactSrc, /CompactControlButtons/);
  assert.match(compactSrc, /CompactDialerInput/);
  assert.match(compactSrc, /CompactQuickPresets/);
  assert.match(compactSrc, /COMPACT_ACTION_ITEMS/);
});

test('TS-24-01: backupHelpers supports optional widget/timer prefs while keeping Schema v1 compatibility', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  map.set(STORAGE_KEYS.widgetDesign, 'cyber');
  map.set(STORAGE_KEYS.widgetWidth, '380');
  map.set(STORAGE_KEYS.clockFontSize, '14');
  map.set(STORAGE_KEYS.timerFontSize, '30');
  map.set(STORAGE_KEYS.widgetOpacity, '85');
  map.set(STORAGE_KEYS.mainOpacity, '90');
  map.set(STORAGE_KEYS.showCurrentTimeCompact, 'true');
  map.set(STORAGE_KEYS.selectedFont, 'font-mono');
  map.set(STORAGE_KEYS.graceSeconds, '45');
  map.set(STORAGE_KEYS.forceCloseEnabled, 'false');

  const snapshot = createBackupSnapshot('3.0.1', mockStorage);
  assert.equal(snapshot.schemaVersion, BACKUP_SCHEMA_VERSION);
  assert.equal(snapshot.preferences.widgetDesign, 'standard');
  assert.equal(snapshot.preferences.widgetWidth, 380);
  assert.equal(snapshot.preferences.clockFontSize, 14);
  assert.equal(snapshot.preferences.timerFontSize, 30);
  assert.equal(snapshot.preferences.widgetOpacity, 85);
  assert.equal(snapshot.preferences.mainOpacity, 90);
  assert.equal(snapshot.preferences.showCurrentTimeCompact, true);
  assert.equal(snapshot.preferences.selectedFont, 'font-mono');
  assert.equal(snapshot.preferences.graceSeconds, 45);
  assert.equal(snapshot.preferences.forceCloseEnabled, false);

  const summary = summarizeBackupSnapshot(snapshot);
  assert.equal(summary.widgetDesign, 'standard');
  assert.equal(summary.graceSeconds, 45);
  assert.equal(summary.forceCloseEnabled, false);
  assert.equal(summary.preferenceCount, 10);

  // Older Schema v1 backups without widget/timer prefs must still validate cleanly
  const legacyV1 = parseAndValidateBackup(
    JSON.stringify({
      schemaVersion: 1,
      appId: BACKUP_APP_ID,
      appVersion: '3.0.1',
      preferences: { theme: 'beige', widgetWidth: 999, graceSeconds: -10, selectedFont: 'bad-font' },
      schedules: [],
      desktopSchedules: [],
      favorites: [],
    })
  );
  assert.equal(legacyV1.ok, true);
  if (!legacyV1.ok) return;
  assert.equal(legacyV1.data.preferences.theme, 'beige');
  assert.equal(legacyV1.data.preferences.widgetWidth, 440);
  assert.equal(legacyV1.data.preferences.graceSeconds, 0);
  assert.equal(legacyV1.data.preferences.selectedFont, undefined);
});

test('TS-24-02: mergeBackupObjectLists and applyBackupSnapshot merge mode preserve existing items and compute delta stats', () => {
  const existingList = [
    { id: 'r1', label: 'Existing 1', time: '22:00' },
    { id: 'r2', label: 'Existing 2', time: '23:00' },
  ];
  const incomingList = [
    { id: 'r2', label: 'Updated 2', time: '23:30' },
    { id: 'r3', label: 'Added 3', time: '07:00' },
  ];
  const mergeRes = mergeBackupObjectLists(existingList, incomingList);
  assert.equal(mergeRes.total, 3);
  assert.equal(mergeRes.added, 1);
  assert.equal(mergeRes.updated, 1);
  assert.equal(mergeRes.merged[1].label, 'Updated 2');
  assert.equal(mergeRes.merged[2].id, 'r3');

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  store.set(STORAGE_KEYS.webRules, JSON.stringify(existingList));
  store.set(STORAGE_KEYS.favorites, JSON.stringify([{ id: 'f1', label: 'Keep Fav' }]));

  const currentSnap = createBackupSnapshot('3.0.1', mockStorage);
  const incomingSnap = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appId: BACKUP_APP_ID,
    appVersion: '3.0.1',
    exportedAt: '2026-12-21T00:00:00.000Z',
    preferences: { theme: 'dark' as const },
    schedules: incomingList,
    desktopSchedules: [{ id: 'd1', name: 'Desk Rule' }],
    favorites: [{ id: 'f2', label: 'New Fav' }],
  };

  const stats = resolveBackupMergeStats(currentSnap, incomingSnap);
  assert.deepEqual(stats.web, { total: 3, added: 1, updated: 1 });
  assert.deepEqual(stats.desktop, { total: 1, added: 1, updated: 0 });
  assert.deepEqual(stats.favorites, { total: 2, added: 1, updated: 0 });

  const applied = applyBackupSnapshot(incomingSnap, mockStorage, { mode: 'merge' });
  assert.equal(applied.mode, 'merge');
  assert.equal(applied.webRulesCount, 3);
  assert.equal(applied.addedWebRules, 1);
  assert.equal(applied.favoritesCount, 2);
  assert.equal(applied.addedFavorites, 1);

  const reverted = applyBackupSnapshot(currentSnap, mockStorage, { mode: 'replace' });
  assert.equal(reverted.mode, 'replace');
  assert.equal(reverted.webRulesCount, 2);
  assert.equal(reverted.favoritesCount, 1);
});

test('TS-24-03: BackupRestoreCard exposes Merge/Replace/Undo UI and extracted desktop/server modules are wired', () => {
  const cardSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/BackupRestoreCard.tsx'), 'utf8');
  assert.match(cardSrc, /role="radiogroup"/);
  assert.match(cardSrc, /setRestoreMode\('merge'\)/);
  assert.match(cardSrc, /setRestoreMode\('replace'\)/);
  assert.match(cardSrc, /handleUndoRestore/);
  assert.match(cardSrc, /resolveBackupMergeStats/);

  for (const rel of [
    'src/hooks/useDesktopHostPrefs.ts',
    'server/fleetDiscoveryRoutes.ts',
    'server/fleetSecurityRoutes.ts',
  ]) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted module: ${rel}`);
  }

  const desktopHookSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopController.ts'), 'utf8');
  assert.match(desktopHookSrc, /useDesktopHostPrefs\(/);
  assert.match(desktopHookSrc, /p\.forceCloseEnabled/);

  const routesSrc = fs.readFileSync(path.join(process.cwd(), 'server/fleetRoutes.ts'), 'utf8');
  assert.match(routesSrc, /registerFleetDiscoveryRoutes\(router, ctx\)/);
  assert.match(routesSrc, /registerFleetSecurityRoutes\(router, ctx\)/);
});

test('TS-25-01: App.tsx extracted hooks and layout/modal sub-components are wired cleanly', () => {
  const expectedFiles = [
    'src/hooks/useWebLogsAndNotifications.ts',
    'src/hooks/useWebAppPreferences.ts',
    'src/hooks/useWebSettingsDraft.ts',
    'src/hooks/useWebTimerController.ts',
    'src/components/WebNotificationToast.tsx',
    'src/components/DesktopShellLayout.tsx',
    'src/components/WebExplorerWindow.tsx',
    'src/components/WebExplorerModals.tsx',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted module: ${rel}`);
  }

  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /useWebLogsAndNotifications\(/);
  assert.match(appSrc, /useWebAppPreferences\(/);
  assert.match(appSrc, /useWebSettingsDraft\(/);
  assert.match(appSrc, /useWebTimerController\(/);
  assert.match(appSrc, /<DesktopShellLayout/);
  assert.match(appSrc, /<WebExplorerWindow/);
  assert.match(appSrc, /<WebExplorerModals/);
  assert.ok(appSrc.split('\n').length < 650, `Expected slim App.tsx (<650 lines), got ${appSrc.split('\n').length}`);
});

test('TS-26-01: schedulerRuleHelpers duplicate, bulk toggle, occurrence, and label helpers', () => {
  const baseRule: PowerSchedule = {
    id: 'rule-base-1',
    label: 'Evening Sleep',
    type: 'weekly',
    mode: 'sleep',
    time: '23:30',
    days: [1, 2, 3, 4, 5],
    isActive: false,
    forceCloseApps: true,
    warningNotification: true,
    createdAt: '2026-12-20T08:00:00.000Z',
    lastExecuted: '2026-12-20T23:30:00.000Z',
  };

  const dupEn = duplicateScheduleRule(baseRule, 'en', '2026-12-21T09:00:00.000Z');
  assert.notEqual(dupEn.id, baseRule.id);
  assert.equal(dupEn.label, 'Evening Sleep (Copy)');
  assert.equal(dupEn.isActive, true);
  assert.equal(dupEn.lastExecuted, undefined);
  assert.equal(dupEn.createdAt, '2026-12-21T09:00:00.000Z');
  assert.deepEqual(dupEn.days, [1, 2, 3, 4, 5]);
  assert.notEqual(dupEn.days, baseRule.days, 'duplicated days array must be cloned');

  const dupKo = duplicateScheduleRule(baseRule, 'ko');
  assert.equal(dupKo.label, 'Evening Sleep (복제)');

  assert.equal(getBulkRuleToggleState([]), 'empty');
  assert.equal(getBulkRuleToggleState([{ ...baseRule, isActive: true }]), 'all_active');
  assert.equal(getBulkRuleToggleState([{ ...baseRule, isActive: false }]), 'all_paused');
  assert.equal(
    getBulkRuleToggleState([
      { ...baseRule, id: 'a', isActive: true },
      { ...baseRule, id: 'b', isActive: false },
    ]),
    'mixed'
  );

  const allOn = setAllScheduleRulesActive([baseRule, { ...baseRule, id: 'b', isActive: true }], true);
  assert.equal(allOn.every(r => r.isActive), true);
  assert.equal(baseRule.isActive, false, 'setAllScheduleRulesActive must not mutate input');

  const allOff = setAllScheduleRulesActive(allOn, false);
  assert.equal(allOff.every(r => !r.isActive), true);

  // Monday 2026-12-21 10:00 local time
  const now = new Date(2026, 11, 21, 10, 0, 0, 0);
  const onceDate = getNextOccurrenceDate(
    { ...baseRule, type: 'once', date: '2026-12-25', time: '09:15', isActive: true },
    now
  );
  assert.ok(onceDate);
  assert.equal(onceDate.getFullYear(), 2026);
  assert.equal(onceDate.getMonth(), 11);
  assert.equal(onceDate.getDate(), 25);
  assert.equal(onceDate.getHours(), 9);
  assert.equal(onceDate.getMinutes(), 15);

  const dailyTomorrow = getNextOccurrenceDate(
    { ...baseRule, type: 'daily', time: '08:00', isActive: true },
    now
  );
  assert.ok(dailyTomorrow);
  assert.equal(dailyTomorrow.getDate(), 22);

  const weeklyNext = getNextOccurrenceDate({ ...baseRule, isActive: true }, now);
  assert.ok(weeklyNext);
  assert.equal(weeklyNext.getDate(), 21);
  assert.equal(weeklyNext.getHours(), 23);

  assert.equal(getNextOccurrenceDate({ ...baseRule, days: [], isActive: true }, now), null);

  const intervalRule: PowerSchedule = {
    ...baseRule,
    type: 'interval',
    intervalMinutes: 30,
    isActive: true,
    createdAt: new Date(2026, 11, 21, 9, 45, 0, 0).toISOString(),
  };
  const nextInterval = getNextOccurrenceDate(intervalRule, now);
  assert.ok(nextInterval);
  assert.equal(nextInterval.getHours(), 10);
  assert.equal(nextInterval.getMinutes(), 15);

  assert.equal(getNextOccurrenceString(baseRule, now, 'en'), 'Paused');
  assert.equal(getNextOccurrenceString(baseRule, now, 'ko'), '일시 정지됨');
  assert.match(getNextOccurrenceString({ ...baseRule, isActive: true }, now, 'en'), /^Runs in 13h 30m 0s$/);
  assert.match(getNextOccurrenceString({ ...baseRule, isActive: true }, now, 'ko'), /^13시간 30분 0초 후 실행$/);

  assert.equal(getDaysLabel([1, 2, 3, 4, 5], 'en'), 'Weekdays (Mon-Fri)');
  assert.equal(getDaysLabel([0, 1, 2, 3, 4, 5, 6], 'ko'), '매일');
  assert.equal(getDaysLabel([], 'en'), 'None');
  assert.equal(getScheduleTypeLabel('interval', 'en'), 'Interval');
  assert.equal(getSchedulerPowerModeLabel('alarm', 'ko'), '예약 알람 알림');
});

test('TS-26-02: TS-26 modular splits for desktop/fleet hooks, scheduler, update banner, and settings modals are wired', () => {
  const expectedFiles = [
    'src/hooks/useDesktopSoundPrefs.ts',
    'src/hooks/useDesktopIdleLock.ts',
    'src/hooks/useDesktopHostSync.ts',
    'src/hooks/useFleetRealtimeSync.ts',
    'src/hooks/useFleetRosterActions.ts',
    'src/hooks/useFleetRemoteActions.ts',
    'src/utils/schedulerRuleHelpers.ts',
    'src/components/scheduler/SchedulerRuleForm.tsx',
    'src/components/scheduler/SchedulerRuleCard.tsx',
    'src/hooks/useGitHubReleaseCheck.ts',
    'src/components/update/UpdateModal.tsx',
    'src/components/settings/WebSettingsGeneralSections.tsx',
    'src/components/settings/WebSettingsSystemSections.tsx',
    'src/components/settings/DesktopSettingsSoundSection.tsx',
    'src/components/settings/DesktopSettingsInfoSections.tsx',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted module: ${rel}`);
  }

  const desktopSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopController.ts'), 'utf8');
  assert.match(desktopSrc, /useDesktopSoundPrefs\(/);
  assert.match(desktopSrc, /useDesktopIdleLock\(/);
  assert.match(desktopSrc, /useDesktopHostSync\(/);
  assert.match(desktopSrc, /useDesktopHostPrefs\(/);
  assert.match(desktopSrc, /useBackupRestoreSync\(/);

  const fleetSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useLabNetworkFleet.ts'), 'utf8');
  assert.match(fleetSrc, /useFleetRealtimeSync\(/);
  assert.match(fleetSrc, /useFleetRosterActions\(/);
  assert.match(fleetSrc, /useFleetRemoteActions\(/);

  const schedSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/AdvancedScheduler.tsx'), 'utf8');
  assert.match(schedSrc, /duplicateScheduleRule/);
  assert.match(schedSrc, /getBulkRuleToggleState/);
  assert.match(schedSrc, /setAllScheduleRulesActive/);
  assert.match(schedSrc, /SchedulerRuleForm/);
  assert.match(schedSrc, /SchedulerRuleCard/);
  assert.match(schedSrc, /export \{ POPULAR_SCHEDULE_TITLES \}/);

  const cardSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/scheduler/SchedulerRuleCard.tsx'), 'utf8');
  assert.match(cardSrc, /onDuplicate/);

  const bannerSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/GitHubUpdateBanner.tsx'), 'utf8');
  assert.match(bannerSrc, /useGitHubReleaseCheck/);
  assert.match(bannerSrc, /UpdateModal/);
  assert.match(bannerSrc, /export \{[^}]*resolveUpdateAppMeta[^}]*isNewer[^}]*useGitHubReleaseCheck[^}]*UpdateModal/);

  const webSettingsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebSettingsModal.tsx'), 'utf8');
  assert.match(webSettingsSrc, /WebSettingsGeneralSections/);
  assert.match(webSettingsSrc, /WebSettingsSystemSections/);
  assert.match(webSettingsSrc, /BackupRestoreCard/);

  const desktopSettingsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopSettingsModal.tsx'), 'utf8');
  assert.match(desktopSettingsSrc, /DesktopSettingsSoundSection/);
  assert.match(desktopSettingsSrc, /DesktopSettingsInfoSections/);
});

test('TS-27-01: App.tsx remaining web layout containers are extracted cleanly', () => {
  const expectedFiles = [
    'src/components/WebWorkspaceFrame.tsx',
    'src/components/WebSimulatorOverlay.tsx',
    'src/components/WebCompactWidgetStage.tsx',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted container: ${rel}`);
  }

  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /<WebWorkspaceFrame/);
  assert.match(appSrc, /<WebSimulatorOverlay/);
  assert.match(appSrc, /<WebCompactWidgetStage/);
  assert.doesNotMatch(appSrc, /from 'motion\/react'/);
  assert.doesNotMatch(appSrc, /import PowerSimulator from/);
  assert.doesNotMatch(appSrc, /id="explorer-main-container"/);
  assert.ok(appSrc.split('\n').length < 615, `Expected slimmer App.tsx (<615 lines), got ${appSrc.split('\n').length}`);

  const frameSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebWorkspaceFrame.tsx'), 'utf8');
  assert.match(frameSrc, /id="explorer-main-container"/);
  assert.match(frameSrc, /<AnimatePresence/);

  const simSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebSimulatorOverlay.tsx'), 'utf8');
  assert.doesNotMatch(simSrc, /<PowerSimulator/);
  assert.match(simSrc, /role="dialog"/);
  assert.match(simSrc, /aria-modal="true"/);
  assert.match(simSrc, /Escape/);

  const compactStageSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebCompactWidgetStage.tsx'), 'utf8');
  assert.match(compactStageSrc, /<Suspense/);
  assert.match(compactStageSrc, /CompactWidgetComponent/);
});

test('TS-28-01: timer, desktop, compact, and update UI modules are cleanly split with safe UX fixes', () => {
  const expectedFiles = [
    'src/components/timer/WebTimerModeSelector.tsx',
    'src/components/timer/WebTimerTelemetryPanel.tsx',
    'src/components/timer/WebTimerSubToolsPanel.tsx',
    'src/components/timer/DesktopPowerModeSelector.tsx',
    'src/components/timer/DesktopTimeInputsPanel.tsx',
    'src/components/desktop/DesktopMainUtilityWindow.tsx',
    'src/components/desktop/DesktopSettingsSoundCard.tsx',
    'src/components/desktop/DesktopSettingsConnectionCard.tsx',
    'src/components/compact/CompactWidgetDesigns.tsx',
    'src/components/update/UpdateModalSections.tsx',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted UI module: ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/timer/WebTimerAuthorFooter.tsx')), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/desktop/DesktopSettingsDeveloperCard.tsx')), false);

  const webTabSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebTimerControlTab.tsx'), 'utf8');
  assert.match(webTabSrc, /WebTimerModeSelector/);
  assert.match(webTabSrc, /WebTimerTelemetryPanel/);
  assert.match(webTabSrc, /WebTimerSubToolsPanel/);
  assert.doesNotMatch(webTabSrc, /WebTimerAuthorFooter/);

  const desktopTabSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopControlTab.tsx'), 'utf8');
  assert.match(desktopTabSrc, /DesktopPowerModeSelector/);
  assert.match(desktopTabSrc, /DesktopTimeInputsPanel/);

  const desktopViewSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopAppView.tsx'), 'utf8');
  assert.match(desktopViewSrc, /<DesktopMainUtilityWindow/);

  const desktopSettingsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopSettingsTab.tsx'), 'utf8');
  assert.match(desktopSettingsSrc, /DesktopSettingsSoundCard/);
  assert.match(desktopSettingsSrc, /DesktopSettingsConnectionCard/);
  assert.doesNotMatch(desktopSettingsSrc, /DesktopSettingsDeveloperCard/);
  assert.match(desktopSettingsSrc, /BackupRestoreCard/);

  const compactSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/CompactWidget.tsx'), 'utf8');
  assert.match(compactSrc, /CompactStandardView/);
  assert.match(compactSrc, /minimal_bar/);
  assert.doesNotMatch(compactSrc, /CompactCyberHudView/);
  assert.doesNotMatch(compactSrc, /CompactRetroLedView/);
  assert.doesNotMatch(compactSrc, /CompactCleanCardView/);
  assert.match(compactSrc, /resolveCompactPrimaryAction\(timerState\)/);

  const compactDesignsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/compact/CompactWidgetDesigns.tsx'), 'utf8');
  assert.match(compactDesignsSrc, /aria-label=/);

  const updateModalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/update/UpdateModal.tsx'), 'utf8');
  assert.match(updateModalSrc, /UpdateConfirmPanel/);
  assert.match(updateModalSrc, /UpdateProgressPanel/);
  assert.match(updateModalSrc, /UpdateRepoInfoCard/);
  assert.match(updateModalSrc, /UpdateDeveloperFooterCard/);
  assert.match(updateModalSrc, /e\.key === 'Escape' && selfUpdateStage !== 'installing'/);
  assert.match(updateModalSrc, /aria-label=/);
});

test('TS-28-02: server fleetRoutes handlers are split into focused route modules preserving SSRF guards', () => {
  const expectedFiles = [
    'server/fleetRulesRoutes.ts',
    'server/fleetRosterRoutes.ts',
    'server/fleetDispatchRoutes.ts',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted route module: ${rel}`);
  }

  const routerSrc = fs.readFileSync(path.join(process.cwd(), 'server/fleetRoutes.ts'), 'utf8');
  assert.match(routerSrc, /registerFleetDiscoveryRoutes\(router, ctx\)/);
  assert.match(routerSrc, /registerFleetSecurityRoutes\(router, ctx\)/);
  assert.match(routerSrc, /registerFleetRulesRoutes\(router, ctx\)/);
  assert.match(routerSrc, /registerFleetRosterRoutes\(router, ctx\)/);
  assert.match(routerSrc, /registerFleetDispatchRoutes\(router, ctx\)/);
  assert.match(routerSrc, /export interface FleetRoutesContext/);
  assert.match(routerSrc, /export interface TcpCommandV3Ack/);
  assert.match(routerSrc, /export function createFleetRouter/);

  for (const rel of expectedFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /isAllowedLanIpv4/, `Expected SSRF LAN IPv4 guard in ${rel}`);
  }
});

test('TS-29-01: backupHelpers splits preserve exports with timestamped export and conflict summary', () => {
  const expectedFiles = [
    'src/utils/backup/backupSchema.ts',
    'src/utils/backup/backupMerge.ts',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted module: ${rel}`);
  }

  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/utils/scriptGenerators.ts')), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/PackagerGuide.tsx')), false);

  const fixedNow = new Date(2026, 11, 22, 9, 5, 7);
  assert.equal(buildBackupFilename('3.0.1', fixedNow), 'powercontroller-backup-v3.0.1-20261222.json');
  assert.equal(
    buildBackupFilename('3.0.1', fixedNow, { includeTime: true }),
    'powercontroller-backup-v3.0.1-20261222-090507.json'
  );

  const backupMergeSrc = fs.readFileSync(path.join(process.cwd(), 'src/utils/backup/backupMerge.ts'), 'utf8');
  assert.match(backupMergeSrc, /includeTime:\s*true/);

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  store.set(STORAGE_KEYS.webRules, JSON.stringify([{ id: 'w1', label: 'Old' }]));
  const snap = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appId: BACKUP_APP_ID,
    appVersion: '3.0.1',
    exportedAt: '2026-12-22T09:05:07.000Z',
    preferences: { theme: 'dark' as const },
    schedules: [
      { id: 'w1', label: 'New' },
      { id: 'w2', label: 'Added' },
    ],
    desktopSchedules: [],
    favorites: [],
  };
  const applied = applyBackupSnapshot(snap, mockStorage, { mode: 'merge' });
  assert.equal(applied.addedWebRules, 1);
  assert.equal(applied.updatedWebRules, 1);

  const cardSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/BackupRestoreCard.tsx'), 'utf8');
  assert.match(cardSrc, /totalMergeConflicts/);
  assert.match(cardSrc, /updatedWebRules/);
  assert.match(cardSrc, /role="note"/);
});

test('TS-29-02: server lanListeners and useCommercialSecurity are split into focused modules preserving guards', () => {
  const lanFiles = [
    'server/lanPairingListener.ts',
    'server/lanSessionListener.ts',
    'server/lanBeaconListener.ts',
  ];
  for (const rel of lanFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing LAN listener module: ${rel}`);
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /isAllowedLanIpv4/, `Expected LAN IPv4 guard in ${rel}`);
  }

  const lanIndex = fs.readFileSync(path.join(process.cwd(), 'server/lanListeners.ts'), 'utf8');
  assert.match(lanIndex, /startPairingTcpListener/);
  assert.match(lanIndex, /startSessionServer/);
  assert.match(lanIndex, /startUdpBeaconReceiver/);
  assert.match(lanIndex, /export function migrateHostByHwid/);
  assert.match(lanIndex, /export function createLanListeners/);

  const securityFiles = [
    'src/hooks/useCommercialLicenseState.ts',
    'src/hooks/useHostCommandExecutor.ts',
  ];
  for (const rel of securityFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing security hook module: ${rel}`);
  }
  const securityHook = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useCommercialSecurity.ts'), 'utf8');
  assert.match(securityHook, /useCommercialLicenseState\(/);
  assert.match(securityHook, /createHostCommandHandlers\(/);
});

test('TS-29-03: useDesktopController and DesktopAppView splits plus remaining modal Escape/ARIA audit', () => {
  const expectedFiles = [
    'src/hooks/useDesktopTimerState.ts',
    'src/hooks/useDesktopRulesAndEco.ts',
    'src/components/desktop/DesktopSecondaryWindows.tsx',
    'src/components/desktop/DesktopOverlays.tsx',
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(process.cwd(), rel)), true, `Missing extracted module: ${rel}`);
  }

  const ctrlSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopController.ts'), 'utf8');
  assert.match(ctrlSrc, /useDesktopTimerState\(/);
  assert.match(ctrlSrc, /useDesktopRulesAndEco\(/);

  const viewSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopAppView.tsx'), 'utf8');
  assert.match(viewSrc, /<DesktopMainUtilityWindow/);
  assert.match(viewSrc, /<DesktopSecondaryWindows/);
  assert.match(viewSrc, /<DesktopOverlays/);

  for (const modalRel of [
    'src/components/CommercialLicenseModal.tsx',
    'src/components/LicenseTermsModal.tsx',
    'src/components/StartupTodayTasksModal.tsx',
    'src/components/DesktopSettingsModal.tsx',
    'src/components/WebSettingsModal.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), modalRel), 'utf8');
    assert.match(src, /role="dialog"/, `Expected role="dialog" in ${modalRel}`);
    assert.match(src, /aria-modal="(true|false)"/, `Expected aria-modal in ${modalRel}`);
    assert.match(src, /ev\.key === 'Escape'/, `Expected Escape-close in ${modalRel}`);
    assert.match(src, /aria-label=/, `Expected aria-label in ${modalRel}`);
  }

  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/DesktopSessionLockOverlay.tsx')), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/SmartAdvisorModal.tsx')), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/DesktopDeviceControllerWindow.tsx')), false);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/DesktopSharedScheduleWindow.tsx')), false);
});

test('TS-30-01: v3.5.0 cleanup keeps 9 core native DLLs, 2 sound themes with legacy fallback, and removes legacy Python files', () => {
  const cmakeSrc = fs.readFileSync(path.join(process.cwd(), 'cpp/CMakeLists.txt'), 'utf8');
  const coreDlls = [
    'PowerCoreNative',
    'NetBeaconEngine',
    'FirewallNative',
    'SysPowerHook',
    'ScheduleCrypto',
    'LowLevelInputIdleNative',
    'CommanderTcpDispatcherNative',
    'CommanderPingScannerNative',
    'PowerExecNative',
  ];
  for (const dll of coreDlls) {
    assert.ok(cmakeSrc.includes(dll), `Expected core DLL target in CMakeLists.txt: ${dll}`);
  }
  for (const removedDll of ['DiskFlushNative', 'AudioDimmerNative', 'DisplayDdcNative']) {
    assert.equal(cmakeSrc.includes(removedDll), false, `Removed DLL should not remain in CMakeLists.txt: ${removedDll}`);
  }

  for (const removedPath of [
    'main.py',
    'network_scheduler.py',
    'ui_modern.py',
    'native_bridge.py',
    'installer.py',
    'schedule_share_builder.py',
    'build.bat',
    'src/components/CommandCopier.tsx',
    'src/components/BatteryHistoryChart.tsx',
    'src/components/PowerSimulator.tsx',
  ]) {
    assert.equal(fs.existsSync(path.join(process.cwd(), removedPath)), false, `Expected legacy file removed: ${removedPath}`);
  }

  assert.deepEqual(
    SOUND_THEMES.map((t) => t.id),
    ['classic', 'urgent']
  );
  assert.equal(normalizeSoundTheme('urgent'), 'urgent');
  assert.equal(normalizeSoundTheme('marimba'), 'classic');
  assert.equal(normalizeSoundTheme('crystal'), 'classic');
  assert.equal(normalizeSoundTheme('westminster'), 'classic');
  assert.equal(normalizeSoundTheme('bubble'), 'classic');
  assert.equal(normalizeSoundTheme('unknown'), 'classic');
});

test('TS-31-01: comprehensive ARIA roles, live regions, labels, and keyboard semantics across modals and interactive widgets', () => {
  // 1) UpdateModal and WebSimulatorOverlay expose role="dialog", aria-modal, aria-label, and Escape
  for (const rel of ['src/components/update/UpdateModal.tsx', 'src/components/WebSimulatorOverlay.tsx']) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /role="dialog"/, `Expected role="dialog" in ${rel}`);
    assert.match(src, /aria-modal="true"/, `Expected aria-modal="true" in ${rel}`);
    assert.match(src, /aria-label=/, `Expected aria-label in ${rel}`);
    assert.match(src, /Escape/, `Expected Escape handler in ${rel}`);
  }

  // 2) Live-region toasts & update banners
  const lowBat = fs.readFileSync(path.join(process.cwd(), 'src/components/LowBatteryWarningToast.tsx'), 'utf8');
  assert.match(lowBat, /role="alert"/);
  assert.match(lowBat, /aria-live="assertive"/);
  assert.match(lowBat, /aria-label=/);

  const webToast = fs.readFileSync(path.join(process.cwd(), 'src/components/WebNotificationToast.tsx'), 'utf8');
  assert.match(webToast, /role="status"/);
  assert.match(webToast, /aria-live="polite"/);
  assert.match(webToast, /aria-label=/);

  const ghBanner = fs.readFileSync(path.join(process.cwd(), 'src/components/GitHubUpdateBanner.tsx'), 'utf8');
  assert.match(ghBanner, /role="status"/);
  assert.match(ghBanner, /aria-label=/);

  // 3) Collapsible drawers expose role="region", aria-label (and Escape when dismissible)
  for (const rel of [
    'src/components/FleetAddHostDrawer.tsx',
    'src/components/FleetDiscoveryDrawer.tsx',
    'src/components/FleetQueueDrawer.tsx',
    'src/components/FleetRangeScannerDrawer.tsx',
    'src/components/FleetRemoteRulesDrawer.tsx',
    'src/components/compact/CompactConfigDrawer.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /role="region"/, `Expected role="region" in ${rel}`);
    assert.match(src, /aria-label=/, `Expected aria-label in ${rel}`);
  }
  for (const rel of [
    'src/components/FleetDiscoveryDrawer.tsx',
    'src/components/FleetQueueDrawer.tsx',
    'src/components/FleetRemoteRulesDrawer.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /Escape/, `Expected Escape close in ${rel}`);
  }

  // 4) Interactive widgets, tablists, progressbars, logs, and row checkboxes
  assert.match(
    fs.readFileSync(path.join(process.cwd(), 'src/components/CompactWidget.tsx'), 'utf8'),
    /aria-expanded=\{showConfigDrawer\}/
  );
  const compactDesigns = fs.readFileSync(path.join(process.cwd(), 'src/components/compact/CompactWidgetDesigns.tsx'), 'utf8');
  assert.equal((compactDesigns.match(/aria-expanded=\{showConfigDrawer\}/g) || []).length, 1);
  assert.ok((compactDesigns.match(/aria-pressed=\{active\}/g) || []).length >= 1);

  const webHeader = fs.readFileSync(path.join(process.cwd(), 'src/components/WebExplorerHeader.tsx'), 'utf8');
  assert.match(webHeader, /role="tablist"/);
  assert.equal((webHeader.match(/role="tab"/g) || []).length, 4);
  assert.equal((webHeader.match(/aria-selected=/g) || []).length, 4);

  const hostMatrix = fs.readFileSync(path.join(process.cwd(), 'src/components/FleetHostMatrix.tsx'), 'utf8');
  assert.match(hostMatrix, /Select \$\{pc\.seatNo\}/);
  assert.match(hostMatrix, /role="progressbar"/);

  const webLogs = fs.readFileSync(path.join(process.cwd(), 'src/components/WebLogsTab.tsx'), 'utf8');
  assert.match(webLogs, /role="log"/);
  assert.match(webLogs, /aria-label=\{lang === 'en' \? 'Search logs'/);

  // 5) Strict JSX-aware check across all TSX components: 0 unlabeled dialogs & 0 unlabeled icon-only buttons
  const walkTsx = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return walkTsx(p);
      return p.endsWith('.tsx') ? [p] : [];
    });
  const tsxFiles = [...walkTsx(path.join(process.cwd(), 'src/components')), path.join(process.cwd(), 'src/App.tsx')];
  const a11yIssues: string[] = [];
  for (const file of tsxFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const tagRe = /<(div|motion\.div|section|button)\b/g;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(src))) {
      const tag = m[1];
      let i = m.index + m[0].length;
      let brace = 0;
      let inStr: string | null = null;
      while (i < src.length) {
        const c = src[i];
        if (inStr) {
          if (c === '\\') { i += 2; continue; }
          if (c === inStr) inStr = null;
        } else {
          if (c === '"' || c === "'" || c === '`') inStr = c;
          else if (c === '{') brace++;
          else if (c === '}') brace--;
          else if (c === '>' && brace === 0) break;
        }
        i++;
      }
      const attrs = src.slice(m.index, i + 1);
      const line = src.slice(0, m.index).split('\n').length;
      if (tag !== 'button' && /role="(dialog|alertdialog)"/.test(attrs)) {
        if (!/aria-label(ledby)?=/.test(attrs)) a11yIssues.push(`${file}:${line} dialog missing aria-label`);
        if (!file.endsWith('TopRightAlarmClock.tsx') && !/aria-modal=/.test(attrs)) {
          a11yIssues.push(`${file}:${line} dialog missing aria-modal`);
        }
      }
      if (tag === 'button' && !attrs.endsWith('/>')) {
        const endIdx = src.indexOf('</button>', i);
        if (endIdx === -1) continue;
        const inner = src.slice(i + 1, endIdx).trim();
        const stripped = inner.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/<[^>]+>/g, '').trim();
        const onlyEmptyOrIcons =
          stripped === '' ||
          stripped === '✕' ||
          stripped === '×' ||
          (/^\{[^}]*\?[^}]*:[^}]*\}$/.test(stripped) && !/["'`][^"'`]*["'`]/.test(stripped));
        if (onlyEmptyOrIcons && !/aria-label(ledby)?=/.test(attrs)) {
          a11yIssues.push(`${file}:${line} icon-only button missing aria-label`);
        }
      }
    }
  }
  assert.deepEqual(a11yIssues, []);
});

test('TS-32-01: computeProgressRingGeometry and CountdownProgressRing wiring across desktop timer and compact widget designs', () => {
  // 1) Full, half, and empty ring geometry
  const full = computeProgressRingGeometry(1800, 1800, 200, 8);
  assert.equal(full.radius, 96);
  assert.ok(Math.abs(full.circumference - 2 * Math.PI * 96) < 1e-9);
  assert.equal(full.progress, 1);
  assert.equal(full.percent, 100);
  assert.equal(full.dashOffset, 0);

  const half = computeProgressRingGeometry(900, 1800, 200, 8);
  assert.equal(half.progress, 0.5);
  assert.equal(half.percent, 50);
  assert.ok(Math.abs(half.dashOffset - half.circumference * 0.5) < 1e-9);

  const empty = computeProgressRingGeometry(0, 1800, 200, 8);
  assert.equal(empty.progress, 0);
  assert.equal(empty.percent, 0);
  assert.ok(Math.abs(empty.dashOffset - empty.circumference) < 1e-9);

  // 2) Edge-case clamping & non-finite safety
  const zeroTotalWithRem = computeProgressRingGeometry(45, 0, 144, 6);
  assert.equal(zeroTotalWithRem.progress, 1);
  assert.equal(zeroTotalWithRem.percent, 100);

  const zeroTotalZeroRem = computeProgressRingGeometry(0, 0, 144, 6);
  assert.equal(zeroTotalZeroRem.progress, 0);
  assert.equal(zeroTotalZeroRem.percent, 0);

  const overMax = computeProgressRingGeometry(2500, 1800, 148, 4);
  assert.equal(overMax.progress, 1);
  assert.equal(overMax.percent, 100);
  assert.equal(overMax.dashOffset, 0);

  const negRem = computeProgressRingGeometry(-30, 1800, 148, 4);
  assert.equal(negRem.progress, 0);
  assert.equal(negRem.percent, 0);

  const nanSafe = computeProgressRingGeometry(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, -5);
  assert.equal(nanSafe.radius, 0);
  assert.equal(nanSafe.circumference, 0);
  assert.equal(nanSafe.progress, 0);
  assert.equal(nanSafe.dashOffset, 0);

  // 3) Component implementation invariants
  const ringSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/timer/CountdownProgressRing.tsx'), 'utf8');
  assert.match(ringSrc, /computeProgressRingGeometry\(/);
  assert.match(ringSrc, /role="progressbar"/);
  assert.match(ringSrc, /aria-valuemin=\{0\}/);
  assert.match(ringSrc, /aria-valuemax=\{100\}/);
  assert.match(ringSrc, /aria-valuenow=\{geometry\.percent\}/);
  assert.match(ringSrc, /strokeLinecap="round"/);
  assert.match(ringSrc, /transition-\[stroke-dashoffset,stroke,opacity\] duration-1000 ease-linear/);

  // 4) Desktop & web timer totalSeconds propagation and ring integration
  const timerStateSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopTimerState.ts'), 'utf8');
  assert.match(timerStateSrc, /const \[totalSeconds, setTotalSeconds\] = useState\(30 \* 60\);/);
  assert.match(timerStateSrc, /setTotalSeconds\(targetTotal\);/);
  assert.match(timerStateSrc, /setTotalSeconds\(nextTotal\);/);
  assert.match(timerStateSrc, /setTotalSeconds\(safeSec\);/);

  const controllerSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopController.ts'), 'utf8');
  assert.match(controllerSrc, /totalSeconds:\s*timerState\.totalSeconds/);

  const appViewSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopAppView.tsx'), 'utf8');
  assert.match(appViewSrc, /totalSeconds:\s*c\.totalSeconds/);

  const controlTabSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopControlTab.tsx'), 'utf8');
  assert.match(controlTabSrc, /<CountdownProgressRing\b/);
  assert.match(controlTabSrc, /effectiveTotalSeconds/);

  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /totalSeconds:\s*timer\.totalSeconds/);

  const webControlTabSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebTimerControlTab.tsx'), 'utf8');
  assert.match(webControlTabSrc, /<CountdownProgressRing\b/);
  assert.match(webControlTabSrc, /ringTotalSeconds/);

  // 5) Circular compact widget design uses CountdownProgressRing without hardcoded 112/132 bug
  const compactDesignsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/compact/CompactWidgetDesigns.tsx'), 'utf8');
  assert.equal((compactDesignsSrc.match(/<CountdownProgressRing\b/g) || []).length, 1);
  assert.doesNotMatch(compactDesignsSrc, /112 \/ 132/);

  const compactSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/CompactWidget.tsx'), 'utf8');
  assert.match(compactSrc, /isPaused:\s*timerState === 'paused'/);
});

test('TS-32-02: final 60-second smooth circular progress ring pulse helper, keyframes, and multi-surface wiring', () => {
  // 1) Pure window helper boundaries & lifecycle guards
  assert.equal(FINAL_MINUTE_PULSE_WINDOW_SECONDS, 60);
  assert.equal(isFinalMinutePulseActive('running', 60), true);
  assert.equal(isFinalMinutePulseActive('running', 45), true);
  assert.equal(isFinalMinutePulseActive('running', 11), true);
  assert.equal(isFinalMinutePulseActive('running', 10), true);
  assert.equal(isFinalMinutePulseActive('running', 1), true);
  assert.equal(isFinalMinutePulseActive('running', 61), false);
  assert.equal(isFinalMinutePulseActive('running', 0), false);
  assert.equal(isFinalMinutePulseActive('running', -3), false);
  assert.equal(isFinalMinutePulseActive('running', Number.NaN), false);
  assert.equal(isFinalMinutePulseActive('running', Number.POSITIVE_INFINITY), false);

  // Never pulse when idle, paused, or complete even if remainingSeconds <= 60
  assert.equal(isFinalMinutePulseActive('idle', 30), false);
  assert.equal(isFinalMinutePulseActive('paused', 30), false);
  assert.equal(isFinalMinutePulseActive('complete', 30), false);
  assert.equal(isFinalMinutePulseActive(false, 45, false), false);
  assert.equal(isFinalMinutePulseActive(true, 45, true), false);
  assert.equal(isFinalMinutePulseActive(true, 45, false), true);
  assert.equal(isFinalMinutePulseActive(true, 61, false), false);

  // 2) Smooth GPU-composited SVG pulse keyframes & reduced-motion guard in src/index.css
  const cssSrc = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /@keyframes ring-halo-60s\b/);
  assert.match(cssSrc, /@keyframes ring-halo-10s\b/);
  assert.match(cssSrc, /@keyframes ring-glow-60s\b/);
  assert.match(cssSrc, /@keyframes ring-glow-10s\b/);
  assert.match(cssSrc, /@keyframes ring-stroke-60s\b/);
  assert.match(cssSrc, /@keyframes ring-stroke-10s\b/);
  assert.match(cssSrc, /\.animate-ring-halo-60s\b/);
  assert.match(cssSrc, /\.animate-ring-halo-10s\b/);
  assert.match(cssSrc, /\.animate-ring-glow-60s\b/);
  assert.match(cssSrc, /\.animate-ring-stroke-60s\b/);
  assert.match(cssSrc, /prefers-reduced-motion:\s*reduce/);

  // 3) CountdownProgressRing handles isFinalMinute + isFinalTenSeconds without pulsing while paused
  const ringSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/timer/CountdownProgressRing.tsx'), 'utf8');
  assert.match(ringSrc, /isFinalMinute\?: boolean;/);
  assert.match(ringSrc, /isFinalMinutePulse\s*=\s*!isPaused && isFinalMinute && !isFinalTenSeconds && hasProgress/);
  assert.match(ringSrc, /isFinalTenPulse\s*=\s*!isPaused && isFinalTenSeconds && hasProgress/);
  assert.match(ringSrc, /animate-ring-halo-60s/);
  assert.match(ringSrc, /animate-ring-halo-10s/);
  assert.match(ringSrc, /animate-ring-glow-60s/);
  assert.match(ringSrc, /animate-ring-stroke-60s/);
  assert.doesNotMatch(ringSrc, /\banimate-pulse\b/);

  // 4) Web, Desktop, and circular Compact Widget design pass isFinalMinute
  const webTabSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/WebTimerControlTab.tsx'), 'utf8');
  assert.match(webTabSrc, /isFinalMinutePulseActive\(timerState,\s*secondsRemaining\)/);
  assert.match(webTabSrc, /isFinalMinute=\{isFinalMinute\}/);

  const deskTabSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopControlTab.tsx'), 'utf8');
  assert.match(deskTabSrc, /isFinalMinutePulseActive\(isTimerRunning,\s*remainingSeconds,\s*isTimerPaused\)/);
  assert.match(deskTabSrc, /isFinalMinute=\{isFinalMinute\}/);

  const compactSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/CompactWidget.tsx'), 'utf8');
  assert.match(compactSrc, /isFinalMinutePulseActive\(timerState,\s*secondsRemaining\)/);
  assert.match(compactSrc, /\bisFinalMinute,/);

  const compactDesignsSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/compact/CompactWidgetDesigns.tsx'), 'utf8');
  assert.equal((compactDesignsSrc.match(/isFinalMinute=\{isFinalMinute\}/g) || []).length, 1);
});

test('TS-33-01: categorized quick presets filtering, parsing, persistence, and UI wiring', () => {
  // 1) Category catalog & filtering
  assert.deepEqual(
    QUICK_PRESET_CATEGORIES.map((c) => c.id),
    ['all', 'breaks', 'shifts', 'maintenance']
  );
  assert.equal(isValidQuickPresetCategory('breaks'), true);
  assert.equal(isValidQuickPresetCategory('shifts'), true);
  assert.equal(isValidQuickPresetCategory('maintenance'), true);
  assert.equal(isValidQuickPresetCategory('all'), true);
  assert.equal(isValidQuickPresetCategory('invalid'), false);

  const breakAdd = filterQuickPresets('breaks', 'add');
  const breakSet = filterQuickPresets('breaks', 'set');
  assert.ok(breakAdd.length >= 3 && breakAdd.every((i) => i.category === 'breaks' && i.action === 'add'));
  assert.ok(breakSet.length >= 3 && breakSet.every((i) => i.category === 'breaks' && i.action === 'set'));

  const shiftGroups = getQuickPresetGroups('shifts');
  assert.ok(shiftGroups.add.length >= 3);
  assert.ok(shiftGroups.set.length >= 4);
  assert.ok(shiftGroups.set.some((i) => i.seconds === 28800));

  const maintGroups = getQuickPresetGroups('maintenance');
  assert.ok(maintGroups.add.length >= 3);
  assert.ok(maintGroups.set.length >= 3);
  assert.ok(maintGroups.set.some((i) => i.seconds === 7200));

  // Deduplication in 'all' groups (e.g., 3600s appears in both shifts and maintenance)
  const allGroups = getQuickPresetGroups('all');
  const allAddSecs = allGroups.add.map((i) => i.seconds);
  const allSetSecs = allGroups.set.map((i) => i.seconds);
  assert.equal(new Set(allAddSecs).size, allAddSecs.length);
  assert.equal(new Set(allSetSecs).size, allSetSecs.length);

  // 2) Slot buttons selection
  assert.deepEqual(
    getQuickPresetSlotButtons('all', 'add', 3).map((i) => i.seconds),
    [600, 1800, 3600]
  );
  assert.deepEqual(
    getQuickPresetSlotButtons('all', 'set', 6).map((i) => i.seconds),
    [180, 600, 900, 1800, 3600, 7200]
  );
  assert.equal(getQuickPresetSlotButtons('breaks', 'set', 3).length, 3);
  assert.equal(getQuickPresetSlotButtons('shifts', 'set', 3).length, 3);
  assert.equal(getQuickPresetSlotButtons('maintenance', 'add', 3).length, 3);

  // 3) Value parser safety
  assert.deepEqual(parseQuickPresetValue('add:600'), { action: 'add', seconds: 600 });
  assert.deepEqual(parseQuickPresetValue('set:14400'), { action: 'set', seconds: 14400 });
  assert.equal(parseQuickPresetValue(''), null);
  assert.equal(parseQuickPresetValue('add:0'), null);
  assert.equal(parseQuickPresetValue('add:-10'), null);
  assert.equal(parseQuickPresetValue('bad:600'), null);
  assert.equal(parseQuickPresetValue('set:abc'), null);

  // 4) Persistence fallback & round-trip
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  assert.equal(loadQuickPresetCategory(storage), 'all');
  assert.equal(saveQuickPresetCategory('maintenance', storage), 'maintenance');
  assert.equal(mem.get(QUICK_PRESET_CATEGORY_STORAGE_KEY), 'maintenance');
  assert.equal(loadQuickPresetCategory(storage), 'maintenance');
  mem.set(QUICK_PRESET_CATEGORY_STORAGE_KEY, 'corrupt');
  assert.equal(loadQuickPresetCategory(storage), 'all');

  // 5) UI wiring across desktop timer tab, web timer tab, and compact widget
  for (const rel of [
    'src/components/timer/DesktopTimeInputsPanel.tsx',
    'src/components/timer/WebTimerSubToolsPanel.tsx',
    'src/components/compact/CompactControlSections.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /QuickPresetCategoryFilter/, `Expected QuickPresetCategoryFilter in ${rel}`);
    assert.match(src, /useQuickPresetCategory/, `Expected useQuickPresetCategory in ${rel}`);
    assert.match(src, /parseQuickPresetValue/, `Expected parseQuickPresetValue in ${rel}`);
    assert.match(src, /getQuickPresetGroups/, `Expected getQuickPresetGroups in ${rel}`);
    assert.match(src, /getQuickPresetSlotButtons/, `Expected getQuickPresetSlotButtons in ${rel}`);
  }
});

test('TS-34-01: deep-audit regressions for compact prefs validation, desktop timer idle sync, server port guard, and ARIA polish', () => {
  // 1) Compact widget preference parsing, bounds clamping, and font/design sanitization
  const [wMin, wMax, wDef] = COMPACT_PREF_BOUNDS.widgetWidth;
  assert.equal(parseClampedCompactInt('abc', wDef, wMin, wMax), 340);
  assert.equal(parseClampedCompactInt('', wDef, wMin, wMax), 340);
  assert.equal(parseClampedCompactInt(null, wDef, wMin, wMax), 340);
  assert.equal(parseClampedCompactInt(Number.NaN, wDef, wMin, wMax), 340);
  assert.equal(parseClampedCompactInt('100', wDef, wMin, wMax), 260);
  assert.equal(parseClampedCompactInt('999', wDef, wMin, wMax), 440);
  assert.equal(parseClampedCompactInt(319.6, wDef, wMin, wMax), 320);

  assert.equal(sanitizeCompactFont('font-consolas'), 'font-consolas');
  assert.equal(sanitizeCompactFont('font-unknown'), 'font-malgun');
  assert.equal(sanitizeCompactFont(null), 'font-malgun');

  assert.equal(sanitizeCompactDesign('cyber'), 'standard');
  assert.equal(sanitizeCompactDesign('slim'), 'minimal_bar');
  assert.equal(sanitizeCompactDesign('bad-design'), 'standard');

  const compactPrefsSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useCompactWidgetPrefs.ts'), 'utf8');
  assert.match(compactPrefsSrc, /persistCompactKey\('power_widget_width'/);
  assert.match(compactPrefsSrc, /persistCompactKey\('power_clock_font_size'/);
  assert.match(compactPrefsSrc, /persistCompactKey\('power_timer_font_size'/);
  assert.match(compactPrefsSrc, /persistCompactKey\('power_main_opacity'/);
  assert.match(compactPrefsSrc, /persistCompactKey\('power_widget_design'/);

  // 2) Desktop timer idle H/M/S synchronization while preserving stopped snapshots
  const timerStateSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopTimerState.ts'), 'utf8');
  assert.match(timerStateSrc, /wasTimerRunningRef/);
  assert.match(timerStateSrc, /const justStopped = wasTimerRunningRef\.current && !isTimerRunning;/);
  assert.match(timerStateSrc, /setRemainingSeconds\(configured\);\s*setTotalSeconds\(configured\);/);

  // 3) Express server CUSTOM_PORT validation
  const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  assert.match(serverSrc, /Number\.isInteger\(parsedCustomPort\) && parsedCustomPort >= 1 && parsedCustomPort <= 65535/);

  // 4) Additional ARIA polish in DesktopMainUtilityWindow, WebTimerModeSelector, and DesktopControlTab
  const utilWinSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/desktop/DesktopMainUtilityWindow.tsx'), 'utf8');
  assert.match(utilWinSrc, /role="tablist"/);
  assert.match(utilWinSrc, /role="tab"/);
  assert.match(utilWinSrc, /aria-selected=\{isActive\}/);
  assert.match(utilWinSrc, /role="status"\s+aria-live="polite"/);

  const webModeSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/timer/WebTimerModeSelector.tsx'), 'utf8');
  assert.match(webModeSrc, /aria-label=\{lang === 'en' \? 'Power action mode' : '전원 동작 모드'\}/);
  assert.match(webModeSrc, /aria-pressed=\{active\}/);
  assert.match(webModeSrc, /aria-pressed=\{runType === 'timer'\}/);
  assert.match(webModeSrc, /aria-pressed=\{runType === 'schedule'\}/);

  const desktopTabSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopControlTab.tsx'), 'utf8');
  assert.match(desktopTabSrc, /aria-pressed=\{runType === 'timer'\}/);
  assert.match(desktopTabSrc, /aria-pressed=\{runType === 'schedule'\}/);
});

test('TS-34-02: cross-stack SemVer SSOT consistency across TS, C++, Inno Setup, Python, and CI', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as { version: string };
  assert.equal(pkg.version, APP_VERSION);
  assert.match(APP_RELEASE_DATE, /^\d{4}-\d{2}-\d{2}$/);

  const root = process.cwd();
  const expectContains = (rel: string, needle: string) => {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(content.includes(needle), `Expected ${rel} to contain ${JSON.stringify(needle)}`);
  };

  expectContains('index.html', `<title>PowerController v${APP_VERSION}</title>`);
  expectContains('PowerController.iss', `#define MyAppVersion "${APP_VERSION}"`);
  expectContains('PowerNetworkScheduler.iss', `#define MyAppVersion "${APP_VERSION}"`);
  expectContains('cpp/include/pc_v3/self_updater.hpp', `std::string current_version = "${APP_VERSION}";`);
  expectContains('cpp/include/pc_v3/self_updater.hpp', `fallback_tag = "${APP_VERSION}"`);
  expectContains('cpp/src/self_updater.cpp', `clean_tag = "v${APP_VERSION}";`);
  expectContains('cpp/apps/power_controller_main.cpp', APP_VERSION);
  expectContains('cpp/apps/network_scheduler_main.cpp', APP_VERSION);
  expectContains('scripts/build_packages.py', APP_VERSION);
  expectContains('scripts/clean_github_release_assets.py', APP_VERSION);
  expectContains('scripts/sync_version.py', APP_VERSION);
  expectContains('build_cpp.bat', `v${APP_VERSION}`);
  expectContains('.github/workflows/release.yml', `default: 'v${APP_VERSION}'`);
});

test('TS-35-01: custom quick presets CRUD, sanitization, bounds, merged groups, and UI wiring', () => {
  assert.equal(formatPresetDurationShort(1500, 'en', 'set'), '25m');
  assert.equal(formatPresetDurationShort(1500, 'ko', 'set'), '25분');
  assert.equal(formatPresetDurationShort(3600, 'en', 'add'), '+1h');
  assert.equal(formatPresetDurationShort(5400, 'ko', 'add'), '+1시간30분');

  assert.equal(createCustomQuickPreset({ label: '   ', category: 'breaks', action: 'set', seconds: 300 }), null);
  assert.equal(createCustomQuickPreset({ label: 'Invalid', category: 'breaks', action: 'set', seconds: 0 }), null);

  const created = createCustomQuickPreset({
    id: 'cp-test-1',
    label: '  Pomodoro\u0007  ',
    category: 'breaks',
    action: 'set',
    seconds: 1500,
    createdAt: '2026-12-23T00:00:00.000Z',
  });
  assert.ok(created);
  assert.equal(created.label, 'Pomodoro');
  assert.equal(created.seconds, 1500);

  const addPreset = createCustomQuickPreset({
    id: 'cp-test-2',
    label: 'Deploy Buffer',
    category: 'maintenance',
    action: 'add',
    seconds: 900,
  })!;
  const overflow = Array.from({ length: MAX_CUSTOM_QUICK_PRESETS + 5 }, (_, i) => ({
    id: `ov-${i}`,
    label: `P${i}`,
    category: 'shifts',
    action: 'set',
    seconds: 600,
  }));
  assert.equal(sanitizeCustomQuickPresets(overflow).length, MAX_CUSTOM_QUICK_PRESETS);

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  saveCustomQuickPresets([created, addPreset], mockStorage);
  assert.ok(store.has(CUSTOM_QUICK_PRESETS_STORAGE_KEY));
  const loaded = loadCustomQuickPresets(mockStorage);
  assert.equal(loaded.length, 2);

  const mergedAll = getMergedQuickPresetGroups('all', loaded);
  assert.equal(mergedAll.customSet.length, 1);
  assert.equal(mergedAll.customAdd.length, 1);
  const mergedBreaks = getMergedQuickPresetGroups('breaks', loaded);
  assert.equal(mergedBreaks.customSet.length, 1);
  assert.equal(mergedBreaks.customAdd.length, 0);

  const afterDel = deleteCustomQuickPreset(loaded, 'cp-test-1');
  assert.equal(afterDel.length, 1);
  assert.equal(afterDel[0].id, 'cp-test-2');

  // Verify CustomQuickPresetModal minimum 1-minute validation fix & wiring across surfaces
  const modalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/timer/CustomQuickPresetModal.tsx'), 'utf8');
  assert.match(modalSrc, /totalSeconds < 60/);
  assert.match(modalSrc, /role="dialog"/);
  assert.match(modalSrc, /aria-modal="true"/);

  for (const rel of [
    'src/components/timer/WebTimerSubToolsPanel.tsx',
    'src/components/timer/DesktopTimeInputsPanel.tsx',
    'src/components/compact/CompactControlSections.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /useCustomQuickPresets/, `Expected useCustomQuickPresets in ${rel}`);
    assert.match(src, /getMergedQuickPresetGroups/, `Expected getMergedQuickPresetGroups in ${rel}`);
  }
});

test('TS-36-01: weekly schedule timeline parsing, conflict detection, and Web/Desktop toggle wiring', () => {
  assert.equal(parseTimeToMinutes('00:00'), 0);
  assert.equal(parseTimeToMinutes('18:30'), 1110);
  assert.equal(parseTimeToMinutes('25:00'), null);

  assert.deepEqual(parseDaysForTimeline([1, 3, 5], 'weekly'), [1, 3, 5]);
  assert.deepEqual(parseDaysForTimeline(['평일'], 'weekly'), [1, 2, 3, 4, 5]);
  assert.deepEqual(parseDaysForTimeline(['Weekend'], 'weekly'), [0, 6]);
  assert.deepEqual(parseDaysForTimeline(['월', '수', 'Fri'], 'weekly'), [1, 3, 5]);
  assert.deepEqual(parseDaysForTimeline([], 'daily'), [0, 1, 2, 3, 4, 5, 6]);

  const timeline = buildWeeklyTimeline(
    [
      { id: 'r1', label: 'Warning Bell', mode: 'alarm', time: '18:00', days: [1], type: 'weekly', isActive: true },
      { id: 'r2', label: 'EOD Shutdown', mode: 'shutdown', time: '18:00', days: [1], type: 'weekly', isActive: true },
      { id: 'r3', label: 'Force Restart', mode: 'restart', time: '18:00', days: [2], type: 'weekly', isActive: true },
      { id: 'r4', label: 'Night Shutdown', mode: 'shutdown', time: '18:00', days: [2], type: 'weekly', isActive: true },
      { id: 'r5', label: 'Pre-Alert', mode: 'alarm', time: '22:50', days: [3], type: 'weekly', isActive: true },
      { id: 'r6', label: 'Late Off', mode: 'shutdown', time: '23:00', days: [3], type: 'weekly', isActive: true },
      { id: 'r7', label: 'Paused Rule', mode: 'shutdown', time: '18:00', days: [1], type: 'weekly', isActive: false },
      { id: 'r8', label: 'Interval Rule', mode: 'sleep', type: 'interval', intervalMinutes: 60, isActive: true },
    ],
    new Date('2026-12-23T12:00:00')
  );

  assert.equal(timeline.intervalRulesCount, 1);
  assert.equal(timeline.totalPausedEvents, 1);
  assert.equal(timeline.totalActiveEvents, 6);
  assert.equal(timeline.destructiveOverlapCount, 1);
  assert.equal(timeline.exactOverlapCount, 2);
  assert.equal(timeline.proximityWarningCount, 1);

  // Stacked conflict orders non-destructive alarm before destructive shutdown
  const monCluster = timeline.conflicts.find(c => c.day === 1 && c.severity === 'stacked');
  assert.ok(monCluster);
  assert.equal(monCluster.orderedEvents[0].mode, 'alarm');
  assert.equal(monCluster.orderedEvents[1].mode, 'shutdown');
  assert.equal(resolveConflictSeverity(monCluster.events), 'stacked');

  const tueCluster = timeline.conflicts.find(c => c.day === 2 && c.severity === 'destructive_overlap');
  assert.ok(tueCluster);
  assert.equal(resolveConflictSeverity(tueCluster.events), 'destructive_overlap');

  const advSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/AdvancedScheduler.tsx'), 'utf8');
  assert.match(advSrc, /WeeklyScheduleTimeline/);
  assert.match(advSrc, /aria-pressed=\{viewMode === 'timeline'\}/);

  const deskSchedSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopSchedulerHistoryTabs.tsx'), 'utf8');
  assert.match(deskSchedSrc, /WeeklyScheduleTimeline/);
  assert.match(deskSchedSrc, /aria-pressed=\{viewMode === 'timeline'\}/);

  // Verify self-reflection fix: stable nowTime & staggered markers for overlapping rules
  const tlSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/scheduler/WeeklyScheduleTimeline.tsx'), 'utf8');
  assert.match(tlSrc, /stableNow = useMemo/);
  assert.match(tlSrc, /staggerPct/);
});

test('TS-37-01: fleet host tags, CSV tags round-trip, latency badges, group summaries, and CSS micro-interactions', () => {
  assert.deepEqual(normalizeHostTags(['GPU', ' gpu ', 'Exam\u0000', '2f-lab']), ['gpu', 'exam', '2f-lab']);
  assert.deepEqual(parseTagsInput('gpu; exam | lab, gpu'), ['gpu', 'exam', 'lab']);
  assert.equal(normalizeHostTags(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']).length, 8);

  const csv = [
    'seat_no,ip,mac,hostname,group,tags,row,col,memo',
    'PC-01,192.168.1.10,AA:BB:CC:DD:EE:01,lab-01,LabA,gpu;exam,1,1,Front',
    'PC-02,192.168.1.11,AA:BB:CC:DD:EE:02,lab-02,LabB,quiet,1,2,Back',
  ].join('\n');
  const parsed = parseCsvRoster(csv);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0].tags, ['gpu', 'exam']);
  assert.deepEqual(parsed[1].tags, ['quiet']);

  const mapped = mapBackendHost({ ip: '192.168.1.10', group: 'LabA', tags: 'GPU;Exam', status: 'online', latency_ms: 12 }, 0);
  assert.deepEqual(mapped.tags, ['gpu', 'exam']);

  assert.equal(formatLatencyBadge(12, 'online', 'en', false).tier, 'fast');
  assert.equal(formatLatencyBadge(65, 'online', 'en', false).tier, 'good');
  assert.equal(formatLatencyBadge(180, 'online', 'en', false).tier, 'slow');
  assert.equal(formatLatencyBadge(undefined, 'offline', 'en', false).tier, 'offline');
  assert.ok(getTagChipColor('gpu', false).includes('border-'));

  const summaries = computeGroupSummaries([
    { ...parsed[0], status: 'online', latencyMs: 10 },
    { ...parsed[0], ip: '192.168.1.12', status: 'online', latencyMs: 30 },
    { ...parsed[1], status: 'failed' },
  ]);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].group, 'LabA');
  assert.equal(summaries[0].online, 2);
  assert.equal(summaries[0].avgLatencyMs, 20);
  assert.equal(summaries[1].group, 'LabB');
  assert.equal(summaries[1].failed, 1);

  assert.deepEqual(collectFleetTags(parsed), ['exam', 'gpu', 'quiet']);

  // Verify backend bulk meta route, error rollback, stale filter reset, and CSS micro-interactions
  const rosterRouteSrc = fs.readFileSync(path.join(process.cwd(), 'server/fleetRosterRoutes.ts'), 'utf8');
  assert.match(rosterRouteSrc, /\/api\/fleet\/host\/meta/);
  assert.match(rosterRouteSrc, /normalizeTagsServer/);

  const rosterActSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useFleetRosterActions.ts'), 'utf8');
  assert.match(rosterActSrc, /handleBulkAssignMeta/);
  assert.match(rosterActSrc, /Failed to update host classification/);

  const fleetHookSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useLabNetworkFleet.ts'), 'utf8');
  assert.match(fleetHookSrc, /!allTags\.includes\(tagFilter\)/);
  assert.match(fleetHookSrc, /!groups\.includes\(groupFilter\)/);

  const matrixSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/FleetHostMatrix.tsx'), 'utf8');
  assert.match(matrixSrc, /formatLatencyBadge/);
  assert.match(matrixSrc, /pc-card-lift/);
  assert.match(matrixSrc, /pc-status-ping/);
  assert.match(matrixSrc, /pc-shimmer-bar/);
  assert.doesNotMatch(matrixSrc, /import\s*\{[^}]*\bCheck\b[^}]*\}\s*from\s*'lucide-react'/);

  const cssSrc = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /\.pc-surface-enter\b/);
  assert.match(cssSrc, /\.pc-card-lift\b/);
  assert.match(cssSrc, /\.pc-status-ping\b/);
  assert.match(cssSrc, /\.pc-shimmer-bar\b/);
});

test('TS-38-01: pre-shutdown CPU & active process guards, auto-defer limits, and Web/Desktop wiring', () => {
  assert.equal(normalizeProcessToken('  Code.exe\u0007  '), 'Code.exe');
  assert.deepEqual(parseProtectedAppsInput('obs64.exe; Code, obs64.exe | blender\nffmpeg'), [
    'obs64.exe',
    'Code',
    'blender',
    'ffmpeg',
  ]);
  assert.equal(formatProtectedAppsCsv(['obs64.exe', 'Code', 'obs64.exe']), 'obs64.exe, Code');

  const overflowApps = Array.from({ length: MAX_PROTECTED_APPS + 6 }, (_, i) => `app-${i}.exe`);
  assert.equal(normalizeProtectedAppsList(overflowApps).length, MAX_PROTECTED_APPS);

  const clamped = sanitizePreShutdownGuardConfig({
    enabled: true,
    cpuGuardEnabled: true,
    cpuThresholdPct: 2,
    processGuardEnabled: true,
    protectedApps: ['  ffmpeg  ', 'FFMPEG', 123, ''],
    autoDeferMinutes: 999,
    maxAutoDefers: -5,
  });
  assert.equal(clamped.cpuThresholdPct, 10);
  assert.equal(clamped.autoDeferMinutes, 60);
  assert.equal(clamped.maxAutoDefers, 0);
  assert.deepEqual(clamped.protectedApps, ['ffmpeg']);

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  savePreShutdownGuards(
    {
      ...DEFAULT_PRE_SHUTDOWN_GUARD_CONFIG,
      cpuGuardEnabled: true,
      cpuThresholdPct: 80,
      protectedApps: ['obs64', 'premiere'],
      autoDeferMinutes: 10,
      maxAutoDefers: 4,
    },
    mockStorage
  );
  assert.ok(store.has(PRE_SHUTDOWN_GUARDS_STORAGE_KEY));
  const reloaded = loadPreShutdownGuards(mockStorage);
  assert.equal(reloaded.cpuGuardEnabled, true);
  assert.equal(reloaded.cpuThresholdPct, 80);
  assert.deepEqual(reloaded.protectedApps, ['obs64', 'premiere']);
  assert.equal(reloaded.autoDeferMinutes, 10);
  assert.equal(reloaded.maxAutoDefers, 4);

  assert.equal(isGuardApplicableToMode('shutdown'), true);
  assert.equal(isGuardApplicableToMode('restart'), true);
  assert.equal(isGuardApplicableToMode('sleep'), true);
  assert.equal(isGuardApplicableToMode('logout'), true);
  assert.equal(isGuardApplicableToMode('alarm'), false);
  assert.equal(isGuardApplicableToMode('screenoff'), false);

  const matched = findMatchingProtectedProcesses(
    ['explorer.exe', 'Code.exe', 'obs64.exe', 'svchost.exe'],
    ['code', 'OBS64.EXE']
  );
  assert.deepEqual(matched, ['Code.exe', 'obs64.exe']);

  // Combined CPU + active app busy triggers auto-defer when under retry limit
  const busyEval = evaluatePreShutdownGuards(
    reloaded,
    { cpu: 88, activeProcesses: ['explorer.exe', 'obs64.exe'] },
    'shutdown',
    1
  );
  assert.equal(busyEval.applicable, true);
  assert.equal(busyEval.blocked, true);
  assert.equal(busyEval.shouldDefer, true);
  assert.equal(busyEval.deferLimitReached, false);
  assert.equal(busyEval.cpuBusy, true);
  assert.deepEqual(busyEval.matchedProcesses, ['obs64.exe']);
  assert.ok(busyEval.reasonSummaryEn.includes('CPU 88% >= 80%'));
  assert.ok(busyEval.reasonSummaryEn.includes('obs64.exe'));

  // Alarm mode never blocks even under heavy load
  const alarmEval = evaluatePreShutdownGuards(
    reloaded,
    { cpu: 99, activeProcesses: ['obs64.exe'] },
    'alarm',
    0
  );
  assert.equal(alarmEval.applicable, false);
  assert.equal(alarmEval.blocked, false);
  assert.equal(alarmEval.shouldDefer, false);

  // Exhausted maxAutoDefers allows execution without infinite loop
  const exhaustedEval = evaluatePreShutdownGuards(
    reloaded,
    { cpu: 95, activeProcesses: ['obs64.exe'] },
    'shutdown',
    4
  );
  assert.equal(exhaustedEval.blocked, true);
  assert.equal(exhaustedEval.deferLimitReached, true);
  assert.equal(exhaustedEval.shouldDefer, false);

  // Verify real OS telemetry & Web + Desktop UI/hook wiring
  const srvStatusSrc = fs.readFileSync(path.join(process.cwd(), 'server/systemStatus.ts'), 'utf8');
  assert.match(srvStatusSrc, /collectActiveProcesses/);
  assert.match(srvStatusSrc, /activeProcesses/);

  const cppTelSrc = fs.readFileSync(path.join(process.cwd(), 'cpp/src/system_telemetry.cpp'), 'utf8');
  assert.match(cppTelSrc, /CreateToolhelp32Snapshot/);
  assert.match(cppTelSrc, /active_processes/);

  const rpcSrc = fs.readFileSync(path.join(process.cwd(), 'cpp/src/webview2_rpc_router.cpp'), 'utf8');
  assert.match(rpcSrc, /\\"active_processes\\"/);

  const webHookSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useWebTimerController.ts'), 'utf8');
  assert.match(webHookSrc, /evaluatePreShutdownGuards/);
  assert.match(webHookSrc, /overrideExecuteNow/);

  const desktopTimerSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopTimerState.ts'), 'utf8');
  assert.match(desktopTimerSrc, /evaluatePreShutdownGuards/);
  assert.match(desktopTimerSrc, /checkAndDeferRule/);
  assert.match(desktopTimerSrc, /overrideExecuteNow/);

  const desktopRulesSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopRulesAndEco.ts'), 'utf8');
  assert.match(desktopRulesSrc, /onRuleBeforeTrigger/);

  for (const rel of [
    'src/components/timer/PreShutdownGuardCard.tsx',
    'src/components/timer/AutoDeferAlertBanner.tsx',
    'src/components/WebTimerControlTab.tsx',
    'src/components/DesktopControlTab.tsx',
    'src/components/FinalWarningOverlay.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.ok(src.length > 0, `Expected non-empty ${rel}`);
  }
});

test('TS-39-01: SoundEngine NaN guard, expired once schedule & interval guard, and collectStartupTodayTasks resilience', async () => {
  const prevStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
  };

  try {
    soundEngine.setVolume(65);
    assert.equal(soundEngine.getVolume(), 65);
    assert.equal(store.get('power_sound_volume'), '0.65');
    soundEngine.setVolume(Number.NaN);
    assert.equal(soundEngine.getVolume(), 65);

    // Malformed localStorage JSON must not throw and must still evaluate desktop rules including weekday/weekend aliases
    store.set('system_power_scheduler_rules_v2', '{corrupt-json');
    const isWeekday = new Date().getDay() >= 1 && new Date().getDay() <= 5;
    store.set(
      'power_desktop_schedule_rules',
      JSON.stringify([
        {
          id: 'wk-1',
          name: 'Alias Schedule',
          mode: 'alarm',
          time: '12:00',
          days: [isWeekday ? '평일' : '주말'],
          enabled: true,
        },
      ])
    );
    const tasks = await collectStartupTodayTasks();
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].id, 'wk-1');
  } finally {
    if (prevStorage === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prevStorage;
  }

  const now = new Date(2026, 11, 21, 10, 0, 0, 0);
  const expiredOnce: PowerSchedule = {
    id: 'once-past',
    label: 'Old Once',
    type: 'once',
    date: '2026-12-20',
    time: '09:00',
    mode: 'shutdown',
    isActive: true,
    forceCloseApps: false,
    warningNotification: true,
    createdAt: '2026-12-19T00:00:00.000Z',
  };
  assert.equal(getNextOccurrenceDate(expiredOnce, now), null);
  assert.equal(getNextOccurrenceString(expiredOnce, now, 'ko'), '만료됨');
  assert.equal(getNextOccurrenceString(expiredOnce, now, 'en'), 'Expired');

  const negInterval: PowerSchedule = {
    ...expiredOnce,
    id: 'neg-int',
    type: 'interval',
    date: undefined,
    intervalMinutes: -15,
    createdAt: new Date(2026, 11, 21, 9, 45, 0, 0).toISOString(),
  };
  const nextInt = getNextOccurrenceDate(negInterval, now);
  assert.ok(nextInt);
  assert.equal(nextInt.getHours(), 10);
  assert.equal(nextInt.getMinutes(), 15);
});

test('TS-39-02: Pass 3 server rules_sync cache preservation, scan custom port, pairing expiry & client hooks', async () => {
  // Verify Express fleetRulesRoutes & fleetRosterRoutes behavior using a mock TCP agent returning ACK without rules array
  let ackCount = 0;
  const mockAgent = net.createServer(sock => {
    let buf = '';
    sock.on('data', chunk => {
      buf += chunk.toString('utf8');
      if (!buf.includes('\n')) return;
      ackCount += 1;
      const ackEnv = buildEnvelopeV3(
        JSON.stringify({ ok: true, rules_count: 1 }),
        'Pass3TestSecret123456',
        'AGENT-HWID-1',
        serverHwid()
      );
      sock.end(`${JSON.stringify(ackEnv)}\n`);
    });
  });

  await new Promise<void>(resolve => mockAgent.listen(0, '127.0.0.1', resolve));
  const agentPort = (mockAgent.address() as net.AddressInfo).port;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-pass3-'));
  const secFile = path.join(tmpDir, 'sec.json');
  const secMgr = createRuntimeSecurityManager(tmpDir, secFile);
  secMgr.updateRuntimeSiteSecret('Pass3TestSecret123456', () => undefined);

  const fleetRoster = new Map<string, ServerFleetHost>();
  const pendingQueue: PendingCommandEntry[] = [];
  const pairingSessions = new Map<string, any>();
  const cachedRulesByIp = new Map<string, RemoteScheduleRule[]>();
  const activeSessions = new Map<string, ActiveTcpSession>();
  const replayGuard = new ReplayGuardV3(60, 120, 1024);

  fleetRoster.set('127.0.0.1', {
    ip: '127.0.0.1',
    port: agentPort,
    seatNo: '01',
    hostname: 'CustomPortPC',
    mac: '',
    group: 'LAB',
    tags: ['gpu'],
    row: 1,
    col: 1,
    memo: '',
    isSelf: false,
    hwid: 'AGENT-HWID-1',
    tier: 'PRO',
    status: 'online',
    rulesCount: 1,
    timerRunning: false,
    timerPaused: false,
    remainingSeconds: 0,
    sessionConnected: false,
    queuedCount: 0,
    lastAck: 'Ready',
  });
  cachedRulesByIp.set('127.0.0.1', [
    {
      id: 'r-1',
      ruleName: 'Evening Off',
      cmd: 'shutdown',
      scheduleTime: '22:00',
      daysCsv: '1,2,3,4,5',
      enabled: true,
      forceClose: true,
    },
  ]);

  const app = express();
  app.use(express.json());
  app.use(
    createFleetRouter({
      defaultTcpPort: 9988,
      defaultBeaconPort: 9986,
      fleetRoster,
      pendingQueue,
      pairingSessions,
      cachedRulesByIp,
      activeSessions,
      securityManager: secMgr,
      operatorAuth: createOperatorAuthManager(tmpDir, path.join(tmpDir, 'operators.json'), () => secMgr.isMasterKeyRequired()),
      auditLogger: createFleetAuditLogger(tmpDir, path.join(tmpDir, 'audit.jsonl')),
      updateRuntimeSiteSecret: () => undefined,
      lanListeners: {
        activeSessionPort: 0,
        activePairingPort: 0,
        beaconActive: false,
        stopAll: () => undefined,
        startAll: () => undefined,
      } as any,
      refreshQueuedCounts: () => undefined,
      saveRosterToDisk: () => undefined,
      savePendingQueueToDisk: () => undefined,
      enqueuePendingCommand: (() => {
        throw new Error('should not queue');
      }) as any,
      sendSessionFrame: () => false,
      sendTcpCommandV3: (ip, port, obj, secret, timeout) =>
        sendTcpCommandV3(ip, port, obj, secret, {
          verifyAndUnseal: (raw, s) => {
            const env = JSON.parse(raw);
            const r = replayGuard.verifyAndUnseal(env, s);
            return r.ok ? { ok: true, env, plaintext: r.plaintextJson } : { ok: false, error: r.errorMessage };
          },
        }, serverHwid(), timeout),
      broadcastWsEvent: () => undefined,
      flushPendingQueueForHost: async () => undefined,
    })
  );

  const srv = http.createServer(app);
  await new Promise<void>(resolve => srv.listen(0, '127.0.0.1', resolve));
  const apiPort = (srv.address() as net.AddressInfo).port;

  try {
    // 1. Range scan on default port 9988 must still probe existing host's custom port (agentPort)
    const scanRes = await fetch(`http://127.0.0.1:${apiPort}/api/fleet/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ startIp: '127.0.0.1', endIp: '127.0.0.1', port: 9988 }),
    });
    const scanJson = (await scanRes.json()) as { ok: boolean; online: number; hosts: Array<{ port: number; status: string }> };
    assert.equal(scanJson.ok, true);
    assert.equal(scanJson.online, 1);
    assert.equal(scanJson.hosts[0].port, agentPort);
    assert.equal(scanJson.hosts[0].status, 'online');

    // 2. TCP toggle rules_sync when ACK omits rules array must preserve cached rule & toggle enabled
    const syncRes = await fetch(`http://127.0.0.1:${apiPort}/api/fleet/rules/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip: '127.0.0.1', op: 'toggle', ruleId: 'r-1', enabled: false }),
    });
    const syncJson = (await syncRes.json()) as { ok: boolean; rules: RemoteScheduleRule[] };
    assert.equal(syncJson.ok, true);
    assert.equal(syncJson.rules.length, 1);
    assert.equal(syncJson.rules[0].enabled, false);
    assert.equal(cachedRulesByIp.get('127.0.0.1')?.[0].enabled, false);
    assert.ok(ackCount >= 1);
  } finally {
    srv.close();
    mockAgent.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Structural checks for Pass 3 remaining fixes
  const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  assert.match(serverSrc, /if\s*\(item\s*&&\s*isAllowedLanIpv4\(item\.ip\)\)/);
  assert.match(serverSrc, /tags,/);

  const pairSrc = fs.readFileSync(path.join(process.cwd(), 'server/lanPairingListener.ts'), 'utf8');
  assert.match(pairSrc, /sess\.expiresUtc\s*>\s*0\s*&&\s*Math\.floor\(Date\.now\(\)\s*\/\s*1000\)\s*>\s*sess\.expiresUtc/);
  assert.match(pairSrc, /tags:\s*existing\?\.tags\s*\|\|\s*\[\]/);

  const beaconSrc = fs.readFileSync(path.join(process.cwd(), 'server/lanBeaconListener.ts'), 'utf8');
  assert.ok(beaconSrc.indexOf('await lookupArpTable()') < beaconSrc.indexOf('const existing = ctx.fleetRoster.get(effectiveIp)'));

  const remoteSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useFleetRemoteActions.ts'), 'utf8');
  assert.match(remoteSrc, /rulesRequestSeqRef/);

  const fleetSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useLabNetworkFleet.ts'), 'utf8');
  assert.match(fleetSrc, /const hasExplicitSelection = selectedIps\.length > 0/);
});

test('TS-40-01: v3.2.1 self-reflection audit regressions (clear cache, custom port, unicode escapes, cancel modal, blank secret, CSV rollback, WS frame guard)', () => {
  const root = process.cwd();
  const netMain = fs.readFileSync(path.join(root, 'cpp/apps/network_scheduler_main.cpp'), 'utf8');
  assert.match(netMain, /rec\.port > 0 \? rec\.port : 9988/);
  assert.match(netMain, /bool ack_has_rules_count = false;/);
  assert.match(netMain, /if \(kind == "clear"\)\s*\{\s*rec\.rules_count = 0;\s*fleet\.cached_rules_by_ip\[effective_ip\] = "\[\]";/);

  const pcMain = fs.readFileSync(path.join(root, 'cpp/apps/power_controller_main.cpp'), 'utf8');
  assert.match(pcMain, /showRuleNotificationModal30s\(r\.rule_name, r\.cmd, 15, is_shutdown_action\)/);
  assert.match(pcMain, /showRuleNotificationModal30s\("Countdown Timer", headless_timer_action, 15, true\)/);

  const hostCpp = fs.readFileSync(path.join(root, 'cpp/src/win32_webview2_host.cpp'), 'utf8');
  assert.match(hostCpp, /IDC_RULE_CANCEL_BTN/);
  assert.match(hostCpp, /L"Cancel Action"/);

  const cryptoCpp = fs.readFileSync(path.join(root, 'cpp/src/crypto_v3.cpp'), 'utf8');
  assert.match(cryptoCpp, /case 'u':/);
  assert.match(cryptoCpp, /cp = 0xFFFD;/);

  const draftSrc = fs.readFileSync(path.join(root, 'src/hooks/useWebSettingsDraft.ts'), 'utf8');
  assert.match(draftSrc, /hostAuthToken:\s*'',/);

  const rosterSrc = fs.readFileSync(path.join(root, 'src/hooks/useFleetRosterActions.ts'), 'utf8');
  assert.match(rosterSrc, /const previousDevices = devices\.slice\(\);/);
  assert.match(rosterSrc, /is_self:\s*Boolean\(d\.isSelf \?\? prevSelfByIp\.get\(d\.ip\)\)/);

  const wsSrc = fs.readFileSync(path.join(root, 'server/wsUpgrade.ts'), 'utf8');
  assert.match(wsSrc, /const MAX_PENDING_BYTES = 1024 \* 1024;/);
  assert.match(wsSrc, /if \(opcode >= 0x08 && len >= 126\)/);
  assert.match(wsSrc, /while \(pendingBuf\.length - offset >= 2\)/);
});

test('TS-41-01: v3.3.0 network and disk idle guards (formatting, clamping, fail-open, busy/idle, defer cap & wiring)', () => {
  // 1. formatIoRate
  assert.equal(formatIoRate(0), '0 KB/s');
  assert.equal(formatIoRate(-5), '0 KB/s');
  assert.equal(formatIoRate(500), '500 KB/s');
  assert.equal(formatIoRate(1024), '1 MB/s');
  assert.equal(formatIoRate(1536), '1.5 MB/s');
  assert.equal(formatIoRate(15360), '15 MB/s');

  // 2. Sanitization defaults & clamping
  const defaults = sanitizePreShutdownGuardConfig({});
  assert.equal(defaults.networkGuardEnabled, false);
  assert.equal(defaults.networkThresholdKBps, 500);
  assert.equal(defaults.diskGuardEnabled, false);
  assert.equal(defaults.diskThresholdKBps, 1024);

  const clamped = sanitizePreShutdownGuardConfig({
    networkGuardEnabled: true,
    networkThresholdKBps: 10,
    diskGuardEnabled: true,
    diskThresholdKBps: 900000,
  });
  assert.equal(clamped.networkGuardEnabled, true);
  assert.equal(clamped.networkThresholdKBps, 50);
  assert.equal(clamped.diskGuardEnabled, true);
  assert.equal(clamped.diskThresholdKBps, 500000);

  // 3. Evaluation: network & disk busy trigger defer with bilingual summary
  const guardCfg = sanitizePreShutdownGuardConfig({
    enabled: true,
    cpuGuardEnabled: false,
    processGuardEnabled: false,
    networkGuardEnabled: true,
    networkThresholdKBps: 500,
    diskGuardEnabled: true,
    diskThresholdKBps: 1024,
    autoDeferMinutes: 5,
    maxAutoDefers: 2,
  });
  const busyEval = evaluatePreShutdownGuards(
    guardCfg,
    { cpu: 12, activeProcesses: [], netIoKBps: 1536, diskIoKBps: 2048 },
    'shutdown',
    0
  );
  assert.equal(busyEval.blocked, true);
  assert.equal(busyEval.shouldDefer, true);
  assert.equal(busyEval.networkBusy, true);
  assert.equal(busyEval.diskBusy, true);
  assert.equal(busyEval.networkKBps, 1536);
  assert.equal(busyEval.diskKBps, 2048);
  assert.match(busyEval.reasonSummaryEn, /NET 1\.5 MB\/s >= 500 KB\/s/);
  assert.match(busyEval.reasonSummaryEn, /Disk 2 MB\/s >= 1 MB\/s/);
  assert.match(busyEval.reasonSummaryKo, /네트워크 1\.5 MB\/s >= 500 KB\/s/);
  assert.match(busyEval.reasonSummaryKo, /디스크 2 MB\/s >= 1 MB\/s/);

  // 4. Below threshold is idle
  const idleEval = evaluatePreShutdownGuards(
    guardCfg,
    { cpu: 12, activeProcesses: [], netIoKBps: 120, diskIoKBps: 256 },
    'shutdown',
    0
  );
  assert.equal(idleEval.blocked, false);
  assert.equal(idleEval.shouldDefer, false);
  assert.equal(idleEval.networkBusy, false);
  assert.equal(idleEval.diskBusy, false);

  // 5. Missing/unavailable OS IO metrics fail open
  const unavailEval = evaluatePreShutdownGuards(
    guardCfg,
    { cpu: 12, activeProcesses: [] },
    'shutdown',
    0
  );
  assert.equal(unavailEval.blocked, false);
  assert.equal(unavailEval.networkKBps, null);
  assert.equal(unavailEval.diskKBps, null);
  assert.equal(unavailEval.networkBusy, false);
  assert.equal(unavailEval.diskBusy, false);

  // 6. Defer limit reached allows power action, non-destructive modes bypass
  const capEval = evaluatePreShutdownGuards(
    guardCfg,
    { cpu: 12, activeProcesses: [], netIoKBps: 900, diskIoKBps: 0 },
    'shutdown',
    2
  );
  assert.equal(capEval.blocked, true);
  assert.equal(capEval.deferLimitReached, true);
  assert.equal(capEval.shouldDefer, false);

  const alarmEval = evaluatePreShutdownGuards(
    guardCfg,
    { cpu: 12, activeProcesses: [], netIoKBps: 5000, diskIoKBps: 5000 },
    'alarm',
    0
  );
  assert.equal(alarmEval.applicable, false);
  assert.equal(alarmEval.blocked, false);

  // 7. Full-stack wiring checks (UI, Express, C++20, Web/Desktop hooks)
  const root = process.cwd();
  const cardSrc = fs.readFileSync(path.join(root, 'src/components/timer/PreShutdownGuardCard.tsx'), 'utf8');
  assert.match(cardSrc, /networkGuardEnabled/);
  assert.match(cardSrc, /diskGuardEnabled/);
  assert.match(cardSrc, /NET_PRESETS_KBPS/);
  assert.match(cardSrc, /DISK_PRESETS_KBPS/);

  const statusSrc = fs.readFileSync(path.join(root, 'server/systemStatus.ts'), 'utf8');
  assert.match(statusSrc, /netIoKBps\?: number/);
  assert.match(statusSrc, /diskIoKBps\?: number/);

  const cppTelSrc = fs.readFileSync(path.join(root, 'cpp/src/system_telemetry.cpp'), 'utf8');
  assert.match(cppTelSrc, /net_io_kbps/);
  assert.match(cppTelSrc, /disk_io_kbps/);

  const rpcSrc = fs.readFileSync(path.join(root, 'cpp/src/webview2_rpc_router.cpp'), 'utf8');
  assert.match(rpcSrc, /net_io_kbps/);
  assert.match(rpcSrc, /disk_io_kbps/);

  const webHookSrc = fs.readFileSync(path.join(root, 'src/hooks/useWebTimerController.ts'), 'utf8');
  assert.match(webHookSrc, /networkBusy:\s*evalRes\.networkBusy/);
  const desktopHookSrc = fs.readFileSync(path.join(root, 'src/hooks/useDesktopTimerState.ts'), 'utf8');
  assert.match(desktopHookSrc, /diskBusy:\s*evalRes\.diskBusy/);
});

test('TS-42-01: auto-update deep audit regressions (CDN query params, COM STA, dual SHA-256, error UI, CI hashes)', () => {
  const root = process.cwd();
  const updaterSrc = fs.readFileSync(path.join(root, 'cpp/src/self_updater.cpp'), 'utf8');
  assert.match(updaterSrc, /url\.size\(\) > 4096/);
  assert.match(updaterSrc, /if \(ch == '&' && \(query_pos == std::string::npos \|\| i <= query_pos\)\)/);
  assert.match(updaterSrc, /WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY/);
  assert.match(updaterSrc, /WINHTTP_OPTION_REDIRECT_POLICY_NEVER/);
  assert.match(updaterSrc, /ScopedComSta/);
  assert.match(updaterSrc, /std::filesystem::temp_directory_path/);
  assert.match(updaterSrc, /fallback error /);

  const modalSrc = fs.readFileSync(path.join(root, 'src/components/update/UpdateModal.tsx'), 'utf8');
  assert.match(modalSrc, /if \(stage === 'error'\)/);
  assert.match(modalSrc, /setSelfUpdateStage\('error'\)/);

  const hookSrc = fs.readFileSync(path.join(root, 'src/hooks/useGitHubReleaseCheck.ts'), 'utf8');
  assert.match(hookSrc, /sawOtherAppSha/);

  const wfSrc = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
  assert.match(wfSrc, /sha256sum "\$PC_FILE"/);
  assert.match(wfSrc, /sha256sum "\$PNS_FILE"/);
  assert.match(wfSrc, /SHA256: \$PC_SHA/);
  assert.match(wfSrc, /SHA256: \$PNS_SHA/);
});

test('TS-42-02: auto-update Win10 TLS fallback, NO_PROXY retry, write probe, S3 bucket allowlist, and checkError UI', () => {
  const root = process.cwd();
  const updaterSrc = fs.readFileSync(path.join(root, 'cpp/src/self_updater.cpp'), 'utf8');
  assert.match(updaterSrc, /WINHTTP_ACCESS_TYPE_NO_PROXY/);
  assert.match(updaterSrc, /isProxyOrConnectError/);
  assert.match(updaterSrc, /force_tls12_only/);
  assert.doesNotMatch(updaterSrc, /WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 \| 0x00002000/);
  assert.match(updaterSrc, /isWritableDirectory/);
  assert.match(updaterSrc, /github-production-release-asset-/);

  const hookSrc = fs.readFileSync(path.join(root, 'src/hooks/useGitHubReleaseCheck.ts'), 'utf8');
  assert.match(hookSrc, /setCheckError/);
  assert.match(hookSrc, /GitHub HTTP status \$\{res\.status\}/);

  const modalSrc = fs.readFileSync(path.join(root, 'src/components/update/UpdateModal.tsx'), 'utf8');
  assert.match(modalSrc, /checkError && selfUpdateStage !== 'error'/);
  assert.match(modalSrc, /Check Failed/);

  const bannerSrc = fs.readFileSync(path.join(root, 'src/components/GitHubUpdateBanner.tsx'), 'utf8');
  assert.match(bannerSrc, /checkError=\{checkError\}/);
});

test('TS-43-01: manifest validation, trusted URL/SHA-256 guards, error classification, and Web/Desktop wiring', () => {
  // 1) Semver & filename sanitization
  assert.equal(isValidSemverTag('v3.3.2'), true);
  assert.equal(isValidSemverTag('3.4.0'), true);
  assert.equal(isValidSemverTag('nightly'), false);
  assert.equal(isValidSemverTag(''), false);
  assert.equal(isNewerVersion('invalid-tag', '3.3.2'), false);
  assert.equal(
    sanitizeInstallerFilename('../evil.exe', 'v3.4.0', 'PowerController'),
    'PowerController_Setup_v3.4.0.exe'
  );
  assert.equal(
    sanitizeInstallerFilename('PowerController_Setup_v3.4.0.exe', 'v3.4.0', 'PowerController'),
    'PowerController_Setup_v3.4.0.exe'
  );

  // 2) Trusted download & html URL validation
  assert.equal(
    isTrustedReleaseDownloadUrl('https://github.com/myrepo/app/releases/download/v3.4.0/PowerController_Setup_v3.4.0.exe'),
    true
  );
  assert.equal(
    isTrustedReleaseDownloadUrl('https://github-production-release-asset-2e65be.s3.amazonaws.com/12345?X-Amz-Signature=abc'),
    true
  );
  assert.equal(isTrustedReleaseDownloadUrl('http://github.com/myrepo/app/releases/download/v3.4.0/app.exe'), false);
  assert.equal(isTrustedReleaseDownloadUrl('https://evil.example.com/app.exe'), false);
  assert.equal(isTrustedReleaseDownloadUrl('https://github.com/a/b/app.exe&cmd=calc'), false);
  assert.equal(isSafeGitHubHtmlUrl('https://github.com/myrepo/app/releases/tag/v3.4.0'), true);
  assert.equal(isSafeGitHubHtmlUrl('javascript:alert(1)'), false);

  // 3) SHA-256 sanitization
  const validShaA = 'a'.repeat(64);
  const validShaB = 'b'.repeat(64);
  assert.equal(sanitizeExpectedSha256(validShaA.toUpperCase()).value, validShaA);
  assert.equal(sanitizeExpectedSha256('not-a-hash').valid, false);

  // 4) Dual-installer manifest validation & SHA-256 isolation
  const opts = {
    assetPrefix: 'PowerController',
    repoOwner: 'kimhyeongwoo-dev',
    repoName: 'PowerController',
    fallbackReleasesUrl: 'https://github.com/kimhyeongwoo-dev/PowerController/releases',
  };
  const validDual = validateReleaseManifest(
    {
      tag_name: 'v3.4.0',
      name: 'Release 3.4.0',
      published_at: '2026-12-28T00:00:00Z',
      html_url: 'https://github.com/kimhyeongwoo-dev/PowerController/releases/tag/v3.4.0',
      body: `PowerController_Setup_v3.4.0.exe SHA256: ${validShaA}\nPowerNetworkScheduler_Setup_v3.4.0.exe SHA256: ${validShaB}`,
      assets: [
        {
          name: 'PowerController_Setup_v3.4.0.exe',
          browser_download_url:
            'https://github.com/kimhyeongwoo-dev/PowerController/releases/download/v3.4.0/PowerController_Setup_v3.4.0.exe',
        },
        {
          name: 'PowerNetworkScheduler_Setup_v3.4.0.exe',
          browser_download_url:
            'https://github.com/kimhyeongwoo-dev/PowerController/releases/download/v3.4.0/PowerNetworkScheduler_Setup_v3.4.0.exe',
        },
      ],
    },
    opts
  );
  assert.equal(validDual.ok, true);
  if (validDual.ok) {
    assert.equal(validDual.manifest.expectedSha256, validShaA);
    assert.equal(validDual.manifest.installerFilename, 'PowerController_Setup_v3.4.0.exe');
    assert.equal(validDual.manifest.assetMissing, false);
  }

  // Reject draft, missing/bad tag, untrusted asset URL, malformed SHA-256
  assert.equal(validateReleaseManifest(null, opts).ok, false);
  assert.equal(validateReleaseManifest({ draft: true, tag_name: 'v3.4.0' }, opts).ok, false);
  assert.equal(validateReleaseManifest({ tag_name: 'bad-tag' }, opts).ok, false);
  assert.equal(
    validateReleaseManifest(
      {
        tag_name: 'v3.4.0',
        assets: [{ name: 'PowerController_Setup_v3.4.0.exe', browser_download_url: 'https://evil.example.com/a.exe' }],
      },
      opts
    ).ok,
    false
  );
  assert.equal(
    validateReleaseManifest(
      {
        tag_name: 'v3.4.0',
        download_url: 'https://github.com/kimhyeongwoo-dev/PowerController/releases/download/v3.4.0/PowerController_Setup_v3.4.0.exe',
        expected_sha256: 'deadbeef',
      },
      opts
    ).ok,
    false
  );
  const missingAssetRes = validateReleaseManifest(
    {
      tag_name: 'v3.4.0',
      body: `PowerNetworkScheduler_Setup_v3.4.0.exe SHA256: ${validShaB}`,
      assets: [],
    },
    opts
  );
  assert.equal(missingAssetRes.ok, true);
  if (missingAssetRes.ok) {
    assert.equal(missingAssetRes.manifest.assetMissing, true);
    assert.equal(missingAssetRes.manifest.expectedSha256, undefined);
    assert.equal(missingAssetRes.manifest.sawOtherAppSha, true);
    assert.ok(missingAssetRes.manifest.warning);
  }

  // 5) HTTP error formatting & failure classification
  assert.match(formatHttpUpdateError(403, 'en'), /rate limit/i);
  assert.match(formatHttpUpdateError(404, 'en'), /404/);
  assert.equal(classifyUpdateError('Invalid release manifest: missing tag_name', 'en').code, 'manifest_invalid');
  assert.equal(classifyUpdateError('SHA-256 checksum mismatch', 'en').code, 'sha256_mismatch');
  assert.equal(classifyUpdateError('Request timed out while checking GitHub Releases', 'en').code, 'timeout');
  assert.equal(classifyUpdateError('Native host RPC disconnected unexpectedly', 'en').code, 'rpc_disconnected');

  // 6) Web & Desktop wiring checks
  const root = process.cwd();
  const prefsSrc = fs.readFileSync(path.join(root, 'src/hooks/useWebAppPreferences.ts'), 'utf8');
  assert.match(prefsSrc, /UPDATE_STATUS_SYNC_EVENT/);
  assert.match(prefsSrc, /webUpdateStatus/);

  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /updateStatus:\s*prefs\.webUpdateStatus/);

  const webModalSrc = fs.readFileSync(path.join(root, 'src/components/WebSettingsModal.tsx'), 'utf8');
  assert.match(webModalSrc, /data-modal-layer="update"/);
  assert.match(webModalSrc, /handleOpenUpdateModalFromSettings/);
  assert.match(webModalSrc, /updateStatus=\{updateStatus\}/);

  const webSecSrc = fs.readFileSync(path.join(root, 'src/components/settings/WebSettingsSystemSections.tsx'), 'utf8');
  assert.match(webSecSrc, /classifyUpdateError/);
  assert.match(webSecSrc, /manifestWarning/);

  const hookSrc = fs.readFileSync(path.join(root, 'src/hooks/useGitHubReleaseCheck.ts'), 'utf8');
  assert.match(hookSrc, /validateReleaseManifest/);
  assert.match(hookSrc, /AbortController/);
  assert.match(hookSrc, /UPDATE_STATUS_SYNC_EVENT/);
  assert.ok(UPDATE_STATUS_SYNC_EVENT.length > 0);

  const modalSrc = fs.readFileSync(path.join(root, 'src/components/update/UpdateModal.tsx'), 'utf8');
  assert.match(modalSrc, /data-modal-layer="update"/);
  assert.match(modalSrc, /stopPropagation/);
  assert.match(modalSrc, /isTrustedReleaseDownloadUrl/);
  assert.match(modalSrc, /classifyUpdateError/);

  const deskCtrlSrc = fs.readFileSync(path.join(root, 'src/hooks/useDesktopController.ts'), 'utf8');
  assert.match(deskCtrlSrc, /updateCheckError/);
  assert.match(deskCtrlSrc, /updateManifestWarning/);

  const deskViewSrc = fs.readFileSync(path.join(root, 'src/components/DesktopAppView.tsx'), 'utf8');
  assert.match(deskViewSrc, /checkError=\{c\.updateCheckError\}/);
  assert.match(deskViewSrc, /manifestWarning=\{c\.updateManifestWarning\}/);

  const deskOverlaysSrc = fs.readFileSync(path.join(root, 'src/components/desktop/DesktopOverlays.tsx'), 'utf8');
  assert.match(deskOverlaysSrc, /checkError=\{checkError\}/);
  assert.match(deskOverlaysSrc, /manifestWarning=\{manifestWarning\}/);
});

test('TS-44-01: v3.3.3 deep audit regressions (assetMissing URL guard, progress clamp, clipboard safety, duplicate msg, banner href, RPC key order, C++ cleanup & UAC retry)', () => {
  const root = process.cwd();

  const modalSrc = fs.readFileSync(path.join(root, 'src/components/update/UpdateModal.tsx'), 'utf8');
  assert.match(modalSrc, /const isAssetMissing = Boolean\(latestRelease\?\.assetMissing\);/);
  assert.match(modalSrc, /const isDownloadUrlTrusted = !isAssetMissing && isTrustedReleaseDownloadUrl\(rawDownloadUrl\);/);
  assert.match(modalSrc, /Math\.max\(0, Math\.min\(100, Math\.round\(rawPercent\)\)\)/);
  assert.match(modalSrc, /copyTimerRef/);
  assert.match(modalSrc, /\.catch\(\(\) => \{/);
  assert.match(modalSrc, /Installer Not Yet Published/);

  const sectionsSrc = fs.readFileSync(path.join(root, 'src/components/update/UpdateModalSections.tsx'), 'utf8');
  assert.match(sectionsSrc, /selfUpdateStage === 'error'\s*\?\s*getUpdateStageLabel\('error'/);
  assert.match(sectionsSrc, /selfUpdateStage === 'launched'\s*\?\s*getUpdateStageLabel\('done'/);

  const bannerSrc = fs.readFileSync(path.join(root, 'src/components/GitHubUpdateBanner.tsx'), 'utf8');
  assert.match(bannerSrc, /isSafeGitHubHtmlUrl\(latestRelease\.htmlUrl\)/);

  const bridgeSrc = fs.readFileSync(path.join(root, 'src/utils/cppWebViewBridge.ts'), 'utf8');
  assert.match(bridgeSrc, /\{\s*\.\.\.params,\s*id,\s*method\s*\}/);
  assert.doesNotMatch(bridgeSrc, /\{\s*id,\s*method,\s*\.\.\.params\s*\}/);

  const updaterSrc = fs.readFileSync(path.join(root, 'cpp/src/self_updater.cpp'), 'utf8');
  assert.match(updaterSrc, /failAndCleanup/);
  assert.match(updaterSrc, /Disk flush failed while finalizing installer/);
  assert.match(updaterSrc, /\.pc_update_write_probe_/);
  assert.match(updaterSrc, /fallback_err == ERROR_INVALID_WINDOW_HANDLE && safe_hwnd != nullptr/);
});

test('TS-45-01: desktop-top OS overlay architecture (Win32 HWND_TOPMOST overlay, WebView2 sync, no internal app-bar clock)', () => {
  const root = process.cwd();

  const mainWinSrc = fs.readFileSync(path.join(root, 'src/components/desktop/DesktopMainUtilityWindow.tsx'), 'utf8');
  assert.doesNotMatch(mainWinSrc, /TopRightAlarmClock/);

  const desktopOverlaysSrc = fs.readFileSync(path.join(root, 'src/components/desktop/DesktopOverlays.tsx'), 'utf8');
  assert.match(desktopOverlaysSrc, /!isCppWebView2Runtime\(\) && alarmClockSettings\.enabled/);

  const webModalsSrc = fs.readFileSync(path.join(root, 'src/components/WebExplorerModals.tsx'), 'utf8');
  assert.match(webModalsSrc, /!isCppWebView2Runtime\(\)/);

  const deskSyncSrc = fs.readFileSync(path.join(root, 'src/hooks/useDesktopHostSync.ts'), 'utf8');
  assert.match(deskSyncSrc, /postCppHostRpc\('sync_desktop_clock'/);
  assert.match(deskSyncSrc, /'desktop_clock_action'/);

  const webSyncSrc = fs.readFileSync(path.join(root, 'src/hooks/useWebRuntimeSync.ts'), 'utf8');
  assert.match(webSyncSrc, /postCppHostRpc\('sync_desktop_clock'/);
  assert.match(webSyncSrc, /payload\.event === 'desktop_clock_action'/);

  const hostCppSrc = fs.readFileSync(path.join(root, 'cpp/src/win32_webview2_host.cpp'), 'utf8');
  assert.match(hostCppSrc, /WS_EX_TOPMOST \| WS_EX_TOOLWINDOW \| WS_EX_LAYERED \| WS_EX_NOACTIVATE/);
  assert.match(hostCppSrc, /SPI_GETWORKAREA/);
  assert.match(hostCppSrc, /WM_UPDATE_DESKTOP_CLOCK/);
  assert.match(hostCppSrc, /desktop_clock_action/);

  const rpcCppSrc = fs.readFileSync(path.join(root, 'cpp/src/webview2_rpc_router.cpp'), 'utf8');
  assert.match(rpcCppSrc, /method == "sync_desktop_clock"/);
  assert.match(rpcCppSrc, /method == "get_desktop_clock"/);
});

test('TS-46-01: expanded desktop-top alarm clock migration, multi-day scheduling, UI options & Win32 context/drag lifecycle', () => {
  const root = process.cwd();

  // 1. Storage migration & corruption fallback with isolated globalThis.localStorage mock
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const mem = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
    clear: () => {
      mem.clear();
    },
  };
  try {
    mem.set(
      'power_alarm_clock_settings_v1',
      JSON.stringify({ displayMode: 'docked', position: 'top-right', opacity: 88 })
    );
    const migratedDefault = loadAlarmClockSettings();
    assert.equal(migratedDefault.displayMode, 'desktop-top');
    assert.equal(migratedDefault.position, 'top-center');
    assert.equal(migratedDefault.opacity, 88);

    mem.set(
      'power_alarm_clock_settings_v1',
      JSON.stringify({ displayMode: 'docked', position: 'bottom-left', use24Hour: false })
    );
    const migratedCustomCorner = loadAlarmClockSettings();
    assert.equal(migratedCustomCorner.displayMode, 'desktop-top');
    assert.equal(migratedCustomCorner.position, 'bottom-left');
    assert.equal(migratedCustomCorner.use24Hour, false);

    saveAlarmClockSettings({ ...DEFAULT_ALARM_CLOCK_SETTINGS, position: 'top-left', opacity: 120 });
    const reloaded = loadAlarmClockSettings();
    assert.equal(reloaded.position, 'top-left');
    assert.equal(reloaded.opacity, 100);

    mem.set('power_alarm_clock_settings_v1', '{corrupt-json');
    assert.deepEqual(loadAlarmClockSettings(), DEFAULT_ALARM_CLOCK_SETTINGS);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevStorage;
    }
  }

  // 2. Expanded next-alarm calculation across disabled, weekday/weekend, overlapping, and expired once rules
  const satAfternoon = new Date(2026, 11, 19, 14, 5, 9); // Saturday 14:05:09
  assert.deepEqual(
    computeNextAlarmForDesktopClock(
      [{ id: 'off1', enabled: false, name: 'Off', time: '15:00', days: ['매일'] }],
      satAfternoon
    ),
    { text: '', label: '' }
  );

  const weekdayNext = computeNextAlarmForDesktopClock(
    [
      { id: 'wd1', enabled: true, name: 'Office Open', time: '09:00', days: ['평일'] },
      { id: 'wd2', enabled: true, name: 'Desk Off A', time: '18:30', days: ['매일'] },
      { id: 'wd3', enabled: true, name: 'Desk Off B', time: '18:30', days: ['매일'] },
    ],
    satAfternoon
  );
  assert.deepEqual(weekdayNext, { text: '18:30 x2', label: 'Desk Off A' });

  const weekendNext = computeNextAlarmForDesktopClock(
    [
      { id: 'wk1', enabled: true, name: 'Monday Morning', time: '08:00', days: ['월'] },
      { id: 'wk2', enabled: true, name: 'Weekend Nap', time: '14:00', days: ['주말'] },
    ],
    satAfternoon
  );
  assert.deepEqual(weekendNext, { text: '14:00', label: 'Weekend Nap' });

  const webSkipExpired = computeNextAlarmForDesktopClock(
    [
      { id: 'past1', isActive: true, label: 'Yesterday Once', type: 'once', date: '2026-12-18', time: '20:00', mode: 'shutdown' },
      { id: 'wkd1', isActive: true, label: 'Sunday Shutdown', type: 'weekly', days: [0], time: '22:00', mode: 'shutdown' },
    ],
    satAfternoon
  );
  assert.deepEqual(webSkipExpired, { text: '22:00', label: 'Sunday Shutdown' });

  // 3. UI & C++ Win32 context-menu / double-click / drag / ClientAgent ownership wiring
  const optionsCardSrc = fs.readFileSync(path.join(root, 'src/components/AlarmClockOptionsCard.tsx'), 'utf8');
  assert.match(optionsCardSrc, /desktop-top/);
  assert.match(optionsCardSrc, /top-center/);

  const settingsModalSrc = fs.readFileSync(path.join(root, 'src/components/DesktopSettingsModal.tsx'), 'utf8');
  assert.match(settingsModalSrc, /1-1\. 데스크탑 상단 알람 시계/);

  const hostCppSrc = fs.readFileSync(path.join(root, 'cpp/src/win32_webview2_host.cpp'), 'utf8');
  assert.match(hostCppSrc, /IDM_CLOCK_OPEN_APP/);
  assert.match(hostCppSrc, /IDM_CLOCK_POS_CENTER/);
  assert.match(hostCppSrc, /IDM_CLOCK_HIDE/);
  assert.match(hostCppSrc, /WM_LBUTTONDBLCLK/);
  assert.match(hostCppSrc, /WM_RBUTTONUP/);
  assert.match(hostCppSrc, /DestroyWindow\(clk\)/);
  assert.match(hostCppSrc, /config_\.role == AppRole::ClientAgent/);
});

test('TS-47-01: deep audit regressions for Win32 std::min cast, sync_timer_state clock sync, schedule reset, masterKey gate & 9-DLL docs', () => {
  const root = process.cwd();

  // 1) Win32 GDI desktop clock overlay compiles safely on MSVC & MinGW (int cast on LONG sz.cx)
  const hostCpp = fs.readFileSync(path.join(root, 'cpp/src/win32_webview2_host.cpp'), 'utf8');
  assert.match(hostCpp, /std::min\(w - 10, cursor_x \+ static_cast<int>\(sz\.cx\) \+ 4\)/);
  assert.match(hostCpp, /NativeHardwareSuite 9-DLL dynamic loader/);

  // 2) sync_timer_state in power_controller_main.cpp propagates timer updates immediately to DesktopClockConfig
  const pcMain = fs.readFileSync(path.join(root, 'cpp/apps/power_controller_main.cpp'), 'utf8');
  assert.match(pcMain, /method == "sync_timer_state"[\s\S]*host\.desktopClockSnapshot\(\)[\s\S]*host\.updateDesktopClock\(clk\)/);

  // 3) Both Web & Desktop timer controllers recompute idle schedule countdown & reset cleanly
  const webTimerHook = fs.readFileSync(path.join(root, 'src/hooks/useWebTimerController.ts'), 'utf8');
  assert.match(webTimerHook, /const computeScheduleCountdownSeconds/);
  assert.match(webTimerHook, /timerState !== 'idle' \|\| runType !== 'schedule'/);
  assert.match(webTimerHook, /const scheduledSec = computeScheduleCountdownSeconds\(inputH, inputM\)/);

  const desktopTimerHook = fs.readFileSync(path.join(root, 'src/hooks/useDesktopTimerState.ts'), 'utf8');
  assert.match(desktopTimerHook, /const computeScheduleCountdownSeconds/);
  assert.match(desktopTimerHook, /isTimerRunning \|\| runType !== 'schedule'/);
  assert.match(desktopTimerHook, /postCppHostRpc\('sync_timer_state', \{[\s\S]*timer_paused: isTimerPaused/);

  // 4) POWERCONTROLLER_MASTER_KEY timing-safe verification + UI confirmation key wiring
  const sysSecurity = fs.readFileSync(path.join(root, 'server/systemSecurity.ts'), 'utf8');
  assert.match(sysSecurity, /POWERCONTROLLER_MASTER_KEY/);
  assert.match(sysSecurity, /timingSafeEqual/);

  const fleetSecRoutes = fs.readFileSync(path.join(root, 'server/fleetSecurityRoutes.ts'), 'utf8');
  assert.match(fleetSecRoutes, /securityManager\.isMasterKeyRequired\(\)/);
  assert.match(fleetSecRoutes, /securityManager\.verifyMasterKey/);

  const desktopSettingsModal = fs.readFileSync(path.join(root, 'src/components/DesktopSettingsModal.tsx'), 'utf8');
  assert.match(desktopSettingsModal, /secretStatus\?\.masterKeyRequired/);
  assert.match(desktopSettingsModal, /masterKey: masterRecoveryKey\.trim\(\) \|\| undefined/);

  const webSettingsSys = fs.readFileSync(path.join(root, 'src/components/settings/WebSettingsSystemSections.tsx'), 'utf8');
  assert.match(webSettingsSys, /masterKeyRequired/);
  assert.match(webSettingsSys, /onMasterRecoveryKeyChange/);

  // 5) Web TopRightAlarmClock rules sync + scheduler weekday picker + 9-DLL build script metadata
  const webModals = fs.readFileSync(path.join(root, 'src/components/WebExplorerModals.tsx'), 'utf8');
  assert.match(webModals, /power:web-rules-changed/);
  assert.match(webModals, /rules=\{webRules\}/);

  const schedulerRuleForm = fs.readFileSync(path.join(root, 'src/components/scheduler/SchedulerRuleForm.tsx'), 'utf8');
  assert.match(schedulerRuleForm, /toggleDaySelection/);
  const desktopSchedTab = fs.readFileSync(path.join(root, 'src/components/DesktopSchedulerHistoryTabs.tsx'), 'utf8');
  assert.match(desktopSchedTab, /toggleDayIndex/);

  const buildPkg = fs.readFileSync(path.join(root, 'scripts/build_packages.py'), 'utf8');
  assert.match(buildPkg, /Compile 9 Pure Custom Native Hardware DLLs/);
  assert.doesNotMatch(buildPkg, /12 Pure Custom Native/);
});

test('TS-48-01: Korean UTF-8 hostname protection, virtual NIC filtering, active LAN subnet selection & same-HWID deduplication', () => {
  // 1. choosePreferredHostname protects clean Korean hostnames from U+FFFD replacement corruption or raw IP fallback
  assert.equal(choosePreferredHostname('한글PC-123', '\uFFFDx\uFFFD-123', '192.168.219.105'), '한글PC-123');
  assert.equal(choosePreferredHostname('\uFFFDx\uFFFD-123', '한글PC-123', '192.168.219.105'), '한글PC-123');
  assert.equal(choosePreferredHostname('192.168.219.105', '사무실-PC01', '192.168.219.105'), '사무실-PC01');
  assert.equal(choosePreferredHostname('한글PC-123', '192.168.219.105', '192.168.219.105'), '한글PC-123');

  // 2. Virtual/Loopback/Container/Tunnel adapter name detection
  assert.equal(isVirtualInterfaceName('vEthernet (WSL (Hyper-V firewall))'), true);
  assert.equal(isVirtualInterfaceName('VirtualBox Host-Only Ethernet Adapter'), true);
  assert.equal(isVirtualInterfaceName('VMware Network Adapter VMnet8'), true);
  assert.equal(isVirtualInterfaceName('docker0'), true);
  assert.equal(isVirtualInterfaceName('veth4a9c10'), true);
  assert.equal(isVirtualInterfaceName('Tailscale'), true);
  assert.equal(isVirtualInterfaceName('이더넷'), false);
  assert.equal(isVirtualInterfaceName('Wi-Fi'), false);

  // 3. Physical gateway NIC selection over virtual adapters (reproducing screenshot topology)
  const candidates: AdapterCandidate[] = [
    { name: 'Loopback Pseudo-Interface 1', ip: '127.0.0.1', netmask: '255.0.0.0', broadcastIp: '127.255.255.255', mac: '', hasGateway: false, isVirtual: true },
    { name: 'vEthernet (WSL)', ip: '172.27.144.1', netmask: '255.255.240.0', broadcastIp: '172.27.159.255', mac: '18:C0:4D:7F:68:08', hasGateway: false, isVirtual: true },
    { name: 'vEthernet (Default Switch)', ip: '172.28.32.1', netmask: '255.255.240.0', broadcastIp: '172.28.47.255', mac: '18:C0:4D:7F:68:08', hasGateway: false, isVirtual: true },
    { name: 'VirtualBox Host-Only Network', ip: '192.168.56.1', netmask: '255.255.255.0', broadcastIp: '192.168.56.255', mac: '18:C0:4D:7F:68:08', hasGateway: false, isVirtual: true },
    { name: '이더넷', ip: '192.168.219.105', netmask: '255.255.255.0', broadcastIp: '192.168.219.255', mac: '18:C0:4D:7F:68:08', hasGateway: true, isVirtual: false },
  ];
  const preferred = selectPreferredInterface(candidates, '한글PC-123');
  assert.equal(preferred.ip, '192.168.219.105');
  assert.equal(preferred.mac, '18:C0:4D:7F:68:08');
  assert.equal(preferred.hostname, '한글PC-123');

  const activeSubnets = selectActiveSubnetBroadcasts(candidates);
  assert.equal(activeSubnets.length, 2);
  assert.equal(activeSubnets[0].ip, '192.168.219.105');
  assert.equal(activeSubnets[0].broadcastIp, '192.168.219.255');
  assert.equal(activeSubnets[1].broadcastIp, '255.255.255.255');
  assert.equal(isIpInSubnet('192.168.219.120', '192.168.219.105', '255.255.255.0'), true);
  assert.equal(isIpInActiveLanSubnets('192.168.219.120', activeSubnets), true);
  assert.equal(isIpInActiveLanSubnets('172.27.144.1', activeSubnets), false);
  assert.equal(isIpInActiveLanSubnets('192.168.56.1', activeSubnets), false);

  // 4. Roster scoring, incoming IP resolution, and collapsing screenshot's 5 duplicate rows into 1 real LAN row
  assert.ok(scoreHostIpForRoster('192.168.219.105', activeSubnets) > scoreHostIpForRoster('192.168.56.1', activeSubnets));
  assert.ok(scoreHostIpForRoster('192.168.56.1', activeSubnets) > scoreHostIpForRoster('127.0.0.1', activeSubnets));

  const roster = new Map<string, ServerFleetHost>();
  const sharedHwid = 'PC30-SAME-PC01';
  const makeHost = (ip: string, seatNo: string, hostname: string, group = 'Default'): ServerFleetHost => ({
    ip,
    port: 9988,
    seatNo,
    hostname,
    mac: '18:C0:4D:7F:68:08',
    group,
    row: 1,
    col: 1,
    hwid: sharedHwid,
    status: 'online',
    rulesCount: 0,
    lastSeenUtc: 1796100100,
  });
  roster.set('127.0.0.1', makeHost('127.0.0.1', 'PC-1', '\uFFFDx\uFFFD-123'));
  roster.set('172.27.144.1', makeHost('172.27.144.1', 'PC-2', '\uFFFDx\uFFFD-123'));
  roster.set('192.168.219.105', makeHost('192.168.219.105', 'PC-3', '한글PC-123', 'Office'));
  roster.set('172.28.32.1', makeHost('172.28.32.1', 'PC-4', '\uFFFDx\uFFFD-123'));
  roster.set('192.168.56.1', makeHost('192.168.56.1', 'PC-5', '\uFFFDx\uFFFD-123'));

  const rulesByIp = new Map<string, RemoteScheduleRule[]>([
    ['127.0.0.1', [{ id: 'r1', ruleName: 'Off', cmd: 'shutdown', scheduleTime: '18:00', daysCsv: '1,2,3,4,5', enabled: true, forceClose: true }]],
  ]);
  const activeSessions = new Map<string, ActiveTcpSession>();
  const queue: PendingCommandEntry[] = [
    {
      queueId: 'q-dup-1',
      targetIp: '172.27.144.1',
      targetPort: 9988,
      targetHwid: sharedHwid,
      kind: 'power',
      cmd: 'alarm',
      summaryLabel: 'Alarm',
      payloadObj: { type: 'command', cmd: 'alarm' },
      createdUtc: 100,
      expiresUtc: 1900,
      attempts: 0,
      status: 'queued',
    },
  ];

  // Loopback beacon claiming active payload IP resolves to 192.168.219.105
  assert.equal(
    resolveEffectiveIncomingIp(roster, '127.0.0.1', '192.168.219.105', sharedHwid, activeSubnets),
    '192.168.219.105'
  );

  // Deduplicating collapses all 4 redundant rows into the single active physical LAN IP row while migrating queue & rules
  const removed = deduplicateRosterByHwid(roster, rulesByIp, queue, activeSessions, activeSubnets);
  assert.equal(removed, 4);
  assert.equal(roster.size, 1);
  assert.equal(roster.has('192.168.219.105'), true);
  assert.equal(roster.get('192.168.219.105')?.hostname, '한글PC-123');
  assert.equal(roster.get('192.168.219.105')?.group, 'Office');
  assert.equal(rulesByIp.get('192.168.219.105')?.length, 1);
  assert.equal(queue[0].targetIp, '192.168.219.105');
  assert.equal(absorbDuplicateHwidEntries(roster, rulesByIp, queue, activeSessions, '192.168.219.105', sharedHwid), 0);

  // 5. Windows route print 0.0.0.0 parser extracts default gateway interface IPs cleanly across locales
  const winRouteOut = [
    '===========================================================================',
    '활성 경로:',
    '네트워크 대상    네트워크 마스크   게이트웨이      인터페이스       메트릭',
    '          0.0.0.0          0.0.0.0    192.168.219.1  192.168.219.105     25',
    '          0.0.0.0          0.0.0.0          0.0.0.0  172.27.144.1        99',
    '    192.168.219.0    255.255.255.0         연결됨    192.168.219.105    281',
    '===========================================================================',
  ].join('\r\n');
  const winGwIps = parseWindowsRoutePrintGatewayIps(winRouteOut);
  assert.equal(winGwIps.size, 1);
  assert.equal(winGwIps.has('192.168.219.105'), true);

  // 6. Secondary physical NIC without gateway (isolated lab LAN) stays in broadcast list while virtual NICs remain excluded
  const dualPhysical: AdapterCandidate[] = [
    ...candidates,
    { name: 'Ethernet 2', ip: '192.168.50.10', netmask: '255.255.255.0', broadcastIp: '192.168.50.255', mac: 'AA:BB:CC:DD:EE:02', hasGateway: false, isVirtual: false },
  ];
  const dualBcasts = selectActiveSubnetBroadcasts(dualPhysical);
  assert.ok(dualBcasts.some(b => b.broadcastIp === '192.168.219.255'));
  assert.ok(dualBcasts.some(b => b.broadcastIp === '192.168.50.255'));
  assert.ok(!dualBcasts.some(b => b.broadcastIp === '172.27.159.255'));
  assert.ok(!dualBcasts.some(b => b.broadcastIp === '192.168.56.255'));
  assert.equal(selectPreferredInterface(dualPhysical, '한글PC-123').ip, '192.168.219.105');
});

// ============================================================================
// TS-49: AES-256-GCM v3.1, Ed25519 PCR4 Licensing, Holidays & Energy Report
// ============================================================================

test('TS-49-01: AES-256-GCM v3.1 envelope round-trips, rejects tamper, and enforces clock skew', () => {
  const secret = 'test-site-secret-for-gcm-v31-envelope';
  const payload = JSON.stringify({ type: 'announce', message: '수업 종료 5분 전입니다', duration_sec: 30 });
  const now = 1796100000;

  const env = buildEnvelopeV31Gcm(payload, secret, 'PC30-AAAA-BBBB-CCCC', '192.168.0.10', now);
  assert.equal(env.proto_ver, '3.1');
  assert.equal(env.alg, 'aes-256-gcm');

  const ok = verifyAndUnsealEnvelopeV31Gcm(env, secret, { overrideNowUtc: now + 10 });
  assert.equal(ok.ok, true);
  assert.equal(ok.plaintextJson, payload);

  // Tampering AAD metadata must fail authentication
  const aadTampered = { ...env, target_ip: '192.168.0.11' };
  assert.equal(verifyAndUnsealEnvelopeV31Gcm(aadTampered, secret, { overrideNowUtc: now }).ok, false);

  // Wrong secret must fail
  assert.equal(verifyAndUnsealEnvelopeV31Gcm(env, 'wrong-secret', { overrideNowUtc: now }).ok, false);

  // Timestamp outside +/-300s skew window must fail
  assert.equal(verifyAndUnsealEnvelopeV31Gcm(env, secret, { overrideNowUtc: now + 400 }).ok, false);
});

test('TS-49-02: Ed25519 PCR4 license verification validates signature, HWID, expiry, and missing key', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const hwid = 'PC30-1234-5678-9ABC';
  const hwidCompact = 'PC30123456789ABC';

  const signKey = (canonical: string) => {
    const sig = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey).toString('base64url');
    return `${canonical}-${sig}`;
  };

  const validKey = signKey(`PCR4-PRO-50-20271231-${hwidCompact}`);
  const now = new Date('2026-12-31T00:00:00Z');
  const ok = validateCommercialLicenseKeyServer(validKey, hwid, 'ignored-legacy-secret', now, pubPem);
  assert.equal(ok.valid, true);
  assert.equal(ok.tier, 'PRO');
  assert.equal(ok.maxSeats, 50);
  assert.equal(ok.scheme, 'PCR4-ED25519');
  assert.equal(ok.expiresAt, '2027-12-31');

  // HWID mismatch
  const hwidMismatch = validateEd25519LicenseKeyServer(validKey, 'PC30-FFFF-EEEE-DDDD', pubPem, now);
  assert.equal(hwidMismatch.valid, false);

  // Expired
  const expired = validateEd25519LicenseKeyServer(validKey, hwid, pubPem, new Date('2028-01-01T00:00:00Z'));
  assert.equal(expired.valid, false);

  // Tampered payload with original signature
  const tampered = validKey.replace('PRO-50', 'ENT-0');
  assert.equal(validateEd25519LicenseKeyServer(tampered, hwid, pubPem, now).valid, false);

  // Missing public key
  const noKey = validateEd25519LicenseKeyServer(validKey, hwid, '', now);
  assert.equal(noKey.valid, false);
});

test('TS-49-03: Schedule holiday/exam-week exceptions evaluate skip and only windows accurately', () => {
  assert.equal(isValidIsoDate('2026-12-31'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('not-a-date'), false);

  const normalized = normalizeScheduleExceptions([
    { id: 'e1', label: 'Winter Break', startDate: '2026-12-24', endDate: '2026-12-26', mode: 'skip' },
    { id: 'e2', label: 'Exam Only', startDate: '2026-12-10', endDate: '2026-12-15', mode: 'only' },
    { id: 'bad', startDate: '2026-13-01', mode: 'skip' },
    { id: 'clamp', startDate: '2026-12-20', endDate: '2026-12-18', mode: 'skip' },
  ]);
  assert.equal(normalized.length, 3);
  assert.equal(normalized.find(e => e.id === 'clamp')?.endDate, '2026-12-20');

  assert.equal(evaluateDateException('2026-12-25', normalized).allowed, false);
  assert.equal(evaluateDateException('2026-12-25', normalized).reason, 'skip_holiday');
  assert.equal(evaluateDateException('2026-12-12', normalized).allowed, true);
  assert.equal(evaluateDateException('2026-12-19', normalized).allowed, false);
  assert.equal(evaluateDateException('2026-12-19', normalized).reason, 'outside_only_window');
});

test('TS-49-04: Energy savings calculator computes kWh, KRW, CO2, and CSV output', () => {
  const res = estimateEnergySavings({
    hostCount: 10,
    avgActiveWatts: 100,
    avgStandbyWatts: 0,
    savedHoursPerDay: 10,
    operatingDaysPerMonth: 20,
    electricityRateKrwPerKwh: 150,
  });
  assert.equal(res.dailySavedKwh, 10);
  assert.equal(res.monthlySavedKwh, 200);
  assert.equal(res.yearlySavedKwh, 2400);
  assert.equal(res.monthlySavedKrw, 30000);
  assert.equal(res.yearlySavedKrw, 360000);
  assert.ok(res.yearlyCo2Kg > 1000);

  const csv = buildEnergyReportCsv(res);
  assert.ok(csv.startsWith('\uFEFFmetric,value,unit'));
  assert.ok(csv.includes('yearly_saved_energy,2400,kWh'));
  assert.ok(csv.includes('yearly_saved_cost,360000,KRW'));
});

test('TS-50-01: 11-item audit fix parity (operatorSession, 0-host energy, announce/retry, WebView2 notices, C++ PCR4/Notice)', () => {
  // 1. In-memory operator token store
  clearOperatorBearerToken();
  assert.equal(getOperatorBearerToken(), null);
  assert.deepEqual(getOperatorAuthHeaders({ 'Content-Type': 'application/json' }), {
    'Content-Type': 'application/json',
  });
  setOperatorBearerToken('  tok-123  ');
  assert.equal(getOperatorBearerToken(), 'tok-123');
  assert.deepEqual(getOperatorAuthHeaders({ 'Content-Type': 'application/json' }), {
    'Content-Type': 'application/json',
    Authorization: 'Bearer tok-123',
  });
  clearOperatorBearerToken();
  assert.equal(getOperatorBearerToken(), null);

  // 2. Energy report accurately computes 0 savings when 0 hosts are registered
  const zeroReport = estimateEnergySavings({
    hostCount: 0,
    avgActiveWatts: 100,
    avgStandbyWatts: 3,
    savedHoursPerDay: 8,
    operatingDaysPerMonth: 22,
    electricityRateKrwPerKwh: 150,
  });
  assert.equal(zeroReport.assumptions.hostCount, 0);
  assert.equal(zeroReport.monthlySavedKwh, 0);
  assert.equal(zeroReport.yearlySavedKrw, 0);

  // 3. Static parity checks for C++20 announce, Notice modal, and PCR4 message
  const netSchedCpp = fs.readFileSync(path.join(process.cwd(), 'cpp/apps/network_scheduler_main.cpp'), 'utf8');
  assert.match(netSchedCpp, /else if \(kind == "announce"\) wire_type = "announce";/);
  assert.match(netSchedCpp, /duration_sec/);

  const wv2HostCpp = fs.readFileSync(path.join(process.cwd(), 'cpp/src/win32_webview2_host.cpp'), 'utf8');
  assert.match(wv2HostCpp, /Notice from Network Control Tower/);
  assert.match(wv2HostCpp, /PowerController v3\.0 — Notice/);

  const licCpp = fs.readFileSync(path.join(process.cwd(), 'cpp/src/license_engine.cpp'), 'utf8');
  assert.match(licCpp, /clean\.rfind\("PCR4-", 0\) == 0/);
  assert.match(licCpp, /standalone C\+\+20 supports PCR3 keys only/);

  // 4. WebView2 announce/retry/session-sync & Express-only drawer notices
  const fleetHook = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useLabNetworkFleet.ts'), 'utf8');
  assert.match(fleetHook, /setOperatorBearerToken\(authBearerToken\)/);
  assert.match(fleetHook, /duration_sec: opts\.durationSec \?\? 30/);
  assert.match(fleetHook, /message: opts\.message,\s*durationSec: opts\.durationSec,/);

  for (const rel of [
    'src/hooks/useCommercialSecurity.ts',
    'src/hooks/useDesktopHostPrefs.ts',
    'src/components/DesktopSettingsModal.tsx',
    'src/components/DesktopNetworkSchedulerWindow.tsx',
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.match(src, /getOperatorAuthHeaders\(/, `Expected getOperatorAuthHeaders in ${rel}`);
  }

  const auditDrawer = fs.readFileSync(path.join(process.cwd(), 'src/components/fleet/FleetAuditLogDrawer.tsx'), 'utf8');
  assert.match(auditDrawer, /isCppWebView2Runtime\(\)/);
  assert.match(auditDrawer, /onOpenAuth/);

  const authDrawer = fs.readFileSync(path.join(process.cwd(), 'src/components/fleet/FleetOperatorAuthDrawer.tsx'), 'utf8');
  assert.match(authDrawer, /isCppWebView2Runtime\(\)/);

  const energyDrawer = fs.readFileSync(path.join(process.cwd(), 'src/components/fleet/FleetEnergyReportDrawer.tsx'), 'utf8');
  assert.doesNotMatch(energyDrawer, /Math\.max\(hostCount,\s*1\)/);
  assert.match(energyDrawer, /avgStandbyWatts/);

  const desktopRules = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopRulesAndEco.ts'), 'utf8');
  assert.match(desktopRules, /evaluateDateException\(/);
  assert.match(desktopRules, /SCHEDULE_EXCEPTIONS_EVENT/);
});

test('TS-51-01: 6-item batch fix parity (operatorSession user persistence, master-key bootstrap, RBAC receiver revert, Desktop exceptions UI, Web restore C++ sync, C++ tray Smart Guard)', async () => {
  // 1. In-memory operator session preserves token + user and clears cleanly
  clearOperatorBearerToken();
  assert.equal(getOperatorUser(), null);
  setOperatorSession('  tok-abc  ', { username: 'admin1', role: 'admin' });
  assert.equal(getOperatorBearerToken(), 'tok-abc');
  assert.deepEqual(getOperatorUser(), { username: 'admin1', role: 'admin' });
  clearOperatorBearerToken();
  assert.equal(getOperatorBearerToken(), null);
  assert.equal(getOperatorUser(), null);

  // 2. createOperatorAuthManager enforces masterKeyVerified when master key is configured
  const tmpDir = fs.mkdtempSync(path.join(process.cwd(), '.tmp-auth-master-'));
  try {
    const authMgr = createOperatorAuthManager(
      tmpDir,
      path.join(tmpDir, 'operator_users.json'),
      () => true
    );
    const rejected = authMgr.setupInitialAdmin('admin1', 'StrongPassword!123');
    assert.equal(rejected.ok, false);
    if (!rejected.ok) {
      assert.equal(rejected.status, 403);
    }

    const accepted = authMgr.setupInitialAdmin('admin1', 'StrongPassword!123', { masterKeyVerified: true });
    assert.equal(accepted.ok, true);
    if (accepted.ok) {
      assert.ok(accepted.session.token.length > 10);
      assert.equal(accepted.user.role, 'admin');
    }

    const repeat = authMgr.setupInitialAdmin('admin2', 'StrongPassword!123', { masterKeyVerified: true });
    assert.equal(repeat.ok, false);
    if (!repeat.ok) {
      assert.equal(repeat.status, 409);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 3. RBAC 401/403 revert & toast parity across security & draft hooks
  const secHook = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useCommercialSecurity.ts'), 'utf8');
  assert.match(secHook, /setNetworkReceiveEnabled\(!enabled\)/);
  assert.match(secHook, /triggerNotification\([^)]*'error'\)/);

  const prefsHook = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useDesktopHostPrefs.ts'), 'utf8');
  assert.match(prefsHook, /setInternalNetworkReceive\(!enabled\)/);
  assert.match(prefsHook, /showInAppToast\(/);

  const draftHook = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useWebSettingsDraft.ts'), 'utf8');
  assert.match(draftHook, /if\s*\(receiveOk === false\)\s*\{\s*return;\s*\}/);

  // 4. Desktop Scheduler UI includes ScheduleExceptionsCard & syncs exceptions
  const desktopTabs = fs.readFileSync(path.join(process.cwd(), 'src/components/DesktopSchedulerHistoryTabs.tsx'), 'utf8');
  assert.match(desktopTabs, /ScheduleExceptionsCard/);

  const webSync = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useWebRuntimeSync.ts'), 'utf8');
  assert.match(webSync, /save_rules/);
  assert.match(webSync, /save_agent_prefs/);
  assert.match(webSync, /save_schedule_exceptions/);
  assert.match(webSync, /save_pre_shutdown_guards/);

  const guardHook = fs.readFileSync(path.join(process.cwd(), 'src/hooks/usePreShutdownGuards.ts'), 'utf8');
  assert.match(guardHook, /get_pre_shutdown_guards/);
  assert.match(guardHook, /save_pre_shutdown_guards/);
  assert.match(guardHook, /BACKUP_RESTORED_EVENT/);

  // 5. C++ host implements holiday exceptions & tray-mode Smart Guard RPCs and evaluators
  const pcMainCpp = fs.readFileSync(path.join(process.cwd(), 'cpp/apps/power_controller_main.cpp'), 'utf8');
  assert.match(pcMainCpp, /get_schedule_exceptions/);
  assert.match(pcMainCpp, /save_schedule_exceptions/);
  assert.match(pcMainCpp, /get_pre_shutdown_guards/);
  assert.match(pcMainCpp, /save_pre_shutdown_guards/);
  assert.match(pcMainCpp, /evaluateScheduleDateException/);
  assert.match(pcMainCpp, /evaluateGuardTelemetryCpp/);
});

test('TS-53-01: persistent web scheduler, visible-window Smart Guard + guard_defers_used sync, web alarm clock settings & DesktopSettingsModal cancel revert', () => {
  const root = process.cwd();

  // 1. Web background schedule runner evaluates once/daily/weekly/interval, sorts non-destructive first, and disables once rules
  const now = new Date(2026, 11, 28, 22, 15, 10); // Mon Dec 28 2026 22:15:10
  const lastFired: Record<string, string> = {};
  const rules = [
    {
      id: 'r-shutdown',
      label: 'Daily Shutdown',
      type: 'daily' as const,
      mode: 'shutdown' as const,
      time: '22:15',
      forceCloseApps: true,
      warningNotification: true,
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'r-alarm-once',
      label: 'One-Time Alarm',
      type: 'once' as const,
      mode: 'alarm' as const,
      date: '2026-12-28',
      time: '22:15',
      forceCloseApps: false,
      warningNotification: true,
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'r-weekly-blocked',
      label: 'Holiday Skipped',
      type: 'weekly' as const,
      mode: 'sleep' as const,
      time: '22:15',
      days: [1],
      forceCloseApps: false,
      warningNotification: true,
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ];
  const exceptions = [
    { id: 'exc1', startDate: '2026-12-28', endDate: '2026-12-28', mode: 'skip' as const, label: 'Day Off' },
  ];
  const res = evaluateAndAdvanceWebSchedules(rules, exceptions, now, lastFired, 'en');
  assert.equal(res.listChanged, true);
  // Once rule ignores skip exception; daily & weekly recurring rules are skipped by holiday exception
  assert.equal(res.triggeredRules.length, 1);
  assert.equal(res.triggeredRules[0].id, 'r-alarm-once');
  assert.equal(res.updatedRules.find((r) => r.id === 'r-alarm-once')?.isActive, false);

  // Non-destructive ordering when multiple rules fire without holiday block
  const res2 = evaluateAndAdvanceWebSchedules(rules, [], now, {}, 'ko');
  assert.equal(res2.triggeredRules.length, 3);
  assert.equal(res2.triggeredRules[0].mode, 'alarm');

  // App.tsx mounts persistent web runner & WebExplorerWindow delegates internal runner
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /useWebScheduleRunner\(/);
  assert.match(appSrc, /disableInternalScheduleRunner=\{!isDesktopShellActive\}/);

  // 2. C++ host evaluates Smart Guard on scheduled rules even when visible, and syncs guard_defers_used bidirectionally
  const cppMain = fs.readFileSync(path.join(root, 'cpp/apps/power_controller_main.cpp'), 'utf8');
  assert.match(cppMain, /\\"guard_defers_used\\":\s*"\s*<<\s*state\.guard_defers_used/);
  assert.match(cppMain, /if\s*\(guard_cfg_snap\.enabled\)\s*\{\s*for\s*\(const auto&\s*r\s*:\s*to_trigger\)/);
  assert.doesNotMatch(cppMain, /if\s*\(host_owns_countdown\s*&&\s*isGuardApplicableMode\(r\.cmd\)/);
  assert.match(cppMain, /jsonExtractInt64\(rpc_json,\s*"guard_defers_used"\)/);
  assert.match(cppMain, /\\"defer_source\\":\\"rule\\"/);

  const hostSyncSrc = fs.readFileSync(path.join(root, 'src/hooks/useDesktopHostSync.ts'), 'utf8');
  assert.match(hostSyncSrc, /guard_defers_used/);
  assert.match(hostSyncSrc, /onApplyHostDeferralNotice/);
  assert.match(hostSyncSrc, /onSyncGuardDefersUsed/);

  // 3. Web Settings includes AlarmClockOptionsCard and deep-checks alarmClockSettings dirtiness
  const webSysSrc = fs.readFileSync(path.join(root, 'src/components/settings/WebSettingsSystemSections.tsx'), 'utf8');
  assert.match(webSysSrc, /AlarmClockOptionsCard/);
  const baseDraft: DraftSettingsState = {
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
    alarmClockSettings: { ...DEFAULT_ALARM_CLOCK_SETTINGS },
  };
  assert.equal(
    isWebSettingsDirty({ ...baseDraft, alarmClockSettings: { ...DEFAULT_ALARM_CLOCK_SETTINGS } }, baseDraft),
    false
  );
  assert.equal(
    isWebSettingsDirty(
      { ...baseDraft, alarmClockSettings: { ...DEFAULT_ALARM_CLOCK_SETTINGS, enabled: true } },
      { ...baseDraft, alarmClockSettings: { ...DEFAULT_ALARM_CLOCK_SETTINGS, enabled: false } }
    ),
    true
  );

  // 4. DesktopSettingsModal stages draft edits and only commits changes on Apply & Save
  const desktopSettingsSrc = fs.readFileSync(path.join(root, 'src/components/DesktopSettingsModal.tsx'), 'utf8');
  assert.match(desktopSettingsSrc, /baselineRef/);
  assert.match(desktopSettingsSrc, /patchDraft\(/);
  assert.match(desktopSettingsSrc, /handleApplyAndSave/);
  assert.match(desktopSettingsSrc, /handleCancel/);
});




