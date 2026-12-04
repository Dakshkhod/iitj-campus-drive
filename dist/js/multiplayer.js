import { connectRoomRelay } from './relay.js';

const T = globalThis.THREE;

async function post(path, body, keepalive = false) {
  const result = await fetch('multiplayer/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive
  });
  if (!result.ok) {
    const message = await result.json().catch(() => ({}));
    const error = new Error(message.error || 'The multiplayer server is unavailable.');
    error.status = result.status;
    throw error;
  }
  return result.status === 204 ? null : result.json();
}

function nameplate(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 76;
  const context = canvas.getContext('2d');
  context.font = '700 32px Inter, sans-serif';
  const pillW = Math.max(106, Math.min(360, context.measureText(name).width + 44));
  const pillX = (384 - pillW) / 2;
  context.fillStyle = 'rgba(14, 29, 36, .92)';
  context.strokeStyle = '#8beacb';
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect?.(pillX, 10, pillW, 56, 16);
  if (!context.roundRect) context.rect(pillX, 10, pillW, 56);
  context.fill();
  context.stroke();
  context.fillStyle = '#e7fff5';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, 192, 39, pillW - 22);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.position.y = 2.18;
  sprite.scale.set(1.55, .31, 1);
  return sprite;
}

export function createBubbleSprite(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.font = '700 28px Inter, sans-serif';
  const boxW = Math.max(136, Math.min(486, ctx.measureText(text).width + 52));
  const boxX = (512 - boxW) / 2;
  ctx.fillStyle = 'rgba(255, 250, 236, .96)';
  ctx.strokeStyle = '#ffca56';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect?.(boxX, 10, boxW, 72, 22);
  if (!ctx.roundRect) ctx.rect(boxX, 10, boxW, 72);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(242, 82);
  ctx.lineTo(256, 102);
  ctx.lineTo(270, 82);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#14222b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 47, boxW - 30);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.position.y = 2.62;
  sprite.scale.set(2.05, .45, 1);
  return sprite;
}

function disposeSprite(sprite) {
  if (!sprite) return;
  sprite.material.map.dispose();
  sprite.material.dispose();
  sprite.removeFromParent();
}

export function seatOffset(hostPose, seat) {
  const sin = Math.sin(hostPose.yaw), cos = Math.cos(hostPose.yaw);
  if (seat === 'cycle' || hostPose.mode === 'cycle') {
    return { x: hostPose.x - sin * .52, z: hostPose.z + cos * .52, yaw: hostPose.yaw, gesture: 'cycle-pillion' };
  }
  if (seat === 'pillion' || hostPose.mode === 'scooter') {
    return { x: hostPose.x - sin * .56, z: hostPose.z + cos * .56, yaw: hostPose.yaw, gesture: 'pillion' };
  }
  return {
    x: hostPose.x + cos * .42 - sin * .08,
    z: hostPose.z + sin * .42 + cos * .08,
    yaw: hostPose.yaw,
    gesture: 'car-seat'
  };
}

export class Multiplayer {
  constructor(scene, Player, onChange, handlers = {}) {
    this.scene = scene;
    this.Player = Player;
    this.onChange = onChange;
    this.onChat = handlers.onChat || (() => {});
    this.onInteraction = handlers.onInteraction || (() => {});
    this.peers = new Map();
    this.session = null;
    this.source = null;
    this.channel = null;
    this.relay = null;
    this.busPeers = new Map();
    this.status = 'offline';
    this.transport = 'lan';
    this.lastSend = -Infinity;
    this.lastProfileSend = -Infinity;
    this.pending = false;
    this.joinAttempt = 0;
    this.serial = 0;
    this.reconnectTimer = 0;
    this.profileDirty = false;
  }

  emitBus(message) {
    if (this.relay) this.relay.send(message);
    if (this.channel) this.channel.postMessage(message);
  }

