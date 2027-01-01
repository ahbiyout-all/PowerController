import type express from 'express';
import {
  choosePreferredHostname,
  expandIpv4Range,
  isAllowedLanIpv4,
  isValidIpv4,
  normalizeMac,
  parsePort,
  sanitizeText,
} from './networkUtils';
import {
  enumerateSubnetBroadcasts,
  lookupArpTable,
  probeTcpPort,
  resolveHostnameSafe,
  runPool,
} from './lanTransport';
import {
  absorbDuplicateHwidEntries,
  deduplicateRosterByHwid,
  resolveEffectiveIncomingIp,
  type ServerFleetHost,
} from './lanListeners';
import type { FleetRoutesContext } from './fleetRoutes';

function normalizeTagsServer(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[;,|]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = sanitizeText(item, 20, '').toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Registers fleet host roster management, CSV import, range scan, polling, and bulk metadata endpoints:
 * POST/DELETE /api/fleet/host, POST /api/fleet/host/meta, POST /api/fleet/import, POST /api/fleet/scan, POST /api/fleet/poll.
 */
export function registerFleetRosterRoutes(router: express.Router, ctx: FleetRoutesContext): void {
  const {
    defaultTcpPort,
    fleetRoster,
    pendingQueue,
    cachedRulesByIp,
    activeSessions,
    securityManager,
    operatorAuth,
    auditLogger,
    refreshQueuedCounts,
    saveRosterToDisk,
    sendTcpCommandV3,
    broadcastWsEvent,
    flushPendingQueueForHost,
  } = ctx;

  const getRuntimeSiteSecret = () => securityManager.getRuntimeSiteSecret();

  router.post('/api/fleet/host', operatorAuth.requireRole('operator'), async (req, res) => {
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
    let hostname = choosePreferredHostname(existing?.hostname, body.hostname, ip);
    if (!hostname || hostname === ip) {
      hostname = choosePreferredHostname(hostname, await resolveHostnameSafe(ip), ip);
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
          if (typeof qres.ackJson.hostname === 'string' && qres.ackJson.hostname) hostname = choosePreferredHostname(hostname, qres.ackJson.hostname, ip);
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
      tags: body.tags !== undefined ? normalizeTagsServer(body.tags) : existing?.tags || [],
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

    const activeSubnets = enumerateSubnetBroadcasts();
    const effectiveIp = hwid
      ? resolveEffectiveIncomingIp(fleetRoster, ip, undefined, hwid, activeSubnets)
      : ip;
    if (effectiveIp !== ip) {
      const winner = fleetRoster.get(effectiveIp);
      const merged: ServerFleetHost = winner
        ? {
            ...winner,
            ip: effectiveIp,
            seatNo: sanitizeText(body.seatNo, 24, winner.seatNo),
            hostname: choosePreferredHostname(winner.hostname, hostname, effectiveIp),
            mac: winner.mac || resolvedMac,
            group: sanitizeText(body.group, 48, winner.group || 'Default'),
            tags: body.tags !== undefined ? normalizeTagsServer(body.tags) : winner.tags || [],
            memo: sanitizeText(body.memo, 120, winner.memo || ''),
            isSelf: typeof body.isSelf === 'boolean' ? body.isSelf : winner.isSelf || false,
            hwid: winner.hwid || hwid,
            tier: status === 'online' ? tier || winner.tier : winner.tier,
            status: status === 'online' ? 'online' : winner.status,
            latencyMs: status === 'online' ? latencyMs : winner.latencyMs,
            rulesCount: status === 'online' ? rulesCount : winner.rulesCount,
            timerRunning: status === 'online' ? timerRunning : winner.timerRunning,
            timerPaused: status === 'online' ? timerPaused : winner.timerPaused,
            remainingSeconds: status === 'online' ? remainingSeconds : winner.remainingSeconds,
            activeMode: status === 'online' ? activeMode ?? winner.activeMode : winner.activeMode,
            paired: status === 'online' ? paired : winner.paired,
            samePcLinked: status === 'online' ? samePcLinked : winner.samePcLinked,
            sessionConnected: activeSessions.has(effectiveIp) || sessionConnected || winner.sessionConnected,
            lastAck: status === 'online' ? lastAck : winner.lastAck,
            lastError: status === 'online' ? undefined : winner.lastError ?? lastError,
            lastSeenUtc: status === 'online' ? Math.floor(Date.now() / 1000) : winner.lastSeenUtc,
          }
        : { ...record, ip: effectiveIp };
      fleetRoster.set(effectiveIp, merged);
    } else {
      fleetRoster.set(ip, record);
    }
    if (hwid) {
      absorbDuplicateHwidEntries(fleetRoster, cachedRulesByIp, pendingQueue, activeSessions, effectiveIp, hwid);
    }
    refreshQueuedCounts();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, host: fleetRoster.get(effectiveIp) || record, count: fleetRoster.size });
  });

  router.post('/api/fleet/host/meta', operatorAuth.requireRole('operator'), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawIps = Array.isArray(body.ips) ? body.ips : [];
    const targetIps = rawIps.filter(isAllowedLanIpv4).map(ip => ip.trim()).slice(0, 254);
    if (targetIps.length === 0) {
      res.status(400).json({ ok: false, message: '업데이트할 유효한 LAN IPv4 대상이 없습니다.' });
      return;
    }

    const nextGroup =
      typeof body.group === 'string' && body.group.trim().length > 0
        ? sanitizeText(body.group, 48, '')
        : '';
    const addTags = body.addTag !== undefined ? normalizeTagsServer(body.addTag) : [];
    const removeTags = new Set(body.removeTag !== undefined ? normalizeTagsServer(body.removeTag) : []);
    const replaceTags = body.tags !== undefined ? normalizeTagsServer(body.tags) : null;

    let updated = 0;
    for (const ip of targetIps) {
      const existing = fleetRoster.get(ip);
      if (!existing) continue;
      let tags = replaceTags !== null ? [...replaceTags] : [...(existing.tags || [])];
      if (removeTags.size > 0) {
        tags = tags.filter(t => !removeTags.has(t));
      }
      if (addTags.length > 0) {
        tags = normalizeTagsServer([...tags, ...addTags]);
      }
      fleetRoster.set(ip, {
        ...existing,
        group: nextGroup || existing.group || 'Default',
        tags,
      });
      updated += 1;
    }

    if (updated > 0) {
      saveRosterToDisk();
      broadcastWsEvent({ event: 'fleet_update' });
    }
    res.json({ ok: true, updated, hosts: Array.from(fleetRoster.values()) });
  });

  router.post('/api/fleet/import', operatorAuth.requireRole('operator'), async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawList = Array.isArray(body.hosts) ? body.hosts : [];
    const replace = Boolean(body.replace);
    const arp = await lookupArpTable();
    const prepared: Array<{ ip: string; rec: Record<string, unknown> }> = [];
    for (const item of rawList.slice(0, 254)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (!isAllowedLanIpv4(rec.ip)) continue;
      prepared.push({ ip: rec.ip.trim(), rec });
    }
    if (prepared.length === 0) {
      res.status(400).json({ ok: false, message: '가져올 유효한 사설 LAN IPv4 행이 없습니다. 기존 관제 목록은 유지됩니다.' });
      return;
    }

    const previousRoster = replace ? new Map(fleetRoster) : fleetRoster;
    const previousRules = replace ? new Map(cachedRulesByIp) : null;
    if (replace) {
      fleetRoster.clear();
      cachedRulesByIp.clear();
    }

    const imported: ServerFleetHost[] = [];
    for (const { ip, rec } of prepared) {
      const existing = fleetRoster.get(ip) ?? (replace ? previousRoster.get(ip) : undefined);
      const nextIdx = fleetRoster.size + (fleetRoster.has(ip) ? 0 : 1);
      const host: ServerFleetHost = {
        ip,
        port: parsePort(rec.port, existing?.port || defaultTcpPort),
        seatNo: sanitizeText(rec.seatNo, 24, existing?.seatNo || String(nextIdx).padStart(2, '0')),
        hostname: choosePreferredHostname(existing?.hostname, rec.hostname, ip),
        mac: normalizeMac(rec.mac) || existing?.mac || arp.get(ip) || '',
        group: sanitizeText(rec.group, 48, existing?.group || 'Default'),
        tags: rec.tags !== undefined ? normalizeTagsServer(rec.tags) : existing?.tags || [],
        row: Number.isInteger(rec.row) && Number(rec.row) > 0 ? Number(rec.row) : Math.floor((nextIdx - 1) / 10) + 1,
        col: Number.isInteger(rec.col) && Number(rec.col) > 0 ? Number(rec.col) : ((nextIdx - 1) % 10) + 1,
        memo: sanitizeText(rec.memo, 120, existing?.memo || ''),
        isSelf: typeof rec.isSelf === 'boolean' ? rec.isSelf : existing?.isSelf || false,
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
      if (previousRules?.has(ip)) {
        cachedRulesByIp.set(ip, previousRules.get(ip)!);
      }
      imported.push(host);
    }
    refreshQueuedCounts();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, importedCount: imported.length, hosts: Array.from(fleetRoster.values()) });
  });

  router.delete('/api/fleet/host', operatorAuth.requireRole('operator'), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const actor = operatorAuth.getActorLabel(req);
    if (body.clearAll === true) {
      fleetRoster.clear();
      cachedRulesByIp.clear();
      saveRosterToDisk();
      auditLogger.record({
        actor: actor.actor,
        role: actor.role,
        action: 'roster.clear_all',
        targets: [],
        outcome: 'ok',
        detail: 'Cleared entire fleet roster',
        clientIp: req.ip,
      });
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
    auditLogger.record({
      actor: actor.actor,
      role: actor.role,
      action: 'roster.remove',
      targets: ips.filter(isValidIpv4).map(ip => ip.trim()),
      outcome: 'ok',
      detail: `Removed ${removed} host(s)`,
      clientIp: req.ip,
    });
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, removed, count: fleetRoster.size, hosts: Array.from(fleetRoster.values()) });
  });

  router.post('/api/fleet/scan', operatorAuth.requireRole('operator'), async (req, res) => {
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
      const existing = fleetRoster.get(ip);
      const targetPort = existing?.port || port;
      const probe = await probeTcpPort(ip, targetPort, 350);
      const rec: ServerFleetHost = {
        ip,
        port: targetPort,
        seatNo: existing?.seatNo || `${seatPrefix}${String(idx + 1).padStart(2, '0')}`,
        hostname: existing?.hostname || ip,
        mac: existing?.mac || '',
        group: existing?.group || group,
        tags: existing?.tags || [],
        row: existing?.row || Math.floor(idx / cols) + 1,
        col: existing?.col || (idx % cols) + 1,
        memo: existing?.memo || '',
        isSelf: existing?.isSelf || false,
        hwid: existing?.hwid || '',
        tier: existing?.tier || 'TRIAL',
        paired: existing?.paired ?? false,
        samePcLinked: existing?.samePcLinked ?? false,
        sessionConnected: activeSessions.has(ip) || (existing?.sessionConnected ?? false),
        queuedCount: existing?.queuedCount ?? 0,
        status: probe.reachable ? 'online' : 'offline',
        latencyMs: probe.reachable ? probe.latencyMs : undefined,
        rulesCount: existing?.rulesCount ?? 0,
        timerRunning: probe.reachable ? (existing?.timerRunning ?? false) : false,
        timerPaused: probe.reachable ? (existing?.timerPaused ?? false) : false,
        remainingSeconds: probe.reachable ? (existing?.remainingSeconds ?? 0) : 0,
        activeMode: existing?.activeMode,
        lastAck: probe.reachable ? `TCP ${targetPort} Open` : 'Unreachable',
        lastError: probe.reachable ? undefined : probe.error,
        lastSeenUtc: probe.reachable ? Math.floor(Date.now() / 1000) : existing?.lastSeenUtc,
      };

      if (probe.reachable) {
        const [rdns, qres] = await Promise.all([
          resolveHostnameSafe(ip),
          sendTcpCommandV3(ip, rec.port, { type: 'query_status' }, secret, 1000),
        ]);
        if (rdns) rec.hostname = choosePreferredHostname(rec.hostname, rdns, ip);
        if (qres.ok && qres.ackJson) {
          if (typeof qres.ackJson.hostname === 'string' && qres.ackJson.hostname) rec.hostname = choosePreferredHostname(rec.hostname, qres.ackJson.hostname, ip);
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
          if (typeof qres.ackJson.session_connected === 'boolean') rec.sessionConnected = activeSessions.has(ip) || qres.ackJson.session_connected;
          rec.lastAck = 'Agent v3.0 Ready';
        }
      }
      return rec;
    });

    const arp = await lookupArpTable();
    let online = 0;
    let offline = 0;
    const savedHosts: ServerFleetHost[] = [];
    const activeSubnets = enumerateSubnetBroadcasts();
    const touchedIps = new Set<string>();
    const touchedHwids = new Set<string>();
    for (const h of scanned) {
      if (!h.mac && arp.has(h.ip)) {
        h.mac = arp.get(h.ip)!;
      }
      if (h.status === 'online') online += 1;
      else offline += 1;

      if (registerAll || h.status === 'online' || Boolean(h.mac)) {
        fleetRoster.set(h.ip, h);
        touchedIps.add(h.ip);
        if (h.hwid) touchedHwids.add(h.hwid);
      }
    }
    deduplicateRosterByHwid(fleetRoster, cachedRulesByIp, pendingQueue, activeSessions, activeSubnets);
    refreshQueuedCounts();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });

    for (const [ip, host] of fleetRoster.entries()) {
      if (touchedIps.has(ip) || (host.hwid && touchedHwids.has(host.hwid))) {
        savedHosts.push(host);
      }
    }

    res.json({
      ok: true,
      scanned: scanned.length,
      online,
      offline,
      hosts: savedHosts,
    });
  });

  router.post('/api/fleet/poll', operatorAuth.requireRole('viewer'), async (req, res) => {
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
        hostname: choosePreferredHostname(
          existing?.hostname,
          ack.ackJson && typeof ack.ackJson.hostname === 'string' ? ack.ackJson.hostname : undefined,
          ip
        ),
        mac: resolvedMac,
        group: existing?.group || 'Default',
        tags: existing?.tags || [],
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

    deduplicateRosterByHwid(fleetRoster, cachedRulesByIp, pendingQueue, activeSessions, enumerateSubnetBroadcasts());
    refreshQueuedCounts();
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });

    const ipByHwid = new Map<string, string>();
    for (const [ip, rec] of fleetRoster.entries()) {
      if (rec.hwid) ipByHwid.set(rec.hwid, ip);
    }
    const seenResultIps = new Set<string>();
    const dedupedResults = [];
    for (const item of formattedResults) {
      const survivingIp =
        fleetRoster.has(item.ip)
          ? item.ip
          : item.host.hwid
          ? ipByHwid.get(item.host.hwid) || item.ip
          : item.ip;
      if (seenResultIps.has(survivingIp)) continue;
      seenResultIps.add(survivingIp);
      dedupedResults.push({
        ...item,
        ip: survivingIp,
        host: fleetRoster.get(survivingIp) || item.host,
      });
    }

    res.json({
      ok: true,
      total: validTargets.length,
      online,
      offline,
      results: dedupedResults,
      hosts: Array.from(fleetRoster.values()),
    });
  });
}
