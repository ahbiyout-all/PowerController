import crypto from 'crypto';
import dgram from 'dgram';
import express from 'express';
import {
  issueCommercialDemoKeyServer,
  validateCommercialLicenseKeyServer,
} from './licenseVerifier';
import type { createRuntimeSecurityManager } from './systemSecurity';
import {
  expandIpv4Range,
  isAllowedLanIpv4,
  isValidIpv4,
  normalizeMac,
  parsePort,
  sanitizeText,
  sendWolUdpPacket,
} from './networkUtils';
import {
  computeEcdhP256SharedSecretHex,
  computePairingSasCode,
  generateEcdhP256,
} from './pairingCrypto';
import {
  normalizeRemoteRulesArray,
  type PendingCommandEntry,
  type RemoteScheduleRule,
} from './fleetStoreHelpers';
import {
  detectLocalInterface,
  enumerateSubnetBroadcasts,
  lookupArpTable,
  probeTcpPort,
  resolveHostnameSafe,
  runPool,
  sendRawTcpJson,
  serverHwid,
} from './lanTransport';
import type {
  ActiveTcpSession,
  LanListenersController,
  OutgoingPairingSession,
  ServerFleetHost,
} from './lanListeners';

export interface TcpCommandV3Ack {
  ok: boolean;
  latencyMs?: number;
  message: string;
  ackJson?: Record<string, unknown>;
}

export interface FleetRoutesContext {
  defaultTcpPort: number;
  defaultBeaconPort: number;
  fleetRoster: Map<string, ServerFleetHost>;
  pendingQueue: PendingCommandEntry[];
  pairingSessions: Map<string, OutgoingPairingSession>;
  cachedRulesByIp: Map<string, RemoteScheduleRule[]>;
  activeSessions: Map<string, ActiveTcpSession>;
  securityManager: ReturnType<typeof createRuntimeSecurityManager>;
  updateRuntimeSiteSecret: (nextSecret: string) => void;
  lanListeners: LanListenersController;
  refreshQueuedCounts: () => void;
  saveRosterToDisk: () => void;
  savePendingQueueToDisk: () => void;
  enqueuePendingCommand: (
    targetIp: string,
    targetPort: number,
    targetHwid: string,
    kind: string,
    cmd: string,
    summaryLabel: string,
    payloadObj: Record<string, unknown>,
    ttlSec?: number
  ) => PendingCommandEntry;
  sendSessionFrame: (ip: string, payloadObj: Record<string, unknown>) => boolean;
  sendTcpCommandV3: (
    ip: string,
    port: number,
    payloadObj: Record<string, unknown>,
    siteSecret: string,
    timeoutMs?: number
  ) => Promise<TcpCommandV3Ack>;
  broadcastWsEvent: (payload: Record<string, unknown>) => void;
  flushPendingQueueForHost: (ip: string, hwid?: string) => Promise<void>;
}

/**
 * Builds the Express Router containing all Fleet Control Tower (/api/fleet/*)
 * and commercial HWID licensing (/api/license/*) endpoints.
 */