  scheduleReconnect(attempt) {
    if (attempt !== this.joinAttempt || !this.session || this.transport !== 'cloud') return;
    this.status = 'reconnecting';
    this.onChange();
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(async () => {
      if (attempt !== this.joinAttempt || !this.session) return;
      try {
        const relay = await connectRoomRelay(this.session.room, this.session.id, {
          onMessage: data => this.handleBusMessage(data),
          onClose: () => this.scheduleReconnect(attempt)
        });
        if (attempt !== this.joinAttempt) { relay.close(); return; }
        this.relay = relay;
        this.status = 'online';
        this.profileDirty = true;
        this.emitBus({ type: 'hello', id: this.session.id, name: this.session.name, profile: this.joinMeta?.profile || null });
        this.onChange();
      } catch {
        this.scheduleReconnect(attempt);
      }
    }, 1800);
  }

  async join(room, name, profile = null, transport = 'lan') {
    if (this.status === 'joining') return;
    this.leave(false);
    this.status = 'joining';
    this.transport = transport;
    this.joinMeta = { room, name, profile };
    this.onChange();
    const attempt = ++this.joinAttempt;
    const code = String(room || 'CAMPUS').trim().toUpperCase();
    const cleanName = (name || 'Explorer').trim().slice(0, 18) || 'Explorer';
    if (transport === 'cloud') {
      const id = 'web-' + Math.random().toString(36).slice(2, 10);
      try {
        const relay = await connectRoomRelay(code, id, {
          onMessage: data => this.handleBusMessage(data),
          onClose: () => this.scheduleReconnect(attempt)
        });
        if (attempt !== this.joinAttempt) { relay.close(); return; }
        this.relay = relay;
        this.session = { id, session: id, room: code, name: cleanName, profile, inviteBase: null };
        this.status = 'online';
        this.emitBus({ type: 'hello', id, name: cleanName, profile });
        this.onChange();
        return;
      } catch (error) {
        if (attempt !== this.joinAttempt) return;
        if (typeof BroadcastChannel !== 'undefined') {
          this.transport = 'local';
        } else {
          this.status = 'offline';
          this.onChange(error.message);
          return;
        }
      }
    }
    if (this.transport === 'local') {
      const id = 'tab-' + Math.random().toString(36).slice(2, 10);
      this.session = { id, session: id, room: code, name: cleanName, profile, inviteBase: null };
      this.channel = new BroadcastChannel('iitj-campus-drive:' + code);
      this.channel.onmessage = ({ data }) => this.handleBusMessage(data);
      this.status = 'online';
      this.emitBus({ type: 'hello', id, name: cleanName, profile });
      this.onChange();
      return;
    }
    try {
      const session = await post('join', this.joinMeta);
      if (attempt !== this.joinAttempt) {
        post('leave', { session: session.session }, true).catch(() => {});
        return;
      }
      this.session = session;
      this.source = new EventSource('multiplayer/events?session=' + encodeURIComponent(session.session));
      this.source.onopen = () => {
        this.status = 'online';
        this.onChange();
      };
      this.source.onerror = () => {
        this.status = 'reconnecting';
        this.onChange();
      };
      this.source.addEventListener('players', event => this.setPeers(JSON.parse(event.data)));
      this.source.addEventListener('chat', event => this.receiveChat(JSON.parse(event.data)));
      this.source.addEventListener('interaction', event => this.onInteraction(JSON.parse(event.data)));
    } catch (error) {
      if (attempt !== this.joinAttempt) return;
      this.status = 'offline';
      this.onChange(error.message);
    }
  }

  handleBusMessage(data) {
    if (!this.session || !data || data.senderId === this.session.id || data.id === this.session.id) return;
    const now = performance.now();
    if (data.type === 'hello' || data.type === 'pose') {
      const id = data.id || data.senderId;
      if (!id) return;
      const existing = this.busPeers.get(id) || { id, name: data.name || 'Explorer', profile: data.profile || null, pose: null };
      if (data.name) existing.name = data.name;
      if (data.profile) existing.profile = data.profile;
      if (data.pose) existing.pose = data.pose;
      existing.seen = now;
      this.busPeers.set(id, existing);
      this.setPeers([...this.busPeers.values()]);
      if (data.type === 'hello' && !data.ack) {
        this.profileDirty = true;
        this.emitBus({
          type: 'hello', ack: true, id: this.session.id, name: this.session.name, profile: this.joinMeta?.profile || null
        });
      }
    } else if (data.type === 'leave') {
      this.busPeers.delete(data.id);
      this.setPeers([...this.busPeers.values()]);
    } else if (data.type === 'chat' && data.payload) {
      this.receiveChat(data.payload);
    } else if (data.type === 'interaction' && data.payload) {
      this.onInteraction(data.payload);
    }
  }

