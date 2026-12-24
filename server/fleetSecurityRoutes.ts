import type express from 'express';
import {
  issueCommercialDemoKeyServer,
  validateCommercialLicenseKeyServer,
} from './licenseVerifier';
import { sanitizeText } from './networkUtils';
import { serverHwid } from './lanTransport';
import type { FleetRoutesContext } from './fleetRoutes';

export function registerFleetSecurityRoutes(router: express.Router, ctx: FleetRoutesContext): void {
  const {
    pendingQueue,
    securityManager,
    updateRuntimeSiteSecret,
    refreshQueuedCounts,
    saveRosterToDisk,
    savePendingQueueToDisk,
    broadcastWsEvent,
  } = ctx;

  const setReceiverEnabled = (enabled: boolean) => securityManager.setReceiverEnabled(enabled);
  const getCommercialSigningSecret = () => securityManager.getCommercialSigningSecret();

  router.get('/api/fleet/queue', (_req, res) => {
    refreshQueuedCounts();
    res.json({ ok: true, items: pendingQueue });
  });

  router.delete('/api/fleet/queue/:id', (req, res) => {
    const qid = sanitizeText(req.params.id, 64, '');
    const idx = pendingQueue.findIndex(item => item.queueId === qid);
    if (idx === -1) {
      res.status(404).json({ ok: false, message: '대기 명령을 찾을 수 없습니다.' });
      return;
    }
    pendingQueue.splice(idx, 1);
    refreshQueuedCounts();
    savePendingQueueToDisk();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'pending_queue_update', items: pendingQueue });
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, items: pendingQueue });
  });

  router.get('/api/fleet/security', (_req, res) => {
    res.json(securityManager.getStatusPayload());
  });

  router.post('/api/fleet/security', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const hasSecret = typeof body.siteSecret === 'string' && body.siteSecret.trim().length > 0;
    const hasReceiver = typeof body.receiverEnabled === 'boolean';

    if (!hasSecret && !hasReceiver) {
      res.status(400).json({ ok: false, message: '변경할 Site Secret 또는 수신 설정이 필요합니다.' });
      return;
    }

    if (hasSecret) {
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

    res.json(securityManager.getStatusPayload());
  });

  router.post('/api/license/verify', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawKey = sanitizeText(body.licenseKey, 256, '');
    const hwid = sanitizeText(body.hwid, 64, serverHwid());
    const license = validateCommercialLicenseKeyServer(rawKey, hwid, getCommercialSigningSecret());
    res.status(license.valid ? 200 : 400).json({ ok: license.valid, license, message: license.statusMessage });
  });

  router.post('/api/license/demo-key', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const tierRaw = sanitizeText(body.tier, 24, 'PRO');
    const hwid = sanitizeText(body.hwid, 64, serverHwid());
    const issued = issueCommercialDemoKeyServer(tierRaw, hwid, getCommercialSigningSecret());
    if (!issued.ok) {
      res.status(400).json(issued);
      return;
    }
    res.json(issued);
  });
}
