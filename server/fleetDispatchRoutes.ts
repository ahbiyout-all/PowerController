import crypto from 'crypto';
import type express from 'express';
import {
  choosePreferredHostname,
  isAllowedLanIpv4,
  normalizeMac,
  sanitizeText,
  sendWolUdpPacket,
} from './networkUtils';
import { enumerateSubnetBroadcasts, runPool } from './lanTransport';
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
    saveRosterToDisk,
    enqueuePendingCommand,
    sendSessionFrame,
    sendTcpCommandV3,
    broadcastWsEvent,
  } = ctx;

  const getRuntimeSiteSecret = () => securityManager.getRuntimeSiteSecret();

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
}
