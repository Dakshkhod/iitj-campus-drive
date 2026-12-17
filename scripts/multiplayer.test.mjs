import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultiplayer } from './multiplayer.mjs';
import {
  connectRoomRelay, decodePackets, encodeConnect, encodePublish, encodeSubscribe, parsePublishBody, RecentIds
} from '../dist/js/relay.js';
import { Multiplayer, PoseTrack, peerColor, seatOffset } from '../dist/js/multiplayer.js';
import { cleanText, parsePing, RateLimit, sanitizeChat, sanitizeInteraction, sanitizePose, sanitizeProfile, sanitizeSignal } from '../dist/js/protocol.js';
import { computeSpatialMix, decodeImaAdpcm, downsampleLinear, encodeImaAdpcm, micErrorMessage, PROXIMITY_FULL_DIST, PROXIMITY_MAX_DIST, RelayPacer, StreamResampler, VoiceChat } from '../dist/js/voice.js';

test('exchanges live poses across two clients, keeps rooms separate, and announces departures', async () => {
  const network = createMultiplayer(() => 'http://192.168.1.23:4173');
  const server = createServer(async (request, response) => {
    const handled = await network.handle(request, response, new URL(request.url, 'http://localhost'));
    if (!handled) response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/multiplayer/';
  const scope = AbortSignal.timeout(7500);
  const post = (uri, data) => fetch(base + uri, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal: scope
  });
  const join = async (room, name, profile) => {
    const response = await post('join', profile ? { room, name, profile } : { room, name });
    assert.equal(response.status, 200);
    return response.json();
  };
  const connect = async client => {
    const response = await fetch(base + 'events?session=' + client.session, { signal: scope });
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '';
    return async (predicate, expectedEvent = 'players') => {
      while (!scope.aborted) {
        const delimiter = buffer.indexOf('\n\n');
        if (delimiter < 0) {
          const { value, done } = await reader.read();
          assert.equal(done, false);
          buffer += decoder.decode(value, { stream: true });
          continue;
        }
        const message = buffer.slice(0, delimiter);
        buffer = buffer.slice(delimiter + 2);
        const lines = message.split('\n');
        const evtLine = lines.find(line => line.startsWith('event: '));
        const eventType = evtLine ? evtLine.slice(7).trim() : 'message';
        const payload = lines.find(line => line.startsWith('data: '));
        if (payload && eventType === expectedEvent) {
          const data = JSON.parse(payload.slice(6));
          if (predicate(data)) return data;
        }
      }
      throw new Error('The expected room state did not arrive.');
    };
  };

  try {
    const girlLook = { gender: 'girl', outfit: 'hoodie', hairStyle: 'waves', eyewear: 'shades', top: 0xd85f79 };
    const [a, b, other] = await Promise.all([join('campus', 'Asha', girlLook), join('campus', 'Sam'), join('another', 'Guest')]);
    assert.equal(a.room, 'CAMPUS');
    assert.equal(a.inviteBase, 'http://192.168.1.23:4173');
    assert.equal(a.profile.gender, 'girl');
    assert.notEqual(a.session, b.session);
    const [fromA, fromB, fromOther] = await Promise.all([connect(a), connect(b), connect(other)]);
    const walking = { x: 27, z: -76, yaw: 1.1, speed: 1.3, mode: 'walk' };
    const cycling = { x: -24, z: -60, yaw: 2.5, speed: 7, mode: 'scooter', color: 0x4c9892 };
    assert.equal((await post('pose', { session: 'wrong', pose: walking })).status, 404);
    assert.equal((await post('pose', { session: a.session, pose: { ...walking, speed: 900 } })).status, 400);
    assert.equal((await post('pose', { session: a.session, pose: walking })).status, 204);
    assert.equal((await post('pose', { session: b.session, pose: cycling })).status, 204);
    const [heardA, heardB, isolated] = await Promise.all([
      fromA(players => players.some(player => player.id === b.id && player.pose)),
      fromB(players => players.some(player => player.id === a.id && player.pose)),
      fromOther(players => players.length > 0)
    ]);
    assert.deepEqual(heardA.find(player => player.id === b.id).pose, cycling);
    assert.deepEqual(heardB.find(player => player.id === a.id).pose, walking);
    assert.deepEqual(heardB.find(player => player.id === a.id).profile, girlLook);
    assert.deepEqual(isolated.map(player => player.id), [other.id]);
    assert.ok(heardA.every(player => !Object.hasOwn(player, 'session')));

    assert.equal((await post('chat', { session: a.session, text: '   ' })).status, 400);
    assert.equal((await post('chat', { session: a.session, text: 'Meet at LHC!' })).status, 204);
    const chatAtB = await fromB(msg => msg.text === 'Meet at LHC!' && msg.senderId === a.id, 'chat');
    assert.equal(chatAtB.senderName, 'Asha');

    assert.equal((await post('interact', { session: a.session, targetId: b.id, kind: 'bad-kind' })).status, 400);
    assert.equal((await post('interact', { session: a.session, targetId: b.id, kind: 'highfive' })).status, 204);
    const hiAtB = await fromB(evt => evt.kind === 'highfive' && evt.fromId === a.id, 'interaction');
    assert.equal(hiAtB.targetId, b.id);

    // Timing fields pass through so clients can interpolate; a pose that changes is broadcast promptly.
    const timed = { ...walking, x: 30, vx: 1.2, vz: -.4, steer: 0, seq: 41, t: 123456, y: .5 };
    assert.equal((await post('pose', { session: a.session, pose: timed })).status, 204);
    const timedView = await fromB(players => players.find(player => player.id === a.id)?.pose?.seq === 41);
    assert.deepEqual(timedView.find(player => player.id === a.id).pose, timed);
    assert.equal((await post('pose', { session: a.session, pose: { ...timed, seq: 'x' } })).status, 400);
    assert.equal((await post('interact', { session: a.session, targetId: 'all', kind: 'ping', label: '12.0,-40.5,Library' })).status, 204);
    const pingAtB = await fromB(evt => evt.kind === 'ping' && evt.fromId === a.id, 'interaction');
    assert.equal(pingAtB.label, '12.0,-40.5,Library');

    for (const seat of ['cycle', 'pillion', 'car']) {
      assert.equal((await post('pose', {
        session: a.session,
        pose: { ...walking, riding: { hostId: b.id, seat } }
      })).status, 204);
      const riderView = await fromB(players => players.find(player => player.id === a.id)?.pose?.riding?.seat === seat);
      assert.equal(riderView.find(player => player.id === a.id).pose.riding.hostId, b.id);
    }

    assert.equal((await post('leave', { session: b.session })).status, 204);
    assert.deepEqual((await fromA(players => players.length === 1)).map(player => player.id), [a.id]);
  } finally {
    network.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

test('encodes and decodes MQTT WebSocket relay packets across fragmented chunks', () => {
  const connect = encodeConnect('iitj-test');
  const subscribe = encodeSubscribe('iitj-campus-drive/v1/rooms/CAMPUS', 7);
  const message = { type: 'chat', text: 'Hey Diya · Tapri chai?' };
  const publish = encodePublish('iitj-campus-drive/v1/rooms/CAMPUS', JSON.stringify(message));
  assert.equal(connect[0], 0x10);
  assert.equal(subscribe[0], 0x82);

  const splitAt = Math.floor(publish.length / 2);
  const seen = [];
  let rx = publish.subarray(0, splitAt);
  rx = decodePackets(rx, packet => seen.push(packet));
  assert.equal(seen.length, 0);
  const combined = new Uint8Array(rx.length + (publish.length - splitAt) + subscribe.length);
  combined.set(rx, 0);
  combined.set(publish.subarray(splitAt), rx.length);
  combined.set(subscribe, rx.length + (publish.length - splitAt));
  const rest = decodePackets(combined, packet => seen.push(packet));
  assert.equal(rest.length, 0);
  assert.equal(seen.length, 2);
  const parsed = parsePublishBody(seen[0].flags, seen[0].body);
  assert.equal(parsed.topic, 'iitj-campus-drive/v1/rooms/CAMPUS');
  assert.deepEqual(JSON.parse(parsed.text), message);
});
test('replays remote poses smoothly behind real time and extrapolates through late packets', () => {
  // A brand-new peer with a single buffered pose renders at that pose rather than failing.
  const fresh = new PoseTrack();
  fresh.push({ x: 3, z: 4, yaw: 0, seq: 1, t: 50 }, 1000);
  assert.deepEqual([fresh.update(1001, .016).x, fresh.update(1002, .016).z], [3, 4]);

  const track = new PoseTrack();
  // A peer whose clock is 5 s ahead, moving east at 4 m/s, sending every 66 ms with ~40 ms latency.
  const clockSkew = 5000;
  let now = 1000;
  for (let i = 0; i < 20; i++) {
    const sendT = i * 66;
    now = sendT - clockSkew + 40 + (i % 3) * 6;
    track.push({ x: sendT / 1000 * 4, z: 0, yaw: Math.PI / 2, speed: 4, vx: 4, vz: 0, seq: i, t: sendT }, now);
  }
  assert.ok(track.delay >= 45 && track.delay < 200, 'delay adapts to the send rate: ' + track.delay);
  // Positions sampled every frame advance monotonically and at the true speed.
  let previous = null;
  const speeds = [];
  for (let frame = 0; frame < 30; frame++) {
    const at = now + frame * 16;
    const pose = track.update(at, .016);
    if (previous) {
      assert.ok(pose.x >= previous.x - 1e-6, 'never moves backwards');
      speeds.push((pose.x - previous.x) / .016);
    }
    previous = pose;
  }
  const average = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  assert.ok(Math.abs(average - 4) < .6, 'average replay speed ' + average);
  // Duplicate or stale sequence numbers are ignored (LAN snapshots repeat poses).
  assert.equal(track.push({ x: 0, z: 0, seq: 5, t: 330 }, now), false);
  // A large jump (fast travel) snaps instead of sliding across the map.
  track.push({ x: 500, z: 500, yaw: 0, seq: 50, t: 20 * 66 + 66 }, now + 70);
  const jumped = track.update(now + 400, .016);
  assert.ok(Math.hypot(jumped.x - 500, jumped.z - 500) < 2);
  assert.equal(peerColor('web-abc'), peerColor('web-abc'), 'a player keeps the same colour on every screen');
});

test('joins every relay at once, delivers each message once, and survives a blocked relay', async () => {
  const hubs = new Map();
  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.bufferedAmount = 0;
      setTimeout(() => {
        if (url.includes('blocked')) { this.onerror?.(); this.onclose?.(); return; }
        this.readyState = 1;
        this.onopen?.();
      }, url.includes('slow') ? 25 : 5);
    }
    reply(bytes) { setTimeout(() => this.readyState === 1 && this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }), 1); }
    send(bytes) {
      decodePackets(bytes, ({ type, flags, body }) => {
        if (type === 0x10) this.reply(new Uint8Array([0x20, 2, 0, 0]));
        else if (type === 0x80) {
          if (!hubs.has(this.url)) hubs.set(this.url, new Set());
          hubs.get(this.url).add(this);
          this.reply(new Uint8Array([0x90, 3, body[0], body[1], 0]));
        } else if (type === 0x30) {
          const { topic, payload } = parsePublishBody(flags, body);
          for (const socket of hubs.get(this.url) || []) socket.reply(encodePublish(topic, payload));
        }
      });
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      hubs.get(this.url)?.delete(this);
      setTimeout(() => this.onclose?.(), 1);
    }
  }
  const brokers = ['wss://fast', 'wss://slow', 'wss://blocked'];
  const options = { WebSocket: FakeSocket, timeoutMs: 400 };
  const heardByB = [];
  let linksB = 0;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const heardByStranger = [];
  const a = await connectRoomRelay('ROOM', 'a', { onMessage: () => {} }, brokers, options);
  const b = await connectRoomRelay('ROOM', 'b', { onMessage: m => heardByB.push(m), onLinks: n => { linksB = n; } }, brokers, options);
  const stranger = await connectRoomRelay('ROOM2', 's', { onMessage: m => heardByStranger.push(m) }, brokers, options);
  try {
    await wait(80);
    assert.equal(a.links, 2);
    assert.equal(linksB, 2);
    a.send({ type: 'chat', text: 'hi' });
    a.send({ type: 'pose', seq: 1 });
    await wait(40);
    assert.deepEqual(heardByB.map(m => m.type), ['chat', 'pose'], 'each message once, though two relays carried it');
    // Losing one relay keeps the room alive on the other.
    for (const socket of hubs.get('wss://fast')) socket.close();
    await wait(20);
    a.send({ type: 'chat', text: 'still here' });
    await wait(40);
    assert.equal(heardByB.at(-1).text, 'still here');

    // On the relay the room is an opaque topic carrying ciphertext.
    const published = [];
    const tap = new FakeSocket('wss://slow');
    await wait(30);
    tap.onmessage = ({ data }) => decodePackets(new Uint8Array(data), ({ type, flags, body }) => {
      if (type === 0x30) published.push(parsePublishBody(flags, body));
    });
    tap.send(encodeSubscribe('#'));
    await wait(10);
    a.send({ type: 'chat', text: 'secret plan' });
    await wait(40);
    assert.ok(published.length > 0);
    for (const packet of published) {
      assert.match(packet.topic, /^iitj-campus-drive\/v2\/[0-9a-f]{32}$/);
      assert.ok(!packet.topic.includes('ROOM') && !packet.text.includes('secret'));
    }
    // Plain or forged messages on the room's topic are dropped, and other rooms hear nothing.
    const count = heardByB.length;
    tap.send(encodePublish(published[0].topic, JSON.stringify({ type: 'chat', text: 'forged' })));
    const tampered = published[0].payload.slice();
    tampered[tampered.length - 1] ^= 1;
    tap.send(encodePublish(published[0].topic, tampered));
    await wait(40);
    assert.equal(heardByB.length, count);
    assert.equal(heardByStranger.length, 0);
    tap.close();
  } finally {
    a.close();
    b.close();
    stranger.close();
  }
  const recent = new RecentIds(2);
  assert.equal(recent.seen('x'), false);
  assert.equal(recent.seen('x'), true);
  recent.seen('y'); recent.seen('z');
  assert.equal(recent.seen('x'), false, 'old ids roll out of the window');
});

