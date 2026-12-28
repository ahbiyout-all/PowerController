import crypto from 'crypto';
import type http from 'http';
import type net from 'net';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Attaches the native RFC 6455 `/ws/fleet` HTTP upgrade handler with same-origin
 * CSWSH protection and close/ping control frame handling.
 */
export function attachFleetWsUpgrade(httpServer: http.Server, wsSubscribers: Set<net.Socket>): void {
  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath !== '/ws/fleet') return;

    // Validate same-origin/host for CSWSH protection
    const originHeader = req.headers.origin;
    const hostHeader = req.headers.host;
    if (originHeader && hostHeader) {
      try {
        const originHost = new URL(originHeader).host;
        if (originHost !== hostHeader) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      } catch {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    const key = req.headers['sec-websocket-key'];
    if (typeof key !== 'string' || !key) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(`${key}${WS_MAGIC_GUID}`)
      .digest('base64');

    const netSocket = socket as net.Socket;
    netSocket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n')
    );

    if (head && head.length > 0) netSocket.unshift(head);
    wsSubscribers.add(netSocket);

    // Handle control frames per RFC 6455 across fragmented/concatenated TCP chunks
    const MAX_PENDING_BYTES = 1024 * 1024;
    let pendingBuf: Buffer = Buffer.alloc(0);
    netSocket.on('data', chunk => {
      pendingBuf = pendingBuf.length > 0 ? Buffer.concat([pendingBuf, chunk]) : chunk;
      if (pendingBuf.length > MAX_PENDING_BYTES) {
        wsSubscribers.delete(netSocket);
        netSocket.destroy();
        return;
      }
      let offset = 0;
      while (pendingBuf.length - offset >= 2) {
        const opcode = pendingBuf[offset] & 0x0f;
        const masked = (pendingBuf[offset + 1] & 0x80) !== 0;
        let len = pendingBuf[offset + 1] & 0x7f;
        if (opcode >= 0x08 && len >= 126) {
          wsSubscribers.delete(netSocket);
          netSocket.destroy();
          return;
        }
        let headerLen = 2;
        if (len === 126) {
          if (pendingBuf.length - offset < 4) break;
          len = pendingBuf.readUInt16BE(offset + 2);
          headerLen = 4;
        } else if (len === 127) {
          if (pendingBuf.length - offset < 10) break;
          const bigLen = pendingBuf.readBigUInt64BE(offset + 2);
          if (bigLen > BigInt(MAX_PENDING_BYTES)) {
            wsSubscribers.delete(netSocket);
            netSocket.destroy();
            return;
          }
          len = Number(bigLen);
          headerLen = 10;
        }
        const maskOffset = offset + headerLen;
        const dataOffset = masked ? maskOffset + 4 : maskOffset;
        const frameEnd = dataOffset + len;
        if (pendingBuf.length < frameEnd) break;

        if (opcode === 0x08) {
          wsSubscribers.delete(netSocket);
          try { netSocket.write(Buffer.from([0x88, 0x00])); } catch {}
          netSocket.destroy();
          return;
        } else if (opcode === 0x09) {
          const pong = Buffer.allocUnsafe(2 + len);
          pong[0] = 0x8a;
          pong[1] = len;
          for (let i = 0; i < len; i++) {
            const b = pendingBuf[dataOffset + i];
            pong[2 + i] = masked ? b ^ pendingBuf[maskOffset + (i % 4)] : b;
          }
          try { netSocket.write(pong); } catch {}
        }
        offset = frameEnd;
      }
      pendingBuf = offset > 0 ? pendingBuf.subarray(offset) : pendingBuf;
    });

    const removeWs = () => wsSubscribers.delete(netSocket);
    netSocket.on('close', removeWs);
    netSocket.on('error', removeWs);
  });
}
