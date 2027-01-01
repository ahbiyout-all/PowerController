import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BACKUP_APP_ID,
  BACKUP_RESTORED_EVENT,
  BACKUP_SCHEMA_VERSION,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_ITEMS,
  STORAGE_KEYS,
  applyBackupSnapshot,
  buildBackupFilename,
  countBackupPreferences,
  createBackupSnapshot,
  downloadBackupFile,
  mergeBackupObjectLists,
  parseAndValidateBackup,
  resolveBackupMergeStats,
  serializeBackupSnapshot,
  summarizeBackupSnapshot,
  type BackupPreferences,
  type PowerControllerBackupV1,
} from '../src/utils/backupHelpers';
import { SCHEDULE_EXCEPTIONS_STORAGE_KEY } from '../src/utils/schedulerHolidays';
import {
  VALID_FONTS,
  VALID_LANGS,
  VALID_SOUND_THEMES,
  VALID_THEMES,
  WIDGET_DESIGN_MAP,
  clampInt,
  resolveStorage,
  resolveWriteStorage,
  safeReadJsonArray,
  sanitizeObjectList,
  sanitizePlainValue,
} from '../src/utils/backup/backupSchema';
import { ALARM_CLOCK_STORAGE_KEY, DEFAULT_ALARM_CLOCK_SETTINGS } from '../src/utils/alarmClockHelpers';
import { LANG_STORAGE_KEY } from '../src/utils/i18n';
import { AUTO_CHECK_UPDATES_KEY } from '../src/utils/updateHelpers';
import {
  CUSTOM_QUICK_PRESETS_EVENT,
  CUSTOM_QUICK_PRESETS_STORAGE_KEY,
} from '../src/utils/quickPresets';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}

function makeFullPreferences(): BackupPreferences {
  return {
    theme: 'beige',
    lang: 'en',
    soundTheme: 'classic',
    soundVolume: 0,
    hourlyChime: false,
    soundFeedbackEnabled: true,
    powerSavingMode: false,
    idleLockEnabled: true,
    idleLockMinutes: 15,
    autoCheckOnStartup: false,
    alarmClock: { ...DEFAULT_ALARM_CLOCK_SETTINGS, enabled: true, opacity: 80 },
    widgetDesign: 'minimal_bar',
    widgetWidth: 340,
    clockFontSize: 14,
    timerFontSize: 28,
    widgetOpacity: 85,
    mainOpacity: 95,
    showCurrentTimeCompact: false,
    selectedFont: 'font-mono',
    graceSeconds: 0,
    forceCloseEnabled: false,
  };
}

function makeSnapshot(overrides: Partial<PowerControllerBackupV1> = {}): PowerControllerBackupV1 {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appId: BACKUP_APP_ID,
    appVersion: '3.0.1',
    exportedAt: '2026-12-22T02:35:00.000Z',
    preferences: {},
    schedules: [],
    desktopSchedules: [],
    favorites: [],
    ...overrides,
  };
}

test('BK-01: backupSchema constants, clamping, storage resolvers, and preference counting', () => {
  assert.equal(BACKUP_SCHEMA_VERSION, 1);
  assert.equal(BACKUP_APP_ID, 'PowerController');
  assert.equal(MAX_BACKUP_BYTES, 2 * 1024 * 1024);
  assert.equal(MAX_BACKUP_ITEMS, 500);
  assert.deepEqual(VALID_THEMES, ['dark', 'gray', 'white', 'beige']);
  assert.deepEqual(VALID_LANGS, ['ko', 'en']);
  assert.deepEqual(VALID_SOUND_THEMES, ['classic', 'urgent']);
  assert.ok(VALID_FONTS.includes('font-malgun'));
  assert.equal(WIDGET_DESIGN_MAP.cyber, 'standard');
  assert.equal(WIDGET_DESIGN_MAP.slim, 'minimal_bar');
  assert.equal(WIDGET_DESIGN_MAP.retro, 'standard');
  assert.equal(WIDGET_DESIGN_MAP.minimal, 'standard');

  assert.equal(clampInt(-5.2, 0, 100), 0);
  assert.equal(clampInt(104.8, 0, 100), 100);
  assert.equal(clampInt(42.6, 0, 100), 43);
  assert.equal(clampInt(42.4, 0, 100), 42);

  assert.equal(resolveStorage(null), null);
  assert.equal(resolveWriteStorage(null), null);
  const mem = createMemoryStorage();
  assert.equal(resolveStorage(mem), mem);
  assert.equal(resolveWriteStorage(mem), mem);
  assert.equal(resolveStorage(undefined), null);
  assert.equal(resolveWriteStorage(undefined), null);

  assert.equal(countBackupPreferences({}), 0);
  assert.equal(countBackupPreferences(), 0);
  assert.equal(
    countBackupPreferences({
      soundVolume: 0,
      graceSeconds: 0,
      hourlyChime: false,
      forceCloseEnabled: false,
    }),
    4,
    'Falsy valid preference values must still be counted'
  );
  assert.equal(countBackupPreferences(makeFullPreferences()), 21);

  const emptySummary = summarizeBackupSnapshot(makeSnapshot());
  assert.equal(emptySummary.preferenceCount, 0);
  assert.equal(emptySummary.alarmClockEnabled, undefined);
  assert.equal(emptySummary.theme, undefined);

  const fullSummary = summarizeBackupSnapshot(
    makeSnapshot({
      preferences: makeFullPreferences(),
      schedules: [{ id: 'w1' }],
      desktopSchedules: [{ id: 'd1' }, { id: 'd2' }],
      favorites: [{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }],
    })
  );
  assert.equal(fullSummary.preferenceCount, 21);
  assert.equal(fullSummary.webRulesCount, 1);
  assert.equal(fullSummary.desktopRulesCount, 2);
  assert.equal(fullSummary.favoritesCount, 3);
  assert.equal(fullSummary.alarmClockEnabled, true);
  assert.equal(fullSummary.widgetDesign, 'minimal_bar');
  assert.equal(fullSummary.graceSeconds, 0);
  assert.equal(fullSummary.forceCloseEnabled, false);
});

