const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const cloudBrokers = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081'
];

function concatBytes(...chunks) {
  const total = chunks.reduce((sum, item) => sum + item.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function encodeString(value) {
  const bytes = textEncoder.encode(value);
  return concatBytes(new Uint8Array([bytes.length >> 8, bytes.length & 255]), bytes);
}

function encodePacket(headerByte, body) {
  const lens = [];
  let n = body.length;
  do {
    let digit = n & 127;
    n >>= 7;
    if (n > 0) digit |= 128;
    lens.push(digit);
  } while (n > 0);
  return concatBytes(new Uint8Array([headerByte, ...lens]), body);
}

export function encodeConnect(clientId, keepaliveSeconds = 25) {
  return encodePacket(0x10, concatBytes(
    encodeString('MQTT'),
    new Uint8Array([4, 2, keepaliveSeconds >> 8, keepaliveSeconds & 255]),
    encodeString(clientId)
  ));
}

export function encodeSubscribe(topic, packetId = 1) {
  return encodePacket(0x82, concatBytes(
    new Uint8Array([packetId >> 8, packetId & 255]),
    encodeString(topic),
    new Uint8Array([0])
  ));
}

export function encodePublish(topic, payload) {
  const data = typeof payload === 'string' ? textEncoder.encode(payload) : payload;
  return encodePacket(0x30, concatBytes(encodeString(topic), data));
}

export function decodePackets(buffer, onPacket) {
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const header = buffer[offset];
    let pos = offset + 1;
    let multiplier = 1;
    let length = 0;
    let complete = false;
    while (pos < buffer.length) {
      const byte = buffer[pos++];
      length += (byte & 127) * multiplier;
      multiplier *= 128;
      if ((byte & 128) === 0) {
        complete = true;
        break;
      }
      if (multiplier > 128 * 128 * 128) return new Uint8Array(0);
    }
    if (!complete || pos + length > buffer.length) break;
    onPacket({ type: header & 0xf0, flags: header & 0x0f, body: buffer.subarray(pos, pos + length) });
    offset = pos + length;
  }
  return offset === 0 ? buffer : buffer.subarray(offset);
}

export function parsePublishBody(flags, body) {
  if (body.length < 2) return null;
  const topicLen = (body[0] << 8) | body[1];
  const qos = (flags >> 1) & 3;
  const start = 2 + topicLen + (qos > 0 ? 2 : 0);
  if (start > body.length) return null;
  return {
    topic: textDecoder.decode(body.subarray(2, 2 + topicLen)),
    text: textDecoder.decode(body.subarray(start))
  };
}

function connectSingle(url, topic, clientId, handlers, timeoutMs = 4500, Socket = globalThis.WebSocket) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let rx = new Uint8Array(0);
    let pingTimer = 0;
    const ws = new Socket(url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    const fail = reason => {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = 0;
      if (!settled) {
        settled = true;
        try { ws.close(); } catch {}
        reject(new Error(reason));
      } else {
        handlers.onClose?.();
      }
    };
    const timer = setTimeout(() => fail('Connection timed out.'), timeoutMs);
    ws.onopen = () => ws.send(encodeConnect(clientId));
    ws.onerror = () => {
      clearTimeout(timer);
      if (!settled) fail('Relay connection failed.');
    };
    ws.onclose = () => {
      clearTimeout(timer);
      fail('Relay connection closed.');
    };
    ws.onmessage = ({ data }) => {
      rx = concatBytes(rx, new Uint8Array(data));
      rx = decodePackets(rx, ({ type, flags, body }) => {
        if (type === 0x20) {
          if (body[1] === 0) ws.send(encodeSubscribe(topic));
          else { clearTimeout(timer); fail('Relay refused connection.'); }
        } else if (type === 0x90) {
          clearTimeout(timer);
          settled = true;
          pingTimer = setInterval(() => {
            if (ws.readyState === 1) ws.send(new Uint8Array([0xc0, 0x00]));
          }, 15_000);
          resolve({
            url,
            get open() { return ws.readyState === 1; },
            // Bytes waiting in the socket; a congested link skips pose frames rather than queueing stale ones.
            get backlog() { return ws.bufferedAmount || 0; },
            send(text) {
              if (ws.readyState === 1) ws.send(encodePublish(topic, text));
            },
            close() {
              clearInterval(pingTimer);
              handlers.onClose = null;
              try {
                if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0x00]));
                ws.close();
              } catch {}
            }
          });
        } else if (type === 0x30) {
          const parsed = parsePublishBody(flags, body);
          if (parsed) handlers.onText?.(parsed.text);
        }
      });
    };
  });
}

