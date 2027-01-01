import dgram from 'dgram';
import { enumerateSubnetBroadcasts, lookupArpTable } from './lanTransport';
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

export function startUdpBeaconReceiver(
  ctx: LanListenersContext,
  _migrate: (newIp: string, hwid: string) => boolean,
  onSocketCreated: (socket: dgram.Socket) => void,
  onActiveChange: (active: boolean) => void
): void {
  try {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    onSocketCreated(sock);
    sock.on('error', err => {
      onActiveChange(false);
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'EADDRINUSE' && code !== 'EACCES') {
        console.warn('[Fleet UDP 9986] Listener note:', err.message);
      }
      try {
        sock.close();
      } catch {}
    });
    sock.on('message', async (msg, rinfo) => {
      if (!isAllowedLanIpv4(rinfo.address)) return;
      const vr = ctx.replayGuard.verifyAndUnseal(msg.toString('utf8'), ctx.getSiteSecret());
      if (!vr.ok || !vr.plaintext) return;
      try {
        const parsed = JSON.parse(vr.plaintext) as Record<string, unknown>;
        const rawHwid = sanitizeText(parsed.hwid, 32, vr.env?.sender_hwid || '');
        const payloadIp = typeof parsed.ip === 'string' ? parsed.ip.trim() : undefined;
        const activeSubnets = enumerateSubnetBroadcasts();
        const effectiveIp = resolveEffectiveIncomingIp(
          ctx.fleetRoster,
          rinfo.address,
          payloadIp,
          rawHwid,
          activeSubnets
        );
        const removedDups = absorbDuplicateHwidEntries(
          ctx.fleetRoster,
          ctx.cachedRulesByIp,
          ctx.pendingQueue,
          ctx.activeSessions,
          effectiveIp,
          rawHwid
        );
        const preExisting = ctx.fleetRoster.get(effectiveIp);
        let arpMac = '';
        if (!normalizeMac(parsed.mac) && !preExisting?.mac) {
          const arp = await lookupArpTable();
          arpMac = arp.get(effectiveIp) || arp.get(rinfo.address) || '';
        }
        const existing = ctx.fleetRoster.get(effectiveIp);
        const mac = normalizeMac(parsed.mac) || existing?.mac || arpMac || '';
        const isNew = !existing;
        const countAfter = ctx.fleetRoster.size + (isNew ? 1 : 0);
        const hwid = rawHwid || existing?.hwid || '';
        const sessionActive =
          ctx.activeSessions.has(effectiveIp) ||
          ctx.activeSessions.has(rinfo.address) ||
          Array.from(ctx.activeSessions.values()).some(
            s => s.reportedIp === effectiveIp || (Boolean(hwid) && s.peerHwid === hwid)
          );
        const prevHostname = existing?.hostname;
        const nextHostname = choosePreferredHostname(existing?.hostname, parsed.hostname, effectiveIp);
        const hostnameChanged = Boolean(existing && prevHostname !== nextHostname);
        const rec: ServerFleetHost = {
          ip: effectiveIp,
          port: parsePort(parsed.port ?? parsed.tcp_port, existing?.port || ctx.defaultTcpPort),
          seatNo: existing?.seatNo || `PC-${String(countAfter).padStart(2, '0')}`,
          hostname: nextHostname,
          mac,
          group: existing?.group || 'LAN',
          tags: existing?.tags || [],
          row: existing?.row || Math.floor((countAfter - 1) / 10) + 1,
          col: existing?.col || ((countAfter - 1) % 10) + 1,
          memo: existing?.memo || '',
          isSelf: existing?.isSelf || false,
          hwid,
          tier: sanitizeText(parsed.tier, 24, existing?.tier || 'TRIAL'),
          status: 'online',
          latencyMs: existing?.latencyMs ?? 1,
          rulesCount:
            typeof parsed.rules_count === 'number' ? parsed.rules_count : existing?.rulesCount || 0,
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
          sessionConnected: sessionActive || Boolean(parsed.session_connected),
          queuedCount: existing?.queuedCount || 0,
          lastAck: 'Beacon v3.0',
          lastError: undefined,
          lastSeenUtc: Math.floor(Date.now() / 1000),
        };
        ctx.fleetRoster.set(effectiveIp, rec);
        if (isNew || removedDups > 0 || hostnameChanged) ctx.saveRosterToDisk();
        ctx.broadcastWsEvent({ event: 'fleet_update' });
        if (
          ctx.pendingQueue.some(
            q => q.status === 'queued' && (q.targetIp === effectiveIp || (hwid && q.targetHwid === hwid))
          )
        ) {
          void ctx.flushPendingQueueForHost(effectiveIp, hwid);
        }
      } catch {
        // Ignore invalid telemetry payload
      }
    });
    sock.bind(ctx.defaultBeaconPort, () => {
      onActiveChange(true);
    });
  } catch {
    onActiveChange(false);
  }
}