test('BK-02: sanitizePlainValue, sanitizeObjectList, and safeReadJsonArray guard depth, size, and prototype keys', () => {
  assert.equal(sanitizePlainValue(null), null);
  assert.equal(sanitizePlainValue('ok'), 'ok');
  assert.equal(sanitizePlainValue(true), true);
  assert.equal(sanitizePlainValue(42), 42);
  assert.equal(sanitizePlainValue(NaN), null);
  assert.equal(sanitizePlainValue(Infinity), null);
  assert.equal(sanitizePlainValue(-Infinity), null);
  assert.equal(sanitizePlainValue(() => 'nope'), null);
  assert.equal(sanitizePlainValue(Symbol('s')), null);

  // Depth limit (>5 returns null)
  const deep = { a: { b: { c: { d: { e: { f: { g: 'too-deep' } } } } } } };
  const cleanedDeep = sanitizePlainValue(deep) as any;
  assert.equal(cleanedDeep.a.b.c.d.e.f, null);

  // Array truncation at 100
  const bigArr = Array.from({ length: 130 }, (_, i) => i);
  assert.equal((sanitizePlainValue(bigArr) as number[]).length, 100);

  // Prototype pollution keys stripped recursively while undefined properties omitted
  const dirtyObj = JSON.parse('{"safe":1,"__proto__":{"polluted":true},"nested":{"constructor":"x","prototype":"y","ok":"yes"}}');
  dirtyObj.undef = undefined;
  const cleanedObj = sanitizePlainValue(dirtyObj) as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(cleanedObj, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleanedObj, 'undef'), false);
  assert.deepEqual(cleanedObj.nested, { ok: 'yes' });

  // sanitizeObjectList skips non-objects and caps at MAX_BACKUP_ITEMS
  assert.deepEqual(sanitizeObjectList('not-an-array'), []);
  assert.deepEqual(sanitizeObjectList(null), []);
  const oversizedList = [
    null,
    'str',
    123,
    ['nested-arr'],
    ...Array.from({ length: MAX_BACKUP_ITEMS + 25 }, (_, i) => ({ id: `r-${i}` })),
  ];
  const sanitizedList = sanitizeObjectList(oversizedList);
  assert.equal(sanitizedList.length, MAX_BACKUP_ITEMS);
  assert.deepEqual(sanitizedList[0], { id: 'r-0' });

  // safeReadJsonArray edge cases
  assert.deepEqual(safeReadJsonArray(null, 'k'), []);
  const store = createMemoryStorage({
    badJson: '{broken',
    nonArray: '{"a":1}',
    valid: JSON.stringify([{ id: '1' }, null, ['arr'], JSON.parse('{"id":"2","__proto__":{"x":1}}')]),
  });
  assert.deepEqual(safeReadJsonArray(store, 'missing'), []);
  assert.deepEqual(safeReadJsonArray(store, 'badJson'), []);
  assert.deepEqual(safeReadJsonArray(store, 'nonArray'), []);
  assert.deepEqual(safeReadJsonArray(store, 'valid'), [{ id: '1' }, { id: '2' }]);
});