test('rejects hostile multiplayer data before it reaches the scene', async () => {
  // Shared validation keeps only well-formed, in-range fields.
  const pose = { x: 1, z: 2, yaw: 0, speed: 3, mode: 'walk', evil: '<img>' };
  assert.deepEqual(sanitizePose(pose), { x: 1, z: 2, yaw: 0, speed: 3, mode: 'walk' });
  assert.equal(sanitizePose({ ...pose, mode: 'tank' }), null);
  assert.equal(sanitizePose({ ...pose, x: 1e300 }), null);
  assert.equal(sanitizePose({ ...pose, riding: { hostId: '../../x', seat: 'car' } }), null);
  assert.equal(cleanText(' Asha\u202e\u0000 is   here ', 18), 'Asha is here');
  assert.equal(cleanText('👨\u200d👩\u200d👧', 18), '👨\u200d👩\u200d👧', 'emoji sequences survive');
  assert.equal([...cleanText('😀'.repeat(40), 18)].length, 18);
  assert.deepEqual(parsePing('12,-40.5,Library'), { x: 12, z: -40.5, name: 'Library' });
  assert.equal(parsePing('1e9,0,Far away'), null);
  assert.equal(parsePing(',,x'), null);
  assert.equal(sanitizeChat({ id: 'm1', senderId: 'p1', text: '   ' }), null);
  assert.equal(sanitizeInteraction({ id: 'i1', fromId: 'p1', kind: 'explode', targetId: 'all' }), null);
  const bucket = new RateLimit(1, 2);
  assert.deepEqual([bucket.take(1000), bucket.take(1000), bucket.take(1000), bucket.take(2100)], [true, true, false, true]);

  // A room client ignores malformed peers, impersonated senders, floods and crowds.
  const changes = [];
  const chats = [];
  const client = new Multiplayer(null, null, () => changes.push(1), { onChat: message => chats.push(message) });
  client.session = { id: 'web-me', session: 'web-me', room: 'ROOM', name: 'Me' };
  client.handleBusMessage({ type: 'hello', id: 'web-bad', name: 'Bad', pose: { ...pose, mode: 'tank' } });
  assert.equal(client.busPeers.size, 0);
  client.handleBusMessage({ type: 'hello', id: 'web-asha', name: 'Asha\u202e', profile: { gender: 'girl', top: 'red' } });
  assert.equal(client.busPeers.get('web-asha').name, 'Asha');
  assert.deepEqual(client.busPeers.get('web-asha').profile, { gender: 'girl' });
  const chat = (senderId, text, n) => ({ type: 'chat', senderId, payload: { id: 'm' + n, senderId, senderName: 'Admin', text } });
  client.handleBusMessage(chat('web-ghost', 'not in the room', 1));
  client.handleBusMessage({ type: 'chat', senderId: 'web-ghost', payload: chat('web-asha', 'spoofed', 2).payload });
  for (let n = 3; n < 20; n++) client.handleBusMessage(chat('web-asha', 'hi ' + n, n));
  assert.equal(chats.length, 5, 'only a short burst of chat is shown');
  assert.ok(chats.every(message => message.senderName === 'Asha'), 'names come from the room, not the message');
  for (let n = 0; n < 40; n++) client.handleBusMessage({ type: 'hello', id: 'web-p' + n, name: 'P' + n });
  assert.equal(client.busPeers.size, 15, 'a room never shows more than 16 players');
  client.leave(false);
});

