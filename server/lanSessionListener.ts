import net from 'net';
import { buildEnvelopeV3 } from '../src/utils/protocolV3';
import { normalizeRemoteRulesArray } from './fleetStoreHelpers';
import { enumerateSubnetBroadcasts, serverHwid } from './lanTransport';
import {
  choosePreferredHostname,
  isAllowedLanIpv4,
  normalizeMac,
  parsePort,
  sanitizeText,
} from './networkUtils';
import {
  absorbDuplicateHwidEntries,
  resolveEffectiveIncomingIp,
  type LanListenersContext,
  type ServerFleetHost,
} from './lanListeners';

export function startSessionServer(
  ctx: LanListenersContext,
  _migrate: (newIp: string, hwid: string) => boolean,
  onServerCreated: (server: net.Server) => void,
  onActivePortChange: (port: number) => void
): void {
  const tryListen = (port: number) => {
    const srv = net.createServer(socket => {
      const peerIp = (socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (!isAllowedLanIpv4(peerIp)) {
        socket.destroy();
        return;
      }
      socket.setKeepAlive(true, 10000);
      socket.setNoDelay(true);
      let recvBuf = '';
      let authed = false;
      let peerHwid = '';
      let reportedIp = '';
      let peerTcpPort = ctx.defaultTcpPort;

      const cleanup = () => {
        if (!authed) return;
        const cur = ctx.activeSessions.get(peerIp);
        if (cur && cur.socket !== socket) {
          return;
        }
        if (cur && cur.socket === socket) {
          ctx.activeSessions.delete(peerIp);
        }
        let rec = (reportedIp ? ctx.fleetRoster.get(reportedIp) : undefined) || ctx.fleetRoster.get(peerIp);
        if (!rec && peerHwid) {
          for (const candidate of ctx.fleetRoster.values()) {
            if (candidate.hwid === peerHwid) {
              rec = candidate;
              break;
            }
          }
        }
        if (rec) {
          const stillConnected = Array.from(ctx.activeSessions.values()).some(
            s =>
              s.socket !== socket &&
              ((Boolean(peerHwid) && s.peerHwid === peerHwid) ||
                s.peerIp === rec!.ip ||
                s.reportedIp === rec!.ip)
          );
          if (!stillConnected) {
            rec.sessionConnected = false;
            if (rec.lastAck?.startsWith('Session')) rec.lastAck = 'Session Closed';
          }
        }
        ctx.broadcastWsEvent({ event: 'fleet_update' });
      };

      socket.on('close', cleanup);
      socket.on('error', () => {
        cleanup();
        socket.destroy();
      });

      socket.on('data', chunk => {
        recvBuf += chunk.toString('utf8');
        if (recvBuf.length > 131072) {
          socket.destroy();
          return;
        }
        while (true) {
          const nl = recvBuf.indexOf('\n');
          if (nl === -1) break;
          const line = recvBuf.slice(0, nl).trim();
          recvBuf = recvBuf.slice(nl + 1);
          if (!line) continue;

          const secret = ctx.getSiteSecret();
          const vr = ctx.replayGuard.verifyAndUnseal(line, secret);
          if (!vr.ok || !vr.plaintext) {
            if (!authed) {
              socket.destroy();
              return;
            }
            continue;
          }

          try {
            const parsed = JSON.parse(vr.plaintext) as Record<string, unknown>;
            const ftype = sanitizeText(parsed.type, 32, 'heartbeat');
            const payloadIp =
              typeof parsed.ip === 'string' && isAllowedLanIpv4(parsed.ip)
                ? parsed.ip.trim()
                : '';
            if (payloadIp && payloadIp !== '127.0.0.1') {
              reportedIp = payloadIp;
            }

            if (!authed) {
              if (ftype !== 'session_auth') {
                socket.destroy();
                return;
              }
              authed = true;
              peerHwid = sanitizeText(parsed.hwid, 32, vr.env?.sender_hwid || '');
              peerTcpPort = parsePort(parsed.tcp_port ?? parsed.port, ctx.defaultTcpPort);
              ctx.activeSessions.set(peerIp, {
                socket,
                peerIp,
                reportedIp: reportedIp || undefined,
                peerHwid,
                tcpPort: peerTcpPort,
                connectedAt: Math.floor(Date.now() / 1000),
              });
              const ackEnv = buildEnvelopeV3(
                JSON.stringify({ type: 'session_auth_ack', ok: true, scheduler_hwid: serverHwid() }),
                secret,
                serverHwid(),
                peerIp
              );
              socket.write(`${JSON.stringify(ackEnv)}\n`);
            } else if (reportedIp) {
              const cur = ctx.activeSessions.get(peerIp);
              if (cur && cur.socket === socket) {
                cur.reportedIp = reportedIp;
              }
            }

            const activeSubnets = enumerateSubnetBroadcasts();
            const effectiveIp = resolveEffectiveIncomingIp(
              ctx.fleetRoster,
              peerIp,
              reportedIp || payloadIp,
              peerHwid,
              activeSubnets
            );
            const removedDups = absorbDuplicateHwidEntries(
              ctx.fleetRoster,
              ctx.cachedRulesByIp,
              ctx.pendingQueue,
              ctx.activeSessions,
              effectiveIp,
              peerHwid
            );

            if (ftype === 'rules_list') {
              const rules = normalizeRemoteRulesArray(parsed.rules);
              ctx.cachedRulesByIp.set(effectiveIp, rules);
              const existing = ctx.fleetRoster.get(effectiveIp);
              if (existing) {
                existing.rulesCount = rules.length;
                existing.sessionConnected = true;
                existing.lastSeenUtc = Math.floor(Date.now() / 1000);
                ctx.saveRosterToDisk();
              } else if (removedDups > 0) {
                ctx.saveRosterToDisk();
              }
              ctx.broadcastWsEvent({ event: 'device_rules', ip: effectiveIp, rules });
              ctx.broadcastWsEvent({ event: 'fleet_update' });
              continue;
            }

            const existing = ctx.fleetRoster.get(effectiveIp);
            const isNew = !existing;
            const countAfter = ctx.fleetRoster.size + (isNew ? 1 : 0);
            const prevHostname = existing?.hostname;
            const nextHostname = choosePreferredHostname(existing?.hostname, parsed.hostname, effectiveIp);
            const hostnameChanged = Boolean(existing && prevHostname !== nextHostname);
            const rec: ServerFleetHost = {
              ip: effectiveIp,
              port: parsePort(parsed.tcp_port ?? parsed.port, existing?.port || peerTcpPort),
              seatNo: existing?.seatNo || `PC-${String(countAfter).padStart(2, '0')}`,
              hostname: nextHostname,
              mac: normalizeMac(parsed.mac) || existing?.mac || '',
              group: existing?.group || 'LAN',
              tags: existing?.tags || [],
              row: existing?.row || Math.floor((countAfter - 1) / 10) + 1,
              col: existing?.col || ((countAfter - 1) % 10) + 1,
              memo: existing?.memo || '',
              isSelf: existing?.isSelf || false,
              hwid: peerHwid || existing?.hwid || '',
              tier: sanitizeText(parsed.tier, 24, existing?.tier || 'TRIAL'),
              status: 'online',
              latencyMs: existing?.latencyMs ?? 1,
              rulesCount:
                typeof parsed.rules_count === 'number'
                  ? parsed.rules_count
                  : existing?.rulesCount || 0,
              timerRunning:
                typeof parsed.timer_running === 'boolean'
                  ? parsed.timer_running
                  : existing?.timerRunning || false,
              timerPaused:
                typeof parsed.timer_paused === 'boolean'
                  ? parsed.timer_paused
                  : existing?.timerPaused || false,
              remainingSeconds:
                typeof parsed.remaining_seconds === 'number'
                  ? parsed.remaining_seconds
                  : existing?.remainingSeconds || 0,
              activeMode:
                typeof parsed.active_mode === 'string'
                  ? parsed.active_mode.trim()
                    ? sanitizeText(parsed.active_mode, 24, '')
                    : ''
                  : existing?.activeMode || '',
              paired: typeof parsed.paired === 'boolean' ? parsed.paired : existing?.paired || false,
              samePcLinked:
                typeof parsed.same_pc_linked === 'boolean'
                  ? parsed.same_pc_linked
                  : existing?.samePcLinked || false,
              sessionConnected: true,
              queuedCount: existing?.queuedCount || 0,
              lastAck: ftype === 'session_auth' ? 'Session Active' : 'Session Telemetry',
              lastError: undefined,
              lastSeenUtc: Math.floor(Date.now() / 1000),
            };
            ctx.fleetRoster.set(effectiveIp, rec);
            if (isNew || removedDups > 0 || hostnameChanged) ctx.saveRosterToDisk();
            ctx.broadcastWsEvent({ event: 'fleet_update' });

            if (ftype === 'session_auth') {
              void ctx.flushPendingQueueForHost(effectiveIp, peerHwid);
            }
          } catch {
            // Ignore malformed JSON inside envelope
          }
        }
      });
    });

    onServerCreated(srv);
    srv.once('error', err => {
      const code = (err as NodeJS.ErrnoException).code;
      if (port === ctx.defaultSessionPort && (code === 'EADDRINUSE' || code === 'EACCES')) {
        tryListen(0);
      }
    });
    srv.listen(port, '0.0.0.0', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        onActivePortChange(addr.port);
      }
    });
  };
  tryListen(ctx.defaultSessionPort);
}