test('BK-03: mergeBackupObjectLists handles deduplication, whitespace IDs, in-place updates, and MAX_BACKUP_ITEMS cap', () => {
  const existing = [
    { id: 'a', name: 'A1' },
    { id: 'a', name: 'A-dup-existing' },
    { id: '   ', label: 'blank-id' },
    { label: 'no-id-1' },
    { label: 'no-id-1' },
  ];
  const incoming = [
    { id: 'a', name: 'A2-updated' },
    { id: 'b', name: 'B-new' },
    { id: '   ', label: 'blank-id' },
    { label: 'no-id-1' },
    { label: 'no-id-2' },
  ];

  const res = mergeBackupObjectLists(existing, incoming);
  assert.equal(res.updated, 1);
  assert.equal(res.added, 2);
  assert.equal(res.total, 5);
  assert.deepEqual(res.merged, [
    { id: 'a', name: 'A2-updated' },
    { id: '   ', label: 'blank-id' },
    { label: 'no-id-1' },
    { id: 'b', name: 'B-new' },
    { label: 'no-id-2' },
  ]);

  // At MAX_BACKUP_ITEMS cap: updating an existing ID still works, adding new ID or no-id item is blocked
  const fullExisting = Array.from({ length: MAX_BACKUP_ITEMS + 10 }, (_, i) => ({ id: `id-${i}`, v: 1 }));
  const capRes = mergeBackupObjectLists(fullExisting, [
    { id: 'id-0', v: 2 },
    { id: 'id-new', v: 9 },
    { label: 'overflow-no-id' },
  ]);
  assert.equal(capRes.total, MAX_BACKUP_ITEMS);
  assert.equal(capRes.updated, 1);
  assert.equal(capRes.added, 0);
  assert.deepEqual(capRes.merged[0], { id: 'id-0', v: 2 });

  // resolveBackupMergeStats computes independent stats without mutating inputs
  const cur = makeSnapshot({
    schedules: [{ id: 'w1', t: '08:00' }],
    desktopSchedules: [{ id: 'd1', t: '18:00' }],
    favorites: [{ id: 'f1' }, { id: 'f2' }],
  });
  const inc = makeSnapshot({
    schedules: [{ id: 'w1', t: '09:00' }, { id: 'w2', t: '10:00' }],
    desktopSchedules: [{ id: 'd2', t: '20:00' }],
    favorites: [{ id: 'f2', renamed: true }],
  });
  const stats = resolveBackupMergeStats(cur, inc);
  assert.deepEqual(stats, {
    web: { total: 2, added: 1, updated: 1 },
    desktop: { total: 2, added: 1, updated: 0 },
    favorites: { total: 2, added: 0, updated: 1 },
  });
  assert.equal(cur.schedules[0].t, '08:00', 'Must not mutate input snapshot');
});