test('the LAN host refuses cross-site requests and paces chat', async () => {
  const network = createMultiplayer();
  const server = createServer(async (request, response) => {
    const handled = await network.handle(request, response, new URL(request.url, 'http://localhost'));
    if (!handled) response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/multiplayer/';
  const post = (uri, data, headers = {}) => fetch(base + uri, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data)
  });
  try {
    assert.equal((await post('join', { room: 'CAMPUS', name: 'X' }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await post('join', { room: '#', name: 'X' })).status, 400);
    const joined = await (await post('join', { room: 'campus', name: 'Ravi\u202e\u0007' })).json();
    assert.equal(joined.name, 'Ravi');
    assert.equal((await post('chat', { session: joined.session, text: 'x'.repeat(5000) })).status, 400, 'oversized bodies are refused');
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await post('chat', { session: joined.session, text: 'hi ' + i })).status);
    assert.deepEqual(statuses, [204, 204, 204, 204, 204, 429, 429]);
    assert.equal((await post('pose', { session: joined.session, pose: { x: 0, z: 0, yaw: 0, speed: 0, mode: 'jet' } })).status, 400);
    // One address cannot fill the server with sessions.
    const more = [];
    for (let i = 0; i < 9; i++) more.push((await post('join', { room: 'R' + i, name: 'N' })).status);
    assert.ok(more.includes(429) || more.includes(409));
  } finally {
    network.close();
    server.closeAllConnections?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    await new Promise(resolve => server.close(resolve));
  }
});

test('sanitizes GTA-RP emotes, combat/carry interactions, beards, and walk-carry seat offsets', () => {
  const boy = sanitizeProfile({ gender: 'boy', beard: 'beard', outfit: 'hoodie', headwear: 'cap' });
  assert.equal(boy.beard, 'beard');
  const cleanBoy = sanitizeProfile({ gender: 'boy', beard: 'wizard' });
  assert.equal(cleanBoy.beard, undefined);

  for (const emote of ['kiss', 'propose', 'punch', 'kick', 'slap', 'hit', 'ko']) {
    const pose = sanitizePose({ x: 0, z: 0, yaw: 0, speed: 0, mode: 'walk', emote });
    assert.equal(pose?.emote, emote, emote + ' pose accepted');
  }
  for (const seat of ['shoulder', 'piggyback']) {
    const pose = sanitizePose({ x: 1, z: 2, yaw: .5, speed: 0, mode: 'walk', riding: { hostId: 'web-host', seat } });
    assert.equal(pose?.riding?.seat, seat);
  }
  for (const kind of ['kiss', 'propose', 'propose-accept', 'propose-reject', 'slap', 'veh', 'gift', 'punch', 'kick', 'hit', 'ko', 'revive', 'carry-request', 'carry-accept', 'carry-decline', 'carry-drop']) {
    const evt = sanitizeInteraction({ id: 'e1', kind, fromId: 'web-a', fromName: 'A', targetId: 'web-b', targetName: 'B', label: seatOrAmt(kind) });
    assert.equal(evt?.kind, kind, kind + ' interaction accepted');
  }
  assert.equal(sanitizePose({ x: 0, z: 0, yaw: 0, speed: 5, mode: 'car', vid: 'vehicle-0' })?.vid, 'vehicle-0');
  assert.equal(sanitizePose({ x: 0, z: 0, yaw: 0, speed: 5, mode: 'car', vid: '../../bad' }), null);
  function seatOrAmt(kind) { return kind === 'gift' ? '50' : kind.startsWith('carry') ? 'piggyback' : ''; }

  const shoulder = seatOffset({ x: 10, z: 20, y: 2.5, yaw: 0, mode: 'walk' }, 'shoulder');
  assert.equal(shoulder.gesture, 'carried-shoulder');
  assert.equal(shoulder.y, 2.5);
  assert.ok(Number.isFinite(shoulder.x) && Number.isFinite(shoulder.z));

  const piggy = seatOffset({ x: 10, z: 20, y: 2.5, yaw: 0, mode: 'walk' }, 'piggyback');
  assert.equal(piggy.gesture, 'piggyback');
  assert.equal(piggy.y, 2.5);
});