  receiveChat(message) {
    const state = this.peers.get(message.senderId);
    if (state?.avatar) {
      disposeSprite(state.bubble);
      state.bubble = createBubbleSprite(message.text);
      state.bubbleUntil = performance.now() + 5500;
      state.avatar.root.add(state.bubble);
    }
    this.onChat(message);
  }

  async sendChat(text) {
    const clean = String(text || '').trim().replace(/\s+/g, ' ').slice(0, 160);
    if (!this.session || !clean) return false;
    const payload = { id: 'm-' + Date.now(), senderId: this.session.id, senderName: this.session.name, text: clean, ts: Date.now() };
    if (this.transport === 'cloud' || this.transport === 'local') {
      this.emitBus({ type: 'chat', senderId: this.session.id, payload });
      this.onChat(payload);
      return true;
    }
    await post('chat', { session: this.session.session, text: clean });
    return true;
  }

  async sendInteraction(targetId, kind, label = '') {
    if (!this.session) return false;
    if (this.transport === 'cloud' || this.transport === 'local') {
      const target = targetId === 'all' ? null : this.peers.get(targetId)?.peer;
      const payload = {
        id: 'i-' + Date.now(), kind, fromId: this.session.id, fromName: this.session.name,
        targetId, targetName: target?.name || '', label, ts: Date.now()
      };
      this.emitBus({ type: 'interaction', senderId: this.session.id, payload });
      this.onInteraction(payload);
      return true;
    }
    await post('interact', { session: this.session.session, targetId, kind, label });
    return true;
  }

  setPeers(players) {
    if (!this.session) return;
    let changed = false;
    const visible = new Set();
    for (const peer of players) {
      if (peer.id === this.session.id) continue;
      visible.add(peer.id);
      if (!this.peers.has(peer.id)) {
        this.peers.set(peer.id, { peer, avatar: null, label: null, bubble: null, bubbleUntil: 0 });
        changed = true;
      } else {
        this.peers.get(peer.id).peer = peer;
      }
    }
    for (const [id, state] of this.peers) {
      if (visible.has(id)) continue;
      this.destroyAvatar(state);
      this.peers.delete(id);
      changed = true;
    }
    if (changed) this.onChange();
  }

  destroyAvatar(state) {
    if (!state.avatar) return;
    disposeSprite(state.label);
    disposeSprite(state.bubble);
    state.avatar.destroy();
    state.avatar = state.label = state.bubble = null;
  }

  nearestPeer(player, maximum = 6.2) {
    let closest = null;
    let range = maximum;
    for (const { peer } of this.peers.values()) {
      if (!peer.pose) continue;
      const d = Math.hypot(peer.pose.x - player.x, peer.pose.z - player.z);
      if (d < range) {
        range = d;
        closest = { peer, distance: d };
      }
    }
    return closest;
  }

