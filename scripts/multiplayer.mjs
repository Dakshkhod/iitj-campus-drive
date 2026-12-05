import { randomBytes } from 'node:crypto';

const roomCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const bios = new Set(['walk', 'cycle', 'scooter', 'car']);
const allowedEmotes = new Set([
  'none', 'wave', 'dance', 'cheer', 'sit', 'tea', 'coffee', 'snack', 'hug', 'highfive',
  'namaste', 'clap', 'fistbump', 'selfie', 'laugh'
]);
const allowedInteractions = new Set([
  'wave', 'highfive', 'hug', 'dance', 'fistbump', 'namaste', 'selfie', 'chai',
  'ride-request', 'ride-leave', 'race-invite', 'race-accept', 'race-decline', 'race-finish',
  'tag-invite', 'tag-accept', 'tag-decline', 'tag-it', 'tag-end', 'ping'
]);
const allowedGenders = new Set(['boy', 'girl']);
const allowedOutfits = new Set(['jacket', 'hoodie', 'tee', 'kurti']);
const allowedBottoms = new Set(['jeans', 'cargos', 'shorts', 'skirt', 'palazzo']);
const allowedHair = new Set(['fade', 'quiff', 'parted', 'curly', 'waves', 'ponytail', 'braids', 'bun']);
const allowedEyewear = new Set(['none', 'shades', 'glasses']);
const maxRoomSize = 16;
const tickMillis = 50;
const silentExpiry = 30_000;
const maxBodyBytes = 2048;

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function bodyJson(request) {
  const expected = Number(request.headers['content-length'] || 0);
  if (expected > maxBodyBytes) {
    request.resume();
    return null;
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= maxBodyBytes) chunks.push(chunk);
  }
  if (size > maxBodyBytes) return null;
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

const isHexColor = value => Number.isInteger(value) && value >= 0 && value <= 0xffffff;

function sanitizeProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!allowedGenders.has(raw.gender)) return null;
  const profile = { gender: raw.gender };
  if (allowedOutfits.has(raw.outfit)) profile.outfit = raw.outfit;
  if (allowedBottoms.has(raw.bottomStyle)) profile.bottomStyle = raw.bottomStyle;
  if (allowedHair.has(raw.hairStyle)) profile.hairStyle = raw.hairStyle;
  if (allowedEyewear.has(raw.eyewear)) profile.eyewear = raw.eyewear;
  for (const field of ['top', 'bottom', 'shoes', 'skin', 'hairColor']) {
    if (isHexColor(raw[field])) profile[field] = raw[field];
  }
  if (raw.backpack === false || isHexColor(raw.backpack)) profile.backpack = raw.backpack;
  if (Number.isFinite(raw.height) && raw.height >= .90 && raw.height <= 1.12) profile.height = raw.height;
  return profile;
}

function sanitizeRiding(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.hostId !== 'string' || !raw.hostId || raw.hostId.length > 32) return null;
  if (!['pillion', 'cycle', 'car'].includes(raw.seat)) return null;
  return { hostId: raw.hostId, seat: raw.seat };
}

function validPose(data) {
  if (!data || !bios.has(data.mode)) return false;
  const limits = { x: 2400, z: 2400, yaw: Math.PI * 2, speed: 30 };
  if (data.y !== undefined && (!Number.isFinite(data.y) || data.y < -1 || data.y > 20)) return false;
  if (data.color !== undefined && !isHexColor(data.color)) return false;
  if (data.emote !== undefined && !allowedEmotes.has(data.emote)) return false;
  if (data.riding !== undefined && data.riding !== null && !sanitizeRiding(data.riding)) return false;
  if (data.profile !== undefined && !sanitizeProfile(data.profile)) return false;
  for (const [key, max] of [['vx', 60], ['vz', 60], ['steer', 1.5], ['seq', 1e12], ['t', 1e13]]) {
    if (data[key] !== undefined && !(Number.isFinite(data[key]) && Math.abs(data[key]) <= max)) return false;
  }
  if (data.away !== undefined && typeof data.away !== 'boolean') return false;
  return Object.entries(limits).every(([key, max]) => Number.isFinite(data[key]) && Math.abs(data[key]) <= max);
}

function emitEvent(room, eventName, payload) {
  if (!room) return;
  const packet = 'event: ' + eventName + '\ndata: ' + JSON.stringify(payload) + '\n\n';
  for (const player of room.values()) {
    if (player.stream && player.stream.writableLength < 32_000) player.stream.write(packet);
  }
}

