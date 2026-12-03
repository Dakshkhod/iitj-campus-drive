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

function connectSingle(url, topic, clientId, handlers, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let rx = new Uint8Array(0);
    let pingTimer = 0;
    const ws = new WebSocket(url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    const fail = reason => {
      if (pingTimer) clearInterval(pingTimer);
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
      fail('Relay connection failed.');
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
            send(message) {
              if (ws.readyState === 1) ws.send(encodePublish(topic, JSON.stringify(message)));
            },
            close() {
              clearInterval(pingTimer);
              try {
                if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0x00]));
                ws.close();
              } catch {}
            }
          });
        } else if (type === 0x30) {
          const parsed = parsePublishBody(flags, body);
          if (!parsed) return;
          try { handlers.onMessage?.(JSON.parse(parsed.text)); } catch {}
        }
      });
    };
  });
}

export async function connectRoomRelay(roomCode, clientId, handlers, brokers = cloudBrokers) {
  const topic = 'iitj-campus-drive/v1/rooms/' + roomCode;
  let lastError = null;
  for (const url of brokers) {
    try {
      return await connectSingle(url, topic, clientId, handlers);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Unable to reach an online room relay.');
}
