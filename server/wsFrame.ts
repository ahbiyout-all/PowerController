import type net from 'net';

// RFC 6455 unmasked server-to-client UTF-8 WebSocket text frame encoder
export function encodeWsTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  let header: Buffer;
  if (payload.length < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x81;
    header[1] = payload.length;
  } else if (payload.length < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  return Buffer.concat([header, payload]);
}

export function sendWsTextFrame(socket: net.Socket, text: string): boolean {
  if (socket.destroyed || !socket.writable) return false;
  try {
    socket.write(encodeWsTextFrame(text));
    return true;
  } catch {
    return false;
  }
}
