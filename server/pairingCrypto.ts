import crypto from 'crypto';

// ECDH P-256 (prime256v1) + 4-Digit SAS Pairing Crypto (Matches C++ CryptoV3)

export function generateEcdhP256(): { ecdh: crypto.ECDH; publicKeyHex: string } {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const publicKeyHex = ecdh.getPublicKey('hex', 'uncompressed').toLowerCase();
  return { ecdh, publicKeyHex };
}

export function computeEcdhP256SharedSecretHex(ecdh: crypto.ECDH, peerPubHex: string): string | null {
  try {
    const clean = peerPubHex.trim().toLowerCase();
    if (clean.length !== 130 || !clean.startsWith('04') || !/^[0-9a-f]{130}$/.test(clean)) {
      return null;
    }
    const secret = ecdh.computeSecret(Buffer.from(clean, 'hex'));
    if (secret.length !== 32) return null;
    return secret.toString('hex').padStart(64, '0').toLowerCase();
  } catch {
    return null;
  }
}

export function computePairingSasCode(
  pubA: string,
  pubB: string,
  schedHwid: string,
  clientHwid: string
): string {
  const a = pubA.trim().toLowerCase();
  const b = pubB.trim().toLowerCase();
  const [first, second] = a <= b ? [a, b] : [b, a];
  const material = `PC_V3_SAS:${first}:${second}:${schedHwid.trim().toLowerCase()}:${clientHwid.trim().toLowerCase()}`;
  const digest = crypto.createHash('sha256').update(material, 'utf8').digest();
  const num = ((digest[0] << 8) | digest[1]) % 10000;
  return String(num).padStart(4, '0');
}

export function derivePairingWrapKey(
  sharedXHex: string,
  schedHwid: string,
  clientHwid: string
): string {
  const material = `PC_V3_PAIR_WRAP:${sharedXHex.trim().toLowerCase()}:${schedHwid.trim().toLowerCase()}:${clientHwid.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(material, 'utf8').digest('hex').toLowerCase();
}
