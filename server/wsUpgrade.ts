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

    // Handle control frames per RFC 6455 (close -> echo close & destroy, ping -> unmask & echo pong payload)
    netSocket.on('data', buf => {
      if (buf.length < 2) return;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      const len = buf[1] & 0x7f;
      if (opcode === 0x08) {
        wsSubscribers.delete(netSocket);
        try { netSocket.write(Buffer.from([0x88, 0x00])); } catch {}
        netSocket.destroy();
      } else if (opcode === 0x09 && len < 126) {
        const maskOffset = 2;
        const dataOffset = masked ? maskOffset + 4 : maskOffset;
        if (buf.length >= dataOffset + len) {
          const pong = Buffer.allocUnsafe(2 + len);
          pong[0] = 0x8a;
          pong[1] = len;
          for (let i = 0; i < len; i++) {
            const b = buf[dataOffset + i];
            pong[2 + i] = masked ? b ^ buf[maskOffset + (i % 4)] : b;
          }
          try { netSocket.write(pong); } catch {}
        }
      }
    });

    const removeWs = () => wsSubscribers.delete(netSocket);
    netSocket.on('close', removeWs);
    netSocket.on('error', removeWs);
  });
}
