import { randomBytes } from 'node:crypto';
import {
  cleanName, cleanText, interactionKinds, maxChatLength, maxLabelLength, maxRoomSize, RateLimit, roomCode,
  roomPattern, sanitizePose, sanitizeProfile, sanitizeSignal
} from '../dist/js/protocol.js';

const tickMillis = 50;
const silentExpiry = 30_000;
const maxBodyBytes = 2048;
const maxSessions = 256;
const maxSessionsPerAddress = 8;

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function bodyJson(request, limit = maxBodyBytes) {
  const expected = Number(request.headers['content-length'] || 0);
  if (expected > limit) return null;
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    // Stop reading at once rather than draining an oversized upload.
    if (size > limit) return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

// Browsers send Origin on cross-site POSTs. Requests from another site (or a DNS-rebound host name)
// must not be able to drive a player's session.
function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host; }
  catch { return false; }
}

function writeSse(stream, packet) {
  if (!stream || stream.destroyed || stream.writableEnded || stream.writableLength >= 32_000) return false;
  try {
    stream.write(packet);
    return true;
  } catch {
    return false;
  }
}

function emitEvent(room, eventName, payload) {
  if (!room) return;
  const packet = 'event: ' + eventName + '\ndata: ' + JSON.stringify(payload) + '\n\n';
  for (const player of room.values()) writeSse(player.stream, packet);
}

