import type express from 'express';
import { validateCommercialLicenseKeyServer } from './licenseVerifier';
import type { OperatorRole } from './operatorAuth';
import { sanitizeText } from './networkUtils';
import { serverHwid } from './lanTransport';
import type { FleetRoutesContext } from './fleetRoutes';

function parseRole(raw: unknown): OperatorRole {
  if (raw === 'admin' || raw === 'operator' || raw === 'viewer') return raw;
  return 'operator';
}

export function registerFleetSecurityRoutes(router: express.Router, ctx: FleetRoutesContext): void {
  const {
    pendingQueue,
    securityManager,
    operatorAuth,
    auditLogger,
    updateRuntimeSiteSecret,
    refreshQueuedCounts,
    saveRosterToDisk,
    savePendingQueueToDisk,
    broadcastWsEvent,
  } = ctx;

  const setReceiverEnabled = (enabled: boolean) => securityManager.setReceiverEnabled(enabled);
  const getCommercialSigningSecret = () => securityManager.getCommercialSigningSecret();

  // Operator Auth & RBAC Endpoints
  router.get('/api/auth/status', (req, res) => {
    const enabled = operatorAuth.isEnabled();
    const session = operatorAuth.getSession(req);
    const masterKeyRequired = securityManager.isMasterKeyRequired();
    res.json({
      ok: true,
      authEnabled: enabled,
      setupRequired: !enabled,
      masterKeyRequired,
      user: session ? { username: session.username, role: session.role } : null,
    });
  });

  router.post('/api/auth/setup', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const providedMasterKey = typeof body.masterKey === 'string' ? body.masterKey.trim() : '';
    const masterKeyRequired = securityManager.isMasterKeyRequired();
    const masterKeyVerified = masterKeyRequired
      ? Boolean(providedMasterKey && securityManager.verifyMasterKey(providedMasterKey))
      : true;
    if (!operatorAuth.isEnabled() && masterKeyRequired && !masterKeyVerified) {
      auditLogger.record({
        actor: sanitizeText(username, 32, 'anonymous'),
        role: 'anonymous',
        action: 'auth.setup',
        targets: [],
        outcome: 'denied',
        detail: 'Invalid or missing POWERCONTROLLER_MASTER_KEY for initial admin setup',
        clientIp: req.ip,
      });
      res.status(403).json({
        ok: false,
        message: '초기 관리자 계정을 생성하려면 서버 POWERCONTROLLER_MASTER_KEY 확인 키가 필요합니다.',
      });
      return;
    }
    const result = operatorAuth.setupInitialAdmin(username, password, { masterKeyVerified });
    if (result.ok === false) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    auditLogger.record({
      actor: result.user.username,
      role: result.user.role,
      action: 'auth.setup',
      targets: [result.user.username],
      outcome: 'ok',
      detail: 'Initial administrator account claimed',
      clientIp: req.ip,
    });
    res.status(201).json({ ok: true, token: result.session.token, user: result.user });
  });

  router.post('/api/auth/login', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const result = operatorAuth.login(username, password);
    if (result.ok === false) {
      auditLogger.record({
        actor: sanitizeText(username, 32, 'unknown'),
        role: 'anonymous',
        action: 'auth.login',
        targets: [],
        outcome: 'denied',
        detail: 'Invalid credentials',
        clientIp: req.ip,
      });
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    auditLogger.record({
      actor: result.user.username,
      role: result.user.role,
      action: 'auth.login',
      targets: [],
      outcome: 'ok',
      detail: 'Operator session started',
      clientIp: req.ip,
    });
    res.json({ ok: true, token: result.session.token, user: result.user });
  });

  router.post('/api/auth/logout', (req, res) => {
    const actor = operatorAuth.getActorLabel(req);
    operatorAuth.logout(req);
    auditLogger.record({
      actor: actor.actor,
      role: actor.role,
      action: 'auth.logout',
      targets: [],
      outcome: 'ok',
      detail: 'Operator session ended',
      clientIp: req.ip,
    });
    res.json({ ok: true });
  });

  router.get('/api/auth/users', operatorAuth.requireRole('admin'), (_req, res) => {
    res.json({ ok: true, users: operatorAuth.listUsers() });
  });

  router.post('/api/auth/users', operatorAuth.requireRole('admin'), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role = parseRole(body.role);
    const actor = operatorAuth.getActorLabel(req);
    const result = operatorAuth.upsertUser(username, password, role);
    if (result.ok === false) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    auditLogger.record({
      actor: actor.actor,
      role: actor.role,
      action: 'auth.user_upsert',
      targets: [result.user.username],
      outcome: 'ok',
      detail: `Saved operator role=${result.user.role}`,
      clientIp: req.ip,
    });
    res.json({ ok: true, user: result.user, users: operatorAuth.listUsers() });
  });

  router.delete('/api/auth/users/:username', operatorAuth.requireRole('admin'), (req, res) => {
    const actor = operatorAuth.getActorLabel(req);
    const target = String(req.params.username || '');
    const result = operatorAuth.deleteUser(target, actor.actor);
    if (result.ok === false) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    auditLogger.record({
      actor: actor.actor,
      role: actor.role,
      action: 'auth.user_delete',
      targets: [target],
      outcome: 'ok',
      detail: 'Deleted operator account',
      clientIp: req.ip,
    });
    res.json({ ok: true, users: operatorAuth.listUsers() });
  });

  // Persistent Audit Log Endpoint
  router.get('/api/fleet/audit', operatorAuth.requireRole('viewer'), (req, res) => {
    const limit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 100;
    const action = typeof req.query.action === 'string' ? req.query.action : '';
    const items = auditLogger.query({ limit: Number.isFinite(limit) ? limit : 100, action });
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="fleet_audit_log.csv"');
      res.send(auditLogger.toCsv(items));
      return;
    }
    res.json({ ok: true, items });
  });

  router.get('/api/fleet/queue', (_req, res) => {
    refreshQueuedCounts();
    res.json({ ok: true, items: pendingQueue });
  });

  router.delete('/api/fleet/queue/:id', operatorAuth.requireRole('operator'), (req, res) => {
    const qid = sanitizeText(req.params.id, 64, '');
    const idx = pendingQueue.findIndex(item => item.queueId === qid);
    if (idx === -1) {
      res.status(404).json({ ok: false, message: '대기 명령을 찾을 수 없습니다.' });
      return;
    }
    const removed = pendingQueue[idx];
    pendingQueue.splice(idx, 1);
    refreshQueuedCounts();
    savePendingQueueToDisk();
    saveRosterToDisk();
    const actor = operatorAuth.getActorLabel(req);
    auditLogger.record({
      actor: actor.actor,
      role: actor.role,
      action: 'queue.cancel',
      targets: [removed.targetIp],
      outcome: 'ok',
      detail: `Cancelled queued command ${removed.summaryLabel}`,
      clientIp: req.ip,
    });
    broadcastWsEvent({ event: 'pending_queue_update', items: pendingQueue });
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, items: pendingQueue });
  });

  router.get('/api/fleet/security', (_req, res) => {
    res.json({
      ...securityManager.getStatusPayload(),
      ed25519LicenseConfigured: Boolean((process.env.POWERCONTROLLER_LICENSE_PUBLIC_KEY || '').trim()),
      authEnabled: operatorAuth.isEnabled(),
    });
  });

  router.post('/api/fleet/security', operatorAuth.requireRole('admin'), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const hasSecret = typeof body.siteSecret === 'string' && body.siteSecret.trim().length > 0;
    const hasReceiver = typeof body.receiverEnabled === 'boolean';

    if (!hasSecret && !hasReceiver) {
      res.status(400).json({ ok: false, message: '변경할 Site Secret 또는 수신 설정이 필요합니다.' });
      return;
    }

    if (hasSecret) {
      const providedMasterKey = typeof body.masterKey === 'string' ? body.masterKey.trim() : '';
      if (securityManager.isMasterKeyRequired()) {
        if (!providedMasterKey || !securityManager.verifyMasterKey(providedMasterKey)) {
          res.status(403).json({
            ok: false,
            message: '관리자 확인 키가 올바르지 않습니다.',
          });
          return;
        }
      } else if (providedMasterKey.length > 0) {
        res.status(400).json({
          ok: false,
          message:
            '서버에 POWERCONTROLLER_MASTER_KEY가 설정되지 않아 관리자 확인 키를 검증할 수 없습니다. 입력란을 비우거나 서버 환경변수를 설정하세요.',
        });
        return;
      }

      const nextSecret = sanitizeText(body.siteSecret, 128, '');
      if (nextSecret.length < 8) {
        res.status(400).json({ ok: false, message: 'Site Secret은 최소 8자 이상이어야 합니다.' });
        return;
      }
      updateRuntimeSiteSecret(nextSecret);
    }
    if (hasReceiver) {
      setReceiverEnabled(Boolean(body.receiverEnabled));
    }

    const actor = operatorAuth.getActorLabel(req);
    if (hasSecret) {
      auditLogger.record({
        actor: actor.actor,
        role: actor.role,
        action: 'security.rotate_secret',
        targets: [],
        outcome: 'ok',
        detail: 'Rotated Site Secret',
        clientIp: req.ip,
      });
    }
    if (hasReceiver) {
      auditLogger.record({
        actor: actor.actor,
        role: actor.role,
        action: 'security.receiver_toggle',
        targets: [],
        outcome: 'ok',
        detail: `Set receiverEnabled=${Boolean(body.receiverEnabled)}`,
        clientIp: req.ip,
      });
    }

    res.json({
      ...securityManager.getStatusPayload(),
      ed25519LicenseConfigured: Boolean((process.env.POWERCONTROLLER_LICENSE_PUBLIC_KEY || '').trim()),
      authEnabled: operatorAuth.isEnabled(),
    });
  });

  router.post('/api/license/verify', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawKey = sanitizeText(body.licenseKey, 512, '');
    const hwid = sanitizeText(body.hwid, 64, serverHwid());
    const license = validateCommercialLicenseKeyServer(rawKey, hwid, getCommercialSigningSecret());
    res.status(license.valid ? 200 : 400).json({ ok: license.valid, license, message: license.statusMessage });
  });
}
