import crypto from 'crypto';
import type express from 'express';
import {
  choosePreferredHostname,
  isAllowedLanIpv4,
  normalizeMac,
  sanitizeText,
  sendWolUdpPacket,
} from './networkUtils';
import { enumerateSubnetBroadcasts, probeTcpPort, runPool } from './lanTransport';
import type { ServerFleetHost } from './lanListeners';
import type { FleetRoutesContext } from './fleetRoutes';

/**
 * Registers batch command dispatch and Wake-on-LAN endpoints:
 * POST /api/fleet/dispatch, POST /api/fleet/wol.
 */
export function registerFleetDispatchRoutes(router: express.Router, ctx: FleetRoutesContext): void {
  const {
    defaultTcpPort,
    fleetRoster,
    cachedRulesByIp,
    activeSessions,
    securityManager,
    operatorAuth,
    auditLogger,
    saveRosterToDisk,
    enqueuePendingCommand,
    sendSessionFrame,
    sendTcpCommandV3,
    broadcastWsEvent,
  } = ctx;

  const getRuntimeSiteSecret = () => securityManager.getRuntimeSiteSecret();

  router.post('/api/fleet/dispatch', operatorAuth.requireRole('operator'), async (req, res) => {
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
    else if (kind === 'announce') wireType = 'announce';

    const announceMessage = sanitizeText(body.message, 200, '');
    const announceDurationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
        ? Math.min(300, Math.max(5, Math.floor(body.durationSec)))
        : 30;
    if (kind === 'announce' && !announceMessage) {
      res.status(400).json({ ok: false, message: '전송할 안내 메시지를 입력하세요.' });
      return;
    }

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
      cmd: kind === 'announce' ? 'announce' : cmd,
      rule_name: kind === 'announce' ? announceMessage : ruleName,
      rules_added: sanitizedRules.length > 0 ? sanitizedRules.length : rulesAdded,
      ...(kind === 'announce'
        ? { message: announceMessage, duration_sec: announceDurationSec }
        : {}),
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
        hostname: choosePreferredHostname(
          existing?.hostname,
          ack.ackJson && typeof ack.ackJson.hostname === 'string' ? ack.ackJson.hostname : undefined,
          ip
        ),
        mac:
          (ack.ackJson && typeof ack.ackJson.mac === 'string' && normalizeMac(ack.ackJson.mac)) ||
          existing?.mac ||
          '',
        group: existing?.group || 'Default',
        tags: existing?.tags || [],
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
    if (kind !== 'poll') {
      const actor = operatorAuth.getActorLabel(req);
      auditLogger.record({
        actor: actor.actor,
        role: actor.role,
        action: `dispatch.${kind}.${cmd}`,
        targets,
        outcome: failed === 0 ? 'ok' : succeeded > 0 ? 'partial' : 'failed',
        detail:
          kind === 'announce'
            ? `Broadcast notice (${announceDurationSec}s): ${announceMessage.slice(0, 80)} (${succeeded}/${targets.length} ok)`
            : `${ruleName}: ${succeeded} ok, ${failed} failed, ${queued} queued`,
        clientIp: req.ip,
      });
    }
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

  // Post-command actual power state verification (probes whether hosts are online/offline as expected)
  router.post('/api/fleet/verify-state', operatorAuth.requireRole('viewer'), async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const expectedState = body.expectedState === 'offline' ? 'offline' : 'online';
    const rawList = Array.isArray(body.targets) ? body.targets : [];
    const targets = rawList
      .filter((t): t is string => isAllowedLanIpv4(t))
      .map(t => t.trim())
      .slice(0, 254);
    if (targets.length === 0) {
      res.status(400).json({ ok: false, message: '검증 대상 IPv4 목록이 비어 있습니다.' });
      return;
    }

    const checks = await runPool(targets, 24, async ip => {
      const host = fleetRoster.get(ip);
      const port = host?.port || defaultTcpPort;
      const probe = await probeTcpPort(ip, port, 700);
      const actualState: 'online' | 'offline' = probe.reachable ? 'online' : 'offline';
      if (host) {
        host.status = actualState;
        host.latencyMs = probe.reachable ? probe.latencyMs : undefined;
        host.lastAck =
          actualState === expectedState
            ? `Verified ${actualState.toUpperCase()}`
            : `Pending (${actualState.toUpperCase()})`;
        if (probe.reachable) host.lastSeenUtc = Math.floor(Date.now() / 1000);
        fleetRoster.set(ip, host);
      }
      return {
        ip,
        expectedState,
        actualState,
        matched: actualState === expectedState,
        latencyMs: probe.latencyMs,
      };
    });

    const matched = checks.filter(c => c.matched).length;
    saveRosterToDisk();
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({
      ok: true,
      expectedState,
      total: checks.length,
      matched,
      pending: checks.length - matched,
      results: checks,
      hosts: Array.from(fleetRoster.values()),
    });
  });

  // WOL subnet & configuration preflight diagnostics
  router.post('/api/fleet/wol/diagnose', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawTargets = Array.isArray(body.targets) ? body.targets : [];
    const subnets = enumerateSubnetBroadcasts();
    const localPrefixes = new Set(subnets.map(s => s.ip.split('.').slice(0, 3).join('.')));

    const items = rawTargets.slice(0, 254).map(entry => {
      const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const ip = isAllowedLanIpv4(obj.ip) ? obj.ip.trim() : '';
      const mac = normalizeMac(obj.mac) || (ip ? fleetRoster.get(ip)?.mac || '' : '');
      const ipPrefix = ip ? ip.split('.').slice(0, 3).join('.') : '';
      const sameSubnet = ipPrefix ? localPrefixes.has(ipPrefix) : false;
      const warnings: string[] = [];
      if (!mac) warnings.push('유효한 MAC 주소가 없습니다. 온라인 상태에서 폴링/ARP 수집이 필요합니다.');
      if (ip && !sameSubnet && localPrefixes.size > 0) {
        warnings.push('다른 서브넷(VLAN) 대상일 수 있습니다. L2 브로드캐스트 WOL은 라우터를 통과하지 못하므로 서브넷 릴레이가 필요합니다.');
      }
      return {
        ip,
        mac,
        sameSubnet,
        ready: Boolean(mac) && (sameSubnet || localPrefixes.size === 0),
        warnings,
      };
    });

    res.json({
      ok: true,
      localSubnets: subnets.map(s => ({ ip: s.ip, broadcastIp: s.broadcastIp })),
      total: items.length,
      readyCount: items.filter(x => x.ready).length,
      crossVlanCount: items.filter(x => x.ip && !x.sameSubnet).length,
      missingMacCount: items.filter(x => !x.mac).length,
      checklist: [
        'BIOS/UEFI에서 Wake on LAN(PME Event Wake Up) 활성화',
        'ErP / Deep Sleep 비활성화 (종료 시 랜카드 대기전력 유지)',
        'Windows 빠른 시작(Fast Startup) 해제 및 장치 관리자 Wake 허용 체크',
        'Wi-Fi 어댑터가 아닌 유선 이더넷 연결 권장',
      ],
      items,
    });
  });

  router.post('/api/fleet/wol', operatorAuth.requireRole('operator'), async (req, res) => {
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
    const actor = operatorAuth.getActorLabel(req);
    auditLogger.record({
      actor: actor.actor,
      role: actor.role,
      action: 'wol.send',
      targets: results.map(r => r.ip || r.mac).filter(Boolean),
      outcome: sent === targets.length ? 'ok' : sent > 0 ? 'partial' : 'failed',
      detail: `Staggered WOL sent ${sent}/${targets.length} (step=${stepMs}ms)`,
      clientIp: req.ip,
    });
    res.json({ ok: true, total: targets.length, sent, stepMs, results, hosts: Array.from(fleetRoster.values()) });
  });
}