export function createMultiplayer(inviteUrl = null) {
  const rooms = new Map();
  const sessions = new Map();

  function remove(client) {
    sessions.delete(client.session);
    const room = rooms.get(client.room);
    room?.delete(client.id);
    if (room) room.dirty = true;
    if (!room?.size) rooms.delete(client.room);
    client.stream?.end();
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
      json(response, 200, { transport: 'lan-host' });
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
      response.on('close', () => {
        if (client.stream === response) {
          client.stream = null;
          client.seen = Date.now();
          const current = rooms.get(client.room);
          if (current) current.dirty = true;
        }
      });
      return true;
    }

    if (request.method !== 'POST') {
      json(response, 405, { error: 'Unsupported multiplayer request.' });
      return true;
    }
    // All game clients send JSON from the same site.
    if (!request.headers['content-type']?.startsWith('application/json')) {
      request.resume();
      json(response, 415, { error: 'Send JSON.' });
      return true;
    }
    const data = await bodyJson(request);
    if (!data || typeof data !== 'object') {
      json(response, 400, { error: 'Invalid multiplayer request.' });
      return true;
    }

    if (url.pathname === '/multiplayer/join') {
      const code = roomCode(data.room);
      if (!/^[A-Z0-9-]{2,16}$/.test(code)) {
        json(response, 400, { error: 'Use 2–16 characters for the room code. Letters, numbers and hyphens are accepted.' });
        return true;
      }
      const name = typeof data.name === 'string' ? data.name.trim().replace(/\s+/g, ' ').slice(0, 18) : '';
      const room = rooms.get(code);
      if ((room?.size ?? 0) >= maxRoomSize || (sessions.size >= 256)) {
        json(response, 409, { error: 'The room or server is full.' });
        return true;
      }
      const id = randomBytes(9).toString('base64url');
      const session = randomBytes(24).toString('base64url');
      const profile = sanitizeProfile(data.profile);
      const client = { room: code, id, session, name: name || 'Explorer', profile, seen: Date.now(), pose: null, stream: null };
      if (!room) rooms.set(code, new Map());
      rooms.get(code).set(id, client);
      sessions.set(session, client);
      json(response, 200, { id, session, room: code, name: client.name, profile, inviteBase: inviteUrl?.() || null });
      return true;
    }

    const client = sessions.get(data.session);
    if (!client) { json(response, 404, { error: 'Room session expired.' }); return true; }
    if (url.pathname === '/multiplayer/leave') {
      remove(client);
      response.writeHead(204).end();
      return true;
    }
    if (url.pathname === '/multiplayer/pose' && validPose(data.pose)) {
      const now = Date.now();
      // Always keep the latest pose (broadcasts are already paced by the room tick). Poses carry their
      // own sequence number and send time, so clients can interpolate smoothly.
      {
        const { x, z, yaw, speed, mode, color, emote, riding, profile } = data.pose;
        const pose = { x, z, yaw, speed, mode, color };
        for (const key of ['y', 'vx', 'vz', 'steer', 'seq', 't']) if (data.pose[key] !== undefined) pose[key] = data.pose[key];
        if (data.pose.away) pose.away = true;
        if (emote !== undefined) pose.emote = emote;
        if (riding !== undefined) pose.riding = sanitizeRiding(riding);
        if (profile !== undefined) {
          client.profile = sanitizeProfile(profile);
          pose.profile = client.profile;
        }
        client.pose = pose;
        client.seen = now;
        const room = rooms.get(client.room);
        if (room) room.dirty = true;
      }
      response.writeHead(204).end();
      return true;
    }
    if (url.pathname === '/multiplayer/chat') {
      const text = typeof data.text === 'string' ? data.text.trim().replace(/\s+/g, ' ').slice(0, 160) : '';
      if (!text) {
        json(response, 400, { error: 'Empty chat message.' });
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
      if (!allowedInteractions.has(data.kind)) {
        json(response, 400, { error: 'Unsupported interaction.' });
        return true;
      }
      const room = rooms.get(client.room);
      const target = data.targetId === 'all' ? null : room?.get(data.targetId);
      if (data.targetId !== 'all' && !target) {
        json(response, 404, { error: 'Target player is no longer in the room.' });
        return true;
      }
      const label = typeof data.label === 'string' ? data.label.trim().replace(/\s+/g, ' ').slice(0, 48) : '';
      emitEvent(room, 'interaction', {
        id: randomBytes(6).toString('base64url'),
        kind: data.kind,
        fromId: client.id,
        fromName: client.name,
        targetId: data.targetId,
        targetName: target?.name || '',
        label,
        ts: Date.now()
      });
      response.writeHead(204).end();
      return true;
    }

    json(response, 400, { error: 'Invalid player pose.' });
    return true;
  }

  return {
    handle,
    close() {
      clearInterval(broadcast);
      for (const client of sessions.values()) remove(client);
    }
  };
}