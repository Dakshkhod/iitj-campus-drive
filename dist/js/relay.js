const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const cloudBrokers = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  // Port 443: reachable from campus, office and hotel networks that block every unusual port.
  'wss://public.cloud.shiftr.io'
];

// Published guest logins for relays that require one.
const guestLogins = { 'wss://public.cloud.shiftr.io': ['public', 'public'] };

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

export function encodeConnect(clientId, keepaliveSeconds = 25, login = null) {
  return encodePacket(0x10, concatBytes(
    encodeString('MQTT'),
    new Uint8Array([4, login ? 0xc2 : 2, keepaliveSeconds >> 8, keepaliveSeconds & 255]),
    encodeString(clientId),
    ...(login ? login.map(encodeString) : [])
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
  const payload = body.subarray(start);
  return {
    topic: textDecoder.decode(body.subarray(2, 2 + topicLen)),
    payload,
    get text() { return textDecoder.decode(payload); }
  };
}

// Bytes a relay may leave buffered before the link is treated as hostile and dropped.
const maxPending = 128 * 1024;
const maxPayload = 16 * 1024;
const keyRounds = 120_000;
const hex = bytes => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');

/*
 * Public relays carry anyone's traffic, so a room never appears on them by name. The room code is
 * stretched with PBKDF2 into an AES-GCM key and a topic id: relay operators and other subscribers see
 * only an opaque topic and ciphertext, and a message that was not sealed with the room's key (forged,
 * altered or from another room) fails authentication and is dropped. Longer room codes are stronger.
 */
export async function roomSecrets(roomCode, subtle = globalThis.crypto?.subtle) {
  if (!subtle) throw new Error('Online rooms need a secure (https) page. Use the LAN server on Wi-Fi.');
  const material = await subtle.importKey('raw', textEncoder.encode(roomCode), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: textEncoder.encode('iitj-campus-drive/v2/room'), iterations: keyRounds },
    material, 384
  ));
  const key = await subtle.importKey('raw', bits.subarray(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const topic = 'iitj-campus-drive/v2/' + hex(bits.subarray(32));
  const context = textEncoder.encode(topic);
  return {
    topic,
    async seal(text) {
      const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: context }, key, textEncoder.encode(text)));
      return concatBytes(iv, sealed);
    },
    async open(bytes) {
      if (bytes.length < 29 || bytes.length > maxPayload) return null;
      try {
        const plain = await subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: context }, key, bytes.subarray(12));
        return textDecoder.decode(plain);
      } catch {
        return null;
      }
    }
  };
}

function connectSingle(url, topic, clientId, handlers, timeoutMs = 4500, Socket = globalThis.WebSocket, options = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let subscribed = false;
    let notifiedClose = false;
    let awaitingPong = false;
    let rx = new Uint8Array(0);
    let pingTimer = 0;
    const pingMs = options.pingMs ?? 12_500;
    const ws = new Socket(url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    const fail = reason => {
      clearTimeout(timer);
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = 0;
      if (!settled) {
        settled = true;
        try { ws.close(); } catch {}
        reject(new Error(reason));
      } else if (subscribed && !notifiedClose) {
        notifiedClose = true;
        handlers.onClose?.();
      }
    };
    const timer = setTimeout(() => fail('Connection timed out.'), timeoutMs);
    ws.onopen = () => ws.send(encodeConnect(clientId, 25, guestLogins[url]));
    ws.onerror = () => {
      if (!settled) fail('Relay connection failed.');
    };
    ws.onclose = () => {
      fail('Relay connection closed.');
    };
    ws.onmessage = ({ data }) => {
      if (!(data instanceof ArrayBuffer)) return;
      rx = concatBytes(rx, new Uint8Array(data));
      rx = decodePackets(rx, ({ type, flags, body }) => {
        awaitingPong = false;
        if (type === 0x20) {
          if (body.length >= 2 && body[1] === 0) ws.send(encodeSubscribe(topic));
          else fail('Relay refused connection.');
        } else if (type === 0x90) {
          if (body.length < 3 || body[2] === 0x80) {
            fail('Relay refused room subscription.');
            return;
          }
          clearTimeout(timer);
          settled = true;
          subscribed = true;
          pingTimer = setInterval(() => {
            if (notifiedClose || ws.readyState !== 1) return;
            if (awaitingPong) {
              // Half-open TCP/mobile drop: PINGRESP never returned within a full ping interval.
              try { ws.close(); } catch {}
              fail('Relay heartbeat timed out.');
              return;
            }
            awaitingPong = true;
            ws.send(new Uint8Array([0xc0, 0x00]));
          }, pingMs);
          resolve({
            url,
            get open() { return !notifiedClose && ws.readyState === 1; },
            // Bytes waiting in the socket; a congested link skips pose frames rather than queueing stale ones.
            get backlog() { return ws.bufferedAmount || 0; },
            send(payload) {
              if (!notifiedClose && ws.readyState === 1) ws.send(encodePublish(topic, payload));
            },
            close() {
              clearInterval(pingTimer);
              pingTimer = 0;
              notifiedClose = true;
              handlers.onClose = null;
              try {
                if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0x00]));
                ws.close();
              } catch {}
            }
          });
        } else if (type === 0x30) {
          const parsed = parsePublishBody(flags, body);
          if (parsed && parsed.topic === topic) handlers.onPayload?.(parsed.payload.slice());
        }
      });
      if (rx.length > maxPending) {
        rx = new Uint8Array(0);
        clearTimeout(timer);
        try { ws.close(); } catch {}
        fail('Relay sent an oversized packet.');
      }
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
 *
 * Frequent droppable traffic (poses, relayed voice) skips links nobody needs: the relay remembers which
 * links each player was heard on, and two links that reach everyone are enough.
 */