// Remembers recent message ids so a message delivered by several relays is handled once.
export class RecentIds {
  constructor(limit = 768) {
    this.limit = limit;
    this.set = new Set();
    this.queue = [];
  }

  seen(id) {
    if (this.set.has(id)) return true;
    this.set.add(id);
    this.queue.push(id);
    if (this.queue.length > this.limit) this.set.delete(this.queue.shift());
    return false;
  }
}

/*
 * Joins a room on every public relay at once. Players on different networks reach the same room even
 * when one relay is blocked or slow for them. Each message goes out on every link and the first copy
 * to arrive wins, so latency follows the fastest relay both players share. Dropped links reconnect on
 * their own with backoff. `onLinks(count)` reports how many relays are connected.
 */
export async function connectRoomRelay(roomCode, clientId, handlers, brokers = cloudBrokers, options = {}) {
  const topic = 'iitj-campus-drive/v1/rooms/' + roomCode;
  const Socket = options.WebSocket || globalThis.WebSocket;
  const timeoutMs = options.timeoutMs || 4500;
  const recent = new RecentIds();
  const links = new Map();
  const retry = new Map();
  let closed = false;
  let counter = 0;
  const report = () => handlers.onLinks?.([...links.values()].filter(link => link.open).length);
  const receive = text => {
    if (closed) return;
    let message;
    try { message = JSON.parse(text); } catch { return; }
    if (message && typeof message.mid === 'string' && recent.seen(message.mid)) return;
    handlers.onMessage?.(message);
  };
  const open = (url, attempt = 0) => {
    const linkId = clientId + '-' + Math.random().toString(36).slice(2, 6);
    const linkHandlers = { onText: receive, onClose: null };
    return connectSingle(url, topic, linkId, linkHandlers, timeoutMs, Socket).then(link => {
      if (closed) { link.close(); return link; }
      links.set(url, link);
      linkHandlers.onClose = () => {
        if (links.get(url) === link) links.delete(url);
        report();
        schedule(url, 0);
      };
      report();
      handlers.onLinkUp?.(url);
      return link;
    }, error => {
      if (!closed) schedule(url, attempt + 1);
      throw error;
    });
  };
  const schedule = (url, attempt) => {
    if (closed || retry.has(url)) return;
    const delay = Math.min(15_000, 1200 * 2 ** Math.min(attempt, 4)) + Math.random() * 400;
    retry.set(url, setTimeout(() => {
      retry.delete(url);
      if (!closed && !links.has(url)) open(url, attempt).catch(() => {});
    }, delay));
  };
  const attempts = brokers.map(url => open(url));
  try {
    await Promise.any(attempts);
  } catch {
    closed = true;
    for (const timer of retry.values()) clearTimeout(timer);
    throw new Error('Unable to reach an online room relay.');
  }
  return {
    get links() { return [...links.values()].filter(link => link.open).length; },
    get urls() { return [...links.keys()]; },
    send(message, { droppable = false } = {}) {
      if (closed) return;
      if (!message.mid) message.mid = clientId + '.' + (++counter).toString(36);
      const text = JSON.stringify(message);
      for (const link of links.values()) {
        if (droppable && link.backlog > 24_000) continue;
        link.send(text);
      }
    },
    close() {
      closed = true;
      for (const timer of retry.values()) clearTimeout(timer);
      retry.clear();
      for (const link of links.values()) link.close();
      links.clear();
    }
  };
}
