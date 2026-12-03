import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultiplayer } from './multiplayer.mjs';
import { decodePackets, encodeConnect, encodePublish, encodeSubscribe, parsePublishBody } from '../dist/js/relay.js';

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