test('BK-04: buildBackupFilename, serializeBackupSnapshot, and downloadBackupFile handle padding and browser/node runtimes', () => {
  const fixedDate = new Date(2026, 0, 5, 4, 7, 9); // 2026-01-05 04:07:09 local
  assert.equal(buildBackupFilename('3.0.1', fixedDate), 'powercontroller-backup-v3.0.1-20260105.json');
  assert.equal(
    buildBackupFilename('3.0.1', fixedDate, { includeTime: true }),
    'powercontroller-backup-v3.0.1-20260105-040709.json'
  );

  const snap = makeSnapshot({ preferences: { theme: 'dark', soundVolume: 50 } });
  const serialized = serializeBackupSnapshot(snap);
  assert.ok(serialized.includes('\n  "schemaVersion": 1,'));
  assert.deepEqual(JSON.parse(serialized), snap);

  // Node runtime without document/URL returns filename cleanly
  assert.equal(downloadBackupFile(snap, fixedDate), 'powercontroller-backup-v3.0.1-20260105-040709.json');

  // Simulated browser DOM verifies link creation, click, cleanup, and revokeObjectURL
  const prevDoc = (globalThis as any).document;
  const prevUrl = (globalThis as any).URL;
  const prevSetTimeout = globalThis.setTimeout;
  const events: string[] = [];
  let createdDownload = '';
  let revokedUrl = '';
  const fakeLink = {
    href: '',
    download: '',
    click: () => events.push('click'),
  };
  (globalThis as any).document = {
    createElement: (tag: string) => {
      assert.equal(tag, 'a');
      return fakeLink;
    },
    body: {
      appendChild: (el: any) => {
        createdDownload = el.download;
        events.push('append');
      },
      removeChild: () => events.push('remove'),
    },
  };
  (globalThis as any).URL = {
    createObjectURL: () => 'blob:mock-backup-url',
    revokeObjectURL: (u: string) => {
      revokedUrl = u;
      events.push('revoke');
    },
  };
  globalThis.setTimeout = ((fn: () => void) => {
    fn();
    return 0 as any;
  }) as typeof globalThis.setTimeout;

  try {
    const outName = downloadBackupFile(snap, fixedDate);
    assert.equal(outName, 'powercontroller-backup-v3.0.1-20260105-040709.json');
    assert.equal(createdDownload, outName);
    assert.equal(fakeLink.href, 'blob:mock-backup-url');
    assert.equal(revokedUrl, 'blob:mock-backup-url');
    assert.deepEqual(events, ['append', 'click', 'remove', 'revoke']);
  } finally {
    globalThis.setTimeout = prevSetTimeout;
    if (prevDoc === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = prevDoc;
    if (prevUrl === undefined) delete (globalThis as any).URL;
    else (globalThis as any).URL = prevUrl;
  }
});

test('BK-05: createBackupSnapshot tolerates null storage, invalid prefs, malformed alarmClock JSON, and clamps bounds', () => {
  const now = new Date('2026-12-22T02:00:00.000Z');
  const nullSnap = createBackupSnapshot('3.0.1', null, now);
  assert.deepEqual(nullSnap, {
    schemaVersion: 1,
    appId: 'PowerController',
    appVersion: '3.0.1',
    exportedAt: '2026-12-22T02:00:00.000Z',
    preferences: {},
    schedules: [],
    desktopSchedules: [],
    favorites: [],
  });

  const store = createMemoryStorage({
    [STORAGE_KEYS.theme]: 'neon-invalid',
    [LANG_STORAGE_KEY]: 'fr',
    [STORAGE_KEYS.soundTheme]: 'dubstep',
    [STORAGE_KEYS.soundVolume]: '-50',
    [STORAGE_KEYS.hourlyChime]: 'maybe',
    [STORAGE_KEYS.soundFeedback]: 'false',
    [STORAGE_KEYS.powerSavingMode]: 'true',
    [STORAGE_KEYS.idleLockEnabled]: 'false',
    [STORAGE_KEYS.idleLockMinutes]: '9999',
    [AUTO_CHECK_UPDATES_KEY]: 'false',
    [STORAGE_KEYS.widgetDesign]: 'slim',
    [STORAGE_KEYS.widgetWidth]: '100',
    [STORAGE_KEYS.clockFontSize]: '99',
    [STORAGE_KEYS.timerFontSize]: '2',
    [STORAGE_KEYS.widgetOpacity]: '5',
    [STORAGE_KEYS.mainOpacity]: '150',
    [STORAGE_KEYS.showCurrentTimeCompact]: 'false',
    [STORAGE_KEYS.selectedFont]: 'font-comic-sans',
    [STORAGE_KEYS.graceSeconds]: '600',
    [STORAGE_KEYS.forceCloseEnabled]: 'true',
    [ALARM_CLOCK_STORAGE_KEY]: '{not-valid-json',
    [STORAGE_KEYS.webRules]: JSON.stringify([{ id: 'w1' }]),
    [STORAGE_KEYS.desktopRules]: JSON.stringify([{ id: 'd1' }]),
    [STORAGE_KEYS.favorites]: JSON.stringify([{ id: 'f1' }]),
  });

  const snap = createBackupSnapshot('3.0.1', store, now);
  assert.equal(snap.preferences.theme, undefined);
  assert.equal(snap.preferences.lang, undefined);
  assert.equal(snap.preferences.soundTheme, undefined);
  assert.equal(snap.preferences.hourlyChime, undefined);
  assert.equal(snap.preferences.selectedFont, undefined);
  assert.equal(snap.preferences.alarmClock, undefined);
  assert.equal(snap.preferences.soundVolume, 0);
  assert.equal(snap.preferences.soundFeedbackEnabled, false);
  assert.equal(snap.preferences.powerSavingMode, true);
  assert.equal(snap.preferences.idleLockEnabled, false);
  assert.equal(snap.preferences.idleLockMinutes, 1440);
  assert.equal(snap.preferences.autoCheckOnStartup, false);
  assert.equal(snap.preferences.widgetDesign, 'minimal_bar');
  assert.equal(snap.preferences.widgetWidth, 260);
  assert.equal(snap.preferences.clockFontSize, 28);
  assert.equal(snap.preferences.timerFontSize, 16);
  assert.equal(snap.preferences.widgetOpacity, 20);
  assert.equal(snap.preferences.mainOpacity, 100);
  assert.equal(snap.preferences.showCurrentTimeCompact, false);
  assert.equal(snap.preferences.graceSeconds, 300);
  assert.equal(snap.preferences.forceCloseEnabled, true);
  // Rules are still loaded even though alarmClock JSON threw during try block
  assert.deepEqual(snap.schedules, [{ id: 'w1' }]);
  assert.deepEqual(snap.desktopSchedules, [{ id: 'd1' }]);
  assert.deepEqual(snap.favorites, [{ id: 'f1' }]);
});

test('BK-06: parseAndValidateBackup covers every error code, truncation rule, falsy value, and legacy alias', () => {
  assert.deepEqual(parseAndValidateBackup(''), { ok: false, error: 'empty_payload' });
  assert.deepEqual(parseAndValidateBackup('   \n\t '), { ok: false, error: 'empty_payload' });
  assert.deepEqual(parseAndValidateBackup('x'.repeat(MAX_BACKUP_BYTES + 1)), { ok: false, error: 'file_too_large' });
  assert.deepEqual(parseAndValidateBackup('{bad'), { ok: false, error: 'invalid_json' });
  assert.deepEqual(parseAndValidateBackup('[]'), { ok: false, error: 'invalid_format' });
  assert.deepEqual(parseAndValidateBackup('null'), { ok: false, error: 'invalid_format' });
  assert.deepEqual(parseAndValidateBackup('"str"'), { ok: false, error: 'invalid_format' });
  assert.deepEqual(parseAndValidateBackup(JSON.stringify({ appId: 'OtherApp', schemaVersion: 1 })), {
    ok: false,
    error: 'unsupported_app',
  });
  assert.deepEqual(parseAndValidateBackup(JSON.stringify({ appId: BACKUP_APP_ID, schemaVersion: 99 })), {
    ok: false,
    error: 'unsupported_schema',
  });

  const parsed = parseAndValidateBackup(
    JSON.stringify({
      appId: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      appVersion: 'v'.repeat(60),
      exportedAt: '2'.repeat(90),
      preferences: {
        theme: 'white',
        lang: 'ko',
        soundTheme: 'bubble',
        soundVolume: 0,
        hourlyChime: false,
        soundFeedbackEnabled: false,
        powerSavingMode: false,
        idleLockEnabled: false,
        idleLockMinutes: 0,
        autoCheckOnStartup: false,
        alarmClock: ['not-an-object'],
        widgetDesign: 'retro',
        widgetWidth: 999,
        clockFontSize: 1,
        timerFontSize: 99,
        widgetOpacity: 1,
        mainOpacity: 200,
        showCurrentTimeCompact: false,
        selectedFont: 'font-consolas',
        graceSeconds: -10,
        forceCloseEnabled: false,
      },
      schedules: 'not-array',
      desktopSchedules: [{ id: 'd1', extra: { nested: true } }],
      favorites: [JSON.parse('{"id":"f1","__proto__":{"bad":1}}')],
    })
  );

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.appVersion.length, 32);
    assert.equal(parsed.data.exportedAt.length, 64);
    assert.equal(parsed.data.preferences.alarmClock, undefined);
    assert.equal(parsed.data.preferences.widgetDesign, 'standard');
    assert.equal(parsed.data.preferences.soundTheme, 'classic');
    assert.equal(parsed.data.preferences.soundVolume, 0);
    assert.equal(parsed.data.preferences.idleLockMinutes, 1);
    assert.equal(parsed.data.preferences.widgetWidth, 440);
    assert.equal(parsed.data.preferences.clockFontSize, 8);
    assert.equal(parsed.data.preferences.timerFontSize, 38);
    assert.equal(parsed.data.preferences.widgetOpacity, 20);
    assert.equal(parsed.data.preferences.mainOpacity, 100);
    assert.equal(parsed.data.preferences.graceSeconds, 0);
    assert.equal(parsed.data.preferences.forceCloseEnabled, false);
    assert.deepEqual(parsed.data.schedules, []);
    assert.deepEqual(parsed.data.desktopSchedules, [{ id: 'd1', extra: { nested: true } }]);
    assert.deepEqual(parsed.data.favorites, [{ id: 'f1' }]);
  }

  // Non-object preferences safely defaults to {}
  const nonObjPrefs = parseAndValidateBackup(
    JSON.stringify({ appId: BACKUP_APP_ID, schemaVersion: 1, preferences: ['bad'] })
  );
  assert.equal(nonObjPrefs.ok, true);
  if (nonObjPrefs.ok) {
    assert.deepEqual(nonObjPrefs.data.preferences, {});
  }
});