export function createFleetRouter(ctx: FleetRoutesContext): express.Router {
  const router = express.Router();
  const {
    defaultTcpPort,
    defaultBeaconPort,
    fleetRoster,
    pendingQueue,
    pairingSessions,
    cachedRulesByIp,
    activeSessions,
    securityManager,
    updateRuntimeSiteSecret,
    lanListeners,
    refreshQueuedCounts,
    saveRosterToDisk,
    savePendingQueueToDisk,
    enqueuePendingCommand,
    sendSessionFrame,
    sendTcpCommandV3,
    broadcastWsEvent,
    flushPendingQueueForHost,
  } = ctx;

  const getRuntimeSiteSecret = () => securityManager.getRuntimeSiteSecret();
  const setReceiverEnabled = (enabled: boolean) => securityManager.setReceiverEnabled(enabled);
  const getCommercialSigningSecret = () => securityManager.getCommercialSigningSecret();

  router.get('/api/fleet/roster', (_req, res) => {
    refreshQueuedCounts();
    const listenerStatus = lanListeners.getStatus();
    res.json({
      ok: true,
      count: fleetRoster.size,
      hosts: Array.from(fleetRoster.values()),
      localInterface: detectLocalInterface(),
      beaconListenerActive: listenerStatus.beaconListenerActive,
      beaconPort: defaultBeaconPort,
      tcpPort: listenerStatus.activePairingPort,
      sessionPort: listenerStatus.activeSessionPort,
      sessionCount: activeSessions.size,
      samePcAnchorActive: securityManager.isSamePcAnchorActive(),
    });
  });

  router.post('/api/fleet/discover', async (req, res) => {
    const nic = detectLocalInterface();
    const body = (req.body || {}) as Record<string, unknown>;
    const port = parsePort(body.port, defaultTcpPort);
    const probePayload = {
      proto_ver: '3.0',
      pairing_op: 'lan_discover',
      scheduler_ip: nic.ip,
      scheduler_hwid: serverHwid(),
    };

    const udpFound = new Map<string, Record<string, unknown>>();
    await new Promise<void>(resolve => {
      let sock: dgram.Socket | null = null;
      try {
        sock = dgram.createSocket('udp4');
        sock.on('error', () => {
          try { sock?.close(); } catch {}
          resolve();
        });
        sock.on('message', (msg, rinfo) => {
          if (!isAllowedLanIpv4(rinfo.address)) return;
          try {
            const ackJson = JSON.parse(msg.toString('utf8')) as Record<string, unknown>;
            if (ackJson.pairing_op !== 'lan_discover_ack') return;
            const appRole = sanitizeText(ackJson.app_role, 24, '');
            const hwid = sanitizeText(ackJson.hwid, 32, '');
            if (appRole === 'scheduler') return;
            if (appRole !== 'client' && hwid === serverHwid() && rinfo.address !== '127.0.0.1') return;
            udpFound.set(rinfo.address, {
              ip: rinfo.address,
              port: parsePort(ackJson.tcp_port, port),
              hwid,
              hostname: sanitizeText(ackJson.hostname, 64, rinfo.address),
              mac: normalizeMac(ackJson.mac) || '',
              paired: Boolean(ackJson.paired),
              same_pc_linked: Boolean(ackJson.same_pc_linked),
              latency_ms: 1,
            });
          } catch {
            // Ignore malformed UDP ACK
          }
        });
        sock.bind(0, () => {
          try { sock?.setBroadcast(true); } catch {}
          const buf = Buffer.from(JSON.stringify(probePayload), 'utf8');
          for (const sn of enumerateSubnetBroadcasts()) {
            sock?.send(buf, defaultBeaconPort, sn.broadcastIp);
          }
          setTimeout(() => {
            try { sock?.close(); } catch {}
            resolve();
          }, 320);
        });
      } catch {
        resolve();
      }
    });

    const candidateSet = new Set<string>(['127.0.0.1']);
    if (isAllowedLanIpv4(nic.ip) && nic.ip !== '127.0.0.1') {
      const prefix = nic.ip.split('.').slice(0, 3).join('.');
      for (const ip of expandIpv4Range(`${prefix}.1`, `${prefix}.254`, 254)) {
        candidateSet.add(ip);
      }
    }
    for (const ip of fleetRoster.keys()) {
      if (isAllowedLanIpv4(ip)) candidateSet.add(ip);
    }

    const candidates = Array.from(candidateSet);
    const arp = await lookupArpTable();
    const foundMap = new Map<string, Record<string, unknown>>();
    for (const [ip, item] of udpFound.entries()) {
      foundMap.set(ip, { ...item, mac: item.mac || arp.get(ip) || '' });
    }
    await runPool(candidates, 32, async ip => {
      const probe = await probeTcpPort(ip, port, 280);
      if (!probe.reachable) return;
      const ack = await sendRawTcpJson(ip, port, probePayload, 900);
      if (ack.ok && ack.ackJson && ack.ackJson.pairing_op === 'lan_discover_ack') {
        const appRole = sanitizeText(ack.ackJson.app_role, 24, '');
        const hwid = sanitizeText(ack.ackJson.hwid, 32, '');
        if (appRole === 'scheduler') return;
        if (appRole !== 'client' && hwid === serverHwid() && ip !== '127.0.0.1') return;
        foundMap.set(ip, {
          ip,
          port: parsePort(ack.ackJson.tcp_port, port),
          hwid,
          hostname: sanitizeText(ack.ackJson.hostname, 64, ip),
          mac: normalizeMac(ack.ackJson.mac) || arp.get(ip) || '',
          paired: Boolean(ack.ackJson.paired),
          same_pc_linked: Boolean(ack.ackJson.same_pc_linked),
          latency_ms: probe.latencyMs,
        });
      }
    });

    res.json({ ok: true, agents: Array.from(foundMap.values()) });
  });

  router.post('/api/fleet/pair', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawIp = body.targetIp ?? body.target_ip ?? body.ip;
    if (!isAllowedLanIpv4(rawIp)) {
      res.status(400).json({ ok: false, message: '사설 LAN / 루프백 IPv4 주소만 페어링할 수 있습니다.' });
      return;
    }
    const targetIp = rawIp.trim();
    const targetPort = parsePort(body.port, defaultTcpPort);
    const nic = detectLocalInterface();
    const advIp = targetIp === '127.0.0.1' ? '127.0.0.1' : nic.ip;
    const { ecdh, publicKeyHex } = generateEcdhP256();
    const reqId = `pair-${crypto.randomBytes(8).toString('hex')}`;

    const listenerStatus = lanListeners.getStatus();
    const pairPayload = {
      proto_ver: '3.0',
      pairing_op: 'pair_request',
      req_id: reqId,
      scheduler_ip: advIp,
      scheduler_port: listenerStatus.activePairingPort,
      scheduler_session_port: listenerStatus.activeSessionPort,
      scheduler_hwid: serverHwid(),
      scheduler_hostname: nic.hostname,
      pubkey_hex: publicKeyHex,
    };

    const resp = await sendRawTcpJson(targetIp, targetPort, pairPayload, 2600);
    if (!resp.ok || !resp.ackJson) {
      res.status(502).json({ ok: false, message: resp.message || '대상 PC가 연결 요청에 응답하지 않았습니다.' });
      return;
    }

    const clientPub = sanitizeText(resp.ackJson.client_pubkey_hex, 200, '');
    const clientHwid = sanitizeText(resp.ackJson.client_hwid, 64, '');
    const clientHostname = sanitizeText(resp.ackJson.client_hostname, 64, targetIp);
    const sharedX = computeEcdhP256SharedSecretHex(ecdh, clientPub);
    if (!sharedX || !clientHwid) {
      res.status(400).json({ ok: false, message: '클라이언트의 ECDH P-256 공개키 검증에 실패했습니다.' });
      return;
    }
    const sasCode = computePairingSasCode(publicKeyHex, clientPub, serverHwid(), clientHwid);
    const now = Math.floor(Date.now() / 1000);
    const sess: OutgoingPairingSession = {
      reqId,
      targetIp,
      targetPort,
      clientHwid,
      clientHostname,
      clientPubkeyHex: clientPub,
      sasCode,
      status: 'awaiting_approval',
      ecdh,
      createdUtc: now,
      expiresUtc: now + 180,
    };
    pairingSessions.set(reqId, sess);
    broadcastWsEvent({ event: 'pairing_update', req_id: reqId, target_ip: targetIp, status: 'awaiting_approval', sas_code: sasCode });

    res.json({
      ok: true,
      req_id: reqId,
      target_ip: targetIp,
      client_hwid: clientHwid,
      client_hostname: clientHostname,
      sas_code: sasCode,
      status: 'awaiting_approval',
    });
  });

  router.get('/api/fleet/pairing-requests', (_req, res) => {
    const now = Math.floor(Date.now() / 1000);
    const list = [];
    for (const s of pairingSessions.values()) {
      if (s.status === 'awaiting_approval' && now > s.expiresUtc) {
        s.status = 'expired';
      }
      list.push({
        req_id: s.reqId,
        target_ip: s.targetIp,
        client_hwid: s.clientHwid,
        client_hostname: s.clientHostname,
        sas_code: s.sasCode,
        status: s.status,
      });
    }
    res.json({ ok: true, sessions: list });
  });

  router.post('/api/fleet/rules', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (!isAllowedLanIpv4(body.ip)) {
      res.status(400).json({ ok: false, message: '유효한 LAN IPv4 주소가 필요합니다.' });
      return;
    }
    const ip = body.ip.trim();
    const port = parsePort(body.port, fleetRoster.get(ip)?.port || defaultTcpPort);
    const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

    const ack = await sendTcpCommandV3(ip, port, { type: 'rules_query' }, secret, 1800);
    if (ack.ok && ack.ackJson) {
      const rules = normalizeRemoteRulesArray(ack.ackJson.rules);
      cachedRulesByIp.set(ip, rules);
      res.json({ ok: true, ip, rules });
      return;
    }
    if (sendSessionFrame(ip, { type: 'rules_query' })) {
      res.json({ ok: true, ip, rules: cachedRulesByIp.get(ip) || [], via: 'session' });
      return;
    }
    res.json({ ok: false, offline: true, ip, rules: cachedRulesByIp.get(ip) || [], message: ack.message });
  });

  router.post('/api/fleet/rules/sync', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (!isAllowedLanIpv4(body.ip)) {
      res.status(400).json({ ok: false, message: '유효한 LAN IPv4 주소가 필요합니다.' });
      return;
    }
    const ip = body.ip.trim();
    const port = parsePort(body.port, fleetRoster.get(ip)?.port || defaultTcpPort);
    const op = sanitizeText(body.op, 16, 'replace');
    const ruleId = sanitizeText(body.ruleId ?? body.rule_id, 48, '');
    const enabled = typeof body.enabled === 'boolean' ? body.enabled : true;
    const queueIfOffline = body.queueIfOffline !== false;
    const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

    const wireRules = Array.isArray(body.rules)
      ? body.rules.slice(0, 32).map((item: unknown) => {
          const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            id: sanitizeText(r.id, 48, `net-${crypto.randomBytes(3).toString('hex')}`),
            rule_name: sanitizeText(r.ruleName ?? r.rule_name ?? r.label, 64, 'Remote Rule'),
            cmd: sanitizeText(r.cmd ?? r.mode, 24, 'alarm'),
            schedule_time: sanitizeText(r.scheduleTime ?? r.schedule_time ?? r.time, 8, '18:00'),
            days_csv: sanitizeText(r.daysCsv ?? r.days_csv, 32, '0,1,2,3,4,5,6'),
            enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
            force_close: typeof r.forceClose === 'boolean' ? r.forceClose : typeof r.force_close === 'boolean' ? r.force_close : true,
          };
        })
      : undefined;

    const payloadObj: Record<string, unknown> = {
      type: 'rules_sync',
      op,
      enabled,
      ...(ruleId ? { rule_id: ruleId } : {}),
      ...(wireRules ? { rules: wireRules } : {}),
      ...(body.ruleName ? { rule_name: sanitizeText(body.ruleName, 64, '') } : {}),
      ...(body.cmd ? { cmd: sanitizeText(body.cmd, 24, 'alarm') } : {}),
      ...(body.time ? { time: sanitizeText(body.time, 8, '18:00') } : {}),
      ...(typeof body.days_csv === 'string' || typeof body.daysCsv === 'string'
        ? { days_csv: sanitizeText(body.days_csv ?? body.daysCsv, 32, '0,1,2,3,4,5,6') }
        : {}),
      ...(typeof body.force_close === 'boolean' || typeof body.forceClose === 'boolean'
        ? { force_close: Boolean(body.force_close ?? body.forceClose) }
        : {}),
    };

    if (sendSessionFrame(ip, payloadObj)) {
      const existing = fleetRoster.get(ip);
      let updatedRules = cachedRulesByIp.get(ip) || [];
      if (op === 'replace' && Array.isArray(wireRules)) {
        updatedRules = normalizeRemoteRulesArray(wireRules);
      } else if (op === 'toggle' && ruleId) {
        updatedRules = updatedRules.map(r => (r.id === ruleId ? { ...r, enabled } : r));
      } else if (op === 'delete' && ruleId) {
        updatedRules = updatedRules.filter(r => r.id !== ruleId);
      } else if (op === 'upsert') {
        if (Array.isArray(wireRules) && wireRules.length > 0) {
          const nextList = [...updatedRules];
          for (const nr of normalizeRemoteRulesArray(wireRules)) {
            const idx = nextList.findIndex(r => r.id === nr.id || (r.ruleName === nr.ruleName && r.scheduleTime === nr.scheduleTime));
            if (idx >= 0) nextList[idx] = nr;
            else nextList.push(nr);
          }
          updatedRules = nextList;
        } else if (payloadObj.rule_name) {
          const nr: RemoteScheduleRule = {
            id: ruleId || `net-${crypto.randomBytes(3).toString('hex')}`,
            ruleName: String(payloadObj.rule_name),
            cmd: String(payloadObj.cmd || 'alarm'),
            scheduleTime: String(payloadObj.time || '18:00'),
            daysCsv: sanitizeText(payloadObj.days_csv, 32, '0,1,2,3,4,5,6'),
            enabled,
            forceClose: typeof payloadObj.force_close === 'boolean' ? payloadObj.force_close : true,
          };
          updatedRules = [...updatedRules, nr];
        }
      }
      cachedRulesByIp.set(ip, updatedRules);
      if (existing) {
        existing.rulesCount = updatedRules.length;
        existing.lastAck = 'Rules Synced (Session)';
        fleetRoster.set(ip, existing);
        saveRosterToDisk();
        broadcastWsEvent({ event: 'device_rules', ip, rules: updatedRules });
        broadcastWsEvent({ event: 'fleet_update' });
      }
      res.json({ ok: true, queued: false, via: 'session', rules: updatedRules });
      return;
    }
    const ack = await sendTcpCommandV3(ip, port, payloadObj, secret, 2000);
    if (ack.ok) {
      let outRules = ack.ackJson ? normalizeRemoteRulesArray(ack.ackJson.rules) : [];
      if (outRules.length === 0 && op === 'replace' && Array.isArray(wireRules)) {
        outRules = normalizeRemoteRulesArray(wireRules);
      }
      if (outRules.length > 0 || op === 'replace' || op === 'delete') {
        cachedRulesByIp.set(ip, outRules);
      }
      const existing = fleetRoster.get(ip);
      if (existing) {
        if (ack.ackJson && typeof ack.ackJson.rules_count === 'number') {
          existing.rulesCount = ack.ackJson.rules_count;
        } else if (op === 'replace' && Array.isArray(wireRules)) {
          existing.rulesCount = outRules.length;
        }
        existing.lastAck = 'Rules Synced';
        fleetRoster.set(ip, existing);
        saveRosterToDisk();
        broadcastWsEvent({ event: 'device_rules', ip, rules: outRules });
        broadcastWsEvent({ event: 'fleet_update' });
      }
      res.json({ ok: true, queued: false, via: 'tcp', rules: outRules });
      return;
    }
    if (queueIfOffline) {
      const hwid = fleetRoster.get(ip)?.hwid || '';
      const entry = enqueuePendingCommand(ip, port, hwid, 'rules_sync', op, `규칙 동기화 (${op})`, payloadObj);
      res.json({ ok: true, queued: true, queue_id: entry.queueId, message: '오프라인 대기열에 규칙 동기화가 예약되었습니다.' });
      return;
    }
    res.status(502).json({ ok: false, message: ack.message });
  });

  router.post('/api/fleet/timer-control', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawList = Array.isArray(body.targets) ? body.targets : body.ip ? [body.ip] : [];
    const rawIps = rawList.map(t =>
      typeof t === 'string' ? t : t && typeof t === 'object' && 'ip' in t && typeof (t as { ip?: unknown }).ip === 'string' ? (t as { ip: string }).ip : ''
    );
    if (rawIps.some(t => t.trim().length > 0 && !isAllowedLanIpv4(t))) {
      res.status(400).json({ ok: false, message: '허용되지 않은 IPv4 대역이 포함되어 차단되었습니다.' });
      return;
    }
    const targets = rawIps.filter(isAllowedLanIpv4).map(ip => ip.trim()).slice(0, 254);
    if (targets.length === 0) {
      res.status(400).json({ ok: false, message: '제어 대상 PC가 없습니다.' });
      return;
    }
    const action = sanitizeText(body.action, 16, 'pause');
    const minutes = typeof body.minutes === 'number' && body.minutes > 0 ? Math.min(1440, Math.floor(body.minutes)) : 0;
    const cmd = sanitizeText(body.cmd, 24, 'shutdown');
    const queueIfOffline = Boolean(body.queueIfOffline);
    const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

    const payloadObj: Record<string, unknown> = {
      type: 'timer_control',
      action,
      ...(minutes > 0 ? { minutes } : {}),
      ...(cmd ? { cmd } : {}),
    };

    let delivered = 0;
    let queued = 0;
    await runPool(targets, 24, async ip => {
      const existing = fleetRoster.get(ip);
      const port = existing?.port || defaultTcpPort;
      let ok = sendSessionFrame(ip, payloadObj);
      if (!ok) {
        const ack = await sendTcpCommandV3(ip, port, payloadObj, secret, 1600);
        ok = ack.ok;
      }
      if (ok) {
        delivered += 1;
        if (existing) {
          if (action === 'pause') existing.timerPaused = true;
          else if (action === 'resume') existing.timerPaused = false;
          else if (action === 'cancel') {
            existing.timerRunning = false;
            existing.timerPaused = false;
            existing.remainingSeconds = 0;
          }
          fleetRoster.set(ip, existing);
        }
      } else if (queueIfOffline) {
        enqueuePendingCommand(ip, port, existing?.hwid || '', 'timer_control', action, `타이머 제어 (${action})`, payloadObj, 1800);
        queued += 1;
      }
    });
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, delivered, queued, hosts: Array.from(fleetRoster.values()) });
  });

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

  // Runtime site security & commercial license endpoints (never leaks stored secrets)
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

  router.post('/api/fleet/host', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (!isAllowedLanIpv4(body.ip)) {
      res.status(400).json({ ok: false, message: '사설 LAN / 루프백 IPv4 주소만 허용됩니다 (외부 IP 및 링크로컬 메타데이터 대역 차단).' });
      return;
    }
    const ip = body.ip.trim();
    const port = parsePort(body.port, defaultTcpPort);
    const existing = fleetRoster.get(ip);
    const arp = await lookupArpTable();
    const mac = normalizeMac(body.mac) || existing?.mac || arp.get(ip) || '';
    let hostname = sanitizeText(body.hostname, 64, existing?.hostname || '');
    if (!hostname) {
      hostname = (await resolveHostnameSafe(ip)) || ip;
    }

    let status: 'online' | 'offline' | 'failed' = existing?.status || 'offline';
    let latencyMs = existing?.latencyMs;
    let lastAck = existing?.lastAck || 'Registered';
    let lastError = existing?.lastError;
    let rulesCount = existing?.rulesCount ?? 0;
    let timerRunning = existing?.timerRunning ?? false;
    let timerPaused = existing?.timerPaused ?? false;
    let remainingSeconds = existing?.remainingSeconds ?? 0;
    let activeMode = existing?.activeMode;
    let hwid = existing?.hwid || '';
    let tier = existing?.tier || 'TRIAL';
    let paired = existing?.paired ?? false;
    let samePcLinked = existing?.samePcLinked ?? false;
    let sessionConnected = activeSessions.has(ip) || (existing?.sessionConnected ?? false);
    let resolvedMac = mac;

    if (body.probeNow !== false) {
      const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);
      const probe = await probeTcpPort(ip, port, 400);
      if (probe.reachable) {
        status = 'online';
        latencyMs = probe.latencyMs;
        lastAck = `TCP ${port} Open`;
        lastError = undefined;
        const qres = await sendTcpCommandV3(ip, port, { type: 'query_status' }, secret, 1200);
        if (qres.ok && qres.ackJson) {
          if (typeof qres.ackJson.hostname === 'string' && qres.ackJson.hostname) hostname = qres.ackJson.hostname;
          if (typeof qres.ackJson.mac === 'string' && normalizeMac(qres.ackJson.mac)) resolvedMac = normalizeMac(qres.ackJson.mac);
          if (typeof qres.ackJson.hwid === 'string' && qres.ackJson.hwid) hwid = sanitizeText(qres.ackJson.hwid, 32, hwid);
          if (typeof qres.ackJson.tier === 'string' && qres.ackJson.tier) tier = sanitizeText(qres.ackJson.tier, 24, tier);
          if (typeof qres.ackJson.rules_count === 'number') rulesCount = qres.ackJson.rules_count;
          if (typeof qres.ackJson.timer_running === 'boolean') timerRunning = qres.ackJson.timer_running;
          if (typeof qres.ackJson.timer_paused === 'boolean') timerPaused = qres.ackJson.timer_paused;
          if (typeof qres.ackJson.remaining_seconds === 'number') remainingSeconds = qres.ackJson.remaining_seconds;
          if (typeof qres.ackJson.active_mode === 'string') activeMode = qres.ackJson.active_mode;
          if (typeof qres.ackJson.paired === 'boolean') paired = qres.ackJson.paired;
          if (typeof qres.ackJson.same_pc_linked === 'boolean') samePcLinked = qres.ackJson.same_pc_linked;
          if (typeof qres.ackJson.session_connected === 'boolean') sessionConnected = activeSessions.has(ip) || qres.ackJson.session_connected;
          lastAck = 'Agent v3.0 Ready';
        }
      } else {
        status = 'offline';
        latencyMs = undefined;
        lastAck = 'Offline';
        lastError = probe.error;
      }
    }

    const nextIdx = fleetRoster.size + (existing ? 0 : 1);
    const record: ServerFleetHost = {
      ip,
      port,
      seatNo: sanitizeText(body.seatNo, 24, existing?.seatNo || `PC-${String(nextIdx).padStart(2, '0')}`),
      hostname,
      mac: resolvedMac,
      group: sanitizeText(body.group, 48, existing?.group || 'Default'),
      row: Number.isInteger(body.row) && Number(body.row) > 0 ? Number(body.row) : existing?.row || Math.floor((nextIdx - 1) / 10) + 1,
      col: Number.isInteger(body.col) && Number(body.col) > 0 ? Number(body.col) : existing?.col || ((nextIdx - 1) % 10) + 1,
      memo: sanitizeText(body.memo, 120, existing?.memo || ''),
      isSelf: typeof body.isSelf === 'boolean' ? body.isSelf : existing?.isSelf || false,
      hwid,
      tier,
      paired,
      samePcLinked,
      sessionConnected,
      queuedCount: existing?.queuedCount ?? 0,
      status,
      latencyMs,
      rulesCount,
      timerRunning,
      timerPaused,
      remainingSeconds,
      activeMode,
      lastAck,
      lastError,
      lastSeenUtc: status === 'online' ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
    };

    fleetRoster.set(ip, record);
    refreshQueuedCounts();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, host: fleetRoster.get(ip) || record, count: fleetRoster.size });
  });

  router.post('/api/fleet/import', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawList = Array.isArray(body.hosts) ? body.hosts : [];
    const replace = Boolean(body.replace);
    if (replace) {
      fleetRoster.clear();
      cachedRulesByIp.clear();
    }

    const arp = await lookupArpTable();
    const imported: ServerFleetHost[] = [];
    for (const item of rawList.slice(0, 254)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (!isAllowedLanIpv4(rec.ip)) continue;
      const ip = rec.ip.trim();
      const existing = fleetRoster.get(ip);
      const nextIdx = fleetRoster.size + (existing ? 0 : 1);
      const host: ServerFleetHost = {
        ip,
        port: parsePort(rec.port, defaultTcpPort),
        seatNo: sanitizeText(rec.seatNo, 24, existing?.seatNo || String(nextIdx).padStart(2, '0')),
        hostname: sanitizeText(rec.hostname, 64, existing?.hostname || ip),
        mac: normalizeMac(rec.mac) || existing?.mac || arp.get(ip) || '',
        group: sanitizeText(rec.group, 48, existing?.group || 'Default'),
        row: Number.isInteger(rec.row) && Number(rec.row) > 0 ? Number(rec.row) : Math.floor((nextIdx - 1) / 10) + 1,
        col: Number.isInteger(rec.col) && Number(rec.col) > 0 ? Number(rec.col) : ((nextIdx - 1) % 10) + 1,
        memo: sanitizeText(rec.memo, 120, existing?.memo || ''),
        isSelf: existing?.isSelf || false,
        hwid: existing?.hwid || '',
        tier: existing?.tier || 'TRIAL',
        paired: existing?.paired ?? false,
        samePcLinked: existing?.samePcLinked ?? false,
        sessionConnected: activeSessions.has(ip),
        queuedCount: existing?.queuedCount ?? 0,
        status: existing?.status || 'offline',
        rulesCount: existing?.rulesCount ?? 0,
        lastAck: existing?.lastAck || 'CSV Registered (Unverified)',
      };
      fleetRoster.set(ip, host);
      imported.push(host);
    }
    refreshQueuedCounts();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, importedCount: imported.length, hosts: Array.from(fleetRoster.values()) });
  });

  router.delete('/api/fleet/host', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.clearAll === true) {
      fleetRoster.clear();
      cachedRulesByIp.clear();
      saveRosterToDisk();
      broadcastWsEvent({ event: 'fleet_update' });
      res.json({ ok: true, removed: -1, count: 0 });
      return;
    }
    const ips = Array.isArray(body.ips) ? body.ips : [];
    let removed = 0;
    for (const ip of ips) {
      if (isValidIpv4(ip)) {
        const cleanIp = ip.trim();
        if (fleetRoster.delete(cleanIp)) {
          cachedRulesByIp.delete(cleanIp);
          removed += 1;
        }
      }
    }
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, removed, count: fleetRoster.size, hosts: Array.from(fleetRoster.values()) });
  });

  router.post('/api/fleet/scan', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (!isAllowedLanIpv4(body.startIp) || !isAllowedLanIpv4(body.endIp)) {
      res.status(400).json({ ok: false, message: '사설 LAN / 루프백 시작·종료 IPv4 주소만 스캔할 수 있습니다.' });
      return;
    }
    const ips = expandIpv4Range(body.startIp.trim(), body.endIp.trim(), 254);
    if (ips.length === 0) {
      res.status(400).json({ ok: false, message: 'IP 범위가 비어있거나 허용된 사설 대역을 벗어났습니다.' });
      return;
    }

    const port = parsePort(body.port, defaultTcpPort);
    const seatPrefix = sanitizeText(body.seatPrefix, 16, 'PC-');
    const group = sanitizeText(body.group, 48, 'LAN');
    const cols = Number.isInteger(body.cols) && Number(body.cols) >= 1 && Number(body.cols) <= 20 ? Number(body.cols) : 10;
    const registerAll = body.registerAll !== false;
    const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

    const scanned = await runPool(ips, 32, async (ip, idx) => {
      const probe = await probeTcpPort(ip, port, 350);
      const existing = fleetRoster.get(ip);
      const rec: ServerFleetHost = {
        ip,
        port,
        seatNo: `${seatPrefix}${String(idx + 1).padStart(2, '0')}`,
        hostname: existing?.hostname || ip,
        mac: existing?.mac || '',
        group,
        row: Math.floor(idx / cols) + 1,
        col: (idx % cols) + 1,
        memo: existing?.memo || '',
        isSelf: existing?.isSelf || false,
        status: probe.reachable ? 'online' : 'offline',
        latencyMs: probe.reachable ? probe.latencyMs : undefined,
        rulesCount: existing?.rulesCount ?? 0,
        lastAck: probe.reachable ? `TCP ${port} Open` : 'Unreachable',
        lastError: probe.reachable ? undefined : probe.error,
      };

      if (probe.reachable) {
        rec.lastSeenUtc = Math.floor(Date.now() / 1000);
        const [rdns, qres] = await Promise.all([
          resolveHostnameSafe(ip),
          sendTcpCommandV3(ip, port, { type: 'query_status' }, secret, 1000),
        ]);
        if (rdns) rec.hostname = rdns;
        if (qres.ok && qres.ackJson) {
          if (typeof qres.ackJson.hostname === 'string' && qres.ackJson.hostname) rec.hostname = qres.ackJson.hostname;
          if (typeof qres.ackJson.mac === 'string' && normalizeMac(qres.ackJson.mac)) rec.mac = normalizeMac(qres.ackJson.mac);
          if (typeof qres.ackJson.hwid === 'string') rec.hwid = qres.ackJson.hwid;
          if (typeof qres.ackJson.tier === 'string') rec.tier = qres.ackJson.tier;
          if (typeof qres.ackJson.rules_count === 'number') rec.rulesCount = qres.ackJson.rules_count;
          if (typeof qres.ackJson.timer_running === 'boolean') rec.timerRunning = qres.ackJson.timer_running;
          if (typeof qres.ackJson.timer_paused === 'boolean') rec.timerPaused = qres.ackJson.timer_paused;
          if (typeof qres.ackJson.remaining_seconds === 'number') rec.remainingSeconds = qres.ackJson.remaining_seconds;
          if (typeof qres.ackJson.active_mode === 'string') rec.activeMode = qres.ackJson.active_mode;
          if (typeof qres.ackJson.paired === 'boolean') rec.paired = qres.ackJson.paired;
          if (typeof qres.ackJson.same_pc_linked === 'boolean') rec.samePcLinked = qres.ackJson.same_pc_linked;
          if (typeof qres.ackJson.session_connected === 'boolean') rec.sessionConnected = qres.ackJson.session_connected;
          rec.lastAck = 'Agent v3.0 Ready';
        }
      }
      return rec;
    });

    // Read updated ARP table right after TCP connect wave so LAN MAC addresses populate naturally
    const arp = await lookupArpTable();
    let online = 0;
    let offline = 0;
    const savedHosts: ServerFleetHost[] = [];
    for (const h of scanned) {
      if (!h.mac && arp.has(h.ip)) {
        h.mac = arp.get(h.ip)!;
      }
      if (h.status === 'online') online += 1;
      else offline += 1;

      if (registerAll || h.status === 'online' || Boolean(h.mac)) {
        fleetRoster.set(h.ip, h);
        savedHosts.push(h);
      }
    }
    refreshQueuedCounts();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });

    res.json({
      ok: true,
      scanned: scanned.length,
      online,
      offline,
      hosts: savedHosts,
    });
  });

  router.post('/api/fleet/poll', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawList = Array.isArray(body.targets) ? body.targets : Array.from(fleetRoster.keys());
    const rawTargets = rawList.map(t =>
      typeof t === 'string' ? t : t && typeof t === 'object' && 'ip' in t && typeof (t as { ip?: unknown }).ip === 'string' ? (t as { ip: string }).ip : ''
    );
    if (rawTargets.some(t => t.trim().length > 0 && !isAllowedLanIpv4(t))) {
      res.status(400).json({ ok: false, message: '허용되지 않은 IPv4 대역(외부 IP 또는 링크로컬 메타데이터 대역)이 포함되어 차단되었습니다.' });
      return;
    }
    const validTargets = rawTargets.filter(isAllowedLanIpv4).map(ip => ip.trim()).slice(0, 254);
    if (validTargets.length === 0) {
      res.json({ ok: true, total: 0, online: 0, offline: 0, results: [], hosts: Array.from(fleetRoster.values()) });
      return;
    }

    const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);
    const arpPromise = lookupArpTable();

    const results = await runPool(validTargets, 24, async ip => {
      const existing = fleetRoster.get(ip);
      const port = existing?.port || defaultTcpPort;
      const ack = await sendTcpCommandV3(ip, port, { type: 'query_status' }, secret, 1200);
      return { ip, port, ack };
    });

    const arp = await arpPromise;
    let online = 0;
    let offline = 0;

    const formattedResults = results.map(({ ip, port, ack }) => {
      const existing = fleetRoster.get(ip);
      const resolvedMac =
        (ack.ackJson && typeof ack.ackJson.mac === 'string' && normalizeMac(ack.ackJson.mac)) ||
        existing?.mac ||
        arp.get(ip) ||
        '';
      const next: ServerFleetHost = {
        ip,
        port,
        seatNo: existing?.seatNo || ip,
        hostname:
          (ack.ackJson && typeof ack.ackJson.hostname === 'string' && ack.ackJson.hostname) ||
          existing?.hostname ||
          ip,
        mac: resolvedMac,
        group: existing?.group || 'Default',
        row: existing?.row || 1,
        col: existing?.col || 1,
        memo: existing?.memo || '',
        isSelf: existing?.isSelf || false,
        hwid: (ack.ackJson && typeof ack.ackJson.hwid === 'string' && ack.ackJson.hwid) || existing?.hwid,
        tier: (ack.ackJson && typeof ack.ackJson.tier === 'string' && ack.ackJson.tier) || existing?.tier,
        status: ack.ok ? 'online' : 'offline',
        latencyMs: ack.ok ? ack.latencyMs : undefined,
        rulesCount:
          ack.ackJson && typeof ack.ackJson.rules_count === 'number'
            ? ack.ackJson.rules_count
            : existing?.rulesCount ?? 0,
        timerRunning:
          ack.ackJson && typeof ack.ackJson.timer_running === 'boolean'
            ? ack.ackJson.timer_running
            : false,
        timerPaused:
          ack.ackJson && typeof ack.ackJson.timer_paused === 'boolean'
            ? ack.ackJson.timer_paused
            : false,
        remainingSeconds:
          ack.ackJson && typeof ack.ackJson.remaining_seconds === 'number'
            ? ack.ackJson.remaining_seconds
            : 0,
        activeMode:
          ack.ackJson && typeof ack.ackJson.active_mode === 'string'
            ? ack.ackJson.active_mode
            : existing?.activeMode,
        paired:
          ack.ackJson && typeof ack.ackJson.paired === 'boolean'
            ? ack.ackJson.paired
            : existing?.paired,
        samePcLinked:
          ack.ackJson && typeof ack.ackJson.same_pc_linked === 'boolean'
            ? ack.ackJson.same_pc_linked
            : existing?.samePcLinked,
        sessionConnected:
          activeSessions.has(ip) ||
          Boolean(ack.ackJson && typeof ack.ackJson.session_connected === 'boolean' ? ack.ackJson.session_connected : existing?.sessionConnected),
        queuedCount: existing?.queuedCount || 0,
        lastAck: ack.ok ? 'Poll OK' : 'Offline',
        lastError: ack.ok ? undefined : ack.message,
        lastSeenUtc: ack.ok ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
      };
      fleetRoster.set(ip, next);
      if (ack.ok) {
        online += 1;
        const nhwid = next.hwid || '';
        if (pendingQueue.some(q => q.status === 'queued' && (q.targetIp === ip || (nhwid && q.targetHwid === nhwid)))) {
          void flushPendingQueueForHost(ip, nhwid);
        }
      } else {
        offline += 1;
      }
      return {
        ip,
        ok: ack.ok,
        latencyMs: ack.latencyMs,
        message: ack.message,
        host: next,
      };
    });

    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({
      ok: true,
      total: validTargets.length,
      online,
      offline,
      results: formattedResults,
      hosts: Array.from(fleetRoster.values()),
    });
  });

  router.post('/api/fleet/dispatch', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawList = Array.isArray(body.targets) ? body.targets : [];
    const rawTargets = rawList.map(t =>
      typeof t === 'string' ? t : t && typeof t === 'object' && 'ip' in t && typeof (t as { ip?: unknown }).ip === 'string' ? (t as { ip: string }).ip : ''
    );
    if (rawTargets.some(t => t.trim().length > 0 && !isAllowedLanIpv4(t))) {
      res.status(400).json({ ok: false, message: '허용되지 않은 IPv4 대역(외부 IP 또는 링크로컬 메타데이터 대역)이 포함되어 차단되었습니다.' });
      return;
    }
    const targets = rawTargets.filter(isAllowedLanIpv4).map(ip => ip.trim()).slice(0, 254);
    if (targets.length === 0) {
      res.status(400).json({ ok: false, message: '전송 대상 IPv4 목록이 비어 있습니다.' });
      return;
    }

    const kind = sanitizeText(body.kind, 16, 'power');
    const cmd = sanitizeText(body.cmd, 24, 'alarm');
    const ruleName = sanitizeText(body.ruleName, 64, 'Fleet Command');
    const rulesAdded = Number.isInteger(body.rulesAdded) ? Math.min(20, Math.max(1, Number(body.rulesAdded))) : 1;
    const queueIfOffline = body.queueIfOffline !== false && kind !== 'poll';
    const ttlSec = typeof body.ttlSec === 'number' && body.ttlSec > 0 ? Math.floor(body.ttlSec) : undefined;
    const secret = sanitizeText(body.authToken, 128, getRuntimeSiteSecret().secret);

    let wireType = 'command';
    if (kind === 'poll') wireType = 'query_status';
    else if (kind === 'profile') wireType = 'add_rules';
    else if (kind === 'clear') wireType = 'clear_rules';

    const rawProfileRules = Array.isArray(body.profileRules) ? body.profileRules : [];
    const sanitizedRules = rawProfileRules
      .slice(0, 20)
      .map(item => {
        if (!item || typeof item !== 'object') return null;
        const r = item as Record<string, unknown>;
        const name = sanitizeText(r.name, 64, '');
        const time = sanitizeText(r.time, 8, '');
        const rCmd = sanitizeText(r.cmd, 24, 'alarm');
        const daysCsv = sanitizeText(r.daysCsv, 32, '0,1,2,3,4,5,6');
        if (!name || !/^\d{2}:\d{2}$/.test(time)) return null;
        return {
          name,
          cmd: rCmd,
          time,
          days_csv: daysCsv,
          enabled: true,
          force_close: true,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const payloadObj: Record<string, unknown> = {
      type: wireType,
      cmd,
      rule_name: ruleName,
      rules_added: sanitizedRules.length > 0 ? sanitizedRules.length : rulesAdded,
      ...(sanitizedRules.length > 0 ? { rules: sanitizedRules } : {}),
    };

    const results = await runPool(targets, 24, async ip => {
      const existing = fleetRoster.get(ip);
      const port = existing?.port || defaultTcpPort;
      const ack = await sendTcpCommandV3(ip, port, payloadObj, secret, 2200);
      if (!ack.ok && kind !== 'poll' && sendSessionFrame(ip, payloadObj)) {
        return {
          ip,
          ack: { ok: true, latencyMs: 1, message: `Session v3.0 ACK (${cmd})`, ackJson: undefined as Record<string, unknown> | undefined },
        };
      }
      return { ip, ack };
    });

    let succeeded = 0;
    let failed = 0;
    let queued = 0;
    const itemSummaries = results.map(({ ip, ack }) => {
      const existing = fleetRoster.get(ip);
      const powersOff = kind === 'power' && (cmd === 'shutdown' || cmd === 'sleep' || cmd === 'hibernate');
      const next: ServerFleetHost = {
        ip,
        port: existing?.port || defaultTcpPort,
        seatNo: existing?.seatNo || ip,
        hostname:
          (ack.ackJson && typeof ack.ackJson.hostname === 'string' && ack.ackJson.hostname) ||
          existing?.hostname ||
          ip,
        mac:
          (ack.ackJson && typeof ack.ackJson.mac === 'string' && normalizeMac(ack.ackJson.mac)) ||
          existing?.mac ||
          '',
        group: existing?.group || 'Default',
        row: existing?.row || 1,
        col: existing?.col || 1,
        memo: existing?.memo || '',
        isSelf: existing?.isSelf || false,
        hwid: (ack.ackJson && typeof ack.ackJson.hwid === 'string' && ack.ackJson.hwid) || existing?.hwid,
        tier: (ack.ackJson && typeof ack.ackJson.tier === 'string' && ack.ackJson.tier) || existing?.tier,
        status: ack.ok ? (powersOff ? 'offline' : 'online') : queueIfOffline ? 'offline' : 'failed',
        latencyMs: ack.ok && !powersOff ? ack.latencyMs : undefined,
        rulesCount:
          ack.ackJson && typeof ack.ackJson.rules_count === 'number'
            ? ack.ackJson.rules_count
            : kind === 'clear' && ack.ok
            ? 0
            : existing?.rulesCount ?? 0,
        timerRunning:
          powersOff || !ack.ok
            ? false
            : ack.ackJson && typeof ack.ackJson.timer_running === 'boolean'
            ? ack.ackJson.timer_running
            : existing?.timerRunning,
        timerPaused:
          powersOff || !ack.ok
            ? false
            : ack.ackJson && typeof ack.ackJson.timer_paused === 'boolean'
            ? ack.ackJson.timer_paused
            : existing?.timerPaused,
        remainingSeconds:
          powersOff || !ack.ok
            ? 0
            : ack.ackJson && typeof ack.ackJson.remaining_seconds === 'number'
            ? ack.ackJson.remaining_seconds
            : existing?.remainingSeconds,
        activeMode:
          ack.ackJson && typeof ack.ackJson.active_mode === 'string'
            ? ack.ackJson.active_mode
            : existing?.activeMode,
        paired: existing?.paired,
        samePcLinked: existing?.samePcLinked,
        sessionConnected: activeSessions.has(ip) || existing?.sessionConnected,
        queuedCount: existing?.queuedCount || 0,
        lastAck: ack.ok ? ack.message : queueIfOffline ? 'Queued' : 'ERR',
        lastError: ack.ok ? undefined : queueIfOffline ? 'Offline (Queued for boot auto-delivery)' : ack.message,
        lastSeenUtc: ack.ok ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
      };
      fleetRoster.set(ip, next);
      if (ack.ok && kind === 'clear') {
        cachedRulesByIp.set(ip, []);
      } else if (ack.ok && kind === 'profile' && sanitizedRules.length > 0) {
        const existingCached = cachedRulesByIp.get(ip) || [];
        const merged = [...existingCached];
        for (const sr of sanitizedRules) {
          if (!merged.some(m => m.ruleName === sr.name && m.scheduleTime === sr.time)) {
            merged.push({
              id: `net-${crypto.randomBytes(3).toString('hex')}`,
              ruleName: sr.name,
              cmd: sr.cmd,
              scheduleTime: sr.time,
              daysCsv: sr.days_csv,
              enabled: true,
              forceClose: true,
            });
          }
        }
        cachedRulesByIp.set(ip, merged);
        if (!ack.ackJson || typeof ack.ackJson.rules_count !== 'number') {
          next.rulesCount = merged.length;
          fleetRoster.set(ip, next);
        }
      }
      if (ack.ok) {
        succeeded += 1;
      } else {
        failed += 1;
        if (queueIfOffline) {
          enqueuePendingCommand(ip, next.port, next.hwid || '', kind, cmd, `${ruleName} (${cmd})`, payloadObj, ttlSec);
          queued += 1;
        }
      }
      return {
        ip,
        ok: ack.ok,
        queued: !ack.ok && queueIfOffline,
        latencyMs: ack.latencyMs,
        message: ack.message,
        host: next,
      };
    });

    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({
      ok: true,
      total: targets.length,
      succeeded,
      failed,
      queued,
      results: itemSummaries,
      hosts: Array.from(fleetRoster.values()),
    });
  });

  router.post('/api/fleet/wol', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawTargets = Array.isArray(body.targets) ? body.targets : [];
    const stepMs = typeof body.stepMs === 'number' ? Math.min(1500, Math.max(100, body.stepMs)) : 250;
    const targets = rawTargets.slice(0, 254);

    if (targets.length === 0) {
      res.status(400).json({ ok: false, message: 'WOL 대상 MAC 주소가 없습니다.' });
      return;
    }

    const nicBcasts = enumerateSubnetBroadcasts().map(s => s.broadcastIp);
    let sent = 0;
    const results: { ip: string; mac: string; ok: boolean; error?: string }[] = [];
    for (let i = 0; i < targets.length; i++) {
      const entry = (targets[i] || {}) as Record<string, unknown>;
      const ip = isAllowedLanIpv4(entry.ip) ? entry.ip.trim() : '';
      const mac = normalizeMac(entry.mac) || (ip ? fleetRoster.get(ip)?.mac || '' : '');
      if (!mac) {
        results.push({ ip, mac: '', ok: false, error: 'Missing or invalid MAC' });
      } else {
        const bcastSet = new Set<string>(nicBcasts);
        if (ip) bcastSet.add(`${ip.split('.').slice(0, 3).join('.')}.255`);
        let anyOk = false;
        let lastErr: string | undefined;
        for (const bcast of bcastSet) {
          const r = await sendWolUdpPacket(mac, bcast, 9);
          if (r.ok) anyOk = true;
          else lastErr = r.error;
        }
        if (anyOk) {
          sent += 1;
          if (ip && fleetRoster.has(ip)) {
            const cur = fleetRoster.get(ip)!;
            cur.lastAck = `WOL Sent (${stepMs}ms)`;
            cur.lastError = undefined;
            fleetRoster.set(ip, cur);
          }
        }
        results.push({ ip, mac, ok: anyOk, error: anyOk ? undefined : lastErr });
      }
      if (i + 1 < targets.length) {
        await new Promise(r => setTimeout(r, stepMs));
      }
    }
    saveRosterToDisk();
    res.json({ ok: true, total: targets.length, sent, stepMs, results, hosts: Array.from(fleetRoster.values()) });
  });

  return router;
}