export function createMultiplayer(inviteUrl = null, securePort = null) {
  const rooms = new Map();
  const sessions = new Map();
  const perAddress = new Map();
  const joinLimits = new Map();

  function remove(client) {
    if (!sessions.delete(client.session)) return;
    const count = (perAddress.get(client.address) || 1) - 1;
    if (count > 0) perAddress.set(client.address, count);
    else perAddress.delete(client.address);
    const room = rooms.get(client.room);
    room?.delete(client.id);
    if (room) room.dirty = true;
    if (!room?.size) rooms.delete(client.room);
    client.stream?.end();
    client.stream = null;
  }

  function roomSnapshot(room) {
    return [...room.values()].filter(client => client.stream).map(player => {
      const item = { id: player.id, name: player.name, pose: player.pose };
      if (player.profile) item.profile = player.profile;
      return item;
    });
  }

  const broadcast = setInterval(() => {
    const now = Date.now();
    for (const client of sessions.values()) {
      if (!client.stream && now - client.seen > silentExpiry) remove(client);
    }
    for (const [address, limit] of joinLimits) if (now - limit.at > 60_000) joinLimits.delete(address);
    for (const room of rooms.values()) {
      // Send when a pose changed, plus a periodic refresh so late joiners and idle rooms stay in sync.
      if (!room.dirty && now - (room.lastSent || 0) < 1000) continue;
      room.dirty = false;
      room.lastSent = now;
      emitEvent(room, 'players', roomSnapshot(room));
    }
  }, tickMillis);
  broadcast.unref();

  async function handle(request, response, url) {
    if (!url.pathname.startsWith('/multiplayer/')) return false;
    if (request.method === 'GET' && url.pathname === '/multiplayer/status') {
      const port = securePort?.();
      json(response, 200, port ? { transport: 'lan-host', securePort: port } : { transport: 'lan-host' });
      return true;
    }
    if (request.method === 'GET' && url.pathname === '/multiplayer/events') {
      const client = sessions.get(url.searchParams.get('session'));
      if (!client) { json(response, 404, { error: 'Room session expired.' }); return true; }
      client.stream?.end();
      client.stream = response;
      client.seen = Date.now();
      response.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no'
      });
      response.write('retry: 1600\n\n');
      const room = rooms.get(client.room);
      if (room) room.dirty = true;
      if (room) response.write('event: players\ndata: ' + JSON.stringify(roomSnapshot(room)) + '\n\n');
      const dropStream = () => {
        if (client.stream === response) {
          client.stream = null;
          client.seen = Date.now();
          const current = rooms.get(client.room);
          if (current) current.dirty = true;
        }
      };
      response.on('close', dropStream);
      response.on('error', dropStream);
      return true;
    }

    if (request.method !== 'POST') {
      json(response, 405, { error: 'Unsupported multiplayer request.' });
      return true;
    }
    if (!sameOrigin(request)) {
      json(response, 403, { error: 'Cross-site multiplayer requests are not accepted.' });
      return true;
    }
    // JSON bodies cannot be sent cross-site without a preflight, which this server never approves.
    if (!request.headers['content-type']?.startsWith('application/json')) {
      json(response, 415, { error: 'Send JSON.' });
      return true;
    }
    const data = await bodyJson(request, url.pathname === '/multiplayer/signal' ? 16_384 : maxBodyBytes);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      json(response, 400, { error: 'Invalid multiplayer request.' });
      return true;
    }

    if (url.pathname === '/multiplayer/join') {
      const address = request.socket.remoteAddress || 'unknown';
      if (!joinLimits.has(address)) joinLimits.set(address, new RateLimit(.5, 6));
      if (!joinLimits.get(address).take()) {
        json(response, 429, { error: 'Too many joins. Wait a few seconds and try again.' });
        return true;
      }
      const code = roomCode(data.room);
      if (!roomPattern.test(code)) {
        json(response, 400, { error: 'Use 2–16 characters for the room code. Letters, numbers and hyphens are accepted.' });
        return true;
      }
      const room = rooms.get(code);
      if ((room?.size ?? 0) >= maxRoomSize || sessions.size >= maxSessions || (perAddress.get(address) || 0) >= maxSessionsPerAddress) {
        json(response, 409, { error: 'The room or server is full.' });
        return true;
      }
      const id = randomBytes(9).toString('base64url');
      const session = randomBytes(24).toString('base64url');
      const profile = sanitizeProfile(data.profile);
      const client = {
        room: code, id, session, address, name: cleanName(data.name), profile, seen: Date.now(), pose: null, stream: null,
        poses: new RateLimit(40, 40), chats: new RateLimit(1, 5), actions: new RateLimit(2, 8), signals: new RateLimit(30, 80)
      };
      if (!room) rooms.set(code, new Map());
      rooms.get(code).set(id, client);
      sessions.set(session, client);
      perAddress.set(address, (perAddress.get(address) || 0) + 1);
      json(response, 200, { id, session, room: code, name: client.name, profile, inviteBase: inviteUrl?.() || null });
      return true;
    }

    const client = typeof data.session === 'string' ? sessions.get(data.session) : null;
    if (!client) { json(response, 404, { error: 'Room session expired.' }); return true; }
    if (url.pathname === '/multiplayer/leave') {
      remove(client);
      response.writeHead(204).end();
      return true;
    }
    if (url.pathname === '/multiplayer/pose') {
      const pose = sanitizePose(data.pose);
      if (!pose) {
        json(response, 400, { error: 'Invalid player pose.' });
        return true;
      }
      client.seen = Date.now();
      // Over the limit the update is dropped quietly; the next one carries the latest state anyway.
      if (client.poses.take()) {
        if (pose.profile) client.profile = pose.profile;
        client.pose = pose;
        const room = rooms.get(client.room);
        if (room) room.dirty = true;
      }
      response.writeHead(204).end();
      return true;
    }
    if (url.pathname === '/multiplayer/chat') {
      const text = cleanText(data.text, maxChatLength);
      if (!text) {
        json(response, 400, { error: 'Empty chat message.' });
        return true;
      }
      client.seen = Date.now();
      if (!client.chats.take()) {
        json(response, 429, { error: 'Slow down: too many messages.' });
        return true;
      }
      emitEvent(rooms.get(client.room), 'chat', {
        id: randomBytes(6).toString('base64url'),
        senderId: client.id,
        senderName: client.name,
        text,
        ts: Date.now()
      });
      response.writeHead(204).end();
      return true;
    }
    if (url.pathname === '/multiplayer/interact') {
      if (!interactionKinds.has(data.kind)) {
        json(response, 400, { error: 'Unsupported interaction.' });
        return true;
      }
      client.seen = Date.now();
      const room = rooms.get(client.room);
      const target = data.targetId === 'all' ? null : typeof data.targetId === 'string' ? room?.get(data.targetId) : null;
      if (data.targetId !== 'all' && !target) {
        json(response, 404, { error: 'Target player is no longer in the room.' });
        return true;
      }
      if (!client.actions.take()) {
        json(response, 429, { error: 'Slow down: too many actions.' });
        return true;
      }
      emitEvent(room, 'interaction', {
        id: randomBytes(6).toString('base64url'),
        kind: data.kind,
        fromId: client.id,
        fromName: client.name,
        targetId: data.targetId,
        targetName: target?.name || '',
        label: cleanText(data.label, maxLabelLength),
        ts: Date.now()
      });
      response.writeHead(204).end();
      return true;
    }
    if (url.pathname === '/multiplayer/signal') {
      const clean = sanitizeSignal({
        fromId: client.id, fromName: client.name, toId: data.toId, kind: data.kind, payload: data.payload
      });
      if (!clean) {
        json(response, 400, { error: 'Invalid voice signal.' });
        return true;
      }
      client.seen = Date.now();
      const room = rooms.get(client.room);
      if (!client.signals.take()) {
        json(response, 429, { error: 'Slow down: too many voice signals.' });
        return true;
      }
      if (clean.toId === 'all') {
        const packet = 'event: signal\ndata: ' + JSON.stringify(clean) + '\n\n';
        for (const peer of room?.values() || []) {
          if (peer.id !== client.id) writeSse(peer.stream, packet);
        }
      } else {
        const target = room?.get(clean.toId);
        if (!target) {
          json(response, 404, { error: 'Target player is no longer in the room.' });
          return true;
        }
        writeSse(target.stream, 'event: signal\ndata: ' + JSON.stringify(clean) + '\n\n');
      }
      response.writeHead(204).end();
      return true;
    }

    json(response, 404, { error: 'Unknown multiplayer request.' });
    return true;
  }

  return {
    handle,
    close() {
      clearInterval(broadcast);
      for (const client of [...sessions.values()]) remove(client);
    }
  };
}
