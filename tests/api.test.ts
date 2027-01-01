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

test('TS-08-06: Operator RBAC auth, audit log CSV, WOL diagnostics, and verify-state endpoints', async () => {
  assert.ok(fs.existsSync(serverBundlePath), 'dist/server.cjs must exist before running API tests');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-api-rbac-test-'));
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
        POWERCONTROLLER_MASTER_KEY: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForServer(baseUrl);

    // 1. Initial auth status requires first-run setup
    const initStatus = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(initStatus.status, 200);
    const initJson = (await initStatus.json()) as { authEnabled: boolean; setupRequired: boolean };
    assert.equal(initJson.authEnabled, false);
    assert.equal(initJson.setupRequired, true);

    // 2. WOL diagnose works and flags missing MAC + cross-VLAN warning
    const diagRes = await fetch(`${baseUrl}/api/fleet/wol/diagnose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targets: [
          { ip: '192.168.10.20', mac: '' },
          { ip: '10.99.88.77', mac: '00:11:22:33:44:55' },
        ],
      }),
    });
    assert.equal(diagRes.status, 200);
    const diagJson = (await diagRes.json()) as {
      ok: boolean;
      total: number;
      missingMacCount: number;
      crossVlanCount: number;
      checklist: string[];
    };
    assert.equal(diagJson.ok, true);
    assert.equal(diagJson.total, 2);
    assert.equal(diagJson.missingMacCount, 1);
    assert.ok(Array.isArray(diagJson.checklist) && diagJson.checklist.length >= 2);

    // 3. First-run admin setup enables RBAC and locks repeat setup
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin1', password: 'StrongPassword!123' }),
    });
    assert.equal(setupRes.status, 201);
    const setupJson = (await setupRes.json()) as { ok: boolean; token: string; user: { username: string; role: string } };
    assert.equal(setupJson.ok, true);
    assert.equal(setupJson.user.role, 'admin');
    const adminToken = setupJson.token;

    const repeatSetup = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'attacker', password: 'StrongPassword!123' }),
    });
    assert.equal(repeatSetup.status, 409);

    // 4. Unauthenticated mutations now return 401
    const unauthDispatch = await fetch(`${baseUrl}/api/fleet/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targets: ['127.0.0.1'], cmd: 'alarm' }),
    });
    assert.equal(unauthDispatch.status, 401);

    for (const [routePath, payload] of [
      ['/api/fleet/scan', { startIp: '127.0.0.1', endIp: '127.0.0.1' }],
      ['/api/fleet/discover', { timeoutMs: 200 }],
      ['/api/fleet/pair', { targetIp: '127.0.0.1', port: 9988 }],
    ] as const) {
      const res = await fetch(`${baseUrl}${routePath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 401, `Expected 401 unauthenticated for ${routePath}`);
    }

    // 5. Admin creates a viewer user; viewer can verify-state & read audit, but cannot dispatch/scan/discover/pair (403)
    const createViewer = await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ username: 'viewer1', password: 'ViewerPassword!123', role: 'viewer' }),
    });
    assert.equal(createViewer.status, 200);

    const viewerLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'viewer1', password: 'ViewerPassword!123' }),
    });
    assert.equal(viewerLogin.status, 200);
    const viewerToken = ((await viewerLogin.json()) as { token: string }).token;

    const viewerDispatch = await fetch(`${baseUrl}/api/fleet/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ targets: ['127.0.0.1'], cmd: 'alarm' }),
    });
    assert.equal(viewerDispatch.status, 403);

    for (const [routePath, payload] of [
      ['/api/fleet/scan', { startIp: '127.0.0.1', endIp: '127.0.0.1' }],
      ['/api/fleet/discover', { timeoutMs: 200 }],
      ['/api/fleet/pair', { targetIp: '127.0.0.1', port: 9988 }],
    ] as const) {
      const res = await fetch(`${baseUrl}${routePath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${viewerToken}`,
        },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 403, `Expected 403 for viewer on ${routePath}`);
    }

    const verifyEmpty = await fetch(`${baseUrl}/api/fleet/verify-state`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ targets: [], expectedState: 'offline' }),
    });
    assert.equal(verifyEmpty.status, 400);

    const verifyRes = await fetch(`${baseUrl}/api/fleet/verify-state`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ targets: ['127.0.0.1'], expectedState: 'offline' }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as { ok: boolean; expectedState: string; total: number };
    assert.equal(verifyJson.ok, true);
    assert.equal(verifyJson.expectedState, 'offline');
    assert.equal(verifyJson.total, 1);

    // 6. Audit log JSON & CSV endpoints return entries
    const auditRes = await fetch(`${baseUrl}/api/fleet/audit?limit=20`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as { ok: boolean; items: unknown[] };
    assert.equal(auditJson.ok, true);
    assert.ok(Array.isArray(auditJson.items) && auditJson.items.length >= 2);

    const auditCsvRes = await fetch(`${baseUrl}/api/fleet/audit?format=csv`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditCsvRes.status, 200);
    const auditCsv = await auditCsvRes.text();
    assert.ok(auditCsv.includes('timestamp,actor,role,action,outcome,targets,detail,clientIp'));

    // 7. Logout invalidates token
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await fetch(`${baseUrl}/api/fleet/audit`, {
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    assert.equal(afterLogout.status, 401);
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

test('TS-08-07: POWERCONTROLLER_MASTER_KEY allows initial RBAC admin bootstrap via verified masterKey and rejects missing/wrong key', async () => {
  assert.ok(fs.existsSync(serverBundlePath), 'dist/server.cjs must exist before running API tests');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-api-master-bootstrap-'));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const masterKey = 'BootstrapMasterKey_2026!';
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

    const statusRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      authEnabled: boolean;
      setupRequired: boolean;
      masterKeyRequired?: boolean;
    };
    assert.equal(statusJson.authEnabled, false);
    assert.equal(statusJson.setupRequired, true);
    assert.equal(statusJson.masterKeyRequired, true);

    const missingKeyRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin1', password: 'StrongPassword!123' }),
    });
    assert.equal(missingKeyRes.status, 403);

    const wrongKeyRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin1',
        password: 'StrongPassword!123',
        masterKey: 'WrongMasterKey_999!',
      }),
    });
    assert.equal(wrongKeyRes.status, 403);

    const validKeyRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin1',
        password: 'StrongPassword!123',
        masterKey,
      }),
    });
    assert.equal(validKeyRes.status, 201);
    const validJson = (await validKeyRes.json()) as {
      ok: boolean;
      token: string;
      user: { username: string; role: string };
    };
    assert.equal(validJson.ok, true);
    assert.equal(validJson.user.username, 'admin1');
    assert.equal(validJson.user.role, 'admin');
    assert.ok(typeof validJson.token === 'string' && validJson.token.length > 10);

    const afterStatusRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(afterStatusRes.status, 200);
    const afterStatusJson = (await afterStatusRes.json()) as {
      authEnabled: boolean;
      setupRequired: boolean;
      masterKeyRequired?: boolean;
    };
    assert.equal(afterStatusJson.authEnabled, true);
    assert.equal(afterStatusJson.setupRequired, false);
    assert.equal(afterStatusJson.masterKeyRequired, true);

    const repeatRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'attacker',
        password: 'StrongPassword!123',
        masterKey,
      }),
    });
    assert.equal(repeatRes.status, 409);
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



