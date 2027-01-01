import crypto from 'crypto';
import dgram from 'dgram';
import type express from 'express';
import {
  choosePreferredHostname,
  expandIpv4Range,
  isAllowedLanIpv4,
  normalizeMac,
  parsePort,
  sanitizeText,
} from './networkUtils';
import {
  computeEcdhP256SharedSecretHex,
  computePairingSasCode,
  generateEcdhP256,
} from './pairingCrypto';
import {
  detectLocalInterface,
  enumerateSubnetBroadcasts,
  lookupArpTable,
  probeTcpPort,
  runPool,
  sendRawTcpJson,
  serverHwid,
} from './lanTransport';
import type { FleetRoutesContext } from './fleetRoutes';
import { scoreHostIpForRoster, type OutgoingPairingSession } from './lanListeners';

export function registerFleetDiscoveryRoutes(router: express.Router, ctx: FleetRoutesContext): void {
  const {
    defaultTcpPort,
    defaultBeaconPort,
    fleetRoster,
    pairingSessions,
    activeSessions,
    securityManager,
    operatorAuth,
    lanListeners,
    refreshQueuedCounts,
    broadcastWsEvent,
  } = ctx;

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

  router.post('/api/fleet/discover', operatorAuth.requireRole('operator'), async (req, res) => {
    const nic = detectLocalInterface();
    const activeSubnets = enumerateSubnetBroadcasts();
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
      let timer: ReturnType<typeof setTimeout> | null = null;
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        try { sock?.close(); } catch {}
        resolve();
      };
      try {
        sock = dgram.createSocket('udp4');
        sock.on('error', () => {
          done();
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
            const reportedIp = sanitizeText(ackJson.ip, 32, '');
            const preferredIp =
              reportedIp &&
              isAllowedLanIpv4(reportedIp) &&
              scoreHostIpForRoster(reportedIp, activeSubnets) > scoreHostIpForRoster(rinfo.address, activeSubnets)
                ? reportedIp
                : rinfo.address;
            udpFound.set(preferredIp, {
              ip: preferredIp,
              port: parsePort(ackJson.tcp_port, port),
              hwid,
              hostname: choosePreferredHostname(undefined, ackJson.hostname, preferredIp),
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
          for (const sn of activeSubnets) {
            try {
              sock?.send(buf, defaultBeaconPort, sn.broadcastIp, () => {
                // Ignore individual broadcast send errors so remaining subnets and replies complete
              });
            } catch {
              // Ignore synchronous send errors
            }
          }
          timer = setTimeout(done, 320);
        });
      } catch {
        done();
      }
    });

    const candidateSet = new Set<string>();
    const hasNonLoopbackNic = isAllowedLanIpv4(nic.ip) && nic.ip !== '127.0.0.1';
    if (!hasNonLoopbackNic) {
      candidateSet.add('127.0.0.1');
    } else {
      const prefix = nic.ip.split('.').slice(0, 3).join('.');
      for (const ip of expandIpv4Range(`${prefix}.1`, `${prefix}.254`, 254)) {
        candidateSet.add(ip);
      }
    }
    for (const ip of fleetRoster.keys()) {
      if (!isAllowedLanIpv4(ip)) continue;
      if (hasNonLoopbackNic && scoreHostIpForRoster(ip, activeSubnets) <= 30) continue;
      candidateSet.add(ip);
    }

    const candidates = Array.from(candidateSet);
    const arp = await lookupArpTable();
    const foundMap = new Map<string, Record<string, unknown>>();
    for (const [ip, item] of udpFound.entries()) {
      foundMap.set(ip, { ...item, mac: item.mac || arp.get(ip) || '' });
    }
    await runPool(candidates, 32, async ip => {
      const targetPort = fleetRoster.get(ip)?.port || port;
      const probe = await probeTcpPort(ip, targetPort, 280);
      if (!probe.reachable) return;
      const ack = await sendRawTcpJson(ip, targetPort, probePayload, 900);
      if (ack.ok && ack.ackJson && ack.ackJson.pairing_op === 'lan_discover_ack') {
        const appRole = sanitizeText(ack.ackJson.app_role, 24, '');
        const hwid = sanitizeText(ack.ackJson.hwid, 32, '');
        if (appRole === 'scheduler') return;
        if (appRole !== 'client' && hwid === serverHwid() && ip !== '127.0.0.1') return;
        const reportedIp = sanitizeText(ack.ackJson.ip, 32, '');
        const preferredIp =
          reportedIp &&
          isAllowedLanIpv4(reportedIp) &&
          scoreHostIpForRoster(reportedIp, activeSubnets) > scoreHostIpForRoster(ip, activeSubnets)
            ? reportedIp
            : ip;
        const prev = foundMap.get(preferredIp);
        foundMap.set(preferredIp, {
          ip: preferredIp,
          port: parsePort(ack.ackJson.tcp_port, targetPort),
          hwid,
          hostname: choosePreferredHostname(
            typeof prev?.hostname === 'string' ? prev.hostname : undefined,
            ack.ackJson.hostname,
            preferredIp
          ),
          mac: normalizeMac(ack.ackJson.mac) || arp.get(preferredIp) || arp.get(ip) || (typeof prev?.mac === 'string' ? prev.mac : '') || '',
          paired: Boolean(ack.ackJson.paired),
          same_pc_linked: Boolean(ack.ackJson.same_pc_linked),
          latency_ms: probe.latencyMs,
        });
      }
    });

    // Deduplicate discovered agents sharing the same HWID, keeping the highest-scored active LAN IP
    const dedupByHwid = new Map<string, Record<string, unknown>>();
    const anonymousAgents: Record<string, unknown>[] = [];
    for (const agent of foundMap.values()) {
      const hwid = typeof agent.hwid === 'string' ? agent.hwid : '';
      if (!hwid) {
        anonymousAgents.push(agent);
        continue;
      }
      const existing = dedupByHwid.get(hwid);
      if (!existing) {
        dedupByHwid.set(hwid, agent);
        continue;
      }
      const curIp = typeof agent.ip === 'string' ? agent.ip : '';
      const exIp = typeof existing.ip === 'string' ? existing.ip : '';
      if (scoreHostIpForRoster(curIp, activeSubnets) > scoreHostIpForRoster(exIp, activeSubnets)) {
        dedupByHwid.set(hwid, {
          ...agent,
          hostname: choosePreferredHostname(
            typeof existing.hostname === 'string' ? existing.hostname : undefined,
            agent.hostname,
            curIp
          ),
          mac: (typeof agent.mac === 'string' && agent.mac) || existing.mac || '',
        });
      } else {
        dedupByHwid.set(hwid, {
          ...existing,
          hostname: choosePreferredHostname(
            typeof existing.hostname === 'string' ? existing.hostname : undefined,
            agent.hostname,
            exIp
          ),
          mac: (typeof existing.mac === 'string' && existing.mac) || agent.mac || '',
        });
      }
    }

    res.json({ ok: true, agents: [...dedupByHwid.values(), ...anonymousAgents] });
  });

  router.post('/api/fleet/pair', operatorAuth.requireRole('operator'), async (req, res) => {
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
    const prunePairingSessions = (curNow: number) => {
      for (const [id, s] of pairingSessions.entries()) {
        if (s.status === 'awaiting_approval' && curNow > s.expiresUtc) {
          s.status = 'expired';
        }
        if (s.status !== 'awaiting_approval' && curNow > s.expiresUtc + 300) {
          pairingSessions.delete(id);
        }
      }
    };

    prunePairingSessions(now);
    pairingSessions.set(reqId, sess);
    broadcastWsEvent({
      event: 'pairing_update',
      req_id: reqId,
      target_ip: targetIp,
      client_hwid: clientHwid,
      client_hostname: clientHostname,
      sas_code: sasCode,
      status: 'awaiting_approval',
      created_utc: sess.createdUtc,
      expires_utc: sess.expiresUtc,
    });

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
    for (const [id, s] of pairingSessions.entries()) {
      if (s.status === 'awaiting_approval' && now > s.expiresUtc) {
        s.status = 'expired';
      }
      if (s.status !== 'awaiting_approval' && now > s.expiresUtc + 300) {
        pairingSessions.delete(id);
        continue;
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
}