test('validates WebRTC voice signals, computes GTA-RP proximity vs Valorant room mix, and routes signals over LAN & bus', async () => {
  // 1. Signal validation & hostile payload stripping
  const sdp = 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n' + 'a=extmap:1 mid\r\n'.repeat(160);
  const validOffer = sanitizeSignal({ kind: 'voice-offer', fromId: 'web-a', toId: 'web-b', payload: { type: 'offer', sdp } });
  assert.equal(validOffer?.kind, 'voice-offer');
  assert.equal(validOffer?.payload?.sdp, sdp);
  assert.equal(sanitizeSignal({ kind: 'voice-offer', fromId: 'web-a', toId: 'web-b', payload: { type: 'answer', sdp } }), null, 'mismatched SDP type rejected');
  assert.equal(sanitizeSignal({ kind: 'voice-offer', fromId: 'web-a', toId: 'web-b', payload: { type: 'offer', sdp: 'x'.repeat(13_000) } }), null, 'oversized SDP rejected');
  assert.equal(sanitizeSignal({ kind: 'voice-ice', fromId: 'web-a', toId: 'web-b', payload: { candidate: 'candidate:1 1 UDP 1 127.0.0.1 9999 typ host', sdpMid: '0', sdpMLineIndex: 0 } })?.kind, 'voice-ice');
  assert.equal(sanitizeSignal({ kind: 'voice-ice', fromId: 'web-a', toId: 'web-b', payload: { candidate: 'c'.repeat(2000) } }), null);
  assert.deepEqual(sanitizeSignal({ kind: 'voice-state', fromId: 'web-a', toId: 'all', payload: { enabled: true, muted: false, mode: 'all' } })?.payload, { enabled: true, muted: false, mode: 'all' });
  assert.equal(sanitizeSignal({ kind: 'video-offer', fromId: 'web-a', toId: 'web-b', payload: {} }), null);

  // 2. Spatial mixing: GTA-RP proximity fade & panning vs Valorant/PUBG room radio
  const me = { x: 0, z: 0, elevation: 0 };
  const close = computeSpatialMix(me, 0, { x: 4, z: 0, y: 0 }, { mode: 'proximity', masterVolume: 1 });
  assert.equal(close.audible, true);
  assert.equal(close.gain, 1);
  assert.equal(close.freq, 18_000);
  const mid = computeSpatialMix(me, 0, { x: (PROXIMITY_FULL_DIST + PROXIMITY_MAX_DIST) / 2, z: 0, y: 0 }, { mode: 'proximity', masterVolume: 1 });
  assert.ok(mid.audible && mid.gain > 0.05 && mid.gain < 0.6, 'voice fades cleanly over distance');
  assert.ok(mid.pan > 0.5 && mid.freq < 18_000, 'speaker on the right pans right with acoustic rolloff');
  const left = computeSpatialMix(me, 0, { x: -12, z: 0, y: 0 }, { mode: 'proximity', masterVolume: 1 });
  assert.ok(left.pan < -0.5, 'speaker on the left pans left');
  const far = computeSpatialMix(me, 0, { x: PROXIMITY_MAX_DIST + 1, z: 0, y: 0 }, { mode: 'proximity', masterVolume: 1 });
  assert.equal(far.audible, false);
  assert.equal(far.gain, 0);
  const room = computeSpatialMix(me, 0, { x: 450, z: -200, y: 0 }, { mode: 'all', masterVolume: 1 });
  assert.equal(room.audible, true);
  assert.equal(room.gain, 1);
  assert.equal(room.pan, 0);
  assert.equal(room.freq, 18_000);
  assert.equal(computeSpatialMix(me, 0, { x: 1, z: 0, y: 0 }, { mode: 'all', peerMuted: true }).audible, false);
  assert.equal(computeSpatialMix(me, 0, { x: 1, z: 0, y: 0 }, { mode: 'all', deafened: true }).audible, false);

  // 3. Bus signal delivery, early offer buffering before hello, & speaking state
  const signals = [];
  const client = new Multiplayer(null, null, () => {}, { onSignal: sig => signals.push(sig) });
  client.session = { id: 'web-me', session: 'web-me', room: 'CAMPUS', name: 'Me' };
  // Offer arrives slightly ahead of hello across MQTT relays -> buffered, then delivered cleanly.
  client.handleBusMessage({
    type: 'signal', senderId: 'web-asha',
    payload: { kind: 'voice-offer', toId: 'web-me', payload: { type: 'offer', sdp } }
  });
  assert.equal(signals.length, 0);
  client.handleBusMessage({ type: 'hello', id: 'web-asha', name: 'Asha', pose: { x: 2, z: 3, yaw: 0, speed: 0, mode: 'walk' } });
  assert.equal(signals.length, 1, 'buffered signal replays when peer hello lands');
  assert.equal(signals[0].kind, 'voice-offer');
  client.handleBusMessage({
    type: 'signal', senderId: 'web-asha',
    payload: { kind: 'voice-state', fromId: 'admin', toId: 'all', payload: { enabled: true, muted: false, mode: 'all' } }
  });
  assert.equal(signals.length, 2);
  assert.equal(signals[1].fromId, 'web-asha', 'bus authenticates fromId from sender');
  assert.equal(signals[1].payload.mode, 'all');
  client.setSpeaking('web-asha', true);
  assert.equal(client.speaking.has('web-asha'), true);
  client.setSpeaking('web-asha', false);
  assert.equal(client.speaking.has('web-asha'), false);
  client.leave(false);

  // 4. LAN HTTP/SSE /multiplayer/signal routes targeted SDP offers strictly to target peer
  const network = createMultiplayer();
  const server = createServer(async (request, response) => {
    const handled = await network.handle(request, response, new URL(request.url, 'http://localhost'));
    if (!handled) response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/multiplayer/';
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 7500);
  const post = (uri, data) => fetch(base + uri, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal: ac.signal
  });
  const readSignals = async session => {
    const res = await fetch(base + 'events?session=' + session, { signal: ac.signal });
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buffer = '';
    const got = [];
    return {
      list: got,
      pump: async (stopWhen, ms = 1500) => {
        const deadline = Date.now() + ms;
        while (Date.now() < deadline && !stopWhen(got)) {
          const { value, done } = await Promise.race([
            reader.read(),
            new Promise(r => setTimeout(() => r({ done: true }), Math.max(20, deadline - Date.now())))
          ]);
          if (value) buffer += decoder.decode(value, { stream: true });
          for (;;) {
            const idx = buffer.indexOf('\n\n');
            if (idx < 0) break;
            const msg = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const lines = msg.split('\n');
            const evt = lines.find(l => l.startsWith('event: '))?.slice(7).trim();
            const data = lines.find(l => l.startsWith('data: '))?.slice(6);
            if (evt === 'signal' && data) got.push(JSON.parse(data));
          }
          if (done) break;
        }
      }
    };
  };
  try {
    const [alice, bob, cara] = await Promise.all([
      (await post('join', { room: 'CAMPUS', name: 'Alice' })).json(),
      (await post('join', { room: 'CAMPUS', name: 'Bob' })).json(),
      (await post('join', { room: 'CAMPUS', name: 'Cara' })).json()
    ]);
    const [bobSse, caraSse] = await Promise.all([readSignals(bob.session), readSignals(cara.session)]);
    const offerRes = await post('signal', {
      session: alice.session,
      toId: bob.id,
      kind: 'voice-offer',
      payload: { type: 'offer', sdp }
    });
    assert.equal(offerRes.status, 204, 'large SDP offer exceeds chat 2KB limit and succeeds on /signal');
    await Promise.all([bobSse.pump(l => l.length >= 1), caraSse.pump(() => false, 200)]);
    assert.equal(bobSse.list.length, 1);
    assert.equal(bobSse.list[0].fromId, alice.id);
    assert.equal(bobSse.list[0].payload.sdp, sdp);
    assert.equal(caraSse.list.length, 0, 'targeted voice-offer does not leak to other peers');
  } finally {
    clearTimeout(timer);
    ac.abort();
    network.close();
    server.closeAllConnections?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    await new Promise(resolve => server.close(resolve));
  }
});

