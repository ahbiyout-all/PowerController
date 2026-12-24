import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCRIPT_METADATA,
  NATIVE_DLL_FILES,
  FIREWALL_PORT_RULES,
  sanitizeScriptName,
  createScriptTemplateContext,
  generatePythonScript,
  generateInnoSetupScript,
} from '../src/utils/scriptGenerators';
import {
  buildPythonHeaderAndImports,
  buildPythonSystemMethods,
} from '../src/utils/scripts/pythonRuntimeSections';
import { buildPythonAppInitAndPresets } from '../src/utils/scripts/pythonAppInit';
import { buildPythonWidgetsSection } from '../src/utils/scripts/pythonWidgetsBuilder';
import { buildPythonTimerMethods } from '../src/utils/scripts/pythonTimerMethods';
import * as pythonGuiBarrel from '../src/utils/scripts/pythonGuiSections';
import {
  buildInnoFilesAndFirewallSection,
  buildInnoMetadataSection,
} from '../src/utils/scripts/innoSections';
import { buildInnoPascalCodeSection } from '../src/utils/scripts/innoPascalCode';

function assertNoTemplateLeaks(output: string, label: string): void {
  assert.doesNotMatch(output, /\bundefined\b/, `${label} must not contain undefined`);
  assert.doesNotMatch(output, /\bNaN\b/, `${label} must not contain NaN`);
  assert.doesNotMatch(output, /\[object Object\]/, `${label} must not contain [object Object]`);
}

function countKeyword(src: string, pattern: RegExp): number {
  return (src.match(pattern) || []).length;
}

