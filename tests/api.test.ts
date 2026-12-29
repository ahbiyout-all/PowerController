import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('Failed to allocate ephemeral port'));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(baseUrl: string, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/system-status`);
      if (res.ok) return;
    } catch {
      // Wait for startup
    }
    await new Promise(r => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for Express server at ${baseUrl}`);
}

const repoRoot = process.cwd();
const serverBundlePath = path.resolve(repoRoot, 'dist', 'server.cjs');

test('TS-08: Express REST API integration suite (isolated temp data dir)', async (t) => {
  assert.ok(
    fs.existsSync(serverBundlePath),
    'dist/server.cjs must exist before running API tests (run npm run build first)'
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-api-test-'));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let child: ChildProcess | null = null;

  try {
    child = spawn(process.execPath, [serverBundlePath], {
      cwd: tmpDir,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        CUSTOM_PORT: String(port),
        POWERCONTROLLER_SUITE_DATA_DIR: tmpDir,
        POWERCONTROLLER_SITE_SECRET: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForServer(baseUrl);

    await t.test('TS-08-01: GET /api/system-status returns host platform metadata', async () => {
      const res = await fetch(`${baseUrl}/api/system-status`);
      assert.equal(res.status, 200);
      const data = (await res.json()) as Record<string, unknown>;
      assert.equal(typeof data.platform, 'string');
      assert.equal(typeof data.uptime, 'number');
      assert.ok(Array.isArray(data.activeProcesses), 'activeProcesses should be an array');
      if (data.netIoKBps !== undefined) {
        assert.equal(typeof data.netIoKBps, 'number');
        assert.ok(Number.isFinite(data.netIoKBps) && (data.netIoKBps as number) >= 0);
      }
      if (data.diskIoKBps !== undefined) {
        assert.equal(typeof data.diskIoKBps, 'number');
        assert.ok(Number.isFinite(data.diskIoKBps) && (data.diskIoKBps as number) >= 0);
      }
    });

    await t.test('TS-08-02: GET/POST /api/fleet/security hides plaintext secrets and validates length', async () => {
      const getRes = await fetch(`${baseUrl}/api/fleet/security`);
      assert.equal(getRes.status, 200);
      const sec = (await getRes.json()) as Record<string, unknown>;
      assert.equal(sec.ok, true);
      assert.equal(sec.configured, true);
      assert.equal(typeof sec.fingerprint, 'string');
      assert.equal('siteSecret' in sec, false);

      const emptyPost = await fetch(`${baseUrl}/api/fleet/security`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(emptyPost.status, 400);

      const shortSecretPost = await fetch(`${baseUrl}/api/fleet/security`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteSecret: 'short' }),
      });
      assert.equal(shortSecretPost.status, 400);

      const toggleRes = await fetch(`${baseUrl}/api/fleet/security`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiverEnabled: false }),
      });
      assert.equal(toggleRes.status, 200);
      const updated = (await toggleRes.json()) as Record<string, unknown>;
      assert.equal(updated.receiverEnabled, false);
    });

    await t.test('TS-08-03: Demo license issuance endpoint is removed and verify rejects invalid keys', async () => {
      const testHwid = 'PC30-AABB-CCDD-EEFF';
      const issueRes = await fetch(`${baseUrl}/api/license/demo-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier: 'PRO', hwid: testHwid }),
      });
      assert.equal(issueRes.status, 404);

      const forgedKey = `PCR3-PRO-50-20271231-PC30AABBCCDDEEFF-${'A'.repeat(24)}`;
      const verifyBad = await fetch(`${baseUrl}/api/license/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: forgedKey, hwid: testHwid }),
      });
      assert.equal(verifyBad.status, 400);

      const verifyEmpty = await fetch(`${baseUrl}/api/license/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: '', hwid: testHwid }),
      });
      assert.equal(verifyEmpty.status, 400);
    });

    await t.test('TS-08-04: Fleet roster blocks SSRF/external IPs and supports LAN CRUD lifecycle', async () => {
      const blockedPublic = await fetch(`${baseUrl}/api/fleet/host`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip: '8.8.8.8', probeNow: false }),
      });
      assert.equal(blockedPublic.status, 400);

      const blockedMeta = await fetch(`${baseUrl}/api/fleet/host`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip: '169.254.169.254', probeNow: false }),
      });
      assert.equal(blockedMeta.status, 400);

      const addRes = await fetch(`${baseUrl}/api/fleet/host`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: '192.168.50.10',
          hostname: 'LAB-PC-10',
          mac: '00:11:22:33:44:55',
          probeNow: false,
        }),
      });
      assert.equal(addRes.status, 200);

      const rosterRes = await fetch(`${baseUrl}/api/fleet/roster`);
      assert.equal(rosterRes.status, 200);
      const roster = (await rosterRes.json()) as { ok: boolean; hosts: Array<{ ip: string; hostname: string }> };
      assert.equal(roster.ok, true);
      assert.ok(roster.hosts.some(h => h.ip === '192.168.50.10' && h.hostname === 'LAB-PC-10'));

      const delRes = await fetch(`${baseUrl}/api/fleet/host`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ips: ['192.168.50.10'] }),
      });
      assert.equal(delRes.status, 200);
      const afterDel = (await delRes.json()) as { ok: boolean; removed: number; hosts: Array<{ ip: string }> };
      assert.equal(afterDel.ok, true);
      assert.equal(afterDel.removed, 1);
      assert.equal(afterDel.hosts.some(h => h.ip === '192.168.50.10'), false);

      // When POWERCONTROLLER_MASTER_KEY is unset, masterKeyRequired is false and stray masterKey is rejected cleanly
      const secStatusRes = await fetch(`${baseUrl}/api/fleet/security`);
      const secStatus = (await secStatusRes.json()) as { masterKeyRequired?: boolean };
      assert.equal(secStatus.masterKeyRequired, false);
      const strayMasterRes = await fetch(`${baseUrl}/api/fleet/security`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteSecret: 'ValidRotatedSecret#1', masterKey: 'unexpected' }),
      });
      assert.equal(strayMasterRes.status, 400);
    });
  } finally {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise<void>(resolve => {
        const killTimer = setTimeout(() => {
          child?.kill('SIGKILL');
          resolve();
        }, 2000);
        child!.once('exit', () => {
          clearTimeout(killTimer);
          resolve();
        });
      });
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('TS-08-05: POWERCONTROLLER_MASTER_KEY enforces 403 rejection on missing/invalid operator confirm key', async () => {
  assert.ok(fs.existsSync(serverBundlePath), 'dist/server.cjs must exist before running API tests');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-api-master-test-'));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const masterKey = 'OperatorMasterConfirmKey_2026!';
  let child: ChildProcess | null = null;

  try {
    child = spawn(process.execPath, [serverBundlePath], {
      cwd: tmpDir,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        CUSTOM_PORT: String(port),
        POWERCONTROLLER_SUITE_DATA_DIR: tmpDir,
        POWERCONTROLLER_SITE_SECRET: '',
        POWERCONTROLLER_MASTER_KEY: masterKey,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForServer(baseUrl);

    const statusRes = await fetch(`${baseUrl}/api/fleet/security`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { masterKeyRequired?: boolean; fingerprint?: string };
    assert.equal(statusJson.masterKeyRequired, true);

    const missingMasterRes = await fetch(`${baseUrl}/api/fleet/security`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteSecret: 'NewRotatedSecret_9988' }),
    });
    assert.equal(missingMasterRes.status, 403);

    const wrongMasterRes = await fetch(`${baseUrl}/api/fleet/security`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteSecret: 'NewRotatedSecret_9988', masterKey: 'WrongMasterKey!' }),
    });
    assert.equal(wrongMasterRes.status, 403);

    const validMasterRes = await fetch(`${baseUrl}/api/fleet/security`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteSecret: 'NewRotatedSecret_9988', masterKey }),
    });
    assert.equal(validMasterRes.status, 200);
    const updatedJson = (await validMasterRes.json()) as { ok?: boolean; masterKeyRequired?: boolean; fingerprint?: string };
    assert.equal(updatedJson.ok, true);
    assert.equal(updatedJson.masterKeyRequired, true);
    assert.notEqual(updatedJson.fingerprint, statusJson.fingerprint);
  } finally {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise<void>(resolve => {
        const killTimer = setTimeout(() => {
          child?.kill('SIGKILL');
          resolve();
        }, 2000);
        child!.once('exit', () => {
          clearTimeout(killTimer);
          resolve();
        });
      });
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