test('opens one sendrecv audio line per peer, and plays it through WebAudio or <audio>, never both', async () => {
  const PrevPC = globalThis.RTCPeerConnection;
  const PrevMS = globalThis.MediaStream;
  const dirs = [];
  const replaced = [];
  class FakePC {
    constructor() {
      this.signalingState = 'stable';
      this.connectionState = 'connected';
      this.iceConnectionState = 'connected';
      this.currentRemoteDescription = null;
      this.localDescription = null;
      this.remoteDescription = null;
      this.transceivers = [];
    }
    addTransceiver(kind, init) {
      dirs.push(init?.direction);
      const trans = {
        direction: init?.direction,
        sender: {
          track: null, streams: [],
          replaceTrack: async t => { trans.sender.track = t; replaced.push(t); },
          setStreams: (...s) => { trans.sender.streams = s; }
        },
        receiver: { track: { id: 'rx-1', kind: 'audio', readyState: 'live', onunmute: null } }
      };
      this.transceivers.push(trans);
      return trans;
    }
    addTrack(track) { return this.addTransceiver('audio', { direction: 'sendrecv' }).sender; }
    getTransceivers() { return this.transceivers; }
    getReceivers() { return this.transceivers.map(t => t.receiver); }
    async createOffer() { return { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=sendrecv\r\n' }; }
    async createAnswer() { return { type: 'answer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=sendrecv\r\n' }; }
    async setLocalDescription(d) { this.localDescription = d; }
    async setRemoteDescription(d) {
      // As in browsers: an offered audio line appears on the answering side as a receive-only one.
      if (d.type === 'offer' && !this.transceivers.length) this.addTransceiver('audio', { direction: 'recvonly' });
      this.remoteDescription = this.currentRemoteDescription = d;
    }
    close() { this.signalingState = 'closed'; }
  }
  globalThis.RTCPeerConnection = FakePC;
  globalThis.MediaStream = class FakeStream {
    constructor(tracks = []) { this.tracks = tracks; }
    getAudioTracks() { return this.tracks; }
    getTracks() { return this.tracks; }
  };
  try {
    const net = {
      session: { id: 'web-b', name: 'Phone' },
      peers: new Map([['web-a', { peer: { id: 'web-a', name: 'Laptop' } }]]),
      poseOf: () => ({ x: 2, z: 0, yaw: 0 }),
      sendSignal: async () => true
    };
    const voice = new VoiceChat(net);
    const fakeParam = () => ({ val: 0, setTargetAtTime(v) { this.val = v; } });
    const fakeGain = { gain: fakeParam(), connect() {}, disconnect() {} };
    voice.audioCtx = { state: 'running', currentTime: 1, createGain: () => fakeGain };

    voice.syncPeers(net.peers);
    assert.deepEqual(dirs, [], 'the answering side waits for the offered line instead of adding a second one');
    net.peers.set('web-c', { peer: { id: 'web-c', name: 'Tablet' } });
    voice.syncPeers(net.peers);
    assert.deepEqual(dirs, ['sendrecv'], 'the offering side opens a line that carries sound both ways');
    net.peers.delete('web-c');
    voice.syncPeers(net.peers);

    const entry = voice.conns.get('web-a');
    const offerSdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=sendrecv\r\n';
    await voice.handleSignal({ kind: 'voice-offer', fromId: 'web-a', toId: 'web-b', payload: { type: 'offer', sdp: offerSdp } });
    assert.ok(entry.stream && entry.stream.getAudioTracks().length === 1, 'remote track bound from receiver even without ontrack');
    assert.equal(entry.pc.transceivers[0].direction, 'sendrecv', 'answers ready to talk while the mic is still off');

    // Simulate mobile autoplay pausing <audio> while WebAudio context is unlocked
    entry.audioEl = { paused: true, muted: false, volume: 1 };
    entry.autoplayBlocked = true;
    entry.waGain = fakeGain;
    voice.updateSpatial({ x: 0, z: 0, elevation: 0 }, 0, net.peers, 500);
    assert.ok(fakeGain.gain.val > 0.8, 'WebAudio fallback outputs audio when mobile autoplay pauses <audio>');

    assert.equal(entry.audioEl.muted, true, '<audio> stays silent while the graph plays, so there is no echo');

    // With the audio graph suspended or silent, the element takes over.
    entry.audioEl.paused = false;
    entry.autoplayBlocked = false;
    entry.graphSilent = true;
    voice.updateSpatial({ x: 0, z: 0, elevation: 0 }, 0, net.peers, 600);
    assert.equal(fakeGain.gain.val, 0, 'the graph mutes when <audio> plays');
    assert.ok(!entry.audioEl.muted && entry.audioEl.volume > .8);

    // Upgrading later with local mic attaches track & maintains sendrecv
    const fakeMic = { id: 'tx-1', kind: 'audio', readyState: 'live', enabled: true };
    voice.micTrack = fakeMic;
    voice.localStream = new globalThis.MediaStream([fakeMic]);
    await voice.bindSender(entry);
    assert.equal(replaced.at(-1), fakeMic);
    assert.equal(entry.pc.transceivers[0].direction, 'sendrecv');
  } finally {
    globalThis.RTCPeerConnection = PrevPC;
    globalThis.MediaStream = PrevMS;
  }
});

test('keeps cloud rooms honest without local fallback, sends pose on hello, and renders peers across campus distances', async () => {
  const PrevWS = globalThis.WebSocket;
  const PrevBC = globalThis.BroadcastChannel;
  const errors = [];
  try {
    // Even if BroadcastChannel exists, failing cloud relays must not silently turn a cloud join into a local tab session.
    globalThis.WebSocket = class FailingWS {
      constructor() { setTimeout(() => { this.onerror?.(); this.onclose?.(); }, 5); }
      close() {}
    };
    globalThis.BroadcastChannel = class FakeBC { postMessage() {} close() {} };
    const net = new Multiplayer(null, null, err => { if (err) errors.push(err); });
    await net.join('CAMPUS', 'Tester', { gender: 'boy' }, 'cloud');
    assert.equal(net.status, 'offline');
    assert.equal(net.transport, 'cloud');
    assert.equal(net.session, null);
    assert.ok(errors.length >= 1);
    net.leave(false);
  } finally {
    globalThis.WebSocket = PrevWS;
    globalThis.BroadcastChannel = PrevBC;
  }

  // Hello / ack carry pose when available, and active cloud peers survive 15 s pauses (< 25 s expiry).
  const sent = [];
  const client = new Multiplayer(null, null, () => {});
  client.transport = 'cloud';
  client.session = { id: 'web-me', session: 'web-me', room: 'CAMPUS', name: 'Me', profile: { gender: 'boy' } };
  client.joinMeta = { room: 'CAMPUS', name: 'Me', profile: { gender: 'boy' } };
  client.lastPose = { x: 10, z: 20, yaw: 0, speed: 0, mode: 'walk' };
  client.emitBus = msg => sent.push(msg);

  client.handleBusMessage({
    type: 'hello', id: 'web-far', name: 'FarFriend', profile: { gender: 'girl' },
    pose: { x: 610, z: 20, yaw: 1.2, speed: 3, mode: 'car' }
  });
  assert.equal(sent.find(m => m.type === 'hello' && m.ack)?.pose?.x, 10, 'hello ack carries latest pose');
  assert.equal(client.busPeers.has('web-far'), true);
  assert.deepEqual(client.peers.get('web-far')?.peer?.pose?.x, 610);
  client.leave(false);
});

test('relay rejects SUBACK 0x80 failures, drops zombie sockets missing PINGRESP, and recovers microtask closes', async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  let mode = 'suback-fail';
  let pingsSeen = 0;
  let socketsOpened = 0;

  class EdgeSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.bufferedAmount = 0;
      socketsOpened += 1;
      const idx = socketsOpened;
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.();
        this._idx = idx;
      }, 4);
    }
    sendPacket(bytes) {
      setTimeout(() => {
        if (this.readyState === 1) {
          this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) });
        }
      }, 1);
    }
    send(bytes) {
      const type = bytes[0] & 0xf0;
      if (type === 0x10) {
        this.sendPacket(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
      } else if (type === 0x80) {
        if (mode === 'suback-fail') {
          this.sendPacket(new Uint8Array([0x90, 0x03, 0x00, 0x01, 0x80]));
        } else if (mode === 'microtask-close' && this._idx === 1) {
          // Deliver SUBACK and close in the same task before Promise.then registers onClose.
          setTimeout(() => {
            if (this.readyState !== 1) return;
            const subOk = new Uint8Array([0x90, 0x03, 0x00, 0x01, 0x00]);
            this.onmessage?.({ data: subOk.buffer.slice(0) });
            this.readyState = 3;
            this.onclose?.();
          }, 1);
        } else {
          this.sendPacket(new Uint8Array([0x90, 0x03, 0x00, 0x01, 0x00]));
        }
      } else if (type === 0xc0) {
        pingsSeen += 1;
        if (mode === 'healthy') {
          this.sendPacket(new Uint8Array([0xd0, 0x00]));
        }
      }
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      setTimeout(() => this.onclose?.(), 1);
    }
  }

  // 1) SUBACK 0x80 refusal rejects relay connection rather than reporting an active link.
  await assert.rejects(
    connectRoomRelay('EDGE', 'c1', { onMessage: () => {} }, ['wss://refuse.test'], { WebSocket: EdgeSocket, timeoutMs: 250 }),
    /Unable to reach an online room relay/
  );

  // 2) Healthy PINGRESP preserves the link; missing PINGRESP reaps zombie socket and drops links to 0.
  mode = 'healthy';
  let latestLinks = 0;
  const live = await connectRoomRelay('EDGE', 'c2', { onMessage: () => {}, onLinks: n => { latestLinks = n; } }, ['wss://ping.test'], {
    WebSocket: EdgeSocket, timeoutMs: 250, pingMs: 30
  });
  try {
    await wait(75);
    assert.ok(pingsSeen >= 1);
    assert.equal(live.links, 1, 'PINGRESP keeps healthy relay open');

    mode = 'zombie';
    await wait(85);
    assert.equal(latestLinks, 0, 'zombie socket without PINGRESP is closed cleanly');
  } finally {
    live.close();
  }

  // 3) Microtask close right on SUBACK must not cache a closed link as open.
  mode = 'microtask-close';
  socketsOpened = 0;
  const raceRelay = await connectRoomRelay('EDGE', 'c3', { onMessage: () => {} }, ['wss://race.test'], {
    WebSocket: EdgeSocket, timeoutMs: 250, pingMs: 200
  });
  try {
    assert.equal(raceRelay.links, 0, 'closed-on-resolve socket must not be counted as an active link');
  } finally {
    raceRelay.close();
  }
});