test('SG-01: scriptShared metadata, native DLL manifest, and firewall rules are unique and well-formed', () => {
  assert.equal(SCRIPT_METADATA.author, 'AhBiYout');
  assert.match(SCRIPT_METADATA.innoAppId, /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/);
  assert.match(SCRIPT_METADATA.companyUrl, /^https:\/\//);
  assert.match(SCRIPT_METADATA.githubUrl, /^https:\/\//);
  assert.match(SCRIPT_METADATA.blogUrl, /^https:\/\//);
  assert.ok(SCRIPT_METADATA.copyright.includes('AhBiYout'));
  assert.ok(SCRIPT_METADATA.publisher.includes(SCRIPT_METADATA.companyKo));

  assert.equal(NATIVE_DLL_FILES.length, 12);
  assert.equal(new Set(NATIVE_DLL_FILES).size, 12, 'NATIVE_DLL_FILES must be unique');
  for (const dll of NATIVE_DLL_FILES) {
    assert.match(dll, /^[A-Za-z0-9_]+\.dll$/, `Invalid DLL filename: ${dll}`);
  }

  assert.equal(FIREWALL_PORT_RULES.length, 4);
  const portKeys = FIREWALL_PORT_RULES.map((r) => `${r.protocol}:${r.port}`);
  assert.deepEqual(portKeys, ['TCP:9988', 'TCP:9989', 'TCP:9990', 'UDP:9986']);
  assert.equal(new Set(portKeys).size, FIREWALL_PORT_RULES.length);
  const runOnceIds = FIREWALL_PORT_RULES.map((r) => r.deleteRunOnceId);
  assert.equal(new Set(runOnceIds).size, FIREWALL_PORT_RULES.length, 'RunOnceId values must be unique');
});

test('SG-02: sanitizeScriptName and createScriptTemplateContext handle edge cases cleanly', () => {
  assert.equal(sanitizeScriptName('PowerController'), 'PowerController');
  assert.equal(sanitizeScriptName('Power_Ctrl-v301'), 'Power_Ctrl-v301');
  assert.equal(sanitizeScriptName('My App! @#$% v3.0.1'), 'MyAppv301');
  assert.equal(sanitizeScriptName('전원제어기'), 'PowerController');
  assert.equal(sanitizeScriptName('   '), 'PowerController');
  assert.equal(sanitizeScriptName(''), 'PowerController');
  assert.equal(sanitizeScriptName('!!!***'), 'PowerController');

  assert.deepEqual(createScriptTemplateContext('ko', 'My App!', '3.0.1'), {
    lang: 'ko',
    isEn: false,
    safeName: 'MyApp',
    appVersion: '3.0.1',
  });
  assert.deepEqual(createScriptTemplateContext('en', '전원앱', '3.1.0'), {
    lang: 'en',
    isEn: true,
    safeName: 'PowerController',
    appVersion: '3.1.0',
  });
});

test('SG-03: pythonGuiSections barrel re-exports identical builder references', () => {
  assert.equal(pythonGuiBarrel.buildPythonAppInitAndPresets, buildPythonAppInitAndPresets);
  assert.equal(pythonGuiBarrel.buildPythonWidgetsSection, buildPythonWidgetsSection);
  assert.equal(pythonGuiBarrel.buildPythonTimerMethods, buildPythonTimerMethods);
});

test('SG-04: pythonRuntimeSections builds localized header, OS language detection, tray, registry, and power actions', () => {
  const koCtx = createScriptTemplateContext('ko', 'LabAgent_1', '3.0.1');
  const enCtx = createScriptTemplateContext('en', 'LabAgent_1', '3.0.1');

  const headerKo = buildPythonHeaderAndImports(koCtx);
  const headerEn = buildPythonHeaderAndImports(enCtx);

  assert.ok(headerKo.includes('# LabAgent_1 v3.0.1'));
  assert.ok(headerKo.includes('DEFAULT_LANG = "ko"'));
  assert.ok(headerKo.includes(SCRIPT_METADATA.companyKo));
  assert.ok(headerKo.includes('APP_VERSION = "3.0.1"'));
  assert.ok(headerKo.includes('def detect_system_language(fallback=DEFAULT_LANG):'));
  assert.ok(headerKo.includes('POWERCONTROLLER_LANG'));
  assert.ok(headerKo.includes('GetUserDefaultUILanguage()'));
  assert.ok(headerKo.includes('locale.getdefaultlocale()'));
  assert.ok(headerKo.includes('import winreg'));
  assert.ok(headerKo.includes('import pystray'));

  assert.ok(headerEn.includes('DEFAULT_LANG = "en"'));
  assert.ok(headerEn.includes(SCRIPT_METADATA.companyEn));
  assert.ok(headerEn.includes('Standalone Windows Power Control & Timer Agent'));
  assert.notEqual(headerKo, headerEn);

  const sysKo = buildPythonSystemMethods(koCtx);
  const sysEn = buildPythonSystemMethods(enCtx);

  for (const [label, src] of [
    ['sysKo', sysKo],
    ['sysEn', sysEn],
  ] as const) {
    assertNoTemplateLeaks(src, label);
    assert.ok(src.includes('def on_close_button(self):'));
    assert.ok(src.includes('def start_tray_icon(self):'));
    assert.ok(src.includes('def immediate_shutdown_from_tray(self, icon=None, item=None):'));
    assert.ok(src.includes('def immediate_restart_from_tray(self, icon=None, item=None):'));
    assert.ok(src.includes('def restore_from_tray(self, icon=None, item=None):'));
    assert.ok(src.includes('def quit_app_completely(self, icon=None, item=None):'));
    assert.ok(src.includes('def check_startup_reg(self):'));
    assert.ok(src.includes('def toggle_startup(self):'));
    assert.ok(src.includes('def execute_power_action(self):'));
    assert.ok(src.includes('winreg.QueryValueEx(key, "LabAgent_1")'));
    assert.ok(src.includes('winreg.SetValueEx(key, "LabAgent_1", 0, winreg.REG_SZ, cmd_val)'));
    assert.ok(src.includes('winreg.DeleteValue(key, "LabAgent_1")'));
    assert.ok(src.includes('shutdown /s /f /t 5'));
    assert.ok(src.includes('shutdown /r /f /t 5'));
    assert.ok(src.includes('rundll32.exe powrprof.dll,SetSuspendState 0,1,0'));
    assert.ok(src.includes('SendMessage(-1,0x0112,0xF170,2)'));
    assert.ok(src.includes('shutdown /l /f'));
    assert.ok(src.includes('if __name__ == "__main__":'));
  }

  assert.ok(sysKo.includes('창 열기 (복원)'));
  assert.ok(sysKo.includes('LabAgent_1 트레이 대기 중'));
  assert.ok(sysEn.includes('Restore Window'));
  assert.ok(sysEn.includes('LabAgent_1 Active in Tray'));
});

test('SG-05: pythonAppInit builds window config, topmost pin, tray close protocol, and bilingual presets', () => {
  const koInit = buildPythonAppInitAndPresets(createScriptTemplateContext('ko', 'MyTimer', '3.0.1'));
  const enInit = buildPythonAppInitAndPresets(createScriptTemplateContext('en', 'MyTimer', '3.0.1'));

  assertNoTemplateLeaks(koInit, 'koInit');
  assertNoTemplateLeaks(enInit, 'enInit');
  assert.ok(koInit.startsWith('class PowerTimerApp:'));
  assert.ok(koInit.includes('MyTimer v3.0.1 — 전원 종료/재시작 타이머'));
  assert.ok(enInit.includes('MyTimer v3.0.1 — Power Off / Reboot Timer'));
  assert.ok(koInit.includes('self.root.geometry("390x510")'));
  assert.ok(koInit.includes('self.root.attributes("-topmost", True)'));
  assert.ok(koInit.includes('WM_DELETE_WINDOW'));
  assert.ok(koInit.includes('ensure_ascii=False'));
  assert.ok(koInit.includes('Shutdown after movie (2h)'));
  assert.ok(koInit.includes('영화 시청 후 종료 (2시간)'));
});

test('SG-06: pythonWidgetsBuilder emits all 5 power mode buttons, H/M/S inputs, controls, and localized credits', () => {
  const koWidgets = buildPythonWidgetsSection(createScriptTemplateContext('ko', 'DeskCtrl', '3.0.1'));
  const enWidgets = buildPythonWidgetsSection(createScriptTemplateContext('en', 'DeskCtrl', '3.0.1'));

  assertNoTemplateLeaks(koWidgets, 'koWidgets');
  assertNoTemplateLeaks(enWidgets, 'enWidgets');

  for (const mode of ['shutdown', 'restart', 'sleep', 'screenoff', 'logout']) {
    assert.ok(koWidgets.includes(`("${mode}",`), `Missing mode ${mode} in koWidgets`);
    assert.ok(enWidgets.includes(`("${mode}",`), `Missing mode ${mode} in enWidgets`);
  }

  assert.ok(koWidgets.includes('⚡ DeskCtrl · 스마트 전원 제어 (AhBiYout)'));
  assert.ok(enWidgets.includes('⚡ DeskCtrl · System Power Agent'));
  assert.ok(koWidgets.includes('self.bind_spin_interactions(self.ent_h, "h")'));
  assert.ok(koWidgets.includes('self.bind_spin_interactions(self.ent_m, "m")'));
  assert.ok(koWidgets.includes('self.bind_spin_interactions(self.ent_s, "s")'));
  assert.ok(koWidgets.includes('개발자/저작권: AhBiYout · (주)청운정보시스템 (cisnet.co.kr)'));
  assert.ok(enWidgets.includes('Developer/Copyright: AhBiYout · Cheongun Information System (cisnet.co.kr)'));
});

test('SG-07: pythonTimerMethods covers spin bindings, run_type switching, schedule validation, pause/resume, and countdown', () => {
  const koTimer = buildPythonTimerMethods(createScriptTemplateContext('ko', 'DeskCtrl', '3.0.1'));
  const enTimer = buildPythonTimerMethods(createScriptTemplateContext('en', 'DeskCtrl', '3.0.1'));

  assertNoTemplateLeaks(koTimer, 'koTimer');
  assertNoTemplateLeaks(enTimer, 'enTimer');

  for (const binding of ['<MouseWheel>', '<Button-4>', '<Button-5>', '<Up>', '<Down>']) {
    assert.ok(koTimer.includes(binding), `Missing binding ${binding}`);
  }
  assert.ok(koTimer.includes('(0, 23, True) if self.run_type == "schedule" else (0, 999, False)'));
  assert.ok(koTimer.includes('min_val, max_val, wrap = 0, 59, True'));
  assert.ok(koTimer.includes('def set_run_type(self, run_type):'));
  assert.ok(koTimer.includes('def start_timer(self):'));
  assert.ok(koTimer.includes('def toggle_pause(self):'));
  assert.ok(koTimer.includes('def update_countdown(self):'));
  assert.ok(koTimer.includes('self.execute_power_action()'));
  assert.ok(koTimer.includes('%m월 %d일 %H시 %M분'));
  assert.ok(enTimer.includes('%Y-%m-%d %H:%M'));
  assert.ok(koTimer.includes('▶ 일시정지') === false);
  assert.ok(koTimer.includes('⏸ 일시정지'));
  assert.ok(enTimer.includes('⏸ Pause'));
});

test('SG-08: generatePythonScript assembles all 5 sections in exact order with sanitized names and no leaks', () => {
  for (const lang of ['ko', 'en'] as const) {
    const ctx = createScriptTemplateContext(lang, 'Power App!!', '3.2.0');
    const expected = [
      buildPythonHeaderAndImports(ctx),
      [
        buildPythonAppInitAndPresets(ctx),
        buildPythonWidgetsSection(ctx),
        buildPythonTimerMethods(ctx),
        buildPythonSystemMethods(ctx),
      ].join('\n\n'),
    ].join('\n\n\n');

    const actual = generatePythonScript(lang, 'Power App!!', '3.2.0');
    assert.equal(actual, expected);
    assertNoTemplateLeaks(actual, `python-${lang}`);
    assert.doesNotMatch(actual, /Power App!!/);
    assert.ok(actual.includes('PowerApp v3.2.0'));

    const idxHeader = actual.indexOf('def detect_system_language');
    const idxClass = actual.indexOf('class PowerTimerApp:');
    const idxWidgets = actual.indexOf('def create_widgets(self):');
    const idxTimer = actual.indexOf('def bind_spin_interactions(');
    const idxSystem = actual.indexOf('def on_close_button(self):');
    const idxMain = actual.indexOf('if __name__ == "__main__":');
    assert.ok(idxHeader < idxClass && idxClass < idxWidgets && idxWidgets < idxTimer && idxTimer < idxSystem && idxSystem < idxMain);
  }
});

test('SG-09: innoSections orders [Languages] by locale, embeds 12 DLLs, and pairs all firewall add/delete rules', () => {
  const koCtx = createScriptTemplateContext('ko', 'My Suite!', '3.0.1');
  const enCtx = createScriptTemplateContext('en', 'My Suite!', '3.0.1');

  const metaKo = buildInnoMetadataSection(koCtx);
  const metaEn = buildInnoMetadataSection(enCtx);

  assertNoTemplateLeaks(metaKo, 'metaKo');
  assertNoTemplateLeaks(metaEn, 'metaEn');
  assert.ok(metaKo.includes('#define MyAppName "MySuite"'));
  assert.ok(metaKo.includes('#define MyAppVersion "3.0.1"'));
  assert.ok(metaKo.includes(`AppId={{${SCRIPT_METADATA.innoAppId}}`));
  assert.ok(metaKo.includes('Uninstallable=yes'));
  assert.ok(metaKo.includes('CreateUninstallRegKey=yes'));
  assert.ok(metaKo.includes('LicenseFile=docs\\LICENSE_ko.txt'));
  assert.ok(metaEn.includes('LicenseFile=docs\\LICENSE_en.txt'));
  assert.ok(metaKo.indexOf('Name: "korean";') < metaKo.indexOf('Name: "english";'));
  assert.ok(metaEn.indexOf('Name: "english";') < metaEn.indexOf('Name: "korean";'));
  assert.ok(metaKo.includes('Name: "startupicon";') && metaKo.includes('Flags: unchecked'));

  const filesKo = buildInnoFilesAndFirewallSection(koCtx);
  assertNoTemplateLeaks(filesKo, 'filesKo');
  for (const dll of NATIVE_DLL_FILES) {
    assert.ok(filesKo.includes(`Source: "${dll}"; DestDir: "{app}";`), `Missing DLL ${dll}`);
  }
  assert.ok(filesKo.includes('Source: "dist\\MySuite\\*";'));
  assert.ok(filesKo.includes('Source: "dist\\PowerNetworkScheduler.exe";'));
  assert.ok(filesKo.includes('Source: "dist\\ApplySharedSchedules.exe";'));
  assert.ok(filesKo.includes('Parameters: "--startup --tray"; Tasks: startupicon'));
  for (const rule of FIREWALL_PORT_RULES) {
    assert.ok(
      filesKo.includes(
        `add rule name=""MySuite ${rule.protocol} ${rule.port}"" dir=in action=allow protocol=${rule.protocol} localport=${rule.port}`
      ),
      `Missing firewall add rule ${rule.protocol} ${rule.port}`
    );
    assert.ok(
      filesKo.includes(
        `delete rule name=""MySuite ${rule.protocol} ${rule.port}"""; Flags: runhidden; RunOnceId: "${rule.deleteRunOnceId}"`
      ),
      `Missing firewall delete rule ${rule.protocol} ${rule.port}`
    );
  }
  assert.ok(filesKo.includes('Type: dirifempty; Name: "{app}"'));
});

test('SG-10: innoPascalCode builds balanced Pascal routines with localized prompts and safe uninstall lifecycle', () => {
  const koCode = buildInnoPascalCodeSection(createScriptTemplateContext('ko', 'DeskApp', '3.0.1'));
  const enCode = buildInnoPascalCodeSection(createScriptTemplateContext('en', 'DeskApp', '3.0.1'));

  assertNoTemplateLeaks(koCode, 'koCode');
  assertNoTemplateLeaks(enCode, 'enCode');

  const routines = [
    'procedure ForceKillProcess(',
    'procedure KillAllPowerProcesses();',
    'function QueryUninstallPath(',
    'function GetExistingInstallInfo(',
    'function InitializeSetup(): Boolean;',
    'procedure InitializeWizard();',
    'function ShouldSkipPage(',
    'procedure CurPageChanged(',
    'function NextButtonClick(',
    'procedure CurStepChanged(',
    'function InitializeUninstall(): Boolean;',
  ];
  for (const r of routines) {
    assert.ok(koCode.includes(r), `Missing Pascal routine: ${r}`);
  }
  assert.ok(koCode.includes(SCRIPT_METADATA.innoAppId));
  assert.ok(koCode.includes('DeskApp.ico'));
  assert.ok(koCode.includes('taskkill.exe /F /T /IM'));
  assert.ok(koCode.includes('MB_YESNOCANCEL'));
  assert.ok(koCode.includes('wpFinished'));
  assert.ok(koCode.includes('ssInstall'));

  const pascalStripped = koCode
    .replace(/\/\/[^\n]*/g, '')
    .replace(/'(?:''|[^'])*'/g, "''");
  const beginCount = countKeyword(pascalStripped, /\bbegin\b/g);
  const endCount = countKeyword(pascalStripped, /\bend\b/g);
  assert.equal(beginCount, endCount, `Expected balanced begin/end blocks (${beginCount} vs ${endCount})`);
  assert.notEqual(koCode, enCode);
});

test('SG-11: generateInnoSetupScript assembles metadata, files/firewall, and Pascal code sections verbatim', () => {
  for (const lang of ['ko', 'en'] as const) {
    const ctx = createScriptTemplateContext(lang, 'Suite@2026', '3.0.1');
    const expected = [
      buildInnoMetadataSection(ctx),
      buildInnoFilesAndFirewallSection(ctx),
      buildInnoPascalCodeSection(ctx),
    ].join('\n\n');

    const actual = generateInnoSetupScript(lang, 'Suite@2026', '3.0.1');
    assert.equal(actual, expected);
    assertNoTemplateLeaks(actual, `inno-${lang}`);
    assert.ok(actual.includes('OutputBaseFilename=Suite2026_Setup_v{#MyAppVersion}'));
    assert.ok(actual.indexOf('[Setup]') < actual.indexOf('[Files]'));
    assert.ok(actual.indexOf('[Files]') < actual.indexOf('[Run]'));
    assert.ok(actual.indexOf('[Run]') < actual.indexOf('[UninstallRun]'));
    assert.ok(actual.indexOf('[UninstallRun]') < actual.indexOf('[Code]'));
  }
});
