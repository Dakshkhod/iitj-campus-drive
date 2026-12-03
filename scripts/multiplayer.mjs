import { randomBytes } from 'node:crypto';

const roomCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const bios = new Set(['walk', 'cycle', 'scooter', 'car']);
const maxRoomSize = 16;
const tickMillis = 85;
const silentExpiry = 30_000;

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function bodyJson(request) {
  const expected = Number(request.headers['content-length'] || 0);
  if (expected > 1024) {
    request.resume();
    return null;
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 1024) chunks.push(chunk);
  }
  if (size > 1024) return null;
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

function validPose(data) {
  if (!data || !bios.has(data.mode)) return false;
  const limits = { x: 2400, z: 2400, yaw: Math.PI * 2, speed: 30 };
  if (data.color !== undefined && (!Number.isInteger(data.color) || data.color < 0 || data.color > 0xffffff)) return false;
  return Object.entries(limits).every(([key, max]) => Number.isFinite(data[key]) && Math.abs(data[key]) <= max);
}

export function createMultiplayer(inviteUrl = null) {
  const rooms = new Map();
  const sessions = new Map();

  function remove(client) {
    sessions.delete(client.session);
    const room = rooms.get(client.room);
    room?.delete(client.id);
    if (!room?.size) rooms.delete(client.room);
    client.stream?.end();
  }

  const broadcast = setInterval(() => {
    const now = Date.now();
    for (const client of sessions.values()) {
      if (!client.stream && now - client.seen > silentExpiry) remove(client);
    }
    for (const room of rooms.values()) {
      const players = [...room.values()].filter(client => client.stream);
      const packet = 'event: players\ndata: ' + JSON.stringify(players.map(player => ({
        id: player.id, name: player.name, pose: player.pose
      }))) + '\n\n';
      for (const player of players) {
        if (player.stream.writableLength < 32_000) player.stream.write(packet);
      }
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
      response.on('close', () => {
        if (client.stream === response) {
          client.stream = null;
          client.seen = Date.now();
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
      const client = { room: code, id, session, name: name || 'Explorer', seen: Date.now(), pose: null, stream: null };
      if (!room) rooms.set(code, new Map());
      rooms.get(code).set(id, client);
      sessions.set(session, client);
      json(response, 200, { id, session, room: code, name: client.name, inviteBase: inviteUrl?.() || null });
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
      if (now - client.seen > 32 || !client.pose) {
        const { x, z, yaw, speed, mode, color } = data.pose;
        client.pose = { x, z, yaw, speed, mode, color };
        client.seen = now;
      }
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