test('VoiceChat preserves pre-hello offers, guards glare races, and drops left room peers immediately', async () => {
  const PrevPC = globalThis.RTCPeerConnection;
  const signals = [];

  class MockPC {
    constructor() {
      this.signalingState = 'stable';
      this.connectionState = 'new';
      this.iceConnectionState = 'new';
      this.currentRemoteDescription = null;
      this.remoteDescription = null;
      this.localDescription = null;
      this.addedIce = [];
      this.setLocalCalls = 0;
      this.closed = false;
    }
    addTransceiver() {}
    getTransceivers() { return []; }
    getReceivers() { return []; }
    async createOffer() { return { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' }; }
    async createAnswer() { return { type: 'answer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' }; }
    async setLocalDescription(desc) {
      this.setLocalCalls += 1;
      this.localDescription = desc;
      this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
    }
    async setRemoteDescription(desc) {
      this.remoteDescription = desc;
      this.currentRemoteDescription = desc;
      this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
    }
    async addIceCandidate(c) { this.addedIce.push(c); }
    close() { this.closed = true; this.signalingState = 'closed'; }
  }

  globalThis.RTCPeerConnection = MockPC;
  try {
    const net = {
      session: { id: 'web-a', name: 'Alpha' },
      peers: new Map(),
      poseOf: () => ({ x: 0, z: 0, yaw: 0 }),
      sendSignal: async (toId, kind, payload) => { signals.push({ toId, kind, payload }); return true; }
    };
    const voice = new VoiceChat(net);

    // 1) Pre-hello incoming offer (even before peersMap has peer 'web-0') survives syncPeers grace period.
    await voice.handleSignal({
      fromId: 'web-0', fromName: 'EarlyPeer', toId: 'web-a', kind: 'voice-offer',
      payload: { type: 'offer', sdp: 'v=0\r\no=early\r\nm=audio 9' }
    });
    assert.ok(voice.conns.has('web-0'));
    voice.syncPeers(net.peers);
    assert.ok(voice.conns.has('web-0'), 'early offer connection is kept until hello/pose arrives');

    // Once seen in room, leaving the room closes the connection immediately.
    net.peers.set('web-0', { peer: { id: 'web-0', name: 'EarlyPeer' } });
    voice.syncPeers(net.peers);
    net.peers.delete('web-0');
    voice.syncPeers(net.peers);
    assert.equal(voice.conns.has('web-0'), false, 'departed room peer is closed immediately');

    // 2) Impolite peer ignores colliding offer and does NOT buffer ICE for that ignored offer.
    net.peers.set('web-z', { peer: { id: 'web-z', name: 'Zeta' } });
    voice.syncPeers(net.peers);
    const zeta = voice.conns.get('web-z');
    assert.equal(zeta.polite, false);
    await new Promise(r => setTimeout(r, 5));
    await voice.handleSignal({
      fromId: 'web-z', fromName: 'Zeta', toId: 'web-a', kind: 'voice-offer',
      payload: { type: 'offer', sdp: 'v=0\r\ncolliding' }
    });
    assert.equal(zeta.ignoreOffer, true);
    await voice.handleSignal({
      fromId: 'web-z', fromName: 'Zeta', toId: 'web-a', kind: 'voice-ice',
      payload: { candidate: 'candidate:stale 1 udp 1 0.0.0.0 9 typ host', sdpMid: '0', sdpMLineIndex: 0 }
    });
    assert.equal(zeta.iceQueue.length, 0, 'ignored colliding offer does not pollute iceQueue');

    // 3) Mid-createOffer signalGen bump aborts stale local offer instead of calling setLocalDescription.
    const glareEntry = {
      peerId: 'web-g',
      name: 'Glare',
      pc: new MockPC(),
      polite: true,
      makingOffer: false,
      needsNegotiation: false,
      ignoreOffer: false,
      initialConnecting: false,
      signalGen: 0,
      seenInRoom: true,
      iceQueue: []
    };
    const slowCreate = async () => {
      glareEntry.signalGen += 1;
      return { type: 'offer', sdp: 'v=0\r\nstale' };
    };
    glareEntry.pc.createOffer = slowCreate;
    await voice.negotiatePeer(glareEntry);
    assert.equal(glareEntry.pc.setLocalCalls, 0, 'stale offer must be discarded when signalGen changed');
    assert.equal(glareEntry.needsNegotiation, true);

    voice.destroy();
  } finally {
    globalThis.RTCPeerConnection = PrevPC;
  }
});

test('Multiplayer session primes profileDirty on start and propagates live peer renames', () => {
  let changes = 0;
  const client = new Multiplayer(null, null, () => { changes += 1; });
  client.transport = 'cloud';
  client.session = { id: 'web-1', session: 'web-1', room: 'CAMPUS', name: 'Me', profile: { gender: 'boy' } };
  client.joinMeta = { room: 'CAMPUS', name: 'Me', profile: { gender: 'boy' } };
  client.emitBus = () => {};
  client.startSession();
  assert.equal(client.profileDirty, true, 'first session pose includes profile');

  client.handleBusMessage({
    type: 'hello', id: 'web-2', name: 'FirstName', profile: { gender: 'girl' },
    pose: { x: 5, z: 5, yaw: 0, speed: 0, mode: 'walk' }
  });
  const changesAfterJoin = changes;
  client.handleBusMessage({
    type: 'hello', id: 'web-2', name: 'RenamedFriend', profile: { gender: 'girl' }
  });
  assert.equal(client.peers.get('web-2')?.peer?.name, 'RenamedFriend');
  assert.ok(changes > changesAfterJoin, 'live rename fires onChange update');
  client.leave(false);
});

test('VoiceChat relays ADPCM voice across stalled cross-network NATs, resumes interrupted iOS AudioContext, and protects early offers', async () => {
  // 1. voice-pcm signal schema validation
  assert.ok(sanitizeSignal({
    kind: 'voice-pcm', fromId: 'web-a', toId: 'all',
    payload: { r: 11025, i: 12, p: 420, d: 'QUJDREVGR0g=' }
  }));
  assert.equal(sanitizeSignal({
    kind: 'voice-pcm', fromId: 'web-a', toId: 'all',
    payload: { r: 2000, i: 0, p: 0, d: 'QUJDREVGR0g=' }
  }), null, 'invalid sample rate rejected');
  assert.equal(sanitizeSignal({
    kind: 'voice-pcm', fromId: 'web-a', toId: 'all',
    payload: { r: 11025, i: 0, p: 0, d: 'not!valid!b64!' }
  }), null, 'non-base64 payload rejected');

  // 2. Downsample + IMA-ADPCM round-trip
  const pcm48k = new Float32Array(7680); // ~160ms @ 48kHz -> ~1764 @ 11.025kHz
  for (let i = 0; i < pcm48k.length; i++) pcm48k[i] = 0.45 * Math.sin((2 * Math.PI * 440 * i) / 48_000);
  const down = downsampleLinear(pcm48k, 48_000, 11_025);
  assert.equal(down.length, 1764);
  const enc = encodeImaAdpcm(down, { predictor: 0, index: 0 });
  assert.equal(enc.data.length, 882);
  const dec = decodeImaAdpcm(enc.data, 0, 0);
  assert.equal(dec.length, 1764);
  let errSq = 0;
  for (let i = 0; i < dec.length; i++) errSq += (down[i] - dec[i]) ** 2;
  assert.ok(Math.sqrt(errSq / dec.length) < 0.08, 'ADPCM round-trip reconstructs speech cleanly');

  // 3. Pending signal queue protects voice-offer when 20+ early ICE packets arrive ahead of hello
  const replayed = [];
  const busClient = new Multiplayer(null, null, () => {}, { onSignal: s => replayed.push(s) });
  busClient.session = { id: 'web-ios', session: 'web-ios', room: 'CAMPUS', name: 'Friend' };
  const sdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n';
  busClient.handleBusMessage({
    type: 'signal', senderId: 'web-droid',
    payload: { kind: 'voice-offer', toId: 'web-ios', payload: { type: 'offer', sdp } }
  });
  for (let k = 0; k < 34; k++) {
    busClient.handleBusMessage({
      type: 'signal', senderId: 'web-droid',
      payload: { kind: 'voice-ice', toId: 'web-ios', payload: { candidate: `candidate:${k} 1 udp 1 0.0.0.0 9 typ host`, sdpMid: '0', sdpMLineIndex: 0 } }
    });
  }
  busClient.handleBusMessage({ type: 'hello', id: 'web-droid', name: 'Droid', pose: { x: 1, z: 1, yaw: 0, speed: 0, mode: 'walk' } });
  assert.ok(replayed.some(s => s.kind === 'voice-offer'), 'voice-offer survives early ICE overflow before hello');
  busClient.leave(false);

  // 4. Stalled P2P NAT -> VoiceChat transmits encrypted voice-pcm relay frames & plays back via AudioBufferSourceNode
  const PrevPC = globalThis.RTCPeerConnection;
  class StalledPC {
    constructor() {
      this.signalingState = 'stable';
      this.connectionState = 'connecting';
      this.iceConnectionState = 'checking';
      this.currentRemoteDescription = null;
      this.transceivers = [];
    }
    addTransceiver() {}
    addTrack() {}
    getTransceivers() { return []; }
    getReceivers() { return []; }
    async createOffer() { return { type: 'offer', sdp }; }
    async setLocalDescription(d) { this.localDescription = d; }
    close() { this.signalingState = 'closed'; }
  }
  globalThis.RTCPeerConnection = StalledPC;
  try {
    let resumeCount = 0;
    const sentSignals = [];
    const scheduledSources = [];
    const fakeParam = () => ({ val: 0, setTargetAtTime(v) { this.val = v; } });
    const fakeGain = () => ({ gain: fakeParam(), connect() {}, disconnect() {} });
    let capturedProc = null;

    const net = {
      session: { id: 'web-droid', name: 'Android' },
      peers: new Map([['web-ios', { peer: { id: 'web-ios', name: 'iPhone', pose: { x: 3, z: 0, yaw: 0, mode: 'walk' } } }]]),
      poseOf: s => s.peer?.pose,
      sendSignal: async (toId, kind, payload) => { sentSignals.push({ toId, kind, payload }); return true; }
    };
    const voice = new VoiceChat(net);
    voice.audioCtx = {
      state: 'interrupted',
      currentTime: 2.0,
      sampleRate: 48_000,
      destination: {},
      resume: async () => { resumeCount += 1; voice.audioCtx.state = 'running'; },
      createGain: fakeGain,
      createBiquadFilter: () => ({ type: '', frequency: fakeParam(), connect() {}, disconnect() {} }),
      createStereoPanner: () => ({ pan: fakeParam(), connect() {}, disconnect() {} }),
      createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
      createAnalyser: () => ({ fftSize: 256, getByteTimeDomainData() {} }),
      createScriptProcessor: () => (capturedProc = { onaudioprocess: null, connect() {}, disconnect() {} }),
      createBuffer: (ch, len, rate) => {
        const ch0 = new Float32Array(len);
        return { duration: len / rate, getChannelData: () => ch0 };
      },
      createBufferSource: () => {
        const src = { buffer: null, startedAt: null, connect() {}, start(at) { src.startedAt = at; } };
        scheduledSources.push(src);
        return src;
      }
    };

    // Resumes iOS 'interrupted' AudioContext cleanly
    voice.ensureAudioCtx();
    assert.equal(resumeCount, 1);

    voice.syncPeers(net.peers);
    const peerEntry = voice.conns.get('web-ios');
    assert.ok(peerEntry);

    // Keeps distant HTMLAudioElement unmuted (volume=0) so iOS Safari never drops remote audio pipeline
    peerEntry.audioEl = { paused: false, muted: false, volume: 1 };
    net.peers.get('web-ios').peer.pose = { x: 200, z: 0, yaw: 0, mode: 'walk' };
    voice.updateSpatial({ x: 0, z: 0, elevation: 0 }, 0, net.peers, 100);
    assert.equal(peerEntry.audioEl.muted, false);
    assert.equal(peerEntry.audioEl.volume, 0);

    // Simulate mic open + stalled NAT (> 4.2s) -> speaking triggers voice-pcm relay packet
    net.peers.get('web-ios').peer.pose = { x: 3, z: 0, yaw: 0, mode: 'walk' };
    voice.micTrack = { id: 'mic-1', kind: 'audio', readyState: 'live', enabled: true };
    voice.localStream = { getTracks: () => [] };
    voice.micMuted = false;
    voice.localSrc = voice.audioCtx.createMediaStreamSource({});
    voice.ensureRelayCapture();
    assert.ok(capturedProc?.onaudioprocess);

    // While P2P is fresh, relay stays dormant (0 voice-pcm packets)
    assert.equal(voice.shouldRelayAudio(peerEntry.createdAt + 1000), false);
    // Simulate a NAT stall -> relay activates
    peerEntry.createdAt = Date.now() - 5000;
    assert.equal(voice.shouldRelayAudio(), true);
    assert.equal(voice.relayPeerCount(), 1);

    // Feed 8192 samples (3.7 frames @ 48kHz -> 2 full 11.025kHz frames of active speech)
    const loud = new Float32Array(2048);
    for (let i = 0; i < loud.length; i++) loud[i] = 0.35 * Math.sin(i * 0.15);
    for (let c = 0; c < 4; c++) {
      capturedProc.onaudioprocess({ inputBuffer: { getChannelData: () => loud } });
    }
    const pcmMsgs = sentSignals.filter(m => m.kind === 'voice-pcm');
    assert.ok(pcmMsgs.length >= 1, 'sends compressed ADPCM relay frame when P2P NAT stalls');

    // Feed a received voice-pcm frame -> schedules AudioBufferSourceNode & marks remote speaking
    await voice.handleSignal({
      fromId: 'web-ios', fromName: 'iPhone', toId: 'all', kind: 'voice-pcm',
      payload: pcmMsgs[0].payload
    });
    assert.equal(scheduledSources.length, 1);
    assert.ok(scheduledSources[0].startedAt >= 2.0);
    assert.ok(peerEntry.relayGain?.gain.val === 0);
    voice.updateSpatial({ x: 0, z: 0, elevation: 0 }, 0, net.peers, 200);
    assert.ok(peerEntry.relayGain.gain.val > 0.8, 'spatial mix opens gain for active relay audio');

    // Once P2P ICE connects, relay sender stops immediately
    peerEntry.pc.connectionState = 'connected';
    assert.equal(voice.shouldRelayAudio(), false);

    voice.destroy();
  } finally {
    globalThis.RTCPeerConnection = PrevPC;
  }
});

test('the mic opens under Safari audio session rules and survives busy, unplugged and denied devices', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const PrevPC = globalThis.RTCPeerConnection;
  globalThis.RTCPeerConnection = class { constructor() { throw new Error('blocked by policy'); } };
  const requests = [];
  let answer = () => null;
  const track = id => ({
    id, kind: 'audio', readyState: 'live', muted: false, enabled: true,
    stop() { this.readyState = 'ended'; }, getSettings: () => ({ deviceId: id })
  });
  const streamOf = t => ({ getAudioTracks: () => [t], getTracks: () => [t] });
  const audioSession = { type: 'auto' };
  let devices = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', audioSession,
    mediaDevices: {
      async getUserMedia({ audio }) {
        // WebKit's rule, from MediaDevices::getUserMedia.
        if (audioSession.type !== 'auto' && audioSession.type !== 'play-and-record') {
          throw Object.assign(new Error('AudioSession category is not compatible with audio capture.'), { name: 'InvalidStateError' });
        }
        requests.push(audio);
        const result = answer(audio);
        if (result instanceof Error) throw result;
        return result;
      },
      async enumerateDevices() { return devices; }
    }
  } });
  const fail = name => Object.assign(new Error(name), { name });
  try {
    const sent = [], toasts = [];
    const net = {
      session: { id: 'web-b', name: 'Me' }, peers: new Map([['web-a', { peer: { id: 'web-a', name: 'A' } }]]),
      poseOf: () => ({ x: 1, z: 0 }), sendSignal: async (to, kind, payload) => { sent.push({ to, kind, payload }); return true; }
    };
    const voice = new VoiceChat(net, { onToast: msg => toasts.push(msg) });

    // Taps before the mic is on select the loud listening session; turning the mic on must undo that first.
    voice.unlockPlayback();
    assert.equal(audioSession.type, 'playback');
    const first = track('mic-1');
    answer = () => streamOf(first);
    assert.equal(await voice.toggleMic(), true, 'the mic opens on iPhone');
    assert.equal(audioSession.type, 'play-and-record');
    assert.equal(first.enabled, true);
    assert.equal(voice.conns.get('web-a').pc, null);
    assert.equal(voice.shouldRelayAudio(), true, 'without WebRTC, speech goes through the relay at once');

    // Unplugged: the mic is reopened without the player doing anything, and stays unmuted.
    const second = track('mic-2');
    answer = () => streamOf(second);
    first.readyState = 'ended';
    first.onended();
    await new Promise(r => setTimeout(r, 420));
    assert.equal(voice.micTrack, second);
    assert.equal(second.enabled, true);

    // The default mic is busy: another one is used instead.
    voice.stopMic();
    assert.equal(audioSession.type, 'playback');
    devices = [{ kind: 'audioinput', deviceId: 'spare', label: 'Headset', groupId: 'g' }];
    const spare = track('spare');
    answer = audio => audio.deviceId?.exact === 'spare' ? streamOf(spare) : fail('NotReadableError');
    assert.equal(await voice.toggleMic(), true);
    assert.equal(voice.micTrack, spare);
    assert.deepEqual(voice.micDevices, [{ id: 'spare', label: 'Headset' }]);

    // Denied: asked once, explained, and the listening session comes back.
    voice.stopMic();
    requests.length = 0;
    answer = () => fail('NotAllowedError');
    assert.equal(await voice.toggleMic(), false);
    assert.equal(requests.length, 1);
    assert.match(toasts.at(-1), /Website Settings/);
    assert.equal(audioSession.type, 'playback');
    assert.match(micErrorMessage(fail('NotFoundError')), /No microphone/);

    // Switching to room radio tells the others, and theirs makes them audible here from anywhere.
    voice.setMode('all');
    assert.equal(sent.at(-1).payload.mode, 'all');
    voice.setMode('proximity');
    net.poseOf = () => ({ x: 500, z: 0 });
    const entry = voice.conns.get('web-a');
    const gain = { gain: { val: 0, setTargetAtTime(v) { this.val = v; } }, disconnect() {} };
    voice.audioCtx = { state: 'running', currentTime: 1, close() {} };
    entry.relayGain = gain;
    voice.updateSpatial({ x: 0, z: 0 }, 0, net.peers, 100);
    assert.equal(gain.gain.val, 0);
    await voice.handleSignal({ kind: 'voice-state', fromId: 'web-a', toId: 'all', payload: { enabled: true, muted: false, mode: 'all' } });
    voice.updateSpatial({ x: 0, z: 0 }, 0, net.peers, 200);
    assert.ok(gain.gain.val > .9, 'a speaker on room radio is heard across the campus');
    voice.destroy();
  } finally {
    Object.defineProperty(globalThis, 'navigator', saved);
    globalThis.RTCPeerConnection = PrevPC;
  }
});

