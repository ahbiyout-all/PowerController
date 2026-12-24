import type { AppLang } from '../i18n';
import { createScriptTemplateContext } from './scriptShared';
import {
  buildInnoFilesAndFirewallSection,
  buildInnoMetadataSection,
} from './innoSections';
import { buildInnoPascalCodeSection } from './innoPascalCode';

/**
 * Generates an Inno Setup 6 (.iss) compiler script enforcing the exact setup sequence:
 * 1. Force-kill running app processes
 * 2. Detect existing installation and ask Uninstall (Clean) vs Overwrite
 * 3. License agreement declaration (wpLicense)
 * 4. Installation + formal Windows Add/Remove Programs registration
 * 5. Desktop shortcut checkbox on completion screen (wpFinished)
 * 6. Launch application checkbox (wpFinished)
 * All comments, [Setup] metadata, [Languages] ordering, and prompts are dynamically localized.
 */
export function generateInnoSetupScript(
  lang: AppLang,
  desktopName: string,
  appVersion: string
): string {
  const ctx = createScriptTemplateContext(lang, desktopName, appVersion);
  return [
    buildInnoMetadataSection(ctx),
    buildInnoFilesAndFirewallSection(ctx),
    buildInnoPascalCodeSection(ctx),
  ].join('\n\n');
}
