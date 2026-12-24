import type { AppLang } from '../i18n';
import { createScriptTemplateContext } from './scriptShared';
import {
  buildPythonHeaderAndImports,
  buildPythonSystemMethods,
} from './pythonRuntimeSections';
import { buildPythonAppInitAndPresets } from './pythonAppInit';
import { buildPythonWidgetsSection } from './pythonWidgetsBuilder';
import { buildPythonTimerMethods } from './pythonTimerMethods';

/**
 * Generates a standalone Python Tkinter GUI script for PowerController
 * with all UI labels, presets, dialogs, tray items, and inline comments
 * dynamically localized to the selected/auto-detected language.
 */
export function generatePythonScript(
  lang: AppLang,
  desktopName: string,
  appVersion: string
): string {
  const ctx = createScriptTemplateContext(lang, desktopName, appVersion);
  const appClassBody = [
    buildPythonAppInitAndPresets(ctx),
    buildPythonWidgetsSection(ctx),
    buildPythonTimerMethods(ctx),
    buildPythonSystemMethods(ctx),
  ].join('\n\n');

  return [buildPythonHeaderAndImports(ctx), appClassBody].join('\n\n\n');
}