test('relayed speech is resampled without seams and paced without overlaps on jittery networks', () => {
  // Blocks of any size give the same signal as one long pass, at the exact output length.
  const tone = Float32Array.from({ length: 48_000 }, (_, i) => Math.sin(2 * Math.PI * 300 * i / 48_000));
  for (const rate of [48_000, 44_100]) {
    const whole = [], parts = [];
    new StreamResampler(rate, 16_000).process(tone, v => whole.push(v));
    const stream = new StreamResampler(rate, 16_000);
    for (let i = 0; i < tone.length; i += 1024) stream.process(tone.subarray(i, i + 1024), v => parts.push(v));
    assert.deepEqual(parts, whole);
    assert.ok(Math.abs(whole.length - 48_000 * 16_000 / rate) <= 1);
    assert.ok(Math.max(...whole) > .97);
  }

  // 120 ms frames with up to 250 ms of jitter, one 900 ms stall and one repeat.
  const pacer = new RelayPacer();
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let end = 0, arrived = 0, played = 0, worst = 0, late = 0;
  for (let n = 0; n < 400; n++) {
    arrived = Math.max(arrived, n * .12 + random() * .25 + (n >= 200 && n < 208 ? .9 - (n - 200) * .12 : 0));
    const slot = pacer.schedule(arrived, .12, n);
    if (!slot) continue;
    assert.ok(slot.at >= end - 1e-9, 'frames never play on top of each other');
    assert.ok(slot.at >= arrived, 'frames are never scheduled in the past');
    if (n > 20 && slot.at > end + 1e-6) late++;
    end = slot.at + .12;
    played++;
    worst = Math.max(worst, slot.at - n * .12);
  }
  assert.ok(played > 385, 'nearly every frame is heard: ' + played);
  assert.ok(late <= 6, 'gaps are rare once the buffer has adapted: ' + late);
  assert.ok(worst < 2, 'delay stays bounded: ' + worst);
  assert.equal(pacer.schedule(arrived, .12, 398), null, 'repeats are ignored');
});

