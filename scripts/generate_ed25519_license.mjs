#!/usr/bin/env node
/**
 * Vendor-side Ed25519 keygen & PCR4 commercial license signing CLI.
 * Keep the generated private key strictly on your issuer server — never commit or bundle it.
 *
 * Usage:
 *   node scripts/generate_ed25519_license.mjs keygen
 *   node scripts/generate_ed25519_license.mjs sign --key vendor_ed25519_private.pem --tier PRO --seats 50 --expires 20271231 --hwid PC30-AAAA-BBBB-CCCC
 */
import crypto from 'node:crypto';
import fs from 'node:fs';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      out[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    }
  }
  return out;
}

const [, , cmd, ...rest] = process.argv;
const args = parseArgs(rest);

if (cmd === 'keygen') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const privOut = args.outPriv || 'vendor_ed25519_private.pem';
  const pubOut = args.outPub || 'vendor_ed25519_public.pem';
  fs.writeFileSync(privOut, privateKey, { mode: 0o600 });
  fs.writeFileSync(pubOut, publicKey, { mode: 0o644 });
  console.log(`Generated Ed25519 keypair:\n  Private (KEEP SECRET): ${privOut}\n  Public  (SET POWERCONTROLLER_LICENSE_PUBLIC_KEY): ${pubOut}`);
} else if (cmd === 'sign') {
  const keyPath = args.key;
  if (!keyPath || !fs.existsSync(keyPath)) {
    console.error('Error: --key <private_pem_path> is required');
    process.exit(1);
  }
  const tierRaw = String(args.tier || 'PRO').toUpperCase();
  const tierCode = tierRaw === 'ENTERPRISE' || tierRaw === 'ENT' ? 'ENT' : tierRaw === 'TRIAL' || tierRaw === 'TRL' ? 'TRL' : 'PRO';
  const seats = tierCode === 'ENT' && args.seats === undefined ? 0 : Math.max(0, Number.parseInt(String(args.seats ?? '50'), 10) || 0);
  const expires = String(args.expires || 'PERPETUAL').replace(/-/g, '').toUpperCase();
  const hwidRaw = String(args.hwid || 'ANY').toUpperCase();
  const hwidPart = hwidRaw === 'ANY' ? 'ANY' : hwidRaw.replace(/-/g, '');

  const canonical = `PCR4-${tierCode}-${seats}-${expires}-${hwidPart}`;
  const privateKey = crypto.createPrivateKey(fs.readFileSync(keyPath, 'utf8'));
  const sig = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey).toString('base64url');
  console.log(`${canonical}-${sig}`);
} else {
  console.log('Usage:\n  node scripts/generate_ed25519_license.mjs keygen [--outPriv path] [--outPub path]\n  node scripts/generate_ed25519_license.mjs sign --key <priv.pem> --tier <TRL|PRO|ENT> --seats <N> --expires <YYYYMMDD|PERPETUAL> --hwid <PC30-...|ANY>');
  process.exit(cmd ? 1 : 0);
}