const heardWindowMs = 15_000;
const frequentLinks = 2;

export async function connectRoomRelay(roomCode, clientId, handlers, brokers = cloudBrokers, options = {}) {
  const secrets = await roomSecrets(roomCode, options.subtle);
  const topic = secrets.topic;
  const Socket = options.WebSocket || globalThis.WebSocket;
  const timeoutMs = options.timeoutMs || 9000;
  const pingMs = options.pingMs;
  const recent = new RecentIds();
  const links = new Map();
  const retry = new Map();
  let closed = false;
  let counter = 0;
  // Encryption is asynchronous. Every message starts at once and only its delivery waits its turn: a
  // chain of full round trips would fall ever further behind whenever the 3D scene keeps the page busy.
  let outbox = Promise.resolve();
  let inbox = Promise.resolve();
  const heard = new Map(); // player id -> Map(relay url -> last time heard there)
  const noteHeard = (url, id) => {
    if (typeof id !== 'string' || !id || id.length > 40) return;
    let on = heard.get(id);
    if (!on) {
      if (heard.size > 64) heard.clear();
      heard.set(id, on = new Map());
    }
    on.set(url, Date.now());
  };
  const frequentRoute = () => {
    const all = [...links.values()];
    const since = Date.now() - heardWindowMs;
    const active = [...heard.values()].filter(on => [...on.values()].some(at => at > since));
    if (!active.length) return all;
    const covering = all.filter(link => link.open && active.every(on => (on.get(link.url) || 0) > since));
    if (!covering.length) return all;
    return covering.sort((a, b) => brokers.indexOf(a.url) - brokers.indexOf(b.url)).slice(0, frequentLinks);
  };
  const report = () => handlers.onLinks?.([...links.values()].filter(link => link.open).length);
  // The same sealed message arrives once per relay; decrypt the first copy and share the result.
  const opened = new Map();
  const openOnce = payload => {
    const key = hex(payload.subarray(0, 12));
    const twin = opened.get(key);
    const text = twin ? twin.then(found => found ?? secrets.open(payload)) : secrets.open(payload);
    opened.set(key, text);
    if (opened.size > 256) opened.delete(opened.keys().next().value);
    return text;
  };
  const receive = (url, payload) => {
    if (closed) return;
    const opening = openOnce(payload);
    inbox = inbox.then(async () => {
      const text = await opening;
      if (closed || text === null) return;
      let message;
      try { message = JSON.parse(text); } catch { return; }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return;
      if (message.type === 'leave') heard.delete(message.id);
      else noteHeard(url, message.id || message.senderId || message.from);
      if (typeof message.mid === 'string' && recent.seen(message.mid)) return;
      handlers.onMessage?.(message);
    }).catch(() => {});
  };
  const open = (url, attempt = 0) => {
    const linkId = clientId + '-' + Math.random().toString(36).slice(2, 6);
    const linkHandlers = { onPayload: payload => receive(url, payload), onClose: null };
    return connectSingle(url, topic, linkId, linkHandlers, timeoutMs, Socket, { pingMs }).then(link => {
      if (closed) { link.close(); return link; }
      if (!link.open) {
        report();
        schedule(url, attempt + 1);
        return link;
      }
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
    const delay = Math.min(10_000, 800 * 2 ** Math.min(attempt, 4)) + Math.random() * 400;
    retry.set(url, setTimeout(() => {
      retry.delete(url);
      if (!closed && !links.has(url)) open(url, attempt).catch(() => {});
    }, delay));
  };
  const reconnectNow = () => {
    if (closed) return;
    for (const url of brokers) {
      const existing = links.get(url);
      if (existing?.open) continue;
      if (existing) { links.delete(url); try { existing.close(); } catch {} }
      const pendingTimer = retry.get(url);
      if (pendingTimer) { clearTimeout(pendingTimer); retry.delete(url); }
      open(url, 0).catch(() => {});
    }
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
    reconnectNow,
    send(message, { droppable = false } = {}) {
      if (closed) return;
      if (!message.mid) message.mid = clientId + '.' + (++counter).toString(36);
      const sealing = secrets.seal(JSON.stringify(message));
      outbox = outbox.then(async () => {
        const sealed = await sealing;
        for (const link of droppable ? frequentRoute() : links.values()) {
          if (droppable && link.backlog > 24_000) continue;
          link.send(sealed);
        }
      }).catch(() => {});
    },
    close() {
      closed = true;
      for (const timer of retry.values()) clearTimeout(timer);
      retry.clear();
      // Let queued messages (such as a goodbye) go out before the sockets close.
      const pending = [...links.values()];
      links.clear();
      outbox.finally(() => { for (const link of pending) link.close(); });
    }
  };
}