test('BK-07: applyBackupSnapshot handles null storage, quota errors, replace/merge modes, clamping, and window events', () => {
  const snap = makeSnapshot({
    preferences: {
      ...makeFullPreferences(),
      soundVolume: 150,
      graceSeconds: -5,
      selectedFont: 'invalid-font',
      widgetDesign: 'cyber' as any,
    },
    schedules: [{ id: 'w1', name: 'Updated' }, { id: 'w2', name: 'New' }],
    desktopSchedules: [{ id: 'd1', name: 'Desk' }],
    favorites: [{ id: 'f1', label: 'Fav' }],
  });

  // 1) Null storage
  const nullRes = applyBackupSnapshot(snap, null);
  assert.equal(nullRes.mode, 'replace');
  assert.equal(nullRes.appliedPreferences, 0);
  assert.equal(nullRes.webRulesCount, 2);

  // 2) Quota error during setItem is swallowed safely
  const throwingStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  const errRes = applyBackupSnapshot(snap, throwingStorage);
  assert.equal(errRes.appliedPreferences, 0);

  // 3) Replace mode writes all valid prefs (clamped) and replaces arrays
  const replaceStore = createMemoryStorage({
    [STORAGE_KEYS.webRules]: JSON.stringify([{ id: 'old-rule' }]),
  });
  const replaceRes = applyBackupSnapshot(snap, replaceStore, { mode: 'replace' });
  assert.equal(replaceRes.mode, 'replace');
  assert.equal(replaceRes.appliedPreferences, 20, 'invalid selectedFont must be skipped');
  assert.equal(replaceStore.getItem(STORAGE_KEYS.soundVolume), '100');
  assert.equal(replaceStore.getItem(STORAGE_KEYS.graceSeconds), '0');
  assert.equal(replaceStore.getItem(STORAGE_KEYS.widgetDesign), 'standard');
  assert.equal(replaceStore.getItem(STORAGE_KEYS.selectedFont), null);
  assert.deepEqual(JSON.parse(replaceStore.getItem(STORAGE_KEYS.webRules)!), snap.schedules);
  assert.equal(replaceRes.addedWebRules, 2);
  assert.equal(replaceRes.updatedWebRules, 0);

  // 4) Merge mode + window event dispatch delivers merged snapshot
  const mergeStore = createMemoryStorage({
    [STORAGE_KEYS.webRules]: JSON.stringify([{ id: 'w0', name: 'Keep' }, { id: 'w1', name: 'Old' }]),
  });
  const prevWin = (globalThis as any).window;
  const dispatched: { type: string; detail?: any }[] = [];
  (globalThis as any).window = {
    dispatchEvent: (ev: any) => {
      dispatched.push({ type: ev.type, detail: ev.detail });
      return true;
    },
  };
  try {
    const mergeRes = applyBackupSnapshot(snap, mergeStore, { mode: 'merge' });
    assert.equal(mergeRes.mode, 'merge');
    assert.equal(mergeRes.webRulesCount, 3);
    assert.equal(mergeRes.addedWebRules, 1);
    assert.equal(mergeRes.updatedWebRules, 1);
    assert.equal(dispatched.length, 2);
    assert.equal(dispatched[0].type, BACKUP_RESTORED_EVENT);
    assert.deepEqual(dispatched[0].detail.schedules, [
      { id: 'w0', name: 'Keep' },
      { id: 'w1', name: 'Updated' },
      { id: 'w2', name: 'New' },
    ]);
    assert.equal(dispatched[1].type, 'power:auto-update-prefs-changed');
  } finally {
    if (prevWin === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWin;
  }
});

test('BK-08: backup snapshot exports, clamps, and restores preShutdownGuards cleanly', () => {
  const store = createMemoryStorage({
    [STORAGE_KEYS.preShutdownGuards]: JSON.stringify({
      enabled: true,
      cpuGuardEnabled: true,
      cpuThresholdPct: 120,
      processGuardEnabled: true,
      protectedApps: ['ffmpeg', 'FFMPEG', 'obs64.exe'],
      autoDeferMinutes: 0,
      maxAutoDefers: 99,
    }),
  });

  const exported = createBackupSnapshot('3.2.0', store);
  assert.equal(countBackupPreferences(exported.preferences), 1);
  assert.deepEqual(exported.preferences.preShutdownGuards, {
    enabled: true,
    cpuGuardEnabled: true,
    cpuThresholdPct: 95,
    networkGuardEnabled: false,
    networkThresholdKBps: 500,
    diskGuardEnabled: false,
    diskThresholdKBps: 1024,
    processGuardEnabled: true,
    protectedApps: ['ffmpeg', 'obs64.exe'],
    autoDeferMinutes: 1,
    maxAutoDefers: 10,
  });

  const validated = parseAndValidateBackup(serializeBackupSnapshot(exported));
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.deepEqual(validated.data.preferences.preShutdownGuards, exported.preferences.preShutdownGuards);
    const dst = createMemoryStorage();
    const res = applyBackupSnapshot(validated.data, dst);
    assert.equal(res.appliedPreferences, 1);
    const restored = JSON.parse(dst.getItem(STORAGE_KEYS.preShutdownGuards)!);
    assert.equal(restored.cpuThresholdPct, 95);
    assert.deepEqual(restored.protectedApps, ['ffmpeg', 'obs64.exe']);
  }
});