  tick(time, dt, player, riding = null) {
    if (!this.session) return;
    if (this.transport === 'cloud' || this.transport === 'local') {
      const expiry = this.transport === 'cloud' ? 7000 : 5500;
      let pruned = false;
      for (const [id, peer] of this.busPeers) {
        if (time - peer.seen > expiry) { this.busPeers.delete(id); pruned = true; }
      }
      if (pruned) this.setPeers([...this.busPeers.values()]);
    }
    const syncPeer = (state, isPassenger) => {
      const { peer } = state;
      if (!peer.pose) return;
      const ridingPeer = !!peer.pose.riding?.hostId;
      if (ridingPeer !== isPassenger) return;
      let pose = peer.pose;
      let gesture = null;
      let roll = 0;
      if (ridingPeer) {
        const hostId = pose.riding.hostId;
        const hostState = hostId === this.session.id ? null : this.peers.get(hostId);
        const rawHost = hostId === this.session.id ? player : hostState?.peer?.pose;
        if (rawHost && ['cycle', 'scooter', 'car'].includes(rawHost.mode)) {
          const hostRef = hostState?.avatar
            ? { x: hostState.avatar.x, z: hostState.avatar.z, yaw: hostState.avatar.yaw, mode: rawHost.mode }
            : rawHost;
          const seat = seatOffset(hostRef, pose.riding.seat);
          pose = { ...pose, x: seat.x, z: seat.z, yaw: seat.yaw, mode: 'walk', speed: 0 };
          gesture = seat.gesture;
          if (rawHost.mode === 'cycle' || rawHost.mode === 'scooter') {
            const hostObj = hostId === this.session.id ? player : hostState?.avatar;
            roll = hostObj?.assets?.[rawHost.mode]?.body?.rotation?.z || 0;
          }
        }
      }
      const distance = Math.hypot(pose.x - player.x, pose.z - player.z);
      if (distance > 325) {
        if (state.avatar) state.avatar.root.visible = false;
        return;
      }
      const profile = peer.profile || pose.profile;
      if (!state.avatar) {
        state.avatar = new this.Player(this.scene, pose, profile || {});
        state.label = nameplate(peer.name);
        state.avatar.root.add(state.label);
      } else if (profile) {
        state.avatar.setProfile(profile);
      }
      if (state.bubble && time > state.bubbleUntil) {
        disposeSprite(state.bubble);
        state.bubble = null;
      }
      state.avatar.gesture = gesture;
      state.avatar.roll = roll;
      state.avatar.root.visible = true;
      state.avatar.followPose(pose, dt);
    };
    for (const state of this.peers.values()) syncPeer(state, false);
    for (const state of this.peers.values()) syncPeer(state, true);
    const interval = this.transport === 'cloud' ? 110 : 90;
    if (this.pending || time - this.lastSend < interval) return;
    this.lastSend = time;
    const yaw = Math.atan2(Math.sin(player.yaw), Math.cos(player.yaw));
    const pose = {
      x: player.x, y: player.elevation ? Math.round(player.elevation * 100) / 100 : 0,
      z: player.z, yaw, speed: player.speed, mode: player.mode, color: player.color,
      emote: player.emote || 'none', riding: riding || null
    };
    const refreshProfile = this.transport === 'cloud' && time - this.lastProfileSend > 3000;
    if (this.profileDirty || this.transport === 'local' || refreshProfile) {
      pose.profile = player.profile;
      this.profileDirty = false;
      this.lastProfileSend = time;
    }
    if (this.transport === 'cloud' || this.transport === 'local') {
      this.emitBus({
        type: 'pose', id: this.session.id, name: this.session.name, profile: pose.profile, pose
      });
      return;
    }
    this.pending = true;
    const session = this.session.session;
    const serial = this.serial;
    post('pose', { session, pose }).catch(error => {
      if (error.status === 404 && this.session?.session === session) {
        const { room, name, profile } = this.joinMeta;
        this.join(room, name, profile, this.transport);
      }
    }).finally(() => {
      if (serial === this.serial) this.pending = false;
    });
  }

  get invite() {
    if (!this.session) return '';
    const current = new URL(location.href);
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(current.hostname);
    const uri = loopback && this.session.inviteBase ? new URL(current.pathname, this.session.inviteBase) : current;
    uri.searchParams.set('room', this.session.room);
    uri.hash = '';
    return uri.href;
  }

  leave(notify = true) {
    this.joinAttempt++;
    this.serial++;
    clearTimeout(this.reconnectTimer);
    this.status = 'offline';
    this.source?.close();
    this.source = null;
    if (this.session && (this.relay || this.channel)) {
      this.emitBus({ type: 'leave', id: this.session.id });
    }
    this.relay?.close();
    this.relay = null;
    this.channel?.close();
    this.channel = null;
    this.busPeers.clear();
    const session = this.session?.session;
    const transport = this.transport;
    this.session = null;
    this.pending = false;
    for (const state of this.peers.values()) this.destroyAvatar(state);
    this.peers.clear();
    if (session && transport === 'lan') post('leave', { session }, true).catch(() => {});
    if (notify) this.onChange();
  }
}