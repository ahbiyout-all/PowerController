import crypto from 'crypto';
import net from 'net';
import { sealPayloadV3 } from '../src/utils/protocolV3';
import { serverHwid } from './lanTransport';
import { isAllowedLanIpv4, sanitizeText } from './networkUtils';
import {
  computeEcdhP256SharedSecretHex,
  derivePairingWrapKey,
} from './pairingCrypto';
import type { LanListenersContext } from './lanListeners';

export function startPairingTcpListener(
  ctx: LanListenersContext,
  getActiveSessionPort: () => number,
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
      let buf = '';
      socket.setTimeout(4000);
      socket.on('timeout', () => socket.destroy());
      socket.on('error', () => socket.destroy());
      socket.on('data', chunk => {
        buf += chunk.toString('utf8');
        if (buf.length > 65536) {
          socket.destroy();
          return;
        }
        const idx = buf.indexOf('\n');
        const raw = idx !== -1 ? buf.slice(0, idx).trim() : buf.trim();
        if (!raw.endsWith('}')) return;

        let respObj: Record<string, unknown> = { ok: false, message: 'Unsupported pairing_op' };
        try {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          if (parsed.pairing_op === 'pair_confirm' && !parsed.cipher_payload) {
            const reqId = sanitizeText(parsed.req_id, 64, '');
            const approved = Boolean(parsed.approved);
            const clientHwid = sanitizeText(parsed.client_hwid, 64, '');
            const clientPub = sanitizeText(parsed.client_pubkey_hex, 200, '');
            const proofHmac = sanitizeText(parsed.proof_hmac, 128, '').toLowerCase();
            const sess = ctx.pairingSessions.get(reqId);
            if (!sess) {
              respObj = { ok: false, message: 'Unknown pairing request ID' };
            } else if (sess.status !== 'awaiting_approval') {
              respObj = {
                ok: false,
                status: sess.status,
                message: 'Pairing request is no longer awaiting approval',
              };
            } else if (sess.expiresUtc > 0 && Math.floor(Date.now() / 1000) > sess.expiresUtc) {
              sess.status = 'expired';
              sess.message = 'Pairing request expired';
              ctx.broadcastWsEvent({
                event: 'pairing_update',
                req_id: reqId,
                target_ip: sess.targetIp,
                client_hwid: sess.clientHwid,
                client_hostname: sess.clientHostname,
                sas_code: sess.sasCode,
                status: 'expired',
                created_utc: sess.createdUtc,
                expires_utc: sess.expiresUtc,
              });
              respObj = { ok: false, status: 'expired', message: 'Pairing request expired' };
            } else if (sess.clientHwid && clientHwid !== sess.clientHwid) {
              respObj = { ok: false, message: 'Client HWID mismatch for pairing request' };
            } else if (!approved) {
              sess.status = 'declined';
              sess.message = 'Client declined pairing';
              ctx.broadcastWsEvent({
                event: 'pairing_update',
                req_id: reqId,
                target_ip: sess.targetIp,
                client_hwid: sess.clientHwid,
                client_hostname: sess.clientHostname,
                sas_code: sess.sasCode,
                status: 'declined',
                created_utc: sess.createdUtc,
                expires_utc: sess.expiresUtc,
              });
              respObj = { ok: true, status: 'declined' };
            } else if (sess.clientPubkeyHex && clientPub.toLowerCase() !== sess.clientPubkeyHex.toLowerCase()) {
              respObj = { ok: false, message: 'Client public key mismatch for pairing request' };
            } else {
              const sharedX = computeEcdhP256SharedSecretHex(sess.ecdh, clientPub);
              if (!sharedX) {
                respObj = { ok: false, message: 'ECDH shared secret derivation failed' };
              } else {
                const wrapKey = derivePairingWrapKey(sharedX, serverHwid(), clientHwid);
                const expectedProof = crypto
                  .createHmac('sha256', Buffer.from(wrapKey, 'utf8'))
                  .update(`APPROVE:${reqId}`, 'utf8')
                  .digest('hex')
                  .toLowerCase();
                const match =
                  expectedProof.length === proofHmac.length &&
                  /^[0-9a-f]{64}$/.test(proofHmac) &&
                  crypto.timingSafeEqual(
                    Buffer.from(expectedProof, 'utf8'),
                    Buffer.from(proofHmac, 'utf8')
                  );
                if (!match) {
                  respObj = { ok: false, message: 'Invalid pairing proof HMAC' };
                } else {
                  const sealedSecret = sealPayloadV3(ctx.getSiteSecret(), wrapKey);
                  sess.status = 'completed';
                  sess.message = 'Paired securely via ECDH P-256';
                  sess.clientHwid = clientHwid;
                  const hostIp = sess.targetIp || peerIp;
                  const existing = ctx.fleetRoster.get(hostIp);
                  const nextIdx = ctx.fleetRoster.size + (existing ? 0 : 1);
                  ctx.fleetRoster.set(hostIp, {
                    ip: hostIp,
                    port: sess.targetPort || ctx.defaultTcpPort,
                    seatNo: existing?.seatNo || `PC-${String(nextIdx).padStart(2, '0')}`,
                    hostname: existing?.hostname || sess.clientHostname || hostIp,
                    mac: existing?.mac || '',
                    group: existing?.group || 'LAN',
                    tags: existing?.tags || [],
                    row: existing?.row || Math.floor((nextIdx - 1) / 10) + 1,
                    col: existing?.col || ((nextIdx - 1) % 10) + 1,
                    memo: existing?.memo || '',
                    isSelf: existing?.isSelf || false,
                    hwid: clientHwid,
                    tier: existing?.tier || 'TRIAL',
                    status: 'online',
                    latencyMs: existing?.latencyMs ?? 1,
                    rulesCount: existing?.rulesCount ?? 0,
                    timerRunning: existing?.timerRunning ?? false,
                    timerPaused: existing?.timerPaused ?? false,
                    remainingSeconds: existing?.remainingSeconds ?? 0,
                    activeMode: existing?.activeMode,
                    paired: true,
                    samePcLinked: existing?.samePcLinked ?? false,
                    sessionConnected: existing?.sessionConnected ?? false,
                    queuedCount: existing?.queuedCount ?? 0,
                    lastAck: 'Paired v3.0',
                    lastSeenUtc: Math.floor(Date.now() / 1000),
                  });
                  ctx.saveRosterToDisk();
                  ctx.broadcastWsEvent({
                    event: 'pairing_update',
                    req_id: reqId,
                    target_ip: hostIp,
                    client_hwid: clientHwid,
                    client_hostname: sess.clientHostname,
                    sas_code: sess.sasCode,
                    status: 'completed',
                    created_utc: sess.createdUtc,
                    expires_utc: sess.expiresUtc,
                  });
                  ctx.broadcastWsEvent({ event: 'fleet_update' });
                  respObj = {
                    ok: true,
                    status: 'completed',
                    scheduler_hwid: serverHwid(),
                    scheduler_session_port: getActiveSessionPort(),
                    sealed_secret: sealedSecret,
                  };
                }
              }
            }
          }
        } catch {
          respObj = { ok: false, message: 'Invalid JSON' };
        }
        socket.end(`${JSON.stringify(respObj)}\n`);
      });
    });

    onServerCreated(srv);
    srv.once('error', err => {
      const code = (err as NodeJS.ErrnoException).code;
      if (port === ctx.defaultPairingPort && (code === 'EADDRINUSE' || code === 'EACCES')) {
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
  tryListen(ctx.defaultPairingPort);
}