test('frequent traffic uses only relays that reach everyone, and follows a player onto another relay', async () => {
  const brokers = ['wss://one', 'wss://two', 'wss://three'];
  const counts = new Map(brokers.map(url => [url, 0]));
  const sockets = new Set();
  const make = blocked => class {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      sockets.add(this);
      setTimeout(() => {
        if (blocked.has(url)) { this.onerror?.(); this.onclose?.(); return; }
        this.readyState = 1;
        this.onopen?.();
      }, 1);
    }
    reply(bytes) { setTimeout(() => this.onmessage?.({ data: Uint8Array.from(bytes).buffer }), 1); }
    send(data) {
      const type = data[0] & 0xf0;
      if (type === 0x10) this.reply([0x20, 2, 0, 0]);
      else if (type === 0x80) { this.joined = true; this.reply([0x90, 3, 0, 1, 0]); }
      else if (type === 0x30) {
        counts.set(this.url, counts.get(this.url) + 1);
        for (const other of sockets) if (other !== this && other.joined && other.url === this.url && other.readyState === 1) other.reply(data);
      }
    }
    close() { this.readyState = 3; }
  };
  const settle = () => new Promise(r => setTimeout(r, 60));
  const join = (id, blocked, got) => connectRoomRelay('ROOM', id, { onMessage: m => got.push(m) }, brokers,
    { WebSocket: make(new Set(blocked)), timeoutMs: 500 });
  const heardA = [], heardB = [], heardC = [];
  const a = await join('a', [], heardA), b = await join('b', [], heardB);
  await settle();
  b.send({ type: 'hello', id: 'b' });
  await settle();
  counts.forEach((_, url) => counts.set(url, 0));
  a.send({ type: 'pose', id: 'a' }, { droppable: true });
  await settle();
  assert.deepEqual([...counts.values()], [1, 1, 0], 'two relays are enough when everyone is on them');
  assert.equal(heardB.length, 1);

  // A player behind a firewall that only allows the third relay still gets everything.
  const c = await join('c', ['wss://one', 'wss://two'], heardC);
  c.send({ type: 'hello', id: 'c' });
  await settle();
  a.send({ type: 'pose', id: 'a' }, { droppable: true });
  await settle();
  assert.equal(heardC.length, 1);
  for (const link of [a, b, c]) link.close();
});

test('the LAN host offers HTTPS with a usable certificate, which browsers require for the mic', async () => {
  const { selfSignedCertificate } = await import('./self-signed.mjs');
  const { X509Certificate } = await import('node:crypto');
  const https = await import('node:https');
  const identity = selfSignedCertificate(['192.168.1.20']);
  const parsed = new X509Certificate(identity.cert);
  assert.ok(parsed.verify(parsed.publicKey));
  assert.ok(parsed.checkIP('192.168.1.20') && parsed.checkHost('localhost'));
  const secure = https.createServer(identity, (request, response) => response.end('ok')).listen(0, '127.0.0.1');
  await new Promise(resolve => secure.once('listening', resolve));
  const body = await new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port: secure.address().port, ca: identity.cert },
    response => response.on('data', chunk => resolve(String(chunk)))).on('error', reject));
  assert.equal(body, 'ok');
  secure.close();
  secure.closeAllConnections();
});