test('BK-09: backup snapshot handles float soundVolume (0.00-1.00) and customPresets replace/merge/event sync', () => {
  const floatStore = createMemoryStorage({
    [STORAGE_KEYS.soundVolume]: '0.65',
    [CUSTOM_QUICK_PRESETS_STORAGE_KEY]: JSON.stringify([
      { id: 'cp-1', label: 'Break 5m', category: 'breaks', action: 'add', seconds: 300, createdAt: '2026-12-20T00:00:00Z' },
    ]),
  });

  const snap = createBackupSnapshot('3.2.0', floatStore);
  assert.equal(snap.preferences.soundVolume, 65);
  assert.equal(snap.preferences.customPresets?.length, 1);
  assert.equal(countBackupPreferences(snap.preferences), 2);
  assert.equal(summarizeBackupSnapshot(snap).customPresetsCount, 1);

  assert.equal(createBackupSnapshot('3.2.0', createMemoryStorage({ [STORAGE_KEYS.soundVolume]: '0.00' })).preferences.soundVolume, 0);
  assert.equal(createBackupSnapshot('3.2.0', createMemoryStorage({ [STORAGE_KEYS.soundVolume]: '1.00' })).preferences.soundVolume, 100);
  assert.equal(createBackupSnapshot('3.2.0', createMemoryStorage({ [STORAGE_KEYS.soundVolume]: 'NaN' })).preferences.soundVolume, undefined);

  const dst = createMemoryStorage({
    [CUSTOM_QUICK_PRESETS_STORAGE_KEY]: JSON.stringify([
      { id: 'cp-keep', label: 'Keep Me', category: 'shifts', action: 'set', seconds: 1800, createdAt: '2026-12-19T00:00:00Z' },
      { id: 'cp-1', label: 'Old Label', category: 'breaks', action: 'add', seconds: 120, createdAt: '2026-12-19T00:00:00Z' },
    ]),
  });

  const prevWin = (globalThis as any).window;
  const events: Array<{ type: string; detail?: unknown }> = [];
  (globalThis as any).window = {
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      events.push({ type: ev.type, detail: ev.detail });
      return true;
    },
  };
  try {
    const mergeRes = applyBackupSnapshot(snap, dst, { mode: 'merge' });
    assert.equal(mergeRes.appliedPreferences, 2);
    const mergedPresets = JSON.parse(dst.getItem(CUSTOM_QUICK_PRESETS_STORAGE_KEY)!);
    assert.equal(mergedPresets.length, 2);
    assert.equal(mergedPresets.find((p: { id: string }) => p.id === 'cp-1')?.label, 'Break 5m');
    assert.equal(mergedPresets.find((p: { id: string }) => p.id === 'cp-keep')?.label, 'Keep Me');
    assert.ok(events.some(e => e.type === CUSTOM_QUICK_PRESETS_EVENT));
  } finally {
    if (prevWin === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWin;
  }
});

