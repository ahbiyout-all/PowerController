import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface RuntimeSecurityStore {
  siteSecret: string;
  signingSecret: string;
  receiverEnabled?: boolean;
}

export interface SecretFingerprintStatus {
  ok: true;
  configured: boolean;
  source: 'env' | 'runtime';
  secretLength: number;
  fingerprint: string;
  receiverEnabled: boolean;
  masterKeyRequired: boolean;
  samePcLinked: boolean;
  samePcAnchorActive: boolean;
}

export function getSharedSuiteAnchorPath(): string {
  const overrideDir = (process.env.POWERCONTROLLER_SUITE_DATA_DIR || '').trim();
  if (overrideDir) {
    return path.resolve(overrideDir, 'shared_local_secret.dat');
  }
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'PowerControllerSuite', 'shared_local_secret.dat');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'PowerControllerSuite', 'shared_local_secret.dat');
}

export function computeSecretFingerprint(secret: string): string {
  return crypto.createHash('sha256').update(`fp:${secret}`, 'utf8').digest('hex').slice(0, 12);
}

/**
 * Encapsulates runtime CSPRNG site/signing secrets, Same-PC anchor synchronization,
 * and receiverEnabled persistence without ever exposing plaintext secrets in status responses.
 */
export function createRuntimeSecurityManager(dataDir: string, securityFile: string) {
  let cached: RuntimeSecurityStore | null = null;
  let samePcAnchorActive = false;

  const readAnchor = (): string => {
    try {
      const p = getSharedSuiteAnchorPath();
      if (fs.existsSync(p)) {
        const val = fs.readFileSync(p, 'utf8').trim();
        if (val.length >= 8) return val;
      }
    } catch {
      // Ignore read errors cleanly
    }
    return '';
  };

  const writeAnchor = (secret: string): boolean => {
    try {
      if (!secret || secret.length < 8) return false;
      const p = getSharedSuiteAnchorPath();
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(p, `${secret}\n`, { encoding: 'utf8', mode: 0o600 });
      samePcAnchorActive = true;
      return true;
    } catch {
      return false;
    }
  };

  const persistStore = (store: RuntimeSecurityStore) => {
    try {
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(securityFile, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // Non-fatal in read-only environments; keep in memory
    }
  };

  const loadOrInit = (): RuntimeSecurityStore => {
    if (cached) return cached;
    let storedSite = '';
    let storedSigning = '';
    let storedReceiverEnabled: boolean | undefined;
    try {
      if (fs.existsSync(securityFile)) {
        const parsed = JSON.parse(fs.readFileSync(securityFile, 'utf8')) as Partial<RuntimeSecurityStore>;
        if (typeof parsed.siteSecret === 'string') storedSite = parsed.siteSecret.trim();
        if (typeof parsed.signingSecret === 'string') storedSigning = parsed.signingSecret.trim();
        if (typeof parsed.receiverEnabled === 'boolean') storedReceiverEnabled = parsed.receiverEnabled;
      }
    } catch {
      // Regenerate on corrupt store
    }

    const envSec = (process.env.POWERCONTROLLER_SITE_SECRET || '').trim();
    const anchor = envSec ? '' : readAnchor();
    let dirty = false;
    if (anchor && anchor.length >= 8) {
      if (storedSite !== anchor) {
        storedSite = anchor;
        dirty = true;
      }
      samePcAnchorActive = true;
    } else if (!storedSite) {
      storedSite = crypto.randomBytes(24).toString('hex');
      dirty = true;
    }
    if (!storedSigning) {
      storedSigning = crypto.randomBytes(32).toString('hex');
      dirty = true;
    }
    if (!anchor && !envSec && storedSite.length >= 8) {
      writeAnchor(storedSite);
    }

    const nextStore: RuntimeSecurityStore = {
      siteSecret: storedSite,
      signingSecret: storedSigning,
      ...(storedReceiverEnabled !== undefined ? { receiverEnabled: storedReceiverEnabled } : {}),
    };
    if (dirty) persistStore(nextStore);
    cached = nextStore;
    return cached;
  };

  const getRuntimeSiteSecret = (): { secret: string; source: 'env' | 'runtime' } => {
    const envSec = (process.env.POWERCONTROLLER_SITE_SECRET || '').trim();
    if (envSec) return { secret: envSec, source: 'env' };
    return { secret: loadOrInit().siteSecret, source: 'runtime' };
  };

  const updateRuntimeSiteSecret = (nextSecret: string, onRotated?: () => void): void => {
    const store = loadOrInit();
    store.siteSecret = nextSecret;
    cached = store;
    writeAnchor(nextSecret);
    onRotated?.();
    persistStore(store);
  };

  const getReceiverEnabled = (): boolean => loadOrInit().receiverEnabled !== false;

  const setReceiverEnabled = (enabled: boolean): void => {
    const store = loadOrInit();
    store.receiverEnabled = enabled;
    cached = store;
    persistStore(store);
  };

  const getCommercialSigningSecret = (): string => {
    const envSec = (process.env.POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET || '').trim();
    if (envSec) return envSec;
    return loadOrInit().signingSecret;
  };

  const isSamePcAnchorActive = (): boolean => samePcAnchorActive;

  const isMasterKeyRequired = (): boolean =>
    Boolean((process.env.POWERCONTROLLER_MASTER_KEY || '').trim());

  const verifyMasterKey = (candidate: string): boolean => {
    const expected = (process.env.POWERCONTROLLER_MASTER_KEY || '').trim();
    if (!expected) return false;
    const provided = candidate.trim();
    if (!provided) return false;
    const a = crypto.createHash('sha256').update(expected, 'utf8').digest();
    const b = crypto.createHash('sha256').update(provided, 'utf8').digest();
    return crypto.timingSafeEqual(a, b);
  };

  const getStatusPayload = (): SecretFingerprintStatus => {
    const info = getRuntimeSiteSecret();
    return {
      ok: true,
      configured: info.secret.length >= 8,
      source: info.source,
      secretLength: info.secret.length,
      fingerprint: computeSecretFingerprint(info.secret),
      receiverEnabled: getReceiverEnabled(),
      masterKeyRequired: isMasterKeyRequired(),
      samePcLinked: samePcAnchorActive,
      samePcAnchorActive,
    };
  };

  return {
    getRuntimeSiteSecret,
    updateRuntimeSiteSecret,
    getReceiverEnabled,
    setReceiverEnabled,
    getCommercialSigningSecret,
    isSamePcAnchorActive,
    isMasterKeyRequired,
    verifyMasterKey,
    getStatusPayload,
  };
}
