import crypto from 'crypto';
import type express from 'express';
import {
  isAllowedLanIpv4,
  parsePort,
  sanitizeText,
} from './networkUtils';
import {
  normalizeRemoteRulesArray,
  type RemoteScheduleRule,
} from './fleetStoreHelpers';
import { runPool } from './lanTransport';
import type { FleetRoutesContext } from './fleetRoutes';

/**
 * Registers fleet rules query/sync and batch timer control endpoints:
 * POST /api/fleet/rules, POST /api/fleet/rules/sync, POST /api/fleet/timer-control.
 */
export function registerFleetRulesRoutes(router: express.Router, ctx: FleetRoutesContext): void {
  const {
    defaultTcpPort,
    fleetRoster,
    cachedRulesByIp,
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

  router.post('/api/fleet/rules', operatorAuth.requireRole('viewer'), async (req, res) => {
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

  router.post('/api/fleet/rules/sync', operatorAuth.requireRole('operator'), async (req, res) => {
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

    const applyOptimisticRulesSync = (prevRules: RemoteScheduleRule[]): RemoteScheduleRule[] => {
      if (op === 'replace' && Array.isArray(wireRules)) {
        return normalizeRemoteRulesArray(wireRules);
      }
      if (op === 'toggle' && ruleId) {
        return prevRules.map(r => (r.id === ruleId ? { ...r, enabled } : r));
      }
      if (op === 'delete' && ruleId) {
        return prevRules.filter(r => r.id !== ruleId);
      }
      if (op === 'upsert') {
        if (Array.isArray(wireRules) && wireRules.length > 0) {
          const nextList = [...prevRules];
          for (const nr of normalizeRemoteRulesArray(wireRules)) {
            const idx = nextList.findIndex(
              r => r.id === nr.id || (r.ruleName === nr.ruleName && r.scheduleTime === nr.scheduleTime)
            );
            if (idx >= 0) nextList[idx] = nr;
            else nextList.push(nr);
          }
          return nextList;
        }
        if (payloadObj.rule_name) {
          const nr: RemoteScheduleRule = {
            id: ruleId || `net-${crypto.randomBytes(3).toString('hex')}`,
            ruleName: String(payloadObj.rule_name),
            cmd: String(payloadObj.cmd || 'alarm'),
            scheduleTime: String(payloadObj.time || '18:00'),
            daysCsv: sanitizeText(payloadObj.days_csv, 32, '0,1,2,3,4,5,6'),
            enabled,
            forceClose: typeof payloadObj.force_close === 'boolean' ? payloadObj.force_close : true,
          };
          const nextList = [...prevRules];
          const idx = nextList.findIndex(
            r => r.id === nr.id || (r.ruleName === nr.ruleName && r.scheduleTime === nr.scheduleTime)
          );
          if (idx >= 0) nextList[idx] = nr;
          else nextList.push(nr);
          return nextList;
        }
      }
      return prevRules;
    };

    if (sendSessionFrame(ip, payloadObj)) {
      const existing = fleetRoster.get(ip);
      const updatedRules = applyOptimisticRulesSync(cachedRulesByIp.get(ip) || []);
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
      const ackHasExplicitRules = ack.ackJson && Array.isArray(ack.ackJson.rules);
      const ackRules = ackHasExplicitRules ? normalizeRemoteRulesArray(ack.ackJson!.rules) : [];
      const optimisticRules = applyOptimisticRulesSync(cachedRulesByIp.get(ip) || []);
      const outRules =
        ackHasExplicitRules && (ackRules.length > 0 || op === 'replace' || op === 'delete')
          ? ackRules
          : optimisticRules;
      cachedRulesByIp.set(ip, outRules);
      const existing = fleetRoster.get(ip);
      if (existing) {
        if (ack.ackJson && typeof ack.ackJson.rules_count === 'number') {
          existing.rulesCount = ack.ackJson.rules_count;
        } else {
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

  router.post('/api/fleet/timer-control', operatorAuth.requireRole('operator'), async (req, res) => {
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
    const actor = operatorAuth.getActorLabel(req);
    auditLogger.record({
      actor: actor.actor,
      role: actor.role,
      action: `timer.${action}`,
      targets,
      outcome: delivered === targets.length ? 'ok' : delivered > 0 ? 'partial' : 'failed',
      detail: `Timer control ${action}: ${delivered} delivered, ${queued} queued`,
      clientIp: req.ip,
    });
    broadcastWsEvent({ event: 'fleet_update' });
    res.json({ ok: true, delivered, queued, hosts: Array.from(fleetRoster.values()) });
  });
}