test('BK-10: Schema v1 backups keep compatibility for legacy preShutdownGuards and clamp network/disk IO fields', () => {
  // 1. Legacy v3.2.1 backup missing network/disk fields imports with safe disabled defaults
  const legacyPayload = JSON.stringify({
    appId: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: '3.2.1',
    exportedAt: '2026-12-26T00:00:00.000Z',
    webRules: [],
    desktopRules: [],
    favorites: [],
    preferences: {
      preShutdownGuards: {
        enabled: true,
        cpuGuardEnabled: true,
        cpuThresholdPct: 75,
        processGuardEnabled: true,
        protectedApps: ['blender.exe'],
        autoDeferMinutes: 5,
        maxAutoDefers: 3,
      },
    },
  });
  const legacyRes = parseAndValidateBackup(legacyPayload);
  assert.equal(legacyRes.ok, true);
  if (legacyRes.ok) {
    assert.equal(legacyRes.data.schemaVersion, 1);
    assert.equal(legacyRes.data.preferences.preShutdownGuards?.networkGuardEnabled, false);
    assert.equal(legacyRes.data.preferences.preShutdownGuards?.networkThresholdKBps, 500);
    assert.equal(legacyRes.data.preferences.preShutdownGuards?.diskGuardEnabled, false);
    assert.equal(legacyRes.data.preferences.preShutdownGuards?.diskThresholdKBps, 1024);
  }

  // 2. Out-of-range network/disk thresholds clamp safely on export/import
  const store = createMemoryStorage({
    [STORAGE_KEYS.preShutdownGuards]: JSON.stringify({
      enabled: true,
      cpuGuardEnabled: false,
      cpuThresholdPct: 70,
      networkGuardEnabled: true,
      networkThresholdKBps: 5,
      diskGuardEnabled: true,
      diskThresholdKBps: 9999999,
      processGuardEnabled: false,
      protectedApps: [],
      autoDeferMinutes: 5,
      maxAutoDefers: 3,
    }),
  });
  const exported = createBackupSnapshot('3.3.0', store);
  assert.equal(exported.schemaVersion, 1);
  assert.deepEqual(exported.preferences.preShutdownGuards, {
    enabled: true,
    cpuGuardEnabled: false,
    cpuThresholdPct: 70,
    networkGuardEnabled: true,
    networkThresholdKBps: 50,
    diskGuardEnabled: true,
    diskThresholdKBps: 500000,
    processGuardEnabled: false,
    protectedApps: [],
    autoDeferMinutes: 5,
    maxAutoDefers: 3,
  });

  const validated = parseAndValidateBackup(serializeBackupSnapshot(exported));
  assert.equal(validated.ok, true);
  if (validated.ok) {
    const dst = createMemoryStorage();
    applyBackupSnapshot(validated.data, dst);
    const restored = JSON.parse(dst.getItem(STORAGE_KEYS.preShutdownGuards)!);
    assert.equal(restored.networkGuardEnabled, true);
    assert.equal(restored.networkThresholdKBps, 50);
    assert.equal(restored.diskGuardEnabled, true);
    assert.equal(restored.diskThresholdKBps, 500000);
  }
});

test('BK-11: Schema v1 preserves desktop-top/top-center and legacy docked alarmClockSettings with safe clamping', () => {
  const store = createMemoryStorage({
    [ALARM_CLOCK_STORAGE_KEY]: JSON.stringify({
      enabled: true,
      position: 'top-center',
      displayMode: 'desktop-top',
      use24Hour: false,
      showSeconds: true,
      showDate: true,
      showCountdown: true,
      showNextAlarm: true,
      size: 'lg',
      opacity: 88,
      alarmFlash: true,
    }),
  });

  const snap = createBackupSnapshot('3.4.0', store);
  assert.equal(snap.schemaVersion, 1);
  assert.equal(snap.preferences.alarmClock?.displayMode, 'desktop-top');
  assert.equal(snap.preferences.alarmClock?.position, 'top-center');
  assert.equal(snap.preferences.alarmClock?.size, 'lg');

  const reparsed = parseAndValidateBackup(serializeBackupSnapshot(snap));
  assert.equal(reparsed.ok, true);
  if (reparsed.ok) {
    const target = createMemoryStorage();
    applyBackupSnapshot(reparsed.data, target);
    const restored = JSON.parse(target.getItem(ALARM_CLOCK_STORAGE_KEY)!);
    assert.equal(restored.displayMode, 'desktop-top');
    assert.equal(restored.position, 'top-center');
    assert.equal(restored.use24Hour, false);
  }

  // Legacy v3.0.1-v3.3.3 Schema v1 backup with out-of-range opacity & invalid size remains backward compatible
  const legacyPayload = JSON.stringify({
    appId: BACKUP_APP_ID,
    schemaVersion: 1,
    appVersion: '3.3.3',
    exportedAt: '2026-12-27T00:00:00.000Z',
    preferences: {
      alarmClock: {
        enabled: true,
        position: 'top-right',
        displayMode: 'docked',
        size: 'xl',
        opacity: 10,
      },
    },
  });
  const legacyParsed = parseAndValidateBackup(legacyPayload);
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.data.preferences.alarmClock?.displayMode, 'docked');
    assert.equal(legacyParsed.data.preferences.alarmClock?.position, 'top-right');
    assert.equal(legacyParsed.data.preferences.alarmClock?.size, 'md');
    assert.equal(legacyParsed.data.preferences.alarmClock?.opacity, 45);
  }
});

test('BK-12: Schema v1 exports, validates, merges, and restores scheduleExceptions', () => {
  const src = createMemoryStorage({
    [SCHEDULE_EXCEPTIONS_STORAGE_KEY]: JSON.stringify([
      { id: 'exc-1', label: 'Winter Break', startDate: '2026-12-24', endDate: '2026-12-26', mode: 'skip' },
      { id: 'exc-bad', label: 'Invalid', startDate: '2026-02-30', endDate: '2026-02-30', mode: 'skip' },
    ]),
  });

  const snap = createBackupSnapshot('3.6.2', src);
  assert.equal(snap.preferences.scheduleExceptions?.length, 1);
  assert.equal(snap.preferences.scheduleExceptions?.[0].id, 'exc-1');
  const summary = summarizeBackupSnapshot(snap);
  assert.equal(summary.scheduleExceptionsCount, 1);

  const reparsed = parseAndValidateBackup(serializeBackupSnapshot(snap));
  assert.equal(reparsed.ok, true);
  if (!reparsed.ok) return;

  // Replace restore
  const dstReplace = createMemoryStorage();
  applyBackupSnapshot(reparsed.data, dstReplace, { mode: 'replace' });
  const replaced = JSON.parse(dstReplace.getItem(SCHEDULE_EXCEPTIONS_STORAGE_KEY)!);
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].label, 'Winter Break');

  // Merge restore preserves existing unique exception IDs while appending incoming entries
  const dstMerge = createMemoryStorage({
    [SCHEDULE_EXCEPTIONS_STORAGE_KEY]: JSON.stringify([
      { id: 'exc-existing', label: 'Exam Week', startDate: '2026-11-10', endDate: '2026-11-14', mode: 'only' },
    ]),
  });
  applyBackupSnapshot(reparsed.data, dstMerge, { mode: 'merge' });
  const merged = JSON.parse(dstMerge.getItem(SCHEDULE_EXCEPTIONS_STORAGE_KEY)!);
  assert.equal(merged.length, 2);
  assert.ok(merged.some((e: { id: string }) => e.id === 'exc-existing'));
  assert.ok(merged.some((e: { id: string }) => e.id === 'exc-1'));
});


